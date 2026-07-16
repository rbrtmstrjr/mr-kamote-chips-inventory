import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { ColumnDef } from '@tanstack/react-table'
import { format, subMonths } from 'date-fns'
import { toast } from 'sonner'
import { MoreHorizontal, Pencil, Plus, ReceiptText, Trash2, TrendingDown, Wallet } from 'lucide-react'
import type {
  ExpenseCategoryDto,
  ExpenseDto,
  ExpensesFilter,
  ExpenseSummary
} from '@shared/domain'
import { ipc } from '@/lib/ipc'
import { formatCentavos, formatDate } from '@/lib/format'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { PageHeader } from '@/components/shared/PageHeader'
import { EmptyState } from '@/components/shared/EmptyState'
import { StatTile } from '@/components/shared/StatTile'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { DataTable, SortableHeader } from '@/components/data-table/DataTable'
import { ExpenseFormDialog } from '@/features/expenses/ExpenseFormDialog'

export default function ExpensesPage(): React.JSX.Element {
  const [expenses, setExpenses] = useState<ExpenseDto[] | null>(null)
  const [categories, setCategories] = useState<ExpenseCategoryDto[]>([])
  const [summary, setSummary] = useState<ExpenseSummary | null>(null)
  const [monthFilter, setMonthFilter] = useState<string>(format(new Date(), 'yyyy-MM'))
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<ExpenseDto | null>(null)
  const [deleting, setDeleting] = useState<ExpenseDto | null>(null)
  const [searchParams, setSearchParams] = useSearchParams()

  const currentMonth = format(new Date(), 'yyyy-MM')

  const reload = useCallback(() => {
    const filter: ExpensesFilter = monthFilter === 'all' ? {} : { month: monthFilter }
    ipc<ExpenseDto[], ExpensesFilter>('expenses:list', filter).then(setExpenses)
    ipc<ExpenseCategoryDto[]>('expense-categories:list').then(setCategories)
    ipc<ExpenseSummary, { month: string }>('expenses:summary', { month: currentMonth }).then(
      setSummary
    )
  }, [monthFilter, currentMonth])

  useEffect(() => {
    reload()
  }, [reload])

  useEffect(() => {
    if (searchParams.get('new') === 'expense') {
      setEditing(null)
      setFormOpen(true)
      setSearchParams({}, { replace: true })
    }
  }, [searchParams, setSearchParams])

  const monthOptions = useMemo(() => {
    const options: Array<{ value: string; label: string }> = []
    for (let i = 0; i < 12; i++) {
      const d = subMonths(new Date(), i)
      options.push({ value: format(d, 'yyyy-MM'), label: format(d, 'MMMM yyyy') })
    }
    options.push({ value: 'all', label: 'All time' })
    return options
  }, [])

  const columns = useMemo<ColumnDef<ExpenseDto, unknown>[]>(
    () => [
      {
        accessorKey: 'expenseDate',
        header: ({ column }) => <SortableHeader column={column}>Date</SortableHeader>,
        cell: ({ row }) => (
          <p className="text-muted-foreground whitespace-nowrap">
            {formatDate(row.original.expenseDate)}
          </p>
        )
      },
      {
        accessorKey: 'categoryName',
        header: 'Category',
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="font-medium">
              {row.original.categoryName}
            </Badge>
            <span className="text-muted-foreground text-[11px]">{row.original.categoryGroup}</span>
          </div>
        )
      },
      {
        accessorKey: 'description',
        header: 'Description',
        cell: ({ row }) => <p className="max-w-72 truncate font-medium">{row.original.description}</p>
      },
      {
        accessorKey: 'vendor',
        header: 'Vendor',
        cell: ({ row }) => <p className="text-muted-foreground">{row.original.vendor ?? '—'}</p>
      },
      {
        accessorKey: 'amountCentavos',
        header: ({ column }) => (
          <div className="text-right">
            <SortableHeader column={column}>Amount</SortableHeader>
          </div>
        ),
        cell: ({ row }) => (
          <p className="num text-right font-semibold">
            {formatCentavos(row.original.amountCentavos)}
          </p>
        )
      },
      {
        id: 'actions',
        header: () => null,
        cell: ({ row }) => (
          <div className="text-right">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label="Expense actions">
                  <MoreHorizontal className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-36">
                <DropdownMenuItem
                  onClick={() => {
                    setEditing(row.original)
                    setFormOpen(true)
                  }}
                >
                  <Pencil className="size-4" /> Edit
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={() => setDeleting(row.original)}>
                  <Trash2 className="size-4" /> Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )
      }
    ],
    []
  )

  return (
    <div>
      <PageHeader
        title="Expenses"
        description="Operating costs and purchases — stock-ins log themselves here automatically."
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <StatTile
          icon={Wallet}
          label={`Spent in ${format(new Date(), 'MMMM')}`}
          value={summary ? formatCentavos(summary.monthTotalCentavos) : undefined}
        />
        <StatTile
          icon={TrendingDown}
          label="Biggest category this month"
          value={
            summary
              ? summary.topCategoryName
                ? `${summary.topCategoryName} · ${formatCentavos(summary.topCategoryCentavos)}`
                : '—'
              : undefined
          }
        />
        <StatTile
          icon={ReceiptText}
          label="Entries this month"
          value={summary ? String(summary.monthCount) : undefined}
        />
      </div>

      {!expenses ? (
        <Skeleton className="h-72 rounded-xl" />
      ) : (
        <DataTable
          columns={columns}
          data={expenses}
          searchPlaceholder="Search expenses…"
          toolbar={
            <>
              <Select value={monthFilter} onValueChange={setMonthFilter}>
                <SelectTrigger size="sm" className="w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {monthOptions.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                size="sm"
                onClick={() => {
                  setEditing(null)
                  setFormOpen(true)
                }}
              >
                <Plus className="size-4" /> New expense
              </Button>
            </>
          }
          emptyState={
            <EmptyState
              icon={ReceiptText}
              title="No expenses recorded"
              hint="Log sahod, kuryente, transportasyon, ads — o mag-stock in ng materials para awtomatiko itong mapunta rito."
              className="border-0 bg-transparent py-10"
            />
          }
        />
      )}

      <ExpenseFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        categories={categories}
        expense={editing}
        onSaved={reload}
      />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this expense?"
        description={`${deleting?.description ?? ''} — ${deleting ? formatCentavos(deleting.amountCentavos) : ''}. Soft-deleted; history is kept.`}
        confirmLabel="Delete expense"
        destructive
        onConfirm={async () => {
          if (!deleting) return
          try {
            await ipc<void, { id: string }>('expenses:delete', { id: deleting.id })
            toast.success('Expense deleted')
            setDeleting(null)
            reload()
          } catch (err) {
            toast.error('Could not delete', {
              description: err instanceof Error ? err.message : undefined
            })
          }
        }}
      />
    </div>
  )
}

