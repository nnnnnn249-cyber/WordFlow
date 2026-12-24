import secrets
from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import delete, or_, select, text

from .accounts import Account, Db, now
from .models import Card, Retry, Review, Simulation, User
from .schemas import SimulationDate

router = APIRouter(prefix="/api/simulation", tags=["Симуляция времени"])


def current_simulation(
    db: Db,
    owner: Account,
    x_simulation: Annotated[str | None, Header()] = None,
):
    if x_simulation is None:
        return None
    mode = db.get(Simulation, x_simulation)
    if not mode or mode.owner_id != owner.id or mode.expires <= now():
        raise HTTPException(410, "Симуляция завершена. Открыт обычный режим.")
    return mode


SimulationMode = Annotated[Simulation | None, Depends(current_simulation)]


def study_account(db: Db, owner: Account, mode: SimulationMode):
    if mode:
        return db.get(User, mode.profile_id)
    return owner


StudyAccount = Annotated[User, Depends(study_account)]


def copy_profile(db, owner):
    profile = User(goal=owner.goal, intervals=owner.intervals)
    db.add(profile)
    db.flush()
    cards = db.scalars(
        select(Card).where(Card.user_id == owner.id).order_by(Card.id)
    )
    copies = {}
    for card in cards:
        fields = {
            col.name: getattr(card, col.name)
            for col in Card.__table__.columns
            if col.name not in {"id", "user_id"}
        }
        copies[card.id] = Card(user_id=profile.id, **fields)
    db.add_all(copies.values())
    db.flush()

    # В копии новые номера карточек. Сохраняем связи и порядок ошибок.
    reviews = db.scalars(
        select(Review).where(Review.user_id == owner.id).order_by(Review.id)
    )
    for review in reviews:
        copy = copies.get(review.card_id)
        db.add(
            Review(
                user_id=profile.id,
                card_id=copy.id if copy else None,
                english=review.english,
                day=review.day,
                direction=review.direction,
                rating=review.rating,
                correct=review.correct,
                first=review.first,
                seconds=review.seconds,
            )
        )
    retries = db.scalars(
        select(Retry).join(Card).where(Card.user_id == owner.id)
    )
    for item in retries:
        db.add(Retry(card_id=copies[item.card_id].id, position=item.position))
    return profile


@router.post("")
def start(data: SimulationDate, db: Db, owner: Account):
    db.execute(text("BEGIN IMMEDIATE"))
    obsolete = select(Simulation.profile_id).where(
        or_(Simulation.owner_id == owner.id, Simulation.expires <= now())
    )
    db.execute(
        delete(User).where(User.id.in_(obsolete)),
        execution_options={"synchronize_session": False},
    )
    profile = copy_profile(db, owner)
    mode = Simulation(
        key=secrets.token_urlsafe(24),
        owner_id=owner.id,
        profile_id=profile.id,
        today=data.today,
        expires=now() + timedelta(days=1),
    )
    db.add(mode)
    db.commit()
    return {"key": mode.key}


@router.put("")
def advance(data: SimulationDate, db: Db, mode: SimulationMode):
    if not mode or data.today < mode.today:
        raise HTTPException(400, "Выберите текущую или будущую дату.")
    mode.today = data.today
    db.commit()
    return data


@router.delete("")
def stop(db: Db, mode: SimulationMode):
    if not mode:
        raise HTTPException(400, "Симуляция не запущена.")
    db.delete(db.get(User, mode.profile_id))
    db.commit()
    return {"ok": True}
