# QuizArena UML Diagrams

## 1. Entity-Relationship Diagram (Database Schema)

```mermaid
erDiagram
    users ||--o{ categories : owns
    users ||--o{ questions : owns
    users ||--o{ quizzes : owns
    users ||--o{ attempts : takes
    users ||--o{ import_reports : uploads
    users ||--o{ password_reset_tokens : requests
    categories ||--o{ questions : groups
    questions ||--o{ options : has
    quizzes ||--o{ quiz_questions : includes
    questions ||--o{ quiz_questions : linked_in
    quizzes ||--o{ quiz_rules : defines
    quizzes ||--o{ attempts : receives
    attempts ||--o{ attempt_questions : contains
    questions ||--o{ attempt_questions : snapshot_of
    options ||--o{ attempt_questions : selected_in

    users {
        int id PK
        string full_name
        string email UK
        string password_hash
        string role "ADMIN | TEACHER | STUDENT"
        bool is_active
        string theme "light | dark | system"
        bool email_notifications
        datetime created_at
    }
    categories {
        int id PK
        int owner_id FK
        string name
    }
    questions {
        int id PK
        int owner_id FK
        int category_id FK
        string text
        string difficulty "EASY | MEDIUM | HARD"
        float points
    }
    options {
        int id PK
        int question_id FK
        string text
        bool is_correct
    }
    quizzes {
        int id PK
        int owner_id FK
        string title
        string description
        string status "DRAFT | PUBLISHED | ARCHIVED"
        string selection_mode "MANUAL | RANDOM"
        bool show_corrections
        int duration_seconds
        int margin_seconds
        int passing_percent
        float wrong_points
    }
    quiz_questions {
        int id PK
        int quiz_id FK
        int question_id FK
    }
    quiz_rules {
        int id PK
        int quiz_id FK
        string difficulty "EASY | MEDIUM | HARD"
        int quota
    }
    attempts {
        int id PK
        int quiz_id FK
        int student_id FK
        string status "IN_PROGRESS | SUBMITTED | EXPIRED"
        datetime started_at
        datetime expires_at
        datetime submitted_at
        float score
    }
    attempt_questions {
        int id PK
        int attempt_id FK
        int question_id FK
        int position
        int selected_option_id FK
        bool marked
    }
    import_reports {
        int id PK
        int owner_id FK
        string filename
        int total
        int imported
        json rejected
    }
    password_reset_tokens {
        int id PK
        int user_id FK
        string token_hash UK
        datetime expires_at
        datetime used_at
        datetime created_at
    }
    platform_settings {
        int id PK
        string platform_name
        bool allow_registration
        int default_duration_minutes
        int default_passing_percent
        float default_wrong_points
        int default_margin_seconds
        bool default_show_corrections
        datetime updated_at
    }
```

## 2. System & Role Architecture

```mermaid
flowchart LR
    subgraph Clients["Frontend (React + TypeScript + Vite + Tailwind)"]
        Public["Public pages: Home, Login, Register, Forgot/Reset Password"]
        StudentUI["Student portal: Dashboard, Quizzes, Instructions, Player, Results, History, Leaderboard, Profile"]
        TeacherUI["Teacher portal: Dashboard, Questions, Categories, Quiz Builder, Import, Results, Analytics, Profile"]
        AdminUI["Admin portal: Dashboard, Users, Quizzes, Platform Settings"]
        SharedUI["Shared: Account Settings, Help, 403, 404"]
    end

    API["FastAPI REST API (JWT Auth + RBAC)"]
    DB[("PostgreSQL (SQLAlchemy + Alembic)")]
    SMTP["SMTP Email Service (Password Reset)"]

    Public --> API
    StudentUI --> API
    TeacherUI --> API
    AdminUI --> API
    SharedUI --> API
    API --> DB
    API --> SMTP
```

## 3. Timed Quiz Attempt Sequence Diagram

```mermaid
sequenceDiagram
    actor Student
    participant UI as React Quiz Player
    participant API as FastAPI Server
    participant DB as PostgreSQL

    Student->>UI: Open /student/quizzes/:id
    UI->>API: GET /api/student/quizzes/:id
    API->>DB: Load published quiz & rules
    DB-->>API: Quiz metadata (no correct answers)
    API-->>UI: Instructions & attempt status

    Student->>UI: Confirm Start Quiz
    UI->>API: POST /api/student/quizzes/:id/start
    API->>DB: Insert unique attempt (manual links or random quota sample)
    DB-->>API: Attempt ID & expires_at
    API-->>UI: Attempt ID

    UI->>API: GET /api/student/attempts/:id
    API-->>UI: Questions + options (without is_correct) + remaining seconds

    loop Before deadline
        Student->>UI: Select option / mark for review
        UI->>API: PUT /api/student/attempts/:id/answers
        API->>DB: Validate ownership & deadline, save answer
        DB-->>API: OK
        API-->>UI: 204 No Content
    end

    Student->>UI: Confirm Submit (or timer reaches 0)
    UI->>API: POST /api/student/attempts/:id/submit
    API->>DB: Atomic UPDATE status=SUBMITTED|EXPIRED, score=graded WHERE status=IN_PROGRESS
    DB-->>API: 1 row updated
    API-->>UI: 204 No Content

    UI->>API: GET /api/student/attempts/:id/result
    API-->>UI: Score, pass/fail, counts, review (only if show_corrections=true)
```
