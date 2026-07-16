/** The five Clients & Deliveries tab views. Dialog state lives in the page. */
import { useMemo } from 'react'
import type { ColumnDef } from '@tanstack/react-table'
import {
  FileText,
  HandCoins,
  MoreHorizontal,
  Pencil,
  Receipt,
  ReceiptText,
  Trash2,
  Truck,
  UserPlus,
  PackageCheck,
  ClipboardList,
  Ban,
  Plus
} from 'lucide-react'
import type { ClientDto, DeliveryDto, OrderDto, ReceivableDto, SaleDto } from '@shared/domain'
import { formatCentavos, formatDate } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { DataTable, SortableHeader } from '@/components/data-table/DataTable'
import { EmptyState } from '@/components/shared/EmptyState'
import { MethodBadge, DeliveryStatusBadge, OrderStatusBadge, PayStatusBadge } from './badges'

// ---------------------------------------------------------------- clients

export function ClientsTab(props: {
  clients: ClientDto[]
  onNew: () => void
  onHistory: (c: ClientDto) => void
  onPayment: (c: ClientDto) => void
  onEdit: (c: ClientDto) => void
  onDelete: (c: ClientDto) => void
}): React.JSX.Element {
  const { clients, onNew, onHistory, onPayment, onEdit, onDelete } = props
  const columns = useMemo<ColumnDef<ClientDto, unknown>[]>(
    () => [
      {
        accessorKey: 'name',
        header: ({ column }) => <SortableHeader column={column}>Client</SortableHeader>,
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
        accessorKey: 'address',
        header: 'Address',
        cell: ({ row }) => (
          <p className="text-muted-foreground max-w-56 truncate">{row.original.address ?? '—'}</p>
        )
      },
      {
        accessorKey: 'totalSalesCentavos',
        header: ({ column }) => (
          <div className="text-right">
            <SortableHeader column={column}>Lifetime sales</SortableHeader>
          </div>
        ),
        cell: ({ row }) => (
          <p className="num text-right">{formatCentavos(row.original.totalSalesCentavos)}</p>
        )
      },
      {
        accessorKey: 'outstandingCentavos',
        header: ({ column }) => (
          <div className="text-right">
            <SortableHeader column={column}>Utang balance</SortableHeader>
          </div>
        ),
        cell: ({ row }) => (
          <p
            className={cn(
              'num text-right font-semibold',
              row.original.outstandingCentavos > 0 ? 'text-destructive' : 'text-muted-foreground'
            )}
          >
            {formatCentavos(row.original.outstandingCentavos)}
          </p>
        )
      },
      {
        accessorKey: 'lastSaleAt',
        header: 'Last sale',
        cell: ({ row }) => (
          <p className="text-muted-foreground">{formatDate(row.original.lastSaleAt)}</p>
        )
      },
      {
        id: 'actions',
        header: () => null,
        cell: ({ row }) => (
          <div className="text-right">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${row.original.name}`}>
                  <MoreHorizontal className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem onClick={() => onHistory(row.original)}>
                  <ReceiptText className="size-4" /> View transactions
                </DropdownMenuItem>
                {row.original.outstandingCentavos > 0 && (
                  <DropdownMenuItem onClick={() => onPayment(row.original)}>
                    <HandCoins className="size-4" /> Record payment
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={() => onEdit(row.original)}>
                  <Pencil className="size-4" /> Edit
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={() => onDelete(row.original)}>
                  <Trash2 className="size-4" /> Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )
      }
    ],
    [onHistory, onPayment, onEdit, onDelete]
  )

  return (
    <DataTable
      columns={columns}
      data={clients}
      searchPlaceholder="Search clients…"
      toolbar={
        <Button size="sm" onClick={onNew}>
          <UserPlus className="size-4" /> New client
        </Button>
      }
      emptyState={
        <EmptyState
          icon={UserPlus}
          title="No clients yet"
          hint="Add your suki stores and resellers to track deliveries and utang."
          className="border-0 bg-transparent py-10"
        />
      }
    />
  )
}

// ---------------------------------------------------------------- sales

export function SalesTab(props: {
  sales: SaleDto[]
  onNew: () => void
  onPay: (s: SaleDto) => void
  onReceipt: (s: SaleDto) => void
}): React.JSX.Element {
  const { sales, onNew, onPay, onReceipt } = props
  const columns = useMemo<ColumnDef<SaleDto, unknown>[]>(
    () => [
      {
        accessorKey: 'saleNo',
        header: 'Sale',
        cell: ({ row }) => <p className="font-mono text-xs font-medium">{row.original.saleNo}</p>
      },
      {
        accessorKey: 'saleDate',
        header: ({ column }) => <SortableHeader column={column}>Date</SortableHeader>,
        cell: ({ row }) => (
          <p className="text-muted-foreground whitespace-nowrap">{formatDate(row.original.saleDate)}</p>
        )
      },
      {
        accessorKey: 'channel',
        header: 'Method',
        cell: ({ row }) => <MethodBadge channel={row.original.channel} />
      },
      {
        accessorKey: 'clientName',
        header: 'Client',
        cell: ({ row }) => <p>{row.original.clientName ?? 'Walk-in'}</p>
      },
      {
        id: 'items',
        header: 'Items',
        cell: ({ row }) => (
          <p className="text-muted-foreground max-w-56 truncate">
            {row.original.items.map((i) => `${i.qty}× ${i.productName}`).join(', ')}
          </p>
        )
      },
      {
        accessorKey: 'totalCentavos',
        header: ({ column }) => (
          <div className="text-right">
            <SortableHeader column={column}>Total</SortableHeader>
          </div>
        ),
        cell: ({ row }) => (
          <p className="num text-right font-semibold">{formatCentavos(row.original.totalCentavos)}</p>
        )
      },
      {
        accessorKey: 'paymentStatus',
        header: 'Payment',
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <PayStatusBadge status={row.original.paymentStatus} />
            {row.original.balanceCentavos > 0 && (
              <span className="num text-destructive text-xs">
                {formatCentavos(row.original.balanceCentavos)}
              </span>
            )}
          </div>
        )
      },
      {
        id: 'actions',
        header: () => null,
        cell: ({ row }) => {
          const s = row.original
          return (
            <div className="flex justify-end gap-1">
              {s.balanceCentavos > 0 && (
                <Button size="xs" variant="outline" onClick={() => onPay(s)}>
                  <HandCoins className="size-3.5" /> Payment
                </Button>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${s.saleNo}`}>
                    <MoreHorizontal className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-40">
                  <DropdownMenuItem onClick={() => onReceipt(s)}>
                    <FileText className="size-4" /> Receipt
                  </DropdownMenuItem>
                  {s.balanceCentavos > 0 && (
                    <DropdownMenuItem onClick={() => onPay(s)}>
                      <HandCoins className="size-4" /> Record payment
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )
        }
      }
    ],
    [onPay, onReceipt]
  )

  return (
    <DataTable
      columns={columns}
      data={sales}
      searchPlaceholder="Search sales…"
      toolbar={
        <Button size="sm" onClick={onNew}>
          <Plus className="size-4" /> New sale
        </Button>
      }
      emptyState={
        <EmptyState
          icon={Receipt}
          title="No sales yet"
          hint="Record a sale — pickup or delivery, paid or utang. Print a receipt for any of them."
          className="border-0 bg-transparent py-10"
        />
      }
    />
  )
}

// ---------------------------------------------------------------- orders

export function OrdersTab(props: {
  orders: OrderDto[]
  onNew: () => void
  onDeliver: (o: OrderDto) => void
  onCancel: (o: OrderDto) => void
}): React.JSX.Element {
  const { orders, onNew, onDeliver, onCancel } = props
  const columns = useMemo<ColumnDef<OrderDto, unknown>[]>(
    () => [
      {
        accessorKey: 'orderNo',
        header: 'Order',
        cell: ({ row }) => <p className="font-mono text-xs font-medium">{row.original.orderNo}</p>
      },
      {
        accessorKey: 'orderDate',
        header: ({ column }) => <SortableHeader column={column}>Date</SortableHeader>,
        cell: ({ row }) => (
          <p className="text-muted-foreground whitespace-nowrap">{formatDate(row.original.orderDate)}</p>
        )
      },
      { accessorKey: 'clientName', header: 'Client' },
      {
        id: 'items',
        header: 'Items',
        cell: ({ row }) => (
          <p className="text-muted-foreground max-w-56 truncate">
            {row.original.items.map((i) => `${i.qty}× ${i.productName}`).join(', ')}
          </p>
        )
      },
      {
        accessorKey: 'totalCentavos',
        header: () => <div className="text-right">Total</div>,
        cell: ({ row }) => (
          <p className="num text-right font-semibold">{formatCentavos(row.original.totalCentavos)}</p>
        )
      },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => <OrderStatusBadge status={row.original.status} />
      },
      {
        id: 'actions',
        header: () => null,
        cell: ({ row }) => {
          const o = row.original
          if (o.status !== 'confirmed' && o.status !== 'draft') return null
          return (
            <div className="flex justify-end gap-1">
              <Button size="xs" variant="outline" onClick={() => onDeliver(o)}>
                <Truck className="size-3.5" /> Deliver
              </Button>
              <Button
                size="icon-xs"
                variant="ghost"
                onClick={() => onCancel(o)}
                aria-label={`Cancel ${o.orderNo}`}
              >
                <Ban className="size-3.5" />
              </Button>
            </div>
          )
        }
      }
    ],
    [onDeliver, onCancel]
  )

  return (
    <DataTable
      columns={columns}
      data={orders}
      searchPlaceholder="Search orders…"
      toolbar={
        <Button size="sm" onClick={onNew}>
          <Plus className="size-4" /> New order
        </Button>
      }
      emptyState={
        <EmptyState
          icon={ClipboardList}
          title="No orders yet"
          hint="Orders capture client requests; turn them into deliveries when they ship."
          className="border-0 bg-transparent py-10"
        />
      }
    />
  )
}

// ---------------------------------------------------------------- deliveries

export function DeliveriesTab(props: {
  deliveries: DeliveryDto[]
  onNew: () => void
  onComplete: (d: DeliveryDto) => void
  onReceipt: (d: DeliveryDto) => void
  onCancel: (d: DeliveryDto) => void
}): React.JSX.Element {
  const { deliveries, onNew, onComplete, onReceipt, onCancel } = props
  const columns = useMemo<ColumnDef<DeliveryDto, unknown>[]>(
    () => [
      {
        accessorKey: 'deliveryNo',
        header: 'Delivery',
        cell: ({ row }) => (
          <div>
            <p className="font-mono text-xs font-medium">{row.original.deliveryNo}</p>
            {row.original.orderNo && (
              <p className="text-muted-foreground text-[11px]">from {row.original.orderNo}</p>
            )}
          </div>
        )
      },
      {
        accessorKey: 'deliveryDate',
        header: ({ column }) => <SortableHeader column={column}>Date</SortableHeader>,
        cell: ({ row }) => (
          <p className="text-muted-foreground whitespace-nowrap">
            {formatDate(row.original.deliveryDate)}
          </p>
        )
      },
      { accessorKey: 'clientName', header: 'Client' },
      {
        id: 'items',
        header: 'Items',
        cell: ({ row }) => (
          <p className="text-muted-foreground max-w-52 truncate">
            {row.original.items.map((i) => `${i.qty}× ${i.productName}`).join(', ')}
          </p>
        )
      },
      {
        accessorKey: 'totalCentavos',
        header: () => <div className="text-right">Total</div>,
        cell: ({ row }) => (
          <p className="num text-right font-semibold">{formatCentavos(row.original.totalCentavos)}</p>
        )
      },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => <DeliveryStatusBadge status={row.original.status} />
      },
      {
        id: 'actions',
        header: () => null,
        cell: ({ row }) => {
          const d = row.original
          return (
            <div className="flex justify-end gap-1">
              {d.status === 'pending' && (
                <Button size="xs" onClick={() => onComplete(d)}>
                  <PackageCheck className="size-3.5" /> Complete
                </Button>
              )}
              <Button size="xs" variant="outline" onClick={() => onReceipt(d)}>
                <FileText className="size-3.5" /> Receipt
              </Button>
              {d.status === 'pending' && (
                <Button
                  size="icon-xs"
                  variant="ghost"
                  onClick={() => onCancel(d)}
                  aria-label={`Cancel ${d.deliveryNo}`}
                >
                  <Ban className="size-3.5" />
                </Button>
              )}
            </div>
          )
        }
      }
    ],
    [onComplete, onReceipt, onCancel]
  )

  return (
    <DataTable
      columns={columns}
      data={deliveries}
      searchPlaceholder="Search deliveries…"
      toolbar={
        <Button size="sm" onClick={onNew}>
          <Plus className="size-4" /> New delivery
        </Button>
      }
      emptyState={
        <EmptyState
          icon={Truck}
          title="No deliveries yet"
          hint="Create a delivery (or start from an order). Completing it moves stock and prints a receipt."
          className="border-0 bg-transparent py-10"
        />
      }
    />
  )
}

// ---------------------------------------------------------------- receivables

export function ReceivablesTab(props: {
  receivables: ReceivableDto[]
  onPay: (r: ReceivableDto) => void
}): React.JSX.Element {
  const { receivables, onPay } = props
  const columns = useMemo<ColumnDef<ReceivableDto, unknown>[]>(
    () => [
      {
        accessorKey: 'saleNo',
        header: 'Sale',
        cell: ({ row }) => <p className="font-mono text-xs font-medium">{row.original.saleNo}</p>
      },
      {
        accessorKey: 'clientName',
        header: ({ column }) => <SortableHeader column={column}>Client</SortableHeader>,
        cell: ({ row }) => <p className="font-medium">{row.original.clientName}</p>
      },
      {
        accessorKey: 'saleDate',
        header: ({ column }) => <SortableHeader column={column}>Date</SortableHeader>,
        cell: ({ row }) => (
          <p className="text-muted-foreground whitespace-nowrap">{formatDate(row.original.saleDate)}</p>
        )
      },
      {
        accessorKey: 'daysOutstanding',
        header: ({ column }) => <SortableHeader column={column}>Age</SortableHeader>,
        cell: ({ row }) => {
          const days = row.original.daysOutstanding
          return (
            <Badge
              variant={days > 30 ? 'danger' : days > 14 ? 'warning' : 'outline'}
              className={days <= 14 ? 'text-muted-foreground' : undefined}
            >
              {days}d
            </Badge>
          )
        }
      },
      {
        accessorKey: 'totalCentavos',
        header: () => <div className="text-right">Total</div>,
        cell: ({ row }) => (
          <p className="num text-right">{formatCentavos(row.original.totalCentavos)}</p>
        )
      },
      {
        accessorKey: 'paidCentavos',
        header: () => <div className="text-right">Paid</div>,
        cell: ({ row }) => (
          <p className="num text-muted-foreground text-right">
            {formatCentavos(row.original.paidCentavos)}
          </p>
        )
      },
      {
        accessorKey: 'balanceCentavos',
        header: ({ column }) => (
          <div className="text-right">
            <SortableHeader column={column}>Balance</SortableHeader>
          </div>
        ),
        cell: ({ row }) => (
          <p className="num text-destructive text-right font-semibold">
            {formatCentavos(row.original.balanceCentavos)}
          </p>
        )
      },
      {
        id: 'actions',
        header: () => null,
        cell: ({ row }) => (
          <div className="text-right">
            <Button size="xs" variant="outline" onClick={() => onPay(row.original)}>
              <HandCoins className="size-3.5" /> Payment
            </Button>
          </div>
        )
      }
    ],
    [onPay]
  )

  return (
    <DataTable
      columns={columns}
      data={receivables}
      searchPlaceholder="Search utang…"
      initialSorting={[{ id: 'daysOutstanding', desc: true }]}
      emptyState={
        <EmptyState
          icon={HandCoins}
          title="Walang utang — all settled!"
          hint="Credit sales appear here until they're fully paid."
          className="border-0 bg-transparent py-10"
        />
      }
    />
  )
}
