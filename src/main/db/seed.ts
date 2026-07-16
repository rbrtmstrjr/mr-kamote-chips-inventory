/**
 * Idempotent seed — each group only inserts when its table is empty
 * (settings insert per-key when missing). Safe to run on every startup.
 */
import { randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { eq } from 'drizzle-orm'
import type { AppDb } from './index'
import {
  appSettings,
  localState,
  products,
  rawMaterials,
  expenseCategories,
  investorTiers
} from './schema'

function nowIso(): string {
  return new Date().toISOString()
}

function base(overrides: Partial<{ dirty: number }> = {}) {
  const ts = nowIso()
  return { id: randomUUID(), createdAt: ts, updatedAt: ts, deleted: 0, dirty: 1, ...overrides }
}

const DEFAULT_SETTINGS: Record<string, string> = {
  business_name: 'Mr. Kamote Chips',
  business_tagline: 'Kamote & taro chips — masarap, matino, may malasakit',
  business_address: '',
  business_contact: '',
  reserve_bps: '500', // Reserve / reinvestment — configurable
  mangyan_bps: '500', // Mangyan Farmer Fund — fixed 5%, always
  buyback_premium_bps: '2500', // 25% default (range 20–30%)
  equity_warn_bps: '9000', // warn when total allocation approaches this
  pdf_paper: 'A5',
  theme: 'system'
}

export interface SeedReport {
  settings: number
  products: number
  rawMaterials: number
  expenseCategories: number
  investorTiers: number
  pinCreated: boolean
}

export function runSeed(db: AppDb): SeedReport {
  const report: SeedReport = {
    settings: 0,
    products: 0,
    rawMaterials: 0,
    expenseCategories: 0,
    investorTiers: 0,
    pinCreated: false
  }

  // --- Settings (per-key upsert-if-missing) ---
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    const existing = db.select().from(appSettings).where(eq(appSettings.key, key)).all()
    if (existing.length === 0) {
      db.insert(appSettings).values({ ...base(), key, value }).run()
      report.settings++
    }
  }

  // Owner PIN — default "1234", changeable in Settings. Lives in local_state
  // (never synced).
  const pinRow = db.select().from(localState).where(eq(localState.key, 'owner_pin_hash')).all()
  if (pinRow.length === 0) {
    const hash = bcrypt.hashSync('1234', 10)
    db.insert(localState).values({ key: 'owner_pin_hash', value: hash }).run()
    report.pinCreated = true
  }

  // --- Products: his real SKUs, all 70g. Cost ₱18; price ₱35 (₱37 Sweet & Choco Coated) ---
  if (db.select().from(products).all().length === 0) {
    const skus: Array<{ base: 'kamote' | 'taro'; flavor: string; price: number }> = [
      { base: 'kamote', flavor: 'Original', price: 3500 },
      { base: 'kamote', flavor: 'Spicy', price: 3500 },
      { base: 'kamote', flavor: 'Barbecue', price: 3500 },
      { base: 'kamote', flavor: 'Cheese', price: 3500 },
      { base: 'kamote', flavor: 'Sour Cream', price: 3500 },
      { base: 'kamote', flavor: 'Sweet', price: 3700 },
      { base: 'kamote', flavor: 'Choco Coated', price: 3700 },
      { base: 'taro', flavor: 'Cheese', price: 3500 },
      { base: 'taro', flavor: 'Sour Cream', price: 3500 }
    ]
    for (const sku of skus) {
      const label = sku.base === 'kamote' ? 'Kamote' : 'Taro'
      db.insert(products)
        .values({
          ...base(),
          name: `${label} ${sku.flavor} 70g`,
          base: sku.base,
          flavor: sku.flavor,
          packSize: '70g',
          costCentavos: 1800,
          priceCentavos: sku.price,
          active: 1
        })
        .run()
      report.products++
    }
  }

  // --- Raw materials: his real categories/items ---
  if (db.select().from(rawMaterials).all().length === 0) {
    const items: Array<[string, string, string, number]> = [
      // name, category, unit, reorder_level
      ['Kamote', 'Raw Produce', 'kg', 20],
      ['Taro (Gabi)', 'Raw Produce', 'kg', 10],
      ['Cooking Oil', 'Cooking Supplies', 'L', 10],
      ['Salt', 'Seasoning', 'kg', 2],
      ['Sugar', 'Seasoning', 'kg', 5],
      ['Honey', 'Seasoning', 'kg', 2],
      ['Chocolate Coating', 'Seasoning', 'kg', 3],
      ['Small Bags (70g)', 'Packaging', 'pcs', 500],
      ['Large Bags', 'Packaging', 'pcs', 200],
      ['Labels', 'Packaging', 'pcs', 500],
      ['Sealer Film', 'Packaging', 'roll', 2]
    ]
    for (const [name, category, unit, reorderLevel] of items) {
      db.insert(rawMaterials)
        .values({ ...base(), name, category, unit, stockQty: 0, unitCostCentavos: 0, reorderLevel })
        .run()
      report.rawMaterials++
    }
  }

  // --- Expense categories: his real ones ---
  if (db.select().from(expenseCategories).all().length === 0) {
    const cats: Array<[string, string, number]> = [
      // name, group, is_cogs (purchases that flow through inventory → excluded from OpEx)
      ['Raw Materials', 'Direct / COGS', 1],
      ['Packaging', 'Direct / COGS', 1],
      ['Labor / Sahod', 'Labor', 0],
      ['Transportasyon', 'Logistics', 0],
      ['Electricity', 'Overhead', 0],
      ['Water', 'Overhead', 0],
      ['Rent', 'Overhead', 0],
      ['Maintenance', 'Overhead', 0],
      ['FB Ads', 'Marketing / Selling', 0],
      ['Sales Commission', 'Marketing / Selling', 0],
      ['Permits', 'Other Operating', 0],
      ['Bank Charges', 'Other Operating', 0]
    ]
    cats.forEach(([name, grp, isCogs], i) => {
      db.insert(expenseCategories)
        .values({ ...base(), name, grp, isCogs, sortOrder: i })
        .run()
      report.expenseCategories++
    })
  }

  // Catch-all "Others" — added even to already-seeded DBs — so unpredictable
  // one-off expenses have a home without managing categories; the specific
  // reason goes in the expense description.
  const existingCats = db.select().from(expenseCategories).all()
  if (!existingCats.some((c) => c.name === 'Others' && c.deleted === 0)) {
    db.insert(expenseCategories)
      .values({ ...base(), name: 'Others', grp: 'Other Operating', isCogs: 0, sortOrder: 99 })
      .run()
    report.expenseCategories++
  }

  // --- Investor tiers (fixed equity by tier) ---
  if (db.select().from(investorTiers).all().length === 0) {
    const tiers: Array<{
      tierNo: number
      name: string
      min: number
      equityBps: number
      termMonths: number | null
      perks: string
      description: string
    }> = [
      {
        tierNo: 1,
        name: 'Kamotito',
        min: 5_000_000,
        equityBps: 500,
        termMonths: 24,
        perks: 'Quarterly reports, product care package, name on partners wall',
        description: '₱50,000 · 5% equity share · 2-year term'
      },
      {
        tierNo: 2,
        name: 'Crunchie',
        min: 10_000_000,
        equityBps: 1000,
        termMonths: 36,
        perks: 'Kamotito perks + monthly reports and early access to new flavors',
        description: '₱100,000 · 10% equity share · 3-year term'
      },
      {
        tierNo: 3,
        name: 'Chipster',
        min: 20_000_000,
        equityBps: 2000,
        termMonths: 36,
        perks: 'Crunchie perks + renewal option and priority in expansion rounds',
        description: '₱200,000 · 20% equity share · 3-year term + renewal option'
      },
      {
        tierNo: 4,
        name: 'Flavor Boss',
        min: 30_000_000,
        equityBps: 2500,
        termMonths: 60,
        perks: 'Chipster perks + a say in flavor development and site visits',
        description: '₱300,000 · 25% equity share · 5-year term'
      },
      {
        tierNo: 5,
        name: 'Kamote King',
        min: 50_000_000,
        equityBps: 3000,
        termMonths: null,
        perks: 'All perks + custom terms negotiated directly with the owner',
        description: '₱500,000+ · 30% equity share · custom term'
      }
    ]
    for (const t of tiers) {
      db.insert(investorTiers)
        .values({
          ...base(),
          tierNo: t.tierNo,
          name: t.name,
          minInvestmentCentavos: t.min,
          equityBps: t.equityBps,
          termMonths: t.termMonths,
          perks: t.perks,
          description: t.description
        })
        .run()
      report.investorTiers++
    }
  }

  return report
}
