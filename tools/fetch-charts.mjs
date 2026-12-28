#!/usr/bin/env node
// Saves Billboard's year-end charts for the Hits and Album covers games into tools/charts/.
//   node tools/fetch-charts.mjs 2027          add or refresh one or more years (they come out in December)
// Songs: the year-end Hot 100 lists on Wikipedia. Albums: billboard.com's year-end Billboard 200, top 50.
// Then run build-hits.mjs and build-albums.mjs.
import fs from "node:fs";
import path from "node:path";
import { root, sleep } from "./lib/music.mjs";

const years = process.argv.slice(2).map(Number).filter(y => y >= 2002 && y <= 2100);
if (!years.length) { console.error("Which years? e.g. node tools/fetch-charts.mjs 2027"); process.exit(1); }
const text = async (url, ua) => { const r = await fetch(url, { headers: { "User-Agent": ua } }); if (!r.ok) throw new Error(`${r.status} ${url}`); return r.text(); };
const save = (file, rows) => {
  const f = path.join(root, "tools/charts", file), old = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : [];
  const got = new Set(rows.map(r => r[0])), all = [...old.filter(r => !got.has(r[0])), ...rows].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, "[\n" + all.map(r => JSON.stringify(r)).join(",\n") + "\n]\n");
  console.log(`tools/charts/${file}: ${all.length} rows`);
};

/* ---------- songs (all years in one request) ---------- */
const plain = s => s.replace(/<ref[^>]*\/>|<ref[\s\S]*?<\/ref>/g, "").replace(/\{\{sortname\|([^|}]*)\|([^|}]*)[^}]*\}\}/gi, "$1 $2").replace(/\{\{sort\|[^|}]*\|([^}]*)\}\}/gi, "$1")
  .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1").replace(/'''?/g, "").replace(/<br ?\/?>/g, " ").replace(/<[^>]+>/g, "").replace(/\{\{[^}]*\}\}/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").trim();
const songs = [];
const titles = years.map(y => `Billboard_Year-End_Hot_100_singles_of_${y}`).join("|");
const wiki = JSON.parse(await text(`https://en.wikipedia.org/w/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&format=json&formatversion=2&titles=${titles}`, "KamedlesBuild/1.0"));
for (const p of wiki.query.pages) {
  const y = +p.title.slice(-4);
  if (p.missing) { console.log(`${y}: no Hot 100 list on Wikipedia yet`); continue; }
  const src = p.revisions[0].slots.main.content, table = src.slice(src.indexOf("{|"), src.lastIndexOf("|}"));
  let artist = "", n = 0;
  for (const row of table.split(/\n\|-[^\n]*/).slice(1)) {
    const [rank, title, by] = row.split(/\n[|!]|\|\||!!/).map(c => c.replace(/^\s*(?:scope|style|align|rowspan|colspan)[^|]*\|(?!\|)/i, "")).map(plain).filter(Boolean);
    if (!/^\d+$/.test(rank || "")) continue;
    if (by) artist = by; // one artist cell can span several songs
    songs.push([y, +rank, title.replace(/^"|"$/g, ""), artist]); n++;
  }
  console.log(`${y}: ${n} songs`);
}
if (songs.length) save("hot100.json", songs);

/* ---------- albums ---------- */
const NAMED = { amp: "&", quot: '"', lt: "<", gt: ">", nbsp: " " };
const decode = s => s.replace(/<[^>]+>/g, "").replace(/&([a-z]+|#\d+);/gi, (m, k) => k[0] === "#" ? String.fromCodePoint(+k.slice(1)) : NAMED[k] ?? m).replace(/\s+/g, " ").trim();
const albums = [];
for (const y of years) {
  let html; try { html = await text(`https://www.billboard.com/charts/year-end/${y}/top-billboard-200-albums/`, "Mozilla/5.0"); } catch (e) { console.log(`${y}: ${e.message}`); continue; }
  let n = 0;
  for (const part of html.split(/class="o-chart-results-list-row-container"/).slice(1)) {
    const t = part.match(/<h3[^>]*id="title-of-a-story"[^>]*>([\s\S]*?)<\/h3>\s*<span[^>]*class="\s*c-label[^"]*"[^>]*>([\s\S]*?)<\/span>/), r = part.match(/<span[^>]*class="\s*c-label[^"]*"[^>]*>\s*(\d+)\s*<\/span>/);
    if (t && r && +r[1] <= 50) { albums.push([y, +r[1], decode(t[1]), decode(t[2])]); n++; }
  }
  console.log(`${y}: ${n} albums`);
  await sleep(1500);
}
if (albums.length) save("albums.json", albums);
