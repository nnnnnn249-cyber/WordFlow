from datetime import date, timedelta

from .models import Card


class Schedule:
    def __init__(
        self, today: date, goal: int, started: int, intervals: list[int]
    ):
        self.intervals = intervals
        self.today = today
        self.places = max(0, goal - started)

    def queue(self, cards: list[Card], retries: list[int]) -> list[Card]:
        ready = [card for card in cards if card.translation]
        due = [card for card in ready if card.due and card.due <= self.today]
        due.sort(key=lambda card: (card.due, card.id))
        new = [card for card in ready if not card.started]
        pending = {
            card.id: card
            for card in ready
            if card.due and card.due > self.today
        }
        tail = [pending[key] for key in retries if key in pending]
        return due + new[: self.places] + tail

    def next_date(self, card: Card, rating: str) -> date | None:
        if card.stage >= len(self.intervals):
            if rating == "remember":
                return None
            card.stage = 0

        delay = self.intervals[card.stage]
        card.stage += 1
        return self.today + timedelta(days=delay)

    def record(self, card: Card, rating: str, retry: bool = False):
        if not card.translation:
            raise ValueError("У слова пока нет перевода.")
        if card.started is None:
            if self.places == 0:
                raise ValueError("Лимит новых слов на сегодня исчерпан.")
            card.started = self.today
        elif not card.due or (card.due > self.today and not retry):
            raise ValueError("Карточка уже пройдена.")

        if not retry:
            card.due = self.next_date(card, rating)
        card.attempts += 1
