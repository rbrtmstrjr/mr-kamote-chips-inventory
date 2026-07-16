import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { ColumnDef } from '@tanstack/react-table'
import { toast } from 'sonner'
import {
  HandCoins,
  LayoutGrid,
  Plus,
  Search,
  Table2,
  Trash2,
  UserPlus,
  Users,
  Wallet
} from 'lucide-react'
import type { PayrollEntryDto, PayrollSummary, WorkerDto } from '@shared/domain'
import { ipc } from '@/lib/ipc'
import { formatCentavos, formatDate } from '@/lib/format'
import { cn } from '@/lib/utils'
import { PageHeader } from '@/components/shared/PageHeader'
import { StatTile } from '@/components/shared/StatTile'
import { EmptyState } from '@/components/shared/EmptyState'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { DataTable, SortableHeader } from '@/components/data-table/DataTable'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { PayrollFormDialog } from '@/features/payroll/PayrollFormDialog'
import { WorkerFormDialog } from '@/features/payroll/WorkerFormDialog'
import { WorkerHistoryDialog } from '@/features/payroll/WorkerHistoryDialog'
import { WorkerCard, WorkerActionsMenu, type WorkerActions } from '@/features/payroll/WorkerCard'

export default function PayrollPage(): React.JSX.Element {
  const [workers, setWorkers] = useState<WorkerDto[] | null>(null)
  const [entries, setEntries] = useState<PayrollEntryDto[]>([])
  const [summary, setSummary] = useState<PayrollSummary | null>(null)
  const [tab, setTab] = useState('payroll')
  const [searchParams, setSearchParams] = useSearchParams()

  // dialog state
  const [recordOpen, setRecordOpen] = useState(false)
  const [workerFormOpen, setWorkerFormOpen] = useState(false)
  const [editingWorker, setEditingWorker] = useState<WorkerDto | null>(null)
  const [historyWorker, setHistoryWorker] = useState<WorkerDto | null>(null)
  const [deletingEntry, setDeletingEntry] = useState<PayrollEntryDto | null>(null)
  const [deletingWorker, setDeletingWorker] = useState<WorkerDto | null>(null)
  const [search, setSearch] = useState('')
  const [view, setView] = useState<'table' | 'cards'>(() =>
    localStorage.getItem('workerView') === 'cards' ? 'cards' : 'table'
  )

  const setViewMode = useCallback((v: 'table' | 'cards') => {
    setView(v)
    localStorage.setItem('workerView', v)
  }, [])

  const workerActions = useMemo<WorkerActions>(
    () => ({
      onHistory: setHistoryWorker,
      onEdit: (w) => {
        setEditingWorker(w)
        setWorkerFormOpen(true)
      },
      onRecordPayroll: () => setRecordOpen(true),
      onDelete: setDeletingWorker
    }),
    []
  )

  const reload = useCallback(() => {
    ipc<WorkerDto[]>('workers:list').then(setWorkers)
    ipc<PayrollEntryDto[]>('payroll:list').then(setEntries)
    ipc<PayrollSummary>('payroll:summary').then(setSummary)
  }, [])

  useEffect(() => {
    reload()
  }, [reload])

  useEffect(() => {
    if (searchParams.get('new') === 'payroll') {
      setTab('payroll')
      setRecordOpen(true)
      setSearchParams({}, { replace: true })
    }
  }, [searchParams, setSearchParams])

  const entryColumns = useMemo<ColumnDef<PayrollEntryDto, unknown>[]>(
    () => [
      {
        accessorKey: 'payDate',
        header: ({ column }) => <SortableHeader column={column}>Date</SortableHeader>,
        cell: ({ row }) => (
          <p className="text-muted-foreground whitespace-nowrap">{formatDate(row.original.payDate)}</p>
        )
      },
      {
        accessorKey: 'workerName',
        header: ({ column }) => <SortableHeader column={column}>Worker</SortableHeader>,
        cell: ({ row }) => <p className="font-medium">{row.original.workerName}</p>
      },
      {
        accessorKey: 'periodLabel',
        header: 'Period',
        cell: ({ row }) =>
          row.original.periodLabel ? (
            <Badge variant="muted">{row.original.periodLabel}</Badge>
          ) : (
            <span className="text-muted-foreground">—</span>
          )
      },
      {
        accessorKey: 'notes',
        header: 'Notes',
        cell: ({ row }) => (
          <p className="text-muted-foreground max-w-56 truncate">{row.original.notes ?? '—'}</p>
        )
      },
      {
        accessorKey: 'amountCentavos',
        header: ({ column }) => (
          <div className="text-right">
            <SortableHeader column={column}>Amount</SortableHeader>
          </div>
        ),
        cell: ({ row }) => (
          <p className="num text-right font-semibold">{formatCentavos(row.original.amountCentavos)}</p>
        )
      },
      {
        id: 'actions',
        header: () => null,
        cell: ({ row }) => (
          <div className="text-right">
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => setDeletingEntry(row.original)}
              aria-label="Delete payroll entry"
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        )
      }
    ],
    []
  )

  const workerColumns = useMemo<ColumnDef<WorkerDto, unknown>[]>(
    () => [
      {
        accessorKey: 'name',
        header: ({ column }) => <SortableHeader column={column}>Worker</SortableHeader>,
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <span className="font-medium">{row.original.name}</span>
            {!row.original.active && (
              <Badge variant="muted" className="text-muted-foreground">
                Inactive
              </Badge>
            )}
          </div>
        )
      },
      {
        accessorKey: 'role',
        header: 'Role',
        cell: ({ row }) => (
          <p className="text-muted-foreground">{row.original.role ?? '—'}</p>
        )
      },
      {
        accessorKey: 'employmentType',
        header: 'Employment',
        cell: ({ row }) => (
          <Badge variant={row.original.employmentType === 'fulltime' ? 'info' : 'muted'}>
            {row.original.employmentType === 'fulltime' ? 'Full-time' : 'Part-time'}
          </Badge>
        )
      },
      {
        accessorKey: 'rateCentavos',
        header: () => <div className="text-right">Rate</div>,
        cell: ({ row }) => (
          <p className="num text-right">
            {row.original.rateCentavos > 0 ? (
              <>
                {formatCentavos(row.original.rateCentavos)}
                <span className="text-muted-foreground">
                  {row.original.rateType === 'monthly' ? '/mo' : '/day'}
                </span>
              </>
            ) : (
              '—'
            )}
          </p>
        )
      },
      {
        accessorKey: 'totalPaidCentavos',
        header: ({ column }) => (
          <div className="text-right">
            <SortableHeader column={column}>Paid to date</SortableHeader>
          </div>
        ),
        cell: ({ row }) => (
          <p className="num text-right font-medium">
            {formatCentavos(row.original.totalPaidCentavos)}
          </p>
        )
      },
      {
        id: 'actions',
        header: () => null,
        cell: ({ row }) => (
          <div className="text-right">
            <WorkerActionsMenu worker={row.original} actions={workerActions} />
          </div>
        )
      }
    ],
    [workerActions]
  )

  const filteredWorkers = useMemo(() => {
    const list = workers ?? []
    const q = search.trim().toLowerCase()
    if (!q) return list
    return list.filter(
      (w) => w.name.toLowerCase().includes(q) || (w.role ?? '').toLowerCase().includes(q)
    )
  }, [workers, search])

  const loading = workers === null

  return (
    <div>
      <PageHeader
        title="Payroll"
        description="Pay production workers and keep their records. Each payment is logged as an expense under Labor / Sahod."
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <StatTile
          icon={Users}
          label="Active workers"
          value={summary ? String(summary.activeWorkers) : undefined}
        />
        <StatTile
          icon={Wallet}
          label="Sahod this month"
          value={summary ? formatCentavos(summary.paidThisMonthCentavos) : undefined}
        />
        <StatTile
          icon={UserPlus}
          label="Workers on file"
          value={workers ? String(workers.length) : undefined}
        />
      </div>

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-72 rounded-xl" />
        </div>
      ) : (
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="payroll">Payroll</TabsTrigger>
            <TabsTrigger value="workers">Workers</TabsTrigger>
          </TabsList>

          <TabsContent value="payroll" className="mt-4">
            <DataTable
              columns={entryColumns}
              data={entries}
              searchPlaceholder="Search payroll…"
              toolbar={
                <Button size="sm" onClick={() => setRecordOpen(true)}>
                  <Plus className="size-4" /> Record payroll
                </Button>
              }
              emptyState={
                <EmptyState
                  icon={HandCoins}
                  title="No payroll recorded yet"
                  hint="Add workers first, then record their sahod — it lands in Expenses under Labor / Sahod automatically."
                  action={
                    <Button onClick={() => setRecordOpen(true)}>
                      <Plus className="size-4" /> Record payroll
                    </Button>
                  }
                  className="border-0 bg-transparent py-10"
                />
              }
            />
          </TabsContent>

          <TabsContent value="workers" className="mt-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="relative w-full max-w-xs">
                <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search workers…"
                  className="h-9 pl-8"
                />
              </div>
              <div className="flex items-center gap-2">
                <div className="bg-muted flex items-center gap-0.5 rounded-lg p-0.5">
                  <button
                    type="button"
                    onClick={() => setViewMode('table')}
                    aria-label="Table view"
                    aria-pressed={view === 'table'}
                    className={cn(
                      'flex size-7 cursor-pointer items-center justify-center rounded-md transition-colors',
                      view === 'table'
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <Table2 className="size-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('cards')}
                    aria-label="Card view"
                    aria-pressed={view === 'cards'}
                    className={cn(
                      'flex size-7 cursor-pointer items-center justify-center rounded-md transition-colors',
                      view === 'cards'
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <LayoutGrid className="size-4" />
                  </button>
                </div>
                <Button
                  size="sm"
                  onClick={() => {
                    setEditingWorker(null)
                    setWorkerFormOpen(true)
                  }}
                >
                  <UserPlus className="size-4" /> New worker
                </Button>
              </div>
            </div>

            {view === 'table' ? (
              <DataTable
                columns={workerColumns}
                data={filteredWorkers}
                initialSorting={[{ id: 'name', desc: false }]}
                rowClassName={(w) => (!w.active ? 'opacity-70' : undefined)}
                emptyState={
                  <EmptyState
                    icon={Users}
                    title={search ? 'No matching workers' : 'No workers yet'}
                    hint={
                      search
                        ? 'Try a different search.'
                        : 'Add the people working with Joshua in production — name, role, and daily rate.'
                    }
                    className="border-0 bg-transparent py-10"
                  />
                }
              />
            ) : filteredWorkers.length === 0 ? (
              <EmptyState
                icon={Users}
                title={search ? 'No matching workers' : 'No workers yet'}
                hint={search ? 'Try a different search.' : 'Add your first worker, with a photo.'}
              />
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {filteredWorkers.map((w) => (
                  <WorkerCard key={w.id} worker={w} actions={workerActions} />
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      )}

      {/* dialogs */}
      <PayrollFormDialog
        open={recordOpen}
        onOpenChange={setRecordOpen}
        workers={workers ?? []}
        onSaved={reload}
        onAddWorker={() => {
          setEditingWorker(null)
          setWorkerFormOpen(true)
        }}
      />
      <WorkerFormDialog
        open={workerFormOpen}
        onOpenChange={setWorkerFormOpen}
        worker={editingWorker}
        onSaved={reload}
      />
      <WorkerHistoryDialog
        worker={historyWorker}
        onOpenChange={(o) => !o && setHistoryWorker(null)}
      />
      <ConfirmDialog
        open={!!deletingEntry}
        onOpenChange={(o) => !o && setDeletingEntry(null)}
        title="Delete this payroll entry?"
        description={`${deletingEntry?.workerName ?? ''} — ${deletingEntry ? formatCentavos(deletingEntry.amountCentavos) : ''}. This also removes its linked expense under Labor / Sahod.`}
        confirmLabel="Delete entry"
        destructive
        onConfirm={async () => {
          if (!deletingEntry) return
          try {
            await ipc<void, { id: string }>('payroll:delete', { id: deletingEntry.id })
            toast.success('Payroll entry deleted')
            setDeletingEntry(null)
            reload()
          } catch (err) {
            toast.error('Could not delete', {
              description: err instanceof Error ? err.message : undefined
            })
          }
        }}
      />
      <ConfirmDialog
        open={!!deletingWorker}
        onOpenChange={(o) => !o && setDeletingWorker(null)}
        title={`Remove ${deletingWorker?.name}?`}
        description="Their payroll history stays on record; they're just hidden from new payroll (soft delete)."
        confirmLabel="Remove worker"
        destructive
        onConfirm={async () => {
          if (!deletingWorker) return
          try {
            await ipc<void, { id: string }>('workers:delete', { id: deletingWorker.id })
            toast.success(`Removed ${deletingWorker.name}`)
            setDeletingWorker(null)
            reload()
          } catch (err) {
            toast.error('Could not remove', {
              description: err instanceof Error ? err.message : undefined
            })
          }
        }}
      />
    </div>
  )
}
