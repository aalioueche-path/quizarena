import { Check, CheckSquare, Square, Upload } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, message, useGet } from '../api'
import { download, Table } from '../table'
import {
  Badge,
  EmptyState,
  ErrorBanner,
  statusTone,
  SuccessBanner,
} from '../ui'

type Report = {
  total: number
  imported: number
  rejected: { row: number; reasons: string[] }[]
  preview: { text: string; category: string; difficulty: string }[]
}

type OpenTDBItem = {
  row: number
  text: string
  category: string
  difficulty: 'EASY' | 'MEDIUM' | 'HARD'
  question_type: 'SINGLE_CHOICE' | 'TRUE_FALSE'
  points: number
  options: string[]
  correct_index: number
  correct_answer: string
  duplicate?: boolean
}

type OpenTDBPreviewResponse = {
  total: number
  imported: number
  rejected: { row: number; reasons: string[] }[]
  preview: OpenTDBItem[]
}

type OpenTDBImportResult = {
  selected: number
  total: number
  imported: number
  rejected: { row: number; reasons: string[] }[]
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

const COMMON_CATEGORIES = [
  { id: '18', label: 'Computer Science (18)' },
  { id: '19', label: 'Mathematics (19)' },
  { id: '17', label: 'Science & Nature (17)' },
  { id: '9', label: 'General Knowledge (9)' },
  { id: '23', label: 'History (23)' },
  { id: '22', label: 'Geography (22)' },
  { id: '30', label: 'Gadgets (30)' },
]

export default function ImportQuestions() {
  // CSV / JSON bulk import state
  const [file, setFile] = useState<File>()
  const [report, setReport] = useState<Report>()
  const [csvStatus, setCsvStatus] = useState('')
  const [csvError, setCsvError] = useState('')
  const [csvBusy, setCsvBusy] = useState(false)

  // Open Trivia DB state
  const [amount, setAmount] = useState(10)
  const [category, setCategory] = useState('')
  const [difficulty, setDifficulty] = useState('')
  const [questionType, setQuestionType] = useState('')
  const [triviaItems, setTriviaItems] = useState<OpenTDBItem[]>([])
  const [selectedRows, setSelectedRows] = useState<number[]>([])
  const [triviaFetched, setTriviaFetched] = useState(false)
  const [triviaLoading, setTriviaLoading] = useState(false)
  const [triviaImporting, setTriviaImporting] = useState(false)
  const [triviaError, setTriviaError] = useState('')
  const [triviaStatus, setTriviaStatus] = useState('')

  const history = useGet<HistoryItem[]>('/api/teacher/imports')

  async function sendCsv(chosen: File, save: boolean) {
    const body = new FormData()
    body.append('file', chosen)
    setCsvError('')
    setCsvStatus('')
    setCsvBusy(true)
    try {
      const url = `/api/teacher/import?save=${save}`
      const { data } = await api.post<Report>(url, body)
      setReport(data)
      setCsvStatus(
        save ? `${data.imported} questions imported successfully.` : '',
      )
      if (save) {
        setFile(undefined)
        history.reload()
      }
    } catch (e) {
      setReport(undefined)
      setCsvError(message(e))
    } finally {
      setCsvBusy(false)
    }
  }

  function choose(chosen?: File) {
    if (!chosen) return
    setFile(chosen)
    sendCsv(chosen, false)
  }

  function sample() {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([SAMPLE], { type: 'text/csv' }))
    link.download = 'sample.csv'
    link.click()
  }

  async function previewTrivia() {
    setTriviaError('')
    setTriviaStatus('')
    setTriviaLoading(true)
    setTriviaFetched(false)
    setSelectedRows([])
    try {
      const params = new URLSearchParams({
        amount: String(Math.max(1, Math.min(50, amount || 10))),
        save: 'false',
      })
      if (category.trim()) params.set('category', category.trim())
      if (difficulty) params.set('difficulty', difficulty)
      if (questionType) params.set('question_type', questionType)

      const { data } = await api.post<OpenTDBPreviewResponse>(
        `/api/teacher/import/opentdb?${params}`,
      )
      setTriviaItems(data.preview || [])
      setTriviaFetched(true)
    } catch (e) {
      setTriviaItems([])
      setTriviaError(message(e))
    } finally {
      setTriviaLoading(false)
    }
  }

  const selectableItems = triviaItems.filter((item) => !item.duplicate)
  const duplicateCount = triviaItems.length - selectableItems.length
  const selectedCount = selectedRows.length

  function toggleRow(row: number) {
    setSelectedRows((prev) =>
      prev.includes(row) ? prev.filter((r) => r !== row) : [...prev, row],
    )
  }

  function selectAll() {
    setSelectedRows(selectableItems.map((item) => item.row))
  }

  function deselectAll() {
    setSelectedRows([])
  }

  async function importSelected() {
    if (selectedRows.length === 0) {
      return setTriviaError('Select at least one question to import.')
    }
    const chosen = triviaItems.filter(
      (item) => selectedRows.includes(item.row) && !item.duplicate,
    )
    if (chosen.length === 0) {
      return setTriviaError('Select at least one non-duplicate question.')
    }

    setTriviaError('')
    setTriviaStatus('')
    setTriviaImporting(true)
    try {
      const { data } = await api.post<OpenTDBImportResult>(
        '/api/teacher/import/opentdb/selected',
        {
          questions: chosen.map((item) => ({
            text: item.text,
            category: item.category,
            difficulty: item.difficulty,
            question_type: item.question_type,
            points: item.points || 1,
            options: item.options,
            correct_index: item.correct_index,
          })),
        },
      )
      const rejectedTexts = new Set(
        data.rejected
          .map((r) => chosen[r.row - 1]?.text.toLowerCase())
          .filter(Boolean),
      )
      setTriviaItems((prev) =>
        prev.map((item) =>
          selectedRows.includes(item.row) &&
          !rejectedTexts.has(item.text.toLowerCase())
            ? { ...item, duplicate: true }
            : item,
        ),
      )
      setSelectedRows([])
      setTriviaStatus(
        `Successfully imported: ${data.imported} • Rejected: ${data.rejected.length} • Selected: ${data.selected}`,
      )
      history.reload()
    } catch (e) {
      setTriviaError(message(e))
    } finally {
      setTriviaImporting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold">Import questions</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Upload a CSV/JSON file in bulk, or preview and selectively import
          questions from Open Trivia DB.
        </p>
      </div>

      {/* Open Trivia DB selective import */}
      <section className="card space-y-4">
        <div>
          <h2 className="text-xl font-extrabold">Import from Open Trivia DB</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Preview fetched questions, inspect decoded text and answers, and
            choose exactly which ones to add to your question bank.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
              list="opentdb-categories"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="18 = Computer Science"
              className="input mt-1 w-full"
            />
            <datalist id="opentdb-categories">
              {COMMON_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </datalist>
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
          <label className="text-sm font-medium">
            Question type
            <select
              value={questionType}
              onChange={(e) => setQuestionType(e.target.value)}
              className="input mt-1 w-full"
            >
              <option value="">Any type (MCQ &amp; True/False)</option>
              <option value="multiple">Multiple choice</option>
              <option value="boolean">True / False</option>
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn-secondary"
            disabled={triviaLoading || triviaImporting}
            onClick={previewTrivia}
          >
            {triviaLoading ? 'Fetching questions…' : 'Preview questions'}
          </button>
          {triviaFetched && triviaItems.length > 0 && (
            <Link
              className="text-primary ml-auto text-sm font-medium hover:underline"
              to="/teacher/questions"
            >
              Open question bank
            </Link>
          )}
        </div>

        <ErrorBanner text={triviaError} />
        <SuccessBanner text={triviaStatus} />

        {triviaLoading && (
          <div className="space-y-3 pt-1">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-28 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-700/60"
              />
            ))}
          </div>
        )}

        {!triviaLoading && triviaFetched && triviaItems.length === 0 && (
          <EmptyState
            title="No questions returned"
            description="Try a smaller amount or broader category/difficulty filters."
          />
        )}

        {!triviaLoading && triviaItems.length > 0 && (
          <div className="space-y-4 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-900">
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <span className="font-bold">
                  {triviaItems.length} question
                  {triviaItems.length === 1 ? '' : 's'} fetched
                </span>
                <Badge tone="indigo">
                  Selected: {selectedCount} / {triviaItems.length}
                </Badge>
                {duplicateCount > 0 && (
                  <Badge tone="amber">{duplicateCount} already in bank</Badge>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn-secondary min-h-9 px-3 text-xs"
                  disabled={
                    selectableItems.length === 0 ||
                    selectedCount === selectableItems.length
                  }
                  onClick={selectAll}
                >
                  Select all
                </button>
                <button
                  type="button"
                  className="btn-secondary min-h-9 px-3 text-xs"
                  disabled={selectedCount === 0}
                  onClick={deselectAll}
                >
                  Deselect all
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {triviaItems.map((item) => {
                const isSelected = selectedRows.includes(item.row)
                const isDup = Boolean(item.duplicate)
                return (
                  <article
                    key={`${item.row}-${item.text}`}
                    className={`rounded-2xl border-2 p-4 transition ${
                      isDup
                        ? 'border-slate-200 bg-slate-50/70 opacity-75 dark:border-slate-700 dark:bg-slate-900/50'
                        : isSelected
                          ? 'border-primary bg-indigo-50/40 dark:bg-indigo-500/10'
                          : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={isSelected}
                        aria-label={`Select question ${item.row}: ${item.text}`}
                        disabled={isDup || triviaImporting}
                        onClick={() => toggleRow(item.row)}
                        className="mt-0.5 shrink-0 cursor-pointer text-slate-500 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {isSelected ? (
                          <CheckSquare className="text-primary size-6" />
                        ) : (
                          <Square className="size-6" />
                        )}
                      </button>

                      <div className="min-w-0 flex-1 space-y-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-500">
                            #{item.row}
                          </span>
                          <Badge tone="slate">{item.category}</Badge>
                          <Badge tone={statusTone(item.difficulty)}>
                            {item.difficulty.toLowerCase()}
                          </Badge>
                          <Badge tone="violet">
                            {item.question_type === 'TRUE_FALSE'
                              ? 'True / False'
                              : 'Multiple choice'}
                          </Badge>
                          {isDup && <Badge tone="amber">Already in bank</Badge>}
                        </div>

                        <p className="text-base font-semibold">{item.text}</p>

                        <ul className="grid gap-2 sm:grid-cols-2">
                          {item.options.map((opt, optIdx) => {
                            const isCorrect = optIdx === item.correct_index
                            return (
                              <li
                                key={optIdx}
                                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm ${
                                  isCorrect
                                    ? 'border-emerald-400 bg-emerald-50 font-semibold text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200'
                                    : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-300'
                                }`}
                              >
                                <span className="shrink-0 text-xs font-bold opacity-75">
                                  {item.question_type === 'TRUE_FALSE'
                                    ? '•'
                                    : `${String.fromCharCode(65 + optIdx)}.`}
                                </span>
                                <span className="mr-auto">{opt}</span>
                                {isCorrect && (
                                  <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                                    <Check className="size-3.5" /> Correct
                                  </span>
                                )}
                              </li>
                            )
                          })}
                        </ul>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Selected: <b>{selectedCount}</b> / {triviaItems.length}
              </p>
              <button
                type="button"
                className="btn w-full sm:w-auto"
                disabled={selectedCount === 0 || triviaImporting}
                onClick={importSelected}
              >
                {triviaImporting
                  ? 'Importing…'
                  : selectedCount === 0
                    ? 'Select questions to import'
                    : `Import ${selectedCount} selected question${selectedCount === 1 ? '' : 's'}`}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* CSV / JSON bulk import */}
      <section className="space-y-4">
        <h2 className="text-xl font-extrabold">Bulk upload (CSV / JSON)</h2>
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
          <span className="text-xs text-slate-500">
            Maximum file size: 1 MB
          </span>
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

        <ErrorBanner text={csvError} />
        <SuccessBanner text={csvStatus} />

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
                  disabled={csvBusy}
                  onClick={() => sendCsv(file, true)}
                >
                  {csvBusy
                    ? 'Importing…'
                    : `Import ${report.imported} questions`}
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
      </section>

      {history.data && history.data.length > 0 && (
        <section className="space-y-3 pt-2">
          <h2 className="text-xl font-extrabold">Recent imports</h2>
          <Table
            head={['Source / File', 'Total', 'Imported', 'Rejected']}
            rows={history.data.map((r) => [
              r.filename,
              r.total,
              r.imported,
              r.rejected_count,
            ])}
          />
        </section>
      )}
    </div>
  )
}
