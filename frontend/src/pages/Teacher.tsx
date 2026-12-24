import {
  Archive,
  BarChart3,
  Copy,
  Pencil,
  Plus,
  Send,
  Trash2,
} from 'lucide-react'
import { FormEvent, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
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

type Question = {
  id: number
  text: string
  difficulty: string
  points: number
  category_id: number
  category: string
}
type QuestionDetail = {
  id: number
  category_id: number
  text: string
  difficulty: string
  points: number
  options: string[]
  correct: number
}
type Category = { id: number; name: string; question_count: number }
type Quiz = {
  id: number
  title: string
  description: string
  status: string
  duration_minutes: number
  passing_percent: number
  wrong_points: number
  selection_mode: string
  questions: number
  attempts: number
}

export function Questions() {
  const categories = useGet<Category[]>('/api/teacher/categories')
  const list = useGet<Question[]>('/api/teacher/questions')
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [difficulty, setDifficulty] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingDelete, setPendingDelete] = useState<Question | null>(null)

  const filtered = (list.data || []).filter((q) => {
    const matchText = q.text.toLowerCase().includes(search.toLowerCase())
    const matchCat = !categoryId || String(q.category_id) === categoryId
    const matchDiff = !difficulty || q.difficulty === difficulty
    return matchText && matchCat && matchDiff
  })

  async function confirmDelete() {
    if (!pendingDelete) return
    setError('')
    setNotice('')
    try {
      await api.delete(`/api/teacher/questions/${pendingDelete.id}`)
      setNotice('Question deleted.')
      list.reload()
    } catch (e) {
      setError(message(e))
    } finally {
      setPendingDelete(null)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold">Question bank</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Manage your reusable questions across categories and difficulties.
          </p>
        </div>
        <Link className="btn" to="/teacher/questions/new">
          <Plus className="size-5" /> Add question
        </Link>
      </div>

      <ErrorBanner text={error || list.error} />
      <SuccessBanner text={notice} />

      <div className="card grid gap-3 sm:grid-cols-3">
        <input
          className="input"
          placeholder="Search questions…"
          aria-label="Search questions"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="input"
          aria-label="Filter by category"
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
        >
          <option value="">All categories</option>
          {categories.data?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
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
        </select>
      </div>

      {list.loading && !list.data ? (
        <div className="card h-40 animate-pulse" />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No questions found"
          description={
            list.data?.length
              ? 'Try adjusting your search or filters.'
              : 'Add your first question or import a CSV/JSON file.'
          }
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Link className="btn" to="/teacher/questions/new">
                Add question
              </Link>
              <Link className="btn-secondary" to="/teacher/import">
                Import CSV/JSON
              </Link>
            </div>
          }
        />
      ) : (
        <Table
          head={['Question', 'Category', 'Difficulty', 'Points', 'Actions']}
          rows={filtered.map((q) => [
            <span className="line-clamp-2 max-w-md font-medium">{q.text}</span>,
            <Badge tone="slate">{q.category}</Badge>,
            <Badge tone={statusTone(q.difficulty)}>
              {q.difficulty.toLowerCase()}
            </Badge>,
            `${q.points}`,
            <div className="flex items-center gap-1">
              <Link
                to={`/teacher/questions/${q.id}/edit`}
                className="grid size-10 place-items-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700"
                aria-label={`Edit ${q.text}`}
              >
                <Pencil className="size-4" />
              </Link>
              <button
                type="button"
                className="grid size-10 cursor-pointer place-items-center rounded-xl text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                aria-label={`Delete ${q.text}`}
                onClick={() => setPendingDelete(q)}
              >
                <Trash2 className="size-4" />
              </button>
            </div>,
          ])}
        />
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete question?"
        message={`Are you sure you want to delete "${pendingDelete?.text}"? Questions used in a quiz cannot be removed.`}
        confirmLabel="Delete"
        danger
        onCancel={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
      />
    </div>
  )
}

export function QuestionForm() {
  const { id } = useParams()
  const isEdit = Boolean(id)
  const navigate = useNavigate()
  const categories = useGet<Category[]>('/api/teacher/categories')
  const existing = useGet<QuestionDetail>(
    id ? `/api/teacher/questions/${id}` : null,
  )

  const [text, setText] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [difficulty, setDifficulty] = useState('EASY')
  const [points, setPoints] = useState('1')
  const [options, setOptions] = useState(['', '', '', ''])
  const [correct, setCorrect] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (existing.data) {
      setText(existing.data.text)
      setCategoryId(String(existing.data.category_id))
      setDifficulty(existing.data.difficulty)
      setPoints(String(existing.data.points))
      setOptions(existing.data.options)
      setCorrect(existing.data.correct)
    }
  }, [existing.data])

  useEffect(() => {
    if (!isEdit && !categoryId && categories.data?.length) {
      setCategoryId(String(categories.data[0].id))
    }
  }, [isEdit, categoryId, categories.data])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!categoryId) return setError('Please create a category first.')
    if (options.some((o) => !o.trim())) {
      return setError('All four answer options are required.')
    }
    setBusy(true)
    setError('')
    const payload = {
      category_id: Number(categoryId),
      text: text.trim(),
      difficulty,
      points: Number(points),
      options: options.map((o) => o.trim()),
      correct,
    }
    try {
      if (isEdit) {
        await api.put(`/api/teacher/questions/${id}`, payload)
      } else {
        await api.post('/api/teacher/questions', payload)
      }
      navigate('/teacher/questions')
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-3xl font-extrabold">
          {isEdit ? 'Edit question' : 'New question'}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Provide four options and select the single correct answer.
        </p>
      </div>

      {!categories.loading && categories.data?.length === 0 && (
        <div className="card flex flex-wrap items-center justify-between gap-3 border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30">
          <p className="text-sm">
            Create at least one category before adding a question.
          </p>
          <Link className="btn" to="/teacher/categories">
            Manage categories
          </Link>
        </div>
      )}

      <form onSubmit={submit} className="card space-y-4">
        <ErrorBanner text={error || existing.error} />
        <label className="block text-sm font-medium">
          Question text
          <textarea
            className="input mt-1 min-h-24 p-3"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Write the question clearly…"
            required
            minLength={3}
          />
        </label>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block text-sm font-medium">
            Category
            <select
              className="input mt-1"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              required
            >
              <option value="" disabled>
                Choose…
              </option>
              {categories.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium">
            Difficulty
            <select
              className="input mt-1"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
            >
              <option value="EASY">Easy</option>
              <option value="MEDIUM">Medium</option>
              <option value="HARD">Hard</option>
            </select>
          </label>
          <label className="block text-sm font-medium">
            Points
            <input
              className="input mt-1"
              type="number"
              min="0.5"
              max="100"
              step="0.5"
              value={points}
              onChange={(e) => setPoints(e.target.value)}
              required
            />
          </label>
        </div>

        <fieldset className="space-y-2.5">
          <legend className="text-sm font-medium">
            Answer options (select the correct one)
          </legend>
          {options.map((opt, i) => (
            <div key={i} className="flex items-center gap-3">
              <input
                type="radio"
                name="correct"
                checked={correct === i}
                onChange={() => setCorrect(i)}
                aria-label={`Option ${String.fromCharCode(65 + i)} is correct`}
                className="accent-primary size-5 cursor-pointer"
              />
              <input
                className="input"
                value={opt}
                onChange={(e) =>
                  setOptions(
                    options.map((v, idx) => (idx === i ? e.target.value : v)),
                  )
                }
                placeholder={`Option ${String.fromCharCode(65 + i)}`}
                required
              />
            </div>
          ))}
        </fieldset>

        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
          <Link className="btn-secondary" to="/teacher/questions">
            Cancel
          </Link>
          <button className="btn" disabled={busy || !categories.data?.length}>
            {busy ? 'Saving…' : isEdit ? 'Save changes' : 'Save question'}
          </button>
        </div>
      </form>
    </div>
  )
}

export function Quizzes() {
  const list = useGet<Quiz[]>('/api/teacher/quizzes')
  const [tab, setTab] = useState<'ALL' | 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'>(
    'ALL',
  )
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [confirmState, setConfirmState] = useState<{
    title: string
    message: string
    danger?: boolean
    label: string
    run: () => Promise<void>
  } | null>(null)

  const shown = (list.data || []).filter((q) => {
    const matchTab = tab === 'ALL' || q.status === tab
    const matchSearch = q.title.toLowerCase().includes(search.toLowerCase())
    return matchTab && matchSearch
  })

  async function runAction(action: () => Promise<unknown>, okText: string) {
    setError('')
    setNotice('')
    try {
      await action()
      setNotice(okText)
      list.reload()
    } catch (e) {
      setError(message(e))
    } finally {
      setConfirmState(null)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold">Quiz management</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Create, publish, duplicate, archive, and inspect your quizzes.
          </p>
        </div>
        <Link className="btn" to="/teacher/quizzes/new">
          <Plus className="size-5" /> Create quiz
        </Link>
      </div>

      <ErrorBanner text={error || list.error} />
      <SuccessBanner text={notice} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex flex-wrap gap-2"
          role="tablist"
          aria-label="Quiz status filter"
        >
          {(['ALL', 'DRAFT', 'PUBLISHED', 'ARCHIVED'] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`min-h-10 cursor-pointer rounded-xl px-4 text-sm font-semibold transition ${
                tab === t
                  ? 'bg-primary text-white'
                  : 'bg-white text-slate-700 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {t === 'ALL' ? 'All' : t.charAt(0) + t.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
        <input
          className="input max-w-xs"
          placeholder="Search quizzes…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {list.loading && !list.data ? (
        <div className="card h-40 animate-pulse" />
      ) : shown.length === 0 ? (
        <EmptyState
          title="No quizzes in this view"
          description="Use the quiz builder to create a manual or randomized quiz."
          action={
            <Link className="btn" to="/teacher/quizzes/new">
              Create quiz
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {shown.map((q) => (
            <article key={q.id} className="card flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-extrabold">{q.title}</h2>
                  {q.description && (
                    <p className="mt-0.5 line-clamp-2 text-sm text-slate-600 dark:text-slate-300">
                      {q.description}
                    </p>
                  )}
                </div>
                <Badge tone={statusTone(q.status)}>
                  {q.status.toLowerCase()}
                </Badge>
              </div>
              <div className="flex flex-wrap gap-2 text-xs text-slate-600 dark:text-slate-300">
                <span>{q.duration_minutes} min</span>
                <span>•</span>
                <span>{q.questions} questions</span>
                <span>•</span>
                <span>{q.attempts} attempts</span>
                <span>•</span>
                <span className="capitalize">
                  {q.selection_mode.toLowerCase()} mode
                </span>
              </div>
              <div className="mt-auto flex flex-wrap gap-2 pt-2">
                <Link
                  className="btn-secondary px-3 text-sm"
                  to={`/teacher/quizzes/${q.id}/edit`}
                >
                  <Pencil className="size-4" /> Edit
                </Link>
                <button
                  type="button"
                  className="btn-secondary px-3 text-sm"
                  onClick={() =>
                    runAction(
                      () => api.post(`/api/teacher/quizzes/${q.id}/duplicate`),
                      `Duplicated "${q.title}" as a draft.`,
                    )
                  }
                >
                  <Copy className="size-4" /> Duplicate
                </button>
                {q.status !== 'PUBLISHED' && (
                  <button
                    type="button"
                    className="btn px-3 text-sm"
                    onClick={() =>
                      setConfirmState({
                        title: 'Publish quiz?',
                        message: `Students will be able to start "${q.title}" right away.`,
                        label: 'Publish',
                        run: () =>
                          runAction(
                            () =>
                              api.put(`/api/teacher/quizzes/${q.id}/status`, {
                                status: 'PUBLISHED',
                              }),
                            `"${q.title}" is now published.`,
                          ),
                      })
                    }
                  >
                    <Send className="size-4" /> Publish
                  </button>
                )}
                {q.status !== 'ARCHIVED' && (
                  <button
                    type="button"
                    className="btn-secondary px-3 text-sm"
                    onClick={() =>
                      setConfirmState({
                        title: 'Archive quiz?',
                        message: `"${q.title}" will be hidden from students.`,
                        label: 'Archive',
                        danger: true,
                        run: () =>
                          runAction(
                            () =>
                              api.put(`/api/teacher/quizzes/${q.id}/status`, {
                                status: 'ARCHIVED',
                              }),
                            `"${q.title}" was archived.`,
                          ),
                      })
                    }
                  >
                    <Archive className="size-4" /> Archive
                  </button>
                )}
                <Link
                  className="btn-secondary px-3 text-sm"
                  to={`/teacher/results?quiz_id=${q.id}`}
                >
                  <BarChart3 className="size-4" /> Results
                </Link>
                {q.attempts === 0 && (
                  <button
                    type="button"
                    className="btn-secondary px-3 text-sm text-red-600 dark:text-red-400"
                    aria-label={`Delete ${q.title}`}
                    onClick={() =>
                      setConfirmState({
                        title: 'Delete quiz?',
                        message: `Permanently delete "${q.title}"? This cannot be undone.`,
                        label: 'Delete',
                        danger: true,
                        run: () =>
                          runAction(
                            () => api.delete(`/api/teacher/quizzes/${q.id}`),
                            `"${q.title}" was deleted.`,
                          ),
                      })
                    }
                  >
                    <Trash2 className="size-4" />
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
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
