import {
  BarChart3,
  Bell,
  BookOpen,
  ClipboardCheck,
  FileQuestion,
  FolderKanban,
  HelpCircle,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  SlidersHorizontal,
  Trophy,
  Upload,
  UserCircle,
  Users,
  X,
} from 'lucide-react'
import { ComponentType, ReactNode, useEffect, useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { api } from './api'
import { home, User, useAuth } from './auth'
import { ThemeToggle } from './ui'

type NavItem = {
  label: string
  to: string
  icon: ComponentType<{ className?: string }>
}

function getNav(user: User): { primary: NavItem[]; utility: NavItem[] } {
  const utility: NavItem[] = [
    ...(user.role !== 'ADMIN'
      ? [
          {
            label: 'Profile',
            to: `/${user.role.toLowerCase()}/profile`,
            icon: UserCircle,
          },
        ]
      : []),
    { label: 'Notifications', to: '/notifications', icon: Bell },
    { label: 'Settings', to: '/settings', icon: Settings },
    { label: 'Help', to: '/help', icon: HelpCircle },
  ]
  if (user.role === 'ADMIN') {
    return {
      primary: [
        { label: 'Dashboard', to: '/admin/dashboard', icon: LayoutDashboard },
        { label: 'Users', to: '/admin/users', icon: Users },
        { label: 'Quizzes', to: '/admin/quizzes', icon: BookOpen },
        {
          label: 'Platform settings',
          to: '/admin/settings',
          icon: SlidersHorizontal,
        },
      ],
      utility,
    }
  }
  if (user.role === 'TEACHER') {
    return {
      primary: [
        { label: 'Dashboard', to: '/teacher/dashboard', icon: LayoutDashboard },
        {
          label: 'Question bank',
          to: '/teacher/questions',
          icon: FileQuestion,
        },
        { label: 'Categories', to: '/teacher/categories', icon: FolderKanban },
        { label: 'Quizzes', to: '/teacher/quizzes', icon: BookOpen },
        { label: 'Import', to: '/teacher/import', icon: Upload },
        { label: 'Results', to: '/teacher/results', icon: ClipboardCheck },
        { label: 'Analytics', to: '/teacher/analytics', icon: BarChart3 },
      ],
      utility,
    }
  }
  return {
    primary: [
      { label: 'Dashboard', to: '/student/dashboard', icon: LayoutDashboard },
      { label: 'Quizzes', to: '/student/quizzes', icon: BookOpen },
      { label: 'History', to: '/student/history', icon: History },
      { label: 'Leaderboard', to: '/student/leaderboard', icon: Trophy },
    ],
    utility,
  }
}

export default function Shell({ children }: { children: ReactNode }) {
  const { user, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const [unread, setUnread] = useState(0)

  useEffect(() => {
    let active = true
    const fetchCount = () => {
      api
        .get<{ unread_count: number }>('/api/notifications/unread-count')
        .then(({ data }) => {
          if (active) setUnread(data.unread_count)
        })
        .catch(() => {})
    }
    fetchCount()
    const onUpdated = (event: Event) => {
      const detail = (event as CustomEvent<number>).detail
      if (typeof detail === 'number') setUnread(detail)
      else fetchCount()
    }
    window.addEventListener('quizarena-notifications-updated', onUpdated)
    const timer = window.setInterval(fetchCount, 60000)
    return () => {
      active = false
      window.removeEventListener('quizarena-notifications-updated', onUpdated)
      window.clearInterval(timer)
    }
  }, [user?.id])
  const { primary, utility } = getNav(user!)
  const linkBase =
    'flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition'
  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `${linkBase} ${
      isActive
        ? 'bg-primary text-white shadow-sm'
        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
    }`
  const profileLink =
    user!.role === 'ADMIN'
      ? '/settings'
      : `/${user!.role.toLowerCase()}/profile`

  return (
    <div className="min-h-screen overflow-x-hidden lg:pl-60">
      {open && (
        <div
          className="fixed inset-0 z-20 bg-slate-950/60 lg:hidden"
          aria-hidden
          onClick={() => setOpen(false)}
        />
      )}
      <aside
        className={`bg-ink fixed inset-y-0 left-0 z-30 flex w-60 flex-col gap-1 border-r border-slate-800 p-4 text-white transition-transform lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Sidebar navigation"
      >
        <div className="mb-4 flex items-center justify-between px-1">
          <Link
            to={home(user!)}
            onClick={() => setOpen(false)}
            className="text-xl font-extrabold tracking-tight text-white"
          >
            Quiz<span className="text-primary">Arena</span>
          </Link>
          <button
            type="button"
            className="grid size-11 cursor-pointer place-items-center rounded-xl text-slate-300 hover:bg-slate-800 lg:hidden"
            aria-label="Close menu"
            onClick={() => setOpen(false)}
          >
            <X className="size-5" />
          </button>
        </div>

        <nav className="flex flex-1 flex-col gap-1 overflow-y-auto">
          {primary.map(({ label, to, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={linkClass}
              onClick={() => setOpen(false)}
            >
              <Icon className="size-5 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
          <div className="my-2 border-t border-slate-800" />
          {utility.map(({ label, to, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={linkClass}
              onClick={() => setOpen(false)}
            >
              <Icon className="size-5 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <button
          type="button"
          className={`${linkBase} mt-2 cursor-pointer text-slate-300 hover:bg-slate-800 hover:text-white`}
          onClick={signOut}
        >
          <LogOut className="size-5 shrink-0" />
          <span>Log out</span>
        </button>
      </aside>

      <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-slate-200 bg-white/95 px-4 py-2 backdrop-blur-xs md:px-8 dark:border-slate-800 dark:bg-slate-900/95">
        <button
          type="button"
          className="grid size-11 cursor-pointer place-items-center rounded-xl hover:bg-slate-100 lg:hidden dark:hover:bg-slate-800"
          aria-label="Open menu"
          onClick={() => setOpen(true)}
        >
          <Menu className="size-5" />
        </button>
        <div className="mr-auto flex items-center gap-2">
          <span className="font-bold lg:hidden">QuizArena</span>
          <span className="hidden rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold text-indigo-800 capitalize sm:inline dark:bg-indigo-500/20 dark:text-indigo-200">
            {user!.role.toLowerCase()}
          </span>
        </div>
        <Link
          to="/notifications"
          className="relative grid size-11 cursor-pointer place-items-center rounded-xl transition hover:bg-slate-200/70 dark:hover:bg-slate-700/70"
          aria-label={`Notifications${unread > 0 ? ` (${unread} unread)` : ''}`}
        >
          <Bell className="size-5" />
          {unread > 0 && (
            <span className="bg-danger absolute top-1.5 right-1.5 grid min-w-5 place-items-center rounded-full px-1 text-[10px] leading-5 font-bold text-white">
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </Link>
        <ThemeToggle />
        <Link
          to={profileLink}
          className="flex min-h-11 items-center gap-2 rounded-xl px-2 transition hover:bg-slate-100 dark:hover:bg-slate-800"
          aria-label="Open account profile"
        >
          <span className="hidden text-sm font-medium sm:inline">
            {user!.full_name}
          </span>
          <span
            aria-hidden
            className="bg-secondary grid size-9 place-items-center rounded-full text-sm font-bold text-white"
          >
            {user!.full_name[0]?.toUpperCase()}
          </span>
        </Link>
      </header>

      <main className="mx-auto max-w-6xl p-4 md:p-8">{children}</main>
    </div>
  )
}
