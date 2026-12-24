function account() {
  const title = simulation
    ? "Симуляция времени"
    : state.name
      ? esc(state.name)
      : demo
        ? "Демоверсия"
        : "Гостевой профиль";
  const tip = simulation
    ? "Ты работаешь с копией словаря. При выходе ты вернёшься к исходным данным."
    : demo
      ? "Данные демоверсии хранятся в этом браузере. Регистрация и вход доступны в проекте на FastAPI."
      : state.name
        ? "Настройки тренировок и профиля"
        : "Зарегистрируйся, чтобы сохранить свой словарь и прогресс при смене устройства.";
  popup(
    title,
    `<p>${tip}</p><div class="stack">
    <button class="light" data-do="goal">Дневная цель · ${state.goal}</button>
    <button class="light" data-do="intervals">Интервалы повторения</button>
    <button class="light" data-do="clock">${simulation ? "Изменить дату" : "Симуляция времени"}</button>
    ${toggleRow("theme", "Тёмная тема", "moon", dark)}
    ${simulation ? '<button data-do="stop-clock">Выйти из симуляции</button>' : demo ? "" : state.name ? '<button data-do="logout">Выйти</button>' : '<button data-do="register">Регистрация</button><button class="light" data-do="login">Войти в другой профиль</button>'}</div>`,
  );
}
function auth(register) {
  const action = register ? "register" : "login";
  const label = register ? "Создать профиль" : "Войти";
  popup(
    register ? "Регистрация" : "Вход",
    `<form id="auth" data-key="${action}">
    <label>Логин<input name="name" required minlength="3" maxlength="30" autocomplete="username" placeholder="От 3 символов" autofocus></label>
    <label>Пароль<input type="password" name="password" required minlength="8" maxlength="128" autocomplete="${register ? "new" : "current"}-password" placeholder="От 8 символов"></label>
    ${
      register
        ? `<label class="inline starter">
        <input name="starter" type="checkbox">
        <span>Добавить тестовый набор<small>70 английских слов с переводом и примерами</small></span>
      </label>`
        : ""
    }
    ${state ? (register ? "<p class='note'>Гостевые слова и результаты сохранятся. Слова из набора не будут дублироваться.</p>" : "<p>Для сохранения прогресса гостя сначала зарегистрируй этот профиль.</p>") : ""}
    <button>${label}</button></form>
    <button class="link wide" data-do="${register ? "login" : "register"}">${register ? "Уже есть профиль" : "Регистрация"}</button>`,
  );
}
function goalDialog() {
  popup(
    "Дневная цель",
    `<p>Выбери от 1 до 300 новых слов в день. Повторения в лимит не входят.</p>
    <form id="plan"><label>Новых слов в день<input type="number" name="goal" value="${state.goal}" min="1" max="300" required></label>
    <div class="center">${[5, 10, 20, 50, 100, 300].map((n) => `<button class="chip" type="button" data-do="preset" data-key="${n}">${n}</button>`).join("")}</div>
    <button>Сохранить</button></form>`,
  );
}
function importDialog() {
  popup(
    "Добавить слова",
    `<form id="import">
    <label class="upload">${icon("upload", 28)}<b id="filename">Выбрать или перетащить файл</b>
      <span>TXT, CSV, TSV${demo ? "" : ", XLSX"} · до 3 МБ</span><input type="file" name="file" accept=".txt,.csv,.tsv${demo ? "" : ",.xlsx"}"></label>
    <label>Или вставить список<textarea name="words" rows="4" placeholder="rain&#10;cloud&#10;look up - искать"></textarea></label>
    <details><summary>Как добавить слова из WordsFromText?</summary><p>Открой список на <a href="https://wordsfromtext.com/export/" target="_blank" rel="noopener">WordsFromText</a>. Выбери «Экспорт слов», затем Memrise. Загрузи полученный TXT без изменений.</p></details>
    <p class="note">Слова без перевода отправляются в MyMemory. Готовые переводы сохраняются. Повторы пропускаются.</p><button>Добавить в словарь</button></form>
    <button class="link wide" data-do="starter">${icon("book", 18)}Добавить тестовый набор из 70 слов</button>`,
  );
  const field = $("input[type=file]");
  field.onchange = () => {
    $("#filename").textContent = field.files[0]?.name || "Выбрать или перетащить файл";
  };
}
function editDialog(card) {
  const next = state.retries.includes(card.id)
    ? "Ещё раз в этой тренировке"
    : card.due
      ? "Повторение " + dayLabel(card.due)
      : card.started
        ? "Выучено"
        : "Новое слово";
  popup(
    esc(card.english),
    `<div class="line"><span class="ipa">${esc([card.phonetic, card.part, card.level].filter(Boolean).join(" · "))}</span>${sound(card)}</div>
    <form id="edit" data-id="${card.id}"><label>Перевод<input name="translation" required maxlength="500" value="${esc(card.translation)}"></label>
    <label>Пример употребления<textarea name="example" maxlength="700" rows="2" placeholder="Предложение на английском">${esc(card.example)}</textarea></label>
    <label>Перевод примера<textarea name="example_ru" maxlength="700" rows="2" placeholder="Предложение на русском">${esc(card.example_ru)}</textarea></label>
    ${card.example ? "" : `<div><button class="link" type="button" data-do="example" data-id="${card.id}">Найти пример</button><p class="note" id="example-note" aria-live="polite"></p></div>`}
    <span class="note">${next} · Ответов ${card.attempts}</span><button>Сохранить</button></form>
    <button class="link danger wide" data-do="delete" data-id="${card.id}">${icon("trash", 17)} Удалить слово</button>`,
  );
}
