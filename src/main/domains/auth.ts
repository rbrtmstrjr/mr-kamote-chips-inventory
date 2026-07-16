import bcrypt from 'bcryptjs'
import { handle } from '../ipc'
import { getLocalState, setLocalState } from './sync'

export function verifyPin(pin: string): boolean {
  const hash = getLocalState('owner_pin_hash')
  if (!hash) return true // no PIN set — never lock the owner out of their data
  return bcrypt.compareSync(pin, hash)
}

export function changePin(current: string, next: string): void {
  if (!verifyPin(current)) throw new Error('Mali ang kasalukuyang PIN')
  if (!/^\d{4,8}$/.test(next)) throw new Error('PIN must be 4–8 digits')
  setLocalState('owner_pin_hash', bcrypt.hashSync(next, 10))
}

export function registerAuthIpc(): void {
  handle<{ pin: string }, { ok: boolean }>('auth:verify-pin', ({ pin }) => ({
    ok: verifyPin(pin)
  }))
  handle<{ current: string; next: string }, void>('auth:change-pin', ({ current, next }) =>
    changePin(current, next)
  )
}
