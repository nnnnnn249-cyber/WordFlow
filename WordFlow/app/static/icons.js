const paths = {
  home: "M3 9l9-7 9 7v11a1 1 0 0 1-1 1h-5v-8H9v8H4a1 1 0 0 1-1-1z",
  book: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
  chart: "M4 20V10h3v10zM10.5 20V4h3v16zM17 20v-7h3v7z",
  plus: "M5 12h14M12 5v14",
  close: "M5 5l14 14M5 19L19 5",
  person: "M4 21a8 7 0 0 1 16 0M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  down: "M6 9l6 6 6-6",
  right: "M9 6l6 6-6 6",
  play: "M6 4.5q0-2 2-1l12 7.5q1.5 1 0 2L8 20.5q-2 1-2-1z",
  sound: "M3 9h4l5-4v14l-5-4H3zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9.3 9.3 0 0 1 0 13",
  bookmark: "M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-5-7 5z",
  pencil: "M4 16L16 4q2-2 4 0t0 4L8 20l-5 1zM14 6l4 4",
  check: "M4 12l5 5L20 6",
  upload: "M4 15v4q0 2 2 2h12q2 0 2-2v-4M12 3v12M6 9l6-6 6 6",
  repeat: "M20 6v5h-5M4 18v-5h5M4 9a8 8 0 0 1 15-1l1 3M4 13l1 3a8 8 0 0 0 15-1",
  shuffle: "M3 5h3c6 0 6 14 12 14h3m-3-3 3 3-3 3M3 19h3q2 0 4-4M14 9q2-4 4-4h3m-3-3 3 3-3 3",
  moon: "M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z",
  search: "M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5",
  file: "M6 2h8l5 5v15H5V2zM13 2v6h6M9 12h6m-6 4h4",
  cards: "M9 6h11a1 1 0 0 1 1 1v13H9zM5 17L2 5l12-3M12 11h6m-6 4h4",
  keyboard:
    "M2 5h20v14H2zM6 9h.2M10 9h.2M14 9h.2M18 9h.2M6 12h.2M10 12h.2M14 12h.2M18 12h.2M8 15h8",
  trash: "M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15M10 10v7m4-7v7",
  calendar: "M4 5h16v16H4zM8 3v4m8-4v4M4 10h16",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2",
  download: "M3 16v5h18v-5M12 3v12M7 10l5 5 5-5",
};
function icon(name, size = 20, filled = false) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${filled ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
}
const flame =
  '<svg aria-hidden="true" width="21" height="23" viewBox="0 0 24 26"><path fill="#fa863e" d="M13 1c1 6-6 8-5 13-2-1-3-3-3-5C-3 20 7 26 12 25 23 25 26 12 13 1"/><path fill="#ffc354" d="M13 12c0 4-6 5-5 9 1 5 9 5 9-1 0-3-2-5-4-8"/></svg>';
