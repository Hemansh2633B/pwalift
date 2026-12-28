import type { ISODateString } from '@/types/domain'

const usdFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/** Formats an amount with a US$ style. Money in Pawlift is always simulated. */
export function formatUsd(amount: number): string {
  return usdFormatter.format(amount)
}

export function formatDate(iso: ISODateString): string {
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(iso))
}

export function formatDateTime(iso: ISODateString): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso))
}

/** Relative time like "2 min ago". Falls back to absolute date beyond 7 days. */
export function formatRelative(iso: ISODateString, now: number = Date.now()): string {
  const then = new Date(iso).getTime()
  const diffMs = now - then
  if (Number.isNaN(then) || diffMs < 0) return formatDate(iso)
  const minutes = Math.floor(diffMs / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} hr ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days} day${days === 1 ? '' : 's'} ago`
  return formatDate(iso)
}
