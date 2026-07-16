import { and, eq } from 'drizzle-orm'
import type {
  PayrollEntryDto,
  PayrollInput,
  PayrollSummary,
  WorkerDto,
  WorkerInput
} from '@shared/domain'
import { getDb } from '../db'
import { expenseCategories, expenses, payrollEntries, workers } from '../db/schema'
import { handle } from '../ipc'
import { dateToIso, newRow, touched } from './common'
import { deleteProductImage, importProductImage } from './media'

const LABOR_CATEGORY = 'Labor / Sahod'

// ---------------------------------------------------------------------------
// Workers
// ---------------------------------------------------------------------------

export function listWorkers(): WorkerDto[] {
  const { sqlite } = getDb()
  const rows = sqlite
    .prepare(
      `SELECT w.*, COALESCE((
         SELECT SUM(p.amount_centavos) FROM payroll_entries p
         WHERE p.worker_id = w.id AND p.deleted = 0
       ), 0) AS total_paid
       FROM workers w WHERE w.deleted = 0
       ORDER BY w.active DESC, w.name`
    )
    .all() as Array<Record<string, unknown>>
  return rows.map((r) => ({
    id: r.id as string,
    name: r.name as string,
    role: (r.role as string | null) ?? null,
    rateCentavos: r.rate_centavos as number,
    rateType: r.rate_type as WorkerDto['rateType'],
    employmentType: r.employment_type as WorkerDto['employmentType'],
    active: (r.active as number) === 1,
    totalPaidCentavos: Number(r.total_paid ?? 0),
    imageFile: (r.image_path as string | null) ?? null,
    updatedAt: r.updated_at as string
  }))
}

export function createWorker(input: WorkerInput): string {
  const { db } = getDb()
  if (!input.name.trim()) throw new Error('Worker name is required')
  const row = newRow()
  db.insert(workers)
    .values({
      ...row,
      name: input.name.trim(),
      role: input.role ?? null,
      rateCentavos: input.rateCentavos ?? 0,
      rateType: input.rateType,
      employmentType: input.employmentType,
      active: input.active ? 1 : 0,
      imagePath: input.imageSourcePath ? importProductImage(input.imageSourcePath, row.id) : null
    })
    .run()
  return row.id
}

export function updateWorker(id: string, input: WorkerInput): void {
  const { db } = getDb()
  const existing = db
    .select()
    .from(workers)
    .where(and(eq(workers.id, id), eq(workers.deleted, 0)))
    .all()[0]
  let imagePatch: { imagePath?: string | null } = {}
  if (input.imageSourcePath) {
    imagePatch = { imagePath: importProductImage(input.imageSourcePath, id) }
  } else if (input.removeImage) {
    deleteProductImage(existing?.imagePath)
    imagePatch = { imagePath: null }
  }
  db.update(workers)
    .set({
      name: input.name.trim(),
      role: input.role ?? null,
      rateCentavos: input.rateCentavos ?? 0,
      rateType: input.rateType,
      employmentType: input.employmentType,
      active: input.active ? 1 : 0,
      ...imagePatch,
      ...touched()
    })
    .where(and(eq(workers.id, id), eq(workers.deleted, 0)))
    .run()
}

export function softDeleteWorker(id: string): void {
  const { db } = getDb()
  db.update(workers).set({ deleted: 1, ...touched() }).where(eq(workers.id, id)).run()
}

// ---------------------------------------------------------------------------
// Payroll entries
// ---------------------------------------------------------------------------

export function listPayrollEntries(workerId?: string): PayrollEntryDto[] {
  const { sqlite } = getDb()
  const rows = sqlite
    .prepare(
      `SELECT p.*, w.name AS worker_name FROM payroll_entries p
       JOIN workers w ON w.id = p.worker_id
       WHERE p.deleted = 0 ${workerId ? 'AND p.worker_id = @workerId' : ''}
       ORDER BY p.pay_date DESC, p.created_at DESC LIMIT 500`
    )
    .all(workerId ? { workerId } : {}) as Array<Record<string, unknown>>
  return rows.map((r) => ({
    id: r.id as string,
    workerId: r.worker_id as string,
    workerName: r.worker_name as string,
    payDate: r.pay_date as string,
    periodLabel: (r.period_label as string | null) ?? null,
    amountCentavos: r.amount_centavos as number,
    expenseId: (r.expense_id as string | null) ?? null,
    notes: (r.notes as string | null) ?? null
  }))
}

/**
 * Record a payroll payment. One transaction:
 *  - create an expense under "Labor / Sahod" (so it hits Expenses + P&L OpEx)
 *  - create the payroll entry linked to that expense
 */
export function recordPayroll(input: PayrollInput): { entryId: string } {
  const { db } = getDb()
  if (input.amountCentavos <= 0) throw new Error('Amount must be more than zero')

  return db.transaction((tx) => {
    const worker = tx
      .select()
      .from(workers)
      .where(and(eq(workers.id, input.workerId), eq(workers.deleted, 0)))
      .all()[0]
    if (!worker) throw new Error('Worker not found')

    const category = tx
      .select()
      .from(expenseCategories)
      .where(and(eq(expenseCategories.name, LABOR_CATEGORY), eq(expenseCategories.deleted, 0)))
      .all()[0]
    if (!category) throw new Error(`Expense category "${LABOR_CATEGORY}" is missing`)

    const dateIso = dateToIso(input.payDate)
    const description = input.periodLabel
      ? `Sahod — ${worker.name} · ${input.periodLabel}`
      : `Sahod — ${worker.name}`

    const expenseRow = newRow()
    tx.insert(expenses)
      .values({
        ...expenseRow,
        categoryId: category.id,
        description,
        expenseDate: dateIso,
        amountCentavos: input.amountCentavos,
        vendor: worker.name,
        notes: input.notes ?? null
      })
      .run()

    const entryRow = newRow()
    tx.insert(payrollEntries)
      .values({
        ...entryRow,
        workerId: worker.id,
        payDate: dateIso,
        periodLabel: input.periodLabel ?? null,
        amountCentavos: input.amountCentavos,
        expenseId: expenseRow.id,
        notes: input.notes ?? null
      })
      .run()

    return { entryId: entryRow.id }
  })
}

/** Delete a payroll entry and its linked expense together (both soft-deleted). */
export function deletePayroll(id: string): void {
  const { db } = getDb()
  db.transaction((tx) => {
    const entry = tx
      .select()
      .from(payrollEntries)
      .where(and(eq(payrollEntries.id, id), eq(payrollEntries.deleted, 0)))
      .all()[0]
    if (!entry) throw new Error('Payroll entry not found')

    tx.update(payrollEntries)
      .set({ deleted: 1, ...touched() })
      .where(eq(payrollEntries.id, id))
      .run()

    if (entry.expenseId) {
      tx.update(expenses)
        .set({ deleted: 1, ...touched() })
        .where(eq(expenses.id, entry.expenseId))
        .run()
    }
  })
}

export function payrollSummary(): PayrollSummary {
  const { sqlite } = getDb()
  const month = new Date().toISOString().slice(0, 7)
  const active = (
    sqlite.prepare(`SELECT COUNT(*) c FROM workers WHERE deleted = 0 AND active = 1`).get() as {
      c: number
    }
  ).c
  const paid = (
    sqlite
      .prepare(
        `SELECT COALESCE(SUM(amount_centavos), 0) t FROM payroll_entries
         WHERE deleted = 0 AND substr(pay_date, 1, 7) = ?`
      )
      .get(month) as { t: number }
  ).t
  return { activeWorkers: active, paidThisMonthCentavos: paid }
}

export function registerPayrollIpc(): void {
  handle<void, WorkerDto[]>('workers:list', () => listWorkers())
  handle<WorkerInput, { id: string }>('workers:create', (i) => ({ id: createWorker(i) }))
  handle<{ id: string; input: WorkerInput }, void>('workers:update', ({ id, input }) =>
    updateWorker(id, input)
  )
  handle<{ id: string }, void>('workers:delete', ({ id }) => softDeleteWorker(id))

  handle<void, PayrollEntryDto[]>('payroll:list', () => listPayrollEntries())
  handle<{ workerId: string }, PayrollEntryDto[]>('payroll:list-for-worker', ({ workerId }) =>
    listPayrollEntries(workerId)
  )
  handle<PayrollInput, { entryId: string }>('payroll:record', (i) => recordPayroll(i))
  handle<{ id: string }, void>('payroll:delete', ({ id }) => deletePayroll(id))
  handle<void, PayrollSummary>('payroll:summary', () => payrollSummary())
}
