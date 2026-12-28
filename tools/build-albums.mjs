#!/usr/bin/env node
// Builds data/albums.js (Songs tab > Album covers) from the year-end album charts in tools/charts/albums.json.
//   node tools/build-albums.mjs           look up new albums only
//   node tools/build-albums.mjs --fresh   look everything up again
// Covers are Deezer's, or Apple Music's when Deezer doesn't have the album. The standard edition is preferred, since deluxe reissues often have different art.
// The numbered NOW compilations are left out: their covers are near-identical. sources/albums-review.txt lists
// every match; pin or drop one in tools/charts/albums-fixes.json: { "title|artist": <Deezer album id>, { "it": <Apple album id> }, { "t", "a" } to search under
// another name, or null }.
import fs from "node:fs";
import path from "node:path";
import { root, loadData, writeData, norm, baseTitle, leadOf, hasWord, deezer, apple, eachLimit } from "./lib/music.mjs";

const DAILY_TOP = 25;
const rows = JSON.parse(fs.readFileSync(path.join(root, "tools/charts/albums.json"), "utf8")).filter(([, , t, a]) => !(a === "Various Artists" && /^now\b/i.test(t)));
const FIXES = JSON.parse(fs.readFileSync(path.join(root, "tools/charts/albums-fixes.json"), "utf8"));
const old = process.argv.includes("--fresh") ? [] : (loadData("albums").albums || { list: [] }).list;
const VARIOUS = /^(soundtrack|various|original .*cast)/i;
const keyOf = (t, a) => `${baseTitle(t) || norm(t)}|${VARIOUS.test(a) ? "various" : leadOf(a)}`;
const albums = new Map();
for (const [y, r, t, a] of rows) {
  const key = keyOf(t, a);
  if (!albums.has(key)) albums.set(key, { key, t, a, years: [] });
  const s = albums.get(key);
  if (!s.years.some(x => x[0] === y)) s.years.push([y, r]);
}
const known = new Map(old.map(r => [keyOf(r[0], r[1]), r])), list = [...albums.values()];
console.log(`${rows.length} chart entries, ${list.length} albums, ${list.filter(s => !known.has(s.key)).length} to look up`);
// A match is the same title, give or take edition words and "Original Motion Picture Soundtrack". Anything else
// left over means another album: "Frozen" isn't "Frozen II", and "The Marshall Mathers LP" isn't the sequel.
const EDITION = "the|a|and|deluxe|expanded|anniversary|remastered|remaster|edition|bonus|track|tracks|version|complete|platinum|special|digital|extended|encore|explicit|standard|original|motion|picture|soundtrack|music|from|inspired|by|film|movie|tv|series|album|ep|netflix|broadway|cast|recording|television|\\d{4}|\\d+th";
const flat = t => norm(t).replace(new RegExp("\\b(" + EDITION + ")\\b", "g"), " ").replace(/\bvolume\b/g, "vol").replace(/\s+/g, " ").trim() || norm(t);
const EXTRA = /\b(deluxe|expanded|anniversary|remaster\w*|bonus|complete|platinum|special|extended|encore|digital)\b/i;
const WRONG = /karaoke|tribute|lullaby|piano|cover|score|instrumental|korean|german|sing-?along|inspired\)|made famous|commentary|music box|8-?bit|\blive\b|acoustic/i;
const SCREEN = /soundtrack|cast|motion picture|music from|the album|netflix|series|songs from/i;
function best(list, s, various) { // list: { title, artist, tracks, single, ... }
  const lead = leadOf(s.a);
  const artistOk = who => who === lead || hasWord(lead, who) || (lead.includes(" ") && hasWord(who, lead));
  return list.filter(x => !x.single && x.tracks >= 5 && flat(x.title) === flat(s.t) && (WRONG.test(s.t) || !WRONG.test(x.title + " " + x.artist)) && (various ? SCREEN.test(x.title) || /various|cast|disney/i.test(x.artist) : artistOk(norm(x.artist))))
    .map((x, i) => ({ x, v: (norm(x.title) === norm(s.t) ? 3 : 0) - (EXTRA.test(x.title) && !EXTRA.test(s.t) ? 2 : 0) - i / 100 })).sort((a, b) => b.v - a.v).map(z => z.x)[0];
}
const fromDeezer = x => ({ dz: x.id, title: x.title, artist: x.artist.name, tracks: x.nb_tracks, single: x.record_type === "single", art: x.md5_image });
const fromApple = x => ({ dz: 0, title: x.collectionName, artist: x.artistName, tracks: x.trackCount, single: / - Single$/.test(x.collectionName), art: (x.artworkUrl100 || "").replace("100x100bb", "600x600bb") });
await eachLimit(list, 12, async s => {
  const fix = FIXES[s.key], k = known.get(s.key), various = VARIOUS.test(s.a);
  if (fix === null) { s.out = true; return; }
  if (!fix && k) { s.t = k[0]; s.dz = k[3]; s.art = k[4]; return; }
  let c;
  if (typeof fix === "number") c = fromDeezer(await deezer("https://api.deezer.com/album/" + fix));
  else if (fix && fix.it) c = fromApple(((await apple("https://itunes.apple.com/lookup?id=" + fix.it + "&country=US")) || {}).results[0]);
  else {
    const q = encodeURIComponent((various ? s.t + " soundtrack" : s.a.split(/,| feat/i)[0] + " " + s.t).replace(/[^\p{L}\p{N}$÷!]+/gu, " ").trim()), as = { ...s, ...fix };
    c = best((((await deezer("https://api.deezer.com/search/album?q=" + (fix ? encodeURIComponent(fix.a + " " + fix.t) : q) + "&limit=50")) || {}).data || []).filter(x => x.md5_image).map(fromDeezer), as, various);
    if (!c) c = best((((await apple("https://itunes.apple.com/search?term=" + (fix ? encodeURIComponent(fix.a + " " + fix.t) : q) + "&entity=album&limit=50&country=US")) || {}).results || []).filter(x => x.artworkUrl100).map(fromApple), as, various);
  }
  if (!c || !c.art) return;
  s.dz = c.dz; s.art = c.art; s.pick = c;
  const plain = c.title.replace(/\s*[([].*$/, "");
  if (s.t.length > 4 && s.t === s.t.toUpperCase() && norm(plain) === norm(s.t)) s.t = plain; // the chart prints some titles in capitals
  s.flag = [norm(c.title) !== norm(s.t) && "edition", various && "soundtrack"].filter(Boolean).join(", ");
});
const have = list.filter(s => s.art), none = list.filter(s => !s.art && !s.out), years = rows.map(r => r[0]);
writeData("albums", "albums", { from: Math.min(...years), to: Math.max(...years), top: 50, dailyTop: DAILY_TOP, list: have.map(s => [s.t, s.a, s.years, s.dz, s.art]) },
  "Generated by tools/build-albums.mjs — do not edit by hand.\nrows: [title, artist, [[year, rank]...], deezerAlbumId, Deezer cover hash or Apple image URL]");
const line = s => `${s.key}  (${s.years.map(y => y.join("#")).join(", ")})${s.pick ? `\n      ${s.dz} "${s.pick.title}" by ${s.pick.artist}, ${s.pick.tracks} tracks${s.dz ? "" : " (Apple)"}${s.flag ? `   <-- ${s.flag}` : ""}` : ""}`;
fs.writeFileSync(path.join(root, "sources/albums-review.txt"), [`NO COVER (${none.length})`, ...none.map(line), "", `FLAGGED (${have.filter(s => s.flag).length})`, ...have.filter(s => s.flag).map(line), "", "ALL", ...have.map(line)].join("\n") + "\n");
console.log(`wrote data/albums.js: ${have.length} albums (${have.filter(s => s.years.some(y => y[1] <= DAILY_TOP)).length} in the daily); ${none.length} without a cover, ${have.filter(s => s.flag).length} flagged in sources/albums-review.txt`);
