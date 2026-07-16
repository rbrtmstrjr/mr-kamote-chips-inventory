/**
 * Realistic demo-data generator (May → July 7, 2026).
 *
 * Runs through the real domain functions so every invariant holds: raw
 * materials are purchased before they're consumed, production adds finished
 * stock, sales only sell what exists (FEFO COGS), expenses/payroll land in the
 * right categories, and monthly distributions run off actual net profit.
 *
 * Trigger headless (does NOT run on a normal launch):
 *   KAMOTE_DEMO=1 KAMOTE_DB_PATH=<db> npm run dev
 * Idempotent: a `demo_seeded` flag in local_state prevents a second run.
 */
import type { SaleInput } from '@shared/domain'
import * as inv from './domains/inventory'
import * as prod from './domains/production'
import * as sal from './domains/sales'
import * as exp from './domains/expenses'
import * as pay from './domains/payroll'
import * as invst from './domains/investors'
import { computePnl } from './domains/pnl'
import { getLocalState, setLocalState } from './domains/sync'

export interface DemoReport {
  skipped?: boolean
  batches: number
  packsProduced: number
  sales: number
  packsSold: number
  expenses: number
  payroll: number
  net: Record<string, number>
}

// material unit costs (centavos)
const COST = {
  kamote: 4000, // ₱40/kg
  taro: 6000, // ₱60/kg
  oil: 12000, // ₱120/L
  salt: 2500,
  sugar: 6000,
  honey: 18000,
  choco: 25000,
  smallBag: 150, // ₱1.50/pc
  largeBag: 500,
  label: 50,
  sealer: 15000
}

// per-pack usage
const USE = { base: 0.18, oil: 0.025, salt: 0.005, sugar: 0.005 }

const round2 = (x: number): number => Math.round(x * 100) / 100
const pad = (n: number): string => String(n).padStart(2, '0')

interface MonthPlan {
  key: string
  days: number
  producePacks: number
  sellPacks: number
  permits: boolean
  maintenance: boolean
  elec: number
  water: number
  ads: number
  transpo: number
}

const MONTHS: MonthPlan[] = [
  {
    key: '2026-05',
    days: 31,
    producePacks: 1150,
    sellPacks: 1000,
    permits: true,
    maintenance: false,
    elec: 175000,
    water: 39000,
    ads: 65000,
    transpo: 115000
  },
  {
    key: '2026-06',
    days: 30,
    producePacks: 1220,
    sellPacks: 1060,
    permits: false,
    maintenance: true,
    elec: 205000,
    water: 42000,
    ads: 82000,
    transpo: 130000
  },
  {
    // partial month in progress — utility bills not billed this early, so a
    // slightly-positive month reads cleanly on the dashboard.
    key: '2026-07',
    days: 7,
    producePacks: 460,
    sellPacks: 380,
    permits: false,
    maintenance: false,
    elec: 0,
    water: 0,
    ads: 30000,
    transpo: 38000
  }
]

export function runDemoSeed(): DemoReport {
  const report: DemoReport = {
    batches: 0,
    packsProduced: 0,
    sales: 0,
    packsSold: 0,
    expenses: 0,
    payroll: 0,
    net: {}
  }
  if (getLocalState('demo_seeded') === '1') {
    return { ...report, skipped: true }
  }

  // deterministic RNG so runs are reproducible
  let seed = 987654321
  const rnd = (): number => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return seed / 0x7fffffff
  }
  const between = (a: number, b: number): number => a + Math.floor(rnd() * (b - a + 1))
  const chance = (p: number): boolean => rnd() < p

  const products = inv.listProducts()
  const materials = inv.listMaterials()
  const matId = (name: string): string => {
    const m = materials.find((x) => x.name === name)
    if (!m) throw new Error(`demo: material "${name}" not found`)
    return m.id
  }
  const ids = {
    kamote: matId('Kamote'),
    taro: matId('Taro (Gabi)'),
    oil: matId('Cooking Oil'),
    salt: matId('Salt'),
    sugar: matId('Sugar'),
    honey: matId('Honey'),
    choco: matId('Chocolate Coating'),
    smallBag: matId('Small Bags (70g)'),
    label: matId('Labels'),
    sealer: matId('Sealer Film')
  }

  const cat = (name: string): string => {
    const c = exp.listExpenseCategories().find((x) => x.name === name)
    if (!c) throw new Error(`demo: expense category "${name}" not found`)
    return c.id
  }

  // ---- clients (for deliveries / utang) ----
  const clientIds = [
    ['Tindahan ni Aling Rosa', '0917 555 0101'],
    ['Canteen ni Kuya Jun', '0918 555 0202'],
    ['Sari-sari ni Mareng Baby', '0919 555 0303'],
    ["Lola Set's Store", '0920 555 0404'],
    ['Bayan Mini Grocery', '0921 555 0505']
  ].map(([name, contact]) => sal.createClient({ name, contact }))

  // ---- workers ----
  const workers = [
    pay.createWorker({
      name: 'Marlon Reyes',
      role: 'Fryer',
      employmentType: 'fulltime',
      rateType: 'daily',
      rateCentavos: 45000,
      active: true
    }),
    pay.createWorker({
      name: 'Jenny Cruz',
      role: 'Packer',
      employmentType: 'parttime',
      rateType: 'daily',
      rateCentavos: 35000,
      active: true
    })
  ]

  // ---- investors (active from May so distributions have recipients).
  // Guarded: if the equity ceiling is already reached on a live DB, skip. ----
  const tiers = invst.listTiers()
  const tryInvestor = (name: string, contact: string, tier: string, amount: number): void => {
    try {
      invst.createInvestor({
        name,
        contact,
        tierId: tiers.find((t) => t.name === tier)!.id,
        joinDate: '2026-05-01',
        initialInvestmentCentavos: amount
      })
    } catch (err) {
      console.warn(`[demo] skipped investor ${name}:`, err instanceof Error ? err.message : err)
    }
  }
  tryInvestor('Tita Baby', '0917 200 3040', 'Kamotito', 5_000_000)
  tryInvestor('Mang Danny', '0918 400 5060', 'Crunchie', 10_000_000)

  // packs available per product, tracked in-memory (mirrors the DB ledger)
  const stock = new Map<string, number>()
  const active = products.filter((p) => p.active)

  for (const m of MONTHS) {
    const ymd = (day: number): string => `${m.key}-${pad(day)}`

    // ---- 1. stock in raw materials (buffered) ----
    const kamotePacks = Math.round(m.producePacks * 0.8)
    const taroPacks = m.producePacks - kamotePacks
    const buy = (materialId: string, qty: number, unitCost: number, day: number): void => {
      inv.purchaseMaterial({
        materialId,
        qty: round2(qty),
        unitCostCentavos: unitCost,
        vendor: 'Palengke / supplier',
        date: ymd(day),
        logExpense: true
      })
    }
    buy(ids.kamote, Math.ceil(kamotePacks * USE.base * 1.35), COST.kamote, 1)
    buy(ids.taro, Math.ceil(taroPacks * USE.base * 1.35), COST.taro, 1)
    buy(ids.oil, Math.ceil(m.producePacks * USE.oil * 1.4), COST.oil, 1)
    buy(ids.salt, Math.ceil(m.producePacks * USE.salt * 1.6), COST.salt, 2)
    buy(ids.sugar, Math.ceil(m.producePacks * USE.sugar * 1.6), COST.sugar, 2)
    buy(ids.honey, 3, COST.honey, 2)
    buy(ids.choco, 5, COST.choco, 2)
    buy(ids.smallBag, Math.ceil(m.producePacks * 1.2), COST.smallBag, 1)
    buy(ids.label, Math.ceil(m.producePacks * 1.2), COST.label, 1)
    buy(ids.sealer, 2, COST.sealer, 1)

    // ---- 2. production batches ----
    let produced = 0
    let pIdx = 0
    let batchDay = 2
    while (produced < m.producePacks) {
      const product = active[pIdx % active.length]
      pIdx++
      const remainingTarget = m.producePacks - produced
      const n = Math.min(remainingTarget, between(80, 160))
      const base = product.base === 'kamote' ? ids.kamote : ids.taro
      const lines = [
        { materialId: base, qtyUsed: round2(n * USE.base) },
        { materialId: ids.oil, qtyUsed: round2(n * USE.oil) },
        { materialId: ids.salt, qtyUsed: round2(n * USE.salt) },
        { materialId: ids.sugar, qtyUsed: round2(n * USE.sugar) },
        { materialId: ids.smallBag, qtyUsed: n },
        { materialId: ids.label, qtyUsed: n }
      ]
      if (product.flavor === 'Sweet') lines.push({ materialId: ids.honey, qtyUsed: round2(n * 0.01) })
      if (product.flavor === 'Choco Coated')
        lines.push({ materialId: ids.choco, qtyUsed: round2(n * 0.02) })

      const prodDate = ymd(Math.min(m.days - 1, batchDay))
      const expiry = new Date(`${prodDate}T12:00:00`)
      expiry.setDate(expiry.getDate() + 60)
      prod.createBatch({
        productId: product.id,
        qtyProduced: n,
        productionDate: prodDate,
        expiryDate: expiry.toISOString().slice(0, 10),
        materials: lines
      })
      stock.set(product.id, (stock.get(product.id) ?? 0) + n)
      produced += n
      report.batches++
      batchDay += between(1, 3)
      if (batchDay >= m.days - 1) batchDay = 2
    }
    report.packsProduced += produced

    // ---- 3. sales through the month (FEFO) ----
    let sold = 0
    let guard = 0
    while (sold < m.sellPacks && guard < 400) {
      guard++
      const withStock = active.filter((p) => (stock.get(p.id) ?? 0) >= 3)
      if (withStock.length === 0) break
      const delivery = chance(0.32)
      const day = between(3, m.days)
      const lineCount = between(1, 3)
      const items: Array<{ productId: string; qty: number; unitPriceCentavos: number }> = []
      let packsThisSale = 0
      for (let i = 0; i < lineCount; i++) {
        const pool = active.filter((p) => (stock.get(p.id) ?? 0) >= 3)
        if (pool.length === 0) break
        const product = pool[between(0, pool.length - 1)]
        const avail = stock.get(product.id) ?? 0
        const qty = Math.min(avail, between(3, delivery ? 18 : 10))
        if (qty <= 0) continue
        items.push({ productId: product.id, qty, unitPriceCentavos: product.priceCentavos })
        stock.set(product.id, avail - qty)
        packsThisSale += qty
      }
      if (items.length === 0) break

      const clientId = delivery ? clientIds[between(0, clientIds.length - 1)] : null
      let payment: SaleInput['payment']
      if (delivery) {
        const roll = rnd()
        if (roll < 0.6) payment = { kind: 'paid', method: chance(0.5) ? 'gcash' : 'cash' }
        else if (roll < 0.85) payment = { kind: 'utang', method: 'cash' }
        else payment = { kind: 'partial', amountCentavos: undefined, method: 'gcash' }
      } else {
        payment = { kind: 'paid', method: chance(0.7) ? 'cash' : 'gcash' }
      }
      if (payment.kind === 'partial') {
        const total = items.reduce((s, it) => s + it.qty * it.unitPriceCentavos, 0)
        payment = { kind: 'partial', amountCentavos: Math.floor(total * 0.5), method: 'gcash' }
      }

      sal.createSale({
        channel: delivery ? 'delivery' : 'pickup',
        clientId,
        saleDate: ymd(day),
        items,
        payment
      })
      sold += packsThisSale
      report.sales++
    }
    report.packsSold += sold

    // ---- 4. operating expenses ----
    const addExp = (name: string, desc: string, centavos: number, day: number): void => {
      exp.createExpense({
        categoryId: cat(name),
        description: desc,
        expenseDate: ymd(day),
        amountCentavos: centavos,
        vendor: undefined
      })
      report.expenses++
    }
    addExp('Rent', 'Monthly rent — production space', 300000, 1)
    if (m.elec > 0) addExp('Electricity', 'Meralco bill', m.elec, 6)
    if (m.water > 0) addExp('Water', 'Water bill', m.water, 6)
    addExp('FB Ads', 'Facebook boosted posts', m.ads, 10)
    addExp('Transportasyon', 'Delivery fuel & fare', Math.floor(m.transpo * 0.6), between(8, 12))
    addExp('Transportasyon', 'Delivery fuel & fare', Math.floor(m.transpo * 0.4), between(18, 24))
    if (m.permits) addExp('Permits', "Barangay & mayor's permit", 150000, 3)
    if (m.maintenance) addExp('Maintenance', 'Sealer & fryer maintenance', 80000, 15)

    // ---- 5. payroll (charged to Labor / Sahod) ----
    const payWeek = (day: number, label: string): void => {
      pay.recordPayroll({
        workerId: workers[0],
        payDate: ymd(day),
        periodLabel: label,
        amountCentavos: between(2200, 2900) * 100
      })
      pay.recordPayroll({
        workerId: workers[1],
        payDate: ymd(day),
        periodLabel: label,
        amountCentavos: between(1500, 2000) * 100
      })
      report.payroll += 2
    }
    payWeek(Math.min(m.days, 15), 'First half')
    if (m.days >= 28) payWeek(m.days - 1, 'Second half')

    report.net[m.key] = computePnl(m.key).netProfitCentavos
  }

  // ---- distributions: finalize + pay May, leave June as a draft ----
  try {
    const may = invst.createDistributionRun('2026-05')
    invst.finalizeRun(may.runId)
    const mayRun = invst.listDistributionRuns().find((r) => r.id === may.runId)
    if (mayRun) {
      for (const line of mayRun.lines) {
        if (line.partyType !== 'owner') invst.setLinePaid(line.id, true)
      }
    }
    invst.createDistributionRun('2026-06') // stays draft for testing the finalize flow
  } catch (err) {
    console.warn('[demo] distributions skipped:', err instanceof Error ? err.message : err)
  }

  setLocalState('demo_seeded', '1')
  return report
}
