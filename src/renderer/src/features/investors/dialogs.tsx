/** Investor dialogs: create, top-up, buyback helper, distribution preview & run detail. */
import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import { Banknote, CheckCircle2, HandCoins, PiggyBank, Receipt, TriangleAlert } from 'lucide-react'
import { format, subMonths } from 'date-fns'
import type {
  DistributionPreview,
  DistributionRunDto,
  InvestmentInput,
  InvestorDto,
  InvestorInput,
  InvestorLedgerEntry,
  InvestorPatch,
  InvestorSummary,
  TierDto
} from '@shared/domain'
import { ipc } from '@/lib/ipc'
import {
  formatBps,
  formatCentavos,
  formatCentavosWhole,
  formatDate,
  pesosToCentavos,
  todayInput
} from '@/lib/format'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { DatePicker } from '@/components/shared/DatePicker'
import { StatTile } from '@/components/shared/StatTile'
import { EmptyState } from '@/components/shared/EmptyState'
import { ImagePicker, useImagePicker } from '@/components/shared/ImagePicker'

// ---------------------------------------------------------------- new investor

const investorSchema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  contact: z.string().trim().optional(),
  tierId: z.string().min(1, 'Pick a tier'),
  customEquityPct: z.coerce.number().min(0).max(100).optional(),
  joinDate: z.string().min(1, 'Required'),
  investmentPesos: z.coerce.number().gt(0, 'More than zero'),
  notes: z.string().trim().optional()
})

type InvestorFormValues = z.infer<typeof investorSchema>

export function InvestorFormDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  tiers: TierDto[]
  summary: InvestorSummary | null
  onSaved: () => void
}): React.JSX.Element {
  const { open, onOpenChange, tiers, summary, onSaved } = props
  const img = useImagePicker(null, open)
  const form = useForm<InvestorFormValues>({
    resolver: zodResolver(investorSchema),
    defaultValues: {
      name: '',
      contact: '',
      tierId: '',
      customEquityPct: undefined,
      joinDate: todayInput(),
      investmentPesos: 0,
      notes: ''
    }
  })

  useEffect(() => {
    if (open) {
      form.reset({
        name: '',
        contact: '',
        tierId: '',
        customEquityPct: undefined,
        joinDate: todayInput(),
        investmentPesos: 0,
        notes: ''
      })
    }
  }, [open])

  const tierId = form.watch('tierId')
  const customEquityPct = form.watch('customEquityPct')
  const tier = tiers.find((t) => t.id === tierId)
  const isCustom = tier?.termMonths === null

  const effectiveEquityBps = !tier
    ? 0
    : isCustom && customEquityPct !== undefined && !Number.isNaN(customEquityPct) && customEquityPct > 0
      ? Math.round(customEquityPct * 100)
      : tier.equityBps

  const projected = summary ? summary.meter.totalBps + effectiveEquityBps : 0
  const over = projected > 10000
  const near = summary ? projected >= summary.meter.warnBps && !over : false

  async function onSubmit(values: InvestorFormValues): Promise<void> {
    const input: InvestorInput = {
      name: values.name,
      contact: values.contact || undefined,
      tierId: values.tierId,
      equityBps:
        isCustom && values.customEquityPct !== undefined
          ? Math.round(values.customEquityPct * 100)
          : undefined,
      joinDate: values.joinDate,
      initialInvestmentCentavos: pesosToCentavos(values.investmentPesos),
      notes: values.notes || undefined,
      imageSourcePath: img.sourcePath
    }
    try {
      await ipc<{ id: string }, InvestorInput>('investors:create', input)
      toast.success(`Welcome aboard, ${values.name}!`, {
        description: tier ? `${tier.name} · ${formatBps(input.equityBps ?? tier.equityBps)} of net profit` : undefined
      })
      onOpenChange(false)
      onSaved()
    } catch (err) {
      toast.error('Could not add investor', {
        description: err instanceof Error ? err.message : 'Please try again.'
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New investor</DialogTitle>
          <DialogDescription>
            Tier sets the equity share and term. The guardrail keeps total allocation ≤ 100%.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <ImagePicker
              preview={img.preview}
              onChoose={img.choose}
              onClear={img.clear}
              rounded="full"
              hint="A face helps you recognize your investor fast."
            />
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Name</FormLabel>
                    <FormControl>
                      <Input placeholder="Full name" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="contact"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Contact <span className="text-muted-foreground font-normal">(optional)</span>
                    </FormLabel>
                    <FormControl>
                      <Input placeholder="0917 …" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <FormField
              control={form.control}
              name="tierId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Tier</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Kamotito → Kamote King" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {tiers.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.tierNo}. {t.name} — {formatCentavosWhole(t.minInvestmentCentavos)}
                          {t.tierNo === 5 ? '+' : ''} · {formatBps(t.equityBps)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {tier && (
                    <FormDescription>
                      {tier.termMonths
                        ? `${formatBps(tier.equityBps)} of net profit · ${tier.termMonths / 12}-year term`
                        : 'Custom term — negotiate equity below'}
                    </FormDescription>
                  )}
                  <FormMessage />
                </FormItem>
              )}
            />
            {isCustom && (
              <FormField
                control={form.control}
                name="customEquityPct"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Custom equity (%)</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        placeholder={String((tier?.equityBps ?? 3000) / 100)}
                        {...field}
                        value={field.value ?? ''}
                      />
                    </FormControl>
                    <FormDescription>Defaults to the tier's {formatBps(tier?.equityBps ?? 3000)}</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="investmentPesos"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Initial investment (₱)</FormLabel>
                    <FormControl>
                      <Input type="number" min="0" step="1000" inputMode="decimal" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="joinDate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Join date</FormLabel>
                    <FormControl>
                      <DatePicker value={field.value} onChange={field.onChange} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {tier && summary && (
              <div
                className={cn(
                  'rounded-lg border px-3 py-2 text-[12.5px]',
                  over
                    ? 'border-destructive/50 bg-destructive/10 text-destructive'
                    : near
                      ? 'border-warning/50 bg-warning/10 text-warning-foreground'
                      : 'border-success/40 bg-success/10 text-success'
                )}
              >
                <p className="flex items-center gap-1.5 font-semibold">
                  {over ? (
                    <>
                      <TriangleAlert className="size-3.5" /> Over-allocated
                    </>
                  ) : near ? (
                    <>
                      <TriangleAlert className="size-3.5" /> Approaching the ceiling
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="size-3.5" /> Fits the allocation
                    </>
                  )}
                </p>
                <p className="mt-0.5">
                  Total after this: {(projected / 100).toFixed(1)}% of 100% (incl. Mangyan{' '}
                  {formatBps(summary.meter.mangyanBps)} + Reserve {formatBps(summary.meter.reserveBps)})
                </p>
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={form.formState.isSubmitting || over}>
                Add investor
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}

// ---------------------------------------------------------------- edit investor

const editSchema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  contact: z.string().trim().optional(),
  notes: z.string().trim().optional()
})

export function InvestorEditDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  investor: InvestorDto | null
  onSaved: () => void
}): React.JSX.Element {
  const { open, onOpenChange, investor, onSaved } = props
  const img = useImagePicker(investor?.imageFile, open)
  const form = useForm<z.infer<typeof editSchema>>({
    resolver: zodResolver(editSchema),
    defaultValues: { name: '', contact: '', notes: '' }
  })

  useEffect(() => {
    if (open && investor) {
      form.reset({
        name: investor.name,
        contact: investor.contact ?? '',
        notes: investor.notes ?? ''
      })
    }
  }, [open, investor])

  async function onSubmit(values: z.infer<typeof editSchema>): Promise<void> {
    if (!investor) return
    const patch: InvestorPatch = {
      name: values.name,
      contact: values.contact || undefined,
      notes: values.notes || undefined,
      imageSourcePath: img.sourcePath,
      removeImage: img.removeImage || undefined
    }
    try {
      await ipc<void, { id: string; patch: InvestorPatch }>('investors:update', {
        id: investor.id,
        patch
      })
      toast.success(`Updated ${values.name}`)
      onOpenChange(false)
      onSaved()
    } catch (err) {
      toast.error('Could not update investor', {
        description: err instanceof Error ? err.message : 'Please try again.'
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit investor</DialogTitle>
          <DialogDescription>
            Update name, contact, photo, and notes. Tier, equity, and capital are changed from their
            own actions.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <ImagePicker
              preview={img.preview}
              onChoose={img.choose}
              onClear={img.clear}
              rounded="full"
            />
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Name</FormLabel>
                    <FormControl>
                      <Input {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="contact"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Contact <span className="text-muted-foreground font-normal">(optional)</span>
                    </FormLabel>
                    <FormControl>
                      <Input {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <FormField
              control={form.control}
              name="notes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    Notes <span className="text-muted-foreground font-normal">(optional)</span>
                  </FormLabel>
                  <FormControl>
                    <Textarea rows={2} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                Save changes
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}

// ---------------------------------------------------------------- top-up

const topUpSchema = z.object({
  amountPesos: z.coerce.number().gt(0, 'More than zero'),
  date: z.string().min(1, 'Required'),
  notes: z.string().trim().optional()
})

export function InvestmentDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  investor: InvestorDto | null
  onSaved: () => void
}): React.JSX.Element {
  const { open, onOpenChange, investor, onSaved } = props
  const form = useForm<z.infer<typeof topUpSchema>>({
    resolver: zodResolver(topUpSchema),
    defaultValues: { amountPesos: 0, date: todayInput(), notes: '' }
  })

  useEffect(() => {
    if (open) form.reset({ amountPesos: 0, date: todayInput(), notes: '' })
  }, [open])

  async function onSubmit(values: z.infer<typeof topUpSchema>): Promise<void> {
    if (!investor) return
    const input: InvestmentInput = {
      investorId: investor.id,
      amountCentavos: pesosToCentavos(values.amountPesos),
      investDate: values.date,
      notes: values.notes || undefined
    }
    try {
      await ipc<{ id: string }, InvestmentInput>('investments:add', input)
      toast.success(`Top-up recorded for ${investor.name}`, {
        description: formatCentavos(input.amountCentavos)
      })
      onOpenChange(false)
      onSaved()
    } catch (err) {
      toast.error('Could not record investment', {
        description: err instanceof Error ? err.message : 'Please try again.'
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Add capital — {investor?.name}</DialogTitle>
          <DialogDescription>
            Dilution top-up: more capital, same equity share (per tier rules).
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="amountPesos"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Amount (₱)</FormLabel>
                    <FormControl>
                      <Input type="number" min="0" step="1000" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="date"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Date</FormLabel>
                    <FormControl>
                      <DatePicker value={field.value} onChange={field.onChange} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <FormField
              control={form.control}
              name="notes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    Notes <span className="text-muted-foreground font-normal">(optional)</span>
                  </FormLabel>
                  <FormControl>
                    <Input placeholder="e.g. expansion round" {...field} />
                  </FormControl>
                </FormItem>
              )}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                Record top-up
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}

// ---------------------------------------------------------------- investor history

export function InvestorHistoryDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  investor: InvestorDto | null
}): React.JSX.Element {
  const { open, onOpenChange, investor } = props
  const [entries, setEntries] = useState<InvestorLedgerEntry[] | null>(null)

  useEffect(() => {
    if (!open || !investor) return
    setEntries(null)
    let alive = true
    ipc<InvestorLedgerEntry[], { investorId: string }>('investors:ledger', {
      investorId: investor.id
    }).then((rows) => {
      if (alive) setEntries(rows)
    })
    return () => {
      alive = false
    }
  }, [open, investor])

  if (!investor) return <></>

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{investor.name} — history</DialogTitle>
          <DialogDescription>
            {investor.tierName} · {formatBps(investor.equityBps)} of net profit — capital and income
            movements.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-3 gap-2">
          <StatTile
            icon={PiggyBank}
            label="Total invested"
            value={formatCentavos(investor.totalInvestedCentavos)}
          />
          <StatTile
            icon={Banknote}
            label="Total earned"
            value={formatCentavos(investor.distributedCentavos)}
          />
          <StatTile
            icon={HandCoins}
            label="Unpaid income"
            value={formatCentavos(investor.unpaidDistributionsCentavos)}
            tone={investor.unpaidDistributionsCentavos > 0 ? 'warning' : undefined}
          />
        </div>

        {!entries ? (
          <div className="space-y-2">
            <Skeleton className="h-14 rounded-lg" />
            <Skeleton className="h-14 rounded-lg" />
            <Skeleton className="h-14 rounded-lg" />
          </div>
        ) : entries.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title="No movements yet"
            hint="Capital top-ups and monthly profit shares will show up here."
            className="border-0 bg-transparent py-8"
          />
        ) : (
          <div className="space-y-2">
            <div className="max-h-[46vh] space-y-2 overflow-y-auto pr-1">
              {entries.map((e) => (
                <div
                  key={e.id}
                  className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={e.kind === 'capital' ? 'info' : 'brand'}>
                        {e.kind === 'capital' ? 'Capital' : 'Income'}
                      </Badge>
                      <span className="text-sm font-medium">{e.label}</span>
                    </div>
                    <span className="text-muted-foreground text-xs">{formatDate(e.date)}</span>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="num font-semibold">{formatCentavos(e.amountCentavos)}</p>
                    {e.kind === 'income' && (
                      <Badge variant={e.paid ? 'success' : 'warning'} className="mt-0.5">
                        {e.paid ? 'Paid' : 'Unpaid'}
                      </Badge>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <p className="text-muted-foreground border-t pt-2 text-center text-xs">
              {entries.length} movement{entries.length === 1 ? '' : 's'}
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

// ---------------------------------------------------------------- change tier

export function ChangeTierDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  investor: InvestorDto | null
  tiers: TierDto[]
  onSaved: () => void
}): React.JSX.Element {
  const { open, onOpenChange, investor, tiers, onSaved } = props
  const [tierId, setTierId] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open && investor) setTierId(investor.tierId)
  }, [open, investor])

  if (!investor) return <></>

  const newTier = tiers.find((t) => t.id === tierId)
  const changed = !!newTier && tierId !== investor.tierId
  const belowMin = !!newTier && investor.totalInvestedCentavos < newTier.minInvestmentCentavos
  const direction =
    newTier && newTier.equityBps > investor.equityBps
      ? 'increases'
      : newTier && newTier.equityBps < investor.equityBps
        ? 'decreases'
        : 'stays the same'

  async function onSubmit(): Promise<void> {
    if (!investor || !newTier) return
    setSaving(true)
    try {
      await ipc<void, { id: string; tierId: string }>('investors:change-tier', {
        id: investor.id,
        tierId
      })
      toast.success(`${investor.name} moved to ${newTier.name}`, {
        description: `Now ${formatBps(newTier.equityBps)} of net profit.`
      })
      onOpenChange(false)
      onSaved()
    } catch (err) {
      toast.error('Could not change tier', {
        description: err instanceof Error ? err.message : 'Please try again.'
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Change tier — {investor.name}</DialogTitle>
          <DialogDescription>
            Moving tiers is what changes an investor&apos;s equity share of net profit. Their
            invested capital and payout history stay the same.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="bg-secondary/60 flex items-center justify-between rounded-lg px-3 py-2.5 text-sm">
            <span className="text-muted-foreground">Current tier</span>
            <span className="font-medium">
              {investor.tierName} · {formatBps(investor.equityBps)}
            </span>
          </div>

          <div className="space-y-1.5">
            <p className="text-sm font-medium">New tier</p>
            <Select value={tierId} onValueChange={setTierId}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Choose a tier" />
              </SelectTrigger>
              <SelectContent>
                {tiers.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.tierNo}. {t.name} — {formatCentavosWhole(t.minInvestmentCentavos)}
                    {t.tierNo === 5 ? '+' : ''} · {formatBps(t.equityBps)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {changed && (
            <div className="rounded-lg border px-3 py-2.5 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">New equity share</span>
                <span className="num font-semibold">{formatBps(newTier.equityBps)}</span>
              </div>
              <p className="text-muted-foreground mt-1 text-[12px]">
                Their monthly profit share {direction} from {formatBps(investor.equityBps)}.
              </p>
            </div>
          )}

          {belowMin && newTier && (
            <div className="border-warning/50 bg-warning/10 text-warning-foreground flex items-start gap-2 rounded-lg border px-3 py-2 text-[12.5px]">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
              <span>
                {newTier.name} needs at least {formatCentavosWhole(newTier.minInvestmentCentavos)}{' '}
                invested. This investor has {formatCentavos(investor.totalInvestedCentavos)} — use
                Add capital first.
              </span>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={onSubmit} disabled={!changed || belowMin || saving}>
            Change tier
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ---------------------------------------------------------------- buyback helper

export function BuybackDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  investor: InvestorDto | null
  premiumBps: number
  onStatusChanged: () => void
}): React.JSX.Element {
  const { open, onOpenChange, investor, premiumBps, onStatusChanged } = props
  const [confirming, setConfirming] = useState(false)

  useEffect(() => {
    if (open) setConfirming(false)
  }, [open])

  if (!investor) return <></>

  const premium = investor.buybackIndicativeCentavos - investor.totalInvestedCentavos

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Buyback helper — {investor.name}</DialogTitle>
          <DialogDescription>
            Indicative value at the configured premium; final terms are up to you.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2 text-[13.5px]">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Capital invested</span>
            <span className="num font-medium">{formatCentavos(investor.totalInvestedCentavos)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Premium ({formatBps(premiumBps)})</span>
            <span className="num font-medium">{formatCentavos(premium)}</span>
          </div>
          <Separator />
          <div className="flex items-baseline justify-between">
            <span className="font-semibold">Indicative buyback</span>
            <span className="num font-display text-xl font-semibold">
              {formatCentavos(investor.buybackIndicativeCentavos)}
            </span>
          </div>
          <div className="text-muted-foreground flex justify-between text-[12px]">
            <span>Term ends</span>
            <span>
              {investor.termEnd ? formatDate(investor.termEnd) : 'Custom / open'}
              {investor.daysToTermEnd !== null &&
                ` · ${investor.daysToTermEnd >= 0 ? `${investor.daysToTermEnd}d left` : `${Math.abs(investor.daysToTermEnd)}d past`}`}
            </span>
          </div>
        </div>
        <DialogFooter className="mt-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          {investor.status === 'active' &&
            (confirming ? (
              <Button
                variant="destructive"
                onClick={async () => {
                  try {
                    await ipc<void, { id: string; status: string }>('investors:set-status', {
                      id: investor.id,
                      status: 'bought_back'
                    })
                    toast.success(`${investor.name} marked as bought back`, {
                      description: 'Their equity is freed up in the allocation meter.'
                    })
                    onOpenChange(false)
                    onStatusChanged()
                  } catch (err) {
                    toast.error('Could not update status', {
                      description: err instanceof Error ? err.message : undefined
                    })
                  }
                }}
              >
                Confirm buyback
              </Button>
            ) : (
              <Button variant="outline" onClick={() => setConfirming(true)}>
                <HandCoins className="size-4" /> Mark bought back…
              </Button>
            ))}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ---------------------------------------------------------------- distribution preview + run

export function DistributionPreviewDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: () => void
}): React.JSX.Element {
  const { open, onOpenChange, onCreated } = props
  const [month, setMonth] = useState(format(subMonths(new Date(), 1), 'yyyy-MM'))
  const [preview, setPreview] = useState<DistributionPreview | null>(null)
  const [creating, setCreating] = useState(false)

  const monthOptions = useMemo(() => {
    const opts: string[] = []
    for (let i = 0; i < 13; i++) opts.push(format(subMonths(new Date(), i), 'yyyy-MM'))
    return opts
  }, [])

  useEffect(() => {
    if (open) {
      setPreview(null)
      ipc<DistributionPreview, { month: string }>('distributions:preview', { month }).then(
        setPreview
      )
    }
  }, [open, month])

  async function create(): Promise<void> {
    setCreating(true)
    try {
      await ipc<{ runId: string }, { month: string }>('distributions:create', { month })
      toast.success(`Distribution drafted for ${month}`, {
        description: 'Review the lines, then finalize and mark payouts as paid.'
      })
      onOpenChange(false)
      onCreated()
    } catch (err) {
      toast.error('Could not create the distribution', {
        description: err instanceof Error ? err.message : 'Please try again.'
      })
    } finally {
      setCreating(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Run monthly distribution</DialogTitle>
          <DialogDescription>
            Off net profit: Mangyan 5% → Reserve → investors → owner keeps the rest.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Select value={month} onValueChange={setMonth}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {monthOptions.map((m) => (
                <SelectItem key={m} value={m}>
                  {format(new Date(`${m}-01T00:00:00`), 'MMMM yyyy')}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {!preview ? (
            <p className="text-muted-foreground py-6 text-center text-sm">Computing…</p>
          ) : preview.alreadyRun ? (
            <div className="border-info/40 bg-info/10 text-info rounded-lg border px-3 py-2.5 text-[13px]">
              A distribution for this month already exists — check the runs list below.
            </div>
          ) : preview.netProfitCentavos <= 0 ? (
            <div className="border-warning/50 bg-warning/10 text-warning-foreground rounded-lg border px-3 py-2.5 text-[13px]">
              <p className="font-semibold">Walang net profit sa {format(new Date(`${month}-01T00:00:00`), 'MMMM')}.</p>
              <p>
                Net was {formatCentavos(preview.netProfitCentavos)} — nothing to distribute. Check
                the P&L in Reports.
              </p>
            </div>
          ) : (
            <div className="overflow-hidden rounded-lg border">
              <div className="bg-secondary/60 flex items-baseline justify-between px-3 py-2">
                <span className="text-[12.5px] font-medium">Net profit</span>
                <span className="num font-display text-lg font-semibold">
                  {formatCentavos(preview.netProfitCentavos)}
                </span>
              </div>
              <div className="divide-y">
                {preview.lines.map((l, i) => (
                  <div key={i} className="flex items-center justify-between px-3 py-2 text-[13px]">
                    <div className="flex items-center gap-2">
                      <span className={cn(l.partyType === 'owner' && 'font-semibold')}>
                        {l.partyName}
                      </span>
                      <Badge variant="outline" className="text-muted-foreground text-[10.5px]">
                        {formatBps(l.shareBps)}
                      </Badge>
                    </div>
                    <span className="num font-medium">{formatCentavos(l.amountCentavos)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button
            onClick={() => void create()}
            disabled={
              creating || !preview || preview.alreadyRun || preview.netProfitCentavos <= 0
            }
          >
            {creating ? 'Creating…' : 'Create draft run'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function RunDetailDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  run: DistributionRunDto | null
  onChanged: () => void
}): React.JSX.Element {
  const { open, onOpenChange, run, onChanged } = props
  const [confirmingFinalize, setConfirmingFinalize] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open) setConfirmingFinalize(false)
  }, [open])

  if (!run) return <></>

  const isFinal = run.status === 'final'
  const payable = run.lines.filter((l) => l.partyType !== 'owner')
  const paidCount = payable.filter((l) => l.paid).length
  const allPaid = payable.length > 0 && paidCount === payable.length

  async function call(
    channel: string,
    payload: Record<string, unknown>,
    okMsg: string
  ): Promise<void> {
    setBusy(true)
    try {
      await ipc<void, Record<string, unknown>>(channel, payload)
      onChanged()
      if (okMsg) toast.success(okMsg)
    } catch (err) {
      toast.error('Could not update', {
        description: err instanceof Error ? err.message : undefined
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {format(new Date(`${run.month}-01T00:00:00`), 'MMMM yyyy')} distribution
          </DialogTitle>
          <DialogDescription>
            Net profit {formatCentavos(run.netProfitCentavos)} ·{' '}
            {isFinal
              ? 'Finalized — tick each payout as you hand it over.'
              : 'Draft — review the split, then finalize to lock the numbers.'}
          </DialogDescription>
        </DialogHeader>

        {isFinal && (
          <div className="bg-secondary/60 flex items-center justify-between rounded-lg px-3 py-2 text-[12.5px]">
            <span className="text-muted-foreground">
              <span className="text-foreground font-semibold">{paidCount}</span> / {payable.length}{' '}
              payouts handed over
            </span>
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={busy}
              onClick={() =>
                call(
                  'distributions:set-all-paid',
                  { runId: run.id, paid: !allPaid },
                  allPaid ? 'All payouts unmarked' : 'All payouts marked paid'
                )
              }
            >
              {allPaid ? 'Unmark all' : 'Mark all paid'}
            </Button>
          </div>
        )}

        <div className="divide-y overflow-hidden rounded-lg border">
          {run.lines.map((l) => {
            const owner = l.partyType === 'owner'
            return (
              <div key={l.id} className="flex items-center justify-between px-3 py-2.5 text-[13px]">
                <div className="flex items-center gap-2.5">
                  <Checkbox
                    checked={l.paid}
                    disabled={owner || !isFinal || busy}
                    onCheckedChange={(checked) =>
                      call('distributions:set-paid', { lineId: l.id, paid: checked === true }, '')
                    }
                    aria-label={`Mark ${l.partyName} paid`}
                  />
                  <div>
                    <p className={cn('font-medium', owner && 'text-muted-foreground')}>
                      {l.partyName}
                    </p>
                    <p className="text-muted-foreground text-[11px]">
                      {formatBps(l.shareBps)}
                      {l.paid && l.paidDate ? ` · paid ${formatDate(l.paidDate)}` : ''}
                      {owner ? ' · remainder stays with the business' : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {isFinal && !owner && (
                    <Badge variant={l.paid ? 'success' : 'warning'}>
                      {l.paid ? 'Paid' : 'Unpaid'}
                    </Badge>
                  )}
                  <span className="num font-semibold">{formatCentavos(l.amountCentavos)}</span>
                </div>
              </div>
            )
          })}
        </div>

        {!isFinal && confirmingFinalize && (
          <p className="text-muted-foreground text-[12px]">
            This locks the {format(new Date(`${run.month}-01T00:00:00`), 'MMMM')} numbers. You can
            still revert to draft afterward if you need to.
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          {isFinal ? (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={async () => {
                await call('distributions:revert', { runId: run.id }, 'Reverted to draft')
                setConfirmingFinalize(false)
              }}
            >
              Revert to draft
            </Button>
          ) : confirmingFinalize ? (
            <Button
              type="button"
              disabled={busy}
              onClick={async () => {
                await call('distributions:finalize', { runId: run.id }, 'Distribution finalized')
                setConfirmingFinalize(false)
              }}
            >
              Confirm finalize
            </Button>
          ) : (
            <Button type="button" onClick={() => setConfirmingFinalize(true)}>
              Finalize
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
