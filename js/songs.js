/* Kamedles — Songs tab: name the song from the group's playlists, or from the biggest hits of each year,
   and name the album from its pixelated cover. All three run on js/tries.js. */
(() => {
"use strict";
const X = window.SHD, D = window.DLE || {};
if (!X || !X.sixTries || !D.songs) return;
const { h, openModal, dayIndex, seededShuffle, cyrb53, norm, registerTab } = X;
const prefs = () => X.S.prefs;
const lead = a => norm(String(a).split(/,| feat(?:uring|\.)? /i)[0]);
// One answer a day, going through the whole pool in a shuffled order before anything repeats.
const dailyFrom = (pool, seed) => day => { const n = pool.length; return seededShuffle(pool, cyrb53(`${seed}|${Math.floor(day / n)}`) >>> 0)[((day % n) + n) % n]; };
const byKey = pool => { const m = new Map(pool.map(x => [x.key, x])); return k => m.get(k) || null; };
const songLabel = s => [s.t, h("small", null, ` — ${s.a}`)];
const suggestion = s => h("span", { class: "sug-name" }, h("span", null, s.t), h("span", { class: "alias" }, s.a));
const links = (...pairs) => h("div", { class: "song-links" }, ...pairs.filter(p => p && p[0]).map(([href, text]) => h("a", { href, target: "_blank", rel: "noopener" }, text)));

/* ---------- moving between the three games ---------- */
const GAMES = [];
const switcher = current => () => h("div", { class: "seg game-switch", role: "tablist", "aria-label": "Music games" }, GAMES.map(g => {
  const rec = X.S.games[g.recKey(dayIndex())], mark = rec && rec.solved ? " ✓" : rec && rec.gaveUp ? " ✕" : "";
  return h("button", { role: "tab", "aria-selected": String(g.id === current), onclick: () => g.game.start({ unlimited: false }) }, g.label + mark);
}));
const add = (id, label, cfg) => { const recKey = day => `${id}:${day}`; GAMES.push({ id, label, recKey, game: X.sixTries({ tab: "songs", hash: id, statKey: id, recKey, switcher: switcher(id),
  saveAs: a => a.key, toStep: it => ({ k: "guess", id: it.key }), right: (a, b) => a === b, ...cfg }) }); };

/* ---------- playlists: every song at least two of you have saved ---------- */
const PEOPLE = D.songs.people, SRC = D.songSrc || {};
const PLAYLIST = D.songs.list.filter(s => SRC[s.id] && (SRC[s.id][0] || SRC[s.id][1])).map(s => {
  const [dz, it, ...alts] = SRC[s.id];
  return { ...s, key: s.id, dz, it, lead: lead(s.a), sort: -s.pop, terms: [...new Set([s.t, s.a, `${s.t} ${s.a}`, ...alts].map(norm))] };
}).sort((a, b) => a.id < b.id ? -1 : 1);
const playlistBy = byKey(PLAYLIST);
add("songs", "Playlists", {
  accent: "#1ed760", title: "Name that song", share: "Songs",
  sub: () => `${PLAYLIST.length.toLocaleString()} songs that at least two of you have saved (${PEOPLE.join(", ")}). Six tries; the clip gets longer every time.`,
  texts: { next: "Next song", nextIn: "Next song in", dropped: "A new daily song just dropped", stats: "Playlist song stats" },
  pool: () => { const f = prefs().songPeople || [], some = PLAYLIST.filter(s => s.p.some(i => f.includes(i))); return some.length ? some : PLAYLIST; },
  daily: dailyFrom(PLAYLIST, "songs"),
  // Older saves didn't store the answer, but for a solved one it's the last guess.
  saved: rec => playlistBy(rec.answer || (rec.solved && rec.steps.length && rec.steps[rec.steps.length - 1].id)),
  items: () => PLAYLIST, fromStep: st => playlistBy(st.id),
  search: { placeholder: "Type a song or artist…", render: suggestion, empty: "Not in the pool. Only songs at least two of you have saved are in it." },
  close: (a, b) => a.lead === b.lead ? "right artist" : "", label: songLabel,
  answer: (a, info) => ({ art: info && info.art, body: [
    h("div", { class: "answer-name" }, a.t),
    h("div", { class: "answer-hint" }, `${a.a}${a.al ? ` · ${a.al}` : ""}${a.y ? ` (${a.y})` : ""}`),
    h("div", { class: "who" }, h("span", { class: "who-label" }, `In ${a.p.length} playlists:`), ...a.p.map(i => h("span", { class: "chip on" }, PEOPLE[i]))),
    links([`https://open.spotify.com/track/${a.id}`, "Open in Spotify"], info && [info.link, `Open on ${info.via}`])] }),
  stage: X.clipStage(s => s), top: g => g.unlimited && peopleFilter(), bottom: () => partyPanel(), help: openHelp,
});

/* ---------- hits: Billboard's year-end Hot 100, every year since 2005 ---------- */
const inYears = (pref, pool) => () => { const [from, to] = prefs()[pref] || [0, 9999], some = pool.filter(s => s.years.some(([y]) => y >= from && y <= to)); return some.length ? some : pool; };
const ranks = (a, what) => a.years.map(([y, r]) => `No. ${r} ${what} of ${y}`).join(" · ");
if (D.hits) {
  const HITS = D.hits.list.map(([t, a, years, dz, it], i) => ({ t, a, years, dz, it, key: norm(`${t} ${a}`), i, lead: lead(a) })).filter(s => s.dz || s.it)
    .map(s => ({ ...s, sort: Math.min(...s.years.map(y => y[1])), terms: [norm(s.t), norm(s.a), s.key] })).sort((a, b) => a.key < b.key ? -1 : 1);
  const by = byKey(HITS), pool = inYears("hitYears", HITS);
  add("hits", "Hits", {
    accent: "#ffb52e", title: "Name that hit", share: "Hits",
    sub: () => `${HITS.length.toLocaleString()} songs from Billboard's top 100 of every year from ${D.hits.from} to ${D.hits.to}, minus country artists. Six tries; the clip gets longer every time.`,
    texts: { next: "Next song", nextIn: "Next hit in", dropped: "A new daily hit just dropped", stats: "Hits stats" },
    pool, daily: dailyFrom(HITS, "hits"), saved: rec => by(rec.answer), items: () => HITS, fromStep: st => by(st.id),
    search: { placeholder: "Type a song or artist…", render: suggestion, empty: "Not in the pool: it has to be on a year-end chart, and country artists are out." },
    close: (a, b) => a.lead === b.lead ? "right artist" : "", label: songLabel,
    hints: [{ after: 3, label: "Year it charted", value: s => s.years.map(y => y[0]).join(", ") }],
    answer: (a, info) => ({ art: info && info.art, body: [h("div", { class: "answer-name" }, a.t), h("div", { class: "answer-hint" }, a.a), h("div", { class: "answer-hint" }, ranks(a, "song")),
      links([`https://open.spotify.com/search/${encodeURIComponent(`${a.t} ${a.a}`)}`, "Find in Spotify"], info && [info.link, `Open on ${info.via}`])] }),
    stage: X.clipStage(s => s), top: g => g.unlimited && yearFilter("hitYears", D.hits, pool, "songs"), bottom: () => partyPanel(), help: openHelp,
  });
}

/* ---------- album covers: the biggest albums of each year ---------- */
const coverUrl = (a, px) => /^http/.test(a.art) ? a.art : `https://cdn-images.dzcdn.net/images/cover/${a.art}/${px}x${px}-000000-80-0-0.jpg`;
if (D.albums) {
  const ALBUMS = D.albums.list.map(([t, a, years, dz, art]) => ({ t, a, years, dz, art, key: norm(`${t} ${a}`), lead: lead(a), sort: Math.min(...years.map(y => y[1])) }))
    .map(s => ({ ...s, terms: [norm(s.t), norm(s.a), s.key] })).sort((a, b) => a.key < b.key ? -1 : 1);
  const by = byKey(ALBUMS), pool = inYears("albumYears", ALBUMS), BIG = ALBUMS.filter(a => a.sort <= D.albums.dailyTop);
  add("albums", "Album covers", {
    accent: "#ff6fae", title: "Name that album", share: "Albums",
    sub: () => `The top ${D.albums.top} albums of every year from ${D.albums.from} to ${D.albums.to} (${ALBUMS.length} in all). The daily sticks to each year's top ${D.albums.dailyTop}. Six tries; the cover gets sharper every time.`,
    texts: { next: "Next album", nextIn: "Next cover in", dropped: "A new daily cover just dropped", stats: "Album cover stats" },
    pool, daily: dailyFrom(BIG, "albums"), saved: rec => by(rec.answer), items: () => ALBUMS, fromStep: st => by(st.id),
    search: { placeholder: "Type an album or artist…", render: suggestion, empty: "Not on any of the year-end charts." },
    close: (a, b) => a.lead === b.lead && !/^(soundtrack|various)/.test(a.lead) ? "right artist" : "", label: songLabel,
    hints: [{ after: 3, label: "Year it charted", value: s => s.years.map(y => y[0]).join(", ") }],
    answer: a => ({ art: coverUrl(a, 500), body: [h("div", { class: "answer-name" }, a.t), h("div", { class: "answer-hint" }, a.a), h("div", { class: "answer-hint" }, ranks(a, "album")), a.dz ? links([`https://www.deezer.com/album/${a.dz}`, "Open on Deezer"]) : null] }),
    stage: X.coverStage(a => coverUrl(a, 500)), top: g => g.unlimited && yearFilter("albumYears", D.albums, pool, "albums"), help: openHelp,
  });
}

/* ---------- filters for Unlimited ---------- */
function peopleFilter() {
  const sel = new Set(prefs().songPeople || []), pool = () => { const f = [...sel]; return f.length ? PLAYLIST.filter(s => s.p.some(i => f.includes(i))) : PLAYLIST; };
  const note = h("span", { class: "filter-note" }), count = () => { note.textContent = `${pool().length.toLocaleString()} songs`; };
  count();
  return h("div", { class: "people-filter" }, h("span", { class: "filter-label" }, "Only songs saved by:"), ...PEOPLE.map((name, i) => h("button", { class: `chip${sel.has(i) ? " on" : ""}`, "aria-pressed": String(sel.has(i)), onclick: e => {
    if (sel.has(i)) sel.delete(i); else sel.add(i);
    prefs().songPeople = [...sel]; X.saveState(); count();
    e.currentTarget.classList.toggle("on"); e.currentTarget.setAttribute("aria-pressed", String(sel.has(i)));
  } }, name)), note);
}
function yearFilter(pref, data, pool, what) {
  const cur = prefs()[pref] || [data.from, data.to], note = h("span", { class: "filter-note" }), count = () => { note.textContent = `${pool().length.toLocaleString()} ${what}`; };
  const select = (k, label) => h("select", { class: "year-pick", "aria-label": label, onchange: e => {
    cur[k] = +e.target.value;
    if (cur[0] > cur[1]) { cur[1 - k] = cur[k]; selects[1 - k].value = String(cur[k]); }
    prefs()[pref] = cur.slice(); X.saveState(); count();
  } }, Array.from({ length: data.to - data.from + 1 }, (_, i) => data.from + i).map(y => h("option", { value: String(y), selected: y === cur[k] ? true : null }, y)));
  const selects = [select(0, "From year"), select(1, "To year")];
  count();
  return h("div", { class: "people-filter" }, h("span", { class: "filter-label" }, "Years:"), selects[0], "to", selects[1], note, h("span", { class: "filter-note" }, "(from the next one on)"));
}

/* ---------- party scoreboard (for streamed game nights) ---------- */
function partyPanel() {
  const P = prefs().party || (prefs().party = { players: PEOPLE.map(n => ({ n, s: 0 })), open: false });
  const body = h("div", { class: "party-body" });
  // One fixed column per player, in the order they were added, so nobody jumps around when a point
  // lands. The leader just gets highlighted.
  const change = fn => () => { fn(); X.saveState(); draw(); };
  const draw = () => {
    const top = Math.max(0, ...P.players.map(p => p.s));
    body.replaceChildren(
      h("div", { class: "party-cols" }, ...P.players.map((p, i) => h("div", { class: `party-col${top > 0 && p.s === top ? " lead" : ""}` },
        h("span", { class: "party-name", title: p.n }, p.n),
        h("b", { class: "party-score" }, p.s),
        h("div", { class: "party-btns" },
          h("button", { class: "btn small", "aria-label": `Take a point from ${p.n}`, onclick: change(() => { p.s = Math.max(0, p.s - 1); }) }, "−"),
          h("button", { class: "btn small primary", "aria-label": `Give ${p.n} a point`, onclick: change(() => { p.s++; }) }, "+1")),
        h("button", { class: "link-btn party-remove", "aria-label": `Remove ${p.n}`, onclick: change(() => { P.players.splice(i, 1); }) }, "remove")))),
      h("form", { class: "party-add", onsubmit: e => { e.preventDefault(); const v = e.target.elements.pname.value.trim(); if (v) change(() => { P.players.push({ n: v, s: 0 }); })(); } },
        h("input", { name: "pname", id: "party-name", placeholder: "Add a player", "aria-label": "Player name", autocomplete: "off" }),
        h("button", { class: "btn small", type: "submit" }, "Add"),
        h("button", { class: "link-btn", type: "button", onclick: change(() => { P.players.forEach(p => { p.s = 0; }); }) }, "Reset scores")));
  };
  draw();
  return h("details", { class: "party", open: P.open ? true : null, ontoggle: e => { P.open = e.target.open; X.saveState(); } },
    h("summary", null, "Party scoreboard", h("span", null, "for game night on stream")), body);
}

function openHelp() {
  openModal("Songs",
    h("p", null, "Three daily games, six tries each. Yellow means you got the artist right but the wrong song or album."),
    h("h3", null, "Playlists"),
    h("p", null, `Press play and name the song. The first clip is one second; every wrong guess or skip unlocks more (1, 2, 4, 7, 11, then 16 seconds). The pool is every song in at least two people's exported Spotify playlists (${PEOPLE.join(", ")}), and the answer card shows whose.`),
    D.hits && h("h3", null, "Hits"),
    D.hits && h("p", null, `The same game with songs everyone's heard: Billboard's year-end Hot 100 for every year from ${D.hits.from} to ${D.hits.to}, minus country artists. After three misses you see the year it charted.`),
    D.albums && h("h3", null, "Album covers"),
    D.albums && h("p", null, "Name the album from its cover, which starts as a few coloured blocks and sharpens with every miss."),
    h("p", null, "Unlimited lets you pick whose songs or which years you get, and the party scoreboard keeps points when you're playing together on stream. Clips are 30-second previews from Deezer and Apple Music."));
}

registerTab({
  id: "songs", label: "Songs", help: openHelp, home: () => GAMES[0].game.start({ unlimited: false }),
  route: id => { const g = GAMES.find(x => x.id === id); if (!g) return false; if (!g.game.live()) g.game.start({ unlimited: false }); return true; },
});
window.KAMEDLES_SONGS = Object.fromEntries(GAMES.map(g => [g.id, g.game]));
})();
