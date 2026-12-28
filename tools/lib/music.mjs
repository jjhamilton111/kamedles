// Shared by the song tools: loading data files, comparing titles / artists, and the Deezer + Apple Music
// lookups (rate-limited: Deezer allows 50 calls per 5 seconds, Apple about 20 searches a minute).
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export function loadData(...names) {
  const ctx = { window: {} };
  for (const n of names) { const f = path.join(root, `data/${n}.js`); if (fs.existsSync(f)) vm.runInNewContext(fs.readFileSync(f, "utf8"), ctx); }
  return ctx.window.DLE || {};
}
export function writeData(name, key, value, comment) {
  fs.writeFileSync(path.join(root, `data/${name}.js`), `${comment.trim().split("\n").map(l => `// ${l}`).join("\n")}\nwindow.DLE = window.DLE || {};\nwindow.DLE.${key} = ${JSON.stringify(value)};\n`);
}

/* ---------- comparing titles and artists ---------- */
// Letters and digits of any script survive (Japanese titles, etc.); names made only of symbols ("¥$")
// fall back to their raw lowercase form so they can still be compared.
export const norm = s => {
  const raw = String(s || "").normalize("NFKC");
  const t = raw.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’]/g, "").replace(/(?<=\p{L})!(?=\p{L})/gu, "i").replace(/(?<=\p{L})\$|\$(?=\p{L})/gu, "s").replace(/&/g, " and ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return t || raw.toLowerCase().replace(/\s+/g, " ").trim();
};
// "Song (feat. X) - Remastered 2011" -> "song"
export const baseTitle = s => norm(String(s).replace(/(\S.*?)\s*[([].*?[)\]]/g, "$1").replace(/\s+-\s+.*$/, "").replace(/\s+(feat|ft|with)\.?\s.*$/i, ""));
export const BAD = /\b(sped[\s-]?up|speed[\s-]?up|slowed|reverb|nightcore|8d|screwed|chopped|remix(ed)?|rmx|live|acoustic|instrumental|karaoke|cover|tribute|originally performed|made famous|in the style of|lo[\s-]?fi|piano version|orchestral|re[\s-]?recorded|taylor['’]?s version|club mix|stripped|unplugged|recorded (at|live)|sessions?|extended|a ?cappella|demo|radio edit|clean version|workout|bass boosted|off[\s-]?vocal|inst)\b/i;
export const leadOf = a => norm(String(a).split(/,|;| & | and (?=the )| feat(?:uring|\.)? | ft\.? | x /i)[0]);
export const hasWord = (hay, needle) => !!needle && ` ${hay} `.includes(` ${needle} `);

// Why a candidate isn't the song ([] = it is). `song.d` (length in ms) is only compared when known.
export function judge(song, c, alts = []) {
  const why = [];
  if (!c) return ["missing"];
  if (!c.preview) why.push("no preview");
  const own = `${song.t} ${song.al || ""}`;
  const bad = `${c.title} ${c.version || ""} ${c.album || ""}`.match(BAD);
  if (bad && !BAD.test(own)) why.push(`version: "${bad[0]}"`);
  const want = [baseTitle(song.t), ...alts.map(baseTitle)].filter(Boolean), got = baseTitle(c.title);
  if (!want.some(w => got === w || hasWord(got, w) || hasWord(w, got))) why.push(`title "${c.title}"`);
  const lead = leadOf(song.a), artists = c.artists.map(norm);
  // A one-word name has to match a whole credit: "P!nk" isn't "Donkey Hot Pink". Credits can hold several
  // names ("Egzod, Maestro Chives & Neoni"), and a name can hold a comma ("Tyler, The Creator").
  const parts = s => String(s).split(/[,\/;&]| x | and | feat\.? /i).map(norm), credited = parts(song.a), alone = !lead.includes(" ");
  if (!artists.some(x => x === lead || hasWord(lead, x) || credited.includes(x) || (!alone && hasWord(x, lead))) && !c.artists.some(x => parts(x).includes(lead))) why.push(`artist "${c.artists[0]}"`);
  if (song.d && (!c.ms || Math.abs(c.ms - song.d) > Math.max(4000, song.d * 0.02))) why.push(`length ${Math.round(c.ms / 1000)}s vs ${Math.round(song.d / 1000)}s`);
  return why;
}

/* ---------- Deezer and Apple Music ---------- */
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function getJSON(url, tries = 6) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": "KamedlesBuild/1.0" } });
      if (r.status === 403 || r.status === 429) { await sleep(4000 * (i + 1)); continue; }
      const j = await r.json();
      if (j && j.error && /quota/i.test(j.error.message || "")) { await sleep(2500 * (i + 1)); continue; }
      return j;
    } catch (e) { await sleep(1000 * (i + 1)); }
  }
  return null;
}
function gated(ms) { let next = 0; return async url => { const at = Math.max(Date.now(), next); next = at + ms; await sleep(at - Date.now()); return getJSON(url); }; }
export const deezer = gated(112), apple = gated(3200);
export const fromDeezer = t => t && !t.error && t.id ? { dz: t.id, id: t.id, title: t.title, version: t.title_version, album: t.album && t.album.title,
  artists: [t.artist && t.artist.name, ...(t.contributors || []).map(x => x.name)].filter(Boolean), ms: (t.duration || 0) * 1000,
  preview: t.preview, explicit: !!t.explicit_lyrics, rank: t.rank || 0, isrc: t.isrc, released: t.release_date } : null;
export const fromApple = t => t && t.trackId ? { it: t.trackId, id: t.trackId, title: t.trackName, version: "", album: t.collectionName, artists: [t.artistName],
  ms: t.trackTimeMillis || 0, preview: t.previewUrl, explicit: t.trackExplicitness === "explicit", released: t.releaseDate } : null;
export const deezerTrack = async id => fromDeezer(await deezer(`https://api.deezer.com/track/${id}`));
export async function appleTracks(ids) {
  const out = {}, uniq = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < uniq.length; i += 150) for (const r of (await apple(`https://itunes.apple.com/lookup?id=${uniq.slice(i, i + 150).join(",")}&country=US`) || {}).results || []) out[r.trackId] = fromApple(r);
  return out;
}
const query = (a, t) => `${String(a).split(/,|;| feat(?:uring|\.)? /i)[0].trim()} ${String(t).replace(/(\S.*?)\s*[([].*?[)\]]/g, "$1").replace(/\s+-\s+.*$/, "")}`;
// Every track on either service that passes `judge`, best first (`rank` compares two candidates).
export async function searchDeezer(song, alts = [], better = (a, b) => b.rank - a.rank) {
  const j = await deezer(`https://api.deezer.com/search?q=${encodeURIComponent(query(song.a, song.t))}&limit=50`);
  return ((j && j.data) || []).map(fromDeezer).filter(c => c && !judge(song, c, alts).length).sort(better);
}
export async function searchApple(song, alts = [], better = () => 0) {
  const j = await apple(`https://itunes.apple.com/search?term=${encodeURIComponent(query(song.a, song.t))}&entity=song&limit=25&country=US`);
  return ((j && j.results) || []).map(fromApple).filter(c => c && !judge(song, c, alts).length).sort(better);
}
// Does the audio file itself still load? (A track can exist with a dead preview.)
export async function clipLoads(url) {
  for (let k = 0; k < 3; k++) {
    try { const r = await fetch(url, { headers: { Range: "bytes=0-1023" } }); await r.arrayBuffer(); if (r.ok) return true; if (r.status === 404 || r.status === 403) return false; } catch (e) { /* retry */ }
    await sleep(700);
  }
  return false;
}
export async function eachLimit(list, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) { const k = i++; await fn(list[k], k); } })); }
