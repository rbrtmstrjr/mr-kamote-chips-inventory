import { useEffect, useRef, useState } from 'react'
import { Lock, Sprout } from 'lucide-react'
import { ipc } from '@/lib/ipc'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import loginBg from '@/assets/login_bg.jpg'

interface LockScreenProps {
  onUnlock: () => void
}

export function LockScreen({ onUnlock }: LockScreenProps): React.JSX.Element {
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  async function submit(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    if (pin.length < 4 || checking) return
    setChecking(true)
    setError(null)
    try {
      const res = await ipc<{ ok: boolean }, { pin: string }>('auth:verify-pin', { pin })
      if (res.ok) {
        onUnlock()
      } else {
        setError('Mali ang PIN — subukan ulit.')
        setPin('')
        inputRef.current?.focus()
      }
    } catch {
      setError('Could not check the PIN. Please try again.')
    } finally {
      setChecking(false)
    }
  }

  return (
    <div className="flex h-full">
      {/* left — full-bleed brand image */}
      <div className="relative hidden w-1/2 lg:block">
        <img src={loginBg} alt="" className="absolute inset-0 size-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent" />
        <div className="absolute inset-x-8 bottom-8 text-white">
          <p className="font-display text-2xl font-semibold tracking-tight">Mr. Kamote Chips</p>
          <p className="mt-1 text-sm text-white/85">
            Inventory, sales, payroll & investor books — offline-first.
          </p>
        </div>
      </div>

      {/* right — PIN entry */}
      <div className="bg-background relative flex w-full items-center justify-center overflow-hidden px-6 lg:w-1/2">
        {/* subtle kamote-tuber pattern, sitting behind the PIN details */}
        <svg
          aria-hidden
          className="text-primary/[0.05] pointer-events-none absolute inset-0 size-full"
        >
          <defs>
            <pattern
              id="kamote-pattern"
              width="76"
              height="76"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(-8)"
            >
              <g fill="currentColor">
                <ellipse cx="20" cy="22" rx="13" ry="6.5" transform="rotate(-35 20 22)" />
                <ellipse cx="56" cy="56" rx="13" ry="6.5" transform="rotate(-35 56 56)" />
              </g>
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#kamote-pattern)" />
        </svg>
        <div className="relative z-10 w-full max-w-xs text-center">
          <div className="bg-primary text-primary-foreground mx-auto flex size-14 items-center justify-center rounded-2xl shadow-md">
            <Sprout className="size-7" strokeWidth={2} />
          </div>
          <h1 className="font-display mt-4 text-xl font-semibold tracking-tight">Mr. Kamote Chips</h1>
          <p className="text-muted-foreground mt-1 text-sm">Enter your PIN to open the books.</p>

          <form onSubmit={(e) => void submit(e)} className="mt-6 space-y-3">
          <div className="relative">
            <Lock className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
            <Input
              ref={inputRef}
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={8}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              placeholder="PIN"
              className={cn(
                'num h-11 bg-white px-9 text-center text-lg tracking-[0.4em]',
                error && 'border-destructive focus-visible:ring-destructive/30'
              )}
              aria-label="Owner PIN"
            />
          </div>
          {error && <p className="text-destructive text-[12.5px]">{error}</p>}
          <Button type="submit" className="w-full" disabled={pin.length < 4 || checking}>
            {checking ? 'Checking…' : 'Unlock'}
          </Button>
          <p className="text-muted-foreground text-[11px]">
            Default PIN is 1234 — change it in Settings → Security.
          </p>
          </form>
        </div>
      </div>
    </div>
  )
}
