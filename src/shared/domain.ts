/** DTOs crossing the IPC bridge for domain modules. */

// ---------------------------------------------------------------- inventory
export type ProductBase = 'kamote' | 'taro'

export interface ProductDto {
  id: string
  name: string
  base: ProductBase
  flavor: string
  packSize: string
  barcode: string | null
  costCentavos: number
  priceCentavos: number
  active: boolean
  /** current finished-goods stock from the movements ledger */
  stockQty: number
  /** local image filename (image lives on disk, not in the DB); null if none */
  imageFile: string | null
  updatedAt: string
}

export interface ProductInput {
  base: ProductBase
  flavor: string
  packSize: string
  barcode?: string | null
  costCentavos: number
  priceCentavos: number
  active: boolean
  /** absolute path of a newly picked image to import (resized + copied to disk) */
  imageSourcePath?: string
  /** clear the existing product image */
  removeImage?: boolean
}

export interface RawMaterialDto {
  id: string
  name: string
  category: string
  unit: string
  stockQty: number
  unitCostCentavos: number
  reorderLevel: number
  stockValueCentavos: number
  /** at or below reorder level */
  low: boolean
  updatedAt: string
}

export interface RawMaterialInput {
  name: string
  category: string
  unit: string
  reorderLevel: number
  unitCostCentavos?: number
}

export type MovementType =
  | 'purchase'
  | 'production_in'
  | 'production_consume'
  | 'sale_out'
  | 'delivery_out'
  | 'spoilage'
  | 'adjustment'

export interface MovementDto {
  id: string
  type: MovementType
  itemType: 'product' | 'raw_material'
  itemName: string
  unit: string | null
  qty: number
  direction: 1 | -1
  unitCostCentavos: number | null
  reason: string | null
  refType: string | null
  refId: string | null
  movementDate: string
  user: string
}

export interface MovementFilter {
  itemType?: 'product' | 'raw_material'
  productId?: string
  rawMaterialId?: string
  type?: MovementType
  limit?: number
}

export interface PurchasePayload {
  materialId: string
  qty: number
  unitCostCentavos: number
  vendor?: string
  date: string // yyyy-MM-dd
  notes?: string
  /** also record it under Expenses (Raw Materials / Packaging) */
  logExpense: boolean
}

export interface AdjustStockPayload {
  itemType: 'product' | 'raw_material'
  itemId: string
  /** signed quantity: positive = stock in, negative = stock out */
  delta: number
  movementType: 'adjustment' | 'spoilage'
  reason?: string
  date: string // yyyy-MM-dd
}

export interface InventorySummary {
  activeProducts: number
  finishedUnits: number
  lowMaterials: number
  materialValueCentavos: number
}

// ---------------------------------------------------------------- payroll
export type RateType = 'daily' | 'monthly'
export type EmploymentType = 'fulltime' | 'parttime'

export interface WorkerDto {
  id: string
  name: string
  role: string | null
  rateCentavos: number
  rateType: RateType
  employmentType: EmploymentType
  active: boolean
  totalPaidCentavos: number
  /** local photo filename (null = none); resolve via media:image */
  imageFile: string | null
  /** row updated_at — used to bust the image cache when the photo changes */
  updatedAt: string
}

export interface WorkerInput {
  name: string
  role?: string
  rateCentavos?: number
  rateType: RateType
  employmentType: EmploymentType
  active: boolean
  /** absolute path of a picked image to import on save */
  imageSourcePath?: string
  /** true to clear the existing photo */
  removeImage?: boolean
}

export interface PayrollEntryDto {
  id: string
  workerId: string
  workerName: string
  payDate: string
  periodLabel: string | null
  amountCentavos: number
  expenseId: string | null
  notes: string | null
}

export interface PayrollInput {
  workerId: string
  payDate: string // yyyy-MM-dd
  periodLabel?: string
  amountCentavos: number
  notes?: string
}

export interface PayrollSummary {
  activeWorkers: number
  paidThisMonthCentavos: number
}

// ---------------------------------------------------------------- production
export interface BatchMaterialLineInput {
  materialId: string
  qtyUsed: number
}

export interface BatchInput {
  productId: string
  qtyProduced: number
  productionDate: string // yyyy-MM-dd
  expiryDate: string | null // yyyy-MM-dd
  materials: BatchMaterialLineInput[]
  notes?: string
}

export type BatchStatus = 'fresh' | 'near_expiry' | 'expired' | 'consumed'

export interface BatchDto {
  id: string
  batchNo: string
  productId: string
  productName: string
  qtyProduced: number
  qtyRemaining: number
  productionDate: string
  expiryDate: string | null
  daysToExpiry: number | null
  status: BatchStatus
  batchCostCentavos: number
  costPerUnitCentavos: number
  notes: string | null
  materials: Array<{
    materialId: string
    materialName: string
    unit: string
    qtyUsed: number
    unitCostCentavos: number
    lineCostCentavos: number
  }>
}

export interface ProductionSummary {
  batchesThisMonth: number
  unitsThisMonth: number
  nearExpiryCount: number
  expiredCount: number
}

/** Days before expiry when a batch counts as "near expiry". */
export const NEAR_EXPIRY_DAYS = 14

// ---------------------------------------------------------------- order-to-cash
export interface ClientDto {
  id: string
  name: string
  contact: string | null
  address: string | null
  notes: string | null
  outstandingCentavos: number
  totalSalesCentavos: number
  lastSaleAt: string | null
}

export interface ClientInput {
  name: string
  contact?: string
  address?: string
  notes?: string
}

/**
 * Fulfillment method for a sale — how the goods reached the customer.
 * (Stored in the `channel` column for backwards compatibility.)
 *   pickup   — customer got it at the stall/store
 *   delivery — we brought it to a named client
 */
export type SaleChannel = 'pickup' | 'delivery'
export type PaymentStatus = 'paid' | 'partial' | 'unpaid'
export type PaymentMethod = 'cash' | 'gcash' | 'bank' | 'other'

export interface SaleItemInput {
  productId: string
  qty: number
  unitPriceCentavos: number
}

export interface SaleInput {
  channel: SaleChannel
  clientId?: string | null
  saleDate: string // yyyy-MM-dd
  items: SaleItemInput[]
  payment: {
    kind: 'paid' | 'utang' | 'partial'
    amountCentavos?: number
    method: PaymentMethod
  }
  notes?: string
}

export interface SaleItemDto {
  productId: string
  productName: string
  qty: number
  unitPriceCentavos: number
  lineTotalCentavos: number
  cogsCentavos: number
}

export interface SaleDto {
  id: string
  saleNo: string
  channel: SaleChannel
  clientId: string | null
  clientName: string | null
  deliveryId: string | null
  saleDate: string
  totalCentavos: number
  cogsCentavos: number
  paidCentavos: number
  balanceCentavos: number
  paymentStatus: PaymentStatus
  notes: string | null
  items: SaleItemDto[]
}

export interface SalesFilter {
  channel?: SaleChannel
  clientId?: string
  paymentStatus?: PaymentStatus
  limit?: number
}

export type OrderStatus = 'draft' | 'confirmed' | 'fulfilled' | 'cancelled'

export interface OrderInput {
  clientId: string
  orderDate: string
  items: SaleItemInput[]
  notes?: string
}

export interface OrderDto {
  id: string
  orderNo: string
  clientId: string
  clientName: string
  status: OrderStatus
  orderDate: string
  totalCentavos: number
  notes: string | null
  items: SaleItemDto[]
}

export type DeliveryStatus = 'pending' | 'delivered' | 'cancelled'

export interface DeliveryInput {
  clientId: string
  orderId?: string | null
  deliveryDate: string
  items: SaleItemInput[]
  notes?: string
}

export interface DeliveryDto {
  id: string
  deliveryNo: string
  clientId: string
  clientName: string
  orderId: string | null
  orderNo: string | null
  saleId: string | null
  deliveryDate: string
  status: DeliveryStatus
  totalCentavos: number
  notes: string | null
  items: SaleItemDto[]
}

export interface CompleteDeliveryPayload {
  deliveryId: string
  payment: {
    kind: 'paid' | 'utang' | 'partial'
    amountCentavos?: number
    method: PaymentMethod
  }
}

export interface PaymentInput {
  saleId: string
  amountCentavos: number
  method: PaymentMethod
  paymentDate: string
  notes?: string
}

/** A single lump-sum payment from a client, spread across their unpaid sales. */
export interface ClientPaymentInput {
  clientId: string
  amountCentavos: number
  method: PaymentMethod
  paymentDate: string
  notes?: string
}

export interface ClientPaymentAllocation {
  saleId: string
  saleNo: string
  appliedCentavos: number
  /** true if this payment settled the sale in full */
  fullyPaid: boolean
}

export interface ClientPaymentResult {
  /** how much of the entered amount was actually applied (≤ outstanding) */
  appliedCentavos: number
  allocations: ClientPaymentAllocation[]
}

/** One recorded payment against a sale — the "when + how much" audit trail. */
export interface PaymentRecordDto {
  id: string
  saleId: string
  amountCentavos: number
  method: PaymentMethod
  paymentDate: string
}

export interface ReceivableDto {
  saleId: string
  saleNo: string
  clientId: string
  clientName: string
  saleDate: string
  totalCentavos: number
  paidCentavos: number
  balanceCentavos: number
  daysOutstanding: number
}

export interface InvoiceInfo {
  html: string
  suggestedFileName: string
}

// ---------------------------------------------------------------- expenses
export interface ExpenseCategoryDto {
  id: string
  name: string
  grp: string
  isCogs: boolean
  sortOrder: number
}

export interface ExpenseDto {
  id: string
  categoryId: string
  categoryName: string
  categoryGroup: string
  isCogs: boolean
  description: string
  expenseDate: string
  amountCentavos: number
  vendor: string | null
  notes: string | null
}

export interface ExpenseInput {
  categoryId: string
  description: string
  expenseDate: string // yyyy-MM-dd
  amountCentavos: number
  vendor?: string
  notes?: string
}

export interface ExpensesFilter {
  /** 'YYYY-MM' — omit for all */
  month?: string
  categoryId?: string
  limit?: number
}

export interface ExpenseSummary {
  monthTotalCentavos: number
  monthCount: number
  topCategoryName: string | null
  topCategoryCentavos: number
  byGroup: Array<{ grp: string; totalCentavos: number }>
}

// ---------------------------------------------------------------- P&L engine
/**
 * Monthly P&L. CORRECTNESS RULES (from the spec):
 *  1. Revenue = actual units SOLD × selling price. Ending/leftover stock is
 *     never part of revenue.
 *  2. COGS = batch cost of the units sold (FEFO snapshots), kept separate
 *     from operating expenses. Expense categories flagged is_cogs (raw
 *     material / packaging purchases) are EXCLUDED from OpEx because that
 *     spend reaches the P&L through COGS when units sell.
 */
export interface PnlReport {
  month: string // 'YYYY-MM'
  revenueCentavos: number
  cogsCentavos: number
  grossProfitCentavos: number
  /** basis points, e.g. 4500 = 45.0% (0 when no revenue) */
  grossMarginBps: number
  opexCentavos: number
  opexByGroup: Array<{ grp: string; totalCentavos: number }>
  netProfitCentavos: number
  netMarginBps: number
  unitsSold: number
  salesByChannel: Array<{ channel: SaleChannel; totalCentavos: number; count: number }>
  /** is_cogs purchases logged this month — shown for transparency, not in OpEx */
  inventoryPurchasesCentavos: number
}

// ---------------------------------------------------------------- investors
export interface TierDto {
  id: string
  tierNo: number
  name: string
  minInvestmentCentavos: number
  equityBps: number
  termMonths: number | null
  perks: string | null
  description: string | null
}

export type InvestorStatus = 'active' | 'bought_back' | 'exited'

export interface InvestorDto {
  id: string
  name: string
  contact: string | null
  tierId: string
  tierName: string
  tierNo: number
  equityBps: number
  joinDate: string
  termStart: string
  termEnd: string | null
  /** days until term end; negative = past due; null = custom/no term */
  daysToTermEnd: number | null
  status: InvestorStatus
  notes: string | null
  totalInvestedCentavos: number
  distributedCentavos: number
  unpaidDistributionsCentavos: number
  /** indicative buyback = invested × (1 + premium) */
  buybackIndicativeCentavos: number
  /** local photo filename (null = none); resolve to a data URL via media:image */
  imageFile: string | null
  /** row updated_at — used to bust the image cache when the photo changes */
  updatedAt: string
}

export interface InvestorInput {
  name: string
  contact?: string
  tierId: string
  /** override for custom tiers (Kamote King); defaults to tier equity */
  equityBps?: number
  joinDate: string // yyyy-MM-dd
  initialInvestmentCentavos: number
  notes?: string
  /** absolute path of a picked image to import on save */
  imageSourcePath?: string
}

/** Editable details of an existing investor (not tier/equity/investment). */
export interface InvestorPatch {
  name: string
  contact?: string
  notes?: string
  imageSourcePath?: string
  removeImage?: boolean
}

export interface InvestmentDto {
  id: string
  investorId: string
  amountCentavos: number
  investDate: string
  notes: string | null
}

/** One row in an investor's unified history — capital in, or profit income. */
export interface InvestorLedgerEntry {
  id: string
  kind: 'capital' | 'income'
  date: string // yyyy-MM-dd
  label: string
  amountCentavos: number
  /** income only: true = paid out, false = still owed; null for capital */
  paid: boolean | null
  /** income only: the distribution month 'YYYY-MM'; null for capital */
  month: string | null
}

export interface InvestmentInput {
  investorId: string
  amountCentavos: number
  investDate: string
  notes?: string
}

/** Spec: meter = Σ active investor equity + Mangyan 5% + Reserve 5% */
export interface EquityMeter {
  mangyanBps: number
  reserveBps: number
  investorsBps: number
  totalBps: number
  remainingBps: number
  warnBps: number
  nearCeiling: boolean
  overAllocated: boolean
}

export type DistributionPartyType = 'mangyan_fund' | 'reserve' | 'investor' | 'owner'

export interface DistributionLineDto {
  id: string
  partyType: DistributionPartyType
  investorId: string | null
  partyName: string
  shareBps: number
  amountCentavos: number
  paid: boolean
  paidDate: string | null
}

export interface DistributionRunDto {
  id: string
  month: string
  netProfitCentavos: number
  mangyanBps: number
  reserveBps: number
  status: 'draft' | 'final'
  totalDistributedCentavos: number
  lines: DistributionLineDto[]
}

export interface DistributionPreview {
  month: string
  netProfitCentavos: number
  lines: Array<{
    partyType: DistributionPartyType
    investorId: string | null
    partyName: string
    shareBps: number
    amountCentavos: number
  }>
  alreadyRun: boolean
}

export interface InvestorSummary {
  activeInvestors: number
  capitalRaisedCentavos: number
  mangyanFundCumulativeCentavos: number
  lastRunMonth: string | null
  lastRunStatus: string | null
  meter: EquityMeter
  buybackPremiumBps: number
}

// ---------------------------------------------------------------- dashboard & reports
export interface MonthTrendPoint {
  month: string // 'YYYY-MM'
  revenueCentavos: number
  netProfitCentavos: number
}

export interface DashboardSummary {
  month: string
  revenueCentavos: number
  netProfitCentavos: number
  grossMarginBps: number
  netMarginBps: number
  unitsSold: number
  unitsProduced: number
  lowStockCount: number
  nearExpiryCount: number
  cashCollectedCentavos: number
  receivablesCentavos: number
  mangyanFundCumulativeCentavos: number
  meter: EquityMeter
  trend: MonthTrendPoint[]
  expenseByGroup: Array<{ grp: string; totalCentavos: number }>
  salesByChannel: Array<{ channel: SaleChannel; totalCentavos: number; count: number }>
  productionByProduct: Array<{ productName: string; units: number }>
}

export type CsvReportKind = 'sales' | 'expenses' | 'movements' | 'pnl' | 'distributions'

export interface CsvExportRequest {
  kind: CsvReportKind
  fromMonth: string // 'YYYY-MM' inclusive
  toMonth: string // 'YYYY-MM' inclusive
}
