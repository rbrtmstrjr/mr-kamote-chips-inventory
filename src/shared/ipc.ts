/**
 * Shared IPC contract between main and renderer.
 * Every channel gets a request/response type here; the renderer calls them
 * through `window.api.invoke(channel, payload)` (see src/preload).
 */

export type SyncStateKind = 'offline' | 'pending' | 'synced' | 'syncing' | 'error'

export interface SyncStatus {
  state: SyncStateKind
  pendingCount: number
  lastSyncedAt: string | null
  /** true when Supabase credentials are configured */
  cloudConfigured: boolean
  message?: string
}

export interface AppStatus {
  appVersion: string
  dbPath: string
  counts: {
    products: number
    rawMaterials: number
    expenseCategories: number
    investorTiers: number
    settings: number
  }
}

export interface SettingEntry {
  key: string
  value: string
}

export interface SyncResult {
  ok: boolean
  pushed: number
  pulled: number
  message?: string
}

/** Live progress emitted on the 'sync:progress' channel while a sync runs. */
export interface SyncProgress {
  done: number
  total: number
  label: string
}

/** Standard envelope: IPC handlers never throw across the bridge. */
export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: string }

export const IPC_CHANNELS = [
  'app:status',
  'sync:status',
  'settings:list',
  'settings:set'
] as const

export type IpcChannel = (typeof IPC_CHANNELS)[number] | (string & {})
