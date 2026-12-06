/*
 * CedarLoop demo runtime.
 *
 * CedarLoop's app code talks to three services through `claude.use(name)`:
 *   - "db"     a small document store (collections of JSON documents)
 *   - "user"   who is signed in, and whether they are staff
 *   - "sample" Claude, for drafting follow-ups
 *
 * Inside claude.ai those services are provided by the platform. On the public
 * demo site this file provides them instead:
 *   - data lives in this browser only (localStorage), seeded with fictional
 *     sample data whose dates are calculated from the day you first open it;
 *   - sign-in is a one-click demo login (Compliance Manager or a resident);
 *   - the same privacy rules apply: a resident session can only read and write
 *     its own record, never staff data, income, drafts or other units;
 *   - Claude is reached through the /api/claude serverless function.
 */
(function () {
  "use strict";
  if (window.claude) return; // running inside claude.ai (or a test harness): use what's there
  window.CEDARLOOP_STANDALONE = true;

  var DATA_KEY = "cedarloop-demo-data-v1";
  var ROLE_KEY = "cedarloop-demo-role";
  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
  };
  var memoryRole = store.get(ROLE_KEY) || "";

  /* ---------- dates ---------- */
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function iso(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function plusDays(n) { var d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return iso(d); }
  function minusYear(s) { var p = s.split("-"); return (+p[0] - 1) + "-" + p[1] + "-" + p[2]; }
  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }

  /* ---------- fictional sample data (dates relative to today) ---------- */
  function seed() {
    var D = {};
    var units = [
      ["2A", "Ana Torres", 1, 55, "Not Started"],
      ["4B", "Jordan Lee", 2, 270, "Not Started"],
      ["7A", "Sam Rivera", 3, 330, "Not Started"],
      ["9D", "Morgan Ellis", 2, 85, "Not Started"],
      ["12C", "Priya Shah", 1, 26, "Notice Sent"]
    ];
    units.forEach(function (u, i) {
      var end = plusDays(u[3]);
      D["units/" + u[0].toLowerCase()] = { unit: u[0], resident: u[1], household: u[2], leaseStart: minusYear(end), leaseEnd: end, renewalStatus: u[4], order: i + 1 };
      D["residents/demo-" + u[0].toLowerCase()] = { unit: u[0], requests: [] };
    });
    var R = "Received by Staff", Q = "Requested", S = "Submitted by Resident";
    var recert = {
      "2A": [75, 32000, [R, R, R]],
      "4B": [45, 38500, [R, Q, Q]],
      "7A": [-5, 52000, [R, R, R]],
      "9D": [180, 41000, [Q, Q, Q]],
      "12C": [120, 29000, [S, R, R]]
    };
    var names = ["2025 tax return", "October 2026 bank statement", "November 2026 bank statement"], keys = ["tax", "oct", "nov"];
    Object.keys(recert).forEach(function (u) {
      var r = recert[u];
      names.forEach(function (n, i) {
        D["docs/" + u.toLowerCase() + "-" + keys[i]] = { unit: u, name: n, status: r[2][i], due: plusDays(r[0]), income: r[1], limit: 45000, order: i + 1 };
      });
    });
    return D;
  }

  var data = null;
  function load() {
    if (data) return data;
    try { data = JSON.parse(store.get(DATA_KEY) || "null"); } catch (e) { data = null; }
    if (!data || typeof data !== "object" || !data.docs) { data = { version: 1, seededOn: plusDays(0), docs: seed() }; save(); }
    return data;
  }
  function save() { store.set(DATA_KEY, JSON.stringify(data)); }

  /* ---------- who is signed in ---------- */
  function role() { return memoryRole; }
  function residentUnit() { var r = role(); return r.indexOf("res:") === 0 ? r.slice(4) : null; }
  function myId() { var r = role(); if (r === "manager") return "demo-manager"; var u = residentUnit(); return u ? "demo-" + u.toLowerCase() : null; }

  /* ---------- privacy rules (same model as the claude.ai version) ---------- */
  // Staff read and write everything. A resident reads and writes only residents/<their id>.
  function canRead(path) { if (role() === "manager") return true; var id = myId(); return !!id && path === "residents/" + id; }
  function canWrite(path) { return canRead(path); }

  // What a resident's own record contains: their unit only, never income, limits, drafts or notes.
  function residentView(raw) {
    var docs = load().docs, unit = raw.unit, slug = String(unit).toLowerCase();
    var u = docs["units/" + slug] || {};
    var mine = Object.keys(docs).filter(function (k) { return k.indexOf("docs/") === 0 && docs[k].unit === unit; })
      .map(function (k) { return { id: k.slice(5), d: docs[k] }; }).sort(function (a, b) { return (a.d.order || 0) - (b.d.order || 0); });
    var notices = Object.keys(docs).filter(function (k) { return k.indexOf("notices/") === 0 && docs[k].unit === unit && docs[k].status === "Approved"; })
      .map(function (k) { var n = docs[k]; return { id: k.slice(8), type: n.type, message: n.message, dateApproved: n.dateApproved, _c: (n.dateCreated || "") + (n.createdTs || 0) }; })
      .sort(function (a, b) { return a._c < b._c ? -1 : 1; }).map(function (n) { delete n._c; return n; });
    return {
      unit: unit, resident: u.resident || "", leaseEnd: u.leaseEnd || null, due: mine[0] ? mine[0].d.due : null,
      docs: mine.map(function (x) { return { id: x.id, name: x.d.name, status: x.d.status }; }),
      notices: notices, requests: Array.isArray(raw.requests) ? raw.requests.slice() : []
    };
  }
  function readDoc(path) {
    if (!canRead(path)) return undefined;
    var d = load().docs[path];
    if (d === undefined) return undefined;
    if (path.indexOf("residents/") === 0 && role() !== "manager") return residentView(d);
    return clone(d);
  }
  function readCollection(col) {
    if (role() !== "manager") return [];
    var docs = load().docs, out = [];
    Object.keys(docs).sort().forEach(function (k) {
      var p = k.split("/");
      if (p.length === 2 && p[0] === col) out.push({ id: p[1], data: clone(docs[k]) });
    });
    return out;
  }

  /* ---------- live updates ---------- */
  var listeners = [];
  var scheduled = false;
  function notify() {
    if (scheduled) return; scheduled = true;
    setTimeout(function () { scheduled = false; listeners.slice().forEach(function (l) { try { l(); } catch (e) { console.error(e); } }); }, 0);
  }
  window.addEventListener("storage", function (e) {
    if (e.key === DATA_KEY) { data = null; notify(); }
    if (e.key === ROLE_KEY) { location.reload(); }
  });
  function meta() { return { fromCache: false, hasPendingWrites: false }; }
  function docSnap(path) {
    var d = readDoc(path), id = path.split("/").pop();
    return { id: id, exists: d !== undefined, data: function () { return d === undefined ? undefined : clone(d); }, metadata: meta() };
  }
  function colSnap(col) {
    var rows = readCollection(col);
    var docs = rows.map(function (r) { return { id: r.id, exists: true, data: function () { return clone(r.data); }, metadata: meta() }; });
    return { docs: docs, size: docs.length, empty: !docs.length, docChanges: function () { return []; }, metadata: meta() };
  }
  function refuse(msg) { return Promise.reject({ code: "invalid_argument", message: msg || "This account can't change that." }); }

  function docRef(path) {
    if (typeof path !== "string" || path.split("/").length % 2 !== 0) throw new TypeError("Document paths need an even number of segments: " + path);
    return {
      id: path.split("/").pop(), path: path,
      get: function () { return Promise.resolve(docSnap(path)); },
      set: function (v) {
        if (!canWrite(path)) return refuse();
        if (!v || typeof v !== "object" || Array.isArray(v)) return refuse("A document must be an object.");
        load().docs[path] = clone(v); save(); notify(); return Promise.resolve();
      },
      update: function (v) {
        if (!canWrite(path)) return refuse();
        var cur = load().docs[path];
        if (cur === undefined) return refuse("That record doesn't exist.");
        var next = clone(cur);
        Object.keys(v || {}).forEach(function (k) { next[k] = clone(v[k]); });
        load().docs[path] = next; save(); notify(); return Promise.resolve();
      },
      "delete": function () {
        if (!canWrite(path)) return refuse();
        delete load().docs[path]; save(); notify(); return Promise.resolve();
      },
      onSnapshot: function (next) {
        var fn = function () { next(docSnap(path)); };
        listeners.push(fn); setTimeout(fn, 0);
        return function () { listeners = listeners.filter(function (l) { return l !== fn; }); };
      }
    };
  }
  function collectionRef(col) {
    return {
      path: col,
      doc: function (id) { return docRef(col + "/" + (id || Math.random().toString(36).slice(2))); },
      get: function () { return Promise.resolve(colSnap(col)); },
      onSnapshot: function (next) {
        var fn = function () { next(colSnap(col)); };
        listeners.push(fn); setTimeout(fn, 0);
        return function () { listeners = listeners.filter(function (l) { return l !== fn; }); };
      }
    };
  }
  var db = { doc: docRef, collection: collectionRef };

  /* ---------- user ---------- */
  function avatar(initials, color) {
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="32" fill="' + color + '"/><text x="32" y="40" font-family="Arial,sans-serif" font-size="24" font-weight="700" fill="#fff" text-anchor="middle">' + initials + "</text></svg>";
    return "data:image/svg+xml," + encodeURIComponent(svg);
  }
  function residentName(unit) { var u = load().docs["units/" + String(unit).toLowerCase()]; return u ? u.resident : "Resident"; }
  function me() {
    var r = role();
    if (r === "manager") return { id: "demo-manager", name: "Demo Compliance Manager", avatarUrl: avatar("CM", "#1e6b55"), color: "#1e6b55", email: null, isOwner: true, canEdit: true };
    var u = residentUnit();
    if (u) { var n = residentName(u); return { id: myId(), name: n, avatarUrl: avatar(n.split(" ").map(function (x) { return x[0]; }).join("").slice(0, 2), "#6c3fc6"), color: "#6c3fc6", email: null, isOwner: false, canEdit: false }; }
    return { id: null, name: "", avatarUrl: avatar("?", "#8a948e"), color: "#8a948e", email: null, isOwner: false, canEdit: false };
  }
  var user = {
    me: function () { return Promise.resolve(me()); },
    id: function () { return Promise.resolve(me().id); },
    name: function () { return Promise.resolve(me().name); },
    isOwner: function () { return Promise.resolve(me().isOwner); },
    canEdit: function () { return Promise.resolve(me().canEdit); },
    can: function (what) { return Promise.resolve(what === "data.write" ? !!me().id : false); },
    profiles: function (ids) {
      var o = {};
      [].concat(ids).forEach(function (id) {
        var u = /^demo-(.+)$/.exec(id || ""), name = u ? (u[1] === "manager" ? "Demo Compliance Manager" : residentName(u[1])) : "";
        o[id] = { id: id, name: name, avatarUrl: avatar("?", "#8a948e"), color: "#8a948e", email: null, isMe: id === me().id, guest: false, roles: null };
      });
      return Promise.resolve(o);
    },
    search: function () { return Promise.resolve([]); }
  };

  /* ---------- Claude, via the serverless function ---------- */
  function sample(input, opts) {
    var messages = typeof input === "string" ? [{ role: "user", content: input }] : input;
    var ctrl = opts && opts.signal;
    return fetch("/api/claude", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: messages }), signal: ctrl
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 429) throw { code: "rate_limited", message: j.error || "Too many requests" };
        if (!r.ok || typeof j.text !== "string") throw { code: "unavailable", message: j.error || "Claude is unavailable" };
        if (opts && typeof opts.onText === "function") opts.onText({ text: j.text, delta: j.text });
        return { text: j.text, truncated: !!j.truncated };
      });
    }, function () { throw { code: "unavailable", message: "Network error" }; });
  }
  sample.json = function (input, opts) { return sample(input, opts).then(function (r) { return JSON.parse(r.text); }); };
  sample.limits = function () { return Promise.resolve({ images: false }); };

  var services = { db: db, user: user, sample: sample };
  window.claude = { use: function (name) { return Promise.resolve(services[name] || null); } };

  /* ---------- demo controls used by the sign-in screen ---------- */
  window.CedarLoopDemo = {
    login: function (r) { memoryRole = r; store.set(ROLE_KEY, r); },
    logout: function () { memoryRole = ""; store.del(ROLE_KEY); },
    reset: function () { store.del(DATA_KEY); data = null; load(); notify(); },
    role: role
  };
})();
