import {
  Archive,
  BarChart3,
  CalendarClock,
  Copy,
  Pencil,
  Plus,
  Send,
  Trash2,
  X,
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

type QuestionType = 'SINGLE_CHOICE' | 'TRUE_FALSE' | 'MULTIPLE_SELECT'

type Question = {
  id: number
  text: string
  question_type?: QuestionType
  difficulty: string
  points: number
  category_id: number
  category: string
  option_count?: number
  has_explanation?: boolean
}
type QuestionDetail = {
  id: number
  category_id: number
  text: string
  question_type?: QuestionType
  explanation?: string
  partial_credit?: boolean
  difficulty: string
  points: number
  options: string[]
  correct: number
  correct_indices?: number[]
}
type Category = { id: number; name: string; question_count: number }
type Quiz = {
  id: number
  title: string
  description: string
  status: string
  availability?: string
  opens_at?: string | null
  closes_at?: string | null
  max_attempts?: number | null
  duration_minutes: number
  passing_percent: number
  wrong_points: number
  selection_mode: string
  questions: number
  attempts: number
}

function questionTypeLabel(t?: string): string {
  switch (t) {
    case 'TRUE_FALSE':
      return 'True / False'
    case 'MULTIPLE_SELECT':
      return 'Multiple select'
    default:
      return 'Single choice'
  }
}

export function Questions() {
  const categories = useGet<Category[]>('/api/teacher/categories')
  const list = useGet<Question[]>('/api/teacher/questions')
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [difficulty, setDifficulty] = useState('')
  const [qType, setQType] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingDelete, setPendingDelete] = useState<Question | null>(null)

  const filtered = (list.data || []).filter((q) => {
    const matchText = q.text.toLowerCase().includes(search.toLowerCase())
    const matchCat = !categoryId || String(q.category_id) === categoryId
    const matchDiff = !difficulty || q.difficulty === difficulty
    const matchType = !qType || (q.question_type || 'SINGLE_CHOICE') === qType
    return matchText && matchCat && matchDiff && matchType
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
            Manage single-choice, True/False, and multiple-select questions with
            explanations.
          </p>
        </div>
        <Link className="btn" to="/teacher/questions/new">
          <Plus className="size-5" /> Add question
        </Link>
      </div>

      <ErrorBanner text={error || list.error} />
      <SuccessBanner text={notice} />

      <div className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
          aria-label="Filter by type"
          value={qType}
          onChange={(e) => setQType(e.target.value)}
        >
          <option value="">All types</option>
          <option value="SINGLE_CHOICE">Single choice</option>
          <option value="TRUE_FALSE">True / False</option>
          <option value="MULTIPLE_SELECT">Multiple select</option>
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
          head={[
            'Question',
            'Type',
            'Category',
            'Difficulty',
            'Pts',
            'Actions',
          ]}
          rows={filtered.map((q) => [
            <div className="max-w-md space-y-1">
              <span className="line-clamp-2 font-medium">{q.text}</span>
              <div className="flex flex-wrap gap-1.5 text-xs text-slate-500">
                {q.option_count ? <span>{q.option_count} options</span> : null}
                {q.has_explanation && <Badge tone="emerald">Explanation</Badge>}
              </div>
            </div>,
            <Badge tone="violet">{questionTypeLabel(q.question_type)}</Badge>,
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
  const [questionType, setQuestionType] =
    useState<QuestionType>('SINGLE_CHOICE')
  const [explanation, setExplanation] = useState('')
  const [partialCredit, setPartialCredit] = useState(false)
  const [categoryId, setCategoryId] = useState('')
  const [difficulty, setDifficulty] = useState('EASY')
  const [points, setPoints] = useState('1')
  const [options, setOptions] = useState(['', '', '', ''])
  const [correctIndices, setCorrectIndices] = useState<number[]>([0])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (existing.data) {
      setText(existing.data.text)
      setQuestionType(existing.data.question_type || 'SINGLE_CHOICE')
      setExplanation(existing.data.explanation || '')
      setPartialCredit(Boolean(existing.data.partial_credit))
      setCategoryId(String(existing.data.category_id))
      setDifficulty(existing.data.difficulty)
      setPoints(String(existing.data.points))
      setOptions(existing.data.options)
      setCorrectIndices(
        existing.data.correct_indices?.length
          ? existing.data.correct_indices
          : [existing.data.correct],
      )
    }
  }, [existing.data])

  useEffect(() => {
    if (!isEdit && !categoryId && categories.data?.length) {
      setCategoryId(String(categories.data[0].id))
    }
  }, [isEdit, categoryId, categories.data])

  function switchType(nextType: QuestionType) {
    setQuestionType(nextType)
    setError('')
    if (nextType === 'TRUE_FALSE') {
      setOptions(['True', 'False'])
      setCorrectIndices([0])
      setPartialCredit(false)
    } else if (nextType === 'SINGLE_CHOICE') {
      setOptions((prev) =>
        prev.length === 2 && prev[0] === 'True' && prev[1] === 'False'
          ? ['', '', '', '']
          : prev,
      )
      setCorrectIndices((prev) => [prev[0] ?? 0])
      setPartialCredit(false)
    } else {
      setOptions((prev) =>
        prev.length === 2 && prev[0] === 'True' && prev[1] === 'False'
          ? ['', '', '', '']
          : prev,
      )
      setCorrectIndices((prev) => (prev.length >= 2 ? prev : [0, 1]))
    }
  }

  function addOption() {
    if (options.length >= 10) return
    setOptions([...options, ''])
  }

  function removeOption(idx: number) {
    if (options.length <= 2) return
    setOptions(options.filter((_, i) => i !== idx))
    setCorrectIndices((prev) =>
      prev.filter((i) => i !== idx).map((i) => (i > idx ? i - 1 : i)),
    )
  }

  function toggleCorrect(idx: number) {
    if (questionType === 'MULTIPLE_SELECT') {
      setCorrectIndices((prev) =>
        prev.includes(idx)
          ? prev.filter((i) => i !== idx)
          : [...prev, idx].sort((a, b) => a - b),
      )
    } else {
      setCorrectIndices([idx])
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!categoryId) return setError('Please create a category first.')
    if (options.length < 2) {
      return setError('Add at least two answer options.')
    }
    if (options.some((o) => !o.trim())) {
      return setError('All answer options must be filled in.')
    }
    if (questionType === 'MULTIPLE_SELECT' && correctIndices.length < 2) {
      return setError(
        'Select at least two correct answers for a multiple-select question.',
      )
    }
    if (questionType !== 'MULTIPLE_SELECT' && correctIndices.length !== 1) {
      return setError('Select exactly one correct answer.')
    }
    setBusy(true)
    setError('')
    const payload = {
      category_id: Number(categoryId),
      text: text.trim(),
      question_type: questionType,
      explanation: explanation.trim() || null,
      partial_credit:
        questionType === 'MULTIPLE_SELECT' ? partialCredit : false,
      difficulty,
      points: Number(points),
      options: options.map((o) => o.trim()),
      correct: correctIndices[0],
      correct_indices: correctIndices,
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

  const isTrueFalse = questionType === 'TRUE_FALSE'
  const isMulti = questionType === 'MULTIPLE_SELECT'

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-3xl font-extrabold">
          {isEdit ? 'Edit question' : 'New question'}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Choose a question type, configure answer options, and optionally add
          an explanation shown during review.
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

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Question type</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {(
              [
                ['SINGLE_CHOICE', 'Single choice (MCQ)'],
                ['TRUE_FALSE', 'True / False'],
                ['MULTIPLE_SELECT', 'Multiple select'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={questionType === value}
                onClick={() => switchType(value)}
                className={`min-h-11 cursor-pointer rounded-xl border-2 px-3 text-sm font-semibold transition ${
                  questionType === value
                    ? 'border-primary bg-indigo-50 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </fieldset>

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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <legend className="text-sm font-medium">
              {isMulti
                ? 'Answer options (check 2 or more correct answers)'
                : isTrueFalse
                  ? 'Select the correct answer'
                  : 'Answer options (select the single correct answer)'}
            </legend>
            {!isTrueFalse && options.length < 10 && (
              <button
                type="button"
                className="btn-secondary min-h-9 px-3 text-xs"
                onClick={addOption}
              >
                <Plus className="size-3.5" /> Add option
              </button>
            )}
          </div>

          {options.map((opt, i) => {
            const checked = correctIndices.includes(i)
            return (
              <div key={i} className="flex items-center gap-2.5">
                <input
                  type={isMulti ? 'checkbox' : 'radio'}
                  name={isMulti ? `correct-${i}` : 'correct'}
                  checked={checked}
                  onChange={() => toggleCorrect(i)}
                  aria-label={`Mark option ${String.fromCharCode(65 + i)} as correct`}
                  className="accent-primary size-5 shrink-0 cursor-pointer"
                />
                {isTrueFalse ? (
                  <button
                    type="button"
                    onClick={() => toggleCorrect(i)}
                    className={`min-h-11 flex-1 cursor-pointer rounded-xl border-2 px-4 text-left font-semibold transition ${
                      checked
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {opt}
                  </button>
                ) : (
                  <>
                    <input
                      className={`input ${checked ? 'border-emerald-500' : ''}`}
                      value={opt}
                      onChange={(e) =>
                        setOptions(
                          options.map((v, idx) =>
                            idx === i ? e.target.value : v,
                          ),
                        )
                      }
                      placeholder={`Option ${String.fromCharCode(65 + i)}`}
                      required
                    />
                    {options.length > 2 && (
                      <button
                        type="button"
                        className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                        aria-label={`Remove option ${String.fromCharCode(65 + i)}`}
                        onClick={() => removeOption(i)}
                      >
                        <X className="size-4" />
                      </button>
                    )}
                  </>
                )}
              </div>
            )
          })}

          {isMulti && (
            <label className="flex min-h-10 cursor-pointer items-center gap-2.5 pt-1 text-sm">
              <input
                type="checkbox"
                className="accent-primary size-4"
                checked={partialCredit}
                onChange={(e) => setPartialCredit(e.target.checked)}
              />
              Allow partial credit (penalizes wrong selections, clamped at 0)
            </label>
          )}
        </fieldset>

        <label className="block text-sm font-medium">
          Explanation (optional)
          <textarea
            className="input mt-1 min-h-24 p-3"
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            placeholder="Explain why the correct answer is right. Shown to students during review when corrections are enabled."
            maxLength={2000}
          />
        </label>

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
  const [tab, setTab] = useState<
    'ALL' | 'DRAFT' | 'SCHEDULED' | 'AVAILABLE' | 'CLOSED' | 'ARCHIVED'
  >('ALL')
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
    const state = q.availability || q.status
    const matchTab = tab === 'ALL' || state === tab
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
            Create, schedule, publish, duplicate, archive, and inspect your
            quizzes.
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
          {(
            [
              'ALL',
              'DRAFT',
              'SCHEDULED',
              'AVAILABLE',
              'CLOSED',
              'ARCHIVED',
            ] as const
          ).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`min-h-10 cursor-pointer rounded-xl px-3.5 text-sm font-semibold transition ${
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
          description="Use the quiz builder to create a manual, randomized, or scheduled quiz."
          action={
            <Link className="btn" to="/teacher/quizzes/new">
              Create quiz
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {shown.map((q) => {
            const state = q.availability || q.status
            return (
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
                  <Badge tone={statusTone(state)}>{state.toLowerCase()}</Badge>
                </div>
                <div className="flex flex-wrap gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <span>{q.duration_minutes} min</span>
                  <span>•</span>
                  <span>{q.questions} questions</span>
                  <span>•</span>
                  <span>{q.attempts} attempts</span>
                  <span>•</span>
                  <span>
                    {q.max_attempts == null
                      ? 'Unlimited tries'
                      : `Max ${q.max_attempts} ${q.max_attempts === 1 ? 'try' : 'tries'}`}
                  </span>
                </div>
                {(q.opens_at || q.closes_at) && (
                  <p className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                    <CalendarClock className="size-3.5 shrink-0" />
                    {q.opens_at && (
                      <span>
                        Opens: {new Date(q.opens_at).toLocaleString()}
                      </span>
                    )}
                    {q.opens_at && q.closes_at && <span>•</span>}
                    {q.closes_at && (
                      <span>
                        Closes: {new Date(q.closes_at).toLocaleString()}
                      </span>
                    )}
                  </p>
                )}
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
                        () =>
                          api.post(`/api/teacher/quizzes/${q.id}/duplicate`),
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
                          message: `Students will be notified and see "${q.title}" according to its schedule.`,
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
            )
          })}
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
