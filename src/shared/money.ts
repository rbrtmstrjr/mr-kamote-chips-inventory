/**
 * Money is ALWAYS stored as integer centavos (₱12.50 → 1250).
 * Percentages/shares are ALWAYS stored as basis points (10% → 1000 bps).
 * Never use floats for money or equity — these helpers are the only
 * conversion points between the integer domain and display strings.
 */

const pesoFormatter = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
})

const pesoWholeFormatter = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0
})

/** 1250 → "₱12.50" */
export function formatCentavos(centavos: number): string {
  return pesoFormatter.format(centavos / 100)
}

/** 5000000 → "₱50,000" (no decimals — for big round figures like tier minimums) */
export function formatCentavosWhole(centavos: number): string {
  return pesoWholeFormatter.format(centavos / 100)
}

/** "12.50" | "₱12.50" | "1,250.00" → integer centavos. Returns NaN if unparseable. */
export function parsePesosToCentavos(input: string): number {
  const cleaned = input.replace(/[₱,\s]/g, '')
  if (cleaned === '' || Number.isNaN(Number(cleaned))) return NaN
  return Math.round(Number(cleaned) * 100)
}

/** 12.5 (pesos as number, e.g. from a form) → 1250 centavos */
export function pesosToCentavos(pesos: number): number {
  return Math.round(pesos * 100)
}

/** 1250 → 12.5 — ONLY for feeding numeric form inputs, never for math */
export function centavosToPesos(centavos: number): number {
  return centavos / 100
}

/** 1000 bps → "10%" ; 1050 → "10.5%" */
export function formatBps(bps: number): string {
  const pct = bps / 100
  return `${Number.isInteger(pct) ? pct : pct.toFixed(2).replace(/\.?0+$/, '')}%`
}

/** 10 (%) → 1000 bps */
export function percentToBps(percent: number): number {
  return Math.round(percent * 100)
}

export function bpsToPercent(bps: number): number {
  return bps / 100
}

/**
 * Apply a bps share to an amount of centavos with banker's-safe integer math.
 * shareOfCentavos(100000, 500) → 5000 (5% of ₱1,000 = ₱50).
 * Uses floor so the sum of all shares never exceeds the base; remainders go to
 * the residual claimant (the owner) in distribution runs.
 */
export function shareOfCentavos(amountCentavos: number, bps: number): number {
  return Math.floor((amountCentavos * bps) / 10000)
}
