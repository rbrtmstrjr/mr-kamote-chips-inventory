import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import {
  Building2,
  CloudCog,
  KeyRound,
  Paintbrush,
  Pencil,
  Percent,
  Printer,
  RefreshCw,
  Save
} from 'lucide-react'
import type { SettingEntry } from '@shared/ipc'
import { ipc } from '@/lib/ipc'
import { cn } from '@/lib/utils'
import { useSyncModal } from '@/stores/sync'
import { PageHeader } from '@/components/shared/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'

export default function SettingsPage(): React.JSX.Element {
  const [settings, setSettings] = useState<Record<string, string> | null>(null)

  useEffect(() => {
    void loadSettings()
  }, [])

  async function loadSettings(): Promise<void> {
    const rows = await ipc<SettingEntry[]>('settings:list')
    setSettings(Object.fromEntries(rows.map((r) => [r.key, r.value])))
  }

  if (!settings) {
    return (
      <div>
        <PageHeader title="Settings" />
        <div className="grid gap-4 lg:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-64 rounded-xl" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title="Settings"
        description="Business info, sharing percentages, security, printing, at cloud sync."
      />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <BusinessCard settings={settings} onSaved={loadSettings} />
          <SharingCard settings={settings} onSaved={loadSettings} />
          <PrintingCard settings={settings} onSaved={loadSettings} />
        </div>
        <div className="space-y-4">
          <SyncCard />
          <SecurityCard />
          <BrandingCard />
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- helpers

async function saveSettings(entries: Record<string, string>): Promise<void> {
  for (const [key, value] of Object.entries(entries)) {
    await ipc<SettingEntry, SettingEntry>('settings:set', { key, value })
  }
}

// ---------------------------------------------------------------- business

function BusinessCard(props: {
  settings: Record<string, string>
  onSaved: () => void
}): React.JSX.Element {
  const { settings, onSaved } = props
  const [name, setName] = useState(settings.business_name ?? '')
  const [tagline, setTagline] = useState(settings.business_tagline ?? '')
  const [address, setAddress] = useState(settings.business_address ?? '')
  const [contact, setContact] = useState(settings.business_contact ?? '')
  const [saving, setSaving] = useState(false)

  async function save(): Promise<void> {
    setSaving(true)
    try {
      await saveSettings({
        business_name: name,
        business_tagline: tagline,
        business_address: address,
        business_contact: contact
      })
      toast.success('Business info saved', { description: 'Receipts pick this up right away.' })
      onSaved()
    } catch (err) {
      toast.error('Could not save', { description: err instanceof Error ? err.message : undefined })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-[15px]">
          <Building2 className="size-4" /> Business info
        </CardTitle>
        <CardDescription>Shown on delivery receipts and reports.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Field label="Business name">
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Tagline">
          <Input value={tagline} onChange={(e) => setTagline(e.target.value)} />
        </Field>
        <Field label="Address">
          <Input value={address} onChange={(e) => setAddress(e.target.value)} />
        </Field>
        <Field label="Contact">
          <Input value={contact} onChange={(e) => setContact(e.target.value)} />
        </Field>
        <Button onClick={() => void save()} disabled={saving} size="sm">
          <Save className="size-4" /> Save business info
        </Button>
      </CardContent>
    </Card>
  )
}

// ---------------------------------------------------------------- sharing

function SharingCard(props: {
  settings: Record<string, string>
  onSaved: () => void
}): React.JSX.Element {
  const { settings, onSaved } = props
  const initial = {
    reserve: String((parseInt(settings.reserve_bps ?? '500', 10) || 500) / 100),
    premium: String((parseInt(settings.buyback_premium_bps ?? '2500', 10) || 2500) / 100),
    warn: String((parseInt(settings.equity_warn_bps ?? '9000', 10) || 9000) / 100)
  }
  const [reserve, setReserve] = useState(initial.reserve)
  const [premium, setPremium] = useState(initial.premium)
  const [warn, setWarn] = useState(initial.warn)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState(false)
  // Locked by default — these rates drive real distributions, so guard them.
  const locked = !editing

  function cancelEdit(): void {
    setReserve(initial.reserve)
    setPremium(initial.premium)
    setWarn(initial.warn)
    setEditing(false)
  }

  async function save(): Promise<void> {
    const reserveNum = Number(reserve)
    const premiumNum = Number(premium)
    const warnNum = Number(warn)
    if (!(reserveNum >= 0 && reserveNum <= 50)) {
      toast.error('Reserve % looks off', { description: 'Use a value between 0 and 50.' })
      return
    }
    if (!(premiumNum >= 0 && premiumNum <= 100)) {
      toast.error('Buyback premium looks off', { description: 'Use a value between 0 and 100.' })
      return
    }
    if (!(warnNum >= 50 && warnNum <= 100)) {
      toast.error('Warning threshold looks off', { description: 'Use a value between 50 and 100.' })
      return
    }
    setSaving(true)
    try {
      await saveSettings({
        reserve_bps: String(Math.round(reserveNum * 100)),
        buyback_premium_bps: String(Math.round(premiumNum * 100)),
        equity_warn_bps: String(Math.round(warnNum * 100))
      })
      setEditing(false)
      toast.success('Sharing settings saved', {
        description: 'New distributions use these; past runs are untouched.'
      })
      onSaved()
    } catch (err) {
      toast.error('Could not save', { description: err instanceof Error ? err.message : undefined })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-[15px]">
          <Percent className="size-4" /> Profit sharing
        </CardTitle>
        <CardDescription>
          Mangyan Farmer Fund is fixed at 5% — hindi nababago. These two are yours to tune.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-3 gap-3">
          <Field label="Reserve %">
            <Input type="number" min="0" max="50" step="0.5" value={reserve} onChange={(e) => setReserve(e.target.value)} disabled={locked} />
          </Field>
          <Field label="Buyback premium %">
            <Input type="number" min="0" max="100" step="1" value={premium} onChange={(e) => setPremium(e.target.value)} disabled={locked} />
          </Field>
          <Field label="Warn at % allocated">
            <Input type="number" min="50" max="100" step="1" value={warn} onChange={(e) => setWarn(e.target.value)} disabled={locked} />
          </Field>
        </div>
        {locked && (
          <p className="text-muted-foreground text-[11px]">
            Locked to protect your distributions — click Edit to change these rates.
          </p>
        )}
        {locked ? (
          <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
            <Pencil className="size-4" /> Edit
          </Button>
        ) : (
          <div className="flex gap-2">
            <Button onClick={() => void save()} disabled={saving} size="sm">
              <Save className="size-4" /> Save sharing settings
            </Button>
            <Button size="sm" variant="ghost" onClick={cancelEdit} disabled={saving}>
              Cancel
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

// ---------------------------------------------------------------- printing

function PrintingCard(props: {
  settings: Record<string, string>
  onSaved: () => void
}): React.JSX.Element {
  const { settings, onSaved } = props
  const [paper, setPaper] = useState(settings.pdf_paper === 'A4' ? 'A4' : 'A5')

  async function save(value: string): Promise<void> {
    setPaper(value)
    try {
      await saveSettings({ pdf_paper: value })
      toast.success(`Receipts will print as ${value}`)
      onSaved()
    } catch (err) {
      toast.error('Could not save', { description: err instanceof Error ? err.message : undefined })
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-[15px]">
          <Printer className="size-4" /> Receipts & PDF
        </CardTitle>
        <CardDescription>Paper size for delivery receipts (regular printer, not thermal).</CardDescription>
      </CardHeader>
      <CardContent>
        <Select value={paper} onValueChange={(v) => void save(v)}>
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="A5">A5 (compact)</SelectItem>
            <SelectItem value="A4">A4 (full page)</SelectItem>
          </SelectContent>
        </Select>
      </CardContent>
    </Card>
  )
}

// ---------------------------------------------------------------- sync

function SyncCard(): React.JSX.Element {
  const [url, setUrl] = useState('')
  const [key, setKey] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState<null | 'save' | 'test'>(null)
  const [hasConfig, setHasConfig] = useState(false)
  const [editing, setEditing] = useState(false)
  const runSync = useSyncModal((s) => s.run)
  const syncing = useSyncModal((s) => s.phase === 'running')
  // Once configured, lock the fields so the URL/key can't be nudged by accident.
  const locked = hasConfig && !editing

  useEffect(() => {
    ipc<{ url: string; key: string }>('sync:get-config').then((cfg) => {
      setUrl(cfg.url)
      setKey(cfg.key)
      setHasConfig(!!(cfg.url && cfg.key))
      setLoaded(true)
    })
  }, [])

  async function save(): Promise<void> {
    setBusy('save')
    try {
      await ipc<void, { url: string; key: string }>('sync:set-config', { url, key })
      setHasConfig(!!(url.trim() && key.trim()))
      setEditing(false)
      toast.success('Sync settings saved', {
        description: url && key ? 'The badge up top can now sync.' : 'Cloud sync is off (fields empty).'
      })
    } catch (err) {
      toast.error('Could not save', { description: err instanceof Error ? err.message : undefined })
    } finally {
      setBusy(null)
    }
  }

  async function cancelEdit(): Promise<void> {
    const cfg = await ipc<{ url: string; key: string }>('sync:get-config')
    setUrl(cfg.url)
    setKey(cfg.key)
    setEditing(false)
  }

  async function test(): Promise<void> {
    setBusy('test')
    try {
      const res = await ipc<{ ok: boolean; message: string }>('sync:test')
      if (res.ok) toast.success('Connection OK', { description: res.message })
      else toast.error('Connection problem', { description: res.message })
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-[15px]">
          <CloudCog className="size-4" /> Cloud sync (Supabase)
        </CardTitle>
        <CardDescription>
          Optional mirror for backups and the future investor website. The app is fully usable
          offline — sync just catches up when internet is available. Run{' '}
          <code className="bg-muted rounded px-1 py-0.5 text-[11px]">supabase/schema.sql</code> in
          your Supabase project first.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!loaded ? (
          <Skeleton className="h-24" />
        ) : (
          <>
            <Field label="Project URL">
              <Input
                placeholder="https://xxxx.supabase.co"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                disabled={locked}
              />
            </Field>
            <Field label="Service role key (keep private — stays on this PC only)">
              <Input
                type="password"
                placeholder="eyJhbGciOi…"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                disabled={locked}
              />
            </Field>
            {locked && (
              <p className="text-muted-foreground text-[11px]">
                Connection is locked to prevent accidental changes — click Edit to update it.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {locked ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setEditing(true)}
                  disabled={busy !== null}
                >
                  <Pencil className="size-4" /> Edit
                </Button>
              ) : (
                <>
                  <Button size="sm" onClick={() => void save()} disabled={busy !== null}>
                    <Save className="size-4" /> Save
                  </Button>
                  {hasConfig && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void cancelEdit()}
                      disabled={busy !== null}
                    >
                      Cancel
                    </Button>
                  )}
                </>
              )}
              <Button size="sm" variant="outline" onClick={() => void test()} disabled={busy !== null || !url || !key}>
                {busy === 'test' ? <RefreshCw className="size-4 animate-spin" /> : <CloudCog className="size-4" />}
                Test connection
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void runSync()}
                disabled={busy !== null || syncing || !url || !key}
              >
                <RefreshCw className={cn('size-4', syncing && 'animate-spin')} />
                Sync now
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

// ---------------------------------------------------------------- security

function SecurityCard(): React.JSX.Element {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [saving, setSaving] = useState(false)

  async function change(): Promise<void> {
    if (next.length < 4) {
      toast.error('PIN too short', { description: 'Your PIN must be at least 4 digits.' })
      return
    }
    if (next !== confirm) {
      toast.error('PINs do not match', { description: 'The new PIN and its confirmation differ.' })
      return
    }
    setSaving(true)
    try {
      await ipc<void, { current: string; next: string }>('auth:change-pin', { current, next })
      toast.success('PIN changed', { description: 'Use the new PIN next time you open the app.' })
      setCurrent('')
      setNext('')
      setConfirm('')
    } catch (err) {
      toast.error('Could not change PIN', {
        description: err instanceof Error ? err.message : undefined
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-[15px]">
          <KeyRound className="size-4" /> Security
        </CardTitle>
        <CardDescription>The PIN asked when the app opens. 4–8 digits.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-3 gap-3">
          <Field label="Current PIN">
            <Input type="password" inputMode="numeric" maxLength={8} value={current} onChange={(e) => setCurrent(e.target.value.replace(/\D/g, ''))} />
          </Field>
          <Field label="New PIN">
            <Input
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={next}
              aria-invalid={(next.length > 0 && next.length < 4) || undefined}
              onChange={(e) => setNext(e.target.value.replace(/\D/g, ''))}
            />
            {next.length > 0 && next.length < 4 && (
              <p className="text-destructive text-[11px]">PIN must be at least 4 digits.</p>
            )}
          </Field>
          <Field label="Repeat new PIN">
            <Input type="password" inputMode="numeric" maxLength={8} value={confirm} onChange={(e) => setConfirm(e.target.value.replace(/\D/g, ''))} />
          </Field>
        </div>
        <Button size="sm" onClick={() => void change()} disabled={saving || !current || next.length < 4}>
          <KeyRound className="size-4" /> Change PIN
        </Button>
      </CardContent>
    </Card>
  )
}

// ---------------------------------------------------------------- branding

function BrandingCard(): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-[15px]">
          <Paintbrush className="size-4" /> Branding & theme
        </CardTitle>
        <CardDescription>For the designer / developer.</CardDescription>
      </CardHeader>
      <CardContent className="text-muted-foreground space-y-2 text-[13px]">
        <p>
          Every color, font, radius, and shadow in this app comes from one file:{' '}
          <code className="bg-muted text-foreground rounded px-1 py-0.5 text-[11px]">
            src/renderer/src/styles/theme.css
          </code>
        </p>
        <p>
          To rebrand (halimbawa, to the website's fresh-green direction), edit the token values in
          that file — light and dark mode sets — and every screen follows. No component changes
          needed.
        </p>
        <p>Light/dark mode toggle is in the top bar; it remembers your choice.</p>
      </CardContent>
    </Card>
  )
}

function Field(props: { label: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <div className="space-y-1.5">
      <Label className="text-muted-foreground text-xs">{props.label}</Label>
      {props.children}
    </div>
  )
}
