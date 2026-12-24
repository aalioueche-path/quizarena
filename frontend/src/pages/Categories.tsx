import { Check, Pencil, Plus, Trash2, X } from 'lucide-react'
import { FormEvent, useState } from 'react'
import { api, message, useGet } from '../api'
import {
  Badge,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  SuccessBanner,
} from '../ui'

type Category = { id: number; name: string; question_count: number }

export default function Categories() {
  const list = useGet<Category[]>('/api/teacher/categories')
  const [name, setName] = useState('')
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editName, setEditName] = useState('')
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingDelete, setPendingDelete] = useState<Category | null>(null)

  const shown = (list.data || []).filter((c) =>
    c.name.toLowerCase().includes(search.toLowerCase()),
  )

  async function add(e: FormEvent) {
    e.preventDefault()
    setError('')
    setNotice('')
    try {
      await api.post('/api/teacher/categories', { name: name.trim() })
      setName('')
      setNotice('Category added.')
      list.reload()
    } catch (err) {
      setError(message(err))
    }
  }

  async function saveEdit(id: number) {
    setError('')
    setNotice('')
    try {
      await api.put(`/api/teacher/categories/${id}`, { name: editName.trim() })
      setEditingId(null)
      setNotice('Category renamed.')
      list.reload()
    } catch (err) {
      setError(message(err))
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    setError('')
    setNotice('')
    try {
      await api.delete(`/api/teacher/categories/${pendingDelete.id}`)
      setNotice('Category deleted.')
      list.reload()
    } catch (err) {
      setError(message(err))
    } finally {
      setPendingDelete(null)
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl font-extrabold">Categories</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Organize your question bank. Only unused categories can be deleted.
        </p>
      </div>

      <ErrorBanner text={error || list.error} />
      <SuccessBanner text={notice} />

      <div className="grid gap-3 md:grid-cols-2">
        <form onSubmit={add} className="card flex gap-2">
          <input
            className="input"
            placeholder="New category name…"
            aria-label="New category name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            minLength={2}
          />
          <button className="btn shrink-0">
            <Plus className="size-4" /> Add category
          </button>
        </form>
        <div className="card flex items-center">
          <input
            className="input"
            placeholder="Search categories…"
            aria-label="Search categories"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {list.loading && !list.data ? (
        <div className="card h-32 animate-pulse" />
      ) : shown.length === 0 ? (
        <EmptyState
          title="No categories yet"
          description="Add a category above to start organizing your questions."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((c) => (
            <div key={c.id} className="card flex flex-col gap-3">
              {editingId === c.id ? (
                <div className="flex items-center gap-2">
                  <input
                    className="input"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    aria-label="Edit category name"
                  />
                  <button
                    type="button"
                    className="btn size-11 shrink-0 px-0"
                    aria-label="Save category name"
                    onClick={() => saveEdit(c.id)}
                  >
                    <Check className="size-4" />
                  </button>
                  <button
                    type="button"
                    className="btn-secondary size-11 shrink-0 px-0"
                    aria-label="Cancel rename"
                    onClick={() => setEditingId(null)}
                  >
                    <X className="size-4" />
                  </button>
                </div>
              ) : (
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-extrabold">{c.name}</h2>
                    <Badge tone="indigo">
                      {c.question_count} question
                      {c.question_count === 1 ? '' : 's'}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      className="grid size-10 cursor-pointer place-items-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700"
                      aria-label={`Rename ${c.name}`}
                      onClick={() => {
                        setEditingId(c.id)
                        setEditName(c.name)
                      }}
                    >
                      <Pencil className="size-4" />
                    </button>
                    <button
                      type="button"
                      disabled={c.question_count > 0}
                      className="grid size-10 cursor-pointer place-items-center rounded-xl text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40 dark:text-red-400 dark:hover:bg-red-950/40"
                      aria-label={`Delete ${c.name}`}
                      title={
                        c.question_count > 0
                          ? 'Move or delete questions first'
                          : 'Delete category'
                      }
                      onClick={() => setPendingDelete(c)}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete category?"
        message={`Delete "${pendingDelete?.name}"? Only unused categories can be deleted.`}
        confirmLabel="Delete"
        danger
        onCancel={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
      />
    </div>
  )
}
