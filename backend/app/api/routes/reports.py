from fastapi import APIRouter, Depends, HTTPException, UploadFile
from sqlalchemy import select

from app import core
from app.api.routes.quizzes import owned, student, teacher
from app.models import (
    Attempt,
    Category,
    ImportReport,
    Option,
    Question,
    Quiz,
)
from app.schemas import OpenTDBImportSelectedIn
from app.services import importer, opentdb, reports
from app.services.quiz import grade, rows

router = APIRouter(prefix="/api")


def filters(user, quiz_id):
    where = [Quiz.owner_id == user.id]
    return where + [Quiz.id == quiz_id] if quiz_id else where


@router.get("/student/history")
def history(user=Depends(student), db=Depends(core.get_db)):
    return reports.finished(db, Attempt.student_id == user.id)


@router.get("/student/leaderboard")
def leaderboard(quiz_id: int, user=Depends(student), db=Depends(core.get_db)):
    quiz = db.get(Quiz, quiz_id)
    if not quiz or quiz.status != "PUBLISHED":
        raise HTTPException(404, "Quiz not found")
    items = reports.finished(db, Attempt.quiz_id == quiz_id)
    items.sort(key=lambda i: (-i["score"], i["seconds"]))
    return [
        {
            "rank": rank,
            "student": i["student"],
            "score": i["score"],
            "seconds": i["seconds"],
            "me": i["student_id"] == user.id,
        }
        for rank, i in enumerate(items, 1)
    ]


@router.get("/teacher/results")
def results(quiz_id: int | None = None, user=Depends(teacher), db=Depends(core.get_db)):
    return reports.finished(db, *filters(user, quiz_id))


@router.get("/teacher/results/{attempt_id}")
def corrections(attempt_id: int, user=Depends(teacher), db=Depends(core.get_db)):
    attempt = db.get(Attempt, attempt_id)
    if not attempt or attempt.status == "IN_PROGRESS":
        raise HTTPException(404, "Result not found")
    owned(db, Quiz, attempt.quiz_id, user)
    return grade(db, attempt)["review"]


@router.get("/teacher/analytics")
def analytics(
    quiz_id: int | None = None, user=Depends(teacher), db=Depends(core.get_db)
):
    return reports.analytics(db, *filters(user, quiz_id))


@router.get("/teacher/imports")
def import_history(user=Depends(teacher), db=Depends(core.get_db)):
    items = db.scalars(
        select(ImportReport)
        .where(ImportReport.owner_id == user.id)
        .order_by(ImportReport.id.desc())
        .limit(20)
    ).all()
    return [
        {
            "id": r.id,
            "filename": r.filename,
            "total": r.total,
            "imported": r.imported,
            "rejected_count": len(r.rejected or []),
        }
        for r in items
    ]


@router.post("/teacher/import")
def import_questions(
    file: UploadFile,
    save: bool = False,
    user=Depends(teacher),
    db=Depends(core.get_db),
):
    try:
        raw = file.file.read(importer.MAX_BYTES + 1)
        parsed = importer.read_rows(file.filename or "", raw)
    except importer.ImportFileError as error:
        raise HTTPException(422, str(error)) from None
    existing = set(
        db.scalars(select(Question.text).where(Question.owner_id == user.id))
    )
    valid, rejected = importer.check_rows(parsed, existing)
    if save:
        mine = rows(db, Category, Category.owner_id == user.id)
        categories = {c.name: c for c in mine}
        for item in valid:
            category = categories.get(item["category"])
            if not category:
                category = Category(owner_id=user.id, name=item["category"])
                db.add(category)
                db.flush()
                categories[category.name] = category
            question = Question(
                owner_id=user.id,
                category_id=category.id,
                text=item["text"],
                difficulty=item["difficulty"],
                points=item["points"],
            )
            db.add(question)
            db.flush()
            db.add_all(
                Option(question_id=question.id, text=t, is_correct=i == item["correct"])
                for i, t in enumerate(item["options"])
            )
        db.add(
            ImportReport(
                owner_id=user.id,
                filename=file.filename or "upload",
                total=len(parsed),
                imported=len(valid),
                rejected=rejected,
            )
        )
        db.commit()
    return {
        "total": len(parsed),
        "imported": len(valid),
        "rejected": rejected,
        "preview": valid[:50],
    }


@router.post("/teacher/import/opentdb")
def import_opentdb_questions(
    amount: int = 10,
    category: int | None = None,
    difficulty: str | None = None,
    question_type: str | None = None,
    save: bool = False,
    user=Depends(teacher),
    db=Depends(core.get_db),
):
    try:
        parsed = opentdb.fetch_questions(
            amount, category, difficulty, question_type=question_type
        )
    except opentdb.OpenTDBError as error:
        raise HTTPException(502, str(error)) from None

    existing = {
        importer.clean(text).casefold()
        for text in db.scalars(
            select(Question.text).where(Question.owner_id == user.id)
        )
    }

    preview_items: list[dict] = []
    valid: list[dict] = []
    rejected: list[dict] = []
    seen = set(existing)

    for item in parsed:
        key = importer.clean(item["text"]).casefold()
        is_dup = key in seen
        preview_items.append({**item, "duplicate": is_dup})
        if is_dup:
            rejected.append({"row": item["row"], "reasons": ["duplicate question"]})
        else:
            seen.add(key)
            valid.append(item)

    if save:
        mine = rows(db, Category, Category.owner_id == user.id)
        categories = {c.name.casefold(): c for c in mine}
        for item in valid:
            cat_name = item["category"][:60]
            quiz_category = categories.get(cat_name.casefold())
            if not quiz_category:
                quiz_category = Category(owner_id=user.id, name=cat_name)
                db.add(quiz_category)
                db.flush()
                categories[cat_name.casefold()] = quiz_category
            question = Question(
                owner_id=user.id,
                category_id=quiz_category.id,
                text=item["text"],
                question_type=item["question_type"],
                explanation=None,
                partial_credit=False,
                difficulty=item["difficulty"],
                points=item["points"],
            )
            db.add(question)
            db.flush()
            db.add_all(
                Option(
                    question_id=question.id,
                    text=text,
                    is_correct=index == item["correct_index"],
                )
                for index, text in enumerate(item["options"])
            )
        db.add(
            ImportReport(
                owner_id=user.id,
                filename="OpenTriviaDB",
                total=len(parsed),
                imported=len(valid),
                rejected=rejected,
            )
        )
        db.commit()

    return {
        "total": len(parsed),
        "imported": len(valid),
        "rejected": rejected,
        "preview": preview_items[:50],
    }


@router.post("/teacher/import/opentdb/selected")
def import_selected_opentdb_questions(
    body: OpenTDBImportSelectedIn,
    user=Depends(teacher),
    db=Depends(core.get_db),
):
    existing = {
        importer.clean(text).casefold()
        for text in db.scalars(
            select(Question.text).where(Question.owner_id == user.id)
        )
    }
    mine = rows(db, Category, Category.owner_id == user.id)
    categories = {c.name.casefold(): c for c in mine}

    imported: list[dict] = []
    rejected: list[dict] = []
    seen = set(existing)

    for idx, item in enumerate(body.questions, 1):
        key = importer.clean(item.text).casefold()
        if key in seen:
            rejected.append({"row": idx, "reasons": ["duplicate question"]})
            continue
        seen.add(key)

        cat_name = item.category[:60]
        quiz_category = categories.get(cat_name.casefold())
        if not quiz_category:
            quiz_category = Category(owner_id=user.id, name=cat_name)
            db.add(quiz_category)
            db.flush()
            categories[cat_name.casefold()] = quiz_category

        question = Question(
            owner_id=user.id,
            category_id=quiz_category.id,
            text=item.text,
            question_type=item.question_type,
            explanation=None,
            partial_credit=False,
            difficulty=item.difficulty,
            points=item.points,
        )
        db.add(question)
        db.flush()
        db.add_all(
            Option(
                question_id=question.id,
                text=opt_text,
                is_correct=opt_idx == item.correct_index,
            )
            for opt_idx, opt_text in enumerate(item.options)
        )
        imported.append(
            {
                "id": question.id,
                "text": question.text,
                "category": cat_name,
                "difficulty": question.difficulty,
                "question_type": question.question_type,
            }
        )

    db.add(
        ImportReport(
            owner_id=user.id,
            filename="OpenTriviaDB (selected)",
            total=len(body.questions),
            imported=len(imported),
            rejected=rejected,
        )
    )
    db.commit()

    return {
        "selected": len(body.questions),
        "total": len(body.questions),
        "imported": len(imported),
        "rejected": rejected,
        "preview": imported,
    }
