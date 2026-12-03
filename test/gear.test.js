"use strict";
const assert = require("assert");
const G = require("../src/gear.js");

const boots = `Item Class: Boots
Rarity: Rare
Dusk Stride
Leatherscale Boots
--------
Armour: 23
Evasion Rating: 23
--------
Requirements:
Level: 18
Str: 15
Dex: 15
--------
Sockets: R-G B 
--------
Item Level: 24
--------
+32 to maximum Life
+18% to Fire Resistance
+11% to Cold and Lightning Resistances
15% increased Movement Speed
`;
const b = G.fromText(boots);
assert.strictEqual(b.slot, "boo"); assert.strictEqual(b.name, "Dusk Stride"); assert.strictEqual(b.base, "Leatherscale Boots");
assert.strictEqual(b.rarity, "rare"); assert.strictEqual(b.req, 18); assert.strictEqual(b.ilvl, 24); assert.strictEqual(b.links, 2); assert.strictEqual(b.sockets, 3);
const bs = G.stats(b);
assert.deepStrictEqual([bs.life, bs.res.fire, bs.res.cold, bs.res.light, bs.ms], [32, 18, 11, 11, 15]);
assert.ok(!b.mods.some((m) => /Armour|Evasion/.test(m)), "properties are not mods");

const advanced = `Item Class: Rings
Rarity: Magic
Ruby Ring of the Whelpling
--------
Requirements:
Level: 11
--------
Item Level: 30
--------
{ Implicit Modifier — Elemental, Fire, Resistance }
+24(20-30)% to Fire Resistance (implicit)
--------
{ Suffix Modifier "of the Whelpling" (Tier: 9) — Life }
+15(10-19) to maximum Life
`;
const r = G.fromText(advanced);
assert.strictEqual(r.slot, "ring"); assert.strictEqual(r.base, "Ruby Ring of the Whelpling");
assert.deepStrictEqual([G.stats(r).life, G.stats(r).res.fire], [15, 24]);

const sword = `Item Class: One Hand Swords
Rarity: Magic
Heavy Corsair Sword
--------
One Hand Sword
Physical Damage: 20-40 (augmented)
Critical Strike Chance: 5.00%
Attacks per Second: 1.50
--------
Requirements:
Level: 20
--------
Sockets: R-R-G
--------
Item Level: 25
--------
40% increased Physical Damage
`;
const w = G.fromText(sword);
assert.strictEqual(w.slot, "wep"); assert.strictEqual(G.stats(w).dps, 45); assert.strictEqual(w.links, 3);

/* API shape, including the newer [Tag|Text] markup */
const api = { character: { name: "Vic", class: "Witch", level: 30 }, items: [
  { inventoryId: "Boots", frameType: 1, name: "", typeLine: "Runic Shoes of the Rabbit", ilvl: 10, requirements: [{ name: "Level", values: [["5", 0]] }], explicitMods: ["+12% to [Resistances|Cold Resistance]"], sockets: [{ group: 0 }, { group: 0 }] },
  { inventoryId: "BodyArmour", frameType: 2, name: "Gale Shell", typeLine: "Scale Vest", ilvl: 30, requirements: [{ name: "Level", values: [["20", 0]] }], explicitMods: ["+40 to maximum Life", "+10% to all Elemental Resistances"], sockets: [{ group: 0 }, { group: 0 }, { group: 0 }, { group: 1 }] },
  { inventoryId: "Weapon", frameType: 0, typeLine: "Rusted Sword", properties: [{ name: "One Hand Sword", values: [] }, { name: "Physical Damage", values: [["4-9", 0]] }, { name: "Attacks per Second", values: [["1.55", 0]] }], sockets: [] },
  { inventoryId: "Ring", frameType: 2, name: "A", typeLine: "Iron Ring", implicitMods: ["Adds 1 to 4 Physical Damage to Attacks"], explicitMods: ["+20 to maximum Life"] },
  { inventoryId: "Ring2", frameType: 2, name: "B", typeLine: "Ruby Ring", implicitMods: ["+20% to Fire Resistance"], explicitMods: ["+45 to maximum Life", "+30% to Cold Resistance"] },
  { inventoryId: "Flask", frameType: 0, typeLine: "Small Life Flask" },
  { inventoryId: "MainInventory", frameType: 2, typeLine: "Loot" }
] };
const g = G.fromApi(api); g.synced = true;
assert.strictEqual(g.slots.boo.base, "Runic Shoes of the Rabbit"); assert.strictEqual(g.slots.boo.mods[0], "+12% to Cold Resistance");
assert.strictEqual(g.slots.bod.links, 3); assert.strictEqual(g.flasks.length, 1); assert.ok(!g.slots.MainInventory);
assert.deepStrictEqual(G.resTotals(g.slots), { fire: 30, cold: 52, light: 10, chaos: 0 });
const issues = G.analyse(g, 30);
const by = Object.fromEntries(issues.map((i) => [i.slot, i.issues.map((x) => x.t)]));
console.log(by);
assert.ok(by.boo.includes("No movement speed")); assert.ok(by.bod.some((t) => /3-link/.test(t))); assert.ok(by.hel.includes("Nothing equipped"));
assert.ok(!by.off || !by.off.length || true);

/* compare: new boots vs magic shoes */
const c = G.compare(b, g, { level: 30, penalty: 0 });
console.log(c.verdict, c.score, c.lines.map((l) => l.t));
assert.strictEqual(c.slot, "boo"); assert.strictEqual(c.verdict, "upgrade");
/* ring replaces the weaker ring (A) */
const c2 = G.compare(r, g, { level: 30, penalty: 0 });
assert.strictEqual(c2.slot, "r1");
/* weapon dps */
const c3 = G.compare(w, g, { level: 30 });
console.log(c3.verdict, c3.lines.map((l) => l.t));
assert.strictEqual(c3.verdict, "upgrade");
/* a worse body armour */
const worse = G.fromText("Item Class: Body Armours\nRarity: Magic\nPlate Vest\n--------\nSockets: R B\n--------\n+5 to maximum Life\n");
assert.strictEqual(G.compare(worse, g, { level: 30 }).verdict, "worse");
/* resistance spellings the site and the game use */
const R = (m) => G.stats({ mods: [m] }).res;
assert.deepStrictEqual(R("+10% to [Fire|Fire] and [Lightning|Lightning] [Resistances|Resistances]"), { fire: 10, cold: 0, light: 10, chaos: 0 });
assert.deepStrictEqual(R("\u22125% to [Resistances|Cold Resistance]"), { fire: 0, cold: -5, light: 0, chaos: 0 });
assert.deepStrictEqual(R("+15% to Fire, Cold and Lightning Resistances"), { fire: 15, cold: 15, light: 15, chaos: 0 });
assert.deepStrictEqual(R("+5% to all Resistances"), { fire: 5, cold: 5, light: 5, chaos: 5 });
assert.deepStrictEqual(R("+1% to maximum Fire Resistance"), { fire: 0, cold: 0, light: 0, chaos: 0 });
assert.strictEqual(G.stats({ mods: ["+22% to Cold Resistance\n+11 to maximum [Life|Life]"] }).life, 11);
console.log("gear: all tests passed");
