"use strict";
const assert = require("assert");
const P = require("../poeapi");

function res(status, body, ct, headers) {
  const h = Object.assign({ "content-type": ct || "application/json" }, headers || {});
  return { status, ok: status < 400, text: async () => (typeof body === "string" ? body : JSON.stringify(body)), headers: { get: (k) => h[k.toLowerCase()] } };
}
/* a stand-in site: account "Vic-1234" (only the dash spelling works), character "VicWitch" */
function site(opts) {
  opts = opts || {};
  const calls = [];
  const f = async (url, o) => {
    const u = new URL(url), acc = u.searchParams.get("accountName"), ua = o.headers["User-Agent"];
    calls.push({ path: u.pathname.split("/").pop(), acc, ua, ch: u.searchParams.get("character") });
    if (opts.bot && ua) return res(403, "<!DOCTYPE html><title>Just a moment...</title>", "text/html");
    if (opts.rate) return res(429, { error: { code: 3, message: "Rate limit exceeded" } }, null, { "retry-after": "30" });
    if (opts.private) return res(403, { error: { code: 6, message: "Forbidden" } });
    if (acc !== "Vic-1234") return res(404, { error: { code: 1, message: "Resource not found" } });
    if (u.pathname.endsWith("get-characters")) return res(200, [{ name: "VicWitch", class: "Occultist", level: 33, league: "Standard" }, { name: "Alt", class: "Ranger", level: 5, league: "Standard" }]);
    if (u.searchParams.get("character") !== "VicWitch") return res(404, { error: { code: 1, message: "Resource not found" } });
    if (u.pathname.endsWith("get-items")) return res(200, { items: [{ inventoryId: "Boots", typeLine: "Wool Shoes" }], character: { name: "VicWitch", level: 33 } });
    return res(200, { hashes: [1, 2, 3] });
  };
  f.calls = calls;
  return f;
}

(async () => {
  assert.deepStrictEqual(P.accountVariants(" Vic#1234 "), ["Vic#1234", "Vic-1234"]);
  assert.deepStrictEqual(P.accountVariants("Vic-1234"), ["Vic-1234", "Vic#1234"]);

  /* "#" spelling refused, "-" spelling works; character name matched ignoring capitals */
  let f = site(), r = await P.getCharData(f, "Vic#1234", "vicwitch", "items");
  assert.ok(r.ok, JSON.stringify(r)); assert.strictEqual(r.account, "Vic-1234"); assert.strictEqual(r.character.name, "VicWitch");
  assert.strictEqual(r.data.items[0].typeLine, "Wool Shoes");
  assert.strictEqual(f.calls.filter((c) => c.path === "get-items")[0].ch, "VicWitch", "exact name sent");
  r = await P.getCharData(f, "Vic#1234", "VicWitch", "passives");
  assert.deepStrictEqual(r.data.hashes, [1, 2, 3]);

  /* character not on the account: list offered */
  r = await P.getCharData(site(), "Vic-1234", "Nobody", "items");
  assert.strictEqual(r.code, "nochar"); assert.deepStrictEqual(r.chars.map((c) => c.name), ["VicWitch", "Alt"]);
  /* no character name yet: same list */
  r = await P.getCharData(site(), "Vic-1234", "", "items");
  assert.strictEqual(r.code, "nochar");

  /* wrong account */
  r = await P.getCharData(site(), "Someone#9999", "VicWitch", "items");
  assert.strictEqual(r.code, "missing"); assert.ok(/#1234/.test(r.msg)); assert.ok(r.debug.length === 2, "both spellings tried");

  /* private profile */
  r = await P.getCharData(site({ private: true }), "Vic#1234", "VicWitch", "items");
  assert.strictEqual(r.code, "private"); assert.ok(/Hide Characters/.test(r.msg));

  /* bot check page for our User-Agent: retried with the default one */
  f = site({ bot: true }); r = await P.getCharData(f, "Vic-1234", "VicWitch", "items");
  assert.ok(r.ok, JSON.stringify(r)); assert.ok(f.calls.some((c) => !c.ua));

  /* rate limit */
  r = await P.getCharData(site({ rate: true }), "Vic-1234", "VicWitch", "items");
  assert.strictEqual(r.code, "rate"); assert.strictEqual(r.retryAfter, 30);

  /* network failure */
  r = await P.getCharData(async () => { throw new Error("getaddrinfo ENOTFOUND"); }, "Vic-1234", "VicWitch", "items");
  assert.strictEqual(r.code, "net");
  console.log("poeapi: all tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
