import { useMemo, useState } from 'react'
import type { ColumnDef } from '@tanstack/react-table'
import {
  MoreHorizontal,
  PackagePlus,
  Pencil,
  ShoppingCart,
  Trash2,
  TriangleAlert,
  Wrench
} from 'lucide-react'
import { toast } from 'sonner'
import type { RawMaterialDto } from '@shared/domain'
import { ipc } from '@/lib/ipc'
import { formatCentavos, formatQty } from '@/lib/format'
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
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { EmptyState } from '@/components/shared/EmptyState'
import { LowStockBadge } from './badges'
import { MaterialFormDialog } from './MaterialFormDialog'
import { PurchaseDialog } from './PurchaseDialog'
import { AdjustStockDialog, type AdjustTarget } from './AdjustStockDialog'

interface RawMaterialsTabProps {
  materials: RawMaterialDto[]
  onChanged: () => void
  /** open the purchase dialog immediately (quick-add deep link) */
  openPurchaseSignal?: number
}

export function RawMaterialsTab({
  materials,
  onChanged,
  openPurchaseSignal
}: RawMaterialsTabProps): React.JSX.Element {
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<RawMaterialDto | null>(null)
  const [purchaseOpen, setPurchaseOpen] = useState(false)
  const [purchaseMaterialId, setPurchaseMaterialId] = useState<string | null>(null)
  const [adjustTarget, setAdjustTarget] = useState<AdjustTarget | null>(null)
  const [adjustOpen, setAdjustOpen] = useState(false)
  const [deleting, setDeleting] = useState<RawMaterialDto | null>(null)

  // quick-add deep link: bump of the signal opens the dialog
  const [lastSignal, setLastSignal] = useState(0)
  if (openPurchaseSignal && openPurchaseSignal !== lastSignal) {
    setLastSignal(openPurchaseSignal)
    setPurchaseMaterialId(null)
    setPurchaseOpen(true)
  }

  const columns = useMemo<ColumnDef<RawMaterialDto, unknown>[]>(
    () => [
      {
        accessorKey: 'name',
        header: ({ column }) => <SortableHeader column={column}>Material</SortableHeader>,
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <span className="font-medium">{row.original.name}</span>
            {row.original.low && <TriangleAlert className="text-warning size-3.5" />}
          </div>
        )
      },
      {
        accessorKey: 'category',
        header: 'Category',
        cell: ({ row }) => (
          <Badge variant="outline" className="text-muted-foreground font-normal">
            {row.original.category}
          </Badge>
        )
      },
      {
        accessorKey: 'stockQty',
        header: ({ column }) => (
          <div className="text-right">
            <SortableHeader column={column}>Stock</SortableHeader>
          </div>
        ),
        cell: ({ row }) => (
          <p
            className={cn(
              'num text-right font-semibold',
              row.original.low && 'text-warning-foreground'
            )}
          >
            {formatQty(row.original.stockQty)}{' '}
            <span className="text-muted-foreground font-normal">{row.original.unit}</span>
          </p>
        )
      },
      {
        accessorKey: 'unitCostCentavos',
        header: () => <div className="text-right">Avg cost</div>,
        cell: ({ row }) => (
          <p className="num text-muted-foreground text-right">
            {formatCentavos(row.original.unitCostCentavos)}/{row.original.unit}
          </p>
        )
      },
      {
        accessorKey: 'stockValueCentavos',
        header: ({ column }) => (
          <div className="text-right">
            <SortableHeader column={column}>Value</SortableHeader>
          </div>
        ),
        cell: ({ row }) => (
          <p className="num text-right">{formatCentavos(row.original.stockValueCentavos)}</p>
        )
      },
      {
        accessorKey: 'reorderLevel',
        header: () => <div className="text-right">Reorder at</div>,
        cell: ({ row }) => (
          <p className="num text-muted-foreground text-right">
            {formatQty(row.original.reorderLevel, row.original.unit)}
          </p>
        )
      },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row }) => <LowStockBadge low={row.original.low} />
      },
      {
        id: 'actions',
        header: () => null,
        cell: ({ row }) => {
          const m = row.original
          return (
            <div className="text-right">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${m.name}`}>
                    <MoreHorizontal className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44">
                  <DropdownMenuItem
                    onClick={() => {
                      setPurchaseMaterialId(m.id)
                      setPurchaseOpen(true)
                    }}
                  >
                    <ShoppingCart className="size-4" /> Stock in
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      setAdjustTarget({
                        itemType: 'raw_material',
                        itemId: m.id,
                        itemName: m.name,
                        unit: m.unit
                      })
                      setAdjustOpen(true)
                    }}
                  >
                    <Wrench className="size-4" /> Adjust
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      setAdjustTarget({
                        itemType: 'raw_material',
                        itemId: m.id,
                        itemName: m.name,
                        unit: m.unit,
                        spoilage: true
                      })
                      setAdjustOpen(true)
                    }}
                  >
                    <TriangleAlert className="size-4" /> Spoilage
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      setEditing(m)
                      setFormOpen(true)
                    }}
                  >
                    <Pencil className="size-4" /> Edit
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={() => setDeleting(m)}>
                    <Trash2 className="size-4" /> Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )
        }
      }
    ],
    []
  )

  return (
    <>
      <DataTable
        columns={columns}
        data={materials}
        searchPlaceholder="Search materials…"
        initialSorting={[{ id: 'name', desc: false }]}
        rowClassName={(m) => (m.low ? 'bg-warning/8 hover:bg-warning/12' : undefined)}
        toolbar={
          <>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setPurchaseMaterialId(null)
                setPurchaseOpen(true)
              }}
            >
              <ShoppingCart className="size-4" /> Stock in
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setEditing(null)
                setFormOpen(true)
              }}
            >
              <PackagePlus className="size-4" /> New material
            </Button>
          </>
        }
        emptyState={
          <EmptyState
            icon={PackagePlus}
            title="No raw materials yet"
            hint="Add produce, supplies, seasoning, and packaging, then stock in your first purchase."
            className="border-0 bg-transparent py-10"
          />
        }
      />

      <MaterialFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        material={editing}
        onSaved={onChanged}
      />
      <PurchaseDialog
        open={purchaseOpen}
        onOpenChange={setPurchaseOpen}
        materials={materials}
        materialId={purchaseMaterialId}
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
        description="It disappears from lists but its movement history stays (soft delete)."
        confirmLabel="Delete material"
        destructive
        onConfirm={async () => {
          if (!deleting) return
          try {
            await ipc<void, { id: string }>('materials:delete', { id: deleting.id })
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
