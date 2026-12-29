import axios from 'axios'
import { useEffect, useState } from 'react'

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:8000',
  timeout: 15000,
})
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  const slowTimer = window.setTimeout(() => {
    window.dispatchEvent(new CustomEvent('quizarena-cold-start'))
  }, 3000)
  ;(config as typeof config & { __slowTimer?: number }).__slowTimer = slowTimer
  return config
})
api.interceptors.response.use(
  (response) => {
    const config = response.config as typeof response.config & {
      __slowTimer?: number
    }
    if (config.__slowTimer) window.clearTimeout(config.__slowTimer)
    return response
  },
  async (error) => {
    const config = error.config as
      | (typeof error.config & { __slowTimer?: number; __retried?: boolean })
      | undefined
    if (config?.__slowTimer) window.clearTimeout(config.__slowTimer)
    if (config && !config.__retried && error.response?.status >= 500) {
      config.__retried = true
      await new Promise((resolve) => window.setTimeout(resolve, 1500))
      return api(config)
    }
    return Promise.reject(error)
  },
)

export function message(error: unknown): string {
  if (!axios.isAxiosError(error)) return 'Something went wrong'
  const detail = error.response?.data?.detail
  if (Array.isArray(detail)) return detail.map((d) => d.msg).join(', ')
  return detail || 'Cannot reach the server. Please try again.'
}

export function useGet<T>(path: string | null) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(Boolean(path))
  const [version, setVersion] = useState(0)
  useEffect(() => {
    if (!path) {
      setLoading(false)
      return
    }
    let active = true
    setLoading(true)
    setError('')
    api
      .get<T>(path)
      .then((r) => {
        if (active) setData(r.data)
      })
      .catch((e) => {
        if (active) setError(message(e))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [path, version])
  return { data, error, loading, reload: () => setVersion((v) => v + 1) }
}
