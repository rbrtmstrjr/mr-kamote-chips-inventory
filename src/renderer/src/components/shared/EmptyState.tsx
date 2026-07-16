import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

interface EmptyStateProps {
  icon: LucideIcon
  title: string
  hint?: string
  action?: React.ReactNode
  className?: string
}

export function EmptyState({
  icon: Icon,
  title,
  hint,
  action,
  className
}: EmptyStateProps): React.JSX.Element {
  return (
    <div
      className={cn(
        'border-border/70 bg-card/50 flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-16 text-center',
        className
      )}
    >
      <div className="bg-secondary text-secondary-foreground mb-4 flex size-12 items-center justify-center rounded-full">
        <Icon className="size-6" strokeWidth={1.8} />
      </div>
      <h3 className="text-[15px] font-semibold">{title}</h3>
      {hint && <p className="text-muted-foreground mt-1 max-w-sm text-sm">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
