import { useEffect, useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import type { PurchasePayload, RawMaterialDto } from '@shared/domain'
import { ipc } from '@/lib/ipc'
import { formatCentavos, pesosToCentavos, todayInput } from '@/lib/format'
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
import { Switch } from '@/components/ui/switch'
import { DatePicker } from '@/components/shared/DatePicker'

const schema = z.object({
  materialId: z.string().min(1, 'Pick a material'),
  qty: z.coerce.number().gt(0, 'Must be more than zero'),
  unitCostPesos: z.coerce.number().min(0, 'Cannot be negative'),
  vendor: z.string().trim().optional(),
  date: z.string().min(1, 'Date is required'),
  notes: z.string().trim().optional(),
  logExpense: z.boolean()
})

type FormValues = z.infer<typeof schema>

interface PurchaseDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  materials: RawMaterialDto[]
  /** preselect a material (from a row action) */
  materialId?: string | null
  onSaved: () => void
}

export function PurchaseDialog({
  open,
  onOpenChange,
  materials,
  materialId,
  onSaved
}: PurchaseDialogProps): React.JSX.Element {
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      materialId: '',
      qty: 0,
      unitCostPesos: 0,
      vendor: '',
      date: todayInput(),
      notes: '',
      logExpense: true
    }
  })

  useEffect(() => {
    if (open) {
      form.reset({
        materialId: materialId ?? '',
        qty: 0,
        unitCostPesos: 0,
        vendor: '',
        date: todayInput(),
        notes: '',
        logExpense: true
      })
    }
  }, [open, materialId])

  const watched = form.watch(['materialId', 'qty', 'unitCostPesos'])
  const selected = useMemo(
    () => materials.find((m) => m.id === watched[0]),
    [materials, watched]
  )
  const totalCentavos = Math.round((watched[1] || 0) * pesosToCentavos(watched[2] || 0))

  async function onSubmit(values: FormValues): Promise<void> {
    const payload: PurchasePayload = {
      materialId: values.materialId,
      qty: values.qty,
      unitCostCentavos: pesosToCentavos(values.unitCostPesos),
      vendor: values.vendor || undefined,
      date: values.date,
      notes: values.notes || undefined,
      logExpense: values.logExpense
    }
    try {
      await ipc<{ movementId: string }, PurchasePayload>('materials:purchase', payload)
      const name = materials.find((m) => m.id === values.materialId)?.name ?? 'material'
      toast.success(`Stocked in ${values.qty} × ${name}`, {
        description: values.logExpense ? 'Logged under Expenses too.' : undefined
      })
      onOpenChange(false)
      onSaved()
    } catch (err) {
      toast.error('Could not record purchase', {
        description: err instanceof Error ? err.message : 'Please try again.'
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Stock in — purchase</DialogTitle>
          <DialogDescription>
            Adds to material stock, updates its average cost, and writes the ledger.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="materialId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Material</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Choose a raw material" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {materials.map((m) => (
                        <SelectItem key={m.id} value={m.id}>
                          {m.name} · {m.category}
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
                name="qty"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Quantity{selected ? ` (${selected.unit})` : ''}</FormLabel>
                    <FormControl>
                      <Input type="number" step="any" min="0" inputMode="decimal" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="unitCostPesos"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Cost per {selected?.unit ?? 'unit'} (₱)</FormLabel>
                    <FormControl>
                      <Input type="number" step="0.01" min="0" inputMode="decimal" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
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
              <FormField
                control={form.control}
                name="vendor"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Vendor <span className="text-muted-foreground font-normal">(optional)</span>
                    </FormLabel>
                    <FormControl>
                      <Input placeholder="e.g. Aling Nena Farm" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <FormField
              control={form.control}
              name="logExpense"
              render={({ field }) => (
                <FormItem className="flex items-center justify-between rounded-lg border px-3 py-2.5">
                  <div>
                    <FormLabel>Log as expense</FormLabel>
                    <FormDescription>
                      Total {formatCentavos(totalCentavos)} under Raw Materials / Packaging
                    </FormDescription>
                  </div>
                  <FormControl>
                    <Switch checked={field.value} onCheckedChange={field.onChange} />
                  </FormControl>
                </FormItem>
              )}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                Record purchase
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
