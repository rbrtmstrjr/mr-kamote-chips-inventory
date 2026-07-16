/**
 * Order + Delivery creation dialogs, the delivery-completion dialog, and the
 * sale payment dialog. They share the same line-items pattern as SaleFormDialog.
 */
import { useEffect, useMemo } from 'react'
import { useFieldArray, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import { Plus, Trash2 } from 'lucide-react'
import type {
  ClientDto,
  CompleteDeliveryPayload,
  DeliveryDto,
  DeliveryInput,
  OrderDto,
  OrderInput,
  PaymentInput,
  ProductDto,
  SaleDto
} from '@shared/domain'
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

// ---------------------------------------------------------------------------
// shared bits
// ---------------------------------------------------------------------------

const itemSchema = z.object({
  productId: z.string().min(1, 'Pick a product'),
  qty: z.coerce.number().int().gt(0, '> 0'),
  unitPricePesos: z.coerce.number().min(0, '≥ 0')
})

const docSchema = z.object({
  clientId: z.string().min(1, 'Pick a client'),
  date: z.string().min(1, 'Required'),
  items: z.array(itemSchema).min(1, 'Add at least one item'),
  notes: z.string().trim().optional()
})

type DocValues = z.infer<typeof docSchema>

function emptyDoc(): DocValues {
  return { clientId: '', date: todayInput(), items: [{ productId: '', qty: 1, unitPricePesos: 0 }], notes: '' }
}

function ItemsEditor(props: {
  form: ReturnType<typeof useForm<DocValues>>
  products: ProductDto[]
}): React.JSX.Element {
  const { form, products } = props
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'items' })
  const sellable = products.filter((p) => p.active)
  return (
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
                      form.setValue(`items.${i}.unitPricePesos`, centavosToPesos(product.priceCentavos))
                    }
                  }}
                >
                  <FormControl>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Product" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {sellable.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name} · {p.stockQty} pcs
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
                  <Input type="number" min="0" step="0.01" placeholder="₱" {...field} />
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
  )
}

function useDocTotal(form: ReturnType<typeof useForm<DocValues>>): number {
  const items = form.watch('items')
  return useMemo(
    () =>
      (items ?? []).reduce(
        (sum, i) => sum + Math.round((i.qty || 0) * pesosToCentavos(i.unitPricePesos || 0)),
        0
      ),
    [items]
  )
}

// ---------------------------------------------------------------------------
// Order dialog
// ---------------------------------------------------------------------------

export function OrderFormDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  products: ProductDto[]
  clients: ClientDto[]
  onSaved: () => void
}): React.JSX.Element {
  const { open, onOpenChange, products, clients, onSaved } = props
  const form = useForm<DocValues>({ resolver: zodResolver(docSchema), defaultValues: emptyDoc() })
  const total = useDocTotal(form)

  useEffect(() => {
    if (open) form.reset(emptyDoc())
  }, [open])

  async function onSubmit(values: DocValues): Promise<void> {
    const payload: OrderInput = {
      clientId: values.clientId,
      orderDate: values.date,
      items: values.items.map((i) => ({
        productId: i.productId,
        qty: i.qty,
        unitPriceCentavos: pesosToCentavos(i.unitPricePesos)
      })),
      notes: values.notes || undefined
    }
    try {
      const res = await ipc<{ orderId: string; orderNo: string }, OrderInput>(
        'orders:create',
        payload
      )
      toast.success(`Order ${res.orderNo} saved`, {
        description: 'Create a delivery from it when it ships.'
      })
      onOpenChange(false)
      onSaved()
    } catch (err) {
      toast.error('Could not save order', {
        description: err instanceof Error ? err.message : 'Please try again.'
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New order</DialogTitle>
          <DialogDescription>
            A confirmed request from a client — stock moves only when it's delivered.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <DocHeaderFields form={form} clients={clients} dateLabel="Order date" />
            <Separator />
            <ItemsEditor form={form} products={products} />
            <DocFooter total={total} submitLabel="Save order" onCancel={() => onOpenChange(false)} submitting={form.formState.isSubmitting} />
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}

// ---------------------------------------------------------------------------
// Delivery dialog (optionally prefilled from an order)
// ---------------------------------------------------------------------------

export function DeliveryFormDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  products: ProductDto[]
  clients: ClientDto[]
  fromOrder?: OrderDto | null
  onSaved: () => void
}): React.JSX.Element {
  const { open, onOpenChange, products, clients, fromOrder, onSaved } = props
  const form = useForm<DocValues>({ resolver: zodResolver(docSchema), defaultValues: emptyDoc() })
  const total = useDocTotal(form)

  useEffect(() => {
    if (open) {
      form.reset(
        fromOrder
          ? {
              clientId: fromOrder.clientId,
              date: todayInput(),
              items: fromOrder.items.map((i) => ({
                productId: i.productId,
                qty: i.qty,
                unitPricePesos: centavosToPesos(i.unitPriceCentavos)
              })),
              notes: fromOrder.notes ?? ''
            }
          : emptyDoc()
      )
    }
  }, [open, fromOrder])

  async function onSubmit(values: DocValues): Promise<void> {
    const payload: DeliveryInput = {
      clientId: values.clientId,
      orderId: fromOrder?.id ?? null,
      deliveryDate: values.date,
      items: values.items.map((i) => ({
        productId: i.productId,
        qty: i.qty,
        unitPriceCentavos: pesosToCentavos(i.unitPricePesos)
      })),
      notes: values.notes || undefined
    }
    try {
      const res = await ipc<{ deliveryId: string; deliveryNo: string }, DeliveryInput>(
        'deliveries:create',
        payload
      )
      toast.success(`Delivery ${res.deliveryNo} created`, {
        description: 'Complete it when the goods are handed over — stock moves then.'
      })
      onOpenChange(false)
      onSaved()
    } catch (err) {
      toast.error('Could not create delivery', {
        description: err instanceof Error ? err.message : 'Please try again.'
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            New delivery{fromOrder ? ` — from ${fromOrder.orderNo}` : ''}
          </DialogTitle>
          <DialogDescription>
            Stock is deducted and the sale is recorded when you mark it delivered.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <DocHeaderFields form={form} clients={clients} dateLabel="Delivery date" />
            <Separator />
            <ItemsEditor form={form} products={products} />
            <DocFooter total={total} submitLabel="Create delivery" onCancel={() => onOpenChange(false)} submitting={form.formState.isSubmitting} />
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}

function DocHeaderFields(props: {
  form: ReturnType<typeof useForm<DocValues>>
  clients: ClientDto[]
  dateLabel: string
}): React.JSX.Element {
  const { form, clients, dateLabel } = props
  return (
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
                  <SelectValue placeholder="Pick a client" />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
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
        name="date"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{dateLabel}</FormLabel>
            <FormControl>
              <DatePicker value={field.value} onChange={field.onChange} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    </div>
  )
}

function DocFooter(props: {
  total: number
  submitLabel: string
  submitting: boolean
  onCancel: () => void
}): React.JSX.Element {
  return (
    <DialogFooter className="items-center gap-3 sm:justify-between">
      <p className="num text-[15px] font-semibold">{formatCentavos(props.total)}</p>
      <div className="flex gap-2">
        <Button type="button" variant="outline" onClick={props.onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={props.submitting}>
          {props.submitLabel}
        </Button>
      </div>
    </DialogFooter>
  )
}

// ---------------------------------------------------------------------------
// Complete delivery
// ---------------------------------------------------------------------------

const completeSchema = z
  .object({
    kind: z.enum(['paid', 'utang', 'partial']),
    method: z.enum(['cash', 'gcash', 'bank', 'other']),
    amountPesos: z.coerce.number().min(0).optional()
  })
  .refine((v) => v.kind !== 'partial' || (v.amountPesos ?? 0) > 0, {
    path: ['amountPesos'],
    message: 'Enter the partial amount'
  })

export function CompleteDeliveryDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  delivery: DeliveryDto | null
  onSaved: () => void
}): React.JSX.Element {
  const { open, onOpenChange, delivery, onSaved } = props
  const form = useForm<z.infer<typeof completeSchema>>({
    resolver: zodResolver(completeSchema),
    defaultValues: { kind: 'paid', method: 'cash', amountPesos: 0 }
  })
  const kind = form.watch('kind')

  useEffect(() => {
    if (open) form.reset({ kind: 'paid', method: 'cash', amountPesos: 0 })
  }, [open])

  async function onSubmit(values: z.infer<typeof completeSchema>): Promise<void> {
    if (!delivery) return
    const payload: CompleteDeliveryPayload = {
      deliveryId: delivery.id,
      payment: {
        kind: values.kind,
        amountCentavos:
          values.kind === 'partial' ? pesosToCentavos(values.amountPesos ?? 0) : undefined,
        method: values.method
      }
    }
    try {
      const res = await ipc<{ saleNo: string }, CompleteDeliveryPayload>(
        'deliveries:complete',
        payload
      )
      toast.success(`Delivered — sale ${res.saleNo} recorded`, {
        description:
          values.kind === 'paid'
            ? 'Paid in full. You can print the receipt now.'
            : 'Balance added to the client’s utang.'
      })
      onOpenChange(false)
      onSaved()
    } catch (err) {
      toast.error('Could not complete delivery', {
        description: err instanceof Error ? err.message : 'Please try again.'
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Complete {delivery?.deliveryNo}</DialogTitle>
          <DialogDescription>
            {delivery
              ? `${delivery.clientName} · ${formatCentavos(delivery.totalCentavos)} — stock moves out and the sale is recorded.`
              : ''}
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="kind"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Payment on delivery</FormLabel>
                  <Tabs value={field.value} onValueChange={field.onChange}>
                    <TabsList className="grid w-full grid-cols-3">
                      <TabsTrigger value="paid">Paid</TabsTrigger>
                      <TabsTrigger value="utang">Utang</TabsTrigger>
                      <TabsTrigger value="partial">Partial</TabsTrigger>
                    </TabsList>
                  </Tabs>
                </FormItem>
              )}
            />
            <div className="grid grid-cols-2 gap-3">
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
                  </FormItem>
                )}
              />
              {kind === 'partial' && (
                <FormField
                  control={form.control}
                  name="amountPesos"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Amount (₱)</FormLabel>
                      <FormControl>
                        <Input type="number" min="0" step="0.01" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                Mark delivered
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}

// ---------------------------------------------------------------------------
// Record payment against a sale
// ---------------------------------------------------------------------------

const paymentSchema = z.object({
  amountPesos: z.coerce.number().gt(0, 'More than zero'),
  method: z.enum(['cash', 'gcash', 'bank', 'other']),
  date: z.string().min(1, 'Required'),
  notes: z.string().trim().optional()
})

export function PaymentDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  sale: SaleDto | null
  onSaved: () => void
}): React.JSX.Element {
  const { open, onOpenChange, sale, onSaved } = props
  const form = useForm<z.infer<typeof paymentSchema>>({
    resolver: zodResolver(paymentSchema),
    defaultValues: { amountPesos: 0, method: 'cash', date: todayInput(), notes: '' }
  })

  useEffect(() => {
    if (open && sale) {
      form.reset({
        amountPesos: centavosToPesos(sale.balanceCentavos),
        method: 'cash',
        date: todayInput(),
        notes: ''
      })
    }
  }, [open, sale])

  async function onSubmit(values: z.infer<typeof paymentSchema>): Promise<void> {
    if (!sale) return
    const payload: PaymentInput = {
      saleId: sale.id,
      amountCentavos: pesosToCentavos(values.amountPesos),
      method: values.method,
      paymentDate: values.date,
      notes: values.notes || undefined
    }
    try {
      await ipc<void, PaymentInput>('payments:record', payload)
      toast.success('Payment recorded', {
        description: `${formatCentavos(payload.amountCentavos)} applied to ${sale.saleNo}.`
      })
      onOpenChange(false)
      onSaved()
    } catch (err) {
      toast.error('Could not record payment', {
        description: err instanceof Error ? err.message : 'Please try again.'
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Record payment — {sale?.saleNo}</DialogTitle>
          <DialogDescription>
            {sale
              ? `${sale.clientName ?? 'Walk-in'} · balance ${formatCentavos(sale.balanceCentavos)}`
              : ''}
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <FormField
                control={form.control}
                name="amountPesos"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Amount (₱)</FormLabel>
                    <FormControl>
                      <Input type="number" min="0" step="0.01" {...field} />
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
                </FormItem>
              )}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                Record payment
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
