import { ReactNode } from 'react'

export function Table({
  head,
  rows,
  highlight,
}: {
  head: string[]
  rows: ReactNode[][]
  highlight?: (row: number) => boolean
}) {
  if (!rows.length) return <p className="card">Nothing to show yet.</p>
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-left">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} className="p-2">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr
              key={i}
              className={`border-t border-slate-200 dark:border-slate-700 ${highlight?.(i) ? 'bg-primary/15' : ''}`}
            >
              {row.map((cell, j) => (
                <td key={j} className="p-2">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function download(name: string, rows: object[]) {
  const cell = (value: unknown) => {
    let text = String(value ?? '')
    // stop spreadsheet apps from running a value as a formula
    if (typeof value === 'string' && /^[=+@-]/.test(text)) text = `'${text}`
    return `"${text.replace(/"/g, '""')}"`
  }
  const lines = rows.map((r) => Object.values(r).map(cell).join(','))
  const csv = [Object.keys(rows[0]).join(','), ...lines].join('\n')
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
  link.download = name
  link.click()
  URL.revokeObjectURL(link.href)
}
