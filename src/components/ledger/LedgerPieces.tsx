import type { LedgerEntry, LedgerEntryStatus, LedgerEntryType } from '@/types/domain'
import { getShelterById } from '@/data/lookup'
import { formatDateTime, formatUsd } from '@/lib/format'
import { Badge } from '@/components/ui/primitives'

export const STATUS_LABELS: Record<LedgerEntryStatus, string> = {
  pending: 'Pending',
  simulated: 'Simulated',
  rejected: 'Rejected',
}

export const TYPE_LABELS: Record<LedgerEntryType, string> = {
  'owner-boost': 'Owner boost',
  'sponsor-share': 'Sponsor share',
}

export function StatusBadge({ status }: { status: LedgerEntryStatus }) {
  switch (status) {
    case 'pending':
      return <Badge tone="warn">Pending · simulated queue</Badge>
    case 'simulated':
      return <Badge tone="outline">Simulated</Badge>
    case 'rejected':
      return <Badge tone="muted">Rejected</Badge>
  }
}

export function entryDestinationLabel(entry: LedgerEntry): string {
  if (entry.destination.kind === 'general-care') return 'General care pool'
  const shelter = getShelterById(entry.destination.shelterId)
  if (!shelter) return 'General care pool'
  return shelter.name
}

export function AmountCell({ entry }: { entry: LedgerEntry }) {
  return (
    <span className="inline-flex flex-col">
      <span className="font-display text-[17px] text-ink [font-variant-numeric:tabular-nums]">
        {entry.status === 'rejected' ? '—' : `+${formatUsd(entry.amountUsd)}`}
      </span>
      <span className="text-[11px] uppercase tracking-[0.06em] text-ink-faint">simulated</span>
    </span>
  )
}

export function EntryDateTime({ entry }: { entry: LedgerEntry }) {
  return (
    <span className="text-[13px] text-ink-muted [font-variant-numeric:tabular-nums]">
      {formatDateTime(entry.createdAt)}
    </span>
  )
}
