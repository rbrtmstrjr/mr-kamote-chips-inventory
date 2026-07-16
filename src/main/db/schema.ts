/**
 * Drizzle schema — single source of truth for TypeScript types.
 * Mirrors the SQL in migrations.ts (which is what actually creates tables).
 *
 * Conventions (per spec):
 *  - id: client-generated UUID (TEXT) — records are created offline
 *  - created_at / updated_at: ISO-8601 UTC strings
 *  - deleted: soft-delete tombstone (0/1)
 *  - dirty: needs push to Supabase (0/1)
 *  - money: integer centavos; shares: integer basis points
 */
import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core'

const common = {
  id: text('id').primaryKey(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  deleted: integer('deleted').notNull().default(0),
  dirty: integer('dirty').notNull().default(1)
}

/** Key-value settings store (business info, reserve %, …) — synced. */
export const appSettings = sqliteTable('app_settings', {
  ...common,
  key: text('key').notNull().unique(),
  value: text('value').notNull()
})

/** Machine-local state (sync bookkeeping, credentials, PIN hash) — NEVER synced. */
export const localState = sqliteTable('local_state', {
  key: text('key').primaryKey(),
  value: text('value').notNull()
})

export const products = sqliteTable('products', {
  ...common,
  name: text('name').notNull(),
  base: text('base').notNull(), // 'kamote' | 'taro'
  flavor: text('flavor').notNull(),
  packSize: text('pack_size').notNull(), // e.g. "70g"
  barcode: text('barcode'),
  costCentavos: integer('cost_centavos').notNull().default(0),
  priceCentavos: integer('price_centavos').notNull().default(0),
  active: integer('active').notNull().default(1),
  imagePath: text('image_path') // local filename only; image file lives on disk
})

export const rawMaterials = sqliteTable('raw_materials', {
  ...common,
  name: text('name').notNull(),
  category: text('category').notNull(), // Raw Produce | Cooking Supplies | Seasoning | Packaging
  unit: text('unit').notNull(), // kg | L | pcs | roll
  stockQty: real('stock_qty').notNull().default(0),
  unitCostCentavos: integer('unit_cost_centavos').notNull().default(0),
  reorderLevel: real('reorder_level').notNull().default(0)
})

export const productionBatches = sqliteTable('production_batches', {
  ...common,
  batchNo: text('batch_no').notNull(),
  productId: text('product_id').notNull(),
  qtyProduced: integer('qty_produced').notNull(),
  qtyRemaining: integer('qty_remaining').notNull(), // decremented FEFO on sale/delivery
  productionDate: text('production_date').notNull(),
  expiryDate: text('expiry_date'),
  batchCostCentavos: integer('batch_cost_centavos').notNull().default(0),
  costPerUnitCentavos: integer('cost_per_unit_centavos').notNull().default(0),
  notes: text('notes')
})

export const batchMaterials = sqliteTable('batch_materials', {
  ...common,
  batchId: text('batch_id').notNull(),
  rawMaterialId: text('raw_material_id').notNull(),
  qtyUsed: real('qty_used').notNull(),
  unitCostCentavos: integer('unit_cost_centavos').notNull().default(0), // snapshot at production time
  lineCostCentavos: integer('line_cost_centavos').notNull().default(0)
})

/** Single in/out ledger — the audit trail for every stock event. */
export const stockMovements = sqliteTable('stock_movements', {
  ...common,
  type: text('type').notNull(), // purchase | production_in | production_consume | sale_out | delivery_out | spoilage | adjustment
  itemType: text('item_type').notNull(), // product | raw_material
  productId: text('product_id'),
  rawMaterialId: text('raw_material_id'),
  batchId: text('batch_id'),
  qty: real('qty').notNull(), // always positive; sign comes from direction
  direction: integer('direction').notNull(), // +1 in, -1 out
  unitCostCentavos: integer('unit_cost_centavos'),
  reason: text('reason'),
  refType: text('ref_type'), // source document table, e.g. 'sales', 'deliveries', 'production_batches', 'expenses'
  refId: text('ref_id'),
  movementDate: text('movement_date').notNull(),
  user: text('user').notNull().default('owner')
})

export const clients = sqliteTable('clients', {
  ...common,
  name: text('name').notNull(),
  contact: text('contact'),
  address: text('address'),
  notes: text('notes')
})

export const orders = sqliteTable('orders', {
  ...common,
  orderNo: text('order_no').notNull(),
  clientId: text('client_id').notNull(),
  status: text('status').notNull().default('draft'), // draft | confirmed | fulfilled | cancelled
  orderDate: text('order_date').notNull(),
  notes: text('notes')
})

export const orderItems = sqliteTable('order_items', {
  ...common,
  orderId: text('order_id').notNull(),
  productId: text('product_id').notNull(),
  qty: integer('qty').notNull(),
  unitPriceCentavos: integer('unit_price_centavos').notNull(),
  lineTotalCentavos: integer('line_total_centavos').notNull()
})

export const deliveries = sqliteTable('deliveries', {
  ...common,
  deliveryNo: text('delivery_no').notNull(),
  clientId: text('client_id').notNull(),
  orderId: text('order_id'),
  saleId: text('sale_id'), // sale generated when the delivery is completed
  deliveryDate: text('delivery_date').notNull(),
  status: text('status').notNull().default('pending'), // pending | delivered | cancelled
  notes: text('notes')
})

export const deliveryItems = sqliteTable('delivery_items', {
  ...common,
  deliveryId: text('delivery_id').notNull(),
  productId: text('product_id').notNull(),
  qty: integer('qty').notNull(),
  unitPriceCentavos: integer('unit_price_centavos').notNull(),
  lineTotalCentavos: integer('line_total_centavos').notNull()
})

/**
 * Revenue source of truth. CORRECTNESS RULE: revenue = actual units sold ×
 * selling price — never derived from leftover/ending stock.
 */
export const sales = sqliteTable('sales', {
  ...common,
  saleNo: text('sale_no').notNull(),
  channel: text('channel').notNull(), // stall | online | delivery
  clientId: text('client_id'),
  deliveryId: text('delivery_id'),
  saleDate: text('sale_date').notNull(),
  totalCentavos: integer('total_centavos').notNull().default(0),
  cogsCentavos: integer('cogs_centavos').notNull().default(0), // FEFO batch cost snapshot
  paymentStatus: text('payment_status').notNull().default('paid'), // paid | partial | unpaid (utang)
  notes: text('notes')
})

export const saleItems = sqliteTable('sale_items', {
  ...common,
  saleId: text('sale_id').notNull(),
  productId: text('product_id').notNull(),
  qty: integer('qty').notNull(),
  unitPriceCentavos: integer('unit_price_centavos').notNull(),
  lineTotalCentavos: integer('line_total_centavos').notNull(),
  cogsCentavos: integer('cogs_centavos').notNull().default(0)
})

export const payments = sqliteTable('payments', {
  ...common,
  clientId: text('client_id'),
  saleId: text('sale_id'),
  amountCentavos: integer('amount_centavos').notNull(),
  method: text('method').notNull().default('cash'), // cash | gcash | bank | other
  paymentDate: text('payment_date').notNull(),
  notes: text('notes')
})

export const expenseCategories = sqliteTable('expense_categories', {
  ...common,
  name: text('name').notNull(),
  grp: text('grp').notNull(), // Direct/COGS | Labor | Logistics | Overhead | Marketing/Selling | Other Operating
  isCogs: integer('is_cogs').notNull().default(0), // purchases flowing through inventory — excluded from OpEx in P&L
  sortOrder: integer('sort_order').notNull().default(0)
})

export const expenses = sqliteTable('expenses', {
  ...common,
  categoryId: text('category_id').notNull(),
  description: text('description').notNull(),
  expenseDate: text('expense_date').notNull(),
  amountCentavos: integer('amount_centavos').notNull(),
  vendor: text('vendor'),
  notes: text('notes')
})

export const investorTiers = sqliteTable('investor_tiers', {
  ...common,
  tierNo: integer('tier_no').notNull(),
  name: text('name').notNull(),
  minInvestmentCentavos: integer('min_investment_centavos').notNull(),
  equityBps: integer('equity_bps').notNull(),
  termMonths: integer('term_months'), // null = custom
  perks: text('perks'),
  description: text('description')
})

export const investors = sqliteTable('investors', {
  ...common,
  name: text('name').notNull(),
  contact: text('contact'),
  tierId: text('tier_id').notNull(),
  equityBps: integer('equity_bps').notNull(), // copied from tier; editable for custom (Kamote King)
  joinDate: text('join_date').notNull(),
  termStart: text('term_start').notNull(),
  termEnd: text('term_end'),
  status: text('status').notNull().default('active'), // active | bought_back | exited
  notes: text('notes'),
  imagePath: text('image_path') // local filename; file lives under userData/product-images
})

export const investments = sqliteTable('investments', {
  ...common,
  investorId: text('investor_id').notNull(),
  amountCentavos: integer('amount_centavos').notNull(),
  investDate: text('invest_date').notNull(),
  notes: text('notes')
})

export const distributionRuns = sqliteTable('distribution_runs', {
  ...common,
  month: text('month').notNull(), // 'YYYY-MM'
  netProfitCentavos: integer('net_profit_centavos').notNull(),
  mangyanBps: integer('mangyan_bps').notNull().default(500), // fixed 5%, snapshotted per run
  reserveBps: integer('reserve_bps').notNull().default(500), // configurable, snapshotted per run
  status: text('status').notNull().default('draft'), // draft | final
  notes: text('notes')
})

export const profitDistributions = sqliteTable('profit_distributions', {
  ...common,
  runId: text('run_id').notNull(),
  partyType: text('party_type').notNull(), // mangyan_fund | reserve | investor | owner
  investorId: text('investor_id'),
  shareBps: integer('share_bps').notNull(),
  amountCentavos: integer('amount_centavos').notNull(),
  paid: integer('paid').notNull().default(0),
  paidDate: text('paid_date'),
  notes: text('notes')
})

/** Production workers paid via payroll. */
export const workers = sqliteTable('workers', {
  ...common,
  name: text('name').notNull(),
  role: text('role'),
  rateCentavos: integer('rate_centavos').notNull().default(0),
  rateType: text('rate_type').notNull().default('daily'), // daily | monthly
  employmentType: text('employment_type').notNull().default('fulltime'), // fulltime | parttime
  active: integer('active').notNull().default(1),
  imagePath: text('image_path') // local filename; file lives under userData/product-images
})

/** Each payroll payment; creates a linked expense under Labor / Sahod. */
export const payrollEntries = sqliteTable('payroll_entries', {
  ...common,
  workerId: text('worker_id').notNull(),
  payDate: text('pay_date').notNull(),
  periodLabel: text('period_label'),
  amountCentavos: integer('amount_centavos').notNull(),
  expenseId: text('expense_id'), // the Labor/Sahod expense this created
  notes: text('notes')
})

/** All syncable tables, keyed by their SQL name — used by sync + dirty counts. */
export const SYNC_TABLES = {
  app_settings: appSettings,
  products,
  raw_materials: rawMaterials,
  production_batches: productionBatches,
  batch_materials: batchMaterials,
  stock_movements: stockMovements,
  clients,
  orders,
  order_items: orderItems,
  deliveries,
  delivery_items: deliveryItems,
  sales,
  sale_items: saleItems,
  payments,
  expense_categories: expenseCategories,
  expenses,
  investor_tiers: investorTiers,
  investors,
  investments,
  distribution_runs: distributionRuns,
  profit_distributions: profitDistributions,
  workers,
  payroll_entries: payrollEntries
} as const

export type SyncTableName = keyof typeof SYNC_TABLES
