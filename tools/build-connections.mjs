#!/usr/bin/env node
// Builds data/connections.js for the Connections tab from the group banks in tools/connections/*.json
// (rules: docs/CONNECTIONS_SPEC.md) plus a Music set generated from data/songs.js.
//   node tools/build-connections.mjs            validate + write data/connections.js
//   node tools/build-connections.mjs --check    validate only
// The next year of daily boards is picked here, with the generator the site uses (js/connections.js), so every
// board is checked before anyone sees it. Re-run at least once a year: past the end, boards are made on the spot.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import os from "node:os";
import { Worker } from "node:worker_threads";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const CHECK = process.argv.includes("--check");
const load = (file, ctx = { window: {} }) => { vm.runInNewContext(fs.readFileSync(path.join(root, file), "utf8"), ctx); return ctx.window; };
const load2 = file => { const ctx = { window: {} }; if (fs.existsSync(path.join(root, file))) load(file, ctx); return ctx; };

// The generator lives in js/connections.js; without the site's helpers it only exports KConnGen.
const gen = load("js/connections.js").KConnGen;
const { norm } = gen;

/* ---------- show banks ---------- */
const dir = path.join(root, "tools/connections");
const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith(".json")).sort() : [];
const series = {};
for (const f of fs.readdirSync(path.join(root, "data")).filter(f => f.endsWith(".js") && !/^(index|images|episodes|songs|song-sources|connections|openings|bodies|hits|albums)\.js$/.test(f))) {
  Object.assign(series, load(`data/${f}`).DLE.series);
}
const sets = {};
let errors = 0;
const err = (where, msg) => { errors++; console.log(`  ERROR ${where}: ${msg}`); };
const warn = (where, msg) => console.log(`  warn  ${where}: ${msg}`);

for (const f of files) {
  const slug = f.replace(/\.json$/, "");
  console.log(`${slug}:`);
  let bank;
  try { bank = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")); } catch (e) { err(f, `bad JSON: ${e.message}`); continue; }
  if (bank.show !== slug) err(f, `"show" is "${bank.show}", expected "${slug}"`);
  if (!series[slug]) warn(f, `no data/${slug}.js — label will fall back to the slug`);
  const groups = Array.isArray(bank.groups) ? bank.groups : [];
  if (groups.length < 10) err(f, `${groups.length} groups (need at least 10)`);
  const titles = new Set();
  for (const [i, g] of groups.entries()) {
    const where = `${slug} #${i + 1} "${g.title}"`;
    if (typeof g.title !== "string" || !g.title.trim()) err(where, "missing title");
    if (titles.has(norm(g.title))) err(where, "duplicate title"); titles.add(norm(g.title));
    if (![1, 2, 3, 4].includes(g.level)) err(where, `level must be 1-4 (got ${g.level})`);
    if (typeof g.def !== "string" || g.def.length < 12) err(where, "missing def");
    if (typeof g.source !== "string" || !/^https?:\/\//.test(g.source)) err(where, "missing source URL");
    if (!Array.isArray(g.members) || g.members.length < 4) { err(where, "needs at least 4 members"); continue; }
    if (g.members.length > 14) warn(where, `${g.members.length} members (max 14 recommended)`);
    const seen = new Set();
    for (const m of g.members) {
      if (typeof m !== "string" || !m.trim()) { err(where, "empty member"); continue; }
      if (seen.has(norm(m))) err(where, `duplicate member "${m}"`); seen.add(norm(m));
      if (m.length > 16) warn(where, `long tile name "${m}"`);
    }
  }
  // Same person spelled two ways? ("Luffy" vs "Monkey D. Luffy", "Kakashi" vs "kakashi")
  const names = [...new Set(groups.flatMap(g => g.members || []))];
  const byNorm = new Map();
  for (const n of names) { const k = norm(n); if (byNorm.has(k) && byNorm.get(k) !== n) err(slug, `"${n}" and "${byNorm.get(k)}" differ only in case/punctuation`); byNorm.set(k, n); }
  for (const a of names) for (const b of names) {
    if (a !== b && norm(a).split(" ").length > 1 && ` ${norm(a)} `.includes(` ${norm(b)} `) && norm(b).length >= 4) warn(slug, `"${a}" contains "${b}" — same person? use one spelling`);
  }
  const levels = [1, 2, 3, 4].map(l => groups.filter(g => g.level === l).length);
  if (levels[2] + levels[3] < 3) warn(slug, `only ${levels[2] + levels[3]} level 3-4 groups (want 3+)`);
  // Groups that must never share a board: same `family`, or named in either one's `avoid`
  const no = groups.map(() => new Set());
  const byTitle = new Map(groups.map((g, i) => [norm(g.title), i]));
  for (const [i, g] of groups.entries()) {
    if (g.family != null && (typeof g.family !== "string" || !g.family.trim())) err(`${slug} "${g.title}"`, "family must be a non-empty string");
    for (const [j, o] of groups.entries()) if (i !== j && g.family && g.family === o.family) no[i].add(j);
    for (const t of g.avoid || []) {
      const j = byTitle.get(norm(t));
      if (j == null || j === i) err(`${slug} "${g.title}"`, `avoid names "${t}", which isn't another group in this file`);
      else { no[i].add(j); no[j].add(i); }
    }
  }
  sets[slug] = { label: (series[slug] && series[slug].short) || slug,
    groups: groups.map(({ title, level, members }, i) => ({ title, level, members, ...(no[i].size ? { no: [...no[i]].sort((a, b) => a - b) } : {}) })) };
  console.log(`  ${groups.length} groups (levels ${levels.join("/")}), ${names.length} names`);
}

/* ---------- music set from the shared playlists ---------- */
{
  const { songs } = load("data/songs.js").DLE;
  const clean = t => String(t).replace(/\s*[([](feat|ft|with|from|prod)\.?[^)\]]*[)\]]/gi, "").replace(/\s+-\s+.*$/, "").trim();
  const lead = a => norm(String(a).split(/,| feat/i)[0]);
  // Two songs with one name ("Stay", "OMG") can't be told apart on a tile, so neither is used.
  const byTile = new Map();
  for (const s of songs.list) { const k = norm(clean(s.t)); if (!k || clean(s.t).length > 24) continue; if (!byTile.has(k)) byTile.set(k, []); byTile.get(k).push(s); }
  // Spotify dates reissues by the reissue. A song can't be newer than the first year it charted.
  const charted = new Map(JSON.parse(fs.readFileSync(path.join(root, "tools/charts/hot100.json"), "utf8")).sort((a, b) => b[0] - a[0]).map(([y, , t, a]) => [norm(clean(t)) + "|" + lead(a), y]));
  const tiles = [];
  for (const [k, list] of byTile) {
    if (new Set(list.map(s => lead(s.a))).size > 1) continue;
    const y = Math.min(...list.map(s => +s.y || 9999)), first = charted.get(k + "|" + lead(list[0].a));
    if (y === 9999 || (first && y > first)) continue;
    tiles.push({ tile: clean(list[0].t), y, artists: [...new Set(list.flatMap(s => String(s.a).split(/,\s*/)))], people: Math.max(...list.map(s => s.p.length)) });
  }
  const groups = [], add = (title, level, test) => { const members = tiles.filter(test).map(s => s.tile); if (members.length >= 5) groups.push({ title, level, members }); };
  const artists = new Map();
  for (const s of tiles) for (const a of s.artists) artists.set(a, (artists.get(a) || 0) + 1);
  for (const [a, n] of artists) if (n >= 5) add(a + " songs", n >= 20 ? 1 : n >= 9 ? 2 : 3, s => s.artists.includes(a));
  for (const y of [...new Set(tiles.map(s => s.y))].sort()) add("Released in " + y, 4, s => s.y === y);
  add("Saved by 6+ of you", 3, s => s.people >= 6);
  // Words in the title: anything listed counts, wherever it is in the title.
  const word = (title, level, words) => { const re = new RegExp("\\b(" + words + ")\\b"); add(title, level, s => re.test(norm(s.tile))); };
  word("A colour in the title", 3, "black|white|red|blue|green|yellow|pink|purple|gold|golden|silver|gr[ae]y|orange|brown|crimson|scarlet|violet|lavender");
  word("A number in the title", 3, "\\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|hundred|thousand|million|billion|zero");
  word("'Love' in the title", 2, "love|loves|loved|lover|lovers|loving|lovely");
  word("Night or day in the title", 3, "night|nights|tonight|midnight|morning|day|days|today|sunday|monday|tuesday|wednesday|thursday|friday|saturday|afternoon|evening|daylight|sunrise|sunset|dawn|dusk|holiday|birthday|yesterday|everyday");
  word("Sky, space or weather in the title", 4, "sun|sunny|sunshine|sunflower|sunrise|sunset|moon|moonlight|star|stars|starboy|starlight|sky|skies|skyfall|rain|raining|rainy|snow|storm|thunder|lightning|cloud|clouds|cloudy|wind|windy|weather|rainbow|hurricane|space|mars|jupiter|venus|saturn|galaxy|comet|meteor|eclipse|solar|lunar");
  word("A body part in the title", 4, "heart|hearts|eye|eyes|hand|hands|face|head|heads|lip|lips|hip|hips|feet|foot|bone|bones|blood|skin|hair|mouth|tongue|teeth|tooth|finger|fingers|shoulder|shoulders|arms|legs|body|brain|ass|booty|nose|ear|ears|neck|knee|knees|chest|throat|toes|heartless|heartbeat|heartbreak|bodies|belly|butt");
  word("'Back' in the title", 3, "back");
  const at = t => groups.findIndex(g => g.title.startsWith(t)), body = at("A body part"), back = at("'Back'");
  if (body >= 0 && back >= 0) { groups[body].no = [back]; groups[back].no = [body]; } // "Baby Got Back" is both
  sets.music = { label: "Music", groups };
  console.log("music:\n  " + groups.length + " groups from " + tiles.length + " songs");
}

/* ---------- a year of daily boards ---------- */
const FROM = Math.round((Date.now() - new Date("2026-09-22T00:00:00")) / 86400000) - 1, DAYS = 400;
let planned = 0;
await Promise.all(Array.from({ length: Math.max(2, Math.min(8, os.cpus().length >> 1)) }, async (_, k, queue = Object.entries(sets)) => {
  while (planned < queue.length) {
    const [slug, set] = queue[planned++];
    const r = await new Promise((ok, no) => { const w = new Worker(new URL("./lib/plan-boards.mjs", import.meta.url), { workerData: { slug, set, FROM, DAYS, file: path.join(root, "js/connections.js") } }); w.on("message", ok); w.on("error", no); });
    Object.assign(set, { from: FROM, days: r.days });
    if (r.log) console.log(r.log);
    for (const e of r.errors) err(slug, e);
  }
}));

if (errors) { console.log(`\n${errors} error(s) — nothing written.`); process.exit(1); }
if (!CHECK) {
  const order = Object.keys(sets).filter(k => k !== "music").sort((a, b) => a.localeCompare(b)).concat("music");
  fs.writeFileSync(path.join(root, "data/connections.js"),
    "// Generated by tools/build-connections.mjs from tools/connections/*.json and data/songs.js.\n" +
    "window.DLE = window.DLE || {};\nwindow.DLE.connections = " + JSON.stringify({ order, sets }) + ";\n");
  console.log(`\nwrote data/connections.js (${Object.keys(sets).length} sets)`);
}
