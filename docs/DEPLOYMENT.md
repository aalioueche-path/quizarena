# Deployment Guide

## 1. Database — Neon or Supabase

1. Create a free PostgreSQL project.
2. Copy the SQLAlchemy URL (including `postgresql+psycopg://` if required by the provider).
3. Set `DATABASE_URL` as a secret in Render.

## 2. Backend — Render Web Service

1. Create a new Web Service from this GitHub repository.
2. Set root directory to `backend` (or use the Docker deployment configuration).
3. Build command: `pip install -r requirements.txt`
4. Start command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
5. Configure variables: `DATABASE_URL`, `JWT_SECRET`, `ALLOWED_ORIGINS`, `FRONTEND_URL`, `RESET_TOKEN_MINUTES`, and optional SMTP variables.
6. Run migrations with `alembic upgrade head` and seed the demo environment with `python seed.py` as one-off jobs.

## 3. Frontend — Vercel

1. Import the repository and set root directory to `frontend`.
2. Framework preset: Vite.
3. Build command: `npm run build`; output directory: `dist`.
4. Set `VITE_API_URL` to the public Render backend URL, without a trailing slash.
5. Configure the CORS `ALLOWED_ORIGINS` value with the Vercel production URL and local localhost origins.

## 4. Verification

- Open `https://<backend>/health` and `https://<backend>/docs`.
- Open the Vercel URL, register or log in with a demo account, and run the student/teacher/admin flows.
- Monitor the Render cold-start delay; the frontend shows a waiting message after 3 seconds.

## Required environment variables

Backend: `DATABASE_URL`, `JWT_SECRET`, `ALLOWED_ORIGINS`, `FRONTEND_URL`, `RESET_TOKEN_MINUTES`, `SEED_PASSWORD`, optional `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`.

Frontend: `VITE_API_URL`.
