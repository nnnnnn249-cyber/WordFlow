let simulation = sessionStorage.getItem("wf-simulation");
let shuffle = localStorage.getItem("wf-shuffle") === "on";
let dark = localStorage.getItem("wf-theme") === "dark";
document.documentElement.classList.toggle("dark", dark);

function toggleRow(action, label, symbol, checked) {
  return `<button type="button" class="option" role="switch" aria-checked="${checked}" data-do="${action}">
    ${icon(symbol)}${label}<span class="switch"></span></button>`;
}

function preferences() {
  return `<section class="panel prefs">
    <h2>Настройки</h2>
    ${toggleRow("shuffle", "Перемешивать карточки", "shuffle", shuffle)}
    ${toggleRow("theme", "Тёмная тема", "moon", dark)}
    <button class="option" data-do="clock">${icon("clock")}${simulation ? "Изменить дату" : "Симуляция времени"}${icon("calendar", 17)}</button>
  </section>`;
}

function schedulePanel() {
  return `<section class="panel timing">
    <div class="line"><h2>${icon("repeat")}Повторения</h2>
      <button class="plain" data-do="intervals" aria-label="Изменить интервалы">${icon("pencil", 18)}</button></div>
    <div class="steps">${state.intervals.map((n) => `<b>${n}</b>`).join("")}</div>
    <p>Интервалы в днях между проверками. Забытые слова вернутся в конце занятия.</p>
    </section>`;
}

function intervalField(value, i) {
  return `<label>Этап ${i + 1}<input type="number" name="days" required min="1" max="365" value="${value}"></label>`;
}
function intervalDialog() {
  popup(
    "Интервалы повторения",
    `
    <p>Сколько дней ждать после каждого ответа? Можно задать до 8 интервалов от 1 до 365 дней.</p>
    <form id="intervals">
      <div id="stages">${state.intervals.map(intervalField).join("")}</div>
      <div class="center">
        <button type="button" class="chip" data-do="less">Убрать этап</button>
        <button type="button" class="chip" data-do="more-days">Добавить этап</button>
      </div>
      <p class="note">Уже назначенные даты сохранятся. Если забыть слово на последней проверке, цикл начнётся заново.</p>
      <button>Сохранить</button>
      <button type="button" class="link" data-do="default-days">Вернуть 1, 3, 7 и 30 дней</button>
    </form>`,
  );
  adjustStages();
}
function adjustStages(action) {
  const box = $("#stages");
  const count = box.children.length;
  if (action === "more-days" && count < 8) {
    const last = Number(box.lastElementChild.querySelector("input").value);
    box.insertAdjacentHTML("beforeend", intervalField(Math.min(365, (last || 1) * 2), count));
  }
  if (action === "less" && count > 1) box.lastElementChild.remove();
  if (action === "default-days") box.innerHTML = [1, 3, 7, 30].map(intervalField).join("");
  $('[data-do="less"]').hidden = box.children.length === 1;
  $('[data-do="more-days"]').hidden = box.children.length === 8;
}

function clockDialog() {
  if (simulation) {
    popup(
      "Изменить дату",
      `
      <form id="jump">
        <label>Дата в симуляции<input type="date" name="day" required min="${state.today}" max="9900-12-31" value="${dayAt(1)}"></label>
        <button>Перейти к дате</button>
        <button type="button" class="light" data-do="reset-clock">Начать заново с сегодняшнего дня</button>
      </form>`,
    );
  } else {
    popup(
      "Симуляция времени",
      `<p>Проверь, как будут возвращаться слова через несколько дней. Начни с сегодняшней даты и передвигай время вперёд.</p>
      <p>В этом режиме используется копия словаря и результатов. При выходе из симуляции изменения в копии исчезнут.</p>
      <button class="wide" data-do="start-clock">Начать симуляцию</button>`,
    );
  }
}
function clockBar() {
  if (!state || !simulation) return "";
  const next = state.cards
    .map((c) => c.due)
    .filter((d) => d > state.today)
    .sort()[0];
  const date = dayLabel(state.today, { day: "numeric", month: "long", year: "numeric" });
  return `<div class="wrap clock-bar">
    <button class="clock-date" data-do="clock">${icon("clock", 18)}Симуляция · ${date}</button>
    ${
      session?.ids.length
        ? ""
        : `<button data-do="tomorrow">+1 день</button>
      ${next ? `<button data-do="jump" data-key="${next}">К повторению · ${dayLabel(next)}</button>` : ""}
      <button data-do="clock">Выбрать дату</button>`
    }
    <button class="exit-clock" data-do="stop-clock">Выйти из симуляции</button>
  </div>`;
}
function setMode(key) {
  simulation = key;
  if (key) sessionStorage.setItem("wf-simulation", key);
  else sessionStorage.removeItem("wf-simulation");
}
async function changeClock(action, date) {
  if (session?.saving) return;
  if (action === "start-clock" || action === "reset-clock") {
    const now = new Date();
    const today = new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const result = await api("simulation", "POST", { today });
    setMode(result.key);
  } else if (action === "stop-clock") {
    await api("simulation", "DELETE");
    setMode(null);
  } else {
    await api("simulation", "PUT", { today: action === "tomorrow" ? dayAt(1) : date });
  }
  location.hash = "home";
  location.reload();
}
