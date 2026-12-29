import { MAX_STORED_CARDS } from '@/config/appConfig'
import { newShareCardId } from '@/lib/id'
import type { ShareCard } from '@/types/domain'

/**
 * Device-local store for share cards.
 *
 * Cards intentionally live ONLY on the creating device: they embed the user's
 * downscaled photo copy, and keeping them local preserves the on-device
 * privacy guarantee (RISK-002 in docs/BUG_LOG.md). When the backend is active,
 * ledger entries still reference card ids — the link resolves on the owner's
 * device and shows the honest not-found state elsewhere.
 */

const OVERLAY_KEY = 'pwalift.cards.overlay.v1'

function load(storage: Storage = globalThis.localStorage): ShareCard[] {
  try {
    const raw = storage.getItem(OVERLAY_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (c): c is ShareCard =>
        typeof c === 'object' && c !== null && typeof (c as ShareCard).id === 'string' && typeof (c as ShareCard).imageDataUrl === 'string',
    )
  } catch {
    return []
  }
}

function save(cards: ShareCard[], storage: Storage = globalThis.localStorage): void {
  try {
    storage.setItem(OVERLAY_KEY, JSON.stringify(cards.slice(0, MAX_STORED_CARDS)))
  } catch {
    // Quota errors are non-fatal for cards in backend mode; drop silently but
    // keep the in-memory copy so the current session still works.
  }
}

export class ShareCardOverlay {
  private cards: ShareCard[]
  private listeners = new Set<() => void>()

  constructor() {
    this.cards = load()
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private notify(): void {
    for (const listener of this.listeners) listener()
  }

  create(input: {
    imageDataUrl: string
    imageAlt: string
    animalName: string | null
    species: ShareCard['species']
    score: number | null
    scoreIsDemonstration: boolean
    shelterId: string | null
    message: string
  }): ShareCard {
    const card: ShareCard = {
      id: newShareCardId(),
      createdAt: new Date().toISOString(),
      ...input,
      sponsorId: null,
    }
    this.cards = [card, ...this.cards].slice(0, MAX_STORED_CARDS)
    save(this.cards)
    this.notify()
    return card
  }

  get(id: string): ShareCard | null {
    return this.cards.find((c) => c.id === id) ?? null
  }

  /** Current cards, newest first. */
  list(): ShareCard[] {
    return [...this.cards]
  }

  updateMessage(id: string, message: string): boolean {
    const trimmed = message.trim().slice(0, 180)
    if (!this.cards.some((c) => c.id === id)) return false
    this.cards = this.cards.map((c) => (c.id === id ? { ...c, message: trimmed } : c))
    save(this.cards)
    this.notify()
    return true
  }

  attachSponsor(id: string, sponsorId: string): void {
    this.cards = this.cards.map((c) => (c.id === id ? { ...c, sponsorId } : c))
    save(this.cards)
    this.notify()
  }

  clear(): void {
    this.cards = []
    save(this.cards)
    this.notify()
  }
}
