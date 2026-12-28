/** Application-wide constants. Single source of truth for product rules. */

export const APP_NAME = 'Pawlift'
export const APP_VERSION = '0.1.0-phase1'

export const ROUTES = {
  home: '/',
  score: '/score',
  ledger: '/ledger',
  shelter: '/shelter',
  about: '/about',
  share: (shareId: string) => `/share/${encodeURIComponent(shareId)}`,
} as const

export const FILE_LIMITS = {
  /** Hard upload limit: 8 MB. */
  maxBytes: 8 * 1024 * 1024,
  /** Accepted input formats. */
  acceptedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'] as const,
  acceptedExtensions: ['.jpg', '.jpeg', '.png', '.webp'] as const,
} as const

/** Longest edge of the downscaled, on-device copy used for analysis and cards. */
export const ANALYSIS_MAX_EDGE = 1280

export const BOOST_TIERS_USD = [2, 5, 10] as const
export const SPONSOR_SHARE_USD = 5

/** Entries stay 'pending' this long before the demo processor resolves them. */
export const PENDING_TTL_MS = 2500

/** Maximum number of share cards kept in local demo storage. */
export const MAX_STORED_CARDS = 8

export const STORAGE_KEY = 'pwalift.demo.state.v1'

export const LINKS = {
  repository: 'https://github.com/Hemansh2633B/pwalift',
} as const
