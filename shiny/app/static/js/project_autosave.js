// Keeps a copy of the session's work in this browser (issue #94), so it can be
// picked up again after the server times out. The copy is the same JSON as a
// project file (app/logic/project_file.R). It stays on the user's computer, in
// IndexedDB because localStorage is too small for report figures.
(function () {
  "use strict";

  var STORE = "autosave";
  var KEY = "last";
  var savedAt = null;

  function withStore(mode, run) {
    return new Promise(function (resolve, reject) {
      var open = indexedDB.open("intelimon-dst", 1);
      open.onupgradeneeded = function () { open.result.createObjectStore(STORE); };
      open.onerror = function () { reject(open.error); };
      open.onsuccess = function () {
        var db = open.result;
        var tx = db.transaction(STORE, mode);
        var req = run(tx.objectStore(STORE));
        tx.oncomplete = function () { db.close(); resolve(req.result); };
        tx.onerror = tx.onabort = function () { db.close(); reject(tx.error); };
      };
    });
  }

  // Browsers that block storage (some private windows) just go without autosave.
  function quiet(err) { console.warn("IntELiMon autosave is unavailable:", err); }

  function start(ids) {
    // Tell the app whether there is work to pick up: only when it was saved and
    // how much, not the work itself.
    withStore("readonly", function (s) { return s.get(KEY); }).then(function (rec) {
      Shiny.setInputValue(ids.found, rec ? { saved: rec.saved, about: rec.about } : { none: true });
    }).catch(function (err) {
      quiet(err);
      Shiny.setInputValue(ids.found, { none: true });
    });
  }

  function save(msg) {
    var now = new Date();
    withStore("readwrite", function (s) {
      return s.put({ json: msg.json, about: msg.about, saved: now.toISOString() }, KEY);
    }).then(function () {
      savedAt = now;
      document.querySelectorAll(".imn-autosaved").forEach(function (el) {
        el.textContent = "Saved in this browser at " + clock(now) + ".";
      });
    }).catch(quiet);
  }

  function send(ids) {
    withStore("readonly", function (s) { return s.get(KEY); }).then(function (rec) {
      Shiny.setInputValue(ids.json, rec ? rec.json : "", { priority: "event" });
    }).catch(quiet);
  }

  // Shiny only accepts message handlers that take exactly one argument
  function forget(_msg) {
    withStore("readwrite", function (s) { return s.delete(KEY); }).catch(quiet);
  }

  function clock(d) {
    return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }

  // When the connection drops, say what was kept instead of only graying out.
  function disconnected() {
    if (savedAt === null || document.querySelector(".imn-disconnected")) return;
    var box = document.createElement("div");
    box.className = "imn-disconnected";
    box.setAttribute("role", "alert");
    var text = document.createElement("span");
    text.textContent = "The connection to the server was lost. Your work was saved in this " +
      "browser at " + clock(savedAt) + ". ";
    var button = document.createElement("button");
    button.type = "button";
    button.className = "btn btn-primary btn-sm";
    button.textContent = "Reload and pick up";
    button.addEventListener("click", function () { window.location.reload(); });
    box.append(text, button);
    document.body.append(box);
  }

  function register() {
    Shiny.addCustomMessageHandler("imn-autosave-start", start);
    Shiny.addCustomMessageHandler("imn-autosave-save", save);
    Shiny.addCustomMessageHandler("imn-autosave-send", send);
    Shiny.addCustomMessageHandler("imn-autosave-forget", forget);
    $(document).on("shiny:disconnected", disconnected);
  }

  if (window.Shiny && Shiny.addCustomMessageHandler) register();
  else $(document).one("shiny:connected", register);
})();
