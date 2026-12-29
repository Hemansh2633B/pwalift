import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, FlaskConical, Loader2, WandSparkles, X } from 'lucide-react'
import { ROUTES } from '@/config/appConfig'
import { prepareImageFile } from '@/lib/image'
import { perceptualHash } from '@/lib/perceptualHash'
import { resolveScoringService } from '@/services/scoring/index'
import { apiClient, BACKEND_DISABLED } from '@/services/backend/apiClient'
import { setLastScoreEventId } from '@/services/remoteDemoDataService'
import type { PreparedImage, ScoreProgress, ScoreResult } from '@/services/scoring/types'
import { useDemoData } from '@/state/DemoDataProvider'
import { useToast } from '@/components/ui/toast'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Badge, DisclosureNote } from '@/components/ui/primitives'
import { Uploader } from '@/components/score/Uploader'
import { ConfidencePanel, DiagnosticsList, ModelStatusBar, ScoreDial, SuggestionsList } from '@/components/score/ScoreResultPanel'
import { DocumentTitle } from '@/components/layout/DocumentTitle'

type Stage = 'idle' | 'ready' | 'scoring' | 'done'

export default function ScorePage() {
  const navigate = useNavigate()
  const { service } = useDemoData()
  const { showToast } = useToast()
  const [stage, setStage] = useState<Stage>('idle')
  const [prepared, setPrepared] = useState<PreparedImage | null>(null)
  const [progress, setProgress] = useState<ScoreProgress | null>(null)
  const [result, setResult] = useState<ScoreResult | null>(null)
  const [disconnectedReason, setDisconnectedReason] = useState('')
  const [creatingCard, setCreatingCard] = useState(false)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => () => abortRef.current?.abort(), [])

  const acceptFile = useCallback(
    async (file: File) => {
      abortRef.current?.abort()
      setResult(null)
      setStage('ready')
      try {
        const img = await prepareImageFile(file, file.name)
        setPrepared(img)
      } catch (err) {
        setStage('idle')
        setPrepared(null)
        showToast({
          kind: 'error',
          title: 'Photo could not be processed',
          detail: err instanceof Error ? err.message : 'Unknown error while reading the file.',
        })
      }
    },
    [showToast],
  )

  const acceptSample = useCallback(
    async (url: string, _alt: string, name: string) => {
      try {
        const res = await fetch(url)
        const blob = await res.blob()
        const file = new File([blob], name, { type: blob.type || 'image/jpeg' })
        await acceptFile(file)
        showToast({
          kind: 'info',
          title: 'Sample photo loaded',
          detail: 'Bundled demonstration image — processed locally like any upload.',
        })
      } catch {
        showToast({ kind: 'error', title: 'Sample could not be loaded', detail: 'Please try uploading a photo instead.' })
      }
    },
    [acceptFile, showToast],
  )

  const runScoring = useCallback(async () => {
    if (!prepared) return
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setStage('scoring')
    setProgress({ phase: 'preparing', label: 'Preparing on-device analysis', ratio: 0.05 })
    try {
      const resolution = await resolveScoringService()
      setDisconnectedReason(resolution.disconnectedReason)
      const res = await resolution.scorer.score(prepared, setProgress, controller.signal)
      setResult(res)
      setStage('done')
      void reportScoreEvent(res, prepared)
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      setStage('ready')
      showToast({
        kind: 'error',
        title: 'Analysis failed',
        detail: err instanceof Error ? err.message : 'Unknown error during analysis.',
      })
    }
  }, [prepared, showToast])

  const createCard = useCallback(() => {
    if (!result || !prepared) return
    setCreatingCard(true)
    try {
      const topShelter = service.getShelterRanking()[0]
      const card = service.createShareCard({
        imageDataUrl: prepared.dataUrl,
        imageAlt: `Photo shared via Pawlift (${prepared.originalFileName})`,
        animalName: null,
        species: null,
        score: result.score,
        scoreIsDemonstration: result.source !== 'trained-model',
        shelterId: topShelter?.shelter.id ?? null,
        message: 'This photo could help a shelter animal find support.',
      })
      showToast({
        kind: 'success',
        title: 'Share card created',
        detail: `Card ${card.id} is ready to share.`,
      })
      navigate(ROUTES.share(card.id))
    } finally {
      setCreatingCard(false)
    }
  }, [result, prepared, service, navigate, showToast])

  /**
   * Telemetry for abuse controls (docs/API.md): sends only score metadata and a
   * 16-char on-device perceptual hash — the photo itself never leaves the device.
   * Fire-and-forget; failures never disturb the user experience.
   */
  const reportScoreEvent = useCallback(
    async (result: ScoreResult, image: PreparedImage): Promise<void> => {
      if (BACKEND_DISABLED) return
      try {
        const phash = await perceptualHash(image.dataUrl).catch(() => null)
        const res = await apiClient.scoreEvent({
          score: Math.round(result.score),
          source: result.source,
          engine: result.engine.kind,
          durationMs: result.durationMs,
          phash,
        })
        // Recorded so simulated sponsor shares can reference the verified score event.
        setLastScoreEventId(res.id)
      } catch {
        // Telemetry is best-effort by design.
      }
    },
    [],
  )

  const clearAll = useCallback(() => {
    abortRef.current?.abort()
    setPrepared(null)
    setResult(null)
    setProgress(null)
    setStage('idle')
  }, [])

  return (
    <div className="mx-auto max-w-shell px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <DocumentTitle title="Score a photo — Pawlift" />

      <header className="max-w-prose">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">Photo scoring</p>
        <h1 className="mt-2 font-display text-display-lg text-ink">What does this photo say?</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-muted">
          Pawlift measures focus, exposure, framing and colour to estimate how fundable a photograph is, then turns
          the result into concrete improvement suggestions.{' '}
          <strong className="font-semibold text-ink">Your photograph is processed on this device. It is not uploaded for model inference.</strong>
        </p>
      </header>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.1fr_0.9fr] lg:items-start">
        <section aria-label="Upload and analysis" className="space-y-5">
          <Uploader
            onFileAccepted={(file) => void acceptFile(file)}
            onSampleSelected={(url, alt, name) => void acceptSample(url, alt, name)}
            onClear={clearAll}
            hasImage={prepared !== null}
            isBusy={stage === 'scoring'}
          />

          {prepared && stage !== 'scoring' && (
            <div className="rounded-lg border border-line bg-paper p-4">
              <div className="flex items-start gap-4">
                <img
                  src={prepared.dataUrl}
                  alt={`Preview of ${prepared.originalFileName}, downscaled copy used for analysis`}
                  className="h-28 w-28 shrink-0 rounded-md border border-line object-cover sm:h-36 sm:w-36"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-medium text-ink">{prepared.originalFileName}</p>
                    <button
                      type="button"
                      onClick={clearAll}
                      aria-label="Remove photo"
                      className="rounded-sm p-1.5 text-ink-faint hover:bg-cream-deep hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <X className="h-4 w-4" aria-hidden />
                    </button>
                  </div>
                  <p className="mt-1 text-[13px] text-ink-muted [font-variant-numeric:tabular-nums]">
                    {prepared.width}×{prepared.height} px analysis copy · original stays on this device
                  </p>
                  <div className="mt-4">
                    <Button onClick={() => void runScoring()} size="md">
                      <WandSparkles className="h-4 w-4" aria-hidden />
                      {result ? 'Re-run analysis' : 'Run analysis'}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {stage === 'scoring' && progress && (
            <div className="rounded-lg border border-line bg-paper p-5" role="status" aria-live="polite">
              <div className="flex items-center gap-3">
                <Loader2 className="h-5 w-5 animate-spin text-accent" aria-hidden />
                <p className="text-sm font-medium text-ink">{progress.label}…</p>
              </div>
              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-cream-sunk">
                <div
                  className="h-full rounded-full bg-accent transition-all duration-300"
                  style={{ width: `${Math.round(progress.ratio * 100)}%` }}
                />
              </div>
              <p className="mt-2 text-xs text-ink-faint">Everything runs locally. Cancel anytime by leaving the page.</p>
            </div>
          )}
        </section>

        <section aria-label="Result" className="space-y-5">
          {stage !== 'done' && (
            <div className="rounded-lg border border-dashed border-line-strong bg-cream-deep/40 p-6">
              <h2 className="font-display text-lg text-ink">What you will get</h2>
              <ul className="mt-3 space-y-2 text-sm text-ink-muted">
                <li className="flex gap-2"><Badge tone="muted">0–100</Badge> A fundability estimate with its source labelled</li>
                <li className="flex gap-2"><Badge tone="muted">Diagnostics</Badge> Measured subscores you can verify</li>
                <li className="flex gap-2"><Badge tone="muted">Suggestions</Badge> Concrete photo improvements</li>
                <li className="flex gap-2"><Badge tone="muted">Honesty</Badge> Confidence only when actually calibrated</li>
              </ul>
              <DisclosureNote className="mt-4">
                <FlaskConical className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span>
                  The trained model is not connected in this deployment. Scores come from rule-based photo diagnostics
                  and are always labelled as a demonstration.
                </span>
              </DisclosureNote>
            </div>
          )}

          {result && (
            <div className="space-y-5">
              <ModelStatusBar result={result} disconnectedReason={disconnectedReason} />
              <div className="rounded-lg border border-line bg-paper p-6">
                <ScoreDial score={result.score} isDemonstration={result.source !== 'trained-model'} />
                <dl className="mt-5 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                  <Meta label="Processing time" value={`${result.durationMs} ms`} />
                  <Meta label="Engine" value={result.engine.label} />
                  <Meta label="Engine revision" value={`${result.engine.revision} (${result.engine.revisionAlgorithm})`} />
                  <Meta label="Model version" value={result.model.version ?? 'Not connected'} />
                  <Meta label="Model SHA-256" value={result.model.sha256 ? `${result.model.sha256.slice(0, 12)}…` : 'Not connected'} />
                  <Meta label="Result source" value={result.source} />
                </dl>
                <div className="mt-5 flex flex-wrap gap-3">
                  <Button onClick={createCard} disabled={creatingCard} size="lg">
                    Create share card
                    <ArrowRight className="h-4 w-4" aria-hidden />
                  </Button>
                  <ButtonLink to={ROUTES.about} variant="secondary" size="lg">
                    How scoring works
                  </ButtonLink>
                </div>
              </div>

              <div className="rounded-lg border border-line bg-cream-deep/40 p-6">
                <h2 className="font-display text-lg text-ink">Confidence</h2>
                <div className="mt-3">
                  <ConfidencePanel result={result} />
                </div>
              </div>

              <div className="rounded-lg border border-line bg-cream-deep/40 p-6">
                <h2 className="font-display text-lg text-ink">Measured diagnostics</h2>
                <p className="mt-1 text-[13px] text-ink-muted">
                  Every subscore comes from a documented mapping of a real measurement. Same photo in, same result out.
                </p>
                <div className="mt-4">
                  <DiagnosticsList result={result} />
                </div>
              </div>

              <div className="rounded-lg border border-line bg-cream-deep/40 p-6">
                <h2 className="font-display text-lg text-ink">Photo improvement suggestions</h2>
                <div className="mt-4">
                  <SuggestionsList result={result} />
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-cream-deep/60 px-3 py-2">
      <dt className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-faint">{label}</dt>
      <dd className="mt-0.5 truncate text-[13px] font-medium text-ink" title={value}>
        {value}
      </dd>
    </div>
  )
}
