// The 3D view of a price chart (22 December 2026): what the 2D / 3D toggle of a chart opens. An add-on of the price chart
// (src/chart-engine.js, section 18; ecAddon or handle.use()) drawn with the site's 3D chart (src/chart-3d.js), and like it
// plain ES5 with no outside code. scripts/build.mjs wraps this file as public/chartview3d.js (window.EXV3) on top of
// window.EXC3; public/chartdoors.js fetches both, with public/chart3d.css, for the first chart shown in 3D
// (src/chart-view3d-door.js, src/chart-open3d.js). Every exported name starts ev.
//
// It shows the bars the flat chart has in view, so the period buttons, the Interval menu and the Compare menu work as
// before and the picture follows them. Three pictures:
//   price    the bars as candles the reader can turn; a market of closing prices alone (coins, currencies, metals) as one
//            ribbon, since a candle's open, high and low would have to be made up
//   compare  the chart's market and those of its Compare menu, one ribbon each, as change in % since the first bar in view
//   volume   how much was traded at which price and when: the price range cut into bands, the bars into spans of time. A
//            bar's volume is spread evenly over its range (its low to its high; the close before to its close where it has
//            only closes), as a volume profile does: within a bar nobody knows more. Only for markets with volume.
// The price picture also has what stands on the flat chart at a price: the page's markers and lines (setMarkers, setLines:
// the journal's trades), and what an add-on answers to the hook scene() ({ marks: [{ t, price, dir, text }], links: [{ t, price,
// t2, price2, up }], levels: [{ price, text, tag, color, solid }] }, tag the price
// as it is written: the orders, positions and fills of src/chart-trade.js).
// So has it the reader's drawings, and the tools to make and change them (src/chart-draw3d.js; docs/areas/charts/drawings-3d.md).
// And so have its indicators: on the prices, or in a storey under them (src/chart-ind3d.js; docs/areas/charts/indicators-3d.md).
// The sums (evCandles, evRibbons, evVolume) are plain functions that the tests call without a page.
//
// The 3D chart's own words come from options.labels3d (a table or a function that gives one), else from the chart's own
// words of the same names after "e3_" (src/chart-lib-3d.js puts them there), else in English. The event "view3d" says
// which picture is shown, "" for the flat chart. The events "crosshair" and "click" come from the 3D chart as they do from the flat one (since
// 29 December 2026): with the candle's own figures where bars are joined, and with the price at the plane through the middle of the candles.
//
// handle.view3d: open(which), close(), toggle(), isOpen(), view() (the picture shown), chart() (the 3D chart's handle).
// A chart opens in 2D and nothing of the 3D view is kept, unless a page asks for more, as the site's, the widgets' and the library's do (src/chart-open3d.js).

import { e3Create } from "./chart-3d.js";
import { ed3Make, ed3Show } from "./chart-draw3d.js";
import { ei3Make } from "./chart-ind3d.js";

var EV_WORDS = [
  ["v3Region", "3D view of {name}", "accessible name of the 3D view of a price chart; {name}: the market, as Bitcoin"],
  ["v3Views", "What the 3D view shows", "accessible name of the group of buttons Price, Compare and Volume in a price chart's 3D view"],
  ["v3Price", "Price", "button in a price chart's 3D view: show the price; keep short"],
  ["v3PriceTip", "The price over time", "tooltip of the Price button in a price chart's 3D view"],
  ["v3CmpTip", "Several markets side by side, as change since the first date shown", "tooltip of the Compare button in a price chart's 3D view"],
  ["v3VolTip", "How much was traded, by price and date", "tooltip of the Volume button in a price chart's 3D view"],
  ["v3NoVol", "No trading volume is available for this market", "tooltip of the Volume button when it cannot be pressed"],
  ["v3CmpTitle", "{name}: change since {date}", "title of the 3D view that compares markets; {name}: the chart's market; {date}: a date, as '3 Jan 2026'"],
  ["v3VolTitle", "{name}: volume by price and date", "title of the 3D view of trading volume; {name}: the market"],
  ["v3Invite", "Choose other markets to stand beside this one.", "shown in the 3D view of compared markets while none has been chosen; a button that opens the list follows"],
  ["v3Choose", "Choose markets", "button that opens the list of markets to compare in the 3D view"],
  ["v3Joined", "Bars joined in each candle: {n}.", "note under the 3D view: a long period has too many bars to draw, so {n} of them are drawn as one candle"],
  ["v3Closes", "Drawn from closing prices.", "note under the 3D view of a market that has no daily high and low"],
  ["v3VolNote", "Each bar's volume is spread evenly over its price range.", "note under the 3D view of trading volume: how it was worked out"]
];

function evOk(x) { return typeof x === "number" && isFinite(x); }
function evFill(t, v) { return String(t).replace(/\{(\w+)\}/g, function (m, k) { return v[k] != null ? String(v[k]) : ""; }); }

// ---- the sums ----
// The spans [from, to] of bars i0 to i1 cut into at most max groups of the same size, counted from the last bar, so that
// the newest group is a whole one.
function evGroups(i0, i1, max) {
  var n = i1 - i0 + 1, g = Math.max(1, Math.ceil(n / Math.max(1, max))), out = [], b = i1;
  while (b >= i0) { out.unshift([Math.max(i0, b - g + 1), b]); b -= g; }
  out.size = g;
  return out;
}
// Bars S ({ t, o, h, l, c }) i0 to i1 as candles, joined where there are more than max, or as the groups G say.
function evCandles(S, i0, i1, max, G) {
  G = G || evGroups(i0, i1, max);
  var out = { t: [], o: [], h: [], l: [], c: [], size: G.size, groups: [] }, k, i; // groups: the bars of each candle
  for (k = 0; k < G.length; k++) {
    var o = NaN, h = -Infinity, l = Infinity, c = NaN;
    for (i = G[k][0]; i <= G[k][1]; i++) {
      if (!evOk(S.c[i])) continue;
      var a = S.o && evOk(S.o[i]) ? S.o[i] : S.c[i];
      if (!evOk(o)) o = a;
      h = Math.max(h, a, S.c[i], S.h && evOk(S.h[i]) ? S.h[i] : -Infinity);
      l = Math.min(l, a, S.c[i], S.l && evOk(S.l[i]) ? S.l[i] : Infinity);
      c = S.c[i];
    }
    if (!evOk(c)) continue;
    out.t.push(S.t[G[k][1]]); out.o.push(o); out.h.push(h); out.l.push(l); out.c.push(c); out.groups.push(G[k]);
  }
  return out;
}
// A period that is being drawn bar by bar (view3d._run, for src/chart-video.js: { i0, i1, t: the times of all its bars, axis: [low, high] }), of
// which S holds the bars up to now: candles of the same bars each time, counted from the first, so that nothing flickers.
function evRunning(S, run, max) {
  var g = Math.max(1, Math.ceil((run.i1 - run.i0 + 1) / max)), G = [], a;
  for (a = run.i0; a <= run.i1 && a < S.n; a += g) G.push([a, Math.min(a + g - 1, run.i1, S.n - 1)]);
  G.size = g;
  return evCandles(S, run.i0, run.i1, max, G);
}
// The places of the candles still to come: a date and no price.
function evToCome(K, run) {
  var last = K.groups.length - 1;
  if (last >= 0) K.t[last] = run.t[Math.min(run.i0 + (last + 1) * K.size - 1, run.i1)]; // the one still growing is named by its last day too
  for (var a = run.i0 + K.groups.length * K.size, b; a <= run.i1; a += K.size) {
    b = Math.min(a + K.size - 1, run.i1);
    K.t.push(run.t[b]); K.o.push(NaN); K.h.push(NaN); K.l.push(NaN); K.c.push(NaN); K.groups.push([a, b]);
  }
}
// The last close of { t, c } at or before time x, no older than stale ms; NaN when none.
function evAt(s, x, stale) {
  var lo = 0, hi = s.t.length;
  while (lo < hi) { var m = (lo + hi) >> 1; if (s.t[m] <= x) lo = m + 1; else hi = m; }
  for (lo--; lo >= 0 && x - s.t[lo] <= stale; lo--) if (evOk(s.c[lo]) && s.c[lo] > 0) return s.c[lo];
  return NaN;
}
// The change in % of each series of list ([{ name, t, c, color }], the chart's own first) at the times t, from its first
// figure there. The rows come highest average first, so that the low ribbons stand in front of the high ones.
function evRibbons(list, t, step) {
  var rows = [], k, j, stale = Math.max((step || 0) * 1.5, 5 * 864e5);
  for (k = 0; k < list.length; k++) {
    var z = [], base = NaN, sum = 0, n = 0;
    for (j = 0; j < t.length; j++) {
      var v = evAt(list[k], t[j], stale);
      if (evOk(v) && !evOk(base)) base = v;
      z.push(evOk(v) ? (v / base - 1) * 100 : null);
      if (evOk(v)) { sum += z[j]; n++; }
    }
    if (n > 1) rows.push({ name: list[k].name, color: list[k].color, z: z, mean: sum / n, k: k });
  }
  rows.sort(function (a, b) { return b.mean - a.mean || a.k - b.k; });
  return rows;
}
// Volume by price and time: { z: [bands][spans], lo, step, t (each span's last time), t0 (its first), max }, band 0 the
// highest prices.
function evVolume(S, i0, i1, bands, spans) {
  var G = evGroups(i0, i1, spans), lo = Infinity, hi = -Infinity, i, k, b, z = [], out;
  function range(q) {
    var a, d;
    if (S.hasOHLC && evOk(S.h[q]) && evOk(S.l[q])) { a = S.l[q]; d = S.h[q]; }
    else { a = q > 0 && evOk(S.c[q - 1]) ? S.c[q - 1] : S.c[q]; d = S.c[q]; }
    return a <= d ? [a, d] : [d, a];
  }
  for (i = i0; i <= i1; i++) if (evOk(S.c[i])) { var r = range(i); lo = Math.min(lo, r[0]); hi = Math.max(hi, r[1]); }
  if (!(hi >= lo)) return null;
  if (hi === lo) { hi += Math.abs(hi) * 0.005 || 1; lo -= Math.abs(lo) * 0.005 || 1; }
  var step = (hi - lo) / bands;
  for (b = 0; b < bands; b++) { z.push([]); for (k = 0; k < G.length; k++) z[b].push(0); }
  out = { z: z, lo: lo, step: step, t: [], t0: [], size: G.size, sum: 0 };
  for (k = 0; k < G.length; k++) {
    out.t.push(S.t[G[k][1]]); out.t0.push(S.t[G[k][0]]);
    for (i = G[k][0]; i <= G[k][1]; i++) {
      var v = S.v ? S.v[i] : NaN;
      if (!(v > 0) || !evOk(S.c[i])) continue;
      var q = range(i), b0 = Math.min(bands - 1, Math.floor((q[0] - lo) / step)), b1 = Math.min(bands - 1, Math.floor((q[1] - lo) / step)), w = q[1] - q[0];
      out.sum += v;
      if (!(w > 0) || b0 === b1) { z[bands - 1 - b1][k] += v; continue; }
      for (b = b0; b <= b1; b++) z[bands - 1 - b][k] += v * Math.max(0, Math.min(q[1], lo + (b + 1) * step) - Math.max(q[0], lo + b * step)) / w;
    }
  }
  return out;
}

// ---- the add-on ----
var evH = null;
var evAddon = {
  name: "view3d",
  setup: function (h) { evH = h; for (var k = 0; k < EV_WORDS.length; k++) h.words.push(EV_WORDS[k]); },
  make: function (ctx, handle) {
    var panel = null, invite = null, V = null, which = "price", sig = "", timer = 0, offs = [], ro = null, fmts = {}, cur = null, note = "";
    // The drawings, in the picture of the price. A tool chosen over another picture leads there.
    var host = {
      V: function () { return V; }, price: function () { return which === "price"; }, toPrice: function () { which = "price"; sig = ""; draw(); tell(); },
      bars: function () { return which === "price" ? cur : null; }, h: function () { return evH; }, foot: function () { return handle.view3d._foot === true; }, placed: function () { if (V) { studied.place(); if (studied.moved()) soon(); } }
    }, drawn = ed3Make(ctx, host), studied = ei3Make(ctx, host, drawn);

    function W() { return ctx.W(); }
    function src() { var S = ctx.src(); return S && S.n ? S : null; }
    // With the Compare menu, or with series a page put beside the chart itself (setCompare).
    function canCompare() { return !!ctx.TB().cmp || !!ctx.compares().length; }
    function own3d(W1) { var out = {}, k; for (k in W1) if (k.slice(0, 3) === "e3_") out[k.slice(3)] = W1[k]; return out; }
    var told = "";
    function tell() { var v = panel ? which : ""; if (v !== told) { told = v; ctx.emit("view3d", { view: v }); } }
    // The bars in view, as the first and last index of the bars as they came (a chart of bricks counts its own).
    function span(S) {
      var v = ctx.view(), a = ctx.timeAt(v.from), b = ctx.timeAt(v.to), i0 = 0, i1 = S.n - 1;
      if (evOk(a) && evOk(b)) { i0 = evH.atOrAfter(S.t, S.n, a); i1 = evH.atOrBefore(S.t, S.n, b); }
      i0 = Math.max(0, Math.min(i0, S.n - 1)); i1 = Math.max(0, Math.min(i1, S.n - 1));
      if (i1 - i0 < 1) { i0 = Math.max(0, i1 - 1); i1 = Math.min(S.n - 1, i0 + 1); }
      return [i0, i1];
    }
    // The short dates along the axis: the time of day within two days, the day within about fourteen months, else the month.
    function dates(t, step) {
      var long = t.length ? t[t.length - 1] - t[0] : 0, tz = handle.getZone && handle.getZone() || "UTC", loc = ctx.o().locale || "en", out = [], k, f;
      var kind = step < 0.9 * 864e5 && long < 2.5 * 864e5 ? "hm" : long < 430 * 864e5 ? "d" : "m", key = loc + tz + kind;
      f = fmts[key];
      if (!f) {
        var q = kind === "hm" ? { hour: "2-digit", minute: "2-digit" } : kind === "d" ? { month: "short", day: "numeric" } : { month: "short", year: "2-digit" };
        q.timeZone = tz;
        try { f = new Intl.DateTimeFormat(loc, q); } catch (e) { q.timeZone = "UTC"; f = new Intl.DateTimeFormat("en", q); }
        fmts[key] = f;
      }
      for (k = 0; k < t.length; k++) out.push(f.format(new Date(t[k])));
      return out;
    }
    function longDate(t, step) { return ctx.dateText(t, step < 0.9 * 864e5 ? "shortT" : "short"); }
    function longDates(t, step) { var out = []; for (var k = 0; k < t.length; k++) out.push(longDate(t[k], step)); return out; }
    function pct(v) { return evH.fmtPct(v, Math.abs(v) >= 1000 ? 0 : Math.abs(v) >= 100 ? 1 : 2, ctx.o().locale, true); }
    function compact(v) { return evH.compact(v, ctx.o().locale); }
    // The footprint's width for a chart much wider than high, in the 3D chart's units (2 is a square chart's).
    function wide() { var w = ctx.stage.clientWidth || 640, h = ctx.stage.clientHeight || 400; return evH.clamp(1.6 * w / Math.max(120, h - 70), 1.8, 5); }

    // Its height, so that a chart about as high as wide (a phone, the workspace) is filled too.
    function high(least) { var w = ctx.stage.clientWidth || 640, h = ctx.stage.clientHeight || 400; return evH.clamp(0.8 * wide() * (h - 110) / Math.max(120, w - 90), least, 2.4); }

    // ---- the three pictures: each sets the 3D chart's options and grid ----
    // What stands on the chart at a price: { marks, links, levels, sig }, times still as times.
    function scene() {
      var P = ctx.page(), more = ctx.ask("scene"), pal = ctx.pal(), out = { marks: [], links: [], levels: [] }, k, j, n, s = [];
      for (k = 0; k < P.markers.length; k++) { var m = P.markers[k]; out.marks.push({ t: m.t, price: m.price, dir: m.side === "buy" ? 1 : m.side === "sell" ? -1 : 0, text: m.text }); }
      for (k = 0; k < P.lines.length; k++) {
        var ln = P.lines[k], t = ctx.lineText(ln);
        out.levels.push({ price: ln.price, text: t, tag: ctx.priceText(ln.price), color: ln.color || (ln.kind === "stop" ? pal.fall : ln.kind === "target" ? pal.rise : ln.kind === "entry" || ln.kind === "alert" ? pal.accent : pal.muted) });
      }
      for (k = 0; k < more.length; k++) for (n in out) for (j = 0; more[k][n] && j < more[k][n].length; j++) out[n].push(more[k][n][j]);
      for (k = 0; k < out.marks.length; k++) s.push(out.marks[k].t, out.marks[k].price, out.marks[k].dir, out.marks[k].text);
      for (k = 0; k < out.levels.length; k++) s.push(out.levels[k].price, out.levels[k].text, out.levels[k].color);
      out.sig = s.join(",") + "/" + out.links.length;
      return out;
    }
    // The candle of K that holds time t, or -1.
    var at0 = null;
    function colOf(S, K, at, t) {
      if (!(t >= S.t[at[0]]) || t > S.t[at[1]] + S.step * 1.5) return -1;
      var bar = evH.atOrBefore(S.t, S.n, t), lo = 0, hi = K.t.length - 1, b = S.t[bar];
      while (lo < hi) { var m = (lo + hi) >> 1; if (K.t[m] >= b) hi = m; else lo = m + 1; }
      return lo;
    }
    // The same for the candles K (each named by its last bar's time) of the bars at[0] to at[1].
    function placed(S, K, at) {
      var X = scene(), out = { marks: [], links: [], levels: [], texts: {} }, k;
      function col(t) { return colOf(S, K, at, t); }
      at0 = at;
      for (k = 0; k < X.marks.length; k++) {
        var m = X.marks[k], c = col(m.t);
        if (c < 0) continue;
        out.marks.push({ col: c, value: evOk(m.price) ? m.price : K.c[c], dir: m.dir });
        (out.texts[c] = out.texts[c] || []).push([m.dir > 0 ? W().buy : m.dir < 0 ? W().sell : W().note, m.text || (evOk(m.price) ? ctx.priceText(m.price) : "")]);
      }
      for (k = 0; k < X.links.length; k++) { var l = X.links[k], a = col(l.t), b = col(l.t2); if (a >= 0 && b >= 0) out.links.push({ col: a, value: l.price, col2: b, value2: l.price2, up: l.up }); }
      for (k = 0; k < X.levels.length; k++) out.levels.push({ value: X.levels[k].price, text: X.levels[k].text, price: X.levels[k].tag, color: X.levels[k].color, solid: X.levels[k].solid });
      return out;
    }
    function drawPrice(S, at) {
      var w = ctx.stage.clientWidth || 640, max = evH.clamp(Math.floor(w / 6), 40, 190), run = handle.view3d._run, K = run ? evRunning(S, run, max) : evCandles(S, at[0], at[1], max), W1 = W(), P = placed(S, K, at), plan;
      cur = K;
      drawn.fresh();
      plan = studied.plan(S, K, at, high(1.4));
      K.on = P;
      if (run) evToCome(K, run);
      note = !S.hasOHLC ? W1.v3Closes : K.size > 1 ? evFill(W1.v3Joined, { n: evH.fmtNum(K.size, 0, ctx.o().locale) }) : "";
      set({
        home: { yaw: -0.32, pitch: 0.24 }, tone: S.hasOHLC ? "" : "accent", value: function (v) { return ctx.priceText(v); }, tick: tickPrice,
        cell: function (r, j) {
          var up = K.c[j] - (S.hasOHLC ? K.o[j] : j ? K.c[j - 1] : K.c[j]);
          return { head: longDate(K.t[j], S.step), value: ctx.priceText(K.c[j]), dir: up, more: (S.hasOHLC ? [[W1.o, ctx.priceText(K.o[j])], [W1.h, ctx.priceText(K.h[j])], [W1.l, ctx.priceText(K.l[j])], [W1.c, ctx.priceText(K.c[j])]] : []).concat((P.texts[j] || []).slice(0, 4), studied.rows(j)) };
        }
      }, {
        form: S.hasOHLC ? "candles" : "ribbons", fit: true, marks: P.marks, links: P.links, levels: P.levels, z: [K.c], o: K.o, h: K.h, l: K.l, x: wide(), depth: S.hasOHLC ? 0.28 : 0.4, tall: plan.tall, below: plan.below, room: plan.room, top: plan.top, axis: run ? run.axis : null,
        cols: dates(K.t, S.step), colsLong: longDates(K.t, S.step), rows: ["\u00a0"], rowsLong: [ctx.chartName()], title: ctx.chartName(), rowName: W1.v3Price, colName: W1.date
      });
    }
    function tickPrice(v) {
      var o = ctx.o(), t = V && V._state().geo.ticks;
      if (typeof o.price === "function") return String(o.price(v, { axis: true, step: t ? t.step : 0 }));
      return evH.fmtNum(v, t ? Math.min(8, evH.decimalsOf(t.step)) : 2, o.locale);
    }
    function tickPct(v) { var t = V && V._state().geo.ticks; return evH.fmtPct(v, t && t.step < 1 ? 1 : 0, ctx.o().locale, v !== 0); }
    function drawCompare(S, at) {
      var list = [{ name: ctx.chartName(), t: S.t, c: S.c, color: ctx.pal().accent }], C = ctx.compares(), pal = ctx.pal(), k, W1 = W();
      for (k = 0; k < C.length; k++) list.push({ name: C[k].name, t: C[k].raw.t, c: C[k].raw.c, color: C[k].color || pal.cmp[k % pal.cmp.length] });
      var G = evGroups(at[0], at[1], 110), t = [], rows, z = [], names = [], colors = [];
      for (k = 0; k < G.length; k++) t.push(S.t[k ? G[k][1] : G[k][0]]);
      rows = evRibbons(list, t, S.step * G.size);
      cur = { t: t, rows: rows };
      for (k = 0; k < rows.length; k++) { z.push(rows[k].z); names.push(rows[k].name); colors.push(rows[k].color); }
      note = "";
      set({
        home: { yaw: -0.45, pitch: 0.38 }, tone: "", value: pct, tick: tickPct,
        cell: function (r, j) { return { head: names[r] + " \u00b7 " + longDate(t[j], S.step) }; }
      }, {
        form: "ribbons", z: z, colors: colors, x: wide() * 0.94, depth: Math.min(1.7, 0.3 + 0.32 * z.length), tall: high(1.3), rows: names, rowsLong: names,
        cols: dates(t, S.step), colsLong: longDates(t, S.step), title: evFill(W1.v3CmpTitle, { name: ctx.chartName(), date: longDate(t[0], S.step) }), colName: W1.date
      });
    }
    function drawVolume(S, at) {
      var small = (ctx.stage.clientWidth || 640) < 520, P = evVolume(S, at[0], at[1], small ? 12 : 16, small ? 24 : 36), W1 = W(), rows = [], long = [], b, lo;
      cur = P;
      if (!P) { set({}, { z: [] }); return; }
      for (b = 0; b < P.z.length; b++) {
        lo = P.lo + (P.z.length - 1 - b) * P.step;
        rows.push(ctx.priceText(lo + P.step / 2));
        long.push(ctx.priceText(lo) + " \u2013 " + ctx.priceText(lo + P.step));
      }
      note = W1.v3VolNote;
      set({
        home: { yaw: -0.4, pitch: 0.52 }, mode: volMode, tone: "accent", value: compact, tick: null,
        cell: function (r, j) { return { head: long[r], value: compact(P.z[r][j]), more: [[W1.date, P.size > 1 ? longDate(P.t0[j], S.step) + " \u2013 " + longDate(P.t[j], S.step) : longDate(P.t[j], S.step)]] }; }
      }, {
        z: P.z, x: wide() * 0.9, depth: 1.4, tall: high(1.25), rows: rows, rowsLong: long, cols: dates(P.t, S.step), colsLong: longDates(P.t, S.step),
        title: evFill(W1.v3VolTitle, { name: ctx.chartName() }), rowName: W1.v3Price, colName: W1.date
      });
    }
    // Options first, so that the grid's first drawing already has them; the picture's first angle only when it is another
    // picture than before, so that a new price does not turn the chart back.
    var shown = "", volMode = "bars";
    function set(part, grid) {
      var W1 = W(), S = src(), views = [{ id: "price", text: W1.v3Price, tip: W1.v3PriceTip, icon: "candles" }];
      if (canCompare()) views.push({ id: "compare", text: W1.compare, tip: W1.v3CmpTip, icon: "ribbons" });
      views.push({ id: "volume", text: W1.volumeW, tip: S && S.hasVol ? W1.v3VolTip : W1.v3NoVol, icon: "volume", off: !(S && S.hasVol) });
      part.views = views; part.view = which; part.viewsLabel = W1.v3Views;
      part.source = note ? { text: note } : null;
      V.setOptions(part);
      V.setGrid(grid);
      if (shown !== which) { shown = which; if (part.home) V.setView({ yaw: part.home.yaw, pitch: part.home.pitch, zoom: 1 }); }
    }
    // What the picture depends on, as a text: drawn again only when it changes.
    function state(S, at) {
      var C = ctx.compares(), k, s = [which, S.n, S.t[S.n - 1], S.c[S.n - 1], at[0], at[1], S.step, S.hasOHLC, S.hasVol, ctx.stage.clientWidth, ctx.stage.clientHeight, ctx.chartName(), ctx.o().locale].join("|");
      if (which === "price") s += "|" + scene().sig + studied.sig();
      for (k = 0; which === "compare" && k < C.length; k++) s += "|" + C[k].name + C[k].raw.t.length + "," + C[k].raw.c[C[k].raw.c.length - 1];
      return s;
    }
    function draw() {
      timer = 0;
      if (!panel) return;
      place();
      var S = src(), at, s;
      if (!S) { sig = ""; note = ""; set({}, { z: [] }); return; }
      if ((which === "volume" && !S.hasVol) || (which === "compare" && !canCompare())) { which = "price"; tell(); }
      var run = handle.view3d._run;
      at = run ? [run.i0, Math.min(run.i1, S.n - 1)] : span(S);
      s = state(S, at) + (run ? run.axis : "");
      if (s !== sig) {
        sig = s;
        if (which === "volume") drawVolume(S, at); else if (which === "compare") drawCompare(S, at); else drawPrice(S, at);
      }
      invite.hidden = !(which === "compare" && !ctx.compares().length);
      studied.place();
    }
    // ---- the events "crosshair" and "click", as the flat chart sends them ----
    // The bar that column j of the picture ends with: [its index on the chart, its values]. In the picture of the price they are the
    // candle's as it is drawn: of all its bars where several are joined, with the change since the candle before.
    function barOf(j) {
      var S = src(), K = which === "price" ? cur : null, t = cur && j >= 0 ? cur.t[j] : NaN, D = ctx.D(), i, v, k, g;
      if (!S || !evOk(t) || !D.n) return null;
      i = evH.clamp(Math.round(ctx.indexAtTime(t)), 0, D.n - 1);
      v = ctx.valuesAt(i);
      if (v && K && K.size > 1) {
        if (S.hasOHLC) { v.o = K.o[j]; v.h = K.h[j]; v.l = K.l[j]; }
        v.c = K.c[j];
        v.change = j ? K.c[j] - K.c[j - 1] : NaN; v.pct = j && K.c[j - 1] ? (K.c[j] / K.c[j - 1] - 1) * 100 : NaN;
        for (g = K.groups[j], k = g[0], v.v = NaN; k <= g[1]; k++) if (S.v && evOk(S.v[k])) v.v = (evOk(v.v) ? v.v : 0) + S.v[k];
      }
      return v ? [i, v] : null;
    }
    var pointed = false;
    function point(h) {
      var b = h ? barOf(h.col) : null;
      if (!b && !pointed) return;
      pointed = !!b;
      ctx.emit("crosshair", b ? b[0] : -1, b ? b[1] : null);
    }
    // hit: a drawing, one of the page's markers, or the candle, as src/chart-ext.js names them on the flat chart. x and y are on the 3D drawing.
    function click(e) {
      var b = barOf(e.col), v = b && b[1], S = src(), g = V._state(), price = which === "price", d = price ? drawn.under(e, e.by === "touch") : null, P = ctx.page().markers, k, m, c, q, hit = { kind: "none" };
      if (!S) return;
      if (d) hit = { kind: "drawing", id: d.id, type: d.type };
      else if (price && v) hit = { kind: "bar", index: b[0], time: v.t, open: v.o, high: v.h, low: v.l, close: v.c };
      for (k = 0; !d && price && g.CAM && k < P.length; k++) {
        m = P[k]; c = colOf(S, cur, at0, m.t);
        if (c < 0) continue;
        q = ed3Show(g.CAM, g.geo.colX[c], (evOk(m.price) ? m.price : cur.c[c]) * g.geo.ky, 0);
        if (Math.abs(q[0] - e.x) < 12 && Math.abs(q[1] + (m.side === "buy" ? 9 : m.side === "sell" ? -9 : 0) - e.y) < 12) hit = { kind: "marker", series: null, index: evH.atOrBefore(ctx.D().t, ctx.D().n, m.t), time: m.t };
      }
      q = price ? drawn.priceAt(e) : null;
      ctx.emit("click", { x: e.x, y: e.y, by: e.by, area: v || evOk(q) ? "plot" : "", pane: price ? "price" : null, index: b ? b[0] : -1, time: v ? v.t : null, price: evOk(q) ? q : v && price ? v.c : null, hit: hit });
    }
    function soon() { if (panel && !timer) timer = ctx.later(draw, 60); }

    // ---- the panel, over the flat chart's own place ----
    function place() {
      var s = ctx.stage, st = panel.style;
      // The stage can move into a row of its own meanwhile (src/chart-trade.js), or out of it.
      if (s.nextSibling !== panel) s.parentNode.insertBefore(panel, s.nextSibling);
      st.left = (s.offsetLeft || 0) + "px"; st.top = (s.offsetTop || 0) + "px";
      st.width = (s.offsetWidth || 640) + "px"; st.height = (s.offsetHeight || 400) + "px";
    }
    function open(x) {
      if (x === "price" || x === "compare" || x === "volume") which = x;
      if (panel) { sig = ""; draw(); tell(); return; }
      var W1 = W(), o = ctx.o(), host, b, L = typeof o.labels3d === "function" ? o.labels3d() : o.labels3d;
      panel = ctx.mk("div", "ec-v3", null);
      ctx.attr(panel, "role", "region");
      ctx.attr(panel, "aria-label", evFill(W1.v3Region, { name: ctx.chartName() }));
      host = ctx.mk("div", "ec-v3-host", panel);
      invite = ctx.mk("div", "ec-v3-invite", panel);
      invite.hidden = true;
      ctx.mk("span", "", invite).textContent = W1.v3Invite;
      b = ctx.mk("button", "ec-btn ec-v3-choose", invite);
      b.type = "button";
      b.textContent = W1.v3Choose;
      ctx.on(b, "click", function () { var c = ctx.TB().cmp; if (c) c.click(); });
      place();
      // The flat chart stays as it is underneath, out of sight and out of the keyboard's way.
      ctx.hideCross();
      ctx.stage.style.visibility = "hidden";
      ctx.root.classList.add("ec-3d");
      V = e3Create(host, {
        credit: o.credit || null,
        height: "fill", theme: "site", layer: studied.layer, locale: o.locale || "en", labels: L || own3d(W1), fit: "view", dist: 10, narrow: 720, wheel: o.wheel === "ctrl" || o.wheel === "off" ? o.wheel : "zoom",
        picture: function () { var c = ctx.credits(); return [c[0]].concat(c[1] || []).filter(Boolean).join(" \u00b7 "); }
      });
      offs.push(V.on("view", function (id) { which = id; sig = ""; draw(); tell(); ctx.announce(id === "price" ? W().v3PriceTip : id === "volume" ? W().v3VolTip : W().v3CmpTip); }));
      offs.push(V.on("options", function (x) { if (x.mode) volMode = x.mode; }));
      offs.push(V.on("hover", point));
      offs.push(V.on("click", click));
      offs.push(handle.on("range", soon));
      ctx.on(panel, "keydown", function (e) { if (e.key === "Escape" && !e.defaultPrevented) { e.preventDefault(); e.stopPropagation(); if (!studied.step()) close(true); } });
      if (ctx.win.ResizeObserver) { ro = new ctx.win.ResizeObserver(soon); ro.observe(ctx.stage); }
      sig = ""; shown = "";
      drawn.on(V._parts.stage);
      draw();
      ctx.refreshToolbar();
      tell();
    }
    function close(focus) {
      if (!panel) return;
      if (timer) { ctx.unlater(timer); timer = 0; }
      if (ro) { ro.disconnect(); ro = null; }
      for (var k = 0; k < offs.length; k++) offs[k]();
      offs = [];
      drawn.off();
      studied.off();
      V.destroy();
      if (panel.parentNode) panel.parentNode.removeChild(panel);
      panel = invite = V = null;
      ctx.stage.style.visibility = "";
      ctx.root.classList.remove("ec-3d");
      point(null);
      ctx.want(true); // the time left in the last bar stood still meanwhile
      ctx.refreshToolbar();
      tell();
      if (focus) { var b = ctx.stage.querySelector ? ctx.stage.querySelector(".ec-v3-btn") : null; if (b && b.focus) b.focus(); }
    }
    handle.view3d = {
      open: open, close: function () { close(false); }, toggle: function () { if (panel) close(false); else open(); }, isOpen: function () { return !!panel; },
      _run: null, _draw: draw, // a period drawn bar by bar (evRunning()), and the picture drawn anew at once
      _foot: false, // true: the volume at the foot of the prices is a strip under the candles (for whoever asks for it)
      view: function () { return which; }, chart: function () { return V; }, _data: function () { return cur; }, _indicators: function () { return studied._of(); }
    };
    // The toolbar's buttons that work on the flat chart alone rest while it is out of sight.
    var REST = ["type", "replay", "log", "pct", "auto", "save", "reset"];
    // What has the focus or lies open over the chart closes itself: a menu, a dialog, the buttons over a drawing, a note being typed.
    function owns(t) { return !!ctx.openMenu() || !!(t && t.closest && ctx.root.contains(t) && t.closest(".ec-ovl,.ecv-dlg,.ec-shr,.ec-dbar,.ec-note-in,.ec-mv")); }
    return {
      data: function () { soon(); },
      // R8-faults: Escape with the focus outside the picture (the button that opened it, or nowhere) too.
      escape: function (t) { if (!panel || panel.contains(t) || owns(t)) return false; if (!studied.step()) close(true); return true; },
      inds: function () { soon(); }, // indicators added, changed, or worked out at last
      // An indicator added, changed or removed over another picture is seen in that of the price.
      event: function (name, a) { if (panel && name === "options" && a && a.indicators && which !== "price") host.toPrice(); },
      rescene: function () { soon(); }, // other markers, lines, orders, positions or fills
      colors: function () { if (panel) ctx.later(function () { if (V) { sig = ""; V.setOptions({ theme: "site" }); soon(); } }, 0); },
      options: function (part) { if (panel && part && "volume" in part) soon(); if (panel && ("labels" in part || "locale" in part || "name" in part)) { sig = ""; soon(); } },
      refresh: function () {
        if (!panel) return;
        var TB = ctx.TB(), k, ax = TB.ax || [];
        for (k = 0; k < REST.length; k++) if (TB[REST[k]]) TB[REST[k]].disabled = true;
        for (k = 0; k < ax.length; k++) if (!ax[k].ec3d) ax[k].disabled = true; // ec3d: a button that works here too
        drawn.check();
        soon();
      },
      close: function () { close(false); }
    };
  }
};

export { evAddon, evGroups, evCandles, evRibbons, evVolume, evAt, EV_WORDS };
