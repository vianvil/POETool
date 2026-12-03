"use strict";
/* Needs the official tree export: node test/tree.test.js path/to/data.json */
const assert = require("assert");
const fs = require("fs");
const T = require("../src/tree.js");
const file = process.argv[2];
if (!file || !fs.existsSync(file)) { console.log("tree: skipped (pass the path to skilltree-export data.json)"); process.exit(0); }
const data = JSON.parse(fs.readFileSync(file, "utf8"));
const m = T.build(data);
const N = m.nodes;
console.log("nodes", Object.keys(N).length, "edges", m.edges.length, "starts", m.starts);

/* geometry sanity: with wrong orbit angles nodes land on top of each other */
const ids = Object.keys(N).filter((k) => N[k].kind !== "asc");
let overlaps = 0;
const grid = new Map();
ids.forEach((k) => { const key = Math.round(N[k].x / 40) + "," + Math.round(N[k].y / 40); if (grid.has(key)) overlaps++; grid.set(key, k); });
console.log("overlapping nodes", overlaps, "of", ids.length);
assert.ok(overlaps < 5, "orbit angles look wrong");

/* plan: from the Witch start, walk to the nearest notable and 3 nodes beyond */
const witch = m.starts[3];
const prev = new Map([[witch, null]]), q = [witch]; let goal = null;
for (let i = 0; i < q.length && !goal; i++) for (const t of N[q[i]].adj) {
  if (prev.has(t) || N[t].kind === "asc" || N[t].kind === "start" || N[t].kind === "mastery") continue;
  prev.set(t, q[i]); q.push(t); if (N[t].kind === "notable") { goal = t; break; }
}
const path = []; for (let c = goal; c !== witch; c = prev.get(c)) path.unshift(c);
console.log("plan path:", path.map((id) => N[id].name + (N[id].kind !== "normal" ? " [" + N[id].kind + "]" : "")).join(" -> "));

let r = T.nextNode(m, [], path, "Occultist");
assert.strictEqual(r.start, witch, "class start from ascendancy name");
assert.strictEqual(r.next, path[0]); assert.strictEqual(r.goal, goal); assert.strictEqual(r.missing, path.length);
r = T.nextNode(m, path.slice(0, 2), path, "");
assert.strictEqual(r.start, witch, "class start found from allocated nodes");
assert.strictEqual(r.next, path[2]);
r = T.nextNode(m, path, path, "Witch");
assert.ok(r.done);
/* a respecced node shows up as refund */
const stray = N[witch].adj.find((a) => !path.includes(a) && N[a].kind === "normal");
r = T.nextNode(m, [path[0], stray], path, "Witch");
assert.deepStrictEqual(r.refund, [stray]); assert.strictEqual(r.next, path[1]);
/* unknown ids from an older tree are counted, cluster jewel ids ignored */
r = T.nextNode(m, [], path.concat([1, 70000]), "Witch");
assert.strictEqual(r.unknown, N[1] ? 0 : 1);
/* stages */
const specs = [{ nodes: path.slice(0, 2) }, { nodes: path }];
assert.strictEqual(T.pickStage(m, specs, []), 0);
assert.strictEqual(T.pickStage(m, specs, path.slice(0, 2)), 1);
assert.ok(T.stageDone(m, specs[0], path.slice(0, 2)));
console.log("tree: all tests passed");
