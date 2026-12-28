import { FILE_LIMITS } from '@/config/appConfig'

export type FileValidationResult =
  | { ok: true }
  | { ok: false; code: 'too-large' | 'unsupported-type' | 'empty'; message: string }

function extensionOf(name: string): string {
  const idx = name.lastIndexOf('.')
  return idx === -1 ? '' : name.slice(idx).toLowerCase()
}

/**
 * Validates an uploaded photo against the product rules:
 * JPEG, PNG or WebP, at most 8 MB, non-empty.
 */
export function validateImageFile(file: File | null | undefined): FileValidationResult {
  if (!file || file.size === 0) {
    return { ok: false, code: 'empty', message: 'That file appears to be empty. Please choose a photo.' }
  }
  if (file.size > FILE_LIMITS.maxBytes) {
    const mb = (FILE_LIMITS.maxBytes / (1024 * 1024)).toFixed(0)
    return {
      ok: false,
      code: 'too-large',
      message: `Photos must be ${mb} MB or smaller. Yours is ${(file.size / (1024 * 1024)).toFixed(1)} MB.`,
    }
  }
  const mimeOk = (FILE_LIMITS.acceptedMimeTypes as readonly string[]).includes(file.type)
  const extOk = (FILE_LIMITS.acceptedExtensions as readonly string[]).includes(extensionOf(file.name))
  if (!mimeOk && !extOk) {
    return {
      ok: false,
      code: 'unsupported-type',
      message:
        'Unsupported format. Pawlift accepts JPEG, PNG and WebP photos. HEIC files should be converted first.',
    }
  }
  return { ok: true }
}
