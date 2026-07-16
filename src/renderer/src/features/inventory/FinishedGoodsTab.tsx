import { useCallback, useMemo, useState } from 'react'
import type { ColumnDef } from '@tanstack/react-table'
import { LayoutGrid, PackagePlus, Search, Table2 } from 'lucide-react'
import { toast } from 'sonner'
import type { ProductDto } from '@shared/domain'
import { ipc } from '@/lib/ipc'
import { formatCentavos } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DataTable, SortableHeader } from '@/components/data-table/DataTable'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { EmptyState } from '@/components/shared/EmptyState'
import { BaseBadge } from './badges'
import { ProductCard, ProductActionsMenu, type ProductActions } from './ProductCard'
import { ProductFormDialog } from './ProductFormDialog'
import { AdjustStockDialog, type AdjustTarget } from './AdjustStockDialog'

interface FinishedGoodsTabProps {
  products: ProductDto[]
  onChanged: () => void
}

type ViewMode = 'table' | 'cards'

export function FinishedGoodsTab({ products, onChanged }: FinishedGoodsTabProps): React.JSX.Element {
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<ProductDto | null>(null)
  const [adjustTarget, setAdjustTarget] = useState<AdjustTarget | null>(null)
  const [adjustOpen, setAdjustOpen] = useState(false)
  const [deleting, setDeleting] = useState<ProductDto | null>(null)
  const [search, setSearch] = useState('')
  const [view, setView] = useState<ViewMode>(() =>
    localStorage.getItem('fgView') === 'cards' ? 'cards' : 'table'
  )

  const setViewMode = useCallback((v: ViewMode) => {
    setView(v)
    localStorage.setItem('fgView', v)
  }, [])

  // shared row/card action handlers
  const actions: ProductActions = useMemo(
    () => ({
      onEdit: (p) => {
        setEditing(p)
        setFormOpen(true)
      },
      onAdjust: (p) => {
        setAdjustTarget({ itemType: 'product', itemId: p.id, itemName: p.name, unit: 'pcs' })
        setAdjustOpen(true)
      },
      onSpoilage: (p) => {
        setAdjustTarget({
          itemType: 'product',
          itemId: p.id,
          itemName: p.name,
          unit: 'pcs',
          spoilage: true
        })
        setAdjustOpen(true)
      },
      onDelete: (p) => setDeleting(p)
    }),
    []
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return products
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.flavor.toLowerCase().includes(q) ||
        p.base.includes(q)
    )
  }, [products, search])

  const columns = useMemo<ColumnDef<ProductDto, unknown>[]>(
    () => [
      {
        accessorKey: 'name',
        header: ({ column }) => <SortableHeader column={column}>Product</SortableHeader>,
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <span className={cn('font-medium', !row.original.active && 'text-muted-foreground')}>
              {row.original.name}
            </span>
            {!row.original.active && (
              <Badge variant="outline" className="text-muted-foreground">
                Inactive
              </Badge>
            )}
          </div>
        )
      },
      {
        accessorKey: 'base',
        header: 'Base',
        cell: ({ row }) => <BaseBadge base={row.original.base} />
      },
      {
        accessorKey: 'priceCentavos',
        header: ({ column }) => (
          <div className="text-right">
            <SortableHeader column={column}>Price</SortableHeader>
          </div>
        ),
        cell: ({ row }) => (
          <p className="num text-right font-medium">{formatCentavos(row.original.priceCentavos)}</p>
        )
      },
      {
        accessorKey: 'costCentavos',
        header: () => <div className="text-right">Cost</div>,
        cell: ({ row }) => (
          <p className="num text-muted-foreground text-right">
            {formatCentavos(row.original.costCentavos)}
          </p>
        )
      },
      {
        id: 'margin',
        header: () => <div className="text-right">Margin</div>,
        cell: ({ row }) => {
          const { priceCentavos: price, costCentavos: cost } = row.original
          if (price <= 0) return <p className="text-muted-foreground text-right">—</p>
          const pct = Math.round(((price - cost) / price) * 100)
          return <p className="num text-muted-foreground text-right">{pct}%</p>
        }
      },
      {
        accessorKey: 'stockQty',
        header: ({ column }) => (
          <div className="text-right">
            <SortableHeader column={column}>Stock</SortableHeader>
          </div>
        ),
        cell: ({ row }) =>
          row.original.stockQty <= 0 ? (
            <div className="flex justify-end">
              <Badge variant="danger">Out of stock</Badge>
            </div>
          ) : (
            <p className="num text-right font-semibold">
              {row.original.stockQty}{' '}
              <span className="text-muted-foreground font-normal">pcs</span>
            </p>
          )
      },
      {
        id: 'actions',
        header: () => null,
        cell: ({ row }) => (
          <div className="text-right">
            <ProductActionsMenu product={row.original} actions={actions} />
          </div>
        )
      }
    ],
    [actions]
  )

  return (
    <>
      {/* toolbar: search + view toggle + new product */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products…"
            className="h-9 pl-8"
          />
        </div>
        <div className="flex items-center gap-2">
          <div className="bg-muted flex items-center gap-0.5 rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-label="Table view"
              aria-pressed={view === 'table'}
              className={cn(
                'flex size-7 cursor-pointer items-center justify-center rounded-md transition-colors',
                view === 'table'
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Table2 className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              aria-label="Card view"
              aria-pressed={view === 'cards'}
              className={cn(
                'flex size-7 cursor-pointer items-center justify-center rounded-md transition-colors',
                view === 'cards'
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <LayoutGrid className="size-4" />
            </button>
          </div>
          <Button
            size="sm"
            onClick={() => {
              setEditing(null)
              setFormOpen(true)
            }}
          >
            <PackagePlus className="size-4" /> New product
          </Button>
        </div>
      </div>

      {view === 'table' ? (
        <DataTable
          columns={columns}
          data={filtered}
          initialSorting={[{ id: 'name', desc: false }]}
          rowClassName={(p) =>
            cn(!p.active && 'opacity-70', p.stockQty <= 0 && 'bg-destructive/8') || undefined
          }
          emptyState={
            <EmptyState
              icon={PackagePlus}
              title={search ? 'No matching products' : 'No products yet'}
              hint={
                search
                  ? 'Try a different search.'
                  : 'Add your first SKU — base, flavor, pack size, cost, and price.'
              }
              className="border-0 bg-transparent py-10"
            />
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={PackagePlus}
          title={search ? 'No matching products' : 'No products yet'}
          hint={search ? 'Try a different search.' : 'Add your first SKU with a photo.'}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((p) => (
            <ProductCard key={p.id} product={p} actions={actions} />
          ))}
        </div>
      )}

      <ProductFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        product={editing}
        onSaved={onChanged}
      />
      <AdjustStockDialog
        open={adjustOpen}
        onOpenChange={setAdjustOpen}
        target={adjustTarget}
        onSaved={onChanged}
      />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete ${deleting?.name}?`}
        description="It disappears from lists but its history stays in the ledger (soft delete). You can't undo this from the app."
        confirmLabel="Delete product"
        destructive
        onConfirm={async () => {
          if (!deleting) return
          try {
            await ipc<void, { id: string }>('products:delete', { id: deleting.id })
            toast.success(`Deleted ${deleting.name}`)
            setDeleting(null)
            onChanged()
          } catch (err) {
            toast.error('Could not delete', {
              description: err instanceof Error ? err.message : undefined
            })
          }
        }}
      />
    </>
  )
}
