import { useCallback, useEffect, useRef, useState } from 'react'
import { Camera, ImagePlus, RotateCcw, ScanEye, UploadCloud } from 'lucide-react'
import { FILE_LIMITS } from '@/config/appConfig'
import { validateImageFile } from '@/lib/validation'
import { useToast } from '@/components/ui/toast'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'

export interface UploaderProps {
  /** Receives the selected file after validation. */
  onFileAccepted: (file: File) => void
  /** Loads a bundled sample photo instead of a user file. */
  onSampleSelected: (url: string, alt: string, name: string) => void
  /** Loads the currently prepared image back (replace flow keeps dataUrl). */
  onClear: () => void
  hasImage: boolean
  isBusy: boolean
}

const SAMPLES = [
  { url: '/images/sample-dim-cat.jpg', alt: 'Sample photo: dim indoor cat', name: 'dim-cat.jpg' },
  { url: '/images/animal-momo.jpg', alt: 'Sample photo: well-lit dog portrait', name: 'warm-dog.jpg' },
] as const

/**
 * Drag-and-drop + file picker + camera capture uploader.
 * Keyboard accessible: the dropzone is a button and input[type=file] is
 * triggered for keyboard users; camera uses getUserMedia when available.
 */
export function Uploader({ onFileAccepted, onSampleSelected, onClear, hasImage, isBusy }: UploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const cameraInputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const { showToast } = useToast()

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
  }, [])

  useEffect(() => () => stopCamera(), [stopCamera])

  const handleFile = useCallback(
    (file: File | undefined | null) => {
      if (!file) return
      const result = validateImageFile(file)
      if (!result.ok) {
        showToast({ kind: 'error', title: 'Photo not accepted', detail: result.message })
        return
      }
      onFileAccepted(file)
    },
    [onFileAccepted, showToast],
  )

  const openCamera = useCallback(async () => {
    setCameraError(null)
    if (!navigator.mediaDevices?.getUserMedia) {
      // Fallback: input capture="environment" opens the native camera app.
      cameraInputRef.current?.click()
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1600 } },
        audio: false,
      })
      streamRef.current = stream
      setCameraOpen(true)
    } catch {
      setCameraError(
        'The camera is unavailable — permission may be denied or the browser may block it in this context. You can still upload a photo file.',
      )
    }
  }, [])

  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current
      void videoRef.current.play().catch(() => undefined)
    }
  }, [cameraOpen])

  const captureFrame = useCallback(() => {
    const video = videoRef.current
    if (!video || !streamRef.current) return
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth || 1280
    canvas.height = video.videoHeight || 720
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    canvas.toBlob(
      (blob) => {
        if (!blob) return
        const file = new File([blob], `camera-capture-${Date.now()}.jpg`, { type: 'image/jpeg' })
        setCameraOpen(false)
        stopCamera()
        handleFile(file)
      },
      'image/jpeg',
      0.92,
    )
  }, [handleFile, stopCamera])

  const closeCamera = useCallback(() => {
    setCameraOpen(false)
    stopCamera()
  }, [stopCamera])

  return (
    <div>
      <div
        className={`relative rounded-lg border-2 border-dashed transition-colors ${
          dragging ? 'border-accent bg-accent-soft/60' : 'border-line-strong bg-paper hover:border-ink-faint'
        }`}
        onDragOver={(e) => {
          e.preventDefault()
          if (!isBusy) setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          if (isBusy) return
          const file = e.dataTransfer.files?.[0]
          handleFile(file)
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept={FILE_LIMITS.acceptedMimeTypes.join(',')}
          className="sr-only"
          id="photo-input"
          name="photo"
          onChange={(e) => {
            handleFile(e.target.files?.[0])
            e.target.value = ''
          }}
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          aria-hidden
          tabIndex={-1}
          onChange={(e) => {
            handleFile(e.target.files?.[0])
            e.target.value = ''
          }}
        />

        <div className="flex flex-col items-center px-6 py-12 text-center sm:py-14">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-cream-deep text-ink-soft" aria-hidden>
            <UploadCloud className="h-6 w-6" strokeWidth={1.8} />
          </span>
          <p className="mt-4 font-display text-xl text-ink">
            {hasImage ? 'Replace the photo' : 'Drag a photo here'}
          </p>
          <p className="mt-1.5 max-w-sm text-sm text-ink-muted">
            JPEG, PNG or WebP · up to {Math.round(FILE_LIMITS.maxBytes / (1024 * 1024))} MB. Processed entirely on this device.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Button
              variant="primary"
              disabled={isBusy}
              onClick={() => inputRef.current?.click()}
            >
              <ImagePlus className="h-4 w-4" aria-hidden />
              {hasImage ? 'Choose another photo' : 'Choose a photo'}
            </Button>
            <Button variant="secondary" disabled={isBusy} onClick={() => void openCamera()}>
              <Camera className="h-4 w-4" aria-hidden />
              Use camera
            </Button>
            {hasImage && (
              <Button variant="ghost" disabled={isBusy} onClick={onClear}>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                Start over
              </Button>
            )}
          </div>
          {cameraError ? (
            <p role="alert" className="mt-4 max-w-md rounded-md border border-accent/30 bg-accent-wash px-3.5 py-2.5 text-[13px] text-accent">
              {cameraError}
            </p>
          ) : null}
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3 text-sm text-ink-muted">
        <span className="inline-flex items-center gap-1.5 text-[13px]">
          <ScanEye className="h-3.5 w-3.5 text-ink-faint" aria-hidden />
          No photo of your own handy? Try a sample:
        </span>
        {SAMPLES.map((sample) => (
          <button
            key={sample.url}
            type="button"
            disabled={isBusy}
            onClick={() => onSampleSelected(sample.url, sample.alt, sample.name)}
            className="inline-flex items-center gap-2 rounded-md border border-line-strong bg-paper px-2.5 py-1.5 text-[13px] font-medium text-ink-soft transition-colors hover:border-ink-faint hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50"
          >
            <img src={sample.url} alt="" className="h-6 w-6 rounded-sm object-cover" aria-hidden />
            {sample.name}
          </button>
        ))}
      </div>

      <Modal
        open={cameraOpen}
        onClose={closeCamera}
        title="Camera capture"
        description="The frame is captured locally and treated like any other upload. Nothing leaves this device."
      >
        <div className="overflow-hidden rounded-md border border-line bg-ink/90">
          <video ref={videoRef} playsInline muted className="aspect-video w-full object-cover" aria-label="Live camera preview" />
        </div>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row-reverse">
          <Button variant="primary" onClick={captureFrame}>
            Capture photo
          </Button>
          <Button variant="secondary" onClick={closeCamera}>
            Cancel
          </Button>
        </div>
      </Modal>
    </div>
  )
}
