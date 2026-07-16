import { randomUUID } from 'node:crypto'

export function nowIso(): string {
  return new Date().toISOString()
}

/** Fresh common columns for a new row (client-generated UUID, dirty for sync). */
export function newRow(): {
  id: string
  createdAt: string
  updatedAt: string
  deleted: number
  dirty: number
} {
  const ts = nowIso()
  return { id: randomUUID(), createdAt: ts, updatedAt: ts, deleted: 0, dirty: 1 }
}

/** Columns to set on every update so sync sees the change. */
export function touched(): { updatedAt: string; dirty: number } {
  return { updatedAt: nowIso(), dirty: 1 }
}

/** "yyyy-MM-dd" (from a date input) → ISO datetime anchored at local noon. */
export function dateToIso(date: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return new Date(`${date}T12:00:00`).toISOString()
  }
  return new Date(date).toISOString()
}
