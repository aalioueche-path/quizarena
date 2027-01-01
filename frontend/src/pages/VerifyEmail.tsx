import { GraduationCap, MailCheck } from 'lucide-react'
import { FormEvent, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, message } from '../api'
import { useAuth } from '../auth'
import { ErrorBanner, SuccessBanner } from '../ui'

export default function VerifyEmail() {
  const [params] = useSearchParams()
  const token = params.get('token')?.trim() || ''
  const { user, refreshUser } = useAuth()
  const submitted = useRef<string | null>(null)

  const [status, setStatus] = useState<'idle' | 'verifying' | 'ok' | 'error'>(
    token ? 'verifying' : 'idle',
  )
  const [purpose, setPurpose] = useState<'SIGNUP' | 'EMAIL_CHANGE' | ''>('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const [resendEmail, setResendEmail] = useState('')
  const [resendBusy, setResendBusy] = useState(false)
  const [resendMsg, setResendMsg] = useState('')
  const [resendErr, setResendErr] = useState('')

  useEffect(() => {
    if (!token || submitted.current === token) return
    submitted.current = token
    setStatus('verifying')
    setError('')
    setNotice('')
    api
      .post<{
        message: string
        purpose: 'SIGNUP' | 'EMAIL_CHANGE'
        email: string
      }>('/api/auth/verify-email', { token })
      .then(async ({ data }) => {
        setStatus('ok')
        setPurpose(data.purpose)
        setNotice(data.message)
        if (data.purpose === 'EMAIL_CHANGE' && localStorage.getItem('token')) {
          try {
            await refreshUser()
          } catch {
            // User can sign in again if their session expired
          }
        }
      })
      .catch((err) => {
        setStatus('error')
        setError(message(err))
      })
  }, [token, refreshUser])

  async function handleResend(e: FormEvent) {
    e.preventDefault()
    setResendBusy(true)
    setResendErr('')
    setResendMsg('')
    try {
      const { data } = await api.post<{ message: string }>(
        '/api/auth/resend-verification',
        { email: resendEmail.trim() },
      )
      setResendMsg(data.message)
    } catch (err) {
      setResendErr(message(err))
    } finally {
      setResendBusy(false)
    }
  }

  const backToProfile =
    user && user.role !== 'ADMIN'
      ? `/${user.role.toLowerCase()}/profile`
      : '/settings'

  return (
    <main className="dark:bg-ink grid min-h-screen place-items-center bg-indigo-50 p-4">
      <div className="card rise w-full max-w-md space-y-4 p-6 md:p-8">
        <Link
          to="/"
          className="text-primary flex items-center justify-center gap-2 text-lg font-extrabold"
        >
          <GraduationCap className="size-6" /> QuizArena
        </Link>

        <div className="flex flex-col items-center gap-2 text-center">
          <div className="grid size-12 place-items-center rounded-2xl bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200">
            <MailCheck className="size-6" />
          </div>
          <h1 className="text-2xl font-extrabold">Email verification</h1>
        </div>

        {status === 'verifying' && (
          <p className="text-center text-sm text-slate-600 dark:text-slate-300">
            Verifying your email address…
          </p>
        )}

        {status === 'ok' && (
          <>
            <SuccessBanner text={notice} />
            {purpose === 'EMAIL_CHANGE' && user ? (
              <Link className="btn w-full" to={backToProfile}>
                Back to profile
              </Link>
            ) : (
              <Link className="btn w-full" to="/login">
                Sign in
              </Link>
            )}
          </>
        )}

        {status === 'error' && <ErrorBanner text={error} />}

        {(status === 'idle' || status === 'error') && (
          <form onSubmit={handleResend} className="space-y-3 pt-2">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Need a new verification link? Enter your registered email address
              and we will send another one.
            </p>
            <label className="block text-sm font-medium">
              Email address
              <input
                className="input mt-1"
                type="email"
                required
                value={resendEmail}
                onChange={(e) => setResendEmail(e.target.value)}
              />
            </label>
            <ErrorBanner text={resendErr} />
            <SuccessBanner text={resendMsg} />
            <button className="btn w-full" disabled={resendBusy}>
              {resendBusy ? 'Sending…' : 'Resend verification email'}
            </button>
          </form>
        )}

        <div className="text-center text-sm">
          <Link className="underline hover:opacity-80" to="/login">
            Back to login
          </Link>
        </div>
      </div>
    </main>
  )
}
