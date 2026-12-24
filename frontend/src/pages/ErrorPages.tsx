import { ShieldAlert } from 'lucide-react'
import { Link } from 'react-router-dom'
import { home, useAuth } from '../auth'

export function Forbidden() {
  const { user } = useAuth()
  return (
    <main className="dark:bg-ink grid min-h-screen place-items-center bg-slate-50 p-4">
      <div className="card rise flex w-full max-w-md flex-col items-center gap-4 p-8 text-center">
        <div className="grid size-16 place-items-center rounded-2xl bg-red-100 text-red-600 dark:bg-red-950/50 dark:text-red-400">
          <ShieldAlert className="size-8" />
        </div>
        <h1 className="text-3xl font-extrabold">Access denied</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          You do not have permission to view this page. Server permissions are
          enforced for every role.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Link className="btn" to={user ? home(user) : '/'}>
            {user ? 'Back to dashboard' : 'Go home'}
          </Link>
          {!user && (
            <Link className="btn-secondary" to="/login">
              Sign in
            </Link>
          )}
        </div>
      </div>
    </main>
  )
}

export function NotFound() {
  const { user } = useAuth()
  return (
    <main className="dark:bg-ink grid min-h-screen place-items-center bg-slate-50 p-4">
      <div className="card rise flex w-full max-w-md flex-col items-center gap-4 p-8 text-center">
        <img
          src="/assets/not-found.svg"
          alt="404 page not found illustration"
          className="w-full max-w-xs"
        />
        <h1 className="text-2xl font-extrabold">Page not found</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          The page you are looking for does not exist or may have been moved.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Link className="btn" to="/">
            Go home
          </Link>
          {user && (
            <Link className="btn-secondary" to={home(user)}>
              Dashboard
            </Link>
          )}
        </div>
      </div>
    </main>
  )
}
