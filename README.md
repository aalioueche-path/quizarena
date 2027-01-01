# QuizArena v3

[![CI](https://github.com/aalioueche-path/quizarena/actions/workflows/ci.yml/badge.svg)](https://github.com/aalioueche-path/quizarena/actions/workflows/ci.yml)

Complete responsive university quiz platform built with **React, TypeScript, Vite, Tailwind CSS, React Router, Axios** and **FastAPI, SQLAlchemy, Pydantic, Alembic, PostgreSQL, JWT, and bcrypt**.

## Project team

Before final submission, replace these placeholders with the three verified member names and GitHub accounts:

1. Student 1 — Full name / GitHub / main responsibilities
2. Student 2 — Full name / GitHub / main responsibilities
3. Student 3 — Full name / GitHub / main responsibilities

## Live links

> Deployment values must be replaced before the presentation:

- Frontend: `https://YOUR-VERCEL-APP.vercel.app`
- Backend: `https://YOUR-RENDER-SERVICE.onrender.com`
- API documentation: `https://YOUR-RENDER-SERVICE.onrender.com/docs`
- Public Kanban: `https://github.com/aalioueche-path/quizarena/projects`

## Quick Start (Windows cmd)

### 1. Backend (in `backend`)

```bat
python -m venv .venv
.venv\Scripts\activate.bat
pip install -r requirements.txt
copy .env.example .env
alembic upgrade head
python seed.py
uvicorn app.main:app --reload
```

API documentation is available at http://localhost:8000/docs (see also [docs/api.md](docs/api.md)).

### 2. Frontend (second terminal, in `frontend`)

```bat
copy .env.example .env
npm install
npm run dev
```

Open http://localhost:5173.

### Demo Accounts

All demo accounts seeded by `backend/seed.py` use `SEED_PASSWORD` from `backend/.env` (default in `.env.example`: `ChangeMe123!`):

- **Admin:** `admin@quizarena.dz`
- **Teacher:** `teacher@quizarena.dz`
- **Student:** `student@quizarena.dz`

## Docker Compose Deployment

```sh
docker compose up --build
```

- Frontend: http://localhost:8080
- Backend API: http://localhost:8000
- PostgreSQL: port 5432 (internal)

> Set strong `JWT_SECRET`, `POSTGRES_PASSWORD`, and SMTP environment variables before deploying to production.

## Environment Variables (`backend/.env`)

- `DATABASE_URL` — PostgreSQL or SQLite connection string
- `JWT_SECRET` — at least 32 random characters
- `ALLOWED_ORIGINS` — comma-separated CORS origins
- `FRONTEND_URL` — base URL used in verification and password reset emails
- `SEED_PASSWORD` — password used by `seed.py`
- `RESET_TOKEN_MINUTES` — expiration time in minutes for password reset tokens (default `30`)
- `VERIFICATION_TOKEN_HOURS` — expiration time in hours for email verification and email-change tokens (default `24`)
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` — SMTP configuration for sending verification, email-change, and password-reset emails
- `SMTP_USE_TLS` — enable STARTTLS (default `true`; ignored when `SMTP_USE_SSL=true`)
- `SMTP_USE_SSL` — use implicit SSL/TLS, typically on port `465` (default `false`)

### Configuring Email Service (SMTP)

Email verification, email-change confirmation, and password-reset links are sent via SMTP. Never commit real SMTP credentials to version control — set them in `backend/.env` or your host's environment variables.

For **local testing** without sending real emails, you can run a local SMTP capture tool such as [Mailpit](https://github.com/axllent/mailpit):

```env
SMTP_HOST=localhost
SMTP_PORT=1025
SMTP_USER=
SMTP_PASSWORD=
SMTP_FROM=no-reply@quizarena.local
SMTP_USE_TLS=false
SMTP_USE_SSL=false
```

For **production** (e.g., Gmail App Password, Brevo, Resend SMTP, Mailgun, or Postmark):

```env
FRONTEND_URL=https://your-frontend-domain.example
SMTP_HOST=smtp.your-provider.example
SMTP_PORT=587
SMTP_USER=your-smtp-username
SMTP_PASSWORD=your-smtp-password
SMTP_FROM=no-reply@your-domain.example
SMTP_USE_TLS=true
SMTP_USE_SSL=false
```

> If `SMTP_HOST` is left empty, QuizArena logs a warning without exposing any verification or reset tokens, and emails are not delivered.

## Implemented Pages

- **Public:** Home (`/`), Login (`/login`), Register (`/register`), Verify email (`/verify-email`), Forgot password (`/forgot-password`), Reset password (`/reset-password`)
- **Student:** Dashboard, Available quizzes, Quiz instructions (`/student/quizzes/:id`), Quiz player, Results, History, Leaderboard, Profile
- **Teacher:** Dashboard, Question bank, New/Edit question, Categories, Quiz management, Quiz builder (manual & random quotas), Import questions (CSV/JSON), Teacher results (CSV export), Analytics, Profile
- **Admin:** Dashboard, User management, Admin quizzes, Platform settings
- **Shared:** Account settings (`/settings`), Help (`/help`), Access denied (`/403`), Not found (`/404`)

## Documentation & CI

- **UML diagrams (6 required views):** [docs/uml.md](docs/uml.md)
- **API reference:** [docs/api.md](docs/api.md)
- **Architecture decisions:** [docs/ADR.md](docs/ADR.md)
- **Deployment guide:** [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
- **Sprint 1 report:** [docs/SPRINT_1.md](docs/SPRINT_1.md)
- **Sprint 2 report:** [docs/SPRINT_2.md](docs/SPRINT_2.md)
- **CI workflow:** [.github/workflows/ci.yml](.github/workflows/ci.yml)

## Visual Asset Attribution

Original vector illustrations created specifically for QuizArena and stored locally (no hotlinking):

- `frontend/public/assets/hero-study.svg`
- `frontend/public/assets/auth-study.svg`
- `frontend/public/assets/not-found.svg`
