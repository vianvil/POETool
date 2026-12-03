"use strict";
/* Builds a fake old install and a newer zip, then runs the updater against them. */
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const SRC = path.join(__dirname, "..");
const T = fs.mkdtempSync(path.join(os.tmpdir(), "el-upd-"));
const HOME = path.join(T, "home"), APP = path.join(T, "home", "Documents", "exile-ledger-app"), DL = path.join(HOME, "Downloads");
fs.mkdirSync(DL, { recursive: true });

function copyApp(dst, version, extra) {
  fs.mkdirSync(path.join(dst, "src"), { recursive: true });
  for (const f of ["main.js", "updater.js", "logwatch.js", "preload.js"]) fs.copyFileSync(path.join(SRC, f), path.join(dst, f));
  fs.writeFileSync(path.join(dst, "src", "app.js"), "// app " + version);
  const pkg = JSON.parse(fs.readFileSync(path.join(SRC, "package.json"), "utf8"));
  pkg.version = version; Object.assign(pkg, extra || {});
  fs.writeFileSync(path.join(dst, "package.json"), JSON.stringify(pkg));
  fs.writeFileSync(path.join(dst, "update.json"), JSON.stringify({ repo: "", branch: "main" }));
}
/* old install, with things that must survive */
copyApp(APP, "1.0.0");
fs.mkdirSync(path.join(APP, "node_modules", "electron", "dist"), { recursive: true });
fs.writeFileSync(path.join(APP, "node_modules", "electron", "dist", "electron.exe"), "RUNTIME");
fs.writeFileSync(path.join(APP, "exile-ledger-app-log.txt"), "my log");
fs.writeFileSync(path.join(APP, "update.json"), JSON.stringify({ repo: "me/my-fork", branch: "main" }));

/* new release zip in Downloads, containing a top-level folder like the real one */
const REL = path.join(T, "rel", "exile-ledger-app");
copyApp(REL, "1.2.0");
fs.writeFileSync(path.join(REL, "src", "new-file.js"), "// new");
fs.mkdirSync(path.join(REL, "node_modules"), { recursive: true }); fs.writeFileSync(path.join(REL, "node_modules", "junk"), "x");
execFileSync("zip", ["-qr", path.join(DL, "exile-ledger-app (3).zip"), "exile-ledger-app"], { cwd: path.join(T, "rel") });
/* an older zip too, which must be ignored */
const OLD = path.join(T, "old", "exile-ledger-app"); copyApp(OLD, "0.9.0");
execFileSync("zip", ["-qr", path.join(DL, "exile-ledger-app.zip"), "exile-ledger-app"], { cwd: path.join(T, "old") });

const env = Object.assign({}, process.env, { HOME: HOME, USERPROFILE: HOME });
function run(args) {
  try { return { code: 0, out: execFileSync(process.execPath, [path.join(APP, "updater.js")].concat(args || []), { env, encoding: "utf8" }) }; }
  catch (e) { return { code: e.status, out: String(e.stdout) + String(e.stderr) }; }
}

let r = run();
console.log(r.out.trim());
assert.strictEqual(r.code, 0);
const pkg = JSON.parse(fs.readFileSync(path.join(APP, "package.json"), "utf8"));
assert.strictEqual(pkg.version, "1.2.0");
assert.strictEqual(fs.readFileSync(path.join(APP, "src", "app.js"), "utf8"), "// app 1.2.0");
assert.ok(fs.existsSync(path.join(APP, "src", "new-file.js")), "new files arrive");
assert.strictEqual(fs.readFileSync(path.join(APP, "node_modules", "electron", "dist", "electron.exe"), "utf8"), "RUNTIME", "runtime kept");
assert.ok(!fs.existsSync(path.join(APP, "node_modules", "junk")), "zip's node_modules ignored");
assert.strictEqual(fs.readFileSync(path.join(APP, "exile-ledger-app-log.txt"), "utf8"), "my log", "logs kept");
assert.strictEqual(JSON.parse(fs.readFileSync(path.join(APP, "update.json"), "utf8")).repo, "me/my-fork", "configured repo kept");
assert.strictEqual(fs.readFileSync(path.join(APP, ".backup", "1.0.0", "src", "app.js"), "utf8"), "// app 1.0.0", "old files backed up");
assert.ok(!fs.existsSync(path.join(APP, ".needs-install")), "same packages: no reinstall");

/* running again finds nothing newer */
r = run();
assert.strictEqual(r.code, 2); assert.ok(/No newer version/.test(r.out));

/* a release with a different Electron version flags a reinstall */
const REL2 = path.join(T, "rel2", "exile-ledger-app");
copyApp(REL2, "1.3.0", { devDependencies: { electron: "^40.0.0" } });
execFileSync("zip", ["-qr", path.join(DL, "exile-ledger-app (4).zip"), "exile-ledger-app"], { cwd: path.join(T, "rel2") });
const future = Date.now() / 1000 + 10; fs.utimesSync(path.join(DL, "exile-ledger-app (4).zip"), future, future);
r = run();
assert.strictEqual(r.code, 0, r.out);
assert.ok(fs.existsSync(path.join(APP, ".needs-install")), "new packages flagged");
assert.ok(/new packages/.test(r.out));

/* a zip that isn't the app is refused */
fs.writeFileSync(path.join(T, "x.txt"), "hi");
execFileSync("zip", ["-qj", path.join(DL, "exile-ledger-app-evil.zip"), path.join(T, "x.txt")]);
const U = require(path.join(APP, "updater.js"));
assert.ok(U.newer("1.10.0", "1.9.9") && !U.newer("1.0.0", "1.0.0") && !U.newer("0.9", "1.0.0"));

fs.rmSync(T, { recursive: true, force: true });
console.log("updater: all tests passed");

/* GitHub source, with a stand-in for GitHub's two download addresses */
(async () => {
  const T2 = fs.mkdtempSync(path.join(os.tmpdir(), "el-gh-"));
  const APP2 = path.join(T2, "app"), H2 = path.join(T2, "home");
  fs.mkdirSync(path.join(H2, "Downloads"), { recursive: true });
  copyApp(APP2, "1.1.1");
  fs.writeFileSync(path.join(APP2, "update.json"), JSON.stringify({ repo: "vianvil/POETool", branch: "main" }));
  const REL3 = path.join(T2, "rel", "POETool-main"); copyApp(REL3, "1.4.0");
  execFileSync("zip", ["-qr", path.join(T2, "gh.zip"), "POETool-main"], { cwd: path.join(T2, "rel") });
  const seen = [];
  const fakeFetch = async (url) => {
    seen.push(url);
    if (url === "https://raw.githubusercontent.com/vianvil/POETool/main/package.json") return { ok: true, json: async () => ({ version: "1.4.0" }) };
    if (url === "https://codeload.github.com/vianvil/POETool/zip/refs/heads/main") { const b = fs.readFileSync(path.join(T2, "gh.zip")); return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; }
    return { ok: false, status: 404 };
  };
  process.env.HOME = H2; process.env.USERPROFILE = H2;
  delete require.cache[path.join(APP2, "updater.js")];
  const U2 = require(path.join(APP2, "updater.js"));
  const c = await U2.check({ fetch: fakeFetch });
  assert.strictEqual(c.update.source, "github"); assert.strictEqual(c.update.version, "1.4.0");
  const a = await U2.apply(c.update, { fetch: fakeFetch });
  assert.strictEqual(a.version, "1.4.0");
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(APP2, "package.json"), "utf8")).version, "1.4.0");
  assert.strictEqual(fs.readFileSync(path.join(APP2, "src", "app.js"), "utf8"), "// app 1.4.0");
  fs.rmSync(T2, { recursive: true, force: true });
  console.log("updater (GitHub): all tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
