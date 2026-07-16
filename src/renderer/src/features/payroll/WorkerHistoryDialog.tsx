import { useEffect, useState } from 'react'
import { CalendarClock, HandCoins, Wallet } from 'lucide-react'
import type { PayrollEntryDto, WorkerDto } from '@shared/domain'
import { ipc } from '@/lib/ipc'
import { formatCentavos, formatDate } from '@/lib/format'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { StatTile } from '@/components/shared/StatTile'
import { EmptyState } from '@/components/shared/EmptyState'

/**
 * Read-only payroll history for a single worker — every sahod payment plus the
 * totals, so the owner can see exactly how much a worker has earned and when.
 * Scoped fetch by workerId (mirrors the client transaction history).
 */
export function WorkerHistoryDialog({
  worker,
  onOpenChange
}: {
  worker: WorkerDto | null
  onOpenChange: (open: boolean) => void
}): React.JSX.Element {
  const [entries, setEntries] = useState<PayrollEntryDto[] | null>(null)

  useEffect(() => {
    if (!worker) return
    setEntries(null)
    let alive = true
    ipc<PayrollEntryDto[], { workerId: string }>('payroll:list-for-worker', {
      workerId: worker.id
    }).then((rows) => {
      if (alive) setEntries(rows)
    })
    return () => {
      alive = false
    }
  }, [worker])

  const count = entries?.length ?? 0
  const monthKey = new Date().toISOString().slice(0, 7)
  const thisMonth =
    entries?.filter((e) => e.payDate.startsWith(monthKey)).reduce((s, e) => s + e.amountCentavos, 0) ??
    0

  const subtitle =
    [worker?.role, worker?.employmentType === 'fulltime' ? 'Full-time' : 'Part-time']
      .filter(Boolean)
      .join(' · ') || 'Every sahod payment for this worker.'

  return (
    <Dialog open={!!worker} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{worker?.name} — payroll history</DialogTitle>
          <DialogDescription>{subtitle}</DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-2">
          <StatTile
            icon={Wallet}
            label="Total earned"
            value={worker ? formatCentavos(worker.totalPaidCentavos) : undefined}
          />
          <StatTile
            icon={CalendarClock}
            label="Sahod this month"
            value={entries ? formatCentavos(thisMonth) : undefined}
          />
        </div>

        {!entries ? (
          <div className="space-y-2">
            <Skeleton className="h-14 rounded-lg" />
            <Skeleton className="h-14 rounded-lg" />
            <Skeleton className="h-14 rounded-lg" />
          </div>
        ) : entries.length === 0 ? (
          <EmptyState
            icon={HandCoins}
            title="No payroll yet"
            hint="This worker has no recorded sahod payments."
            className="border-0 bg-transparent py-8"
          />
        ) : (
          <div className="space-y-2">
            <div className="max-h-[46vh] space-y-2 overflow-y-auto pr-1">
              {entries.map((e) => (
                <div
                  key={e.id}
                  className="flex items-start justify-between gap-3 rounded-lg border px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium whitespace-nowrap">
                        {formatDate(e.payDate)}
                      </span>
                      {e.periodLabel && <Badge variant="muted">{e.periodLabel}</Badge>}
                    </div>
                    {e.notes && (
                      <p className="text-muted-foreground mt-1 text-xs">{e.notes}</p>
                    )}
                  </div>
                  <p className="num shrink-0 font-semibold">{formatCentavos(e.amountCentavos)}</p>
                </div>
              ))}
            </div>
            <p className="text-muted-foreground border-t pt-2 text-center text-xs">
              {count} payment{count === 1 ? '' : 's'} total
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
