/*
 * Passive tree: builds positions and links from GGG's official tree export
 * (github.com/grindinggear/skilltree-export) and works out the single next node to take,
 * comparing what the character has allocated with the Path of Building plan.
 * Works in the app (window.LedgerTree) and in Node for tests (module.exports).
 */
(function (root) {
  "use strict";

  /* nodes on 16- and 40-slot orbits aren't evenly spaced in the current tree */
  var ANG16 = [0, 30, 45, 60, 90, 120, 135, 150, 180, 210, 225, 240, 270, 300, 315, 330];
  var ANG40 = [0, 10, 20, 30, 40, 45, 50, 60, 70, 80, 90, 100, 110, 120, 130, 135, 140, 150, 160, 170, 180, 190, 200, 210, 220, 225, 230, 240, 250, 260, 270, 280, 290, 300, 310, 315, 320, 330, 340, 350];

  function angle(n, idx) {
    if (n === 16) return ANG16[idx] * Math.PI / 180;
    if (n === 40) return ANG40[idx] * Math.PI / 180;
    return 2 * Math.PI * idx / n;
  }

  function build(data) {
    var C = data.constants || {}, per = C.skillsPerOrbit || [1, 6, 16, 16, 40, 72, 72], rad = C.orbitRadii || [0, 82, 162, 335, 493, 662, 846];
    var nodes = {}, starts = {}, classes = [], ascToClass = {};
    (data.classes || []).forEach(function (c, i) {
      classes[i] = c.name;
      ascToClass[c.name.toLowerCase()] = i;
      (c.ascendancies || []).forEach(function (a) { ascToClass[String(a.name || a.id).toLowerCase()] = i; });
    });
    Object.keys(data.nodes || {}).forEach(function (k) {
      if (k === "root") return;
      var n = data.nodes[k], g = data.groups && data.groups[n.group];
      if (!g || n.isProxy || g.isProxy || n.expansionJewel && n.expansionJewel.parent) return;
      var id = n.skill != null ? n.skill : parseInt(k, 10);
      var a = angle(per[n.orbit] || 1, n.orbitIndex || 0), r = rad[n.orbit] || 0;
      var kind = n.ascendancyName ? "asc" : n.classStartIndex != null ? "start" : n.isMastery ? "mastery" : n.isKeystone ? "keystone" : n.isNotable ? "notable" : n.isJewelSocket ? "jewel" : "normal";
      nodes[id] = { id: id, x: g.x + r * Math.sin(a), y: g.y - r * Math.cos(a), name: n.name || "", stats: n.stats || [], kind: kind, group: n.group, adj: [] };
      if (kind === "start") starts[n.classStartIndex] = id;
    });
    var edges = [];
    Object.keys(data.nodes || {}).forEach(function (k) {
      var n = data.nodes[k], id = n.skill != null ? n.skill : parseInt(k, 10);
      if (!nodes[id]) return;
      (n.out || []).forEach(function (o) {
        var t = parseInt(o, 10), a = nodes[id], b = nodes[t];
        if (!b || a.adj.indexOf(t) >= 0) return;
        if ((a.kind === "asc") !== (b.kind === "asc")) return; /* class start <-> ascendancy link isn't a real path */
        a.adj.push(t); b.adj.push(id);
        edges.push([id, t]);
      });
    });
    var byGroup = {};
    Object.keys(nodes).forEach(function (k) { var n = nodes[k]; (byGroup[n.group] = byGroup[n.group] || []).push(n.id); });
    return { nodes: nodes, edges: edges, starts: starts, classes: classes, ascToClass: ascToClass, byGroup: byGroup, bounds: { minX: data.min_x, maxX: data.max_x, minY: data.min_y, maxY: data.max_y } };
  }

  function classStart(model, alloc, clsName) {
    /* the start node next to what's allocated is the surest guide; the class name is the fallback */
    var found = null;
    Object.keys(model.starts).forEach(function (ci) {
      var s = model.nodes[model.starts[ci]];
      if (s && s.adj.some(function (a) { return alloc.has(a); })) found = s.id;
    });
    if (found != null) return found;
    var ci = clsName ? model.ascToClass[String(clsName).toLowerCase()] : undefined;
    return ci != null && model.starts[ci] != null ? model.starts[ci] : null;
  }

  function isGoal(n) { return n.kind === "notable" || n.kind === "keystone" || n.kind === "jewel" || n.kind === "mastery"; }

  /*
   * Returns { next, path, goal, missing, unknown, refund, start } or { done: true } / { error }.
   * path: nodes from `next` to `goal` that are still to take.
   */
  function nextNode(model, allocatedIds, targetIds, clsName) {
    var N = model.nodes;
    var alloc = new Set((allocatedIds || []).map(Number).filter(function (id) { return N[id] && N[id].kind !== "asc"; }));
    var start = classStart(model, alloc, clsName);
    if (start != null) alloc.add(start);
    var unknown = 0, target = new Set();
    (targetIds || []).forEach(function (id) {
      id = Number(id);
      if (!N[id]) { if (id < 65536) unknown++; return; }
      if (N[id].kind === "asc" || N[id].kind === "start") return;
      target.add(id);
    });
    var missing = new Set(), refund = [];
    target.forEach(function (id) { if (!alloc.has(id)) missing.add(id); });
    alloc.forEach(function (id) { if (!target.has(id) && N[id].kind !== "start") refund.push(id); });
    var base = { missing: missing.size, unknown: unknown, refund: refund, start: start, allocated: alloc.size - (start != null ? 1 : 0) };
    if (!missing.size) return Object.assign({ done: true }, base);
    if (start == null && !alloc.size) return Object.assign({ error: "class" }, base);

    function walkable(id) { var n = N[id]; return n && n.kind !== "mastery" && n.kind !== "asc" && n.kind !== "start"; }

    /* masteries need any node of their cluster, not a path */
    var masteryNow = null;
    missing.forEach(function (id) {
      if (masteryNow != null || N[id].kind !== "mastery") return;
      if ((model.byGroup[N[id].group] || []).some(function (g) { return g !== id && alloc.has(g); })) masteryNow = id;
    });

    /* breadth-first from everything allocated; first pass stays inside the plan */
    function bfs(inside) {
      var prev = new Map(), q = [];
      alloc.forEach(function (id) { prev.set(id, null); q.push(id); });
      for (var i = 0; i < q.length; i++) {
        var cur = q[i], adj = N[cur].adj;
        for (var j = 0; j < adj.length; j++) {
          var t = adj[j];
          if (prev.has(t) || !walkable(t)) continue;
          if (inside && !missing.has(t)) continue;
          prev.set(t, cur);
          if (missing.has(t) && (isGoal(N[t]) || !inside)) return { hit: t, prev: prev };
          q.push(t);
        }
      }
      /* inside the plan with no notable left: take any reachable planned node */
      if (inside) {
        for (var k = 0; k < q.length; k++) if (missing.has(q[k]) && !alloc.has(q[k])) return { hit: q[k], prev: prev };
      }
      return null;
    }
    var r = bfs(true) || bfs(false);
    if (!r) {
      if (masteryNow != null) return Object.assign({ next: masteryNow, path: [masteryNow], goal: masteryNow }, base);
      return Object.assign({ error: "unreachable" }, base);
    }
    var path = [], c = r.hit;
    while (c != null && !alloc.has(c)) { path.unshift(c); c = r.prev.get(c); }
    /* a mastery you can already take is worth taking before a long walk */
    if (masteryNow != null && path.length > 1) return Object.assign({ next: masteryNow, path: [masteryNow], goal: masteryNow }, base);
    return Object.assign({ next: path[0], path: path, goal: r.hit, offPlan: !missing.has(path[0]) }, base);
  }

  /* which plan stage to follow: the first one not finished yet */
  function pickStage(model, specs, allocatedIds) {
    var alloc = new Set((allocatedIds || []).map(Number));
    for (var i = 0; i < specs.length; i++) {
      var left = specs[i].nodes.filter(function (id) { var n = model.nodes[id]; return n && n.kind !== "asc" && n.kind !== "start" && !alloc.has(Number(id)); });
      if (left.length) return i;
    }
    return specs.length - 1;
  }

  function stageDone(model, spec, allocatedIds) {
    var alloc = new Set((allocatedIds || []).map(Number));
    return spec.nodes.every(function (id) { var n = model.nodes[id]; return !n || n.kind === "asc" || n.kind === "start" || alloc.has(Number(id)); });
  }

  var API = { build: build, nextNode: nextNode, pickStage: pickStage, stageDone: stageDone, classStart: classStart };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else root.LedgerTree = API;
})(this);
