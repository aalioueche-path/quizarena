import { Upload } from 'lucide-react'
import { useState } from 'react'
import { api, message, useGet } from '../api'
import { download, Table } from '../table'
import { ErrorBanner, SuccessBanner } from '../ui'

type Report = {
  total: number
  imported: number
  rejected: { row: number; reasons: string[] }[]
  preview: { text: string; category: string; difficulty: string }[]
}
type HistoryItem = {
  id: number
  filename: string
  total: number
  imported: number
  rejected_count: number
}
const SAMPLE =
  'text,option_a,option_b,option_c,option_d,correct,difficulty,category,points\n' +
  '  What is 2+2? ,3,4,5,6, b , easy ,Maths,1\n' +
  'Broken row,1,2,,4,Z,easy,Maths,1\n'

export default function ImportQuestions() {
  const [file, setFile] = useState<File>()
  const [report, setReport] = useState<Report>()
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [amount, setAmount] = useState(10)
  const [category, setCategory] = useState('')
  const [difficulty, setDifficulty] = useState('')
  const history = useGet<HistoryItem[]>('/api/teacher/imports')

  async function send(chosen: File, save: boolean) {
    const body = new FormData()
    body.append('file', chosen)
    setError('')
    setStatus('Working…')
    try {
      const url = `/api/teacher/import?save=${save}`
      const { data } = await api.post<Report>(url, body)
      setReport(data)
      setStatus(save ? `${data.imported} questions imported successfully.` : '')
      if (save) {
        setFile(undefined)
        history.reload()
      }
    } catch (e) {
      setReport(undefined)
      setStatus('')
      setError(message(e))
    }
  }

  async function opentdb(save: boolean) {
    setError('')
    setStatus('Working…')
    try {
      const params = new URLSearchParams({
        amount: String(amount),
        save: String(save),
      })
      if (category) params.set('category', category)
      if (difficulty) params.set('difficulty', difficulty)
      const { data } = await api.post<Report>(
        `/api/teacher/import/opentdb?${params}`,
      )
      setReport(data)
      setStatus(save ? `${data.imported} questions imported successfully.` : '')
      if (save) history.reload()
    } catch (e) {
      setReport(undefined)
      setStatus('')
      setError(message(e))
    }
  }

  function choose(chosen?: File) {
    if (!chosen) return
    setFile(chosen)
    send(chosen, false)
  }

  function sample() {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([SAMPLE], { type: 'text/csv' }))
    link.download = 'sample.csv'
    link.click()
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl font-extrabold">Import questions</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Upload a CSV or JSON file to preview valid rows, inspect rejected
          entries, and import in bulk.
        </p>
      </div>

      <label
        className="border-primary card flex cursor-pointer flex-col items-center gap-2 border-2 border-dashed py-10 text-center transition hover:bg-indigo-50/40 dark:hover:bg-indigo-500/5"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          choose(e.dataTransfer.files[0])
        }}
      >
        <Upload className="text-primary size-8" />
        <span className="font-semibold">
          Drop a CSV or JSON file here, or click to choose
        </span>
        <span className="text-xs text-slate-500">Maximum file size: 1 MB</span>
        <input
          type="file"
          accept=".csv,.json"
          className="sr-only"
          onChange={(e) => {
            choose(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </label>

      <p className="text-sm text-slate-600 dark:text-slate-300">
        Columns: <code>text</code>, <code>option_a</code> to{' '}
        <code>option_d</code>, <code>correct</code> (A–D),{' '}
        <code>difficulty</code>, and optionally <code>category</code> and{' '}
        <code>points</code>.{' '}
        <button
          type="button"
          className="text-primary cursor-pointer font-medium underline"
          onClick={sample}
        >
          Download a sample CSV
        </button>
      </p>

      <ErrorBanner text={error} />
      <SuccessBanner text={status} />

      {report && (
        <div className="space-y-4">
          <p className="card font-semibold">
            {report.total} rows scanned: {report.imported} valid,{' '}
            {report.rejected.length} rejected
          </p>
          <div className="flex flex-wrap gap-2">
            {file && report.imported > 0 && (
              <button
                type="button"
                className="btn"
                onClick={() => send(file, true)}
              >
                Import {report.imported} questions
              </button>
            )}
            {report.rejected.length > 0 && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() =>
                  download(
                    'errors.csv',
                    report.rejected.map((r) => ({
                      row: r.row,
                      reasons: r.reasons.join('; '),
                    })),
                  )
                }
              >
                Download error report
              </button>
            )}
          </div>
          {report.rejected.length > 0 && (
            <Table
              head={['Row', 'Why it was rejected']}
              rows={report.rejected.map((r) => [r.row, r.reasons.join(', ')])}
            />
          )}
          {report.preview.length > 0 && (
            <Table
              head={['Question', 'Category', 'Difficulty']}
              rows={report.preview.map((q) => [
                q.text,
                q.category,
                q.difficulty,
              ])}
            />
          )}
        </div>
      )}

      {history.data && history.data.length > 0 && (
        <section className="space-y-3 pt-2">
          <h2 className="text-xl font-extrabold">Recent imports</h2>
          <Table
            head={['File', 'Total', 'Imported', 'Rejected']}
            rows={history.data.map((r) => [
              r.filename,
              r.total,
              r.imported,
              r.rejected_count,
            ])}
          />
        </section>
      )}

      <section className="card space-y-3">
        <h2 className="text-lg font-bold">Import from Open Trivia DB</h2>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Fetch public technology and general-knowledge questions. Requests use
          a server-side timeout and cache.
        </p>
        <div className="grid gap-3 md:grid-cols-3">
          <label className="text-sm font-medium">
            Amount (1–50)
            <input
              type="number"
              min={1}
              max={50}
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
              className="input mt-1 w-full"
            />
          </label>
          <label className="text-sm font-medium">
            Category ID (optional)
            <input
              type="number"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="18 = Computer Science"
              className="input mt-1 w-full"
            />
          </label>
          <label className="text-sm font-medium">
            Difficulty
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              className="input mt-1 w-full"
            >
              <option value="">Any difficulty</option>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => opentdb(false)}
          >
            Preview questions
          </button>
          {report?.preview.length && !file ? (
            <button type="button" className="btn" onClick={() => opentdb(true)}>
              Import {report.imported} questions
            </button>
          ) : null}
        </div>
      </section>
    </div>
  )
}
