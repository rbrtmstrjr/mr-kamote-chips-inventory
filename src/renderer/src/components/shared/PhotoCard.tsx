import { cn } from '@/lib/utils'
import { useStoredImage } from './useStoredImage'

export interface PhotoCardStat {
  label: string
  value: string
  /** highlight the value in the brand color (e.g. equity %) */
  tone?: 'primary'
}

/**
 * Reusable entity card: a square photo (with a placeholder initial), an
 * overlaid status badge + actions menu, a title with an optional head badge and
 * subtitle, and a stacked label→value stat list. Shared by investors, workers,
 * and any other "person/thing with a photo + a few figures" card.
 */
export function PhotoCard({
  imageFile,
  imageVersion,
  initial,
  dimmed = false,
  overlayBadge,
  menu,
  title,
  headBadge,
  subtitle,
  stats
}: {
  imageFile: string | null
  imageVersion?: string
  initial: string
  dimmed?: boolean
  overlayBadge?: React.ReactNode
  menu?: React.ReactNode
  title: string
  headBadge?: React.ReactNode
  subtitle?: string | null
  stats: PhotoCardStat[]
}): React.JSX.Element {
  const img = useStoredImage(imageFile, imageVersion)

  return (
    <div
      className={cn(
        'flex flex-col overflow-hidden rounded-xl border shadow-xs transition-shadow hover:shadow-md',
        dimmed ? 'bg-muted/40' : 'bg-card'
      )}
    >
      <div className="bg-secondary relative aspect-square overflow-hidden">
        {img ? (
          <img
            src={img}
            alt={title}
            className={cn('size-full object-cover', dimmed && 'opacity-80 grayscale')}
          />
        ) : (
          <div className="text-muted-foreground/70 flex size-full items-center justify-center">
            <span className="font-display text-6xl font-semibold">{initial}</span>
          </div>
        )}
        {overlayBadge && <div className="absolute top-2 left-2">{overlayBadge}</div>}
        {menu && <div className="absolute top-2 right-2">{menu}</div>}
      </div>

      <div className="flex flex-1 flex-col p-3">
        <p className="font-display truncate text-[15px] font-semibold">{title}</p>
        {(headBadge || subtitle) && (
          <div className="mt-1 flex min-w-0 items-center gap-1.5">
            {headBadge}
            {subtitle && (
              <span className="text-muted-foreground truncate text-[11.5px]">{subtitle}</span>
            )}
          </div>
        )}
        <div className="mt-2.5 space-y-1.5 border-t pt-2.5 text-[12.5px]">
          {stats.map((s) => (
            <div key={s.label} className="flex items-baseline justify-between gap-2">
              <span className="text-muted-foreground">{s.label}</span>
              <span className={cn('num font-semibold', s.tone === 'primary' && 'text-primary')}>
                {s.value}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
