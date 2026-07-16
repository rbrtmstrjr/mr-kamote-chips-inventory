import { useEffect, useMemo, useState } from 'react'
import type { ColumnDef } from '@tanstack/react-table'
import { ArrowDownLeft, ArrowUpRight, History } from 'lucide-react'
import type { MovementDto, MovementFilter, MovementType } from '@shared/domain'
import { ipc } from '@/lib/ipc'
import { formatCentavos, formatDate, formatQty } from '@/lib/format'
import { cn } from '@/lib/utils'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { DataTable } from '@/components/data-table/DataTable'
import { EmptyState } from '@/components/shared/EmptyState'
import { MovementTypeBadge } from './badges'

const TYPE_OPTIONS: Array<{ value: MovementType | 'all'; label: string }> = [
  { value: 'all', label: 'All types' },
  { value: 'purchase', label: 'Purchases' },
  { value: 'production_in', label: 'Production in' },
  { value: 'production_consume', label: 'Used in production' },
  { value: 'sale_out', label: 'Sales' },
  { value: 'delivery_out', label: 'Deliveries' },
  { value: 'spoilage', label: 'Spoilage' },
  { value: 'adjustment', label: 'Adjustments' }
]

interface MovementsTabProps {
  /** bump to reload (parent increments after any stock mutation) */
  refreshSignal: number
}

export function MovementsTab({ refreshSignal }: MovementsTabProps): React.JSX.Element {
  const [movements, setMovements] = useState<MovementDto[]>([])
  const [typeFilter, setTypeFilter] = useState<MovementType | 'all'>('all')
  const [itemFilter, setItemFilter] = useState<'all' | 'product' | 'raw_material'>('all')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    setLoading(true)
    const filter: MovementFilter = {
      type: typeFilter === 'all' ? undefined : typeFilter,
      itemType: itemFilter === 'all' ? undefined : itemFilter,
      limit: 500
    }
    ipc<MovementDto[], MovementFilter>('movements:list', filter)
      .then((rows) => {
        if (alive) setMovements(rows)
      })
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [typeFilter, itemFilter, refreshSignal])

  const columns = useMemo<ColumnDef<MovementDto, unknown>[]>(
    () => [
      {
        accessorKey: 'movementDate',
        header: 'Date',
        cell: ({ row }) => (
          <p className="text-muted-foreground whitespace-nowrap">
            {formatDate(row.original.movementDate)}
          </p>
        )
      },
      {
        accessorKey: 'type',
        header: 'Type',
        cell: ({ row }) => <MovementTypeBadge type={row.original.type} />
      },
      {
        accessorKey: 'itemName',
        header: 'Item',
        cell: ({ row }) => <p className="font-medium">{row.original.itemName}</p>
      },
      {
        id: 'qty',
        header: () => <div className="text-right">Qty</div>,
        cell: ({ row }) => {
          const m = row.original
          const isIn = m.direction > 0
          return (
            <p
              className={cn(
                'num flex items-center justify-end gap-1 text-right font-semibold',
                isIn ? 'text-success' : 'text-destructive'
              )}
            >
              {isIn ? <ArrowDownLeft className="size-3.5" /> : <ArrowUpRight className="size-3.5" />}
              {isIn ? '+' : '−'}
              {formatQty(m.qty, m.unit ?? undefined)}
            </p>
          )
        }
      },
      {
        id: 'value',
        header: () => <div className="text-right">Value</div>,
        cell: ({ row }) => {
          const m = row.original
          if (m.unitCostCentavos == null) return <p className="text-muted-foreground text-right">—</p>
          return (
            <p className="num text-muted-foreground text-right">
              {formatCentavos(Math.round(m.qty * m.unitCostCentavos))}
            </p>
          )
        }
      },
      {
        accessorKey: 'reason',
        header: 'Reason / reference',
        cell: ({ row }) => (
          <p className="text-muted-foreground max-w-64 truncate">
            {row.original.reason ?? (row.original.refType ? `from ${row.original.refType}` : '—')}
          </p>
        )
      },
      {
        accessorKey: 'user',
        header: 'By',
        cell: ({ row }) => <p className="text-muted-foreground">{row.original.user}</p>
      }
    ],
    []
  )

  return (
    <DataTable
      columns={columns}
      data={movements}
      searchPlaceholder="Search the ledger…"
      pageSize={15}
      toolbar={
        <>
          <Select
            value={itemFilter}
            onValueChange={(v) => setItemFilter(v as typeof itemFilter)}
          >
            <SelectTrigger size="sm" className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All items</SelectItem>
              <SelectItem value="product">Finished goods</SelectItem>
              <SelectItem value="raw_material">Raw materials</SelectItem>
            </SelectContent>
          </Select>
          <Select value={typeFilter} onValueChange={(v) => setTypeFilter(v as typeof typeFilter)}>
            <SelectTrigger size="sm" className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TYPE_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </>
      }
      emptyState={
        <EmptyState
          icon={History}
          title={loading ? 'Loading the ledger…' : 'No stock movements yet'}
          hint={
            loading
              ? undefined
              : 'Every purchase, production run, sale, delivery, spoilage, and adjustment lands here — the audit trail.'
          }
          className="border-0 bg-transparent py-10"
        />
      }
    />
  )
}
