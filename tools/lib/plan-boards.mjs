// One show's year of daily Connections boards, run as a worker by tools/build-connections.mjs.
import { parentPort, workerData } from "node:worker_threads";
import fs from "node:fs";
import vm from "node:vm";

const { slug, set, FROM, DAYS, file } = workerData, errors = [];
const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(file, "utf8"), ctx);
const gen = ctx.window.KConnGen, { norm } = gen;
let log = "";
const REST = [0, 8, 5, 3, 2, 1.2, 0.8]; // how tired a group is this many days after it was used
(() => {
  const rng = gen.mulberry32(gen.seedFor(slug, FROM)), n = set.groups.length, { apart } = gen.prepare(set);
  // 1. every set of four groups that can make a proper board (a random sample when there are too many)
  const combos = [];
  const test = ids => { let top = null; for (let k = 0; k < 6; k++) { const b = gen.deal(set, ids, k); if (b && (!top || gen.worth(b) > top)) top = gen.worth(b); } if (top != null) combos.push({ ids, worth: top }); };
  if (n > 40) { const tried = new Set(); for (let k = 0; k < 12000; k++) { const ids = gen.drawGroups(set, rng); const key = ids && ids.slice().sort((a, b) => a - b).join(); if (ids && !tried.has(key)) { tried.add(key); test(ids); } } }
  else for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (apart(a, b)) for (let c = b + 1; c < n; c++) if (apart(a, c) && apart(b, c)) for (let d = c + 1; d < n; d++) if (apart(a, d) && apart(b, d) && apart(c, d)) test([a, b, c, d]);
  if (combos.length < 60) return errors.push(combos.length + " workable group combinations (need 60+)");
  // 2. day by day, the board that's best and most rested
  const days = [], recent = [], uses = Array(n).fill(0), names = new Map(), stats = { again: 0, hidden: 0, herring: 0 };
  for (let day = 0; day < DAYS; day++) {
    const even = day * 4 / n, tired = uses.map((u, i) => Math.max(0, ...recent.map((b, k) => b.includes(i) ? REST[k + 1] : 0)) + (u - even) * 0.7);
    const tiredName = m => { const ago = day - (names.get(norm(m)) ?? -99); return ago < REST.length ? REST[ago] : 0; };
    let best = null;
    const ranked = combos.map(c => ({ c, v: c.worth - c.ids.reduce((s, i) => s + tired[i], 0) + rng() * 2 })).sort((x, y) => y.v - x.v);
    // the ten best combinations, or further down the list when none of those can be dealt
    for (let j = 0; j < ranked.length && (j < 10 || !best); j++) for (let k = 0, c = ranked[j]; k < 10; k++) {
      const seed = Math.floor(rng() * 9999), b = gen.deal(set, c.c.ids, seed); if (!b) continue;
      const v = gen.worth(b) + c.v - c.c.worth - b.tiles.reduce((s, m) => s + tiredName(m), 0) * 0.08;
      if (!best || v > best.v) best = { v, b, ids: c.c.ids, seed };
    }
    if (best.ids.some(i => recent[0] && recent[0].includes(i))) stats.again++;
    if (best.b.hidden) stats.hidden++; if (best.b.herrings) stats.herring++;
    for (const i of best.ids) uses[i]++; for (const m of best.b.tiles) names.set(norm(m), day);
    recent.unshift(best.ids); recent.length = Math.min(recent.length, REST.length - 1);
    days.push([...best.ids, best.seed]);
  }
  Object.assign(set, { from: FROM, days });
  // 3. play the plan back through the site's own code
  days.forEach((plan, k) => { const b = gen.dailyPuzzle(set, slug, FROM + k); if (!b || new Set(b.tiles.map(norm)).size !== 16 || plan.slice(0, 4).some(i => !b.groups.some(g => g.title === set.groups[i].title))) errors.push("day " + (FROM + k) + " doesn't play back"); });
  const pc = x => Math.round(100 * x / DAYS) + "%", most = Math.max(...uses), idle = uses.filter(u => !u).length;
  log = (slug.padEnd(13) + combos.length + " combinations | same group two days running " + pc(stats.again) + " | red herrings " + pc(stats.herring) + " | a hidden group " + pc(stats.hidden) + " | busiest: " + set.groups[uses.indexOf(most)].title + " " + pc(most) + (idle ? " | never used: " + set.groups.filter((g, i) => !uses[i]).map(g => g.title).join(", ") : ""));
})();
parentPort.postMessage({ slug, days: set.days, errors, log });
