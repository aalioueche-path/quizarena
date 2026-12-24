import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, message, useGet } from '../api'
import { Badge, ErrorBanner, statusTone } from '../ui'

type Question = {
  id: number
  text: string
  difficulty: 'EASY' | 'MEDIUM' | 'HARD'
  points: number
  category: string
}
type QuizDetail = {
  id: number
  title: string
  description: string
  status: string
  duration_minutes: number
  margin_seconds: number
  passing_percent: number
  wrong_points: number
  selection_mode: 'MANUAL' | 'RANDOM'
  show_corrections: boolean
  question_ids: number[]
  rules: Record<string, number>
  attempts: number
}
type Defaults = {
  duration_minutes: number
  passing_percent: number
  wrong_points: number
  margin_seconds: number
  show_corrections: boolean
}

export default function QuizBuilder() {
  const { id } = useParams()
  const isEdit = Boolean(id)
  const navigate = useNavigate()
  const questions = useGet<Question[]>('/api/teacher/questions')
  const defaults = useGet<Defaults>(isEdit ? null : '/api/teacher/defaults')
  const existing = useGet<QuizDetail>(id ? `/api/teacher/quizzes/${id}` : null)

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [durationMinutes, setDurationMinutes] = useState(15)
  const [marginSeconds, setMarginSeconds] = useState(10)
  const [passingPercent, setPassingPercent] = useState(50)
  const [wrongPoints, setWrongPoints] = useState(0)
  const [showCorrections, setShowCorrections] = useState(true)
  const [mode, setMode] = useState<'MANUAL' | 'RANDOM'>('MANUAL')
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [rules, setRules] = useState({ EASY: 0, MEDIUM: 0, HARD: 0 })
  const [qSearch, setQSearch] = useState('')
  const [qDiff, setQDiff] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (defaults.data && !isEdit) {
      setDurationMinutes(defaults.data.duration_minutes)
      setMarginSeconds(defaults.data.margin_seconds)
      setPassingPercent(defaults.data.passing_percent)
      setWrongPoints(defaults.data.wrong_points)
      setShowCorrections(defaults.data.show_corrections)
    }
  }, [defaults.data, isEdit])

  useEffect(() => {
    if (existing.data) {
      setTitle(existing.data.title)
      setDescription(existing.data.description)
      setDurationMinutes(existing.data.duration_minutes)
      setMarginSeconds(existing.data.margin_seconds)
      setPassingPercent(existing.data.passing_percent)
      setWrongPoints(existing.data.wrong_points)
      setShowCorrections(existing.data.show_corrections)
      setMode(existing.data.selection_mode)
      setSelectedIds(existing.data.question_ids)
      setRules({
        EASY: existing.data.rules.EASY || 0,
        MEDIUM: existing.data.rules.MEDIUM || 0,
        HARD: existing.data.rules.HARD || 0,
      })
    }
  }, [existing.data])

  const hasAttempts = (existing.data?.attempts || 0) > 0
  const bankCounts = {
    EASY: (questions.data || []).filter((q) => q.difficulty === 'EASY').length,
    MEDIUM: (questions.data || []).filter((q) => q.difficulty === 'MEDIUM')
      .length,
    HARD: (questions.data || []).filter((q) => q.difficulty === 'HARD').length,
  }
  const totalSelected =
    mode === 'RANDOM'
      ? rules.EASY + rules.MEDIUM + rules.HARD
      : selectedIds.length

  const filteredQuestions = (questions.data || []).filter((q) => {
    const matchText = q.text.toLowerCase().includes(qSearch.toLowerCase())
    const matchDiff = !qDiff || q.difficulty === qDiff
    return matchText && matchDiff
  })

  function toggleQuestion(qid: number) {
    setSelectedIds((prev) =>
      prev.includes(qid) ? prev.filter((x) => x !== qid) : [...prev, qid],
    )
  }

  async function save(publish: boolean) {
    if (title.trim().length < 3) {
      return setError('Quiz title must be at least 3 characters.')
    }
    if (mode === 'MANUAL' && selectedIds.length === 0) {
      return setError('Select at least one question.')
    }
    if (mode === 'RANDOM') {
      if (publish && totalSelected === 0) {
        return setError('Set at least one difficulty quota to publish.')
      }
      for (const level of ['EASY', 'MEDIUM', 'HARD'] as const) {
        if (rules[level] > bankCounts[level]) {
          return setError(
            `Not enough ${level.toLowerCase()} questions in your bank (requested ${rules[level]}, available ${bankCounts[level]}).`,
          )
        }
      }
    }
    setBusy(true)
    setError('')
    const payload = {
      title: title.trim(),
      description: description.trim(),
      duration_minutes: Number(durationMinutes),
      margin_seconds: Number(marginSeconds),
      passing_percent: Number(passingPercent),
      wrong_points: Number(wrongPoints),
      selection_mode: mode,
      show_corrections: showCorrections,
      question_ids: mode === 'MANUAL' ? selectedIds : [],
      rules: mode === 'RANDOM' ? rules : {},
      publish,
    }
    try {
      if (isEdit) {
        await api.put(`/api/teacher/quizzes/${id}`, payload)
      } else {
        await api.post('/api/teacher/quizzes', payload)
      }
      navigate('/teacher/quizzes')
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold">
            {isEdit ? 'Edit quiz' : 'Quiz builder'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Configure details, timing, scoring, and manual or randomized
            question selection.
          </p>
        </div>
        <Link className="btn-secondary" to="/teacher/quizzes">
          Back to quizzes
        </Link>
      </div>

      <ErrorBanner text={error || existing.error} />

      <section className="card space-y-4">
        <h2 className="text-lg font-extrabold">1. Basic details</h2>
        <label className="block text-sm font-medium">
          Quiz title
          <input
            className="input mt-1"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Midterm Web Engineering"
            required
          />
        </label>
        <label className="block text-sm font-medium">
          Description & instructions
          <textarea
            className="input mt-1 min-h-20 p-3"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Short overview shown to students before starting…"
          />
        </label>
      </section>

      <section className="card space-y-4">
        <h2 className="text-lg font-extrabold">2. Timing and scoring</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-sm font-medium">
            Duration (minutes)
            <input
              className="input mt-1"
              type="number"
              min={1}
              max={180}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
            />
          </label>
          <label className="block text-sm font-medium">
            Grace margin (s)
            <input
              className="input mt-1"
              type="number"
              min={0}
              max={300}
              value={marginSeconds}
              onChange={(e) => setMarginSeconds(Number(e.target.value))}
            />
          </label>
          <label className="block text-sm font-medium">
            Passing score (%)
            <input
              className="input mt-1"
              type="number"
              min={0}
              max={100}
              value={passingPercent}
              onChange={(e) => setPassingPercent(Number(e.target.value))}
            />
          </label>
          <label className="block text-sm font-medium">
            Penalty per wrong answer
            <input
              className="input mt-1"
              type="number"
              min={0}
              max={100}
              step="0.25"
              value={wrongPoints}
              onChange={(e) => setWrongPoints(Number(e.target.value))}
            />
          </label>
        </div>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
          <input
            type="checkbox"
            className="accent-primary size-5"
            checked={showCorrections}
            onChange={(e) => setShowCorrections(e.target.checked)}
          />
          Allow students to view answer corrections after submission
        </label>
      </section>

      <section className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold">3. Question selection</h2>
          {hasAttempts && (
            <Badge tone="amber">
              Locked because students already started this quiz
            </Badge>
          )}
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          {(['MANUAL', 'RANDOM'] as const).map((m) => (
            <button
              key={m}
              type="button"
              disabled={hasAttempts}
              onClick={() => setMode(m)}
              className={`min-h-12 cursor-pointer rounded-xl border-2 px-4 text-left transition disabled:opacity-60 ${
                mode === m
                  ? 'border-primary bg-indigo-50 dark:bg-indigo-500/15'
                  : 'border-slate-200 dark:border-slate-700'
              }`}
            >
              <b className="block text-sm">
                {m === 'MANUAL' ? 'Manual selection' : 'Random by difficulty'}
              </b>
              <span className="text-xs text-slate-600 dark:text-slate-300">
                {m === 'MANUAL'
                  ? 'Hand-pick exact questions from your bank.'
                  : 'Sample easy, medium, and hard quotas per student.'}
              </span>
            </button>
          ))}
        </div>

        {mode === 'RANDOM' ? (
          <div className="grid gap-4 sm:grid-cols-3">
            {(['EASY', 'MEDIUM', 'HARD'] as const).map((level) => (
              <label key={level} className="block text-sm font-medium">
                <span className="flex items-center justify-between">
                  <span className="capitalize">
                    {level.toLowerCase()} quota
                  </span>
                  <span className="text-xs text-slate-500">
                    {bankCounts[level]} available
                  </span>
                </span>
                <input
                  className="input mt-1"
                  type="number"
                  min={0}
                  max={bankCounts[level]}
                  disabled={hasAttempts}
                  value={rules[level]}
                  onChange={(e) =>
                    setRules({ ...rules, [level]: Number(e.target.value) })
                  }
                />
              </label>
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                className="input"
                placeholder="Filter bank questions…"
                value={qSearch}
                onChange={(e) => setQSearch(e.target.value)}
              />
              <select
                className="input"
                aria-label="Filter difficulty"
                value={qDiff}
                onChange={(e) => setQDiff(e.target.value)}
              >
                <option value="">All difficulties</option>
                <option value="EASY">Easy</option>
                <option value="MEDIUM">Medium</option>
                <option value="HARD">Hard</option>
              </select>
            </div>
            <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
              {filteredQuestions.map((q) => {
                const checked = selectedIds.includes(q.id)
                return (
                  <label
                    key={q.id}
                    className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border p-3 transition ${
                      checked
                        ? 'border-primary bg-indigo-50/70 dark:bg-indigo-500/15'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={hasAttempts}
                      checked={checked}
                      onChange={() => toggleQuestion(q.id)}
                      className="accent-primary size-5 shrink-0"
                    />
                    <span className="mr-auto text-sm font-medium">
                      {q.text}
                    </span>
                    <div className="flex shrink-0 items-center gap-2">
                      <Badge tone={statusTone(q.difficulty)}>
                        {q.difficulty.toLowerCase()}
                      </Badge>
                      <span className="text-xs text-slate-500">
                        {q.points} pts
                      </span>
                    </div>
                  </label>
                )
              })}
              {filteredQuestions.length === 0 && (
                <p className="py-4 text-center text-sm text-slate-500">
                  No questions match your filter.{' '}
                  <Link
                    className="text-primary underline"
                    to="/teacher/questions/new"
                  >
                    Add a question
                  </Link>
                  .
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      <section className="card space-y-2">
        <h2 className="text-lg font-extrabold">4. Preview summary</h2>
        <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900">
            <p className="text-xs text-slate-500">Questions</p>
            <p className="text-lg font-extrabold">{totalSelected}</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900">
            <p className="text-xs text-slate-500">Duration</p>
            <p className="text-lg font-extrabold">{durationMinutes} min</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900">
            <p className="text-xs text-slate-500">Passing score</p>
            <p className="text-lg font-extrabold">{passingPercent}%</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900">
            <p className="text-xs text-slate-500">Corrections</p>
            <p className="text-lg font-extrabold">
              {showCorrections ? 'Shown' : 'Hidden'}
            </p>
          </div>
        </div>
      </section>

      <div className="fixed right-0 bottom-0 left-0 z-10 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur-xs lg:left-60 dark:border-slate-700 dark:bg-slate-900/95">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2">
          <span className="text-sm text-slate-600 dark:text-slate-300">
            {totalSelected} question(s) selected
          </span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-secondary"
              disabled={busy}
              onClick={() => save(false)}
            >
              Save draft
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => save(true)}
            >
              {busy ? 'Saving…' : 'Publish'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
