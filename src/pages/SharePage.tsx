import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { BadgeCheck, Copy, Download, HandCoins, Share2, ShieldQuestion, Sparkles } from 'lucide-react'
import { ROUTES, SPONSOR_SHARE_USD, BOOST_TIERS_USD } from '@/config/appConfig'
import { downloadBlob } from '@/lib/image'
import { formatUsd } from '@/lib/format'
import { useDemoData } from '@/state/DemoDataProvider'
import { useToast } from '@/components/ui/toast'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Badge, DisclosureNote, EmptyState } from '@/components/ui/primitives'
import { ShareCardPreview } from '@/components/share/ShareCardPreview'
import { DocumentTitle } from '@/components/layout/DocumentTitle'
import type { ShareCardRecord } from '@/types/domain'

const MAX_MESSAGE_LENGTH = 180

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-line bg-paper px-4 py-3">
      <dt className="text-[13px] font-medium text-ink-muted">{label}</dt>
      <dd className="mt-1 font-display text-lg text-ink">{value}</dd>
    </div>
  )
}

export default function SharePage() {
  const { shareId } = useParams<{ shareId: string }>()
  const { service, revision } = useDemoData()
  const { showToast } = useToast()
  const card = useMemo(() => (shareId ? service.getShareCard(shareId) : null), [shareId, service, revision])
  const [messageDraft, setMessageDraft] = useState<string>(card?.message ?? '')
  const [blob, setBlob] = useState<Blob | null>(null)
  const [boosting, setBoosting] = useState(false)
  const blobRef = useRef<Blob | null>(null)
  blobRef.current = blob
  const [serverRecord, setServerRecord] = useState<ShareCardRecord | null>(null)
  useEffect(() => {
    const fetchRecord = service.getShareCardRecord?.bind(service)
    if (!shareId || !fetchRecord) return
    let cancelled = false
    void fetchRecord(shareId)
      .then((r) => {
        if (!cancelled) setServerRecord(r)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [shareId, service, revision])

  const ranked = service.getShelterRanking()
  const topShelter = ranked[0] ?? null
  const cardShelter = card ? service.getState().shelters.find((s) => s.id === card.shelterId) ?? null : null

  // Cross-device retrieval: when the card is not on this device, fetch its
  // server-side metadata (the photo itself stays on the owner's device).
  const [record, setRecord] = useState<ShareCardRecord | null>(null)
  const [recordFailed, setRecordFailed] = useState(false)
  useEffect(() => {
    const fetchRecord = service.getShareCardRecord?.bind(service)
    if (card || !shareId) {
      setRecord(null)
      setRecordFailed(false)
      return
    }
    if (!fetchRecord) {
      // Local demonstration mode: there is no server record to consult, so an
      // unknown identifier is simply not found.
      setRecord(null)
      setRecordFailed(true)
      return
    }
    let cancelled = false
    void fetchRecord(shareId)
      .then((r) => {
        if (cancelled) return
        setRecord(r)
        setRecordFailed(r === null)
      })
      .catch(() => {
        if (!cancelled) setRecordFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [card, shareId, service])

  if (!card || !shareId) {
    return (
      <div className="mx-auto max-w-shell px-4 py-16 sm:px-6 lg:px-8">
        <DocumentTitle title="Share card" />
        {record ? (
          <section aria-label="Share card record" className="mx-auto max-w-prose">
            <h1 className="font-display text-display-lg text-ink">Card {record.id}</h1>
            <p className="mt-3 text-[15px] leading-relaxed text-ink-muted">
              This card was created on another device, so its photograph stays on the owner's device — only the card's
              metadata is stored centrally. Here is the honest record:
            </p>
            <dl className="mt-6 grid gap-3 sm:grid-cols-2">
              <Meta label="Fundability estimate" value={record.score !== null ? `${Math.round(record.score)} / 100${record.scoreIsDemonstration ? ' · demonstration' : ''}` : 'Not scored'} />
              <Meta label="Linked simulated actions" value={String(record.confirmationCount)} />
              <Meta label="Created" value={new Date(record.createdAt).toLocaleDateString()} />
              <Meta label="Sponsor attribution" value={record.sponsorName ?? 'None yet'} />
            </dl>
            {record.message ? (
              <p className="mt-5 rounded-md border border-line bg-paper px-4 py-3 font-display text-[17px] italic text-ink-soft">
                “{record.message}”
              </p>
            ) : null}
            <p className="mt-5 text-[13px] text-ink-muted">
              Simulated fundraising only — no real funds are raised by this card.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <ButtonLink to={ROUTES.score}>Score a photo to create your own</ButtonLink>
              <ButtonLink to={ROUTES.ledger} variant="secondary">
                Open the ledger
              </ButtonLink>
            </div>
          </section>
        ) : (
          <EmptyState
            icon={<ShieldQuestion className="h-5 w-5" aria-hidden />}
            title={recordFailed ? 'Share card not found' : 'Looking up the card…'}
            body={
              recordFailed
                ? `No demonstration card with the identifier “${shareId}” exists yet. Cards are stored on the device that created them; their metadata is only recorded once the backend has seen them.`
                : 'Checking whether this card exists in the backend record…'
            }
            action={
              recordFailed ? (
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <ButtonLink to={ROUTES.score}>Score a photo to create one</ButtonLink>
                  <ButtonLink to={ROUTES.ledger} variant="secondary">
                    Open the ledger
                  </ButtonLink>
                </div>
              ) : undefined
            }
          />
        )}
      </div>
    )
  }

  const handleMessageSave = () => {
    const ok = service.updateShareCardMessage(shareId, messageDraft)
    if (ok) {
      showToast({ kind: 'success', title: 'Message updated', detail: 'The card re-renders with your new message.' })
    }
  }

  const handleDownload = () => {
    if (!blobRef.current) {
      showToast({ kind: 'warning', title: 'Still rendering', detail: 'Give the local render a moment, then try again.' })
      return
    }
    downloadBlob(blobRef.current, `pawlift-card-${card.id}.png`)
    showToast({ kind: 'success', title: 'Card downloaded', detail: 'Saved as a PNG from this device.' })
  }

  const handleNativeShare = async () => {
    const navigatorWithShare = navigator as Navigator & {
      canShare?: (data: ShareData) => boolean
    }
    if (!navigatorWithShare.share) {
      showToast({
        kind: 'info',
        title: 'Native sharing not supported here',
        detail: 'Use “Download PNG” or “Copy link” instead — both work everywhere.',
      })
      return
    }
    try {
      if (blobRef.current && navigatorWithShare.canShare?.({ files: [new File([blobRef.current], 'card.png', { type: 'image/png' })] })) {
        const file = new File([blobRef.current], `pawlift-card-${card.id}.png`, { type: 'image/png' })
        await navigatorWithShare.share({ files: [file], title: `Pawlift card ${card.id}`, text: card.message })
        return
      }
      await navigatorWithShare.share({ title: `Pawlift card ${card.id}`, text: `${window.location.origin}${ROUTES.share(card.id)}` })
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      showToast({ kind: 'warning', title: 'Sharing was interrupted', detail: 'You can download the card instead.' })
    }
  }

  const handleCopyLink = async () => {
    const url = `${window.location.origin}${ROUTES.share(card.id)}`
    try {
      await navigator.clipboard.writeText(url)
      showToast({ kind: 'success', title: 'Link copied', detail: url })
    } catch {
      showToast({
        kind: 'error',
        title: 'Clipboard unavailable',
        detail: 'Copy this link manually: ' + url,
      })
    }
  }

  const simulateBoost = async (amountUsd: number) => {
    setBoosting(true)
    try {
      const result = await service.createOwnerBoost({
        amountUsd,
        shelterId: 'transparent',
        shareCardId: card.id,
      })
      if (result.kind === 'created') {
        showToast({
          kind: 'info',
          title: `Simulated ${formatUsd(amountUsd)} boost recorded`,
          detail: `Queued for ${result.rankedShelter?.shelter.name ?? 'general care'}. This is a demonstration entry — not real money.`,
        })
      } else {
        showToast({ kind: 'error', title: 'Boost not created', detail: result.reason })
      }
    } finally {
      setBoosting(false)
    }
  }

  const simulateSponsorShare = async () => {
    setBoosting(true)
    try {
      const result = await service.createSponsorShare({
        shelterId: 'transparent',
        shareCardId: card.id,
      })
      if (result.kind === 'created') {
        service.attachSponsorToCard(card.id, result.entry.sponsorId ?? '')
        showToast({
          kind: 'info',
          title: `Sponsor share of ${formatUsd(SPONSOR_SHARE_USD)} simulated`,
          detail: `Queued from ${service.getState().sponsor.name} (demonstration sponsor) — not a payment.`,
        })
      } else if (result.kind === 'rejected') {
        showToast({
          kind: 'warning',
          title: 'Sponsor share rejected',
          detail: `${result.reason} The rejection is recorded transparently in the ledger.`,
        })
      } else {
        showToast({ kind: 'error', title: 'Sponsor share not created', detail: result.reason })
      }
    } finally {
      setBoosting(false)
    }
  }

  return (
    <div className="mx-auto max-w-shell px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <DocumentTitle title={`Share card ${card.id}`} />

      <header className="max-w-prose">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">Share card</p>
        <h1 className="mt-2 font-display text-display-lg text-ink">Turn the result into support</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-muted">
          The card is rendered on this device from your local photo copy — the original photograph is never uploaded.
          Sharing it is how simulated boosts and sponsor-backed actions are born.
        </p>
      </header>

      <div className="mt-8 grid gap-8 lg:grid-cols-[0.95fr_1.05fr] lg:items-start">
        <div>
          <ShareCardPreview card={card} onBlob={setBlob} />
          <div className="mt-4 flex flex-wrap gap-3">
            <Button onClick={handleDownload}>
              <Download className="h-4 w-4" aria-hidden />
              Download PNG
            </Button>
            <Button variant="secondary" onClick={() => void handleNativeShare()}>
              <Share2 className="h-4 w-4" aria-hidden />
              Share…
            </Button>
            <Button variant="secondary" onClick={() => void handleCopyLink()}>
              <Copy className="h-4 w-4" aria-hidden />
              Copy link
            </Button>
          </div>

          <div className="mt-6 rounded-lg border border-line bg-paper p-5">
            <label htmlFor="card-message" className="text-sm font-medium text-ink">
              Fundraising message
            </label>
            <p className="mt-1 text-[13px] text-ink-muted">Shown on the card in italics. Up to {MAX_MESSAGE_LENGTH} characters.</p>
            <textarea
              id="card-message"
              value={messageDraft}
              maxLength={MAX_MESSAGE_LENGTH}
              rows={3}
              onChange={(e) => setMessageDraft(e.target.value)}
              className="mt-3 w-full resize-none rounded-md border border-line-strong bg-cream-soft px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
              placeholder="Write a short, honest message…"
            />
            <div className="mt-3 flex items-center justify-between">
              <span className="text-xs text-ink-faint [font-variant-numeric:tabular-nums]">
                {messageDraft.length}/{MAX_MESSAGE_LENGTH}
              </span>
              <Button size="sm" variant="subtle" onClick={handleMessageSave} disabled={messageDraft.trim() === card.message}>
                Update message
              </Button>
            </div>
          </div>
        </div>

        <div className="space-y-5">
          {card.scoreIsDemonstration && card.score !== null && (
            <DisclosureNote>
              <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>
                The {Math.round(card.score)} / 100 estimate on this card comes from the demonstration heuristic, not the
                trained model. The card is labelled accordingly.
              </span>
            </DisclosureNote>
          )}

          <section aria-labelledby="destination" className="rounded-lg border border-line bg-paper p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 id="destination" className="font-display text-lg text-ink">
                Where support would go
              </h2>
              <Badge tone="muted">Transparent default</Badge>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              Boosts created from this card are directed to the top-ranked shelter under the published demonstration
              formula — currently{' '}
              <strong className="font-semibold text-ink">{cardShelter?.name ?? topShelter?.shelter.name ?? 'general care'}</strong>
              {topShelter ? <> (rank #{topShelter.rank}, score {topShelter.score})</> : null}.{' '}
              <Link to={ROUTES.shelter} className="font-medium text-accent hover:underline">
                Inspect the ranking
              </Link>
              .
            </p>
            <p className="mt-2 text-[13px] text-ink-faint">
              Formula: 45% mean need + 15% mean fundability gap + 25% spotlight fairness + 15% recent support deficit.
            </p>
          </section>

          <section aria-labelledby="boost" className="rounded-lg border border-line bg-paper p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 id="boost" className="font-display text-lg text-ink">Simulate a boost</h2>
              <Badge tone="warn">Simulated</Badge>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              A demonstration boost creates a pending ledger entry, resolved after a short simulated processing delay.
              It is never real money and never shown as funds received.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {BOOST_TIERS_USD.map((tier) => (
                <Button key={tier} variant={tier === 2 ? 'primary' : 'subtle'} disabled={boosting} onClick={() => simulateBoost(tier)}>
                  <HandCoins className="h-4 w-4" aria-hidden />
                  Boost {formatUsd(tier)}
                </Button>
              ))}
            </div>
            <p className="mt-3 text-xs text-ink-faint">Ledger status flow: pending → simulated · payer “Photo owner (visitor)”.</p>
          </section>

          <section aria-labelledby="confirmation" className="rounded-lg border border-line bg-paper p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 id="confirmation" className="font-display text-lg text-ink">Share confirmations</h2>
              <Badge tone="muted">{serverRecord?.confirmationCount ?? 0} simulated</Badge>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              {serverRecord?.sponsorName
                ? `Sponsor attribution recorded: ${serverRecord.sponsorName} (demonstration sponsor).`
                : 'No sponsor attribution recorded yet — simulated sponsor shares link themselves to this card.'}
            </p>
            <p className="mt-2 text-xs text-ink-faint">
              Every simulated boost or sponsor share created from this card increments the confirmation count in the backend record.
            </p>
          </section>

          <section aria-labelledby="sponsor" className="rounded-lg border line bg-paper p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 id="sponsor" className="font-display text-lg text-ink">Simulate a sponsor-backed share</h2>
              <Badge tone="warn">Simulated</Badge>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              {service.getState().sponsor.name} is a fictional demonstration sponsor with a{' '}
              {formatUsd(service.getState().sponsor.budgetStartUsd)} demo budget. Each share draws{' '}
              {formatUsd(SPONSOR_SHARE_USD)} from it; when the budget runs out, the action is <em>rejected</em> and the
              rejection stays visible in the ledger.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button variant="secondary" disabled={boosting} onClick={simulateSponsorShare}>
                <Sparkles className="h-4 w-4" aria-hidden />
                Simulate {formatUsd(SPONSOR_SHARE_USD)} sponsor share
              </Button>
              <span className="text-[13px] text-ink-muted [font-variant-numeric:tabular-nums]">
                Budget remaining: {formatUsd(service.getState().sponsor.budgetRemainingUsd)}
              </span>
            </div>
            <p className="mt-3 text-xs text-ink-faint">{service.getState().sponsor.disclosure}</p>
          </section>
        </div>
      </div>
    </div>
  )
}
