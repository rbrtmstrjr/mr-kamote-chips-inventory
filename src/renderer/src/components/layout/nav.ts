import {
  LayoutDashboard,
  Boxes,
  CookingPot,
  Truck,
  ReceiptText,
  Wallet,
  HandCoins,
  BarChart3,
  Settings,
  type LucideIcon
} from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  description: string
  group: string
}

export const NAV_ITEMS: NavItem[] = [
  {
    to: '/dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    description: 'Business at a glance — sales, profit, stock health',
    group: 'Overview'
  },
  {
    to: '/inventory',
    label: 'Inventory',
    icon: Boxes,
    description: 'Raw materials, finished goods, and the movements ledger',
    group: 'Operations'
  },
  {
    to: '/production',
    label: 'Production',
    icon: CookingPot,
    description: 'Batches, yields, batch costs, and expiry tracking',
    group: 'Operations'
  },
  {
    to: '/clients',
    label: 'Sales & Clients',
    icon: Truck,
    description: 'Sales (pickup or delivery), receipts, clients, and utang',
    group: 'Operations'
  },
  {
    to: '/expenses',
    label: 'Expenses',
    icon: ReceiptText,
    description: 'Purchases and operating expenses by category',
    group: 'Operations'
  },
  {
    to: '/payroll',
    label: 'Payroll',
    icon: Wallet,
    description: 'Pay production workers and track their records (charged to Labor / Sahod)',
    group: 'Operations'
  },
  {
    to: '/investors',
    label: 'Investors',
    icon: HandCoins,
    description: 'Tiers, equity, monthly profit distribution, Mangyan fund',
    group: 'Capital'
  },
  {
    to: '/reports',
    label: 'Reports',
    icon: BarChart3,
    description: 'P&L, trends, and CSV exports',
    group: 'Insights'
  },
  {
    to: '/settings',
    label: 'Settings',
    icon: Settings,
    description: 'Business info, sharing percentages, sync, and security',
    group: 'System'
  }
]
