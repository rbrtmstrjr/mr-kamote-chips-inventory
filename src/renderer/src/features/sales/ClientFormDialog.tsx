import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import type { ClientDto, ClientInput } from '@shared/domain'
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
  FormField,
  FormItem,
  FormLabel,
  FormMessage
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

const schema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  contact: z.string().trim().optional(),
  address: z.string().trim().optional(),
  notes: z.string().trim().optional()
})

type FormValues = z.infer<typeof schema>

interface ClientFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  client?: ClientDto | null
  onSaved: () => void
}

export function ClientFormDialog({
  open,
  onOpenChange,
  client,
  onSaved
}: ClientFormDialogProps): React.JSX.Element {
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', contact: '', address: '', notes: '' }
  })

  useEffect(() => {
    if (open) {
      form.reset({
        name: client?.name ?? '',
        contact: client?.contact ?? '',
        address: client?.address ?? '',
        notes: client?.notes ?? ''
      })
    }
  }, [open, client])

  async function onSubmit(values: FormValues): Promise<void> {
    const input: ClientInput = {
      name: values.name,
      contact: values.contact || undefined,
      address: values.address || undefined,
      notes: values.notes || undefined
    }
    try {
      if (client) {
        await ipc<void, { id: string; input: ClientInput }>('clients:update', {
          id: client.id,
          input
        })
        toast.success(`Updated ${values.name}`)
      } else {
        await ipc<{ id: string }, ClientInput>('clients:create', input)
        toast.success(`Added client ${values.name}`)
      }
      onOpenChange(false)
      onSaved()
    } catch (err) {
      toast.error('Could not save client', {
        description: err instanceof Error ? err.message : 'Please try again.'
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{client ? 'Edit client' : 'New client'}</DialogTitle>
          <DialogDescription>Suki stores, canteens, resellers — anyone you deliver to.</DialogDescription>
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
                    <Input placeholder="e.g. Tindahan ni Aling Rosa" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="contact"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    Contact <span className="text-muted-foreground font-normal">(optional)</span>
                  </FormLabel>
                  <FormControl>
                    <Input placeholder="0917 xxx xxxx / FB page" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="address"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    Address <span className="text-muted-foreground font-normal">(optional)</span>
                  </FormLabel>
                  <FormControl>
                    <Input placeholder="Street, barangay, bayan" {...field} />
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
                    <Textarea rows={2} placeholder="Preferred schedule, discounts, etc." {...field} />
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
                {client ? 'Save changes' : 'Add client'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
