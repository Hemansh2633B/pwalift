import { ANALYSIS_MAX_EDGE } from '@/config/appConfig'
import type { PreparedImage } from '@/services/scoring/types'
import type { ShareCard } from '@/types/domain'
import { formatUsd } from '@/lib/format'
import { APP_NAME } from '@/config/appConfig'
import { getShelterById } from '@/data/lookup'

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('The photo could not be decoded. Please try a different JPEG, PNG or WebP image.'))
    img.src = src
  })
}

function readAsDataUrl(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('The file could not be read from this device.'))
    reader.readAsDataURL(file)
  })
}

function get2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D is not available in this browser.')
  return ctx
}

/**
 * Decodes the file fully on-device and produces a downscaled JPEG copy
 * (longest edge capped) used for analysis, preview and the share card.
 * The original file never leaves the browser.
 */
export async function prepareImageFile(file: File | Blob, originalFileName: string): Promise<PreparedImage> {
  const originalDataUrl = await readAsDataUrl(file)
  const img = await loadImageElement(originalDataUrl)
  const scale = Math.min(1, ANALYSIS_MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight))
  const width = Math.max(1, Math.round(img.naturalWidth * scale))
  const height = Math.max(1, Math.round(img.naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = get2d(canvas)
  ctx.drawImage(img, 0, 0, width, height)
  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.86),
    width,
    height,
    originalFileName,
  }
}

export function loadImageFromUrl(url: string): Promise<HTMLImageElement> {
  return loadImageElement(url)
}

/** Extracts raw RGBA pixels, downscaled for measurement. Pure data in/out for tests. */
export function extractPixels(
  img: HTMLImageElement,
  maxEdge = 512,
): { pixels: Uint8ClampedArray; width: number; height: number } {
  const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight))
  const width = Math.max(8, Math.round(img.naturalWidth * scale))
  const height = Math.max(8, Math.round(img.naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = get2d(canvas)
  ctx.drawImage(img, 0, 0, width, height)
  const data = ctx.getImageData(0, 0, width, height)
  return { pixels: data.data, width, height }
}

function roundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate
    } else {
      if (line) lines.push(line)
      line = word
      if (lines.length === maxLines) break
    }
  }
  if (line && lines.length < maxLines) lines.push(line)
  if (lines.length === maxLines) {
    const last = lines[maxLines - 1]
    if (ctx.measureText(last).width > maxWidth) {
      lines[maxLines - 1] = last.slice(0, Math.max(0, last.length - 3)).trimEnd() + '…'
    }
  }
  return lines
}

export interface RenderShareCardOptions {
  /** Score line override, e.g. "Fundability estimate 64 / 100 · demonstration". */
  scoreLabel: string | null
  /** Sponsor attribution line, already labelled as demonstration. */
  sponsorLabel: string | null
}

/**
 * Renders the share card as a 1080×1350 PNG entirely on-device.
 * The card uses the already-downscaled local copy; the original photo is
 * never uploaded anywhere.
 */
export async function renderShareCardPng(card: ShareCard, options: RenderShareCardOptions): Promise<Blob> {
  await document.fonts.ready
  const W = 1080
  const H = 1350
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = get2d(canvas)

  // Warm cream field
  ctx.fillStyle = '#F6F1E8'
  ctx.fillRect(0, 0, W, H)

  // Brand row
  const pad = 72
  ctx.fillStyle = '#9C3B2E'
  // small paw mark (drawn, not an image asset)
  const pawX = pad
  const pawY = 84
  ctx.beginPath()
  ctx.ellipse(pawX - 22, pawY - 18, 11, 14, -0.3, 0, Math.PI * 2)
  ctx.ellipse(pawX + 10, pawY - 20, 11, 14, 0.3, 0, Math.PI * 2)
  ctx.ellipse(pawX - 40, pawY - 2, 10, 13, -0.7, 0, Math.PI * 2)
  ctx.ellipse(pawX + 28, pawY - 2, 10, 13, 0.7, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.ellipse(pawX - 6, pawY + 26, 26, 22, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#1C1915'
  ctx.font = '600 34px "Inter Variable", system-ui, sans-serif'
  ctx.letterSpacing = '6px'
  ctx.textBaseline = 'middle'
  ctx.fillText(APP_NAME.toUpperCase(), pawX + 62, pawY + 4)
  ctx.letterSpacing = '0px'

  // Photo
  const photoX = pad
  const photoY = 170
  const photoW = W - pad * 2
  const photoH = 720
  const img = await loadImageFromUrl(card.imageDataUrl)
  ctx.save()
  roundedRectPath(ctx, photoX, photoY, photoW, photoH, 18)
  ctx.clip()
  const scale = Math.max(photoW / img.naturalWidth, photoH / img.naturalHeight)
  const dw = img.naturalWidth * scale
  const dh = img.naturalHeight * scale
  ctx.drawImage(img, photoX + (photoW - dw) / 2, photoY + (photoH - dh) / 2, dw, dh)
  ctx.restore()
  ctx.strokeStyle = '#E2D9C8'
  ctx.lineWidth = 2
  roundedRectPath(ctx, photoX, photoY, photoW, photoH, 18)
  ctx.stroke()

  // Title / score
  ctx.textBaseline = 'alphabetic'
  let cursorY = photoY + photoH + 92
  ctx.fillStyle = '#1C1915'
  ctx.font = '560 64px "Fraunces Variable", Georgia, serif'
  const title = card.animalName ?? 'A photo with a purpose'
  ctx.fillText(title, pad, cursorY)

  if (options.scoreLabel) {
    cursorY += 58
    ctx.fillStyle = '#78705F'
    ctx.font = '480 30px "Inter Variable", system-ui, sans-serif'
    ctx.fillText(options.scoreLabel, pad, cursorY)
  }

  // Shelter line
  const shelter = card.shelterId ? getShelterById(card.shelterId) : null
  if (shelter) {
    cursorY += 54
    ctx.fillStyle = '#4C463C'
    ctx.font = '520 32px "Inter Variable", system-ui, sans-serif'
    ctx.fillText(`Support directed to ${shelter.name} · ${shelter.city}`, pad, cursorY)
  }

  // Message
  if (card.message.trim().length > 0) {
    cursorY += 62
    ctx.fillStyle = '#1C1915'
    ctx.font = 'italic 470 36px "Fraunces Variable", Georgia, serif'
    const lines = wrapText(ctx, `“${card.message.trim()}”`, W - pad * 2, 3)
    for (const line of lines) {
      ctx.fillText(line, pad, cursorY)
      cursorY += 52
    }
  }

  // Sponsor attribution
  if (options.sponsorLabel) {
    cursorY += 8
    ctx.fillStyle = '#8A5A19'
    ctx.font = '500 28px "Inter Variable", system-ui, sans-serif'
    ctx.fillText(options.sponsorLabel, pad, Math.min(cursorY, H - 210))
  }

  // Footer
  ctx.fillStyle = '#A79D8A'
  ctx.font = '460 26px "Inter Variable", system-ui, sans-serif'
  ctx.fillText(`Card ${card.id}`, pad, H - 108)
  ctx.fillText(
    'Simulated fundraising prototype — no real funds are raised by this card.',
    pad,
    H - 66,
  )

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(new Error('The card could not be encoded as a PNG.'))
      },
      'image/png',
    )
  })
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 4000)
}

export function scoreLabelForCard(card: ShareCard): string | null {
  if (card.score === null) return null
  if (card.scoreIsDemonstration) {
    return `Fundability estimate ${Math.round(card.score)} / 100 · demonstration heuristic`
  }
  return `Fundability estimate ${Math.round(card.score)} / 100 · trained model`
}

export function sponsorLabelForCard(card: ShareCard): string | null {
  if (!card.sponsorId) return null
  return `Sponsor share of ${formatUsd(5)} simulated — The Warm Paws Collective (demonstration sponsor)`
}
