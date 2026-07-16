import { CheckCircle2, RefreshCw, TriangleAlert } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Progress } from '@/components/ui/progress'
import { useSyncModal } from '@/stores/sync'

/**
 * The one sync-progress modal, mounted once in the shell. It's driven by the
 * useSyncModal store so either the top-bar badge or Settings can open it.
 * While a sync runs it's fully locked (no X, no Esc, no click-outside) so the
 * push/pull can't be interrupted mid-flight and leave the mirror inconsistent.
 */
export function SyncDialog(): React.JSX.Element {
  const { open, phase, progress, result, message, close, run } = useSyncModal()
  const running = phase === 'running'
  const pct =
    phase === 'done' ? 100 : Math.round((progress.done / Math.max(1, progress.total)) * 100)

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent
        showCloseButton={!running}
        onEscapeKeyDown={(e) => running && e.preventDefault()}
        onPointerDownOutside={(e) => running && e.preventDefault()}
        onInteractOutside={(e) => running && e.preventDefault()}
        className="sm:max-w-sm"
      >
        <DialogHeader className="items-center text-center">
          <div
            className={cn(
              'mb-1 flex size-14 items-center justify-center rounded-2xl',
              phase === 'done' && 'bg-success/15 text-success',
              phase === 'error' && 'bg-destructive/15 text-destructive',
              (running || phase === 'idle') && 'bg-info/15 text-info'
            )}
          >
            {phase === 'done' ? (
              <CheckCircle2 className="size-7" />
            ) : phase === 'error' ? (
              <TriangleAlert className="size-7" />
            ) : (
              <RefreshCw className={cn('size-7', running && 'animate-spin')} />
            )}
          </div>
          <DialogTitle>
            {running ? 'Syncing your data…' : phase === 'done' ? 'Sync complete' : 'Sync stopped'}
          </DialogTitle>
          <DialogDescription>
            {running
              ? 'Backing up to Supabase — this may take a moment.'
              : phase === 'done'
                ? `${result?.pushed ?? 0} uploaded · ${result?.pulled ?? 0} updated`
                : (message ?? 'Something interrupted the sync.')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Progress value={pct} />
          <div className="flex items-center justify-between text-[12px]">
            <span className="text-muted-foreground truncate">
              {running ? progress.label : phase === 'done' ? 'All changes mirrored' : 'Stopped'}
            </span>
            <span className="num text-muted-foreground">{pct}%</span>
          </div>
        </div>

        {running ? (
          <p className="border-warning/40 bg-warning/10 text-warning-foreground rounded-md border px-3 py-2 text-center text-[11.5px]">
            Please keep this open — interrupting a sync can corrupt your data.
          </p>
        ) : (
          <div className="flex justify-end gap-2">
            {phase === 'error' && (
              <Button variant="outline" onClick={() => void run()}>
                <RefreshCw className="size-4" /> Try again
              </Button>
            )}
            <Button onClick={close}>Close</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
