import json
import re
import shutil
import subprocess
from functools import lru_cache
from html import unescape
from urllib.parse import quote, urlparse

import requests

from .database import STATIC

EXAMPLES = json.loads((STATIC / "examples.json").read_text(encoding="utf-8"))


class Dictionary:
    translation_url = "https://api.mymemory.translated.net/get"
    audio_url = "https://api.dictionaryapi.dev/api/v2/entries/en/"

    @staticmethod
    def read(url: str, **params):
        response = requests.get(url, params=params, timeout=(3, 5))
        response.raise_for_status()
        return response.json()

    @classmethod
    @lru_cache(maxsize=2048)
    def translate(cls, word: str) -> str:
        data = cls.read(cls.translation_url, q=word, langpair="en|ru")
        if (
            data.get("quotaFinished")
            or str(data.get("responseStatus")) != "200"
        ):
            raise ValueError("Перевод недоступен.")
        result = unescape(data["responseData"]["translatedText"]).strip()
        if not re.search("[а-яё]", result, re.I) or len(result) > 500:
            raise ValueError("Перевод не найден.")
        return result

    @classmethod
    @lru_cache(maxsize=2048)
    def example(cls, word: str) -> tuple[str, str]:
        if word in EXAMPLES:
            english, russian = EXAMPLES[word]
            return english, russian
        term = word.removeprefix("to ")
        entries = cls.read(cls.audio_url + quote(term, safe=""))
        pattern = re.compile(r"\b" + re.escape(term) + r"\b", re.I)
        for entry in entries:
            for meaning in entry.get("meanings", []):
                for item in meaning.get("definitions", []):
                    example = (item.get("example") or "").strip()
                    if len(example) <= 300 and pattern.search(example):
                        try:
                            return example, cls.translate(example)
                        except SERVICE_ERRORS:
                            return example, ""
        raise ValueError("Нет примера.")

    @classmethod
    @lru_cache(maxsize=2048)
    def audio(cls, word: str) -> str:
        data = cls.read(cls.audio_url + quote(word, safe=""))
        records = [
            item for entry in data for item in entry.get("phonetics", [])
        ]
        for item in sorted(
            records, key=lambda p: "-us." not in p.get("audio", "")
        ):
            url = item.get("audio", "")
            if url.startswith("//"):
                url = "https:" + url
            parsed = urlparse(url)
            if parsed.scheme == "https" and parsed.hostname in {
                "api.dictionaryapi.dev",
                "ssl.gstatic.com",
                "upload.wikimedia.org",
            }:
                return url
        return ""


SERVICE_ERRORS = (
    requests.RequestException,
    ValueError,
    KeyError,
    TypeError,
    AttributeError,
)


def local_speech(word: str) -> bytes:
    engine = shutil.which("espeak-ng") or shutil.which("espeak")
    if not engine:
        return b""
    try:
        result = subprocess.run(
            [engine, "--stdout", "-v", "en-us", "-s", "145", "--stdin"],
            input=word.encode(),
            capture_output=True,
            timeout=4,
            check=True,
        )
    except (OSError, subprocess.SubprocessError):
        return b""
    return result.stdout
