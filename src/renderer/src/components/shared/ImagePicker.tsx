import { useCallback, useEffect, useState } from 'react'
import { ImagePlus, Upload, X } from 'lucide-react'
import { toast } from 'sonner'
import { ipc } from '@/lib/ipc'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'

/**
 * Local-image picker used by any form that stores a photo on disk (products,
 * investors, …). The DB only ever holds a filename; this hook tracks the picked
 * source path + a live preview, and the parent passes `sourcePath` / `removeImage`
 * to its save IPC. See src/main/domains/media.ts for the disk side.
 */
export function useImagePicker(
  existingFile: string | null | undefined,
  open: boolean
): {
  preview: string | null
  sourcePath: string | undefined
  removeImage: boolean
  choose: () => Promise<void>
  clear: () => void
} {
  const [preview, setPreview] = useState<string | null>(null)
  const [sourcePath, setSourcePath] = useState<string | null>(null)
  const [removeImage, setRemoveImage] = useState(false)

  useEffect(() => {
    if (!open) return
    setSourcePath(null)
    setRemoveImage(false)
    if (existingFile) {
      ipc<{ dataUrl: string | null }, { file: string | null }>('media:image', {
        file: existingFile
      }).then((r) => setPreview(r.dataUrl))
    } else {
      setPreview(null)
    }
  }, [open, existingFile])

  const choose = useCallback(async () => {
    try {
      const res = await ipc<{ path: string | null; previewDataUrl: string | null }>(
        'media:choose-image'
      )
      if (res.path) {
        setSourcePath(res.path)
        setPreview(res.previewDataUrl)
        setRemoveImage(false)
      }
    } catch (err) {
      toast.error('Could not load that image', {
        description: err instanceof Error ? err.message : undefined
      })
    }
  }, [])

  const clear = useCallback(() => {
    setPreview(null)
    setSourcePath(null)
    setRemoveImage(true)
  }, [])

  return { preview, sourcePath: sourcePath ?? undefined, removeImage, choose, clear }
}

export function ImagePicker({
  preview,
  onChoose,
  onClear,
  rounded = 'lg',
  hint = 'Saved on this PC & auto-resized.'
}: {
  preview: string | null
  onChoose: () => void
  onClear: () => void
  rounded?: 'lg' | 'full'
  hint?: string
}): React.JSX.Element {
  return (
    <div className="flex items-center gap-3">
      <div
        className={cn(
          'bg-muted flex size-20 shrink-0 items-center justify-center overflow-hidden border',
          rounded === 'full' ? 'rounded-full' : 'rounded-lg'
        )}
      >
        {preview ? (
          <img src={preview} alt="" className="size-full object-cover" />
        ) : (
          <ImagePlus className="text-muted-foreground size-6" strokeWidth={1.8} />
        )}
      </div>
      <div className="min-w-0 space-y-1.5">
        <p className="text-sm font-medium">
          Photo <span className="text-muted-foreground font-normal">(optional)</span>
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => void onChoose()}>
            <Upload className="size-4" /> {preview ? 'Change' : 'Choose image'}
          </Button>
          {preview && (
            <Button type="button" variant="ghost" size="sm" onClick={onClear}>
              <X className="size-4" /> Remove
            </Button>
          )}
        </div>
        <p className="text-muted-foreground text-[11px]">{hint}</p>
      </div>
    </div>
  )
}
