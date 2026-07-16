import { and, eq } from 'drizzle-orm'
import type {
  ExpenseCategoryDto,
  ExpenseDto,
  ExpenseInput,
  ExpensesFilter,
  ExpenseSummary
} from '@shared/domain'
import { getDb } from '../db'
import { expenseCategories, expenses } from '../db/schema'
import { handle } from '../ipc'
import { dateToIso, newRow, touched } from './common'

export function listExpenseCategories(): ExpenseCategoryDto[] {
  const { db } = getDb()
  return db
    .select()
    .from(expenseCategories)
    .where(eq(expenseCategories.deleted, 0))
    .all()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((c) => ({
      id: c.id,
      name: c.name,
      grp: c.grp,
      isCogs: c.isCogs === 1,
      sortOrder: c.sortOrder
    }))
}

export function listExpenses(filter: ExpensesFilter = {}): ExpenseDto[] {
  const { sqlite } = getDb()
  const clauses = ['e.deleted = 0']
  const params: Record<string, unknown> = {}
  if (filter.month) {
    clauses.push(`substr(e.expense_date, 1, 7) = @month`)
    params.month = filter.month
  }
  if (filter.categoryId) {
    clauses.push('e.category_id = @categoryId')
    params.categoryId = filter.categoryId
  }
  const limit = Math.min(filter.limit ?? 500, 2000)
  const rows = sqlite
    .prepare(
      `SELECT e.*, c.name AS category_name, c.grp AS category_group, c.is_cogs
       FROM expenses e JOIN expense_categories c ON c.id = e.category_id
       WHERE ${clauses.join(' AND ')}
       ORDER BY e.expense_date DESC, e.created_at DESC LIMIT ${limit}`
    )
    .all(params) as Array<Record<string, unknown>>
  return rows.map((r) => ({
    id: r.id as string,
    categoryId: r.category_id as string,
    categoryName: r.category_name as string,
    categoryGroup: r.category_group as string,
    isCogs: (r.is_cogs as number) === 1,
    description: r.description as string,
    expenseDate: r.expense_date as string,
    amountCentavos: r.amount_centavos as number,
    vendor: (r.vendor as string | null) ?? null,
    notes: (r.notes as string | null) ?? null
  }))
}

export function createExpense(input: ExpenseInput): string {
  const { db } = getDb()
  if (input.amountCentavos <= 0) throw new Error('Amount must be more than zero')
  const category = db
    .select()
    .from(expenseCategories)
    .where(and(eq(expenseCategories.id, input.categoryId), eq(expenseCategories.deleted, 0)))
    .all()[0]
  if (!category) throw new Error('Pick a valid category')
  const row = newRow()
  db.insert(expenses)
    .values({
      ...row,
      categoryId: input.categoryId,
      description: input.description,
      expenseDate: dateToIso(input.expenseDate),
      amountCentavos: input.amountCentavos,
      vendor: input.vendor ?? null,
      notes: input.notes ?? null
    })
    .run()
  return row.id
}

export function updateExpense(id: string, input: ExpenseInput): void {
  const { db } = getDb()
  if (input.amountCentavos <= 0) throw new Error('Amount must be more than zero')
  db.update(expenses)
    .set({
      categoryId: input.categoryId,
      description: input.description,
      expenseDate: dateToIso(input.expenseDate),
      amountCentavos: input.amountCentavos,
      vendor: input.vendor ?? null,
      notes: input.notes ?? null,
      ...touched()
    })
    .where(and(eq(expenses.id, id), eq(expenses.deleted, 0)))
    .run()
}

export function softDeleteExpense(id: string): void {
  const { db } = getDb()
  db.update(expenses).set({ deleted: 1, ...touched() }).where(eq(expenses.id, id)).run()
}

export function expenseSummary(month: string): ExpenseSummary {
  const { sqlite } = getDb()
  const totalRow = sqlite
    .prepare(
      `SELECT COALESCE(SUM(amount_centavos), 0) t, COUNT(*) c FROM expenses
       WHERE deleted = 0 AND substr(expense_date, 1, 7) = ?`
    )
    .get(month) as { t: number; c: number }
  const topRow = sqlite
    .prepare(
      `SELECT c.name, SUM(e.amount_centavos) t FROM expenses e
       JOIN expense_categories c ON c.id = e.category_id
       WHERE e.deleted = 0 AND substr(e.expense_date, 1, 7) = ?
       GROUP BY c.id ORDER BY t DESC LIMIT 1`
    )
    .get(month) as { name: string; t: number } | undefined
  const groupRows = sqlite
    .prepare(
      `SELECT c.grp, SUM(e.amount_centavos) t FROM expenses e
       JOIN expense_categories c ON c.id = e.category_id
       WHERE e.deleted = 0 AND substr(e.expense_date, 1, 7) = ?
       GROUP BY c.grp ORDER BY t DESC`
    )
    .all(month) as Array<{ grp: string; t: number }>
  return {
    monthTotalCentavos: totalRow.t,
    monthCount: totalRow.c,
    topCategoryName: topRow?.name ?? null,
    topCategoryCentavos: topRow?.t ?? 0,
    byGroup: groupRows.map((g) => ({ grp: g.grp, totalCentavos: g.t }))
  }
}

export function registerExpensesIpc(): void {
  handle<void, ExpenseCategoryDto[]>('expense-categories:list', () => listExpenseCategories())
  handle<ExpensesFilter, ExpenseDto[]>('expenses:list', (f) => listExpenses(f ?? {}))
  handle<ExpenseInput, { id: string }>('expenses:create', (i) => ({ id: createExpense(i) }))
  handle<{ id: string; input: ExpenseInput }, void>('expenses:update', ({ id, input }) =>
    updateExpense(id, input)
  )
  handle<{ id: string }, void>('expenses:delete', ({ id }) => softDeleteExpense(id))
  handle<{ month: string }, ExpenseSummary>('expenses:summary', ({ month }) =>
    expenseSummary(month)
  )
}
