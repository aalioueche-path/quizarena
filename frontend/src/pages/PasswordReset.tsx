import { Eye, EyeOff, GraduationCap } from 'lucide-react'
import { FormEvent, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, message } from '../api'
import { useAuth } from '../auth'
import {
  ErrorBanner,
  getPasswordError,
  PasswordStrength,
  SuccessBanner,
} from '../ui'

export function ForgotPassword() {
  const { user } = useAuth()
  const [email, setEmail] = useState(user?.email || '')
  const [error, setError] = useState('')
  const [sent, setSent] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setSent('')
    try {
      const { data } = await api.post('/api/auth/forgot-password', {
        email: email.trim(),
      })
      setSent(data.message)
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="dark:bg-ink grid min-h-screen place-items-center bg-indigo-50 p-4">
      <form
        onSubmit={submit}
        className="card rise w-full max-w-md space-y-4 p-6 md:p-8"
      >
        <Link
          to="/"
          className="text-primary flex items-center justify-center gap-2 text-lg font-extrabold"
        >
          <GraduationCap className="size-6" /> QuizArena
        </Link>
        <h1 className="text-center text-2xl font-extrabold">Forgot password</h1>
        <p className="text-center text-sm text-slate-600 dark:text-slate-300">
          Enter your registered email address and we will send an expiring reset
          link if an account matches.
        </p>
        <label className="block text-sm font-medium">
          Email address
          <input
            className="input mt-1"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <ErrorBanner text={error} />
        <SuccessBanner text={sent} />
        <button className="btn w-full" disabled={busy}>
          {busy ? 'Sending…' : 'Send reset link'}
        </button>
        <div className="flex flex-wrap justify-center gap-4 text-sm">
          {user && (
            <Link className="underline" to="/settings">
              Back to settings
            </Link>
          )}
          <Link className="underline" to="/login">
            Back to login
          </Link>
        </div>
      </form>
    </main>
  )
}

export function ResetPassword() {
  const [params] = useSearchParams()
  const { user, signOut } = useAuth()
  const [token, setToken] = useState(params.get('token') || '')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!token.trim()) {
      return setError('Reset token is missing from the link.')
    }
    const pwError = getPasswordError(password)
    if (pwError) {
      return setError(pwError)
    }
    if (password !== confirm) {
      return setError('The two passwords do not match.')
    }
    setBusy(true)
    setError('')
    setDone('')
    try {
      const { data } = await api.post('/api/auth/reset-password', {
        token: token.trim(),
        new_password: password,
      })
      if (user) signOut()
      setDone(data.message)
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }

  const type = show ? 'text' : 'password'
  return (
    <main className="dark:bg-ink grid min-h-screen place-items-center bg-indigo-50 p-4">
      <form
        onSubmit={submit}
        className="card rise w-full max-w-md space-y-4 p-6 md:p-8"
      >
        <Link
          to="/"
          className="text-primary flex items-center justify-center gap-2 text-lg font-extrabold"
        >
          <GraduationCap className="size-6" /> QuizArena
        </Link>
        <h1 className="text-center text-2xl font-extrabold">Reset password</h1>
        {!params.get('token') && (
          <label className="block text-sm font-medium">
            Reset token
            <input
              className="input mt-1"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Paste the token from your email"
              required
            />
          </label>
        )}
        <label className="block text-sm font-medium">
          New password
          <span className="mt-1 flex gap-2">
            <input
              className="input"
              type={type}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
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
        <PasswordStrength password={password} />
        <label className="block text-sm font-medium">
          Confirm new password
          <input
            className="input mt-1"
            type={type}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
            minLength={8}
          />
        </label>
        <ErrorBanner text={error} />
        <SuccessBanner text={done} />
        {done ? (
          <Link className="btn w-full" to="/login">
            Sign in
          </Link>
        ) : (
          <button className="btn w-full" disabled={busy}>
            {busy ? 'Resetting…' : 'Reset password'}
          </button>
        )}
        <div className="text-center text-sm">
          <Link className="underline" to="/forgot-password">
            Request a new reset link
          </Link>
        </div>
      </form>
    </main>
  )
}
