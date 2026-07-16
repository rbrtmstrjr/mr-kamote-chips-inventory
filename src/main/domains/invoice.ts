import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, BrowserWindow, dialog, shell } from 'electron'
import { eq } from 'drizzle-orm'
import type { InvoiceInfo, PaymentStatus, SaleItemDto } from '@shared/domain'
import { formatCentavos } from '@shared/money'
import { getDb } from '../db'
import { appSettings } from '../db/schema'
import { handle } from '../ipc'
import { listDeliveries, listSales } from './sales'

function settingsMap(): Record<string, string> {
  const { db } = getDb()
  const rows = db.select().from(appSettings).where(eq(appSettings.deleted, 0)).all()
  return Object.fromEntries(rows.map((r) => [r.key, r.value]))
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function prettyDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  })
}

interface ReceiptData {
  docLabel: string // "Sales Receipt" | "Delivery Receipt"
  docNo: string
  partyLabel: string // "Billed to" | "Delivered to"
  partyName: string
  dateIso: string
  items: SaleItemDto[]
  totalCentavos: number
  paymentStatus: PaymentStatus
  balanceCentavos: number
  releaseLabel: string // "Released by" | "Delivered by"
}

/**
 * Build the receipt / invoice HTML (A5). Deliberately self-contained with
 * system fonts and inline styles — it must render identically in the hidden
 * print window with no bundler involved. Shared by pickup and delivery sales.
 */
function renderReceiptHtml(d: ReceiptData): string {
  const s = settingsMap()

  const paymentLine =
    d.paymentStatus === 'paid'
      ? 'PAID — salamat po!'
      : d.paymentStatus === 'partial'
        ? `PARTIAL — balance ${formatCentavos(d.balanceCentavos)}`
        : `ON CREDIT (utang) — balance ${formatCentavos(d.balanceCentavos)}`

  const rows = d.items
    .map(
      (i) => `
      <tr>
        <td>${esc(i.productName)}</td>
        <td class="num">${i.qty}</td>
        <td class="num">${formatCentavos(i.unitPriceCentavos)}</td>
        <td class="num">${formatCentavos(i.lineTotalCentavos)}</td>
      </tr>`
    )
    .join('')

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${esc(d.docNo)}</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: Georgia, 'Times New Roman', serif;
    color: #2b2430;
    padding: 28px 32px;
    font-size: 12.5px;
    line-height: 1.45;
  }
  .head { display: flex; justify-content: space-between; align-items: flex-start;
          border-bottom: 2px solid #2b2430; padding-bottom: 14px; }
  .brand h1 { font-size: 20px; letter-spacing: -0.02em; }
  .brand p { font-size: 11px; color: #6b6472; }
  .doc { text-align: right; }
  .doc .no { font-family: 'Courier New', monospace; font-size: 13px; font-weight: bold; }
  .doc .label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.12em; color: #6b6472; }
  .meta { display: flex; justify-content: space-between; margin: 14px 0 18px; gap: 16px; }
  .meta .block { font-size: 11.5px; }
  .meta .block .t { font-size: 10px; text-transform: uppercase; letter-spacing: 0.1em; color: #6b6472; margin-bottom: 2px; }
  table { width: 100%; border-collapse: collapse; }
  thead th { text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: 0.1em;
             color: #6b6472; border-bottom: 1px solid #c9c3cf; padding: 6px 4px; }
  thead th.num, td.num { text-align: right; }
  tbody td { padding: 7px 4px; border-bottom: 1px solid #eae6ee; }
  .totals { margin-top: 10px; margin-left: auto; width: 55%; }
  .totals .row { display: flex; justify-content: space-between; padding: 3px 4px; }
  .totals .grand { border-top: 2px solid #2b2430; margin-top: 4px; padding-top: 6px;
                   font-size: 15px; font-weight: bold; }
  .status { margin-top: 14px; padding: 8px 12px; border: 1.5px solid #2b2430;
            display: inline-block; font-weight: bold; font-size: 12px; letter-spacing: 0.04em; }
  .sig { display: flex; justify-content: space-between; gap: 40px; margin-top: 44px; }
  .sig .line { flex: 1; border-top: 1px solid #2b2430; padding-top: 4px;
               text-align: center; font-size: 10.5px; color: #6b6472; }
  .foot { margin-top: 26px; text-align: center; font-size: 10.5px; color: #6b6472; }
</style>
</head>
<body>
  <div class="head">
    <div class="brand">
      <h1>${esc(s.business_name ?? 'Mr. Kamote Chips')}</h1>
      ${s.business_address ? `<p>${esc(s.business_address)}</p>` : ''}
      ${s.business_contact ? `<p>${esc(s.business_contact)}</p>` : ''}
    </div>
    <div class="doc">
      <p class="label">${esc(d.docLabel)}</p>
      <p class="no">${esc(d.docNo)}</p>
    </div>
  </div>

  <div class="meta">
    <div class="block">
      <p class="t">${esc(d.partyLabel)}</p>
      <p><strong>${esc(d.partyName)}</strong></p>
    </div>
    <div class="block" style="text-align:right">
      <p class="t">Date</p>
      <p>${prettyDate(d.dateIso)}</p>
    </div>
  </div>

  <table>
    <thead>
      <tr><th>Item</th><th class="num">Qty</th><th class="num">Price</th><th class="num">Amount</th></tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>

  <div class="totals">
    <div class="row grand"><span>Total</span><span>${formatCentavos(d.totalCentavos)}</span></div>
  </div>

  <div><span class="status">${esc(paymentLine)}</span></div>

  <div class="sig">
    <div class="line">${esc(d.releaseLabel)}</div>
    <div class="line">Received by / date</div>
  </div>

  <p class="foot">${esc(s.business_tagline ?? '')} · Keep this receipt for your records</p>
</body>
</html>`
}

/** Receipt for a sale (pickup or delivery) — the primary path. */
export function buildSaleInvoiceHtml(saleId: string): InvoiceInfo {
  const sale = listSales({ limit: 2000 }).find((x) => x.id === saleId)
  if (!sale) throw new Error('Sale not found')
  const isDelivery = sale.channel === 'delivery'
  const html = renderReceiptHtml({
    docLabel: isDelivery ? 'Delivery Receipt' : 'Sales Receipt',
    docNo: sale.saleNo,
    partyLabel: isDelivery ? 'Delivered to' : 'Billed to',
    partyName: sale.clientName ?? 'Walk-in customer',
    dateIso: sale.saleDate,
    items: sale.items,
    totalCentavos: sale.totalCentavos,
    paymentStatus: sale.paymentStatus,
    balanceCentavos: sale.balanceCentavos,
    releaseLabel: isDelivery ? 'Delivered by' : 'Released by'
  })
  return { html, suggestedFileName: `${sale.saleNo}.pdf` }
}

/** Legacy delivery-record receipt (dormant flow — kept for the backend tests). */
export function buildInvoiceHtml(deliveryId: string): InvoiceInfo {
  const delivery = listDeliveries().find((x) => x.id === deliveryId)
  if (!delivery) throw new Error('Delivery not found')
  const sale = delivery.saleId
    ? listSales({ limit: 1000 }).find((x) => x.id === delivery.saleId)
    : null
  const html = renderReceiptHtml({
    docLabel: 'Delivery Receipt',
    docNo: delivery.deliveryNo,
    partyLabel: 'Delivered to',
    partyName: delivery.clientName,
    dateIso: delivery.deliveryDate,
    items: delivery.items,
    totalCentavos: delivery.totalCentavos,
    paymentStatus: sale?.paymentStatus ?? 'unpaid',
    balanceCentavos: sale?.balanceCentavos ?? delivery.totalCentavos,
    releaseLabel: 'Delivered by'
  })
  return { html, suggestedFileName: `${delivery.deliveryNo}.pdf` }
}

export async function renderPdf(html: string): Promise<Buffer> {
  const paper = settingsMap().pdf_paper === 'A4' ? 'A4' : 'A5'
  const win = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, contextIsolation: true }
  })
  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
    return await win.webContents.printToPDF({
      pageSize: paper,
      printBackground: true,
      margins: { top: 0.4, bottom: 0.4, left: 0.4, right: 0.4 }
    })
  } finally {
    win.destroy()
  }
}

export function registerInvoiceIpc(): void {
  handle<{ saleId: string }, InvoiceInfo>('invoice:preview', ({ saleId }) =>
    buildSaleInvoiceHtml(saleId)
  )

  handle<{ saleId: string }, { filePath: string | null }>('invoice:pdf', async ({ saleId }) => {
    const { html, suggestedFileName } = buildSaleInvoiceHtml(saleId)
    const pdf = await renderPdf(html)
    const { canceled, filePath } = await dialog.showSaveDialog({
      title: 'Save receipt',
      defaultPath: join(app.getPath('documents'), suggestedFileName),
      filters: [{ name: 'PDF', extensions: ['pdf'] }]
    })
    if (canceled || !filePath) return { filePath: null }
    writeFileSync(filePath, pdf)
    shell.showItemInFolder(filePath)
    return { filePath }
  })
}
