from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import core
from app.api.routes import admin, auth, notifications, quizzes, reports

app = FastAPI(title="QuizArena")
app.add_middleware(
    CORSMiddleware,
    allow_origins=core.ORIGINS,
    allow_methods=["*"],
    allow_headers=["Authorization", "Content-Type"],
)
app.include_router(auth.router)
app.include_router(quizzes.router)
app.include_router(reports.router)
app.include_router(admin.router)
app.include_router(notifications.router)


@app.get("/health")
def health():
    return {"status": "ok"}
