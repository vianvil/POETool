"use strict";
/*
 * Downloads the Electron runtime into node_modules/electron/dist.
 * Used instead of Electron's own install script, which can exit silently on new Node versions
 * or be blocked by npm's install-script policy.
 *
 * If the download is blocked, save the zip it names from your browser into this folder or your
 * Downloads folder and run it again: it picks the file up from there.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { spawnSync } = require("child_process");

const ROOT = __dirname;
const PKG_DIR = process.env.EL_ELECTRON_DIR || path.join(ROOT, "node_modules", "electron");
let finished = false;

function fail(msg, hint) {
  finished = true;
  console.error("\n[PROBLEM] " + msg);
  if (hint) console.error(hint);
  process.exit(1);
}
process.on("beforeExit", () => { if (!finished) fail("The download stopped without finishing."); });

function sha256(file) {
  const h = crypto.createHash("sha256");
  const fd = fs.openSync(file, "r"), buf = Buffer.alloc(1 << 20);
  let n;
  while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.subarray(0, n));
  fs.closeSync(fd);
  return h.digest("hex");
}

function extract(zip, dest) {
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  /* Windows 10 and later ship tar.exe, which reads zip files */
  let r = spawnSync("tar", ["-xf", zip, "-C", dest], { stdio: "pipe" });
  if (r.status === 0) return;
  if (process.platform !== "win32") {
    r = spawnSync("unzip", ["-q", "-o", zip, "-d", dest], { stdio: "pipe" });
    if (r.status === 0) return;
  } else {
    r = spawnSync("powershell", ["-NoProfile", "-Command", "Expand-Archive -Force -LiteralPath $env:EL_ZIP -DestinationPath $env:EL_DEST"],
      { stdio: "pipe", env: Object.assign({}, process.env, { EL_ZIP: zip, EL_DEST: dest }) });
    if (r.status === 0) return;
  }
  fail("Could not unzip " + zip, String((r.stderr || "")).slice(0, 500));
}

async function download(url, out) {
  console.log("Downloading " + url);
  const ctrl = new AbortController();
  let timer = setTimeout(() => ctrl.abort(), 60000);
  let res;
  try {
    res = await fetch(url, { signal: ctrl.signal, redirect: "follow", headers: { "User-Agent": "exile-ledger-installer" } });
  } catch (e) {
    clearTimeout(timer);
    return "Could not connect: " + ((e.cause && (e.cause.code || e.cause.message)) || e.message);
  }
  if (!res.ok) { clearTimeout(timer); return "The server answered " + res.status + " " + res.statusText; }
  const total = parseInt(res.headers.get("content-length") || "0", 10);
  const fd = fs.openSync(out, "w");
  let got = 0, lastPct = -10;
  try {
    for await (const chunk of res.body) {
      clearTimeout(timer); timer = setTimeout(() => ctrl.abort(), 60000); /* abort if stalled for a minute */
      fs.writeSync(fd, chunk);
      got += chunk.length;
      const pct = total ? Math.floor((got / total) * 100) : 0;
      if (total && pct >= lastPct + 10) { lastPct = pct; console.log("  " + pct + "%  (" + (got / 1048576).toFixed(0) + " of " + (total / 1048576).toFixed(0) + " MB)"); }
    }
  } catch (e) {
    return "The download was interrupted: " + (e.name === "AbortError" ? "no data for a minute" : e.message);
  } finally {
    clearTimeout(timer);
    fs.closeSync(fd);
  }
  if (total && got !== total) return "The download was cut short (" + got + " of " + total + " bytes)";
  return null;
}

async function main() {
  let pkg;
  try { pkg = JSON.parse(fs.readFileSync(path.join(PKG_DIR, "package.json"), "utf8")); }
  catch (e) { fail("Electron's package is missing from node_modules.", "Run npm install first."); }
  const version = pkg.version;
  const platform = process.platform === "win32" ? "win32" : process.platform;
  const arch = process.arch;
  const exeName = platform === "win32" ? "electron.exe" : platform === "darwin" ? "Electron.app/Contents/MacOS/Electron" : "electron";
  const dist = path.join(PKG_DIR, "dist");

  if (fs.existsSync(path.join(dist, exeName))) {
    let v = ""; try { v = fs.readFileSync(path.join(dist, "version"), "utf8").replace(/^v/, "").trim(); } catch (e) {}
    if (v === version) { finished = true; console.log("Electron " + version + " is already installed."); return; }
  }

  const name = "electron-v" + version + "-" + platform + "-" + arch + ".zip";
  const url = "https://github.com/electron/electron/releases/download/v" + version + "/" + name;
  let expected = null;
  try { expected = JSON.parse(fs.readFileSync(path.join(PKG_DIR, "checksums.json"), "utf8"))[name] || null; } catch (e) {}
  const browserHint = "Download it in your browser instead:\n  " + url + "\nSave it in this folder or your Downloads folder, then run start.bat again.";

  /* a zip the user saved by hand */
  const local = [path.join(ROOT, name), path.join(os.homedir(), "Downloads", name), path.join(ROOT, "..", name)].find((p) => fs.existsSync(p));
  let zip;
  if (local) {
    console.log("Using " + local);
    zip = local;
  } else {
    zip = path.join(ROOT, name + ".part");
    const err = await download(url, zip);
    if (err) { try { fs.unlinkSync(zip); } catch (e) {} fail(err + ".", browserHint); }
  }

  if (expected) {
    const got = sha256(zip);
    if (got !== expected) {
      if (!local) try { fs.unlinkSync(zip); } catch (e) {}
      fail("The downloaded file is damaged or incomplete (checksum mismatch).", local ? "Delete " + local + " and download it again." : browserHint);
    }
    console.log("Checksum OK.");
  }

  console.log("Unpacking...");
  extract(zip, dist);
  if (!local) try { fs.unlinkSync(zip); } catch (e) {}
  if (!fs.existsSync(path.join(dist, exeName))) fail("The zip did not contain " + exeName + ".", browserHint);
  fs.writeFileSync(path.join(PKG_DIR, "path.txt"), exeName);
  finished = true;
  console.log("Electron " + version + " is ready.");
}

main().catch((e) => fail("Unexpected error: " + (e.stack || e.message)));
