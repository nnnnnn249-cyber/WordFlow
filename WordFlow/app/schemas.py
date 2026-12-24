import re
from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class Credentials(BaseModel):
    name: str = Field(min_length=3, max_length=30)
    password: str = Field(min_length=8, max_length=128)
    starter: bool = False

    @field_validator("name")
    @classmethod
    def clean_name(cls, name: str) -> str:
        if not re.fullmatch(r"[\w.-]{3,30}", name):
            raise ValueError("Проверьте логин")
        return name.casefold()


class Plan(BaseModel):
    goal: int = Field(ge=1, le=300)


class RepetitionPlan(BaseModel):
    intervals: list[Annotated[int, Field(ge=1, le=365, strict=True)]] = Field(
        min_length=1, max_length=8
    )


class SimulationDate(BaseModel):
    today: date = Field(ge=date(1900, 1, 1), le=date(9900, 12, 31))


class Change(BaseModel):
    translation: str | None = Field(default=None, max_length=500)
    favorite: bool | None = None
    example: str | None = Field(default=None, max_length=700)
    example_ru: str | None = Field(default=None, max_length=700)


class Answer(BaseModel):
    direction: Literal["en", "ru"]
    rating: Literal["forgot", "remember"]
    attempts: int | None = Field(default=None, ge=0)
    seconds: float = Field(ge=0, le=86400)


class WordOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    english: str
    translation: str
    part: str
    phonetic: str
    level: str
    example: str
    example_ru: str
    favorite: bool
    started: date | None
    due: date | None
    stage: int
    attempts: int


class EventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    day: date
    english: str
    correct: bool
    first: bool
    seconds: float
    direction: str
    rating: str
