/**
 * DB-logic self-test. Run with:
 *   KAMOTE_SELFTEST=1 KAMOTE_DB_PATH=<temp>.db npm run dev
 * The app starts headless-ish, exercises domain logic against the temp DB,
 * prints [selftest] PASS/FAIL lines, and quits with code 0/1.
 * Extend per deliverable — this is the "confirm it runs" gate.
 */
import { getDb } from './db'
import * as inv from './domains/inventory'
import * as prod from './domains/production'
import * as sal from './domains/sales'
import { buildSaleInvoiceHtml, renderPdf } from './domains/invoice'
import * as exp from './domains/expenses'
import * as pay from './domains/payroll'
import { computePnl } from './domains/pnl'
import * as invst from './domains/investors'
import { buildCsv, dashboardSummary } from './domains/dashboard'
import * as sync from './domains/sync'
import * as auth from './domains/auth'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

type Check = [name: string, fn: () => void | Promise<void>]

function approx(a: number, b: number, eps = 1e-6): boolean {
  return Math.abs(a - b) <= eps
}

function assert(cond: boolean, message: string): void {
  if (!cond) throw new Error(message)
}

export async function runSelfTest(): Promise<boolean> {
  const checks: Check[] = []
  const add = (name: string, fn: () => void): void => {
    checks.push([name, fn])
  }

  // ------------------------------------------------------------ inventory (D2)
  add('seeded products list', () => {
    const products = inv.listProducts()
    assert(products.length === 9, `expected 9 seeded products, got ${products.length}`)
    const sweet = products.find((p) => p.flavor === 'Sweet')
    assert(sweet?.priceCentavos === 3700, 'Sweet should be ₱37')
    assert(products.every((p) => p.stockQty === 0), 'fresh stock should be zero')
  })

  add('product CRUD', () => {
    const id = inv.createProduct({
      base: 'kamote',
      flavor: 'Garlic Test',
      packSize: '70g',
      costCentavos: 1800,
      priceCentavos: 3500,
      active: true
    })
    let created = inv.listProducts().find((p) => p.id === id)
    assert(!!created && created.name === 'Kamote Garlic Test 70g', 'auto-name from base+flavor')
    inv.updateProduct(id, {
      base: 'kamote',
      flavor: 'Garlic Test',
      packSize: '70g',
      costCentavos: 1900,
      priceCentavos: 3600,
      active: false
    })
    created = inv.listProducts().find((p) => p.id === id)
    assert(created?.costCentavos === 1900 && created.active === false, 'update applied')
    inv.softDeleteProduct(id)
    assert(!inv.listProducts().some((p) => p.id === id), 'soft-deleted product hidden')
  })

  add('purchase updates stock, moving-average cost, expense, movement', () => {
    const kamote = inv.listMaterials().find((m) => m.name === 'Kamote')!
    inv.purchaseMaterial({
      materialId: kamote.id,
      qty: 10,
      unitCostCentavos: 4000, // ₱40/kg
      vendor: 'Test Farm',
      date: '2026-07-01',
      logExpense: true
    })
    inv.purchaseMaterial({
      materialId: kamote.id,
      qty: 10,
      unitCostCentavos: 6000, // ₱60/kg → avg ₱50
      vendor: 'Test Farm',
      date: '2026-07-02',
      logExpense: false
    })
    const after = inv.listMaterials().find((m) => m.id === kamote.id)!
    assert(approx(after.stockQty, 20), `stock should be 20, got ${after.stockQty}`)
    assert(after.unitCostCentavos === 5000, `moving avg should be 5000, got ${after.unitCostCentavos}`)

    const { sqlite } = getDb()
    const expenseCount = (
      sqlite
        .prepare(
          `SELECT COUNT(*) c FROM expenses WHERE deleted = 0 AND description LIKE 'Stock-in:%Kamote%'`
        )
        .get() as { c: number }
    ).c
    assert(expenseCount === 1, `exactly one expense logged, got ${expenseCount}`)

    const movements = inv.listMovements({ rawMaterialId: kamote.id, type: 'purchase' })
    assert(movements.length === 2, 'two purchase movements')
    assert(movements.every((m) => m.direction === 1), 'purchases are stock-in')
  })

  add('adjustment and spoilage respect stock limits', () => {
    const oil = inv.listMaterials().find((m) => m.name === 'Cooking Oil')!
    inv.adjustStock({
      itemType: 'raw_material',
      itemId: oil.id,
      delta: 5,
      movementType: 'adjustment',
      reason: 'initial count',
      date: '2026-07-03'
    })
    inv.adjustStock({
      itemType: 'raw_material',
      itemId: oil.id,
      delta: -2,
      movementType: 'spoilage',
      reason: 'nabulok',
      date: '2026-07-04'
    })
    const after = inv.listMaterials().find((m) => m.id === oil.id)!
    assert(approx(after.stockQty, 3), `oil stock should be 3, got ${after.stockQty}`)

    let threw = false
    try {
      inv.adjustStock({
        itemType: 'raw_material',
        itemId: oil.id,
        delta: -99,
        movementType: 'adjustment',
        reason: 'too much',
        date: '2026-07-04'
      })
    } catch {
      threw = true
    }
    assert(threw, 'over-withdrawal must throw')
    assert(approx(inv.listMaterials().find((m) => m.id === oil.id)!.stockQty, 3), 'stock unchanged after failed tx')
  })

  add('product stock adjustment + ledger math', () => {
    const original = inv.listProducts().find((p) => p.flavor === 'Original')!
    inv.adjustStock({
      itemType: 'product',
      itemId: original.id,
      delta: 50,
      movementType: 'adjustment',
      reason: 'beginning inventory',
      date: '2026-07-05'
    })
    inv.adjustStock({
      itemType: 'product',
      itemId: original.id,
      delta: -3,
      movementType: 'spoilage',
      reason: 'nasira packaging',
      date: '2026-07-06'
    })
    const after = inv.listProducts().find((p) => p.id === original.id)!
    assert(after.stockQty === 47, `stock should be 47, got ${after.stockQty}`)
    const summary = inv.inventorySummary()
    assert(summary.finishedUnits >= 47, 'summary counts finished units')
  })

  // ------------------------------------------------------------ production (D3)
  add('production batch consumes materials, computes cost', () => {
    const cheese = inv.listProducts().find((p) => p.name === 'Kamote Cheese 70g')!
    const kamote = inv.listMaterials().find((m) => m.name === 'Kamote')!
    const oil = inv.listMaterials().find((m) => m.name === 'Cooking Oil')!
    const kamoteBefore = kamote.stockQty
    const oilBefore = oil.stockQty

    // kamote avg cost 5000 (from D2 test), oil avg 0 (adjusted in, never purchased)
    const res = prod.createBatch({
      productId: cheese.id,
      qtyProduced: 100,
      productionDate: '2026-07-06',
      expiryDate: '2026-09-06',
      materials: [
        { materialId: kamote.id, qtyUsed: 10 },
        { materialId: oil.id, qtyUsed: 2 }
      ],
      notes: 'selftest batch'
    })
    assert(res.batchNo.startsWith('B-20260706-'), `batch no format, got ${res.batchNo}`)

    const batch = prod.listBatches().find((b) => b.id === res.batchId)!
    assert(batch.batchCostCentavos === 10 * 5000, `batch cost 50000, got ${batch.batchCostCentavos}`)
    assert(batch.costPerUnitCentavos === 500, `cost/unit 500, got ${batch.costPerUnitCentavos}`)
    assert(batch.qtyRemaining === 100, 'remaining = produced')
    assert(batch.materials.length === 2, 'two material lines')

    const kamoteAfter = inv.listMaterials().find((m) => m.id === kamote.id)!
    const oilAfter = inv.listMaterials().find((m) => m.id === oil.id)!
    assert(approx(kamoteAfter.stockQty, kamoteBefore - 10), 'kamote stock decremented')
    assert(approx(oilAfter.stockQty, oilBefore - 2), 'oil stock decremented')

    const cheeseAfter = inv.listProducts().find((p) => p.id === cheese.id)!
    assert(cheeseAfter.stockQty === 100, `cheese stock 100, got ${cheeseAfter.stockQty}`)
  })

  add('batch rejects insufficient materials', () => {
    const cheese = inv.listProducts().find((p) => p.name === 'Kamote Cheese 70g')!
    const kamote = inv.listMaterials().find((m) => m.name === 'Kamote')!
    let threw = false
    try {
      prod.createBatch({
        productId: cheese.id,
        qtyProduced: 10,
        productionDate: '2026-07-06',
        expiryDate: null,
        materials: [{ materialId: kamote.id, qtyUsed: 99999 }]
      })
    } catch {
      threw = true
    }
    assert(threw, 'must throw on insufficient stock')
  })

  add('FEFO consumes earliest expiry first, falls back to std cost', () => {
    const { db } = getDb()
    const cheese = inv.listProducts().find((p) => p.name === 'Kamote Cheese 70g')!
    const kamote = inv.listMaterials().find((m) => m.name === 'Kamote')!
    // second batch, EARLIER expiry than the first (2026-09-06) → FEFO must take this first
    const res2 = prod.createBatch({
      productId: cheese.id,
      qtyProduced: 20,
      productionDate: '2026-07-06',
      expiryDate: '2026-08-01',
      materials: [{ materialId: kamote.id, qtyUsed: 2 }]
    })
    const result = db.transaction((tx) => prod.consumeFefo(tx, cheese.id, 30))
    assert(result.allocations.length === 2, `two allocations, got ${result.allocations.length}`)
    assert(result.allocations[0].batchId === res2.batchId, 'earliest expiry consumed first')
    assert(result.allocations[0].qty === 20, 'first allocation drains the early batch')
    assert(result.allocations[1].qty === 10, 'remainder from later batch')
    const batches = prod.listBatches()
    assert(batches.find((b) => b.id === res2.batchId)!.qtyRemaining === 0, 'early batch empty')
    // cogs: 20×500 (batch2 cost/unit: 2kg×5000/20=500) + 10×500 = 15000
    assert(result.totalCogsCentavos === 15000, `cogs 15000, got ${result.totalCogsCentavos}`)
  })

  // ------------------------------------------------------------ order-to-cash (D4)
  add('direct sale: actual revenue, FEFO cogs, stock out, paid in full', () => {
    const cheese = inv.listProducts().find((p) => p.name === 'Kamote Cheese 70g')!
    const stockBefore = cheese.stockQty
    const res = sal.createSale({
      channel: 'pickup',
      saleDate: '2026-07-07',
      items: [{ productId: cheese.id, qty: 5, unitPriceCentavos: 3500 }],
      payment: { kind: 'paid', method: 'cash' }
    })
    const sale = sal.listSales().find((s) => s.id === res.saleId)!
    assert(sale.totalCentavos === 17500, `revenue 5×3500=17500, got ${sale.totalCentavos}`)
    assert(sale.cogsCentavos === 2500, `FEFO cogs 5×500=2500, got ${sale.cogsCentavos}`)
    assert(sale.paymentStatus === 'paid' && sale.balanceCentavos === 0, 'paid in full')
    const after = inv.listProducts().find((p) => p.id === cheese.id)!
    assert(after.stockQty === stockBefore - 5, 'stock decremented via ledger')
    const movements = inv.listMovements({ productId: cheese.id, type: 'sale_out' })
    assert(movements.length === 1 && movements[0].qty === 5, 'sale_out movement written')
  })

  add('utang sale + partial then full payment updates receivables', () => {
    const clientId = sal.createClient({ name: 'Tindahan ni Aling Rosa', contact: '0917 000 0000' })
    const cheese = inv.listProducts().find((p) => p.name === 'Kamote Cheese 70g')!
    const res = sal.createSale({
      channel: 'delivery',
      clientId,
      saleDate: '2026-07-07',
      items: [{ productId: cheese.id, qty: 10, unitPriceCentavos: 3500 }],
      payment: { kind: 'utang', method: 'cash' }
    })
    let receivables = sal.listReceivables()
    const row = receivables.find((r) => r.saleId === res.saleId)
    assert(!!row && row.balanceCentavos === 35000, 'utang balance 35000')

    sal.recordPayment({
      saleId: res.saleId,
      amountCentavos: 20000,
      method: 'gcash',
      paymentDate: '2026-07-07'
    })
    let sale = sal.listSales().find((s) => s.id === res.saleId)!
    assert(sale.paymentStatus === 'partial' && sale.balanceCentavos === 15000, 'partial applied')

    sal.recordPayment({
      saleId: res.saleId,
      amountCentavos: 15000,
      method: 'cash',
      paymentDate: '2026-07-07'
    })
    sale = sal.listSales().find((s) => s.id === res.saleId)!
    assert(sale.paymentStatus === 'paid' && sale.balanceCentavos === 0, 'fully settled')
    receivables = sal.listReceivables()
    assert(!receivables.some((r) => r.saleId === res.saleId), 'gone from receivables')

    const client = sal.listClients().find((c) => c.id === clientId)!
    assert(client.outstandingCentavos === 0, 'client outstanding zero')
    assert(client.totalSalesCentavos === 35000, 'client lifetime sales tracked')
  })

  add('client payment waterfalls across unpaid sales oldest-first', () => {
    const clientId = sal.createClient({ name: 'Aling Nena (waterfall)' })
    const prod = inv
      .listProducts()
      .filter((p) => p.active && p.stockQty >= 2)
      .sort((a, b) => b.stockQty - a.stockQty)[0]
    // Two utang sales on different days: ₱350 (older) then ₱150.
    // Dated in June on purpose — every other aggregate check (P&L, dashboard,
    // CSV) is scoped to July/August, so this isolated data can't skew them.
    const s1 = sal.createSale({
      channel: 'delivery',
      clientId,
      saleDate: '2026-06-05',
      items: [{ productId: prod.id, qty: 1, unitPriceCentavos: 35000 }],
      payment: { kind: 'utang', method: 'cash' }
    })
    const s2 = sal.createSale({
      channel: 'delivery',
      clientId,
      saleDate: '2026-06-06',
      items: [{ productId: prod.id, qty: 1, unitPriceCentavos: 15000 }],
      payment: { kind: 'utang', method: 'cash' }
    })

    // ₱400 lump sum settles the older ₱350 fully, reduces the ₱150 by ₱50
    const res = sal.recordClientPayment({
      clientId,
      amountCentavos: 40000,
      method: 'cash',
      paymentDate: '2026-07-07'
    })
    assert(res.appliedCentavos === 40000, `applied 40000, got ${res.appliedCentavos}`)
    const a1 = res.allocations.find((a) => a.saleId === s1.saleId)!
    const a2 = res.allocations.find((a) => a.saleId === s2.saleId)!
    assert(a1.appliedCentavos === 35000 && a1.fullyPaid, 'oldest sale settled first')
    assert(a2.appliedCentavos === 5000 && !a2.fullyPaid, 'remainder reduces the next sale')

    const sale1 = sal.listSales().find((s) => s.id === s1.saleId)!
    const sale2 = sal.listSales().find((s) => s.id === s2.saleId)!
    assert(sale1.paymentStatus === 'paid' && sale1.balanceCentavos === 0, 'sale1 fully paid')
    assert(sale2.paymentStatus === 'partial' && sale2.balanceCentavos === 10000, 'sale2 partial, 10000 left')

    let waterfallClient = sal.listClients().find((c) => c.id === clientId)!
    assert(waterfallClient.outstandingCentavos === 10000, `outstanding 10000, got ${waterfallClient.outstandingCentavos}`)

    // overpayment is capped at what is still owed
    const res2 = sal.recordClientPayment({
      clientId,
      amountCentavos: 50000,
      method: 'cash',
      paymentDate: '2026-07-08'
    })
    assert(res2.appliedCentavos === 10000, `overpay capped to 10000, got ${res2.appliedCentavos}`)
    waterfallClient = sal.listClients().find((c) => c.id === clientId)!
    assert(waterfallClient.outstandingCentavos === 0, 'client fully settled')

    // paying a client with no utang is rejected
    let threw = false
    try {
      sal.recordClientPayment({ clientId, amountCentavos: 1000, method: 'cash', paymentDate: '2026-07-08' })
    } catch {
      threw = true
    }
    assert(threw, 'paying a settled client is rejected')
  })

  add('order → delivery → complete: delivery_out + sale + fulfilled', () => {
    const clientId = sal.createClient({ name: 'Canteen ni Kuya Jun' })
    const cheese = inv.listProducts().find((p) => p.name === 'Kamote Cheese 70g')!
    const order = sal.createOrder({
      clientId,
      orderDate: '2026-07-07',
      items: [{ productId: cheese.id, qty: 3, unitPriceCentavos: 3500 }]
    })
    const delivery = sal.createDelivery({
      clientId,
      orderId: order.orderId,
      deliveryDate: '2026-07-07',
      items: [{ productId: cheese.id, qty: 3, unitPriceCentavos: 3500 }]
    })
    const stockBefore = inv.listProducts().find((p) => p.id === cheese.id)!.stockQty
    const completed = sal.completeDelivery({
      deliveryId: delivery.deliveryId,
      payment: { kind: 'paid', method: 'cash' }
    })
    assert(completed.saleNo.startsWith('S-'), 'sale generated')
    const after = inv.listProducts().find((p) => p.id === cheese.id)!
    assert(after.stockQty === stockBefore - 3, 'stock out on completion')
    const dOut = inv.listMovements({ productId: cheese.id, type: 'delivery_out' })
    assert(dOut.length === 1 && dOut[0].qty === 3, 'delivery_out movement')
    const deliveryAfter = sal.listDeliveries().find((d) => d.id === delivery.deliveryId)!
    assert(deliveryAfter.status === 'delivered' && !!deliveryAfter.saleId, 'delivery closed')
    const orderAfter = sal.listOrders().find((o) => o.id === order.orderId)!
    assert(orderAfter.status === 'fulfilled', 'order fulfilled')
    const saleRow = sal.listSales().find((s) => s.deliveryId === delivery.deliveryId)!
    assert(saleRow.channel === 'delivery', 'sale tagged to delivery channel')
  })

  add('sale receipt HTML contains the receipt facts', () => {
    const sale = sal.listSales().find((s) => s.channel === 'pickup' && s.paymentStatus === 'paid')!
    const { html, suggestedFileName } = buildSaleInvoiceHtml(sale.id)
    assert(suggestedFileName === `${sale.saleNo}.pdf`, 'file name from sale no')
    assert(html.includes(sale.saleNo), 'has sale no')
    assert(html.includes('Sales Receipt'), 'pickup sale labelled Sales Receipt')
    assert(html.includes('Kamote Cheese 70g'), 'has item name')
    assert(html.includes('PAID'), 'has payment status')
  })

  add('printToPDF renders a real PDF from a sale receipt', async () => {
    const sale = sal.listSales().find((s) => s.channel === 'pickup')!
    const { html } = buildSaleInvoiceHtml(sale.id)
    const pdf = await renderPdf(html)
    assert(pdf.length > 2000, `pdf has content, got ${pdf.length} bytes`)
    assert(pdf.subarray(0, 5).toString('latin1') === '%PDF-', 'starts with %PDF-')
  })

  add('sale guards: utang needs client, stock must suffice', () => {
    const taro = inv.listProducts().find((p) => p.name === 'Taro Cheese 70g')!
    let threw = false
    try {
      sal.createSale({
        channel: 'pickup',
        saleDate: '2026-07-07',
        items: [{ productId: taro.id, qty: 1, unitPriceCentavos: 3500 }],
        payment: { kind: 'paid', method: 'cash' }
      })
    } catch {
      threw = true
    }
    assert(threw, 'zero-stock taro sale must throw')

    const cheese = inv.listProducts().find((p) => p.name === 'Kamote Cheese 70g')!
    threw = false
    try {
      sal.createSale({
        channel: 'pickup',
        saleDate: '2026-07-07',
        items: [{ productId: cheese.id, qty: 1, unitPriceCentavos: 3500 }],
        payment: { kind: 'utang', method: 'cash' }
      })
    } catch {
      threw = true
    }
    assert(threw, 'utang without client must throw')
  })

  // ------------------------------------------------------------ expenses (D5)
  add('expense CRUD + summary + purchase auto-expense present', () => {
    const cats = exp.listExpenseCategories()
    assert(cats.length === 13, `13 seeded categories (incl. Others), got ${cats.length}`)
    assert(cats.some((c) => c.name === 'Others'), 'catch-all Others category seeded')
    const labor = cats.find((c) => c.name === 'Labor / Sahod')!
    const id = exp.createExpense({
      categoryId: labor.id,
      description: 'Sahod ni Marlon',
      expenseDate: '2026-07-07',
      amountCentavos: 2_000_000 // ₱20,000
    })
    assert(typeof id === 'string', 'created')
    const list = exp.listExpenses({ month: '2026-07' })
    assert(list.some((e) => e.description === 'Sahod ni Marlon'), 'labor expense listed')
    // the D2 purchase logged an automatic expense under Raw Materials (is_cogs)
    assert(
      list.some((e) => e.categoryName === 'Raw Materials' && e.description.startsWith('Stock-in:')),
      'purchase auto-expense in the list'
    )
    const summary = exp.expenseSummary('2026-07')
    assert(summary.monthTotalCentavos >= 2000000 + 40000, 'summary total includes both')
    assert(summary.byGroup.length >= 2, 'grouped totals present')
  })

  // ------------------------------------------------------------ payroll
  add('payroll creates a linked Labor expense and can be removed', () => {
    const workerId = pay.createWorker({
      name: 'Marlon Reyes',
      role: 'Fryer',
      employmentType: 'fulltime',
      rateType: 'daily',
      rateCentavos: 50_000, // ₱500/day
      active: true
    })
    const worker = pay.listWorkers().find((w) => w.id === workerId)!
    assert(worker.rateCentavos === 50_000, 'worker rate stored')
    assert(worker.rateType === 'daily' && worker.employmentType === 'fulltime', 'rate & employment type stored')

    // a monthly full-timer round-trips too
    const salariedId = pay.createWorker({
      name: 'Aling Bebang',
      role: 'Supervisor',
      employmentType: 'fulltime',
      rateType: 'monthly',
      rateCentavos: 1_500_000, // ₱15,000/mo
      active: true
    })
    const salaried = pay.listWorkers().find((w) => w.id === salariedId)!
    assert(salaried.rateType === 'monthly' && salaried.rateCentavos === 1_500_000, 'monthly rate stored')

    const before = exp.expenseSummary('2026-07').monthTotalCentavos
    const { entryId } = pay.recordPayroll({
      workerId,
      payDate: '2026-07-07',
      periodLabel: 'Week 27',
      amountCentavos: 300_000 // ₱3,000
    })
    const entry = pay.listPayrollEntries().find((e) => e.id === entryId)!
    assert(entry.amountCentavos === 300_000 && entry.workerName === 'Marlon Reyes', 'entry recorded')
    assert(!!entry.expenseId, 'entry linked to an expense')

    // the expense shows up under Labor / Sahod and raises the month total
    const expensesList = exp.listExpenses({ month: '2026-07' })
    const linked = expensesList.find((e) => e.id === entry.expenseId)!
    assert(linked.categoryName === 'Labor / Sahod', 'expense filed under Labor / Sahod')
    assert(linked.isCogs === false, 'labor is OpEx, not COGS')
    assert(linked.description.includes('Marlon Reyes'), 'expense names the worker')
    assert(linked.amountCentavos === 300_000, 'expense amount matches payroll')
    assert(
      exp.expenseSummary('2026-07').monthTotalCentavos === before + 300_000,
      'month expense total rose by the payroll amount'
    )
    assert(pay.listWorkers().find((w) => w.id === workerId)!.totalPaidCentavos === 300_000, 'lifetime paid tracked')

    // deleting the payroll entry removes the linked expense too
    pay.deletePayroll(entryId)
    assert(!pay.listPayrollEntries().some((e) => e.id === entryId), 'entry gone')
    assert(
      !exp.listExpenses({ month: '2026-07' }).some((e) => e.id === entry.expenseId),
      'linked expense removed with it'
    )
    assert(
      exp.expenseSummary('2026-07').monthTotalCentavos === before,
      'month total back to where it started'
    )
  })

  // ------------------------------------------------------------ P&L engine (D6)
  add('P&L: actual revenue, FEFO COGS, is_cogs purchases excluded from OpEx', () => {
    const pnl = computePnl('2026-07')
    // Sales recorded by earlier checks: 17500 + 35000 + 10500 = 63000
    assert(pnl.revenueCentavos === 63000, `revenue 63000, got ${pnl.revenueCentavos}`)
    // COGS: (5 + 10 + 3) packs × 500 batch cost = 9000
    assert(pnl.cogsCentavos === 9000, `cogs 9000, got ${pnl.cogsCentavos}`)
    assert(pnl.grossProfitCentavos === 54000, 'gross profit = revenue − cogs')
    assert(pnl.grossMarginBps === Math.round((54000 / 63000) * 10000), 'gross margin bps')
    // OpEx: ONLY the ₱20,000 labor expense. The ₱400 raw-material purchase
    // (is_cogs) must NOT appear — that's the false-loss bug the spec bans.
    assert(pnl.opexCentavos === 2000000, `opex 2000000, got ${pnl.opexCentavos}`)
    assert(pnl.inventoryPurchasesCentavos === 40000, 'purchases surfaced separately')
    assert(pnl.netProfitCentavos === 54000 - 2000000, 'net = gross − opex')
    assert(pnl.unitsSold === 18, `18 packs sold, got ${pnl.unitsSold}`)
    // pickup (direct sale) + delivery (utang sale + completed delivery)
    assert(pnl.salesByChannel.length === 2, 'pickup + delivery methods')
    // leftover stock must NOT create revenue: only 18 of the 120 produced sold
    const totalProduced = 120
    assert(pnl.revenueCentavos < totalProduced * 3500, 'no phantom revenue from stock')
  })

  // ------------------------------------------------------------ investors (D7)
  add('investor creation, term end, equity meter', () => {
    const tiers = invst.listTiers()
    assert(tiers.length === 5, `5 seeded tiers, got ${tiers.length}`)
    const kamotito = tiers.find((t) => t.name === 'Kamotito')!
    const id = invst.createInvestor({
      name: 'Mang Tomas',
      contact: '0917 111 2222',
      tierId: kamotito.id,
      joinDate: '2026-08-01',
      initialInvestmentCentavos: 5_000_000 // ₱50,000
    })
    const investor = invst.listInvestors().find((i) => i.id === id)!
    assert(investor.equityBps === 500, 'equity from tier (5%)')
    assert(investor.termEnd?.startsWith('2028-08-01') === true, `term end +24mo, got ${investor.termEnd}`)
    assert(investor.totalInvestedCentavos === 5_000_000, 'initial investment recorded')
    // buyback: ₱50,000 × 1.25 (default 25% premium) = ₱62,500
    assert(
      investor.buybackIndicativeCentavos === 6_250_000,
      `buyback 6250000, got ${investor.buybackIndicativeCentavos}`
    )
    const meter = invst.equityMeter()
    assert(meter.totalBps === 500 + 500 + 500, `meter 15%, got ${meter.totalBps}`)
    assert(!meter.nearCeiling && !meter.overAllocated, 'far from ceiling')
  })

  add('distribution waterfall: mangyan → reserve → investors → owner remainder', () => {
    // Make August profitable: sell 40 packs @ ₱35 (batch cost ₱5 each)
    const cheese = inv.listProducts().find((p) => p.name === 'Kamote Cheese 70g')!
    sal.createSale({
      channel: 'pickup',
      saleDate: '2026-08-15',
      items: [{ productId: cheese.id, qty: 40, unitPriceCentavos: 3500 }],
      payment: { kind: 'paid', method: 'cash' }
    })
    const pnl = computePnl('2026-08')
    assert(pnl.netProfitCentavos === 120000, `Aug net 120000, got ${pnl.netProfitCentavos}`)

    const preview = invst.previewDistribution('2026-08')
    assert(!preview.alreadyRun, 'not yet run')
    const mangyan = preview.lines.find((l) => l.partyType === 'mangyan_fund')!
    const reserve = preview.lines.find((l) => l.partyType === 'reserve')!
    const investor = preview.lines.find((l) => l.partyType === 'investor')!
    const owner = preview.lines.find((l) => l.partyType === 'owner')!
    assert(mangyan.amountCentavos === 6000, `mangyan 5% = 6000, got ${mangyan.amountCentavos}`)
    assert(reserve.amountCentavos === 6000, 'reserve 5% = 6000')
    assert(investor.amountCentavos === 6000, 'Mang Tomas 5% = 6000')
    assert(owner.amountCentavos === 102000, `owner remainder 102000, got ${owner.amountCentavos}`)
    const sum = preview.lines.reduce((s, l) => s + l.amountCentavos, 0)
    assert(sum === pnl.netProfitCentavos, 'lines sum exactly to net profit')

    const { runId } = invst.createDistributionRun('2026-08')
    invst.finalizeRun(runId)
    const run = invst.listDistributionRuns().find((r) => r.id === runId)!
    assert(run.status === 'final' && run.lines.length === 4, 'run finalized with 4 lines')

    // duplicate + no-profit guards
    let threw = false
    try {
      invst.createDistributionRun('2026-08')
    } catch {
      threw = true
    }
    assert(threw, 'duplicate month must throw')
    threw = false
    try {
      invst.createDistributionRun('2026-07') // July net is negative in this dataset
    } catch {
      threw = true
    }
    assert(threw, 'no-profit month must throw')

    // paid tracking + cumulative Mangyan fund
    const line = run.lines.find((l) => l.partyType === 'investor')!
    invst.setLinePaid(line.id, true)
    const investorAfter = invst.listInvestors().find((i) => i.name === 'Mang Tomas')!
    assert(investorAfter.unpaidDistributionsCentavos === 0, 'investor line settled')
    assert(investorAfter.distributedCentavos === 6000, 'distribution credited')
    const summary = invst.investorSummary()
    assert(
      summary.mangyanFundCumulativeCentavos === 6000,
      `Mangyan cumulative 6000, got ${summary.mangyanFundCumulativeCentavos}`
    )
  })

  add('equity guardrail blocks allocations past 100%', () => {
    const flavorBoss = invst.listTiers().find((t) => t.name === 'Flavor Boss')!
    const created: string[] = []
    for (let i = 1; i <= 3; i++) {
      created.push(
        invst.createInvestor({
          name: `FB Test ${i}`,
          tierId: flavorBoss.id,
          joinDate: '2026-08-01',
          initialInvestmentCentavos: 30_000_000
        })
      )
    }
    // now at 5+5 base + 5 (Kamotito) + 75 = 90%; warn threshold is 90%
    const meter = invst.equityMeter()
    assert(meter.totalBps === 9000, `meter at 90%, got ${meter.totalBps}`)
    assert(meter.nearCeiling, 'warning zone reached')
    let threw = false
    try {
      invst.createInvestor({
        name: 'FB Test 4',
        tierId: flavorBoss.id,
        joinDate: '2026-08-01',
        initialInvestmentCentavos: 30_000_000
      })
    } catch {
      threw = true
    }
    assert(threw, '4th Flavor Boss (25%) would pass 100% — must throw')
    // minimum investment enforced
    threw = false
    try {
      invst.createInvestor({
        name: 'Barya Lang',
        tierId: flavorBoss.id,
        joinDate: '2026-08-01',
        initialInvestmentCentavos: 1_000_00
      })
    } catch {
      threw = true
    }
    assert(threw, 'below tier minimum must throw')
    for (const id of created) invst.setInvestorStatus(id, 'exited')
    assert(invst.equityMeter().totalBps === 1500, 'meter back to 15% after exits')
  })

  add('change tier updates equity and enforces the tier minimum', () => {
    const tiers = invst.listTiers().sort((a, b) => a.tierNo - b.tierNo)
    const low = tiers[0]
    const high = tiers.find((t) => t.equityBps > low.equityBps)!
    // invest enough to satisfy the higher tier's minimum
    const invId = invst.createInvestor({
      name: 'Tier Mover',
      tierId: low.id,
      joinDate: '2026-08-01',
      initialInvestmentCentavos: Math.max(high.minInvestmentCentavos, low.minInvestmentCentavos)
    })
    let mover = invst.listInvestors().find((i) => i.id === invId)!
    assert(mover.equityBps === low.equityBps, 'starts at the low tier equity')

    invst.changeInvestorTier(invId, high.id)
    mover = invst.listInvestors().find((i) => i.id === invId)!
    assert(
      mover.tierId === high.id && mover.equityBps === high.equityBps,
      `tier + equity move to ${high.name}, got ${mover.equityBps}bps`
    )

    // a tier whose minimum they can't cover is rejected
    const pricey = tiers.find((t) => t.minInvestmentCentavos > mover.totalInvestedCentavos)
    if (pricey) {
      let threw = false
      try {
        invst.changeInvestorTier(invId, pricey.id)
      } catch {
        threw = true
      }
      assert(threw, 'tier above their invested minimum is rejected')
    }

    // the ledger surfaces their capital movement
    const ledger = invst.investorLedger(invId)
    assert(ledger.some((e) => e.kind === 'capital'), 'ledger shows the capital movement')

    // cleanup — exit so the equity meter returns to baseline for later checks
    invst.setInvestorStatus(invId, 'exited')
    assert(invst.equityMeter().totalBps === 1500, 'meter back to baseline after cleanup')
  })

  // ------------------------------------------------------------ dashboard + CSV (D8)
  add('dashboard summary aggregates the month correctly', () => {
    const s = dashboardSummary()
    assert(s.month === '2026-07', `month is 2026-07 in this test run, got ${s.month}`)
    assert(s.revenueCentavos === 63000, `July revenue 63000, got ${s.revenueCentavos}`)
    assert(s.unitsSold === 18, 'units sold 18')
    assert(s.unitsProduced === 120, `units produced 120, got ${s.unitsProduced}`)
    assert(s.receivablesCentavos === 0, 'no outstanding utang in test data')
    assert(s.mangyanFundCumulativeCentavos === 6000, 'Mangyan cumulative carried in')
    assert(s.trend.length === 6, 'six trend points')
    const july = s.trend.find((t) => t.month === '2026-07')!
    assert(july.revenueCentavos === 63000, 'trend contains July revenue')
    assert(s.lowStockCount >= 1, 'low stock materials counted')
    assert(s.meter.totalBps === 1500, 'equity meter rides along')
  })

  add('CSV exports carry the right rows', () => {
    const sales = buildCsv({ kind: 'sales', fromMonth: '2026-07', toMonth: '2026-08' })
    const salesLines = sales.csv.trim().split('\r\n')
    assert(salesLines.length === 1 + 4, `4 sales rows, got ${salesLines.length - 1}`)
    assert(sales.csv.includes('S-20260707-01'), 'has sale no')
    assert(sales.csv.includes('175.00'), 'pesos formatted')
    assert(sales.fileName === 'kamote-sales-2026-07-to-2026-08.csv', 'file name')

    const pnl = buildCsv({ kind: 'pnl', fromMonth: '2026-07', toMonth: '2026-08' })
    const pnlLines = pnl.csv.trim().split('\r\n')
    assert(pnlLines.length === 1 + 2, 'two monthly P&L rows')
    assert(pnl.csv.includes('1200.00'), 'August net ₱1,200.00 present')

    const dist = buildCsv({ kind: 'distributions', fromMonth: '2026-08', toMonth: '2026-08' })
    assert(dist.csv.includes('mangyan_fund') && dist.csv.includes('60.00'), 'mangyan line exported')

    const movements = buildCsv({ kind: 'movements', fromMonth: '2026-07', toMonth: '2026-08' })
    assert(movements.csv.split('\r\n').length > 8, 'movement rows exported')

    const expenses = buildCsv({ kind: 'expenses', fromMonth: '2026-07', toMonth: '2026-07' })
    assert(expenses.csv.includes('Sahod ni Marlon') && expenses.csv.includes('no'), 'expense rows + cogs flag')
  })

  // ------------------------------------------------------------ sync engine (D9)
  add('local_state holds secrets; PIN moved out of synced settings', () => {
    const pin = sync.getLocalState('owner_pin_hash')
    assert(!!pin && pin.startsWith('$2'), 'bcrypt PIN hash lives in local_state')
    const { sqlite } = getDb()
    const inSettings = sqlite
      .prepare(`SELECT COUNT(*) c FROM app_settings WHERE key = 'owner_pin_hash'`)
      .get() as { c: number }
    assert(inSettings.c === 0, 'PIN hash is NOT in synced app_settings')
    sync.setLocalState('sync_probe', 'x')
    assert(sync.getLocalState('sync_probe') === 'x', 'set/get roundtrip')
    sync.deleteLocalState('sync_probe')
    assert(sync.getLocalState('sync_probe') === null, 'delete works')
  })

  add('dirty tracking + graceful unconfigured sync', async () => {
    const before = sync.countDirty()
    assert(before > 50, `everything from this run is pending push, got ${before}`)
    const rows = sync.dirtyRows('products')
    assert(rows.length > 0, 'dirty product rows listed')
    assert(rows.some((r) => (r.deleted as number) === 1), 'tombstones are included in the push set')
    assert(sync.cloudConfig() === null, 'no cloud configured in tests')
    const result = await sync.syncNow()
    assert(!result.ok && /not configured/i.test(result.message ?? ''), 'clean refusal, no crash')
    assert(sync.countDirty() === before, 'nothing marked clean on a failed sync')
  })

  add('supabase schema mirrors every synced table + views', () => {
    const sql = readFileSync(join(process.cwd(), 'supabase', 'schema.sql'), 'utf8')
    const tables = [
      'app_settings','products','raw_materials','production_batches','batch_materials',
      'stock_movements','clients','orders','order_items','deliveries','delivery_items',
      'sales','sale_items','payments','expense_categories','expenses','investor_tiers',
      'investors','investments','distribution_runs','profit_distributions',
      'workers','payroll_entries'
    ]
    for (const t of tables) {
      assert(sql.includes(`create table if not exists ${t}`), `schema.sql defines ${t}`)
      assert(sql.includes(`alter table ${t} enable row level security`), `RLS enabled on ${t}`)
    }
    assert(sql.includes('v_public_business_performance'), 'public performance view')
    assert(sql.includes('v_public_investment_tiers'), 'public tiers view')
    assert(sql.includes('v_public_mangyan_fund'), 'public Mangyan fund view')
    assert(sql.includes('v_my_holdings'), 'auth-gated per-investor view')
    assert(sql.includes('auth_user_id'), 'website login hook on investors')
  })

  // ------------------------------------------------------------ auth (D10)
  add('owner PIN: verify, change, reject wrong current', () => {
    assert(auth.verifyPin('1234'), 'default PIN accepted')
    assert(!auth.verifyPin('0000'), 'wrong PIN rejected')
    auth.changePin('1234', '556677')
    assert(!auth.verifyPin('1234'), 'old PIN dead after change')
    assert(auth.verifyPin('556677'), 'new PIN works')
    let threw = false
    try {
      auth.changePin('9999', '1234')
    } catch {
      threw = true
    }
    assert(threw, 'change with wrong current PIN throws')
    threw = false
    try {
      auth.changePin('556677', 'abc')
    } catch {
      threw = true
    }
    assert(threw, 'non-numeric PIN rejected')
    auth.changePin('556677', '1234') // restore for reruns
  })

  // ------------------------------------------------------------ run all
  let passed = 0
  let failed = 0
  for (const [name, fn] of checks) {
    try {
      await fn()
      console.log(`[selftest] PASS ${name}`)
      passed++
    } catch (err) {
      console.error(`[selftest] FAIL ${name}: ${err instanceof Error ? err.message : err}`)
      failed++
    }
  }
  console.log(`[selftest] done — ${passed} passed, ${failed} failed`)
  return failed === 0
}
