import { and, eq } from 'drizzle-orm'
import type {
  ClientDto,
  ClientInput,
  ClientPaymentInput,
  ClientPaymentResult,
  CompleteDeliveryPayload,
  DeliveryDto,
  DeliveryInput,
  OrderDto,
  OrderInput,
  OrderStatus,
  PaymentInput,
  PaymentMethod,
  PaymentRecordDto,
  ReceivableDto,
  SaleDto,
  SaleInput,
  SaleItemDto,
  SaleItemInput,
  SalesFilter
} from '@shared/domain'
import { getDb, type AppDb } from '../db'
import {
  clients,
  deliveries,
  deliveryItems,
  orderItems,
  orders,
  payments,
  products,
  saleItems,
  sales,
  stockMovements
} from '../db/schema'
import { handle } from '../ipc'
import { consumeFefo } from './production'
import { listProductStock } from './inventory'
import { dateToIso, newRow, touched } from './common'

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

function docNo(prefix: string, table: string, dateYmd: string): string {
  const { sqlite } = getDb()
  const dayKey = dateYmd.replace(/-/g, '')
  const row = sqlite
    .prepare(`SELECT COUNT(*) c FROM ${table} WHERE ${table === 'sales' ? 'sale_no' : table === 'orders' ? 'order_no' : 'delivery_no'} LIKE ?`)
    .get(`${prefix}-${dayKey}-%`) as { c: number }
  return `${prefix}-${dayKey}-${String(row.c + 1).padStart(2, '0')}`
}

function validateItems(db: AppDb, items: SaleItemInput[], checkStock: boolean): void {
  if (items.length === 0) throw new Error('Add at least one item')
  for (const item of items) {
    if (item.qty <= 0) throw new Error('Item quantities must be more than zero')
    if (item.unitPriceCentavos < 0) throw new Error('Prices cannot be negative')
    const product = db
      .select()
      .from(products)
      .where(and(eq(products.id, item.productId), eq(products.deleted, 0)))
      .all()[0]
    if (!product) throw new Error('Product not found')
    if (checkStock) {
      const stock = listProductStock(item.productId)
      if (stock < item.qty) {
        throw new Error(`Not enough stock of ${product.name}: need ${item.qty}, only ${stock} pcs left`)
      }
    }
  }
}

/**
 * Core writer shared by direct sales and completed deliveries.
 * MUST run inside a transaction. Returns the sale id.
 * CORRECTNESS RULE: revenue recorded here is actual units sold × price —
 * ending stock never enters the calculation anywhere in this app.
 */
function insertSaleCore(
  tx: AppDb,
  args: {
    channel: 'pickup' | 'delivery'
    clientId: string | null
    deliveryId: string | null
    saleDateYmd: string
    items: SaleItemInput[]
    movementType: 'sale_out' | 'delivery_out'
    payment: { kind: 'paid' | 'utang' | 'partial'; amountCentavos?: number; method: string }
    notes?: string
  }
): { saleId: string; saleNo: string; totalCentavos: number } {
  if (args.payment.kind !== 'paid' && !args.clientId) {
    throw new Error('Utang / partial payment needs a client so the balance can be tracked')
  }

  const saleNo = docNo('S', 'sales', args.saleDateYmd)
  const saleRow = newRow()
  const movementDate = dateToIso(args.saleDateYmd)

  // Pass 1: FEFO allocation + totals (no child rows yet — sales row must exist
  // first because sale_items carries a foreign key to it).
  const lines: Array<{ item: SaleItemInput; lineTotal: number; cogs: number }> = []
  let total = 0
  let totalCogs = 0
  for (const item of args.items) {
    const lineTotal = item.qty * item.unitPriceCentavos
    const { totalCogsCentavos } = consumeFefo(tx, item.productId, item.qty)
    lines.push({ item, lineTotal, cogs: totalCogsCentavos })
    total += lineTotal
    totalCogs += totalCogsCentavos
  }

  let paid = 0
  if (args.payment.kind === 'paid') paid = total
  else if (args.payment.kind === 'partial') {
    paid = Math.max(0, Math.min(args.payment.amountCentavos ?? 0, total))
    if (paid === 0) throw new Error('Partial payment needs an amount above zero')
  }
  const paymentStatus = paid >= total ? 'paid' : paid > 0 ? 'partial' : 'unpaid'

  tx.insert(sales)
    .values({
      ...saleRow,
      saleNo,
      channel: args.channel,
      clientId: args.clientId,
      deliveryId: args.deliveryId,
      saleDate: movementDate,
      totalCentavos: total,
      cogsCentavos: totalCogs,
      paymentStatus,
      notes: args.notes ?? null
    })
    .run()

  // Pass 2: child rows
  for (const { item, lineTotal, cogs } of lines) {
    tx.insert(saleItems)
      .values({
        ...newRow(),
        saleId: saleRow.id,
        productId: item.productId,
        qty: item.qty,
        unitPriceCentavos: item.unitPriceCentavos,
        lineTotalCentavos: lineTotal,
        cogsCentavos: cogs
      })
      .run()

    tx.insert(stockMovements)
      .values({
        ...newRow(),
        type: args.movementType,
        itemType: 'product',
        productId: item.productId,
        qty: item.qty,
        direction: -1,
        unitCostCentavos: Math.round(cogs / item.qty),
        reason: `${args.movementType === 'delivery_out' ? 'Delivery' : 'Sale'} ${saleNo}`,
        refType: 'sales',
        refId: saleRow.id,
        movementDate
      })
      .run()
  }

  if (paid > 0) {
    tx.insert(payments)
      .values({
        ...newRow(),
        clientId: args.clientId,
        saleId: saleRow.id,
        amountCentavos: paid,
        method: args.payment.method,
        paymentDate: movementDate,
        notes: null
      })
      .run()
  }

  return { saleId: saleRow.id, saleNo, totalCentavos: total }
}

// ---------------------------------------------------------------------------
// Clients
// ---------------------------------------------------------------------------

export function listClients(): ClientDto[] {
  const { sqlite } = getDb()
  const rows = sqlite
    .prepare(
      `SELECT c.*,
        COALESCE((SELECT SUM(s.total_centavos) FROM sales s WHERE s.client_id = c.id AND s.deleted = 0), 0) AS total_sales,
        COALESCE((SELECT SUM(s.total_centavos) FROM sales s WHERE s.client_id = c.id AND s.deleted = 0), 0)
          - COALESCE((SELECT SUM(p.amount_centavos) FROM payments p WHERE p.client_id = c.id AND p.deleted = 0), 0) AS outstanding,
        (SELECT MAX(s.sale_date) FROM sales s WHERE s.client_id = c.id AND s.deleted = 0) AS last_sale
       FROM clients c WHERE c.deleted = 0 ORDER BY c.name`
    )
    .all() as Array<Record<string, unknown>>
  return rows.map((r) => ({
    id: r.id as string,
    name: r.name as string,
    contact: (r.contact as string | null) ?? null,
    address: (r.address as string | null) ?? null,
    notes: (r.notes as string | null) ?? null,
    outstandingCentavos: Number(r.outstanding ?? 0),
    totalSalesCentavos: Number(r.total_sales ?? 0),
    lastSaleAt: (r.last_sale as string | null) ?? null
  }))
}

export function createClient(input: ClientInput): string {
  const { db } = getDb()
  const row = newRow()
  db.insert(clients)
    .values({
      ...row,
      name: input.name,
      contact: input.contact ?? null,
      address: input.address ?? null,
      notes: input.notes ?? null
    })
    .run()
  return row.id
}

export function updateClient(id: string, input: ClientInput): void {
  const { db } = getDb()
  db.update(clients)
    .set({
      name: input.name,
      contact: input.contact ?? null,
      address: input.address ?? null,
      notes: input.notes ?? null,
      ...touched()
    })
    .where(and(eq(clients.id, id), eq(clients.deleted, 0)))
    .run()
}

export function softDeleteClient(id: string): void {
  const { db } = getDb()
  db.update(clients).set({ deleted: 1, ...touched() }).where(eq(clients.id, id)).run()
}

// ---------------------------------------------------------------------------
// Sales
// ---------------------------------------------------------------------------

export function createSale(input: SaleInput): { saleId: string; saleNo: string } {
  const { db } = getDb()
  if (input.channel === 'delivery' && !input.clientId) {
    throw new Error('A delivery needs a client — kailangan malaman kung sino ang bibigyan at pangalan sa resibo.')
  }
  return db.transaction((tx) => {
    validateItems(tx, input.items, true)
    const res = insertSaleCore(tx, {
      channel: input.channel,
      clientId: input.clientId ?? null,
      // 'delivery' sales still move stock as a normal sale (no separate
      // delivery record in the simplified flow), so use the sale_out movement.
      deliveryId: null,
      saleDateYmd: input.saleDate,
      items: input.items,
      movementType: 'sale_out',
      payment: input.payment,
      notes: input.notes
    })
    return { saleId: res.saleId, saleNo: res.saleNo }
  })
}

function hydrateSaleItems(saleIds: string[]): Map<string, SaleItemDto[]> {
  const { sqlite } = getDb()
  if (saleIds.length === 0) return new Map()
  const rows = sqlite
    .prepare(
      `SELECT si.*, p.name AS product_name FROM sale_items si
       JOIN products p ON p.id = si.product_id
       WHERE si.deleted = 0 AND si.sale_id IN (${saleIds.map(() => '?').join(',')})`
    )
    .all(...saleIds) as Array<Record<string, unknown>>
  const map = new Map<string, SaleItemDto[]>()
  for (const r of rows) {
    const list = map.get(r.sale_id as string) ?? []
    list.push({
      productId: r.product_id as string,
      productName: r.product_name as string,
      qty: r.qty as number,
      unitPriceCentavos: r.unit_price_centavos as number,
      lineTotalCentavos: r.line_total_centavos as number,
      cogsCentavos: r.cogs_centavos as number
    })
    map.set(r.sale_id as string, list)
  }
  return map
}

export function listSales(filter: SalesFilter = {}): SaleDto[] {
  const { sqlite } = getDb()
  const clauses = ['s.deleted = 0']
  const params: Record<string, unknown> = {}
  if (filter.channel) {
    clauses.push('s.channel = @channel')
    params.channel = filter.channel
  }
  if (filter.clientId) {
    clauses.push('s.client_id = @clientId')
    params.clientId = filter.clientId
  }
  if (filter.paymentStatus) {
    clauses.push('s.payment_status = @paymentStatus')
    params.paymentStatus = filter.paymentStatus
  }
  const limit = Math.min(filter.limit ?? 300, 1000)
  const rows = sqlite
    .prepare(
      `SELECT s.*, c.name AS client_name,
        COALESCE((SELECT SUM(p.amount_centavos) FROM payments p WHERE p.sale_id = s.id AND p.deleted = 0), 0) AS paid
       FROM sales s LEFT JOIN clients c ON c.id = s.client_id
       WHERE ${clauses.join(' AND ')}
       ORDER BY s.sale_date DESC, s.created_at DESC LIMIT ${limit}`
    )
    .all(params) as Array<Record<string, unknown>>
  const itemsBySale = hydrateSaleItems(rows.map((r) => r.id as string))
  return rows.map((r) => {
    const paid = Number(r.paid ?? 0)
    const total = r.total_centavos as number
    return {
      id: r.id as string,
      saleNo: r.sale_no as string,
      channel: r.channel as SaleDto['channel'],
      clientId: (r.client_id as string | null) ?? null,
      clientName: (r.client_name as string | null) ?? null,
      deliveryId: (r.delivery_id as string | null) ?? null,
      saleDate: r.sale_date as string,
      totalCentavos: total,
      cogsCentavos: r.cogs_centavos as number,
      paidCentavos: paid,
      balanceCentavos: Math.max(0, total - paid),
      paymentStatus: r.payment_status as SaleDto['paymentStatus'],
      notes: (r.notes as string | null) ?? null,
      items: itemsBySale.get(r.id as string) ?? []
    }
  })
}

export function recordPayment(input: PaymentInput): void {
  const { db } = getDb()
  if (input.amountCentavos <= 0) throw new Error('Payment must be more than zero')
  db.transaction((tx) => {
    const sale = tx
      .select()
      .from(sales)
      .where(and(eq(sales.id, input.saleId), eq(sales.deleted, 0)))
      .all()[0]
    if (!sale) throw new Error('Sale not found')

    tx.insert(payments)
      .values({
        ...newRow(),
        clientId: sale.clientId,
        saleId: sale.id,
        amountCentavos: input.amountCentavos,
        method: input.method,
        paymentDate: dateToIso(input.paymentDate),
        notes: input.notes ?? null
      })
      .run()

    const { sqlite } = getDb()
    const paidRow = sqlite
      .prepare(`SELECT COALESCE(SUM(amount_centavos), 0) p FROM payments WHERE sale_id = ? AND deleted = 0`)
      .get(sale.id) as { p: number }
    const status = paidRow.p >= sale.totalCentavos ? 'paid' : paidRow.p > 0 ? 'partial' : 'unpaid'
    tx.update(sales).set({ paymentStatus: status, ...touched() }).where(eq(sales.id, sale.id)).run()
  })
}

/**
 * Apply one lump-sum client payment across their unpaid sales, oldest first —
 * a sari-sari "bayad sa utang" that doesn't map to a single receipt. Each sale
 * still gets its own payment row (so per-sale history and status stay correct);
 * we just fill the oldest balances until the money runs out. Excess beyond the
 * client's total outstanding is not recorded (no advance/credit concept yet).
 */
export function recordClientPayment(input: ClientPaymentInput): ClientPaymentResult {
  const { db } = getDb()
  if (input.amountCentavos <= 0) throw new Error('Payment must be more than zero')
  return db.transaction((tx) => {
    const { sqlite } = getDb()
    const rows = sqlite
      .prepare(
        `SELECT s.id, s.sale_no, s.total_centavos AS total,
          COALESCE((SELECT SUM(p.amount_centavos) FROM payments p WHERE p.sale_id = s.id AND p.deleted = 0), 0) AS paid
         FROM sales s
         WHERE s.deleted = 0 AND s.client_id = @clientId AND s.payment_status != 'paid'
         ORDER BY s.sale_date ASC, s.created_at ASC`
      )
      .all({ clientId: input.clientId }) as Array<{
      id: string
      sale_no: string
      total: number
      paid: number
    }>

    let remaining = input.amountCentavos
    const allocations: ClientPaymentResult['allocations'] = []
    for (const r of rows) {
      if (remaining <= 0) break
      const balance = r.total - r.paid
      if (balance <= 0) continue
      const apply = Math.min(balance, remaining)
      tx.insert(payments)
        .values({
          ...newRow(),
          clientId: input.clientId,
          saleId: r.id,
          amountCentavos: apply,
          method: input.method,
          paymentDate: dateToIso(input.paymentDate),
          notes: input.notes ?? null
        })
        .run()
      const newPaid = r.paid + apply
      const status = newPaid >= r.total ? 'paid' : newPaid > 0 ? 'partial' : 'unpaid'
      tx.update(sales).set({ paymentStatus: status, ...touched() }).where(eq(sales.id, r.id)).run()
      allocations.push({
        saleId: r.id,
        saleNo: r.sale_no,
        appliedCentavos: apply,
        fullyPaid: status === 'paid'
      })
      remaining -= apply
    }

    const applied = input.amountCentavos - remaining
    if (applied <= 0) throw new Error('This client has no outstanding utang to pay off')
    return { appliedCentavos: applied, allocations }
  })
}

/** Every payment a client has made, across all their sales — for the audit
 *  trail in the transaction history (proof of when + how much was paid). */
export function listClientPayments(clientId: string): PaymentRecordDto[] {
  const { sqlite } = getDb()
  const rows = sqlite
    .prepare(
      `SELECT id, sale_id, amount_centavos, method, payment_date
       FROM payments WHERE client_id = ? AND deleted = 0
       ORDER BY payment_date ASC, created_at ASC`
    )
    .all(clientId) as Array<Record<string, unknown>>
  return rows.map((r) => ({
    id: r.id as string,
    saleId: r.sale_id as string,
    amountCentavos: r.amount_centavos as number,
    method: r.method as PaymentMethod,
    paymentDate: r.payment_date as string
  }))
}

export function listReceivables(): ReceivableDto[] {
  const { sqlite } = getDb()
  const rows = sqlite
    .prepare(
      `SELECT s.id, s.sale_no, s.client_id, c.name AS client_name, s.sale_date, s.total_centavos,
        COALESCE((SELECT SUM(p.amount_centavos) FROM payments p WHERE p.sale_id = s.id AND p.deleted = 0), 0) AS paid
       FROM sales s JOIN clients c ON c.id = s.client_id
       WHERE s.deleted = 0 AND s.payment_status != 'paid'
       ORDER BY s.sale_date ASC`
    )
    .all() as Array<Record<string, unknown>>
  return rows
    .map((r) => {
      const total = r.total_centavos as number
      const paid = Number(r.paid ?? 0)
      return {
        saleId: r.id as string,
        saleNo: r.sale_no as string,
        clientId: r.client_id as string,
        clientName: r.client_name as string,
        saleDate: r.sale_date as string,
        totalCentavos: total,
        paidCentavos: paid,
        balanceCentavos: Math.max(0, total - paid),
        daysOutstanding: Math.max(
          0,
          Math.floor((Date.now() - new Date(r.sale_date as string).getTime()) / 86_400_000)
        )
      }
    })
    .filter((r) => r.balanceCentavos > 0)
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

export function createOrder(input: OrderInput): { orderId: string; orderNo: string } {
  const { db } = getDb()
  return db.transaction((tx) => {
    validateItems(tx, input.items, false) // orders don't reserve stock
    const orderNo = docNo('O', 'orders', input.orderDate)
    const row = newRow()
    tx.insert(orders)
      .values({
        ...row,
        orderNo,
        clientId: input.clientId,
        status: 'confirmed',
        orderDate: dateToIso(input.orderDate),
        notes: input.notes ?? null
      })
      .run()
    for (const item of input.items) {
      tx.insert(orderItems)
        .values({
          ...newRow(),
          orderId: row.id,
          productId: item.productId,
          qty: item.qty,
          unitPriceCentavos: item.unitPriceCentavos,
          lineTotalCentavos: item.qty * item.unitPriceCentavos
        })
        .run()
    }
    return { orderId: row.id, orderNo }
  })
}

export function listOrders(): OrderDto[] {
  const { sqlite } = getDb()
  const rows = sqlite
    .prepare(
      `SELECT o.*, c.name AS client_name FROM orders o
       JOIN clients c ON c.id = o.client_id
       WHERE o.deleted = 0 ORDER BY o.order_date DESC, o.created_at DESC LIMIT 300`
    )
    .all() as Array<Record<string, unknown>>
  if (rows.length === 0) return []
  const ids = rows.map((r) => r.id as string)
  const itemRows = sqlite
    .prepare(
      `SELECT oi.*, p.name AS product_name FROM order_items oi
       JOIN products p ON p.id = oi.product_id
       WHERE oi.deleted = 0 AND oi.order_id IN (${ids.map(() => '?').join(',')})`
    )
    .all(...ids) as Array<Record<string, unknown>>
  const itemsByOrder = new Map<string, SaleItemDto[]>()
  for (const r of itemRows) {
    const list = itemsByOrder.get(r.order_id as string) ?? []
    list.push({
      productId: r.product_id as string,
      productName: r.product_name as string,
      qty: r.qty as number,
      unitPriceCentavos: r.unit_price_centavos as number,
      lineTotalCentavos: r.line_total_centavos as number,
      cogsCentavos: 0
    })
    itemsByOrder.set(r.order_id as string, list)
  }
  return rows.map((r) => {
    const items = itemsByOrder.get(r.id as string) ?? []
    return {
      id: r.id as string,
      orderNo: r.order_no as string,
      clientId: r.client_id as string,
      clientName: r.client_name as string,
      status: r.status as OrderStatus,
      orderDate: r.order_date as string,
      totalCentavos: items.reduce((s, i) => s + i.lineTotalCentavos, 0),
      notes: (r.notes as string | null) ?? null,
      items
    }
  })
}

export function setOrderStatus(orderId: string, status: OrderStatus): void {
  const { db } = getDb()
  db.update(orders)
    .set({ status, ...touched() })
    .where(and(eq(orders.id, orderId), eq(orders.deleted, 0)))
    .run()
}

// ---------------------------------------------------------------------------
// Deliveries
// ---------------------------------------------------------------------------

export function createDelivery(input: DeliveryInput): { deliveryId: string; deliveryNo: string } {
  const { db } = getDb()
  return db.transaction((tx) => {
    validateItems(tx, input.items, false) // stock is checked at completion
    const deliveryNo = docNo('D', 'deliveries', input.deliveryDate)
    const row = newRow()
    tx.insert(deliveries)
      .values({
        ...row,
        deliveryNo,
        clientId: input.clientId,
        orderId: input.orderId ?? null,
        saleId: null,
        deliveryDate: dateToIso(input.deliveryDate),
        status: 'pending',
        notes: input.notes ?? null
      })
      .run()
    for (const item of input.items) {
      tx.insert(deliveryItems)
        .values({
          ...newRow(),
          deliveryId: row.id,
          productId: item.productId,
          qty: item.qty,
          unitPriceCentavos: item.unitPriceCentavos,
          lineTotalCentavos: item.qty * item.unitPriceCentavos
        })
        .run()
    }
    return { deliveryId: row.id, deliveryNo }
  })
}

export function listDeliveries(): DeliveryDto[] {
  const { sqlite } = getDb()
  const rows = sqlite
    .prepare(
      `SELECT d.*, c.name AS client_name, o.order_no FROM deliveries d
       JOIN clients c ON c.id = d.client_id
       LEFT JOIN orders o ON o.id = d.order_id
       WHERE d.deleted = 0 ORDER BY d.delivery_date DESC, d.created_at DESC LIMIT 300`
    )
    .all() as Array<Record<string, unknown>>
  if (rows.length === 0) return []
  const ids = rows.map((r) => r.id as string)
  const itemRows = sqlite
    .prepare(
      `SELECT di.*, p.name AS product_name FROM delivery_items di
       JOIN products p ON p.id = di.product_id
       WHERE di.deleted = 0 AND di.delivery_id IN (${ids.map(() => '?').join(',')})`
    )
    .all(...ids) as Array<Record<string, unknown>>
  const itemsByDelivery = new Map<string, SaleItemDto[]>()
  for (const r of itemRows) {
    const list = itemsByDelivery.get(r.delivery_id as string) ?? []
    list.push({
      productId: r.product_id as string,
      productName: r.product_name as string,
      qty: r.qty as number,
      unitPriceCentavos: r.unit_price_centavos as number,
      lineTotalCentavos: r.line_total_centavos as number,
      cogsCentavos: 0
    })
    itemsByDelivery.set(r.delivery_id as string, list)
  }
  return rows.map((r) => {
    const items = itemsByDelivery.get(r.id as string) ?? []
    return {
      id: r.id as string,
      deliveryNo: r.delivery_no as string,
      clientId: r.client_id as string,
      clientName: r.client_name as string,
      orderId: (r.order_id as string | null) ?? null,
      orderNo: (r.order_no as string | null) ?? null,
      saleId: (r.sale_id as string | null) ?? null,
      deliveryDate: r.delivery_date as string,
      status: r.status as DeliveryDto['status'],
      totalCentavos: items.reduce((s, i) => s + i.lineTotalCentavos, 0),
      notes: (r.notes as string | null) ?? null,
      items
    }
  })
}

/**
 * Completing a delivery IS the sale (channel 'delivery'): stock moves out
 * (delivery_out), FEFO COGS is captured, and receivables update per payment.
 */
export function completeDelivery(payload: CompleteDeliveryPayload): { saleNo: string } {
  const { db } = getDb()
  return db.transaction((tx) => {
    const delivery = tx
      .select()
      .from(deliveries)
      .where(and(eq(deliveries.id, payload.deliveryId), eq(deliveries.deleted, 0)))
      .all()[0]
    if (!delivery) throw new Error('Delivery not found')
    if (delivery.status !== 'pending') throw new Error('Only pending deliveries can be completed')

    const items = tx
      .select()
      .from(deliveryItems)
      .where(and(eq(deliveryItems.deliveryId, delivery.id), eq(deliveryItems.deleted, 0)))
      .all()
      .map((i) => ({ productId: i.productId, qty: i.qty, unitPriceCentavos: i.unitPriceCentavos }))

    validateItems(tx, items, true)

    const dateYmd = delivery.deliveryDate.slice(0, 10)
    const res = insertSaleCore(tx, {
      channel: 'delivery',
      clientId: delivery.clientId,
      deliveryId: delivery.id,
      saleDateYmd: dateYmd,
      items,
      movementType: 'delivery_out',
      payment: payload.payment,
      notes: delivery.notes ?? undefined
    })

    tx.update(deliveries)
      .set({ status: 'delivered', saleId: res.saleId, ...touched() })
      .where(eq(deliveries.id, delivery.id))
      .run()

    if (delivery.orderId) {
      tx.update(orders)
        .set({ status: 'fulfilled', ...touched() })
        .where(eq(orders.id, delivery.orderId))
        .run()
    }

    return { saleNo: res.saleNo }
  })
}

export function cancelDelivery(deliveryId: string): void {
  const { db } = getDb()
  const delivery = db
    .select()
    .from(deliveries)
    .where(and(eq(deliveries.id, deliveryId), eq(deliveries.deleted, 0)))
    .all()[0]
  if (!delivery) throw new Error('Delivery not found')
  if (delivery.status !== 'pending') throw new Error('Only pending deliveries can be cancelled')
  db.update(deliveries)
    .set({ status: 'cancelled', ...touched() })
    .where(eq(deliveries.id, deliveryId))
    .run()
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------

export function registerSalesIpc(): void {
  handle<void, ClientDto[]>('clients:list', () => listClients())
  handle<ClientInput, { id: string }>('clients:create', (i) => ({ id: createClient(i) }))
  handle<{ id: string; input: ClientInput }, void>('clients:update', ({ id, input }) =>
    updateClient(id, input)
  )
  handle<{ id: string }, void>('clients:delete', ({ id }) => softDeleteClient(id))

  handle<SaleInput, { saleId: string; saleNo: string }>('sales:create', (i) => createSale(i))
  handle<SalesFilter, SaleDto[]>('sales:list', (f) => listSales(f ?? {}))
  handle<PaymentInput, void>('payments:record', (i) => recordPayment(i))
  handle<ClientPaymentInput, ClientPaymentResult>('payments:record-client', (i) =>
    recordClientPayment(i)
  )
  handle<{ clientId: string }, PaymentRecordDto[]>('payments:list-for-client', ({ clientId }) =>
    listClientPayments(clientId)
  )
  handle<void, ReceivableDto[]>('receivables:list', () => listReceivables())

  handle<OrderInput, { orderId: string; orderNo: string }>('orders:create', (i) => createOrder(i))
  handle<void, OrderDto[]>('orders:list', () => listOrders())
  handle<{ id: string; status: OrderStatus }, void>('orders:set-status', ({ id, status }) =>
    setOrderStatus(id, status)
  )

  handle<DeliveryInput, { deliveryId: string; deliveryNo: string }>('deliveries:create', (i) =>
    createDelivery(i)
  )
  handle<void, DeliveryDto[]>('deliveries:list', () => listDeliveries())
  handle<CompleteDeliveryPayload, { saleNo: string }>('deliveries:complete', (p) =>
    completeDelivery(p)
  )
  handle<{ id: string }, void>('deliveries:cancel', ({ id }) => cancelDelivery(id))
}
