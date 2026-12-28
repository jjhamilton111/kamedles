// Plays every tab in a real browser and returns a report. No installs needed: serve the folder
// (python -m http.server 8123), open it, and run this in the console:
//   await (await import("/test/play.js")).run()
// It plays today's dailies too, so your saved progress is put back at the end.
const sleep = ms => new Promise(r => setTimeout(r, ms));
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
async function until(test, what, ms = 12000) {
  const end = Date.now() + ms;
  for (;;) { const v = test(); if (v) return v; if (Date.now() > end) throw new Error(`timed out: ${what}`); await sleep(40); }
}
const go = async hash => { location.hash = hash; await sleep(80); };
const click = text => {
  const b = $$("button").find(x => x.textContent.trim().startsWith(text) && !x.disabled);
  if (!b) throw new Error(`no "${text}" button`);
  b.click();
};

// One six-tries game: skip, wrong guess, right answer, reload; then lose an unlimited one.
async function sixTries(hash, api, pick) {
  await go(hash);
  const g = await until(() => api.game, `${hash} to start`);
  await until(() => api.game.info || api.game.failed, `${hash} media`, 20000);
  if (api.game.failed) throw new Error("today's clip or cover didn't load");
  if (hash !== "albums") { $(".play-btn").click(); await sleep(400); }
  click("Skip");
  if (api.game.steps.length !== 1) throw new Error("skip didn't count");
  const type = async item => {
    const input = $("#guess"), { query, label } = pick.text(item);
    input.value = query; input.dispatchEvent(new Event("input"));
    const hit = $$(".sug").find(b => b.textContent.includes(label));
    if (!hit) throw new Error(`"${query}" isn't suggested`);
    hit.click(); await sleep(30);
  };
  await type(pick.wrong(g.answer));
  if (api.game.steps.length !== 2 || api.game.solved) throw new Error("wrong guess mishandled");
  await type(pick.right(g.answer));
  if (!api.game.solved) throw new Error("right answer not accepted");
  await until(() => $(".result .answer-name"), "result card");
  if ($$(".att.ok").length !== 1 || $$(".att.skip").length !== 1) throw new Error("attempt rows wrong");
  api.start({ unlimited: false });
  if (!api.game.solved || api.game.answer !== g.answer) throw new Error("daily not restored after reload");
  api.start({ unlimited: true });
  await until(() => api.game.info || api.game.failed, `${hash} unlimited media`, 20000);
  for (let i = 0; i < 5; i++) { click("Skip"); await sleep(15); }
  click("Give up"); await sleep(20);
  $$(".btn.primary").find(b => b.textContent === "Give up").click();
  if (!api.game.gaveUp || !$(".result")) throw new Error("losing didn't end the game");
  api.start({ unlimited: false });
}

export async function run() {
  const S = window.SHD.S, saved = localStorage.getItem("kamedles.v1"), before = JSON.parse(JSON.stringify(S)), errors = [], report = [];
  const onError = e => errors.push(e.message || String(e.reason));
  addEventListener("error", onError); addEventListener("unhandledrejection", onError);
  const refill = (box, from) => { for (const k of Object.keys(S[box])) delete S[box][k]; Object.assign(S[box], from); };
  refill("games", {}); refill("stats", {});
  const check = async (name, fn) => {
    const n = errors.length;
    try { const note = await fn(); if (errors.length > n) throw new Error(errors.slice(n).join("; ")); report.push(`ok    ${name}${note ? ` (${note})` : ""}`); }
    catch (e) { report.push(`FAIL  ${name}: ${e.message}`); }
  };

  await check("Characters: every show opens in every mode", async () => {
    let n = 0;
    for (const id of window.DLE.order) {
      await go(id);
      for (const mode of $$('.seg[aria-label="Mode"] button').map(b => b.textContent)) { click(mode); await sleep(10); if (!$("#guess")) throw new Error(`${id} ${mode}`); n++; }
    }
    return `${n} boards`;
  });
  await check("Characters: solve one", async () => {
    await go("naruto"); click("Classic"); await sleep(20);
    const input = $("#guess");
    input.value = window.KAMEDLES.game.answer.name; input.dispatchEvent(new Event("input"));
    $(".guess-form").requestSubmit(); await sleep(900);
    if (!window.KAMEDLES.game.solved) throw new Error("not solved");
  });
  for (const slug of window.DLE.episodes.order) await check(`Episodes: ${slug}`, async () => {
    await go(`ep-${slug}`);
    const g = window.KAMEDLES_EP.game;
    $$(".ep-group")[g.answer.g].click();
    $$(".ep-pick").find(b => b.textContent.includes(g.answer.title)).click();
    click("Guess"); await sleep(900);
    if (!g.solved || !$(".result")) throw new Error("not solved");
  });
  for (const [id, api] of Object.entries(window.KAMEDLES_SONGS)) await check(`Songs: ${id}`, () => sixTries(id, api, {
    text: x => ({ query: `${x.t} ${x.a}`, label: x.t }), right: a => a, wrong: a => api.items().find(x => x !== a && x.lead !== a.lead) }));
  const op = window.KAMEDLES_OP;
  await check("Openings", () => sixTries("openings", op.api, { text: s => ({ query: s.name, label: s.name }), right: t => t.show, wrong: t => op.SHOWS.find(s => s !== t.show) }));
  for (const slug of window.DLE.connections.order) await check(`Connections: ${slug}`, async () => {
    await go(`conn-${slug}`);
    const g = window.KAMEDLES_CONN.game, tile = t => $$(".conn-tile").find(b => b.dataset.tile === t).click();
    const [a, b] = g.puzzle.groups;
    for (const t of [...a.members.slice(0, 2), ...b.members.slice(0, 2)]) tile(t);
    click("Submit"); await sleep(500);
    for (const t of g.selected.slice()) tile(t);
    for (const group of g.puzzle.groups) { for (const t of group.members) tile(t); click("Submit"); }
    await sleep(600);
    if (g.solved.length !== 4 || !$(".result")) throw new Error("not solved");
  });
  await check("Phone width: no sideways scrolling", async () => {
    if (innerWidth > 500) return "skipped, window is wide";
    for (const id of ["", "songs", "hits", "albums", "openings", "episodes", "connections", "conn-music", "naruto"]) {
      await go(id);
      if (document.documentElement.scrollWidth > innerWidth) throw new Error(id || "home");
    }
  });

  removeEventListener("error", onError); removeEventListener("unhandledrejection", onError);
  for (const box of ["games", "stats", "prefs"]) refill(box, before[box]);
  if (saved == null) localStorage.removeItem("kamedles.v1"); else localStorage.setItem("kamedles.v1", saved);
  return report;
}
