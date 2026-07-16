import { and, eq, ne } from 'drizzle-orm'
import { shareOfCentavos } from '@shared/money'
import type {
  DistributionPreview,
  DistributionRunDto,
  EquityMeter,
  InvestmentDto,
  InvestmentInput,
  InvestorDto,
  InvestorInput,
  InvestorLedgerEntry,
  InvestorPatch,
  InvestorStatus,
  InvestorSummary,
  TierDto
} from '@shared/domain'
import { getDb } from '../db'
import { deleteProductImage, importProductImage } from './media'
import {
  appSettings,
  distributionRuns,
  investments,
  investors,
  investorTiers,
  profitDistributions
} from '../db/schema'
import { handle } from '../ipc'
import { computePnl } from './pnl'
import { dateToIso, newRow, touched } from './common'

// ---------------------------------------------------------------------------
// settings helpers
// ---------------------------------------------------------------------------

function settingInt(key: string, fallback: number): number {
  const { db } = getDb()
  const row = db.select().from(appSettings).where(eq(appSettings.key, key)).all()[0]
  if (!row) return fallback
  const parsed = parseInt(row.value, 10)
  return Number.isFinite(parsed) ? parsed : fallback
}

// ---------------------------------------------------------------------------
// tiers & equity meter
// ---------------------------------------------------------------------------

export function listTiers(): TierDto[] {
  const { db } = getDb()
  return db
    .select()
    .from(investorTiers)
    .where(eq(investorTiers.deleted, 0))
    .all()
    .sort((a, b) => a.tierNo - b.tierNo)
    .map((t) => ({
      id: t.id,
      tierNo: t.tierNo,
      name: t.name,
      minInvestmentCentavos: t.minInvestmentCentavos,
      equityBps: t.equityBps,
      termMonths: t.termMonths,
      perks: t.perks,
      description: t.description
    }))
}

export function equityMeter(extraBps = 0): EquityMeter {
  const { sqlite } = getDb()
  const row = sqlite
    .prepare(
      `SELECT COALESCE(SUM(equity_bps), 0) total FROM investors
       WHERE deleted = 0 AND status = 'active'`
    )
    .get() as { total: number }
  const mangyanBps = settingInt('mangyan_bps', 500)
  const reserveBps = settingInt('reserve_bps', 500)
  const warnBps = settingInt('equity_warn_bps', 9000)
  const investorsBps = row.total + extraBps
  const totalBps = mangyanBps + reserveBps + investorsBps
  return {
    mangyanBps,
    reserveBps,
    investorsBps,
    totalBps,
    remainingBps: 10000 - totalBps,
    warnBps,
    nearCeiling: totalBps >= warnBps && totalBps <= 10000,
    overAllocated: totalBps > 10000
  }
}

// ---------------------------------------------------------------------------
// investors & investments
// ---------------------------------------------------------------------------

function addMonths(ymd: string, months: number): string {
  const d = new Date(`${ymd}T12:00:00`)
  d.setMonth(d.getMonth() + months)
  return d.toISOString()
}

export function createInvestor(input: InvestorInput): string {
  const { db } = getDb()
  if (input.initialInvestmentCentavos <= 0) throw new Error('Initial investment must be above zero')

  const tier = db
    .select()
    .from(investorTiers)
    .where(and(eq(investorTiers.id, input.tierId), eq(investorTiers.deleted, 0)))
    .all()[0]
  if (!tier) throw new Error('Pick a valid tier')

  const equityBps = input.equityBps ?? tier.equityBps
  if (equityBps <= 0) throw new Error('Equity must be above zero')

  // Guardrail: block allocations that would exceed 100% (spec §9)
  const meter = equityMeter(equityBps)
  if (meter.overAllocated) {
    throw new Error(
      `This would allocate ${(meter.totalBps / 100).toFixed(1)}% of profit — over 100%. ` +
        `Only ${((10000 - meter.totalBps + equityBps) / 100).toFixed(1)}% is available.`
    )
  }
  if (input.initialInvestmentCentavos < tier.minInvestmentCentavos) {
    throw new Error(
      `${tier.name} starts at ₱${(tier.minInvestmentCentavos / 100).toLocaleString('en-PH')}`
    )
  }

  return db.transaction((tx) => {
    const row = newRow()
    const termStart = dateToIso(input.joinDate)
    tx.insert(investors)
      .values({
        ...row,
        name: input.name,
        contact: input.contact ?? null,
        tierId: tier.id,
        equityBps,
        joinDate: termStart,
        termStart,
        termEnd: tier.termMonths ? addMonths(input.joinDate, tier.termMonths) : null,
        status: 'active',
        notes: input.notes ?? null,
        imagePath: input.imageSourcePath ? importProductImage(input.imageSourcePath, row.id) : null
      })
      .run()
    tx.insert(investments)
      .values({
        ...newRow(),
        investorId: row.id,
        amountCentavos: input.initialInvestmentCentavos,
        investDate: termStart,
        notes: 'Initial investment'
      })
      .run()
    return row.id
  })
}

export function addInvestment(input: InvestmentInput): string {
  const { db } = getDb()
  if (input.amountCentavos <= 0) throw new Error('Amount must be above zero')
  const investor = db
    .select()
    .from(investors)
    .where(and(eq(investors.id, input.investorId), eq(investors.deleted, 0)))
    .all()[0]
  if (!investor) throw new Error('Investor not found')
  const row = newRow()
  db.insert(investments)
    .values({
      ...row,
      investorId: investor.id,
      amountCentavos: input.amountCentavos,
      investDate: dateToIso(input.investDate),
      notes: input.notes ?? null
    })
    .run()
  return row.id
}

export function setInvestorStatus(id: string, status: InvestorStatus): void {
  const { db } = getDb()
  db.update(investors)
    .set({ status, ...touched() })
    .where(and(eq(investors.id, id), eq(investors.deleted, 0)))
    .run()
}

/**
 * Move an active investor to a different tier. This is the ONLY way their
 * equity % changes (Add capital just tops up principal). The new tier's equity
 * replaces the old one; the 100% ceiling and tier minimum are enforced.
 * Invested capital, payouts, and term dates are left untouched.
 */
export function changeInvestorTier(id: string, tierId: string): void {
  const { db, sqlite } = getDb()
  const investor = db
    .select()
    .from(investors)
    .where(and(eq(investors.id, id), eq(investors.deleted, 0)))
    .all()[0]
  if (!investor) throw new Error('Investor not found')
  if (investor.status !== 'active') {
    throw new Error('Only active investors can change tier')
  }
  const tier = db
    .select()
    .from(investorTiers)
    .where(and(eq(investorTiers.id, tierId), eq(investorTiers.deleted, 0)))
    .all()[0]
  if (!tier) throw new Error('Pick a valid tier')
  if (tier.id === investor.tierId) return // no change

  const newEquityBps = tier.equityBps
  if (newEquityBps <= 0) throw new Error('Equity must be above zero')

  // Only an upgrade can breach the 100% ceiling. equityMeter() already counts
  // this active investor's CURRENT equity, so we test just the delta.
  const delta = newEquityBps - investor.equityBps
  if (delta > 0) {
    const meter = equityMeter(delta)
    if (meter.overAllocated) {
      throw new Error(
        `Moving to ${tier.name} (${(newEquityBps / 100).toFixed(1)}%) would allocate ` +
          `${(meter.totalBps / 100).toFixed(1)}% of profit — over 100%. ` +
          `Only ${((10000 - meter.totalBps + newEquityBps) / 100).toFixed(1)}% is available.`
      )
    }
  }

  // The new tier's minimum must be covered by what they've actually invested.
  const invested = sqlite
    .prepare(
      `SELECT COALESCE(SUM(amount_centavos), 0) t FROM investments
       WHERE investor_id = ? AND deleted = 0`
    )
    .get(id) as { t: number }
  if (invested.t < tier.minInvestmentCentavos) {
    throw new Error(
      `${tier.name} starts at ₱${(tier.minInvestmentCentavos / 100).toLocaleString('en-PH')} — ` +
        `this investor has ₱${(invested.t / 100).toLocaleString('en-PH')} invested. Add capital first.`
    )
  }

  db.update(investors)
    .set({ tierId: tier.id, equityBps: newEquityBps, ...touched() })
    .where(eq(investors.id, id))
    .run()
}

export function updateInvestor(id: string, patch: InvestorPatch): void {
  const { db } = getDb()
  const existing = db
    .select()
    .from(investors)
    .where(and(eq(investors.id, id), eq(investors.deleted, 0)))
    .all()[0]
  let imagePatch: { imagePath?: string | null } = {}
  if (patch.imageSourcePath) {
    imagePatch = { imagePath: importProductImage(patch.imageSourcePath, id) }
  } else if (patch.removeImage) {
    deleteProductImage(existing?.imagePath)
    imagePatch = { imagePath: null }
  }
  db.update(investors)
    .set({
      name: patch.name,
      contact: patch.contact ?? null,
      notes: patch.notes ?? null,
      ...imagePatch,
      ...touched()
    })
    .where(and(eq(investors.id, id), eq(investors.deleted, 0)))
    .run()
}

export function listInvestors(): InvestorDto[] {
  const { sqlite } = getDb()
  const premiumBps = settingInt('buyback_premium_bps', 2500)
  const rows = sqlite
    .prepare(
      `SELECT i.*, t.name AS tier_name, t.tier_no,
        COALESCE((SELECT SUM(v.amount_centavos) FROM investments v
                  WHERE v.investor_id = i.id AND v.deleted = 0), 0) AS invested,
        COALESCE((SELECT SUM(pd.amount_centavos) FROM profit_distributions pd
                  WHERE pd.investor_id = i.id AND pd.deleted = 0), 0) AS distributed,
        COALESCE((SELECT SUM(pd.amount_centavos) FROM profit_distributions pd
                  WHERE pd.investor_id = i.id AND pd.deleted = 0 AND pd.paid = 0), 0) AS unpaid
       FROM investors i JOIN investor_tiers t ON t.id = i.tier_id
       WHERE i.deleted = 0
       ORDER BY i.status = 'active' DESC, t.tier_no DESC, i.name`
    )
    .all() as Array<Record<string, unknown>>
  return rows.map((r) => {
    const invested = Number(r.invested ?? 0)
    const termEnd = (r.term_end as string | null) ?? null
    return {
      id: r.id as string,
      name: r.name as string,
      contact: (r.contact as string | null) ?? null,
      tierId: r.tier_id as string,
      tierName: r.tier_name as string,
      tierNo: r.tier_no as number,
      equityBps: r.equity_bps as number,
      joinDate: r.join_date as string,
      termStart: r.term_start as string,
      termEnd,
      daysToTermEnd: termEnd
        ? Math.ceil((new Date(termEnd).getTime() - Date.now()) / 86_400_000)
        : null,
      status: r.status as InvestorStatus,
      notes: (r.notes as string | null) ?? null,
      totalInvestedCentavos: invested,
      distributedCentavos: Number(r.distributed ?? 0),
      unpaidDistributionsCentavos: Number(r.unpaid ?? 0),
      buybackIndicativeCentavos: invested + shareOfCentavos(invested, premiumBps),
      imageFile: (r.image_path as string | null) ?? null,
      updatedAt: r.updated_at as string
    }
  })
}

/**
 * Unified per-investor history: capital they've put in (investments) merged
 * with the profit income they've been allocated (distribution lines, with the
 * paid / not-yet-paid flag). Newest first. Their current equity/tier is on the
 * InvestorDto, so the dialog shows the live share alongside these movements.
 */
export function investorLedger(investorId: string): InvestorLedgerEntry[] {
  const { sqlite } = getDb()
  const caps = sqlite
    .prepare(
      `SELECT id, amount_centavos, invest_date, notes FROM investments
       WHERE investor_id = ? AND deleted = 0`
    )
    .all(investorId) as Array<Record<string, unknown>>
  const incomes = sqlite
    .prepare(
      `SELECT pd.id, pd.amount_centavos, pd.paid, pd.paid_date, r.month
       FROM profit_distributions pd JOIN distribution_runs r ON r.id = pd.run_id
       WHERE pd.investor_id = ? AND pd.deleted = 0`
    )
    .all(investorId) as Array<Record<string, unknown>>

  const entries: InvestorLedgerEntry[] = []
  for (const c of caps) {
    const notes = (c.notes as string | null) ?? null
    entries.push({
      id: c.id as string,
      kind: 'capital',
      date: (c.invest_date as string).slice(0, 10),
      label: notes === 'Initial investment' ? 'Initial investment' : 'Added capital',
      amountCentavos: c.amount_centavos as number,
      paid: null,
      month: null
    })
  }
  for (const d of incomes) {
    const month = d.month as string
    const paidDate = (d.paid_date as string | null) ?? null
    entries.push({
      id: d.id as string,
      kind: 'income',
      date: (paidDate ?? `${month}-01`).slice(0, 10),
      label: `Profit share · ${month}`,
      amountCentavos: d.amount_centavos as number,
      paid: (d.paid as number) === 1,
      month
    })
  }
  entries.sort((a, b) => b.date.localeCompare(a.date))
  return entries
}

export function listInvestments(investorId: string): InvestmentDto[] {
  const { db } = getDb()
  return db
    .select()
    .from(investments)
    .where(and(eq(investments.investorId, investorId), eq(investments.deleted, 0)))
    .all()
    .sort((a, b) => b.investDate.localeCompare(a.investDate))
    .map((v) => ({
      id: v.id,
      investorId: v.investorId,
      amountCentavos: v.amountCentavos,
      investDate: v.investDate,
      notes: v.notes
    }))
}

// ---------------------------------------------------------------------------
// distribution waterfall
// ---------------------------------------------------------------------------

/**
 * The monthly waterfall, all off NET PROFIT (spec §9):
 *   1. Mangyan Farmer Fund — 5% (fixed, always)
 *   2. Reserve / reinvestment — configurable (default 5%)
 *   3. Each active investor's equity %
 *   4. Owner — remainder (absorbs integer rounding)
 */
export function previewDistribution(month: string): DistributionPreview {
  const { db } = getDb()
  const pnl = computePnl(month)
  const net = pnl.netProfitCentavos
  const mangyanBps = settingInt('mangyan_bps', 500)
  const reserveBps = settingInt('reserve_bps', 500)

  const existing = db
    .select()
    .from(distributionRuns)
    .where(and(eq(distributionRuns.month, month), eq(distributionRuns.deleted, 0)))
    .all()

  const lines: DistributionPreview['lines'] = []
  if (net > 0) {
    const mangyan = shareOfCentavos(net, mangyanBps)
    const reserve = shareOfCentavos(net, reserveBps)
    lines.push({
      partyType: 'mangyan_fund',
      investorId: null,
      partyName: 'Mangyan Farmer Fund',
      shareBps: mangyanBps,
      amountCentavos: mangyan
    })
    lines.push({
      partyType: 'reserve',
      investorId: null,
      partyName: 'Reserve / Reinvestment',
      shareBps: reserveBps,
      amountCentavos: reserve
    })
    let allocated = mangyan + reserve
    let investorBpsTotal = 0
    for (const inv of listInvestors().filter((i) => i.status === 'active')) {
      const amount = shareOfCentavos(net, inv.equityBps)
      allocated += amount
      investorBpsTotal += inv.equityBps
      lines.push({
        partyType: 'investor',
        investorId: inv.id,
        partyName: inv.name,
        shareBps: inv.equityBps,
        amountCentavos: amount
      })
    }
    lines.push({
      partyType: 'owner',
      investorId: null,
      partyName: 'Owner',
      shareBps: 10000 - mangyanBps - reserveBps - investorBpsTotal,
      amountCentavos: net - allocated
    })
  }

  return { month, netProfitCentavos: net, lines, alreadyRun: existing.length > 0 }
}

export function createDistributionRun(month: string): { runId: string } {
  const { db } = getDb()
  const preview = previewDistribution(month)
  if (preview.alreadyRun) throw new Error(`A distribution for ${month} already exists`)
  if (preview.netProfitCentavos <= 0) {
    throw new Error('No net profit this month — walang maide-distribute')
  }

  return db.transaction((tx) => {
    const runRow = newRow()
    tx.insert(distributionRuns)
      .values({
        ...runRow,
        month,
        netProfitCentavos: preview.netProfitCentavos,
        mangyanBps: settingInt('mangyan_bps', 500),
        reserveBps: settingInt('reserve_bps', 500),
        status: 'draft',
        notes: null
      })
      .run()
    for (const line of preview.lines) {
      tx.insert(profitDistributions)
        .values({
          ...newRow(),
          runId: runRow.id,
          partyType: line.partyType,
          investorId: line.investorId,
          shareBps: line.shareBps,
          amountCentavos: line.amountCentavos,
          paid: 0,
          paidDate: null,
          notes: null
        })
        .run()
    }
    return { runId: runRow.id }
  })
}

export function listDistributionRuns(): DistributionRunDto[] {
  const { sqlite } = getDb()
  const runs = sqlite
    .prepare(`SELECT * FROM distribution_runs WHERE deleted = 0 ORDER BY month DESC`)
    .all() as Array<Record<string, unknown>>
  if (runs.length === 0) return []
  const ids = runs.map((r) => r.id as string)
  const lineRows = sqlite
    .prepare(
      `SELECT pd.*, i.name AS investor_name FROM profit_distributions pd
       LEFT JOIN investors i ON i.id = pd.investor_id
       WHERE pd.deleted = 0 AND pd.run_id IN (${ids.map(() => '?').join(',')})
       ORDER BY pd.amount_centavos DESC`
    )
    .all(...ids) as Array<Record<string, unknown>>
  const byRun = new Map<string, DistributionRunDto['lines']>()
  for (const l of lineRows) {
    const list = byRun.get(l.run_id as string) ?? []
    const partyType = l.party_type as DistributionRunDto['lines'][number]['partyType']
    list.push({
      id: l.id as string,
      partyType,
      investorId: (l.investor_id as string | null) ?? null,
      partyName:
        partyType === 'mangyan_fund'
          ? 'Mangyan Farmer Fund'
          : partyType === 'reserve'
            ? 'Reserve / Reinvestment'
            : partyType === 'owner'
              ? 'Owner'
              : ((l.investor_name as string | null) ?? '(removed investor)'),
      shareBps: l.share_bps as number,
      amountCentavos: l.amount_centavos as number,
      paid: (l.paid as number) === 1,
      paidDate: (l.paid_date as string | null) ?? null
    })
    byRun.set(l.run_id as string, list)
  }
  return runs.map((r) => {
    const lines = byRun.get(r.id as string) ?? []
    return {
      id: r.id as string,
      month: r.month as string,
      netProfitCentavos: r.net_profit_centavos as number,
      mangyanBps: r.mangyan_bps as number,
      reserveBps: r.reserve_bps as number,
      status: r.status as 'draft' | 'final',
      totalDistributedCentavos: lines
        .filter((l) => l.partyType !== 'owner')
        .reduce((s, l) => s + l.amountCentavos, 0),
      lines
    }
  })
}

export function finalizeRun(runId: string): void {
  const { db } = getDb()
  db.update(distributionRuns)
    .set({ status: 'final', ...touched() })
    .where(and(eq(distributionRuns.id, runId), eq(distributionRuns.deleted, 0)))
    .run()
}

export function setLinePaid(lineId: string, paid: boolean): void {
  const { db } = getDb()
  db.update(profitDistributions)
    .set({ paid: paid ? 1 : 0, paidDate: paid ? new Date().toISOString() : null, ...touched() })
    .where(and(eq(profitDistributions.id, lineId), eq(profitDistributions.deleted, 0)))
    .run()
}

/** Unlock a finalized run so its numbers can be reworked (mistake correction). */
export function revertRunToDraft(runId: string): void {
  const { db } = getDb()
  db.update(distributionRuns)
    .set({ status: 'draft', ...touched() })
    .where(and(eq(distributionRuns.id, runId), eq(distributionRuns.deleted, 0)))
    .run()
}

/** Tick (or untick) every payable line of a run at once. The owner's remainder
 *  is never a payout, so it's always left alone. */
export function markRunAllPaid(runId: string, paid: boolean): void {
  const { db } = getDb()
  db.update(profitDistributions)
    .set({ paid: paid ? 1 : 0, paidDate: paid ? new Date().toISOString() : null, ...touched() })
    .where(
      and(
        eq(profitDistributions.runId, runId),
        eq(profitDistributions.deleted, 0),
        ne(profitDistributions.partyType, 'owner')
      )
    )
    .run()
}

export function investorSummary(): InvestorSummary {
  const { sqlite } = getDb()
  const active = sqlite
    .prepare(`SELECT COUNT(*) c FROM investors WHERE deleted = 0 AND status = 'active'`)
    .get() as { c: number }
  const capital = sqlite
    .prepare(
      `SELECT COALESCE(SUM(v.amount_centavos), 0) t FROM investments v
       JOIN investors i ON i.id = v.investor_id
       WHERE v.deleted = 0 AND i.deleted = 0`
    )
    .get() as { t: number }
  // Cumulative Mangyan fund — a first-class number (spec §9.1)
  const mangyan = sqlite
    .prepare(
      `SELECT COALESCE(SUM(pd.amount_centavos), 0) t FROM profit_distributions pd
       JOIN distribution_runs r ON r.id = pd.run_id
       WHERE pd.deleted = 0 AND r.deleted = 0 AND pd.party_type = 'mangyan_fund'`
    )
    .get() as { t: number }
  const lastRun = sqlite
    .prepare(`SELECT month, status FROM distribution_runs WHERE deleted = 0 ORDER BY month DESC LIMIT 1`)
    .get() as { month: string; status: string } | undefined
  return {
    activeInvestors: active.c,
    capitalRaisedCentavos: capital.t,
    mangyanFundCumulativeCentavos: mangyan.t,
    lastRunMonth: lastRun?.month ?? null,
    lastRunStatus: lastRun?.status ?? null,
    meter: equityMeter(),
    buybackPremiumBps: settingInt('buyback_premium_bps', 2500)
  }
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------

export function registerInvestorsIpc(): void {
  handle<void, TierDto[]>('tiers:list', () => listTiers())
  handle<void, InvestorDto[]>('investors:list', () => listInvestors())
  handle<InvestorInput, { id: string }>('investors:create', (i) => ({ id: createInvestor(i) }))
  handle<{ id: string; patch: InvestorPatch }, void>('investors:update', ({ id, patch }) =>
    updateInvestor(id, patch)
  )
  handle<{ id: string; status: InvestorStatus }, void>('investors:set-status', ({ id, status }) =>
    setInvestorStatus(id, status)
  )
  handle<{ id: string; tierId: string }, void>('investors:change-tier', ({ id, tierId }) =>
    changeInvestorTier(id, tierId)
  )
  handle<InvestmentInput, { id: string }>('investments:add', (i) => ({ id: addInvestment(i) }))
  handle<{ investorId: string }, InvestmentDto[]>('investments:list', ({ investorId }) =>
    listInvestments(investorId)
  )
  handle<{ investorId: string }, InvestorLedgerEntry[]>('investors:ledger', ({ investorId }) =>
    investorLedger(investorId)
  )
  handle<void, InvestorSummary>('investors:summary', () => investorSummary())
  handle<{ month: string }, DistributionPreview>('distributions:preview', ({ month }) =>
    previewDistribution(month)
  )
  handle<{ month: string }, { runId: string }>('distributions:create', ({ month }) =>
    createDistributionRun(month)
  )
  handle<void, DistributionRunDto[]>('distributions:list', () => listDistributionRuns())
  handle<{ runId: string }, void>('distributions:finalize', ({ runId }) => finalizeRun(runId))
  handle<{ runId: string }, void>('distributions:revert', ({ runId }) => revertRunToDraft(runId))
  handle<{ lineId: string; paid: boolean }, void>('distributions:set-paid', ({ lineId, paid }) =>
    setLinePaid(lineId, paid)
  )
  handle<{ runId: string; paid: boolean }, void>('distributions:set-all-paid', ({ runId, paid }) =>
    markRunAllPaid(runId, paid)
  )
}
