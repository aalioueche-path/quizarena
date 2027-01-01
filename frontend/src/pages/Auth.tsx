import { Eye, EyeOff, GraduationCap, MailCheck } from 'lucide-react'
import { FormEvent, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, message, useGet } from '../api'
import { home, useAuth } from '../auth'
import {
  ErrorBanner,
  getPasswordError,
  PasswordStrength,
  SuccessBanner,
} from '../ui'

export default function AuthPage({ isNew }: { isNew?: boolean }) {
  const { signIn } = useAuth()
  const navigate = useNavigate()
  const cfg = useGet<{ platform_name: string; allow_registration: boolean }>(
    '/api/config',
  )
  const [show, setShow] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState('')
  const [emailSentOk, setEmailSentOk] = useState(true)
  const [canResend, setCanResend] = useState(false)
  const [resending, setResending] = useState(false)
  const [loginRole, setLoginRole] = useState<'STUDENT' | 'TEACHER' | 'ADMIN'>(
    'STUDENT',
  )
  const registrationClosed = isNew && cfg.data?.allow_registration === false
  const brand = cfg.data?.platform_name || 'QuizArena'

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = Object.fromEntries(new FormData(event.currentTarget))
    if (isNew) {
      const pwError = getPasswordError(password)
      if (pwError) return setError(pwError)
      if (form.confirm !== password) {
        return setError('The two passwords do not match')
      }
    }
    setBusy(true)
    setError('')
    setNotice('')
    setCanResend(false)
    try {
      const path = `/api/auth/${isNew ? 'register' : 'login'}`
      const payload = isNew
        ? { ...form, email: email.trim(), password }
        : { email: email.trim(), password, role: loginRole }
      const { data } = await api.post(path, payload)
      if (isNew && data.verification_required) {
        setPendingVerifyEmail(data.email || email.trim())
        setEmailSentOk(data.email_sent !== false)
        setNotice(
          data.message ||
            'A verification email has been sent. Please verify your email before signing in.',
        )
        return
      }
      navigate(home(await signIn(data.access_token)))
    } catch (e) {
      const text = message(e)
      setError(text)
      if (!isNew && /verify your email/i.test(text)) {
        setCanResend(true)
      }
    } finally {
      setBusy(false)
    }
  }

  async function resendVerification(targetEmail: string) {
    if (!targetEmail.trim()) return
    setResending(true)
    setError('')
    setNotice('')
    try {
      const { data } = await api.post<{ message: string }>(
        '/api/auth/resend-verification',
        { email: targetEmail.trim() },
      )
      setNotice(data.message)
    } catch (e) {
      setError(message(e))
    } finally {
      setResending(false)
    }
  }

  const type = show ? 'text' : 'password'
  return (
    <main className="dark:bg-ink grid min-h-screen place-items-center bg-indigo-50 p-4">
      <div className="grid w-full max-w-4xl items-center gap-8 md:grid-cols-2">
        {pendingVerifyEmail ? (
          <div className="card rise mx-auto w-full max-w-md space-y-4 p-6 text-center md:p-8">
            <Link
              to="/"
              className="text-primary flex items-center justify-center gap-2 text-lg font-extrabold"
            >
              <GraduationCap className="size-6" /> {brand}
            </Link>
            <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-200">
              <MailCheck className="size-7" />
            </div>
            <h1 className="text-2xl font-extrabold">Check your email</h1>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              We sent a verification link to{' '}
              <span className="font-semibold">{pendingVerifyEmail}</span>.
              Please open that link to activate your account before signing in.
            </p>
            {emailSentOk ? (
              <SuccessBanner text={notice} />
            ) : (
              <ErrorBanner text={notice} />
            )}
            <ErrorBanner text={error} />
            <button
              type="button"
              className="btn-secondary w-full"
              disabled={resending}
              onClick={() => resendVerification(pendingVerifyEmail)}
            >
              {resending ? 'Sending…' : 'Resend verification email'}
            </button>
            <Link className="btn w-full" to="/login">
              Back to sign in
            </Link>
          </div>
        ) : (
          <form
            onSubmit={submit}
            className="card rise mx-auto w-full max-w-md space-y-4 p-6 md:p-8"
          >
            <Link
              to="/"
              className="text-primary flex items-center justify-center gap-2 text-lg font-extrabold"
            >
              <GraduationCap className="size-6" /> {brand}
            </Link>
            <h1 className="text-center text-2xl font-extrabold">
              {isNew
                ? 'Create your student account'
                : 'Sign in to your account'}
            </h1>
            {!isNew && (
              <fieldset>
                <legend className="mb-2 text-sm font-medium">Sign in as</legend>
                <div className="grid grid-cols-3 gap-2">
                  {(['STUDENT', 'TEACHER', 'ADMIN'] as const).map((role) => (
                    <button
                      key={role}
                      type="button"
                      className={
                        loginRole === role ? 'btn px-2' : 'btn-secondary px-2'
                      }
                      aria-pressed={loginRole === role}
                      onClick={() => setLoginRole(role)}
                    >
                      {role === 'ADMIN'
                        ? 'Administrator'
                        : role[0] + role.slice(1).toLowerCase()}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
            {registrationClosed ? (
              <ErrorBanner text="Public student registration is currently closed by an administrator." />
            ) : (
              <>
                {isNew && (
                  <label className="block text-sm font-medium">
                    Full name
                    <input
                      className="input mt-1"
                      name="full_name"
                      autoComplete="name"
                      required
                      minLength={2}
                    />
                  </label>
                )}
                <label className="block text-sm font-medium">
                  Email
                  <input
                    className="input mt-1"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </label>
                <label className="block text-sm font-medium">
                  Password
                  <span className="mt-1 flex gap-2">
                    <input
                      className="input"
                      type={type}
                      autoComplete={isNew ? 'new-password' : 'current-password'}
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn-secondary size-11 shrink-0 px-0"
                      aria-label={show ? 'Hide password' : 'Show password'}
                      onClick={() => setShow(!show)}
                    >
                      {show ? (
                        <EyeOff className="size-5" />
                      ) : (
                        <Eye className="size-5" />
                      )}
                    </button>
                  </span>
                </label>
                {isNew && (
                  <>
                    <PasswordStrength password={password} />
                    <label className="block text-sm font-medium">
                      Confirm password
                      <input
                        className="input mt-1"
                        name="confirm"
                        type={type}
                        autoComplete="new-password"
                        required
                      />
                    </label>
                  </>
                )}
                <ErrorBanner text={error} />
                <SuccessBanner text={notice} />
                {canResend && (
                  <button
                    type="button"
                    className="btn-secondary w-full"
                    disabled={resending}
                    onClick={() => resendVerification(email)}
                  >
                    {resending ? 'Sending…' : 'Resend verification email'}
                  </button>
                )}
                <button className="btn w-full" disabled={busy}>
                  {busy ? 'Please wait…' : isNew ? 'Create account' : 'Sign in'}
                </button>
              </>
            )}
            <div className="space-y-2 pt-1 text-center text-sm">
              {!isNew && (
                <Link
                  className="text-primary block font-medium hover:underline"
                  to="/forgot-password"
                >
                  Forgot your password?
                </Link>
              )}
              <Link
                className="block underline hover:opacity-80"
                to={isNew ? '/login' : '/register'}
              >
                {isNew
                  ? 'I already have an account'
                  : 'Create a student account'}
              </Link>
            </div>
          </form>
        )}

        <div className="hidden md:block">
          <img
            src="/assets/auth-study.svg"
            alt="QuizArena educational assessment illustration"
            className="mx-auto w-full max-w-sm rounded-3xl shadow-xl"
          />
        </div>
      </div>
    </main>
  )
}
