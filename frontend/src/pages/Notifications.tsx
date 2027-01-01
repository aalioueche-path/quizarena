import {
  Bell,
  CalendarClock,
  CheckCheck,
  Clock,
  Megaphone,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { FormEvent, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, message, useGet } from '../api'
import { useAuth } from '../auth'
import { Badge, EmptyState, ErrorBanner, SuccessBanner } from '../ui'

export type NotificationItem = {
  id: number
  type: string
  title: string
  body: string
  link: string | null
  is_read: boolean
  created_at: string
}

type NotificationsPayload = {
  items: NotificationItem[]
  unread_count: number
}

type TeacherQuiz = { id: number; title: string }

function typeIcon(type: string) {
  switch (type) {
    case 'QUIZ_SCHEDULED':
      return <CalendarClock className="size-5" />
    case 'QUIZ_DEADLINE':
      return <Clock className="size-5" />
    case 'ANNOUNCEMENT':
      return <Megaphone className="size-5" />
    case 'ACCOUNT_SECURITY':
    case 'EMAIL_VERIFICATION':
      return <ShieldCheck className="size-5" />
    default:
      return <Sparkles className="size-5" />
  }
}

function typeLabel(type: string): string {
  switch (type) {
    case 'QUIZ_PUBLISHED':
      return 'Quiz published'
    case 'QUIZ_SCHEDULED':
      return 'Scheduled'
    case 'QUIZ_DEADLINE':
      return 'Deadline'
    case 'RESULT_PUBLISHED':
      return 'Result'
    case 'SUBMISSION_CONFIRMED':
      return 'Submitted'
    case 'ANNOUNCEMENT':
      return 'Announcement'
    case 'EMAIL_VERIFICATION':
      return 'Verification'
    case 'ACCOUNT_SECURITY':
      return 'Security'
    default:
      return type.replaceAll('_', ' ')
  }
}

function emitUnreadUpdate(count: number) {
  window.dispatchEvent(
    new CustomEvent('quizarena-notifications-updated', { detail: count }),
  )
}

export default function Notifications() {
  const { user } = useAuth()
  const [filter, setFilter] = useState<'ALL' | 'UNREAD'>('ALL')
  const list = useGet<NotificationsPayload>(
    filter === 'UNREAD'
      ? '/api/notifications?unread_only=true'
      : '/api/notifications',
  )
  const teacherQuizzes = useGet<TeacherQuiz[]>(
    user?.role === 'TEACHER' ? '/api/teacher/quizzes' : null,
  )

  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busyId, setBusyId] = useState<number | null>(null)
  const [markingAll, setMarkingAll] = useState(false)

  const [annTitle, setAnnTitle] = useState('')
  const [annBody, setAnnBody] = useState('')
  const [annQuizId, setAnnQuizId] = useState('')
  const [annSendEmail, setAnnSendEmail] = useState(false)
  const [annBusy, setAnnBusy] = useState(false)

  const items = list.data?.items || []
  const unread = list.data?.unread_count ?? 0

  async function markRead(id: number) {
    setBusyId(id)
    setError('')
    try {
      const { data } = await api.post<{ unread_count: number }>(
        `/api/notifications/${id}/read`,
      )
      emitUnreadUpdate(data.unread_count)
      list.reload()
    } catch (e) {
      setError(message(e))
    } finally {
      setBusyId(null)
    }
  }

  async function markAll() {
    setMarkingAll(true)
    setError('')
    setNotice('')
    try {
      await api.post('/api/notifications/read-all')
      emitUnreadUpdate(0)
      setNotice('All notifications marked as read.')
      list.reload()
    } catch (e) {
      setError(message(e))
    } finally {
      setMarkingAll(false)
    }
  }

  async function sendAnnouncement(e: FormEvent) {
    e.preventDefault()
    setAnnBusy(true)
    setError('')
    setNotice('')
    try {
      const { data } = await api.post<{ message: string }>(
        '/api/teacher/announcements',
        {
          title: annTitle.trim(),
          body: annBody.trim(),
          quiz_id: annQuizId ? Number(annQuizId) : null,
          send_email: annSendEmail,
        },
      )
      setAnnTitle('')
      setAnnBody('')
      setAnnQuizId('')
      setAnnSendEmail(false)
      setNotice(data.message)
    } catch (err) {
      setError(message(err))
    } finally {
      setAnnBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-extrabold">
            <Bell className="text-primary size-7" /> Notifications
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {unread > 0
              ? `You have ${unread} unread notification(s).`
              : 'You are all caught up.'}
          </p>
        </div>
        {unread > 0 && (
          <button
            type="button"
            className="btn-secondary"
            disabled={markingAll}
            onClick={markAll}
          >
            <CheckCheck className="size-4" />
            {markingAll ? 'Updating…' : 'Mark all as read'}
          </button>
        )}
      </div>

      <ErrorBanner text={error || list.error} />
      <SuccessBanner text={notice} />

      {(user?.role === 'TEACHER' || user?.role === 'ADMIN') && (
        <form onSubmit={sendAnnouncement} className="card space-y-4">
          <div className="flex items-center gap-2">
            <Megaphone className="text-primary size-5" />
            <h2 className="text-lg font-extrabold">Send announcement</h2>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Broadcast a message to all active verified students.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium">
              Title
              <input
                className="input mt-1"
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="e.g. Midterm reminder"
                required
                minLength={2}
                maxLength={120}
              />
            </label>
            {user.role === 'TEACHER' && (
              <label className="block text-sm font-medium">
                Related quiz (optional)
                <select
                  className="input mt-1"
                  value={annQuizId}
                  onChange={(e) => setAnnQuizId(e.target.value)}
                >
                  <option value="">None</option>
                  {teacherQuizzes.data?.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <label className="block text-sm font-medium">
            Message
            <textarea
              className="input mt-1 min-h-20 p-3"
              value={annBody}
              onChange={(e) => setAnnBody(e.target.value)}
              placeholder="Write your announcement…"
              required
              minLength={2}
              maxLength={1000}
            />
          </label>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="accent-primary size-4"
                checked={annSendEmail}
                onChange={(e) => setAnnSendEmail(e.target.checked)}
              />
              Also email students who enabled email notifications
            </label>
            <button className="btn w-full sm:w-auto" disabled={annBusy}>
              {annBusy ? 'Sending…' : 'Send announcement'}
            </button>
          </div>
        </form>
      )}

      <div className="flex gap-2" role="tablist" aria-label="Filter alerts">
        {(['ALL', 'UNREAD'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={filter === tab}
            onClick={() => setFilter(tab)}
            className={`min-h-10 cursor-pointer rounded-xl px-4 text-sm font-semibold transition ${
              filter === tab
                ? 'bg-primary text-white'
                : 'bg-white text-slate-700 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {tab === 'ALL' ? 'All' : `Unread (${unread})`}
          </button>
        ))}
      </div>

      {list.loading && !list.data ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="card h-24 animate-pulse" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          title={
            filter === 'UNREAD'
              ? 'No unread notifications'
              : 'No notifications yet'
          }
          description="Updates about quizzes, deadlines, results, announcements, and account security will appear here."
        />
      ) : (
        <div className="space-y-3">
          {items.map((n) => (
            <article
              key={n.id}
              className={`card flex flex-wrap items-start gap-3 transition ${
                n.is_read
                  ? 'opacity-85'
                  : 'border-l-primary border-l-4 bg-indigo-50/40 dark:bg-indigo-500/10'
              }`}
            >
              <div
                className={`grid size-10 shrink-0 place-items-center rounded-xl ${
                  n.is_read
                    ? 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                    : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/30 dark:text-indigo-200'
                }`}
              >
                {typeIcon(n.type)}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-bold">{n.title}</h3>
                  <Badge tone={n.is_read ? 'slate' : 'indigo'}>
                    {typeLabel(n.type)}
                  </Badge>
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {n.body}
                </p>
                <p className="text-xs text-slate-500">
                  {new Date(n.created_at).toLocaleString()}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {n.link && (
                  <Link
                    to={n.link}
                    className="btn-secondary min-h-9 px-3 text-xs"
                    onClick={() => {
                      if (!n.is_read) markRead(n.id)
                    }}
                  >
                    Open
                  </Link>
                )}
                {!n.is_read && (
                  <button
                    type="button"
                    className="btn min-h-9 px-3 text-xs"
                    disabled={busyId === n.id}
                    onClick={() => markRead(n.id)}
                  >
                    {busyId === n.id ? 'Saving…' : 'Mark read'}
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
