/* ============================================================
   rapid-revision.js — 60-Minute Rapid Revision Cards Engine
   Veterinary Biochemistry Studio
   ============================================================ */

var rapidRevisionApp = (function () {
  var state = {
    unit: "all",       // "all" | "unit-1" | "unit-2" | "unit-3"
    sheet: "all",      // "all" | 1..6
    tag: "all",        // "all" | "hook" | "trap" | "mnem" | "table" | "diagram" | "qa" | "unrevised" | "bookmarked"
    query: "",
    viewMode: "cards", // "cards" | "sheets"
    recallMode: false,
    modalId: null,
    sprintMode: false,
    filteredIds: []
  };

  function getData() {
    return window.rapidRevisionData || { units: [], cards: [] };
  }

  function esc(s) {
    return window.app && app.esc
      ? app.esc(s)
      : String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function ico(name) {
    return window.app && app.icon ? app.icon(name) : "";
  }

  function isDone(id) {
    return window.store && store.isRevDone ? store.isRevDone(id) : false;
  }

  function isBookmarked(id) {
    return window.store && store.isRevBookmarked ? store.isRevBookmarked(id) : false;
  }

  function getFilteredCards() {
    var cards = getData().cards || [];
    var q = state.query.trim().toLowerCase();

    return cards.filter(function (c) {
      if (state.unit !== "all" && c.unitId !== state.unit) return false;
      if (state.unit !== "all" && state.sheet !== "all" && String(c.sheetNo) !== String(state.sheet)) return false;

      if (state.tag === "unrevised" && isDone(c.id)) return false;
      if (state.tag === "bookmarked" && !isBookmarked(c.id)) return false;
      if (state.tag === "table") {
        if (c.tags.indexOf("table") === -1 && c.tags.indexOf("values") === -1) return false;
      } else if (["fix", "new", "hook", "trap", "mnem", "diagram", "qa"].indexOf(state.tag) !== -1) {
        if (c.tags.indexOf(state.tag) === -1) return false;
      }

      if (q) {
        var hay = (c.title + " " + c.sheetTitle + " " + c.sheetSub + " " + c.preview + " " + c.html.replace(/<[^>]+>/g, " ")).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function buildProgressStats() {
    var d = getData();
    var total = d.cards.length;
    var done = d.cards.filter(function (c) { return isDone(c.id); }).length;
    var pct = total ? Math.round((done / total) * 100) : 0;

    var byUnit = d.units.map(function (u) {
      var uCards = d.cards.filter(function (c) { return c.unitId === u.unitId; });
      var uDone = uCards.filter(function (c) { return isDone(c.id); }).length;
      return { unitId: u.unitId, unitNo: u.unitNo, label: (u.unitId === "practical" ? "Practical" : "Unit " + u.unitNo), done: uDone, total: uCards.length };
    });

    return { total: total, done: done, pct: pct, byUnit: byUnit };
  }

  function renderContentPills(card) {
    var map = {
      fix: { cls: "rr-cpill--fix", label: "✓ Error Fixed" },
      new: { cls: "rr-cpill--new", label: "★ Newly Added" },
      hook: { cls: "rr-cpill--hook", label: "🔥 Exam Hook" },
      trap: { cls: "rr-cpill--trap", label: "⚠️ Trap" },
      mnem: { cls: "rr-cpill--mnem", label: "🧠 Mnemonic" },
      diagram: { cls: "rr-cpill--diagram", label: "🧬 Diagram" },
      table: { cls: "", label: "📊 Table" },
      values: { cls: "", label: "🔢 Values" },
      qa: { cls: "", label: "⚡ Recall Q&A" }
    };
    return (card.tags || []).map(function (t) {
      var m = map[t];
      return m ? '<span class="rr-cpill ' + m.cls + '">' + m.label + '</span>' : "";
    }).join("");
  }

  function enhanceRichBody(container) {
    if (!container) return;

    // Make .qa blocks interactive flash-recall banks
    var qaBlocks = Array.prototype.slice.call(container.querySelectorAll(".qa"));
    var handledGrids = [];
    qaBlocks.forEach(function (qa) {
      var parentGrid = qa.closest(".grid");
      if (parentGrid) {
        if (handledGrids.indexOf(parentGrid) !== -1) return;
        handledGrids.push(parentGrid);
        var groupQas = Array.prototype.slice.call(parentGrid.querySelectorAll(".qa"));
        var bar = document.createElement("div");
        bar.className = "rr-qa-toolbar";
        bar.innerHTML =
          '<span>⚡ Interactive Rapid Recall — Click any row to reveal/hide answer</span>' +
          '<button type="button" class="btn btn--xs btn--soft rr-qa-toggle-all">Hide All Answers</button>';
        parentGrid.parentNode.insertBefore(bar, parentGrid);

        var btn = bar.querySelector(".rr-qa-toggle-all");
        btn.addEventListener("click", function (e) {
          e.stopPropagation();
          var turnOn = !groupQas[0].classList.contains("qa-quiz-mode");
          groupQas.forEach(function (qEl) {
            qEl.classList.toggle("qa-quiz-mode", turnOn);
            qEl.querySelectorAll(":scope > div").forEach(function (row) {
              row.classList.remove("is-qa-revealed");
            });
          });
          btn.textContent = turnOn ? "Show All Answers" : "Hide All Answers";
        });

        groupQas.forEach(function (qEl) {
          qEl.querySelectorAll(":scope > div").forEach(function (row) {
            row.addEventListener("click", function (e) {
              e.stopPropagation();
              var recallOn = !!row.closest(".rr-recall-active");
              if (recallOn) {
                var ans = row.querySelector(":scope > span:last-child");
                if (ans) ans.classList.toggle("is-revealed");
                if (qEl.classList.contains("qa-quiz-mode")) row.classList.toggle("is-qa-revealed");
                return;
              }
              if (!qEl.classList.contains("qa-quiz-mode")) {
                groupQas.forEach(function (g) { g.classList.add("qa-quiz-mode"); });
                btn.textContent = "Show All Answers";
              }
              row.classList.toggle("is-qa-revealed");
            });
          });
        });
      } else {
        if (qa.previousElementSibling && qa.previousElementSibling.classList.contains("rr-qa-toolbar")) return;
        var sBar = document.createElement("div");
        sBar.className = "rr-qa-toolbar";
        sBar.innerHTML =
          '<span>⚡ Interactive Rapid Recall — Click any row to reveal/hide answer</span>' +
          '<button type="button" class="btn btn--xs btn--soft rr-qa-toggle-all">Hide All Answers</button>';
        qa.parentNode.insertBefore(sBar, qa);

        var sBtn = sBar.querySelector(".rr-qa-toggle-all");
        sBtn.addEventListener("click", function (e) {
          e.stopPropagation();
          var quizOn = qa.classList.toggle("qa-quiz-mode");
          qa.querySelectorAll(":scope > div").forEach(function (row) {
            row.classList.remove("is-qa-revealed");
          });
          sBtn.textContent = quizOn ? "Show All Answers" : "Hide All Answers";
        });

        qa.querySelectorAll(":scope > div").forEach(function (row) {
          row.addEventListener("click", function (e) {
            e.stopPropagation();
            var recallOn = !!row.closest(".rr-recall-active");
            if (recallOn) {
              var ans = row.querySelector(":scope > span:last-child");
              if (ans) ans.classList.toggle("is-revealed");
              if (qa.classList.contains("qa-quiz-mode")) row.classList.toggle("is-qa-revealed");
              return;
            }
            if (!qa.classList.contains("qa-quiz-mode")) {
              qa.classList.add("qa-quiz-mode");
              sBtn.textContent = "Show All Answers";
            }
            row.classList.toggle("is-qa-revealed");
          });
        });
      }
    });

    // Tap-to-reveal for blurred key terms when Active Recall Blur is on
    container.querySelectorAll("b, strong, em, .val .v").forEach(function (el) {
      if (el.closest(".qa > div > span:last-child")) return;
      el.addEventListener("click", function (e) {
        if (!el.closest(".rr-recall-active")) return;
        e.stopPropagation();
        el.classList.toggle("is-revealed");
      });
    });
  }

  function renderCardGrid(cards) {
    if (!cards.length) {
      return '<div class="empty mt-6">' +
        '<div class="empty__icon">' + ico("search") + '</div>' +
        '<h3>No rapid revision cards match your filter</h3>' +
        '<p>Try clearing your search or switching back to "All Units".</p>' +
        '<button type="button" class="btn btn--sm btn--primary mt-3" id="rr-reset-filters">Reset Filters</button>' +
      '</div>';
    }

    return '<div class="rr-grid' + (state.recallMode ? ' rr-recall-on' : '') + '">' +
      cards.map(function (c) {
        var done = isDone(c.id);
        var bm = isBookmarked(c.id);
        return '<article class="rr-card' + (done ? ' is-revised' : '') + '" data-id="' + esc(c.id) + '" data-unit="' + c.unitNo + '" data-tone="' + esc(c.tone || 'b') + '">' +
          '<div class="rr-card-head">' +
            '<div class="rr-card-badges">' +
              '<span class="rr-card-num">' + esc(c.unitBadge || ('UNIT ' + c.unitNo)) + ' · #' + esc(c.modNo) + '</span>' +
              '<span class="rr-card-part">Sheet ' + c.sheetNo + '/' + c.totalSheets + '</span>' +
            '</div>' +
            '<div class="rr-card-actions">' +
              '<button type="button" class="rr-icon-toggle is-bm' + (bm ? ' is-on' : '') + '" data-bm="' + esc(c.id) + '" title="' + (bm ? 'Remove bookmark' : 'Bookmark card') + '" aria-label="Bookmark card">' + ico("star") + '</button>' +
              '<button type="button" class="rr-icon-toggle is-done' + (done ? ' is-on' : '') + '" data-done="' + esc(c.id) + '" title="' + (done ? 'Marked as revised' : 'Mark as revised') + '" aria-label="Mark card revised">' + ico("check") + '</button>' +
            '</div>' +
          '</div>' +
          '<h3 class="rr-card-title">' + esc(c.title) + '</h3>' +
          '<div class="rr-card-sheet">' + esc(c.sheetTitle) + '</div>' +
          '<p class="rr-card-preview">' + esc(c.preview) + '</p>' +
          '<div class="rr-card-foot">' +
            '<div class="rr-content-pills">' + renderContentPills(c) + '</div>' +
            '<span class="rr-open-btn">Study Card →</span>' +
          '</div>' +
        '</article>';
      }).join("") +
    '</div>';
  }

  function renderSheetsStack(cards) {
    if (!cards.length) return renderCardGrid(cards);
    var out = '<div class="rr-sheet-stack' + (state.recallMode ? ' rr-recall-active' : '') + '">';
    var lastGroup = "";
    cards.forEach(function (c) {
      var groupKey = c.unitNo + "-" + c.sheetNo;
      if (groupKey !== lastGroup) {
        lastGroup = groupKey;
        out += '<div class="rr-sheet-group-head">' +
          '<h2>' + esc(c.unitBadge || ('Unit ' + c.unitNo)) + ' · Sheet ' + c.sheetNo + '/' + c.totalSheets + ': ' + esc(c.sheetTitle) + '</h2>' +
          '<span class="mono small faint">' + esc(c.sheetSub) + '</span>' +
        '</div>';
      }
      var done = isDone(c.id);
      var bm = isBookmarked(c.id);
      out += '<section class="rr-expanded-card" data-id="' + esc(c.id) + '" data-tone="' + esc(c.tone || 'b') + '">' +
        '<div class="rr-expanded-head">' +
          '<div class="rr-expanded-title-wrap">' +
            '<span class="rr-card-num">' + esc(c.unitBadge || ('UNIT ' + c.unitNo)) + ' · #' + esc(c.modNo) + '</span>' +
            '<h3>' + esc(c.title) + '</h3>' +
          '</div>' +
          '<div class="rr-card-actions">' +
            '<button type="button" class="btn btn--xs btn--soft" data-open-modal="' + esc(c.id) + '">Focus Modal</button>' +
            '<button type="button" class="rr-icon-toggle is-bm' + (bm ? ' is-on' : '') + '" data-bm="' + esc(c.id) + '" title="Bookmark card">' + ico("star") + '</button>' +
            '<button type="button" class="rr-icon-toggle is-done' + (done ? ' is-on' : '') + '" data-done="' + esc(c.id) + '" title="Mark as revised">' + ico("check") + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="rr-rich">' + c.html + '</div>' +
      '</section>';
    });
    out += '</div>';
    return out;
  }

  function ensureModalElement() {
    var existing = document.getElementById("rr-modal-overlay");
    if (existing) return existing;

    var wrap = document.createElement("div");
    wrap.id = "rr-modal-overlay";
    wrap.className = "rr-modal-overlay rr-scope";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.innerHTML =
      '<div class="rr-modal-scrim" id="rr-modal-scrim"></div>' +
      '<div class="rr-modal-container" id="rr-modal-container">' +
        '<button type="button" class="rr-modal-close" id="rr-modal-close" aria-label="Close card">&times;</button>' +
        '<div class="rr-modal-header" id="rr-modal-header"></div>' +
        '<div class="rr-modal-body" id="rr-modal-body"></div>' +
        '<div class="rr-modal-footer" id="rr-modal-footer"></div>' +
      '</div>';
    document.body.appendChild(wrap);

    wrap.querySelector("#rr-modal-scrim").addEventListener("click", closeModal);
    wrap.querySelector("#rr-modal-close").addEventListener("click", closeModal);
    return wrap;
  }

  function openModal(cardId, isSprint) {
    var d = getData();
    var card = d.cards.find(function (c) { return c.id === cardId; });
    if (!card) return;

    state.modalId = cardId;
    if (typeof isSprint === "boolean") state.sprintMode = isSprint;

    var overlay = ensureModalElement();
    overlay.classList.toggle("rr-recall-active", state.recallMode);

    var pool = state.filteredIds.length ? state.filteredIds : d.cards.map(function (c) { return c.id; });
    var idx = pool.indexOf(cardId);
    if (idx === -1) {
      pool = d.cards.map(function (c) { return c.id; });
      idx = pool.indexOf(cardId);
    }

    var done = isDone(card.id);
    var bm = isBookmarked(card.id);
    var hasPrev = idx > 0;
    var hasNext = idx >= 0 && idx < pool.length - 1;

    var header = overlay.querySelector("#rr-modal-header");
    var body = overlay.querySelector("#rr-modal-body");
    var footer = overlay.querySelector("#rr-modal-footer");

    header.innerHTML =
      '<div class="rr-modal-top-row">' +
        '<div class="rr-modal-meta">' +
          '<span class="rr-card-num">' + esc(card.unitBadge || ('UNIT ' + card.unitNo)) + ' · #' + esc(card.modNo) + '</span>' +
          '<span class="chip chip--muted">Sheet ' + card.sheetNo + '/' + card.totalSheets + ' · Card ' + (idx + 1) + ' of ' + pool.length + '</span>' +
          (state.sprintMode ? '<span class="chip" style="background:var(--rr-coral-w);color:var(--ivri-coral);border-color:rgba(216,67,21,.25);">⚡ 60-Min Sprint</span>' : '') +
        '</div>' +
        '<div class="rr-modal-tools">' +
          '<button type="button" class="btn btn--xs ' + (state.recallMode ? 'btn--primary' : 'btn--soft') + '" id="rr-modal-recall-btn">' +
            ico(state.recallMode ? "eyeOff" : "eye") + (state.recallMode ? ' Recall Blur: ON' : ' Recall Blur: OFF') +
          '</button>' +
          '<button type="button" class="rr-icon-toggle is-bm' + (bm ? ' is-on' : '') + '" id="rr-modal-bm" title="Bookmark card">' + ico("star") + '</button>' +
          '<button type="button" class="btn btn--xs ' + (done ? 'btn--primary' : 'btn--soft') + '" id="rr-modal-done">' +
            ico("check") + (done ? ' Revised' : ' Mark Revised') +
          '</button>' +
        '</div>' +
      '</div>' +
      '<h2 class="rr-modal-title">' + esc(card.title) + '</h2>' +
      '<div class="rr-modal-subbar">' +
        '<span class="rr-modal-sheet-label">' + esc(card.sheetTitle) + (card.sheetSub ? ' · ' + esc(card.sheetSub) : '') + '</span>' +
        '<div class="rr-content-pills">' + renderContentPills(card) + '</div>' +
      '</div>';

    body.innerHTML = '<div class="rr-rich">' + card.html + '</div>';
    body.scrollTop = 0;
    enhanceRichBody(body);

    var topicHref = (card.relatedTopic && (card.relatedTopic.indexOf("-t") !== -1))
      ? "#/topic/" + esc(card.relatedTopic)
      : (card.unitId === "practical" ? "#/practical" : "#/unit/" + esc(card.unitId));
    var quizHref = card.unitId === "practical" ? "#/practical" : "#/quiz/unit/" + esc(card.unitId);
    var quizLabel = card.unitId === "practical" ? "Practical Labs" : "Unit Quiz";

    footer.innerHTML =
      '<div class="rr-modal-nav">' +
        '<button type="button" class="btn btn--sm btn--ghost" id="rr-modal-prev"' + (hasPrev ? '' : ' disabled') + '>← Previous</button>' +
        '<button type="button" class="btn btn--sm btn--ghost" id="rr-modal-next"' + (hasNext ? '' : ' disabled') + '>Next →</button>' +
      '</div>' +
      '<div class="rr-modal-acts">' +
        '<a class="btn btn--sm btn--soft" href="' + topicHref + '" id="rr-modal-topic-link">' + ico("book") + ' Full Lesson</a>' +
        '<a class="btn btn--sm btn--soft" href="' + quizHref + '" id="rr-modal-quiz-link">' + ico("quiz") + ' ' + quizLabel + '</a>' +
        '<button type="button" class="btn btn--sm btn--ghost" id="rr-modal-print">' + ico("download") + ' Print</button>' +
        '<button type="button" class="btn btn--sm btn--primary" id="rr-modal-close-btn">Done</button>' +
      '</div>';

    var modalRecallBtn = header.querySelector("#rr-modal-recall-btn");
    modalRecallBtn.addEventListener("click", function () {
      state.recallMode = !state.recallMode;
      overlay.classList.toggle("rr-recall-active", state.recallMode);
      modalRecallBtn.classList.toggle("btn--primary", state.recallMode);
      modalRecallBtn.classList.toggle("btn--soft", !state.recallMode);
      modalRecallBtn.innerHTML = ico(state.recallMode ? "eyeOff" : "eye") + (state.recallMode ? " Recall Blur: ON" : " Recall Blur: OFF");
      syncToolbarRecallBtn();
      refreshGridOnly();
    });

    var modalBmBtn = header.querySelector("#rr-modal-bm");
    modalBmBtn.addEventListener("click", function () {
      var on = store.toggleRevBookmark(card.id);
      if (window.app && app.toast) app.toast(on ? "Card bookmarked ★" : "Bookmark removed");
      modalBmBtn.classList.toggle("is-on", on);
      modalBmBtn.title = on ? "Remove bookmark" : "Bookmark card";
      refreshGridOnly();
    });

    var modalDoneBtn = header.querySelector("#rr-modal-done");
    modalDoneBtn.addEventListener("click", function () {
      var on = store.toggleRevDone(card.id);
      checkUnitCelebration(card.unitId, on);
      modalDoneBtn.classList.toggle("btn--primary", on);
      modalDoneBtn.classList.toggle("btn--soft", !on);
      modalDoneBtn.innerHTML = ico("check") + (on ? " Revised" : " Mark Revised");
      refreshHeaderAndGrid();
    });

    if (hasPrev) {
      footer.querySelector("#rr-modal-prev").addEventListener("click", function () {
        openModal(pool[idx - 1], state.sprintMode);
      });
    }
    if (hasNext) {
      footer.querySelector("#rr-modal-next").addEventListener("click", function () {
        openModal(pool[idx + 1], state.sprintMode);
      });
    }
    footer.querySelector("#rr-modal-topic-link").addEventListener("click", closeModal);
    footer.querySelector("#rr-modal-quiz-link").addEventListener("click", closeModal);
    footer.querySelector("#rr-modal-print").addEventListener("click", function () { window.print(); });
    footer.querySelector("#rr-modal-close-btn").addEventListener("click", closeModal);

    overlay.style.display = "flex";
    void overlay.offsetHeight;
    overlay.classList.add("open");
    document.body.classList.add("rr-modal-open");
    document.body.style.overflow = "hidden";
  }

  function closeModal(immediate) {
    var overlay = document.getElementById("rr-modal-overlay");
    if (!overlay) return;
    state.modalId = null;
    state.sprintMode = false;
    overlay.classList.remove("open");
    document.body.classList.remove("rr-modal-open");
    if (location.hash && /^#\/revision\/[^/]+-r\d+/.test(location.hash) && window.history && history.replaceState) {
      history.replaceState(null, "", "#/revision");
    }
    if (immediate === true) {
      overlay.style.display = "none";
      document.body.style.overflow = "";
      return;
    }
    setTimeout(function () {
      if (!state.modalId) {
        overlay.style.display = "none";
        document.body.style.overflow = "";
      }
    }, 220);
  }

  function checkUnitCelebration(unitId, justMarked) {
    if (!justMarked || !window.app) return;
    var cards = getData().cards.filter(function (c) { return c.unitId === unitId; });
    var allUnitDone = cards.length && cards.every(function (c) { return isDone(c.id); });
    var stats = buildProgressStats();
    if (stats.done === stats.total && stats.total > 0) {
      app.toast("All " + stats.total + " Rapid Revision Cards Mastered! 🏆");
      if (app.burstConfetti) app.burstConfetti();
    } else if (allUnitDone) {
      app.toast("Unit Rapid Revision Complete! 🎉");
      if (app.burstConfetti) app.burstConfetti();
    } else {
      app.toast("Marked as revised ✓");
    }
  }

  function syncToolbarRecallBtn() {
    var btn = document.getElementById("rr-recall-toggle");
    if (!btn) return;
    btn.classList.toggle("is-active", state.recallMode);
    btn.innerHTML = ico(state.recallMode ? "eyeOff" : "eye") + (state.recallMode ? " Active Recall: ON" : " Active Recall Blur");
  }

  function refreshHeaderAndGrid() {
    var progWrap = document.getElementById("rr-progress-box");
    if (progWrap) {
      var st = buildProgressStats();
      progWrap.innerHTML = renderProgressBoxInner(st);
      bindMiniPills(progWrap);
    }
    refreshGridOnly();
  }

  function refreshGridOnly() {
    var host = document.getElementById("rr-cards-host");
    var meta = document.getElementById("rr-results-meta");
    if (!host) return;
    var filtered = getFilteredCards();
    state.filteredIds = filtered.map(function (c) { return c.id; });
    if (meta) meta.textContent = filtered.length + " of " + getData().cards.length + " cards";

    host.innerHTML = state.viewMode === "sheets"
      ? renderSheetsStack(filtered)
      : renderCardGrid(filtered);

    if (state.viewMode === "sheets") {
      host.querySelectorAll(".rr-rich").forEach(enhanceRichBody);
    }
    bindCardInteractions(host);
  }

  function bindCardInteractions(host) {
    if (!host) return;

    var resetBtn = host.querySelector("#rr-reset-filters");
    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        state.unit = "all";
        state.sheet = "all";
        state.tag = "all";
        state.query = "";
        render(document.getElementById("view"), {});
      });
    }

    host.querySelectorAll("[data-bm]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        var id = btn.getAttribute("data-bm");
        var on = store.toggleRevBookmark(id);
        if (window.app && app.toast) app.toast(on ? "Card bookmarked ★" : "Bookmark removed");
        refreshGridOnly();
      });
    });

    host.querySelectorAll("[data-done]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        var id = btn.getAttribute("data-done");
        var card = getData().cards.find(function (c) { return c.id === id; });
        var on = store.toggleRevDone(id);
        if (card) checkUnitCelebration(card.unitId, on);
        refreshHeaderAndGrid();
      });
    });

    host.querySelectorAll("[data-open-modal]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        openModal(btn.getAttribute("data-open-modal"), false);
      });
    });

    host.querySelectorAll(".rr-card").forEach(function (cardEl) {
      cardEl.addEventListener("click", function () {
        openModal(cardEl.getAttribute("data-id"), false);
      });
    });
  }

  function bindMiniPills(scope) {
    scope.querySelectorAll("[data-jump-unit]").forEach(function (el) {
      el.addEventListener("click", function () {
        var u = el.getAttribute("data-jump-unit");
        state.unit = u;
        state.sheet = "all";
        render(document.getElementById("view"), {});
      });
    });
  }

  function renderProgressBoxInner(st) {
    return '<div class="rr-prog-head">' +
        '<span class="rr-prog-label">Revision Mastery</span>' +
        '<span class="rr-prog-val">' + st.done + ' / ' + st.total + ' (' + st.pct + '%)</span>' +
      '</div>' +
      '<div class="rr-prog-track"><div class="rr-prog-fill" style="width:' + st.pct + '%"></div></div>' +
      '<div class="rr-unit-mini-pills">' +
        st.byUnit.map(function (u) {
          return '<button type="button" class="rr-mini-pill" data-jump-unit="' + esc(u.unitId) + '" title="Filter ' + esc(u.label) + '">' +
            '<b>' + u.done + '/' + u.total + '</b>' + esc(u.label) +
          '</button>';
        }).join("") +
      '</div>';
  }

  function onGlobalKey(e) {
    var overlay = document.getElementById("rr-modal-overlay");
    if (!overlay || !overlay.classList.contains("open")) return;
    if (e.key === "Escape") {
      e.preventDefault();
      closeModal();
    } else if (e.key === "ArrowLeft") {
      var p = document.getElementById("rr-modal-prev");
      if (p && !p.disabled) p.click();
    } else if (e.key === "ArrowRight") {
      var n = document.getElementById("rr-modal-next");
      if (n && !n.disabled) n.click();
    } else if (e.key === " " && document.activeElement.tagName !== "INPUT" && document.activeElement.tagName !== "BUTTON") {
      e.preventDefault();
      var d = document.getElementById("rr-modal-done");
      if (d) d.click();
    }
  }

  var keyBound = false;

  function render(container, params) {
    if (!container) return;
    var d = getData();
    var stats = buildProgressStats();

    if (params && "a" in params) {
      if (!params.a) {
        state.unit = "all";
        state.sheet = "all";
      } else if (params.a.indexOf("unit-") === 0 || params.a === "practical") {
        state.unit = params.a;
        state.sheet = "all";
      } else if (params.a.indexOf("-r") !== -1) {
        var linkedCard = d.cards.find(function (c) { return c.id === params.a; });
        if (linkedCard && state.unit !== "all" && state.unit !== linkedCard.unitId) {
          state.unit = "all";
          state.sheet = "all";
        }
      }
    }

    var unitObj = state.unit !== "all" ? d.units.find(function (u) { return u.unitId === state.unit; }) : null;
    var sheetPillsHtml = "";
    if (unitObj && unitObj.sheets && unitObj.sheets.length) {
      sheetPillsHtml = '<div class="rr-sheet-pills">' +
        '<button type="button" class="rr-sheet-pill' + (state.sheet === "all" ? " is-active" : "") + '" data-sheet="all">All ' + unitObj.sheets.length + ' Sheets</button>' +
        unitObj.sheets.map(function (s) {
          return '<button type="button" class="rr-sheet-pill' + (String(state.sheet) === String(s.sheetNo) ? " is-active" : "") + '" data-sheet="' + s.sheetNo + '">' +
            'Part ' + s.sheetNo + ': ' + esc(s.title.split("·")[0].trim()) +
          '</button>';
        }).join("") +
      '</div>';
    }

    var filtered = getFilteredCards();
    state.filteredIds = filtered.map(function (c) { return c.id; });

    var uCounts = {};
    d.units.forEach(function (u) {
      uCounts[u.unitId] = d.cards.filter(function (c) { return c.unitId === u.unitId; }).length;
    });

    container.innerHTML =
      '<div class="rr-scope">' +
        '<section class="rr-hero">' +
          '<div class="rr-hero-top">' +
            '<div class="rr-hero-copy">' +
              '<span class="rr-hero-eyebrow">' + ico("sparkle") + ' 60-Minute High-Yield Sheets · Theory + Practical</span>' +
              '<h1 class="rr-hero-title">Rapid Revision Cards</h1>' +
              '<p class="rr-hero-desc">Every high-yield pathway, stoichiometry table, examiner favourite, trap, mnemonic, and practical lab method across all 19 sheets — with <b>✓ Error Fixed</b> and <b>★ Newly Added</b> callouts highlighted clearly.</p>' +
            '</div>' +
            '<div class="rr-progress-box" id="rr-progress-box">' +
              renderProgressBoxInner(stats) +
            '</div>' +
          '</div>' +
          '<div class="rr-hero-actions">' +
            '<div class="rr-hero-cta-group">' +
              '<button type="button" class="rr-sprint-btn" id="rr-sprint-btn">' + ico("flame") + ' Start 60-Min Sprint</button>' +
              '<button type="button" class="rr-recall-toggle' + (state.recallMode ? ' is-active' : '') + '" id="rr-recall-toggle">' +
                ico(state.recallMode ? "eyeOff" : "eye") + (state.recallMode ? ' Active Recall: ON' : ' Active Recall Blur') +
              '</button>' +
            '</div>' +
            '<div class="rr-pdf-group">' +
              '<span class="rr-pdf-label">PDF Sheets:</span>' +
              d.units.map(function (u) {
                var lbl = u.unitId === "practical" ? "Practical PDF" : ("Unit " + u.unitNo + " PDF");
                return '<a class="rr-pdf-link" href="' + esc(u.pdfUrl) + '" target="_blank" rel="noopener">' + ico("download") + ' ' + lbl + '</a>';
              }).join("") +
            '</div>' +
          '</div>' +
        '</section>' +

        '<div class="rr-toolbar">' +
          '<div class="rr-toolbar-row">' +
            '<div class="rr-unit-tabs">' +
              '<button type="button" class="rr-unit-tab' + (state.unit === "all" ? " is-active" : "") + '" data-unit="all">All Units <span class="rr-tab-cnt">' + d.cards.length + '</span></button>' +
              '<button type="button" class="rr-unit-tab' + (state.unit === "unit-1" ? " is-active" : "") + '" data-unit="unit-1">Unit 1 · General <span class="rr-tab-cnt">' + (uCounts["unit-1"] || 0) + '</span></button>' +
              '<button type="button" class="rr-unit-tab' + (state.unit === "unit-2" ? " is-active" : "") + '" data-unit="unit-2">Unit 2 · Metabolism <span class="rr-tab-cnt">' + (uCounts["unit-2"] || 0) + '</span></button>' +
              '<button type="button" class="rr-unit-tab' + (state.unit === "unit-3" ? " is-active" : "") + '" data-unit="unit-3">Unit 3 · Analytical <span class="rr-tab-cnt">' + (uCounts["unit-3"] || 0) + '</span></button>' +
              '<button type="button" class="rr-unit-tab' + (state.unit === "practical" ? " is-active" : "") + '" data-unit="practical">Practical Labs <span class="rr-tab-cnt">' + (uCounts["practical"] || 0) + '</span></button>' +
            '</div>' +
            '<div class="rr-search-group">' +
              '<div class="rr-search-wrap">' +
                '<span class="rr-search-ico">' + ico("search") + '</span>' +
                '<input type="text" id="rr-search-input" class="rr-search-input" value="' + esc(state.query) + '" placeholder="Search pathways, traps, enzymes..." autocomplete="off">' +
                '<button type="button" id="rr-search-clear" class="rr-search-clear" style="display:' + (state.query ? 'flex' : 'none') + '" title="Clear">' + ico("close") + '</button>' +
              '</div>' +
              '<div class="rr-view-switch" role="group" aria-label="View mode">' +
                '<button type="button" class="rr-view-btn' + (state.viewMode === "cards" ? " is-active" : "") + '" data-view="cards">Cards</button>' +
                '<button type="button" class="rr-view-btn' + (state.viewMode === "sheets" ? " is-active" : "") + '" data-view="sheets">Full Sheet</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
          sheetPillsHtml +
          '<div class="rr-tag-filters">' +
            tagChipHtml("all", "All Cards") +
            tagChipHtml("fix", "✓ Fixed Errors") +
            tagChipHtml("new", "★ Newly Added") +
            tagChipHtml("hook", "🔥 Exam Hooks") +
            tagChipHtml("trap", "⚠️ Examiner Traps") +
            tagChipHtml("mnem", "🧠 Mnemonics") +
            tagChipHtml("table", "📊 Tables & Values") +
            tagChipHtml("diagram", "🧬 Diagrams") +
            tagChipHtml("qa", "⚡ Recall Q&A") +
            tagChipHtml("unrevised", "○ Unrevised") +
            tagChipHtml("bookmarked", "★ Starred") +
            '<span class="rr-results-meta" id="rr-results-meta">' + filtered.length + ' of ' + d.cards.length + ' cards</span>' +
          '</div>' +
        '</div>' +

        '<div id="rr-cards-host">' +
          (state.viewMode === "sheets" ? renderSheetsStack(filtered) : renderCardGrid(filtered)) +
        '</div>' +
      '</div>';

    var host = document.getElementById("rr-cards-host");
    if (state.viewMode === "sheets" && host) {
      host.querySelectorAll(".rr-rich").forEach(enhanceRichBody);
    }
    bindCardInteractions(host);
    bindMiniPills(document.getElementById("rr-progress-box"));

    // Event bindings
    container.querySelectorAll(".rr-unit-tab").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.unit = btn.getAttribute("data-unit") || "all";
        state.sheet = "all";
        render(container, {});
      });
    });

    container.querySelectorAll(".rr-sheet-pill").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.sheet = btn.getAttribute("data-sheet") || "all";
        render(container, {});
      });
    });

    container.querySelectorAll(".rr-tag-chip").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.tag = btn.getAttribute("data-tag") || "all";
        container.querySelectorAll(".rr-tag-chip").forEach(function (b) {
          b.classList.toggle("is-active", b === btn);
        });
        refreshGridOnly();
      });
    });

    container.querySelectorAll(".rr-view-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.viewMode = btn.getAttribute("data-view") || "cards";
        container.querySelectorAll(".rr-view-btn").forEach(function (b) {
          b.classList.toggle("is-active", b === btn);
        });
        refreshGridOnly();
      });
    });

    var searchInput = document.getElementById("rr-search-input");
    var searchClear = document.getElementById("rr-search-clear");
    if (searchInput) {
      searchInput.addEventListener("input", function (e) {
        state.query = e.target.value || "";
        if (searchClear) searchClear.style.display = state.query ? "flex" : "none";
        refreshGridOnly();
      });
    }
    if (searchClear) {
      searchClear.addEventListener("click", function () {
        state.query = "";
        if (searchInput) searchInput.value = "";
        searchClear.style.display = "none";
        refreshGridOnly();
      });
    }

    var recallBtn = document.getElementById("rr-recall-toggle");
    if (recallBtn) {
      recallBtn.addEventListener("click", function () {
        state.recallMode = !state.recallMode;
        syncToolbarRecallBtn();
        refreshGridOnly();
        if (window.app && app.toast) {
          app.toast(state.recallMode ? "Active Recall Blur ON — tap blurred terms to reveal" : "Active Recall Blur OFF");
        }
      });
    }

    var sprintBtn = document.getElementById("rr-sprint-btn");
    if (sprintBtn) {
      sprintBtn.addEventListener("click", function () {
        var currentFiltered = getFilteredCards();
        var pool = currentFiltered.length ? currentFiltered : d.cards;
        var unrevised = pool.filter(function (c) { return !isDone(c.id); });
        var target = (unrevised.length ? unrevised : pool)[0];
        if (target) {
          if (!state.recallMode) {
            state.recallMode = true;
            syncToolbarRecallBtn();
            refreshGridOnly();
          }
          openModal(target.id, true);
        }
      });
    }

    if (!keyBound) {
      document.addEventListener("keydown", onGlobalKey);
      keyBound = true;
    }

    // Deep link to specific card #/revision/u1-r04
    if (params && params.a && params.a.indexOf("-r") !== -1) {
      setTimeout(function () { openModal(params.a, false); }, 90);
    }
  }

  function tagChipHtml(tag, label) {
    return '<button type="button" class="rr-tag-chip' + (state.tag === tag ? ' is-active' : '') + '" data-tag="' + tag + '">' + label + '</button>';
  }

  function unmount() {
    closeModal(true);
  }

  return {
    render: render,
    openCard: openModal,
    closeModal: closeModal,
    unmount: unmount
  };
})();
