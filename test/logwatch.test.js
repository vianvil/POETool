"use strict";
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { parseLine, actOfArea, LogWatcher } = require("../logwatch");

const T = "2026/12/03 18:01:02 123456789 cff94598 [INFO Client 1234] ";
assert.deepStrictEqual(parseLine("2026/12/03 18:01:02 123 abc [DEBUG Client 1234] Generating level 2 area \"1_1_2\" with seed 1"), { type: "area", id: "1_1_2", level: 2, act: 1, town: false, hideout: false });
assert.strictEqual(parseLine("x [DEBUG Client 1] Generating level 45 area \"2_6_town\" with seed 9").act, 6);
assert.strictEqual(parseLine("x [DEBUG Client 1] Generating level 45 area \"2_6_town\" with seed 9").town, true);
assert.deepStrictEqual(parseLine(T + ": You have entered The Coast."), { type: "zone", name: "The Coast" });
assert.deepStrictEqual(parseLine(T + ": You have entered Lioneye's Watch."), { type: "zone", name: "Lioneye's Watch" });
assert.deepStrictEqual(parseLine(T + ": Sarah_Witch (Witch) is now level 7"), { type: "level", name: "Sarah_Witch", cls: "Witch", level: 7 });
assert.deepStrictEqual(parseLine(T + ": Sarah_Witch has been slain."), { type: "death", name: "Sarah_Witch" });
assert.strictEqual(parseLine(T + "#Global: someone: hi"), null);
assert.deepStrictEqual(parseLine(T + "Tarkleigh: Good work, exile. Take this."), { type: "say", name: "Tarkleigh", text: "Good work, exile. Take this." });
assert.strictEqual(parseLine(T + "Weylam Roth: Ahoy!").name, "Weylam Roth");
assert.strictEqual(parseLine(T + "@From Bob: hey"), null, "whispers are not dialogue");
assert.strictEqual(parseLine(T + "<GUILD> Bob: hey"), null, "guild-tagged chat is not dialogue");
assert.strictEqual(parseLine(T + ": You have entered The Coast.").type, "zone", "system lines keep working");
assert.strictEqual(parseLine(T + "@From Bob: You have entered The Coast."), null, "whispers must not count as zone changes");
assert.strictEqual(actOfArea("1_10_1"), null);
assert.strictEqual(actOfArea("2_10_1"), 10);
assert.strictEqual(actOfArea("MapWorldsBeach"), 11);
assert.strictEqual(actOfArea("HideoutFelled"), null);

// tailing
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "el-"));
const f = path.join(dir, "Client.txt");
fs.writeFileSync(f, T + ": Old (Duelist) is now level 3\n" + T + ": You have entered The Coast.\n");
const got = [];
const w = new LogWatcher(f, (evs, hist) => got.push({ evs, hist }), { interval: 50 });
assert.ok(w.start());
assert.strictEqual(got.length, 1); assert.strictEqual(got[0].hist, true); assert.strictEqual(got[0].evs.length, 2);
fs.appendFileSync(f, T + ": You have entered The Mud Flats.\r\n" + T + ": You have ent");
setTimeout(() => {
  fs.appendFileSync(f, "ered The Tidal Island.\n");
  setTimeout(() => {
    w.stop();
    const live = got.slice(1).flatMap((g) => g.evs.map((e) => e.name));
    assert.deepStrictEqual(live, ["The Mud Flats", "The Tidal Island"]);
    assert.ok(got.slice(1).every((g) => g.hist === false));
    console.log("logwatch: all tests passed");
  }, 150);
}, 150);
