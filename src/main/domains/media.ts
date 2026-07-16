/**
 * Product image handling. Images are resized to a small JPEG and stored on
 * disk under userData/product-images — the database only ever holds the
 * filename (see products.image_path), so it never bloats as SKUs grow.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, dialog, nativeImage } from 'electron'
import { handle } from '../ipc'

const MAX_DIM = 512
const JPEG_QUALITY = 82

export function imagesDir(): string {
  const dir = join(app.getPath('userData'), 'product-images')
  mkdirSync(dir, { recursive: true })
  return dir
}

/** Downscale to <= MAX_DIM on the long edge and re-encode as JPEG. */
function toSmallJpeg(srcPath: string): Buffer {
  let img = nativeImage.createFromPath(srcPath)
  if (img.isEmpty()) throw new Error('That file could not be read as an image')
  const { width, height } = img.getSize()
  if (width > MAX_DIM || height > MAX_DIM) {
    img = width >= height ? img.resize({ width: MAX_DIM }) : img.resize({ height: MAX_DIM })
  }
  return img.toJPEG(JPEG_QUALITY)
}

/** Import a picked image as `<name>.jpg`; returns the stored filename. */
export function importProductImage(srcPath: string, name: string): string {
  const jpeg = toSmallJpeg(srcPath)
  const file = `${name}.jpg`
  writeFileSync(join(imagesDir(), file), jpeg)
  return file
}

export function deleteProductImage(file: string | null | undefined): void {
  if (!file) return
  try {
    rmSync(join(imagesDir(), file))
  } catch {
    /* already gone — fine */
  }
}

export function imageDataUrl(file: string): string | null {
  const p = join(imagesDir(), file)
  if (!existsSync(p)) return null
  return `data:image/jpeg;base64,${readFileSync(p).toString('base64')}`
}

export function registerMediaIpc(): void {
  // Open a file dialog, resize a preview, and hand back both the source path
  // (to import on save) and a preview data URL (to show immediately).
  handle<void, { path: string | null; previewDataUrl: string | null }>(
    'media:choose-image',
    async () => {
      const { canceled, filePaths } = await dialog.showOpenDialog({
        title: 'Choose image',
        properties: ['openFile'],
        filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'] }]
      })
      if (canceled || filePaths.length === 0) return { path: null, previewDataUrl: null }
      const src = filePaths[0]
      const jpeg = toSmallJpeg(src) // also validates it's a real image
      return { path: src, previewDataUrl: `data:image/jpeg;base64,${jpeg.toString('base64')}` }
    }
  )

  handle<{ file: string | null }, { dataUrl: string | null }>('media:image', ({ file }) => ({
    dataUrl: file ? imageDataUrl(file) : null
  }))
}
