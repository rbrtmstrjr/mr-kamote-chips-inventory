import { useEffect, useMemo, useState } from 'react'
import { format, subMonths } from 'date-fns'
import { toast } from 'sonner'
import { BarChart3, FileDown, Info } from 'lucide-react'
import type { CsvExportRequest, CsvReportKind, PnlReport, SaleChannel } from '@shared/domain'
import { ipc } from '@/lib/ipc'
import { formatCentavos } from '@/lib/format'
import { cn } from '@/lib/utils'
import { PageHeader } from '@/components/shared/PageHeader'
import { EmptyState } from '@/components/shared/EmptyState'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'

const CHANNEL_LABELS: Record<SaleChannel, string> = {
  pickup: 'Pickup',
  delivery: 'Delivery'
}

export default function ReportsPage(): React.JSX.Element {
  const currentMonth = format(new Date(), 'yyyy-MM')
  const [months, setMonths] = useState<string[]>([])
  const [month, setMonth] = useState(currentMonth)
  const [report, setReport] = useState<PnlReport | null>(null)

  useEffect(() => {
    ipc<string[]>('pnl:months').then((m) => {
      setMonths(m.includes(currentMonth) ? m : [currentMonth, ...m])
    })
  }, [currentMonth])

  useEffect(() => {
    setReport(null)
    ipc<PnlReport, { month: string }>('pnl:report', { month }).then(setReport)
  }, [month])

  const monthLabel = useMemo(() => format(new Date(`${month}-01T00:00:00`), 'MMMM yyyy'), [month])

  return (
    <div>
      <PageHeader
        title="Reports"
        description="The monthly P&L — computed the correct way: actual sales, separated COGS."
        actions={
          <Select value={month} onValueChange={setMonth}>
            <SelectTrigger className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {months.map((m) => (
                <SelectItem key={m} value={m}>
                  {format(new Date(`${m}-01T00:00:00`), 'MMMM yyyy')}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      {!report ? (
        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <Skeleton className="h-96 rounded-xl" />
          <Skeleton className="h-96 rounded-xl" />
        </div>
      ) : report.revenueCentavos === 0 &&
        report.opexCentavos === 0 &&
        report.inventoryPurchasesCentavos === 0 ? (
        <EmptyState
          icon={BarChart3}
          title={`No activity in ${monthLabel}`}
          hint="Record sales and expenses and the P&L builds itself."
        />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[1.4fr_1fr]">
          {/* ---- P&L statement ---- */}
          <Card>
            <CardHeader>
              <CardTitle className="font-display text-lg">Profit & Loss — {monthLabel}</CardTitle>
              <CardDescription>
                Revenue counts packs actually sold ({report.unitsSold} pcs). Leftover stock is
                never revenue.
              </CardDescription>
            </CardHeader>
            <CardContent className="text-[13.5px]">
              <Row label="Revenue (actual sales)" value={report.revenueCentavos} strong />
              <Row
                label="− Cost of goods sold (batch cost of sold packs)"
                value={-report.cogsCentavos}
                muted
              />
              <Separator className="my-2" />
              <Row
                label={`Gross profit · ${(report.grossMarginBps / 100).toFixed(1)}% margin`}
                value={report.grossProfitCentavos}
                strong
                tone={report.grossProfitCentavos >= 0 ? 'good' : 'bad'}
              />
              <div className="mt-4 mb-1">
                <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                  Operating expenses
                </p>
              </div>
              {report.opexByGroup.length === 0 ? (
                <p className="text-muted-foreground py-1 text-[12.5px]">None recorded</p>
              ) : (
                report.opexByGroup.map((g) => (
                  <Row key={g.grp} label={g.grp} value={-g.totalCentavos} muted indent />
                ))
              )}
              <Separator className="my-2" />
              <Row label="Total operating expenses" value={-report.opexCentavos} muted />
              <div className="bg-secondary/60 mt-3 rounded-lg px-3 py-2.5">
                <Row
                  label={`NET PROFIT · ${(report.netMarginBps / 100).toFixed(1)}% margin`}
                  value={report.netProfitCentavos}
                  strong
                  large
                  tone={report.netProfitCentavos >= 0 ? 'good' : 'bad'}
                />
              </div>
              {report.inventoryPurchasesCentavos > 0 && (
                <p className="text-muted-foreground mt-3 flex items-start gap-1.5 text-[11.5px]">
                  <Info className="mt-0.5 size-3.5 shrink-0" />
                  {formatCentavos(report.inventoryPurchasesCentavos)} of raw-material/packaging
                  purchases this month flow into inventory, then into COGS when packs sell — they
                  are deliberately not double-counted as operating expenses.
                </p>
              )}
            </CardContent>
          </Card>

          {/* ---- method breakdown ---- */}
          <Card>
            <CardHeader>
              <CardTitle className="font-display text-lg">Sales by method</CardTitle>
              <CardDescription>Pickup vs delivery for {monthLabel}.</CardDescription>
            </CardHeader>
            <CardContent>
              {report.salesByChannel.length === 0 ? (
                <p className="text-muted-foreground text-sm">No sales this month.</p>
              ) : (
                <div className="space-y-3">
                  {report.salesByChannel.map((c) => {
                    const pct =
                      report.revenueCentavos > 0
                        ? Math.round((c.totalCentavos / report.revenueCentavos) * 100)
                        : 0
                    return (
                      <div key={c.channel}>
                        <div className="mb-1 flex items-baseline justify-between text-[13px]">
                          <span className="font-medium">{CHANNEL_LABELS[c.channel] ?? 'Pickup'}</span>
                          <span className="num">
                            {formatCentavos(c.totalCentavos)}
                            <span className="text-muted-foreground ml-1 text-[11px]">
                              · {c.count} sale{c.count === 1 ? '' : 's'} · {pct}%
                            </span>
                          </span>
                        </div>
                        <div className="bg-muted h-2 overflow-hidden rounded-full">
                          <div
                            className="bg-chart-1 h-full rounded-full"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      <ExportCsvCard />
    </div>
  )
}

const EXPORT_KINDS: Array<{ value: CsvReportKind; label: string }> = [
  { value: 'sales', label: 'Sales (with COGS & balances)' },
  { value: 'expenses', label: 'Expenses' },
  { value: 'movements', label: 'Stock movements ledger' },
  { value: 'pnl', label: 'Monthly P&L' },
  { value: 'distributions', label: 'Profit distributions' }
]

function ExportCsvCard(): React.JSX.Element {
  const [kind, setKind] = useState<CsvReportKind>('sales')
  const [fromMonth, setFromMonth] = useState(format(subMonths(new Date(), 2), 'yyyy-MM'))
  const [toMonth, setToMonth] = useState(format(new Date(), 'yyyy-MM'))
  const [exporting, setExporting] = useState(false)

  const monthOptions = useMemo(() => {
    const opts: string[] = []
    for (let i = 0; i < 24; i++) opts.push(format(subMonths(new Date(), i), 'yyyy-MM'))
    return opts
  }, [])

  async function exportCsv(): Promise<void> {
    if (fromMonth > toMonth) {
      toast.error('Check the date range', { description: '"From" month is after "To" month.' })
      return
    }
    setExporting(true)
    try {
      const res = await ipc<{ filePath: string | null }, CsvExportRequest>('reports:export-csv', {
        kind,
        fromMonth,
        toMonth
      })
      if (res.filePath) toast.success('CSV exported', { description: res.filePath })
    } catch (err) {
      toast.error('Export failed', {
        description: err instanceof Error ? err.message : 'Please try again.'
      })
    } finally {
      setExporting(false)
    }
  }

  return (
    <Card className="mt-4">
      <CardHeader>
        <CardTitle className="font-display text-lg">Export CSV</CardTitle>
        <CardDescription>
          The same transparent numbers the investor website will read — take them to Excel.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-end gap-3">
        <div>
          <p className="text-muted-foreground mb-1.5 text-xs font-medium">Report</p>
          <Select value={kind} onValueChange={(v) => setKind(v as CsvReportKind)}>
            <SelectTrigger className="w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {EXPORT_KINDS.map((k) => (
                <SelectItem key={k.value} value={k.value}>
                  {k.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <p className="text-muted-foreground mb-1.5 text-xs font-medium">From</p>
          <Select value={fromMonth} onValueChange={setFromMonth}>
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {monthOptions.map((m) => (
                <SelectItem key={m} value={m}>
                  {format(new Date(`${m}-01T00:00:00`), 'MMM yyyy')}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <p className="text-muted-foreground mb-1.5 text-xs font-medium">To</p>
          <Select value={toMonth} onValueChange={setToMonth}>
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {monthOptions.map((m) => (
                <SelectItem key={m} value={m}>
                  {format(new Date(`${m}-01T00:00:00`), 'MMM yyyy')}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button onClick={() => void exportCsv()} disabled={exporting}>
          <FileDown className="size-4" /> {exporting ? 'Exporting…' : 'Export CSV'}
        </Button>
      </CardContent>
    </Card>
  )
}

function Row(props: {
  label: string
  value: number
  strong?: boolean
  muted?: boolean
  large?: boolean
  indent?: boolean
  tone?: 'good' | 'bad'
}): React.JSX.Element {
  const { label, value, strong, muted, large, indent, tone } = props
  return (
    <div className={cn('flex items-baseline justify-between py-1', indent && 'pl-4')}>
      <span className={cn(muted && 'text-muted-foreground', strong && 'font-semibold')}>
        {label}
      </span>
      <span
        className={cn(
          'num',
          strong && 'font-semibold',
          large && 'font-display text-xl',
          muted && 'text-muted-foreground',
          tone === 'good' && 'text-success',
          tone === 'bad' && 'text-destructive'
        )}
      >
        {value < 0 ? `(${formatCentavos(Math.abs(value))})` : formatCentavos(value)}
      </span>
    </div>
  )
}
