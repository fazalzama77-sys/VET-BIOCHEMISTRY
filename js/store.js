/* ============================================================
   store.js  —  Everything that must survive a page refresh.
   ------------------------------------------------------------
   All keys are prefixed "vbioc-" so this site can never collide
   with other subject sites if served from one domain.

   IMPORTANT: if you add a NEW key, also add it to store.backupKeys()
   or the Backup/Restore file will silently miss it.
   ============================================================ */

var store = (function () {

  var PREFIX = "vbioc-";

  var KEYS = {
    theme:      PREFIX + "theme",       // "light" (default) | "dark"
    detail:     PREFIX + "detail",      // "standard" | "deep"
    read:       PREFIX + "read",        // { topicId: timestamp }
    questionBookmarks: PREFIX + "question-bookmarks",
    bookmarks:  PREFIX + "bookmarks",   // [ "topicId", ... ]
    notes:      PREFIX + "notes",       // { topicId: "note text" }
    highlights: PREFIX + "highlights",  // { topicId: [ {text, color}, ... ] }
    hlColor:    PREFIX + "hl-color",    // "yellow" | "green" | "blue" | "pink" | "orange" | "purple"
    quiz:       PREFIX + "quiz",        // { attempts: [], byUnit: {}, byFormat: {}, byTopic: {}, bySub: {} }
    quizRun:    PREFIX + "quiz-run",    // an unfinished test, so it survives a refresh
    quizReports: PREFIX + "quiz-reports", // full answer sheets of the last 20 finished tests
    srs:        PREFIX + "srs",         // { questionKey: {box, due, wrong} }
    activity:   PREFIX + "activity",    // { "YYYY-MM-DD": actionCount }
    visits:     PREFIX + "visits",      // number
    onboarded:  PREFIX + "onboarded",   // "1"
    lastTopic:  PREFIX + "last-topic",  // topicId — powers "Resume studying"
    qaDone:     PREFIX + "qa-done",     // [ "qaId", ... ]
    revDone:    PREFIX + "rev-done",    // [ "cardId", ... ]
    revBookmarks: PREFIX + "rev-bookmarks", // [ "cardId", ... ]
    notifySrs:  PREFIX + "notify-srs",  // boolean: whether daily SRS notification is enabled
    notifyTime: PREFIX + "notify-time", // preferred reminder time "HH:MM"
    navPos:     PREFIX + "nav-pos",     // "bottom" | "top" | "left" | "right"
    deepGuideSeen: PREFIX + "deep-guide-seen",
    topicGuideSeen: PREFIX + "topic-guide-seen",
    eventSeen:  PREFIX + "event-announcements-seen",
    installDismissed: PREFIX + "install-dismissed",
    sidebarCollapsed: PREFIX + "sidebar-collapsed",
    syncConfig: PREFIX + "sync-config"
  };

  /* ---------- low level ---------- */
  function read(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (raw === null) return fallback;
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      if (store && typeof store._onChange === "function") {
        try { store._onChange(key, value); } catch (err) {}
      }
      return true;
    } catch (e) {
      // Quota exceeded or private mode — fail quietly, never break the page.
      console.warn("[store] could not save", key, e);
      return false;
    }
  }

  /* ---------- theme ---------- */
  function getTheme() { return read(KEYS.theme, "light"); }
  function setTheme(v) {
    write(KEYS.theme, v);
    applyTheme();
  }
  function applyTheme() {
    // Light is the canonical Study Studio theme and the default.
    // Dark is a night-reading option the student must choose.
    var t = getTheme();
    document.documentElement.setAttribute("data-theme", t === "dark" ? "dark" : "light");
  }

  /* ---------- detail level (Standard vs Deep) ---------- */
  function getDetail() { return read(KEYS.detail, "standard"); }
  function setDetail(v) { write(KEYS.detail, v); }

  /* ---------- read / progress ---------- */
  function getRead() { return read(KEYS.read, {}); }
  function isRead(id) { return !!getRead()[id]; }
  function toggleRead(id) {
    var m = getRead();
    if (m[id]) delete m[id]; else m[id] = Date.now();
    write(KEYS.read, m);
    logActivity();
    return !!m[id];
  }

  /* ---------- bookmarks ---------- */
  function getQuestionBookmarks() {
    var saved = read(KEYS.questionBookmarks, []);
    return Array.isArray(saved) ? saved.filter(function (item) {
      return item && typeof item.id === "string" && typeof item.prompt === "string";
    }) : [];
  }

  function toggleQuestionBookmark(item) {
    var saved = getQuestionBookmarks();
    var index = saved.findIndex(function (entry) { return entry.id === item.id; });
    if (index === -1) saved.unshift(item);
    else saved.splice(index, 1);
    return write(KEYS.questionBookmarks, saved) ? index === -1 : null;
  }

  function getBookmarks() { return read(KEYS.bookmarks, []); }
  function isBookmarked(id) { return getBookmarks().indexOf(id) !== -1; }
  function toggleBookmark(id) {
    var a = getBookmarks();
    var i = a.indexOf(id);
    if (i === -1) a.push(id); else a.splice(i, 1);
    write(KEYS.bookmarks, a);
    return i === -1;
  }

  /* ---------- notes ---------- */
  function getNotes() { return read(KEYS.notes, {}); }
  function getNote(id) { return getNotes()[id] || ""; }
  function setNote(id, text) {
    var m = getNotes();
    if (text && text.trim()) m[id] = text; else delete m[id];
    write(KEYS.notes, m);
    logActivity();
  }

  /* ---------- highlights ---------- */
  var VALID_HL_COLORS = ["yellow", "green", "blue", "pink", "orange", "purple"];
  function getHighlightColor() {
    var c = read(KEYS.hlColor, "yellow");
    return VALID_HL_COLORS.indexOf(c) !== -1 ? c : "yellow";
  }
  function setHighlightColor(color) {
    if (VALID_HL_COLORS.indexOf(color) === -1) color = "yellow";
    write(KEYS.hlColor, color);
    return color;
  }
  function getHighlights() { return read(KEYS.highlights, {}); }
  function addHighlight(id, text, color) {
    color = (color && VALID_HL_COLORS.indexOf(color) !== -1) ? color : getHighlightColor();
    var m = getHighlights();
    if (!m[id]) m[id] = [];
    var found = false;
    for (var i = 0; i < m[id].length; i++) {
      var item = m[id][i];
      var itemText = typeof item === "string" ? item : (item ? item.text : "");
      if (itemText === text) {
        m[id][i] = { text: text, color: color };
        found = true;
        break;
      }
    }
    if (!found) {
      m[id].push({ text: text, color: color });
    }
    write(KEYS.highlights, m);
    logActivity();
  }
  function removeHighlight(id, text) {
    var m = getHighlights();
    if (!m[id]) return;
    m[id] = m[id].filter(function (t) {
      var itemText = typeof t === "string" ? t : (t ? t.text : "");
      return itemText !== text;
    });
    if (!m[id].length) delete m[id];
    write(KEYS.highlights, m);
  }

  /* ---------- quiz results ---------- */
  function getQuiz() {
    var q = read(KEYS.quiz, null) || {};
    return {
      attempts: q.attempts || [],
      byUnit: q.byUnit || {},
      byFormat: q.byFormat || {},
      byTopic: q.byTopic || {},
      bySub: q.bySub || {},
      byDiff: q.byDiff || {}
    };
  }

  function bumpRecord(map, key, total, correct, at) {
    var r = map[key] || { runs: 0, best: 0, totalQ: 0, totalCorrect: 0 };
    r.runs += 1;
    r.totalQ += total || 0;
    r.totalCorrect += correct || 0;
    var pct = total ? Math.round(correct / total * 100) : 0;
    if (pct > r.best) r.best = pct;
    r.last = pct;
    r.lastAt = at;
    map[key] = r;
  }

  function saveAttempt(attempt) {
    var q = getQuiz();
    q.attempts.push(attempt);
    if (q.attempts.length > 200) q.attempts = q.attempts.slice(-200);

    // The scope key ("unit:unit-1", "grand", "paper:annual", "review", ...)
    bumpRecord(q.byUnit, attempt.scope, attempt.total, attempt.correct, attempt.at);

    // Per unit, so a sub-section test or a grand test still counts towards that
    // unit's mastery on the Dashboard.
    var units = attempt.units || {};
    Object.keys(units).forEach(function (unitId) {
      var key = "unit:" + unitId;
      if (key === attempt.scope) return;   // already counted above
      bumpRecord(q.byUnit, key, units[unitId].total, units[unitId].right, attempt.at);
    });

    // Per question format (MCQ / True-False / Fill in the blanks)
    var fmts = attempt.formats || {};
    Object.keys(fmts).forEach(function (f) {
      if (!fmts[f] || !fmts[f].total) return;
      var r = q.byFormat[f] || { total: 0, right: 0 };
      r.total += fmts[f].total;
      r.right += fmts[f].right;
      q.byFormat[f] = r;
    });

    // Per topic, so the Dashboard can point at the weakest chapters
    var topics = attempt.topics || {};
    Object.keys(topics).forEach(function (t) {
      var r = q.byTopic[t] || { total: 0, right: 0 };
      r.total += topics[t].total;
      r.right += topics[t].right;
      r.lastAt = attempt.at;
      q.byTopic[t] = r;
    });

    // Per sub-section (the thematic modules inside a unit), so the Dashboard
    // can say "revise Ketogenesis", not just "revise Unit 2".
    var subs = attempt.subs || {};
    Object.keys(subs).forEach(function (s) {
      if (!subs[s] || !subs[s].total) return;
      var r = q.bySub[s] || { total: 0, right: 0 };
      r.total += subs[s].total;
      r.right += subs[s].right;
      r.lastAt = attempt.at;
      q.bySub[s] = r;
    });

    // Per difficulty tier (1 Foundational, 2 Core UG, 3 Rank-1 Classic)
    var diffs = attempt.diffs || {};
    Object.keys(diffs).forEach(function (d) {
      if (!diffs[d] || !diffs[d].total) return;
      var r = q.byDiff[d] || { total: 0, right: 0 };
      r.total += diffs[d].total;
      r.right += diffs[d].right;
      q.byDiff[d] = r;
    });

    write(KEYS.quiz, q);
    logActivity();
  }

  /* ---------- full answer sheets (so a past test can be reopened) ----------
     Only the last 20 are kept; each one holds the question keys, what was
     answered, how long each question took and which ones were flagged.
     Everything else about a result can be recomputed from the question bank. */
  var MAX_REPORTS = 20;

  function getReports() {
    var a = read(KEYS.quizReports, []);
    return Array.isArray(a) ? a : [];
  }

  function saveReport(report) {
    var list = getReports();
    list.push(report);
    if (list.length > MAX_REPORTS) list = list.slice(-MAX_REPORTS);
    if (!write(KEYS.quizReports, list)) {
      // Storage is full — keep only the newest few rather than losing them all.
      write(KEYS.quizReports, list.slice(-5));
    }
    return report.id;
  }

  function getReport(id) {
    var list = getReports();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function deleteReport(id) {
    write(KEYS.quizReports, getReports().filter(function (r) { return r.id !== id; }));
  }

  /* ---------- an unfinished quiz run ---------- */
  function getQuizRun() { return read(KEYS.quizRun, null); }
  function saveQuizRun(runState) { write(KEYS.quizRun, runState); }
  function clearQuizRun() {
    try { localStorage.removeItem(KEYS.quizRun); } catch (e) {}
  }

  /* ---------- spaced repetition (Leitner boxes 1-5) ---------- */
  function getSrs() { return read(KEYS.srs, {}); }
  function gradeSrs(key, correct) {
    var m = getSrs();
    var item = m[key] || { box: 1, due: 0, wrong: 0, seen: 0 };
    item.seen += 1;
    if (correct) {
      item.box = Math.min(5, item.box + 1);
    } else {
      item.box = 1;
      item.wrong += 1;
    }
    // Box 1..5 → review in 1, 2, 4, 8, 16 days
    var days = Math.pow(2, item.box - 1);
    item.due = Date.now() + days * 86400000;
    m[key] = item;
    write(KEYS.srs, m);
  }
  function dueSrs() {
    var m = getSrs(), now = Date.now(), out = [];
    for (var k in m) if (m[k].due <= now) out.push(k);
    return out;
  }

  /* ---------- activity / streak ---------- */
  function today() {
    var d = new Date();
    return d.getFullYear() + "-" +
      String(d.getMonth() + 1).padStart(2, "0") + "-" +
      String(d.getDate()).padStart(2, "0");
  }
  function getActivity() { return read(KEYS.activity, {}); }
  function logActivity() {
    var m = getActivity();
    var t = today();
    m[t] = (m[t] || 0) + 1;
    write(KEYS.activity, m);
  }
  function computeStreak() {
    var m = getActivity();
    var cur = 0, longest = 0, run = 0;
    var d = new Date();

    // Grace: if nothing logged today yet, start counting from yesterday.
    if (!m[today()]) d.setDate(d.getDate() - 1);

    for (var i = 0; i < 400; i++) {
      var key = d.getFullYear() + "-" +
        String(d.getMonth() + 1).padStart(2, "0") + "-" +
        String(d.getDate()).padStart(2, "0");
      if (m[key]) { cur++; d.setDate(d.getDate() - 1); }
      else break;
    }
    var days = Object.keys(m).sort();
    for (var j = 0; j < days.length; j++) {
      if (j > 0) {
        var prev = new Date(days[j - 1]), now2 = new Date(days[j]);
        run = ((now2 - prev) / 86400000 === 1) ? run + 1 : 1;
      } else run = 1;
      if (run > longest) longest = run;
    }
    return { current: cur, longest: Math.max(longest, cur), totalDays: days.length };
  }

  /* ---------- misc ---------- */
  function bumpVisits() {
    var n = (read(KEYS.visits, 0) || 0) + 1;
    write(KEYS.visits, n);
    return n;
  }
  function getVisits() { return read(KEYS.visits, 0) || 0; }
  function getLastTopic() { return read(KEYS.lastTopic, null); }
  function setLastTopic(id) { write(KEYS.lastTopic, id); }

  /* ---------- onboarding ---------- */
  function isOnboarded() { return !!read(KEYS.onboarded, false); }
  function setOnboarded() { write(KEYS.onboarded, 1); }
  function resetOnboarding() {
    try { localStorage.removeItem(KEYS.onboarded); } catch (e) {}
  }

  function getQaDone() { return read(KEYS.qaDone, []); }
  function toggleQaDone(id) {
    var a = getQaDone(), i = a.indexOf(id);
    if (i === -1) a.push(id); else a.splice(i, 1);
    write(KEYS.qaDone, a);
    logActivity();
    return i === -1;
  }

  /* ---------- rapid revision cards ---------- */
  function getRevDone() { return read(KEYS.revDone, []); }
  function isRevDone(id) { return getRevDone().indexOf(id) !== -1; }
  function toggleRevDone(id) {
    var a = getRevDone(), i = a.indexOf(id);
    if (i === -1) a.push(id); else a.splice(i, 1);
    write(KEYS.revDone, a);
    logActivity();
    return i === -1;
  }
  function getRevBookmarks() { return read(KEYS.revBookmarks, []); }
  function isRevBookmarked(id) { return getRevBookmarks().indexOf(id) !== -1; }
  function toggleRevBookmark(id) {
    var a = getRevBookmarks(), i = a.indexOf(id);
    if (i === -1) a.push(id); else a.splice(i, 1);
    write(KEYS.revBookmarks, a);
    return i === -1;
  }

  /* ---------- nav position (Desktop) ---------- */
  function getNavPos() { return read(KEYS.navPos, "left"); }
  function setNavPos(pos) {
    write(KEYS.navPos, pos);
    applyNavPos();
  }
  function applyNavPos() {
    var pos = getNavPos();
    document.documentElement.setAttribute("data-nav-pos", pos);
  }

  /* ---------- sidebar collapsed state (Desktop) ---------- */
  function isSidebarCollapsed() { return !!read(KEYS.sidebarCollapsed, false); }
  function setSidebarCollapsed(val) {
    write(KEYS.sidebarCollapsed, !!val);
    applySidebarState();
  }
  function toggleSidebarCollapsed() {
    var next = !isSidebarCollapsed();
    setSidebarCollapsed(next);
    return next;
  }
  function applySidebarState() {
    try {
      if (document.body) {
        if (isSidebarCollapsed()) document.body.classList.add("sidebar-collapsed");
        else document.body.classList.remove("sidebar-collapsed");
      }
    } catch (e) {}
  }

  /* ---------- daily SRS notifications ---------- */
  function getSrsNotify() { return read(KEYS.notifySrs, false); }
  function setSrsNotify(bool) { write(KEYS.notifySrs, !!bool); }
  function getSrsNotifyTime() { return read(KEYS.notifyTime, "19:00"); }
  function setSrsNotifyTime(t) { write(KEYS.notifyTime, t || "19:00"); }

  /* ---------- backup / restore ---------- */
  function backupKeys() {
    var out = [];
    for (var k in KEYS) out.push(KEYS[k]);
    return out;
  }

  function exportBackup() {
    var payload = { _app: "vet-biochemistry-studio", _version: 1, _at: new Date().toISOString(), data: {} };
    backupKeys().forEach(function (k) {
      var v = localStorage.getItem(k);
      if (v !== null) payload.data[k] = v;
    });
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "vet-biochemistry-backup-" + today() + ".json";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function importBackup(file, onDone) {
    var r = new FileReader();
    r.onload = function () {
      try {
        var p = JSON.parse(r.result);
        if (!p || p._app !== "vet-biochemistry-studio" || !p.data) {
          onDone(false, "That does not look like a valid study backup file.");
          return;
        }
        for (var k in p.data) localStorage.setItem(k, p.data[k]);
        onDone(true, "Restored. Reloading...");
      } catch (e) {
        onDone(false, "The file could not be read.");
      }
    };
    r.readAsText(file);
  }

  function resetAll() {
    backupKeys().forEach(function (k) { localStorage.removeItem(k); });
  }

  /* ---------- Cloud Sync Config & Remote Merge ---------- */
  var EMBEDDED_FIREBASE_URL = "https://vet-pathology-default-rtdb.firebaseio.com";
  function generateRandomPin() { var a = Math.floor(100 + Math.random()*900); var b = Math.floor(100 + Math.random()*900); return a + "-" + b; }

  function getSyncConfig() {
    var def = {
      enabled: false,
      dbUrl: EMBEDDED_FIREBASE_URL,
      pin: generateRandomPin(),
      deviceName: (/Mobi|Android|iPhone/i.test(navigator.userAgent) ? "Mobile Phone 📱" : "Tablet / PC 💻"),
      lastSyncedAt: 0,
      autoSync: true
    };
    var cfg = read(KEYS.syncConfig, def);
    if (!cfg.dbUrl || cfg.dbUrl.indexOf("your-project") !== -1) {
      cfg.dbUrl = EMBEDDED_FIREBASE_URL;
    }
    if (!cfg.pin || false) { cfg.enabled = false; try { localStorage.setItem(KEYS.syncConfig, JSON.stringify(cfg)); } catch (e) {}
      cfg.pin = generateRandomPin(); try { localStorage.setItem(KEYS.syncConfig, JSON.stringify(cfg)); } catch (e) {}
    }
    return cfg;
  }

  function setSyncConfig(cfg) {
    write(KEYS.syncConfig, cfg);
  }

  function getAllData() {
    return {
      version: 1,
      timestamp: Date.now(),
      read: getRead(),
      bookmarks: getBookmarks(),
      notes: getNotes(),
      highlights: getHighlights(),
      hlColor: getHighlightColor(),
      quiz: getQuiz(),
      quizReports: getReports(),
      srs: getSrs(),
      activity: getActivity(),
      qaDone: getQaDone(),
      revDone: getRevDone(),
      revBookmarks: getRevBookmarks(),
      lastTopic: getLastTopic()
    };
  }

  function mergeRemoteData(remote) {
    if (!remote || typeof remote !== "object") return false;
    var changed = false;

    // 1. Read status (union of read topics)
    if (remote.read && typeof remote.read === "object") {
      var localRead = getRead();
      var mergedRead = Object.assign({}, localRead);
      var readDirty = false;
      Object.keys(remote.read).forEach(function (tid) {
        var rVal = remote.read[tid];
        if (!mergedRead[tid] || (typeof rVal === "number" && rVal > (mergedRead[tid] || 0))) {
          mergedRead[tid] = rVal;
          readDirty = true;
        }
      });
      if (readDirty) {
        write(KEYS.read, mergedRead);
        changed = true;
      }
    }

    // 2. Bookmarks (union of array)
    if (Array.isArray(remote.bookmarks)) {
      var localBm = getBookmarks();
      var bmSet = {};
      localBm.forEach(function (id) { bmSet[id] = true; });
      var bmDirty = false;
      remote.bookmarks.forEach(function (id) {
        if (!bmSet[id]) {
          bmSet[id] = true;
          bmDirty = true;
        }
      });
      if (bmDirty) {
        write(KEYS.bookmarks, Object.keys(bmSet));
        changed = true;
      }
    }

    // 3. Notes (merge by topicId, keep longer/richer note)
    if (remote.notes && typeof remote.notes === "object") {
      var localNotes = getNotes();
      var mergedNotes = Object.assign({}, localNotes);
      var notesDirty = false;
      Object.keys(remote.notes).forEach(function (tid) {
        var rText = remote.notes[tid];
        if (rText && typeof rText === "string" && rText.trim()) {
          var lText = mergedNotes[tid] || "";
          if (!lText || (rText !== lText && rText.length > lText.length)) {
            mergedNotes[tid] = rText;
            notesDirty = true;
          }
        }
      });
      if (notesDirty) {
        write(KEYS.notes, mergedNotes);
        changed = true;
      }
    }

    // 4. Highlights (union by topicId, deduplicating text)
    if (remote.highlights && typeof remote.highlights === "object") {
      var localHl = getHighlights();
      var mergedHl = Object.assign({}, localHl);
      var hlDirty = false;
      Object.keys(remote.highlights).forEach(function (tid) {
        var listLocal = mergedHl[tid] || [];
        var listRemote = remote.highlights[tid] || [];
        var seen = {};
        var combined = [];
        listLocal.forEach(function (item) {
          var t = typeof item === "string" ? item : (item ? item.text : "");
          var c = typeof item === "object" && item ? item.color : "yellow";
          if (t && !seen[t]) {
            seen[t] = true;
            combined.push({ text: t, color: c });
          }
        });
        listRemote.forEach(function (item) {
          var t = typeof item === "string" ? item : (item ? item.text : "");
          var c = typeof item === "object" && item ? item.color : "yellow";
          if (t && !seen[t]) {
            seen[t] = true;
            combined.push({ text: t, color: c });
            hlDirty = true;
          }
        });
        mergedHl[tid] = combined;
      });
      if (hlDirty) {
        write(KEYS.highlights, mergedHl);
        changed = true;
      }
    }

    // 5. Quiz attempts & Reports
    if (remote.quiz && Array.isArray(remote.quiz.attempts)) {
      var currentQuiz = getQuiz();
      var localAttempts = currentQuiz.attempts || [];
      var seenAttempts = {};
      localAttempts.forEach(function (att) {
        var key = att.id || (att.scope + "_" + att.at);
        seenAttempts[key] = true;
      });

      var newAttempts = [];
      remote.quiz.attempts.forEach(function (att) {
        var key = att.id || (att.scope + "_" + att.at);
        if (!seenAttempts[key]) {
          seenAttempts[key] = true;
          newAttempts.push(att);
        }
      });

      if (newAttempts.length > 0) {
        var allAttempts = localAttempts.concat(newAttempts);
        allAttempts.sort(function (a, b) { return (a.at || 0) - (b.at || 0); });
        if (allAttempts.length > 200) allAttempts = allAttempts.slice(-200);

        var recomputedQuiz = {
          attempts: allAttempts,
          byUnit: {},
          byFormat: {},
          byTopic: {},
          bySub: {},
          byDiff: {}
        };
        allAttempts.forEach(function (att) {
          bumpRecord(recomputedQuiz.byUnit, att.scope, att.total, att.correct, att.at);
          var u = att.units || {};
          Object.keys(u).forEach(function (uid) {
            var k = "unit:" + uid;
            if (k !== att.scope) bumpRecord(recomputedQuiz.byUnit, k, u[uid].total, u[uid].right, att.at);
          });
          var fmts = att.formats || {};
          Object.keys(fmts).forEach(function (f) {
            if (!fmts[f] || !fmts[f].total) return;
            var r = recomputedQuiz.byFormat[f] || { total: 0, right: 0 };
            r.total += fmts[f].total;
            r.right += fmts[f].right;
            recomputedQuiz.byFormat[f] = r;
          });
          var topics = att.topics || {};
          Object.keys(topics).forEach(function (t) {
            var r = recomputedQuiz.byTopic[t] || { total: 0, right: 0 };
            r.total += topics[t].total;
            r.right += topics[t].right;
            r.lastAt = att.at;
            recomputedQuiz.byTopic[t] = r;
          });
          var subs = att.subs || {};
          Object.keys(subs).forEach(function (s) {
            if (!subs[s] || !subs[s].total) return;
            var r = recomputedQuiz.bySub[s] || { total: 0, right: 0 };
            r.total += subs[s].total;
            r.right += subs[s].right;
            r.lastAt = att.at;
            recomputedQuiz.bySub[s] = r;
          });
          var diffs = att.diffs || {};
          Object.keys(diffs).forEach(function (d) {
            if (!diffs[d] || !diffs[d].total) return;
            var r = recomputedQuiz.byDiff[d] || { total: 0, right: 0 };
            r.total += diffs[d].total;
            r.right += diffs[d].right;
            recomputedQuiz.byDiff[d] = r;
          });
        });
        write(KEYS.quiz, recomputedQuiz);
        changed = true;
      }
    }

    if (Array.isArray(remote.quizReports)) {
      var localReps = getReports();
      var repSeen = {};
      localReps.forEach(function (r) { repSeen[r.id] = true; });
      var repDirty = false;
      remote.quizReports.forEach(function (r) {
        if (!repSeen[r.id]) {
          localReps.push(r);
          repSeen[r.id] = true;
          repDirty = true;
        }
      });
      if (repDirty) {
        localReps.sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
        write(KEYS.quizReports, localReps.slice(0, MAX_REPORTS));
        changed = true;
      }
    }

    // 6. SRS
    if (remote.srs && typeof remote.srs === "object") {
      var localSrs = getSrs();
      var mergedSrs = Object.assign({}, localSrs);
      var srsDirty = false;
      Object.keys(remote.srs).forEach(function (qk) {
        var rItem = remote.srs[qk];
        var lItem = mergedSrs[qk];
        if (!lItem || (rItem && rItem.box > lItem.box)) {
          mergedSrs[qk] = rItem;
          srsDirty = true;
        }
      });
      if (srsDirty) {
        write(KEYS.srs, mergedSrs);
        changed = true;
      }
    }

    // 7. Activity
    if (remote.activity && typeof remote.activity === "object") {
      var localAct = getActivity();
      var mergedAct = Object.assign({}, localAct);
      var actDirty = false;
      Object.keys(remote.activity).forEach(function (dt) {
        var rCnt = remote.activity[dt] || 0;
        var lCnt = mergedAct[dt] || 0;
        if (rCnt > lCnt) {
          mergedAct[dt] = rCnt;
          actDirty = true;
        }
      });
      if (actDirty) {
        write(KEYS.activity, mergedAct);
        changed = true;
      }
    }

    // 8. Q&A Done
    if (Array.isArray(remote.qaDone)) {
      var localQa = getQaDone();
      var qaSet = {};
      localQa.forEach(function (id) { qaSet[id] = true; });
      var qaDirty = false;
      remote.qaDone.forEach(function (id) {
        if (!qaSet[id]) {
          qaSet[id] = true;
          qaDirty = true;
        }
      });
      if (qaDirty) {
        write(KEYS.qaDone, Object.keys(qaSet));
        changed = true;
      }
    }

    // 8b. Rapid Revision Done & Bookmarks
    if (Array.isArray(remote.revDone)) {
      var localRev = getRevDone();
      var revSet = {};
      localRev.forEach(function (id) { revSet[id] = true; });
      var revDirty = false;
      remote.revDone.forEach(function (id) {
        if (!revSet[id]) { revSet[id] = true; revDirty = true; }
      });
      if (revDirty) { write(KEYS.revDone, Object.keys(revSet)); changed = true; }
    }
    if (Array.isArray(remote.revBookmarks)) {
      var localRevBm = getRevBookmarks();
      var revBmSet = {};
      localRevBm.forEach(function (id) { revBmSet[id] = true; });
      var revBmDirty = false;
      remote.revBookmarks.forEach(function (id) {
        if (!revBmSet[id]) { revBmSet[id] = true; revBmDirty = true; }
      });
      if (revBmDirty) { write(KEYS.revBookmarks, Object.keys(revBmSet)); changed = true; }
    }

    if (remote.lastTopic && !getLastTopic()) {
      write(KEYS.lastTopic, remote.lastTopic);
    }

    if (changed) {
      try {
        window.dispatchEvent(new CustomEvent("vbioc-store-updated", { detail: { remote: true } }));
      } catch (e) {}
    }

    return changed;
  }

  /* ---------- public API ---------- */
  return {
    KEYS: KEYS,
    getTheme: getTheme, setTheme: setTheme, applyTheme: applyTheme,
    getDetail: getDetail, setDetail: setDetail,
    getRead: getRead, isRead: isRead, toggleRead: toggleRead,
    getQuestionBookmarks: getQuestionBookmarks, toggleQuestionBookmark: toggleQuestionBookmark,
    getBookmarks: getBookmarks, isBookmarked: isBookmarked, toggleBookmark: toggleBookmark,
    getNotes: getNotes, getNote: getNote, setNote: setNote,
    getHighlights: getHighlights, addHighlight: addHighlight, removeHighlight: removeHighlight,
    getHighlightColor: getHighlightColor, setHighlightColor: setHighlightColor, VALID_HL_COLORS: VALID_HL_COLORS,
    getQuiz: getQuiz, saveAttempt: saveAttempt,
    getReports: getReports, saveReport: saveReport, getReport: getReport, deleteReport: deleteReport,
    getQuizRun: getQuizRun, saveQuizRun: saveQuizRun, clearQuizRun: clearQuizRun,
    getSrs: getSrs, gradeSrs: gradeSrs, dueSrs: dueSrs,
    getActivity: getActivity, logActivity: logActivity, computeStreak: computeStreak,
    bumpVisits: bumpVisits, getVisits: getVisits,
    getLastTopic: getLastTopic, setLastTopic: setLastTopic,
    isOnboarded: isOnboarded, setOnboarded: setOnboarded, resetOnboarding: resetOnboarding,
    getQaDone: getQaDone, toggleQaDone: toggleQaDone,
    getRevDone: getRevDone, isRevDone: isRevDone, toggleRevDone: toggleRevDone,
    getRevBookmarks: getRevBookmarks, isRevBookmarked: isRevBookmarked, toggleRevBookmark: toggleRevBookmark,
    getNavPos: getNavPos, setNavPos: setNavPos, applyNavPos: applyNavPos,
    isSidebarCollapsed: isSidebarCollapsed, setSidebarCollapsed: setSidebarCollapsed,
    toggleSidebarCollapsed: toggleSidebarCollapsed, applySidebarState: applySidebarState,
    getSrsNotify: getSrsNotify, setSrsNotify: setSrsNotify,
    getSrsNotifyTime: getSrsNotifyTime, setSrsNotifyTime: setSrsNotifyTime,
    getSyncConfig: getSyncConfig, setSyncConfig: setSyncConfig,
    getAllData: getAllData, mergeRemoteData: mergeRemoteData,
    backupKeys: backupKeys, exportBackup: exportBackup, importBackup: importBackup,
    resetAll: resetAll,
    today: today
  };
})();

/* Apply the saved theme, navigation dock position, and sidebar visibility immediately. */
store.applyTheme();
store.applyNavPos();
store.applySidebarState();
