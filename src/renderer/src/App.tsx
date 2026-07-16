import { useState } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Toaster } from '@/components/ui/sonner'
import { AppShell } from '@/components/layout/AppShell'
import { LockScreen } from '@/components/shared/LockScreen'
import DashboardPage from '@/pages/DashboardPage'
import InventoryPage from '@/pages/InventoryPage'
import ProductionPage from '@/pages/ProductionPage'
import ClientsPage from '@/pages/ClientsPage'
import ExpensesPage from '@/pages/ExpensesPage'
import PayrollPage from '@/pages/PayrollPage'
import InvestorsPage from '@/pages/InvestorsPage'
import ReportsPage from '@/pages/ReportsPage'
import SettingsPage from '@/pages/SettingsPage'

// dev/test escape hatch: ?unlocked=1 skips the PIN gate
const startUnlocked = new URLSearchParams(window.location.search).get('unlocked') === '1'

export default function App(): React.JSX.Element {
  const [unlocked, setUnlocked] = useState(startUnlocked)

  if (!unlocked) {
    return (
      <TooltipProvider delayDuration={200}>
        <LockScreen onUnlock={() => setUnlocked(true)} />
        <Toaster position="bottom-right" />
      </TooltipProvider>
    )
  }

  return (
    <TooltipProvider delayDuration={200}>
      <HashRouter>
        <Routes>
          <Route element={<AppShell onLock={() => setUnlocked(false)} />}>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/inventory" element={<InventoryPage />} />
            <Route path="/production" element={<ProductionPage />} />
            <Route path="/clients" element={<ClientsPage />} />
            <Route path="/expenses" element={<ExpensesPage />} />
            <Route path="/payroll" element={<PayrollPage />} />
            <Route path="/investors" element={<InvestorsPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Route>
        </Routes>
      </HashRouter>
      <Toaster position="bottom-right" />
    </TooltipProvider>
  )
}
