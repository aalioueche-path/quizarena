import {
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  HelpCircle,
  Lightbulb,
  Repeat,
  ShieldCheck,
  Square,
  User as UserIcon,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, message, useGet } from '../api'
import {
  Badge,
  ConfirmDialog,
  Countdown,
  EmptyState,
  ErrorBanner,
  statusTone,
} from '../ui'

type AttemptHistoryItem = {
  id: number
  attempt_number: number
  status: string
  score: number | null
  submitted_at: string | null
}
type QuizCard = {
  id: number
  title: string
  description: string
  teacher: string
  categories: string[]
  difficulty: string
  minutes: number
  margin_seconds?: number
  questions: number
  passing_percent: number
  wrong_points: number
  show_corrections: boolean
  selection_mode?: string
  late_policy?: string
  availability?: 'SCHEDULED' | 'AVAILABLE' | 'CLOSED'
  opens_at?: string | null
  closes_at?: string | null
  max_attempts?: number | null
  attempts_used?: number
  attempts_remaining?: number | null
  can_start_new?: boolean
  attempt_id: number | null
  attempt_status: string | null
  active_attempt_id?: number | null
  attempt_history?: AttemptHistoryItem[]
}
type Item = {
  id: number
  question_type?: 'SINGLE_CHOICE' | 'TRUE_FALSE' | 'MULTIPLE_SELECT'
  text: string
  selected: number | null
  selected_ids?: number[]
  marked: boolean
  options: { id: number; text: string }[]
}
type View = {
  title: string
  status: string
  remaining: number
  attempt_number?: number
  questions: Item[]
}
type ReviewItem = {
  question_type?: string
  text: string
  selected: string | null
  selected_list?: string[]
  correct: string
  correct_list?: string[]
  is_correct?: boolean
  is_partial?: boolean
  outcome?: 'CORRECT' | 'PARTIAL' | 'INCORRECT' | 'UNANSWERED'
  points_earned?: number
  max_points?: number
  explanation?: string | null
}
type Outcome = {
  quiz_id: number
  quiz_title: string
  passing_percent: number
  show_corrections: boolean
  score: number
  percent: number
  passed: boolean
  correct: number
  partial?: number
  incorrect: number
  unanswered: number
  seconds: number
  status: string
  attempt_number?: number
  review: ReviewItem[]
}

function isItemAnswered(q: Item): boolean {
  if (q.question_type === 'MULTIPLE_SELECT') {
    return (q.selected_ids?.length || 0) > 0
  }
  return q.selected !== null && q.selected !== undefined
}

export function StudentQuizzes() {
  const { data, error, loading, reload } = useGet<QuizCard[]>(
    '/api/student/quizzes',
  )
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [difficulty, setDifficulty] = useState('')
  const [availability, setAvailability] = useState('')

  const categories = Array.from(
    new Set((data || []).flatMap((q) => q.categories || [])),
  ).sort()

  const filtered = (data || []).filter((q) => {
    const matchText =
      q.title.toLowerCase().includes(search.toLowerCase()) ||
      q.teacher.toLowerCase().includes(search.toLowerCase())
    const matchCat = !category || (q.categories || []).includes(category)
    const matchDiff = !difficulty || q.difficulty === difficulty
    const state = q.availability || 'AVAILABLE'
    const matchAvail = !availability || state === availability
    return matchText && matchCat && matchDiff && matchAvail
  })

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl font-extrabold">Available quizzes</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Browse available and scheduled assessments, check remaining attempts,
          and open instructions before starting.
        </p>
      </div>

      <div className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <input
          className="input"
          placeholder="Search quizzes or teachers…"
          aria-label="Search quizzes"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="input"
          aria-label="Filter by category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          className="input"
          aria-label="Filter by difficulty"
          value={difficulty}
          onChange={(e) => setDifficulty(e.target.value)}
        >
          <option value="">All difficulties</option>
          <option value="EASY">Easy</option>
          <option value="MEDIUM">Medium</option>
          <option value="HARD">Hard</option>
          <option value="MIXED">Mixed</option>
        </select>
        <select
          className="input"
          aria-label="Filter by availability"
          value={availability}
          onChange={(e) => setAvailability(e.target.value)}
        >
          <option value="">All statuses</option>
          <option value="AVAILABLE">Available</option>
          <option value="SCHEDULED">Scheduled</option>
          <option value="CLOSED">Closed</option>
        </select>
      </div>

      <ErrorBanner text={error} />

      {loading && !data ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="card h-48 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No quizzes found"
          description={
            data?.length
              ? 'Try clearing your search or filters.'
              : 'No quiz has been published yet.'
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((q) => {
            const state = q.availability || 'AVAILABLE'
            const hasOpen = Boolean(q.active_attempt_id)
            const used = q.attempts_used ?? (q.attempt_id ? 1 : 0)
            const canRetake =
              !hasOpen && q.can_start_new && used > 0 && state === 'AVAILABLE'
            const limitReached =
              !hasOpen && q.max_attempts != null && used >= q.max_attempts
            return (
              <article key={q.id} className="card rise flex flex-col gap-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <Badge tone={statusTone(q.difficulty)}>
                    {q.difficulty.toLowerCase()}
                  </Badge>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone={statusTone(state)}>
                      {state.toLowerCase()}
                    </Badge>
                    {hasOpen && <Badge tone="amber">In progress</Badge>}
                    {!hasOpen && used > 0 && limitReached && (
                      <Badge tone="emerald">Completed</Badge>
                    )}
                  </div>
                </div>
                <div>
                  <h2 className="text-xl font-extrabold">{q.title}</h2>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                    <UserIcon className="size-3.5" /> {q.teacher}
                  </p>
                  {q.description && (
                    <p className="mt-2 line-clamp-2 text-sm text-slate-600 dark:text-slate-300">
                      {q.description}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-3 text-xs text-slate-600 dark:text-slate-300">
                  <span className="flex items-center gap-1">
                    <Clock className="size-3.5" /> {q.minutes} min
                  </span>
                  <span className="flex items-center gap-1">
                    <HelpCircle className="size-3.5" /> {q.questions} questions
                  </span>
                  <span className="flex items-center gap-1">
                    <Repeat className="size-3.5" /> {used}/
                    {q.max_attempts == null ? '∞' : q.max_attempts}
                  </span>
                </div>
                {state === 'SCHEDULED' && q.opens_at && (
                  <p className="flex items-center gap-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-300">
                    <CalendarClock className="size-3.5" />
                    <Countdown
                      targetIso={q.opens_at}
                      label="Opens in"
                      onExpire={reload}
                    />
                  </p>
                )}
                {state === 'AVAILABLE' && q.closes_at && (
                  <p className="flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300">
                    <Clock className="size-3.5" />
                    <Countdown
                      targetIso={q.closes_at}
                      label="Closes in"
                      onExpire={reload}
                    />
                  </p>
                )}
                <div className="mt-auto flex flex-wrap gap-2 pt-2">
                  {hasOpen ? (
                    <Link
                      className="btn w-full"
                      to={`/student/quizzes/${q.id}`}
                    >
                      Resume quiz
                    </Link>
                  ) : limitReached && q.attempt_id ? (
                    <Link
                      className="btn w-full"
                      to={`/student/results/${q.attempt_id}`}
                    >
                      View result
                    </Link>
                  ) : (
                    <Link
                      className={
                        state === 'AVAILABLE'
                          ? 'btn w-full'
                          : 'btn-secondary w-full'
                      }
                      to={`/student/quizzes/${q.id}`}
                    >
                      {canRetake
                        ? 'Retake / details'
                        : state === 'SCHEDULED'
                          ? 'View schedule'
                          : state === 'CLOSED'
                            ? 'View details'
                            : 'Open'}
                    </Link>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function QuizInstructions() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data, error, loading, reload } = useGet<QuizCard>(
    `/api/student/quizzes/${id}`,
  )
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)

  async function start() {
    if (!data) return
    setBusy(true)
    setFailure('')
    try {
      const reply = await api.post(`/api/student/quizzes/${data.id}/start`)
      navigate(`/student/attempt/${reply.data.id}`)
    } catch (e) {
      setFailure(message(e))
    } finally {
      setBusy(false)
      setConfirmOpen(false)
    }
  }

  if (loading && !data)
    return <div className="card mx-auto h-64 max-w-2xl animate-pulse" />
  if (error || !data) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <ErrorBanner text={error || 'Quiz not found'} />
        <Link className="btn-secondary" to="/student/quizzes">
          Back to quizzes
        </Link>
      </div>
    )
  }

  const state = data.availability || 'AVAILABLE'
  const hasOpen = Boolean(data.active_attempt_id)
  const used = data.attempts_used ?? 0
  const maxAttempts = data.max_attempts
  const remaining = data.attempts_remaining
  const canStartNew = Boolean(data.can_start_new) && state === 'AVAILABLE'

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="card rise space-y-5 p-6 md:p-8">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className="text-3xl font-extrabold">{data.title}</h1>
            <p className="mt-1 text-sm text-slate-500">
              Instructor: {data.teacher}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Badge tone={statusTone(state)}>{state.toLowerCase()}</Badge>
            <Badge tone={statusTone(data.difficulty)}>
              {data.difficulty.toLowerCase()}
            </Badge>
          </div>
        </div>

        {data.description && (
          <p className="text-slate-600 dark:text-slate-300">
            {data.description}
          </p>
        )}

        {state === 'SCHEDULED' && data.opens_at && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-900 dark:border-indigo-900/60 dark:bg-indigo-950/40 dark:text-indigo-200">
            <p className="font-semibold">This quiz is scheduled</p>
            <p>
              Opens: {new Date(data.opens_at).toLocaleString()} (
              <Countdown
                targetIso={data.opens_at}
                label=""
                onExpire={reload}
              />{' '}
              remaining)
            </p>
            {data.closes_at && (
              <p>Closes: {new Date(data.closes_at).toLocaleString()}</p>
            )}
          </div>
        )}

        {state === 'AVAILABLE' && data.closes_at && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
            <p className="font-semibold">
              <Countdown
                targetIso={data.closes_at}
                label="Closes in"
                onExpire={reload}
              />
            </p>
            <p className="text-xs">
              Deadline: {new Date(data.closes_at).toLocaleString()}
              {data.late_policy === 'HARD_CLOSE'
                ? ' • Hard close (attempts stop at deadline)'
                : ' • Started attempts may finish within their timer'}
            </p>
          </div>
        )}

        {state === 'CLOSED' && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
            This quiz is closed
            {data.closes_at
              ? ` (ended ${new Date(data.closes_at).toLocaleString()})`
              : ''}
            . No new attempts can be started.
          </div>
        )}

        <ErrorBanner text={failure} />

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-900">
            <p className="text-xs text-slate-500">Duration</p>
            <p className="text-xl font-extrabold">{data.minutes} minutes</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-900">
            <p className="text-xs text-slate-500">Questions</p>
            <p className="text-xl font-extrabold">{data.questions}</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-900">
            <p className="text-xs text-slate-500">Attempts used / limit</p>
            <p className="text-xl font-extrabold">
              {used} / {maxAttempts == null ? 'Unlimited' : maxAttempts}
            </p>
            <p className="text-xs text-slate-500">
              {remaining == null
                ? 'Unlimited remaining'
                : `${remaining} remaining`}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-900">
            <p className="text-xs text-slate-500">Passing / Penalty</p>
            <p className="text-xl font-extrabold">{data.passing_percent}%</p>
            <p className="text-xs text-slate-500">
              {data.wrong_points > 0
                ? `-${data.wrong_points} pts per wrong answer`
                : 'No wrong-answer penalty'}
            </p>
          </div>
        </div>

        <ul className="space-y-2 rounded-xl border border-slate-200 p-4 text-sm text-slate-600 dark:border-slate-700 dark:text-slate-300">
          <li className="flex items-start gap-2">
            <ShieldCheck className="text-primary mt-0.5 size-4 shrink-0" />
            All started attempts count toward the attempt limit. An in-progress
            attempt can be resumed without using an extra slot.
          </li>
          <li className="flex items-start gap-2">
            <Clock className="text-primary mt-0.5 size-4 shrink-0" />
            The timer is enforced on the server and automatically submits when
            time runs out.
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="text-primary mt-0.5 size-4 shrink-0" />
            {data.show_corrections
              ? 'Full answer corrections and explanations will be visible after submission.'
              : 'Your score is shown after submission; detailed corrections are hidden by the instructor.'}
          </li>
        </ul>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <Link className="btn-secondary" to="/student/quizzes">
            Back to quizzes
          </Link>
          {hasOpen ? (
            <button
              type="button"
              className="btn w-full sm:w-auto"
              disabled={busy}
              onClick={start}
            >
              {busy ? 'Opening…' : 'Resume quiz'}
            </button>
          ) : canStartNew ? (
            <button
              type="button"
              className="btn w-full sm:w-auto"
              disabled={busy}
              onClick={() => setConfirmOpen(true)}
            >
              {used > 0 ? 'Start new attempt' : 'Start quiz'}
            </button>
          ) : data.attempt_id ? (
            <Link
              className="btn w-full sm:w-auto"
              to={`/student/results/${data.attempt_id}`}
            >
              View latest result
            </Link>
          ) : (
            <button type="button" className="btn w-full sm:w-auto" disabled>
              {state === 'SCHEDULED' ? 'Not open yet' : 'Quiz closed'}
            </button>
          )}
        </div>
      </div>

      {data.attempt_history && data.attempt_history.length > 0 && (
        <section className="card space-y-3">
          <h2 className="text-lg font-extrabold">Previous attempts</h2>
          <div className="space-y-2">
            {data.attempt_history.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700"
              >
                <div>
                  <p className="font-semibold">Attempt #{a.attempt_number}</p>
                  <p className="text-xs text-slate-500">
                    {a.submitted_at
                      ? new Date(a.submitted_at).toLocaleString()
                      : a.status.toLowerCase()}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Badge tone={statusTone(a.status)}>{a.score ?? 0} pts</Badge>
                  <Link
                    className="text-primary text-sm font-medium underline"
                    to={`/student/results/${a.id}`}
                  >
                    View result
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title={used > 0 ? 'Start another attempt?' : 'Ready to start?'}
        message={`This quiz has ${data.questions} question(s) and lasts ${data.minutes} minutes. The timer begins immediately once you confirm.`}
        confirmLabel={busy ? 'Starting…' : 'Start now'}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={start}
      />
    </div>
  )
}

export function Player() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [view, setView] = useState<View>()
  const [deadline, setDeadline] = useState(0)
  const [left, setLeft] = useState(0)
  const [index, setIndex] = useState(0)
  const [error, setError] = useState('')
  const [navOpen, setNavOpen] = useState(false)
  const [submitOpen, setSubmitOpen] = useState(false)
  const path = `/api/student/attempts/${id}`

  useEffect(() => {
    api
      .get<View>(path)
      .then(({ data }) => {
        if (data.status !== 'IN_PROGRESS') {
          return navigate(`/student/results/${id}`, { replace: true })
        }
        setView(data)
        setLeft(data.remaining)
        setDeadline(Date.now() + data.remaining * 1000)
      })
      .catch((e) => setError(message(e)))
  }, [path, id, navigate])

  const submit = useCallback(async () => {
    try {
      await api.post(`${path}/submit`)
      navigate(`/student/results/${id}`, { replace: true })
    } catch (e) {
      setError(message(e))
    }
  }, [path, id, navigate])

  useEffect(() => {
    if (!deadline) return
    const timer = setInterval(() => {
      const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
      setLeft(seconds)
      if (seconds === 0) {
        clearInterval(timer)
        submit()
      }
    }, 250)
    return () => clearInterval(timer)
  }, [deadline, submit])

  if (!view) return <p role="status">{error || 'Loading quiz…'}</p>
  const item = view.questions[index]
  const qType = item.question_type || 'SINGLE_CHOICE'
  const isMulti = qType === 'MULTIPLE_SELECT'
  const answered = view.questions.filter(isItemAnswered).length
  const openCount = view.questions.length - answered

  async function save(change: Partial<Item>) {
    const before = view!
    const next = { ...item, ...change }
    setView({
      ...before,
      questions: before.questions.map((q) => (q.id === next.id ? next : q)),
    })
    try {
      const body =
        (next.question_type || 'SINGLE_CHOICE') === 'MULTIPLE_SELECT'
          ? {
              question_id: next.id,
              option_ids: next.selected_ids || [],
              marked: next.marked,
            }
          : {
              question_id: next.id,
              option_id: next.selected,
              marked: next.marked,
            }
      await api.put(`${path}/answers`, body)
      setError('')
    } catch (e) {
      setView(before)
      setError(`Not saved: ${message(e)}`)
    }
  }

  function toggleMultiOption(optionId: number) {
    const current = item.selected_ids || []
    const next = current.includes(optionId)
      ? current.filter((x) => x !== optionId)
      : [...current, optionId]
    save({ selected_ids: next })
  }

  return (
    <div className="space-y-4">
      <div className="bg-ink sticky top-16 z-10 flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-white shadow-md">
        <div className="min-w-0">
          <b className="block truncate">{view.title}</b>
          <span className="text-xs text-slate-300">
            Question {index + 1} of {view.questions.length} • {answered}{' '}
            answered
            {view.attempt_number ? ` • Attempt #${view.attempt_number}` : ''}
          </span>
        </div>
        <span
          role="timer"
          aria-live="off"
          className={`shrink-0 rounded-xl px-3 py-1 text-xl font-extrabold tabular-nums sm:text-2xl ${
            left <= 30
              ? 'animate-pulse bg-red-600/30 text-red-300'
              : 'bg-white/10'
          }`}
        >
          {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
        </span>
      </div>

      <progress
        className="w-full"
        value={answered}
        max={view.questions.length}
        aria-label="Answered questions"
      />

      <ErrorBanner text={error} />

      <div className="grid gap-4 lg:grid-cols-[1fr_16rem]">
        <div className="card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <Badge tone="indigo">Question {index + 1}</Badge>
              <Badge tone="violet">
                {qType === 'TRUE_FALSE'
                  ? 'True / False'
                  : isMulti
                    ? 'Multiple select'
                    : 'Single choice'}
              </Badge>
            </div>
            {item.marked && <Badge tone="amber">Marked for review</Badge>}
          </div>
          <h2 className="text-xl font-semibold">{item.text}</h2>
          {isMulti && (
            <p className="text-xs font-medium text-indigo-700 dark:text-indigo-300">
              Select all answers that apply.
            </p>
          )}
          <div
            className={
              qType === 'TRUE_FALSE'
                ? 'grid gap-3 sm:grid-cols-2'
                : 'space-y-2.5'
            }
          >
            {item.options.map((o, i) => {
              const selected = isMulti
                ? (item.selected_ids || []).includes(o.id)
                : item.selected === o.id
              return (
                <button
                  key={o.id}
                  type="button"
                  role={isMulti ? 'checkbox' : 'radio'}
                  aria-checked={selected}
                  onClick={() =>
                    isMulti ? toggleMultiOption(o.id) : save({ selected: o.id })
                  }
                  className={`flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-xl border-2 px-4 py-3 text-left transition ${
                    selected
                      ? 'border-primary bg-primary text-white shadow-sm'
                      : 'border-slate-200 hover:border-indigo-300 dark:border-slate-600 dark:hover:border-indigo-500'
                  }`}
                >
                  {isMulti ? (
                    selected ? (
                      <CheckSquare className="size-5 shrink-0" />
                    ) : (
                      <Square className="size-5 shrink-0 text-slate-400" />
                    )
                  ) : (
                    <span
                      className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold ${
                        selected
                          ? 'bg-white/25 text-white'
                          : 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {String.fromCharCode(65 + i)}
                    </span>
                  )}
                  <span
                    className={
                      qType === 'TRUE_FALSE' ? 'text-base font-semibold' : ''
                    }
                  >
                    {o.text}
                  </span>
                </button>
              )
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2">
            <button
              type="button"
              className="btn-secondary"
              disabled={index === 0}
              onClick={() => setIndex(index - 1)}
            >
              Previous
            </button>
            <button
              type="button"
              className="btn"
              disabled={index === view.questions.length - 1}
              onClick={() => setIndex(index + 1)}
            >
              Next
            </button>
            <button
              type="button"
              className="btn-secondary ml-auto"
              onClick={() => save({ marked: !item.marked })}
            >
              {item.marked ? 'Remove mark' : 'Mark for review'}
            </button>
          </div>
        </div>

        <aside className="card h-fit space-y-3">
          <button
            type="button"
            className="flex w-full cursor-pointer items-center justify-between font-semibold lg:hidden"
            onClick={() => setNavOpen(!navOpen)}
            aria-expanded={navOpen}
          >
            <span>Question navigation</span>
            {navOpen ? (
              <ChevronUp className="size-5" />
            ) : (
              <ChevronDown className="size-5" />
            )}
          </button>
          <h3 className="hidden text-sm font-bold lg:block">
            Question navigation
          </h3>
          <div className={`${navOpen ? 'block' : 'hidden'} space-y-3 lg:block`}>
            <div className="flex flex-wrap gap-2">
              {view.questions.map((q, i) => {
                const done = isItemAnswered(q)
                return (
                  <button
                    key={q.id}
                    type="button"
                    aria-label={`Question ${i + 1}${q.marked ? ', marked' : done ? ', answered' : ''}`}
                    onClick={() => {
                      setIndex(i)
                      setNavOpen(false)
                    }}
                    className={`size-11 cursor-pointer rounded-xl border text-sm font-semibold transition ${
                      q.marked
                        ? 'border-amber-400 bg-amber-300 text-black'
                        : done
                          ? 'border-primary bg-primary text-white'
                          : 'border-slate-200 dark:border-slate-600'
                    } ${i === index ? 'ring-secondary ring-2 ring-offset-1' : ''}`}
                  >
                    {i + 1}
                  </button>
                )
              })}
            </div>
            <div className="flex flex-wrap gap-3 text-xs text-slate-500">
              <span>Answered: {answered}</span>
              <span>Left: {openCount}</span>
            </div>
          </div>
          <button
            type="button"
            className="btn w-full"
            onClick={() => setSubmitOpen(true)}
          >
            Submit quiz
          </button>
        </aside>
      </div>

      <ConfirmDialog
        open={submitOpen}
        title="Submit quiz?"
        message={
          openCount > 0
            ? `You still have ${openCount} unanswered question(s). Submit anyway?`
            : 'All questions are answered. Ready to submit and see your score?'
        }
        confirmLabel="Submit now"
        onCancel={() => setSubmitOpen(false)}
        onConfirm={() => {
          setSubmitOpen(false)
          submit()
        }}
      />
    </div>
  )
}

export function Result() {
  const { id } = useParams()
  const { data, error } = useGet<Outcome>(`/api/student/attempts/${id}/result`)
  if (!data) return <p role="status">{error || 'Loading result…'}</p>
  const stats = {
    Correct: data.correct,
    Incorrect: data.incorrect,
    Unanswered: data.unanswered,
    'Time (s)': data.seconds,
  }
  return (
    <div className="space-y-5">
      <div className="card rise space-y-2 text-center">
        <p className="text-sm font-medium text-slate-500">
          {data.quiz_title}
          {data.attempt_number ? ` • Attempt #${data.attempt_number}` : ''}
        </p>
        <p className="text-primary text-6xl font-extrabold">{data.percent}%</p>
        <p
          className={`mx-auto my-2 w-fit rounded-full px-4 py-1 text-sm font-semibold text-white ${
            data.passed ? 'bg-emerald-600' : 'bg-red-600'
          }`}
        >
          {data.passed ? 'Passed' : 'Failed'}
        </p>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {data.score} points (passing mark: {data.passing_percent}%)
          {data.status === 'EXPIRED' && ' • Auto-submitted when time expired'}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {Object.entries(stats).map(([label, value]) => (
          <div key={label} className="card text-center">
            <p className="text-2xl font-extrabold">{value}</p>
            <p className="text-xs text-slate-500">{label}</p>
          </div>
        ))}
      </div>

      {data.show_corrections ? (
        <div className="space-y-3">
          <h2 className="text-xl font-extrabold">Answer review</h2>
          {data.review.map((q, i) => {
            const outcome =
              q.outcome ||
              (q.is_correct || q.selected === q.correct
                ? 'CORRECT'
                : q.selected
                  ? 'INCORRECT'
                  : 'UNANSWERED')
            const borderClass =
              outcome === 'CORRECT'
                ? 'border-l-emerald-500'
                : outcome === 'PARTIAL'
                  ? 'border-l-amber-500'
                  : 'border-l-red-500'
            const tone =
              outcome === 'CORRECT'
                ? 'emerald'
                : outcome === 'PARTIAL'
                  ? 'amber'
                  : outcome === 'UNANSWERED'
                    ? 'slate'
                    : 'red'
            return (
              <div
                key={i}
                className={`card space-y-2 border-l-4 ${borderClass}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <b className="text-base">{q.text}</b>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={tone}>
                      {outcome === 'PARTIAL'
                        ? 'Partially correct'
                        : outcome.charAt(0) + outcome.slice(1).toLowerCase()}
                    </Badge>
                    {q.max_points != null && q.points_earned != null && (
                      <span className="text-xs text-slate-500">
                        {q.points_earned} / {q.max_points} pts
                      </span>
                    )}
                  </div>
                </div>
                <p className="text-sm">
                  Your answer: {q.selected ?? <em>Not answered</em>}
                </p>
                <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">
                  Correct answer: {q.correct}
                </p>
                {q.explanation && (
                  <div className="mt-2 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-sm text-indigo-950 dark:border-indigo-900/60 dark:bg-indigo-950/30 dark:text-indigo-100">
                    <p className="mb-1 flex items-center gap-1.5 text-xs font-bold tracking-wide uppercase">
                      <Lightbulb className="size-3.5" /> Explanation
                    </p>
                    <p className="whitespace-pre-line">{q.explanation}</p>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      ) : (
        <div className="card text-sm text-slate-600 dark:text-slate-300">
          Detailed answer corrections and explanations are disabled by the
          instructor for this quiz.
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Link className="btn" to={`/student/quizzes/${data.quiz_id}`}>
          Quiz details
        </Link>
        <Link className="btn-secondary" to="/student/history">
          View history
        </Link>
        <Link className="btn-secondary" to="/student/quizzes">
          Available quizzes
        </Link>
      </div>
    </div>
  )
}
