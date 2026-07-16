import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { FileDown, Printer } from 'lucide-react'
import type { InvoiceInfo, SaleDto } from '@shared/domain'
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
import { Skeleton } from '@/components/ui/skeleton'

interface InvoicePreviewDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  sale: SaleDto | null
}

export function InvoicePreviewDialog({
  open,
  onOpenChange,
  sale
}: InvoicePreviewDialogProps): React.JSX.Element {
  const [html, setHtml] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const iframeRef = useRef<HTMLIFrameElement>(null)

  useEffect(() => {
    if (open && sale) {
      setHtml(null)
      ipc<InvoiceInfo, { saleId: string }>('invoice:preview', { saleId: sale.id })
        .then((info) => setHtml(info.html))
        .catch((err) =>
          toast.error('Could not build the receipt', {
            description: err instanceof Error ? err.message : undefined
          })
        )
    }
  }, [open, sale])

  async function savePdf(): Promise<void> {
    if (!sale) return
    setSaving(true)
    try {
      const res = await ipc<{ filePath: string | null }, { saleId: string }>('invoice:pdf', {
        saleId: sale.id
      })
      if (res.filePath) {
        toast.success('Receipt saved', { description: res.filePath })
      }
    } catch (err) {
      toast.error('Could not save the PDF', {
        description: err instanceof Error ? err.message : 'The receipt data is safe — try again.'
      })
    } finally {
      setSaving(false)
    }
  }

  function print(): void {
    iframeRef.current?.contentWindow?.print()
  }

  const isDelivery = sale?.channel === 'delivery'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {isDelivery ? 'Delivery' : 'Sales'} receipt — {sale?.saleNo}
          </DialogTitle>
          <DialogDescription>A5 format, ready to print or save as PDF.</DialogDescription>
        </DialogHeader>
        <div className="bg-muted h-[52vh] overflow-hidden rounded-lg border">
          {html ? (
            <iframe
              ref={iframeRef}
              title="Receipt preview"
              srcDoc={html}
              className="h-full w-full bg-white"
              sandbox="allow-same-origin allow-modals"
            />
          ) : (
            <Skeleton className="h-full w-full" />
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={print} disabled={!html}>
            <Printer className="size-4" /> Print
          </Button>
          <Button onClick={() => void savePdf()} disabled={!html || saving}>
            <FileDown className="size-4" /> {saving ? 'Saving…' : 'Save as PDF'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
