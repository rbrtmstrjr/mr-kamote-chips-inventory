import { useEffect, useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import type { ExpenseCategoryDto, ExpenseDto, ExpenseInput } from '@shared/domain'
import { ipc } from '@/lib/ipc'
import { centavosToPesos, pesosToCentavos, todayInput } from '@/lib/format'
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
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { DatePicker } from '@/components/shared/DatePicker'

// Payroll auto-creates the Labor / Sahod expense, so it's hidden from the
// manual picker — prevents double-booking a sahod here AND in Payroll.
const PAYROLL_CATEGORY = 'Labor / Sahod'

const schema = z.object({
  categoryId: z.string().min(1, 'Pick a category'),
  description: z.string().trim().min(1, 'Describe the expense'),
  amountPesos: z.coerce.number().gt(0, 'More than zero'),
  date: z.string().min(1, 'Required'),
  vendor: z.string().trim().optional(),
  notes: z.string().trim().optional()
})

type FormValues = z.infer<typeof schema>

interface ExpenseFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  categories: ExpenseCategoryDto[]
  expense?: ExpenseDto | null
  onSaved: () => void
}

export function ExpenseFormDialog({
  open,
  onOpenChange,
  categories,
  expense,
  onSaved
}: ExpenseFormDialogProps): React.JSX.Element {
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      categoryId: '',
      description: '',
      amountPesos: 0,
      date: todayInput(),
      vendor: '',
      notes: ''
    }
  })

  useEffect(() => {
    if (open) {
      form.reset(
        expense
          ? {
              categoryId: expense.categoryId,
              description: expense.description,
              amountPesos: centavosToPesos(expense.amountCentavos),
              date: expense.expenseDate.slice(0, 10),
              vendor: expense.vendor ?? '',
              notes: expense.notes ?? ''
            }
          : {
              categoryId: '',
              description: '',
              amountPesos: 0,
              date: todayInput(),
              vendor: '',
              notes: ''
            }
      )
    }
  }, [open, expense])

  const groups = useMemo(() => {
    // Hide Labor / Sahod (managed from Payroll) — but keep it if we're editing
    // an expense already filed under it, so the Select still shows its value.
    const visible = categories.filter(
      (c) => c.name !== PAYROLL_CATEGORY || expense?.categoryId === c.id
    )
    const map = new Map<string, ExpenseCategoryDto[]>()
    for (const c of visible) {
      const list = map.get(c.grp) ?? []
      list.push(c)
      map.set(c.grp, list)
    }
    return [...map.entries()]
  }, [categories, expense])

  async function onSubmit(values: FormValues): Promise<void> {
    const input: ExpenseInput = {
      categoryId: values.categoryId,
      description: values.description,
      expenseDate: values.date,
      amountCentavos: pesosToCentavos(values.amountPesos),
      vendor: values.vendor || undefined,
      notes: values.notes || undefined
    }
    try {
      if (expense) {
        await ipc<void, { id: string; input: ExpenseInput }>('expenses:update', {
          id: expense.id,
          input
        })
        toast.success('Expense updated')
      } else {
        await ipc<{ id: string }, ExpenseInput>('expenses:create', input)
        toast.success('Expense recorded')
      }
      onOpenChange(false)
      onSaved()
    } catch (err) {
      toast.error('Could not save expense', {
        description: err instanceof Error ? err.message : 'Please try again.'
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{expense ? 'Edit expense' : 'New expense'}</DialogTitle>
          <DialogDescription>
            Raw-material purchases are best logged from Inventory → Stock in, para sabay ang stock.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="categoryId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Category</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Where does this belong?" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {groups.map(([grp, cats]) => (
                        <SelectGroup key={grp}>
                          <SelectLabel>{grp}</SelectLabel>
                          {cats.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {c.name}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Description</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="e.g. Kuryente bill, gas refill, o dahilan kung 'Others'"
                      {...field}
                    />
                  </FormControl>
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
                    <FormLabel>Amount (₱)</FormLabel>
                    <FormControl>
                      <Input type="number" min="0" step="0.01" inputMode="decimal" {...field} />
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
              name="vendor"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    Vendor / payee{' '}
                    <span className="text-muted-foreground font-normal">(optional)</span>
                  </FormLabel>
                  <FormControl>
                    <Input placeholder="e.g. Meralco, LGU, Shopee" {...field} />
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
                {expense ? 'Save changes' : 'Record expense'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
