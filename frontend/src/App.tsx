import { ReactNode, useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, User, useAuth } from './auth'
import { AccountSettings, Profile } from './pages/Account'
import { AdminQuizzes, AdminUsers, PlatformSettings } from './pages/Admin'
import AuthPage from './pages/Auth'
import Categories from './pages/Categories'
import Dashboard from './pages/Dashboard'
import { Forbidden, NotFound } from './pages/ErrorPages'
import Help from './pages/Help'
import Home from './pages/Home'
import ImportQuestions from './pages/Import'
import Notifications from './pages/Notifications'
import { ForgotPassword, ResetPassword } from './pages/PasswordReset'
import VerifyEmail from './pages/VerifyEmail'
import QuizBuilder from './pages/QuizBuilder'
import {
  Analytics,
  History,
  Leaderboard,
  TeacherResults,
} from './pages/Reports'
import {
  Player,
  QuizInstructions,
  Result,
  StudentQuizzes,
} from './pages/Student'
import { QuestionForm, Questions, Quizzes } from './pages/Teacher'
import Shell from './Shell'

function Guard({
  role,
  children,
}: {
  role: User['role']
  children: ReactNode
}) {
  const { user, ready } = useAuth()
  if (!ready) return <p className="p-8">Loading…</p>
  if (!user) return <Navigate to="/login" replace />
  if (user.role !== role) return <Navigate to="/403" replace />
  return <Shell>{children}</Shell>
}

function AuthGuard({ children }: { children: ReactNode }) {
  const { user, ready } = useAuth()
  if (!ready) return <p className="p-8">Loading…</p>
  if (!user) return <Navigate to="/login" replace />
  return <Shell>{children}</Shell>
}

const PAGES: [string, User['role'], ReactNode][] = [
  ['/student/dashboard', 'STUDENT', <Dashboard />],
  ['/student/quizzes', 'STUDENT', <StudentQuizzes />],
  ['/student/quizzes/:id', 'STUDENT', <QuizInstructions />],
  ['/student/attempt/:id', 'STUDENT', <Player />],
  ['/student/results/:id', 'STUDENT', <Result />],
  ['/student/history', 'STUDENT', <History />],
  ['/student/leaderboard', 'STUDENT', <Leaderboard />],
  ['/student/profile', 'STUDENT', <Profile />],
  ['/teacher/dashboard', 'TEACHER', <Dashboard />],
  ['/teacher/questions', 'TEACHER', <Questions />],
  ['/teacher/questions/new', 'TEACHER', <QuestionForm />],
  ['/teacher/questions/:id/edit', 'TEACHER', <QuestionForm />],
  ['/teacher/categories', 'TEACHER', <Categories />],
  ['/teacher/quizzes', 'TEACHER', <Quizzes />],
  ['/teacher/quizzes/new', 'TEACHER', <QuizBuilder />],
  ['/teacher/quizzes/:id/edit', 'TEACHER', <QuizBuilder />],
  ['/teacher/import', 'TEACHER', <ImportQuestions />],
  ['/teacher/results', 'TEACHER', <TeacherResults />],
  ['/teacher/analytics', 'TEACHER', <Analytics />],
  ['/teacher/profile', 'TEACHER', <Profile />],
  ['/admin/dashboard', 'ADMIN', <Dashboard />],
  ['/admin/users', 'ADMIN', <AdminUsers />],
  ['/admin/quizzes', 'ADMIN', <AdminQuizzes />],
  ['/admin/settings', 'ADMIN', <PlatformSettings />],
]

function ColdStartNotice() {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const show = () => setVisible(true)
    const hide = () => setVisible(false)
    window.addEventListener('quizarena-cold-start', show)
    window.addEventListener('online', hide)
    const timer = window.setInterval(hide, 15000)
    return () => {
      window.removeEventListener('quizarena-cold-start', show)
      window.removeEventListener('online', hide)
      window.clearInterval(timer)
    }
  }, [])
  if (!visible) return null
  return (
    <div className="fixed left-1/2 top-4 z-[100] -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-3 text-sm text-white shadow-xl">
      The server is starting. This may take up to 30 seconds…
    </div>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <ColdStartNotice />
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<AuthPage key="login" />} />
          <Route path="/register" element={<AuthPage key="new" isNew />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          {PAGES.map(([path, role, page]) => (
            <Route
              key={path}
              path={path}
              element={<Guard role={role}>{page}</Guard>}
            />
          ))}
          <Route
            path="/notifications"
            element={
              <AuthGuard>
                <Notifications />
              </AuthGuard>
            }
          />
          <Route
            path="/settings"
            element={
              <AuthGuard>
                <AccountSettings />
              </AuthGuard>
            }
          />
          <Route
            path="/help"
            element={
              <AuthGuard>
                <Help />
              </AuthGuard>
            }
          />
          <Route path="/403" element={<Forbidden />} />
          <Route path="/404" element={<NotFound />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
