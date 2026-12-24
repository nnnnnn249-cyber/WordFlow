const $ = (selector) => document.querySelector(selector);
const main = $("#main");
const modal = $("dialog");
const tabs = {
  home: ["home", "Сегодня"],
  words: ["book", "Словарь"],
  stats: ["chart", "Статистика"],
};
const modes = { en: "Английский → Русский", ru: "Русский → Английский" };
const ratings = {
  remember: "Помню",
  forgot: "Не помню",
  hard: "Сложно",
  good: "Хорошо",
  easy: "Легко",
};
let state,
  page,
  session,
  audio,
  toastTimer,
  translating = false;
let filter = "all",
  query = "",
  limit = 30;
const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
const byId = (id) => state.cards.find((c) => c.id === Number(id));
const queue = () => state.queue.map(byId).filter(Boolean);
const dayEvents = () => state.events.filter((e) => e.day === state.today);
const dayLabel = (iso, opts = { day: "numeric", month: "long" }) =>
  new Date(iso + "T12:00").toLocaleDateString("ru-RU", opts);
const plural = (n, one, two, many) =>
  n % 100 >= 11 && n % 100 <= 14
    ? many
    : n % 10 === 1
      ? one
      : [2, 3, 4].includes(n % 10)
        ? two
        : many;
function dayAt(offset) {
  const d = new Date(state.today + "T12:00Z");
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}
function toast(text) {
  $("#toast").textContent = text;
  $("#toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("#toast").hidden = true), 4300);
}
function popup(title, body) {
  modal.innerHTML = `<div class="line"><h2 id="modal-heading">${title}</h2><button class="plain" data-do="close" aria-label="Закрыть">${icon("close")}</button></div>${body}`;
  if (!modal.open) modal.showModal();
}
function handleError(error) {
  if (simulation && (error.status === 410 || error.status === 401)) {
    setMode(null);
    location.reload();
    return;
  }
  if (error.status === 401 && !(modal.open && $("#auth"))) {
    session = null;
    state = null;
    render();
  }
  if (modal.open) {
    if (!$(".error"))
      modal.insertAdjacentHTML("beforeend", '<p role="alert" class="error"></p>');
    $(".error").textContent = error.message;
  } else toast(error.message);
}
async function refresh() {
  state = await api("state");
}
async function boot() {
  try {
    try {
      await refresh();
    } catch (error) {
      if (error.status !== 401 || simulation) throw error;
      if (demo) {
        await api("guest", "POST");
        await refresh();
      }
    }
    render();
    if (state) fillTranslations();
  } catch (error) {
    main.innerHTML =
      '<div class="panel empty"><h2>Не удалось открыть WordFlow</h2><p>Проверьте соединение и обновите страницу.</p><button data-do="reload">Обновить</button></div>';
    handleError(error);
  }
}
function go(name) {
  session = null;
  if (modal.open) modal.close();
  if (location.hash === "#" + name) render();
  else location.hash = name;
  scrollTo(0, 0);
}
window.addEventListener("hashchange", () => {
  session = null;
  render();
});
function render() {
  page = Object.hasOwn(tabs, location.hash.slice(1)) ? location.hash.slice(1) : "home";
  $("#clock").innerHTML = clockBar();
  document.title = tabs[page][1] + " | WordFlow";
  $("nav").innerHTML = !state
    ? ""
    : Object.entries(tabs)
        .map(
          ([key, [symbol, label]]) =>
            `<a href="#${key}" ${key === page ? 'aria-current="page"' : ""}>${icon(symbol, 19)}${label}</a>`,
        )
        .join("");
  $(".actions").innerHTML = !state
    ? ""
    : `<button data-do="import" class="add">${icon("plus", 19)}Добавить слова</button>
    <button class="profile" data-do="account" aria-label="Профиль"><span>${state.name ? esc(state.name[0].toUpperCase()) : icon("person", 21)}</span>${icon("down", 15)}</button>`;
  if (!state) {
    main.innerHTML = `<section class="welcome"><div class="cover"></div><div class="welcome-content">
      <h1>Английский в своём темпе</h1>
      <p>Загрузи список слов и выбери, сколько учить за день. WordFlow подскажет, когда их повторить.</p>
      <div class="center"><button data-do="register">Регистрация</button><button class="light" data-do="login">Войти</button></div>
      <button class="link" data-do="guest">Попробовать без регистрации</button>
    </div></section>`;
    return;
  }
  if (session) return showCard();
  if (page === "words") dictionary();
  else if (page === "stats") stats();
  else home();
}
async function fillTranslations() {
  if (translating || !state) return;
  const missing = state.cards.filter((c) => !c.translation);
  if (!missing.length) return;
  const owner = state.name;
  translating = true;
  let failed = 0;
  try {
    let received = 0;
    for (const card of missing) {
      if (!state || state.name !== owner || failed >= 3) break;
      try {
        const updated = await api("cards/" + card.id + "/translate", "POST");
        if (byId(card.id)) Object.assign(byId(card.id), updated);
        received++;
        if (received === 1 || received % 10 === 0) {
          if (!session && !modal.open && state.name === owner) {
            await refresh();
            render();
          }
        }
        failed = 0;
      } catch {
        failed++;
      }
    }
    if (!state || state.name !== owner) return;
    await refresh();
    if (!session) {
      if (state.cards.some((c) => !c.translation))
        toast("Часть слов без перевода. Их можно исправить в словаре.");
    }
  } catch (error) {
    handleError(error);
  } finally {
    translating = false;
    if (state && !session) render();
  }
}
let playback = 0;
async function listen(id) {
  const requestId = ++playback;
  const word = byId(id).english;
  const voice = window.speechSynthesis;
  voice?.cancel();
  if (audio) audio.pause();

  async function recording() {
    try {
      const { url } = await api("cards/" + id + "/audio");
      if (requestId !== playback) return;
      if (!url) throw new Error();
      audio = new Audio(url);
      await audio.play();
    } catch {
      if (requestId !== playback) return;
      if (!demo) {
        try {
          audio = new Audio("/api/cards/" + id + "/speech");
          await audio.play();
          return;
        } catch {
          audio = null;
        }
      }
      toast("Озвучка недоступна. Проверь подключение и английский голос браузера.");
    }
  }

  if (!voice) return recording();
  const speech = new SpeechSynthesisUtterance(word);
  const voices = voice.getVoices();
  speech.voice =
    voices.find((v) => v.lang === "en-US") ||
    voices.find((v) => v.lang.startsWith("en")) ||
    null;
  speech.lang = speech.voice?.lang || "en-US";
  speech.rate = 0.86;
  speech.onerror = (event) => {
    if (!["interrupted", "canceled"].includes(event.error) && requestId === playback)
      recording();
  };
  voice.speak(speech);
}
async function action(button) {
  const { do: cmd, id, key } = button.dataset;
  switch (cmd) {
    case "theme":
      dark = !dark;
      localStorage.setItem("wf-theme", dark ? "dark" : "light");
      document.documentElement.classList.toggle("dark", dark);
      document
        .querySelectorAll('[data-do="theme"]')
        .forEach((el) => el.setAttribute("aria-checked", String(dark)));
      break;
    case "shuffle":
      shuffle = !shuffle;
      localStorage.setItem("wf-shuffle", shuffle ? "on" : "off");
      document
        .querySelectorAll('[data-do="shuffle"]')
        .forEach((el) => el.setAttribute("aria-checked", String(shuffle)));
      break;
    case "intervals":
      intervalDialog();
      break;
    case "more-days":
    case "less":
    case "default-days":
      adjustStages(cmd);
      break;
    case "clock":
      clockDialog();
      break;
    case "start-clock":
    case "stop-clock":
    case "reset-clock":
    case "tomorrow":
    case "jump":
      await changeClock(cmd, key);
      break;
    case "example":
      await suggestExample(id);
      break;
    case "reload":
      location.reload();
      break;
    case "close":
      modal.close();
      break;
    case "account":
      account();
      break;
    case "register":
      auth(true);
      break;
    case "login":
      auth(false);
      break;
    case "guest":
      await api("guest", "POST");
      await refresh();
      go("home");
      break;
    case "logout":
      await api("logout", "POST");
      state = null;
      go("home");
      break;
    case "streak":
      popup(
        "Дни подряд",
        "<p>Серия растёт, если отвечать хотя бы на одну карточку в день. Дни занятий отмечаются галочкой рядом с дневной целью.</p>",
      );
      break;
    case "starter": {
      const result = await api("starter", "POST");
      session = null;
      await refresh();
      modal.close();
      render();
      toast(result.added ? "Добавлено слов · " + result.added : "Набор уже есть в словаре.");
      break;
    }
    case "import":
      importDialog();
      break;
    case "goal":
      goalDialog();
      break;
    case "preset":
      $("input[name=goal]").value = key;
      break;
    case "home":
    case "stats":
      go(cmd);
      break;
    case "today-list":
    case "pending":
      filter = cmd === "pending" ? "pending" : state.queue.length ? "today" : "all";
      query = "";
      limit = 30;
      go("words");
      break;
    case "filter":
      filter = key;
      limit = 30;
      dictionary();
      break;
    case "more":
      limit += 30;
      drawRows();
      break;
    case "export":
    case "history":
      await download(cmd);
      break;
    case "retry":
      fillTranslations();
      break;
    case "star": {
      const card = byId(id);
      Object.assign(card, await api("cards/" + id, "PATCH", { favorite: !card.favorite }));
      render();
      break;
    }
    case "listen":
      await listen(id);
      break;
    case "edit":
      editDialog(byId(id));
      break;
    case "delete":
      popup(
        "Удалить слово?",
        `<p>«${esc(byId(id).english)}» исчезнет из словаря. Ответы останутся в статистике.</p><div class="center"><button class="light" data-do="close">Отмена</button><button data-do="remove" data-id="${id}">Удалить</button></div>`,
      );
      break;
    case "remove":
      await api("cards/" + id, "DELETE");
      await refresh();
      modal.close();
      render();
      break;
    case "train":
      startDialog();
      break;
    case "replay":
      await replayDay();
      break;
    case "start":
      modal.close();
      startSession(key);
      render();
      scrollTo(0, 0);
      break;
    case "next":
      await nextPreview();
      break;
    case "flip":
      session.seconds = Math.round((Date.now() - session.start) / 100) / 10;
      session.flipped = true;
      showCard();
      break;
    case "rate":
      await rate(key);
      break;
  }
}
document.addEventListener("click", async (e) => {
  if (e.target.closest("nav a, .brand")) {
    if (session) {
      session = null;
      render();
    }
    if (e.target.closest('a[href="#words"]')) {
      filter = "all";
      query = "";
      limit = 30;
      if (page === "words") dictionary();
    }
  }
  const button = e.target.closest("[data-do]");
  if (!button || button.disabled) return;
  e.preventDefault();
  button.disabled = true;
  try {
    await action(button);
  } catch (error) {
    handleError(error);
  } finally {
    button.disabled = false;
  }
});
document.addEventListener("keydown", (event) => {
  if (modal.open || !session || event.repeat) return;
  if (event.key === "Escape") go("home");
  if (event.code === "Space" && !session.flipped) {
    event.preventDefault();
    $('[data-do="next"], [data-do="flip"]')?.click();
  }
  if (session.flipped && /^[12]$/.test(event.key))
    document.querySelectorAll(".ratings button")[Number(event.key) - 1]?.click();
});
document.addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target,
    data = new FormData(form),
    button = e.submitter;
  button.disabled = true;
  try {
    if (form.id === "edit" && !data.get("translation").trim())
      throw new Error("Введите перевод.");
    if (form.id === "auth") {
      await api(form.dataset.key, "POST", {
        name: data.get("name").trim(),
        password: data.get("password"),
        starter: data.has("starter"),
      });
      filter = "all";
      query = "";
    } else if (form.id === "jump") {
      await changeClock("jump", data.get("day"));
      return;
    } else if (form.id === "intervals") {
      await api("intervals", "PUT", { intervals: data.getAll("days").map(Number) });
    } else if (form.id === "plan") {
      await api("goal", "PUT", { goal: Number(data.get("goal")) });
    } else if (form.id === "edit") {
      await api("cards/" + form.dataset.id, "PATCH", {
        translation: data.get("translation").trim(),
        example: data.get("example").trim(),
        example_ru: data.get("example").trim() ? data.get("example_ru").trim() : "",
      });
    } else if (form.id === "import") {
      if (!data.get("file").name) data.delete("file");
      if (data.has("file") && data.get("file").size > 3145728)
        throw new Error("Максимальный размер файла 3 МБ.");
      if (data.has("file") && data.get("words").trim())
        throw new Error("Выбери один способ добавления слов.");
      const r = await api("import", "POST", data);
      toast(
        `Добавлено ${r.added} · Повторов ${r.duplicates} · Пропущено ${r.skipped}` +
          (r.filled ? " · Переводов " + r.filled : ""),
      );
      filter = "all";
      query = "";
    }
    session = null;
    await refresh();
    modal.close();
    render();
    if (form.id === "import" || form.id === "auth") fillTranslations();
  } catch (error) {
    handleError(error);
  } finally {
    button.disabled = false;
  }
});
setInterval(async () => {
  if (!state || simulation || session || modal.open || document.hidden) return;
  const now = new Date();
  const day = new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  if (day !== state.today) {
    try {
      await refresh();
      render();
    } catch (error) {
      handleError(error);
    }
  }
}, 60000);
document.addEventListener("visibilitychange", async () => {
  if (!document.hidden && state && !modal.open && !session) {
    try {
      await refresh();
      render();
    } catch (error) {
      handleError(error);
    }
  }
});
boot();
