/* Kamedles — Connections tab: sort 16 tiles into four groups of four. */
(() => {
"use strict";

/* ---------- puzzle generator (also run by tools/build-connections.mjs) ---------- */
const norm = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
function cyrb53(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) { const ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507); h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507); h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}
function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function shuffle(arr, rng) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const seedFor = (slug, day) => cyrb53(`conn|${slug}|${day}`) >>> 0;

// A board is 4 groups and 4 members of each. Like the NYT game, a tile may fit two of the groups (a red
// herring), but only one way of sorting all sixteen works. `hidden` counts the groups that aren't on the
// board but could be made from its tiles (four Firebenders spread over other groups). Boards avoid those where
// the bank allows it, and submit() doesn't charge a mistake for finding one. Level 4 wordplay doesn't count.
// Groups in each other's `no` (two slices of one list, like main and recurring cast) never share a board.
const prepared = new WeakMap();
function prepare(set) {
  if (prepared.has(set)) return prepared.get(set);
  const homes = new Map(); // name -> the groups it's in
  set.groups.forEach((g, i) => { for (const m of g.members) { const k = norm(m); if (!homes.has(k)) homes.set(k, []); homes.get(k).push(i); } });
  const p = { homesOf: m => homes.get(norm(m)) || [], apart: (i, j) => i !== j && !(set.groups[i].no || []).includes(j) };
  prepared.set(set, p);
  return p;
}
// How many ways can these tiles be split over the four groups, four each? (stops counting at 2)
function solutions(fits) {
  const room = [4, 4, 4, 4];
  const walk = k => { if (k === fits.length) return 1; let n = 0; for (const g of fits[k]) if (room[g]) { room[g]--; n += walk(k + 1); room[g]++; if (n > 1) break; } return n; };
  return walk(0);
}
// Deals four given groups: always the same board for the same seed, or null when that deal breaks a rule.
function deal(set, ids, seed) {
  const { homesOf } = prepare(set), rng = mulberry32(seed), used = new Set(), picks = [[], [], [], []];
  const fitsOf = m => homesOf(m).filter(i => ids.includes(i)).map(i => ids.indexOf(i));
  const take = (k, m) => { used.add(norm(m)); picks[k].push(m); };
  const members = ids.map(i => shuffle(set.groups[i].members, rng).map(m => ({ m, two: fitsOf(m).length > 1 })));
  let want = Math.floor(rng() * 5); // red herrings to aim for, two per group at most
  for (const k of shuffle([0, 1, 2, 3], rng)) for (const x of members[k]) if (want && x.two && picks[k].length < 2 && !used.has(norm(x.m))) { take(k, x.m); want--; }
  for (let k = 0; k < 4; k++) { for (const two of [false, true]) for (const x of members[k]) if (x.two === two && picks[k].length < 4 && !used.has(norm(x.m))) take(k, x.m); if (picks[k].length < 4) return null; }
  const tiles = picks.flat(), fits = tiles.map(fitsOf), herrings = fits.filter(f => f.length > 1).length;
  if (herrings > 4 || solutions(fits.slice().sort((a, b) => a.length - b.length)) !== 1) return null;
  const others = {}; // groups not on the board -> which row each of their tiles sits in
  tiles.forEach((m, t) => { for (const i of homesOf(m)) if (!ids.includes(i)) (others[i] || (others[i] = [])).push(t >> 2); });
  const hidden = Object.entries(others).filter(([i, t]) => set.groups[i].level < 4 && (t.length > 4 || (t.length === 4 && t.some(k => k !== t[0])))).length;
  if (hidden > 2) return null;
  // Colours follow difficulty within the board (yellow to purple), never repeating.
  const groups = ids.map((i, k) => ({ title: set.groups[i].title, level: set.groups[i].level, members: picks[k] }))
    .sort((a, b) => a.level - b.level || rng() - 0.5).map((g, i) => ({ ...g, color: i + 1 }));
  return { groups, tiles: shuffle(tiles, rng), hidden, herrings, decoys: Object.values(others).filter(t => t.length === 3 && new Set(t).size > 1).length };
}
// Four random groups that may share a board, one per difficulty level where possible.
function drawGroups(set, rng, weight = () => 1, spread = rng() < 0.7) {
  const { apart } = prepare(set), ids = [];
  const pick = level => {
    const open = set.groups.map((g, i) => i).filter(i => (!level || set.groups[i].level === level) && ids.every(o => apart(i, o)));
    let r = rng() * open.reduce((n, i) => n + weight(i), 0);
    for (const i of open) if ((r -= weight(i)) <= 0) { ids.push(i); return true; }
    return false;
  };
  if (spread) for (const level of shuffle([1, 2, 3, 4], rng)) pick(level);
  while (ids.length < 4 && pick());
  return ids.length === 4 ? ids : null;
}
const worth = b => [0, 3, 4.5, 5, 3.5][b.herrings] + new Set(b.groups.map(g => g.level)).size * 1.2 + Math.min(b.decoys, 2) * 0.6 - b.hidden * 4; // how good a board is
// Unlimited: the best of a handful of random boards.
function makePuzzle(set, seed) {
  const rng = mulberry32(seed);
  let best = null;
  for (let tries = 0, found = 0; tries < 1500 && found < 6; tries++) {
    const ids = drawGroups(set, rng), b = ids && deal(set, ids, (rng() * 4294967296) >>> 0);
    if (b) { found++; if (!best || worth(b) > worth(best)) best = b; }
  }
  return best;
}
// Dailies are picked ahead of time by tools/build-connections.mjs, which spaces groups and names out over the
// year; each is stored as its four groups and a deal number. Past the end of that list, one is made on the spot.
function dailyPuzzle(set, slug, day) {
  const plan = set.days && set.days[day - set.from];
  return (plan && deal(set, plan.slice(0, 4), plan[4])) || makePuzzle(set, seedFor(slug, day));
}
window.KConnGen = { makePuzzle, dailyPuzzle, deal, drawGroups, solutions, worth, prepare, mulberry32, seedFor, norm };

const X = window.SHD, C = window.DLE && window.DLE.connections;
if (!X || !C) return;
const { h, toast, openModal, dayIndex, fmtDay, fmtCountdown, msToMidnight, plural, setAccent, setHash, topBar, registerTab, app } = X;
const META = (window.DLE && window.DLE.meta) || {};
const MISTAKES = 4;
const SQUARE = ["", "🟨", "🟩", "🟦", "🟪"]; // by colour (difficulty order on the board)
const recKey = (slug, day) => `conn:${slug}:${day}`;
const accentOf = slug => (META[slug] && META[slug].accent) || "#ff8a3d";

/* ---------- state ---------- */
let game = null, ui = {}, ticker = null;
function start(slug, opts = {}) {
  const set = C.sets[slug], day = dayIndex(), unlimited = !!opts.unlimited;
  // A saved daily keeps the board it was played with, even if the group bank changed since.
  const saved = unlimited ? null : X.S.games[recKey(slug, day)];
  const puzzle = (saved && saved.puzzle) || (unlimited ? makePuzzle(set, (Math.random() * 4294967296) >>> 0) : dailyPuzzle(set, slug, day));
  game = { slug, set, day, unlimited, puzzle,
    tiles: saved ? saved.tiles.slice() : puzzle ? puzzle.tiles.slice() : [],
    solved: saved ? saved.solved.slice() : [], guesses: saved ? saved.guesses.slice() : [], mistakes: saved ? saved.mistakes : 0, selected: [] };
  setAccent(slug === "music" ? null : slug); if (slug === "music") document.documentElement.style.setProperty("--accent", "#1ed760");
  setHash(`conn-${slug}`);
  render();
}
const won = () => game.solved.length === 4;
const lost = () => game.mistakes >= MISTAKES && !won();
const over = () => won() || lost();
function persist(outcome) {
  if (game.unlimited) return;
  const S = X.S;
  S.games[recKey(game.slug, game.day)] = { puzzle: game.puzzle, tiles: game.tiles, solved: game.solved, guesses: game.guesses, mistakes: game.mistakes };
  if (outcome) X.recordResult(`conn:${game.slug}`, game.day, outcome === "win", game.mistakes);
  X.saveState();
}

/* ---------- home ---------- */
function renderHome() {
  X.stopTicker(); stopTicker(); game = null; setAccent(null); setHash("connections");
  const day = dayIndex();
  app.replaceChildren(
    topBar({ tab: "connections", help: openHelp }),
    h("section", { class: "hero" },
      h("h1", { class: "hero-title" }, "Find the ", h("em", null, "connections"), "."),
      h("p", { class: "hero-sub" }, "Sixteen names, four hidden groups of four. One puzzle per show every day, plus one built from your playlists."),
      h("p", { class: "hero-day" }, `Daily #${day + 1} · ${fmtDay(day)}`)),
    h("section", { class: "series-grid", "aria-label": "Choose a puzzle" }, C.order.map(slug => {
      const s = C.sets[slug], r = X.S.games[recKey(slug, day)];
      const state = r ? (r.solved.length === 4 ? "done" : r.mistakes >= MISTAKES ? "lost" : r.guesses.length ? "live" : "") : "";
      return h("button", { class: "scard", style: { "--accent": slug === "music" ? "#1ed760" : accentOf(slug) }, onclick: () => start(slug) },
        h("div", null, h("div", { class: "scard-big" }, s.label), h("div", { class: "scard-meta" }, slug === "music" ? "from your playlists" : `${s.groups.length} possible groups`)),
        h("div", { class: "pills" }, h("span", { class: `pill ${state}` }, state === "done" ? "Solved today" : state === "lost" ? "Out of tries" : state === "live" ? "In progress" : "Today's puzzle")));
    })));
}

/* ---------- play ---------- */
function render() {
  X.stopTicker(); stopTicker();
  ui = {};
  const head = h("div", { class: "play-head" },
    h("div", null,
      h("button", { class: "crumb", onclick: renderHome }, "← All puzzles"),
      h("h1", { class: "series-title" }, game.set.label),
      h("p", { class: "cutoff" }, "Find four groups of four. Pick four tiles and submit; you can make four mistakes.")),
    h("div", { class: "daybadge" }, game.unlimited ? "Unlimited · practice" : `Daily #${game.day + 1} · ${fmtDay(game.day)}`));
  const dailyToggle = h("div", { class: "seg small", role: "tablist", "aria-label": "Daily or unlimited" },
    h("button", { role: "tab", "aria-selected": String(!game.unlimited), onclick: () => start(game.slug) }, "Daily"),
    h("button", { role: "tab", "aria-selected": String(game.unlimited), onclick: () => start(game.slug, { unlimited: true }) }, "Unlimited"));
  ui.board = h("div", { class: "conn-board" });
  ui.result = h("div", { class: "result-host" });
  app.replaceChildren(topBar({ tab: "connections", stats: openStats, help: openHelp }), head, h("div", { class: "controls" }, h("span", { class: "controls-note" }, `${game.set.groups.length} possible groups`), dailyToggle),
    h("section", { class: "board", "aria-live": "polite" }, game.puzzle ? ui.board : h("p", { class: "player-note" }, "Not enough groups to build a puzzle for this one yet."), ui.result));
  if (!game.puzzle) return;
  drawBoard();
  if (over()) showResult(false);
  startTicker();
}
function groupRow(gi, cls = "") {
  const g = game.puzzle.groups[gi];
  return h("div", { class: `conn-row lv${g.color || g.level}${cls ? " " + cls : ""}` }, h("b", null, g.title), h("span", null, g.members.join(", ")));
}
function drawBoard(fresh = -1) {
  const rows = game.solved.map(gi => groupRow(gi, gi === fresh ? "fresh" : ""));
  // Out of mistakes: show what was left, marked as revealed rather than solved.
  if (lost()) game.puzzle.groups.forEach((g, gi) => { if (!game.solved.includes(gi)) rows.push(groupRow(gi, "revealed")); });
  // Redrawing rebuilds the buttons; keep keyboard focus on the same tile.
  const focused = document.activeElement && document.activeElement.classList && document.activeElement.classList.contains("conn-tile") ? document.activeElement.dataset.tile : null;
  // Size by the longest word so single long names (Doflamingo, Orochimaru) don't break mid-word on phones.
  const size = t => { const w = Math.max(...t.split(/[\s-]+/).map(x => x.length)); return w >= 13 ? " xlong" : w >= 9 || t.length > 11 ? " long" : ""; };
  const tiles = over() ? [] : game.tiles.map(t => h("button", { type: "button", class: `conn-tile${game.selected.includes(t) ? " on" : ""}${size(t)}`, "data-tile": t, "aria-pressed": String(game.selected.includes(t)), onclick: () => toggle(t) }, t));
  const left = MISTAKES - game.mistakes;
  const controls = over() ? null : h("div", { class: "conn-controls" },
    h("div", { class: "conn-mistakes", "aria-label": `${plural(left, "mistake")} left` }, "Mistakes left: ", ...Array.from({ length: MISTAKES }, (_, i) => h("i", { class: i < left ? "on" : "" }))),
    h("div", { class: "conn-buttons" },
      h("button", { class: "btn small", onclick: () => { game.tiles = shuffle(game.tiles, Math.random); drawBoard(); } }, "Shuffle"),
      h("button", { class: "btn small", disabled: !game.selected.length, onclick: () => { game.selected = []; drawBoard(); } }, "Deselect all"),
      h("button", { class: "btn small primary", disabled: game.selected.length !== 4, onclick: submit }, "Submit")));
  ui.grid = tiles.length ? h("div", { class: "conn-grid" }, tiles) : null;
  ui.board.replaceChildren(...rows, ...(ui.grid ? [ui.grid] : []), ...(controls ? [controls] : []));
  if (focused != null) { const again = tiles.find(b => b.dataset.tile === focused); if (again) again.focus({ preventScroll: true }); }
}
function toggle(t) {
  if (over()) return;
  const i = game.selected.indexOf(t);
  if (i >= 0) game.selected.splice(i, 1); else if (game.selected.length < 4) game.selected.push(t);
  drawBoard();
}
function submit() {
  if (over() || game.selected.length !== 4) return;
  const key = game.selected.slice().sort().join("|");
  if (game.guesses.some(g => g.slice().sort().join("|") === key)) return toast("Already guessed");
  const real = game.set.groups.find(g => game.selected.every(t => g.members.includes(t)) && !game.puzzle.groups.some(o => o.title === g.title));
  if (real && !game.puzzle.groups.some(g => game.selected.every(t => g.members.includes(t)))) return toast(`${real.title}: true, but not one of today's groups. No mistake counted.`, 3600);
  game.guesses.push(game.selected.slice());
  const gi = game.puzzle.groups.findIndex(g => game.selected.every(t => g.members.includes(t)));
  if (gi >= 0) {
    game.solved.push(gi);
    game.tiles = game.tiles.filter(t => !game.selected.includes(t));
    game.selected = [];
    persist(won() ? "win" : null);
    drawBoard(gi);
    if (won()) { const g = game; setTimeout(() => { if (game === g && ui.result && ui.result.isConnected) showResult(true); }, 500); }
    return;
  }
  game.mistakes++;
  const best = Math.max(...game.puzzle.groups.map(g => game.selected.filter(t => g.members.includes(t)).length));
  persist(lost() ? "loss" : null);
  if (lost()) { game.selected = []; drawBoard(); const g = game; return setTimeout(() => { if (game === g && ui.result && ui.result.isConnected) showResult(true); }, 400); }
  if (best === 3) toast("One away…");
  if (ui.grid) for (const el of ui.grid.querySelectorAll(".conn-tile.on")) { el.classList.remove("shake"); void el.offsetWidth; el.classList.add("shake"); }
  drawBoardSoon();
}
let redraw = 0;
function drawBoardSoon() { clearTimeout(redraw); redraw = setTimeout(() => { if (ui.board && ui.board.isConnected) drawBoard(); }, 450); }

/* ---------- result ---------- */
function showResult(animate) {
  const n = game.mistakes, actions = h("div", { class: "result-actions" });
  if (!game.unlimited) {
    actions.append(h("button", { class: "btn primary", onclick: share }, "Share result"),
      h("button", { class: "btn", onclick: () => start(game.slug, { unlimited: true }) }, "Unlimited"),
      h("button", { class: "btn", onclick: renderHome }, "Other puzzles →"));
    ui.countdown = h("span", { class: "countdown" }, "Next puzzle in ", h("b", null, fmtCountdown(msToMidnight())));
    actions.append(ui.countdown);
  } else {
    actions.append(h("button", { class: "btn primary", onclick: () => start(game.slug, { unlimited: true }) }, "Next puzzle"),
      h("button", { class: "btn", onclick: () => start(game.slug) }, "Back to daily"));
  }
  ui.result.replaceChildren(h("div", { class: "result", style: animate ? null : { animation: "none" } },
    h("h2", null, won() ? (n === 0 ? "Perfect!" : n === 1 ? "Nice." : "Got there!") : "Next time!"),
    h("p", { class: "sub" }, won() ? `Solved with ${plural(n, "mistake")}${game.unlimited ? "" : ` · Daily #${game.day + 1}`}` : `Out of mistakes · ${game.solved.length} of 4 groups found`),
    h("div", { class: "conn-share-grid", "aria-hidden": "true" }, shareRows().join("\n")),
    actions));
}
function shareRows() {
  const colorOf = t => { const g = game.puzzle.groups.find(g => g.members.includes(t)) || {}; return g.color || g.level || 0; };
  return game.guesses.map(g => g.map(t => SQUARE[colorOf(t)]).join(""));
}
function share() {
  const lines = [`${X.APP.name} Connections #${game.day + 1} · ${game.set.label}`, ...shareRows()];
  if (/^https?:/.test(location.protocol)) lines.push(location.href.split("#")[0] + `#conn-${game.slug}`);
  X.shareOut(lines.join("\n"));
}

/* ---------- ticker / modals ---------- */
function startTicker() {
  stopTicker();
  ticker = setInterval(() => {
    if (!game || !ui.board || !ui.board.isConnected) return stopTicker();
    if (ui.countdown && ui.countdown.isConnected) ui.countdown.querySelector("b").textContent = fmtCountdown(msToMidnight());
    if (!game.unlimited && dayIndex() !== game.day) { toast("A new puzzle just dropped"); start(game.slug); }
  }, 1000);
}
function stopTicker() { if (ticker) clearInterval(ticker); ticker = null; }
function openHelp() {
  openModal("Connections",
    h("p", null, "Sixteen tiles hide four groups of four: a crew, a family, a power type, a sneaky shared trait. Pick four tiles you think belong together and press Submit."),
    h("p", null, "Right groups lock in with their colour, from yellow (easiest) through green and blue to purple (trickiest). You can make four mistakes; \"One away…\" means three of your four were right."),
    h("p", null, "Watch for red herrings: a tile can fit two groups, but only one way of sorting all sixteen works. If you find a real group that isn't one of the four, you'll be told and it won't cost you a mistake. Each show gets its own daily puzzle, and the Music one is built from the songs in your playlists. Unlimited deals a fresh board every time."));
}
const openStats = () => { if (game) X.openStatsFor(`${game.set.label} Connections stats`, `conn:${game.slug}`, "Mistakes in solved puzzles", [0, 1, 2, 3].map(k => [k, String(k)])); };

registerTab({
  id: "connections", label: "Connections", home: renderHome, help: openHelp,
  route: id => {
    if (id === "connections") { renderHome(); return true; }
    const m = /^conn-([a-z0-9]+)$/.exec(id || "");
    if (m && C.sets[m[1]]) { if (!game || game.slug !== m[1] || !ui.result || !ui.result.isConnected) start(m[1]); return true; }
    return false;
  },
});
window.KAMEDLES_CONN = { get game() { return game; } };
})();
