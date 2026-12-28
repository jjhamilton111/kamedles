/* Kamedles — Openings tab: name the show from its opening theme. Runs on js/tries.js. */
(() => {
"use strict";
const X = window.SHD, O = window.DLE && window.DLE.openings;
if (!X || !X.sixTries || !O) return;
const { h, openModal, seededShuffle, cyrb53, norm, plural, registerTab } = X;
const SHOWS = O.shows.map((s, i) => ({ ...s, i, key: i, terms: [norm(s.name), ...s.aliases.map(norm)], sort: i }));
const ALL = O.themes.map((t, i) => ({ ...t, i, show: SHOWS[t.s] }));
const THEMES = ALL.filter(t => t.dz || t.it); // the rest have no clip on either service right now
// The daily sticks to shows one of you rated plus openings a fair share of anime-quiz players
// recognise (AnisongDB's difficulty score); Unlimited uses everything.
const DAILY = THEMES.filter(t => t.show.rated || t.diff == null || t.diff >= 25);
const sameStudio = (a, b) => !!(a.studio && a.studio === b.studio);

const game = X.sixTries({
  tab: "openings", hash: "openings", accent: "#ff5fa2", statKey: "op", recKey: day => `op:${day}`,
  title: "Name that opening", share: "Openings",
  sub: () => `${plural(THEMES.length, "opening")} from ${plural(SHOWS.length, "show")}: popular anime, everything one of you rated on AniList, and your western shows' themes. Guess the show; the clip grows with every miss.`,
  texts: { next: "Next opening", nextIn: "Next opening in", dropped: "A new opening just dropped", stats: "Opening stats" },
  pool: () => THEMES,
  daily: day => { const n = DAILY.length; return seededShuffle(DAILY, cyrb53(`op|${Math.floor(day / n)}`) >>> 0)[((day % n) + n) % n]; },
  saved: rec => ALL[rec.answer] || null, saveAs: t => t.i,
  items: () => SHOWS, toStep: s => ({ k: "guess", show: s.i }), fromStep: st => SHOWS[st.show],
  search: { placeholder: "Type a show…", empty: "No show matches that.",
    render: s => h("span", { class: "sug-name" }, h("span", null, s.name), s.year ? h("span", { class: "alias" }, `${s.year}${s.studio ? ` · ${s.studio}` : ""}`) : null) },
  right: (s, t) => s === t.show, close: (s, t) => sameStudio(s, t.show) ? "same studio" : "", label: s => s.name,
  hints: [{ after: 2, label: "Aired", value: t => t.show.year }, { after: 4, label: "Studio", value: t => t.show.studio }],
  answer: (t, info) => ({ art: t.show.cover || (info && info.art), body: [
    h("div", { class: "answer-name" }, t.show.name),
    h("div", { class: "answer-hint" }, t.show.western ? "Theme song" : `${t.entry} · Opening ${t.n}`),
    h("div", { class: "answer-hint" }, `“${t.song}”${t.artist ? ` — ${t.artist}` : ""}`),
    info && info.link && h("div", { class: "song-links" }, h("a", { href: info.link, target: "_blank", rel: "noopener" }, `Open on ${info.via}`))] }),
  stage: X.clipStage(t => ({ key: `op${t.i}`, dz: t.dz, it: t.it, t: t.song, a: t.artist })),
  help: openHelp,
});

function openHelp() {
  openModal("Openings",
    h("p", null, "Press play and name the show the opening comes from. The first clip is one second; every wrong guess or skip unlocks more (1, 2, 4, 7, 11, then 16 seconds). Six tries."),
    h("p", null, "Yellow means you picked a show from the same studio. After two misses the year it aired unlocks, after four the studio."),
    h("p", null, "The pool is AniList's most popular anime plus everything one of you has rated there, and the theme songs of your cartoons and live-action shows. Sequels count as the same show, so Naruto Shippuden is just Naruto. The daily leans on songs most people recognise; Unlimited can pull anything."),
    h("p", null, "Opening lists come from AnisongDB; clips are Deezer and Apple Music previews of the full songs, so they can start partway into a song."));
}
registerTab({ id: "openings", label: "Openings", help: openHelp, home: () => game.start({ unlimited: false }),
  route: id => { if (id !== "openings") return false; if (!game.live()) game.start({ unlimited: false }); return true; } });
window.KAMEDLES_OP = { get game() { return game.game; }, api: game, THEMES, SHOWS };
})();
