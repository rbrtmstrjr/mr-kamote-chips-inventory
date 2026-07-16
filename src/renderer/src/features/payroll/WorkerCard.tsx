import { HandCoins, MoreHorizontal, Pencil, ReceiptText, Trash2 } from 'lucide-react'
import type { WorkerDto } from '@shared/domain'
import { formatCentavos } from '@/lib/format'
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

export interface WorkerActions {
  onHistory: (w: WorkerDto) => void
  onEdit: (w: WorkerDto) => void
  onRecordPayroll: (w: WorkerDto) => void
  onDelete: (w: WorkerDto) => void
}

/** The ⋯ menu shared by the workers table row and the card. */
export function WorkerActionsMenu({
  worker,
  actions,
  triggerClassName
}: {
  worker: WorkerDto
  actions: WorkerActions
  triggerClassName?: string
}): React.JSX.Element {
  const w = worker
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className={triggerClassName}
          aria-label={`Actions for ${w.name}`}
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem onClick={() => actions.onHistory(w)}>
          <ReceiptText className="size-4" /> View history
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => actions.onEdit(w)}>
          <Pencil className="size-4" /> Edit
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => actions.onRecordPayroll(w)}>
          <HandCoins className="size-4" /> Record payroll
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => actions.onDelete(w)}>
          <Trash2 className="size-4" /> Remove
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function WorkerCard({
  worker,
  actions
}: {
  worker: WorkerDto
  actions: WorkerActions
}): React.JSX.Element {
  const w = worker
  const rate =
    w.rateCentavos > 0
      ? `${formatCentavos(w.rateCentavos)}${w.rateType === 'monthly' ? '/mo' : '/day'}`
      : '—'

  return (
    <PhotoCard
      imageFile={w.imageFile}
      imageVersion={w.updatedAt}
      initial={w.name.trim().charAt(0).toUpperCase() || '?'}
      dimmed={!w.active}
      overlayBadge={
        <Badge
          variant={w.employmentType === 'fulltime' ? 'info' : 'muted'}
          className="bg-background/85 backdrop-blur-sm"
        >
          {w.employmentType === 'fulltime' ? 'Full-time' : 'Part-time'}
        </Badge>
      }
      menu={
        <WorkerActionsMenu
          worker={w}
          actions={actions}
          triggerClassName="bg-background/85 hover:bg-background backdrop-blur-sm"
        />
      }
      title={w.name}
      headBadge={
        !w.active ? (
          <Badge variant="muted" className="shrink-0">
            Inactive
          </Badge>
        ) : undefined
      }
      subtitle={w.role}
      stats={[
        { label: 'Rate', value: rate },
        { label: 'Paid to date', value: formatCentavos(w.totalPaidCentavos) }
      ]}
    />
  )
}
