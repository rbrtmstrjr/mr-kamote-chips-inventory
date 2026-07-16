import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Cloud, CloudOff, CloudUpload, RefreshCw, TriangleAlert } from 'lucide-react'
import type { SyncStatus } from '@shared/ipc'
import { ipc } from '@/lib/ipc'
import { cn } from '@/lib/utils'
import { formatDateTime } from '@/lib/format'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useSyncModal } from '@/stores/sync'

const POLL_MS = 20_000

export function SyncStatusBadge(): React.JSX.Element {
  const [status, setStatus] = useState<SyncStatus | null>(null)
  const navigate = useNavigate()
  const phase = useSyncModal((s) => s.phase)
  const runSync = useSyncModal((s) => s.run)
  const busy = phase === 'running'

  const load = useCallback((): void => {
    ipc<SyncStatus>('sync:status')
      .then(setStatus)
      .catch(() => setStatus(null))
  }, [])

  useEffect(() => {
    load()
    const t = setInterval(load, POLL_MS)
    window.addEventListener('focus', load)
    return () => {
      clearInterval(t)
      window.removeEventListener('focus', load)
    }
  }, [load])

  // refresh the badge as soon as a sync finishes
  useEffect(() => {
    if (phase === 'done' || phase === 'error') load()
  }, [phase, load])

  const view = describe(status)
  const configured = status?.cloudConfigured ?? false

  // Configured → open the sync modal. Not set up → jump to Settings to enable it.
  function onClick(): void {
    if (busy) return
    if (configured) void runSync()
    else navigate('/settings')
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={onClick}
          disabled={busy}
          className={cn(
            'flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-medium select-none',
            view.className
          )}
          aria-label="Sync status"
        >
          <view.icon className={cn('size-3.5', (view.spin || busy) && 'animate-spin')} />
          <span>{busy ? 'Syncing…' : view.label}</span>
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="end">
        <p>{view.detail}</p>
        {status?.lastSyncedAt && (
          <p className="text-muted-foreground">Last sync: {formatDateTime(status.lastSyncedAt)}</p>
        )}
        <p className="text-muted-foreground">
          {configured ? 'Click to sync now.' : 'Click to set up cloud sync.'}
        </p>
      </TooltipContent>
    </Tooltip>
  )
}

interface StatusView {
  label: string
  detail: string
  icon: typeof Cloud
  className: string
  spin?: boolean
}

function describe(status: SyncStatus | null): StatusView {
  if (!status) {
    return {
      label: 'Checking…',
      detail: 'Checking sync status',
      icon: RefreshCw,
      className: 'border-border text-muted-foreground',
      spin: true
    }
  }
  switch (status.state) {
    case 'synced':
      return {
        label: 'Synced',
        detail: 'All local changes are mirrored to the cloud.',
        icon: Cloud,
        className: 'border-success/40 bg-success/10 text-success'
      }
    case 'pending':
      return {
        label: `${status.pendingCount} pending`,
        detail: `${status.pendingCount} change(s) waiting to upload. They are safe locally.`,
        icon: CloudUpload,
        className: 'border-warning/50 bg-warning/15 text-warning-foreground'
      }
    case 'syncing':
      return {
        label: 'Syncing…',
        detail: 'Uploading local changes to Supabase.',
        icon: RefreshCw,
        className: 'border-info/40 bg-info/10 text-info',
        spin: true
      }
    case 'error':
      return {
        label: 'Sync issue',
        detail: status.message ?? 'Last sync attempt failed. Data is safe locally.',
        icon: TriangleAlert,
        className: 'border-destructive/40 bg-destructive/10 text-destructive'
      }
    case 'offline':
    default:
      return {
        label: status.cloudConfigured ? 'Offline' : 'Sync data',
        detail: status.cloudConfigured
          ? 'No internet connection. Everything keeps working; changes will sync later.'
          : `Cloud sync is not set up yet — ${status.pendingCount} change(s) stored safely on this PC. Set it up to back them up.`,
        icon: CloudOff,
        className: 'border-border bg-muted text-muted-foreground'
      }
  }
}
