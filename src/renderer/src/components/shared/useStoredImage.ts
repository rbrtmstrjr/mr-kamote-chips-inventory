import { useEffect, useState } from 'react'
import { ipc } from '@/lib/ipc'

// module-level cache so each image loads once; keyed by file + version
// (version = the row's updatedAt, so a re-uploaded image busts the cache).
const cache = new Map<string, string | null>()

/**
 * Resolve a locally-stored image (products, investors, workers, …) to a data
 * URL, or null if none/missing. The bytes live on disk; main base64-encodes
 * them on demand. See src/main/domains/media.ts.
 */
export function useStoredImage(file: string | null, version?: string): string | null {
  const key = file ? `${file}?${version ?? ''}` : null
  const [url, setUrl] = useState<string | null>(key ? (cache.get(key) ?? null) : null)

  useEffect(() => {
    if (!file || !key) {
      setUrl(null)
      return
    }
    if (cache.has(key)) {
      setUrl(cache.get(key) ?? null)
      return
    }
    let alive = true
    ipc<{ dataUrl: string | null }, { file: string | null }>('media:image', { file })
      .then((res) => {
        cache.set(key, res.dataUrl)
        if (alive) setUrl(res.dataUrl)
      })
      .catch(() => alive && setUrl(null))
    return () => {
      alive = false
    }
  }, [file, key])

  return url
}
