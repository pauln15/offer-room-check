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
    document.querySelectorAll("[data-reply-time]").forEach(function (el) { el.textContent = CFG.REPLY_TIME || "within 24 hours"; });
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

  function fillCompanies() {
    var sel = $("company");
    sel.innerHTML = '<option value="" disabled selected>Choose</option>' + DATA.companies.map(function (c) {
      return '<option value="' + c.id + '">' + esc(c.name) + "</option>";
    }).join("");
    fillLevels();
  }
  function fillLevels() {
    var c = company($("company").value);
    var sel = $("level");
    var prev = sel.value;
    if (!c) { sel.disabled = true; sel.innerHTML = '<option value="">Pick a company first</option>'; return; }
    sel.disabled = false;
    sel.innerHTML = '<option value="mid">' + esc(c.levels.mid.label) + ' (mid level)</option><option value="senior">' + esc(c.levels.senior.label) + " (senior)</option>";
    if (prev === "mid" || prev === "senior") sel.value = prev;
    setBonus(c, sel.value);
    $("stock-echo").textContent = stockEcho();
  }
  function setBonus(c, lv) {
    $("bonus").value = c.bonusPct[lv];
    $("bonus-echo").textContent = c.bonusPct[lv]
      ? "Usual target for " + c.name + " " + c.levels[lv].label + (c.bonusPct.estimate ? " (estimate)" : "") + ". Change it if your offer says otherwise."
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

  function barHTML(cur, b) {
    var min = Math.min(cur, b.p25) * 0.85, max = Math.max(cur, b.p90) * 1.08;
    var pct = function (v) { return ((v - min) / (max - min) * 100).toFixed(1) + "%"; };
    return '<div class="bar" role="img" aria-label="Your number ' + fmtK(cur) + ' compared with a typical range of ' + fmtK(b.p25) + " to " + fmtK(b.p75) + '">' +
      '<span class="iqr" style="left:' + pct(b.p25) + ";width:calc(" + pct(b.p75) + " - " + pct(b.p25) + ')"></span>' +
      '<span class="p90" style="left:' + pct(b.p90) + '" title="Top of typical"></span>' +
      '<span class="you" style="left:' + pct(cur) + '"></span></div>' +
      '<div class="bar-legend"><span>Typical ' + fmtK(b.p25) + " to " + fmtK(b.p75) + "</span><span>Top of typical " + fmtK(b.p90) + "</span></div>";
  }

  function roomTxt(lo, hi, suffix) {
    return lo < 1000 ? "Room: up to about +" + fmtK(hi) + suffix : "Room: about +" + fmtK(lo) + " to +" + fmtK(hi) + suffix;
  }
  var LEVER_WORD = { stock: "the stock grant", signon: "a sign-on bonus", base: "base salary", level: "the level" };

  function emailText(r) {
    var f = r.f, c = f.c, cell = r.cell, name = CFG.SITE_NAME;
    var lvLabel = cell.label;
    var metroName = { sf: "the Bay Area", sea: "Seattle", nyc: "New York", us: "this location" }[f.metro];
    var asks = [];
    if (!r.noData) {
      r.comps.forEach(function (x) {
        if (x.tgt.hi - x.cur >= 2000) {
          var t = Math.round(((x.tgt.lo + x.tgt.hi) / 2) / 1000) * 1000;
          if (x.key === "base") asks.push({ k: "base", txt: "base salary to " + fmtK(t) });
          if (x.key === "stock" && f.stockAssumed) { asks.push({ k: "stock", txt: "the stock grant toward the upper end of the usual range for this level" }); return; }
          if (x.key === "stock" && t < x.band.p25 * 0.9) { asks.push({ k: "stock", txt: "the stock grant closer to the usual range for this level" }); return; }
          if (x.key === "stock") {
            var grant = stockMode === "total" && c.vestYear1Pct < 100 ? Math.round(t / (c.vestYear1Pct / 100) / 5000) * 5000 : null;
            asks.push({ k: "stock", txt: grant ? "the stock grant to about " + fmtK(grant) + " total" : "stock to about " + fmtK(t) + " per year" });
          }
          if (x.key === "signon") {
            // Never ask for less than the low end of what recent offers here show.
            if (!f.signon && x.so && x.so[0] > t) t = Math.round(x.so[0] / 1000) * 1000;
            asks.push({ k: "signon", txt: (f.signon ? "the sign-on bonus to " : "a sign-on bonus of ") + fmtK(t) });
          }
        }
      });
      var order = c.levers;
      asks.sort(function (a, b) { return order.indexOf(a.k) - order.indexOf(b.k); });
      asks = asks.slice(0, 2);
    }
    var lines = [];
    lines.push("Subject: " + c.name + " offer: a couple of questions before I sign");
    lines.push("");
    lines.push("Hi [Recruiter's name],");
    lines.push("");
    lines.push("Thank you again for the " + lvLabel + " offer. I'm excited about the team and the work, and I'd really like to make this happen.");
    lines.push("");
    if (r.hasComp) {
      lines.push("I want to be upfront: I also have an offer" + (f.compCompany ? " from " + f.compCompany : "") + " at about " + fmtK(f.compTotal) + " in first-year pay. " + c.name + " is my first choice, so I wanted to come to you before deciding.");
      lines.push("");
    }
    if (c.neg === "none") {
      lines.push("I understand pay is set by level at " + c.name + ". Could you share how the level was decided, and whether my experience could support the next level up? I'm happy to share more about the scope of my recent work.");
    } else if (asks.length) {
      lines.push("Looking at recent data for " + lvLabel + " engineers in " + metroName + ", my offer comes in below what I'm seeing. Would you be able to bring " + asks.map(function (a) { return a.txt; }).join(" and ") + "?");
      lines.push("");
      lines.push("If we can get close to that, it would make this an easy yes for me.");
    } else {
      lines.push("The package looks strong. Before I sign, is there any flexibility on a sign-on bonus to help with the move and anything I leave behind at my current job?");
    }
    lines.push("");
    lines.push("Thanks so much for your help with this.");
    lines.push("");
    lines.push("Best,");
    lines.push("[Your first name]");
    return lines.join("\n");
  }

  function render(r) {
    var f = r.f, c = f.c, cell = r.cell;
    var gainLo = r.lowY1 - r.offerY1, gainHi = r.highY1 - r.offerY1;
    var conf = cell.confidence || "low";
    var confTxt = { high: "High confidence", medium: "Medium confidence", low: "Low confidence" }[conf];
    var html = "";
    // 1. Headline
    html += '<div class="card headline">';
    html += '<div class="step">Your result</div>';
    if (c.neg === "none") {
      html += '<h2>' + esc(c.name) + " uses fixed pay per level</h2>";
      html += '<p class="big">Room: <span class="accent">mostly the level</span></p>';
      html += '<p class="sub">' + esc(c.tip) + "</p>";
    } else if (gainHi < 1000) {
      html += "<h2>Your offer is already strong</h2>";
      html += '<p class="big">Room: <span class="accent">small</span></p>';
      html += '<p class="sub">Each part is at or above the typical range. A sign-on is usually still worth one polite ask.</p>';
    } else {
      html += "<h2>Realistic room in year one</h2>";
      html += '<p class="big"><span class="accent">' + (gainLo < 1000 ? "Up to +" + fmtK(gainHi) : "+" + fmtK(gainLo) + " to +" + fmtK(gainHi)) + "</span></p>";
      html += '<p class="sub">A realistic gain from asking well' + (r.hasComp ? ", using your competing offer" : "") + ". Based on typical ranges and how much offers usually move. Not a guarantee.</p>";
    }
    html += '<div class="compare"><div class="stat"><div class="k">Your first year now</div><div class="v">' + fmtK(r.offerY1) + '</div></div><div class="stat"><div class="k">Realistic target</div><div class="v">' + (r.highY1 - r.lowY1 < 1000 ? fmtK(r.highY1) : fmtK(r.lowY1) + " to " + fmtK(r.highY1)) + "</div></div></div>";
    var meta = [];
    if (cell.available) meta.push(cell.n + " data points");
    meta.push(r.metroUsed ? "adjusted for this area" : "US-wide numbers");
    html += '<p style="margin:14px 0 0;display:flex;gap:8px;flex-wrap:wrap"><span class="pill ' + (cell.available ? conf : "low") + '">' + (cell.available ? confTxt : "Not enough data") + '</span><span class="pill">' + esc(c.name) + " " + esc(cell.label) + '</span><span class="pill">' + meta.join(" · ") + "</span></p>";
    if (r.wellBelow) html += '<div class="tip warn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg><div><b>Double-check the level.</b> Your first year (' + fmtK(r.offerY1) + ') is well below most ' + esc(c.name) + " " + esc(cell.label) + " offers (" + fmtK(r.T.p25) + " and up), and the parts marked \"Below typical\" below show where. That can be a lowball, or the offer may really be for a lower level. Worth a careful conversation, not just a bigger ask.</div></div>";
    html += "</div>";

    // 2. Components
    html += '<div class="results-grid">';
    html += '<div class="card parts-card"><h2>Where each part stands</h2><p class="sub">The pink bar is the typical range. The dot is you.</p>';
    if (r.noData) {
      html += "<p>There isn't enough public data for " + esc(c.name) + " " + esc(cell.label) + " to show ranges safely, so this result only uses the company's known pay rules.</p>";
    } else {
      r.comps.forEach(function (x) {
        if (x.key === "signon") {
          var so = x.so;
          var tag = !so ? { cls: "na", txt: "Varies" } : (so[1] === 0 ? { cls: "na", txt: "Usually none" } : x.cur >= so[1] ? { cls: "strong", txt: "Upper end" } : x.cur >= so[0] && x.cur > 0 ? { cls: "typical", txt: "Typical" } : { cls: "below", txt: "Room to ask" });
          html += '<div class="comp"><div class="comp-head"><h3>Sign-on bonus</h3><span class="tag ' + tag.cls + '">' + tag.txt + "</span></div>";
          if (so && so[1] > 0) html += "<p>Recent offers here show about <b>" + fmtK(so[0]) + " to " + fmtK(so[1]) + "</b> in year one" + (c.signon.stretch ? ", and up to about " + fmtK(c.signon.stretch) + " with a competing offer" : "") + ". " + (x.cur ? "You have " + fmtK(x.cur) + "." : "Your offer doesn't list one yet.") + "</p>";
          else if (so) html += "<p>" + esc(c.name) + " doesn't usually include one. It's still fair to ask if you're leaving a bonus or unvested stock behind.</p>";
          else html += "<p>Not enough public data on sign-ons here. Asking is normal, especially if you're leaving stock or a bonus behind.</p>";
          var add = x.tgt.hi - x.cur;
          if (add >= 1000) html += '<p class="room">' + roomTxt(x.tgt.lo - x.cur, add, "") + "</p>";
          html += '<p class="hint">Estimate from offer posts. ' + ({ high: "High", medium: "Medium", low: "Low" }[c.signon.confidence]) + " confidence.</p></div>";
          return;
        }
        var p = x.key === "stock" && f.stockAssumed ? { cls: "na", txt: "Not entered" } : position(x.cur, x.band);
        html += '<div class="comp"><div class="comp-head"><h3>' + x.name + '</h3><span class="tag ' + p.cls + '">' + p.txt + "</span></div>";
        if (x.key === "stock" && f.stockAssumed) html += '<p class="hint">You left stock blank, so this assumes a typical grant (about ' + fmtK(x.cur) + ' in year one). <a href="#stock" class="fix-stock">Add your number</a> for a sharper read.</p>';
        html += barHTML(x.cur, x.band);
        var addLo = x.tgt.lo - x.cur, addHi = x.tgt.hi - x.cur;
        if (addHi >= 1000) html += '<p class="room">' + roomTxt(addLo, addHi, x.key === "stock" ? " in year one" : " a year") + "</p>";
        else html += '<p class="room">Already at or above the typical range</p>';
        html += "</div>";
      });
      html += '<div class="comp"><div class="comp-head"><h3>Level</h3><span class="tag na">Biggest lever</span></div><p>Moving up one level is usually worth more than every other ask combined. If your experience fits the next level, ask how they decided yours before you push on numbers.</p></div>';
    }
    html += '<div class="tip"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V16h8v-1.3A7 7 0 0 0 12 2z"/></svg><div><b>Push here first:</b> ' + esc(c.tip) + "</div></div>";
    html += "</div>";

    // 3. Email
    html += '<div class="card email-card"><h2>Your starter email</h2><p class="sub">Polite, specific, and ready to edit. Email works better than a call for the first ask.</p>';
    html += '<div class="email-box" id="email-text">' + esc(emailText(r)) + "</div>";
    html += '<div class="email-actions"><button class="btn btn-ghost btn-small" type="button" id="copy-email">Copy email</button><span class="copied hidden" id="copied" role="status">Copied</span></div>';
    html += '<p class="hint" style="margin-top:12px">Before you send: fill in the names, check the numbers, and only mention offers you really have.</p>';
    html += "</div></div>";

    var el = $("results");
    el.innerHTML = html;
    if (window.__orcObserveEmail) window.__orcObserveEmail();
    el.classList.remove("hidden");
    $("help").classList.remove("hidden");
    var tc = $("top-cta"); tc.textContent = "Get help"; tc.setAttribute("href", "#cta");

    // Fee example tied to their own numbers
    var feePct = (CFG.FEE_PERCENT || 10) / 100, cap = CFG.FEE_CAP || 1500;
    var ex = Math.round((gainLo >= 1000 ? gainLo : (gainHi >= 1000 ? gainHi : 0)) / 1000) * 1000;
    $("fee-example").innerHTML = ex
      ? "Example with your numbers: if we get you <b>+" + fmtK(ex) + "</b>, my fee is <b>" + fmt(Math.min(cap, ex * feePct)) + "</b> and you keep <b>" + fmt(ex - Math.min(cap, ex * feePct)) + "</b>. If nothing changes, you pay $0."
      : "Even when an offer is strong, a sign-on or level ask often adds a few thousand. If nothing changes, you pay $0.";

    $("copy-email").addEventListener("click", function () {
      var t = $("email-text").textContent;
      var done = function () { $("copied").classList.remove("hidden"); setTimeout(function () { $("copied").classList.add("hidden"); }, 2000); track("copy-email"); };
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(done, fallback); else fallback();
      function fallback() { var ta = document.createElement("textarea"); ta.value = t; ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); done(); } catch (e) {} document.body.removeChild(ta); }
    });
    last = r;
    var sm = $("h-summary");
    if (!sm.dataset.edited) sm.value = summaryText(r);
    var fx = document.querySelector(".fix-stock");
    if (fx) fx.addEventListener("click", function (e) { e.preventDefault(); $("stock").focus(); $("stock").scrollIntoView({ block: "center" }); });
  }

  function summaryText(r) {
    if (!r) return "";
    var f = r.f;
    var stock = f.c.id === "netflix" && !f.stockRaw ? "no stock" :
      f.stockAssumed ? "stock not entered" :
      "stock " + fmtK(f.stockRaw) + (stockMode === "total" ? " total grant" : " per year");
    var lines = [
      f.c.name + " " + r.cell.label + ", " + { sf: "Bay Area", sea: "Seattle area", nyc: "NYC area", us: "other US or remote" }[f.metro],
      "Base " + fmtK(f.base) + ", bonus " + f.bonusPct + "%, " + stock + ", sign-on " + (f.signon ? fmtK(f.signon) : "none"),
      "First year now about " + fmtK(r.offerY1) + "; checker target " + fmtK(r.lowY1) + " to " + fmtK(r.highY1)
    ];
    lines.push(f.compTotal ? "Other offer: " + (f.compCompany || "unnamed") + " at about " + fmtK(f.compTotal) + " first year" : "Other offers: none listed");
    return lines.join("\n");
  }

  function onSubmit(e) {
    e.preventDefault();
    var f = readForm();
    var err = $("form-error");
    if (f.errors) { err.textContent = f.errors.join(" "); err.classList.remove("hidden"); return; }
    err.classList.add("hidden");
    var r = compute(f);
    render(r);
    track("result");
    var res = $("results");
    res.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    res.focus({ preventScroll: true });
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
      notes: $("h-notes").value.trim()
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
          btn.disabled = false; btn.textContent = "Get my number";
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

  function example() {
    $("company").value = "meta"; fillLevels();
    $("level").value = "senior"; $("bonus").value = 15;
    $("metro").value = "sf";
    $("base").value = "205k"; $("signon").value = "0"; $("stock").value = "560k";
    setStockMode("total");
    ["base", "signon"].forEach(function (k) { echo(k, k + "-echo"); });
    $("stock-echo").textContent = stockEcho();
    track("example");
    $("offer-form").requestSubmit ? $("offer-form").requestSubmit() : $("offer-form").dispatchEvent(new Event("submit", { cancelable: true }));
  }

  function setStockMode(mode) {
    stockMode = mode;
    document.querySelectorAll(".seg button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-stock") === mode)); });
    $("stock").placeholder = mode === "total" ? "400k" : "100k";
    $("stock-echo").textContent = stockEcho();
  }

  function stickyCTA() {
    var sticky = $("sticky-cta"), results = $("results");
    if (!("IntersectionObserver" in window)) return;
    var seenResults = false, blockers = new Set(), typing = false;
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (e.target === results) { if (e.isIntersecting) seenResults = true; return; }
        if (e.isIntersecting) blockers.add(e.target); else blockers.delete(e.target);
      });
      update();
    }, { rootMargin: "0px 0px -60px 0px" });
    io.observe(results); io.observe($("cta")); io.observe($("help-form"));
    // The email card is created on each render; observe it then.
    window.__orcObserveEmail = function () { var em = document.querySelector("#results .email-card"); if (em) io.observe(em); };
    document.addEventListener("focusin", function (e) { if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) { typing = true; update(); } });
    document.addEventListener("focusout", function () { typing = false; setTimeout(update, 50); });
    function update() {
      var on = seenResults && blockers.size === 0 && !typing && !results.classList.contains("hidden") && $("help-success").classList.contains("hidden");
      document.body.classList.toggle("has-sticky", !results.classList.contains("hidden"));
      sticky.classList.toggle("show", on);
    }
  }

  function init(data) {
    DATA = data;
    applyConfig();
    var total = 0; DATA.companies.forEach(function (c) { ["mid", "senior"].forEach(function (l) { if (c.levels[l].available) total += c.levels[l].n; }); });
    $("trust-n").textContent = "Based on " + total.toLocaleString("en-US") + " public pay reports";
    var d = new Date(DATA.generated + "T12:00:00");
    if (!isNaN(d)) $("data-date").textContent = d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    fillCompanies();
    $("company").addEventListener("change", fillLevels);
    $("level").addEventListener("change", function () { var c = company($("company").value); if (c) setBonus(c, $("level").value); $("stock-echo").textContent = stockEcho(); });
    ["base", "signon"].forEach(function (k) { $(k).addEventListener("input", function () { echo(k, k + "-echo"); }); });
    $("comp-total").addEventListener("input", function () { echo("comp-total", "comp-echo"); });
    $("stock").addEventListener("input", function () { $("stock-echo").textContent = stockEcho(); });
    document.querySelectorAll(".seg button").forEach(function (b) { b.addEventListener("click", function () { setStockMode(b.getAttribute("data-stock")); }); });
    $("offer-form").addEventListener("submit", onSubmit);
    $("help-form").addEventListener("submit", onHelp);
    $("h-summary").addEventListener("input", function () { this.dataset.edited = "1"; });
    $("try-example").addEventListener("click", example);
    stickyCTA();
  }

  fetch("data/comp.json?v=20261201b", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(init)
    .catch(function () {
      var e = $("form-error");
      e.textContent = "Couldn't load the pay data. If you opened this file directly, run a local server (see README).";
      e.classList.remove("hidden");
    });

  // Expose for tests only
  window.__ORC__ = { parseMoney: parseMoney, compute: compute, company: function (id) { return company(id); } };
})();
