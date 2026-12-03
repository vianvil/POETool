"use strict";
/*
 * Reads Path of Exile's Client.txt and turns new lines into events.
 * Read-only: it never touches the game, only the log file the game writes.
 *
 * Events:
 *   { type: "area",  id, level, act, town }   "Generating level 12 area "1_2_4""
 *   { type: "zone",  name }                    ": You have entered The Coast."
 *   { type: "level", name, cls, level }        ": Sarah (Witch) is now level 7"
 *   { type: "death", name }                    ": Sarah has been slain."
 *   { type: "say",   name, text }              "Tarkleigh: Good work." (NPC dialogue, or local chat)
 */
const fs = require("fs");
const path = require("path");
const os = require("os");

const RE_AREA = /Generating level (\d+) area "([^"]+)"/;
const RE_ZONE = /\] : You have entered (.+?)\.\s*$/;
const RE_LEVEL = /\] : (.+?) \(([A-Za-z]+)\) is now level (\d+)\s*$/;
const RE_DEATH = /\] : (.+?) has been slain\.\s*$/;
/* NPC and boss dialogue: "] Tarkleigh: Good work, exile." Player chat uses # $ & % @ prefixes or a <GUILD> tag;
   plain local chat looks the same, so the app only acts on known NPC names. */
const RE_SAY = /\] ([^:#$&%@<!\s][^:]{0,40}?): (.+)$/;

/* Area ids look like 1_1_2 (Act 1), 1_5_town (Act 5 town), 2_6_1 (Act 6) ... 2_10_town. */
function actOfArea(id) {
  const m = /^([12])_(\d{1,2})_/.exec(id);
  if (m) {
    const n = parseInt(m[2], 10);
    if (m[1] === "1" && n >= 1 && n <= 5) return n; /* part one: acts 1-5 */
    if (m[1] === "2" && n >= 6 && n <= 10) return n; /* part two: acts 6-10 */
  }
  if (/^Map/i.test(id)) return 11;
  return null;
}

function parseLine(line) {
  let m;
  if ((m = RE_AREA.exec(line))) {
    const id = m[2];
    return { type: "area", id, level: parseInt(m[1], 10), act: actOfArea(id), town: /town/i.test(id), hideout: /hideout/i.test(id) };
  }
  if ((m = RE_LEVEL.exec(line))) return { type: "level", name: m[1], cls: m[2], level: parseInt(m[3], 10) };
  if ((m = RE_ZONE.exec(line))) return { type: "zone", name: m[1] };
  if ((m = RE_DEATH.exec(line))) return { type: "death", name: m[1] };
  if ((m = RE_SAY.exec(line))) return { type: "say", name: m[1].trim(), text: m[2].trim().slice(0, 300) };
  return null;
}

function candidatePaths() {
  const out = [];
  const rel = ["logs", "Client.txt"];
  if (process.platform === "win32") {
    const drives = ["C", "D", "E", "F", "G"];
    const dirs = [
      "Program Files (x86)\\Grinding Gear Games\\Path of Exile",
      "Program Files\\Grinding Gear Games\\Path of Exile",
      "Grinding Gear Games\\Path of Exile",
      "Program Files (x86)\\Steam\\steamapps\\common\\Path of Exile",
      "Program Files\\Steam\\steamapps\\common\\Path of Exile",
      "SteamLibrary\\steamapps\\common\\Path of Exile",
      "Steam\\steamapps\\common\\Path of Exile",
      "Games\\Path of Exile",
      "Program Files\\Epic Games\\PathOfExile"
    ];
    drives.forEach((d) => dirs.forEach((p) => out.push(path.join(d + ":\\", p, ...rel))));
  } else if (process.platform === "darwin") {
    out.push(path.join(os.homedir(), "Library/Caches/com.GGG.PathOfExile/Logs/Client.txt"));
    out.push(path.join(os.homedir(), "Library/Application Support/Steam/steamapps/common/Path of Exile/logs/Client.txt"));
  } else {
    out.push(path.join(os.homedir(), ".steam/steam/steamapps/common/Path of Exile/logs/Client.txt"));
    out.push(path.join(os.homedir(), ".local/share/Steam/steamapps/common/Path of Exile/logs/Client.txt"));
  }
  return out;
}

function findLog() {
  return candidatePaths().find((p) => {
    try { return fs.statSync(p).isFile(); } catch (e) { return false; }
  }) || null;
}

/*
 * Tail a log file. On start it replays the last `historyBytes` so the app knows
 * the current zone and level, then polls for appended lines.
 */
class LogWatcher {
  constructor(file, onEvent, opts = {}) {
    this.file = file;
    this.onEvent = onEvent;
    this.interval = opts.interval || 500;
    this.historyBytes = opts.historyBytes || 2 * 1024 * 1024;
    this.pos = 0;
    this.rest = "";
    this.timer = null;
  }
  start() {
    let size = 0;
    try { size = fs.statSync(this.file).size; } catch (e) { return false; }
    this.pos = Math.max(0, size - this.historyBytes);
    this.rest = "";
    this.read(true);
    this.timer = setInterval(() => this.read(false), this.interval);
    return true;
  }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
  read(history) {
    let size;
    try { size = fs.statSync(this.file).size; } catch (e) { return; }
    if (size < this.pos) { this.pos = 0; this.rest = ""; } /* log was cleared */
    if (size === this.pos) return;
    let fd;
    try {
      fd = fs.openSync(this.file, "r");
      const len = size - this.pos;
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, this.pos);
      this.pos = size;
      let text = this.rest + buf.toString("utf8");
      const lines = text.split(/\r?\n/);
      this.rest = lines.pop();
      if (history && lines.length && this.pos - len > 0) lines.shift(); /* first line is likely cut */
      const events = [];
      for (const l of lines) { const ev = parseLine(l); if (ev) events.push(ev); }
      if (events.length) this.onEvent(events, history);
    } catch (e) {
      /* file busy; try again next tick */
    } finally {
      if (fd !== undefined) try { fs.closeSync(fd); } catch (e) {}
    }
  }
}

module.exports = { parseLine, actOfArea, findLog, candidatePaths, LogWatcher };
