import { useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { renderShareCardPng, scoreLabelForCard, sponsorLabelForCard } from '@/lib/image'
import type { ShareCard } from '@/types/domain'

/**
 * Renders the share card to a PNG on-device and shows it as an image.
 * The rendered blob doubles as the download/native-share artifact.
 */
export function ShareCardPreview({
  card,
  onBlob,
}: {
  card: ShareCard
  onBlob?: (blob: Blob | null) => void
}) {
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const lastUrlRef = useRef<string | null>(null)

  useEffect(() => {
    let cancelled = false
    let objectUrl: string | null = null
    setError(null)
    renderShareCardPng(card, {
      scoreLabel: scoreLabelForCard(card),
      sponsorLabel: sponsorLabelForCard(card),
    })
      .then((blob) => {
        if (cancelled) return
        objectUrl = URL.createObjectURL(blob)
        if (lastUrlRef.current) URL.revokeObjectURL(lastUrlRef.current)
        lastUrlRef.current = objectUrl
        setUrl(objectUrl)
        onBlob?.(blob)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setError(err instanceof Error ? err.message : 'The card could not be rendered.')
        onBlob?.(null)
      })
    return () => {
      cancelled = true
    }
    // Re-render whenever any card field changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card])

  useEffect(
    () => () => {
      if (lastUrlRef.current) URL.revokeObjectURL(lastUrlRef.current)
    },
    [],
  )

  if (error) {
    return (
      <div className="flex aspect-[4/5] w-full flex-col items-center justify-center rounded-lg border border-dashed border-accent/40 bg-accent-wash p-6 text-center">
        <p className="text-sm font-medium text-accent">Card preview unavailable</p>
        <p className="mt-1 text-[13px] text-ink-muted">{error}</p>
      </div>
    )
  }

  if (!url) {
    return (
      <div className="flex aspect-[4/5] w-full flex-col items-center justify-center rounded-lg border border-line bg-cream-deep/60" role="status" aria-live="polite">
        <Loader2 className="h-6 w-6 animate-spin text-ink-faint" aria-hidden />
        <p className="mt-3 text-sm text-ink-muted">Rendering card locally…</p>
      </div>
    )
  }

  return (
    <figure className="overflow-hidden rounded-lg border border-line bg-paper shadow-card">
      <img src={url} alt={`Share card ${card.id}${card.animalName ? ` for ${card.animalName}` : ''}`} className="aspect-[4/5] w-full object-cover" />
      <figcaption className="border-t border-line px-4 py-2.5 text-xs text-ink-faint">
        Rendered on-device at 1080×1350 · card {card.id}
      </figcaption>
    </figure>
  )
}
