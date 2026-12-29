# QuizArena v3 API Reference

Interactive OpenAPI documentation is served by FastAPI at `/docs` and `/redoc`.

Authentication uses Bearer JWT tokens in the `Authorization: Bearer <token>` header.

## Health & Public

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/health` | Public | Health check |
| GET | `/api/config` | Public | Platform name and `allow_registration` flag |
| GET | `/api/stats` | Public | Live counts of students, published quizzes, questions, finished attempts |

## Auth, Profile & Preferences

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | Public | Register a student (honors `allow_registration`) |
| POST | `/api/auth/login` | Public | Login and return JWT `access_token` |
| POST | `/api/auth/forgot-password` | Public | Generic confirmation; stores expiring single-use SHA-256 token |
| POST | `/api/auth/reset-password` | Public | Validate single-use token and set new password |
| GET | `/api/me` | Any | Current user profile & preferences |
| PUT | `/api/me` | Any | Update `full_name` and `email` |
| PUT | `/api/me/password` | Any | Change password (verifies current password) |
| PUT | `/api/me/preferences` | Any | Save `theme` (`light`, `dark`, `system`) and `email_notifications` |
| GET | `/api/dashboard` | Any | Role-scoped dashboard statistics, charts, and recent activity |

## Teacher

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/teacher/defaults` | Default quiz rules from platform settings |
| GET/POST | `/api/teacher/categories` | List (with question counts) or create owned categories |
| PUT/DELETE | `/api/teacher/categories/{id}` | Rename or delete an unused owned category |
| GET/POST | `/api/teacher/questions` | List (filterable) or create question with 4 options |
| GET/PUT/DELETE | `/api/teacher/questions/{id}` | Read, edit, or delete (409 if referenced) |
| GET/POST | `/api/teacher/quizzes` | List or create manual/random quiz |
| GET/PUT/DELETE | `/api/teacher/quizzes/{id}` | Read, edit, or delete draft with no attempts |
| POST | `/api/teacher/quizzes/{id}/duplicate` | Clone quiz as a new `DRAFT` |
| PUT | `/api/teacher/quizzes/{id}/status` | Change status (`DRAFT`, `PUBLISHED`, `ARCHIVED`) |
| GET | `/api/teacher/imports` | List recent import reports |
| POST | `/api/teacher/import?save=false|true` | Validate/preview or commit CSV/JSON import |
| POST | `/api/teacher/import/opentdb?amount=10&category=&difficulty=&save=false|true` | Preview or commit questions from Open Trivia DB (8s timeout, 10-minute cache) |
| GET | `/api/teacher/results?quiz_id=` | Completed attempts on owned quizzes |
| GET | `/api/teacher/results/{attempt_id}` | Full question-by-question review |
| GET | `/api/teacher/analytics?quiz_id=` | Score distribution buckets & most missed questions |

## Student

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/student/quizzes` | Published quizzes with teacher, categories, difficulty, attempt status |
| GET | `/api/student/quizzes/{id}` | Quiz instructions metadata |
| POST | `/api/student/quizzes/{id}/start` | Create or resume single attempt (manual or random quota draw) |
| GET | `/api/student/attempts/{id}` | Attempt view (never exposes `is_correct`) + remaining seconds |
| PUT | `/api/student/attempts/{id}/answers` | Autosave selected option / review mark |
| POST | `/api/student/attempts/{id}/submit` | Atomic server-side grading & submission |
| GET | `/api/student/attempts/{id}/result` | Persisted result; omits `review` when `show_corrections=false` |
| GET | `/api/student/history` | Student's completed attempts |
| GET | `/api/student/leaderboard?quiz_id=` | Ranking by score desc, duration asc |

## Admin

| Method | Path | Description |
| --- | --- | --- |
| GET/POST | `/api/admin/users` | Search/filter users or create teacher/student/admin account |
| PUT | `/api/admin/users/{id}` | Edit role/status/name (blocks self-deactivation/demotion) |
| GET | `/api/admin/quizzes` | Inspect all quizzes with owner info |
| PUT | `/api/admin/quizzes/{id}/status` | Archive or restore any quiz |
| GET/PUT | `/api/admin/settings` | Read or persist singleton `platform_settings` |
