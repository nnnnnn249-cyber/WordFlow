function startDialog() {
  const hint = state.preview.length
    ? "Сначала посмотри новые слова с переводом. Выбери направление для проверки."
    : "Выбери, что показать на лицевой стороне карточки.";
  popup(
    "Тренировка",
    `<p>${hint}</p>
    ${toggleRow("shuffle", "Перемешивать карточки", "shuffle", shuffle)}
    ${queue().some((c) => c.started) && queue().some((c) => !c.started) ? '<label class="inline only-reviews"><input type="checkbox" id="reviews-only">Только повторения</label>' : ""}
    <div class="stack start-options">
    ${Object.entries(modes)
      .map(
        ([key, title]) =>
          `<button class="light" data-do="start" data-key="${key}">${icon("cards")}${title}</button>`,
      )
      .join("")}</div>`,
  );
}
function shuffled(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
function startSession(mode) {
  const onlyReviews = $("#reviews-only")?.checked;
  const preview = onlyReviews ? [] : [...state.preview];
  const selected = queue().filter((c) => !onlyReviews || c.started);
  const regular = selected.filter((c) => !state.retries.includes(c.id)).map((c) => c.id);
  const ids = shuffle ? shuffled(regular) : regular;
  ids.push(...state.retries);
  session = {
    mode,
    preview: shuffle ? shuffled(preview) : preview,
    previewTotal: preview.length,
    ids,
    total: ids.length,
    start: Date.now(),
    flipped: false,
    mistakes: 0,
    saving: false,
  };
}
async function nextPreview() {
  const s = session;
  if (!s || s.saving || !s.preview.length) return;
  s.saving = true;
  const id = s.preview[0];
  try {
    await api("cards/" + id + "/preview", "POST");
    if (session !== s) return;
    s.preview.shift();
    state.preview = state.preview.filter((key) => key !== id);
    s.start = Date.now();
    showCard();
  } catch (error) {
    if (error.status === 409) {
      await refresh();
      go("home");
    }
    throw error;
  } finally {
    s.saving = false;
  }
}
function replayIds() {
  if (state.queue.length) return [];
  const cards = new Map(
    state.cards.filter((card) => card.started).map((card) => [card.english, card.id]),
  );
  const words = new Set(dayEvents().map((event) => event.english));
  return [...words].filter((word) => cards.has(word)).map((word) => cards.get(word));
}
function replayButton() {
  return replayIds().length
    ? `<button data-do="replay">${icon("repeat", 18)}Повторить тренировку</button>`
    : "";
}
async function replayDay() {
  const day = state.today;
  await refresh();
  const ids = replayIds();
  if (day !== state.today || !ids.length) return go("home");
  session = {
    replay: true,
    mode: dayEvents().at(-1).direction,
    ids: shuffle ? shuffled(ids) : ids,
    total: ids.length,
    preview: [],
    flipped: false,
    start: Date.now(),
  };
  render();
  scrollTo(0, 0);
}
function showSummary() {
  const { total, mistakes } = session;
  const attempts = mistakes ? `Дополнительных попыток: ${mistakes}.` : "Без ошибок!";
  main.innerHTML = `<section class="panel empty final">
    <div class="celebrate">${icon("check", 36)}</div>
    <h1>${session.replay ? "Повторение завершено" : "Тренировка завершена"}</h1>
    <p>${session.replay ? "Статистика и расписание не изменились." : `Вспомнил ${total} из ${total}. ${attempts}`}</p>
    <div class="center">
      ${replayButton()}
      <button data-do="home">На главную</button>
      <button class="light" data-do="stats">Статистика</button>
    </div></section>`;
}
function answerButtons(card, retry) {
  const days = state.intervals[card.stage];
  let next = "Выучено";
  let hint = "1 для «Не помню», 2 для «Помню»";
  if (session.replay) {
    next = "Убрать из очереди";
    hint = "Ответы не влияют на статистику и расписание.";
  } else if (retry) {
    next = "Повторение " + dayLabel(card.due);
  } else if (days) {
    next = days === 1 ? "Завтра" : `Через ${days} ${plural(days, "день", "дня", "дней")}`;
  } else {
    const first = state.intervals[0];
    hint = `Если забудешь слово, новый цикл начнётся через ${first} ${plural(first, "день", "дня", "дней")}.`;
  }
  return `<div class="ratings">
    <button class="forgot" data-do="rate" data-key="forgot" aria-label="Не помню">Не помню<small>В конец очереди</small></button>
    <button class="remember" data-do="rate" data-key="remember" aria-label="Помню">Помню<small>${next}</small></button>
    </div><p class="hint">${hint}</p>`;
}
function cardControls(card, preview) {
  if (preview) {
    const hint =
      session.preview.length === 1
        ? "Дальше начнётся проверка без подсказок."
        : "Прочитай слово и перевод. Пробел открывает следующую карточку.";
    return `<button data-do="next" class="wide">Далее</button><p class="hint">${hint}</p>`;
  }
  if (session.flipped) return answerButtons(card, state.retries.includes(card.id));
  return '<button data-do="flip" class="wide">Показать ответ</button><p class="hint">Вспомни перевод и нажми пробел.</p>';
}
function showCard() {
  const { mode, flipped } = session;
  const preview = session.preview.length > 0;
  const ids = preview ? session.preview : session.ids;
  const total = preview ? session.previewTotal : session.total;
  if (!ids.length) return showSummary();
  const card = byId(ids[0]);
  if (!card) return go("home");
  const heading = preview ? "Знакомство" : modes[mode];
  const count = preview ? `${total - ids.length + 1} из ${total}` : `Осталось ${ids.length}`;
  const englishFirst = preview || mode === "en";
  const title = preview
    ? "Новое слово"
    : state.retries.includes(card.id)
      ? "Ещё раз"
      : card.started
        ? "Повторение"
        : "Проверка";
  const english = `<div class="pronounce"><strong>${esc(card.english)}</strong>${sound(card)}</div><span class="ipa">${esc(card.phonetic)} ${esc(card.part)}</span>`;
  const russian = `<strong>${esc(card.translation)}</strong>`;
  const example = `<div id="example" aria-live="polite">${exampleHTML(card)}</div>`;
  main.innerHTML = `<section class="training">
    <div class="line"><button class="plain" data-do="home" aria-label="Закрыть тренировку">${icon("close")}</button>
    <b>${heading}</b><span>${count}</span></div>
    <progress aria-label="Пройдено слов" max="${total}" value="${total - ids.length + (preview ? 1 : 0)}"></progress>
    <div class="panel card">
      <div class="line"><span class="badge ${card.started ? "due" : "new"}">${session.replay ? "Повтор без записи" : title}</span>${session.replay ? "" : bookmark(card)}</div>
      <div class="face">${englishFirst ? english : russian}
        ${preview || flipped ? `<div class="back">${englishFirst ? russian : english}</div>${example}` : ""}
      </div>
    </div>
    ${cardControls(card, preview)}
    </section>`;
  if (!session.replay && (preview || flipped)) loadExample(card);
}
async function rate(rating) {
  if (
    !session ||
    session.saving ||
    session.preview.length ||
    !session.flipped ||
    !session.ids.length
  )
    return;
  const s = session;
  if (s.replay) {
    const id = s.ids.shift();
    if (rating === "forgot") s.ids.push(id);
    s.flipped = false;
    s.start = Date.now();
    render();
    return;
  }
  s.saving = true;
  const id = s.ids[0];
  try {
    const data = await api("cards/" + id + "/answer", "POST", {
      direction: s.mode,
      rating,
      attempts: byId(id).attempts,
      seconds: Math.min(86400, s.seconds),
    });
    if (!state) return;
    if (session !== s) {
      await refresh();
      render();
      return;
    }
    Object.assign(byId(id), data.card);
    state.events.push(data.event);
    s.ids.shift();
    state.retries = state.retries.filter((key) => key !== id);
    if (!data.event.correct) {
      s.ids.push(id);
      state.retries.push(id);
      s.mistakes++;
    }
    state.queue = state.queue.filter((key) => key !== id);
    if (!data.event.correct) state.queue.push(id);
    s.flipped = false;
    s.start = Date.now();
    render();
    if (!s.ids.length) await refresh();
  } catch (error) {
    if (error.status === 409) {
      await refresh();
      go("home");
    }
    throw error;
  } finally {
    s.saving = false;
  }
}
