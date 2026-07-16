import { create } from 'zustand'
import type { SyncProgress, SyncResult } from '@shared/ipc'
import { ipc } from '@/lib/ipc'

type SyncPhase = 'idle' | 'running' | 'done' | 'error'

interface SyncModalState {
  open: boolean
  phase: SyncPhase
  progress: SyncProgress
  result: SyncResult | null
  message: string | null
  /** open the modal and run a sync; ignored if one is already running */
  run: () => Promise<void>
  /** close the modal — no-op while a sync is in flight */
  close: () => void
}

const START: SyncProgress = { done: 0, total: 1, label: 'Preparing…' }

export const useSyncModal = create<SyncModalState>((set, get) => ({
  open: false,
  phase: 'idle',
  progress: START,
  result: null,
  message: null,

  run: async () => {
    if (get().phase === 'running') return
    set({ open: true, phase: 'running', progress: START, result: null, message: null })
    const off = window.api.on('sync:progress', (p) => set({ progress: p as SyncProgress }))
    try {
      const res = await ipc<SyncResult>('sync:now')
      set({
        phase: res.ok ? 'done' : 'error',
        result: res,
        message: res.ok ? null : (res.message ?? 'Sync did not finish'),
        progress: { done: 1, total: 1, label: res.ok ? 'Done' : 'Stopped' }
      })
    } catch (err) {
      set({
        phase: 'error',
        message: err instanceof Error ? err.message : 'Sync failed — data is safe locally.'
      })
    } finally {
      off()
    }
  },

  close: () => {
    if (get().phase === 'running') return // locked while syncing — protects data integrity
    set({ open: false, phase: 'idle', progress: START, result: null, message: null })
  }
}))
