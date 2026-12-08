(function () {
  "use strict";
  var CFG = window.SITE_CONFIG || {};
  var DATA = null;
  var stockMode = "total";
  var last = null; // last computed result, used by the help form

  var $ = function (id) { return document.getElementById(id); };
  var fmt = function (n) { return "$" + Math.round(n).toLocaleString("en-US"); };
  var fmtK = function (n) {
    n = Math.round(n);
    if (Math.abs(n) >= 1e6) return "$" + (n / 1e6).toFixed(2).replace(/\.?0+$/, "") + "M";
    if (Math.abs(n) >= 1000) return "$" + Math.round(n / 1000) + "k";
    return "$" + n;
  };
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };

  // "185k", "185,000", "$185000", "1.2m", "185" (treated as thousands) -> number
  function parseMoney(raw) {
    if (raw == null) return null;
    var s = String(raw).trim().toLowerCase().replace(/[$,\s]/g, "");
    if (!s) return null;
    var mult = 1;
    if (/k$/.test(s)) { mult = 1e3; s = s.slice(0, -1); }
    else if (/m$/.test(s)) { mult = 1e6; s = s.slice(0, -1); }
    var n = parseFloat(s);
    if (!isFinite(n) || n < 0) return NaN;
    n = n * mult;
    if (mult === 1 && n > 0 && n < 2000) n = n * 1000; // "185" means 185k
    return Math.round(n);
  }

  function applyConfig() {
    var name = CFG.SITE_NAME || "Offer Room Check";
    document.querySelectorAll("[data-site-name]").forEach(function (el) { el.textContent = name; });
    document.title = name + ": is there more money in your tech offer?";
    document.querySelectorAll("[data-fee-pct]").forEach(function (el) { el.textContent = CFG.FEE_PERCENT || 10; });
    document.querySelectorAll("[data-fee-cap]").forEach(function (el) { el.textContent = (CFG.FEE_CAP || 1500).toLocaleString("en-US"); });
    document.querySelectorAll("[data-reply-time]").forEach(function (el) { el.textContent = CFG.REPLY_TIME || "by email"; });
    // Optional privacy-friendly analytics
    if (CFG.GOATCOUNTER_URL) {
      var g = document.createElement("script");
      g.async = true; g.src = "https://gc.zgo.at/count.js"; g.setAttribute("data-goatcounter", CFG.GOATCOUNTER_URL);
      document.body.appendChild(g);
    }
    if (CFG.CLOUDFLARE_BEACON_TOKEN) {
      var c = document.createElement("script");
      c.defer = true; c.src = "https://static.cloudflareinsights.com/beacon.min.js";
      c.setAttribute("data-cf-beacon", JSON.stringify({ token: CFG.CLOUDFLARE_BEACON_TOKEN }));
      document.body.appendChild(c);
    }
  }
  function track(name) {
    try { if (window.goatcounter && window.goatcounter.count) window.goatcounter.count({ path: name, title: name, event: true }); } catch (e) {}
  }

  function company(id) { return DATA.companies.filter(function (c) { return c.id === id; })[0]; }

  function sortedCompanies() {
    return DATA.companies.slice().sort(function (a, b) {
      return a.name.localeCompare(b.name, "en", { sensitivity: "base" });
    });
  }
  function fillCompanies() {
    var sel = $("company");
    sel.innerHTML = '<option value=""></option>' + sortedCompanies().map(function (c) {
      return '<option value="' + c.id + '">' + esc(c.name) + "</option>";
    }).join("");
    setupCombo();
    fillLevels();
  }
  function highlightMatch(name, q) {
    if (!q) return esc(name);
    var i = name.toLowerCase().indexOf(q.toLowerCase());
    if (i < 0) return esc(name);
    return esc(name.slice(0, i)) + "<mark>" + esc(name.slice(i, i + q.length)) + "</mark>" + esc(name.slice(i + q.length));
  }
  function setCompany(id, opts) {
    opts = opts || {};
    var c = company(id);
    var inp = $("company-input");
    $("company").value = c ? c.id : "";
    if (inp && !opts.keepText) inp.value = c ? c.name : (opts.text || "");
    fillLevels();
    if (!opts.silent) schedule();
  }
  var combo = { open: false, active: -1, shown: [] };
  function setupCombo() {
    var inp = $("company-input"), list = $("company-list"), tog = $("company-toggle"), wrap = $("company-combo");
    if (!inp || inp.dataset.ready) return;
    inp.dataset.ready = "1";
    function close(restore) {
      if (!combo.open) { if (restore) restoreLabel(); return; }
      combo.open = false;
      wrap.classList.remove("open");
      list.hidden = true;
      inp.setAttribute("aria-expanded", "false");
      inp.removeAttribute("aria-activedescendant");
      if (restore) restoreLabel();
    }
    function restoreLabel() {
      var c = company($("company").value);
      inp.value = c ? c.name : "";
    }
    function listCap() {
      var row = 48, pad = 14, maxRows = window.innerWidth < 768 ? 8 : 10;
      return { row: row, pad: pad, cap: row * maxRows + pad };
    }
    function fitList() {
      // In-flow list: it pushes the Level / location row down instead of covering it.
      // No page scroll here. Only shrink when a virtual keyboard would cover the list.
      list.style.top = "";
      list.style.bottom = "";
      var cap = listCap();
      var vv = window.visualViewport;
      var r = inp.getBoundingClientRect();
      var bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
      var below = bottom - r.bottom - 12;
      var keyboardish = vv && vv.height < window.innerHeight - 80;
      if (keyboardish && below >= cap.row * 3 + cap.pad) {
        list.style.maxHeight = Math.min(cap.cap, below) + "px";
      } else {
        list.style.maxHeight = cap.cap + "px";
      }
    }
    function renderList() {
      var q = inp.value.trim();
      var all = sortedCompanies();
      var sel = $("company").value;
      var rows = q ? all.filter(function (c) { return c.name.toLowerCase().indexOf(q.toLowerCase()) >= 0; }) : all;
      combo.shown = rows;
      if (!rows.length) {
        list.innerHTML = '<li class="combo-empty" role="presentation">No companies match "' + esc(q) + '".</li>';
        combo.active = -1;
        inp.removeAttribute("aria-activedescendant");
        return;
      }
      if (combo.active < 0 || combo.active >= rows.length) {
        var i = 0;
        rows.forEach(function (c, n) { if (c.id === sel) i = n; });
        combo.active = i;
      }
      list.innerHTML = rows.map(function (c, n) {
        var on = c.id === sel;
        var act = n === combo.active;
        return '<li class="combo-opt' + (act ? " is-active" : "") + '" role="option" id="company-opt-' + esc(c.id) + '" data-id="' + esc(c.id) + '" aria-selected="' + on + '"><span>' + highlightMatch(c.name, q) + "</span></li>";
      }).join("");
      var actEl = $("company-opt-" + rows[combo.active].id);
      if (actEl) {
        inp.setAttribute("aria-activedescendant", actEl.id);
        if (list.scrollHeight > list.clientHeight) {
          var lr = list.getBoundingClientRect(), ar = actEl.getBoundingClientRect();
          if (ar.bottom > lr.bottom) list.scrollTop += ar.bottom - lr.bottom;
          else if (ar.top < lr.top) list.scrollTop -= lr.top - ar.top;
        }
      }
    }
    function open() {
      if (combo.open) { fitList(); renderList(); return; }
      combo.open = true;
      wrap.classList.add("open");
      list.hidden = false;
      inp.setAttribute("aria-expanded", "true");
      combo.active = -1;
      requestAnimationFrame(function () { fitList(); renderList(); });
    }
    function pick(id) {
      setCompany(id);
      close(true);
      if (window.innerWidth < 768) inp.blur();
      else $("level").focus();
    }
    inp.addEventListener("focus", function () { open(); });
    inp.addEventListener("click", function () { open(); });
    inp.addEventListener("input", function () {
      open();
      combo.active = 0;
      renderList();
    });
    inp.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!combo.open) open();
        var n = combo.shown.length;
        if (!n) return;
        combo.active = e.key === "ArrowDown" ? (combo.active + 1) % n : (combo.active - 1 + n) % n;
        renderList();
      } else if (e.key === "Enter") {
        if (combo.open && combo.shown[combo.active]) { e.preventDefault(); pick(combo.shown[combo.active].id); }
      } else if (e.key === "Escape") {
        e.preventDefault();
        close(true);
        inp.blur();
      } else if (e.key === "Home" && combo.open) {
        e.preventDefault(); combo.active = 0; renderList();
      } else if (e.key === "End" && combo.open) {
        e.preventDefault(); combo.active = combo.shown.length - 1; renderList();
      }
    });
    tog.addEventListener("mousedown", function (e) { e.preventDefault(); if (combo.open) close(true); else { inp.focus(); open(); } });
    list.addEventListener("mousedown", function (e) {
      var li = e.target.closest(".combo-opt");
      if (li && li.getAttribute("data-id")) { e.preventDefault(); pick(li.getAttribute("data-id")); }
    });
    document.addEventListener("click", function (e) { if (combo.open && !wrap.contains(e.target)) close(true); });
    function onFit() { if (combo.open) fitList(); }
    window.addEventListener("resize", onFit);
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", onFit);
      window.visualViewport.addEventListener("scroll", onFit);
    }
  }
  function levelKeys(c) { return c.levelOrder || ["mid", "senior"]; }
  function fillLevels() {
    var c = company($("company").value);
    var sel = $("level");
    var prev = sel.value;
    if (!c) { sel.disabled = true; sel.innerHTML = '<option value="">Pick company</option>'; return; }
    sel.disabled = false;
    var order = levelKeys(c);
    sel.innerHTML = order.map(function (k) {
      return '<option value="' + k + '">' + esc(c.levels[k].label) + " (" + esc(c.levels[k].tier || k) + ")</option>";
    }).join("");
    if (order.indexOf(prev) >= 0) sel.value = prev;
    else if (c.defaultLevel) sel.value = c.defaultLevel;
    setBonus(c, sel.value);
    $("stock-echo").textContent = stockEcho();
  }
  function setBonus(c, lv) {
    $("bonus").value = c.bonusPct[lv];
    $("bonus-echo").textContent = c.bonusPct[lv]
      ? "Usual target for " + c.name + " " + c.levels[lv].label + (c.bonusPct.estimate || (c.bonusPct.estimateLevels || []).indexOf(lv) >= 0 ? " (estimate)" : "") + ". Change it if your offer says otherwise."
      : c.name + " usually has no yearly cash bonus, so this is 0. Change it if your offer has one.";
  }
  function stockEcho() {
    var c = company($("company").value);
    var v = parseMoney($("stock").value);
    var parts = [];
    if (v && !isNaN(v)) parts.push("= " + fmt(v) + (stockMode === "total" ? " total" : " per year"));
    if (c && c.id === "netflix") {
      parts.push("Netflix pays almost all cash. Leave this at 0 unless you chose stock options");
    } else if (c && stockMode === "total" && c.vestYear1Pct < 100) {
      parts.push(c.name + " vests " + c.vest + ", so year 1 is " + c.vestYear1Pct + "%" + (v && !isNaN(v) ? " (" + fmt(v * c.vestYear1Pct / 100) + ")" : ""));
    } else if (c && stockMode === "total" && c.vestYear1Pct === 100 && c.id !== "netflix") {
      parts.push(c.name + " grants stock yearly, so this counts fully in year 1");
    }
    return parts.join(". ");
  }
  function echo(inputId, echoId) {
    var v = parseMoney($(inputId).value);
    $(echoId).textContent = v && !isNaN(v) ? "= " + fmt(v) : "";
  }

  function readForm() {
    var c = company($("company").value);
    var lv = $("level").value || "mid";
    var base = parseMoney($("base").value);
    var stockParsed = parseMoney($("stock").value);
    var stockBlank = stockParsed === null;
    var stockRaw = stockParsed || 0;
    var signon = parseMoney($("signon").value) || 0;
    var bonusPct = parseFloat(String($("bonus").value).replace("%", ""));
    var compTotal = parseMoney($("comp-total").value);
    var errs = [];
    if (!c) errs.push("Pick a company.");
    if (!base || isNaN(base)) errs.push("Enter your base salary.");
    else if (base < 50000 || base > 1500000) errs.push("Base salary looks off. Try something like 185k.");
    if (isNaN(stockRaw) || isNaN(signon)) errs.push("Check the stock and sign-on numbers.");
    if (!isFinite(bonusPct) || bonusPct < 0 || bonusPct > 60) bonusPct = c ? c.bonusPct[lv] : 0;
    if (errs.length) return { errors: errs };
    var stockYr = stockMode === "total" ? stockRaw * c.vestYear1Pct / 100 : stockRaw;
    var stockAssumed = false;
    var cellF = c.levels[lv];
    if (stockBlank && c.id !== "netflix" && cellF.available) {
      // Blank stock: assume the typical (median) year-one stock instead of $0, and say so on the page.
      var mf = (cellF.metroFactor && cellF.metroFactor[$("metro").value]) || 1;
      stockYr = Math.round(cellF.stockYr.p50 * mf / 1000) * 1000;
      stockRaw = stockMode === "total" && c.vestYear1Pct < 100 ? Math.round(stockYr / (c.vestYear1Pct / 100) / 1000) * 1000 : stockYr;
      stockAssumed = true;
    }
    return {
      stockAssumed: stockAssumed, stockBlank: stockBlank, signonBlank: parseMoney($("signon").value) === null,
      c: c, lv: lv, metro: $("metro").value, base: base, stockRaw: stockRaw, stockYr: stockYr, signon: signon,
      bonusPct: bonusPct, compCompany: $("comp-company").value.trim(), compTotal: compTotal && !isNaN(compTotal) ? compTotal : null
    };
  }

  // Core math. Bands are Levels.fyi percentiles (US), scaled by a clamped metro factor.
  function compute(f) {
    var cell = f.c.levels[f.lv];
    var bonus = f.base * f.bonusPct / 100;
    var offerY1 = f.base + bonus + f.stockYr + f.signon;
    var res = { f: f, cell: cell, offerY1: offerY1, bonus: bonus };
    var neg = f.c.neg; // high | medium | low | none
    var scale = neg === "none" ? 0 : neg === "low" ? 0.5 : 1;
    var hasComp = f.compTotal && f.compTotal > offerY1;
    res.hasComp = hasComp;
    var so = f.c.signon[f.lv];
    if (!cell.available) {
      res.noData = true;
      res.lowY1 = offerY1; res.highY1 = offerY1;
      if (hasComp && scale > 0) res.highY1 = Math.max(offerY1, offerY1 + (f.compTotal - offerY1) * 0.5 * scale);
      res.comps = [];
      return res;
    }
    var m = (cell.metroFactor && cell.metroFactor[f.metro]) || 1;
    res.metroFactor = m; res.metroUsed = f.metro !== "us" && !!(cell.metroFactor && cell.metroFactor[f.metro]);
    var band = function (b) { return { p25: b.p25 * m, p50: b.p50 * m, p75: b.p75 * m, p90: b.p90 * m }; };
    var B = band(cell.base), S = band(cell.stockYr), T = band(cell.tc);
    function target(cur, b) {
      var lo = Math.max(cur, cur + (Math.max(cur, b.p50) - cur) * scale);
      var hiRef = hasComp ? b.p90 : b.p75;
      var hi = Math.max(cur, cur + (Math.max(cur, hiRef) - cur) * scale);
      return { lo: lo, hi: Math.max(lo, hi) };
    }
    var tb = target(f.base, B);
    var ts = f.c.id === "netflix" ? { lo: f.stockYr, hi: f.stockYr } : target(f.stockYr, S);
    var tsoLo = f.signon, tsoHi = f.signon;
    if (so && scale > 0) {
      tsoLo = Math.max(f.signon, f.signon + (so[0] - f.signon) * scale);
      var soHiRef = hasComp && f.c.signon.stretch ? f.c.signon.stretch : so[1];
      tsoHi = Math.max(f.signon, f.signon + (soHiRef - f.signon) * scale);
    }
    var lowY1 = tb.lo * (1 + f.bonusPct / 100) + ts.lo + tsoLo;
    var highY1 = tb.hi * (1 + f.bonusPct / 100) + ts.hi + tsoHi;
    // Sanity cap: never promise more than the top of the typical band plus the top sign-on.
    var cap = Math.max(offerY1, T.p90 + (so ? (hasComp && f.c.signon.stretch ? f.c.signon.stretch : so[1]) : 0));
    highY1 = Math.min(highY1, cap);
    if (hasComp) highY1 = Math.max(highY1, Math.min(f.compTotal, cap));
    lowY1 = Math.min(lowY1, highY1);
    // Realism caps from observed negotiation deltas (Blind/Reddit posts with before and after numbers,
    // see data-plan.md): usually +5% to +20% of first-year pay, up to ~+30% with a competing offer.
    var rawLo = Math.max(0, lowY1 - offerY1), rawHi = Math.max(0, highY1 - offerY1);
    var capLo = offerY1 * DATA.caps.low * scale, capHi = offerY1 * (hasComp ? DATA.caps.highCompeting : DATA.caps.high) * scale;
    var gLo = Math.min(rawLo, capLo), gHi = Math.min(rawHi, capHi);
    if (hasComp) gHi = Math.max(gHi, Math.min(f.compTotal - offerY1, capHi));
    gLo = Math.min(gLo, gHi);
    res.capped = rawHi > gHi + 500;
    res.lowY1 = offerY1 + gLo; res.highY1 = offerY1 + gHi;
    // Scale each part's room so the parts add up to the headline.
    var kLo = rawLo > 0 ? gLo / rawLo : 0, kHi = rawHi > 0 ? Math.min(1, gHi / rawHi) : 0;
    var sc = function (cur, t) { return { lo: cur + (t.lo - cur) * kLo, hi: cur + (t.hi - cur) * kHi }; };
    tb = sc(f.base, tb); ts = sc(f.stockYr, ts);
    var tso = sc(f.signon, { lo: tsoLo, hi: tsoHi }); tsoLo = tso.lo; tsoHi = tso.hi;
    var belowParts = [f.base < B.p25 * 0.98, !f.stockAssumed && f.c.id !== "netflix" && f.stockYr < S.p25 * 0.98].filter(Boolean).length;
    res.wellBelow = offerY1 < T.p25 * 0.85 && belowParts >= 1;
    res.B = B; res.S = S; res.T = T;
    res.comps = [
      { key: "base", name: "Base salary", cur: f.base, band: B, tgt: tb },
      f.c.id === "netflix" ? null : { key: "stock", name: "Stock, year 1", cur: f.stockYr, band: S, tgt: ts },
      { key: "signon", name: "Sign-on bonus", cur: f.signon, so: so, tgt: { lo: tsoLo, hi: tsoHi } }
    ].filter(Boolean);
    return res;
  }

  function position(cur, b) {
    if (cur < b.p25 * 0.98) return { cls: "below", txt: "Below typical" };
    if (cur < b.p75) return { cls: "typical", txt: "Typical" };
    return { cls: "strong", txt: "Upper end" };
  }
  function signonTag(x) {
    var so = x.so;
    if (!so) return { cls: "na", txt: "Varies" };
    if (so[1] === 0) return { cls: "na", txt: "Usually none" };
    if (x.cur >= so[1]) return { cls: "strong", txt: "Upper end" };
    if (x.cur >= so[0] && x.cur > 0) return { cls: "typical", txt: "Typical" };
    return { cls: "below", txt: "Room to ask" };
  }

  // "+$13k to +$20k". A missing low end shows as $0 so ranges always have two ends.
  function rng(lo, hi, pre) {
    pre = pre || "";
    lo = lo < 1000 ? 0 : lo;
    if (hi - lo < 1000) return pre + fmtK(hi);
    return pre + fmtK(lo) + " to " + pre + fmtK(hi);
  }

  // One range bar: typical band, one solid green gap from the "you" dot to the "could be" pin.
  var ARROW = '<svg class="arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
  // One reusable ask: a big button (action + outcome), a risk-reversal line, and the deadline reason.
  function ctaBlock(state, mid, where) {
    var label = state === "gap" ? "Get help closing my ~" + fmtK(mid) + " gap" : state === "strong" ? "Get help asking for more" : "Get help with my offer";
    var pct = CFG.FEE_PERCENT || 10, cap = (CFG.FEE_CAP || 1500).toLocaleString("en-US");
    var h = '<div class="cta-block cta-' + where + '">';
    h += '<a class="btn btn-primary btn-block btn-cta ' + (where === "hero" ? "hero-cta" : "repeat-cta") + '" href="#cta" role="button"><span>' + label + "</span>" + ARROW + "</a>";
    h += '<ul class="cta-notes hero-why"><li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg><span><b>Pay only if your offer improves:</b> ' + pct + "% of the first-year increase, never more than $" + cap + ". $0 if it doesn't improve.</span></li>";
    h += '<li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg><span>Most offers come with a deadline. Ask before you reply to the recruiter.</span></li></ul></div>';
    return h;
  }

  function barHTML(key, cur, band, tgt) {
    var hasGap = tgt.hi - cur >= 1000;
    var vals = [cur, band.p25, band.p75, tgt.hi];
    var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals);
    var pad = (mx - mn) * 0.12 || mx * 0.05 || 1000;
    mn = Math.max(0, mn - pad); mx = mx + pad;
    var p = function (v) { return Math.max(0, Math.min(100, (v - mn) / (mx - mn) * 100)); };
    var f = function (n) { return n.toFixed(2) + "%"; };
    var label = "Your " + key + " is " + fmtK(cur) + ", typical is " + fmtK(band.p25) + " to " + fmtK(band.p75) + (hasGap ? ", and you could reach about " + fmtK(tgt.lo) + " to " + fmtK(tgt.hi) : "");
    var h = '<div class="track" role="img" aria-label="' + esc(label) + '">';
    h += '<span class="typ" data-anim="' + key + '-typ" style="left:' + f(p(band.p25)) + ";width:" + f(p(band.p75) - p(band.p25)) + '"></span>';
    if (hasGap) {
      h += '<span class="seg-gap" data-anim="' + key + '-gap" data-grow="1" style="left:' + f(p(cur)) + ";width:" + f(p(tgt.hi) - p(cur)) + '"></span>';
      h += '<span class="pin" data-anim="' + key + '-pin" style="left:' + f(p(tgt.hi)) + '"></span>';
    }
    h += '<span class="dot" data-anim="' + key + '-dot" style="left:' + f(p(cur)) + '"></span></div>';
    return h;
  }

  function valsHTML(cur, tgt) {
    var hasGap = tgt.hi - cur >= 1000;
    var could = hasGap ? rng(Math.max(cur, tgt.lo), tgt.hi) : fmtK(cur);
    var h = '<div class="vals"><div><span class="k"><i class="d"></i>You</span><b>' + fmtK(cur) + '</b></div>';
    h += '<div class="r"><span class="k"><i class="p"></i>Could be</span><b>' + could + "</b></div></div>";
    h += '<div class="foot">' + (hasGap ? '<span class="chip">Gap ' + rng(tgt.lo - cur, tgt.hi - cur, "+") + "</span>" : '<span class="chip none">No gap: at or above typical</span>');
    return h;
  }

  // Rough 4-year gap: base and bonus every year, stock as it vests, sign-on once.
  function fourYear(r) {
    var f = r.f, c = f.c, lo = 0, hi = 0;
    r.comps.forEach(function (x) {
      var dl = Math.max(0, x.tgt.lo - x.cur), dh = Math.max(0, x.tgt.hi - x.cur), k = 1;
      if (x.key === "base") k = 4 * (1 + f.bonusPct / 100);
      else if (x.key === "stock") k = c.vestYear1Pct < 100 ? Math.min(4, 100 / c.vestYear1Pct) : 4;
      lo += dl * k; hi += dh * k;
    });
    return { lo: lo, hi: hi };
  }

  var prevPos = {}, prevNum = null;
  var reduceMotion = function () { return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches; };
  function morph(root) {
    var els = root.querySelectorAll("[data-anim]"), next = {}, run = [];
    els.forEach(function (el) {
      var k = el.getAttribute("data-anim"), to = { l: el.style.left, w: el.style.width };
      next[k] = to;
      if (reduceMotion()) return;
      var old = prevPos[k];
      if (old) { el.style.left = old.l; el.style.width = old.w; run.push([el, to]); }
      else if (el.hasAttribute("data-grow")) { el.style.width = "0%"; run.push([el, to]); }
    });
    void root.offsetWidth;
    run.forEach(function (a) { a[0].style.left = a[1].l; if (a[1].w) a[0].style.width = a[1].w; });
    prevPos = next;
  }
  function tween(el, from, to) {
    var fmtN = function (v) { return "~" + fmtK(v); };
    if (reduceMotion() || from == null || from === to) { el.textContent = fmtN(to); return; }
    var t0 = null;
    (function step(ts) {
      if (!el.isConnected) return;
      if (t0 === null) t0 = ts;
      var k = Math.min(1, (ts - t0) / 320), e = 1 - Math.pow(1 - k, 3);
      el.textContent = fmtN(Math.round((from + (to - from) * e) / 1000) * 1000);
      if (k < 1) requestAnimationFrame(step);
    })(performance.now());
  }

  var WARN_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>';

  function render(r) {
    var f = r.f, c = f.c, cell = r.cell;
    var gainLo = r.lowY1 - r.offerY1, gainHi = r.highY1 - r.offerY1;
    var conf = cell.confidence || "low";
    var confTxt = { high: "High confidence", medium: "Medium confidence", low: "Low confidence" }[conf];
    var four = r.comps.length ? fourYear(r) : { lo: 0, hi: 0 };
    var mid = Math.max(1000, Math.round(((gainLo + gainHi) / 2) / 1000) * 1000);
    var state = c.neg === "none" ? "fixed" : gainHi < 1000 ? "strong" : "gap";
    var html = '<div class="card gap-hero ' + state + '" id="gap-hero">';
    html += '<div class="step">Your gap</div>';
    if (state === "fixed") {
      html += "<h2>" + esc(c.name) + " pays by level</h2>";
      html += '<p class="gap-word">The gap is mostly <span>the level</span></p>';
      html += '<p class="gap-sub">' + esc(c.tip) + "</p>";
    } else if (state === "strong") {
      html += "<h2>Your offer looks strong</h2>";
      html += '<p class="gap-word">Little left <span>to gain</span></p>';
      html += '<p class="gap-sub">Every part is at or above the typical range. A sign-on is still usually worth one polite ask.</p>';
    } else {
      html += "<h2>You may be leaving about</h2>";
      html += '<p class="gap-num" id="gap-num">~' + fmtK(mid) + "</p>";
      html += '<p class="gap-sub"><b>on the table in year one.</b> Realistic range: ' + rng(gainLo, gainHi) + (r.hasComp ? ", using your other offer" : "") + ". An estimate, not a promise.</p>";
    }
    html += ctaBlock(state, mid, "hero");
    html += '<div class="trio3"><div class="stat"><div class="k">Your first year</div><div class="v">' + fmtK(r.offerY1) + '</div></div>';
    if (state !== "fixed") html += '<div class="stat good"><div class="k">Could be</div><div class="v">' + (gainHi < 1000 ? fmtK(r.offerY1) : rng(r.lowY1, r.highY1)) + "</div></div>";
    if (state === "gap") html += '<div class="stat good wide"><div class="k">Over 4 years</div><div class="v">' + rng(four.lo, four.hi, "+") + '</div><div class="fine">Rough estimate. Details in the questions below.</div></div>';
    html += "</div>";
    var meta = [];
    if (cell.available) meta.push(cell.n + " data points");
    meta.push(r.metroUsed ? "adjusted for this area" : "US-wide numbers");
    html += '<p class="pills"><span class="pill ' + (cell.available ? conf : "low") + '">' + (cell.available ? confTxt : "Not enough data") + '</span><span class="pill">' + esc(c.name) + " " + esc(cell.label) + '</span><span class="pill">' + meta.join(" · ") + "</span></p>";
    if (r.wellBelow) html += '<div class="tip warn">' + WARN_ICON + '<div><b>Double-check the level.</b> Your first year (' + fmtK(r.offerY1) + ') is well below most ' + esc(c.name) + " " + esc(cell.label) + " offers (" + fmtK(r.T.p25) + " and up), and the parts marked \"Below typical\" show where. That can be a lowball, or the offer may really be for a lower level.</div></div>";
    html += "</div>";

    // Gap by part
    html += '<div class="card parts-card"><h2>Your gap, part by part</h2>';
    if (!r.noData) html += '<ul class="legend"><li><i class="d"></i>You</li><li><i class="p"></i>Could be</li><li><i class="g"></i>Striped = your gap</li><li><i class="t"></i>Typical range</li></ul>';
    if (r.noData) {
      html += "<p>There isn't enough public data for " + esc(c.name) + " " + esc(cell.label) + " to show ranges safely, so this result only uses the company's known pay rules.</p>";
    } else {
      r.comps.forEach(function (x) {
        if (x.key === "signon") {
          var so = x.so, tag = signonTag(x);
          html += '<div class="comp" data-k="signon"><div class="comp-head"><h3>Sign-on bonus</h3><span class="tag ' + tag.cls + '">' + tag.txt + "</span></div>";
          if (so && so[1] > 0) {
            html += barHTML("signon", x.cur, { p25: so[0], p75: so[1] }, x.tgt) + valsHTML(x.cur, x.tgt);
            html += '<span class="cap-in">Typical ' + fmtK(so[0]) + " to " + fmtK(so[1]) + "</span></div>";
            html += '<p class="cap">Recent offers here show ' + fmtK(so[0]) + " to " + fmtK(so[1]) + " in year one" + (c.signon.stretch ? ", up to about " + fmtK(c.signon.stretch) + " with a competing offer" : "") + ". Estimate from offer posts, " + ({ high: "high", medium: "medium", low: "low" }[c.signon.confidence]) + " confidence.</p>";
          } else if (so) {
            html += "<p class=\"cap\">" + esc(c.name) + " doesn't usually include one. It's still fair to ask if you're leaving a bonus or unvested stock behind.</p>";
          } else {
            html += '<p class="cap">Not enough public data on sign-ons here. Asking is normal, especially if you\'re leaving stock or a bonus behind.</p>';
          }
          html += "</div>";
          return;
        }
        var p = x.key === "stock" && f.stockAssumed ? { cls: "na", txt: "Not entered" } : position(x.cur, x.band);
        html += '<div class="comp" data-k="' + x.key + '"><div class="comp-head"><h3>' + x.name + '</h3><span class="tag ' + p.cls + '">' + p.txt + "</span></div>";
        html += barHTML(x.key, x.cur, x.band, x.tgt) + valsHTML(x.cur, x.tgt);
        html += '<span class="cap-in">Typical ' + fmtK(x.band.p25) + " to " + fmtK(x.band.p75) + "</span></div>";
        if (x.key === "stock" && f.stockAssumed) html += '<p class="cap">You left stock blank, so this assumes a typical grant (about ' + fmtK(x.cur) + ' in year one). <a href="#stock" class="fix-stock">Add your number</a> for a sharper read.</p>';
        html += "</div>";
      });
    }
    if (state !== "fixed") html += '<div class="tip">' + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V16h8v-1.3A7 7 0 0 0 12 2z"/></svg><div><b>Where the room is:</b> ' + esc(c.tip) + "</div></div>";
    html += ctaBlock(state, mid, "lower");
    html += "</div>";

    var el = $("results");
    el.innerHTML = html;
    el.classList.remove("hidden", "stale");
    $("results-empty").classList.add("hidden");
    $("help").classList.remove("hidden");
    $("competing-wrap").classList.remove("hidden");
    morph(el);
    var numEl = $("gap-num");
    if (numEl) tween(numEl, prevNum, mid);
    prevNum = state === "gap" ? mid : null;

    // Header pill and mobile sticky bar show the live number.
    var tc = $("top-cta");
    if (state === "gap") { tc.textContent = "~" + fmtK(mid) + " gap"; tc.setAttribute("href", "#results"); tc.classList.add("has-gap"); }
    else { tc.textContent = "Get help"; tc.setAttribute("href", "#cta"); tc.classList.remove("has-gap"); }
    $("sticky-gap").textContent = state === "gap" ? "~" + fmtK(mid) + " in year one" : "more room";
    document.body.classList.add("has-sticky");
    updateSticky();
    clearTimeout(statusT);
    statusT = setTimeout(function () {
      $("gap-status").textContent = state === "gap" ? "Estimated gap about " + fmtK(mid) + " in year one, range " + rng(gainLo, gainHi) + "." : $("gap-hero").querySelector("h2").textContent + ".";
    }, 900);

    // Fee example tied to their own numbers
    var feePct = (CFG.FEE_PERCENT || 10) / 100, cap = CFG.FEE_CAP || 1500;
    var ex = state === "gap" ? mid : 0;
    $("fee-example").innerHTML = ex
      ? "If we get you <b>+" + fmtK(ex) + "</b>, my fee is <b>" + fmt(Math.min(cap, ex * feePct)) + "</b> and you keep <b>" + fmt(ex - Math.min(cap, ex * feePct)) + "</b>."
      : "Even a strong offer can move a little on sign-on or level. If nothing changes, you pay $0.";

    last = r;
    var sm = $("h-summary");
    if (!sm.dataset.edited) sm.value = summaryText(r);
    document.querySelector("label[for=h-summary] .hint").textContent = "filled in from your check, edit anything";
    var fx = el.querySelector(".fix-stock");
    if (fx) fx.addEventListener("click", function (e) { e.preventDefault(); $("stock").focus(); $("stock").scrollIntoView({ block: "center" }); });
  }
  var statusT;

  function summaryText(r) {
    if (!r) return "";
    var f = r.f;
    var stock = f.c.id === "netflix" && !f.stockRaw ? "no stock" :
      f.stockAssumed ? "stock not entered" :
      "stock " + fmtK(f.stockRaw) + (stockMode === "total" ? " total grant" : " per year");
    var lines = [
      f.c.name + " " + r.cell.label + ", " + { sf: "Bay Area", sea: "Seattle area", nyc: "NYC area", us: "other US or remote" }[f.metro],
      "Base " + fmtK(f.base) + ", bonus " + f.bonusPct + "%, " + stock + ", sign-on " + (f.signon ? fmtK(f.signon) : "none"),
      "First year now about " + fmtK(r.offerY1) + "; estimated gap " + rng(r.lowY1 - r.offerY1, r.highY1 - r.offerY1)
    ];
    lines.push(f.compTotal ? "Other offer: " + (f.compCompany || "unnamed") + " at about " + fmtK(f.compTotal) + " first year" : "Other offers: none listed");
    return lines.join("\n");
  }

  var isNarrow = function () { return window.innerWidth < 960; };
  function toGap() {
    var h = $("gap-hero") || $("results");
    h.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "start" });
  }

  function onSubmit(e) {
    e.preventDefault();
    var f = readForm();
    var err = $("form-error");
    if (f.errors) { err.textContent = f.errors.join(" "); err.classList.remove("hidden"); return; }
    err.classList.add("hidden");
    render(compute(f));
    track("result");
    if (isNarrow()) toGap();
  }

  // Live updates: results follow the inputs, no button needed.
  var liveT, shown = false;
  function schedule() { clearTimeout(liveT); liveT = setTimeout(live, 140); }
  function live() {
    var res = $("results");
    if (!$("company").value || !$("base").value.trim()) { if (shown) res.classList.add("stale"); return; }
    var f = readForm();
    if (f.errors) { if (shown) res.classList.add("stale"); return; }
    $("form-error").classList.add("hidden");
    render(compute(f));
    if (!shown) { shown = true; track("result"); }
  }

  // Hot visitors (already mid-negotiation) can jump straight to the form, no check needed.
  function openHelp(e) {
    e.preventDefault();
    $("help").classList.remove("hidden");
    var fx = $("fee-example");
    if (!fx.innerHTML) {
      var pct = (CFG.FEE_PERCENT || 10) / 100, cap = CFG.FEE_CAP || 1500;
      fx.innerHTML = "Example: if we get you <b>+$30k</b>, my fee is <b>" + fmt(Math.min(cap, 30000 * pct)) + "</b> and you keep <b>" + fmt(30000 - Math.min(cap, 30000 * pct)) + "</b>. If nothing changes, you pay $0.";
    }
    if (!last) document.querySelector("label[for=h-summary] .hint").textContent = "company, level and the numbers you have";
    var cta = $("cta");
    cta.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    setTimeout(function () { $("h-email").focus({ preventScroll: true }); }, 450);
  }
  function onHelp(e) {
    e.preventDefault();
    var email = $("h-email").value.trim();
    var err = $("help-error");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = "Please enter an email so I can reply."; err.classList.remove("hidden"); $("h-email").focus(); return; }
    err.classList.add("hidden");
    var payload = {
      email: email,
      summary: $("h-summary").value.trim() || "(left blank)",
      deadline: $("h-deadline").value.trim(),
      notes: ((function () { var w = document.querySelector("input[name=way]:checked"); return w ? "Preferred way to work: " + w.value : ""; })() + ($("h-notes").value.trim() ? "\n" + $("h-notes").value.trim() : "")).trim()
    };
    var btn = e.target.querySelector("button[type=submit]");
    if (CFG.FORM_ACTION_URL) {
      btn.disabled = true; btn.textContent = "Sending...";
      var body = new URLSearchParams();
      Object.keys(CFG.FORM_FIELDS).forEach(function (k) { body.append(CFG.FORM_FIELDS[k], payload[k] || ""); });
      // Google Forms doesn't send CORS headers, so the response is opaque. A network error still rejects.
      fetch(CFG.FORM_ACTION_URL, { method: "POST", mode: "no-cors", body: body })
        .then(function () { showSuccess(); track("help-request"); })
        .catch(function () {
          btn.disabled = false; btn.textContent = "Start my negotiation";
          if (CFG.REQUEST_FORM_URL) {
            err.innerHTML = 'That didn\'t send. Check your connection and try again, or <a href="' + esc(prefillLink(payload)) + '" target="_blank" rel="noopener">open the form directly</a>.';
          } else err.textContent = "That didn't send. Check your connection and try again.";
          err.classList.remove("hidden");
        });
    } else if (CFG.REQUEST_FORM_URL) {
      track("help-request-link");
      window.open(prefillLink(payload), "_blank", "noopener");
    } else {
      // Owner hasn't connected a form. Never show setup wording to visitors.
      if (window.console) console.warn("Offer Room Check: set FORM_ACTION_URL or REQUEST_FORM_URL in assets/config.js");
      err.textContent = "Sorry, requests aren't open right this minute. Please check back soon.";
      err.classList.remove("hidden");
    }
  }
  function prefillLink(payload) {
    var u = CFG.REQUEST_FORM_URL;
    if (!/docs\.google\.com\/forms/.test(u) || !CFG.FORM_FIELDS) return u;
    var q = ["usp=pp_url"];
    Object.keys(CFG.FORM_FIELDS).forEach(function (k) { if (payload[k]) q.push(encodeURIComponent(CFG.FORM_FIELDS[k]) + "=" + encodeURIComponent(payload[k])); });
    return u + (u.indexOf("?") < 0 ? "?" : "&") + q.join("&");
  }
  function showSuccess() {
    $("help-form").classList.add("hidden");
    var s = $("help-success"); s.classList.remove("hidden"); s.focus();
  }


  function updateWayHint() {
    var way = (document.querySelector("#help-form input[name=way]:checked") || {}).value || "Email";
    var hint = $("way-hint");
    var notes = $("h-notes");
    var more = document.querySelector("details.note-more");
    if (!hint || !notes || !more) return;
    if (/^Call/.test(way)) {
      hint.textContent = "A phone number and your time zone help me reach you. Optional, and you can use a number that is not tied to your name.";
      notes.placeholder = "Your phone number and a good time to call, plus your time zone";
      more.open = true;
    } else if (way === "Discord") {
      hint.textContent = "Add your Discord username so I can find you. Optional.";
      notes.placeholder = "Your Discord username";
      more.open = true;
    } else {
      hint.textContent = "";
      notes.placeholder = "Other interviews, what matters most to you, questions";
    }
  }

  function example() {
    setCompany("meta", { silent: true });
    $("level").value = "senior"; $("bonus").value = 15; setBonus(company("meta"), "senior");
    $("metro").value = "sf";
    $("base").value = "205k"; $("signon").value = "0"; $("stock").value = "560k";
    setStockMode("total");
    ["base", "signon"].forEach(function (k) { echo(k, k + "-echo"); });
    $("stock-echo").textContent = stockEcho();
    track("example");
    $("form-error").classList.add("hidden");
    live();
    if (isNarrow()) toGap();
  }

  function setStockMode(mode) {
    stockMode = mode;
    document.querySelectorAll(".seg button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-stock") === mode)); });
    $("stock").placeholder = mode === "total" ? "400k" : "100k";
    $("stock-echo").textContent = stockEcho();
  }

  var stickyRaf = 0;
  function updateSticky() {
    var sticky = $("sticky-cta"), res = $("results");
    var hero = document.getElementById("gap-hero");
    if (!hero || res.classList.contains("hidden") || window.innerWidth >= 768) { sticky.classList.remove("show"); return; }
    var vh = window.innerHeight, hr = hero.getBoundingClientRect(), cr = $("cta").getBoundingClientRect();
    var heroVisible = hr.top < vh * 0.55 && hr.bottom > 90;
    var ctaVisible = cr.top < vh - 60 && cr.bottom > 90;
    var typing = /INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || "");
    var done = !$("help-success").classList.contains("hidden");
    var btn = $("sticky-btn");
    var above = hr.top >= vh * 0.55; // the gap is below the fold: send them to it
    btn.textContent = above ? "See my gap" : "Get help";
    btn.setAttribute("href", above ? "#results" : "#cta");
    $("sticky-cta").querySelector(".sc-k").textContent = above ? "Your gap so far" : "You may be leaving";
    sticky.classList.toggle("show", !heroVisible && !ctaVisible && !typing && !done);
  }
  function stickyCTA() {
    var tick = function () { if (!stickyRaf) stickyRaf = requestAnimationFrame(function () { stickyRaf = 0; updateSticky(); }); };
    window.addEventListener("scroll", tick, { passive: true });
    window.addEventListener("resize", tick);
    document.addEventListener("focusin", tick);
    document.addEventListener("focusout", function () { setTimeout(tick, 60); });
  }

  function init(data) {
    DATA = data;
    applyConfig();
    var total = 0; DATA.companies.forEach(function (c) { levelKeys(c).forEach(function (l) { if (c.levels[l].available) total += c.levels[l].n; }); });
    $("trust-n").textContent = "Based on " + total.toLocaleString("en-US") + " public pay reports";
    var d = new Date(DATA.generated + "T12:00:00");
    if (!isNaN(d)) {
      $("data-date").textContent = d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
      $("data-updated").textContent = "Data updated " + d.toLocaleDateString("en-US", { month: "short", year: "numeric" });
    }
    fillCompanies();
    $("company").addEventListener("change", function () {
      var c = company(this.value);
      var inp = $("company-input");
      if (inp && c && inp.value !== c.name) inp.value = c.name;
      fillLevels();
      schedule();
    });
    $("level").addEventListener("change", function () { var c = company($("company").value); if (c) setBonus(c, $("level").value); $("stock-echo").textContent = stockEcho(); schedule(); });
    $("metro").addEventListener("change", schedule);
    ["base", "signon"].forEach(function (k) { $(k).addEventListener("input", function () { echo(k, k + "-echo"); schedule(); }); });
    $("comp-total").addEventListener("input", function () { echo("comp-total", "comp-echo"); schedule(); });
    $("comp-company").addEventListener("input", schedule);
    $("bonus").addEventListener("input", schedule);
    $("stock").addEventListener("input", function () { $("stock-echo").textContent = stockEcho(); schedule(); });
    document.querySelectorAll(".seg button").forEach(function (b) { b.addEventListener("click", function () { setStockMode(b.getAttribute("data-stock")); schedule(); }); });
    $("offer-form").addEventListener("submit", onSubmit);
    $("help-form").addEventListener("submit", onHelp);
    document.querySelectorAll("#help-form input[name=way]").forEach(function (r) { r.addEventListener("change", updateWayHint); });
    updateWayHint();
    $("h-summary").addEventListener("input", function () { this.dataset.edited = "1"; });
    $("try-example").addEventListener("click", example);
    document.addEventListener("click", function (e) {
      var a = e.target.closest && e.target.closest('a[href="#cta"]');
      if (a) openHelp(e);
    });
    stickyCTA();
  }

  fetch("data/comp.json?v=20261202l", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(init)
    .catch(function () {
      var e = $("form-error");
      e.textContent = "Couldn't load the pay data. If you opened this file directly, run a local server (see README).";
      e.classList.remove("hidden");
    });

  // Expose for tests only
  window.__ORC__ = { parseMoney: parseMoney, compute: compute, company: function (id) { return company(id); }, setCompany: setCompany, sortedCompanies: sortedCompanies };
})();
