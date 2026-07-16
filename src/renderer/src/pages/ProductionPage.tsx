import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { ColumnDef } from '@tanstack/react-table'
import { CalendarClock, CookingPot, Factory, PackageOpen, Plus, TriangleAlert } from 'lucide-react'
import type { BatchDto, ProductDto, ProductionSummary, RawMaterialDto } from '@shared/domain'
import { ipc } from '@/lib/ipc'
import { formatCentavos, formatDate } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@/components/ui/tooltip'
import { PageHeader } from '@/components/shared/PageHeader'
import { EmptyState } from '@/components/shared/EmptyState'
import { StatTile } from '@/components/shared/StatTile'
import { DataTable, SortableHeader } from '@/components/data-table/DataTable'
import { BatchFormDialog } from '@/features/production/BatchFormDialog'

export default function ProductionPage(): React.JSX.Element {
  const [batches, setBatches] = useState<BatchDto[] | null>(null)
  const [products, setProducts] = useState<ProductDto[]>([])
  const [materials, setMaterials] = useState<RawMaterialDto[]>([])
  const [summary, setSummary] = useState<ProductionSummary | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [searchParams, setSearchParams] = useSearchParams()

  const reload = useCallback(() => {
    ipc<BatchDto[]>('production:list').then(setBatches)
    ipc<ProductDto[]>('products:list').then(setProducts)
    ipc<RawMaterialDto[]>('materials:list').then(setMaterials)
    ipc<ProductionSummary>('production:summary').then(setSummary)
  }, [])

  useEffect(() => {
    reload()
  }, [reload])

  useEffect(() => {
    if (searchParams.get('new') === 'batch') {
      setFormOpen(true)
      setSearchParams({}, { replace: true })
    }
  }, [searchParams, setSearchParams])

  const columns = useMemo<ColumnDef<BatchDto, unknown>[]>(
    () => [
      {
        accessorKey: 'batchNo',
        header: 'Batch',
        cell: ({ row }) => <p className="font-mono text-xs font-medium">{row.original.batchNo}</p>
      },
      {
        accessorKey: 'productName',
        header: ({ column }) => <SortableHeader column={column}>Product</SortableHeader>,
        cell: ({ row }) => <p className="font-medium">{row.original.productName}</p>
      },
      {
        accessorKey: 'productionDate',
        header: ({ column }) => <SortableHeader column={column}>Produced</SortableHeader>,
        cell: ({ row }) => (
          <p className="text-muted-foreground whitespace-nowrap">
            {formatDate(row.original.productionDate)}
          </p>
        )
      },
      {
        accessorKey: 'expiryDate',
        header: ({ column }) => <SortableHeader column={column}>Expiry</SortableHeader>,
        cell: ({ row }) => <ExpiryCell batch={row.original} />
      },
      {
        accessorKey: 'qtyProduced',
        header: () => <div className="text-right">Yield</div>,
        cell: ({ row }) => (
          <p className="num text-right">
            {row.original.qtyProduced} <span className="text-muted-foreground">pcs</span>
          </p>
        )
      },
      {
        accessorKey: 'qtyRemaining',
        header: () => <div className="text-right">Remaining</div>,
        cell: ({ row }) => (
          <p
            className={cn(
              'num text-right font-semibold',
              row.original.qtyRemaining === 0 && 'text-muted-foreground font-normal'
            )}
          >
            {row.original.qtyRemaining} <span className="text-muted-foreground font-normal">pcs</span>
          </p>
        )
      },
      {
        accessorKey: 'batchCostCentavos',
        header: () => <div className="text-right">Batch cost</div>,
        cell: ({ row }) => (
          <Tooltip>
            <TooltipTrigger asChild>
              <p className="num text-right underline decoration-dotted underline-offset-2">
                {formatCentavos(row.original.batchCostCentavos)}
              </p>
            </TooltipTrigger>
            <TooltipContent side="left" className="max-w-64">
              {row.original.materials.length === 0 ? (
                <p>No material lines</p>
              ) : (
                <div className="space-y-0.5">
                  {row.original.materials.map((m) => (
                    <p key={m.materialId} className="flex justify-between gap-4">
                      <span>
                        {m.materialName} × {m.qtyUsed} {m.unit}
                      </span>
                      <span className="num">{formatCentavos(m.lineCostCentavos)}</span>
                    </p>
                  ))}
                </div>
              )}
            </TooltipContent>
          </Tooltip>
        )
      },
      {
        accessorKey: 'costPerUnitCentavos',
        header: () => <div className="text-right">Cost / pack</div>,
        cell: ({ row }) => (
          <p className="num text-right font-medium">
            {formatCentavos(row.original.costPerUnitCentavos)}
          </p>
        )
      },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row }) => <StatusBadge batch={row.original} />
      }
    ],
    []
  )

  return (
    <div>
      <PageHeader
        title="Production"
        description="Record batches — materials out, finished packs in, batch cost computed."
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <StatTile
          icon={Factory}
          label="Batches this month"
          value={summary ? String(summary.batchesThisMonth) : undefined}
        />
        <StatTile
          icon={PackageOpen}
          label="Packs produced this month"
          value={summary ? String(summary.unitsThisMonth) : undefined}
        />
        <StatTile
          icon={CalendarClock}
          label="Near expiry / expired"
          value={summary ? `${summary.nearExpiryCount} / ${summary.expiredCount}` : undefined}
          tone={summary && summary.nearExpiryCount + summary.expiredCount > 0 ? 'warning' : undefined}
        />
      </div>

      {!batches ? (
        <Skeleton className="h-72 rounded-xl" />
      ) : batches.length === 0 ? (
        <EmptyState
          icon={CookingPot}
          title="No batches yet"
          hint="Stock in raw materials first, then record your first fry-and-pack run here."
          action={
            <Button onClick={() => setFormOpen(true)}>
              <Plus className="size-4" /> Record first batch
            </Button>
          }
        />
      ) : (
        <DataTable
          columns={columns}
          data={batches}
          searchPlaceholder="Search batches…"
          toolbar={
            <Button size="sm" onClick={() => setFormOpen(true)}>
              <Plus className="size-4" /> New batch
            </Button>
          }
          rowClassName={(b) =>
            b.status === 'expired'
              ? 'bg-destructive/8 hover:bg-destructive/12'
              : b.status === 'near_expiry'
                ? 'bg-warning/8 hover:bg-warning/12'
                : undefined
          }
        />
      )}

      <BatchFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        products={products}
        materials={materials}
        onSaved={reload}
      />
    </div>
  )
}

function ExpiryCell({ batch }: { batch: BatchDto }): React.JSX.Element {
  if (!batch.expiryDate) return <p className="text-muted-foreground">—</p>
  return (
    <div className="whitespace-nowrap">
      <p className={cn(batch.status === 'expired' && 'text-destructive font-medium')}>
        {formatDate(batch.expiryDate)}
      </p>
      {batch.daysToExpiry !== null && batch.qtyRemaining > 0 && (
        <p
          className={cn(
            'text-[11px]',
            batch.status === 'expired'
              ? 'text-destructive'
              : batch.status === 'near_expiry'
                ? 'text-warning-foreground'
                : 'text-muted-foreground'
          )}
        >
          {batch.daysToExpiry < 0
            ? `${Math.abs(batch.daysToExpiry)}d overdue`
            : `${batch.daysToExpiry}d left`}
        </p>
      )}
    </div>
  )
}

function StatusBadge({ batch }: { batch: BatchDto }): React.JSX.Element {
  switch (batch.status) {
    case 'consumed':
      return (
        <Badge variant="outline" className="text-muted-foreground">
          Sold out
        </Badge>
      )
    case 'expired':
      return (
        <Badge variant="danger">
          <TriangleAlert className="size-3" /> Expired
        </Badge>
      )
    case 'near_expiry':
      return (
        <Badge variant="warning">
          <CalendarClock className="size-3" /> Near expiry
        </Badge>
      )
    default:
      return <Badge variant="success">Fresh</Badge>
  }
}
