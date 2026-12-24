from datetime import date, datetime

from sqlalchemy import JSON, ForeignKey, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from .database import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str | None] = mapped_column(unique=True)
    password_hash: Mapped[str | None]
    goal: Mapped[int] = mapped_column(default=10)
    intervals: Mapped[list[int]] = mapped_column(
        JSON, default=lambda: [1, 3, 7, 30]
    )


class Simulation(Base):
    __tablename__ = "simulations"

    key: Mapped[str] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), unique=True
    )
    profile_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), unique=True
    )
    today: Mapped[date]
    expires: Mapped[datetime]


class Login(Base):
    __tablename__ = "logins"

    digest: Mapped[str] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    expires: Mapped[datetime]


class Card(Base):
    __tablename__ = "cards"
    __table_args__ = (
        UniqueConstraint("user_id", "english"),
        {"sqlite_autoincrement": True},
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    english: Mapped[str]
    translation: Mapped[str]
    part: Mapped[str] = mapped_column(default="")
    phonetic: Mapped[str] = mapped_column(default="")
    level: Mapped[str] = mapped_column(default="")
    example: Mapped[str] = mapped_column(default="")
    example_ru: Mapped[str] = mapped_column(default="")
    favorite: Mapped[bool] = mapped_column(default=False)
    previewed: Mapped[date | None]
    started: Mapped[date | None]
    due: Mapped[date | None]
    stage: Mapped[int] = mapped_column(default=0)
    attempts: Mapped[int] = mapped_column(default=0)


class Review(Base):
    __tablename__ = "reviews"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    card_id: Mapped[int | None] = mapped_column(
        ForeignKey("cards.id", ondelete="SET NULL")
    )
    english: Mapped[str]
    day: Mapped[date] = mapped_column(index=True)
    direction: Mapped[str]
    rating: Mapped[str]
    correct: Mapped[bool]
    first: Mapped[bool]
    seconds: Mapped[float]


class Retry(Base):
    __tablename__ = "retries"

    card_id: Mapped[int] = mapped_column(
        ForeignKey("cards.id", ondelete="CASCADE"), primary_key=True
    )
    position: Mapped[int]
