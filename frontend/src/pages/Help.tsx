import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'

type FaqItem = {
  role: 'STUDENT' | 'TEACHER' | 'ADMIN' | 'ALL'
  question: string
  answer: string
  link?: { label: string; to: string }
}

const ITEMS: FaqItem[] = [
  {
    role: 'STUDENT',
    question: 'How do I take a quiz?',
    answer:
      'Open Available quizzes, filter by category or difficulty, click Open to read the instructions and marking rules, then confirm Start quiz. You get one attempt per quiz.',
    link: { label: 'Open quizzes', to: '/student/quizzes' },
  },
  {
    role: 'STUDENT',
    question: 'What happens when the timer runs out?',
    answer:
      'The countdown is enforced on the server. Every answer you select is autosaved, and when time expires your attempt is automatically submitted and graded.',
  },
  {
    role: 'STUDENT',
    question: 'Why are corrections hidden on some results?',
    answer:
      'Instructors can choose whether answer corrections are shown after submission. Your percentage, pass/fail badge, and counts are always displayed.',
    link: { label: 'View history', to: '/student/history' },
  },
  {
    role: 'STUDENT',
    question: 'How is the leaderboard ranked?',
    answer:
      'Rankings sort by score descending, and break ties by shortest completion time ascending.',
    link: { label: 'Open leaderboard', to: '/student/leaderboard' },
  },
  {
    role: 'TEACHER',
    question: 'How do I organize and edit questions?',
    answer:
      'Create categories first, then add questions individually or import them in bulk. Questions referenced by a quiz cannot be deleted until removed from that quiz.',
    link: { label: 'Question bank', to: '/teacher/questions' },
  },
  {
    role: 'TEACHER',
    question: 'Manual vs random quiz selection',
    answer:
      'In the quiz builder, manual mode lets you hand-pick questions. Random mode lets you specify Easy, Medium, and Hard quotas drawn from your question bank per student attempt.',
    link: { label: 'Quiz builder', to: '/teacher/quizzes/new' },
  },
  {
    role: 'TEACHER',
    question: 'What CSV/JSON format does Import accept?',
    answer:
      'Required columns: text, option_a, option_b, option_c, option_d, correct (A–D), and difficulty (EASY, MEDIUM, HARD). Optional: category and points. Download the sample file directly on the Import page.',
    link: { label: 'Import questions', to: '/teacher/import' },
  },
  {
    role: 'ADMIN',
    question: 'How do I create teacher accounts or deactivate users?',
    answer:
      'Go to User management to create new teacher accounts, change roles, or deactivate accounts. You cannot deactivate or demote your own admin account.',
    link: { label: 'User management', to: '/admin/users' },
  },
  {
    role: 'ADMIN',
    question: 'How do global registration and quiz defaults work?',
    answer:
      'Use Platform settings to rename the platform, open or close public student registration, and configure default duration, passing score, penalty, grace margin, and correction visibility.',
    link: { label: 'Platform settings', to: '/admin/settings' },
  },
  {
    role: 'ALL',
    question: 'How do I switch between light and dark themes?',
    answer:
      'Use the moon/sun icon in the top bar for a quick toggle, or choose light, dark, or system theme inside Account settings.',
    link: { label: 'Account settings', to: '/settings' },
  },
]

export default function Help() {
  const { user } = useAuth()
  const [search, setSearch] = useState('')
  const [openIdx, setOpenIdx] = useState<number | null>(0)

  const filtered = ITEMS.filter((item) => {
    const q = search.toLowerCase()
    const match =
      !q ||
      item.question.toLowerCase().includes(q) ||
      item.answer.toLowerCase().includes(q) ||
      item.role.toLowerCase().includes(q)
    return match
  })

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-3xl font-extrabold">Help center</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Search guides for student, teacher, and administrator workflows.
        </p>
      </div>

      <input
        className="input"
        placeholder="Search help topics…"
        aria-label="Search help topics"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      <div className="space-y-2.5">
        {filtered.length === 0 ? (
          <p className="card text-sm text-slate-600 dark:text-slate-300">
            No help topics match "{search}".
          </p>
        ) : (
          filtered.map((item, i) => {
            const expanded = openIdx === i
            const canFollow =
              item.link && (item.role === 'ALL' || item.role === user?.role)
            return (
              <div key={item.question} className="card p-0">
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setOpenIdx(expanded ? null : i)}
                  className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 px-5 py-3 text-left font-semibold"
                >
                  <span>
                    <span className="text-primary mr-2 text-xs font-bold uppercase">
                      {item.role === 'ALL' ? 'General' : item.role}
                    </span>
                    {item.question}
                  </span>
                  <ChevronDown
                    className={`size-5 shrink-0 transition-transform ${
                      expanded ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {expanded && (
                  <div className="space-y-3 border-t border-slate-200 px-5 py-4 text-sm text-slate-600 dark:border-slate-700 dark:text-slate-300">
                    <p>{item.answer}</p>
                    {canFollow && item.link && (
                      <Link
                        className="text-primary inline-block font-semibold underline"
                        to={item.link.to}
                      >
                        {item.link.label} →
                      </Link>
                    )}
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
