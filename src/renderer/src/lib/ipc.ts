import type { IpcResult } from '@shared/ipc'

/**
 * Typed IPC call helper. Handlers in the main process always answer with an
 * IpcResult envelope; this unwraps it and throws a plain Error on failure so
 * callers can try/catch or hand it to a toast.
 */
export async function ipc<TRes, TReq = void>(channel: string, payload?: TReq): Promise<TRes> {
  const result = (await window.api.invoke(channel, payload)) as IpcResult<TRes>
  if (!result || typeof result !== 'object' || !('ok' in result)) {
    throw new Error(`IPC channel "${channel}" returned an unexpected response`)
  }
  if (!result.ok) {
    throw new Error(result.error)
  }
  return result.data
}
