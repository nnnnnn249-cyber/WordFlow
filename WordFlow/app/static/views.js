function streak() {
  const dates = new Set(state.events.map((event) => event.day));
  const start = dates.has(state.today) ? 0 : -1;
  let n = 0;
  while (dates.has(dayAt(start - n))) n++;
  return n;
}
function dailyGoal() {
  const waiting = state.retries.filter((id) => byId(id)?.started === state.today).length;
  const done = dayEvents().filter((e) => e.first).length - waiting;
  const percent = Math.min(100, Math.round((done / state.goal) * 100));
  const weekStart = -((new Date(state.today + "T12:00").getDay() + 6) % 7);
  const dates = new Set(state.events.map((event) => event.day));
  const week = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]
    .map((d, i) => {
      const date = dayAt(weekStart + i);
      return `<div title="${dayLabel(date)}" class="${dates.has(date) ? "done" : ""} ${date === state.today ? "current" : ""}">${d}<span>${dates.has(date) ? icon("check", 16) : ""}</span></div>`;
    })
    .join("");
  return `<section class="panel goal"><div class="line"><h2>Дневная цель</h2><button class="plain" data-do="goal" aria-label="Изменить дневную цель" title="Изменить цель">${icon("pencil", 18)}</button></div>
    <div class="goal-main"><div class="ring" style="--pct:${percent}%"><b>${percent}%</b></div>
    <div><strong>${done} <small>из</small> ${state.goal}</strong><p>новых слов</p></div></div><div class="week">${week}</div></section>`;
}
function sound(card) {
  return `<button class="sound" data-do="listen" data-id="${card.id}" aria-label="Прослушать ${esc(card.english)}">${icon("sound", 19)}</button>`;
}
function bookmark(card) {
  return `<button class="plain star ${card.favorite ? "active" : ""}" data-do="star" data-id="${card.id}" aria-pressed="${card.favorite}" aria-label="${card.favorite ? "Убрать из избранного" : "В избранное"}">${icon("bookmark", 20, card.favorite)}</button>`;
}
function status(card) {
  if (!card.translation) return ["pending", "Без перевода"];
  if (state.retries.includes(card.id)) return ["due", "Ещё раз"];
  if (!card.started) return ["new", "Новое"];
  if (!card.due) return ["learned", "Выучено"];
  if (card.due <= state.today) return ["due", "Повторение"];
  return ["later", dayLabel(card.due, { day: "numeric", month: "short" })];
}
function row(card) {
  const [kind, label] = status(card);
  return `<div class="word-row">${sound(card)}<button class="word-info" data-do="edit" data-id="${card.id}">
    <span><b>${esc(card.english)}</b> <span class="ipa">${esc(card.phonetic)}</span></span>
    <span class="ru">${esc(card.translation || "Добавить перевод")}</span></button>
    <span class="badge ${kind}">${label}</span>${bookmark(card)}</div>`;
}
function pendingNote() {
  const n = state.cards.filter((c) => !c.translation).length;
  if (!n) return "";
  return `<div class="notice">Без перевода · ${n} <button class="link" data-do="pending">${translating ? "Идёт перевод" : "Проверить слова"}</button></div>`;
}
function home() {
  const list = queue(),
    fresh = list.filter((c) => !c.started).length,
    repeats = list.length - fresh;
  const inProgress = dayEvents().length || fresh > state.preview.length;
  const n = streak(),
    any = state.cards.length;
  const waiting = !list.length && state.cards.some((c) => !c.translation);
  const complete = !list.length && any && !waiting;
  const date = dayLabel(state.today, { weekday: "long", day: "numeric", month: "long" });
  const upcoming = state.cards
    .map((c) => c.due)
    .filter((d) => d > state.today)
    .sort()[0];
  const next = waiting
    ? "Для занятий нужен перевод"
    : upcoming
      ? "Ближайшее повторение " + dayLabel(upcoming)
      : "Добавьте слова, чтобы начать занятие";
  const blurb = list.length
    ? `<span><b>${fresh}</b> ${plural(fresh, "новое слово", "новых слова", "новых слов")}</span><i></i><span><b>${repeats}</b> на повторение</span>`
    : next;
  main.innerHTML = `<div class="page-title"><div><h1>Сегодня</h1><span class="date">${date}</span></div>
    <button class="streak" data-do="streak">${flame}${n} ${plural(n, "день", "дня", "дней")} подряд</button></div>
    ${pendingNote()}
    <div class="layout">
      <section class="hero"><div class="hero-text">
        <h2>${waiting ? "Проверка слов" : complete ? "План выполнен" : any ? "Тренировка дня" : "Первое занятие"}</h2>
        <div class="amount">${blurb}</div>
        <button data-do="${list.length ? "train" : waiting ? "pending" : complete ? "goal" : "import"}">${icon(list.length ? "play" : complete ? "pencil" : "plus", 17, !!list.length)}
        ${list.length ? (inProgress ? "Продолжить" : "Начать тренировку") : waiting ? "Открыть словарь" : complete ? "Изменить цель" : "Добавить слова"}</button>
      </div></section>
      ${dailyGoal()}
      <section class="panel collection"><div class="line"><h2>Слова на сегодня <small>${list.length}</small></h2>
      <button class="link" data-do="today-list">Все слова</button></div>
      ${list.slice(0, 6).map(row).join("") || `<div class="empty"><p>${next}</p><div class="center">${replayButton()}<button data-do="import" class="light">Добавить слова</button></div></div>`}</section>
      <div class="side">${schedulePanel()}${preferences()}</div>
    </div>`;
}
function dictionary() {
  const labels = {
    all: "Все",
    today: "Сегодня",
    new: "Новые",
    study: "Изучаю",
    learned: "Выучено",
    favorite: "Избранное",
    pending: "Без перевода",
  };
  main.innerHTML = `<div class="page-title"><div><h1>Словарь</h1><span class="date">${state.cards.length} ${plural(state.cards.length, "слово", "слова", "слов")}</span></div>
    <button class="light" data-do="export">${icon("download", 18)} CSV</button></div>
    ${pendingNote()}<div class="panel collection dictionary"><div class="tools">
    <label class="search">${icon("search")}<input type="search" aria-label="Поиск" placeholder="Найти слово или перевод" value="${esc(query)}"></label>
    <div class="filters">${Object.entries(labels)
      .map(
        ([key, label]) =>
          `<button class="chip ${filter === key ? "selected" : ""}" data-do="filter" data-key="${key}">${label}</button>`,
      )
      .join("")}</div></div>
    <div id="rows"></div></div>`;
  drawRows();
  $("input[type=search]").oninput = (e) => {
    query = e.target.value;
    limit = 30;
    drawRows();
  };
}
function drawRows() {
  const match = (c) =>
    ({
      all: true,
      today: state.queue.includes(c.id),
      favorite: c.favorite,
      study: !!c.due,
      learned: c.started && !c.due,
      new: !c.started && !!c.translation,
      pending: !c.translation,
    })[filter];
  const list = state.cards.filter(
    (c) =>
      match(c) &&
      (c.english + " " + c.translation).toLowerCase().includes(query.trim().toLowerCase()),
  );
  $("#rows").innerHTML =
    (filter === "pending" && list.length
      ? `<button class="light" data-do="retry" ${translating ? "disabled" : ""}>${translating ? "Переводим..." : "Повторить перевод"}</button>`
      : "") +
    (list.slice(0, limit).map(row).join("") ||
      '<p class="empty">Слов по этому запросу нет.</p>') +
    (list.length > limit
      ? '<button class="link more" data-do="more">Показать ещё</button>'
      : "");
}
function stats() {
  const events = state.events;
  const accuracy = (arr) =>
    arr.length
      ? Math.round((arr.filter((e) => e.correct).length / arr.length) * 100) + "%"
      : "Нет данных";
  const metrics = {
    Ответов: events.length,
    Точность: accuracy(events),
    "Выучено слов": state.cards.filter((c) => c.started && !c.due).length,
    "Среднее время": events.length
      ? (events.reduce((a, e) => a + e.seconds, 0) / events.length).toFixed(1) + " с"
      : "Нет данных",
  };
  const days = Array.from({ length: 7 }, (_, i) => dayAt(i - 6));
  const values = days.map((day) => events.filter((e) => e.day === day).length);
  const future = state.cards.filter((c) => c.due).sort((a, b) => a.due.localeCompare(b.due));
  const dates = [...new Set(future.map((c) => c.due))];
  main.innerHTML = `<div class="page-title"><h1>Статистика</h1><button class="light" data-do="history">${icon("download", 18)} Журнал CSV</button></div>
  <section class="metrics">${Object.entries(metrics)
    .map(([k, v]) => `<div class="panel"><p>${k}</p><strong>${v}</strong></div>`)
    .join("")}</section>
  <div class="layout"><section class="panel"><h2>Ответы за 7 дней</h2>
  <div class="chart">${days.map((d, i) => `<div><b>${values[i]}</b><span style="height:${Math.max(2, (values[i] * 142) / Math.max(...values, 1))}px"></span>${dayLabel(d, { weekday: "short" })}</div>`).join("")}</div></section>
  <section class="panel"><h2>Точность по режимам</h2>${Object.entries(modes)
    .map(
      ([k, v]) =>
        `<div class="metric line">${v}<b>${accuracy(events.filter((e) => e.direction === k))}</b></div>`,
    )
    .join("")}</section>
  <section class="panel"><h2>Последние ответы</h2>${
    events
      .slice(-8)
      .reverse()
      .map(
        (e) =>
          `<div class="metric line"><b>${esc(e.english)}</b><span>${ratings[e.rating]} · ${dayLabel(e.day)}</span></div>`,
      )
      .join("") || "<p>Здесь появятся результаты тренировок.</p>"
  }</section>
  <section class="panel"><h2>План повторений</h2>${
    dates
      .slice(0, 8)
      .map(
        (d) =>
          `<div class="metric line">${dayLabel(d)}<b>${future.filter((c) => c.due === d).length}</b></div>`,
      )
      .join("") || "<p>Начните тренировку, чтобы назначить первое повторение.</p>"
  }</section></div>`;
}
