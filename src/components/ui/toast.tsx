import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, Info, TriangleAlert, X } from 'lucide-react'
import { newEntityId } from '@/lib/id'

export type ToastKind = 'info' | 'success' | 'warning' | 'error'

export interface Toast {
  id: string
  kind: ToastKind
  title: string
  detail?: string
}

interface ToastContextValue {
  showToast: (toast: Omit<Toast, 'id'>) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

const KIND_STYLES: Record<ToastKind, { icon: ReactNode; ring: string; iconColor: string }> = {
  info: { icon: <Info className="h-4 w-4" aria-hidden />, ring: 'border-line-strong', iconColor: 'text-ink-muted' },
  success: { icon: <CheckCircle2 className="h-4 w-4" aria-hidden />, ring: 'border-success/40', iconColor: 'text-success' },
  warning: { icon: <TriangleAlert className="h-4 w-4" aria-hidden />, ring: 'border-warn/50', iconColor: 'text-warn' },
  error: { icon: <TriangleAlert className="h-4 w-4" aria-hidden />, ring: 'border-accent/40', iconColor: 'text-accent' },
}

const AUTO_DISMISS_MS = 5200

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())

  const dismiss = useCallback((id: string) => {
    setToasts((list) => list.filter((t) => t.id !== id))
    const timer = timers.current.get(id)
    if (timer) {
      clearTimeout(timer)
      timers.current.delete(id)
    }
  }, [])

  const showToast = useCallback(
    (toast: Omit<Toast, 'id'>) => {
      const id = newEntityId('tst')
      setToasts((list) => [...list.slice(-3), { ...toast, id }])
      const timer = setTimeout(() => dismiss(id), AUTO_DISMISS_MS)
      timers.current.set(id, timer)
    },
    [dismiss],
  )

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        aria-live="polite"
        aria-label="Notifications"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-[70] flex flex-col items-center gap-2 px-4 pb-5 sm:items-end sm:px-6"
      >
        <AnimatePresence initial={false}>
          {toasts.map((toast) => {
            const styles = KIND_STYLES[toast.kind]
            return (
              <motion.div
                key={toast.id}
                role="status"
                initial={{ opacity: 0, y: 14, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.98 }}
                transition={{ duration: 0.22, ease: 'easeOut' }}
                className={`pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-md border bg-paper p-3.5 shadow-lift ${styles.ring}`}
              >
                <span className={`mt-0.5 shrink-0 ${styles.iconColor}`}>{styles.icon}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-ink">{toast.title}</p>
                  {toast.detail ? <p className="mt-0.5 text-sm leading-snug text-ink-muted">{toast.detail}</p> : null}
                </div>
                <button
                  type="button"
                  onClick={() => dismiss(toast.id)}
                  aria-label="Dismiss notification"
                  className="shrink-0 rounded-sm p-1 text-ink-faint transition-colors hover:bg-cream-deep hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </motion.div>
            )
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used inside ToastProvider')
  return ctx
}
