const DEVICE_ID_KEY = 'pwalift.device.id'

/**
 * Stable pseudonymous device identifier for abuse controls.
 * This is a random UUID stored locally — it carries no personal information,
 * and clearing site data simply rotates it.
 */
export function getDeviceId(): string {
  try {
    const existing = globalThis.localStorage.getItem(DEVICE_ID_KEY)
    if (existing && /^[A-Za-z0-9_-]{8,64}$/.test(existing)) return existing
    const fresh = crypto.randomUUID()
    globalThis.localStorage.setItem(DEVICE_ID_KEY, fresh)
    return fresh
  } catch {
    // Storage unavailable: fall back to a per-session random id.
    const fallback = globalThis.sessionStorage?.getItem(DEVICE_ID_KEY)
    if (fallback) return fallback
    const fresh = `session-${crypto.randomUUID()}`
    try {
      globalThis.sessionStorage?.setItem(DEVICE_ID_KEY, fresh)
    } catch {
      // Nothing persistent available; a fresh id per call is acceptable.
    }
    return fresh
  }
}
