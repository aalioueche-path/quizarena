import { Eye, EyeOff } from 'lucide-react'
import { FormEvent, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, message } from '../api'
import { useAuth, User } from '../auth'
import { applyTheme, Badge, ErrorBanner, SuccessBanner, ThemeMode } from '../ui'

export function Profile() {
  const { user, updateUser } = useAuth()
  const [fullName, setFullName] = useState(user!.full_name)
  const [email, setEmail] = useState(user!.email)
  const [profileErr, setProfileErr] = useState('')
  const [profileOk, setProfileOk] = useState('')
  const [savingProfile, setSavingProfile] = useState(false)

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [pwErr, setPwErr] = useState('')
  const [pwOk, setPwOk] = useState('')
  const [savingPw, setSavingPw] = useState(false)

  async function saveProfile(e: FormEvent) {
    e.preventDefault()
    setSavingProfile(true)
    setProfileErr('')
    setProfileOk('')
    try {
      const { data } = await api.put<User>('/api/me', {
        full_name: fullName.trim(),
        email: email.trim(),
      })
      updateUser(data)
      setProfileOk('Profile updated successfully.')
    } catch (err) {
      setProfileErr(message(err))
    } finally {
      setSavingProfile(false)
    }
  }

  async function savePassword(e: FormEvent) {
    e.preventDefault()
    if (newPassword !== confirmPassword) {
      return setPwErr('New passwords do not match.')
    }
    setSavingPw(true)
    setPwErr('')
    setPwOk('')
    try {
      await api.put('/api/me/password', {
        current_password: currentPassword,
        new_password: newPassword,
      })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setPwOk('Password changed successfully.')
    } catch (err) {
      setPwErr(message(err))
    } finally {
      setSavingPw(false)
    }
  }

  const pwType = showPw ? 'text' : 'password'
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold">Profile</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Update your personal details and keep your password secure.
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
            <Badge tone="indigo">{user!.role.toLowerCase()}</Badge>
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
        <label className="block text-sm font-medium">
          Email address
          <input
            className="input mt-1"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>
        <div className="flex flex-wrap justify-between gap-2 pt-1">
          <Link className="btn-secondary" to="/settings">
            Account settings
          </Link>
          <button className="btn w-full sm:w-auto" disabled={savingProfile}>
            {savingProfile ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </form>

      <form onSubmit={savePassword} className="card space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold">Change password</h2>
          <button
            type="button"
            className="btn-secondary size-10 px-0"
            aria-label={showPw ? 'Hide passwords' : 'Show passwords'}
            onClick={() => setShowPw(!showPw)}
          >
            {showPw ? (
              <EyeOff className="size-4" />
            ) : (
              <Eye className="size-4" />
            )}
          </button>
        </div>
        <ErrorBanner text={pwErr} />
        <SuccessBanner text={pwOk} />
        <label className="block text-sm font-medium">
          Current password
          <input
            className="input mt-1"
            type={pwType}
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
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
            minLength={8}
          />
        </label>
        <label className="block text-sm font-medium">
          Confirm new password
          <input
            className="input mt-1"
            type={pwType}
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

  const profilePath =
    user!.role === 'ADMIN' ? null : `/${user!.role.toLowerCase()}/profile`

  return (
    <form onSubmit={save} className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-3xl font-extrabold">Account settings</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Customize your appearance and notification preferences.
        </p>
      </div>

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
  )
}
