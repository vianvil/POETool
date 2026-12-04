(function () {
  "use strict";
  var KEY = "exile-ledger-v1";
  var API = window.ledger || null; /* provided by preload.js inside the desktop app */
  var D = window.LEDGER_DATA, ACTS = D.ACTS, BANDITS = D.BANDITS, SLOTS = D.SLOTS, RARITY = D.RARITY, STATUS = D.STATUS;

  function defState() {
    return {
      v: 1, ui: { op: 90, wide: false },
      char: { name: "", cls: "", level: 1, act: 1, asc: 0 },
      done: {}, bandit: "", custom: {}, seen: {}, snooze: {}, visit: {}, zlvl: {}, auto: {}, noauto: {},
      live: { zone: "", areaLevel: 0, areaId: "", town: false, at: 0, deaths: 0 }, tree: null,
      steps: [
        { id: "ex1", lvl: 2, t: "Example: walk to the first life and damage cluster", pts: 2, done: false, ex: true },
        { id: "ex2", lvl: 6, t: "Example: first notable on your damage path", pts: 3, done: false, ex: true },
        { id: "ex3", lvl: 12, t: "Example: life nodes toward the Scion/class wheel", pts: 4, done: false, ex: true },
        { id: "ex4", lvl: 24, t: "Example: take a defensive notable", pts: 3, done: false, ex: true },
        { id: "ex5", lvl: 38, t: "Example: reach your first keystone", pts: 5, done: false, ex: true }
      ],
      gear: { slots: {}, res: { fire: "", cold: "", light: "", chaos: "" }, account: "", auto: true, sync: null, err: null, clip: null }
    };
  }
  function merge(o) {
    var d = defState(); o = o || {};
    var g = o.gear || {};
    return {
      v: 1, ui: Object.assign({}, d.ui, o.ui || {}), source: o.source || null,
      char: Object.assign({}, d.char, o.char || {}),
      done: o.done || {}, bandit: o.bandit || "", custom: o.custom || {},
      seen: o.seen || {}, snooze: o.snooze || {}, tree: o.tree || null, visit: o.visit || {}, zlvl: o.zlvl || {}, auto: o.auto || {}, noauto: o.noauto || {}, live: Object.assign({}, d.live, o.live || {}),
      steps: Array.isArray(o.steps) ? o.steps : d.steps,
      gear: { slots: g.slots || {}, res: Object.assign({}, d.gear.res, g.res || {}), account: g.account || "", auto: g.auto !== false, sync: g.sync || null, passives: g.passives || null, err: g.err || null, clip: g.clip || null }
    };
  }
  var S = defState();

  var $ = function (s) { return document.querySelector(s); };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function uid() { return Math.random().toString(36).slice(2, 9); }
  function num(v, d) { var n = parseInt(v, 10); return isNaN(n) ? d : n; }
  var ui = { open: {} };

  /* ---------- derived values ---------- */
  function slotOf(id) {
    var s = S.gear.slots[id];
    if (!s) { s = S.gear.slots[id] = { name: "", rarity: "normal", status: "ok", due: "", stats: "", target: "" }; }
    return s;
  }
  function questPts() {
    var p = 0;
    ACTS.forEach(function (a) { a.items.forEach(function (q) { if (q.pp && S.done[q.id]) p += q.pp; }); });
    if (S.done["a2-bandits"] && S.bandit === "kill") p += 1;
    return p;
  }
  function allQuests(a) {
    return a.items.concat((S.custom[a.n] || []).map(function (c) { return { id: c.id, t: c.t, custom: 1 }; }));
  }
  function penalty() {
    var p = 0;
    ACTS.forEach(function (a) { a.items.forEach(function (q) { if (q.pen && S.done[q.id] && q.pen > p) p = q.pen; }); });
    return p;
  }
  function budget() {
    var L = S.char.level;
    var avail = Math.max(0, L - 1) + questPts();
    var spent = 0;
    S.steps.forEach(function (s) { if (s.done) spent += s.pts; });
    return { avail: avail, spent: spent, left: avail - spent };
  }
  function dueSlots() {
    var out = [];
    SLOTS.forEach(function (sl) {
      var s = S.gear.slots[sl[0]]; if (!s || s.status === "done") return;
      var due = s.due !== "" && s.due != null && S.char.level >= num(s.due, 999);
      if (s.status === "need" || due) out.push({ id: sl[0], label: sl[1], s: s, due: due });
    });
    out.sort(function (a, b) { return (b.due ? 1 : 0) - (a.due ? 1 : 0); });
    return out;
  }

  /* ---------- persistence ---------- */
  var timer = null;
  function setStatus(t) { var el = $("#savestate"); if (el) el.textContent = t; }
  function save() { clearTimeout(timer); timer = setTimeout(flush, 400); }
  function flush() {
    if (API) API.saveState(S).then(function (ok) { setStatus(ok ? "" : "Could not save"); });
    else { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  }

  /* ---------- header ---------- */
  function syncHeader() {
    $("#c-name").value = S.char.name; $("#c-cls").value = S.char.cls;
    $("#c-level").value = S.char.level; $("#c-asc").value = S.char.asc;
    $("#c-act").innerHTML = ACTS.map(function (a) { return '<option value="' + a.n + '"' + (a.n === S.char.act ? " selected" : "") + ">Act " + a.n + "</option>"; }).join("") +
      '<option value="11"' + (S.char.act === 11 ? " selected" : "") + ">Maps</option>";
  }
  function updateSummary() {
    var tot = 0, dn = 0;
    ACTS.forEach(function (a) { allQuests(a).forEach(function (q) { tot++; if (S.done[q.id]) dn++; }); });
    $("#sum-camp").innerHTML = dn + "<small>/" + tot + "</small>";
    var b = budget();
    $("#sum-pts").innerHTML = b.spent + "<small>/" + b.avail + "</small>";
    var gs = gearState();
    $("#sum-gear").textContent = gs ? window.LedgerGear.analyse(gs, S.char.level).filter(function (x) { return x.score >= 2; }).length : dueSlots().length;
  }

  /* ---------- tabs ---------- */
  function tab() { var h = location.hash.slice(1); return h === "route" || h === "passives" || h === "gear" || h === "tree" || h === "areas" ? h : "guide"; }

  function routeHTML() {
    var cur = S.char.act;
    var html = ACTS.map(function (a) {
      var items = allQuests(a), tot = items.length, dn = 0, pts = 0;
      items.forEach(function (q) { if (S.done[q.id]) { dn++; if (q.pp) pts += q.pp; } });
      if (S.done["a2-bandits"] && a.n === 2 && S.bandit === "kill") pts += 1;
      var complete = tot > 0 && dn === tot;
      var open = ui.open[a.n] != null ? ui.open[a.n] : a.n === cur;
      var lis = items.map(function (q) {
        var d = !!S.done[q.id];
        var side = "";
        if (q.bandit) {
          side = '<select data-a="bandit" aria-label="Bandit choice">' + BANDITS.map(function (b) {
            return '<option value="' + b[0] + '"' + (S.bandit === b[0] ? " selected" : "") + ">" + esc(b[1]) + "</option>";
          }).join("") + "</select>" + '<span class="npc">' + esc(q.npc) + "</span>";
        } else if (q.custom) {
          side = '<button type="button" class="linkbtn" data-a="cdel" data-n="' + a.n + '" data-id="' + q.id + '">remove</button>';
        } else if (q.ms) {
          side = q.pen ? '<span class="warnchip">Resist penalty −' + q.pen + "%</span>" : "";
        } else {
          side = (q.pp ? '<span class="pp">+' + q.pp + " pt</span>" : "") + '<span>' + esc(q.npc) + ", " + esc(q.r.replace(/^\+\d passive points?(, )?/, "")) + "</span>";
          if (q.pp && /respec/.test(q.r)) side = '<span class="pp">+' + q.pp + " pt</span><span>" + esc(q.npc) + ", +2 respec</span>";
          else if (q.pp) side = '<span class="pp">+' + q.pp + " pt</span><span>" + esc(q.npc) + "</span>";
        }
        var tag = d && S.auto[q.id] ? '<span class="tag" title="Ticked from the game log">auto</span>' : !d && visited(a, q) ? '<span class="tag" title="You have been to this quest\'s zone">visited</span>' : "";
        return '<li class="q' + (d ? " done" : "") + (q.ms ? " ms" : "") + '"><label><input type="checkbox" data-a="q" data-id="' + q.id + '"' + (d ? " checked" : "") + '><span class="qt">' + esc(q.t) + "</span>" + tag + '</label><div class="side">' + side + "</div></li>";
      }).join("");
      return '<details class="act' + (complete ? " complete" : "") + '" data-n="' + a.n + '"' + (open ? " open" : "") + ">" +
        '<summary><span class="actno">' + (a.n === 10 ? "X" : ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"][a.n]) + "</span>" +
        '<span class="meta"><h3>Act ' + a.n + '</h3><span class="bar"><i style="width:' + (tot ? Math.round(dn / tot * 100) : 0) + '%"></i></span></span>' +
        '<span class="count">' + dn + "/" + tot + (pts ? " · " + pts + " pts" : "") + "</span></summary>" +
        '<ul class="qs">' + lis + "</ul>" +
        '<form class="addrow" data-a="cadd" data-n="' + a.n + '"><input type="text" id="cadd-' + a.n + '" placeholder="Add your own step for this act" aria-label="New step for Act ' + a.n + '" autocomplete="off"><button type="submit">Add</button></form></details>';
    }).join("");
    var pen = penalty();
    return '<div class="hint">Resistance penalty now: −' + pen + "%. Quest points tracked: " + questPts() + " of 24 possible (bandits set to Kill all).</div>" + html;
  }

  function passHTML() {
    var b = budget(), L = S.char.level;
    var steps = S.steps.map(function (s, i) { return { s: s, i: i }; }).sort(function (x, y) { return x.s.lvl - y.s.lvl || x.i - y.i; });
    var next = steps.filter(function (x) { return !x.s.done; })[0];
    var hasEx = S.steps.some(function (s) { return s.ex; });
    var nextHTML;
    if (!next) nextHTML = '<span class="empty">Every step on the plan is ticked off.</span>';
    else if (next.s.lvl > L) nextHTML = "<b>" + esc(next.s.t) + '</b> <span class="hint">unlocks at level ' + next.s.lvl + " (" + next.s.pts + " pt" + (next.s.pts === 1 ? "" : "s") + ")</span>";
    else if (next.s.pts > b.left) nextHTML = "<b>" + esc(next.s.t) + '</b> <span class="hint">needs ' + next.s.pts + " pts, you have " + Math.max(0, b.left) + " unspent. Check for missed quest points on the Route tab.</span>";
    else nextHTML = "<b>" + esc(next.s.t) + '</b> <span class="hint">take it now (' + next.s.pts + " pt" + (next.s.pts === 1 ? "" : "s") + ")</span>";
    var rows = steps.map(function (x) {
      var s = x.s, locked = s.lvl > L && !s.done;
      return '<li class="step' + (s.done ? " done" : "") + (locked ? " locked" : "") + '"><input type="checkbox" data-a="step" data-id="' + s.id + '"' + (s.done ? " checked" : "") + ' aria-label="Done">' +
        '<input type="number" data-a="slvl" data-id="' + s.id + '" value="' + s.lvl + '" min="1" max="100" title="Level" aria-label="Level" inputmode="numeric"><input type="text" data-a="stext" data-id="' + s.id + '" value="' + esc(s.t) + '" aria-label="Step text" autocomplete="off">' +
        '<input type="number" data-a="spts" data-id="' + s.id + '" value="' + s.pts + '" min="0" max="40" title="Points" aria-label="Points" inputmode="numeric">' +
        '<span class="tail">' + (s.link && /^https:\/\//.test(s.link) ? '<a href="' + esc(s.link) + '" target="_blank" rel="noopener">Tree</a>' : "") +
        (s.ex ? '<span class="tag">Example</span>' : '<button type="button" class="linkbtn" data-a="sdel" data-id="' + s.id + '">remove</button>') + "</span></li>";
    }).join("");
    var pct = b.avail ? Math.min(100, Math.round(b.spent / b.avail * 100)) : 0;
    return '<section class="card pad"><div class="budget">' +
      '<div><span class="label">Earned</span><b>' + b.avail + '</b><span class="hint">level ' + L + " + " + questPts() + " from quests</span></div>" +
      '<div><span class="label">Planned and ticked</span><b>' + b.spent + '</b></div>' +
      '<div><span class="label">Unspent</span><b style="color:' + (b.left < 0 ? "var(--bad)" : "var(--fg)") + '">' + b.left + "</b></div></div>" +
      '<div class="bar pass" style="margin-top:12px"><i style="width:' + pct + '%"></i></div></section>' +
      '<section class="card pad next"><span class="label">Next up</span><div>' + nextHTML + "</div></section>" +
      importHTML() +
      '<section class="card"><div class="pad" style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center"><h2>Leveling plan</h2><div style="display:flex;gap:8px;flex-wrap:wrap">' +
      '<button type="button" data-a="tickall">Tick all up to level ' + L + "</button>" + (hasEx ? '<button type="button" class="ghost" data-a="clearex">Clear examples</button>' : "") + "</div></div>" +
      (hasEx ? '<div class="pad hint" style="padding-top:0">The rows marked Example are placeholders. Replace them with the nodes your build takes, in order.</div>' : "") +
      '<ul class="steps">' + (rows || '<li class="pad empty">No steps yet. Add your first one below.</li>') + "</ul>" +
      '<form class="stepform" data-a="sadd"><input type="number" id="s-lvl" min="1" max="100" value="' + L + '" aria-label="Level" inputmode="numeric"><input type="text" id="s-txt" placeholder="Nodes to take, e.g. Thread of Hope route, 4 pts" aria-label="Node description" autocomplete="off"><input type="number" id="s-pts" min="1" max="30" value="1" aria-label="Points" inputmode="numeric"><button type="submit" class="primary">Add step</button></form></section>';
  }

  function resChips() {
    var pen = penalty();
    var defs = [["fire", "Fire"], ["cold", "Cold"], ["light", "Lightning"], ["chaos", "Chaos"]];
    return defs.map(function (d) {
      var raw = S.gear.res[d[0]], v = raw === "" ? null : parseInt(raw, 10), cls = "none", txt = "Enter your sheet value";
      if (v != null && !isNaN(v)) {
        if (d[0] === "chaos") { cls = v < 0 ? "neg" : "ok"; txt = v < 0 ? "Negative: " + v + "%" : "Fine at " + v + "%"; }
        else if (v >= 75) { cls = "ok"; txt = "Capped" + (v > 75 ? " (+" + (v - 75) + " spare)" : ""); }
        else { cls = "need"; txt = "Needs +" + (75 - v) + "% to cap"; }
      }
      return '<div class="cell"><span class="label">' + d[1] + '</span><input type="number" data-a="res" data-k="' + d[0] + '" value="' + esc(raw) + '" placeholder="%" aria-label="' + d[1] + ' resistance" inputmode="numeric"><span class="chip ' + cls + '" id="chip-' + d[0] + '">' + txt + "</span></div>";
    }).join("") + "";
  }
  function queueHTML() {
    var q = dueSlots();
    if (!q.length) return '<span class="empty">Nothing flagged. Mark a slot as Replace soon or give it a level to swap by.</span>';
    return '<ul class="queue">' + q.map(function (x) {
      return "<li><b>" + esc(x.label) + '</b><span class="nm r-' + x.s.rarity + '">' + esc(x.s.name || "empty") + "</span>" +
        (x.s.target ? '<span class="hint">aim for: ' + esc(x.s.target) + "</span>" : "") +
        (x.due ? '<span class="warnchip">swap level ' + esc(x.s.due) + " reached</span>" : "") + "</li>";
    }).join("") + "</ul>";
  }
  function manualGearHTML() {
    var pen = penalty();
    var cards = SLOTS.map(function (sl) {
      var s = slotOf(sl[0]);
      var opts = function (arr, cur) { return arr.map(function (o) { return '<option value="' + o[0] + '"' + (cur === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join(""); };
      return '<div class="card slot' + (s.status === "need" ? " need" : "") + '"><header><h3>' + sl[1] + "</h3></header>" +
        '<input type="text" class="nm r-' + s.rarity + '" data-a="g" data-s="' + sl[0] + '" data-f="name" value="' + esc(s.name) + '" placeholder="Item you wear now" aria-label="' + sl[1] + ' item" autocomplete="off">' +
        '<div class="row2"><label><span class="label">Rarity</span><select data-a="gsel" data-s="' + sl[0] + '" data-f="rarity">' + opts(RARITY, s.rarity) + "</select></label>" +
        '<label><span class="label">Status</span><select data-a="gsel" data-s="' + sl[0] + '" data-f="status">' + opts(STATUS, s.status) + "</select></label>" +
        '<label><span class="label">Swap at Lv</span><input type="number" min="1" max="100" data-a="g" data-s="' + sl[0] + '" data-f="due" value="' + esc(s.due) + '" inputmode="numeric"></label></div>' +
        '<textarea data-a="g" data-s="' + sl[0] + '" data-f="stats" placeholder="Key mods or links" aria-label="' + sl[1] + ' mods">' + esc(s.stats) + "</textarea>" +
        '<input type="text" data-a="g" data-s="' + sl[0] + '" data-f="target" value="' + esc(s.target) + '" placeholder="Upgrade target, e.g. +life, +fire res boots" aria-label="' + sl[1] + ' upgrade target" autocomplete="off"></div>';
    }).join("");
    return '<section class="card pad"><div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:10px"><h2>Resistances</h2><span class="hint">Type the values from your character sheet. Penalty active: −' + pen + "%</span></div>" +
      '<div class="res" id="res">' + resChips() + "</div></section>" +
      '<section class="card pad"><h2 style="margin-bottom:8px">Upgrade queue</h2><div id="queue">' + queueHTML() + "</div></section>" +
      '<div class="slots">' + cards + "</div>";
  }

  function render() {
    var t = tab();
    $("#app").innerHTML = t === "passives" ? passHTML() : t === "gear" ? gearHTML() : routeHTML();
    document.querySelectorAll("nav a").forEach(function (a) { a.classList.toggle("on", a.dataset.tab === t); if (a.dataset.tab === t) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    updateSummary();
  }

  /* ---------- events ---------- */
  var app = $("#app");
  app.addEventListener("change", function (e) {
    var t = e.target, a = t.dataset.a;
    if (a === "q") {
      S.done[t.dataset.id] = t.checked;
      if (!t.checked && S.auto[t.dataset.id]) { delete S.auto[t.dataset.id]; S.noauto[t.dataset.id] = true; }
      save(); render();
    }
    else if (a === "bandit") { S.bandit = t.value; save(); render(); }
    else if (a === "step") { S.steps.forEach(function (s) { if (s.id === t.dataset.id) s.done = t.checked; }); save(); render(); }
    else if (a === "gsel") { slotOf(t.dataset.s)[t.dataset.f] = t.value; save(); render(); }
    else if (a === "slvl") { S.steps.forEach(function (s) { if (s.id === t.dataset.id) s.lvl = Math.min(100, Math.max(1, num(t.value, s.lvl))); }); save(); render(); }
    else if (a === "spts") { S.steps.forEach(function (s) { if (s.id === t.dataset.id) s.pts = Math.min(40, Math.max(0, num(t.value, s.pts))); }); save(); render(); }
  });
  app.addEventListener("input", function (e) {
    var t = e.target, a = t.dataset.a;
    if (a === "stext") { S.steps.forEach(function (s) { if (s.id === t.dataset.id) s.t = t.value; }); save(); }
    else if (a === "g") {
      slotOf(t.dataset.s)[t.dataset.f] = t.value; save();
      if (t.dataset.f === "due" || t.dataset.f === "name" || t.dataset.f === "target") { $("#queue").innerHTML = queueHTML(); updateSummary(); }
    } else if (a === "res") {
      S.gear.res[t.dataset.k] = t.value; save();
      var tmp = document.createElement("div"); tmp.innerHTML = resChips();
      ["fire", "cold", "light", "chaos"].forEach(function (k) { var n = tmp.querySelector("#chip-" + k), o = $("#chip-" + k); if (n && o) { o.className = n.className; o.textContent = n.textContent; } });
    }
  });
  app.addEventListener("submit", function (e) {
    e.preventDefault();
    var f = e.target, a = f.dataset.a;
    if (a === "cadd") {
      var n = f.dataset.n, inp = f.querySelector("input"), v = inp.value.trim();
      if (!v) return;
      (S.custom[n] = S.custom[n] || []).push({ id: "c-" + uid(), t: v });
      ui.open[n] = true; save(); render();
    } else if (a === "sadd") {
      var txt = $("#s-txt").value.trim(); if (!txt) { $("#s-txt").focus(); return; }
      S.steps.push({ id: "s-" + uid(), lvl: Math.min(100, Math.max(1, num($("#s-lvl").value, 1))), t: txt, pts: Math.max(1, num($("#s-pts").value, 1)), done: false });
      save(); render();
    }
  });
  app.addEventListener("click", function (e) {
    var b = e.target.closest("[data-a]"); if (!b || b.tagName !== "BUTTON") return;
    var a = b.dataset.a;
    if (a === "cdel") { var n = b.dataset.n; S.custom[n] = (S.custom[n] || []).filter(function (c) { return c.id !== b.dataset.id; }); delete S.done[b.dataset.id]; save(); render(); }
    else if (a === "sdel") { S.steps = S.steps.filter(function (s) { return s.id !== b.dataset.id; }); save(); render(); }
    else if (a === "tickall") { S.steps.forEach(function (s) { if (s.lvl <= S.char.level) s.done = true; }); save(); render(); }
    else if (a === "clearex") { S.steps = S.steps.filter(function (s) { return !s.ex; }); save(); render(); }
    else if (a === "impgo") { runImport($("#imp-code").value).then(function (r) { ui.imp = r; render(); }); }
    else if (a === "impreplace") applyImport(false);
    else if (a === "impappend") applyImport(true);
    else if (a === "impcancel") { ui.imp = null; render(); }
    else if (a === "srcclear") { S.source = null; save(); render(); }
  });
  document.addEventListener("toggle", function (e) {
    var d = e.target; if (d && d.classList && d.classList.contains("act")) ui.open[d.dataset.n] = d.open;
  }, true);

  $("#hdr").addEventListener("input", function (e) {
    var id = e.target.id;
    if (id === "c-name") S.char.name = e.target.value;
    else if (id === "c-cls") S.char.cls = e.target.value;
    else if (id === "c-level") { S.char.level = Math.min(100, Math.max(1, num(e.target.value, 1))); updateSummary(); }
    else if (id === "c-asc") { S.char.asc = Math.min(8, Math.max(0, num(e.target.value, 0))); }
    else return;
    save();
  });
  $("#hdr").addEventListener("change", function (e) {
    if (e.target.id === "c-act") { S.char.act = num(e.target.value, 1); ui.open = {}; save(); render(); }
    else if (e.target.id === "c-level") { e.target.value = S.char.level; render(); }
  });
  window.addEventListener("hashchange", function () { render(); });

  var tools = $("#tools");
  tools.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    var a = b.dataset.a, msg = $("#toolmsg");
    if (a === "copy") {
      var text = JSON.stringify(S);
      var done = function () { msg.textContent = "Backup copied."; };
      var fallback = function () { var ta = $("#importbox"); ta.value = text; ta.focus(); ta.select(); msg.textContent = "Copy blocked. The backup is in the box, press copy yourself."; };
      try { navigator.clipboard.writeText(text).then(done, fallback); } catch (er) { fallback(); }
    } else if (a === "import") {
      try { var o = JSON.parse($("#importbox").value); S = merge(o); save(); syncHeader(); render(); msg.textContent = "Restored."; }
      catch (er) { msg.textContent = "That text is not a valid backup."; }
    } else if (a === "reset") { $("#resetask").hidden = false; }
    else if (a === "resetno") { $("#resetask").hidden = true; }
    else if (a === "reset2") { S = defState(); $("#resetask").hidden = true; save(); syncHeader(); render(); msg.textContent = "Everything reset."; }
  });

  /* ---------- build import ---------- */
  /* import-core */
  function b64bytes(str) {
    str = String(str).replace(/-/g, "+").replace(/_/g, "/").replace(/[^A-Za-z0-9+\/=]/g, "");
    while (str.length % 4) str += "=";
    var bin = atob(str), u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }
  function decodeTree(code) {
    var b = b64bytes(code);
    if (b.length < 7) throw new Error("short");
    var dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    var ver = dv.getUint32(0, false);
    if (ver < 4 || ver > 30) throw new Error("version");
    var n = b[6], off = 7, nodes = [], i;
    if (off + n * 2 > b.length) throw new Error("length");
    for (i = 0; i < n; i++) { nodes.push(dv.getUint16(off, false)); off += 2; }
    if (ver >= 5 && off < b.length) {
      var m = b[off++];
      for (i = 0; i < m && off + 2 <= b.length; i++) { nodes.push(dv.getUint16(off, false)); off += 2; }
    }
    return { ver: ver, cls: b[4], asc: b[5], nodes: nodes };
  }
  async function inflateBytes(u8, fmt) {
    var ds = new DecompressionStream(fmt), w = ds.writable.getWriter();
    w.write(u8).catch(function () {}); w.close().catch(function () {});
    return new TextDecoder().decode(await new Response(ds.readable).arrayBuffer());
  }
  async function inflateCode(code) {
    var u = b64bytes(code), out;
    try { out = await inflateBytes(u, "deflate"); } catch (e) { out = await inflateBytes(u, "deflate-raw"); }
    if (out.indexOf("<Spec") < 0) throw new Error("not a build");
    return out;
  }
  function unent(s) { return s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"); }
  function xattr(s, n) { var m = new RegExp("\\b" + n + '="([^"]*)"').exec(s); return m ? unent(m[1]) : ""; }
  var TREE_URL = /^https:\/\/(www\.)?pathofexile\.com\/(fullscreen-)?passive-skill-tree\//;
  function parsePob(xml) {
    var specs = [], re = /<Spec\b([^>]*?)(?:\/>|>([\s\S]*?)<\/Spec>)/g, m, i = 0;
    while ((m = re.exec(xml))) {
      i++;
      var attrs = m[1], body = m[2] || "";
      var nodes = xattr(attrs, "nodes").split(",").map(function (x) { return parseInt(x, 10); }).filter(function (x) { return isFinite(x); });
      var u = /<URL>([\s\S]*?)<\/URL>/.exec(body), url = u ? unent(u[1]).trim() : "";
      if (!TREE_URL.test(url)) url = "";
      if (!nodes.length && url) { try { nodes = decodeTree(url.split("/").pop().split("?")[0]).nodes; } catch (e) {} }
      specs.push({ title: (xattr(attrs, "title") || "Tree " + i).trim(), nodes: nodes, url: url });
    }
    return specs;
  }
  function pobClass(xml) {
    var m = /<Build\b([^>]*)>/.exec(xml); if (!m) return "";
    var asc = xattr(m[1], "ascendClassName"), c = xattr(m[1], "className");
    return asc && asc !== "None" ? asc : c;
  }
  async function importCore(text) {
    var m = /passive-skill-tree\/([A-Za-z0-9_=-]+)/i.exec(text);
    var code = m ? m[1] : String(text).replace(/\s+/g, "");
    if (m || /^AAAA/.test(code)) {
      var t = decodeTree(code);
      return { specs: [{ title: "Imported tree", nodes: t.nodes, url: "https://www.pathofexile.com/passive-skill-tree/" + code }], cls: "" };
    }
    var xml = await inflateCode(code), specs = parsePob(xml);
    if (!specs.length) throw new Error("no specs");
    return { specs: specs, cls: pobClass(xml) };
  }
  function lvlFromTitle(t) {
    var m = /(?:lv|lvl|level)\.?\s*(\d{1,3})/i.exec(t) || /\b(\d{1,3})\s*(?:lv|lvl|level)\b/i.exec(t) || /^\s*(\d{1,3})\b/.exec(t);
    var n = m ? parseInt(m[1], 10) : NaN;
    return n >= 1 && n <= 100 ? n : null;
  }
  function specsToSteps(specs, mkid) {
    var prev = new Set(), last = 1, out = [];
    specs.forEach(function (sp, si) {
      var cur = new Set(sp.nodes), add = 0, rem = 0;
      cur.forEach(function (id) { if (!prev.has(id)) add++; });
      prev.forEach(function (id) { if (!cur.has(id)) rem++; });
      var lv = lvlFromTitle(sp.title); if (lv == null) lv = last; last = lv;
      if (add || rem) out.push({ id: mkid(), lvl: lv, t: sp.title + ": +" + add + " node" + (add === 1 ? "" : "s") + (rem ? ", " + rem + " respecced" : ""), pts: Math.max(0, add - rem), done: false, link: sp.url || "", spec: si });
      prev = cur;
    });
    return out;
  }
  /* end import-core */
  async function runImport(text) {
    text = (text || "").trim();
    if (!text) return { msg: "Paste a build first." };
    if (/^https?:\/\//i.test(text) && !/passive-skill-tree\//i.test(text)) {
      var mx = /^https:\/\/(www\.)?maxroll\.gg\//i.test(text);
      if (mx) { S.source = { url: text.split(/\s/)[0], title: "Maxroll build guide" }; save(); }
      return { msg: (mx ? "Saved as your guide link. " : "") + "A web link can't be read from this page. In the planner, export the build to Path of Building and paste that code here, or paste a pathofexile.com passive tree link." };
    }
    var r;
    try { r = await importCore(text); } catch (e) { return { msg: "Could not read that build. Paste a Path of Building code or a pathofexile.com passive tree link." }; }
    var steps = specsToSteps(r.specs, function () { return "i-" + uid(); });
    if (!steps.length) return { msg: "That build has no passive nodes to import." };
    var last = r.specs[r.specs.length - 1];
    return { msg: "Found " + r.specs.length + " tree stage" + (r.specs.length === 1 ? "" : "s") + " and " + last.nodes.length + " nodes in the final tree.", steps: steps, cls: r.cls,
      specs: r.specs.map(function (sp) { return { title: sp.title, nodes: sp.nodes, url: sp.url || "" }; }) };
  }
  function applyImport(append) {
    var im = ui.imp; if (!im || !im.steps) return;
    S.steps = append ? S.steps.concat(im.steps) : im.steps;
    if (im.specs && im.specs.length) { S.tree = { specs: im.specs, cls: im.cls || "", at: Date.now(), stage: null }; TREE.cache = null; }
    if (im.cls && !S.char.cls) { S.char.cls = im.cls; syncHeader(); }
    ui.imp = { msg: "Imported " + im.steps.length + " step" + (im.steps.length === 1 ? "" : "s") + ". Check the levels and points below." };
    save(); render();
  }
  function importHTML() {
    var im = ui.imp || {}, src = S.source, link = "";
    if (src && /^https:\/\//.test(src.url)) link = '<div class="hint" style="margin-top:8px">Guide: <a href="' + esc(src.url) + '" target="_blank" rel="noopener">' + esc(src.title || src.url) + '</a> <button type="button" class="linkbtn" data-a="srcclear">remove</button></div>';
    var prev = "";
    if (im.steps) {
      prev = '<ul class="imp-list">' + im.steps.map(function (s) { return "<li><span>Lv " + s.lvl + "</span><span>" + esc(s.t) + "</span><span class=\"pp\">" + s.pts + "</span></li>"; }).join("") + "</ul>" +
        '<div class="hint" style="margin-top:6px">Counts include ascendancy nodes, so edit the points on any step where that matters.</div>' +
        '<div class="impbtns"><button type="button" class="primary" data-a="impreplace">Replace my plan</button><button type="button" data-a="impappend">Add to my plan</button><button type="button" class="ghost" data-a="impcancel">Cancel</button></div>';
    }
    return '<section class="card pad" id="import"><h2>Import a build</h2>' +
      '<div class="hint" style="margin-top:4px">Paste a Path of Building code (the Maxroll planner exports one) or a pathofexile.com passive tree link. Each tree stage becomes a step, sized by the nodes it adds.</div>' +
      '<textarea id="imp-code" placeholder="Paste a Path of Building code or tree link" aria-label="Build code" spellcheck="false"></textarea>' +
      '<div class="impbtns"><button type="button" class="primary" data-a="impgo">Read build</button></div>' +
      '<div class="hint" style="margin-top:6px" role="status">' + esc(im.msg || "") + "</div>" + prev + link + "</section>";
  }

  /* ---------- gear: automatic ---------- */
  var GR = window.LedgerGear, syncing = false, lastAuto = 0;
  function gearState() {
    var sy = S.gear.sync;
    if (!sy || !sy.slots || !sameName(sy.character, S.char.name)) return null;
    return { slots: sy.slots, flasks: sy.flasks || [], synced: true };
  }
  function sameName(a, b) { return String(a || "").toLowerCase() === String(b || "").toLowerCase() && !!a; }
  function banditRes() { return S.bandit === "alira" && S.done["a2-bandits"] ? 15 : 0; }
  /* resistances shown in game, as far as gear can tell: gear + bandit − Kitava penalty */
  function effRes() {
    var gs = gearState(); if (!gs) return null;
    var t = GR.resTotals(gs.slots), pen = penalty(), br = banditRes(), tr = treeRes() || { fire: 0, cold: 0, light: 0, chaos: 0, none: true };
    return { fire: t.fire + tr.fire + br - pen, cold: t.cold + tr.cold + br - pen, light: t.light + tr.light + br - pen, chaos: t.chaos + tr.chaos - pen, gear: t, tree: tr, bandit: br, pen: pen };
  }
  /* resistances from allocated passives and socketed jewels; null until both the sync and the tree data are in */
  function treeRes() {
    var h = passivesNow(); if (!h) return null;
    if (!TREE.model) { loadTree(); return null; }
    var key = h.length + ":" + h[h.length - 1] + ":" + (S.gear.passives.at || 0);
    if (TREE.resCache && TREE.resCache.key === key) return TREE.resCache.r;
    var mods = [];
    h.forEach(function (id) { var nd = TREE.model.nodes[id]; if (nd && nd.kind !== "mastery") mods = mods.concat(nd.stats || []); });
    (S.gear.passives.jewels || []).forEach(function (j) { mods = mods.concat(j); });
    var r = GR.stats({ mods: mods }).res;
    r.jewels = (S.gear.passives.jewels || []).length;
    TREE.resCache = { key: key, r: r };
    return r;
  }
  function syncGear(manual) {
    if (!API || !API.fetchGear || !S.gear.account || syncing) return;
    syncing = true; LIVE.gearBusy = true;
    if (manual) render();
    API.fetchGear(S.gear.account, S.char.name).then(function (r) {
      syncing = false; LIVE.gearBusy = false;
      if (r && r.ok) {
        var ch = r.character || (r.data && r.data.character) || { name: S.char.name };
        adoptCharacter(ch);
        var parsed = GR.fromApi(r.data);
        S.gear.sync = { at: Date.now(), slots: parsed.slots, flasks: parsed.flasks, character: ch.name || S.char.name };
        S.gear.err = null; S.gear.chars = null;
        /* passives after items: the character lookup is cached by then */
        if (API.fetchPassives) API.fetchPassives(S.gear.account, ch.name || S.char.name).then(onPassives, function () {});
      } else if (r && r.code === "soon" && !manual) {
        setTimeout(function () { syncGear(false); }, 16000); /* the site was asked a moment ago; try once more after the pause */
      } else if (r && (manual || r.code !== "soon")) {
        S.gear.err = { code: r.code, msg: r.msg, at: Date.now(), debug: r.debug || (r.lastDebug ? [r.lastDebug] : null) };
        S.gear.chars = r.code === "nochar" ? r.chars : null;
      }
      save(); syncHeader(); render();
    }, function (e) { syncing = false; LIVE.gearBusy = false; S.gear.err = { code: "app", msg: String(e && e.message || e), at: Date.now() }; render(); });
  }
  /* the site's spelling and level win over what was typed or read from the log */
  function adoptCharacter(ch) {
    if (!ch || !ch.name) return;
    if (!sameName(ch.name, S.char.name)) { S.char.name = ch.name; LIVE.other = ""; }
    else S.char.name = ch.name;
    if (ch.cls) S.char.cls = ch.cls;
    if (ch.level) S.char.level = Math.max(1, Math.min(100, ch.level));
  }
  function autoSync() {
    if (!S.gear.auto || !S.gear.account || Date.now() - lastAuto < 60000) return;
    lastAuto = Date.now(); syncGear(false);
  }
  function onClipItem(text) {
    var it = GR.fromText(text);
    var first = String(text || "").split(/\r?\n/)[0].slice(0, 80);
    if (!it || !it.slot) { LIVE.clipNote = { at: Date.now(), msg: "Copied, but not something you wear: " + first }; if (tab() === "gear") render(); return; }
    if (it.slot === "flask") { LIVE.clipNote = { at: Date.now(), msg: "Flasks aren't compared." }; if (tab() === "gear") render(); return; }
    LIVE.clipNote = null;
    S.gear.clip = { item: it, at: Date.now() };
    save();
    if (tab() === "guide" || tab() === "gear") render(); else updateSummary();
  }
  function compareClip() {
    var c = S.gear.clip, gs = gearState();
    if (!c) return null;
    if (!gs) return { slot: c.item.slot === "ring" ? "r1" : c.item.slot, label: GR.SLOT_NAMES[c.item.slot] || "Ring", verdict: "unknown", lines: GR.stats ? statLines(c.item) : [], notes: ["Connect your character on the Gear tab to compare with what you wear."] };
    return GR.compare(c.item, gs, { level: S.char.level, penalty: penalty(), extraRes: extraResNow() });
  }
  function extraResNow() {
    var tr = treeRes() || {}, b = banditRes();
    return { fire: b + (tr.fire || 0), cold: b + (tr.cold || 0), light: b + (tr.light || 0), chaos: tr.chaos || 0 };
  }
  function statLines(it) {
    var st = GR.stats(it), out = [];
    if (st.life) out.push({ t: "+" + st.life + " life", good: true });
    [["fire", "fire"], ["cold", "cold"], ["light", "lightning"], ["chaos", "chaos"]].forEach(function (r) { if (st.res[r[0]]) out.push({ t: (st.res[r[0]] > 0 ? "+" : "") + st.res[r[0]] + "% " + r[1] + " res", good: st.res[r[0]] > 0 }); });
    if (st.ms) out.push({ t: "+" + st.ms + "% movement speed", good: true });
    return out;
  }
  function verdictText(c) { return { upgrade: "Upgrade", worse: "Worse", side: "Sidegrade", unknown: "Copied" }[c.verdict] || "Copied"; }
  function cmpBody(c, short) {
    var lines = (c.lines || []).map(function (l) { return '<span class="chip ' + (l.good ? "ok" : "neg") + '">' + esc(l.t) + "</span>"; }).join(" ");
    if (!lines && c.verdict !== "unknown") lines = '<span class="hint">No difference in life, resistances or speed.</span>';
    var vs = c.cur ? '<div class="hint">vs ' + esc(c.cur.name || c.cur.base) + "</div>" : (c.slot && c.verdict !== "unknown" ? '<div class="hint">That slot is empty.</div>' : "");
    return '<div class="cmp">' + lines + "</div>" + vs + ((c.notes || []).length ? '<div class="hint">' + esc(c.notes.join(" ")) + "</div>" : "");
  }
  function ago(t) {
    var s = Math.round((Date.now() - t) / 1000);
    return s < 60 ? "just now" : s < 3600 ? Math.round(s / 60) + " min ago" : Math.round(s / 3600) + " h ago";
  }
  function itemChips(it) {
    var st = GR.stats(it), c = [];
    if (st.life) c.push(st.life + " life");
    if (st.es) c.push(st.es + " ES");
    var r = [["fire", "F"], ["cold", "C"], ["light", "L"], ["chaos", "Ch"]].filter(function (x) { return st.res[x[0]]; }).map(function (x) { return st.res[x[0]] + x[1]; });
    if (r.length) c.push(r.join(" ") + " res");
    if (st.ms) c.push(st.ms + "% speed");
    if (st.dps) c.push(st.dps + " DPS");
    if (it.links >= 3) c.push(it.links + "L");
    return c.map(function (x) { return '<span class="chip none">' + esc(x) + "</span>"; }).join(" ");
  }
  function setupHTML() {
    var g = S.gear, err = g.err;
    var errHTML = "";
    if (err) {
      errHTML = '<div class="gerr">' + esc(err.msg) + (err.code === "private" ? ' <a href="https://www.pathofexile.com/my-account/privacy" target="_blank" rel="noopener">Open privacy settings</a>' : "") + "</div>";
      if (g.chars && g.chars.length) errHTML += '<div class="gchars">' + g.chars.map(function (c) { return '<button type="button" data-a="gpick" data-name="' + esc(c.name) + '">' + esc(c.name) + ' <span class="hint">' + esc((c.cls || "") + " " + (c.level || "")) + "</span></button>"; }).join("") + "</div>";
      if (err.debug) errHTML += '<details class="gdebug"><summary>Technical details</summary><pre>' + esc(JSON.stringify(err.debug, null, 1)) + '</pre><button type="button" data-a="gcopy" data-text="' + esc(JSON.stringify({ code: err.code, msg: err.msg, debug: err.debug })) + '">Copy details</button></details>';
    }
    if (LIVE.passErr && !err) errHTML += '<div class="gerr">Passive tree: ' + esc(LIVE.passErr) + "</div>";
    if (!g.account || LIVE.gearEdit) {
      return '<section class="card pad"><h2>Read your gear automatically</h2>' +
        '<div class="hint" style="margin-top:4px">The app reads what you wear from pathofexile.com, the same place Path of Building imports from. It syncs on its own when you level up or enter a town.</div>' +
        '<ol class="hint steps-help"><li>Your account name is at the top right of pathofexile.com when you log in. It ends in #1234.</li><li>Your Characters tab has to be public: <a href="https://www.pathofexile.com/my-account/privacy" target="_blank" rel="noopener">privacy settings</a>.</li></ol>' +
        '<div class="gform"><label><span class="label">Account name</span><input type="text" id="gacct" value="' + esc(g.account) + '" placeholder="YourName#1234" autocomplete="off" spellcheck="false"></label>' +
        '<label><span class="label">Character (optional)</span><input type="text" id="gchar" value="' + esc(S.char.name) + '" placeholder="Leave empty to pick from a list" autocomplete="off" spellcheck="false"></label></div>' +
        '<div class="impbtns"><button type="button" class="primary" data-a="gconnect">Connect</button>' + (LIVE.gearEdit ? '<button type="button" class="ghost" data-a="gtab" data-tab="gear">Cancel</button>' : "") + "</div>" + errHTML + "</section>";
    }
    var sy = gearState();
    var status = LIVE.gearBusy ? "Syncing…" : sy ? "Synced " + ago(S.gear.sync.at) : "Not synced yet";
    return '<section class="card pad gsync"><div class="gsrow"><div><b>' + esc(S.char.name || "No character yet") + '</b> <span class="hint">' + esc(g.account) + " · " + status + "</span></div>" +
      '<div class="impbtns" style="margin:0"><button type="button" class="primary" data-a="gsync"' + (LIVE.gearBusy ? " disabled" : "") + '>Sync now</button><button type="button" class="ghost" data-a="gchange">Change</button></div></div>' +
      '<div class="gtoggles"><label><input type="checkbox" data-a="gauto"' + (g.auto ? " checked" : "") + "> Sync on level-up and in town</label>" +
      '<label><input type="checkbox" data-a="gclipw"' + (LIVE.clipWatch !== false ? " checked" : "") + "> Check items I copy with Ctrl+C</label></div>" + errHTML + "</section>";
  }
  function gearHTML() {
    var gs = gearState(), html = setupHTML();
    var clip = S.gear.clip;
    if (clip) {
      var c = compareClip();
      html += '<section class="card pad gcard ' + (c.verdict === "upgrade" ? "good" : c.verdict === "worse" ? "warn" : "info") + '"><span class="label">Copied item · ' + esc(c.label || "") + " · " + ago(clip.at) + '</span><h2><span class="r-' + clip.item.rarity + '">' + esc(clip.item.name || clip.item.base) + "</span> · " + esc(verdictText(c)) + "</h2>" + cmpBody(c) +
        '<div class="gact"><button type="button" class="ghost" data-a="gclipx">Dismiss</button></div></section>';
    } else if (LIVE.clipWatch !== false) {
      html += '<div class="hint">Hover an item in game and press Ctrl+C to see if it beats what you wear.</div>';
    }
    if (LIVE.clipNote && Date.now() - LIVE.clipNote.at < 60000) html += '<div class="hint warnline">' + esc(LIVE.clipNote.msg) + "</div>";
    if (!gs) {
      html += '<details class="card pad manual"' + (S.gear.account ? "" : " open") + '><summary>Track gear by hand instead</summary><div class="panel" style="margin-top:12px">' + manualGearHTML() + "</div></details>";
      return html;
    }
    var er = effRes();
    var res = [["fire", "Fire"], ["cold", "Cold"], ["light", "Lightning"], ["chaos", "Chaos"]].map(function (r) {
      var v = er[r[0]], cap = r[0] === "chaos" ? 0 : 75;
      var cls = r[0] === "chaos" ? (v < 0 ? "neg" : "ok") : v >= 75 ? "ok" : "need";
      var txt = r[0] === "chaos" ? (v < 0 ? "Negative" : "Fine") : v >= 75 ? "Capped" + (v > 75 ? " +" + (v - 75) : "") : "Needs +" + (cap - v);
      return '<div class="cell"><span class="label">' + r[1] + '</span><b class="resv">' + v + '%</b><span class="chip ' + cls + '">' + txt + "</span></div>";
    }).join("");
    var src = "Gear" + (er.tree.none ? "" : " + passive tree" + (er.tree.jewels ? " + jewels" : "")) + (er.bandit ? " + Alira " + er.bandit + "%" : "") + (er.pen ? " − " + er.pen + "% Kitava" : "") + ".";
    var miss = er.tree.none ? (passivesNow() ? (TREE.err ? " Passive tree data couldn't load, so the tree isn't counted." : " Loading the passive tree…") : " Passive tree not synced yet, so it isn't counted.") : "";
    var nItems = GR.SLOT_ORDER.filter(function (k) { return gs.slots[k]; }).length;
    var nMods = GR.SLOT_ORDER.reduce(function (n, k) { return n + (gs.slots[k] ? gs.slots[k].mods.length : 0); }, 0);
    var warn = !nItems ? '<div class="gerr">pathofexile.com listed no equipped items for ' + esc(S.char.name) + ". Is that the character you're playing? Press Sync now after changing zone.</div>" :
      !nMods ? '<div class="gerr">pathofexile.com sent ' + nItems + " items but no mod text, so nothing could be counted. Send the app log (it lists what came back).</div>" : "";
    html += '<section class="card pad"><div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:10px"><h2>Resistances</h2><span class="hint">' + esc(src + miss) + " Synced " + ago(S.gear.sync.at) + '.</span></div><div class="res">' + res + "</div>" + warn + "</section>";
    var pri = GR.analyse(gs, S.char.level);
    html += '<section class="card pad"><h2 style="margin-bottom:8px">Replace first</h2>' + (pri.length ? '<ul class="queue">' + pri.map(function (x) {
      return "<li><b>" + esc(x.label) + "</b>" + (x.item ? '<span class="nm r-' + x.item.rarity + '">' + esc(x.item.name || x.item.base) + "</span>" : "") + x.issues.map(function (i) { return '<span class="chip ' + (i.sev >= 3 ? "neg" : "need") + '">' + esc(i.t) + "</span>"; }).join("") + "</li>";
    }).join("") + "</ul>" : '<span class="empty">Nothing stands out. Look for more life and resistances as you level.</span>') + "</section>";
    html += '<section class="card"><div class="pad"><h2>Equipped</h2></div><ul class="eq">' + GR.SLOT_ORDER.map(function (k) {
      var it = gs.slots[k];
      if (!it) return '<li><span class="label">' + GR.SLOT_NAMES[k] + '</span><span class="empty">Empty</span></li>';
      return '<li><details><summary><span class="label">' + GR.SLOT_NAMES[k] + '</span><span class="nm r-' + it.rarity + '">' + esc(it.name || it.base) + "</span>" + itemChips(it) + "</summary>" +
        '<div class="mods">' + (it.name ? '<div class="hint">' + esc(it.base) + (it.req ? " · level " + it.req : "") + "</div>" : "") + it.mods.map(function (m) { return "<div>" + esc(m) + "</div>"; }).join("") + "</div></details></li>";
    }).join("") + '<li><span class="label">Flasks</span><span>' + esc(gs.flasks.map(function (f) { return f.base; }).join(", ") || "None") + "</span></li></ul></section>";
    return html;
  }

  /* ---------- passive tree: next node ---------- */
  var TR = window.LedgerTree, TREE = { model: null, loading: false, err: "", cache: null, view: null };
  function onPassives(r) {
    if (!r || !r.ok || !r.data) { if (r && r.code && r.code !== "soon") LIVE.passErr = r.msg; return; }
    LIVE.passErr = "";
    var h = (r.data.hashes || []).map(Number);
    var jewels = (r.data.items || []).map(function (it) { return GR.fromApiItem(it, "jewel").mods; });
    var before = S.gear.passives && sameName(S.gear.passives.character, S.char.name) ? S.gear.passives.hashes.length : -1;
    /* a node marked as taken stays until the site lists it. It's dropped when the site has caught up by as many
       points as were marked by then (base + ord) and still doesn't list it: you took something else. */
    S.gear.pending = (S.gear.pending || []).filter(function (x) { return h.indexOf(x.id) < 0 && !(x.base != null && h.length >= x.base + (x.ord || 1)); });
    if (h.length > before && before >= 0 && !S.gear.pending.length) LIVE.passWant = 0;
    if (LIVE.passWant && Date.now() - LIVE.passWant > 15 * 60e3) LIVE.passWant = 0;
    S.gear.passives = { at: Date.now(), hashes: h, jewels: jewels, character: (r.character && r.character.name) || S.char.name };
    TREE.cache = null;
    autoTickSteps();
    save(); render();
  }
  /* nodes from the last sync, plus nodes you marked "Took it" that the site hasn't reported yet */
  function passivesNow() {
    var p = S.gear.passives; if (!p || !sameName(p.character, S.char.name)) return null;
    var pend = (S.gear.pending || []).filter(function (x) { return p.hashes.indexOf(x.id) < 0; }).map(function (x) { return x.id; });
    return pend.length ? p.hashes.concat(pend) : p.hashes;
  }
  /* "Took it": count the node as taken now; the next sync confirms it */
  function tookNode(id, how) {
    id = Number(id); if (!id) return;
    var base = S.gear.passives ? S.gear.passives.hashes.length : 0;
    var rest = (S.gear.pending || []).filter(function (x) { return x.id !== id; });
    S.gear.pending = rest.concat([{ id: id, at: Date.now(), base: base, ord: rest.length + 1, how: how || "button", lvl: S.char.level }]);
    LIVE.passWant = Date.now(); TREE.cache = null; TREE.resCache = null; TREE.view = null;
    autoTickSteps(); save(); render();
  }
  function untookNode(id) {
    id = Number(id);
    S.gear.pending = (S.gear.pending || []).filter(function (x) { return x.id !== id; });
    TREE.cache = null; TREE.resCache = null; save(); render();
  }
  /* Alt+Shift+P: you just spent a point on the node the app showed */
  function tookShortcut() {
    var r = treeNext();
    if (r && !r.need && r.next != null && r.unspent > 0) tookNode(r.next, "hotkey");
  }
  /* On a level-up, if the app still showed a point to spend, assume you spent it on the node it showed.
     pathofexile.com can lag well behind, so this keeps the card one step ahead; the site corrects it. */
  function assumeTaken() {
    var r = treeNext();
    if (r && !r.need && r.next != null && r.unspent > 0) { tookNode(r.next, "level"); LIVE.assumed = { id: r.next, at: Date.now() }; }
  }
  /* passives only (cheaper than a full gear sync), used after a level-up until the new node shows up */
  var passSyncing = false, lastPassSync = 0;
  function syncPassives() {
    if (!API || !API.fetchPassives || !S.gear.account || !S.char.name || passSyncing || Date.now() - lastPassSync < 20000) return;
    passSyncing = true; lastPassSync = Date.now();
    API.fetchPassives(S.gear.account, S.char.name).then(function (r) { passSyncing = false; onPassives(r); }, function () { passSyncing = false; });
  }
  function loadTree() {
    if (TREE.model || TREE.loading || TREE.err || !API || !API.treeData) return; /* after a failure, wait for "Try again" (treeretry) */
    TREE.loading = true;
    API.treeData(false).then(function (r) {
      TREE.loading = false;
      if (!r.ok) { TREE.err = r.msg; render(); return; }
      try { TREE.model = TR.build(JSON.parse(r.text)); TREE.err = ""; } catch (e) { TREE.err = "The passive tree data couldn't be read (" + e.message + ")."; }
      TREE.cache = null; autoTickSteps(); render();
    }, function (e) { TREE.loading = false; TREE.err = String(e && e.message || e); render(); });
  }
  function autoTickSteps() {
    var h = passivesNow(); if (!h || !TREE.model || !S.tree) return;
    S.steps.forEach(function (st) {
      var sp = st.spec != null && S.tree.specs[st.spec];
      if (sp && !st.ex) st.done = TR.stageDone(TREE.model, sp, h);
    });
  }
  function stageIndex() {
    var h = passivesNow() || [];
    if (S.tree.stage != null && S.tree.specs[S.tree.stage]) return S.tree.stage;
    return TR.pickStage(TREE.model, S.tree.specs, h);
  }
  /* null if something's missing; otherwise the next-node answer plus context */
  function treeNext() {
    if (!S.tree || !S.tree.specs || !S.tree.specs.length) return { need: "plan" };
    var h = passivesNow();
    if (!h) return { need: S.gear.account ? "sync" : "account" };
    if (!TREE.model) { loadTree(); return { need: TREE.err ? "data" : "loading" }; }
    var si = stageIndex(), key = h.length + ":" + h[h.length - 1] + ":" + si + ":" + S.tree.at + ":" + S.char.cls + ":" + S.char.level + ":" + questPts();
    if (TREE.cache && TREE.cache.key === key) return TREE.cache.r;
    var r = TR.nextNode(TREE.model, h, S.tree.specs[si].nodes, S.char.cls || S.tree.cls);
    r.stage = si; r.stageTitle = S.tree.specs[si].title;
    var earned = Math.max(0, S.char.level - 1) + questPts();
    r.unspent = earned - (r.allocated || 0);
    TREE.cache = { key: key, r: r };
    return r;
  }
  function nodeOf(id) { return TREE.model && TREE.model.nodes[id]; }
  function nodeLabel(n) { return n ? (n.name || "Passive") : ""; }
  function treeCardBody(r, long) {
    var n = nodeOf(r.next), g = nodeOf(r.goal), html = "";
    html += '<div class="gbody">' + esc(n.stats.join(" · ") || n.name) + "</div>";
    if (g && r.goal !== r.next) html += '<div class="hint">' + (r.path.length - 1) + " more to reach <b>" + esc(g.name) + "</b>" + (g.kind !== "normal" ? " (" + g.kind + ")" : "") + "</div>";
    else if (g && g.kind !== "normal") html += '<div class="hint">' + esc(g.kind[0].toUpperCase() + g.kind.slice(1)) + "</div>";
    if (r.offPlan) html += '<div class="hint">This node isn\'t in your plan, but it\'s the shortest way to the next planned node.</div>';
    if (long) {
      if (r.refund.length) html += '<div class="hint warnline">' + r.refund.length + " allocated node" + (r.refund.length === 1 ? " isn't" : "s aren't") + " in this stage of your plan: " + esc(r.refund.slice(0, 6).map(function (id) { return nodeLabel(nodeOf(id)); }).join(", ")) + (r.refund.length > 6 ? "…" : "") + ". Refund them with respec points when you can.</div>";
      if (r.unknown) html += '<div class="hint warnline">' + r.unknown + " planned node" + (r.unknown === 1 ? " is" : "s are") + " not on the current tree. The build may be from an older version.</div>";
    }
    return html;
  }
  function treeGuideCard(out) {
    var r = treeNext();
    if (r.need === "plan") { if (S.char.level >= 3 && !S.snooze.treeplan) out.push({ pri: 26, tone: "pass", label: "Passive tree", title: "Get your next passive point picked for you", body: "Import your Path of Building code on the Passives tab and connect your character on the Gear tab.", act: { a: "gtab", tab: "passives", l: "Import build" }, alt: { a: "gsnooze", id: "treeplan", l: "Not now" } }); return true; }
    if (r.need === "account") { out.push({ pri: 26, tone: "pass", label: "Passive tree", title: "Connect your character", body: "The app needs to see which nodes you've taken. Enter your account name on the Gear tab once.", act: { a: "gtab", tab: "gear", l: "Set up" } }); return true; }
    if (r.need) return false; /* syncing or loading: fall back to the plan-step card */
    if (r.done) { out.push({ pri: 30, tone: "good", label: "Passive tree · " + r.stageTitle, title: "Stage finished", body: "Every node in this stage is taken." + (S.tree.specs.length > r.stage + 1 ? " The next stage takes over once you level." : "") }); return true; }
    if (r.error || r.next == null) { out.push({ pri: 30, tone: "warn", label: "Passive tree", title: "Couldn't find a path", body: "Your allocated nodes don't connect to the plan. Check that the imported build matches this character's class." }); return true; }
    var n = nodeOf(r.next);
    var title = (r.unspent > 0 ? "Take: " : "Next point: ") + nodeLabel(n);
    out.push({ pri: r.unspent > 0 ? 76 : 28, tone: "pass", label: "Passive tree · " + (r.unspent > 0 ? r.unspent + " unspent" : "when you level"), title: title, body: treeCardBody(r, false),
      act: r.unspent > 0 ? { a: "ttook", id: r.next, l: "Took it" } : { a: "gcopy", text: nodeLabel(n), l: "Copy for tree search" }, alt: r.unspent > 0 ? { a: "gcopy", text: nodeLabel(n), l: "Copy" } : { a: "gtab", tab: "tree", l: "Show map" } });
    var as = LIVE.assumed && Date.now() - LIVE.assumed.at < 5 * 60e3 && (S.gear.pending || []).some(function (x) { return x.id === LIVE.assumed.id; }) ? nodeOf(LIVE.assumed.id) : null;
    if (as) out.push({ pri: 29, tone: "info", label: "Passive tree", title: "Counted " + nodeLabel(as) + " as taken", body: "You levelled up with a point still showing, so the app assumes you spent it there. pathofexile.com corrects this once it updates.", act: { a: "tuntook", id: LIVE.assumed.id, l: "I didn't take it" }, alt: { a: "tseen", l: "OK" } });
    return true;
  }

  /* map */
  function treeHTML() {
    if (!S.tree) return '<section class="card pad"><h2>Passive tree</h2><div class="hint" style="margin-top:4px">Import your Path of Building code on the Passives tab. The app then compares it with the nodes you\'ve taken and marks the next one.</div><div class="impbtns"><button type="button" class="primary" data-a="gtab" data-tab="passives">Import build</button></div></section>';
    var r = treeNext(), head = "";
    var stageSel = '<select data-a="tstage" aria-label="Plan stage"><option value="">Follow automatically</option>' + S.tree.specs.map(function (sp, i) { return '<option value="' + i + '"' + (S.tree.stage === i ? " selected" : "") + ">" + esc(sp.title) + "</option>"; }).join("") + "</select>";
    if (r.need === "account" || r.need === "sync") head = '<div class="hint">' + (r.need === "account" ? "Connect your character on the Gear tab so the app can see which nodes you've taken." : "Waiting for the first sync from pathofexile.com…") + "</div>" + (r.need === "account" ? '<div class="impbtns"><button type="button" class="primary" data-a="gtab" data-tab="gear">Set up</button></div>' : '<div class="impbtns"><button type="button" class="primary" data-a="gsync">Sync now</button></div>');
    else if (r.need === "loading") head = '<div class="hint">Loading the passive tree…</div>';
    else if (r.need === "data") head = '<div class="gerr">' + esc(TREE.err) + '</div><div class="impbtns"><button type="button" data-a="treeretry">Try again</button></div>';
    else if (r.done) head = "<h2>Stage finished</h2><div class=\"hint\">Every node in “" + esc(r.stageTitle) + "” is taken.</div>";
    else if (r.next != null) {
      var n = nodeOf(r.next);
      head = '<span class="label">' + (r.unspent > 0 ? r.unspent + " unspent point" + (r.unspent === 1 ? "" : "s") : "Next point when you level") + "</span><h2>" + esc(nodeLabel(n)) + "</h2>" + treeCardBody(r, true) +
        '<div class="gact"><button type="button" class="primary" data-a="gcopy" data-text="' + esc(nodeLabel(n)) + '">Copy for tree search</button>' + (r.unspent > 0 ? '<button type="button" data-a="ttook" data-id="' + r.next + '">Took it</button>' : "") + '<span class="hint">In game: P, then Ctrl+F, then Ctrl+V</span></div>' + treeSyncLine();
    }
    var legend = '<div class="tlegend"><span><i class="lg alloc"></i>Taken</span><span><i class="lg plan"></i>Planned</span><span><i class="lg next"></i>Next</span><span><i class="lg path"></i>Route</span></div>';
    var map = TREE.model && passivesNow() ? '<section class="card tmapcard"><canvas id="tmap" aria-label="Passive tree map"></canvas><div class="tctl"><button type="button" data-a="tzoom" data-z="1.5" aria-label="Zoom in">+</button><button type="button" data-a="tzoom" data-z="0.667" aria-label="Zoom out">−</button><button type="button" data-a="tcenter">Next node</button><button type="button" data-a="tall">Whole tree</button></div>' + legend + "</section>" : "";
    return '<section class="card pad"><div class="tstage"><span class="label">Plan stage</span>' + stageSel + "</div>" + head + "</section>" + map +
      '<div class="hint">The map is laid out like the in-game tree, with north up. Small passives share names, so the game highlights all of them when you search: pick the one the map marks, next to your taken nodes.</div>';
  }
  function treeSyncLine() {
    var p = S.gear.passives, pend = S.gear.pending || [];
    if (!p) return "";
    var html = '<div class="hint">pathofexile.com shows ' + p.hashes.length + " nodes (read " + ago(p.at) + ")" + (pend.length ? ", plus " + pend.length + " counted here: " + esc(pend.map(function (x) { return nodeLabel(nodeOf(x.id)); }).join(", ")) : "") + ". Press <b>Took it</b> or <span class=\"kbd\">Alt+Shift+P</span> after spending a point. On level-up the app assumes you took the node it showed.</div>";
    if (LIVE.passErr) html += '<div class="gerr">Reading your tree failed: ' + esc(LIVE.passErr) + "</div>";
    return html;
  }
  function drawTree() {
    var cv = document.getElementById("tmap"); if (!cv || !TREE.model) return;
    var M = TREE.model, r = treeNext(), h = new Set(passivesNow() || []);
    var dpr = window.devicePixelRatio || 1, w = cv.clientWidth, ht = cv.clientHeight;
    cv.width = w * dpr; cv.height = ht * dpr;
    var c = cv.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    var cs = getComputedStyle(document.documentElement), col = function (v) { return cs.getPropertyValue(v).trim(); };
    if (!TREE.view) centerView(r, w, ht);
    var v = TREE.view, sx = function (x) { return (x - v.x) * v.s + w / 2; }, sy = function (y) { return (y - v.y) * v.s + ht / 2; };
    c.fillStyle = col("--surface2"); c.fillRect(0, 0, w, ht);
    var start = r && r.start, plan = new Set(S.tree.specs[(r && r.stage) || 0].nodes.map(Number)), route = new Set((r && r.path) || []);
    if (start != null) h.add(start);
    var lineDim = col("--line"), gold = col("--accent"), teal = col("--pass"), muted = col("--muted");
    /* links */
    c.lineWidth = Math.max(1, v.s * 9);
    M.edges.forEach(function (e) {
      var a = M.nodes[e[0]], b = M.nodes[e[1]];
      if (a.kind === "asc" || a.kind === "mastery" || b.kind === "mastery") return;
      var both = h.has(a.id) && h.has(b.id), onRoute = (route.has(a.id) || h.has(a.id)) && (route.has(b.id) || h.has(b.id)) && (route.has(a.id) || route.has(b.id));
      c.strokeStyle = both ? gold : onRoute ? teal : lineDim;
      c.globalAlpha = both || onRoute ? 1 : 0.7;
      c.beginPath(); c.moveTo(sx(a.x), sy(a.y)); c.lineTo(sx(b.x), sy(b.y)); c.stroke();
    });
    c.globalAlpha = 1;
    /* nodes */
    var R = { normal: 26, notable: 44, keystone: 60, jewel: 36, mastery: 40, start: 70 };
    Object.keys(M.nodes).forEach(function (k) {
      var n = M.nodes[k]; if (n.kind === "asc") return;
      var x = sx(n.x), y = sy(n.y); if (x < -20 || y < -20 || x > w + 20 || y > ht + 20) return;
      var rr = Math.max(1.5, R[n.kind] * v.s);
      c.beginPath(); c.arc(x, y, rr, 0, 7);
      if (h.has(n.id)) { c.fillStyle = gold; c.fill(); }
      else { c.fillStyle = n.kind === "mastery" ? lineDim : col("--surface"); c.fill(); c.strokeStyle = plan.has(n.id) ? teal : muted; c.lineWidth = plan.has(n.id) ? Math.max(1.5, v.s * 12) : 1; c.globalAlpha = plan.has(n.id) ? 1 : 0.5; c.stroke(); c.globalAlpha = 1; }
    });
    /* next node and goal */
    if (r && r.next != null) {
      var n = M.nodes[r.next], x = sx(n.x), y = sy(n.y), rr = Math.max(9, R[n.kind] * v.s * 2.2);
      c.strokeStyle = col("--bad"); c.lineWidth = 3; c.beginPath(); c.arc(x, y, rr, 0, 7); c.stroke();
      c.beginPath(); c.arc(x, y, rr + 5, 0, 7); c.globalAlpha = 0.4; c.stroke(); c.globalAlpha = 1;
      var g = M.nodes[r.goal], gx = g ? sx(g.x) : 0, gy = g ? sy(g.y) : 0, showGoal = g && r.goal !== r.next && g.kind !== "normal";
      /* keep the two labels apart: the one further up goes above its node, the other below */
      var goalAbove = showGoal && gy < y;
      label(c, nodeLabel(n), x, goalAbove ? y + rr + 16 : y - rr - 8, col("--fg"), col("--surface"));
      if (showGoal) { var gr = Math.max(10, R[g.kind] * v.s); label(c, g.name, gx, goalAbove ? gy - gr - 8 : gy + gr + 16, teal, col("--surface")); }
    }
  }
  function label(c, t, x, y, fg, bg) {
    c.font = "600 12px " + getComputedStyle(document.body).fontFamily;
    var w = c.measureText(t).width + 10;
    c.fillStyle = bg; c.globalAlpha = 0.9; c.fillRect(x - w / 2, y - 11, w, 16); c.globalAlpha = 1;
    c.fillStyle = fg; c.textAlign = "center"; c.fillText(t, x, y + 1);
  }
  function centerView(r, w, ht) {
    var M = TREE.model, n = r && r.next != null ? M.nodes[r.next] : null;
    if (!n) { var h = passivesNow() || []; n = h.length ? M.nodes[h[h.length - 1]] : null; }
    TREE.view = n ? { x: n.x, y: n.y, s: 0.13 } : wholeView(w, ht);
  }
  function wholeView(w, ht) {
    var b = TREE.model.bounds;
    return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2, s: Math.min(w / (b.maxX - b.minX), ht / (b.maxY - b.minY)) * 0.95 };
  }
  (function mapInput() {
    var drag = null;
    document.addEventListener("pointerdown", function (e) { if (e.target.id === "tmap" && TREE.view) { drag = { x: e.clientX, y: e.clientY, vx: TREE.view.x, vy: TREE.view.y }; e.target.setPointerCapture(e.pointerId); } });
    document.addEventListener("pointermove", function (e) { if (!drag) return; TREE.view.x = drag.vx - (e.clientX - drag.x) / TREE.view.s; TREE.view.y = drag.vy - (e.clientY - drag.y) / TREE.view.s; drawTree(); });
    document.addEventListener("pointerup", function () { drag = null; });
    document.addEventListener("wheel", function (e) {
      if (e.target.id !== "tmap" || !TREE.view) return;
      e.preventDefault();
      TREE.view.s = Math.min(0.6, Math.max(0.008, TREE.view.s * (e.deltaY < 0 ? 1.2 : 1 / 1.2))); drawTree();
    }, { passive: false });
    window.addEventListener("resize", function () { if (tab() === "tree") drawTree(); });
  })();
  function treeAction(b) {
    var a = b.dataset.a;
    if (a === "tzoom") { TREE.view.s = Math.min(0.6, Math.max(0.008, TREE.view.s * parseFloat(b.dataset.z))); drawTree(); }
    else if (a === "tcenter") { TREE.view = null; drawTree(); }
    else if (a === "tall") { var cv = document.getElementById("tmap"); TREE.view = wholeView(cv.clientWidth, cv.clientHeight); drawTree(); }
    else if (a === "treeretry") { TREE.err = ""; loadTree(); render(); }
    else if (a === "ttook") tookNode(b.dataset.id);
    else if (a === "tuntook") { LIVE.assumed = null; untookNode(b.dataset.id); }
    else if (a === "tseen") { LIVE.assumed = null; render(); }
    else return false;
    return true;
  }

  /* ---------- automatic quest tracking ----------
   * The game log shows every zone you enter and the lines NPCs say to you. When the NPC who hands out a
   * quest's reward talks to you, in the act where they do that, after you've been to the quest's zone,
   * the quest is ticked. Each automatic tick can be undone, and an undone quest is never ticked again. */
  function visited(a, q) { return (q.zones || []).some(function (z) { return S.visit[a.n + "|" + z]; }); }
  function npcsOf(q) { return q.npcs || (q.npc && !/ or /.test(q.npc) ? [q.npc] : []); }
  function onNpcLine(speaker) {
    var act = S.char.act, ticked = [];
    if (act > 10) return false;
    ACTS.forEach(function (a) {
      a.items.forEach(function (q) {
        if (S.done[q.id] || S.noauto[q.id] || !(q.pp || q.bandit)) return;
        if ((q.npcAct || a.n) !== act) return;
        if (!npcsOf(q).some(function (n) { return speaker === n || speaker.indexOf(n + " ") === 0 || speaker.indexOf(n + ",") === 0; })) return;
        if (!visited(a, q)) return;
        if (q.bandit && !S.bandit) return;
        S.done[q.id] = true; S.auto[q.id] = { at: Date.now(), by: speaker };
        ticked.push(q.t);
      });
    });
    return ticked.length > 0;
  }
  function questGuideCards(out) {
    /* just ticked automatically */
    var recent = [];
    ACTS.forEach(function (a) { a.items.forEach(function (q) { var x = S.auto[q.id]; if (x && S.done[q.id] && Date.now() - x.at < 10 * 60e3) recent.push({ a: a, q: q, x: x }); }); });
    recent.forEach(function (r, i) {
      out.push({ pri: 105 - i, tone: "good", label: "Ticked automatically", title: r.q.t + (r.q.pp ? " (+" + r.q.pp + ")" : ""), body: esc(r.x.by) + " rewarded you after your visit to " + esc(r.q.zones[0]) + ".", act: { a: "gundo", id: r.q.id, l: "Undo" }, alt: { a: "gseen", id: r.q.id, l: "OK" } });
    });
    /* in town with a reward waiting */
    if (S.live.town && S.char.act <= 10) {
      ACTS.forEach(function (a) {
        a.items.forEach(function (q) {
          if (S.done[q.id] || !q.pp || (q.npcAct || a.n) !== S.char.act || !visited(a, q)) return;
          out.push({ pri: 88, tone: "here", label: "Reward waiting", title: "Talk to " + q.npc, body: "You've been to " + esc(q.zones.filter(function (z) { return S.visit[a.n + "|" + z]; })[0]) + " for " + esc(q.t) + ". " + esc(rewardLine(q)) + " It ticks itself when " + esc(q.npc) + " talks to you.", act: { a: "gq", id: q.id, l: "Done" } });
        });
      });
    }
    /* pathofexile.com shows more points than ticked quests explain */
    var n = allocatedCount();
    if (n != null) {
      var extra = n - Math.max(0, S.char.level - 1) - questPts();
      if (extra > 0) out.push({ pri: 60, tone: "info", label: "Quest points", title: extra + " quest point" + (extra === 1 ? "" : "s") + " not ticked", body: "Your tree on pathofexile.com has " + n + " points but level " + S.char.level + " and your ticked quests only explain " + (n - extra) + ". Tick the quests you've done on the Route tab.", act: { a: "gtab", tab: "route", l: "Open Route" } });
    }
  }
  function allocatedCount() {
    var h = passivesNow(); if (!h) return null;
    if (!TREE.model) { loadTree(); return null; }
    return h.filter(function (id) { var nd = TREE.model.nodes[id]; return nd && nd.kind !== "asc" && nd.kind !== "start"; }).length;
  }

  /* ---------- guide: what to do next ---------- */
  var LIVE = { log: { ok: false, msg: "" }, compact: true, locked: false, other: "" };

  function findQuest(id) {
    for (var i = 0; i < ACTS.length; i++) for (var j = 0; j < ACTS[i].items.length; j++) if (ACTS[i].items[j].id === id) return { act: ACTS[i], q: ACTS[i].items[j] };
    return null;
  }
  function rewardLine(q) {
    if (!q.npc) return "";
    if (q.pp) return "Reward: +" + q.pp + " passive point" + (q.pp > 1 ? "s" : "") + (/respec/.test(q.r || "") ? " and 2 respec points" : "") + " from " + q.npc + ".";
    return "";
  }
  function safeRange(L) { return 3 + Math.floor(L / 16); }

  function computeGuide() {
    var out = [], L = S.char.level, live = S.live, act = S.char.act, pen = penalty(), b = budget();
    var shown = {};

    /* 1. objectives in the zone you're standing in */
    if (live.zone && act <= 10) {
      ACTS.forEach(function (a) {
        if (Math.abs(a.n - act) > 0) return; /* zone names repeat between acts, so only match the current act */
        a.items.forEach(function (q) {
          if (S.done[q.id] || !q.zones || q.zones.indexOf(live.zone) < 0) return;
          shown[q.id] = 1;
          var body = esc(q.tip) + (rewardLine(q) ? " " + esc(rewardLine(q)) : "");
          if (q.bandit && !S.bandit) body += " " + banditSelect();
          if (q.pen) body += ' <span class="warnchip">Resists −' + q.pen + "% after</span>";
          out.push({ pri: 100, tone: "here", label: "In this zone", title: q.t, body: body, act: { a: "gq", id: q.id, l: "Done" } });
        });
      });
    }

    /* 2. resistances after the Kitava penalty */
    if (pen > 0) {
      var gaps = [], entered = 0, er = effRes();
      [["fire", "Fire"], ["cold", "Cold"], ["light", "Lightning"]].forEach(function (r) {
        var v = er ? er[r[0]] : parseInt(S.gear.res[r[0]], 10);
        if (isNaN(v)) return; entered++;
        if (v < 75) gaps.push(r[1] + " " + v + "% (needs +" + (75 - v) + ")");
        if (er) entered = 3;
      });
      if (!entered) out.push({ pri: 70, tone: "warn", label: "Defence", title: "Check your resistances", body: "Kitava has lowered your resistances by " + pen + "%. Type your values from the character sheet into the Gear tab so the guide can track the gap.", act: { a: "gtab", tab: "gear", l: "Open Gear" } });
      else if (gaps.length) out.push({ pri: 90, tone: "warn", label: "Defence", title: "Cap your resistances", body: esc(gaps.join(" · ")) + (er ? " from your gear" : "") + ". Swap in resist gear before pushing on.", act: { a: "gtab", tab: "gear", l: "Update values" } });
    }

    /* 3. area level vs your level */
    if (live.areaLevel && !live.town && !live.hideout && act <= 10) {
      var diff = live.areaLevel - L, safe = safeRange(L);
      if (diff > safe) out.push({ pri: 80, tone: "warn", label: "Experience", title: "Under-levelled by " + (diff - safe), body: "This zone is level " + live.areaLevel + " and you are " + L + ". Monsters hit harder and you get less experience. Clear more of this zone or the previous one before moving on." });
      else if (-diff > safe) out.push({ pri: 35, tone: "info", label: "Experience", title: "Over-levelled for this zone", body: "This zone is level " + live.areaLevel + " and you are " + L + ", so experience is reduced. Skip optional areas and keep moving." });
    }

    /* 4. passive points you walked past in earlier acts */
    var missed = [];
    ACTS.forEach(function (a) {
      if (a.n >= Math.min(act, 11)) return;
      a.items.forEach(function (q) { if (q.pp && !S.done[q.id] && !S.snooze[q.id]) missed.push({ a: a, q: q }); });
    });
    missed.slice(0, 2).forEach(function (m, i) {
      out.push({ pri: 85 - i, tone: "warn", label: "Missed points · Act " + m.a.n, title: m.q.t + " (+" + m.q.pp + ")", body: esc(m.q.tip) + " " + esc(rewardLine(m.q)),
        act: { a: "gq", id: m.q.id, l: "I did it" }, alt: { a: "gsnooze", id: m.q.id, l: "Skip" } });
    });
    if (missed.length > 2) out.push({ pri: 83, tone: "warn", label: "Missed points", title: (missed.length - 2) + " more quest point" + (missed.length - 2 === 1 ? "" : "s") + " left behind", body: "See the Route tab for the full list.", act: { a: "gtab", tab: "route", l: "Open Route" } });

    /* 5. passive tree */
    var treeCard = treeGuideCard(out);
    var steps = S.steps.slice().sort(function (x, y) { return x.lvl - y.lvl; });
    var ready = steps.filter(function (s) { return !s.done && !s.ex && s.lvl <= L; })[0];
    var real = S.steps.some(function (s) { return !s.ex; });
    if (treeCard) { /* the node-by-node card replaces the plan-step card */ }
    else if (ready && ready.pts <= b.left) {
      out.push({ pri: 75, tone: "pass", label: "Passive tree · " + b.left + " unspent", title: "Allocate " + ready.pts + " point" + (ready.pts === 1 ? "" : "s"), body: esc(ready.t) + (ready.link && /^https:\/\//.test(ready.link) ? ' <a href="' + esc(ready.link) + '" target="_blank" rel="noopener">Open tree</a>' : ""), act: { a: "gstep", id: ready.id, l: "Done" } });
    } else if (b.left > 0) {
      out.push({ pri: 30, tone: "pass", label: "Passive tree", title: b.left + " unspent point" + (b.left === 1 ? "" : "s"), body: ready ? "Your next planned step needs " + ready.pts + " points. Keep levelling or pick up quest points." : (real ? "Nothing planned for level " + L + " yet. Add the next nodes on the Passives tab." : "Import your build on the Passives tab so the guide can tell you which nodes to take."), act: { a: "gtab", tab: "passives", l: "Open Passives" } });
    }

    /* 6. next objective in this act */
    if (act <= 10) {
      var a = ACTS[act - 1];
      var nextQ = allQuests(a).filter(function (q) { return !S.done[q.id] && !shown[q.id]; })[0];
      if (nextQ) {
        var full = findQuest(nextQ.id), q = full ? full.q : nextQ;
        var body = q.tip ? esc(q.tip) + (rewardLine(q) ? " " + esc(rewardLine(q)) : "") : "Your own step.";
        if (q.bandit && !S.bandit) body += " " + banditSelect();
        out.push({ pri: 50, tone: "", label: "Act " + act + " · next objective", title: q.t, body: body, act: { a: "gq", id: q.id, l: "Done" } });
      } else {
        out.push({ pri: 45, tone: "good", label: "Act " + act, title: act === 10 ? "Campaign finished" : "Act complete", body: act === 10 ? "Cap your resistances and head into maps." : "Every objective is ticked. Head on to Act " + (act + 1) + "." });
      }
    } else {
      out.push({ pri: 20, tone: "good", label: "Maps", title: "Campaign done", body: "Keep resistances capped and keep your gear queue moving." });
    }

    /* 7. ascendancy labyrinths */
    var lab = null;
    if (S.char.asc < 2 && L >= 33 && act >= 4) lab = ["Normal", 33, 2];
    else if (S.char.asc < 4 && L >= 55 && act >= 8) lab = ["Cruel", 55, 4];
    else if (S.char.asc < 6 && L >= 68 && act >= 10) lab = ["Merciless", 68, 6];
    if (lab) out.push({ pri: 40, tone: "info", label: "Ascendancy", title: "Run the " + lab[0] + " Labyrinth", body: "You are level " + L + " with " + S.char.asc + " ascendancy points. The " + lab[0] + " Labyrinth (level " + lab[1] + ") brings you to " + lab[2] + ". It needs the trials you passed in the acts.", act: { a: "gasc", n: lab[2], l: "Got them" } });

    /* 8. gear */
    var gst = gearState();
    if (gst) {
      var pri = window.LedgerGear.analyse(gst, L).filter(function (x) { return x.score >= 2; });
      if (pri.length) out.push({ pri: 45, tone: "", label: "Gear · from your character", title: "Replace " + pri.slice(0, 3).map(function (x) { return x.label.toLowerCase(); }).join(", ") + (pri.length > 3 ? " +" + (pri.length - 3) : ""),
        body: esc(pri.slice(0, 3).map(function (x) { return x.label + ": " + x.issues.map(function (i) { return i.t.toLowerCase(); }).join(", "); }).join(" · ")) + ". Press Ctrl+C over an item in game to check it.", act: { a: "gtab", tab: "gear", l: "Open Gear" } });
    } else {
      var due = dueSlots();
      if (due.length) out.push({ pri: 45, tone: "", label: "Gear", title: "Upgrade " + due.slice(0, 3).map(function (x) { return x.label.toLowerCase(); }).join(", ") + (due.length > 3 ? " +" + (due.length - 3) : ""), body: esc(due.filter(function (x) { return x.s.target; }).map(function (x) { return x.label + ": " + x.s.target; }).join(" · ") || "Look for upgrades in shops and drops."), act: { a: "gtab", tab: "gear", l: "Open Gear" } });
      if (!S.gear.account && L >= 4 && !S.snooze.gearsetup) out.push({ pri: 25, tone: "info", label: "Gear", title: "Track your gear automatically", body: "Enter your account name once and the app reads what you're wearing from pathofexile.com.", act: { a: "gtab", tab: "gear", l: "Set up" }, alt: { a: "gsnooze", id: "gearsetup", l: "Not now" } });
    }

    /* 0. an item you just copied with Ctrl+C */
    var clip = S.gear.clip;
    if (clip && Date.now() - clip.at < 5 * 60 * 1000) {
      var cmp = compareClip();
      if (cmp && cmp.slot) out.push({ pri: 110, tone: cmp.verdict === "upgrade" ? "good" : cmp.verdict === "worse" ? "warn" : "info", label: "Copied item · " + cmp.label, title: verdictText(cmp) + ": " + (clip.item.name || clip.item.base), body: cmpBody(cmp, true), act: { a: "gclipx", l: "Dismiss" } });
    }

    questGuideCards(out);

    /* 9. a different character in the log */
    if (LIVE.other) out.push({ pri: 95, tone: "info", label: "Character", title: "Now playing " + LIVE.other.name, body: "The game log shows " + esc(LIVE.other.name) + " (level " + LIVE.other.level + "). This ledger tracks " + esc(S.char.name) + ".", act: { a: "gswitch", l: "Track " + LIVE.other.name }, alt: { a: "gignore", l: "Ignore" } });

    out.sort(function (x, y) { return y.pri - x.pri; });
    return out;
  }
  function banditSelect() {
    return '<select data-a="bandit" aria-label="Bandit choice">' + BANDITS.map(function (b) { return '<option value="' + b[0] + '"' + (S.bandit === b[0] ? " selected" : "") + ">" + esc(b[1]) + "</option>"; }).join("") + "</select>";
  }
  function btn(x, cls) {
    if (!x) return "";
    var data = Object.keys(x).filter(function (k) { return k !== "a" && k !== "l"; }).map(function (k) { return " data-" + k + '="' + esc(x[k]) + '"'; }).join("");
    return '<button type="button" class="' + (cls || "") + '" data-a="' + x.a + '"' + data + ">" + esc(x.l) + "</button>";
  }
  function liveHTML() {
    var l = S.live, parts = [];
    if (!LIVE.log.ok) {
      return '<section class="card pad live off"><div><b>Not reading the game yet.</b> <span class="hint">' + esc(LIVE.log.msg || "") + "</span></div>" +
        (API ? '<div class="impbtns"><button type="button" class="primary" data-a="logpick">Choose Client.txt</button><button type="button" data-a="logretry">Search again</button></div>' : "") + "</section>";
    }
    parts.push('<span class="dot" aria-hidden="true"></span><b>' + esc(l.zone || "Waiting for a zone change") + "</b>");
    if (l.areaLevel && !l.town && !l.hideout) {
      var diff = l.areaLevel - S.char.level, safe = safeRange(S.char.level);
      var cls = diff > safe ? "need" : -diff > safe ? "none" : "ok";
      parts.push('<span class="chip ' + cls + '">Area ' + l.areaLevel + " · you " + S.char.level + "</span>");
    } else if (S.char.level) parts.push('<span class="chip none">Level ' + S.char.level + "</span>");
    parts.push('<span class="chip none">' + (S.char.act > 10 ? "Maps" : "Act " + S.char.act) + "</span>");
    return '<section class="card pad live">' + parts.join("") + "</section>";
  }
  /* ---------- every area of every act ---------- */
  function areasHTML() {
    var AR = window.LEDGER_DATA.AREAS, act = S.char.act, tags = { t: "town", s: "side area", r: "trial", b: "boss" };
    var questZone = {};
    ACTS.forEach(function (a) { a.items.forEach(function (q) { (q.zones || []).forEach(function (z) { (questZone[a.n + "|" + z] = questZone[a.n + "|" + z] || []).push(q); }); }); });
    var html = '<div class="hint">Every area of the campaign, including side areas the world map hides until you find them. Ticks show where you\'ve been (from the game log), with the area level.</div><div class="areas">';
    for (var n = 1; n <= 10; n++) {
      var list = AR[n] || [], seen = list.filter(function (z) { return S.visit[n + "|" + z.n]; }).length;
      html += '<details class="card"' + (LIVE.areasClosed && LIVE.areasClosed[n] ? "" : " open") + ' data-act="' + n + '"><summary class="pad"><b>Act ' + n + "</b>" + (n === act ? ' <span class="chip ok">You are here</span>' : "") + ' <span class="hint">' + seen + " of " + list.length + " visited</span></summary><ul>";
      html += list.map(function (z) {
        var key = n + "|" + z.n, v = S.visit[key], here = n === act && S.live.zone === z.n, qs = questZone[key] || [];
        var chips = z.f.split("").map(function (f) { return '<span class="chip ' + (f === "b" ? "neg" : f === "r" ? "pass" : "none") + '">' + tags[f] + "</span>"; }).join("");
        chips += qs.map(function (q) { return '<span class="chip ' + (S.done[q.id] ? "ok" : "need") + '" title="' + esc(q.tip || "") + '">' + esc(q.pp ? "+" + q.pp + " point" + (q.pp > 1 ? "s" : "") : q.bandit ? "bandit" : "quest") + (S.done[q.id] ? " ✓" : "") + "</span>"; }).join("");
        return '<li class="' + (here ? "here" : "") + (v ? " seen" : "") + '"><span class="tick" aria-hidden="true">' + (here ? "▶" : v ? "✓" : "") + '</span><span class="zn">' + esc(z.n) + "</span>" + (S.zlvl[key] ? '<span class="hint">lvl ' + S.zlvl[key] + "</span>" : "") + chips + "</li>";
      }).join("") + "</ul></details>";
    }
    return html + "</div>";
  }
  function guideHTML() {
    var items = computeGuide(), max = LIVE.compact ? 4 : 12, first = true;
    var cards = items.slice(0, max).map(function (it) {
      var hk = first && it.act && it.act.a !== "gtab" ? '<span class="hint kbd">Alt+Shift+N</span>' : "";
      if (it.act && it.act.a !== "gtab") first = false;
      return '<section class="card pad gcard ' + (it.tone || "") + '"><span class="label">' + esc(it.label) + "</span><h2>" + esc(it.title) + "</h2>" +
        (it.body ? '<div class="gbody">' + it.body + "</div>" : "") +
        (it.act || it.alt ? '<div class="gact">' + btn(it.act, "primary") + btn(it.alt, "ghost") + hk + "</div>" : "") + "</section>";
    }).join("");
    var more = items.length > max ? '<div class="hint">' + (items.length - max) + ' more in the full view.</div>' : "";
    return liveHTML() + cards + more;
  }
  function doGuide(b) {
    var a = b.dataset.a;
    if (a === "gq") { S.done[b.dataset.id] = true; }
    else if (a === "gstep") { S.steps.forEach(function (s) { if (s.id === b.dataset.id) s.done = true; }); }
    else if (a === "gsnooze") { S.snooze[b.dataset.id] = true; }
    else if (a === "gasc") { S.char.asc = Math.max(S.char.asc, num(b.dataset.n, 0)); syncHeader(); }
    else if (a === "gtab") { LIVE.gearEdit = false; if (location.hash.slice(1) === b.dataset.tab) render(); else location.hash = b.dataset.tab; return true; }
    else if (a === "gclipx") { S.gear.clip = null; }
    else if (a === "gundo") { S.done[b.dataset.id] = false; delete S.auto[b.dataset.id]; S.noauto[b.dataset.id] = true; }
    else if (a === "gseen") { if (S.auto[b.dataset.id]) S.auto[b.dataset.id].at = 0; }
    else if (a === "gcopy") {
      var txt = b.dataset.text || "";
      if (API && API.copyText) API.copyText(txt); else try { navigator.clipboard.writeText(txt); } catch (e) {}
      if (b.tagName === "BUTTON") { var old = b.textContent; b.textContent = "Copied"; setTimeout(function () { b.textContent = old; }, 1500); }
      return true;
    }
    else if (a === "gconnect") {
      var acct = ($("#gacct") && $("#gacct").value || "").trim(), ch = ($("#gchar") && $("#gchar").value || "").trim();
      if (!acct) { $("#gacct").focus(); return true; }
      S.gear.account = acct; if (ch && !sameName(ch, S.char.name)) S.char.name = ch; S.gear.err = null; LIVE.gearEdit = false; syncHeader(); save(); syncGear(true); return true;
    }
    else if (a === "gsync") { syncGear(true); return true; }
    else if (a === "gpick") { S.char.name = b.dataset.name; S.gear.chars = null; S.gear.err = null; save(); syncHeader(); syncGear(true); return true; }
    else if (a === "gchange") { LIVE.gearEdit = true; render(); return true; }
    else if (a === "gswitch" && LIVE.other) { S.char.name = LIVE.other.name; S.char.cls = LIVE.other.cls || S.char.cls; S.char.level = LIVE.other.level; LIVE.other = ""; syncHeader(); }
    else if (a === "gignore") { LIVE.ignore = LIVE.other && LIVE.other.name; LIVE.other = ""; }
    else if (/^t/.test(a) && treeAction(b)) return true;
    else if (a === "logpick") { API.pickLog().then(onLogStatus); return true; }
    else if (a === "logretry") { API.retryLog().then(onLogStatus); return true; }
    else return false;
    save(); render(); return true;
  }
  /* Alt+Shift+N: complete the top card that has a "done" action */
  function guideShortcut() {
    var it = computeGuide().filter(function (x) { return x.act && x.act.a !== "gtab"; })[0];
    if (!it) return;
    var fake = { dataset: Object.assign({ a: it.act.a }, it.act) };
    doGuide(fake);
  }

  /* ---------- game log events ---------- */
  function completeMilestonesBefore(n) {
    ACTS.forEach(function (a) { if (a.n < n) a.items.forEach(function (q) { if (q.ms) S.done[q.id] = true; }); });
  }
  function onLogEvents(p) {
    var evs = p.events || [], history = !!p.history, changed = false;
    if (history) {
      /* old log lines can belong to other characters: only the latest level-up counts */
      var lastLv = null;
      evs.forEach(function (ev) { if (ev.type === "level") lastLv = ev; });
      evs = evs.filter(function (ev) { return ev.type !== "level" || ev === lastLv; });
    }
    evs.forEach(function (ev) {
      if (ev.type === "level") {
        if (!S.char.name) { S.char.name = ev.name; if (!S.char.cls) S.char.cls = ev.cls; }
        if (ev.name === S.char.name) { if (!history && ev.level > S.char.level) assumeTaken(); S.char.level = Math.min(100, Math.max(S.char.level, ev.level)); if (LIVE.other && LIVE.other.name === ev.name) LIVE.other = ""; if (!history) { autoSync(); LIVE.passWant = Date.now(); } }
        else if (ev.name !== LIVE.ignore) LIVE.other = { name: ev.name, cls: ev.cls, level: ev.level };
        changed = true;
      } else if (ev.type === "area") {
        S.live.areaLevel = ev.level; S.live.areaId = ev.id; S.live.town = !!ev.town; S.live.hideout = !!ev.hideout;
        if (ev.act) {
          /* moving forward an act means the previous act's boss is behind you */
          if (!history && ev.act > S.char.act) completeMilestonesBefore(ev.act);
          if (!history || ev.act !== S.char.act) S.char.act = ev.act;
          if (ev.town && ev.act <= 10) S.seen[ev.act] = true;
          /* the site updates your profile when you change zone: sync in town, and elsewhere if the last one is 5+ min old */
          if (!history && (ev.town || !S.gear.sync || Date.now() - S.gear.sync.at > 5 * 60e3)) autoSync();
        }
        /* after a level-up, re-read the tree on each zone change until the point you spent shows up */
        if (!history && LIVE.passWant) setTimeout(syncPassives, 4000);
        changed = true;
      } else if (ev.type === "zone") {
        S.live.zone = ev.name; S.live.at = Date.now(); changed = true;
        if (S.char.act <= 10) { S.visit[S.char.act + "|" + ev.name] = S.visit[S.char.act + "|" + ev.name] || Date.now(); if (S.live.areaLevel) S.zlvl[S.char.act + "|" + ev.name] = S.live.areaLevel; }
      } else if (ev.type === "say") {
        if (!history && onNpcLine(ev.name)) changed = true;
      } else if (ev.type === "death" && ev.name === S.char.name) {
        S.live.deaths = (S.live.deaths || 0) + 1; changed = true;
      }
    });
    if (!changed) return;
    save(); syncHeader();
    if (!history && tab() !== "guide" && document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { updateSummary(); return; }
    render();
  }
  function onLogStatus(st) { LIVE.log = st || { ok: false }; render(); }

  /* ---------- window chrome ---------- */
  function applyChrome() {
    document.body.classList.toggle("compact", LIVE.compact);
    document.body.classList.toggle("locked", LIVE.locked);
    $("#w-compact").textContent = LIVE.compact ? "Full" : "Compact";
    $("#w-lock").textContent = LIVE.locked ? "Unlock" : "Lock";
    $("#lockbanner").hidden = !LIVE.locked;
  }
  $("#titlebar").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b || !API) return;
    var w = b.dataset.w;
    if (w === "compact") { LIVE.compact = !LIVE.compact; API.compact(LIVE.compact); applyChrome(); render(); }
    else if (w === "lock") API.lock(!LIVE.locked);
    else if (w === "hide") API.hide();
    else if (w === "quit") API.quit();
  });
  $("#w-op").addEventListener("input", function (e) { if (API) API.opacity(num(e.target.value, 92) / 100); });

  $("#app").addEventListener("change", function (e) {
    var a = e.target.dataset && e.target.dataset.a;
    if (a === "gauto") { S.gear.auto = e.target.checked; save(); }
    else if (a === "tstage") { S.tree.stage = e.target.value === "" ? null : parseInt(e.target.value, 10); TREE.cache = null; TREE.view = null; save(); render(); }
    else if (a === "gclipw" && API) { API.clipWatch(e.target.checked).then(function (v) { LIVE.clipWatch = v; }); }
  });
  $("#app").addEventListener("keydown", function (e) {
    if (e.key === "Enter" && (e.target.id === "gacct" || e.target.id === "gchar")) { var b = $('[data-a="gconnect"]'); if (b) b.click(); }
  });
  /* the guide lives inside #app, so hook its buttons ahead of the tab handlers */
  $("#app").addEventListener("toggle", function (e) {
    var d = e.target; if (!d.dataset || !d.dataset.act) return;
    LIVE.areasClosed = LIVE.areasClosed || {}; LIVE.areasClosed[d.dataset.act] = !d.open;
  }, true);
  $("#app").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-a]"); if (!b) return;
    if (/^(g|log|t)/.test(b.dataset.a) && doGuide(b)) e.stopImmediatePropagation();
  }, true);

  render = (function (base) {
    return function () {
      var t = tab();
      if (t === "guide" || t === "tree" || t === "areas") {
        $("#app").innerHTML = t === "guide" ? guideHTML() : t === "areas" ? areasHTML() : treeHTML();
        document.querySelectorAll("nav a").forEach(function (a) { a.classList.toggle("on", a.dataset.tab === t); if (a.dataset.tab === t) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
        updateSummary();
        if (t === "tree") drawTree();
        if (t === "areas" && !LIVE.areasScrolled) { LIVE.areasScrolled = true; var cur = document.querySelector(".areas .here") || document.querySelector(".areas details[open]"); if (cur) cur.scrollIntoView({ block: "center" }); }
      } else base();
    };
  })(render);

  /* ---------- updates ---------- */
  function showUpdate(st) {
    LIVE.update = st || LIVE.update;
    var u = LIVE.update || {}, b = $("#updbanner");
    $("#updver").textContent = "Version " + (u.current || "?") + (u.repo ? " · checks GitHub " + u.repo : " · checks your Downloads folder");
    var show = u.update && LIVE.updLater !== u.update.version;
    b.hidden = !show;
    if (show) $("#updtext").textContent = "Version " + u.update.version + " is ready" + (u.update.source === "zip" ? " (" + u.update.label + " in Downloads)" : " on GitHub") + ".";
  }
  $("#updgo").addEventListener("click", function () {
    var b = this; b.disabled = true; b.textContent = "Updating…";
    API.applyUpdate().then(function (r) {
      $("#updtext").textContent = r.msg || (r.ok ? "Updated." : "Update failed.");
      b.hidden = !!r.ok; b.disabled = false; b.textContent = "Try again";
    });
  });
  $("#updlater").addEventListener("click", function () { LIVE.updLater = LIVE.update && LIVE.update.update && LIVE.update.update.version; showUpdate(); });
  $("#updcheck").addEventListener("click", function () {
    if (!API || !API.checkUpdate) return;
    $("#updmsg").textContent = "Checking…"; LIVE.updLater = null;
    API.checkUpdate().then(function (r) {
      showUpdate(r);
      $("#updmsg").textContent = r.update ? "Version " + r.update.version + " found." : r.error ? "Check failed: " + r.error : "You're up to date.";
    });
  });

  /* ---------- start ---------- */
  async function boot() {
    var saved = null;
    if (API) { try { saved = await API.loadState(); } catch (e) {} }
    else { try { saved = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) {} }
    if (saved) S = merge(saved);
    if (API) {
      try { var u = await API.getUI(); LIVE.compact = !!u.compact; LIVE.locked = !!u.locked; LIVE.log = u.log || LIVE.log; $("#w-op").value = Math.round((u.opacity || 0.92) * 100); } catch (e) {}
      API.onLogEvents(onLogEvents);
      API.onLogStatus(onLogStatus);
      API.onLocked(function (on) { LIVE.locked = on; applyChrome(); });
      API.onCompact(function (on) { LIVE.compact = on; applyChrome(); render(); });
      API.onGuideDone(guideShortcut);
      if (API.onClipItem) API.onClipItem(onClipItem);
      if (API.onUpdate) { API.onUpdate(showUpdate); API.getUpdate().then(showUpdate, function () {}); }
      if (API.onTreeTook) API.onTreeTook(tookShortcut);
      if (API.onTreeShow) API.onTreeShow(function () { TREE.view = null; if (tab() === "tree") render(); else location.hash = "tree"; });
      try { LIVE.clipWatch = await API.clipWatch(); } catch (e) {}
    } else {
      LIVE.log = { ok: false, msg: "Open this through the Exile Ledger app to read the game log." };
      document.body.classList.add("browser");
    }
    applyChrome(); syncHeader(); render();
    if (API && API.ready) API.ready();
    if (S.gear.account && S.gear.auto && (!S.gear.sync || Date.now() - S.gear.sync.at > 2 * 60 * 1000)) setTimeout(function () { syncGear(false); }, 3000);
  }
  window.__ledgerTest = { onLogEvents: onLogEvents, onLogStatus: onLogStatus, state: function () { return S; } };
  boot().catch(function (e) { setTimeout(function () { throw e; }); });
})();
