/*
 * Gear reading and judging. Two sources, both allowed by GGG:
 *  - the public character API (what Path of Building's import uses): everything you wear
 *  - an item's text, which the game copies to the clipboard when you press Ctrl+C over it
 * Works in the app (window.LedgerGear) and in Node for tests (module.exports).
 */
(function (root) {
  "use strict";

  var SLOT_NAMES = { wep: "Weapon", off: "Off hand", hel: "Helmet", bod: "Body armour", glo: "Gloves", boo: "Boots", bel: "Belt", amu: "Amulet", r1: "Left ring", r2: "Right ring" };
  var SLOT_ORDER = ["wep", "off", "hel", "bod", "glo", "boo", "bel", "amu", "r1", "r2"];
  var API_SLOTS = { Weapon: "wep", Offhand: "off", Helm: "hel", BodyArmour: "bod", Gloves: "glo", Boots: "boo", Belt: "bel", Amulet: "amu", Ring: "r1", Ring2: "r2" };
  var RARITY = ["normal", "magic", "rare", "unique"];
  var ARMOUR = { hel: 1, bod: 1, glo: 1, boo: 1, bel: 1 };

  /* item class (first line of copied item text) -> slot */
  function slotOfClass(c) {
    c = String(c || "").toLowerCase();
    if (c === "helmets") return "hel";
    if (c === "body armours") return "bod";
    if (c === "gloves") return "glo";
    if (c === "boots") return "boo";
    if (c === "belts") return "bel";
    if (c === "amulets") return "amu";
    if (c === "rings") return "ring";
    if (c === "shields" || c === "quivers") return "off";
    if (/flask/.test(c)) return "flask";
    if (/sword|axe|mace|sceptre|staff|staves|wand|bow|claw|dagger/.test(c)) return "wep";
    return null;
  }

  /* the API has started wrapping words in [Tag|Text] markup; keep just the text */
  function clean(s) {
    return String(s || "").replace(/\[([^\]|]+)\|([^\]]+)\]/g, "$2").replace(/\[([^\]]+)\]/g, "$1")
      .replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, "") /* Ctrl+Alt+C roll ranges */
      .replace(/\s*\((implicit|crafted|fractured|enchant|scourge|crucible)\)\s*$/i, "").trim();
  }

  function linksOf(groups) {
    var best = 0; groups.forEach(function (n) { if (n > best) best = n; }); return best;
  }

  /* ---------- character API ---------- */
  function fromApi(json) {
    var out = { slots: {}, flasks: [], character: json && json.character || null };
    ((json && json.items) || []).forEach(function (it) {
      var inv = it.inventoryId;
      if (inv === "Flask") { out.flasks.push(fromApiItem(it, "flask")); return; }
      var slot = API_SLOTS[inv]; if (!slot) return;
      out.slots[slot] = fromApiItem(it, slot);
    });
    return out;
  }
  function fromApiItem(it, slot) {
    var mods = [].concat(it.enchantMods || [], it.implicitMods || [], it.fracturedMods || [], it.explicitMods || [], it.craftedMods || []).map(clean);
    var groups = {};
    (it.sockets || []).forEach(function (s) { groups[s.group] = (groups[s.group] || 0) + 1; });
    var req = 0;
    (it.requirements || []).forEach(function (r) { if (/level/i.test(r.name) && r.values && r.values[0]) req = parseInt(r.values[0][0], 10) || 0; });
    var props = {};
    (it.properties || []).forEach(function (p, i) {
      var n = clean(p.name);
      if (i === 0 && (!p.values || !p.values.length)) props._type = n;
      if (p.values && p.values.length) props[n] = p.values.map(function (v) { return v[0]; }).join(", ");
    });
    return {
      slot: slot, name: clean(it.name || ""), base: clean(it.typeLine || it.baseType || ""), rarity: RARITY[it.frameType] || "normal",
      ilvl: it.ilvl || 0, req: req, mods: mods, links: linksOf(Object.keys(groups).map(function (k) { return groups[k]; })),
      sockets: (it.sockets || []).length, props: props, icon: it.icon || ""
    };
  }

  /* ---------- copied item text ---------- */
  function fromText(text) {
    text = String(text || "").replace(/\r/g, "");
    var m = /^Item Class: (.+)$/m.exec(text);
    if (!m) return null;
    var cls = m[1].trim(), slot = slotOfClass(cls);
    var blocks = text.split(/\n-{4,}\n/).map(function (b) { return b.split("\n").map(function (l) { return l.trim(); }).filter(Boolean); });
    var head = blocks[0] || [];
    var rarityLine = head.filter(function (l) { return /^Rarity: /.test(l); })[0] || "Rarity: Normal";
    var rarity = rarityLine.replace("Rarity: ", "").toLowerCase();
    var names = head.filter(function (l) { return !/^(Item Class|Rarity): /.test(l); });
    var name = names.length > 1 ? names[0] : "", base = names.length > 1 ? names[1] : names[0] || "";
    var req = 0, ilvl = 0, links = 0, sockets = 0, props = {}, mods = [];
    var rq = /Requirements:\n(?:.*\n)*?Level: (\d+)/.exec(text) || /Requires:? Level (\d+)/.exec(text);
    if (rq) req = parseInt(rq[1], 10);
    var il = /^Item Level: (\d+)/m.exec(text); if (il) ilvl = parseInt(il[1], 10);
    var so = /^Sockets: (.+)$/m.exec(text);
    if (so) {
      var g = so[1].trim().split(/\s+/);
      sockets = so[1].replace(/[^A-Za-z]/g, "").length;
      links = linksOf(g.map(function (x) { return x.split("-").length; }));
    }
    blocks.slice(1).forEach(function (b) {
      if (/^(Requirements|Requires|Sockets|Item Level|Stack Size|Note|Corrupted|Mirrored|Unidentified)/.test(b[0] || "")) return;
      var propBlock = b.every(function (l) { return /^[A-Z][A-Za-z' ]+: /.test(l) || /^(One|Two) Hand|^Bow|^Wand|^Staff|^Warstaff|^Claw|^Dagger|^Sceptre|^Rune Dagger/.test(l); });
      if (propBlock) {
        b.forEach(function (l) { var p = /^([^:]+): (.+)$/.exec(l); if (p) props[p[1]] = p[2].replace(/\s*\(augmented\)/, ""); });
        return;
      }
      b.forEach(function (l) {
        if (/^[{"]/.test(l) || /^(Place into|Right click|Travel to|Can be|This is a|Shift click)/.test(l)) return;
        mods.push(clean(l));
      });
    });
    return { slot: slot, cls: cls, name: name, base: base, rarity: RARITY.indexOf(rarity) >= 0 ? rarity : "normal", ilvl: ilvl, req: req, mods: mods, links: links, sockets: sockets, props: props };
  }

  /* ---------- what an item gives ---------- */
  /* one mod line as plain text: no markup, ordinary minus signs and spaces */
  function norm(m) { return clean(m).replace(/[\u2212\u2013]/g, "-").replace(/[\u00a0\s]+/g, " ").trim(); }
  var EL = { fire: "fire", cold: "cold", lightning: "light", chaos: "chaos" };
  /* "+12% to Fire Resistance", "+10% to Fire and Cold Resistances", "+8% to all Elemental Resistances",
     "+15% to Fire, Cold and Lightning Resistances". Not "to maximum Fire Resistance". */
  function resOf(m, res) {
    var x = /([+-]?\d+)% to ((?:all |Fire|Cold|Lightning|Chaos|Elemental|and|,| )+?) ?Resistances?\b/i.exec(m);
    if (!x || /maximum/i.test(x[2])) return false;
    var v = +x[1], w = x[2].toLowerCase(), hit = false;
    if (/all elemental|^\s*elemental/.test(w)) { res.fire += v; res.cold += v; res.light += v; hit = true; }
    else ["fire", "cold", "lightning", "chaos"].forEach(function (k) { if (w.indexOf(k) >= 0) { res[EL[k]] += v; hit = true; } });
    if (/all resistances/i.test(m) && !hit) { res.fire += v; res.cold += v; res.light += v; res.chaos += v; hit = true; }
    return hit;
  }
  function stats(it) {
    var s = { life: 0, lifePct: 0, es: 0, res: { fire: 0, cold: 0, light: 0, chaos: 0 }, ms: 0, dps: 0 };
    if (!it) return s;
    (it.mods || []).forEach(function (raw) {
      String(raw || "").split("\n").forEach(function (line) {
        var m = norm(line), x;
        if (!m) return;
        if ((x = /^([+-]?\d+) to maximum Life\b/i.exec(m))) s.life += +x[1];
        else if ((x = /^(\d+)% increased maximum Life\b/i.exec(m))) s.lifePct += +x[1];
        else if ((x = /^([+-]?\d+) to maximum Energy Shield\b/i.exec(m))) s.es += +x[1];
        else if (resOf(m, s.res)) return;
        else if ((x = /^(\d+)% increased Movement Speed\b/i.exec(m))) s.ms += +x[1];
        else if ((x = /^(\d+)% reduced Movement Speed\b/i.exec(m))) s.ms -= +x[1];
        else if ((x = /^\+?(\d+) to (Strength|Strength and Intelligence|Strength and Dexterity)$/i.exec(m))) s.life += Math.floor(+x[1] / 2); /* 2 strength = 1 life */
        else if ((x = /^\+?(\d+) to all Attributes$/i.exec(m))) s.life += Math.floor(+x[1] / 2);
      });
    });
    s.dps = weaponDps(it);
    return s;
  }
  function avgRange(v) {
    var tot = 0;
    String(v || "").split(",").forEach(function (r) { var m = /(\d+)\s*-\s*(\d+)/.exec(r); if (m) tot += (+m[1] + +m[2]) / 2; });
    return tot;
  }
  function weaponDps(it) {
    var p = it.props || {}, aps = parseFloat(p["Attacks per Second"]);
    if (!aps) return 0;
    return Math.round((avgRange(p["Physical Damage"]) + avgRange(p["Elemental Damage"]) + avgRange(p["Chaos Damage"])) * aps * 10) / 10;
  }

  function resTotals(slots, extra) {
    var t = { fire: 0, cold: 0, light: 0, chaos: 0 };
    SLOT_ORDER.forEach(function (k) { var s = stats(slots[k]); Object.keys(t).forEach(function (r) { t[r] += s.res[r]; }); });
    if (extra) Object.keys(t).forEach(function (r) { t[r] += extra[r] || 0; });
    return t;
  }

  /* ---------- what to replace ---------- */
  function wantLinks(L) { return L >= 68 ? 5 : L >= 12 ? 4 : 3; }
  function twoHanded(w) {
    if (!w) return false;
    var t = (w.props && w.props._type) || w.cls || "";
    return /two hand|bow|staff|staves|warstaff/i.test(t);
  }
  function analyse(gear, L) {
    var out = [], slots = gear.slots || {};
    SLOT_ORDER.forEach(function (k) {
      var it = slots[k], issues = [];
      if (!it) {
        if (k === "off" && twoHanded(slots.wep)) return;
        issues.push({ sev: 3, t: "Nothing equipped" });
      } else {
        var s = stats(it), uniq = it.rarity === "unique";
        if (!uniq && (it.rarity === "normal" || it.rarity === "magic") && L >= 25) issues.push({ sev: 2, t: (it.rarity === "normal" ? "White" : "Magic") + " item: a rare usually gives more" });
        if (ARMOUR[k] && !uniq && L >= 10 && s.life === 0 && s.es === 0) issues.push({ sev: 2, t: "No life" });
        if (k === "boo" && !uniq && L >= 10 && s.ms <= 0) issues.push({ sev: 3, t: "No movement speed" });
        if (k === "bod" && it.links < wantLinks(L)) issues.push({ sev: 3, t: it.links + "-link: look for a " + wantLinks(L) + "-link" });
        if (!uniq && it.req && it.req < L - 25) issues.push({ sev: 1, t: "Old item (level " + it.req + ")" });
      }
      if (issues.length) out.push({ slot: k, label: SLOT_NAMES[k], item: it, issues: issues, score: issues.reduce(function (a, i) { return a + i.sev; }, 0) });
    });
    var f = (gear.flasks || []).length;
    if (gear.synced && f < 5 && L >= 8) out.push({ slot: "flask", label: "Flasks", issues: [{ sev: f < 3 ? 2 : 1, t: "Only " + f + " of 5 flask slots used" }], score: f < 3 ? 2 : 1 });
    out.sort(function (a, b) { return b.score - a.score; });
    return out;
  }

  /* ---------- is the copied item an upgrade? ---------- */
  function compare(item, gear, ctx) {
    var slots = gear.slots || {}, L = ctx.level || 1, pen = ctx.penalty || 0, extra = ctx.extraRes || {};
    var target = item.slot;
    if (target === "ring") {
      var a = scoreOf(slots.r1, slots, "r1", ctx), b = scoreOf(slots.r2, slots, "r2", ctx);
      target = !slots.r1 ? "r1" : !slots.r2 ? "r2" : a <= b ? "r1" : "r2";
    }
    if (!target || target === "flask" || !SLOT_NAMES[target]) return { slot: null, verdict: "skip", lines: ["Only gear you wear is compared."] };
    var cur = slots[target], ns = stats(item), cs = stats(cur);
    var total = resTotals(slots, extra), after = {};
    Object.keys(total).forEach(function (r) { after[r] = total[r] - cs.res[r] + ns.res[r]; });
    var lines = [], score = 0;
    function line(label, d, unit, w) { if (!d) return; score += d * w; lines.push({ t: (d > 0 ? "+" : "") + d + unit + " " + label, good: d > 0 }); }
    line("life", ns.life - cs.life, "", 1);
    line("energy shield", ns.es - cs.es, "", 0.6);
    line("% increased life", ns.lifePct - cs.lifePct, "", 4);
    [["fire", "fire res"], ["cold", "cold res"], ["light", "lightning res"], ["chaos", "chaos res"]].forEach(function (r) {
      var d = ns.res[r[0]] - cs.res[r[0]]; if (!d) return;
      var cap = r[0] === "chaos" ? 0 : 75, now = total[r[0]] - pen;
      /* resistance only matters up to the cap */
      var usefulBefore = Math.min(cap, now), usefulAfter = Math.min(cap, after[r[0]] - pen);
      var w = r[0] === "chaos" ? 0.4 : 1.2;
      score += (usefulAfter - usefulBefore) * w + (d - (usefulAfter - usefulBefore)) * 0.1;
      lines.push({ t: (d > 0 ? "+" : "") + d + "% " + r[1] + (r[0] !== "chaos" ? " (" + (after[r[0]] - pen) + "% after swap)" : ""), good: d > 0 });
    });
    if (target === "boo") line("movement speed", ns.ms - cs.ms, "%", 3);
    if (target === "wep" && (ns.dps || cs.dps)) {
      var dd = Math.round((ns.dps - cs.dps) * 10) / 10;
      if (dd) { lines.push({ t: (dd > 0 ? "+" : "") + dd + " attack DPS (" + ns.dps + " vs " + cs.dps + ")", good: dd > 0 }); score += cs.dps ? (dd / cs.dps) * 100 : dd; }
    }
    if ((target === "bod" || target === "wep") && item.links !== (cur ? cur.links : 0)) {
      var ld = item.links - (cur ? cur.links : 0);
      lines.push({ t: (ld > 0 ? "+" : "") + ld + " link" + (Math.abs(ld) === 1 ? "" : "s") + " (" + item.links + "-link vs " + (cur ? cur.links : 0) + ")", good: ld > 0 });
      score += ld * 30;
    }
    var verdict = score > 8 ? "upgrade" : score < -8 ? "worse" : "side";
    if (!cur) verdict = "upgrade";
    var notes = [];
    if (item.req > L) notes.push("Needs level " + item.req + " (you are " + L + ").");
    if (target === "wep") notes.push("Spell damage and skill gems aren't counted.");
    if (item.rarity === "unique" || (cur && cur.rarity === "unique")) notes.push("Unique effects aren't counted.");
    return { slot: target, label: SLOT_NAMES[target], cur: cur, verdict: verdict, score: Math.round(score), lines: lines, notes: notes };
  }
  function scoreOf(it, slots, k, ctx) {
    var s = stats(it); return s.life + (s.res.fire + s.res.cold + s.res.light) * 1.2 + s.res.chaos * 0.4;
  }

  var API = { fromApi: fromApi, fromApiItem: fromApiItem, norm: norm, fromText: fromText, stats: stats, resTotals: resTotals, analyse: analyse, compare: compare, slotOfClass: slotOfClass, clean: clean, SLOT_NAMES: SLOT_NAMES, SLOT_ORDER: SLOT_ORDER, wantLinks: wantLinks };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else root.LedgerGear = API;
})(this);
