"""add notifications, question types, explanations, scheduling, and max attempts

Revision ID: c3d4e5f6a7b8
Revises: b2c3d4e5f6a7
Create Date: 2027-01-01 15:30:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c3d4e5f6a7b8"
down_revision: str | Sequence[str] | None = "b2c3d4e5f6a7"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    is_sqlite = bind.dialect.name == "sqlite"

    # Questions: type, explanation, partial credit
    op.add_column(
        "questions",
        sa.Column(
            "question_type",
            sa.String(),
            nullable=False,
            server_default="SINGLE_CHOICE",
        ),
    )
    op.add_column(
        "questions",
        sa.Column("explanation", sa.String(), nullable=True),
    )
    op.add_column(
        "questions",
        sa.Column(
            "partial_credit",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
    )
    op.create_index(
        op.f("ix_questions_question_type"),
        "questions",
        ["question_type"],
        unique=False,
    )

    # Quizzes: scheduling and configurable attempt limits
    op.add_column(
        "quizzes",
        sa.Column("opens_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "quizzes",
        sa.Column("closes_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "quizzes",
        sa.Column(
            "late_policy",
            sa.String(),
            nullable=False,
            server_default="ALLOW_UNTIL_DURATION",
        ),
    )
    op.add_column(
        "quizzes",
        sa.Column(
            "max_attempts",
            sa.Integer(),
            nullable=True,
            server_default=sa.text("1"),
        ),
    )

    # Attempt questions: multi-select option IDs
    op.add_column(
        "attempt_questions",
        sa.Column("selected_option_ids", sa.JSON(), nullable=True),
    )

    # Attempts: attempt_number and updated unique constraint
    old_uniques = [
        uq["name"]
        for uq in inspector.get_unique_constraints("attempts")
        if set(uq.get("column_names") or []) == {"quiz_id", "student_id"}
    ]
    if is_sqlite:
        # Handle SQLite unnamed unique constraints cleanly via batch mode
        with op.batch_alter_table("attempts", recreate="always") as batch_op:
            batch_op.add_column(
                sa.Column(
                    "attempt_number",
                    sa.Integer(),
                    nullable=False,
                    server_default=sa.text("1"),
                )
            )
            for name in old_uniques:
                if name:
                    batch_op.drop_constraint(name, type_="unique")
            batch_op.create_unique_constraint(
                "uq_attempts_quiz_student_number",
                ["quiz_id", "student_id", "attempt_number"],
            )
        # SQLite recreate="always" copies table without unnamed UNIQUE constraints
        # if we recreate via explicit table reflection, double-check unnamed constraints
        refreshed = sa.inspect(bind)
        remaining_old = [
            uq
            for uq in refreshed.get_unique_constraints("attempts")
            if set(uq.get("column_names") or []) == {"quiz_id", "student_id"}
        ]
        if remaining_old:
            bind.execute(sa.text("PRAGMA foreign_keys=OFF"))
            bind.execute(
                sa.text(
                    """
                    CREATE TABLE attempts_new (
                        quiz_id INTEGER NOT NULL,
                        student_id INTEGER NOT NULL,
                        attempt_number INTEGER NOT NULL DEFAULT 1,
                        status VARCHAR NOT NULL,
                        started_at DATETIME NOT NULL,
                        expires_at DATETIME NOT NULL,
                        submitted_at DATETIME,
                        score FLOAT,
                        id INTEGER NOT NULL PRIMARY KEY,
                        FOREIGN KEY(quiz_id) REFERENCES quizzes (id),
                        FOREIGN KEY(student_id) REFERENCES users (id),
                        CONSTRAINT uq_attempts_quiz_student_number
                            UNIQUE (quiz_id, student_id, attempt_number)
                    )
                    """
                )
            )
            bind.execute(
                sa.text(
                    """
                    INSERT INTO attempts_new (
                        quiz_id, student_id, attempt_number, status,
                        started_at, expires_at, submitted_at, score, id
                    )
                    SELECT quiz_id, student_id, COALESCE(attempt_number, 1), status,
                           started_at, expires_at, submitted_at, score, id
                    FROM attempts
                    """
                )
            )
            bind.execute(sa.text("DROP TABLE attempts"))
            bind.execute(sa.text("ALTER TABLE attempts_new RENAME TO attempts"))
            for col in ("quiz_id", "score", "status", "student_id"):
                op.create_index(f"ix_attempts_{col}", "attempts", [col], unique=False)
            bind.execute(sa.text("PRAGMA foreign_keys=ON"))
    else:
        op.add_column(
            "attempts",
            sa.Column(
                "attempt_number",
                sa.Integer(),
                nullable=False,
                server_default=sa.text("1"),
            ),
        )
        for name in old_uniques:
            if name:
                op.drop_constraint(name, "attempts", type_="unique")
        op.create_unique_constraint(
            "uq_attempts_quiz_student_number",
            "attempts",
            ["quiz_id", "student_id", "attempt_number"],
        )

    # Notifications table
    op.create_table(
        "notifications",
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("type", sa.String(), nullable=False),
        sa.Column("title", sa.String(), nullable=False),
        sa.Column("body", sa.String(), nullable=False),
        sa.Column("link", sa.String(), nullable=True),
        sa.Column("dedupe_key", sa.String(), nullable=True),
        sa.Column("is_read", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("id", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "user_id", "dedupe_key", name="uq_notifications_user_dedupe"
        ),
    )
    op.create_index(
        op.f("ix_notifications_user_id"),
        "notifications",
        ["user_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_notifications_type"),
        "notifications",
        ["type"],
        unique=False,
    )
    op.create_index(
        op.f("ix_notifications_dedupe_key"),
        "notifications",
        ["dedupe_key"],
        unique=False,
    )
    op.create_index(
        op.f("ix_notifications_is_read"),
        "notifications",
        ["is_read"],
        unique=False,
    )
    op.create_index(
        op.f("ix_notifications_created_at"),
        "notifications",
        ["created_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_notifications_created_at"), table_name="notifications")
    op.drop_index(op.f("ix_notifications_is_read"), table_name="notifications")
    op.drop_index(op.f("ix_notifications_dedupe_key"), table_name="notifications")
    op.drop_index(op.f("ix_notifications_type"), table_name="notifications")
    op.drop_index(op.f("ix_notifications_user_id"), table_name="notifications")
    op.drop_table("notifications")

    with op.batch_alter_table("attempts", recreate="auto") as batch_op:
        batch_op.drop_constraint("uq_attempts_quiz_student_number", type_="unique")
        batch_op.drop_column("attempt_number")
        batch_op.create_unique_constraint(
            "uq_attempts_quiz_student", ["quiz_id", "student_id"]
        )

    op.drop_column("attempt_questions", "selected_option_ids")
    op.drop_column("quizzes", "max_attempts")
    op.drop_column("quizzes", "late_policy")
    op.drop_column("quizzes", "closes_at")
    op.drop_column("quizzes", "opens_at")
    op.drop_index(op.f("ix_questions_question_type"), table_name="questions")
    op.drop_column("questions", "partial_credit")
    op.drop_column("questions", "explanation")
    op.drop_column("questions", "question_type")
