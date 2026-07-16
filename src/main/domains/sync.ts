/**
 * Offline ↔ Supabase sync.
 *
 * Design (per spec): single writer (one owner, one device) → no real
 * conflicts; last-write-wins by updated_at. Every table carries a `dirty`
 * flag. Push = upsert dirty rows (including soft-delete tombstones) by UUID,
 * then mark clean. Pull = light safety pass fetching remote rows newer than
 * the last pull. Local SQLite stays the source of truth; nothing is ever
 * deleted locally because of a network failure.
 */
import { BrowserWindow } from 'electron'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { SyncProgress, SyncResult } from '@shared/ipc'
import { getDb } from '../db'
import { SYNC_TABLES, type SyncTableName } from '../db/schema'
import { handle } from '../ipc'
import { nowIso } from './common'

const PUSH_CHUNK = 400

/** Push a live progress update to the renderer (drives the sync dialog bar). */
function emitProgress(p: SyncProgress): void {
  for (const win of BrowserWindow.getAllWindows()) win.webContents.send('sync:progress', p)
}

/** "profit_distributions" → "Profit distributions" for the progress label. */
function prettyTable(table: string): string {
  const s = table.replace(/_/g, ' ')
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function getLocalState(key: string): string | null {
  const { sqlite } = getDb()
  const row = sqlite.prepare(`SELECT value FROM local_state WHERE key = ?`).get(key) as
    | { value: string }
    | undefined
  return row?.value ?? null
}

export function setLocalState(key: string, value: string): void {
  const { sqlite } = getDb()
  sqlite
    .prepare(
      `INSERT INTO local_state (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    )
    .run(key, value)
}

export function deleteLocalState(key: string): void {
  const { sqlite } = getDb()
  sqlite.prepare(`DELETE FROM local_state WHERE key = ?`).run(key)
}

export function cloudConfig(): { url: string; key: string } | null {
  const url = getLocalState('supabase_url')?.trim()
  const key = getLocalState('supabase_key')?.trim()
  if (!url || !key) return null
  return { url, key }
}

function client(): SupabaseClient {
  const cfg = cloudConfig()
  if (!cfg) throw new Error('Supabase is not configured — set the URL and key in Settings')
  return createClient(cfg.url, cfg.key, {
    auth: { persistSession: false, autoRefreshToken: false }
  })
}

/** Rows needing push for one table (raw snake_case, ready for Postgres). */
export function dirtyRows(table: SyncTableName): Array<Record<string, unknown>> {
  const { sqlite } = getDb()
  return sqlite.prepare(`SELECT * FROM ${table} WHERE dirty = 1`).all() as Array<
    Record<string, unknown>
  >
}

export function countDirty(): number {
  const { sqlite } = getDb()
  let total = 0
  for (const table of Object.keys(SYNC_TABLES)) {
    const row = sqlite.prepare(`SELECT COUNT(*) c FROM ${table} WHERE dirty = 1`).get() as {
      c: number
    }
    total += row.c
  }
  return total
}

function markClean(table: SyncTableName, ids: string[]): void {
  if (ids.length === 0) return
  const { sqlite } = getDb()
  const stmt = sqlite.prepare(`UPDATE ${table} SET dirty = 0 WHERE id = ?`)
  const tx = sqlite.transaction((list: string[]) => {
    for (const id of list) stmt.run(id)
  })
  tx(ids)
}

/** Strip the local-only `dirty` column before upserting to Postgres. */
function toRemote(row: Record<string, unknown>): Record<string, unknown> {
  const { dirty: _dirty, ...rest } = row
  return rest
}

async function pushAll(
  supabase: SupabaseClient,
  onTable: (table: SyncTableName) => void
): Promise<{ pushed: number; errors: string[] }> {
  let pushed = 0
  const errors: string[] = []
  for (const table of Object.keys(SYNC_TABLES) as SyncTableName[]) {
    const rows = dirtyRows(table)
    for (let i = 0; i < rows.length; i += PUSH_CHUNK) {
      const chunk = rows.slice(i, i + PUSH_CHUNK)
      const { error } = await supabase
        .from(table)
        .upsert(chunk.map(toRemote), { onConflict: 'id' })
      if (error) {
        errors.push(`${table}: ${error.message}`)
        break // keep rows dirty; retry next sync
      }
      markClean(table, chunk.map((r) => r.id as string))
      pushed += chunk.length
    }
    onTable(table)
  }
  return { pushed, errors }
}

/**
 * Light pull: fetch remote rows updated since the last pull and apply
 * last-write-wins by updated_at. With a single writer this is usually a
 * no-op; it exists so a reinstalled/second machine can catch up.
 */
async function pullAll(
  supabase: SupabaseClient,
  onTable: (table: SyncTableName) => void
): Promise<{ pulled: number; errors: string[] }> {
  const { sqlite } = getDb()
  const since = getLocalState('last_pull_at') ?? '1970-01-01T00:00:00.000Z'
  let pulled = 0
  const errors: string[] = []

  for (const table of Object.keys(SYNC_TABLES) as SyncTableName[]) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .gt('updated_at', since)
      .limit(2000)
    if (error) {
      errors.push(`${table}: ${error.message}`)
      onTable(table)
      continue
    }
    if (!data || data.length === 0) {
      onTable(table)
      continue
    }

    const columnsRow = sqlite.prepare(`SELECT * FROM ${table} LIMIT 1`).get() as
      | Record<string, unknown>
      | undefined
    const localColumns = columnsRow
      ? Object.keys(columnsRow)
      : (sqlite.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).map(
          (c) => c.name
        )

    const getLocal = sqlite.prepare(`SELECT updated_at FROM ${table} WHERE id = ?`)
    const apply = sqlite.transaction((remoteRows: Array<Record<string, unknown>>) => {
      for (const remote of remoteRows) {
        const local = getLocal.get(remote.id) as { updated_at: string } | undefined
        if (local && local.updated_at >= (remote.updated_at as string)) continue // LWW: local wins
        const cols = localColumns.filter((c) => c in remote || c === 'dirty')
        const values = cols.map((c) => (c === 'dirty' ? 0 : (remote[c] ?? null)))
        sqlite
          .prepare(
            `INSERT OR REPLACE INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`
          )
          .run(...values)
        pulled++
      }
    })
    // A pull hiccup on one table (e.g. a schema mismatch) must not abort the
    // whole sync — the push already succeeded, and data is safe locally.
    try {
      apply(data as Array<Record<string, unknown>>)
    } catch (e) {
      errors.push(`${table}: ${e instanceof Error ? e.message : 'pull failed'}`)
    }
    onTable(table)
  }

  if (errors.length === 0) setLocalState('last_pull_at', nowIso())
  return { pulled, errors }
}

let syncing = false

export async function syncNow(): Promise<SyncResult> {
  if (syncing) return { ok: false, pushed: 0, pulled: 0, message: 'Sync already running' }
  const cfg = cloudConfig()
  if (!cfg) {
    return { ok: false, pushed: 0, pulled: 0, message: 'Supabase not configured yet' }
  }
  syncing = true
  try {
    const supabase = client()
    const total = Object.keys(SYNC_TABLES).length * 2 // push pass + pull pass
    let done = 0
    const tick = (table: SyncTableName): void => {
      done++
      emitProgress({ done, total, label: prettyTable(table) })
    }
    emitProgress({ done: 0, total, label: 'Preparing…' })
    const push = await pushAll(supabase, tick)
    const pull = await pullAll(supabase, tick)
    emitProgress({ done: total, total, label: 'Finishing up…' })
    const errors = [...push.errors, ...pull.errors]
    if (errors.length === 0) {
      setLocalState('last_synced_at', nowIso())
      deleteLocalState('last_sync_error')
      return { ok: true, pushed: push.pushed, pulled: pull.pulled }
    }
    const message = errors.slice(0, 3).join(' · ')
    setLocalState('last_sync_error', message)
    return { ok: false, pushed: push.pushed, pulled: pull.pulled, message }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Sync failed — data is safe locally'
    setLocalState('last_sync_error', message)
    return { ok: false, pushed: 0, pulled: 0, message }
  } finally {
    syncing = false
  }
}

export async function testConnection(): Promise<{ ok: boolean; message: string }> {
  const cfg = cloudConfig()
  if (!cfg) return { ok: false, message: 'Fill in the Supabase URL and key first' }
  try {
    const supabase = client()
    const { error } = await supabase.from('app_settings').select('id').limit(1)
    if (error) return { ok: false, message: `Connected, but query failed: ${error.message}` }
    return { ok: true, message: 'Connected! The schema is reachable.' }
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Could not reach Supabase' }
  }
}

// ---------------------------------------------------------------------------
// auto-sync loop (only when configured; failures stay silent-but-visible via badge)
// ---------------------------------------------------------------------------

const AUTO_SYNC_MS = 5 * 60_000
let timer: NodeJS.Timeout | null = null

export function startAutoSync(): void {
  if (timer) return
  timer = setInterval(() => {
    if (cloudConfig()) void syncNow()
  }, AUTO_SYNC_MS)
  // initial attempt shortly after startup
  setTimeout(() => {
    if (cloudConfig()) void syncNow()
  }, 8_000)
}

export function stopAutoSync(): void {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
}

export function registerSyncIpc(): void {
  handle<void, SyncResult>('sync:now', () => syncNow())
  handle<void, { ok: boolean; message: string }>('sync:test', () => testConnection())
  handle<void, { url: string; key: string }>('sync:get-config', () => ({
    url: getLocalState('supabase_url') ?? '',
    key: getLocalState('supabase_key') ?? ''
  }))
  handle<{ url: string; key: string }, void>('sync:set-config', ({ url, key }) => {
    setLocalState('supabase_url', url.trim())
    setLocalState('supabase_key', key.trim())
    deleteLocalState('last_sync_error')
  })
}
