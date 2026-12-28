/* Kamedles — the six-tries game every music tab runs on: playlists, hits, openings (a growing clip) and
   album covers (a sharpening picture). Each tab passes what's different about it as `cfg`:
     hash, tab, accent, statKey, recKey(day)      where it lives and where its saves go
     title, sub(), share, texts                   words on the page (texts: next, nextIn, dropped, stats, back)
     pool(), daily(day)                           what Unlimited draws from, and the answer for a day
     saved(rec), saveAs(answer)                   a saved daily's answer, and how to store it
     items(), search                              what can be guessed, and the search box's options
     toStep(item), fromStep(step)                 how a guess is stored
     right(item, answer), close(item, answer)     correct? / the yellow label ("right artist"), or ""
     label(item), hints, answer(answer, info)     attempt text, unlockable hints, the answer card
     stage                                        X.clipStage(...) or X.coverStage(...)
     top(game), bottom(game), help                extra panels and the help text */
(() => {
"use strict";
const X = window.SHD;
if (!X) return;
const { h, toast, openModal, dayIndex, fmtDay, fmtCountdown, msToMidnight, norm, plural, setAccent, setHash, topBar, app } = X;
const TRIES = 6;
const prefs = () => X.S.prefs;

X.sixTries = cfg => {
  let game = null, ui = {}, ticker = null;
  const over = () => game.solved || game.gaveUp;
  const live = () => !!(game && ui.board && ui.board.isConnected);
  const stage = cfg.stage({ get game() { return game; }, over, skip: () => step({ k: "skip" }) });

  function start(opts = {}) {
    stage.stop();
    const unlimited = opts.unlimited != null ? opts.unlimited : !!(game && game.unlimited), day = dayIndex();
    let answer, rec = null;
    if (unlimited) { const pool = cfg.pool(); do { answer = pool[Math.floor(Math.random() * pool.length)]; } while (pool.length > 1 && opts.avoid === answer); }
    else {
      rec = X.S.games[cfg.recKey(day)] || null;
      answer = rec && cfg.saved(rec);
      if (!answer) { rec = null; answer = cfg.daily(day); } // nothing saved, or its answer has left the pool
    }
    game = { unlimited, day, answer, steps: rec ? rec.steps.slice() : [], solved: !!(rec && rec.solved), gaveUp: !!(rec && rec.gaveUp), info: null, failed: false };
    setAccent(null); document.documentElement.style.setProperty("--accent", cfg.accent);
    setHash(cfg.hash);
    render();
    const g = game;
    stage.load(answer).then(info => { if (game !== g) return; g.info = info; g.failed = !info; stage.draw(); if (over()) showResult(false); });
  }
  function persist() {
    if (game.unlimited) return;
    const S = X.S;
    S.games[cfg.recKey(game.day)] = { answer: cfg.saveAs(game.answer), steps: game.steps, solved: game.solved, gaveUp: game.gaveUp };
    if (over()) X.recordResult(cfg.statKey, game.day, game.solved, game.steps.length);
    X.saveState();
  }
  function step(st) {
    if (!game || over()) return;
    game.steps.push(st);
    if (st.k === "guess" && cfg.right(cfg.fromStep(st), game.answer)) game.solved = true;
    else if (game.steps.length >= TRIES) game.gaveUp = true;
    persist();
    if (over()) stage.stop();
    stage.draw(); drawAttempts(); drawHints();
    if (over()) return showResult(true);
    if (st.k === "skip") stage.skipped(); else ui.form.input.focus({ preventScroll: true });
  }

  /* ---------- page ---------- */
  function render() {
    X.stopTicker(); stopTicker();
    ui = {};
    const tab = (label, on, unlimited) => h("button", { role: "tab", "aria-selected": String(on), onclick: () => start({ unlimited }) }, label);
    ui.form = X.searchBox({ ...cfg.search, items: cfg.items, exclude: () => new Set(game.steps.filter(s => s.k === "guess").map(s => (cfg.fromStep(s) || {}).key)), onPick: it => step(cfg.toStep(it)) });
    ui.hints = h("div", { class: "hints" }); ui.attempts = h("div", { class: "attempts" }); ui.result = h("div", { class: "result-host" });
    ui.board = h("section", { class: "board song-board", "aria-live": "polite" }, stage.el(), ui.form, ui.result, cfg.hints && ui.hints, ui.attempts);
    app.replaceChildren(...[
      topBar({ tab: cfg.tab, stats: openStats, help: cfg.help }),
      cfg.switcher && cfg.switcher(),
      h("div", { class: "play-head" },
        h("div", null, h("h1", { class: "series-title" }, cfg.title), h("p", { class: "cutoff" }, cfg.sub())),
        h("div", { class: "daybadge" }, game.unlimited ? "Unlimited · practice" : `Daily #${game.day + 1} · ${fmtDay(game.day)}`)),
      h("div", { class: "controls" }, stage.controls && stage.controls(),
        h("div", { class: "seg small", role: "tablist", "aria-label": "Daily or unlimited" }, tab("Daily", !game.unlimited, false), tab("Unlimited", game.unlimited, true))),
      cfg.top && cfg.top(game), ui.board, cfg.bottom && cfg.bottom(game)].filter(Boolean));
    stage.draw(); drawAttempts(); drawHints();
    if (over()) showResult(false); else setTimeout(() => ui.form.input.focus({ preventScroll: true }), 50);
    ticker = setInterval(() => {
      if (!live()) return stopTicker();
      if (ui.countdown && ui.countdown.isConnected) ui.countdown.querySelector("b").textContent = fmtCountdown(msToMidnight());
      if (!game.unlimited && dayIndex() !== game.day) { toast(cfg.texts.dropped); start({ unlimited: false }); }
    }, 1000);
  }
  function stopTicker() { if (ticker) clearInterval(ticker); ticker = null; }
  const stateOf = st => {
    if (!st) return "empty"; if (st.k === "skip") return "skip";
    const it = cfg.fromStep(st);
    return cfg.right(it, game.answer) ? "ok" : it && cfg.close(it, game.answer) ? "part" : "bad";
  };
  function drawAttempts() {
    ui.attempts.replaceChildren(...Array.from({ length: TRIES }, (_, i) => {
      const st = game.steps[i], cls = stateOf(st), it = st && st.k === "guess" ? cfg.fromStep(st) : null;
      return h("div", { class: `att ${cls}` }, h("span", { class: "att-n" }, i + 1),
        ...(cls === "empty" ? [h("span", null, i === game.steps.length && !over() ? "…" : "")] : cls === "skip" ? [h("span", null, "Skipped")]
          : [h("span", { class: "att-name" }, it ? cfg.label(it) : "?"), h("span", { class: "att-tag" }, cls === "ok" ? "✓" : cls === "part" ? cfg.close(it, game.answer) : "✕")]));
    }));
  }
  function drawHints() {
    if (cfg.hints) ui.hints.replaceChildren(...cfg.hints.filter(x => x.value(game.answer)).map(x => (over() || game.steps.length >= x.after)
      ? h("div", { class: "hint open" }, h("span", { class: "hl" }, x.label), h("span", { class: "hv" }, x.value(game.answer)))
      : h("div", { class: "hint locked" }, h("span", { class: "hl" }, x.label), h("span", { class: "hv" }, `Unlocks after ${plural(x.after, "miss")}`))));
  }
  function showResult(animate) {
    const n = game.steps.length, actions = h("div", { class: "result-actions" });
    ui.form.hidden = true;
    const btn = (cls, text, onclick) => h("button", { class: cls, onclick }, text);
    if (game.unlimited) actions.append(btn("btn primary", cfg.texts.next, () => start({ unlimited: true, avoid: game.answer })), btn("btn", "Back to daily", () => start({ unlimited: false })));
    else {
      ui.countdown = h("span", { class: "countdown" }, `${cfg.texts.nextIn} `, h("b", null, fmtCountdown(msToMidnight())));
      actions.append(btn("btn primary", "Share result", share), btn("btn", "Unlimited", () => start({ unlimited: true })), ui.countdown);
    }
    const { art, body } = cfg.answer(game.answer, game.info);
    ui.result.replaceChildren(h("div", { class: "result", style: animate ? null : { animation: "none" } },
      h("h2", null, game.solved ? (n === 1 ? "First try. Wow." : n <= 3 ? "Called it." : "Got it!") : "It was…"),
      h("p", { class: "sub" }, game.solved ? `Solved on try ${n}${game.unlimited ? "" : ` · Daily #${game.day + 1}`}` : "Out of tries"),
      h("div", { class: "answer song-answer" },
        art ? h("img", { class: "album-art", src: art, alt: "", referrerpolicy: "no-referrer" }) : h("span", { class: "album-art blank" }, "♪"), h("div", null, body)),
      actions));
  }
  function share() {
    const row = Array.from({ length: TRIES }, (_, i) => ({ empty: "⬜", skip: "⬛", ok: "🟩", part: "🟨", bad: "🟥" })[stateOf(game.steps[i])]).join("");
    const lines = [`${X.APP.name} ${cfg.share} #${game.day + 1}`, `${stage.icon}${row}`, stage.shareLine(game)];
    if (/^https?:/.test(location.protocol)) lines.push(location.href.split("#")[0] + `#${cfg.hash}`);
    X.shareOut(lines.filter(Boolean).join("\n"));
  }
  const openStats = () => X.openStatsFor(cfg.texts.stats, cfg.statKey, "Solved on try", Array.from({ length: TRIES }, (_, i) => [i + 1, stage.tryLabel(i)]));

  return { start, live, items: cfg.items, get game() { return game; } };
};

/* ---------- stage 1: a clip that grows from 1 to 16 seconds ---------- */
const SECONDS = [1, 2, 4, 7, 11, 16], MAX = SECONDS[TRIES - 1];
const FRESH_MS = 10 * 60 * 1000; // preview links expire after about 15 minutes
let jsonpSeq = 0;
function jsonp(url, ms = 9000) {
  return new Promise((resolve, reject) => {
    const cb = "__kdz" + (++jsonpSeq), sc = document.createElement("script");
    const done = (fn, v) => { clearTimeout(t); window[cb] = () => {}; sc.remove(); fn(v); };
    const t = setTimeout(() => done(reject, new Error("timeout")), ms);
    window[cb] = d => done(resolve, d);
    sc.onerror = () => done(reject, new Error("blocked"));
    sc.src = `${url}${url.includes("?") ? "&" : "?"}output=jsonp&callback=${cb}`;
    document.head.append(sc);
  });
}
const clips = {};
const base = s => norm(String(s).replace(/(\S.*?)\s*[([].*?[)\]]/g, "$1").replace(/\s+-\s+.*$/, ""));
const OTHER_VERSION = /\b(sped|slowed|nightcore|8d|remix|rmx|live|acoustic|instrumental|karaoke|cover|tribute|originally|made famous|lo-?fi|piano|orchestral|re-?recorded|taylor['’]?s version|stripped|sessions?|demo|workout|off vocal|inst)\b/i;
// { key, dz, it, t: title, a: artist, d: length in ms (when known) } -> { url, art, link, via }.
// Tries the stored Deezer track, then the stored Apple one. Labels pull previews now and then, so if both
// are gone it searches for the same title by the same artist, never a remix, live or cover version.
async function findClip(c) {
  const hit = clips[c.key];
  if (hit && Date.now() - hit.at < FRESH_MS) return hit;
  const sameLength = ms => !c.d || !ms || Math.abs(ms - c.d) <= Math.max(4000, c.d * 0.02);
  const lead = norm(String(c.a || "").split(/,| feat| & /i)[0]);
  const same = (title, artist, album) => lead && base(title) === base(c.t) && (String(artist).split(/[,/&]| x | and /i).map(norm).includes(lead) || (lead.includes(" ") && ` ${norm(artist)} `.includes(` ${lead} `))) && (OTHER_VERSION.test(c.t) || !OTHER_VERSION.test(`${title} ${album}`));
  const fromDeezer = d => d && d.preview && sameLength(d.duration * 1000) ? { url: d.preview, art: (d.album && (d.album.cover_xl || d.album.cover_big)) || "", link: d.link, via: "Deezer" } : null;
  const fromApple = r => r && r.previewUrl && sameLength(r.trackTimeMillis) ? { url: r.previewUrl, art: (r.artworkUrl100 || "").replace("100x100bb", "600x600bb"), link: r.trackViewUrl, via: "Apple Music" } : null;
  const appleJSON = async q => (await (await fetch(`https://itunes.apple.com/${q}&country=US`)).json()).results || [];
  const q = encodeURIComponent(`${lead} ${base(c.t)}`);
  const ways = [
    c.dz && (async () => fromDeezer(await jsonp(`https://api.deezer.com/track/${c.dz}`))),
    c.it && (async () => fromApple((await appleJSON(`lookup?id=${c.it}`))[0])),
    lead && (async () => ((await jsonp(`https://api.deezer.com/search?q=${q}&limit=25`)).data || []).filter(d => same(d.title, d.artist.name, d.album.title)).map(fromDeezer).find(Boolean)),
    lead && (async () => (await appleJSON(`search?term=${q}&entity=song&limit=25`)).filter(r => same(r.trackName, r.artistName, r.collectionName)).map(fromApple).find(Boolean)),
  ];
  for (const way of ways) if (way) try { const info = await way(); if (info) { info.at = Date.now(); return (clips[c.key] = info); } } catch (e) { /* try the next one */ }
  return null;
}
const volume = () => prefs().songVol != null ? prefs().songVol : 0.7;
const volumeWorks = (() => { try { const a = new Audio(); a.volume = 0.5; return a.volume === 0.5; } catch (e) { return false; } })(); // iPhones ignore it

X.clipStage = clipOf => ctx => {
  let audio = null, raf = 0, playing = false, askGiveUp = false, ui = {};
  const root = h("div", { class: "player" });
  const len = () => ctx.over() ? 30 : SECONDS[Math.min(ctx.game.steps.length, TRIES - 1)];
  const pad = n => String(Math.floor(n)).padStart(2, "0");
  function setPlaying(on) {
    playing = on;
    if (ui.btn) { ui.btn.classList.toggle("playing", on); ui.btn.setAttribute("aria-label", on ? "Pause" : `Play ${plural(len(), "second")}`); }
  }
  function stop() { cancelAnimationFrame(raf); if (audio) audio.pause(); setPlaying(false); }
  function progress(t) {
    const lim = len();
    ui.fill.style.width = `${Math.min(100, (Math.min(t, lim) / (ctx.over() ? 30 : MAX)) * 100)}%`;
    ui.time.textContent = `0:${pad(Math.min(t, lim))} / 0:${pad(lim)}`;
  }
  // timeupdate still fires with the screen off, when animation frames don't
  const enforce = () => { if (playing && ctx.game && audio.currentTime >= len()) { audio.pause(); setPlaying(false); } };
  document.addEventListener("visibilitychange", () => { if (document.hidden && playing) stop(); });
  // Play picks up where a pause left off, and starts over once the unlocked clip has run out. The limit is
  // read every frame, so unlocking more mid-play just lets the song keep going.
  async function play(fromStart) {
    const g = ctx.game;
    if (!g.info) return toast(g.failed ? "No preview for this one" : "Still loading the clip…");
    if (Date.now() - g.info.at > FRESH_MS) { const info = await findClip(clipOf(g.answer)); if (ctx.game !== g) return; if (info) g.info = info; }
    if (!audio || audio.dataset.src !== g.info.url) { if (audio) audio.pause(); audio = new Audio(g.info.url); audio.dataset.src = g.info.url; audio.preload = "auto"; audio.addEventListener("timeupdate", enforce); }
    audio.volume = volume();
    cancelAnimationFrame(raf);
    if (fromStart || audio.ended || audio.currentTime >= len() - 0.05) audio.currentTime = 0;
    try { await audio.play(); } catch (e) {
      setPlaying(false);
      if (e && e.name === "NotAllowedError") return toast("Tap play again — the browser blocked autoplay");
      g.info.at = 0; // probably an expired link: look it up again on the next tap
      return toast("Couldn't play the clip — tap play to try again");
    }
    if (ctx.game !== g) { audio.pause(); return; }
    setPlaying(true);
    const tick = () => {
      if (!root.isConnected) return stop();
      progress(audio.currentTime);
      if (audio.currentTime >= len() || audio.ended) { audio.pause(); setPlaying(false); progress(len()); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }
  function draw() {
    const g = ctx.game, over = ctx.over(), s = len(), n = g.steps.length, last = n >= TRIES - 1;
    ui.fill = h("div", { class: "bar-fill" }); ui.time = h("span", { class: "bar-time" });
    ui.btn = h("button", { class: "play-btn", onclick: () => playing ? stop() : play(false), disabled: !g.info }, h("span", { class: "tri" }));
    setPlaying(playing);
    progress(audio && g.info && audio.dataset.src === g.info.url ? audio.currentTime : 0);
    const ask = on => () => { askGiveUp = on; draw(); };
    const skip = over ? null : last && askGiveUp
      ? h("span", { class: "confirm-inline" }, h("span", null, g.unlimited ? "Reveal the answer?" : "This counts as a loss for today."),
          h("button", { class: "btn small", onclick: ask(false) }, "Keep going"), h("button", { class: "btn small primary", onclick: () => { askGiveUp = false; ctx.skip(); } }, "Give up"))
      : h("button", { class: "btn small", onclick: last ? ask(true) : ctx.skip }, last ? "Give up" : `Skip (+${SECONDS[n + 1] - SECONDS[n]}s)`);
    root.replaceChildren(...[
      h("div", { class: "player-row" }, ui.btn, h("div", { class: "bar" }, h("div", { class: "bar-unlocked", style: { width: `${over ? 100 : (s / MAX) * 100}%` } }), ui.fill,
        ...(over ? [] : SECONDS.map(x => h("i", { class: `bar-mark${x <= s ? " on" : ""}`, style: { left: `${(x / MAX) * 100}%` } })))), ui.time),
      h("div", { class: "player-actions" }, h("span", { class: "clip-label" }, over ? "Full 30-second preview" : `Clip: ${plural(s, "second")} · try ${n + 1} of ${TRIES}`), skip),
      g.failed ? h("p", { class: "player-note" }, "Couldn't load a preview for this one (it may be region-locked). Try Unlimited for another.") : !g.info ? h("p", { class: "player-note" }, "Loading clip…") : null].filter(Boolean));
  }
  return {
    icon: "🔊", stop() { stop(); audio = null; askGiveUp = false; }, draw, el: () => root,
    load: answer => findClip(clipOf(answer)),
    skipped: () => { if (!playing) play(true); }, // already playing: the longer limit lets it run on
    controls: () => volumeWorks && h("label", { class: "vol" }, "🔊", h("input", { type: "range", min: "0", max: "1", step: "0.05", value: String(volume()), "aria-label": "Volume",
      oninput: e => { prefs().songVol = +e.target.value; if (audio) audio.volume = +e.target.value; X.saveState(); } })),
    shareLine: g => g.solved ? `Got it in ${SECONDS[g.steps.length - 1]}s` : "Didn't get it",
    tryLabel: i => `${SECONDS[i]}s`,
  };
};

/* ---------- stage 2: a cover that starts as a few coloured blocks ---------- */
const BLOCKS = [6, 9, 13, 20, 32, 56];
X.coverStage = urlOf => ctx => {
  const canvas = h("canvas", { class: "cover-art", role: "img", "aria-label": "Pixelated album cover" });
  const note = h("span", { class: "clip-label" }), action = h("span"), root = h("div", { class: "player cover-stage" }, canvas, h("div", { class: "player-actions" }, note, action));
  let askGiveUp = false;
  function draw() {
    const g = ctx.game, over = ctx.over(), n = g.steps.length, last = n >= TRIES - 1, img = g.info && g.info.img;
    note.textContent = g.failed ? "Couldn't load this cover. Try Unlimited for another." : !img ? "Loading cover…" : over ? "Full cover" : `Try ${n + 1} of ${TRIES} · every miss sharpens it`;
    if (img) {
      const size = over ? img.naturalWidth : BLOCKS[Math.min(n, TRIES - 1)];
      // halve step by step, so every block is a true average of its area
      let src = img, w = img.naturalWidth;
      while (w / 2 > size) { w = Math.round(w / 2); const c = document.createElement("canvas"); c.width = c.height = w; c.getContext("2d").drawImage(src, 0, 0, w, w); src = c; }
      canvas.width = canvas.height = size;
      canvas.getContext("2d").drawImage(src, 0, 0, size, size);
      canvas.classList.toggle("sharp", over);
    }
    const ask = on => () => { askGiveUp = on; draw(); };
    action.replaceChildren(...(over ? [] : last && askGiveUp
      ? [h("button", { class: "btn small", onclick: ask(false) }, "Keep going"), " ", h("button", { class: "btn small primary", onclick: () => { askGiveUp = false; ctx.skip(); } }, "Give up")]
      : [h("button", { class: "btn small", onclick: last ? ask(true) : ctx.skip }, last ? "Give up" : "Skip")]));
  }
  return {
    icon: "💿", draw, el: () => root, stop() { askGiveUp = false; canvas.width = canvas.height = 1; }, skipped() {},
    load: answer => new Promise(resolve => { const img = new Image(); img.referrerPolicy = "no-referrer"; img.onload = () => resolve({ img }); img.onerror = () => resolve(null); img.src = urlOf(answer); }),
    shareLine: g => g.solved ? `Got it on try ${g.steps.length}` : "Didn't get it",
    tryLabel: i => String(i + 1),
  };
};
})();
