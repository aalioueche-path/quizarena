import { Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react'
import { FormEvent, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, message } from '../api'
import { useAuth, User } from '../auth'
import {
  applyTheme,
  Badge,
  ErrorBanner,
  getPasswordError,
  PasswordStrength,
  SuccessBanner,
  ThemeMode,
} from '../ui'

function ChangePasswordForm() {
  const { setToken } = useAuth()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [pwErr, setPwErr] = useState('')
  const [pwOk, setPwOk] = useState('')
  const [savingPw, setSavingPw] = useState(false)

  async function savePassword(e: FormEvent) {
    e.preventDefault()
    const strengthErr = getPasswordError(newPassword)
    if (strengthErr) {
      return setPwErr(strengthErr)
    }
    if (newPassword !== confirmPassword) {
      return setPwErr('New passwords do not match.')
    }
    setSavingPw(true)
    setPwErr('')
    setPwOk('')
    try {
      const { data } = await api.put<{
        message: string
        access_token?: string
      }>('/api/me/password', {
        current_password: currentPassword,
        new_password: newPassword,
      })
      if (data?.access_token) setToken(data.access_token)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setPwOk(
        data?.message ||
          'Password changed successfully. Other active sessions were signed out.',
      )
    } catch (err) {
      setPwErr(message(err))
    } finally {
      setSavingPw(false)
    }
  }

  const pwType = showPw ? 'text' : 'password'
  return (
    <form onSubmit={savePassword} className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Update your password using your current password.
        </p>
        <button
          type="button"
          className="btn-secondary size-10 shrink-0 px-0"
          aria-label={showPw ? 'Hide passwords' : 'Show passwords'}
          onClick={() => setShowPw(!showPw)}
        >
          {showPw ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
      <ErrorBanner text={pwErr} />
      <SuccessBanner text={pwOk} />
      <label className="block text-sm font-medium">
        Current password
        <input
          className="input mt-1"
          type={pwType}
          autoComplete="current-password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          required
          minLength={8}
        />
      </label>
      <label className="block text-sm font-medium">
        New password
        <input
          className="input mt-1"
          type={pwType}
          autoComplete="new-password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          required
          minLength={8}
        />
      </label>
      <PasswordStrength password={newPassword} />
      <label className="block text-sm font-medium">
        Confirm new password
        <input
          className="input mt-1"
          type={pwType}
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          required
          minLength={8}
        />
      </label>
      <div className="flex justify-end">
        <button className="btn w-full sm:w-auto" disabled={savingPw}>
          {savingPw ? 'Updating…' : 'Update password'}
        </button>
      </div>
    </form>
  )
}

export function Profile() {
  const { user, updateUser, refreshUser } = useAuth()
  const [fullName, setFullName] = useState(user!.full_name)
  const [profileErr, setProfileErr] = useState('')
  const [profileOk, setProfileOk] = useState('')
  const [savingProfile, setSavingProfile] = useState(false)

  const [showEmailChange, setShowEmailChange] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const [showEmailPw, setShowEmailPw] = useState(false)
  const [emailErr, setEmailErr] = useState('')
  const [emailOk, setEmailOk] = useState('')
  const [savingEmail, setSavingEmail] = useState(false)
  const [cancelingPending, setCancelingPending] = useState(false)

  async function saveProfile(e: FormEvent) {
    e.preventDefault()
    setSavingProfile(true)
    setProfileErr('')
    setProfileOk('')
    try {
      const { data } = await api.put<User>('/api/me', {
        full_name: fullName.trim(),
      })
      updateUser(data)
      setProfileOk('Profile updated successfully.')
    } catch (err) {
      setProfileErr(message(err))
    } finally {
      setSavingProfile(false)
    }
  }

  async function submitEmailChange(e: FormEvent) {
    e.preventDefault()
    setSavingEmail(true)
    setEmailErr('')
    setEmailOk('')
    try {
      const { data } = await api.post<{
        message: string
        pending_email: string
      }>('/api/me/email-change', {
        current_password: currentPassword,
        new_email: newEmail.trim(),
      })
      setCurrentPassword('')
      setNewEmail('')
      setEmailOk(data.message)
      await refreshUser()
    } catch (err) {
      setEmailErr(message(err))
    } finally {
      setSavingEmail(false)
    }
  }

  async function cancelPendingEmail() {
    setCancelingPending(true)
    setEmailErr('')
    setEmailOk('')
    try {
      const { data } = await api.delete<{ message: string }>(
        '/api/me/email-change',
      )
      setEmailOk(data.message)
      await refreshUser()
    } catch (err) {
      setEmailErr(message(err))
    } finally {
      setCancelingPending(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold">Profile</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Update your personal details and manage your registered email address.
        </p>
      </div>

      <form onSubmit={saveProfile} className="card space-y-4">
        <div className="flex items-center gap-4">
          <div
            aria-hidden
            className="bg-secondary grid size-16 shrink-0 place-items-center rounded-full text-2xl font-extrabold text-white"
          >
            {user!.full_name[0]?.toUpperCase()}
          </div>
          <div>
            <p className="text-lg font-extrabold">{user!.full_name}</p>
            <div className="mt-1 flex flex-wrap gap-2">
              <Badge tone="indigo">{user!.role.toLowerCase()}</Badge>
              {user!.email_verified !== false && (
                <Badge tone="emerald">verified</Badge>
              )}
            </div>
          </div>
        </div>
        <ErrorBanner text={profileErr} />
        <SuccessBanner text={profileOk} />
        <label className="block text-sm font-medium">
          Full name
          <input
            className="input mt-1"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
            minLength={2}
          />
        </label>
        <div className="space-y-1">
          <label className="block text-sm font-medium">
            Registered email address
            <div className="relative mt-1">
              <input
                className="input cursor-not-allowed bg-slate-100 pr-10 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                type="email"
                value={user!.email}
                readOnly
                aria-readonly="true"
              />
              <Lock
                aria-hidden
                className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-slate-400"
              />
            </div>
          </label>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Email addresses are read-only here. Use &ldquo;Change Email
            Address&rdquo; below to verify a new address.
          </p>
        </div>
        <div className="flex flex-wrap justify-between gap-2 pt-1">
          <Link className="btn-secondary" to="/settings">
            Account settings
          </Link>
          <button className="btn w-full sm:w-auto" disabled={savingProfile}>
            {savingProfile ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </form>

      <section className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Mail className="text-primary size-5" />
            <h2 className="text-lg font-extrabold">Change Email Address</h2>
          </div>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              setShowEmailChange((open) => !open)
              setEmailErr('')
            }}
          >
            {showEmailChange ? 'Hide form' : 'Change Email Address'}
          </button>
        </div>

        <p className="text-sm text-slate-600 dark:text-slate-300">
          For security, changing your email requires your current password. Your
          old email stays active until the new address is verified.
        </p>

        {user!.pending_email && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
            <p>
              Pending verification for{' '}
              <span className="font-semibold">{user!.pending_email}</span>. Your
              current email (
              <span className="font-semibold">{user!.email}</span>) remains
              active until confirmed.
            </p>
            <button
              type="button"
              className="btn-secondary min-h-9 px-3 text-xs"
              disabled={cancelingPending}
              onClick={cancelPendingEmail}
            >
              {cancelingPending ? 'Canceling…' : 'Cancel change'}
            </button>
          </div>
        )}

        <ErrorBanner text={emailErr} />
        <SuccessBanner text={emailOk} />

        {showEmailChange && (
          <form onSubmit={submitEmailChange} className="space-y-4 pt-1">
            <label className="block text-sm font-medium">
              Current password
              <span className="mt-1 flex gap-2">
                <input
                  className="input"
                  type={showEmailPw ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="btn-secondary size-11 shrink-0 px-0"
                  aria-label={showEmailPw ? 'Hide password' : 'Show password'}
                  onClick={() => setShowEmailPw(!showEmailPw)}
                >
                  {showEmailPw ? (
                    <EyeOff className="size-4" />
                  ) : (
                    <Eye className="size-4" />
                  )}
                </button>
              </span>
            </label>
            <label className="block text-sm font-medium">
              New email address
              <input
                className="input mt-1"
                type="email"
                autoComplete="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                required
              />
            </label>
            <div className="flex justify-end">
              <button className="btn w-full sm:w-auto" disabled={savingEmail}>
                {savingEmail ? 'Sending verification…' : 'Send verification'}
              </button>
            </div>
          </form>
        )}
      </section>

      <section className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold">Change password</h2>
          <Link
            className="text-primary text-sm font-medium hover:underline"
            to="/settings"
          >
            More security options
          </Link>
        </div>
        <ChangePasswordForm />
      </section>
    </div>
  )
}

export function AccountSettings() {
  const { user, updateUser } = useAuth()
  const [theme, setTheme] = useState<ThemeMode>(user!.theme || 'light')
  const [notifications, setNotifications] = useState(
    user!.email_notifications ?? true,
  )
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  const [securityPanel, setSecurityPanel] = useState<
    'none' | 'change' | 'forgot'
  >('change')
  const [forgotEmail, setForgotEmail] = useState(user!.email)
  const [forgotErr, setForgotErr] = useState('')
  const [forgotOk, setForgotOk] = useState('')
  const [forgotBusy, setForgotBusy] = useState(false)

  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { data } = await api.put<User>('/api/me/preferences', {
        theme,
        email_notifications: notifications,
      })
      updateUser(data)
      applyTheme(theme)
      setNotice('Preferences saved.')
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }

  async function sendReset(e: FormEvent) {
    e.preventDefault()
    setForgotBusy(true)
    setForgotErr('')
    setForgotOk('')
    try {
      const { data } = await api.post<{ message: string }>(
        '/api/auth/forgot-password',
        { email: forgotEmail.trim() },
      )
      setForgotOk(data.message)
    } catch (err) {
      setForgotErr(message(err))
    } finally {
      setForgotBusy(false)
    }
  }

  const profilePath =
    user!.role === 'ADMIN' ? null : `/${user!.role.toLowerCase()}/profile`

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold">Account settings</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Customize your appearance, notifications, and account security.
        </p>
      </div>

      <form onSubmit={save} className="space-y-4">
        <ErrorBanner text={error} />
        <SuccessBanner text={notice} />

        <section className="card space-y-4">
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold">Theme</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {(['light', 'dark', 'system'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTheme(t)
                    applyTheme(t)
                  }}
                  className={`min-h-11 cursor-pointer rounded-xl border-2 px-4 text-sm font-semibold capitalize transition ${
                    theme === t
                      ? 'border-primary bg-indigo-50 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </fieldset>

          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
            <input
              type="checkbox"
              className="accent-primary size-5"
              checked={notifications}
              onChange={(e) => setNotifications(e.target.checked)}
            />
            Receive email notifications about quiz updates and results
          </label>

          <div className="flex flex-wrap justify-between gap-2 pt-2">
            {profilePath ? (
              <Link className="btn-secondary" to={profilePath}>
                Edit profile
              </Link>
            ) : (
              <Link className="btn-secondary" to="/admin/settings">
                Platform settings
              </Link>
            )}
            <button className="btn w-full sm:w-auto" disabled={busy}>
              {busy ? 'Saving…' : 'Save preferences'}
            </button>
          </div>
        </section>
      </form>

      <section className="card space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="text-primary size-5" />
          <h2 className="text-xl font-extrabold">Password &amp; Security</h2>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={securityPanel === 'change' ? 'btn' : 'btn-secondary'}
            aria-pressed={securityPanel === 'change'}
            onClick={() => setSecurityPanel('change')}
          >
            Change Password
          </button>
          <button
            type="button"
            className={securityPanel === 'forgot' ? 'btn' : 'btn-secondary'}
            aria-pressed={securityPanel === 'forgot'}
            onClick={() => {
              setSecurityPanel('forgot')
              setForgotErr('')
              setForgotOk('')
            }}
          >
            Forgot My Password
          </button>
        </div>

        {securityPanel === 'change' && <ChangePasswordForm />}

        {securityPanel === 'forgot' && (
          <form onSubmit={sendReset} className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Enter your registered email address. If an account matches, we
              will send a one-time password reset link.
            </p>
            <label className="block text-sm font-medium">
              Registered email address
              <input
                className="input mt-1"
                type="email"
                autoComplete="email"
                required
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
              />
            </label>
            <ErrorBanner text={forgotErr} />
            <SuccessBanner text={forgotOk} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link
                className="text-primary text-sm font-medium hover:underline"
                to="/forgot-password"
              >
                Open standalone reset page
              </Link>
              <button className="btn w-full sm:w-auto" disabled={forgotBusy}>
                {forgotBusy ? 'Sending…' : 'Send reset link'}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  )
}
