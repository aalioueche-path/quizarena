import { Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useGet } from '../api'
import { useAuth } from '../auth'
import { Badge, CountUp, ErrorBanner, statusTone } from '../ui'

type AttemptItem = {
  id: number
  student: string
  quiz: string
  score: number
  percent: number
  status: string
  date: string
}
type DashboardPayload = {
  stats: Record<string, number>
  recent_attempts: AttemptItem[]
  available_quizzes?: {
    id: number
    title: string
    minutes: number
    questions: number
    availability?: string
    active_attempt_id?: number | null
    attempt_id: number | null
    attempt_status: string | null
  }[]
  performance?: {
    id: number
    title: string
    attempts: number
    average: number
  }[]
  overview?: Record<string, number>
  recent_users?: {
    id: number
    full_name: string
    email: string
    role: string
    is_active: boolean
  }[]
}

export default function Dashboard() {
  const { user } = useAuth()
  const { data, error, loading } = useGet<DashboardPayload>('/api/dashboard')

  const statLinks: Record<string, string> =
    user!.role === 'STUDENT'
      ? {
          available: '/student/quizzes',
          completed: '/student/history',
          average: '/student/history',
        }
      : user!.role === 'TEACHER'
        ? {
            quizzes: '/teacher/quizzes',
            questions: '/teacher/questions',
            attempts: '/teacher/results',
            average: '/teacher/analytics',
          }
        : {
            users: '/admin/users',
            students: '/admin/users',
            teachers: '/admin/users',
            quizzes: '/admin/quizzes',
            questions: '/admin/quizzes',
            attempts: '/admin/dashboard',
          }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="rise text-3xl font-extrabold">
            Welcome, {user!.full_name}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {user!.role === 'STUDENT'
              ? 'Track your progress and jump into your next quiz.'
              : user!.role === 'TEACHER'
                ? 'Overview of your question bank, quizzes, and student performance.'
                : 'Live platform health, users, and activity overview.'}
          </p>
        </div>
        {user!.role === 'TEACHER' && (
          <div className="flex flex-wrap gap-2">
            <Link className="btn-secondary" to="/teacher/questions/new">
              Add question
            </Link>
            <Link className="btn" to="/teacher/quizzes/new">
              <Plus className="size-4" /> Create quiz
            </Link>
          </div>
        )}
        {user!.role === 'ADMIN' && (
          <Link className="btn" to="/admin/users">
            Manage users
          </Link>
        )}
        {user!.role === 'STUDENT' && (
          <Link className="btn" to="/student/quizzes">
            Browse quizzes
          </Link>
        )}
      </div>

      <ErrorBanner text={error} />

      {loading && !data && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="card h-28 animate-pulse" />
          ))}
        </div>
      )}

      {data && (
        <>
          <div
            className={`grid gap-4 sm:grid-cols-2 ${
              Object.keys(data.stats).length === 4
                ? 'xl:grid-cols-4'
                : 'xl:grid-cols-3'
            }`}
          >
            {Object.entries(data.stats).map(([label, value], i) => (
              <Link
                key={label}
                to={statLinks[label] || '#'}
                className="card rise border-t-primary block border-t-4 transition hover:-translate-y-0.5 hover:shadow-md"
                style={{ animationDelay: `${i * 60}ms` }}
              >
                <p className="text-4xl font-extrabold">
                  <CountUp to={value} />
                  {label === 'average' && '%'}
                </p>
                <p className="mt-1 text-sm text-slate-600 capitalize dark:text-slate-300">
                  {label}
                </p>
              </Link>
            ))}
          </div>

          {user!.role === 'STUDENT' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <section className="card space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-extrabold">Available quizzes</h2>
                  <Link
                    className="text-primary text-sm font-medium hover:underline"
                    to="/student/quizzes"
                  >
                    View all
                  </Link>
                </div>
                {!data.available_quizzes?.length ? (
                  <p className="text-sm text-slate-500">
                    No published quizzes yet.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {data.available_quizzes.map((q) => (
                      <div
                        key={q.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700"
                      >
                        <div>
                          <p className="font-semibold">{q.title}</p>
                          <p className="text-xs text-slate-500">
                            {q.questions} questions • {q.minutes} min
                          </p>
                        </div>
                        <Link
                          className="btn px-4 text-sm"
                          to={
                            q.active_attempt_id
                              ? `/student/quizzes/${q.id}`
                              : q.attempt_status &&
                                  q.attempt_status !== 'IN_PROGRESS' &&
                                  q.availability === 'CLOSED'
                                ? `/student/results/${q.attempt_id}`
                                : `/student/quizzes/${q.id}`
                          }
                        >
                          {q.active_attempt_id
                            ? 'Resume'
                            : q.availability === 'SCHEDULED'
                              ? 'Scheduled'
                              : q.availability === 'CLOSED'
                                ? q.attempt_id
                                  ? 'Result'
                                  : 'Closed'
                                : 'Open'}
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="card space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-extrabold">Recent activity</h2>
                  <Link
                    className="text-primary text-sm font-medium hover:underline"
                    to="/student/history"
                  >
                    Full history
                  </Link>
                </div>
                {!data.recent_attempts.length ? (
                  <p className="text-sm text-slate-500">
                    Complete a quiz to see your recent scores here.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {data.recent_attempts.map((a) => (
                      <Link
                        key={a.id}
                        to={`/student/results/${a.id}`}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 transition hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-700/40"
                      >
                        <div>
                          <p className="font-semibold">{a.quiz}</p>
                          <p className="text-xs text-slate-500">{a.date}</p>
                        </div>
                        <Badge tone={a.percent >= 50 ? 'emerald' : 'red'}>
                          {a.percent}%
                        </Badge>
                      </Link>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {user!.role === 'TEACHER' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <section className="card space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-extrabold">Quiz performance</h2>
                  <Link
                    className="text-primary text-sm font-medium hover:underline"
                    to="/teacher/analytics"
                  >
                    Analytics
                  </Link>
                </div>
                {!data.performance?.length ? (
                  <p className="text-sm text-slate-500">
                    Create a quiz to track average scores.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {data.performance.map((p) => (
                      <div key={p.id} className="space-y-1">
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-medium">{p.title}</span>
                          <span className="text-slate-500">
                            {p.average}% ({p.attempts} attempts)
                          </span>
                        </div>
                        <div className="h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
                          <div
                            className="from-primary to-secondary h-full rounded-full bg-linear-to-r transition-all"
                            style={{ width: `${p.average}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="card space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-extrabold">Recent submissions</h2>
                  <Link
                    className="text-primary text-sm font-medium hover:underline"
                    to="/teacher/results"
                  >
                    All results
                  </Link>
                </div>
                {!data.recent_attempts.length ? (
                  <p className="text-sm text-slate-500">
                    No student submissions yet.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {data.recent_attempts.map((a) => (
                      <div
                        key={a.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700"
                      >
                        <div>
                          <p className="font-semibold">{a.student}</p>
                          <p className="text-xs text-slate-500">
                            {a.quiz} • {a.date}
                          </p>
                        </div>
                        <Badge tone={a.percent >= 50 ? 'emerald' : 'red'}>
                          {a.percent}%
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {user!.role === 'ADMIN' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <section className="card space-y-4">
                <h2 className="text-lg font-extrabold">Platform overview</h2>
                {data.overview && (
                  <div className="space-y-3">
                    {Object.entries(data.overview).map(([k, v]) => {
                      const total = Math.max(
                        1,
                        ...Object.values(data.overview!),
                      )
                      return (
                        <div key={k} className="space-y-1">
                          <div className="flex justify-between text-sm">
                            <span className="capitalize">{k}</span>
                            <b>{v}</b>
                          </div>
                          <div className="h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
                            <div
                              className="from-primary to-secondary h-full rounded-full bg-linear-to-r"
                              style={{ width: `${(v / total) * 100}%` }}
                            />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </section>

              <section className="card space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-extrabold">Recent accounts</h2>
                  <Link
                    className="text-primary text-sm font-medium hover:underline"
                    to="/admin/users"
                  >
                    Manage
                  </Link>
                </div>
                <div className="space-y-2.5">
                  {data.recent_users?.map((u) => (
                    <div
                      key={u.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700"
                    >
                      <div>
                        <p className="font-semibold">{u.full_name}</p>
                        <p className="text-xs text-slate-500">{u.email}</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Badge tone={statusTone(u.role)}>
                          {u.role.toLowerCase()}
                        </Badge>
                        {!u.is_active && <Badge tone="red">inactive</Badge>}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}
        </>
      )}
    </div>
  )
}
