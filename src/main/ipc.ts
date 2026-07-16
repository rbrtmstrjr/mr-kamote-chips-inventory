import { app, ipcMain } from 'electron'
import { eq } from 'drizzle-orm'
import type { AppStatus, IpcResult, SettingEntry, SyncStatus } from '@shared/ipc'
import { getDb } from './db'
import { appSettings, SYNC_TABLES } from './db/schema'

/**
 * Wrap a handler so errors cross the bridge as { ok:false, error } instead of
 * opaque "Error invoking remote method" exceptions.
 */
export function handle<TReq, TRes>(
  channel: string,
  fn: (payload: TReq) => TRes | Promise<TRes>
): void {
  ipcMain.handle(channel, async (_event, payload: TReq): Promise<IpcResult<TRes>> => {
    try {
      const data = await fn(payload)
      return { ok: true, data }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      console.error(`[ipc] ${channel} failed:`, message)
      return { ok: false, error: message }
    }
  })
}

function countRows(table: string): number {
  const { sqlite } = getDb()
  const row = sqlite
    .prepare(`SELECT COUNT(*) AS c FROM ${table} WHERE deleted = 0`)
    .get() as { c: number }
  return row.c
}

export function registerCoreIpc(): void {
  handle<void, AppStatus>('app:status', () => {
    const { dbPath } = getDb()
    return {
      appVersion: app.getVersion(),
      dbPath,
      counts: {
        products: countRows('products'),
        rawMaterials: countRows('raw_materials'),
        expenseCategories: countRows('expense_categories'),
        investorTiers: countRows('investor_tiers'),
        settings: countRows('app_settings')
      }
    }
  })

  handle<void, SyncStatus>('sync:status', () => {
    const { sqlite } = getDb()
    let pendingCount = 0
    for (const table of Object.keys(SYNC_TABLES)) {
      const row = sqlite.prepare(`SELECT COUNT(*) AS c FROM ${table} WHERE dirty = 1`).get() as {
        c: number
      }
      pendingCount += row.c
    }
    const local = (key: string): string | null => {
      const row = sqlite.prepare(`SELECT value FROM local_state WHERE key = ?`).get(key) as
        | { value: string }
        | undefined
      return row?.value ?? null
    }
    const cloudConfigured =
      (local('supabase_url')?.trim() ?? '') !== '' && (local('supabase_key')?.trim() ?? '') !== ''
    const lastError = local('last_sync_error')
    return {
      state: !cloudConfigured
        ? 'offline'
        : lastError
          ? 'error'
          : pendingCount > 0
            ? 'pending'
            : 'synced',
      pendingCount,
      lastSyncedAt: local('last_synced_at'),
      cloudConfigured,
      message: lastError ?? undefined
    }
  })

  handle<void, SettingEntry[]>('settings:list', () => {
    const { db } = getDb()
    return db
      .select({ key: appSettings.key, value: appSettings.value })
      .from(appSettings)
      .where(eq(appSettings.deleted, 0))
      .all()
  })

  handle<SettingEntry, SettingEntry>('settings:set', ({ key, value }) => {
    const { db } = getDb()
    const now = new Date().toISOString()
    const existing = db.select().from(appSettings).where(eq(appSettings.key, key)).all()
    if (existing.length > 0) {
      db.update(appSettings)
        .set({ value, updatedAt: now, dirty: 1 })
        .where(eq(appSettings.key, key))
        .run()
    } else {
      db.insert(appSettings)
        .values({
          id: crypto.randomUUID(),
          key,
          value,
          createdAt: now,
          updatedAt: now,
          deleted: 0,
          dirty: 1
        })
        .run()
    }
    return { key, value }
  })

  // Simple ping used by the renderer to confirm the bridge is alive.
  handle<void, { pong: true; now: string }>('app:ping', () => ({
    pong: true,
    now: new Date().toISOString()
  }))
}
