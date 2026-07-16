import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import type { WorkerDto, WorkerInput } from '@shared/domain'
import { ipc } from '@/lib/ipc'
import { centavosToPesos, pesosToCentavos } from '@/lib/format'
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
import { ImagePicker, useImagePicker } from '@/components/shared/ImagePicker'

const schema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  role: z.string().trim().optional(),
  employmentType: z.enum(['fulltime', 'parttime']),
  rateType: z.enum(['daily', 'monthly']),
  ratePesos: z.coerce.number().min(0, 'Cannot be negative'),
  active: z.boolean()
})

type FormValues = z.infer<typeof schema>

interface WorkerFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  worker?: WorkerDto | null
  onSaved: () => void
}

export function WorkerFormDialog({
  open,
  onOpenChange,
  worker,
  onSaved
}: WorkerFormDialogProps): React.JSX.Element {
  const img = useImagePicker(worker?.imageFile, open)
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '',
      role: '',
      employmentType: 'fulltime',
      rateType: 'daily',
      ratePesos: 0,
      active: true
    }
  })

  useEffect(() => {
    if (open) {
      form.reset(
        worker
          ? {
              name: worker.name,
              role: worker.role ?? '',
              employmentType: worker.employmentType,
              rateType: worker.rateType,
              ratePesos: centavosToPesos(worker.rateCentavos),
              active: worker.active
            }
          : {
              name: '',
              role: '',
              employmentType: 'fulltime',
              rateType: 'daily',
              ratePesos: 0,
              active: true
            }
      )
    }
  }, [open, worker])

  const rateType = form.watch('rateType')

  async function onSubmit(values: FormValues): Promise<void> {
    const input: WorkerInput = {
      name: values.name,
      role: values.role || undefined,
      employmentType: values.employmentType,
      rateType: values.rateType,
      rateCentavos: pesosToCentavos(values.ratePesos),
      active: values.active,
      imageSourcePath: img.sourcePath,
      removeImage: img.removeImage || undefined
    }
    try {
      if (worker) {
        await ipc<void, { id: string; input: WorkerInput }>('workers:update', {
          id: worker.id,
          input
        })
        toast.success(`Updated ${values.name}`)
      } else {
        await ipc<{ id: string }, WorkerInput>('workers:create', input)
        toast.success(`Added ${values.name}`)
      }
      onOpenChange(false)
      onSaved()
    } catch (err) {
      toast.error('Could not save worker', {
        description: err instanceof Error ? err.message : 'Please try again.'
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{worker ? 'Edit worker' : 'New worker'}</DialogTitle>
          <DialogDescription>Someone working with Joshua in production.</DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <ImagePicker
              preview={img.preview}
              onChoose={img.choose}
              onClear={img.clear}
              rounded="full"
              hint="A face helps you recognize your worker fast."
            />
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
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="employmentType"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Employment</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="fulltime">Full-time</SelectItem>
                        <SelectItem value="parttime">Part-time</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="role"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Role <span className="text-muted-foreground font-normal">(optional)</span>
                    </FormLabel>
                    <FormControl>
                      <Input placeholder="e.g. Fryer, Packer" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="rateType"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Rate type</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="daily">Daily</SelectItem>
                        <SelectItem value="monthly">Monthly</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="ratePesos"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{rateType === 'monthly' ? 'Monthly' : 'Daily'} rate (₱)</FormLabel>
                    <FormControl>
                      <Input type="number" min="0" step="1" inputMode="decimal" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <FormField
              control={form.control}
              name="active"
              render={({ field }) => (
                <FormItem className="flex items-center justify-between rounded-lg border px-3 py-2.5">
                  <div>
                    <FormLabel>Active</FormLabel>
                    <FormDescription>Inactive workers are hidden from payroll</FormDescription>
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
                {worker ? 'Save changes' : 'Add worker'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
