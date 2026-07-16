import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import { UserPlus } from 'lucide-react'
import type { PayrollInput, WorkerDto } from '@shared/domain'
import { ipc } from '@/lib/ipc'
import { centavosToPesos, formatCentavos, pesosToCentavos, todayInput } from '@/lib/format'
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
import { DatePicker } from '@/components/shared/DatePicker'
import { EmptyState } from '@/components/shared/EmptyState'

const schema = z.object({
  workerId: z.string().min(1, 'Pick a worker'),
  amountPesos: z.coerce.number().gt(0, 'More than zero'),
  payDate: z.string().min(1, 'Required'),
  periodLabel: z.string().trim().optional(),
  notes: z.string().trim().optional()
})

type FormValues = z.infer<typeof schema>

interface PayrollFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  workers: WorkerDto[]
  onSaved: () => void
  onAddWorker: () => void
}

export function PayrollFormDialog({
  open,
  onOpenChange,
  workers,
  onSaved,
  onAddWorker
}: PayrollFormDialogProps): React.JSX.Element {
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { workerId: '', amountPesos: 0, payDate: todayInput(), periodLabel: '', notes: '' }
  })

  useEffect(() => {
    if (open) {
      form.reset({ workerId: '', amountPesos: 0, payDate: todayInput(), periodLabel: '', notes: '' })
    }
  }, [open])

  const activeWorkers = workers.filter((w) => w.active)

  async function onSubmit(values: FormValues): Promise<void> {
    const payload: PayrollInput = {
      workerId: values.workerId,
      amountCentavos: pesosToCentavos(values.amountPesos),
      payDate: values.payDate,
      periodLabel: values.periodLabel || undefined,
      notes: values.notes || undefined
    }
    try {
      await ipc<{ entryId: string }, PayrollInput>('payroll:record', payload)
      const name = workers.find((w) => w.id === values.workerId)?.name ?? 'worker'
      toast.success(`Paid ${name} — ${formatCentavos(payload.amountCentavos)}`, {
        description: 'Logged under Expenses → Labor / Sahod.'
      })
      onOpenChange(false)
      onSaved()
    } catch (err) {
      toast.error('Could not record payroll', {
        description: err instanceof Error ? err.message : 'Please try again.'
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Record payroll</DialogTitle>
          <DialogDescription>
            Pay a production worker. This also logs an expense under Labor / Sahod.
          </DialogDescription>
        </DialogHeader>

        {activeWorkers.length === 0 ? (
          <EmptyState
            icon={UserPlus}
            title="No workers yet"
            hint="Add the people working with Joshua first, then record their sahod."
            action={
              <Button
                onClick={() => {
                  onOpenChange(false)
                  onAddWorker()
                }}
              >
                <UserPlus className="size-4" /> Add a worker
              </Button>
            }
          />
        ) : (
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <FormField
                control={form.control}
                name="workerId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Worker</FormLabel>
                    <Select
                      value={field.value}
                      onValueChange={(v) => {
                        field.onChange(v)
                        const w = workers.find((x) => x.id === v)
                        if (w && w.rateCentavos > 0 && !form.getValues('amountPesos')) {
                          form.setValue('amountPesos', centavosToPesos(w.rateCentavos))
                        }
                      }}
                    >
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Who are you paying?" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {activeWorkers.map((w) => (
                          <SelectItem key={w.id} value={w.id}>
                            {w.name}
                            {w.role ? ` · ${w.role}` : ''}
                            {w.rateCentavos > 0
                              ? ` · ${formatCentavos(w.rateCentavos)}${w.rateType === 'monthly' ? '/mo' : '/day'}`
                              : ''}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="amountPesos"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Amount (₱){' '}
                        <span className="text-muted-foreground font-normal">· from rate</span>
                      </FormLabel>
                      <FormControl>
                        <Input type="number" min="0" step="0.01" inputMode="decimal" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="payDate"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Pay date</FormLabel>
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
                name="periodLabel"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Period <span className="text-muted-foreground font-normal">(optional)</span>
                    </FormLabel>
                    <FormControl>
                      <Input placeholder="e.g. Week 27, Jul 1–7, Half-month" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="notes"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Notes <span className="text-muted-foreground font-normal">(optional)</span>
                    </FormLabel>
                    <FormControl>
                      <Input placeholder="e.g. plus overtime" {...field} />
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
                  Record payroll
                </Button>
              </DialogFooter>
            </form>
          </Form>
        )}
      </DialogContent>
    </Dialog>
  )
}
