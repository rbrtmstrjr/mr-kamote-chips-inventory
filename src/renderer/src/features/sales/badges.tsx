import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import type { DeliveryStatus, OrderStatus, PaymentStatus, SaleChannel } from '@shared/domain'

type BadgeVariant = React.ComponentProps<typeof Badge>['variant']

export function MethodBadge({ channel }: { channel: SaleChannel }): React.JSX.Element {
  // Indexed by string (not SaleChannel) so legacy values from older sales
  // (stall/online recorded before the pickup/delivery refactor) fall back
  // gracefully instead of crashing the row.
  const map: Record<string, { label: string; variant: BadgeVariant }> = {
    pickup: { label: 'Pickup', variant: 'info' },
    delivery: { label: 'Delivery', variant: 'brand' }
  }
  const { label, variant } = map[channel] ?? { label: 'Pickup', variant: 'info' }
  return <Badge variant={variant}>{label}</Badge>
}

export function PayStatusBadge({ status }: { status: PaymentStatus }): React.JSX.Element {
  const map: Record<PaymentStatus, { label: string; variant: BadgeVariant }> = {
    paid: { label: 'Paid', variant: 'success' },
    partial: { label: 'Partial', variant: 'warning' },
    unpaid: { label: 'Utang', variant: 'danger' }
  }
  const { label, variant } = map[status]
  return <Badge variant={variant}>{label}</Badge>
}

export function OrderStatusBadge({ status }: { status: OrderStatus }): React.JSX.Element {
  const map: Record<OrderStatus, { label: string; variant: BadgeVariant; struck?: boolean }> = {
    draft: { label: 'Draft', variant: 'muted' },
    confirmed: { label: 'Confirmed', variant: 'info' },
    fulfilled: { label: 'Fulfilled', variant: 'success' },
    cancelled: { label: 'Cancelled', variant: 'muted', struck: true }
  }
  const { label, variant, struck } = map[status]
  return (
    <Badge variant={variant} className={cn(struck && 'line-through')}>
      {label}
    </Badge>
  )
}

export function DeliveryStatusBadge({ status }: { status: DeliveryStatus }): React.JSX.Element {
  const map: Record<DeliveryStatus, { label: string; variant: BadgeVariant; struck?: boolean }> = {
    pending: { label: 'Pending', variant: 'warning' },
    delivered: { label: 'Delivered', variant: 'success' },
    cancelled: { label: 'Cancelled', variant: 'muted', struck: true }
  }
  const { label, variant, struck } = map[status]
  return (
    <Badge variant={variant} className={cn(struck && 'line-through')}>
      {label}
    </Badge>
  )
}
