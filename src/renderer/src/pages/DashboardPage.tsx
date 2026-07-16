import { useEffect, useState } from 'react'
import { format } from 'date-fns'
import {
  Banknote,
  CalendarClock,
  CookingPot,
  HandCoins,
  PackageX,
  Percent,
  Sprout,
  TrendingUp,
  Wallet
} from 'lucide-react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from 'recharts'
import type { DashboardSummary } from '@shared/domain'
import { ipc } from '@/lib/ipc'
import { formatCentavos } from '@/lib/format'
import { PageHeader } from '@/components/shared/PageHeader'
import { StatTile } from '@/components/shared/StatTile'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig
} from '@/components/ui/chart'
import { Skeleton } from '@/components/ui/skeleton'

const trendConfig = {
  revenue: { label: 'Revenue', color: 'var(--chart-1)' },
  net: { label: 'Net profit', color: 'var(--chart-2)' }
} satisfies ChartConfig

const channelConfig = {
  total: { label: 'Revenue', color: 'var(--chart-1)' }
} satisfies ChartConfig

const productionConfig = {
  units: { label: 'Packs', color: 'var(--chart-2)' }
} satisfies ChartConfig

const PIE_COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)']

export default function DashboardPage(): React.JSX.Element {
  const [summary, setSummary] = useState<DashboardSummary | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    ipc<DashboardSummary>('dashboard:summary')
      .then(setSummary)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }, [])

  if (error) {
    return (
      <div>
        <PageHeader title="Dashboard" />
        <p className="text-destructive text-sm">{error} — restart the app; local data is safe.</p>
      </div>
    )
  }

  const monthLabel = format(new Date(), 'MMMM yyyy')

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description={`Kumusta ang negosyo — ${monthLabel} at a glance.`}
      />

      {/* KPI row */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          size="lg"
          icon={Wallet}
          label="Revenue this month"
          value={summary ? formatCentavos(summary.revenueCentavos) : undefined}
          sub={summary ? `${summary.unitsSold} packs sold` : undefined}
        />
        <StatTile
          size="lg"
          icon={TrendingUp}
          label="Net profit"
          value={summary ? formatCentavos(summary.netProfitCentavos) : undefined}
          sub={summary ? `${(summary.netMarginBps / 100).toFixed(1)}% net margin` : undefined}
          valueTone={summary ? (summary.netProfitCentavos >= 0 ? 'good' : 'bad') : undefined}
        />
        <StatTile
          size="lg"
          icon={Percent}
          label="Gross margin"
          value={summary ? `${(summary.grossMarginBps / 100).toFixed(1)}%` : undefined}
          sub="Revenue − batch COGS"
        />
        <StatTile
          size="lg"
          icon={CookingPot}
          label="Production volume"
          value={summary ? `${summary.unitsProduced} packs` : undefined}
          sub="This month's batches"
        />
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          size="lg"
          icon={Banknote}
          label="Cash collected"
          value={summary ? formatCentavos(summary.cashCollectedCentavos) : undefined}
          sub="Payments this month"
        />
        <StatTile
          size="lg"
          icon={HandCoins}
          label="Receivables (utang)"
          value={summary ? formatCentavos(summary.receivablesCentavos) : undefined}
          tone={summary && summary.receivablesCentavos > 0 ? 'warning' : undefined}
        />
        <StatTile
          size="lg"
          icon={PackageX}
          label="Low stock / near expiry"
          value={summary ? `${summary.lowStockCount} / ${summary.nearExpiryCount}` : undefined}
          sub="Materials low · batches near expiry"
          tone={
            summary && summary.lowStockCount + summary.nearExpiryCount > 0 ? 'warning' : undefined
          }
        />
        <StatTile
          size="lg"
          icon={Sprout}
          label="Mangyan Farmer Fund"
          value={summary ? formatCentavos(summary.mangyanFundCumulativeCentavos) : undefined}
          sub={
            summary
              ? `Cumulative · allocation ${(summary.meter.totalBps / 100).toFixed(1)}%`
              : undefined
          }
          tone="success"
        />
      </div>

      {/* charts */}
      <div className="mt-5 grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-[15px]">Revenue & net profit — last 6 months</CardTitle>
            <CardDescription>Actual sales only; walang bentang haka-haka.</CardDescription>
          </CardHeader>
          <CardContent>
            {!summary ? (
              <Skeleton className="h-56 w-full" />
            ) : (
              <ChartContainer config={trendConfig} className="h-56 w-full">
                <AreaChart
                  data={summary.trend.map((t) => ({
                    month: format(new Date(`${t.month}-01T00:00:00`), 'MMM'),
                    revenue: t.revenueCentavos / 100,
                    net: t.netProfitCentavos / 100
                  }))}
                  margin={{ left: 8, right: 8, top: 4 }}
                >
                  <CartesianGrid vertical={false} strokeOpacity={0.35} />
                  <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={6} />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    width={64}
                    tickFormatter={(v: number) => `₱${v.toLocaleString('en-PH')}`}
                  />
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        formatter={(value, name, item) => (
                          <div className="flex w-full items-center justify-between gap-3">
                            <span className="flex items-center gap-1.5">
                              <span
                                className="size-2 rounded-[2px]"
                                style={{ background: item.color }}
                              />
                              {name === 'revenue' ? 'Revenue' : 'Net profit'}
                            </span>
                            <span className="num font-medium">
                              ₱{Number(value).toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                            </span>
                          </div>
                        )}
                      />
                    }
                  />
                  <Area
                    dataKey="revenue"
                    type="monotone"
                    fill="var(--color-revenue)"
                    fillOpacity={0.18}
                    stroke="var(--color-revenue)"
                    strokeWidth={2}
                  />
                  <Area
                    dataKey="net"
                    type="monotone"
                    fill="var(--color-net)"
                    fillOpacity={0.18}
                    stroke="var(--color-net)"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-[15px]">Operating expenses — {monthLabel}</CardTitle>
            <CardDescription>By group; inventory purchases live in COGS instead.</CardDescription>
          </CardHeader>
          <CardContent>
            {!summary ? (
              <Skeleton className="h-56 w-full" />
            ) : summary.expenseByGroup.length === 0 ? (
              <EmptyChartNote text="No operating expenses recorded this month." />
            ) : (
              <div className="flex items-center gap-3">
                <ChartContainer config={{}} className="h-56 min-w-0 flex-1">
                  <PieChart>
                    <ChartTooltip
                      content={
                        <ChartTooltipContent
                          hideLabel
                          formatter={(value, name) => (
                            <div className="flex w-full items-center justify-between gap-3">
                              <span>{name}</span>
                              <span className="num font-medium">
                                {formatCentavos(Number(value))}
                              </span>
                            </div>
                          )}
                        />
                      }
                    />
                    <Pie
                      data={summary.expenseByGroup.map((g, i) => ({
                        name: g.grp,
                        value: g.totalCentavos,
                        fill: PIE_COLORS[i % PIE_COLORS.length]
                      }))}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      strokeWidth={2}
                    >
                      {summary.expenseByGroup.map((_, i) => (
                        <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                  </PieChart>
                </ChartContainer>
                <div className="w-40 shrink-0 space-y-2.5">
                  {summary.expenseByGroup.map((g, i) => (
                    <div key={g.grp} className="text-[12px] leading-tight">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="size-2 shrink-0 rounded-[2px]"
                          style={{ background: PIE_COLORS[i % PIE_COLORS.length] }}
                        />
                        <span className="truncate">{g.grp}</span>
                      </div>
                      <div className="num text-muted-foreground ml-3.5">
                        {formatCentavos(g.totalCentavos)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-[15px]">Sales by method — {monthLabel}</CardTitle>
            <CardDescription>Pickup vs delivery.</CardDescription>
          </CardHeader>
          <CardContent>
            {!summary ? (
              <Skeleton className="h-52 w-full" />
            ) : summary.salesByChannel.length === 0 ? (
              <EmptyChartNote text="No sales yet this month — kaya pa 'yan!" />
            ) : (
              <ChartContainer config={channelConfig} className="h-52 w-full">
                <BarChart
                  data={summary.salesByChannel.map((c) => ({
                    channel: c.channel === 'delivery' ? 'Delivery' : 'Pickup',
                    total: c.totalCentavos / 100
                  }))}
                  layout="vertical"
                  margin={{ left: 8, right: 16 }}
                >
                  <CartesianGrid horizontal={false} strokeOpacity={0.35} />
                  <XAxis
                    type="number"
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v: number) => `₱${v.toLocaleString('en-PH')}`}
                  />
                  <YAxis type="category" dataKey="channel" tickLine={false} axisLine={false} width={70} />
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        hideLabel
                        formatter={(value) => (
                          <span className="num font-medium">
                            ₱{Number(value).toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                          </span>
                        )}
                      />
                    }
                  />
                  <Bar dataKey="total" fill="var(--color-total)" radius={4} barSize={22} />
                </BarChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-[15px]">Production by product — {monthLabel}</CardTitle>
            <CardDescription>Packs produced per SKU.</CardDescription>
          </CardHeader>
          <CardContent>
            {!summary ? (
              <Skeleton className="h-52 w-full" />
            ) : summary.productionByProduct.length === 0 ? (
              <EmptyChartNote text="No production batches yet this month." />
            ) : (
              <ChartContainer config={productionConfig} className="h-52 w-full">
                <BarChart
                  data={summary.productionByProduct.map((p) => ({
                    product: p.productName.replace(' 70g', ''),
                    units: p.units
                  }))}
                  margin={{ left: 8, right: 8 }}
                >
                  <CartesianGrid vertical={false} strokeOpacity={0.35} />
                  <XAxis
                    dataKey="product"
                    tickLine={false}
                    axisLine={false}
                    tickMargin={6}
                    interval={0}
                    tick={{ fontSize: 11 }}
                  />
                  <YAxis tickLine={false} axisLine={false} width={40} allowDecimals={false} />
                  <ChartTooltip content={<ChartTooltipContent hideLabel />} />
                  <Bar dataKey="units" fill="var(--color-units)" radius={4} barSize={28} />
                </BarChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function EmptyChartNote({ text }: { text: string }): React.JSX.Element {
  return (
    <div className="text-muted-foreground flex h-52 items-center justify-center text-sm">
      <p className="flex items-center gap-2">
        <CalendarClock className="size-4" /> {text}
      </p>
    </div>
  )
}
