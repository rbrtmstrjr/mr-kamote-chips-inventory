import { useEffect } from 'react'
import { useFieldArray, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import { Plus, Trash2, TriangleAlert } from 'lucide-react'
import { addDays, format } from 'date-fns'
import type { BatchInput, ProductDto, RawMaterialDto } from '@shared/domain'
import { ipc } from '@/lib/ipc'
import { formatCentavos, formatQty, todayInput } from '@/lib/format'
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
import { Separator } from '@/components/ui/separator'
import { DatePicker } from '@/components/shared/DatePicker'

const lineSchema = z.object({
  materialId: z.string().min(1, 'Pick a material'),
  qtyUsed: z.coerce.number().gt(0, 'More than zero')
})

const schema = z.object({
  productId: z.string().min(1, 'Pick a product'),
  qtyProduced: z.coerce.number().int('Whole packs only').gt(0, 'More than zero'),
  productionDate: z.string().min(1, 'Required'),
  expiryDate: z.string().optional(),
  notes: z.string().trim().optional(),
  materials: z.array(lineSchema).min(1, 'Add at least one material')
})

type FormValues = z.infer<typeof schema>

interface BatchFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  products: ProductDto[]
  materials: RawMaterialDto[]
  onSaved: () => void
}

export function BatchFormDialog({
  open,
  onOpenChange,
  products,
  materials,
  onSaved
}: BatchFormDialogProps): React.JSX.Element {
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      productId: '',
      qtyProduced: 0,
      productionDate: todayInput(),
      expiryDate: format(addDays(new Date(), 60), 'yyyy-MM-dd'),
      notes: '',
      materials: [{ materialId: '', qtyUsed: 0 }]
    }
  })
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'materials' })

  useEffect(() => {
    if (open) {
      form.reset({
        productId: '',
        qtyProduced: 0,
        productionDate: todayInput(),
        expiryDate: format(addDays(new Date(), 60), 'yyyy-MM-dd'),
        notes: '',
        materials: [{ materialId: '', qtyUsed: 0 }]
      })
    }
  }, [open])

  const watchedMaterials = form.watch('materials')
  const watchedQty = Number(form.watch('qtyProduced')) || 0

  // Live totals — recomputed on EVERY render, deliberately NOT memoised.
  // react-hook-form keeps the `materials` array reference stable while it
  // mutates nested values, so a useMemo keyed on it would freeze batch cost
  // at ₱0.00 and only reveal over-stock warnings on submit. A number input
  // also hands us its value as a string, so coerce before doing any math.
  let batchCost = 0
  const issues: string[] = []
  for (const line of watchedMaterials ?? []) {
    const mat = materials.find((m) => m.id === line.materialId)
    const qty = Number(line.qtyUsed) || 0
    if (!mat || qty <= 0) continue
    batchCost += Math.round(qty * mat.unitCostCentavos)
    if (qty > mat.stockQty) {
      issues.push(
        `${mat.name}: needs ${formatQty(qty, mat.unit)}, only ${formatQty(mat.stockQty, mat.unit)} on hand`
      )
    }
  }

  const costPerUnit = watchedQty > 0 ? Math.round(batchCost / watchedQty) : 0

  async function onSubmit(values: FormValues): Promise<void> {
    const payload: BatchInput = {
      productId: values.productId,
      qtyProduced: values.qtyProduced,
      productionDate: values.productionDate,
      expiryDate: values.expiryDate || null,
      materials: values.materials,
      notes: values.notes || undefined
    }
    try {
      const res = await ipc<{ batchId: string; batchNo: string }, BatchInput>(
        'production:create',
        payload
      )
      toast.success(`Batch ${res.batchNo} recorded`, {
        description: `${values.qtyProduced} packs in, materials deducted from stock.`
      })
      onOpenChange(false)
      onSaved()
    } catch (err) {
      toast.error('Could not record the batch', {
        description: err instanceof Error ? err.message : 'Please try again.'
      })
    }
  }

  const activeProducts = products.filter((p) => p.active)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New production batch</DialogTitle>
          <DialogDescription>
            Consumes raw materials and adds finished packs — all in one transaction.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="productId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Product</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Choose SKU" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {activeProducts.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="qtyProduced"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Packs produced</FormLabel>
                    <FormControl>
                      <Input type="number" min="0" step="1" inputMode="numeric" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="productionDate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Production date</FormLabel>
                    <FormControl>
                      <DatePicker value={field.value} onChange={field.onChange} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="expiryDate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Expiry date{' '}
                      <span className="text-muted-foreground font-normal">(FEFO uses this)</span>
                    </FormLabel>
                    <FormControl>
                      <DatePicker value={field.value} onChange={field.onChange} clearable />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <Separator />
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium">Raw materials consumed</p>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => append({ materialId: '', qtyUsed: 0 })}
                >
                  <Plus className="size-3.5" /> Add line
                </Button>
              </div>
              {fields.map((f, i) => {
                const mat = materials.find((m) => m.id === watchedMaterials?.[i]?.materialId)
                const lineQty = Number(watchedMaterials?.[i]?.qtyUsed) || 0
                const overStock = mat ? lineQty > mat.stockQty : false
                return (
                  <div key={f.id} className="flex items-start gap-2">
                    <FormField
                      control={form.control}
                      name={`materials.${i}.materialId`}
                      render={({ field }) => (
                        <FormItem className="flex-1">
                          <Select value={field.value} onValueChange={field.onChange}>
                            <FormControl>
                              <SelectTrigger className="w-full">
                                <SelectValue placeholder="Material" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              {materials.map((m) => {
                                const soldOut = m.stockQty <= 0
                                return (
                                  <SelectItem key={m.id} value={m.id} disabled={soldOut}>
                                    {m.name} ·{' '}
                                    {soldOut
                                      ? 'out of stock'
                                      : `${formatQty(m.stockQty, m.unit)} on hand`}
                                  </SelectItem>
                                )
                              })}
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name={`materials.${i}.qtyUsed`}
                      render={({ field }) => (
                        <FormItem className="w-28">
                          <FormControl>
                            <Input
                              type="number"
                              step="any"
                              min="0"
                              max={mat ? mat.stockQty : undefined}
                              inputMode="decimal"
                              aria-invalid={overStock || undefined}
                              placeholder={mat ? mat.unit : 'qty'}
                              {...field}
                              onBlur={(e) => {
                                // Clamp to what's on hand once the user is done
                                // typing (on blur, not per-keystroke — clamping
                                // mid-type would fight decimal entry like "5.").
                                if (mat) {
                                  const v = Number(e.target.value)
                                  if (Number.isFinite(v) && v > mat.stockQty) {
                                    field.onChange(String(mat.stockQty))
                                  }
                                }
                                field.onBlur()
                              }}
                            />
                          </FormControl>
                          {overStock && mat ? (
                            <p className="text-destructive text-[11px] leading-tight">
                              Max {formatQty(mat.stockQty, mat.unit)}
                            </p>
                          ) : (
                            <FormMessage />
                          )}
                        </FormItem>
                      )}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="mt-0.5"
                      onClick={() => remove(i)}
                      disabled={fields.length === 1}
                      aria-label="Remove line"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                )
              })}
            </div>

            {issues.length > 0 && (
              <div className="border-warning/50 bg-warning/10 text-warning-foreground rounded-lg border px-3 py-2 text-[12.5px]">
                <p className="mb-1 flex items-center gap-1.5 font-semibold">
                  <TriangleAlert className="size-3.5" /> Not enough stock
                </p>
                {issues.map((s) => (
                  <p key={s}>{s}</p>
                ))}
              </div>
            )}

            <div
              className={cn(
                'bg-secondary/60 flex items-center justify-between rounded-lg px-3 py-2.5',
                batchCost === 0 && 'opacity-60'
              )}
            >
              <div className="text-[12.5px]">
                <p className="text-muted-foreground">Batch cost (materials)</p>
                <p className="num text-[15px] font-semibold">{formatCentavos(batchCost)}</p>
              </div>
              <div className="text-right text-[12.5px]">
                <p className="text-muted-foreground">Cost per pack</p>
                <p className="num text-[15px] font-semibold">
                  {watchedQty > 0 ? formatCentavos(costPerUnit) : '—'}
                </p>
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
                    <Input placeholder="e.g. double fry, bagong supplier ng kamote" {...field} />
                  </FormControl>
                </FormItem>
              )}
            />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={form.formState.isSubmitting || issues.length > 0}>
                Record batch
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
