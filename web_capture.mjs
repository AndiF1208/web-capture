#!/usr/bin/env node
// web-capture: render pages at phone and desktop width in light and dark mode with Playwright,
// save full-page screenshots and a JSON report (axe-core accessibility violations, horizontal overflow, title, status).
import { createRequire } from "node:module";
import { parseArgs } from "node:util";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);
const axePath = require.resolve("axe-core/axe.min.js");
const VIEWPORTS = [[390, 844], [1280, 800]];
const SCHEMES = ["light", "dark"];
const usage = `usage: web-capture <url-or-directory> [path...] [--out <dir>]
  <url-or-directory>  http(s) base URL, or a local build folder (served on 127.0.0.1)
  [path...]           page paths to capture, default "/"
  --out, -o <dir>     output folder, default ./web-capture-out`;
const fail = (msg) => { console.error(`${msg}\n${usage}`); process.exit(2); };

let args;
try {
  args = parseArgs({ allowPositionals: true, options: { out: { type: "string", short: "o", default: "web-capture-out" }, help: { type: "boolean", short: "h" } } });
} catch (e) { fail(e.message); }
if (args.values.help) { console.log(usage); process.exit(0); }
const [target, ...rest] = args.positionals;
if (!target) fail("missing <url-or-directory>");
if (!args.values.out) fail("--out must not be empty");
const paths = rest.length ? rest : ["/"];

// Validate the target before anything is created on disk.
let base, root;
if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) {
  let u;
  try { u = new URL(target); } catch { fail("invalid URL"); }
  if (!["http:", "https:"].includes(u.protocol)) fail("only http and https URLs are supported");
  if (u.username || u.password) fail("base URL must not contain credentials");
  if (/[?#]/.test(target)) fail("base URL must not contain a query or fragment");
  base = (u.origin + u.pathname).replace(/\/+$/, "");
} else {
  try {
    if (!fs.statSync(target, { throwIfNoEntry: false })?.isDirectory()) fail(`not a URL or directory: ${target}`);
    root = fs.realpathSync(target);
  } catch (e) { fail(e.message); }
}
const out = path.resolve(args.values.out);
try { fs.mkdirSync(out, { recursive: true }); } catch (e) { console.error(`cannot create output folder ${out}: ${e.message}`); process.exit(2); }

const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".json": "application/json", ".wasm": "application/wasm" };
const inside = (p) => { const r = path.relative(root, p); return r === "" || (!r.startsWith("..") && !path.isAbsolute(r)); };

// Serve a file only if its real path (symlinks resolved) stays inside the real root.
function serve(req, res) {
  const send = (code, body, type) => { res.writeHead(code, type ? { "content-type": type } : {}); res.end(body); };
  if (req.headers.host !== `127.0.0.1:${req.socket.localPort}`) return send(403);
  try {
    const url = new URL(req.url, "http://localhost");
    const rel = decodeURIComponent(url.pathname);
    if (rel.includes("\0")) return send(400);
    let f = path.join(root, rel);
    if (!inside(f)) return send(404);
    const dir = fs.statSync(f, { throwIfNoEntry: false })?.isDirectory();
    if (dir) f = path.join(f, "index.html");
    if (!fs.statSync(f, { throwIfNoEntry: false })?.isFile() || !inside(fs.realpathSync(f))) return send(404);
    if (dir && !url.pathname.endsWith("/")) return res.writeHead(301, { location: base + url.pathname + "/" + url.search }).end();
    fs.readFile(f, (err, buf) => err ? send(500) : send(200, buf, types[path.extname(f).toLowerCase()] || "application/octet-stream"));
  } catch { send(400); }
}

let server;
if (root) {
  server = http.createServer(serve).listen(0, "127.0.0.1");
  await new Promise((r, j) => { server.on("listening", r); server.on("error", j); });
  base = `http://127.0.0.1:${server.address().port}`;
}

let browser;
try { browser = await chromium.launch({ chromiumSandbox: true }); } catch (e) { server?.close(); console.error(`cannot start Chromium with its sandbox (run: npx playwright install chromium; for sandbox errors see README): ${e.message.split("\n")[0]}`); process.exit(1); }
const results = [];
for (const [i, p] of paths.entries()) {
  const slug = (p.replace(/\W+/g, "_").replace(/^_+|_+$/g, "") || "root").slice(0, 60);
  for (const [vw, vh] of VIEWPORTS) for (const scheme of SCHEMES) {
    const url = base + (p.startsWith("/") ? p : `/${p}`);
    const r = { path: p, url, viewport: `${vw}x${vh}`, scheme };
    let page, deadline = performance.now() + 120_000;
    const timer = setTimeout(() => { deadline = 0; page?.close().catch(() => {}); }, 120_000);
    const expired = () => performance.now() >= deadline;
    const timeout = new Error("capture exceeded 120 seconds");
    try {
      page = await browser.newPage({ viewport: { width: vw, height: vh }, colorScheme: scheme });
      if (expired()) throw timeout;
      await page.addInitScript({ path: axePath });
      const resp = await page.goto(url, { waitUntil: "load" });
      await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
      r.status = resp?.status() ?? null;
      const title = await page.title();
      if (expired()) throw timeout;
      r.title = title;
      const shot = `${String(i + 1).padStart(2, "0")}_${slug}_${vw}_${scheme}.png`;
      await page.screenshot({ path: path.join(out, shot), fullPage: true });
      r.screenshot = shot;
      r.horizontal_overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      const { violations } = await page.evaluate(() => window.axe.run({ runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "best-practice"] }));
      if (!Array.isArray(violations)) throw new Error("malformed accessibility result");
      r.axe_violations = JSON.parse(JSON.stringify(violations.map((v) => ({ id: String(v.id), impact: v.impact, nodes: v.nodes.length, targets: v.nodes.slice(0, 5).map((n) => n.target) }))));
      if (expired()) throw timeout;
    } catch (e) {
      r.error = (expired() ? timeout : e).message.split("\n")[0];
    } finally { clearTimeout(timer); await page?.close().catch(() => {}); }
    results.push(r);
  }
}
await browser.close().catch(() => {});
server?.close();

for (const r of results) console.log([r.path, r.viewport, r.scheme, r.error ? `ERROR ${r.error}` : `${r.status}`,
  r.error ? "" : `axe ${r.axe_violations.map((v) => `${v.id}:${v.nodes}`).join(",") || "-"}${r.horizontal_overflow ? " OVERFLOW" : ""}`].join(" ").replace(/\p{Cc}/gu, ""));
process.exitCode = results.some((r) => r.error) ? 1 : 0;
try {
  fs.writeFileSync(path.join(out, "web_capture.json"), JSON.stringify({ base, axe: require("axe-core/package.json").version, results }, null, 1));
  console.log(`report: ${path.join(out, "web_capture.json")}`);
} catch (e) {
  console.error(`cannot write report: ${e.message}`);
  process.exitCode = 1;
}
