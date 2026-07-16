import { Badge } from '@/components/ui/badge'
import type { MovementType, ProductBase } from '@shared/domain'

export function BaseBadge({ base }: { base: ProductBase }): React.JSX.Element {
  // kamote = brand gold; taro = neutral blue (no purple anywhere per branding)
  return (
    <Badge variant={base === 'kamote' ? 'warning' : 'info'}>
      {base === 'kamote' ? 'Kamote' : 'Taro'}
    </Badge>
  )
}

const MOVEMENT_BADGES: Record<
  MovementType,
  { label: string; variant: React.ComponentProps<typeof Badge>['variant'] }
> = {
  purchase: { label: 'Purchase', variant: 'info' }, // blue
  production_in: { label: 'Production in', variant: 'success' }, // green
  production_consume: { label: 'Used in production', variant: 'terracotta' }, // burnt orange
  sale_out: { label: 'Sale', variant: 'brand' }, // gold
  delivery_out: { label: 'Delivery', variant: 'brand' }, // gold
  spoilage: { label: 'Spoilage', variant: 'danger' }, // red
  adjustment: { label: 'Adjustment', variant: 'teal' } // teal
}

export function MovementTypeBadge({ type }: { type: MovementType }): React.JSX.Element {
  const badge = MOVEMENT_BADGES[type] ?? MOVEMENT_BADGES.adjustment
  return <Badge variant={badge.variant}>{badge.label}</Badge>
}

export function LowStockBadge({ low }: { low: boolean }): React.JSX.Element {
  return low ? (
    <Badge variant="warning" className="font-semibold">
      Low
    </Badge>
  ) : (
    <Badge variant="outline" className="text-muted-foreground">
      OK
    </Badge>
  )
}
