import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import type {
  ClientDto,
  ClientPaymentInput,
  ClientPaymentResult,
  SaleDto,
  SalesFilter
} from '@shared/domain'
import { ipc } from '@/lib/ipc'
import { centavosToPesos, formatCentavos, formatDate, pesosToCentavos, todayInput } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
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
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { DatePicker } from '@/components/shared/DatePicker'

const schema = z.object({
  amountPesos: z.coerce.number().gt(0, 'More than zero'),
  method: z.enum(['cash', 'gcash', 'bank', 'other']),
  date: z.string().min(1, 'Required'),
  notes: z.string().trim().optional()
})

/**
 * One lump-sum "bayad sa utang" from a client, waterfalled across their unpaid
 * sales oldest-first. Shows a live preview of how the amount will be applied
 * before the owner commits, so the split is transparent (no manual per-receipt
 * math in Receivables).
 */
export function ClientPaymentDialog({
  client,
  onOpenChange,
  onSaved
}: {
  client: ClientDto | null
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}): React.JSX.Element {
  const [unpaid, setUnpaid] = useState<SaleDto[] | null>(null)
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { amountPesos: 0, method: 'cash', date: todayInput(), notes: '' }
  })

  useEffect(() => {
    if (!client) return
    let alive = true
    setUnpaid(null)
    form.reset({ amountPesos: 0, method: 'cash', date: todayInput(), notes: '' })
    ipc<SaleDto[], SalesFilter>('sales:list', { clientId: client.id, limit: 1000 }).then((rows) => {
      if (!alive) return
      // sales:list returns newest-first (sale_date DESC, created_at DESC), so
      // reversing gives the exact oldest-first order the backend pays down.
      const list = rows.filter((s) => s.paymentStatus !== 'paid').reverse()
      setUnpaid(list)
      const out = list.reduce((n, s) => n + s.balanceCentavos, 0)
      form.reset({ amountPesos: centavosToPesos(out), method: 'cash', date: todayInput(), notes: '' })
    })
    return () => {
      alive = false
    }
  }, [client])

  const outstanding = unpaid?.reduce((n, s) => n + s.balanceCentavos, 0) ?? 0

  // live allocation preview — mirror the backend waterfall on the loaded list
  const amountCentavos = Math.min(pesosToCentavos(Number(form.watch('amountPesos')) || 0), outstanding)
  let remaining = amountCentavos
  const preview = (unpaid ?? []).map((s) => {
    const apply = Math.max(0, Math.min(s.balanceCentavos, remaining))
    remaining -= apply
    return { sale: s, apply }
  })
  const overpay = pesosToCentavos(Number(form.watch('amountPesos')) || 0) > outstanding

  async function onSubmit(values: z.infer<typeof schema>): Promise<void> {
    if (!client) return
    const payload: ClientPaymentInput = {
      clientId: client.id,
      amountCentavos: Math.min(pesosToCentavos(values.amountPesos), outstanding),
      method: values.method,
      paymentDate: values.date,
      notes: values.notes || undefined
    }
    try {
      const res = await ipc<ClientPaymentResult, ClientPaymentInput>(
        'payments:record-client',
        payload
      )
      const settled = res.allocations.filter((a) => a.fullyPaid).length
      toast.success(`Payment applied — ${formatCentavos(res.appliedCentavos)}`, {
        description:
          settled > 0
            ? `${settled} sale${settled === 1 ? '' : 's'} fully settled across ${res.allocations.length} transaction${res.allocations.length === 1 ? '' : 's'}.`
            : `Reduced ${res.allocations.length} transaction${res.allocations.length === 1 ? '' : 's'}.`
      })
      onOpenChange(false)
      onSaved()
    } catch (err) {
      toast.error('Could not record payment', {
        description: err instanceof Error ? err.message : 'Please try again.'
      })
    }
  }

  const nothingDue = unpaid !== null && outstanding <= 0

  return (
    <Dialog open={!!client} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Record payment — {client?.name}</DialogTitle>
          <DialogDescription>
            {unpaid === null
              ? 'Loading outstanding utang…'
              : nothingDue
                ? 'This client has no outstanding utang.'
                : `Outstanding utang: ${formatCentavos(outstanding)}. Applied oldest sale first.`}
          </DialogDescription>
        </DialogHeader>

        {unpaid === null ? (
          <div className="space-y-2">
            <Skeleton className="h-9 rounded-md" />
            <Skeleton className="h-24 rounded-lg" />
          </div>
        ) : nothingDue ? (
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </DialogFooter>
        ) : (
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <FormField
                  control={form.control}
                  name="amountPesos"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Amount (₱){' '}
                        <span className="text-muted-foreground font-normal">
                          max {formatCentavos(outstanding)}
                        </span>
                      </FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          min="0"
                          step="0.01"
                          max={centavosToPesos(outstanding)}
                          {...field}
                        />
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
                name="method"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Method</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="cash">Cash</SelectItem>
                        <SelectItem value="gcash">GCash</SelectItem>
                        <SelectItem value="bank">Bank transfer</SelectItem>
                        <SelectItem value="other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium">How it applies</p>
                  {overpay && (
                    <span className="text-muted-foreground text-[11px]">
                      Only {formatCentavos(outstanding)} will be applied
                    </span>
                  )}
                </div>
                <div className="max-h-[34vh] space-y-1.5 overflow-y-auto pr-1">
                  {preview.map(({ sale, apply }) => {
                    const settles = apply > 0 && apply >= sale.balanceCentavos
                    return (
                      <div
                        key={sale.id}
                        className={cn(
                          'flex items-center justify-between rounded-md border px-2.5 py-1.5',
                          apply > 0 ? 'bg-card' : 'opacity-60'
                        )}
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-medium">{sale.saleNo}</span>
                          <span className="text-muted-foreground text-xs">
                            {formatDate(sale.saleDate)}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="num text-muted-foreground text-xs">
                            bal {formatCentavos(sale.balanceCentavos)}
                          </span>
                          {apply <= 0 ? (
                            <span className="text-muted-foreground text-xs">untouched</span>
                          ) : settles ? (
                            <Badge variant="success">Settled</Badge>
                          ) : (
                            <Badge variant="warning">−{formatCentavos(apply)}</Badge>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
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
                      <Input placeholder="e.g. bayad kay Aling Nena" {...field} />
                    </FormControl>
                  </FormItem>
                )}
              />

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={form.formState.isSubmitting || amountCentavos <= 0}>
                  Apply {formatCentavos(amountCentavos)}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        )}
      </DialogContent>
    </Dialog>
  )
}
