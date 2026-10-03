#!/usr/bin/env node
// Checks every hotlinked picture the site uses: Portrait mode's full-body pictures (data/bodies.js) and the
// character portraits (data/images.js). Fandom answers a missing file with a 404 and a small grey placeholder
// that browsers happily display, so dead links look like a broken game rather than an error.
//   node tools/check-images.mjs [--bodies] [--portraits]   (both by default)
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { execFile } from "node:child_process";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const args = process.argv.slice(2);
const want = k => !args.length || args.includes(`--${k}`);
const load = f => { const ctx = { window: { DLE: {} } }; vm.runInNewContext(fs.readFileSync(path.join(root, "data", f), "utf8"), ctx); return ctx.window.DLE; };

const urls = [];
if (want("bodies")) for (const [s, m] of Object.entries(load("bodies.js").bodies)) for (const [id, p] of Object.entries(m)) {
  const [file, q] = p.split("?"); // same as portraitOf in js/app.js
  urls.push([`bodies ${s}/${id}`, `https://static.wikia.nocookie.net/${file}/revision/latest/scale-to-height-down/1600${q ? `?${q}` : ""}`]);
}
if (want("portraits")) for (const [s, m] of Object.entries(load("images.js").img)) for (const [id, u] of Object.entries(m)) urls.push([`portrait ${s}/${id}`, u]);

// HEAD requests through curl (Fandom rate-limits Node's fetch), a few at a time
const NULL = process.platform === "win32" ? "NUL" : "/dev/null";
const asBrowser = url => url.replace(/[^\x00-\x7F]/g, c => encodeURIComponent(c)); // browsers percent-encode "Chōji", curl doesn't
const status = url => new Promise(res => execFile("curl", ["-s", "-I", "-o", NULL, "-w", "%{http_code}", "-A", "KamedlesBuild/1.0", "--max-time", "20", asBrowser(url)],
  (err, out) => res(err ? "ERR" : String(out).trim())));
const bad = [];
let next = 0, done = 0;
async function worker() {
  while (next < urls.length) {
    const [label, url] = urls[next++];
    let code = "000";
    for (let t = 0; t < 3 && !/^(200|404|410)$/.test(code); t++) code = await status(url);
    if (code !== "200") bad.push(`${code}  ${label}  ${url}`);
    if (++done % 200 === 0) process.stderr.write(`  ${done}/${urls.length}\n`);
  }
}
await Promise.all(Array.from({ length: 8 }, worker));
console.log(`checked ${urls.length} pictures: ${bad.length ? `${bad.length} broken` : "all fine"}`);
for (const b of bad.sort()) console.log("  " + b);
process.exitCode = bad.length ? 1 : 0;
