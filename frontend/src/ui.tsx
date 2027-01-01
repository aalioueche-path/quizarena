import { Moon, Sun, X } from 'lucide-react'
import { ReactNode, useEffect, useState } from 'react'

export type ThemeMode = 'light' | 'dark' | 'system'

export function applyTheme(mode: ThemeMode) {
  const prefersDark = window.matchMedia?.(
    '(prefers-color-scheme: dark)',
  ).matches
  const isDark = mode === 'dark' || (mode === 'system' && prefersDark)
  document.documentElement.classList.toggle('dark', isDark)
  localStorage.setItem('theme', mode)
}

export function getStoredTheme(): ThemeMode {
  const raw = localStorage.getItem('theme')
  if (raw === 'dark' || raw === 'system') return raw
  return 'light'
}

export function ThemeToggle() {
  const [dark, setDark] = useState(() => {
    const mode = getStoredTheme()
    const prefersDark = window.matchMedia?.(
      '(prefers-color-scheme: dark)',
    ).matches
    return mode === 'dark' || (mode === 'system' && prefersDark)
  })
  useEffect(() => {
    applyTheme(dark ? 'dark' : 'light')
  }, [dark])
  return (
    <button
      type="button"
      className="grid size-11 cursor-pointer place-items-center rounded-xl transition hover:bg-slate-200/70 dark:hover:bg-slate-700/70"
      aria-label={dark ? 'Use light theme' : 'Use dark theme'}
      onClick={() => setDark(!dark)}
    >
      {dark ? <Sun className="size-5" /> : <Moon className="size-5" />}
    </button>
  )
}

export function Badge({
  children,
  tone = 'indigo',
}: {
  children: ReactNode
  tone?: 'indigo' | 'emerald' | 'red' | 'amber' | 'slate' | 'violet'
}) {
  const styles = {
    indigo:
      'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200',
    violet:
      'bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-200',
    emerald:
      'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200',
    red: 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-200',
    amber:
      'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200',
    slate:
      'bg-slate-100 text-slate-700 dark:bg-slate-700/80 dark:text-slate-200',
  }
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${styles[tone]}`}
    >
      {children}
    </span>
  )
}

export function statusTone(
  status: string,
): 'emerald' | 'amber' | 'slate' | 'indigo' | 'red' {
  switch (status.toUpperCase()) {
    case 'PUBLISHED':
    case 'AVAILABLE':
    case 'ACTIVE':
    case 'SUBMITTED':
    case 'EASY':
      return 'emerald'
    case 'DRAFT':
    case 'MEDIUM':
    case 'IN_PROGRESS':
    case 'PARTIAL':
      return 'amber'
    case 'SCHEDULED':
      return 'indigo'
    case 'CLOSED':
    case 'ARCHIVED':
    case 'INACTIVE':
    case 'EXPIRED':
    case 'HARD':
      return 'red'
    case 'ADMIN':
      return 'indigo'
    default:
      return 'slate'
  }
}

export function CountUp({ to }: { to: number }) {
  const [value, setValue] = useState(0)
  useEffect(() => {
    let step = 0
    const timer = setInterval(() => {
      step += 1
      setValue(Math.round((to * step) / 20))
      if (step === 20) clearInterval(timer)
    }, 25)
    return () => clearInterval(timer)
  }, [to])
  return <>{value}</>
}

export function ErrorBanner({ text }: { text?: string }) {
  if (!text) return null
  return (
    <p
      role="alert"
      className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
    >
      {text}
    </p>
  )
}

export function getPasswordError(password: string): string {
  if (password.length < 8) return 'Password must be at least 8 characters long.'
  if (
    !/[A-Z]/.test(password) ||
    !/[a-z]/.test(password) ||
    !/\d/.test(password) ||
    !/[^A-Za-z0-9]/.test(password)
  ) {
    return 'Password must include uppercase, lowercase, a number, and a symbol.'
  }
  return ''
}

export function PasswordStrength({ password }: { password: string }) {
  const score = [/.{8}/, /[A-Z]/, /[a-z]/, /\d/, /[^A-Za-z0-9]/].filter((r) =>
    r.test(password),
  ).length
  return (
    <div>
      <meter
        className="w-full"
        aria-label="Password strength"
        min={0}
        max={5}
        low={2}
        high={4}
        optimum={5}
        value={score}
      />
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Use 8+ characters with uppercase, lowercase, numbers, and symbols.
      </p>
    </div>
  )
}

export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds))
  const days = Math.floor(s / 86400)
  const hours = Math.floor((s % 86400) / 3600)
  const mins = Math.floor((s % 3600) / 60)
  const secs = s % 60
  if (days > 0) return `${days}d ${hours}h ${mins}m`
  if (hours > 0) return `${hours}h ${mins}m ${secs}s`
  return `${mins}m ${String(secs).padStart(2, '0')}s`
}

export function Countdown({
  targetIso,
  label,
  onExpire,
}: {
  targetIso: string
  label: string
  onExpire?: () => void
}) {
  const [left, setLeft] = useState(() =>
    Math.max(
      0,
      Math.floor((new Date(targetIso).getTime() - Date.now()) / 1000),
    ),
  )
  useEffect(() => {
    const target = new Date(targetIso).getTime()
    const tick = () => {
      const next = Math.max(0, Math.floor((target - Date.now()) / 1000))
      setLeft(next)
      if (next === 0 && onExpire) onExpire()
    }
    tick()
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
  }, [targetIso, onExpire])
  return (
    <span className="tabular-nums">
      {label} {formatCountdown(left)}
    </span>
  )
}

export function SuccessBanner({ text }: { text?: string }) {
  if (!text) return null
  return (
    <p
      role="status"
      className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
    >
      {text}
    </p>
  )
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="card flex flex-col items-center gap-2 py-10 text-center">
      <p className="text-lg font-semibold">{title}</p>
      {description && (
        <p className="max-w-md text-sm text-slate-600 dark:text-slate-300">
          {description}
        </p>
      )}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  danger = false,
  onConfirm,
  onCancel,
}: {
  open: boolean
  title: string
  message: string
  confirmLabel?: string
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onCancel])

  if (!open) return null
  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onClick={onCancel}
    >
      <div
        className="card rise w-full max-w-md space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="confirm-dialog-title" className="text-xl font-extrabold">
            {title}
          </h2>
          <button
            type="button"
            className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700"
            aria-label="Close dialog"
            onClick={onCancel}
          >
            <X className="size-5" />
          </button>
        </div>
        <p className="text-sm text-slate-600 dark:text-slate-300">{message}</p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className={danger ? 'btn-danger' : 'btn'}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
