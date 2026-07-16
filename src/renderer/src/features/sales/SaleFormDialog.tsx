import { useEffect } from 'react'
import { useFieldArray, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import { Plus, Trash2, TriangleAlert } from 'lucide-react'
import type { ClientDto, ProductDto, SaleInput } from '@shared/domain'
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
import { Separator } from '@/components/ui/separator'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { DatePicker } from '@/components/shared/DatePicker'

const itemSchema = z.object({
  productId: z.string().min(1, 'Pick a product'),
  qty: z.coerce.number().int().gt(0, '> 0'),
  unitPricePesos: z.coerce.number().min(0, '≥ 0')
})

const schema = z
  .object({
    method: z.enum(['pickup', 'delivery']),
    clientId: z.string(),
    saleDate: z.string().min(1, 'Required'),
    items: z.array(itemSchema).min(1, 'Add at least one item'),
    paymentKind: z.enum(['paid', 'utang', 'partial']),
    paymentMethod: z.enum(['cash', 'gcash', 'bank', 'other']),
    amountPesos: z.coerce.number().min(0).optional(),
    notes: z.string().trim().optional()
  })
  .refine((v) => v.paymentKind === 'paid' || v.clientId !== 'walkin', {
    path: ['clientId'],
    message: 'Utang / partial needs a client para may masisingil'
  })
  .refine((v) => v.method !== 'delivery' || v.clientId !== 'walkin', {
    path: ['clientId'],
    message: 'Pumili ng client para sa delivery'
  })
  .refine((v) => v.paymentKind !== 'partial' || (v.amountPesos ?? 0) > 0, {
    path: ['amountPesos'],
    message: 'Enter the partial amount'
  })

type FormValues = z.infer<typeof schema>

interface SaleFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  products: ProductDto[]
  clients: ClientDto[]
  onSaved: () => void
}

export function SaleFormDialog({
  open,
  onOpenChange,
  products,
  clients,
  onSaved
}: SaleFormDialogProps): React.JSX.Element {
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      method: 'pickup',
      clientId: 'walkin',
      saleDate: todayInput(),
      items: [{ productId: '', qty: 1, unitPricePesos: 0 }],
      paymentKind: 'paid',
      paymentMethod: 'cash',
      amountPesos: 0,
      notes: ''
    }
  })
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'items' })

  useEffect(() => {
    if (open) {
      form.reset({
        method: 'pickup',
        clientId: 'walkin',
        saleDate: todayInput(),
        items: [{ productId: '', qty: 1, unitPricePesos: 0 }],
        paymentKind: 'paid',
        paymentMethod: 'cash',
        amountPesos: 0,
        notes: ''
      })
    }
  }, [open])

  const watchedItems = form.watch('items')
  const paymentKind = form.watch('paymentKind')

  // Live total + stock check — recomputed every render, deliberately NOT
  // memoised: react-hook-form keeps the `items` array reference stable while it
  // mutates nested values, so a useMemo keyed on it would freeze the total at
  // its first-render value until submit. A number input also hands back its
  // value as a string, so coerce before any money math.
  let totalCentavos = 0
  const usage = new Map<string, number>()
  for (const line of watchedItems ?? []) {
    const product = products.find((p) => p.id === line.productId)
    if (!product) continue
    const qty = Number(line.qty) || 0
    totalCentavos += Math.round(qty * pesosToCentavos(Number(line.unitPricePesos) || 0))
    usage.set(product.id, (usage.get(product.id) ?? 0) + qty)
  }
  const stockIssues: string[] = []
  for (const [productId, qty] of usage) {
    const product = products.find((p) => p.id === productId)!
    if (qty > product.stockQty) {
      stockIssues.push(`${product.name}: selling ${qty}, only ${product.stockQty} pcs in stock`)
    }
  }

  const sellable = products.filter((p) => p.active)

  async function onSubmit(values: FormValues): Promise<void> {
    const payload: SaleInput = {
      channel: values.method,
      clientId: values.clientId === 'walkin' ? null : values.clientId,
      saleDate: values.saleDate,
      items: values.items.map((i) => ({
        productId: i.productId,
        qty: i.qty,
        unitPriceCentavos: pesosToCentavos(i.unitPricePesos)
      })),
      payment: {
        kind: values.paymentKind,
        amountCentavos:
          values.paymentKind === 'partial' ? pesosToCentavos(values.amountPesos ?? 0) : undefined,
        method: values.paymentMethod
      },
      notes: values.notes || undefined
    }
    try {
      const res = await ipc<{ saleId: string; saleNo: string }, SaleInput>('sales:create', payload)
      toast.success(`Sale ${res.saleNo} recorded — ${formatCentavos(totalCentavos)}`)
      onOpenChange(false)
      onSaved()
    } catch (err) {
      toast.error('Could not record the sale', {
        description: err instanceof Error ? err.message : 'Please try again.'
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>New sale</DialogTitle>
          <DialogDescription>
            Revenue = actual packs sold × price. Stock and COGS update automatically (FEFO).
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="method"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Method</FormLabel>
                  <Tabs value={field.value} onValueChange={field.onChange}>
                    <TabsList className="grid w-full grid-cols-2">
                      <TabsTrigger value="pickup">Pickup</TabsTrigger>
                      <TabsTrigger value="delivery">Delivery</TabsTrigger>
                    </TabsList>
                  </Tabs>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="grid grid-cols-2 gap-3">
              <FormField
                control={form.control}
                name="clientId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Client</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="walkin">Walk-in (no client)</SelectItem>
                        {clients.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.name}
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
                name="saleDate"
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

            <Separator />
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium">Items</p>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => append({ productId: '', qty: 1, unitPricePesos: 0 })}
                >
                  <Plus className="size-3.5" /> Add item
                </Button>
              </div>
              <div className="text-muted-foreground flex items-center gap-2 px-0.5 text-[11px] font-medium">
                <span className="flex-1">Product</span>
                <span className="w-20">Qty</span>
                <span className="w-24">Unit price</span>
                <span className="w-8 shrink-0" aria-hidden />
              </div>
              {fields.map((f, i) => (
                <div key={f.id} className="flex items-start gap-2">
                  <FormField
                    control={form.control}
                    name={`items.${i}.productId`}
                    render={({ field }) => (
                      <FormItem className="flex-1">
                        <Select
                          value={field.value}
                          onValueChange={(v) => {
                            field.onChange(v)
                            const product = products.find((p) => p.id === v)
                            if (product) {
                              form.setValue(
                                `items.${i}.unitPricePesos`,
                                centavosToPesos(product.priceCentavos)
                              )
                            }
                          }}
                        >
                          <FormControl>
                            <SelectTrigger className="w-full">
                              <SelectValue placeholder="Product" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {sellable.map((p) => {
                              const soldOut = p.stockQty <= 0
                              return (
                                <SelectItem key={p.id} value={p.id} disabled={soldOut}>
                                  {p.name} · {soldOut ? 'out of stock' : `${p.stockQty} pcs`}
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
                    name={`items.${i}.qty`}
                    render={({ field }) => (
                      <FormItem className="w-20">
                        <FormControl>
                          <Input type="number" min="1" step="1" placeholder="Qty" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name={`items.${i}.unitPricePesos`}
                    render={({ field }) => (
                      <FormItem className="w-24">
                        <FormControl>
                          <Input
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder="₱"
                            title="Price comes from Inventory — edit it there"
                            {...field}
                            disabled
                          />
                        </FormControl>
                        <FormMessage />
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
                    aria-label="Remove item"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
            </div>

            {stockIssues.length > 0 && (
              <div className="border-warning/50 bg-warning/10 text-warning-foreground rounded-lg border px-3 py-2 text-[12.5px]">
                <p className="mb-1 flex items-center gap-1.5 font-semibold">
                  <TriangleAlert className="size-3.5" /> Not enough stock
                </p>
                {stockIssues.map((s) => (
                  <p key={s}>{s}</p>
                ))}
              </div>
            )}

            <Separator />
            <div className="grid grid-cols-[1fr_auto] items-start gap-4">
              <div className="space-y-3">
                <FormField
                  control={form.control}
                  name="paymentKind"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Payment</FormLabel>
                      <Tabs value={field.value} onValueChange={field.onChange}>
                        <TabsList className="grid w-full grid-cols-3">
                          <TabsTrigger value="paid">Paid in full</TabsTrigger>
                          <TabsTrigger value="utang">Utang</TabsTrigger>
                          <TabsTrigger value="partial">Partial</TabsTrigger>
                        </TabsList>
                      </Tabs>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <div className="grid grid-cols-2 gap-3">
                  <FormField
                    control={form.control}
                    name="paymentMethod"
                    render={({ field }) => (
                      <FormItem>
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
                  {paymentKind === 'partial' && (
                    <FormField
                      control={form.control}
                      name="amountPesos"
                      render={({ field }) => (
                        <FormItem>
                          <FormControl>
                            <Input
                              type="number"
                              min="0"
                              step="0.01"
                              placeholder="Amount paid (₱)"
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}
                </div>
              </div>
              <div className="bg-secondary/60 rounded-lg px-4 py-3 text-right">
                <p className="text-muted-foreground text-[11.5px]">Total</p>
                <p className="num font-display text-2xl font-semibold">
                  {formatCentavos(totalCentavos)}
                </p>
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={form.formState.isSubmitting || stockIssues.length > 0}
              >
                Record sale
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
