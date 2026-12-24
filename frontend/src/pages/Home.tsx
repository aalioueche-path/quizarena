import { BarChart3, Menu, ShieldCheck, Timer, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useGet } from '../api'
import { home, useAuth } from '../auth'
import { ThemeToggle } from '../ui'

const FEATURES = [
  [Timer, 'Timed quizzes', 'The server keeps the clock, so it stays fair.'],
  [
    ShieldCheck,
    'Protected answers',
    'Corrections appear only after you submit.',
  ],
  [BarChart3, 'Clear progress', 'Scores and rankings show where you stand.'],
] as const

export default function Home() {
  const { user } = useAuth()
  const { data } = useGet<Record<string, number>>('/api/stats')
  const cfg = useGet<{ platform_name: string; allow_registration: boolean }>(
    '/api/config',
  )
  const [menuOpen, setMenuOpen] = useState(false)
  const brand = cfg.data?.platform_name || 'QuizArena'
  const canRegister = cfg.data?.allow_registration ?? true

  return (
    <div className="min-h-screen overflow-x-hidden">
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <nav
          className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3"
          aria-label="Primary navigation"
        >
          <Link to="/" className="mr-auto text-xl font-extrabold">
            {brand}
          </Link>
          <ThemeToggle />
          <div className="hidden items-center gap-3 sm:flex">
            {user ? (
              <Link className="btn" to={home(user)}>
                Open dashboard
              </Link>
            ) : (
              <>
                <Link
                  className="inline-flex min-h-11 items-center rounded-xl px-4 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                  to="/login"
                >
                  Login
                </Link>
                {canRegister && (
                  <Link className="btn" to="/register">
                    Get started
                  </Link>
                )}
              </>
            )}
          </div>
          <button
            type="button"
            className="grid size-11 cursor-pointer place-items-center rounded-xl hover:bg-slate-100 sm:hidden dark:hover:bg-slate-800"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </nav>
        {menuOpen && (
          <div className="flex flex-col gap-2 border-t border-slate-200 px-4 py-3 sm:hidden dark:border-slate-800">
            {user ? (
              <Link className="btn w-full" to={home(user)}>
                Open dashboard
              </Link>
            ) : (
              <>
                <Link className="btn-secondary w-full" to="/login">
                  Login
                </Link>
                {canRegister && (
                  <Link className="btn w-full" to="/register">
                    Get started
                  </Link>
                )}
              </>
            )}
          </div>
        )}
      </header>

      <main className="mx-auto max-w-6xl px-4">
        <section className="grid items-center gap-10 py-12 md:grid-cols-2 md:py-16">
          <div className="rise">
            <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl md:text-6xl">
              Learn. Test. Improve.
            </h1>
            <p className="my-5 text-lg text-slate-600 dark:text-slate-300">
              A complete university quiz platform built for students, teachers,
              and administrators—with live server-side timing and analytics.
            </p>
            <div className="flex flex-wrap gap-3">
              {user ? (
                <Link className="btn" to={home(user)}>
                  Go to dashboard
                </Link>
              ) : (
                <>
                  {canRegister && (
                    <Link className="btn" to="/register">
                      Get started
                    </Link>
                  )}
                  <Link className="btn-secondary" to="/login">
                    Sign in
                  </Link>
                </>
              )}
            </div>
          </div>
          <div className="float">
            <img
              src="/assets/hero-study.svg"
              alt="Illustration of a timed QuizArena assessment interface"
              className="w-full rounded-3xl shadow-xl"
            />
          </div>
        </section>

        <section
          className="mb-12 grid grid-cols-2 gap-4 md:grid-cols-4"
          aria-label="Live platform statistics"
        >
          {['students', 'quizzes', 'questions', 'attempts'].map((key) => (
            <div key={key} className="card border-t-primary border-t-4">
              <p className="text-3xl font-extrabold">{data?.[key] ?? '…'}</p>
              <p className="text-sm text-slate-600 capitalize dark:text-slate-300">
                {key}
              </p>
            </div>
          ))}
        </section>

        <section className="grid gap-4 md:grid-cols-3">
          {FEATURES.map(([Icon, title, text]) => (
            <article key={title} className="card">
              <Icon className="text-primary mb-3 size-6" />
              <h2 className="text-lg font-semibold">{title}</h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                {text}
              </p>
            </article>
          ))}
        </section>

        <section className="py-12">
          <h2 className="mb-5 text-2xl font-extrabold">How it works</h2>
          <ol className="grid gap-4 md:grid-cols-3">
            {[
              'Create your student account or sign in with your course credentials.',
              'Pick a published quiz, review instructions, and start the server timer.',
              'Submit your attempt to see your score, ranking, and permitted corrections.',
            ].map((step, i) => (
              <li key={i} className="card flex items-start gap-3">
                <span className="bg-primary grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold text-white">
                  {i + 1}
                </span>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {step}
                </p>
              </li>
            ))}
          </ol>
        </section>
      </main>
    </div>
  )
}
