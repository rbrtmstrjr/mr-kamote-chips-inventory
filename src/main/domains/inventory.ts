import { and, eq } from 'drizzle-orm'
import type {
  AdjustStockPayload,
  InventorySummary,
  MovementDto,
  MovementFilter,
  ProductDto,
  ProductInput,
  PurchasePayload,
  RawMaterialDto,
  RawMaterialInput
} from '@shared/domain'
import { getDb } from '../db'
import { expenseCategories, expenses, products, rawMaterials, stockMovements } from '../db/schema'
import { handle } from '../ipc'
import { deleteProductImage, importProductImage } from './media'
import { dateToIso, newRow, touched } from './common'

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export function listProducts(): ProductDto[] {
  const { sqlite } = getDb()
  const rows = sqlite
    .prepare(
      `SELECT p.*, COALESCE((
         SELECT SUM(m.qty * m.direction) FROM stock_movements m
         WHERE m.product_id = p.id AND m.deleted = 0
       ), 0) AS stock
       FROM products p WHERE p.deleted = 0
       ORDER BY p.base, p.name`
    )
    .all() as Array<Record<string, unknown>>
  return rows.map((r) => ({
    id: r.id as string,
    name: r.name as string,
    base: r.base as ProductDto['base'],
    flavor: r.flavor as string,
    packSize: r.pack_size as string,
    barcode: (r.barcode as string | null) ?? null,
    costCentavos: r.cost_centavos as number,
    priceCentavos: r.price_centavos as number,
    active: (r.active as number) === 1,
    stockQty: Number(r.stock ?? 0),
    imageFile: (r.image_path as string | null) ?? null,
    updatedAt: r.updated_at as string
  }))
}

export function listMaterials(): RawMaterialDto[] {
  const { db } = getDb()
  const rows = db.select().from(rawMaterials).where(eq(rawMaterials.deleted, 0)).all()
  return rows
    .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name))
    .map((r) => ({
      id: r.id,
      name: r.name,
      category: r.category,
      unit: r.unit,
      stockQty: r.stockQty,
      unitCostCentavos: r.unitCostCentavos,
      reorderLevel: r.reorderLevel,
      stockValueCentavos: Math.round(r.stockQty * r.unitCostCentavos),
      low: r.stockQty <= r.reorderLevel,
      updatedAt: r.updatedAt
    }))
}

export function listMovements(filter: MovementFilter = {}): MovementDto[] {
  const { sqlite } = getDb()
  const clauses: string[] = ['m.deleted = 0']
  const params: Record<string, unknown> = {}
  if (filter.itemType) {
    clauses.push('m.item_type = @itemType')
    params.itemType = filter.itemType
  }
  if (filter.productId) {
    clauses.push('m.product_id = @productId')
    params.productId = filter.productId
  }
  if (filter.rawMaterialId) {
    clauses.push('m.raw_material_id = @rawMaterialId')
    params.rawMaterialId = filter.rawMaterialId
  }
  if (filter.type) {
    clauses.push('m.type = @type')
    params.type = filter.type
  }
  const limit = Math.min(filter.limit ?? 300, 1000)
  const rows = sqlite
    .prepare(
      `SELECT m.*, p.name AS product_name, r.name AS material_name, r.unit AS material_unit
       FROM stock_movements m
       LEFT JOIN products p ON p.id = m.product_id
       LEFT JOIN raw_materials r ON r.id = m.raw_material_id
       WHERE ${clauses.join(' AND ')}
       ORDER BY m.movement_date DESC, m.created_at DESC
       LIMIT ${limit}`
    )
    .all(params) as Array<Record<string, unknown>>
  return rows.map((r) => ({
    id: r.id as string,
    type: r.type as MovementDto['type'],
    itemType: r.item_type as MovementDto['itemType'],
    itemName:
      (r.item_type === 'product' ? (r.product_name as string) : (r.material_name as string)) ??
      '(deleted item)',
    unit: r.item_type === 'product' ? 'pcs' : ((r.material_unit as string | null) ?? null),
    qty: Number(r.qty),
    direction: (r.direction as number) >= 0 ? 1 : -1,
    unitCostCentavos: (r.unit_cost_centavos as number | null) ?? null,
    reason: (r.reason as string | null) ?? null,
    refType: (r.ref_type as string | null) ?? null,
    refId: (r.ref_id as string | null) ?? null,
    movementDate: r.movement_date as string,
    user: r.user as string
  }))
}

export function inventorySummary(): InventorySummary {
  const { sqlite } = getDb()
  const activeProducts = (
    sqlite.prepare(`SELECT COUNT(*) c FROM products WHERE deleted = 0 AND active = 1`).get() as {
      c: number
    }
  ).c
  const finishedUnits = (
    sqlite
      .prepare(
        `SELECT COALESCE(SUM(qty * direction), 0) c FROM stock_movements
         WHERE deleted = 0 AND item_type = 'product'`
      )
      .get() as { c: number }
  ).c
  const lowMaterials = (
    sqlite
      .prepare(`SELECT COUNT(*) c FROM raw_materials WHERE deleted = 0 AND stock_qty <= reorder_level`)
      .get() as { c: number }
  ).c
  const materialValueCentavos = (
    sqlite
      .prepare(
        `SELECT COALESCE(SUM(ROUND(stock_qty * unit_cost_centavos)), 0) c
         FROM raw_materials WHERE deleted = 0`
      )
      .get() as { c: number }
  ).c
  return { activeProducts, finishedUnits: Number(finishedUnits), lowMaterials, materialValueCentavos }
}

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

function productName(input: ProductInput): string {
  const label = input.base === 'kamote' ? 'Kamote' : 'Taro'
  return `${label} ${input.flavor} ${input.packSize}`.trim()
}

export function createProduct(input: ProductInput): string {
  const { db } = getDb()
  const row = newRow()
  const imagePath = input.imageSourcePath ? importProductImage(input.imageSourcePath, row.id) : null
  db.insert(products)
    .values({
      ...row,
      name: productName(input),
      base: input.base,
      flavor: input.flavor,
      packSize: input.packSize,
      barcode: input.barcode ?? null,
      costCentavos: input.costCentavos,
      priceCentavos: input.priceCentavos,
      active: input.active ? 1 : 0,
      imagePath
    })
    .run()
  return row.id
}

export function updateProduct(id: string, input: ProductInput): void {
  const { db } = getDb()
  // image: import a new one, clear it, or leave the existing one untouched
  const existing = db.select().from(products).where(eq(products.id, id)).all()[0]
  let imagePatch: { imagePath?: string | null } = {}
  if (input.imageSourcePath) {
    imagePatch = { imagePath: importProductImage(input.imageSourcePath, id) }
  } else if (input.removeImage) {
    deleteProductImage(existing?.imagePath)
    imagePatch = { imagePath: null }
  }
  db.update(products)
    .set({
      name: productName(input),
      base: input.base,
      flavor: input.flavor,
      packSize: input.packSize,
      barcode: input.barcode ?? null,
      costCentavos: input.costCentavos,
      priceCentavos: input.priceCentavos,
      active: input.active ? 1 : 0,
      ...imagePatch,
      ...touched()
    })
    .where(and(eq(products.id, id), eq(products.deleted, 0)))
    .run()
}

export function softDeleteProduct(id: string): void {
  const { db } = getDb()
  db.update(products).set({ deleted: 1, ...touched() }).where(eq(products.id, id)).run()
}

export function createMaterial(input: RawMaterialInput): string {
  const { db } = getDb()
  const row = newRow()
  db.insert(rawMaterials)
    .values({
      ...row,
      name: input.name,
      category: input.category,
      unit: input.unit,
      stockQty: 0,
      unitCostCentavos: input.unitCostCentavos ?? 0,
      reorderLevel: input.reorderLevel
    })
    .run()
  return row.id
}

export function updateMaterial(id: string, input: RawMaterialInput): void {
  const { db } = getDb()
  db.update(rawMaterials)
    .set({
      name: input.name,
      category: input.category,
      unit: input.unit,
      reorderLevel: input.reorderLevel,
      ...(input.unitCostCentavos !== undefined ? { unitCostCentavos: input.unitCostCentavos } : {}),
      ...touched()
    })
    .where(and(eq(rawMaterials.id, id), eq(rawMaterials.deleted, 0)))
    .run()
}

export function softDeleteMaterial(id: string): void {
  const { db } = getDb()
  db.update(rawMaterials).set({ deleted: 1, ...touched() }).where(eq(rawMaterials.id, id)).run()
}

/**
 * Stock-in of a raw material. One transaction:
 *  - movement (purchase, +qty)
 *  - material stock += qty, unit cost = moving average
 *  - optional expense row under Raw Materials / Packaging
 */
export function purchaseMaterial(payload: PurchasePayload): { movementId: string } {
  const { db } = getDb()
  if (payload.qty <= 0) throw new Error('Quantity must be greater than zero')
  if (payload.unitCostCentavos < 0) throw new Error('Unit cost cannot be negative')

  return db.transaction((tx) => {
    const material = tx
      .select()
      .from(rawMaterials)
      .where(and(eq(rawMaterials.id, payload.materialId), eq(rawMaterials.deleted, 0)))
      .all()[0]
    if (!material) throw new Error('Raw material not found')

    const prevQty = material.stockQty
    const newQty = prevQty + payload.qty
    const newAvgCost =
      prevQty > 0
        ? Math.round(
            (prevQty * material.unitCostCentavos + payload.qty * payload.unitCostCentavos) / newQty
          )
        : payload.unitCostCentavos

    tx.update(rawMaterials)
      .set({ stockQty: newQty, unitCostCentavos: newAvgCost, ...touched() })
      .where(eq(rawMaterials.id, material.id))
      .run()

    let expenseId: string | null = null
    if (payload.logExpense) {
      const categoryName = material.category === 'Packaging' ? 'Packaging' : 'Raw Materials'
      const category = tx
        .select()
        .from(expenseCategories)
        .where(and(eq(expenseCategories.name, categoryName), eq(expenseCategories.deleted, 0)))
        .all()[0]
      if (category) {
        const expenseRow = newRow()
        expenseId = expenseRow.id
        tx.insert(expenses)
          .values({
            ...expenseRow,
            categoryId: category.id,
            description: `Stock-in: ${payload.qty} ${material.unit} ${material.name}`,
            expenseDate: dateToIso(payload.date),
            amountCentavos: Math.round(payload.qty * payload.unitCostCentavos),
            vendor: payload.vendor ?? null,
            notes: payload.notes ?? null
          })
          .run()
      }
    }

    const movementRow = newRow()
    tx.insert(stockMovements)
      .values({
        ...movementRow,
        type: 'purchase',
        itemType: 'raw_material',
        rawMaterialId: material.id,
        qty: payload.qty,
        direction: 1,
        unitCostCentavos: payload.unitCostCentavos,
        reason: payload.notes ?? (payload.vendor ? `Purchased from ${payload.vendor}` : null),
        refType: expenseId ? 'expenses' : null,
        refId: expenseId,
        movementDate: dateToIso(payload.date)
      })
      .run()

    return { movementId: movementRow.id }
  })
}

/** Manual adjustment / spoilage for either item type. Signed delta. */
export function adjustStock(payload: AdjustStockPayload): { movementId: string } {
  const { db } = getDb()
  if (payload.delta === 0) throw new Error('Quantity cannot be zero')
  if (payload.movementType === 'spoilage' && payload.delta > 0) {
    throw new Error('Spoilage always removes stock — use a negative quantity')
  }

  return db.transaction((tx) => {
    const direction = payload.delta > 0 ? 1 : -1
    const qty = Math.abs(payload.delta)
    let unitCost: number | null = null

    if (payload.itemType === 'raw_material') {
      const material = tx
        .select()
        .from(rawMaterials)
        .where(and(eq(rawMaterials.id, payload.itemId), eq(rawMaterials.deleted, 0)))
        .all()[0]
      if (!material) throw new Error('Raw material not found')
      const newQty = material.stockQty + payload.delta
      if (newQty < 0) {
        throw new Error(
          `Not enough stock: only ${material.stockQty} ${material.unit} of ${material.name} on hand`
        )
      }
      unitCost = material.unitCostCentavos
      tx.update(rawMaterials)
        .set({ stockQty: newQty, ...touched() })
        .where(eq(rawMaterials.id, material.id))
        .run()
    } else {
      const product = tx
        .select()
        .from(products)
        .where(and(eq(products.id, payload.itemId), eq(products.deleted, 0)))
        .all()[0]
      if (!product) throw new Error('Product not found')
      if (direction < 0) {
        const stock = listProductStock(payload.itemId)
        if (stock + payload.delta < 0) {
          throw new Error(`Not enough stock: only ${stock} pcs of ${product.name} on hand`)
        }
      }
      unitCost = product.costCentavos
    }

    const movementRow = newRow()
    tx.insert(stockMovements)
      .values({
        ...movementRow,
        type: payload.movementType,
        itemType: payload.itemType,
        productId: payload.itemType === 'product' ? payload.itemId : null,
        rawMaterialId: payload.itemType === 'raw_material' ? payload.itemId : null,
        qty,
        direction,
        unitCostCentavos: unitCost,
        reason: payload.reason ?? null,
        movementDate: dateToIso(payload.date)
      })
      .run()

    return { movementId: movementRow.id }
  })
}

export function listProductStock(productId: string): number {
  const { sqlite } = getDb()
  const row = sqlite
    .prepare(
      `SELECT COALESCE(SUM(qty * direction), 0) AS s FROM stock_movements
       WHERE deleted = 0 AND product_id = ?`
    )
    .get(productId) as { s: number }
  return Number(row.s)
}

// ---------------------------------------------------------------------------
// IPC registration
// ---------------------------------------------------------------------------

export function registerInventoryIpc(): void {
  handle<void, ProductDto[]>('products:list', () => listProducts())
  handle<ProductInput, { id: string }>('products:create', (input) => ({
    id: createProduct(input)
  }))
  handle<{ id: string; input: ProductInput }, void>('products:update', ({ id, input }) =>
    updateProduct(id, input)
  )
  handle<{ id: string }, void>('products:delete', ({ id }) => softDeleteProduct(id))

  handle<void, RawMaterialDto[]>('materials:list', () => listMaterials())
  handle<RawMaterialInput, { id: string }>('materials:create', (input) => ({
    id: createMaterial(input)
  }))
  handle<{ id: string; input: RawMaterialInput }, void>('materials:update', ({ id, input }) =>
    updateMaterial(id, input)
  )
  handle<{ id: string }, void>('materials:delete', ({ id }) => softDeleteMaterial(id))
  handle<PurchasePayload, { movementId: string }>('materials:purchase', (p) => purchaseMaterial(p))

  handle<AdjustStockPayload, { movementId: string }>('inventory:adjust', (p) => adjustStock(p))
  handle<MovementFilter, MovementDto[]>('movements:list', (f) => listMovements(f ?? {}))
  handle<void, InventorySummary>('inventory:summary', () => inventorySummary())
}
