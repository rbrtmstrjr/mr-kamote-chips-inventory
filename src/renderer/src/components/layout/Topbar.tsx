import { useLocation, useNavigate } from 'react-router-dom'
import { Check, Moon, Plus, Sun, Monitor } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useUiStore, type ThemePreference } from '@/stores/ui'
import { SyncStatusBadge } from './SyncStatusBadge'
import { NAV_ITEMS } from './nav'

const QUICK_ADD: Array<{ label: string; to: string; hint?: string }> = [
  { label: 'New sale', to: '/clients?new=sale' },
  { label: 'New production batch', to: '/production?new=batch' },
  { label: 'New expense', to: '/expenses?new=expense' },
  { label: 'Record payroll', to: '/payroll?new=payroll' },
  { label: 'Stock-in raw materials', to: '/inventory?new=purchase' }
]

export function Topbar(): React.JSX.Element {
  const location = useLocation()
  const navigate = useNavigate()
  const { theme, setTheme } = useUiStore()

  const current = NAV_ITEMS.find((i) => location.pathname.startsWith(i.to))

  return (
    <header className="bg-background/95 flex h-14 shrink-0 items-center justify-between gap-4 border-b px-6 backdrop-blur">
      <div className="min-w-0 leading-tight">
        <h1 className="truncate text-[15px] font-semibold tracking-tight">
          {current?.label ?? 'Mr. Kamote Chips'}
        </h1>
        {current && (
          <p className="text-muted-foreground truncate text-[11.5px]">{current.description}</p>
        )}
      </div>

      <div className="flex items-center gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" className="gap-1.5">
              <Plus className="size-4" />
              Quick add
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>Create</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {QUICK_ADD.map((item) => (
              <DropdownMenuItem key={item.label} onClick={() => navigate(item.to)}>
                {item.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <SyncStatusBadge />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Change theme">
              {theme === 'dark' ? (
                <Moon className="size-4" />
              ) : theme === 'light' ? (
                <Sun className="size-4" />
              ) : (
                <Monitor className="size-4" />
              )}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {(
              [
                ['light', 'Light', Sun],
                ['dark', 'Dark', Moon],
                ['system', 'System', Monitor]
              ] as Array<[ThemePreference, string, typeof Sun]>
            ).map(([value, label, Icon]) => (
              <DropdownMenuItem key={value} onClick={() => setTheme(value)}>
                <Icon className="size-4" />
                {label}
                {theme === value && <Check className="text-muted-foreground ml-auto size-3.5" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
