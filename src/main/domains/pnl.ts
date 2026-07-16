import type { PnlReport, SaleChannel } from '@shared/domain'
import { getDb } from '../db'
import { handle } from '../ipc'

/**
 * The P&L engine. See PnlReport in shared/domain.ts for the two correctness
 * rules this implements. All figures are integer centavos.
 */
export function computePnl(month: string): PnlReport {
  const { sqlite } = getDb()

  // Revenue & COGS — from actual sales only (rule 1 & 2)
  const salesRow = sqlite
    .prepare(
      `SELECT COALESCE(SUM(total_centavos), 0) revenue,
              COALESCE(SUM(cogs_centavos), 0) cogs,
              COUNT(*) cnt
       FROM sales WHERE deleted = 0 AND substr(sale_date, 1, 7) = ?`
    )
    .get(month) as { revenue: number; cogs: number; cnt: number }

  const unitsRow = sqlite
    .prepare(
      `SELECT COALESCE(SUM(si.qty), 0) units FROM sale_items si
       JOIN sales s ON s.id = si.sale_id
       WHERE si.deleted = 0 AND s.deleted = 0 AND substr(s.sale_date, 1, 7) = ?`
    )
    .get(month) as { units: number }

  const channelRows = sqlite
    .prepare(
      `SELECT channel, COALESCE(SUM(total_centavos), 0) total, COUNT(*) cnt
       FROM sales WHERE deleted = 0 AND substr(sale_date, 1, 7) = ?
       GROUP BY channel ORDER BY total DESC`
    )
    .all(month) as Array<{ channel: SaleChannel; total: number; cnt: number }>

  // Operating expenses — excluding is_cogs categories (rule 2)
  const opexRows = sqlite
    .prepare(
      `SELECT c.grp, COALESCE(SUM(e.amount_centavos), 0) total
       FROM expenses e JOIN expense_categories c ON c.id = e.category_id
       WHERE e.deleted = 0 AND c.is_cogs = 0 AND substr(e.expense_date, 1, 7) = ?
       GROUP BY c.grp ORDER BY total DESC`
    )
    .all(month) as Array<{ grp: string; total: number }>

  const inventoryPurchases = sqlite
    .prepare(
      `SELECT COALESCE(SUM(e.amount_centavos), 0) total
       FROM expenses e JOIN expense_categories c ON c.id = e.category_id
       WHERE e.deleted = 0 AND c.is_cogs = 1 AND substr(e.expense_date, 1, 7) = ?`
    )
    .get(month) as { total: number }

  const revenue = salesRow.revenue
  const cogs = salesRow.cogs
  const grossProfit = revenue - cogs
  const opex = opexRows.reduce((s, r) => s + r.total, 0)
  const netProfit = grossProfit - opex

  return {
    month,
    revenueCentavos: revenue,
    cogsCentavos: cogs,
    grossProfitCentavos: grossProfit,
    grossMarginBps: revenue > 0 ? Math.round((grossProfit / revenue) * 10000) : 0,
    opexCentavos: opex,
    opexByGroup: opexRows.map((r) => ({ grp: r.grp, totalCentavos: r.total })),
    netProfitCentavos: netProfit,
    netMarginBps: revenue > 0 ? Math.round((netProfit / revenue) * 10000) : 0,
    unitsSold: Number(unitsRow.units),
    salesByChannel: channelRows.map((r) => ({
      channel: r.channel,
      totalCentavos: r.total,
      count: r.cnt
    })),
    inventoryPurchasesCentavos: inventoryPurchases.total
  }
}

/** Months (YYYY-MM) that have any sales or expenses — newest first. */
export function listActivityMonths(): string[] {
  const { sqlite } = getDb()
  const rows = sqlite
    .prepare(
      `SELECT DISTINCT substr(sale_date, 1, 7) m FROM sales WHERE deleted = 0
       UNION SELECT DISTINCT substr(expense_date, 1, 7) m FROM expenses WHERE deleted = 0
       ORDER BY m DESC`
    )
    .all() as Array<{ m: string }>
  return rows.map((r) => r.m)
}

export function registerPnlIpc(): void {
  handle<{ month: string }, PnlReport>('pnl:report', ({ month }) => computePnl(month))
  handle<void, string[]>('pnl:months', () => listActivityMonths())
}
