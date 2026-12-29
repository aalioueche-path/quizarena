import { BarChart3, Menu, ShieldCheck, Timer, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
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

function Starfield() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (
      !canvas ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const hue = 217
    let width = 0
    let height = 0
    let frame = 0

    const cache = document.createElement('canvas')
    cache.width = 100
    cache.height = 100
    const cacheContext = cache.getContext('2d')
    if (!cacheContext) return

    const half = cache.width / 2
    const gradient = cacheContext.createRadialGradient(
      half,
      half,
      0,
      half,
      half,
      half,
    )
    gradient.addColorStop(0.025, '#fff')
    gradient.addColorStop(0.1, `hsl(${hue}, 61%, 33%)`)
    gradient.addColorStop(0.25, `hsl(${hue}, 64%, 6%)`)
    gradient.addColorStop(1, 'transparent')
    cacheContext.fillStyle = gradient
    cacheContext.beginPath()
    cacheContext.arc(half, half, half, 0, Math.PI * 2)
    cacheContext.fill()

    function random(min: number, max?: number) {
      if (max === undefined) {
        max = min
        min = 0
      }
      if (min > max) [min, max] = [max, min]
      return Math.floor(Math.random() * (max - min + 1)) + min
    }

    function maxOrbit(x: number, y: number) {
      const max = Math.max(x, y)
      const diameter = Math.round(Math.sqrt(max * max + max * max))
      return diameter / 2
    }

    const stars: {
      orbitRadius: number
      radius: number
      orbitX: number
      orbitY: number
      timePassed: number
      speed: number
      alpha: number
    }[] = []

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const scale = window.devicePixelRatio || 1
      width = rect.width
      height = rect.height
      canvas.width = Math.round(width * scale)
      canvas.height = Math.round(height * scale)
      ctx.setTransform(scale, 0, 0, scale, 0, 0)

      stars.length = 0
      const maxStars = 1400
      for (let i = 0; i < maxStars; i += 1) {
        const orbitRadius = random(maxOrbit(width, height))
        stars.push({
          orbitRadius,
          radius: random(60, orbitRadius) / 12,
          orbitX: width / 2,
          orbitY: height / 2,
          timePassed: random(0, maxStars),
          speed: random(orbitRadius) / 50000,
          alpha: random(2, 10) / 10,
        })
      }
    }

    const animation = () => {
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 0.8
      ctx.fillStyle = `hsla(${hue}, 64%, 6%, 1)`
      ctx.fillRect(0, 0, width, height)

      ctx.globalCompositeOperation = 'lighter'
      stars.forEach((star) => {
        const x = Math.sin(star.timePassed) * star.orbitRadius + star.orbitX
        const y = Math.cos(star.timePassed) * star.orbitRadius + star.orbitY
        const twinkle = random(10)

        if (twinkle === 1) star.alpha -= 0.05
        else if (twinkle === 2) star.alpha += 0.05

        ctx.globalAlpha = star.alpha
        ctx.drawImage(
          cache,
          x - star.radius / 2,
          y - star.radius / 2,
          star.radius,
          star.radius,
        )
        star.timePassed += star.speed
      })

      frame = window.requestAnimationFrame(animation)
    }

    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    animation()

    return () => {
      observer.disconnect()
      window.cancelAnimationFrame(frame)
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      id="canvas"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 h-full w-full"
    />
  )
}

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
        <section className="relative grid items-center gap-10 overflow-hidden rounded-3xl bg-[#060e1b] px-4 py-12 md:grid-cols-2 md:px-8 md:py-16">
          <Starfield />
          <div className="rise relative z-10">
            <h1 className="text-4xl font-extrabold tracking-tight text-white sm:text-5xl md:text-6xl">
              Learn. Test. Improve.
            </h1>
            <p className="my-5 text-lg text-slate-200">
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
