import { MoreHorizontal, Package, Pencil, Trash2, TriangleAlert, Wrench } from 'lucide-react'
import type { ProductDto } from '@shared/domain'
import { formatCentavos } from '@/lib/format'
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
import { useStoredImage } from '@/components/shared/useStoredImage'
import { BaseBadge } from './badges'

export interface ProductActions {
  onEdit: (p: ProductDto) => void
  onAdjust: (p: ProductDto) => void
  onSpoilage: (p: ProductDto) => void
  onDelete: (p: ProductDto) => void
}

/** The ⋯ menu, shared by the table row and the card. */
export function ProductActionsMenu({
  product,
  actions,
  triggerClassName
}: {
  product: ProductDto
  actions: ProductActions
  triggerClassName?: string
}): React.JSX.Element {
  const p = product
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className={triggerClassName}
          aria-label={`Actions for ${p.name}`}
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem onClick={() => actions.onEdit(p)}>
          <Pencil className="size-4" /> Edit
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => actions.onAdjust(p)}>
          <Wrench className="size-4" /> Adjust stock
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => actions.onSpoilage(p)}>
          <TriangleAlert className="size-4" /> Spoilage
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => actions.onDelete(p)}>
          <Trash2 className="size-4" /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function PlaceholderImage({ base, flavor }: { base: ProductDto['base']; flavor: string }): React.JSX.Element {
  const kamote = base === 'kamote'
  return (
    <div
      className={cn(
        'flex size-full flex-col items-center justify-center gap-1.5',
        kamote ? 'bg-warning/10' : 'bg-info/10'
      )}
    >
      <Package className={cn('size-9', kamote ? 'text-warning' : 'text-info')} strokeWidth={1.4} />
      <span
        className={cn(
          'px-2 text-center text-[12px] font-medium',
          kamote ? 'text-warning-foreground' : 'text-info'
        )}
      >
        {flavor}
      </span>
    </div>
  )
}

export function ProductCard({
  product,
  actions
}: {
  product: ProductDto
  actions: ProductActions
}): React.JSX.Element {
  const p = product
  const img = useStoredImage(p.imageFile, p.updatedAt)
  const margin =
    p.priceCentavos > 0 ? Math.round(((p.priceCentavos - p.costCentavos) / p.priceCentavos) * 100) : 0
  const outOfStock = p.stockQty <= 0

  return (
    <div
      className={cn(
        'flex flex-col overflow-hidden rounded-xl border shadow-xs transition-shadow hover:shadow-md',
        outOfStock ? 'bg-muted/50' : 'bg-card',
        !p.active && 'opacity-75'
      )}
    >
      <div className="bg-muted relative aspect-[4/3] overflow-hidden">
        {/* image desaturates when out of stock; overlays stay in colour */}
        <div className={cn('size-full transition-[filter]', outOfStock && 'opacity-70 grayscale')}>
          {img ? (
            <img src={img} alt={p.name} className="size-full object-cover" />
          ) : (
            <PlaceholderImage base={p.base} flavor={p.flavor} />
          )}
        </div>
        <div className="absolute top-2 left-2">
          <BaseBadge base={p.base} />
        </div>
        <div className="absolute top-2 right-2">
          <ProductActionsMenu
            product={p}
            actions={actions}
            triggerClassName="bg-background/85 hover:bg-background backdrop-blur-sm"
          />
        </div>
        {outOfStock && (
          <div className="absolute bottom-2 left-2">
            <Badge variant="danger" className="bg-background/85 backdrop-blur-sm">
              Out of stock
            </Badge>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col p-3">
        <div className="flex items-center gap-1.5">
          <p className="font-display truncate text-[15px] font-semibold">{p.flavor}</p>
          {!p.active && (
            <Badge variant="muted" className="shrink-0">
              Inactive
            </Badge>
          )}
        </div>
        <p className="text-muted-foreground text-[11.5px]">{p.packSize}</p>

        <div className="mt-2 flex items-baseline justify-between">
          <p className="num text-primary text-xl font-semibold tracking-tight">
            {formatCentavos(p.priceCentavos)}
          </p>
          <p className="num text-muted-foreground text-[11px]">{margin}% margin</p>
        </div>

        <div className="mt-2 flex items-center justify-between border-t pt-2 text-[12.5px]">
          <span className="text-muted-foreground">Stock</span>
          <span
            className={cn(
              'num font-semibold',
              p.stockQty <= 0 ? 'text-muted-foreground' : p.stockQty < 20 && 'text-warning-foreground'
            )}
          >
            {p.stockQty} <span className="text-muted-foreground font-normal">pcs</span>
          </span>
        </div>
      </div>
    </div>
  )
}
