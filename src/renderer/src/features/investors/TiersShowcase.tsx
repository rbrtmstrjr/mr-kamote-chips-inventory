import { Award, Check, Crown, Gem, Sprout, Star, type LucideIcon } from 'lucide-react'
import type { TierDto } from '@shared/domain'
import { formatBps, formatCentavosWhole } from '@/lib/format'
import { cn } from '@/lib/utils'

/** Ascending prestige emblem per tier. */
const TIER_ICON: Record<number, LucideIcon> = {
  1: Sprout,
  2: Star,
  3: Award,
  4: Gem,
  5: Crown
}

/** Top tier's equity — used to size each tier's fill bar so they visibly climb. */
const MAX_EQUITY_BPS = 3000

function perksList(perks: string | null): string[] {
  if (!perks) return []
  return perks
    .split(/[,+]/)
    .map((p) => p.trim())
    .filter(Boolean)
}

export function TiersShowcase({ tiers }: { tiers: TierDto[] }): React.JSX.Element {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
      {tiers.map((tier) => (
        <TierCard key={tier.id} tier={tier} />
      ))}
    </div>
  )
}

function TierCard({ tier }: { tier: TierDto }): React.JSX.Element {
  const Icon = TIER_ICON[tier.tierNo] ?? Sprout
  const flagship = tier.tierNo === 5
  const fill = Math.min(100, Math.round((tier.equityBps / MAX_EQUITY_BPS) * 100))
  const perks = perksList(tier.perks)

  return (
    <div
      className={cn(
        'relative flex flex-col overflow-hidden rounded-2xl border shadow-sm transition-shadow hover:shadow-md',
        flagship ? 'border-transparent' : 'bg-card'
      )}
      style={
        flagship
          ? {
              background: 'linear-gradient(165deg, var(--geebung-300), var(--geebung-500))',
              color: 'var(--geebung-950)',
              boxShadow: '0 12px 28px -10px color-mix(in oklch, var(--geebung-700) 55%, transparent)'
            }
          : undefined
      }
    >
      {/* gold cap: gradient bar (standard) or a Flagship ribbon (top tier) */}
      {flagship ? (
        <div
          className="absolute top-3.5 right-3.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold tracking-widest uppercase"
          style={{ background: 'var(--geebung-950)', color: 'var(--geebung-200)' }}
        >
          Flagship
        </div>
      ) : (
        <div
          className="h-1.5 w-full shrink-0"
          style={{ background: 'linear-gradient(90deg, var(--geebung-400), var(--geebung-600))' }}
        />
      )}

      <div className="flex flex-1 flex-col p-5">
        {/* emblem + tier number */}
        <div className="flex items-center justify-between">
          <div
            className={cn(
              'flex size-11 items-center justify-center rounded-xl',
              flagship ? '' : 'bg-primary/10 text-primary'
            )}
            style={
              flagship
                ? {
                    background: 'color-mix(in oklch, var(--geebung-950) 12%, transparent)',
                    color: 'var(--geebung-950)'
                  }
                : undefined
            }
          >
            <Icon className="size-6" strokeWidth={1.8} />
          </div>
          <span
            className={cn(
              'text-[11px] font-semibold tracking-widest uppercase',
              !flagship && 'text-muted-foreground'
            )}
            style={flagship ? { opacity: 0.75 } : undefined}
          >
            Tier {tier.tierNo}
          </span>
        </div>

        {/* name + minimum */}
        <h3 className="font-display mt-4 text-xl font-semibold tracking-tight">{tier.name}</h3>
        <p
          className={cn('num mt-0.5 text-[15px] font-medium', !flagship && 'text-muted-foreground')}
          style={flagship ? { opacity: 0.8 } : undefined}
        >
          {formatCentavosWhole(tier.minInvestmentCentavos)}
          {flagship ? '+' : ''}
        </p>

        {/* equity hero + climb bar */}
        <div className="mt-4">
          <p
            className={cn(
              'num font-display text-4xl leading-none font-semibold tracking-tight',
              !flagship && 'text-primary'
            )}
          >
            {formatBps(tier.equityBps)}
          </p>
          <p
            className={cn('mt-1 text-[12px]', !flagship && 'text-muted-foreground')}
            style={flagship ? { opacity: 0.8 } : undefined}
          >
            of net profit
          </p>
          <div
            className={cn('mt-2 h-1.5 overflow-hidden rounded-full', !flagship && 'bg-muted')}
            style={
              flagship
                ? { background: 'color-mix(in oklch, var(--geebung-950) 18%, transparent)' }
                : undefined
            }
          >
            <div
              className="h-full rounded-full"
              style={{ width: `${fill}%`, background: flagship ? 'var(--geebung-950)' : 'var(--primary)' }}
            />
          </div>
        </div>

        {/* term */}
        <p
          className={cn('mt-4 text-[12.5px] font-medium', !flagship && 'text-foreground/80')}
          style={flagship ? { opacity: 0.9 } : undefined}
        >
          {tier.termMonths ? `${tier.termMonths / 12}-year term` : 'Custom term'}
          {tier.tierNo === 3 && ' + renewal'}
        </p>

        {/* perks checklist */}
        {perks.length > 0 && (
          <ul
            className={cn('mt-3 space-y-1.5 border-t pt-3 text-[12px]', !flagship && 'border-border')}
            style={
              flagship
                ? { borderColor: 'color-mix(in oklch, var(--geebung-950) 22%, transparent)' }
                : undefined
            }
          >
            {perks.map((perk, i) => (
              <li key={i} className="flex items-start gap-1.5">
                <Check
                  className={cn('mt-0.5 size-3.5 shrink-0', !flagship && 'text-primary')}
                  strokeWidth={2.5}
                />
                <span
                  className={cn(!flagship && 'text-muted-foreground')}
                  style={flagship ? { opacity: 0.85 } : undefined}
                >
                  {perk}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
