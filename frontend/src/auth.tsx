import {
  createContext,
  ReactNode,
  useContext,
  useEffect,
  useState,
} from 'react'
import { api } from './api'
import { applyTheme, getStoredTheme, ThemeMode } from './ui'

export type User = {
  id: number
  full_name: string
  email: string
  role: 'ADMIN' | 'TEACHER' | 'STUDENT'
  email_verified?: boolean
  pending_email?: string | null
  theme: ThemeMode
  email_notifications: boolean
  created_at?: string | null
}
type Auth = {
  user: User | null
  ready: boolean
  signIn: (token: string) => Promise<User>
  signOut: () => void
  updateUser: (next: User) => void
  refreshUser: () => Promise<User>
  setToken: (token: string) => void
}
const Context = createContext<Auth>(null!)
export const useAuth = () => useContext(Context)
export const home = (user: User) => `/${user.role.toLowerCase()}/dashboard`

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(!localStorage.getItem('token'))

  function signOut() {
    localStorage.removeItem('token')
    setUser(null)
  }
  function setToken(token: string) {
    localStorage.setItem('token', token)
  }
  function updateUser(next: User) {
    setUser(next)
    if (next.theme) applyTheme(next.theme)
  }
  async function refreshUser() {
    const { data } = await api.get<User>('/api/me')
    updateUser(data)
    return data
  }
  async function signIn(token: string) {
    setToken(token)
    return refreshUser()
  }
  useEffect(() => {
    applyTheme(getStoredTheme())
    if (!localStorage.getItem('token')) return
    api
      .get<User>('/api/me')
      .then((r) => updateUser(r.data))
      .catch(signOut)
      .finally(() => setReady(true))
  }, [])

  return (
    <Context.Provider
      value={{
        user,
        ready,
        signIn,
        signOut,
        updateUser,
        refreshUser,
        setToken,
      }}
    >
      {children}
    </Context.Provider>
  )
}
