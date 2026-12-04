"use strict";
const { contextBridge, ipcRenderer } = require("electron");

function on(ch, cb) {
  const h = (e, d) => cb(d);
  ipcRenderer.on(ch, h);
  return () => ipcRenderer.removeListener(ch, h);
}

contextBridge.exposeInMainWorld("ledger", {
  loadState: () => ipcRenderer.invoke("state:load"),
  saveState: (s) => ipcRenderer.invoke("state:save", s),
  getUI: () => ipcRenderer.invoke("ui:get"),
  pickLog: () => ipcRenderer.invoke("log:pick"),
  retryLog: () => ipcRenderer.invoke("log:retry"),
  lock: (on) => ipcRenderer.send("win:lock", !!on),
  hide: () => ipcRenderer.send("win:hide"),
  compact: (on) => ipcRenderer.send("win:compact", !!on),
  opacity: (v) => ipcRenderer.send("win:opacity", v),
  minimize: () => ipcRenderer.send("win:minimize"),
  quit: () => ipcRenderer.send("app:quit"),
  fetchGear: (account, character) => ipcRenderer.invoke("gear:fetch", { account, character, kind: "items" }),
  fetchPassives: (account, character) => ipcRenderer.invoke("gear:fetch", { account, character, kind: "passives" }),
  treeData: (force) => ipcRenderer.invoke("tree:data", !!force),
  copyText: (t) => ipcRenderer.invoke("clip:write", t),
  checkUpdate: () => ipcRenderer.invoke("update:check"),
  applyUpdate: () => ipcRenderer.invoke("update:apply"),
  getUpdate: () => ipcRenderer.invoke("update:get"),
  onUpdate: (cb) => on("update:status", cb),
  onTreeShow: (cb) => on("tree:show", cb),
  onTreeTook: (cb) => on("tree:took", cb),
  clipWatch: (on) => ipcRenderer.invoke("gear:clipwatch", on),
  onClipItem: (cb) => on("gear:clip", cb),
  ready: () => ipcRenderer.send("app:ready"),
  reportError: (msg) => ipcRenderer.send("app:error", msg),
  logPaths: () => ipcRenderer.invoke("app:logpaths"),
  onLogEvents: (cb) => on("log:events", cb),
  onLogStatus: (cb) => on("log:status", cb),
  onLocked: (cb) => on("win:locked", cb),
  onCompact: (cb) => on("win:compact", cb),
  onGuideDone: (cb) => on("guide:done", cb)
});
