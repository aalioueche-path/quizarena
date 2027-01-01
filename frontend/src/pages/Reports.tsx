import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, message, useGet } from '../api'
import { download, Table } from '../table'
import { ErrorBanner } from '../ui'

type Row = {
  id: number
  student: string
  quiz: string
  score: number
  percent: number
  seconds: number
  status: string
  date: string
}
type Rank = {
  rank: number
  student: string
  score: number
  seconds: number
  me: boolean
}
type Stats = {
  attempts: number
  average: number
  lowest: number
  highest: number
  buckets: number[]
  missed: { text: string; miss_rate: number }[]
}
type Quiz = { id: number; title: string }

function Picker({
  path,
  value,
  onChange,
  any,
}: {
  path: string
  value: string
  onChange: (value: string) => void
  any: string
}) {
  const { data } = useGet<Quiz[]>(path)
  return (
    <select
      className="input"
      aria-label="Quiz"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">{any}</option>
      {data?.map((q) => (
        <option key={q.id} value={q.id}>
          {q.title}
        </option>
      ))}
    </select>
  )
}

export function History() {
  const { data, error } = useGet<Row[]>('/api/student/history')
  const [search, setSearch] = useState('')
  const shown = (data || []).filter((r) =>
    r.quiz.toLowerCase().includes(search.toLowerCase()),
  )
  return (
    <div className="space-y-4">
      <h1 className="text-3xl font-extrabold">History</h1>
      <input
        className="input"
        placeholder="Search by quiz…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <ErrorBanner text={error} />
      <Table
        head={['Quiz', 'Date', 'Score', 'Time (s)', 'Action']}
        rows={shown.map((r) => [
          r.quiz,
          r.date,
          `${r.score} (${r.percent}%)`,
          r.seconds,
          <Link
            className="text-primary font-medium underline"
            to={`/student/results/${r.id}`}
          >
            View result
          </Link>,
        ])}
      />
    </div>
  )
}

function Ranking({ quiz }: { quiz: string }) {
  const { data, error } = useGet<Rank[]>(
    `/api/student/leaderboard?quiz_id=${quiz}`,
  )
  if (!data) return <p role="status">{error || 'Loading…'}</p>
  return (
    <Table
      head={['Rank', 'Student', 'Score', 'Time (s)']}
      highlight={(i) => data[i].me}
      rows={data.map((r) => [
        ['1st', '2nd', '3rd'][r.rank - 1] || `#${r.rank}`,
        r.me ? `${r.student} (you)` : r.student,
        r.score,
        r.seconds,
      ])}
    />
  )
}

export function Leaderboard() {
  const [quiz, setQuiz] = useState('')
  return (
    <div className="space-y-4">
      <h1 className="text-3xl font-extrabold">Leaderboard</h1>
      <Picker
        path="/api/student/quizzes"
        value={quiz}
        onChange={setQuiz}
        any="Choose a quiz"
      />
      {quiz ? (
        <Ranking key={quiz} quiz={quiz} />
      ) : (
        <p className="card text-sm text-slate-600 dark:text-slate-300">
          Select a quiz above to view student rankings.
        </p>
      )}
    </div>
  )
}

export function TeacherResults() {
  const [params] = useSearchParams()
  const [quiz, setQuiz] = useState(params.get('quiz_id') || '')
  const [student, setStudent] = useState('')
  const [review, setReview] = useState<
    {
      text: string
      selected: string | null
      correct: string
      outcome?: string
      explanation?: string | null
    }[]
  >([])
  const [error, setError] = useState('')
  const query = quiz
    ? `/api/teacher/results?quiz_id=${quiz}`
    : '/api/teacher/results'
  const list = useGet<Row[]>(query)
  const shown = (list.data || []).filter((r) =>
    r.student.toLowerCase().includes(student.toLowerCase()),
  )
  async function view(id: number) {
    setError('')
    try {
      setReview((await api.get(`/api/teacher/results/${id}`)).data)
    } catch (e) {
      setError(message(e))
    }
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold">Results</h1>
        <button
          type="button"
          className="btn"
          disabled={!shown.length}
          onClick={() => download('results.csv', shown)}
        >
          Export CSV
        </button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Picker
          path="/api/teacher/quizzes"
          value={quiz}
          onChange={setQuiz}
          any="All quizzes"
        />
        <input
          className="input"
          placeholder="Filter by student…"
          value={student}
          onChange={(e) => setStudent(e.target.value)}
        />
      </div>
      <ErrorBanner text={error || list.error} />
      <Table
        head={['Student', 'Quiz', 'Score', 'Time (s)', 'Status', 'Action']}
        rows={shown.map((r) => [
          r.student,
          r.quiz,
          `${r.score} (${r.percent}%)`,
          r.seconds,
          r.status.toLowerCase(),
          <button
            type="button"
            className="text-primary cursor-pointer font-medium underline"
            onClick={() => view(r.id)}
          >
            View
          </button>,
        ])}
      />
      {review.length > 0 && (
        <div className="space-y-3 pt-2">
          <h2 className="text-xl font-extrabold">Attempt corrections</h2>
          {review.map((q, i) => (
            <div key={i} className="card space-y-1.5">
              <b>{q.text}</b>
              <p className="text-sm">Answered: {q.selected ?? 'none'}</p>
              <p className="text-sm text-emerald-700 dark:text-emerald-400">
                Correct: {q.correct}
              </p>
              {q.explanation && (
                <p className="rounded-xl bg-indigo-50/70 p-2.5 text-xs whitespace-pre-line text-indigo-950 dark:bg-indigo-950/30 dark:text-indigo-200">
                  <b>Explanation:</b> {q.explanation}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function Charts({ quiz }: { quiz: string }) {
  const path = quiz
    ? `/api/teacher/analytics?quiz_id=${quiz}`
    : '/api/teacher/analytics'
  const { data, error } = useGet<Stats>(path)
  if (!data) return <p role="status">{error || 'Loading…'}</p>
  if (!data.attempts) return <p className="card">No attempts yet.</p>
  const top = Math.max(1, ...data.buckets)
  return (
    <>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {(['attempts', 'average', 'lowest', 'highest'] as const).map((key) => (
          <div key={key} className="card rise">
            <p className="text-3xl font-extrabold">
              {data[key]}
              {key !== 'attempts' && '%'}
            </p>
            <p className="text-sm text-slate-500 capitalize">{key}</p>
          </div>
        ))}
      </div>
      <div className="card">
        <h2 className="mb-3 font-semibold">Score distribution</h2>
        <div className="flex h-48 items-end gap-2">
          {data.buckets.map((count, i) => (
            <div
              key={i}
              className="flex h-full flex-1 flex-col justify-end text-center text-xs sm:text-sm"
            >
              <b>{count}</b>
              <div
                className="from-primary to-secondary rounded-t-lg bg-linear-to-t transition-all"
                style={{ height: `${(count / top) * 75}%` }}
              />
              <span className="mt-1">
                {i * 20}-{i === 4 ? 100 : i * 20 + 19}%
              </span>
            </div>
          ))}
        </div>
      </div>
      <h2 className="text-lg font-extrabold">Most missed questions</h2>
      <Table
        head={['Question', 'Missed']}
        rows={data.missed.map((m) => [m.text, `${m.miss_rate}%`])}
      />
    </>
  )
}

export function Analytics() {
  const [quiz, setQuiz] = useState('')
  return (
    <div className="space-y-4">
      <h1 className="text-3xl font-extrabold">Analytics</h1>
      <Picker
        path="/api/teacher/quizzes"
        value={quiz}
        onChange={setQuiz}
        any="All quizzes"
      />
      <Charts key={quiz} quiz={quiz} />
    </div>
  )
}
