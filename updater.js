"use strict";
/*
 * Updates the app in place: finds a newer version, unpacks it, and copies its files over this folder.
 * Kept: node_modules (the Electron runtime), update.json, logs, and your progress (stored in %APPDATA%).
 * Old files are copied to .backup/<version> first.
 *
 * Sources, checked in order:
 *  1. a newer exile-ledger-app*.zip in your Downloads folder (or next to this folder)
 *  2. a GitHub repository named in update.json: { "repo": "owner/name", "branch": "main" }
 *
 * Used by the app (main.js) and by update.bat when the app won't start.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const ROOT = __dirname;
const KEEP = new Set(["node_modules", ".git", ".backup", "dist", ".needs-install"]);
const KEEP_RE = /^exile-ledger-.*\.txt$|\.part$/;

function readJSON(f) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { return null; } }
function current() { return (readJSON(path.join(ROOT, "package.json")) || {}).version || "0.0.0"; }
function config() { return Object.assign({ repo: "", branch: "main" }, readJSON(path.join(ROOT, "update.json")) || {}); }

function newer(a, b) { /* is version a newer than b? */
  const pa = String(a).split(".").map((x) => parseInt(x, 10) || 0), pb = String(b).split(".").map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0); }
  return false;
}

function unzip(zip, dest) {
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  let r = spawnSync("tar", ["-xf", zip, "-C", dest], { stdio: "pipe" });
  if (r.status === 0) return;
  if (process.platform === "win32") {
    r = spawnSync("powershell", ["-NoProfile", "-Command", "Expand-Archive -Force -LiteralPath $env:EL_ZIP -DestinationPath $env:EL_DEST"],
      { stdio: "pipe", env: Object.assign({}, process.env, { EL_ZIP: zip, EL_DEST: dest }) });
  } else {
    r = spawnSync("unzip", ["-q", "-o", zip, "-d", dest], { stdio: "pipe" });
  }
  if (r.status !== 0) throw new Error("Could not unzip " + path.basename(zip) + ": " + String(r.stderr || "").slice(0, 300));
}

/* the folder inside the unpacked zip that holds the app */
function findAppDir(dir, depth) {
  const pkg = readJSON(path.join(dir, "package.json"));
  if (pkg && pkg.name === "exile-ledger" && fs.existsSync(path.join(dir, "main.js"))) return dir;
  if ((depth || 0) >= 2) return null;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory() && !KEEP.has(e.name)) { const f = findAppDir(path.join(dir, e.name), (depth || 0) + 1); if (f) return f; }
  }
  return null;
}

function tmpDir(tag) { return path.join(os.tmpdir(), "exile-ledger-update-" + tag + "-" + process.pid); }

/* ---------- source 1: zips in Downloads ---------- */
function zipCandidates() {
  const dirs = [path.join(os.homedir(), "Downloads"), path.dirname(ROOT)];
  const out = [];
  dirs.forEach((d) => {
    let list = [];
    try { list = fs.readdirSync(d); } catch (e) { return; }
    list.filter((f) => /^exile-ledger-app.*\.zip$/i.test(f)).forEach((f) => {
      const p = path.join(d, f);
      try { out.push({ path: p, mtime: fs.statSync(p).mtimeMs }); } catch (e) {}
    });
  });
  return out.sort((a, b) => b.mtime - a.mtime).slice(0, 5);
}
const zipCache = new Map(); /* path+mtime -> version, so we don't unzip the same file every check */
function zipVersion(z) {
  const key = z.path + ":" + z.mtime;
  if (zipCache.has(key)) return zipCache.get(key);
  let v = null;
  const t = tmpDir("probe");
  try { unzip(z.path, t); const d = findAppDir(t); if (d) v = readJSON(path.join(d, "package.json")).version; } catch (e) {}
  fs.rmSync(t, { recursive: true, force: true });
  zipCache.set(key, v);
  return v;
}

/* ---------- source 2: GitHub ---------- */
async function githubVersion(cfg, fetchFn) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(cfg.repo || "")) return null;
  const url = "https://raw.githubusercontent.com/" + cfg.repo + "/" + (cfg.branch || "main") + "/package.json";
  const r = await fetchFn(url, { headers: { "User-Agent": "exile-ledger-updater", "Cache-Control": "no-cache" } });
  if (!r.ok) throw new Error("GitHub answered " + r.status + " for " + cfg.repo);
  return (await r.json()).version || null;
}
async function githubZip(cfg, fetchFn, out) {
  const url = "https://codeload.github.com/" + cfg.repo + "/zip/refs/heads/" + (cfg.branch || "main");
  const r = await fetchFn(url, { headers: { "User-Agent": "exile-ledger-updater" } });
  if (!r.ok) throw new Error("GitHub answered " + r.status + " when downloading the update");
  fs.writeFileSync(out, Buffer.from(await r.arrayBuffer()));
}

/* ---------- check ---------- */
async function check(opts) {
  opts = opts || {};
  const have = current(), cfg = config(), found = [];
  for (const z of zipCandidates()) {
    const v = zipVersion(z);
    if (v && newer(v, have)) { found.push({ source: "zip", version: v, path: z.path, label: path.basename(z.path) }); break; }
  }
  if (cfg.repo && opts.github !== false) {
    try {
      const v = await githubVersion(cfg, opts.fetch || fetch);
      if (v && newer(v, have)) found.push({ source: "github", version: v, label: "GitHub " + cfg.repo });
    } catch (e) { if (!found.length) return { current: have, update: null, error: e.message, repo: cfg.repo }; }
  }
  found.sort((a, b) => (newer(a.version, b.version) ? -1 : newer(b.version, a.version) ? 1 : 0));
  return { current: have, update: found[0] || null, repo: cfg.repo };
}

/* ---------- apply ---------- */
function copyOver(src, dst, backup, changed) {
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (KEEP.has(e.name) || KEEP_RE.test(e.name)) continue;
    if (e.name === "update.json" && dst === ROOT && config().repo) continue; /* keep the repo you set */
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) { fs.mkdirSync(d, { recursive: true }); copyOver(s, d, backup && path.join(backup, e.name), changed); continue; }
    const buf = fs.readFileSync(s);
    let old = null;
    try { old = fs.readFileSync(d); } catch (er) {}
    if (old && old.equals(buf)) continue;
    if (old && backup) { fs.mkdirSync(backup, { recursive: true }); fs.writeFileSync(path.join(backup, e.name), old); }
    fs.writeFileSync(d, buf);
    changed.push(path.relative(ROOT, d));
  }
}
async function apply(update, opts) {
  opts = opts || {};
  const log = opts.log || (() => {});
  const work = tmpDir("apply");
  fs.rmSync(work, { recursive: true, force: true });
  fs.mkdirSync(work, { recursive: true });
  try {
    let zip = update.path;
    if (update.source === "github") {
      zip = path.join(work, "update.zip");
      log("Downloading from GitHub…");
      await githubZip(config(), opts.fetch || fetch, zip);
    }
    log("Unpacking " + path.basename(zip) + "…");
    const out = path.join(work, "x");
    unzip(zip, out);
    const dir = findAppDir(out);
    if (!dir) throw new Error("That zip doesn't contain Exile Ledger.");
    const next = readJSON(path.join(dir, "package.json")), prev = readJSON(path.join(ROOT, "package.json")) || {};
    if (!newer(next.version, prev.version || "0.0.0") && !opts.force) throw new Error("Version " + next.version + " isn't newer than " + prev.version + ".");
    const depsChanged = JSON.stringify(next.devDependencies || {}) !== JSON.stringify(prev.devDependencies || {}) ||
      JSON.stringify(next.dependencies || {}) !== JSON.stringify(prev.dependencies || {});
    const changed = [];
    copyOver(dir, ROOT, path.join(ROOT, ".backup", String(prev.version || "old")), changed);
    if (depsChanged) fs.writeFileSync(path.join(ROOT, ".needs-install"), next.version);
    log("Updated to " + next.version + " (" + changed.length + " files changed).");
    return { ok: true, version: next.version, from: prev.version, changed: changed, needsInstall: depsChanged };
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

module.exports = { check, apply, current, config, newer, findAppDir, zipCandidates };

/* command line: node updater.js  (used by update.bat) */
if (require.main === module) {
  (async () => {
    const force = process.argv.includes("--force");
    console.log("Exile Ledger " + current() + " in " + ROOT);
    const r = await check();
    if (r.error) console.log("GitHub check failed: " + r.error);
    if (!r.update) {
      console.log("No newer version found.");
      console.log("Put the new exile-ledger-app.zip in your Downloads folder" + (r.repo ? "" : ", or add a GitHub repo to update.json,") + " and run this again.");
      process.exit(force ? 0 : 2);
    }
    console.log("Found " + r.update.version + " (" + r.update.label + ").");
    const a = await apply(r.update, { log: console.log });
    if (a.needsInstall) console.log("This version needs new packages. start.bat installs them on the next start.");
    process.exit(0);
  })().catch((e) => { console.error("[PROBLEM] " + e.message); process.exit(1); });
}
