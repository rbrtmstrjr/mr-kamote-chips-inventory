export interface PreloadApi {
  invoke: (channel: string, payload?: unknown) => Promise<unknown>
  on: (channel: string, cb: (payload: unknown) => void) => () => void
}

declare global {
  interface Window {
    api: PreloadApi
  }
}

export {}
