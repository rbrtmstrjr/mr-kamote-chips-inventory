import { and, eq } from 'drizzle-orm'
import {
  NEAR_EXPIRY_DAYS,
  type BatchDto,
  type BatchInput,
  type BatchStatus,
  type ProductionSummary
} from '@shared/domain'
import { getDb, type AppDb } from '../db'
import { batchMaterials, productionBatches, products, rawMaterials, stockMovements } from '../db/schema'
import { handle } from '../ipc'
import { dateToIso, newRow, touched } from './common'

// ---------------------------------------------------------------------------
// Create batch — one transaction: consume materials, produce finished goods
// ---------------------------------------------------------------------------

export function createBatch(input: BatchInput): { batchId: string; batchNo: string } {
  const { db } = getDb()
  if (input.qtyProduced <= 0) throw new Error('Quantity produced must be more than zero')
  if (input.materials.length === 0) throw new Error('Add at least one raw material')
  if (input.materials.some((m) => m.qtyUsed <= 0)) {
    throw new Error('Material quantities must be more than zero')
  }

  return db.transaction((tx) => {
    const product = tx
      .select()
      .from(products)
      .where(and(eq(products.id, input.productId), eq(products.deleted, 0)))
      .all()[0]
    if (!product) throw new Error('Product not found')

    // batch number: B-YYYYMMDD-<seq>
    const dayKey = input.productionDate.replace(/-/g, '')
    const { sqlite } = getDb()
    const seqRow = sqlite
      .prepare(`SELECT COUNT(*) c FROM production_batches WHERE batch_no LIKE ?`)
      .get(`B-${dayKey}-%`) as { c: number }
    const batchNo = `B-${dayKey}-${String(seqRow.c + 1).padStart(2, '0')}`

    let batchCost = 0
    const lines: Array<{
      materialId: string
      qtyUsed: number
      unitCostCentavos: number
      lineCostCentavos: number
    }> = []

    for (const line of input.materials) {
      const material = tx
        .select()
        .from(rawMaterials)
        .where(and(eq(rawMaterials.id, line.materialId), eq(rawMaterials.deleted, 0)))
        .all()[0]
      if (!material) throw new Error('Raw material not found')
      if (material.stockQty < line.qtyUsed) {
        throw new Error(
          `Not enough ${material.name}: need ${line.qtyUsed} ${material.unit}, only ${material.stockQty} on hand`
        )
      }
      const lineCost = Math.round(line.qtyUsed * material.unitCostCentavos)
      batchCost += lineCost
      lines.push({
        materialId: material.id,
        qtyUsed: line.qtyUsed,
        unitCostCentavos: material.unitCostCentavos,
        lineCostCentavos: lineCost
      })

      tx.update(rawMaterials)
        .set({ stockQty: material.stockQty - line.qtyUsed, ...touched() })
        .where(eq(rawMaterials.id, material.id))
        .run()
    }

    const costPerUnit = Math.round(batchCost / input.qtyProduced)
    const batchRow = newRow()
    tx.insert(productionBatches)
      .values({
        ...batchRow,
        batchNo,
        productId: product.id,
        qtyProduced: input.qtyProduced,
        qtyRemaining: input.qtyProduced,
        productionDate: dateToIso(input.productionDate),
        expiryDate: input.expiryDate ? dateToIso(input.expiryDate) : null,
        batchCostCentavos: batchCost,
        costPerUnitCentavos: costPerUnit,
        notes: input.notes ?? null
      })
      .run()

    const movementDate = dateToIso(input.productionDate)
    for (const line of lines) {
      tx.insert(batchMaterials)
        .values({
          ...newRow(),
          batchId: batchRow.id,
          rawMaterialId: line.materialId,
          qtyUsed: line.qtyUsed,
          unitCostCentavos: line.unitCostCentavos,
          lineCostCentavos: line.lineCostCentavos
        })
        .run()
      tx.insert(stockMovements)
        .values({
          ...newRow(),
          type: 'production_consume',
          itemType: 'raw_material',
          rawMaterialId: line.materialId,
          batchId: batchRow.id,
          qty: line.qtyUsed,
          direction: -1,
          unitCostCentavos: line.unitCostCentavos,
          reason: `Batch ${batchNo}`,
          refType: 'production_batches',
          refId: batchRow.id,
          movementDate
        })
        .run()
    }

    tx.insert(stockMovements)
      .values({
        ...newRow(),
        type: 'production_in',
        itemType: 'product',
        productId: product.id,
        batchId: batchRow.id,
        qty: input.qtyProduced,
        direction: 1,
        unitCostCentavos: costPerUnit,
        reason: `Batch ${batchNo}`,
        refType: 'production_batches',
        refId: batchRow.id,
        movementDate
      })
      .run()

    return { batchId: batchRow.id, batchNo }
  })
}

// ---------------------------------------------------------------------------
// FEFO consumption — used by sales & deliveries (D4)
// ---------------------------------------------------------------------------

export interface FefoAllocation {
  batchId: string | null
  qty: number
  costPerUnitCentavos: number
}

/**
 * Consume `qty` units of a product first-expiry-first-out.
 * Must be called INSIDE a transaction (pass the tx as `db`).
 * Batches with no expiry are consumed after dated ones (oldest production first).
 * Units beyond what batches hold (e.g. adjusted-in stock) fall back to the
 * product's standard cost so COGS never silently drops to zero.
 */
export function consumeFefo(db: AppDb, productId: string, qty: number): {
  allocations: FefoAllocation[]
  totalCogsCentavos: number
} {
  const product = db
    .select()
    .from(products)
    .where(eq(products.id, productId))
    .all()[0]
  if (!product) throw new Error('Product not found')

  const batches = db
    .select()
    .from(productionBatches)
    .where(and(eq(productionBatches.deleted, 0), eq(productionBatches.productId, productId)))
    .all()
    .filter((b) => b.qtyRemaining > 0)
    .sort((a, b) => {
      if (a.expiryDate && b.expiryDate) return a.expiryDate.localeCompare(b.expiryDate)
      if (a.expiryDate) return -1
      if (b.expiryDate) return 1
      return a.productionDate.localeCompare(b.productionDate)
    })

  const allocations: FefoAllocation[] = []
  let remaining = qty
  let totalCogs = 0

  for (const batch of batches) {
    if (remaining <= 0) break
    const take = Math.min(batch.qtyRemaining, remaining)
    db.update(productionBatches)
      .set({ qtyRemaining: batch.qtyRemaining - take, ...touched() })
      .where(eq(productionBatches.id, batch.id))
      .run()
    allocations.push({ batchId: batch.id, qty: take, costPerUnitCentavos: batch.costPerUnitCentavos })
    totalCogs += take * batch.costPerUnitCentavos
    remaining -= take
  }

  if (remaining > 0) {
    allocations.push({ batchId: null, qty: remaining, costPerUnitCentavos: product.costCentavos })
    totalCogs += remaining * product.costCentavos
  }

  return { allocations, totalCogsCentavos: totalCogs }
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

function batchStatus(b: { qtyRemaining: number; expiryDate: string | null }): {
  status: BatchStatus
  daysToExpiry: number | null
} {
  if (b.qtyRemaining <= 0) return { status: 'consumed', daysToExpiry: null }
  if (!b.expiryDate) return { status: 'fresh', daysToExpiry: null }
  const days = Math.ceil((new Date(b.expiryDate).getTime() - Date.now()) / 86_400_000)
  if (days < 0) return { status: 'expired', daysToExpiry: days }
  if (days <= NEAR_EXPIRY_DAYS) return { status: 'near_expiry', daysToExpiry: days }
  return { status: 'fresh', daysToExpiry: days }
}

export function listBatches(): BatchDto[] {
  const { sqlite } = getDb()
  const rows = sqlite
    .prepare(
      `SELECT b.*, p.name AS product_name FROM production_batches b
       JOIN products p ON p.id = b.product_id
       WHERE b.deleted = 0
       ORDER BY b.production_date DESC, b.created_at DESC
       LIMIT 500`
    )
    .all() as Array<Record<string, unknown>>

  const materialRows = sqlite
    .prepare(
      `SELECT bm.batch_id, bm.raw_material_id, bm.qty_used, bm.unit_cost_centavos,
              bm.line_cost_centavos, r.name AS material_name, r.unit
       FROM batch_materials bm
       JOIN raw_materials r ON r.id = bm.raw_material_id
       WHERE bm.deleted = 0`
    )
    .all() as Array<Record<string, unknown>>

  const materialsByBatch = new Map<string, BatchDto['materials']>()
  for (const m of materialRows) {
    const list = materialsByBatch.get(m.batch_id as string) ?? []
    list.push({
      materialId: m.raw_material_id as string,
      materialName: m.material_name as string,
      unit: m.unit as string,
      qtyUsed: Number(m.qty_used),
      unitCostCentavos: m.unit_cost_centavos as number,
      lineCostCentavos: m.line_cost_centavos as number
    })
    materialsByBatch.set(m.batch_id as string, list)
  }

  const batches: BatchDto[] = rows.map((r) => {
    const meta = batchStatus({
      qtyRemaining: r.qty_remaining as number,
      expiryDate: r.expiry_date as string | null
    })
    return {
      id: r.id as string,
      batchNo: r.batch_no as string,
      productId: r.product_id as string,
      productName: r.product_name as string,
      qtyProduced: r.qty_produced as number,
      qtyRemaining: r.qty_remaining as number,
      productionDate: r.production_date as string,
      expiryDate: r.expiry_date as string | null,
      daysToExpiry: meta.daysToExpiry,
      status: meta.status,
      batchCostCentavos: r.batch_cost_centavos as number,
      costPerUnitCentavos: r.cost_per_unit_centavos as number,
      notes: (r.notes as string | null) ?? null,
      materials: materialsByBatch.get(r.id as string) ?? []
    }
  })

  // Default order: freshest first, sold-out last.
  //  1. batches with stock left come first (sold-out sinks to the bottom)
  //  2. within each group, the newest production date is on top — a batch you
  //     just recorded leads the list instead of being buried by expiry date
  //  3. same-day ties keep the query order (created_at DESC — Array.sort is
  //     stable), so the most recently entered batch shows first
  // Near-expiry stock is still surfaced by the row highlight + the KPI tile,
  // so nothing spoils unnoticed even though sort follows date.
  batches.sort((a, b) => {
    const aOut = a.qtyRemaining <= 0 ? 1 : 0
    const bOut = b.qtyRemaining <= 0 ? 1 : 0
    if (aOut !== bOut) return aOut - bOut
    return b.productionDate.localeCompare(a.productionDate)
  })

  return batches
}

export function productionSummary(): ProductionSummary {
  const batches = listBatches()
  const monthKey = new Date().toISOString().slice(0, 7)
  const thisMonth = batches.filter((b) => b.productionDate.startsWith(monthKey))
  return {
    batchesThisMonth: thisMonth.length,
    unitsThisMonth: thisMonth.reduce((sum, b) => sum + b.qtyProduced, 0),
    nearExpiryCount: batches.filter((b) => b.status === 'near_expiry').length,
    expiredCount: batches.filter((b) => b.status === 'expired').length
  }
}

export function registerProductionIpc(): void {
  handle<BatchInput, { batchId: string; batchNo: string }>('production:create', (input) =>
    createBatch(input)
  )
  handle<void, BatchDto[]>('production:list', () => listBatches())
  handle<void, ProductionSummary>('production:summary', () => productionSummary())
}
