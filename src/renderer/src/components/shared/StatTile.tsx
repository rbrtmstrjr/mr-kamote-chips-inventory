import type { LucideIcon } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

interface StatTileProps {
  icon: LucideIcon
  label: string
  /** undefined → loading skeleton */
  value?: string
  sub?: string
  /** container emphasis */
  tone?: 'warning' | 'success'
  /** color of the value text (dashboard net profit etc.) */
  valueTone?: 'good' | 'bad'
  /** sm = summary row tile · lg = dashboard KPI */
  size?: 'sm' | 'lg'
  className?: string
}

/** The one stat tile used on every page — summary rows and dashboard KPIs. */
export function StatTile({
  icon: Icon,
  label,
  value,
  sub,
  tone,
  valueTone,
  size = 'sm',
  className
}: StatTileProps): React.JSX.Element {
  const iconBox = (
    <div
      className={cn(
        'bg-secondary text-secondary-foreground flex size-8 shrink-0 items-center justify-center rounded-md',
        tone === 'warning' && 'bg-warning/20 text-warning-foreground',
        tone === 'success' && 'bg-success/20 text-success'
      )}
    >
      <Icon className="size-4" />
    </div>
  )

  const container = cn(
    'bg-card rounded-xl border shadow-xs',
    tone === 'warning' && 'border-warning/50 bg-warning/10',
    tone === 'success' && 'border-success/40 bg-success/10',
    className
  )

  if (size === 'lg') {
    return (
      <div className={cn(container, 'flex items-start justify-between px-4 py-4')}>
        <div className="min-w-0">
          <p className="text-muted-foreground text-[12px] font-medium">{label}</p>
          {value === undefined ? (
            <Skeleton className="mt-1.5 h-6 w-24" />
          ) : (
            <p
              className={cn(
                'num font-display mt-0.5 truncate text-[22px] font-semibold tracking-tight',
                valueTone === 'good' && 'text-success',
                valueTone === 'bad' && 'text-destructive'
              )}
            >
              {value}
            </p>
          )}
          {sub && <p className="text-muted-foreground/90 mt-0.5 truncate text-[11px]">{sub}</p>}
        </div>
        {iconBox}
      </div>
    )
  }

  return (
    <div className={cn(container, 'flex items-center gap-3 px-4 py-3')}>
      {iconBox}
      <div className="min-w-0 leading-tight">
        <p className="text-muted-foreground truncate text-[11.5px] font-medium">{label}</p>
        {value === undefined ? (
          <Skeleton className="mt-1 h-5 w-20" />
        ) : (
          <p
            className={cn(
              'num mt-0.5 truncate text-xl font-semibold tracking-tight',
              valueTone === 'good' && 'text-success',
              valueTone === 'bad' && 'text-destructive'
            )}
          >
            {value}
          </p>
        )}
        {sub && <p className="text-muted-foreground truncate text-[11px]">{sub}</p>}
      </div>
    </div>
  )
}
