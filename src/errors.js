/* Shows a red banner for any error on the app screen and sends it to the debug log. Loaded first. */
(function () {
  var shown = 0;
  function report(msg) {
    try { if (window.ledger && window.ledger.reportError) window.ledger.reportError(msg); } catch (e) {}
    if (shown++ > 4) return;
    function put() {
      var b = document.getElementById("errbanner");
      if (!b) return;
      b.hidden = false;
      var li = document.createElement("div");
      li.textContent = msg.split("\n")[0].slice(0, 300);
      b.querySelector(".errlist").appendChild(li);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", put); else put();
  }
  window.addEventListener("error", function (e) {
    var where = e.filename ? " (" + String(e.filename).split("/").pop() + ":" + e.lineno + ")" : "";
    report((e.error && e.error.stack) || (e.message + where));
  });
  window.addEventListener("unhandledrejection", function (e) {
    var r = e.reason; report("Async: " + ((r && (r.stack || r.message)) || String(r)));
  });
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-err]"); if (!b) return;
    var box = document.getElementById("errbanner");
    if (b.dataset.err === "close") box.hidden = true;
    else if (b.dataset.err === "copy") {
      var txt = Array.prototype.map.call(box.querySelectorAll(".errlist div"), function (d) { return d.textContent; }).join("\n");
      try { navigator.clipboard.writeText(txt); b.textContent = "Copied"; } catch (er) {}
    }
  });
})();
