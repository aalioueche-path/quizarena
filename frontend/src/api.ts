import axios from 'axios'
import { useEffect, useState } from 'react'

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:8000',
})
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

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
