import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import { ImagePlus, Upload, X } from 'lucide-react'
import type { ProductDto, ProductInput } from '@shared/domain'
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

const schema = z.object({
  base: z.enum(['kamote', 'taro']),
  flavor: z.string().trim().min(1, 'Flavor is required'),
  packSize: z.string().trim().min(1, 'Pack size is required'),
  barcode: z.string().trim().optional(),
  costPesos: z.coerce.number().min(0, 'Cost cannot be negative'),
  pricePesos: z.coerce.number().min(0, 'Price cannot be negative'),
  active: z.boolean()
})

type FormValues = z.infer<typeof schema>

const DEFAULTS: FormValues = {
  base: 'kamote',
  flavor: '',
  packSize: '70g',
  barcode: '',
  costPesos: 18,
  pricePesos: 35,
  active: true
}

interface ProductFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  product?: ProductDto | null
  onSaved: () => void
}

export function ProductFormDialog({
  open,
  onOpenChange,
  product,
  onSaved
}: ProductFormDialogProps): React.JSX.Element {
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: DEFAULTS })

  // image state (lives outside RHF: it's a file path + preview, not a form value)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [imageSourcePath, setImageSourcePath] = useState<string | null>(null)
  const [removeImage, setRemoveImage] = useState(false)

  useEffect(() => {
    if (open) {
      form.reset(
        product
          ? {
              base: product.base,
              flavor: product.flavor,
              packSize: product.packSize,
              barcode: product.barcode ?? '',
              costPesos: centavosToPesos(product.costCentavos),
              pricePesos: centavosToPesos(product.priceCentavos),
              active: product.active
            }
          : DEFAULTS
      )
      setImageSourcePath(null)
      setRemoveImage(false)
      if (product?.imageFile) {
        ipc<{ dataUrl: string | null }, { file: string | null }>('media:image', {
          file: product.imageFile
        }).then((r) => setImagePreview(r.dataUrl))
      } else {
        setImagePreview(null)
      }
    }
  }, [open, product])

  async function chooseImage(): Promise<void> {
    try {
      const res = await ipc<{ path: string | null; previewDataUrl: string | null }>(
        'media:choose-image'
      )
      if (res.path) {
        setImageSourcePath(res.path)
        setImagePreview(res.previewDataUrl)
        setRemoveImage(false)
      }
    } catch (err) {
      toast.error('Could not load that image', {
        description: err instanceof Error ? err.message : undefined
      })
    }
  }

  function clearImage(): void {
    setImagePreview(null)
    setImageSourcePath(null)
    setRemoveImage(true)
  }

  async function onSubmit(values: FormValues): Promise<void> {
    const input: ProductInput = {
      base: values.base,
      flavor: values.flavor,
      packSize: values.packSize,
      barcode: values.barcode || null,
      costCentavos: pesosToCentavos(values.costPesos),
      priceCentavos: pesosToCentavos(values.pricePesos),
      active: values.active,
      imageSourcePath: imageSourcePath ?? undefined,
      removeImage: removeImage || undefined
    }
    try {
      if (product) {
        await ipc<void, { id: string; input: ProductInput }>('products:update', {
          id: product.id,
          input
        })
        toast.success(`Updated ${values.flavor}`)
      } else {
        await ipc<{ id: string }, ProductInput>('products:create', input)
        toast.success(`Added ${values.flavor} to the line-up`)
      }
      onOpenChange(false)
      onSaved()
    } catch (err) {
      toast.error('Could not save product', {
        description: err instanceof Error ? err.message : 'Please try again.'
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{product ? 'Edit product' : 'New product'}</DialogTitle>
          <DialogDescription>
            {product
              ? 'Update this SKU. The display name follows base + flavor + pack size.'
              : 'Add a SKU to the line-up. Name is built from base + flavor + pack size.'}
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            {/* product photo */}
            <div className="flex items-center gap-3">
              <div className="bg-muted flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border">
                {imagePreview ? (
                  <img src={imagePreview} alt="" className="size-full object-cover" />
                ) : (
                  <ImagePlus className="text-muted-foreground size-6" strokeWidth={1.8} />
                )}
              </div>
              <div className="min-w-0 space-y-1.5">
                <p className="text-sm font-medium">
                  Photo <span className="text-muted-foreground font-normal">(optional)</span>
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => void chooseImage()}>
                    <Upload className="size-4" /> {imagePreview ? 'Change' : 'Choose image'}
                  </Button>
                  {imagePreview && (
                    <Button type="button" variant="ghost" size="sm" onClick={clearImage}>
                      <X className="size-4" /> Remove
                    </Button>
                  )}
                </div>
                <p className="text-muted-foreground text-[11px]">
                  Saved on this PC & auto-resized — helps spot the flavor fast.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="base"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Base</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="kamote">Kamote</SelectItem>
                        <SelectItem value="taro">Taro</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="packSize"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Pack size</FormLabel>
                    <FormControl>
                      <Input placeholder="70g" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <FormField
              control={form.control}
              name="flavor"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Flavor</FormLabel>
                  <FormControl>
                    <Input placeholder="e.g. Original, Cheese, Spicy" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="costPesos"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Cost (₱)</FormLabel>
                    <FormControl>
                      <Input type="number" step="0.01" min="0" inputMode="decimal" {...field} />
                    </FormControl>
                    <FormDescription>Standard cost per pack</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="pricePesos"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Selling price (₱)</FormLabel>
                    <FormControl>
                      <Input type="number" step="0.01" min="0" inputMode="decimal" {...field} />
                    </FormControl>
                    <FormDescription>Per pack, any channel</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <FormField
              control={form.control}
              name="barcode"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    Barcode <span className="text-muted-foreground font-normal">(optional)</span>
                  </FormLabel>
                  <FormControl>
                    <Input placeholder="Scan or type" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="active"
              render={({ field }) => (
                <FormItem className="flex items-center justify-between rounded-lg border px-3 py-2.5">
                  <div>
                    <FormLabel>Active</FormLabel>
                    <FormDescription>Inactive SKUs are hidden from new transactions</FormDescription>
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
                {product ? 'Save changes' : 'Add product'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
