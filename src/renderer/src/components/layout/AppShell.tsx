import { Outlet } from 'react-router-dom'
import { SyncDialog } from '@/components/shared/SyncDialog'
import { Sidebar } from './Sidebar'
import { Topbar } from './Topbar'

export function AppShell({ onLock }: { onLock: () => void }): React.JSX.Element {
  return (
    <div className="flex h-full overflow-hidden">
      <Sidebar onLock={onLock} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[1400px] px-6 py-6">
            <Outlet />
          </div>
        </main>
      </div>
      <SyncDialog />
    </div>
  )
}
