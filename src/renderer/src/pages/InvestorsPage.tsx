import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ColumnDef } from '@tanstack/react-table'
import { format } from 'date-fns'
import { toast } from 'sonner'
import {
  CalendarClock,
  HandCoins,
  Landmark,
  LayoutGrid,
  PiggyBank,
  Play,
  Search,
  Sprout,
  Table2,
  UserPlus
} from 'lucide-react'
import type {
  DistributionRunDto,
  InvestorDto,
  InvestorSummary,
  TierDto
} from '@shared/domain'
import { ipc } from '@/lib/ipc'
import { formatBps, formatCentavos, formatDate } from '@/lib/format'
import { cn } from '@/lib/utils'
import { PageHeader } from '@/components/shared/PageHeader'
import { EmptyState } from '@/components/shared/EmptyState'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { StatTile } from '@/components/shared/StatTile'
import { DataTable, SortableHeader } from '@/components/data-table/DataTable'
import { TiersShowcase } from '@/features/investors/TiersShowcase'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@/components/ui/tooltip'
import {
  BuybackDialog,
  ChangeTierDialog,
  DistributionPreviewDialog,
  InvestmentDialog,
  InvestorEditDialog,
  InvestorFormDialog,
  InvestorHistoryDialog,
  RunDetailDialog
} from '@/features/investors/dialogs'
import {
  InvestorActionsMenu,
  InvestorCard,
  type InvestorActions
} from '@/features/investors/InvestorCard'

export default function InvestorsPage(): React.JSX.Element {
  const [investorsList, setInvestorsList] = useState<InvestorDto[] | null>(null)
  const [tiers, setTiers] = useState<TierDto[]>([])
  const [runs, setRuns] = useState<DistributionRunDto[]>([])
  const [summary, setSummary] = useState<InvestorSummary | null>(null)

  const [formOpen, setFormOpen] = useState(false)
  const [historyInvestor, setHistoryInvestor] = useState<InvestorDto | null>(null)
  const [topUp, setTopUp] = useState<InvestorDto | null>(null)
  const [buyback, setBuyback] = useState<InvestorDto | null>(null)
  const [changingTier, setChangingTier] = useState<InvestorDto | null>(null)
  const [exiting, setExiting] = useState<InvestorDto | null>(null)
  const [editingInvestor, setEditingInvestor] = useState<InvestorDto | null>(null)
  const [search, setSearch] = useState('')
  const [view, setView] = useState<'table' | 'cards'>(() =>
    localStorage.getItem('investorView') === 'cards' ? 'cards' : 'table'
  )

  const setViewMode = useCallback((v: 'table' | 'cards') => {
    setView(v)
    localStorage.setItem('investorView', v)
  }, [])

  const investorActions = useMemo<InvestorActions>(
    () => ({
      onHistory: setHistoryInvestor,
      onEdit: setEditingInvestor,
      onAddCapital: setTopUp,
      onChangeTier: setChangingTier,
      onBuyback: setBuyback,
      onExit: setExiting
    }),
    []
  )
  const [previewOpen, setPreviewOpen] = useState(false)
  const [openRunId, setOpenRunId] = useState<string | null>(null)

  const reload = useCallback(() => {
    ipc<InvestorDto[]>('investors:list').then(setInvestorsList)
    ipc<TierDto[]>('tiers:list').then(setTiers)
    ipc<DistributionRunDto[]>('distributions:list').then(setRuns)
    ipc<InvestorSummary>('investors:summary').then(setSummary)
  }, [])

  useEffect(() => {
    reload()
  }, [reload])

  const openRun = runs.find((r) => r.id === openRunId) ?? null

  const columns = useMemo<ColumnDef<InvestorDto, unknown>[]>(
    () => [
      {
        accessorKey: 'name',
        header: ({ column }) => <SortableHeader column={column}>Investor</SortableHeader>,
        cell: ({ row }) => (
          <div>
            <p className="font-medium">{row.original.name}</p>
            {row.original.contact && (
              <p className="text-muted-foreground text-[11.5px]">{row.original.contact}</p>
            )}
          </div>
        )
      },
      {
        accessorKey: 'tierName',
        header: 'Tier',
        cell: ({ row }) => <Badge variant="brand">{row.original.tierName}</Badge>
      },
      {
        accessorKey: 'equityBps',
        header: () => <div className="text-right">Equity</div>,
        cell: ({ row }) => (
          <p className="num text-right font-semibold">{formatBps(row.original.equityBps)}</p>
        )
      },
      {
        accessorKey: 'totalInvestedCentavos',
        header: ({ column }) => (
          <div className="text-right">
            <SortableHeader column={column}>Invested</SortableHeader>
          </div>
        ),
        cell: ({ row }) => (
          <p className="num text-right">{formatCentavos(row.original.totalInvestedCentavos)}</p>
        )
      },
      {
        accessorKey: 'distributedCentavos',
        header: () => <div className="text-right">Received</div>,
        cell: ({ row }) => (
          <div className="text-right">
            <p className="num">{formatCentavos(row.original.distributedCentavos)}</p>
            {row.original.unpaidDistributionsCentavos > 0 && (
              <p className="num text-warning-foreground text-[11px]">
                {formatCentavos(row.original.unpaidDistributionsCentavos)} unpaid
              </p>
            )}
          </div>
        )
      },
      {
        accessorKey: 'termEnd',
        header: 'Term ends',
        cell: ({ row }) => {
          const inv = row.original
          if (!inv.termEnd) return <p className="text-muted-foreground">Custom</p>
          const soon = inv.daysToTermEnd !== null && inv.daysToTermEnd <= 90
          return (
            <div className="whitespace-nowrap">
              <p className={cn(soon && inv.status === 'active' && 'text-warning-foreground font-medium')}>
                {formatDate(inv.termEnd)}
              </p>
              {inv.status === 'active' && inv.daysToTermEnd !== null && (
                <p className="text-muted-foreground text-[11px]">
                  {inv.daysToTermEnd >= 0
                    ? `${inv.daysToTermEnd}d left`
                    : `${Math.abs(inv.daysToTermEnd)}d past — consider buyback`}
                </p>
              )}
            </div>
          )
        }
      },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => {
          const s = row.original.status
          return (
            <Badge variant={s === 'active' ? 'success' : 'muted'}>
              {s === 'active' ? 'Active' : s === 'bought_back' ? 'Bought back' : 'Exited'}
            </Badge>
          )
        }
      },
      {
        id: 'actions',
        header: () => null,
        cell: ({ row }) => (
          <div className="text-right">
            <InvestorActionsMenu investor={row.original} actions={investorActions} />
          </div>
        )
      }
    ],
    [investorActions]
  )

  const filteredInvestors = useMemo(() => {
    const list = investorsList ?? []
    const q = search.trim().toLowerCase()
    if (!q) return list
    return list.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        (i.contact ?? '').toLowerCase().includes(q) ||
        i.tierName.toLowerCase().includes(q)
    )
  }, [investorsList, search])

  const loading = investorsList === null

  return (
    <div>
      <PageHeader
        title="Investors"
        description="Tiers, equity allocation, monthly distributions, and the Mangyan Farmer Fund."
        actions={
          <>
            <Button variant="outline" onClick={() => setPreviewOpen(true)}>
              <Play className="size-4" /> Run distribution
            </Button>
            <Button onClick={() => setFormOpen(true)}>
              <UserPlus className="size-4" /> New investor
            </Button>
          </>
        }
      />

      {/* summary row */}
      <div className="mb-5 grid gap-3 lg:grid-cols-[1.3fr_1fr_1fr_1fr]">
        <EquityMeterCard summary={summary} />
        <StatTile
          icon={Sprout}
          label="Mangyan Farmer Fund · cumulative"
          value={summary ? formatCentavos(summary.mangyanFundCumulativeCentavos) : undefined}
          tone="success"
        />
        <StatTile
          icon={PiggyBank}
          label="Capital raised"
          value={summary ? formatCentavos(summary.capitalRaisedCentavos) : undefined}
          sub={summary ? `${summary.activeInvestors} active investor${summary.activeInvestors === 1 ? '' : 's'}` : undefined}
        />
        <StatTile
          icon={CalendarClock}
          label="Last distribution"
          value={
            summary
              ? summary.lastRunMonth
                ? format(new Date(`${summary.lastRunMonth}-01T00:00:00`), 'MMM yyyy')
                : 'None yet'
              : undefined
          }
          sub={summary?.lastRunStatus === 'draft' ? 'Draft — needs finalizing' : summary?.lastRunStatus === 'final' ? 'Finalized' : undefined}
        />
      </div>

      {loading ? (
        <Skeleton className="h-72 rounded-xl" />
      ) : (
        <Tabs defaultValue="investors">
          <TabsList>
            <TabsTrigger value="investors">Investors</TabsTrigger>
            <TabsTrigger value="distributions">Distributions</TabsTrigger>
            <TabsTrigger value="tiers">Tiers</TabsTrigger>
          </TabsList>

          <TabsContent value="investors" className="mt-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="relative w-full max-w-xs">
                <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search investors…"
                  className="h-9 pl-8"
                />
              </div>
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
            </div>

            {view === 'table' ? (
              <DataTable
                columns={columns}
                data={filteredInvestors}
                emptyState={
                  <EmptyState
                    icon={Landmark}
                    title={search ? 'No matching investors' : 'No investors yet'}
                    hint={
                      search
                        ? 'Try a different search.'
                        : 'Add your first partner — from Kamotito ₱50k up to Kamote King ₱500k+.'
                    }
                    className="border-0 bg-transparent py-10"
                  />
                }
              />
            ) : filteredInvestors.length === 0 ? (
              <EmptyState
                icon={Landmark}
                title={search ? 'No matching investors' : 'No investors yet'}
                hint={search ? 'Try a different search.' : 'Add your first partner, with a photo.'}
              />
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {filteredInvestors.map((i) => (
                  <InvestorCard key={i.id} investor={i} actions={investorActions} />
                ))}
              </div>
            )}
          </TabsContent>

          <TabsContent value="distributions" className="mt-4">
            {runs.length === 0 ? (
              <EmptyState
                icon={HandCoins}
                title="No distributions yet"
                hint="Close a profitable month, then run the waterfall: Mangyan 5% → Reserve → investors → owner."
                action={
                  <Button onClick={() => setPreviewOpen(true)}>
                    <Play className="size-4" /> Run distribution
                  </Button>
                }
              />
            ) : (
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {runs.map((run) => (
                  <button
                    key={run.id}
                    type="button"
                    onClick={() => setOpenRunId(run.id)}
                    className="bg-card hover:border-primary/40 focus-visible:ring-ring cursor-pointer rounded-xl border p-4 text-left shadow-xs transition-colors focus-visible:ring-2 focus-visible:outline-none"
                  >
                    <div className="flex items-center justify-between">
                      <p className="font-display text-[15px] font-semibold">
                        {format(new Date(`${run.month}-01T00:00:00`), 'MMMM yyyy')}
                      </p>
                      <Badge variant={run.status === 'final' ? 'success' : 'warning'}>
                        {run.status === 'final' ? 'Final' : 'Draft'}
                      </Badge>
                    </div>
                    <p className="text-muted-foreground mt-2 text-[12px]">Net profit</p>
                    <p className="num font-display text-xl font-semibold">
                      {formatCentavos(run.netProfitCentavos)}
                    </p>
                    <p className="text-muted-foreground mt-1.5 text-[12px]">
                      {formatCentavos(run.totalDistributedCentavos)} shared ·{' '}
                      {run.lines.filter((l) => l.paid).length}/{run.lines.filter((l) => l.partyType !== 'owner').length}{' '}
                      paid out
                    </p>
                  </button>
                ))}
              </div>
            )}
          </TabsContent>

          <TabsContent value="tiers" className="mt-4">
            <TiersShowcase tiers={tiers} />
          </TabsContent>
        </Tabs>
      )}

      {/* dialogs */}
      <InvestorFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        tiers={tiers}
        summary={summary}
        onSaved={reload}
      />
      <InvestmentDialog
        open={!!topUp}
        onOpenChange={(o) => !o && setTopUp(null)}
        investor={topUp}
        onSaved={reload}
      />
      <BuybackDialog
        open={!!buyback}
        onOpenChange={(o) => !o && setBuyback(null)}
        investor={buyback}
        premiumBps={summary?.buybackPremiumBps ?? 2500}
        onStatusChanged={reload}
      />
      <ChangeTierDialog
        open={!!changingTier}
        onOpenChange={(o) => !o && setChangingTier(null)}
        investor={changingTier}
        tiers={tiers}
        onSaved={reload}
      />
      <InvestorHistoryDialog
        open={!!historyInvestor}
        onOpenChange={(o) => !o && setHistoryInvestor(null)}
        investor={historyInvestor}
      />
      <InvestorEditDialog
        open={!!editingInvestor}
        onOpenChange={(o) => !o && setEditingInvestor(null)}
        investor={editingInvestor}
        onSaved={reload}
      />
      <DistributionPreviewDialog
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        onCreated={reload}
      />
      <RunDetailDialog
        open={!!openRun}
        onOpenChange={(o) => !o && setOpenRunId(null)}
        run={openRun}
        onChanged={reload}
      />
      <ConfirmDialog
        open={!!exiting}
        onOpenChange={(o) => !o && setExiting(null)}
        title={`Mark ${exiting?.name} as exited?`}
        description="They'll stop appearing in new distributions and their equity frees up in the allocation. Their record and past payouts stay on file — but this can't be undone from here."
        confirmLabel="Mark as exited"
        destructive
        onConfirm={async () => {
          if (!exiting) return
          try {
            await ipc<void, { id: string; status: string }>('investors:set-status', {
              id: exiting.id,
              status: 'exited'
            })
            toast.success(`${exiting.name} marked as exited`)
            setExiting(null)
            reload()
          } catch (err) {
            toast.error('Could not update', {
              description: err instanceof Error ? err.message : undefined
            })
          }
        }}
      />
    </div>
  )
}

function EquityMeterCard({ summary }: { summary: InvestorSummary | null }): React.JSX.Element {
  if (!summary) {
    return <Skeleton className="h-24 rounded-xl" />
  }
  const { meter } = summary
  const pct = (bps: number): number => Math.max(0, Math.min(100, bps / 100))
  return (
    <div
      className={cn(
        'bg-card rounded-xl border px-4 py-3 shadow-xs',
        meter.overAllocated
          ? 'border-destructive/60 bg-destructive/10'
          : meter.nearCeiling && 'border-warning/50 bg-warning/10'
      )}
    >
      <div className="flex items-baseline justify-between">
        <p className="text-muted-foreground text-[11.5px] font-medium">Profit allocation</p>
        <p
          className={cn(
            'num text-[15px] font-semibold',
            meter.overAllocated
              ? 'text-destructive'
              : meter.nearCeiling
                ? 'text-warning-foreground'
                : ''
          )}
        >
          {(meter.totalBps / 100).toFixed(1)}%
          <span className="text-muted-foreground text-[11px] font-normal"> of 100%</span>
        </p>
      </div>
      <Tooltip>
        <TooltipTrigger asChild>
          <div className="bg-muted mt-2 flex h-3 w-full cursor-default overflow-hidden rounded-full">
            <div className="bg-chart-3 h-full" style={{ width: `${pct(meter.mangyanBps)}%` }} />
            <div className="bg-chart-5 h-full" style={{ width: `${pct(meter.reserveBps)}%` }} />
            <div className="bg-chart-1 h-full" style={{ width: `${pct(meter.investorsBps)}%` }} />
          </div>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          <p>Mangyan Fund {formatBps(meter.mangyanBps)} · Reserve {formatBps(meter.reserveBps)} · Investors {formatBps(meter.investorsBps)}</p>
          <p className="text-muted-foreground">Owner keeps {formatBps(Math.max(0, meter.remainingBps + 0))} + remainder rounding</p>
        </TooltipContent>
      </Tooltip>
      <p className="text-muted-foreground mt-1.5 text-[11px]">
        {meter.overAllocated
          ? 'Over 100% — resolve before running distributions!'
          : meter.nearCeiling
            ? `Warning zone (≥ ${formatBps(meter.warnBps)}). ${formatBps(meter.remainingBps)} left.`
            : `${formatBps(meter.remainingBps)} still unallocated (owner's share).`}
      </p>
    </div>
  )
}

