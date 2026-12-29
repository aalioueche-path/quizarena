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

## 4. Use-Case Diagram

```mermaid
flowchart LR
    Student((Student))
    Teacher((Teacher))
    Admin((Administrator))

    Student --> UC1[Register and login]
    Student --> UC2[View published quizzes]
    Student --> UC3[Start timed attempt]
    Student --> UC4[Answer and mark questions]
    Student --> UC5[Submit and view result]
    Student --> UC6[View history and leaderboard]

    Teacher --> UC7[Create and manage questions]
    Teacher --> UC8[Build manual or random quizzes]
    Teacher --> UC9[Import CSV, JSON or Open Trivia DB]
    Teacher --> UC10[View results and analytics]

    Admin --> UC11[Manage users]
    Admin --> UC12[Archive or restore quizzes]
    Admin --> UC13[Configure platform settings]

    UC3 -. server timing .-> Attempt[(Server attempt)]
    UC9 -. timeout/cache .-> External[(Open Trivia DB)]
```

## 5. Class / Domain Diagram

```mermaid
classDiagram
    class User {+int id +string role +string email +bool is_active}
    class Category {+int id +string name}
    class Question {+int id +string text +string difficulty +float points}
    class Option {+int id +string text +bool is_correct}
    class Quiz {+int id +string status +string selection_mode +int duration_seconds +int margin_seconds}
    class QuizQuestion {+int position}
    class QuizRule {+string difficulty +int quota}
    class Attempt {+int id +string status +datetime started_at +datetime expires_at +float score}
    class AttemptQuestion {+int position +bool marked +int selected_option_id}
    class ImportReport {+int id +string filename +int imported +json rejected}

    User "1" --> "*" Category : owns
    User "1" --> "*" Question : owns
    User "1" --> "*" Quiz : owns
    User "1" --> "*" Attempt : takes
    Category "1" --> "*" Question : groups
    Question "1" --> "*" Option : has
    Quiz "1" --> "*" QuizQuestion : contains
    Question "1" --> "*" QuizQuestion : linked by
    Quiz "1" --> "*" QuizRule : defines
    Quiz "1" --> "*" Attempt : receives
    Attempt "1" --> "*" AttemptQuestion : contains
    Question "1" --> "*" AttemptQuestion : snapshots
```

## 6. Attempt State-Transition Diagram

```mermaid
stateDiagram-v2
    [*] --> IN_PROGRESS: POST start
    IN_PROGRESS --> SUBMITTED: submit before expires_at + margin
    IN_PROGRESS --> EXPIRED: deadline exceeded
    IN_PROGRESS --> IN_PROGRESS: autosave answer
    SUBMITTED --> [*]
    EXPIRED --> [*]

    note right of IN_PROGRESS
        Guards: authenticated student owns attempt;
        deadline has not been exceeded.
    end note

    note right of SUBMITTED
        Submission is atomic and cannot be repeated.
    end note
```

## 7. Import Activity Diagram

```mermaid
flowchart TD
    A[Teacher selects CSV, JSON or Open Trivia DB] --> B{Source valid?}
    B -->|CSV/JSON| C[Read UTF-8 or CP1252]
    C --> D[Parse rows]
    B -->|Open Trivia DB| E[Call external API with timeout]
    E --> F{Response valid and non-empty?}
    F -->|No| G[Return 502 with clean error]
    F -->|Yes| D
    D --> H[Normalize HTML and whitespace]
    H --> I[Validate required fields and difficulty]
    I --> J{Duplicate or invalid?}
    J -->|Yes| K[Add rejected-row reason]
    J -->|No| L[Add valid preview item]
    K --> M{More rows?}
    L --> M
    M -->|Yes| H
    M -->|No| N[Return preview report]
    N --> O{Teacher confirms save?}
    O -->|No| P[End]
    O -->|Yes| Q[Create categories/questions/options atomically]
    Q --> R[Save import report and commit]
```

## 8. Deployment Diagram

```mermaid
flowchart LR
    Browser[Desktop or mobile browser] -->|HTTPS / Vite SPA| Vercel[Vercel frontend]
    Browser -->|HTTPS REST| Render[Render FastAPI backend]
    Vercel -->|API calls| Render
    Render -->|TLS PostgreSQL| Neon[(Neon or Supabase PostgreSQL)]
    Render -->|HTTPS| SMTP[SMTP provider]
    Render -->|HTTPS timeout 8 s / cache 10 min| TDB[Open Trivia DB]

    subgraph DevOps
        GH[GitHub repository]
        Actions[GitHub Actions CI]
        GH --> Actions
        Actions -->|test and build| Vercel
        Actions -->|test| Render
    end
```
