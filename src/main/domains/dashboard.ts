import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, dialog, shell } from 'electron'
import type { CsvExportRequest, DashboardSummary, MonthTrendPoint } from '@shared/domain'
import { getDb } from '../db'
import { handle } from '../ipc'
import { computePnl } from './pnl'
import { equityMeter, investorSummary } from './investors'

// ---------------------------------------------------------------------------
// dashboard summary
// ---------------------------------------------------------------------------

function monthsBack(n: number): string[] {
  const out: string[] = []
  const d = new Date()
  for (let i = n - 1; i >= 0; i--) {
    const dt = new Date(d.getFullYear(), d.getMonth() - i, 1)
    out.push(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`)
  }
  return out
}

export function dashboardSummary(): DashboardSummary {
  const { sqlite } = getDb()
  const month = new Date().toISOString().slice(0, 7)
  const pnl = computePnl(month)

  const unitsProduced = (
    sqlite
      .prepare(
        `SELECT COALESCE(SUM(qty_produced), 0) u FROM production_batches
         WHERE deleted = 0 AND substr(production_date, 1, 7) = ?`
      )
      .get(month) as { u: number }
  ).u

  const lowStockCount = (
    sqlite
      .prepare(`SELECT COUNT(*) c FROM raw_materials WHERE deleted = 0 AND stock_qty <= reorder_level`)
      .get() as { c: number }
  ).c

  const nearExpiryCount = (
    sqlite
      .prepare(
        `SELECT COUNT(*) c FROM production_batches
         WHERE deleted = 0 AND qty_remaining > 0 AND expiry_date IS NOT NULL
           AND julianday(expiry_date) - julianday('now') <= 14`
      )
      .get() as { c: number }
  ).c

  const cashCollected = (
    sqlite
      .prepare(
        `SELECT COALESCE(SUM(amount_centavos), 0) t FROM payments
         WHERE deleted = 0 AND substr(payment_date, 1, 7) = ?`
      )
      .get(month) as { t: number }
  ).t

  const receivables = (
    sqlite
      .prepare(
        `SELECT COALESCE(SUM(s.total_centavos - COALESCE(p.paid, 0)), 0) r
         FROM sales s
         LEFT JOIN (
           SELECT sale_id, SUM(amount_centavos) paid FROM payments
           WHERE deleted = 0 GROUP BY sale_id
         ) p ON p.sale_id = s.id
         WHERE s.deleted = 0 AND s.payment_status != 'paid'`
      )
      .get() as { r: number }
  ).r

  const trend: MonthTrendPoint[] = monthsBack(6).map((m) => {
    const p = computePnl(m)
    return { month: m, revenueCentavos: p.revenueCentavos, netProfitCentavos: p.netProfitCentavos }
  })

  const productionByProduct = sqlite
    .prepare(
      `SELECT p.name, COALESCE(SUM(b.qty_produced), 0) units FROM production_batches b
       JOIN products p ON p.id = b.product_id
       WHERE b.deleted = 0 AND substr(b.production_date, 1, 7) = ?
       GROUP BY p.id ORDER BY units DESC LIMIT 8`
    )
    .all(month) as Array<{ name: string; units: number }>

  const invSummary = investorSummary()

  return {
    month,
    revenueCentavos: pnl.revenueCentavos,
    netProfitCentavos: pnl.netProfitCentavos,
    grossMarginBps: pnl.grossMarginBps,
    netMarginBps: pnl.netMarginBps,
    unitsSold: pnl.unitsSold,
    unitsProduced: Number(unitsProduced),
    lowStockCount,
    nearExpiryCount,
    cashCollectedCentavos: cashCollected,
    receivablesCentavos: Math.max(0, receivables),
    mangyanFundCumulativeCentavos: invSummary.mangyanFundCumulativeCentavos,
    meter: equityMeter(),
    trend,
    expenseByGroup: pnl.opexByGroup,
    salesByChannel: pnl.salesByChannel,
    productionByProduct: productionByProduct.map((r) => ({
      productName: r.name,
      units: Number(r.units)
    }))
  }
}

// ---------------------------------------------------------------------------
// CSV export — the "transparent data" feeds
// ---------------------------------------------------------------------------

function csvEscape(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

const UTF8_BOM = '﻿' // so Excel reads UTF-8 (₱, ñ)

function toCsv(headers: string[], rows: unknown[][]): string {
  const lines = [UTF8_BOM + headers.join(','), ...rows.map((r) => r.map(csvEscape).join(','))]
  return lines.join('\r\n')
}

function pesos(centavos: number): string {
  return (centavos / 100).toFixed(2)
}

export function buildCsv(req: CsvExportRequest): { csv: string; fileName: string } {
  const { sqlite } = getDb()
  const { kind, fromMonth, toMonth } = req
  const range = (col: string): string => `substr(${col}, 1, 7) >= '${fromMonth}' AND substr(${col}, 1, 7) <= '${toMonth}'`
  let csv = ''

  switch (kind) {
    case 'sales': {
      const rows = sqlite
        .prepare(
          `SELECT s.sale_no, s.sale_date, s.channel, c.name AS client, s.total_centavos,
                  s.cogs_centavos, s.payment_status,
                  COALESCE((SELECT SUM(p.amount_centavos) FROM payments p WHERE p.sale_id = s.id AND p.deleted = 0), 0) AS paid
           FROM sales s LEFT JOIN clients c ON c.id = s.client_id
           WHERE s.deleted = 0 AND ${range('s.sale_date')}
           ORDER BY s.sale_date`
        )
        .all() as Array<Record<string, unknown>>
      csv = toCsv(
        ['Sale No', 'Date', 'Channel', 'Client', 'Total (PHP)', 'COGS (PHP)', 'Gross (PHP)', 'Payment Status', 'Paid (PHP)', 'Balance (PHP)'],
        rows.map((r) => {
          const total = r.total_centavos as number
          const cogs = r.cogs_centavos as number
          const paid = Number(r.paid ?? 0)
          return [
            r.sale_no,
            (r.sale_date as string).slice(0, 10),
            r.channel,
            r.client ?? 'Walk-in',
            pesos(total),
            pesos(cogs),
            pesos(total - cogs),
            r.payment_status,
            pesos(paid),
            pesos(Math.max(0, total - paid))
          ]
        })
      )
      break
    }
    case 'expenses': {
      const rows = sqlite
        .prepare(
          `SELECT e.expense_date, c.name AS category, c.grp, c.is_cogs, e.description, e.vendor, e.amount_centavos
           FROM expenses e JOIN expense_categories c ON c.id = e.category_id
           WHERE e.deleted = 0 AND ${range('e.expense_date')}
           ORDER BY e.expense_date`
        )
        .all() as Array<Record<string, unknown>>
      csv = toCsv(
        ['Date', 'Category', 'Group', 'Counts in COGS', 'Description', 'Vendor', 'Amount (PHP)'],
        rows.map((r) => [
          (r.expense_date as string).slice(0, 10),
          r.category,
          r.grp,
          (r.is_cogs as number) === 1 ? 'yes' : 'no',
          r.description,
          r.vendor ?? '',
          pesos(r.amount_centavos as number)
        ])
      )
      break
    }
    case 'movements': {
      const rows = sqlite
        .prepare(
          `SELECT m.movement_date, m.type, m.item_type,
                  COALESCE(p.name, r.name) AS item, m.qty, m.direction, m.unit_cost_centavos, m.reason
           FROM stock_movements m
           LEFT JOIN products p ON p.id = m.product_id
           LEFT JOIN raw_materials r ON r.id = m.raw_material_id
           WHERE m.deleted = 0 AND ${range('m.movement_date')}
           ORDER BY m.movement_date`
        )
        .all() as Array<Record<string, unknown>>
      csv = toCsv(
        ['Date', 'Type', 'Item Type', 'Item', 'Qty', 'Direction', 'Unit Cost (PHP)', 'Reason'],
        rows.map((r) => [
          (r.movement_date as string).slice(0, 10),
          r.type,
          r.item_type,
          r.item,
          r.qty,
          (r.direction as number) > 0 ? 'in' : 'out',
          r.unit_cost_centavos == null ? '' : pesos(r.unit_cost_centavos as number),
          r.reason ?? ''
        ])
      )
      break
    }
    case 'pnl': {
      const months: string[] = []
      let cursor = fromMonth
      while (cursor <= toMonth && months.length < 60) {
        months.push(cursor)
        const [y, m] = cursor.split('-').map(Number)
        const next = new Date(y, m, 1) // m is 1-based here → next month
        cursor = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`
      }
      csv = toCsv(
        ['Month', 'Revenue (PHP)', 'COGS (PHP)', 'Gross Profit (PHP)', 'Gross Margin %', 'OpEx (PHP)', 'Net Profit (PHP)', 'Net Margin %', 'Units Sold'],
        months.map((m) => {
          const p = computePnl(m)
          return [
            m,
            pesos(p.revenueCentavos),
            pesos(p.cogsCentavos),
            pesos(p.grossProfitCentavos),
            (p.grossMarginBps / 100).toFixed(2),
            pesos(p.opexCentavos),
            pesos(p.netProfitCentavos),
            (p.netMarginBps / 100).toFixed(2),
            p.unitsSold
          ]
        })
      )
      break
    }
    case 'distributions': {
      const rows = sqlite
        .prepare(
          `SELECT r.month, r.net_profit_centavos, r.status, pd.party_type, i.name AS investor,
                  pd.share_bps, pd.amount_centavos, pd.paid, pd.paid_date
           FROM profit_distributions pd
           JOIN distribution_runs r ON r.id = pd.run_id
           LEFT JOIN investors i ON i.id = pd.investor_id
           WHERE pd.deleted = 0 AND r.deleted = 0 AND r.month >= ? AND r.month <= ?
           ORDER BY r.month, pd.amount_centavos DESC`
        )
        .all(fromMonth, toMonth) as Array<Record<string, unknown>>
      csv = toCsv(
        ['Month', 'Run Status', 'Party', 'Investor', 'Share %', 'Amount (PHP)', 'Paid', 'Paid Date', 'Net Profit That Month (PHP)'],
        rows.map((r) => [
          r.month,
          r.status,
          r.party_type,
          r.investor ?? '',
          ((r.share_bps as number) / 100).toFixed(2),
          pesos(r.amount_centavos as number),
          (r.paid as number) === 1 ? 'yes' : 'no',
          r.paid_date ? (r.paid_date as string).slice(0, 10) : '',
          pesos(r.net_profit_centavos as number)
        ])
      )
      break
    }
  }

  return { csv, fileName: `kamote-${kind}-${fromMonth}-to-${toMonth}.csv` }
}

export function registerDashboardIpc(): void {
  handle<void, DashboardSummary>('dashboard:summary', () => dashboardSummary())

  handle<CsvExportRequest, { filePath: string | null }>('reports:export-csv', async (req) => {
    const { csv, fileName } = buildCsv(req)
    const { canceled, filePath } = await dialog.showSaveDialog({
      title: 'Export CSV',
      defaultPath: join(app.getPath('documents'), fileName),
      filters: [{ name: 'CSV', extensions: ['csv'] }]
    })
    if (canceled || !filePath) return { filePath: null }
    writeFileSync(filePath, csv, 'utf8')
    shell.showItemInFolder(filePath)
    return { filePath }
  })
}
