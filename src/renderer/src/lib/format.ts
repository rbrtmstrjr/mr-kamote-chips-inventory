import { format, parseISO } from 'date-fns'

export {
  formatCentavos,
  formatCentavosWhole,
  parsePesosToCentavos,
  pesosToCentavos,
  centavosToPesos,
  formatBps,
  percentToBps,
  bpsToPercent
} from '@shared/money'

/** ISO string → "Jan 5, 2026" */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  try {
    return format(parseISO(iso), 'MMM d, yyyy')
  } catch {
    return iso
  }
}

/** ISO string → "Jan 5, 2026 3:42 PM" */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  try {
    return format(parseISO(iso), 'MMM d, yyyy h:mm a')
  } catch {
    return iso
  }
}

/** Today as "yyyy-MM-dd" for date inputs */
export function todayInput(): string {
  return format(new Date(), 'yyyy-MM-dd')
}

const qtyFormatter = new Intl.NumberFormat('en-PH', { maximumFractionDigits: 2 })

export function formatQty(qty: number, unit?: string): string {
  return unit ? `${qtyFormatter.format(qty)} ${unit}` : qtyFormatter.format(qty)
}
