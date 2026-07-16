import { useEffect, useState } from 'react'
import { Banknote, HandCoins, Package, Receipt } from 'lucide-react'
import type { ClientDto, PaymentRecordDto, SaleDto, SalesFilter } from '@shared/domain'
import { ipc } from '@/lib/ipc'
import { formatCentavos, formatDate } from '@/lib/format'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { StatTile } from '@/components/shared/StatTile'
import { EmptyState } from '@/components/shared/EmptyState'
import { MethodBadge, PayStatusBadge } from './badges'

/**
 * Read-only transaction history for a single client — every sale, plus the
 * totals the owner needs to decide on a suki discount. Scoped fetch by
 * clientId so a heavy buyer's older sales aren't cut off by the global list cap.
 */
export function ClientHistoryDialog({
  client,
  onOpenChange
}: {
  client: ClientDto | null
  onOpenChange: (open: boolean) => void
}): React.JSX.Element {
  const [sales, setSales] = useState<SaleDto[] | null>(null)
  const [payments, setPayments] = useState<PaymentRecordDto[]>([])
  const [filter, setFilter] = useState<'all' | 'paid' | 'utang'>('all')

  useEffect(() => {
    if (!client) return
    setSales(null)
    setPayments([])
    setFilter('all')
    let alive = true
    Promise.all([
      ipc<SaleDto[], SalesFilter>('sales:list', { clientId: client.id, limit: 1000 }),
      ipc<PaymentRecordDto[], { clientId: string }>('payments:list-for-client', {
        clientId: client.id
      })
    ]).then(([saleRows, payRows]) => {
      if (!alive) return
      setSales(saleRows)
      setPayments(payRows)
    })
    return () => {
      alive = false
    }
  }, [client])

  // payments grouped per sale — the "when + how much was paid" audit trail
  const paymentsBySale = new Map<string, PaymentRecordDto[]>()
  for (const p of payments) {
    const list = paymentsBySale.get(p.saleId) ?? []
    list.push(p)
    paymentsBySale.set(p.saleId, list)
  }

  const count = sales?.length ?? 0
  const totalSales = sales?.reduce((s, x) => s + x.totalCentavos, 0) ?? 0
  const totalOutstanding = sales?.reduce((s, x) => s + x.balanceCentavos, 0) ?? 0
  const packsSold =
    sales?.reduce((s, x) => s + x.items.reduce((n, i) => n + i.qty, 0), 0) ?? 0

  // "Utang" groups both unpaid and partial — anything not fully paid.
  const paidCount = sales?.filter((s) => s.paymentStatus === 'paid').length ?? 0
  const utangCount = sales?.filter((s) => s.paymentStatus !== 'paid').length ?? 0
  const filtered = (sales ?? []).filter((s) =>
    filter === 'paid'
      ? s.paymentStatus === 'paid'
      : filter === 'utang'
        ? s.paymentStatus !== 'paid'
        : true
  )

  const subtitle =
    [client?.contact, client?.address].filter(Boolean).join(' · ') ||
    'Every recorded sale for this client.'

  return (
    <Dialog open={!!client} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{client?.name} — transactions</DialogTitle>
          <DialogDescription>{subtitle}</DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-3 gap-2">
          <StatTile
            icon={Banknote}
            label="Total sales"
            value={sales ? formatCentavos(totalSales) : undefined}
          />
          <StatTile
            icon={Package}
            label="Packs sold"
            value={sales ? String(packsSold) : undefined}
          />
          <StatTile
            icon={HandCoins}
            label="Outstanding utang"
            value={sales ? formatCentavos(totalOutstanding) : undefined}
            tone={totalOutstanding > 0 ? 'warning' : undefined}
          />
        </div>

        {!sales ? (
          <div className="space-y-2">
            <Skeleton className="h-16 rounded-lg" />
            <Skeleton className="h-16 rounded-lg" />
            <Skeleton className="h-16 rounded-lg" />
          </div>
        ) : sales.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title="No sales yet"
            hint="This client has no recorded transactions."
            className="border-0 bg-transparent py-8"
          />
        ) : (
          <div className="space-y-2">
            <Tabs value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="all">All ({count})</TabsTrigger>
                <TabsTrigger value="paid">Paid ({paidCount})</TabsTrigger>
                <TabsTrigger value="utang">Utang ({utangCount})</TabsTrigger>
              </TabsList>
            </Tabs>
            {filtered.length === 0 ? (
              <p className="text-muted-foreground py-6 text-center text-sm">
                No {filter} transactions.
              </p>
            ) : (
              <div className="max-h-[42vh] space-y-2 overflow-y-auto pr-1">
                {filtered.map((s) => {
                  const salePayments = paymentsBySale.get(s.id) ?? []
                  return (
                  <div key={s.id} className="rounded-lg border px-3 py-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="font-mono text-xs font-medium">{s.saleNo}</span>
                        <MethodBadge channel={s.channel} />
                        <span className="text-muted-foreground text-xs">
                          {formatDate(s.saleDate)}
                        </span>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="num font-semibold">{formatCentavos(s.totalCentavos)}</p>
                        <div className="mt-0.5 flex items-center justify-end gap-1.5">
                          <PayStatusBadge status={s.paymentStatus} />
                          {s.balanceCentavos > 0 && (
                            <span className="num text-destructive text-[11px]">
                              {formatCentavos(s.balanceCentavos)} left
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <p className="text-muted-foreground mt-1.5 text-xs">
                      {s.items.map((i) => `${i.qty}× ${i.productName}`).join(', ')}
                    </p>
                    {salePayments.length > 0 && (
                      <p className="mt-1 text-[11px]">
                        <span className="text-success font-medium">Paid</span>{' '}
                        <span className="text-muted-foreground num">
                          {salePayments
                            .map(
                              (p) =>
                                `${formatCentavos(p.amountCentavos)} on ${formatDate(p.paymentDate)}`
                            )
                            .join(' · ')}
                        </span>
                      </p>
                    )}
                  </div>
                  )
                })}
              </div>
            )}
            <p className="text-muted-foreground border-t pt-2 text-center text-xs">
              {filter === 'all'
                ? `${count} transaction${count === 1 ? '' : 's'} total`
                : `Showing ${filtered.length} of ${count} transactions`}
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
