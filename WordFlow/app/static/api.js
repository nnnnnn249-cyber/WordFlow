const demo = false;
async function api(path, method = "GET", data) {
  const headers = { "X-WordFlow": "1", "X-Offset": String(new Date().getTimezoneOffset()) };
  if (simulation) headers["X-Simulation"] = simulation;
  let body = data;
  if (data && !(data instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(data);
  }
  const response = await fetch("/api/" + path, { method, headers, body });
  if (!response.ok) {
    const message = await response.json().catch(() => ({}));
    const error = new Error(message.detail || "Не удалось выполнить запрос.");
    error.status = response.status;
    throw error;
  }
  return response.json();
}
async function download(name) {
  const headers = simulation ? { "X-Simulation": simulation } : {};
  const result = await fetch("/api/" + name, { headers });
  if (!result.ok) throw new Error("Не удалось скачать файл.");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(await result.blob());
  link.download = name === "history" ? "history.csv" : "words.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
