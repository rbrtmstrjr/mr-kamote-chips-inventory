import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import type { AdjustStockPayload } from '@shared/domain'
import { ipc } from '@/lib/ipc'
import { todayInput } from '@/lib/format'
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
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { DatePicker } from '@/components/shared/DatePicker'

const schema = z.object({
  mode: z.enum(['in', 'out']),
  movementType: z.enum(['adjustment', 'spoilage']),
  qty: z.coerce.number().gt(0, 'Must be more than zero'),
  reason: z.string().trim().min(1, 'Say why, for the audit trail'),
  date: z.string().min(1, 'Date is required')
})

type FormValues = z.infer<typeof schema>

export interface AdjustTarget {
  itemType: 'product' | 'raw_material'
  itemId: string
  itemName: string
  unit: string
  /** open directly in spoilage mode */
  spoilage?: boolean
}

interface AdjustStockDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  target: AdjustTarget | null
  onSaved: () => void
}

export function AdjustStockDialog({
  open,
  onOpenChange,
  target,
  onSaved
}: AdjustStockDialogProps): React.JSX.Element {
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { mode: 'in', movementType: 'adjustment', qty: 0, reason: '', date: todayInput() }
  })

  useEffect(() => {
    if (open && target) {
      form.reset({
        mode: target.spoilage ? 'out' : 'in',
        movementType: target.spoilage ? 'spoilage' : 'adjustment',
        qty: 0,
        reason: '',
        date: todayInput()
      })
    }
  }, [open, target])

  const movementType = form.watch('movementType')

  async function onSubmit(values: FormValues): Promise<void> {
    if (!target) return
    const delta = values.mode === 'in' ? values.qty : -values.qty
    const payload: AdjustStockPayload = {
      itemType: target.itemType,
      itemId: target.itemId,
      delta,
      movementType: values.movementType,
      reason: values.reason,
      date: values.date
    }
    try {
      await ipc<{ movementId: string }, AdjustStockPayload>('inventory:adjust', payload)
      toast.success(
        `${values.movementType === 'spoilage' ? 'Spoilage' : 'Adjustment'} recorded for ${target.itemName}`
      )
      onOpenChange(false)
      onSaved()
    } catch (err) {
      toast.error('Could not record it', {
        description: err instanceof Error ? err.message : 'Please try again.'
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>
            {movementType === 'spoilage' ? 'Record spoilage' : 'Adjust stock'}
            {target ? ` — ${target.itemName}` : ''}
          </DialogTitle>
          <DialogDescription>
            Writes a ledger entry so the change stays auditable.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="movementType"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Type</FormLabel>
                  <Tabs
                    value={field.value}
                    onValueChange={(v) => {
                      field.onChange(v)
                      if (v === 'spoilage') form.setValue('mode', 'out')
                    }}
                  >
                    <TabsList className="grid w-full grid-cols-2">
                      <TabsTrigger value="adjustment">Adjustment</TabsTrigger>
                      <TabsTrigger value="spoilage">Spoilage</TabsTrigger>
                    </TabsList>
                  </Tabs>
                  <FormDescription>
                    {field.value === 'spoilage'
                      ? 'Damaged, expired, o nasira — always stock out.'
                      : 'Count corrections, beginning inventory, etc.'}
                  </FormDescription>
                </FormItem>
              )}
            />
            {movementType === 'adjustment' && (
              <FormField
                control={form.control}
                name="mode"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Direction</FormLabel>
                    <Tabs value={field.value} onValueChange={field.onChange}>
                      <TabsList className="grid w-full grid-cols-2">
                        <TabsTrigger value="in">Stock in (+)</TabsTrigger>
                        <TabsTrigger value="out">Stock out (−)</TabsTrigger>
                      </TabsList>
                    </Tabs>
                  </FormItem>
                )}
              />
            )}
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="qty"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Quantity{target ? ` (${target.unit})` : ''}</FormLabel>
                    <FormControl>
                      <Input type="number" step="any" min="0" inputMode="decimal" {...field} />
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
              name="reason"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Reason</FormLabel>
                  <FormControl>
                    <Input
                      placeholder={
                        movementType === 'spoilage' ? 'e.g. nabulok, nasira sa biyahe' : 'e.g. recount'
                      }
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant={movementType === 'spoilage' ? 'destructive' : 'default'}
                disabled={form.formState.isSubmitting}
              >
                Record
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
