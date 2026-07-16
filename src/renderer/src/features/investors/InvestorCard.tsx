import {
  ArrowUpDown,
  Banknote,
  HandCoins,
  LogOut,
  MoreHorizontal,
  Pencil,
  ReceiptText
} from 'lucide-react'
import type { InvestorDto } from '@shared/domain'
import { formatBps, formatCentavos } from '@/lib/format'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { PhotoCard } from '@/components/shared/PhotoCard'

export interface InvestorActions {
  onHistory: (i: InvestorDto) => void
  onEdit: (i: InvestorDto) => void
  onAddCapital: (i: InvestorDto) => void
  onChangeTier: (i: InvestorDto) => void
  onBuyback: (i: InvestorDto) => void
  onExit: (i: InvestorDto) => void
}

/** The ⋯ menu shared by the investors table row and the card. */
export function InvestorActionsMenu({
  investor,
  actions,
  triggerClassName
}: {
  investor: InvestorDto
  actions: InvestorActions
  triggerClassName?: string
}): React.JSX.Element {
  const i = investor
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className={triggerClassName}
          aria-label={`Actions for ${i.name}`}
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem onClick={() => actions.onHistory(i)}>
          <ReceiptText className="size-4" /> View history
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => actions.onEdit(i)}>
          <Pencil className="size-4" /> Edit
        </DropdownMenuItem>
        {i.status === 'active' && (
          <>
            <DropdownMenuItem onClick={() => actions.onAddCapital(i)}>
              <Banknote className="size-4" /> Add capital
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => actions.onChangeTier(i)}>
              <ArrowUpDown className="size-4" /> Change tier
            </DropdownMenuItem>
          </>
        )}
        <DropdownMenuItem onClick={() => actions.onBuyback(i)}>
          <HandCoins className="size-4" /> Buyback helper
        </DropdownMenuItem>
        {i.status === 'active' && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => actions.onExit(i)}>
              <LogOut className="size-4" /> Mark exited
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function statusLabel(status: InvestorDto['status']): string {
  return status === 'active' ? 'Active' : status === 'bought_back' ? 'Bought back' : 'Exited'
}

export function InvestorCard({
  investor,
  actions
}: {
  investor: InvestorDto
  actions: InvestorActions
}): React.JSX.Element {
  const i = investor
  return (
    <PhotoCard
      imageFile={i.imageFile}
      imageVersion={i.updatedAt}
      initial={i.name.trim().charAt(0).toUpperCase() || '?'}
      dimmed={i.status !== 'active'}
      overlayBadge={
        <Badge
          variant={i.status === 'active' ? 'success' : 'muted'}
          className="bg-background/85 backdrop-blur-sm"
        >
          {statusLabel(i.status)}
        </Badge>
      }
      menu={
        <InvestorActionsMenu
          investor={i}
          actions={actions}
          triggerClassName="bg-background/85 hover:bg-background backdrop-blur-sm"
        />
      }
      title={i.name}
      headBadge={
        <Badge variant="brand" className="shrink-0">
          {i.tierName}
        </Badge>
      }
      subtitle={i.contact}
      stats={[
        { label: 'Equity', value: formatBps(i.equityBps), tone: 'primary' },
        { label: 'Invested', value: formatCentavos(i.totalInvestedCentavos) },
        { label: 'Received', value: formatCentavos(i.distributedCentavos) }
      ]}
    />
  )
}
