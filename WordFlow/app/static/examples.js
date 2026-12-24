const pendingExamples = new Map();
const triedExamples = new Set();

function exampleHTML(card) {
  if (!card.example) return "";
  return `<div class="quote"><p lang="en">${esc(card.example)}</p>
     ${card.example_ru ? `<p>${esc(card.example_ru)}</p>` : ""}</div>`;
}
async function findExample(id) {
  if (!pendingExamples.has(id)) {
    const task = api("cards/" + id + "/example", "POST");
    pendingExamples.set(id, task);
  }
  try {
    const result = await pendingExamples.get(id);
    const card = state && byId(id);
    if (card && !card.example) {
      card.example = result.example;
      card.example_ru = result.example_ru;
    }
    return result;
  } finally {
    pendingExamples.delete(id);
  }
}
async function loadExample(card) {
  const area = $("#example");
  if (!area || card.example) return;
  if (triedExamples.has(card.id) && !pendingExamples.has(card.id)) {
    area.textContent = "Свой пример можно добавить в словаре.";
    return;
  }
  triedExamples.add(card.id);
  area.textContent = "Ищем пример…";
  try {
    const result = await findExample(card.id);
    area.innerHTML = exampleHTML(result);
  } catch {
    area.textContent = "Свой пример можно добавить в словаре.";
  }
}
async function suggestExample(id) {
  const form = $("#edit");
  const note = $("#example-note");
  note.textContent = "Ищем пример…";
  try {
    const result = await findExample(Number(id));
    if (!form.elements.example.value.trim()) {
      form.elements.example.value = result.example;
      form.elements.example_ru.value = result.example_ru;
    }
    note.textContent = "";
  } catch {
    note.textContent = "Не удалось найти пример. Можно вписать свой.";
  }
}
