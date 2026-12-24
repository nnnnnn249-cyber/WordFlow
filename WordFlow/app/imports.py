import csv
import json
import re
from collections.abc import Iterable
from dataclasses import asdict, dataclass
from html import unescape
from io import BytesIO, StringIO
from pathlib import Path
from zipfile import BadZipFile, ZipFile

from defusedxml.common import DefusedXmlException
from openpyxl import load_workbook
from openpyxl.utils.exceptions import InvalidFileException
from sqlalchemy import select
from sqlalchemy.orm import Session

from .database import STATIC
from .models import Card

MAX_SIZE = 3 * 1024 * 1024
MAX_ROWS = 3000
STARTER = json.loads((STATIC / "words.json").read_text(encoding="utf-8"))
LOOKUP = {row["english"]: row for row in STARTER}
BASIC = {
    "apple": "яблоко",
    "book": "книга",
    "school": "школа",
    "water": "вода",
    "dog": "собака",
    "cat": "кошка",
    "world": "мир",
    "hello": "привет",
    "house": "дом",
    "friend": "друг",
    "life": "жизнь",
    "computer": "компьютер",
    "sun": "солнце",
    "dream": "мечта",
    "river": "река",
    "journey": "путешествие",
    "travel": "путешествовать",
    "mountain": "гора",
    "forest": "лес",
    "learn": "учить",
    "sky": "небо",
    "language": "язык",
    "time": "время",
    "word": "слово",
    "work": "работа",
    "look up": "искать информацию",
    "to live": "жить",
    "fly": "летать",
}
ENGLISH = re.compile(r"[a-z]+(?:[ '\-][a-z]+)*")
HEADERS = {"english", "word", "слово", "en", "английский"}


@dataclass
class Entry:
    english: str
    translation: str = ""
    example: str = ""
    phonetic: str = ""
    example_ru: str = ""
    level: str = ""
    part: str = ""


def clean(text: str) -> str:
    return unescape(re.sub(r"<[^>]*>", "", text)).strip()


def parse_row(row: list[str]) -> Entry | None:
    chunks = re.split(r"<br\s*/?>", row[0], flags=re.I)
    raw = re.sub(r"^\([^)]{1,30}\)\s*", "", clean(chunks[0]))
    word = " ".join(raw.lower().replace("’", "'").split())
    if not ENGLISH.fullmatch(word) or len(word) > 80:
        return None
    data = LOOKUP.get(word, {})
    translation = clean(row[1]) if len(row) > 1 else ""
    if not translation:
        translation = data.get("translation", BASIC.get(word, ""))
    example = next((clean(c) for c in chunks[1:] if clean(c)), "")
    phonetic = data.get("phonetic", "")
    part = ""
    if len(row) >= 9:
        example = clean(row[8])
        part = clean(row[3])
        phonetic = clean(row[4]) or phonetic
    elif len(row) == 7:
        example, phonetic, part = map(clean, row[2:5])
    elif len(row) in {5, 6, 8}:
        # В Memrise примеры находятся перед транскрипцией.
        phonetic = clean(row[-3]) or phonetic
        part = clean(row[-2])
        if len(row) > 5:
            example = clean(row[2])
    elif len(row) == 4:
        phonetic = clean(row[2]) or phonetic
        part = clean(row[3])
    elif len(row) >= 3 and not row[2].startswith(("/", "[")):
        example = clean(row[2]) or example
    return Entry(
        english=word,
        translation=translation[:500],
        example=example[:700] or data.get("example", ""),
        phonetic=phonetic[:160],
        part=part[:40],
        example_ru=clean(row[5])[:700]
        if len(row) == 7
        else ("" if example else data.get("example_ru", "")),
        level=clean(row[6])[:10] if len(row) == 7 else data.get("level", ""),
    )


def text_rows(content: bytes) -> Iterable[list[str]]:
    if content.startswith((b"\xff\xfe", b"\xfe\xff")):
        text = content.decode("utf-16")
    else:
        try:
            text = content.decode("utf-8-sig")
        except UnicodeDecodeError:
            text = content.decode("cp1251")
    if "\x00" in text:
        raise ValueError("Ожидается текстовый файл.")
    first = next((s for s in text.splitlines() if s.strip()), "")
    if "\t" in first:
        yield from csv.reader(
            StringIO(text), delimiter="\t", quoting=csv.QUOTE_NONE
        )
    elif ";" in first or "," in first:
        delim = (
            ";"
            if ";" in first
            and ("," not in first or first.find(";") < first.find(","))
            else ","
        )
        for row in csv.reader(StringIO(text), delimiter=delim):
            if (
                len(row) > 1
                and all(ENGLISH.fullmatch(s.lower().strip()) for s in row)
                and row[0].lower() not in HEADERS
            ):
                for word in row:
                    yield [word]
            else:
                yield row
    else:
        for line in text.splitlines():
            yield re.split(
                r"\s+[-\u2013\u2014]\s+|\s*[:=]\s*", line, maxsplit=1
            )


def excel_rows(content: bytes) -> Iterable[list[str]]:
    with ZipFile(BytesIO(content)) as archive:
        if sum(item.file_size for item in archive.infolist()) > 20 * 1024**2:
            raise ValueError("Таблица слишком большая.")
    book = load_workbook(BytesIO(content), read_only=True, data_only=True)
    try:
        sheet = (
            book["Словарь"] if "Словарь" in book.sheetnames else book.active
        )
        for row in sheet.iter_rows(max_col=11, values_only=True):
            cells = [str(value or "").strip() for value in row]
            if cells[0] == "word_id" or re.fullmatch(r"w\d+", cells[0]):
                yield [cells[1], cells[3], cells[7]]
            else:
                yield cells[:3]
    finally:
        book.close()


class WordImporter:
    def __init__(self, db: Session, user_id: int):
        self.db = db
        self.user_id = user_id

    def load(self, filename: str, content: bytes):
        suffix = Path(filename).suffix.lower()
        if suffix not in {".txt", ".tsv", ".csv", ".xlsx"}:
            raise ValueError("Поддерживаются TXT, CSV, TSV и XLSX.")
        if len(content) > MAX_SIZE:
            raise ValueError("Размер файла ограничен 3 МБ.")
        try:
            rows = (
                excel_rows(content)
                if suffix == ".xlsx"
                else text_rows(content)
            )
            return self.save(rows)
        except (
            BadZipFile,
            InvalidFileException,
            DefusedXmlException,
            KeyError,
            OSError,
            UnicodeError,
            csv.Error,
            SyntaxError,
            TypeError,
            IndexError,
        ) as error:
            raise ValueError(
                "Не удалось прочитать файл. Проверьте формат."
            ) from error

    def save(self, rows: Iterable[list[str]]):
        cards = self.db.scalars(
            select(Card).where(Card.user_id == self.user_id)
        )
        existing = {card.english: card for card in cards}
        added, skipped, duplicates, filled = 0, 0, 0, 0
        for index, row in enumerate(rows):
            if not row or not any(cell.strip() for cell in row):
                continue
            if (
                index == 0
                and len(row) >= 2
                and row[0].lower().strip() in HEADERS
                and row[1].lower().strip()
                in {
                    "translation",
                    "перевод",
                    "russian",
                    "ru",
                    "translation_ru",
                }
            ):
                continue
            if added + skipped + duplicates + filled >= MAX_ROWS:
                raise ValueError(
                    f"За один раз можно добавить до {MAX_ROWS} строк."
                )
            entry = parse_row(row)
            if not entry:
                skipped += 1
                continue
            card = existing.get(entry.english)
            if card is not None:
                if not card.translation and entry.translation:
                    card.translation = entry.translation
                    filled += 1
                else:
                    duplicates += 1
                continue
            card = Card(user_id=self.user_id, **asdict(entry))
            self.db.add(card)
            existing[entry.english] = card
            added += 1
        if added + duplicates + filled == 0:
            raise ValueError(
                "Не нашлось английских слов. Проверьте первый столбец."
            )
        return {
            "added": added,
            "skipped": skipped,
            "duplicates": duplicates,
            "filled": filled,
        }


def add_starter(db: Session, user_id: int):
    cards = db.scalars(select(Card).where(Card.user_id == user_id))
    existing = {card.english: card for card in cards}
    added = 0
    for entry in STARTER:
        card = existing.get(entry["english"])
        if card is None:
            db.add(Card(user_id=user_id, **entry))
            added += 1
        else:
            if not card.translation:
                card.translation = entry["translation"]
            if not card.example:
                card.example = entry["example"]
                card.example_ru = entry["example_ru"]
    return added
