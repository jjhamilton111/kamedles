#!/usr/bin/env node
// Run this before every commit.
// 1. Stamps index.html's css and scripts with a version (?v=...), so a browser never mixes old and new files
//    after a deploy.
// 2. Bundles the site into single-file builds:
//      dist/index.html      — standalone page (open directly or host anywhere)
//      dist/artifact.html   — same content without the document skeleton, for publishing as a claude.ai artifact
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const root = path.join(__dirname, "..");
const read = p => fs.readFileSync(path.join(root, p), "utf8").replace(/\r\n/g, "\n");
const version = p => crypto.createHash("md5").update(read(p)).digest("hex").slice(0, 8);

let html = read("index.html").replace(/(src|href)="((?:js|css|data)\/[^"?]+)[^"]*"/g, (_, attr, file) => `${attr}="${file}?v=${version(file)}"`);
fs.writeFileSync(path.join(root, "index.html"), html);

html = html.replace(/<link rel="stylesheet" href="css\/style.css[^"]*">/, () => `<style>\n${read("css/style.css")}\n</style>`);
// An inlined file that contains "</script" or "<!--" (a quote, a song title...) would end the tag early
// and silently break the build, so refuse instead.
html = html.replace(/<script src="([^"?]+)[^"]*"><\/script>/g, (_, src) => {
  const js = read(src);
  if (/<\/script|<!--/i.test(js)) throw new Error(`${src} contains "</script" or "<!--"; it can't be inlined safely`);
  return `<script>\n${js}\n</script>`;
});

fs.mkdirSync(path.join(root, "dist"), { recursive: true });
fs.writeFileSync(path.join(root, "dist/index.html"), html);

const head = html.match(/<head>([\s\S]*?)<\/head>/)[1].replace(/<meta[^>]*>\s*/g, "");
const body = html.match(/<body>([\s\S]*?)<\/body>/)[1];
fs.writeFileSync(path.join(root, "dist/artifact.html"), head.trim() + "\n" + body.trim() + "\n");
console.log("built dist/index.html (%d KB) and dist/artifact.html", Math.round(html.length / 1024));
