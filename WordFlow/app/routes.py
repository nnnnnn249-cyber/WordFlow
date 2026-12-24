import csv
from datetime import UTC, date, datetime, timedelta
from io import StringIO
from typing import Annotated

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    Header,
    HTTPException,
    Response,
    UploadFile,
)
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError

from .accounts import Db
from .imports import MAX_SIZE, WordImporter, add_starter
from .models import Card, Retry, Review
from .schedule import Schedule
from .schemas import Answer, Change, EventOut, Plan, RepetitionPlan, WordOut
from .services import SERVICE_ERRORS, Dictionary, local_speech
from .simulation import SimulationMode, StudyAccount

router = APIRouter(prefix="/api", tags=["Словарь и занятия"])


def local_day(x_offset: Annotated[int, Header(ge=-840, le=840)] = 0):
    return (datetime.now(UTC) - timedelta(minutes=x_offset)).date()


def study_day(mode: SimulationMode, real: Annotated[date, Depends(local_day)]):
    return mode.today if mode else real


Today = Annotated[date, Depends(study_day)]


def get_card(card_id: int, db: Db, user: StudyAccount):
    card = db.get(Card, card_id)
    if not card or card.user_id != user.id:
        raise HTTPException(404, "Карточка не найдена.")
    return card


OwnCard = Annotated[Card, Depends(get_card)]


def get_cards(db, user):
    statement = select(Card).where(Card.user_id == user.id).order_by(Card.id)
    return list(db.scalars(statement))


def schedule(db, user, today):
    count = db.scalar(
        select(func.count(Review.id)).where(
            Review.user_id == user.id, Review.day == today, Review.first
        )
    )
    return Schedule(today, user.goal, count, user.intervals)


@router.get("/state")
def state(db: Db, user: StudyAccount, today: Today):
    cards = get_cards(db, user)
    retries = list(
        db.scalars(
            select(Retry.card_id)
            .join(Card)
            .where(Card.user_id == user.id, Card.due > today)
            .order_by(Retry.position)
        )
    )
    queue = schedule(db, user, today).queue(cards, retries)
    history = db.scalars(
        select(Review).where(Review.user_id == user.id).order_by(Review.id)
    )
    return {
        "name": user.name,
        "goal": user.goal,
        "today": today,
        "cards": [WordOut.model_validate(c) for c in cards],
        "queue": [c.id for c in queue],
        "preview": [
            c.id for c in queue if not c.started and c.previewed != today
        ],
        "retries": retries,
        "intervals": user.intervals,
        "events": [EventOut.model_validate(item) for item in history],
    }


@router.put("/goal")
def change_goal(data: Plan, db: Db, user: StudyAccount):
    user.goal = data.goal
    db.commit()
    return {"goal": user.goal}


@router.put("/intervals")
def set_intervals(data: RepetitionPlan, db: Db, user: StudyAccount):
    user.intervals = data.intervals
    db.commit()
    return data


@router.post("/starter")
def starter(db: Db, user: StudyAccount):
    db.execute(text("BEGIN IMMEDIATE"))
    added = add_starter(db, user.id)
    db.commit()
    return {"added": added}


@router.post("/import")
def import_words(
    db: Db,
    user: StudyAccount,
    file: Annotated[UploadFile | None, File()] = None,
    words: Annotated[str, Form()] = "",
):
    filename = "words.txt"
    content = words.encode()
    if file and file.filename:
        filename = file.filename
        content = file.file.read(MAX_SIZE + 1)
    try:
        result = WordImporter(db, user.id).load(filename, content)
        db.commit()
    except ValueError as error:
        raise HTTPException(400, str(error)) from error
    except IntegrityError as error:
        raise HTTPException(
            409, "Словарь изменился. Обновите страницу."
        ) from error
    return result


@router.patch("/cards/{card_id}", response_model=WordOut)
def edit(data: Change, card: OwnCard, db: Db):
    if data.translation is not None:
        if not data.translation.strip():
            raise HTTPException(400, "Введите перевод.")
        card.translation = data.translation.strip()
    if data.example is not None:
        card.example = data.example.strip()
    if data.example_ru is not None:
        card.example_ru = data.example_ru.strip() if card.example else ""
    if data.favorite is not None:
        card.favorite = data.favorite
    db.commit()
    return card


@router.delete("/cards/{card_id}")
def remove(card: OwnCard, db: Db):
    db.delete(card)
    db.commit()
    return {"ok": True}


@router.post("/cards/{card_id}/translate", response_model=WordOut)
def translate(card: OwnCard, db: Db):
    if not card.translation:
        try:
            result = Dictionary.translate(card.english)
        except SERVICE_ERRORS as error:
            raise HTTPException(
                503, "Добавьте перевод вручную или повторите позже."
            ) from error
        db.refresh(card)
        if not card.translation:
            card.translation = result
            db.commit()
    return card


@router.post("/cards/{card_id}/example", response_model=WordOut)
def example(card: OwnCard, db: Db):
    if not card.example:
        try:
            sentence, translation = Dictionary.example(card.english)
        except SERVICE_ERRORS as error:
            raise HTTPException(
                404, "Пример не найден. Можно добавить свой в словаре."
            ) from error
        db.refresh(card)
        if not card.example:
            card.example = sentence
            card.example_ru = translation
            db.commit()
    return card


@router.get("/cards/{card_id}/audio")
def audio(card: OwnCard):
    try:
        url = Dictionary.audio(card.english)
    except SERVICE_ERRORS:
        url = ""
    return {"url": url}


@router.get("/cards/{card_id}/speech")
def speech(card: OwnCard):
    wav = local_speech(card.english)
    if not wav:
        raise HTTPException(404, "Синтезатор недоступен.")
    return Response(content=wav, media_type="audio/wav")


@router.post("/cards/{card_id}/preview")
def preview(card: OwnCard, db: Db, today: Today):
    if card.started or not card.translation:
        raise HTTPException(409, "Список новых слов изменился.")
    card.previewed = today
    db.commit()
    return {"ok": True}


@router.post("/cards/{card_id}/answer")
def answer(
    card_id: int, data: Answer, db: Db, user: StudyAccount, today: Today
):
    # Две вкладки могут отправить ответ почти одновременно.
    db.execute(text("BEGIN IMMEDIATE"))
    card = get_card(card_id, db, user)
    if data.attempts is not None and data.attempts != card.attempts:
        raise HTTPException(409, "Ответ уже изменился. Очередь обновлена.")
    first = card.started is None
    rating = data.rating
    entry = db.get(Retry, card_id)
    retry = bool(entry and card.due and card.due > today)
    try:
        schedule(db, user, today).record(card, rating, retry)
    except ValueError as error:
        raise HTTPException(409, str(error)) from error
    review = Review(
        user_id=user.id,
        card_id=card.id,
        english=card.english,
        day=today,
        direction=data.direction,
        first=first,
        seconds=data.seconds,
        rating=rating,
        correct=rating != "forgot",
    )
    db.add(review)
    if rating == "forgot":
        db.flush()
        if entry:
            entry.position = review.id
        else:
            db.add(Retry(card_id=card_id, position=review.id))
    elif entry:
        db.delete(entry)
    db.commit()
    return {
        "card": WordOut.model_validate(card),
        "event": EventOut.model_validate(review),
    }


def csv_response(filename, rows):
    stream = StringIO()
    writer = csv.writer(stream, delimiter=";")
    for row in rows:
        writer.writerow(
            [
                "'" + value
                if isinstance(value, str)
                and value.lstrip().startswith(("=", "+", "-", "@"))
                else value
                for value in row
            ]
        )
    return Response(
        content=stream.getvalue().encode("utf-8-sig"),
        media_type="text/csv",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}.csv"'
        },
    )


@router.get("/export")
def export_words(db: Db, user: StudyAccount):
    rows = [
        [
            "english",
            "translation",
            "example",
            "phonetic",
            "part",
            "example_ru",
            "level",
        ]
    ]
    for card in get_cards(db, user):
        rows.append(
            [
                card.english,
                card.translation,
                card.example,
                card.phonetic,
                card.part,
                card.example_ru,
                card.level,
            ]
        )
    return csv_response("words", rows)


@router.get("/history")
def history_csv(db: Db, user: StudyAccount):
    rows = [
        [
            "reviewed_at",
            "english",
            "direction",
            "user_rating",
            "is_correct",
            "response_time_sec",
            "session_type",
        ]
    ]
    ratings = {
        "remember": "Помню",
        "easy": "Легко",
        "good": "Хорошо",
        "hard": "Сложно",
        "forgot": "Не помню",
    }
    for review in db.scalars(
        select(Review).where(Review.user_id == user.id).order_by(Review.id)
    ):
        rows.append(
            [
                review.day,
                review.english,
                "EN → RU" if review.direction == "en" else "RU → EN",
                ratings[review.rating],
                "Да" if review.correct else "Нет",
                review.seconds,
                "Первичное изучение" if review.first else "Повторение",
            ]
        )
    return csv_response("history", rows)
