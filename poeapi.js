"use strict";
/*
 * pathofexile.com character API (the one Path of Building's import uses). Public profiles only.
 *
 * Steps: list the account's characters (get-characters) to check the account and find the character's
 * exact name, then fetch its items or passives. Tries "Name#1234" and "Name-1234" spellings, and retries
 * without the custom User-Agent if the site answers with a web page (bot check) instead of data.
 * Every failure comes back with a plain message and a `debug` record of what the site answered.
 */
const BASE = "https://www.pathofexile.com/character-window/";
const UAS = ["ExileLedger/1.2 (personal overlay)", null]; /* null: the browser engine's own User-Agent */

function accountVariants(a) {
  a = String(a || "").trim().replace(/\s+/g, "");
  const v = [a];
  if (a.includes("#")) v.push(a.replace("#", "-"));
  else if (/-\d{4}$/.test(a)) v.push(a.replace(/-(\d{4})$/, "#$1"));
  return Array.from(new Set(v));
}

async function request(fetchFn, endpoint, params) {
  const q = Object.keys(params).map((k) => k + "=" + encodeURIComponent(params[k])).join("&");
  const url = BASE + endpoint + "?" + q;
  let last = null;
  for (const ua of UAS) {
    const headers = { Accept: "application/json" };
    if (ua) headers["User-Agent"] = ua;
    let res, text = "";
    try { res = await fetchFn(url, { headers }); text = await res.text(); }
    catch (e) { return { net: true, error: e.message, debug: { endpoint, url, error: e.message } }; }
    const ct = (res.headers && res.headers.get && res.headers.get("content-type")) || "";
    let json = null;
    try { json = JSON.parse(text); } catch (e) {}
    const html = !json && /^\s*</.test(text);
    last = { status: res.status, json, html, retryAfter: res.headers && res.headers.get && res.headers.get("retry-after"),
      debug: { endpoint, account: params.accountName, status: res.status, contentType: ct, ua: ua || "browser default", snippet: text.slice(0, 160).replace(/\s+/g, " ") } };
    if (!html) return last; /* a real answer, good or bad */
  }
  return last;
}

/* what kind of failure a response is */
function problem(r, what) {
  if (r.net) return { code: "net", msg: "Couldn't reach pathofexile.com (" + r.error + ")." };
  if (r.status === 429) return { code: "rate", msg: "pathofexile.com asked us to slow down. Try again in " + (parseInt(r.retryAfter, 10) || 60) + "s.", retryAfter: parseInt(r.retryAfter, 10) || 60 };
  if (r.html) return { code: "blocked", msg: "pathofexile.com sent a web page instead of data, probably its bot check. Try again in a minute." };
  const err = r.json && r.json.error;
  const m = err && err.message ? " (" + err.message + ")" : "";
  if (r.status === 403 || r.status === 401 || (err && /forbidden|private/i.test(err.message || ""))) return { code: "private", msg: "pathofexile.com says this account's characters are private" + m + "." };
  if (r.status === 404 || (err && err.code === 1)) return { code: "missing", msg: what + " not found on pathofexile.com" + m + "." };
  if (r.status >= 400 || err) return { code: "http", msg: "pathofexile.com answered " + r.status + m + "." };
  return null;
}

async function getCharacters(fetchFn, account) {
  const tried = [];
  let lastProblem = null, lastDebug = null;
  for (const acc of accountVariants(account)) {
    const r = await request(fetchFn, "get-characters", { accountName: acc, realm: "pc" });
    tried.push(r.debug); lastDebug = r.debug;
    const p = problem(r, "Account \"" + acc + "\"");
    if (!p && Array.isArray(r.json)) return { ok: true, account: acc, chars: r.json, debug: tried };
    if (!p) { lastProblem = { code: "parse", msg: "Unexpected answer from pathofexile.com." }; continue; }
    lastProblem = p;
    if (p.code !== "missing" && p.code !== "private") break; /* only a wrong spelling is worth another try */
  }
  return Object.assign({ ok: false, debug: tried, lastDebug }, lastProblem);
}

async function getCharData(fetchFn, account, character, kind, known) {
  const endpoint = kind === "passives" ? "get-passive-skills" : "get-items";
  const list = known && known.ok ? known : await getCharacters(fetchFn, account);
  if (!list.ok) {
    if (list.code === "missing") list.msg = "pathofexile.com doesn't know the account \"" + account + "\". Use the full name from the top right of pathofexile.com, including the #1234 part.";
    if (list.code === "private") list.msg += " Open pathofexile.com > My Account > Privacy and untick Hide Characters, then sync again.";
    return list;
  }
  const want = String(character || "").trim().toLowerCase();
  const ch = list.chars.find((c) => String(c.name).toLowerCase() === want);
  const chars = list.chars.map((c) => ({ name: c.name, cls: c.class, level: c.level, league: c.league }));
  if (!ch) {
    return { ok: false, code: "nochar", chars, account: list.account,
      msg: want ? "No character called \"" + character + "\" on this account. Pick yours below." : "Pick your character below." };
  }
  const r = await request(fetchFn, endpoint, { accountName: list.account, character: ch.name, realm: "pc" });
  const p = problem(r, "Character \"" + ch.name + "\"");
  if (p) return Object.assign({ ok: false, debug: [r.debug], chars }, p);
  if (!r.json || typeof r.json !== "object") return { ok: false, code: "parse", msg: "Unexpected answer from pathofexile.com.", debug: [r.debug] };
  return { ok: true, data: r.json, character: { name: ch.name, cls: ch.class, level: ch.level, league: ch.league }, account: list.account, chars };
}

module.exports = { accountVariants, getCharacters, getCharData, request };
