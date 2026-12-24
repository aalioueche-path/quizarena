import { Plus, X } from 'lucide-react'
import { FormEvent, useEffect, useState } from 'react'
import { api, message, useGet } from '../api'
import { Table } from '../table'
import {
  Badge,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  statusTone,
  SuccessBanner,
} from '../ui'

type AdminUser = {
  id: number
  full_name: string
  email: string
  role: 'ADMIN' | 'TEACHER' | 'STUDENT'
  is_active: boolean
  created_at: string | null
  is_me: boolean
}
type AdminQuiz = {
  id: number
  title: string
  description: string
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'
  owner_id: number
  owner_name: string
  owner_email: string
  duration_minutes: number
  selection_mode: string
  questions: number
  attempts: number
}
type PlatformConfig = {
  platform_name: string
  allow_registration: boolean
  default_duration_minutes: number
  default_passing_percent: number
  default_wrong_points: number
  default_margin_seconds: number
  default_show_corrections: boolean
  updated_at?: string | null
}

export function AdminUsers() {
  const [roleFilter, setRoleFilter] = useState('')
  const [search, setSearch] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [confirmState, setConfirmState] = useState<{
    title: string
    message: string
    label: string
    danger?: boolean
    run: () => Promise<void>
  } | null>(null)

  const query = new URLSearchParams()
  if (roleFilter) query.set('role', roleFilter)
  if (search.trim()) query.set('search', search.trim())
  const qs = query.toString()
  const list = useGet<AdminUser[]>(`/api/admin/users${qs ? `?${qs}` : ''}`)

  async function createTeacher(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const body = Object.fromEntries(new FormData(form))
    setError('')
    setNotice('')
    try {
      await api.post('/api/admin/users', body)
      form.reset()
      setShowCreate(false)
      setNotice('Account created successfully.')
      list.reload()
    } catch (err) {
      setError(message(err))
    }
  }

  async function updateUser(
    u: AdminUser,
    patch: { role?: string; is_active?: boolean },
    okText: string,
  ) {
    setError('')
    setNotice('')
    try {
      await api.put(`/api/admin/users/${u.id}`, patch)
      setNotice(okText)
      list.reload()
    } catch (err) {
      setError(message(err))
    } finally {
      setConfirmState(null)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold">User management</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Create teacher accounts, update roles, and activate or deactivate
            users.
          </p>
        </div>
        <button
          type="button"
          className="btn"
          onClick={() => setShowCreate(!showCreate)}
        >
          {showCreate ? <X className="size-4" /> : <Plus className="size-4" />}
          {showCreate ? 'Close form' : 'Create teacher'}
        </button>
      </div>

      <ErrorBanner text={error || list.error} />
      <SuccessBanner text={notice} />

      {showCreate && (
        <form onSubmit={createTeacher} className="card rise space-y-4">
          <h2 className="text-lg font-extrabold">Create account</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium">
              Full name
              <input
                className="input mt-1"
                name="full_name"
                required
                minLength={2}
              />
            </label>
            <label className="block text-sm font-medium">
              Email
              <input
                className="input mt-1"
                name="email"
                type="email"
                required
              />
            </label>
            <label className="block text-sm font-medium">
              Temporary password
              <input
                className="input mt-1"
                name="password"
                type="password"
                required
                minLength={8}
              />
            </label>
            <label className="block text-sm font-medium">
              Role
              <select className="input mt-1" name="role" defaultValue="TEACHER">
                <option value="TEACHER">Teacher</option>
                <option value="STUDENT">Student</option>
                <option value="ADMIN">Admin</option>
              </select>
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setShowCreate(false)}
            >
              Cancel
            </button>
            <button className="btn">Create account</button>
          </div>
        </form>
      )}

      <div className="card grid gap-3 sm:grid-cols-2">
        <input
          className="input"
          placeholder="Search by name or email…"
          aria-label="Search users"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="input"
          aria-label="Filter by role"
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
        >
          <option value="">All roles</option>
          <option value="STUDENT">Students</option>
          <option value="TEACHER">Teachers</option>
          <option value="ADMIN">Admins</option>
        </select>
      </div>

      {list.loading && !list.data ? (
        <div className="card h-40 animate-pulse" />
      ) : (
        <Table
          head={['Name', 'Email', 'Role', 'Status', 'Actions']}
          rows={(list.data || []).map((u) => [
            <span className="font-medium">
              {u.full_name}
              {u.is_me && (
                <span className="ml-1.5 text-xs text-slate-500">(you)</span>
              )}
            </span>,
            u.email,
            <select
              className="input min-h-9 w-auto py-1 text-sm"
              aria-label={`Role for ${u.full_name}`}
              disabled={u.is_me}
              value={u.role}
              onChange={(e) => {
                const nextRole = e.target.value
                setConfirmState({
                  title: 'Change user role?',
                  message: `Change ${u.full_name}'s role from ${u.role} to ${nextRole}?`,
                  label: 'Update role',
                  run: () =>
                    updateUser(
                      u,
                      { role: nextRole },
                      `${u.full_name} is now a ${nextRole.toLowerCase()}.`,
                    ),
                })
              }}
            >
              <option value="STUDENT">Student</option>
              <option value="TEACHER">Teacher</option>
              <option value="ADMIN">Admin</option>
            </select>,
            <Badge tone={u.is_active ? 'emerald' : 'red'}>
              {u.is_active ? 'active' : 'inactive'}
            </Badge>,
            <button
              type="button"
              disabled={u.is_me}
              className={`${u.is_active ? 'btn-secondary text-red-600 dark:text-red-400' : 'btn'} min-h-9 px-3 text-sm`}
              onClick={() =>
                setConfirmState({
                  title: u.is_active
                    ? 'Deactivate account?'
                    : 'Reactivate account?',
                  message: u.is_active
                    ? `${u.full_name} will be signed out and unable to log in.`
                    : `${u.full_name} will regain access to the platform.`,
                  label: u.is_active ? 'Deactivate' : 'Activate',
                  danger: u.is_active,
                  run: () =>
                    updateUser(
                      u,
                      { is_active: !u.is_active },
                      `${u.full_name}'s account was ${u.is_active ? 'deactivated' : 'activated'}.`,
                    ),
                })
              }
            >
              {u.is_active ? 'Deactivate' : 'Activate'}
            </button>,
          ])}
        />
      )}

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        message={confirmState?.message || ''}
        confirmLabel={confirmState?.label}
        danger={confirmState?.danger}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => confirmState?.run()}
      />
    </div>
  )
}

export function AdminQuizzes() {
  const [statusFilter, setStatusFilter] = useState('')
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [confirmState, setConfirmState] = useState<{
    quiz: AdminQuiz
    nextStatus: 'ARCHIVED' | 'DRAFT' | 'PUBLISHED'
  } | null>(null)

  const query = new URLSearchParams()
  if (statusFilter) query.set('status', statusFilter)
  if (search.trim()) query.set('search', search.trim())
  const qs = query.toString()
  const list = useGet<AdminQuiz[]>(`/api/admin/quizzes${qs ? `?${qs}` : ''}`)

  async function applyStatus() {
    if (!confirmState) return
    const { quiz, nextStatus } = confirmState
    setError('')
    setNotice('')
    try {
      await api.put(`/api/admin/quizzes/${quiz.id}/status`, {
        status: nextStatus,
      })
      setNotice(`"${quiz.title}" is now ${nextStatus.toLowerCase()}.`)
      list.reload()
    } catch (err) {
      setError(message(err))
    } finally {
      setConfirmState(null)
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl font-extrabold">Admin quizzes</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Inspect quiz ownership across the university and archive inappropriate
          content.
        </p>
      </div>

      <ErrorBanner text={error || list.error} />
      <SuccessBanner text={notice} />

      <div className="card grid gap-3 sm:grid-cols-2">
        <input
          className="input"
          placeholder="Search by quiz title or instructor…"
          aria-label="Search quizzes"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="input"
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">All statuses</option>
          <option value="DRAFT">Draft</option>
          <option value="PUBLISHED">Published</option>
          <option value="ARCHIVED">Archived</option>
        </select>
      </div>

      {list.loading && !list.data ? (
        <div className="card h-40 animate-pulse" />
      ) : list.data?.length === 0 ? (
        <EmptyState
          title="No quizzes found"
          description="Try clearing your search or status filter."
        />
      ) : (
        <Table
          head={['Title', 'Owner', 'Questions', 'Attempts', 'Status', 'Action']}
          rows={(list.data || []).map((q) => [
            <div>
              <p className="font-semibold">{q.title}</p>
              <p className="text-xs text-slate-500">
                {q.duration_minutes} min • {q.selection_mode.toLowerCase()}
              </p>
            </div>,
            <div>
              <p className="text-sm font-medium">{q.owner_name}</p>
              <p className="text-xs text-slate-500">{q.owner_email}</p>
            </div>,
            q.questions,
            q.attempts,
            <Badge tone={statusTone(q.status)}>{q.status.toLowerCase()}</Badge>,
            q.status === 'ARCHIVED' ? (
              <button
                type="button"
                className="btn-secondary min-h-9 px-3 text-sm"
                onClick={() =>
                  setConfirmState({ quiz: q, nextStatus: 'DRAFT' })
                }
              >
                Restore to draft
              </button>
            ) : (
              <button
                type="button"
                className="btn-secondary min-h-9 px-3 text-sm text-red-600 dark:text-red-400"
                onClick={() =>
                  setConfirmState({ quiz: q, nextStatus: 'ARCHIVED' })
                }
              >
                Archive
              </button>
            ),
          ])}
        />
      )}

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={
          confirmState?.nextStatus === 'ARCHIVED'
            ? 'Archive quiz?'
            : 'Restore quiz?'
        }
        message={
          confirmState?.nextStatus === 'ARCHIVED'
            ? `Archive "${confirmState?.quiz.title}"? Students will no longer be able to access it.`
            : `Move "${confirmState?.quiz.title}" back to draft status?`
        }
        confirmLabel={
          confirmState?.nextStatus === 'ARCHIVED' ? 'Archive' : 'Restore'
        }
        danger={confirmState?.nextStatus === 'ARCHIVED'}
        onCancel={() => setConfirmState(null)}
        onConfirm={applyStatus}
      />
    </div>
  )
}

export function PlatformSettings() {
  const settings = useGet<PlatformConfig>('/api/admin/settings')
  const [form, setForm] = useState<PlatformConfig>()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (settings.data) setForm(settings.data)
  }, [settings.data])

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!form) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { data } = await api.put<PlatformConfig>(
        '/api/admin/settings',
        form,
      )
      setForm(data)
      setNotice('Platform settings saved.')
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }

  if (!form) {
    return settings.error ? (
      <ErrorBanner text={settings.error} />
    ) : (
      <div className="card h-64 animate-pulse" />
    )
  }

  return (
    <form onSubmit={save} className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-3xl font-extrabold">Platform settings</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Configure global branding, student registration, and default quiz
          rules.
        </p>
      </div>

      <ErrorBanner text={error || settings.error} />
      <SuccessBanner text={notice} />

      <section className="card space-y-4">
        <h2 className="text-lg font-extrabold">General</h2>
        <label className="block text-sm font-medium">
          Platform name
          <input
            className="input mt-1"
            value={form.platform_name}
            onChange={(e) =>
              setForm({ ...form, platform_name: e.target.value })
            }
            required
            minLength={2}
          />
        </label>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
          <input
            type="checkbox"
            className="accent-primary size-5"
            checked={form.allow_registration}
            onChange={(e) =>
              setForm({ ...form, allow_registration: e.target.checked })
            }
          />
          Allow public student registration
        </label>
      </section>

      <section className="card space-y-4">
        <h2 className="text-lg font-extrabold">Default quiz settings</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium">
            Default duration (minutes)
            <input
              className="input mt-1"
              type="number"
              min={1}
              max={180}
              value={form.default_duration_minutes}
              onChange={(e) =>
                setForm({
                  ...form,
                  default_duration_minutes: Number(e.target.value),
                })
              }
            />
          </label>
          <label className="block text-sm font-medium">
            Default passing score (%)
            <input
              className="input mt-1"
              type="number"
              min={0}
              max={100}
              value={form.default_passing_percent}
              onChange={(e) =>
                setForm({
                  ...form,
                  default_passing_percent: Number(e.target.value),
                })
              }
            />
          </label>
          <label className="block text-sm font-medium">
            Default wrong penalty
            <input
              className="input mt-1"
              type="number"
              min={0}
              max={100}
              step="0.25"
              value={form.default_wrong_points}
              onChange={(e) =>
                setForm({
                  ...form,
                  default_wrong_points: Number(e.target.value),
                })
              }
            />
          </label>
          <label className="block text-sm font-medium">
            Default grace margin (s)
            <input
              className="input mt-1"
              type="number"
              min={0}
              max={300}
              value={form.default_margin_seconds}
              onChange={(e) =>
                setForm({
                  ...form,
                  default_margin_seconds: Number(e.target.value),
                })
              }
            />
          </label>
        </div>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
          <input
            type="checkbox"
            className="accent-primary size-5"
            checked={form.default_show_corrections}
            onChange={(e) =>
              setForm({ ...form, default_show_corrections: e.target.checked })
            }
          />
          Show answer corrections by default on new quizzes
        </label>
      </section>

      <div className="flex justify-end">
        <button className="btn w-full sm:w-auto" disabled={busy}>
          {busy ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </form>
  )
}
