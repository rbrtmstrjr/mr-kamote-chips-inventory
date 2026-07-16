import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import type { RawMaterialDto, RawMaterialInput } from '@shared/domain'
import { ipc } from '@/lib/ipc'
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

export const MATERIAL_CATEGORIES = [
  'Raw Produce',
  'Cooking Supplies',
  'Seasoning',
  'Packaging'
] as const

const UNITS = ['kg', 'g', 'L', 'mL', 'pcs', 'roll', 'pack', 'sack'] as const

const schema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  category: z.string().min(1, 'Pick a category'),
  unit: z.string().min(1, 'Pick a unit'),
  reorderLevel: z.coerce.number().min(0, 'Cannot be negative')
})

type FormValues = z.infer<typeof schema>

interface MaterialFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  material?: RawMaterialDto | null
  onSaved: () => void
}

export function MaterialFormDialog({
  open,
  onOpenChange,
  material,
  onSaved
}: MaterialFormDialogProps): React.JSX.Element {
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', category: 'Raw Produce', unit: 'kg', reorderLevel: 0 }
  })

  useEffect(() => {
    if (open) {
      form.reset(
        material
          ? {
              name: material.name,
              category: material.category,
              unit: material.unit,
              reorderLevel: material.reorderLevel
            }
          : { name: '', category: 'Raw Produce', unit: 'kg', reorderLevel: 0 }
      )
    }
  }, [open, material])

  async function onSubmit(values: FormValues): Promise<void> {
    const input: RawMaterialInput = values
    try {
      if (material) {
        await ipc<void, { id: string; input: RawMaterialInput }>('materials:update', {
          id: material.id,
          input
        })
        toast.success(`Updated ${values.name}`)
      } else {
        await ipc<{ id: string }, RawMaterialInput>('materials:create', input)
        toast.success(`Added ${values.name}`, {
          description: 'Use “Stock in” to record your first purchase.'
        })
      }
      onOpenChange(false)
      onSaved()
    } catch (err) {
      toast.error('Could not save material', {
        description: err instanceof Error ? err.message : 'Please try again.'
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{material ? 'Edit raw material' : 'New raw material'}</DialogTitle>
          <DialogDescription>
            Stock levels change through purchases, production, and adjustments — not here.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Name</FormLabel>
                  <FormControl>
                    <Input placeholder="e.g. Kamote, Cooking Oil, Labels" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="category"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Category</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {MATERIAL_CATEGORIES.map((c) => (
                          <SelectItem key={c} value={c}>
                            {c}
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
                name="unit"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Unit</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {UNITS.map((u) => (
                          <SelectItem key={u} value={u}>
                            {u}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <FormField
              control={form.control}
              name="reorderLevel"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Reorder level</FormLabel>
                  <FormControl>
                    <Input type="number" step="any" min="0" inputMode="decimal" {...field} />
                  </FormControl>
                  <FormDescription>
                    The row is highlighted when stock falls to this level or below.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {material ? 'Save changes' : 'Add material'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
