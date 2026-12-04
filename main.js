"use strict";
const { app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, dialog, nativeImage, shell, screen, net, clipboard } = require("electron");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { LogWatcher, findLog } = require("./logwatch");
const updater = require("./updater");

/* ---------- debug log ----------
 * Everything that goes wrong is written to:
 *   - exile-ledger-app-log.txt next to start.bat (path passed in EL_LOG by start.bat)
 *   - %APPDATA%\Exile Ledger\debug.log
 * Run start.bat with "debug" to also open the developer tools. */
const DEBUG = process.argv.includes("--debug") || process.env.EL_DEBUG === "1";
const SAFE = process.argv.includes("--safe") || process.env.EL_SAFE === "1";
const logFiles = [];
if (process.env.EL_LOG) logFiles.push(process.env.EL_LOG);
function logLine(level, ...parts) {
  const msg = parts.map((p) => (p instanceof Error ? (p.stack || p.message) : typeof p === "string" ? p : JSON.stringify(p))).join(" ");
  const line = "[" + new Date().toISOString() + "] " + level.padEnd(5) + " " + msg + os.EOL;
  try { process.stdout.write(line); } catch (e) {}
  for (const f of logFiles) { try { fs.appendFileSync(f, line); } catch (e) {} }
}
const log = { info: (...a) => logLine("INFO", ...a), warn: (...a) => logLine("WARN", ...a), error: (...a) => logLine("ERROR", ...a) };

function fatal(where, err) {
  log.error(where, err);
  const where2 = logFiles.length ? "\n\nDetails were saved to:\n" + logFiles.join("\n") : "";
  try { dialog.showErrorBox("Exile Ledger hit a problem", where + ":\n" + ((err && (err.stack || err.message)) || String(err)) + where2); } catch (e) {}
}
process.on("uncaughtException", (e) => fatal("Unexpected error", e));
process.on("unhandledRejection", (e) => fatal("Unexpected error (async)", e));

if (!app) {
  /* happens when ELECTRON_RUN_AS_NODE is set on the computer: Electron then behaves like plain Node */
  console.error("Electron started in Node mode (ELECTRON_RUN_AS_NODE is set). Clear that variable and start again.");
  process.exit(3);
}

log.info("Starting Exile Ledger", { electron: process.versions.electron, node: process.versions.node, chrome: process.versions.chrome, os: os.platform() + " " + os.release(), arch: process.arch, safe: SAFE, debug: DEBUG, dir: __dirname });
if (SAFE) { app.disableHardwareAcceleration(); log.info("Safe mode: graphics acceleration and transparency off"); }

if (!app.requestSingleInstanceLock()) {
  log.warn("Another Exile Ledger is already running, so this copy is closing. Look for its tray icon, or close electron.exe in Task Manager.");
  try { dialog.showErrorBox("Exile Ledger is already running", "Another copy is already open. Look for the gold diamond in the system tray (bottom right), or press Alt+Shift+G to show it.\n\nIf you can't find it, close electron.exe in Task Manager and start again."); } catch (e) {}
  app.exit(0);
}

const DATA = () => app.getPath("userData");
const STATE_FILE = () => path.join(DATA(), "state.json");
const SETTINGS_FILE = () => path.join(DATA(), "settings.json");

function readJSON(f, d) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { return d; } }
function writeJSON(f, o) {
  try {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f + ".tmp", JSON.stringify(o));
    fs.renameSync(f + ".tmp", f);
    return true;
  } catch (e) { return false; }
}

let settings = { logPath: null, bounds: null, locked: false, compact: true, opacity: 0.92, clipWatch: true };
let win = null, tray = null, watcher = null;
let lastLogStatus = { ok: false, path: null, msg: "Looking for Client.txt…" };
const SIZES = { compact: { width: 380, height: 560 }, full: { width: 620, height: 820 } };

function saveSettings() { writeJSON(SETTINGS_FILE(), settings); }

function icon() {
  /* small gold diamond drawn as a 32x32 RGBA bitmap so no image file is needed */
  const s = 32, buf = Buffer.alloc(s * s * 4);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const d = Math.abs(x - 15.5) + Math.abs(y - 15.5), i = (y * s + x) * 4;
    let a = 0;
    if (d <= 15) a = 255;
    const inner = d <= 6 || (d > 11 && d <= 15);
    buf[i] = inner ? 0x5c : 0x1c; buf[i + 1] = inner ? 0xa4 : 0x16; buf[i + 2] = inner ? 0xc9 : 0x13; buf[i + 3] = a; /* BGRA */
  }
  return nativeImage.createFromBitmap(buf, { width: s, height: s });
}

function send(ch, data) { if (win && !win.isDestroyed()) win.webContents.send(ch, data); }

function setLogStatus(st) { lastLogStatus = st; send("log:status", st); }

function startWatcher(p) {
  if (watcher) watcher.stop();
  watcher = null;
  const file = p || settings.logPath || findLog();
  if (!file || !fs.existsSync(file)) {
    setLogStatus({ ok: false, path: file || null, msg: "Client.txt not found. Choose it from your Path of Exile folder (logs\\Client.txt)." });
    return;
  }
  watcher = new LogWatcher(file, (events, history) => send("log:events", { events, history }));
  log.info("Reading game log:", file);
  if (watcher.start()) {
    settings.logPath = file; saveSettings();
    setLogStatus({ ok: true, path: file, msg: "Reading " + file });
  } else {
    setLogStatus({ ok: false, path: file, msg: "Could not open " + file });
  }
}

function setLocked(on) {
  settings.locked = !!on; saveSettings();
  if (!win) return;
  win.setIgnoreMouseEvents(settings.locked, { forward: true });
  win.setFocusable(!settings.locked);
  send("win:locked", settings.locked);
  buildTray();
}
function toggleShow() {
  if (!win) return;
  if (win.isVisible()) win.hide(); else { win.showInactive(); win.setAlwaysOnTop(true, "screen-saver"); }
  buildTray();
}
function setCompact(on) {
  settings.compact = !!on; saveSettings();
  if (!win) return;
  const b = win.getBounds(), sz = settings.compact ? SIZES.compact : SIZES.full;
  win.setBounds({ x: b.x + b.width - sz.width, y: b.y, width: sz.width, height: sz.height });
  send("win:compact", settings.compact);
}

function buildTray() {
  if (!tray) { tray = new Tray(icon()); tray.setToolTip("Exile Ledger"); tray.on("click", toggleShow); }
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: win && win.isVisible() ? "Hide  (Alt+Shift+G)" : "Show  (Alt+Shift+G)", click: toggleShow },
    { label: settings.locked ? "Unlock clicks  (Alt+Shift+L)" : "Lock clicks  (Alt+Shift+L)", click: () => setLocked(!settings.locked) },
    { label: settings.compact ? "Full view" : "Compact view", click: () => setCompact(!settings.compact) },
    { type: "separator" },
    { label: "Choose Client.txt…", click: pickLog },
    { type: "separator" },
    { label: "Quit Exile Ledger", click: () => app.quit() }
  ]));
}

async function pickLog() {
  const r = await dialog.showOpenDialog(win, {
    title: "Find Path of Exile's Client.txt (in the game folder, under logs)",
    properties: ["openFile"],
    filters: [{ name: "Client log", extensions: ["txt"] }]
  });
  if (r.canceled || !r.filePaths[0]) return lastLogStatus;
  startWatcher(r.filePaths[0]);
  return lastLogStatus;
}

/* ---------- gear: public character API ----------
 * Same data the official character page and Path of Building's import use. Needs the account's
 * Characters tab to be public (pathofexile.com > My Account > Privacy). */
const poeapi = require("./poeapi");
const lastFetch = { items: 0, passives: 0 };
const charCache = new Map(); /* account -> { at, list } so items + passives share one character lookup */
const poeFetch = (u, o) => net.fetch(u, o);
async function fetchGear(account, character, kind) {
  kind = kind === "passives" ? "passives" : "items";
  account = String(account || "").trim(); character = String(character || "").trim();
  if (!account) return { ok: false, code: "input", msg: "Enter your account name first." };
  const wait = 15000 - (Date.now() - lastFetch[kind]);
  if (wait > 0) return { ok: false, code: "soon", msg: "Synced a moment ago. Try again in " + Math.ceil(wait / 1000) + "s." };
  lastFetch[kind] = Date.now();
  let known = charCache.get(account);
  if (known && Date.now() - known.at > 5 * 60e3) known = null;
  if (!known) {
    const list = await poeapi.getCharacters(poeFetch, account);
    if (list.ok) charCache.set(account, { at: Date.now(), list }); else { known = null; }
    known = { list };
  }
  const r = await poeapi.getCharData(poeFetch, account, character, kind, known.list);
  if (r.ok) {
    const items = (r.data && r.data.items) || [];
    const sample = items.slice(0, 12).map((it) => it.inventoryId + ": " + ((it.implicitMods || []).concat(it.explicitMods || []).slice(0, 3).join(" | ") || "(no mods)"));
    log.info("Synced " + kind + " for " + r.character.name + " (" + r.account + "): " + items.length + " items" + (kind === "passives" ? ", " + ((r.data && r.data.hashes) || []).length + " nodes" : ""), sample);
    /* the last answer, so a wrong number can be traced to what the site sent */
    try { fs.writeFileSync(path.join(DATA(), "last-" + kind + ".json"), JSON.stringify(r.data, null, 1)); } catch (e) {}
  }
  else {
    log.warn("Sync " + kind + " failed: " + r.code + " - " + r.msg, r.debug || r.lastDebug || "");
    if (r.code === "rate") lastFetch[kind] = Date.now() + r.retryAfter * 1000 - 15000;
    if (r.code !== "nochar") charCache.delete(account);
  }
  return r;
}

/* ---------- passive tree data: GGG's official export, cached for a week ---------- */
const TREE_URL = "https://raw.githubusercontent.com/grindinggear/skilltree-export/master/data.json";
async function treeData(force) {
  const f = path.join(DATA(), "tree-data.json");
  let cached = null, age = Infinity;
  try { const st = fs.statSync(f); age = Date.now() - st.mtimeMs; cached = fs.readFileSync(f, "utf8"); } catch (e) {}
  if (cached && age < 7 * 864e5 && !force) return { ok: true, text: cached, cached: true };
  try {
    log.info("Downloading passive tree data");
    const res = await net.fetch(TREE_URL, { headers: { "User-Agent": "ExileLedger/1.0 (personal overlay)" } });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const text = await res.text();
    JSON.parse(text);
    fs.mkdirSync(DATA(), { recursive: true });
    fs.writeFileSync(f, text);
    return { ok: true, text: text, cached: false };
  } catch (e) {
    log.warn("Tree data download failed:", e.message);
    if (cached) return { ok: true, text: cached, cached: true, stale: true };
    return { ok: false, msg: "Couldn't download the passive tree from github.com (" + e.message + ")." };
  }
}

/* ---------- updates ---------- */
let lastUpdate = null, lastGithubCheck = 0;
async function checkUpdates(manual) {
  const github = manual || Date.now() - lastGithubCheck > 6 * 3600e3;
  if (github) lastGithubCheck = Date.now();
  try {
    const r = await updater.check({ github: github, fetch: (u, o) => net.fetch(u, o) });
    if (r.update && (!lastUpdate || !lastUpdate.update || lastUpdate.update.version !== r.update.version)) log.info("Update available:", r.update.version, "from", r.update.label);
    lastUpdate = r;
  } catch (e) {
    log.warn("Update check failed:", e.message);
    lastUpdate = { current: updater.current(), update: null, error: e.message };
  }
  send("update:status", lastUpdate);
  return lastUpdate;
}
async function applyUpdate() {
  const r = lastUpdate && lastUpdate.update ? lastUpdate : await checkUpdates(true);
  if (!r.update) return { ok: false, msg: "No newer version found." };
  try {
    const a = await updater.apply(r.update, { log: (m) => log.info("[update]", m), fetch: (u, o) => net.fetch(u, o) });
    if (a.needsInstall) return Object.assign(a, { msg: "Updated to " + a.version + ". This version needs new packages: close the app and start it again with start.bat." });
    setTimeout(() => { app.relaunch(); app.exit(0); }, 600);
    return Object.assign(a, { msg: "Updated to " + a.version + ". Restarting…" });
  } catch (e) {
    log.error("Update failed:", e);
    return { ok: false, msg: "Update failed: " + e.message };
  }
}

/* ---------- gear: Ctrl+C on an item in game copies its text; we only look at item text ---------- */
let clipTimer = null, lastClip = "";
function startClipWatch() {
  clearInterval(clipTimer); clipTimer = null;
  if (!settings.clipWatch) return;
  try { lastClip = clipboard.readText(); } catch (e) {}
  clipTimer = setInterval(() => {
    let t = "";
    try { t = clipboard.readText(); } catch (e) { return; }
    if (t === lastClip) return;
    lastClip = t;
    if (t.length > 20000) return;
    const head = t.replace(/^\uFEFF/, "").split(/\r?\n/).slice(0, 3).join("\n");
    if (/^Item Class: /m.test(head) || /^Rarity: /m.test(head)) {
      log.info("Copied item: " + head.split(/\r?\n/)[0].slice(0, 60));
      send("gear:clip", t.replace(/^\uFEFF/, ""));
    }
  }, 400);
}

function createWindow() {
  const sz = settings.compact ? SIZES.compact : SIZES.full;
  const wa = screen.getPrimaryDisplay().workArea;
  let b = settings.bounds;
  const onScreen = b && screen.getAllDisplays().some((d) => {
    const a = d.workArea; return b.x < a.x + a.width - 40 && b.x + b.width > a.x + 40 && b.y >= a.y - 10 && b.y < a.y + a.height - 40;
  });
  if (!onScreen) b = { x: wa.x + wa.width - sz.width - 16, y: wa.y + 16, width: sz.width, height: sz.height };

  win = new BrowserWindow({
    ...b, minWidth: 300, minHeight: 200,
    frame: false, transparent: !SAFE, backgroundColor: SAFE ? "#13161c" : "#00000000", hasShadow: false,
    alwaysOnTop: true, skipTaskbar: false, resizable: true, show: false,
    title: "Exile Ledger", icon: icon(),
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }
  });
  /* "screen-saver" level keeps it above Path of Exile in Windowed Fullscreen mode */
  win.setAlwaysOnTop(true, "screen-saver");
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setOpacity(settings.opacity || 0.92);
  const page = path.join(__dirname, "src", "index.html");
  if (!fs.existsSync(page)) throw new Error("Missing file: " + page + ". Unzip the whole folder, not just start.bat.");
  win.loadFile(page).catch((e) => fatal("Could not load the app screen", e));
  let shown = false;
  win.once("ready-to-show", () => {
    shown = true;
    win.showInactive();
    log.info("Window shown at", win.getBounds());
    if (settings.locked) setLocked(true);
    buildTray();
    if (DEBUG) win.webContents.openDevTools({ mode: "detach" });
  });
  setTimeout(() => {
    if (!shown && win && !win.isDestroyed()) {
      log.warn("Window not ready after 8 seconds; showing it anyway");
      win.show(); buildTray();
    }
  }, 8000);
  const wc = win.webContents;
  wc.on("did-fail-load", (e, code, desc, url) => fatal("The app screen failed to load", new Error(desc + " (" + code + ") " + url)));
  wc.on("render-process-gone", (e, d) => fatal("The app screen crashed", new Error("reason: " + d.reason + ", exit code " + d.exitCode)));
  wc.on("unresponsive", () => log.warn("The app screen stopped responding"));
  wc.on("preload-error", (e, p, err) => fatal("preload.js failed", err));
  wc.on("console-message", (e, level, message, line, source) => {
    const lv = e && e.level !== undefined ? e.level : level;
    const msg = e && e.message !== undefined ? e.message : message;
    const ln = e && e.lineNumber !== undefined ? e.lineNumber : line;
    const src = e && e.sourceId !== undefined ? e.sourceId : source;
    if (lv === "error" || lv === 3) log.error("[screen]", msg, "(" + path.basename(String(src || "")) + ":" + ln + ")");
    else if (lv === "warning" || lv === 2) log.warn("[screen]", msg);
  });
  const keep = () => { if (win && !win.isDestroyed()) { settings.bounds = win.getBounds(); saveSettings(); } };
  win.on("moved", keep); win.on("resized", keep);
  win.on("closed", () => { win = null; });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e) => e.preventDefault());
}

app.on("child-process-gone", (e, d) => log.warn("Helper process ended:", d.type, d.reason, "exit code " + d.exitCode));

app.whenReady().then(() => {
  logFiles.push(path.join(DATA(), "debug.log"));
  log.info("Data folder:", DATA());
  settings = Object.assign(settings, readJSON(SETTINGS_FILE(), {}));
  log.info("Settings:", settings);

  ipcMain.handle("state:load", () => readJSON(STATE_FILE(), null));
  ipcMain.handle("state:save", (e, s) => writeJSON(STATE_FILE(), s));
  ipcMain.handle("ui:get", () => ({ locked: settings.locked, compact: settings.compact, opacity: settings.opacity, log: lastLogStatus }));
  ipcMain.handle("log:pick", () => pickLog());
  ipcMain.handle("log:retry", () => { startWatcher(); return lastLogStatus; });
  ipcMain.on("win:lock", (e, on) => setLocked(on));
  ipcMain.on("win:hide", () => toggleShow());
  ipcMain.on("win:compact", (e, on) => setCompact(on));
  ipcMain.on("win:opacity", (e, v) => { settings.opacity = Math.min(1, Math.max(0.3, Number(v) || 0.92)); if (win) win.setOpacity(settings.opacity); saveSettings(); });
  ipcMain.on("win:minimize", () => win && win.minimize());
  ipcMain.on("app:quit", () => app.quit());
  ipcMain.handle("gear:fetch", (e, a) => fetchGear(a && a.account, a && a.character, a && a.kind));
  ipcMain.handle("update:check", () => checkUpdates(true));
  ipcMain.handle("update:apply", () => applyUpdate());
  ipcMain.handle("update:get", () => lastUpdate || { current: updater.current(), update: null });
  ipcMain.handle("tree:data", (e, force) => treeData(!!force));
  ipcMain.handle("clip:write", (e, t) => { lastClip = String(t || ""); clipboard.writeText(lastClip); return true; });
  ipcMain.handle("gear:clipwatch", (e, on) => { if (typeof on === "boolean") { settings.clipWatch = on; saveSettings(); startClipWatch(); } return settings.clipWatch; });
  ipcMain.on("app:error", (e, msg) => log.error("[screen]", String(msg).slice(0, 4000)));
  ipcMain.handle("app:logpaths", () => logFiles.slice());

  createWindow();
  /* the screen asks for the log once it is listening, so lines from before startup aren't lost */
  ipcMain.on("app:ready", () => { log.info("Screen ready"); startWatcher(); });

  [["Alt+Shift+L", () => setLocked(!settings.locked)], ["Alt+Shift+G", toggleShow], ["Alt+Shift+N", () => send("guide:done", null)], ["Alt+Shift+T", () => { if (win && !win.isVisible()) toggleShow(); send("tree:show", null); }], ["Alt+Shift+P", () => send("tree:took", null)]].forEach(([k, fn]) => {
    if (!globalShortcut.register(k, fn)) log.warn("Hotkey " + k + " is taken by another program");
  });
  startClipWatch();
  setTimeout(() => checkUpdates(false), 4000);
  setInterval(() => checkUpdates(false), 10 * 60e3);
  log.info("Ready, version " + updater.current());
}).catch((e) => fatal("Exile Ledger could not start", e));

app.on("second-instance", () => { if (win) { win.showInactive(); if (settings.locked) setLocked(false); } });
app.on("will-quit", () => { globalShortcut.unregisterAll(); if (watcher) watcher.stop(); });
app.on("window-all-closed", () => { log.info("Window closed, quitting"); app.quit(); });
app.on("quit", (e, code) => log.info("Exited with code", code));
