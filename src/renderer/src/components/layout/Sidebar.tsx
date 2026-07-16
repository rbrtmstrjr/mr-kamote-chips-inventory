import { NavLink } from 'react-router-dom'
import { LogOut, Sprout } from 'lucide-react'
import { cn } from '@/lib/utils'
import { NAV_ITEMS } from './nav'

const GROUP_ORDER = ['Overview', 'Operations', 'Capital', 'Insights', 'System']

export function Sidebar({ onLock }: { onLock: () => void }): React.JSX.Element {
  return (
    <aside className="bg-sidebar text-sidebar-foreground flex h-full w-60 shrink-0 flex-col border-r border-sidebar-border">
      {/* Brand */}
      <div className="flex items-center gap-3 px-5 pt-6 pb-5">
        <div className="bg-sidebar-primary text-sidebar-primary-foreground flex size-9 items-center justify-center rounded-lg shadow-sm">
          <Sprout className="size-5" strokeWidth={2.2} />
        </div>
        <div className="leading-tight">
          <p className="font-display text-[15px] font-semibold tracking-tight">Mr. Kamote Chips</p>
          <p className="text-sidebar-foreground/75 text-[11px]">Inventory & Investors</p>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-4 overflow-y-auto px-3 pb-4">
        {GROUP_ORDER.map((group) => {
          const items = NAV_ITEMS.filter((i) => i.group === group)
          if (items.length === 0) return null
          return (
            <div key={group}>
              <p className="text-sidebar-foreground/55 px-2 pb-1.5 text-[10.5px] font-medium tracking-widest uppercase">
                {group}
              </p>
              <ul className="space-y-0.5">
                {items.map((item) => (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      className={({ isActive }) =>
                        cn(
                          'group flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors',
                          'focus-visible:ring-sidebar-ring focus-visible:ring-2 focus-visible:outline-none',
                          isActive
                            ? 'bg-sidebar-accent text-sidebar-accent-foreground shadow-xs'
                            : 'text-sidebar-foreground/85 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground'
                        )
                      }
                    >
                      <item.icon className="size-4 shrink-0" strokeWidth={2} />
                      <span className="truncate">{item.label}</span>
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </nav>

      {/* Footer */}
      <div className="border-sidebar-border space-y-2 border-t px-3 py-3">
        <button
          type="button"
          onClick={onLock}
          className="group text-sidebar-foreground/85 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground focus-visible:ring-sidebar-ring flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none"
        >
          <LogOut className="size-4 shrink-0" strokeWidth={2} />
          <span>Log out</span>
        </button>
        <p className="text-sidebar-foreground/65 px-2.5 text-[11px]">Offline-first · single owner</p>
      </div>
    </aside>
  )
}
