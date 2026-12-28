// The free chart library for developers, "bring your own data": the site's own chart engine (src/chart-engine.js)
// for other websites' prices. Another site includes one file, https://exchanges.com/lib/v1/exchanges-chart.js (or
// .min.js, or the ES module .mjs), and draws its own bars with five lines:
//
//   var chart = ExchangesChart.create("#chart", { name: "ACME / USD" });
//   chart.setData([{ time: "2026-12-15", open: 101, high: 105, low: 100, close: 104, volume: 1800 }, ...]);
//   chart.update({ time: "2026-12-16", close: 104.6 });   // a live tick: same time replaces, newer appends
//
// Plain ES5 like the engine (var, function, no arrow functions, classes or template strings). Nothing here touches
// window or document when the file is loaded, so node imports it for the tests (test/chart-lib.mjs). scripts/build.mjs
// packs this file, the engine and the indicator maths of src/series-view.js into public/lib/v1/ (UMD as
// window.ExchangesChart, an ES module, a minified copy, the stylesheet and the TypeScript types of src/chart-lib.d.ts).
// The engine is not forked: create() makes an ordinary engine chart (ecCreate) and wraps its handle.
//
// What this file adds to the engine:
//   1  bars in the forms developers have: rows { time, open, high, low, close, volume } (time in Unix seconds, Unix
//      milliseconds, an ISO 8601 text, a Date or { year, month, day }), tuples [time, open, high, low, close, volume],
//      the engine's own columns { t, o, h, l, c, v } (eclColumns, eclTime)
//   2  live data: update(bar) (same time replaces the last bar, a newer one is appended) and tick(price) (a trade
//      added to the bar of the current interval), merged per animation frame so that a fast feed is drawn once a frame
//   3  intervals from 1 minute to months (eclRes): the engine's intraday mode follows them, and the bars of tick()
//      start where each interval starts in the chart's time zone
//   4  a datafeed adapter: { getBars(params) -> Promise of bars, subscribe(onBar, params) -> unsubscribe }, which
//      loads the history, streams, and loads older bars when the reader scrolls to the start; an interval menu in the
//      chart's toolbar when the feed (or the options) list intervals. Without a datafeed the longer intervals of that menu
//      are made from the bars handed in (the engine's section 19): 1-minute bars as 5 minutes, hours, days, weeks ...
//   5  themes: "light", "dark", "auto" or brand tokens (background, text, muted, grid, up, down, accent, font), set as
//      the engine's --ec-* properties on the chart, which its canvas reads too
//   6  the mark "Charts by Exchanges.com" (src/chart-mark.js), a link home in a corner of every chart, which nothing takes
//      away; brand adds the page's own name above it, for everybody since 1.14.0 (licenceKey is kept and needed for nothing)
//   7  a made-up random-walk datafeed (randomWalkFeed) for trying the library without data; never real prices
//   8  (1.1) the developer's extension points of src/chart-ext.js, passed on by every chart: addSeries, addPane, attach
//      (primitives), getPriceRange and setPriceRange, the events "click", "scale" and "drawing", and
//      ExchangesChart.registerIndicator; the whole chart as one object to keep and put back (getState, setState)
//   9  (1.1) ready-made datafeeds, ExchangesChart.feeds (src/chart-feeds.js): for a server that speaks the public HTTP
//      format, for callback-style client code, for a WebSocket and for polling. A datafeed may now also have ready(),
//      resolveSymbol(), searchSymbols() and getMarks(): the chart then takes the symbol's name, price format and
//      intervals from it, offers a symbol search in its toolbar, and shows the feed's marks as markers. With the add-on
//      exchanges-chart.events, getEvents() gives a company's earnings, dividends and splits (src/chart-events.js)
//
// None of this reads or sends any market data of the site: the library has no address of the site's data in it.

import { ecAddon, ecCreate, ecLabels, ecWords, ecZone, ecOffset, ecSync, ecRgb, ecFmtNum, ecIndList } from "./chart-engine.js";
// R5-data: the interval maths the engine uses.
import { eciRes, eciResOf, eciCan, eciName, eciRoom, eciUtcDays } from "./chart-time.js";
// R5-trade: trading from the chart
import { ecrAddon, ecrSimulator } from "./chart-trade.js";
// R5-ext: the developer's extension points and the datafeeds
import { ecpAddon, ecpRegisterIndicator, ecpIndicators, ecpTables, ecpUseTime } from "./chart-ext.js";
import { ecuFeeds } from "./chart-feeds.js";

// The version, as semantic versioning has it: a fix raises the third number, an addition the second, and a change that
// would break a page's code the first (and the folder: /lib/v2/). scripts/build.mjs reads this line.
var ECL_VERSION = "1.14.0";
// The library's stylesheet (public/chart.css and src/chart-lib.css), handed in by the build (eclUseCss); injected once
// per page into <head> unless the page asks not to (options.css false) because it links /lib/v1/exchanges-chart.css.
var eclCss = "";
function eclUseCss(text) { eclCss = String(text || ""); }
// An add-on file's own rules (exchanges-chart.trading), also when a chart is already on the page.
var eclCssIn = []; // the copies in shadow roots
// A hold that does not keep its thing in memory, where the browser has one (all since 2021): the two lists of this file
// must not keep a chart, or a web component, that the page has dropped. eclEach() goes through what is still there.
function eclWeak(x) { return typeof WeakRef === "function" ? new WeakRef(x) : { deref: function () { return x; } }; }
function eclEach(list, fn) { for (var i = list.length - 1; i >= 0; i--) { var x = list[i].deref(); if (x) fn(x, i); else list.splice(i, 1); } }
function eclAddCss(text) {
  eclCss += String(text || "");
  var el = typeof document !== "undefined" && document.getElementById("exchanges-chart-css");
  if (el) el.textContent = eclCss;
  eclEach(eclCssIn, function (st) { st.textContent = eclCss; });
}
// Puts the stylesheet in the page once, unless options.css is false (eclCreate, and eclSurface of src/chart-lib-3d.js).
// A chart inside a shadow root (a web component) gets a copy in that root: the page's own sheets stop at its edge.
function eclPageCss(doc, options, el) {
  if (options.css === false || !eclCss || !doc || !doc.createElement) return;
  var root = el && el.getRootNode ? el.getRootNode() : doc, into = root !== doc && root.host ? root : doc.head || (doc.getElementsByTagName ? doc.getElementsByTagName("head")[0] : null);
  if (into !== root) root = doc;
  if (!into || (root.getElementById && root.getElementById("exchanges-chart-css"))) return;
  var st = doc.createElement("style");
  st.id = "exchanges-chart-css";
  if (typeof options.nonce === "string" && options.nonce) st.setAttribute("nonce", options.nonce);
  st.textContent = eclCss;
  into.appendChild(st);
  if (root !== doc) eclCssIn.push(eclWeak(st));
}
// ExchangesChart.surface(): the 3D file (src/chart-lib-3d.js) hands its maker over when it is loaded.
var eclSurfaceMake = null;
function eclUseSurface(f) { eclSurfaceMake = f; }

// ======================================================================================================================
// 1. Times and bars
// ======================================================================================================================

function eclOk(x) { return typeof x === "number" && isFinite(x); }
function eclNum(x) { if (x === null || x === undefined || x === "" || typeof x === "boolean") return NaN; x = +x; return isFinite(x) ? x : NaN; }
function eclHas(o, k) { return o != null && Object.prototype.hasOwnProperty.call(o, k) && o[k] !== undefined && o[k] !== null; }
function eclPick(o, keys) { for (var i = 0; i < keys.length; i++) if (eclHas(o, keys[i])) return o[keys[i]]; return undefined; }

function eclList(x) { return Object.prototype.toString.call(x) === "[object Array]"; }

// A time as Unix milliseconds, NaN when it cannot be read. Numbers under 1e11 in size are seconds (1e11 seconds is the
// year 5138; 1e11 milliseconds is March 1973, so millisecond times from before 1973 must be given as dates or texts).
// From 1e14 a number is microseconds, from 1e17 nanoseconds (1.12.3: the stamps of some feeds, which were read as
// milliseconds of a year no calendar has, and stopped every later bar), and from 1e20 it is no time.
// A text of digits is a number. "2026-12-16" is midnight UTC that day; "2026-12-16T09:30", with or without seconds and
// fractions, is UTC unless it ends in Z or an offset (+09:00, -0500): never the browser's own zone, which would move
// every bar by the reader's offset. Other texts go to Date.parse. A Date, or { year, month (1-12), day }, too.
// A date that the calendar does not have ("2026-02-30", "T25:00", month 14) cannot be read: it was read as the days after
// (2 March). Nor can a time beyond what a Date holds, as a text or an object of a year past 275760 gives: it went in and
// stopped every picture.
var ECL_ISO = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,9}))?)?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?$/i;
function eclDay(y, m, d) { return m >= 1 && m <= 12 && d >= 1 && new Date(Date.UTC(y, m - 1, d)).getUTCDate() === d; }
function eclTime(x) { var t = eclTime0(x); return t >= -8.64e15 && t <= 8.64e15 ? t : NaN; }
function eclTime0(x) {
  if (x === null || x === undefined || x === "" || typeof x === "boolean") return NaN;
  if (typeof x === "number") { var a = Math.abs(x); return a < 1e11 ? x * 1000 : a < 1e14 ? x : a < 1e17 ? x / 1e3 : a < 1e20 ? x / 1e6 : NaN; }
  if (typeof x === "string") {
    var s = x.trim(), m;
    if (/^-?\d+(\.\d+)?$/.test(s)) return eclTime0(+s);
    if ((m = ECL_ISO.exec(s))) {
      var ms = m[7] ? Math.round(+("0." + m[7]) * 1000) : 0;
      var t = Date.UTC(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0, m[6] ? +m[6] : 0, ms);
      if (!eclDay(+m[1], +m[2], +m[3]) || +m[5] > 59 || +m[6] > 59 || (+m[4] > 23 && !(+m[4] === 24 && !+m[5] && !+m[6] && !ms))) return NaN;
      if (m[8] && m[8].toUpperCase() !== "Z") {
        var z = m[8].replace(":", ""), sign = z.charAt(0) === "-" ? -1 : 1, hh = +z.slice(1, 3), mm = z.length > 3 ? +z.slice(3, 5) : 0;
        t -= sign * (hh * 60 + mm) * 6e4;
      }
      return t;
    }
    var p = Date.parse(s);
    return isFinite(p) ? p : NaN;
  }
  if (typeof x === "object") {
    if (typeof x.getTime === "function") { var g = x.getTime(); return isFinite(g) ? g : NaN; }
    if (eclHas(x, "year") && eclHas(x, "month") && eclHas(x, "day")) return eclDay(+x.year, +x.month, +x.day) ? Date.UTC(+x.year, +x.month - 1, +x.day) : NaN;
  }
  return NaN;
}

// One bar in any of the forms above as { t, o, h, l, c, v } (NaN for what it lacks); a bare number is a close with no
// time. Rows may name their fields long (time, open, high, low, close, volume) or short (t, o, h, l, c, v); a row with
// value or price and no close is a line's point.
var ECL_FIELDS = [["time", "t", "timestamp", "date"], ["open", "o"], ["high", "h"], ["low", "l"], ["close", "c", "value", "price"], ["volume", "v"]];
function eclRow(r) {
  var out = { t: NaN, o: NaN, h: NaN, l: NaN, c: NaN, v: NaN };
  if (r === null || r === undefined) return out;
  if (typeof r === "number" || typeof r === "string") { out.c = eclNum(r); return out; }
  if (eclList(r)) {
    out.t = eclTime(r[0]);
    if (r.length === 2) out.c = eclNum(r[1]);
    else { out.o = eclNum(r[1]); out.h = eclNum(r[2]); out.l = eclNum(r[3]); out.c = eclNum(r[4]); out.v = eclNum(r[5]); }
    return out;
  }
  out.t = eclTime(eclPick(r, ECL_FIELDS[0]));
  out.o = eclNum(eclPick(r, ECL_FIELDS[1]));
  out.h = eclNum(eclPick(r, ECL_FIELDS[2]));
  out.l = eclNum(eclPick(r, ECL_FIELDS[3]));
  out.c = eclNum(eclPick(r, ECL_FIELDS[4]));
  out.v = eclNum(eclPick(r, ECL_FIELDS[5]));
  return out;
}

// Bars in any form as the engine's columns { t: [ms], o, h, l, c, v }, with skipped: how many could not be read (no
// time or no close). Columns may be given as { t, o, h, l, c, v } or { time, open, high, low, close, volume } with
// times in any form above; a list holds rows or tuples. The engine sorts the bars and keeps the later of two with the
// same time.
function eclColumns(input) {
  var out = { t: [], o: [], h: [], l: [], c: [], v: [], skipped: 0 }, i, n;
  if (!input) return out;
  if (eclList(input)) {
    for (i = 0; i < input.length; i++) {
      var b = eclRow(input[i]);
      if (!eclOk(b.t) || !eclOk(b.c)) { out.skipped++; continue; }
      out.t.push(b.t); out.o.push(b.o); out.h.push(b.h); out.l.push(b.l); out.c.push(b.c); out.v.push(b.v);
    }
    return out;
  }
  if (typeof input === "object") {
    var T = input.t || input.time, O = input.o || input.open, H = input.h || input.high, L = input.l || input.low, C = input.c || input.close || input.value, V = input.v || input.volume;
    n = T && C ? Math.min(T.length, C.length) : 0;
    for (i = 0; i < n; i++) {
      var t = eclTime(T[i]), c = eclNum(C[i]);
      if (!eclOk(t) || !eclOk(c)) { out.skipped++; continue; }
      out.t.push(t); out.c.push(c);
      out.o.push(O ? eclNum(O[i]) : NaN); out.h.push(H ? eclNum(H[i]) : NaN); out.l.push(L ? eclNum(L[i]) : NaN); out.v.push(V ? eclNum(V[i]) : NaN);
    }
  }
  return out;
}

// R6-frames: the same for the chart itself, straight into the columns it keeps (Float64Array), with room behind them for live
// bars, so that a history is copied once: for bars as nearly every page has them, columns or rows whose times and closes
// are numbers. Null for anything else, or at the first bar that is: eclColumns then reads them with care. The result is
// the same bars either way (test/chart-lib.mjs compares them).
function eclMine(input) {
  if (typeof Float64Array === "undefined" || !input || typeof input !== "object") return null;
  var isList = eclList, F = ["t", "o", "h", "l", "c", "v"], K = [], G = [], out = { skipped: 0, own: true }, rows = isList(input), n, i, j, k;
  if (rows) {
    var r0 = input[0], tuple = isList(r0), rest = [];
    n = input.length;
    if (!n || !r0 || typeof r0 !== "object") return null;
    for (k = 0; k < 6; k++) {
      var at = !tuple ? undefined : r0.length === 2 ? (k === 0 ? 0 : k === 4 ? 1 : undefined) : k < r0.length ? k : undefined;
      if (!tuple) for (j = ECL_FIELDS[k].length - 1; j >= 0; j--) if (eclHas(r0, ECL_FIELDS[k][j])) at = ECL_FIELDS[k][j];
      K.push(at);
    }
    if (!tuple) for (k = 0; k < 6; k++) for (j = 0; j < ECL_FIELDS[k].length; j++) if (ECL_FIELDS[k][j] !== K[k]) rest.push(ECL_FIELDS[k][j]);
  } else {
    var A = [input.t || input.time, input.o || input.open, input.h || input.high, input.l || input.low, input.c || input.close || input.value, input.v || input.volume];
    n = A[0] && A[4] ? Math.min(A[0].length, A[4].length) : 0;
    for (k = 0; k < 6; k++) { if (A[k] && !isList(A[k]) && !A[k].BYTES_PER_ELEMENT) return null; K.push(A[k] ? k : undefined); }
  }
  if (!n || K[0] === undefined || K[4] === undefined) return null;
  for (k = 0; k < 6; k++) if (K[k] !== undefined) {
    var own = new Float64Array(eciRoom(n)), col = own.subarray(0, n);
    col.ecOwn = own; out[F[k]] = col; G.push(k);
    if (!rows && !eclTake(A[k], col, n, k)) return null;
  }
  if (rows) for (i = 0; i < n; i++) {
    var r = input[i];
    if (!r || typeof r !== "object" || isList(r) !== tuple || (tuple && r.length !== r0.length)) return null;
    for (j = 0; j < G.length; j++) {
      var x = r[K[G[j]]];
      if (typeof x !== "number" || x - x !== 0 || (!G[j] && !(x < 1e14 && x > -1e14))) return null; // (a time from 1e14: eclTime)
      out[F[G[j]]][i] = G[j] ? x : x < 1e11 && x > -1e11 ? x * 1000 : x;
    }
    // A row with a field under another of its names, or one that the first row has not: with care.
    for (j = 0; j < rest.length; j++) if (r[rest[j]] != null) return null;
  }
  return out;
}
// A list or column of numbers a into col; k: which field. False when it holds something else than a number (null: none, but for
// the time and the close, which every bar needs).
function eclTake(a, col, n, k) {
  var i, x, must = k === 0 || k === 4;
  if (a.length < n) return false;
  for (i = 0; i < n; i++) {
    x = a[i];
    if (typeof x !== "number") { if (x !== null && x !== undefined || must) return false; col[i] = NaN; continue; }
    if (x - x !== 0) { if (must) return false; x = NaN; }
    if (!k && !(x < 1e14 && x > -1e14)) return false;
    col[i] = k ? x : x < 1e11 && x > -1e11 ? x * 1000 : x;
  }
  return true;
}

// ======================================================================================================================
// 2. Intervals
// ======================================================================================================================
// An interval as { code, unit ("min", "D", "W", "M"), n, ms (its usual length) }; null when it cannot be read. Codes as
// the widely used datafeed formats write them ("1", "5", "60", "240" minutes; "1D", "D", "1W", "W", "1M", "M") and as
// people do ("1m", "15m", "1h", "4h", "1d", "1w", "1mo"): lower-case m is minutes, capital M is months. code is the
// canonical form ("60", "1D"), which getBars() is given.
var ECL_RES_DEFAULT = ["1", "5", "15", "60", "240", "1D", "1W", "1M"];
function eclRes(x) {
  if (x === null || x === undefined || x === "") return null;
  if (typeof x === "object" && x.unit) return x;
  var s = String(x).replace(/\s+/g, ""), m = /^(\d*)([a-zA-Z]*)$/.exec(s);
  if (!m) return null;
  var n = m[1] === "" ? 1 : +m[1], u = m[2], unit = null;
  if (!(n >= 1) || n > 100000 || Math.floor(n) !== n) return null;
  if (u === "" || u === "m" || /^min(ute)?s?$/i.test(u)) unit = "min";
  else if (/^(h|hr|hours?)$/i.test(u)) { unit = "min"; n *= 60; }
  else if (/^(d|days?)$/i.test(u)) unit = "D";
  else if (/^(w|wk|weeks?)$/i.test(u)) unit = "W";
  else if (u === "M" || /^(mo|mon|months?)$/i.test(u)) unit = "M";
  if (!unit) return null;
  var ms = unit === "min" ? n * 6e4 : unit === "D" ? n * 864e5 : unit === "W" ? n * 6048e5 : n * 2629746e3;
  return { code: unit === "min" ? String(n) : n + unit, unit: unit, n: n, ms: ms };
}
// The interval that suits bars spaced step ms apart (the engine's median gap): the nearest of the usual ones.
function eclResOf(step) {
  if (!(step > 0)) return eclRes("1D");
  var list = ["1", "3", "5", "15", "30", "60", "120", "240", "1D", "1W", "1M"], best = null, bd = Infinity;
  for (var i = 0; i < list.length; i++) { var r = eclRes(list[i]), d = Math.abs(Math.log(r.ms / step)); if (d < bd) { bd = d; best = r; } }
  return best;
}
// Where the bar of interval R that holds time t starts, in time zone Z (ecZone): minutes and hours on the zone's own
// clock (a 4-hour bar starts at 00:00, 04:00 ...), days at the zone's midnight, weeks on Monday, months on the 1st.
function eclBucket(t, R, Z) {
  var off = ecOffset(Z, t), lt = t + off, s;
  if (R.unit === "min") s = Math.floor(lt / R.ms) * R.ms;
  else if (R.unit === "D") s = Math.floor(lt / R.ms) * R.ms;
  else if (R.unit === "W") { var d = Math.floor(lt / 864e5), wd = ((d + 3) % 7 + 7) % 7; s = (d - wd) * 864e5; if (R.n > 1) s = Math.floor((s + 2592e5) / R.ms) * R.ms - 2592e5; } // from a Monday
  else { var dt = new Date(lt), mi = dt.getUTCFullYear() * 12 + dt.getUTCMonth(); mi -= mi % R.n; s = Date.UTC(Math.floor(mi / 12), mi % 12, 1); }
  return s - ecOffset(Z, s - off);
}
// An interval's name in the menu, from the chart's words.
function eclResName(R, W) {
  return eciName(R, W); // R5-data: the engine's own menu writes the same
}

// ======================================================================================================================
// 3. Themes
// ======================================================================================================================
// The brand tokens and the engine's custom properties they set (public/chart.css reads every colour from these, and
// the engine's canvas reads them through readPalette()). Missing tokens take the base theme's values, so a host page's
// own --bg or --ink never leaks into the chart.
var ECL_TOKENS = { background: "--ec-bg", text: "--ec-ink", muted: "--ec-muted", grid: "--ec-line", up: "--ec-rise", down: "--ec-fall", accent: "--ec-accent", font: "--ec-font" };
var ECL_BASE = {
  light: { background: "#ffffff", text: "#131722", muted: "#5b6475", grid: "#e3e7ee", up: "#08875d", down: "#d1293d", accent: "#1768d1" },
  dark: { background: "#0f141c", text: "#e6ebf2", muted: "#98a2b3", grid: "#222a36", up: "#2fcf8f", down: "#ff5d6c", accent: "#4a90f5" }
};
// A token's value as given, if it is safe to put in a custom property: a colour the browser can read (hex, rgb(),
// hsl(), a name) or, for font, a list of font names; anything with ; { } < > or a backslash is refused.
function eclToken(k, v) {
  if (typeof v !== "string") return "";
  v = v.trim();
  if (!v || v.length > 200 || /[;{}<>\\]/.test(v)) return "";
  if (k === "font") return /^[\w\s,"'.-]+$/.test(v) ? v : "";
  return ecRgb(v) || /^(hsla?|rgba?|oklch|oklab|lab|lch|color)\([\w\s.,%/+-]+\)$/i.test(v) || /^[a-z]{3,30}$/i.test(v) ? v : "";
}
// A theme as the caller gave it ("light", "dark", "auto", or tokens with an optional base) as { base, tokens }.
function eclTheme(theme, colors) {
  var base = "light", tok = {}, k;
  if (typeof theme === "string" && (theme === "light" || theme === "dark" || theme === "auto")) base = theme;
  else if (theme && typeof theme === "object") { if (theme.base === "dark" || theme.base === "auto") base = theme.base; for (k in ECL_TOKENS) if (eclHas(theme, k)) tok[k] = theme[k]; }
  if (colors && typeof colors === "object") for (k in ECL_TOKENS) if (eclHas(colors, k)) tok[k] = colors[k];
  var out = {}, any = false;
  for (k in tok) { var v = eclToken(k, tok[k]); if (v) { out[k] = v; any = true; } }
  return { base: base, tokens: any ? out : null };
}

// ======================================================================================================================
// 4. The chart
// ======================================================================================================================
// The engine's methods a library chart passes on as they are (returning the library chart where the engine returns
// its own handle). Explicit, so the library's surface (and src/chart-lib.d.ts) changes only on purpose; anything
// newer is on chart.engine.
var ECL_PASS = ["setMarkers", "setLines", "setRanges", "setCompare", "getCompare", "setVisible", "fit", "reset", "toPNG", "resize",
  "getView", "getDrawings", "setDrawings", "getLayout", "resetLayout", "getSpan", "setSpan", "setCrosshair", "replay", "stopReplay", "getReplay",
  "getAppearance", "setAppearance", "resetAppearance", "listen", "stopListening", "share", "shareLink", "picture", "setChange"]; // R5-access, R5-share
// The same for what the types add-on (src/chart-types.js) puts on the engine's handle: there in the whole library, and in a
// page on the core build when that file is loaded before the chart is made.
var ECL_PASS_TYPES = ["undo", "redo", "history", "commands", "runCommand", "openCommands", "closeCommands"];
// The library's own events (every other name is the engine's: crosshair, range, options, drawings, replay, alert,
// line, compare, appearance).
var ECL_EVENTS = { load: 1, error: 1, bar: 1, resolution: 1, symbol: 1, symbolInfo: 1, drawing: 1 };
// The options the library reads itself; every other option goes to the engine as it is (EC_DEFAULTS).
var ECL_OWN = { data: 1, datafeed: 1, symbol: 1, resolution: 1, resolutions: 1, theme: 1, colors: 1, licenceKey: 1, css: 1, nonce: 1, countBack: 1, credit: 1, brand: 1, symbolSearch: 1, marks: 1 };
// The methods of src/chart-ext.js a library chart passes on (the chart's own add-on, engine.ext).
var ECL_EXT = ["addSeries", "addPane", "attach", "getSeries", "getPane", "getPriceRange", "setPriceRange"];
// The charts on the page now, so that an indicator registered later reaches their menus (held as eclWeak() holds).
var eclCharts = [];

function eclCreate(target, options) {
  var doc = target && target.ownerDocument ? target.ownerDocument : typeof document !== "undefined" ? document : null;
  var el = typeof target === "string" ? (doc && doc.querySelector ? doc.querySelector(target) : null) : target;
  if (!el || typeof el.appendChild !== "function") throw new Error("ExchangesChart.create: no element " + (typeof target === "string" ? "matches " + target : "was given"));
  doc = el.ownerDocument || doc;
  var win = (doc && doc.defaultView) || (typeof window !== "undefined" ? window : {});
  options = options || {};
  // A page that adds a property to every object (Object.prototype, as some old scripts do) breaks every list a chart keeps:
  // the chart says so, where it used to stop at a random place.
  for (var all in {}) throw new Error("ExchangesChart.create: this page adds \"" + all + "\" to Object.prototype, and no chart can work beside that");
  var W = ecWords(options.labels), dead = false;

  eclPageCss(doc, options, el);

  // ---- the engine's options ----
  var eo = {}, k;
  for (k in options) if (Object.prototype.hasOwnProperty.call(options, k) && !ECL_OWN[k]) eo[k] = options[k];
  if (eo.indicators && !eclList(eo.indicators)) delete eo.indicators; // (a number or a text in the list's place is no list)
  var theme = eclTheme(options.theme, options.colors);
  eo.theme = theme.base;
  if (eo.timeZone === "local") eo.timeZone = eclLocalZone();
  if (!eo.locale) eo.locale = eclLocale(doc, win);
  // An element with a height of its own: the chart fills it. Otherwise the engine's own height (380 px, 300 narrow).
  // With both, the option counts as long as the whole chart fits (eclFixed, measure() in chart-engine.js).
  if (eo.height === undefined && el.clientHeight >= 120) eo.height = "fill";
  eo.within = eclFixed(el, doc, win);
  var symbol = options.symbol == null ? "" : String(options.symbol);
  if (!eo.name && symbol) eo.name = symbol;
  var res = eclRes(options.resolution);
  if (res && eo.intraday === undefined) eo.intraday = res.ms < 864e5 * 0.9;
  // R5-data: without a datafeed the engine makes the interval asked for from finer bars.
  if (res && !options.datafeed) eo.interval = res.code;

  // ---- the mark and the licence ----
  // "Charts by Exchanges.com" is the engine's own (src/chart-mark.js): a link home on every site, which no option and no
  // key takes away. brand, or its other name credit, adds the page's own name above it; since 1.14.0 without a licenceKey.
  eo.licence = options.licenceKey;
  eo.brand = options.brand || options.credit || null;

  eo.share = eclShareOf(options.share);

  // A page's own price format wins over a symbol's (eo.price is then the page's function).
  var pagePrice = typeof eo.price === "function", pageName = options.name != null && options.name !== "", zoneOpt = eo.timeZone;
  if (eo.timeZone === "exchange") eo.timeZone = "UTC";
  var eng = ecCreate(el, eo);
  // The developer's extension points (src/chart-ext.js, registered for every chart when this file is loaded).
  var X = eng.ext;
  var root = el.firstChild, bar = root.childNodes[0], stage = root.childNodes[1];
  root.classList.add("ecl");

  // ---- the status over the chart: loading, the error and its Try again button ----
  var statusEl = doc.createElement("div");
  statusEl.className = "ecl-status";
  statusEl.hidden = true;
  statusEl.setAttribute("role", "status");
  var statusText = doc.createElement("span");
  statusEl.appendChild(statusText);
  var retry = doc.createElement("button");
  retry.type = "button";
  retry.className = "ecl-retry";
  retry.textContent = W.libRetry;
  retry.hidden = true;
  retry.addEventListener("click", function () { if (feed) feedLoad(); });
  statusEl.appendChild(retry);
  stage.appendChild(statusEl);
  var moreEl = doc.createElement("div");
  moreEl.className = "ecl-more";
  moreEl.hidden = true;
  moreEl.setAttribute("aria-hidden", "true");
  moreEl.textContent = W.libLoading;
  stage.appendChild(moreEl);
  // what: "" (nothing), "loading" or "error".
  function status(what) {
    statusEl.hidden = !what;
    root.classList[what === "loading" ? "add" : "remove"]("ecl-busy");
    statusText.textContent = what === "error" ? W.libError : what === "loading" ? W.libLoading : "";
    retry.hidden = what !== "error";
  }

  // ---- events ----
  var ev = {};
  function emit(name, data) { var l = ev[name]; if (!l) return; l = l.slice(); for (var i = 0; i < l.length; i++) { try { l[i](data); } catch (e) { eclWarn(e); } } }

  // ---- themes ----
  function applyTheme() {
    var style = root.style;
    for (var t in ECL_TOKENS) {
      var v = theme.tokens ? (theme.tokens[t] || (t === "font" ? "" : ECL_BASE[theme.base === "dark" ? "dark" : "light"][t])) : "";
      // With tokens and theme "auto", the missing ones follow the reader's device through the engine's own classes.
      if (theme.tokens && theme.base === "auto" && !theme.tokens[t]) v = "";
      eclSetVar(style, ECL_TOKENS[t], v);
    }
  }

  // ---- the interval menu in the toolbar ----
  var resList = [], resSel = null;
  function resChoices() {
    // The page's list, else the symbol's own (a feed's resolveSymbol may give one), else the feed's.
    var src = options.resolutions === false ? [] : options.resolutions || (symInfo && symInfo.resolutions && symInfo.resolutions.length ? symInfo.resolutions : null) || (feed && feed.resolutions) || (feed ? ECL_RES_DEFAULT : []), out = [], seen = {};
    for (var i = 0; i < src.length; i++) {
      var r = eclRes(src[i]);
      // A symbol that says it has no bars shorter than a day is not offered them.
      if (r && symInfo && symInfo.intraday === false && r.ms < 864e5 * 0.9 && !options.resolutions) continue;
      if (r && !seen[r.code]) { seen[r.code] = 1; out.push(r); }
    }
    // The interval in use is always one of the choices.
    if (res && out.length && !seen[res.code]) out.push(res);
    return out;
  }
  function buildRes() {
    resList = resChoices();
    if (resSel && resSel.parentNode && resSel.parentNode.parentNode) resSel.parentNode.parentNode.removeChild(resSel.parentNode);
    resSel = null;
    if (resList.length < 2 || bar.hidden) return;
    var g = doc.createElement("div");
    g.className = "ec-tb-group ecl-res-g";
    var sel = doc.createElement("select");
    sel.className = "ecl-res";
    sel.setAttribute("aria-label", W.interval);
    sel.setAttribute("title", W.interval);
    for (var i = 0; i < resList.length; i++) {
      var op = doc.createElement("option");
      op.value = resList[i].code;
      op.textContent = eclResName(resList[i], W);
      // R5-data: without a datafeed there is nothing finer than the bars handed in, nor what they cannot give exactly.
      if (!feed && baseRes() && !eciCan(baseRes(), eciRes(resList[i].code))) op.disabled = true;
      sel.appendChild(op);
    }
    if (res) sel.value = res.code;
    sel.addEventListener("change", function () { api.setResolution(sel.value); });
    g.appendChild(sel);
    bar.insertBefore(g, bar.firstChild);
    resSel = sel;
  }
  function showRes() { if (resSel && res) resSel.value = res.code; }
  // R5-data: the interval of the bars as they were handed in (raw), whatever interval is shown; null for fewer than two.
  function raw() { return eng._state().raw; }
  function baseRes() { var D = raw(); return D && D.n >= 2 ? eciRes(eo.dataInterval) || eciResOf(D.step) : null; }

  // ---- live bars, merged per frame ----
  // update() and tick() put bars in a queue; at the start of the next frame, and drawn in that same frame (the engine's
  // soon()), the queue goes to the engine, each distinct time once (the last of several bars with one time wins).
  // Reading the data, flush(), setData() and the end of a load empty it first.
  var queue = [], holding = false;
  var raf = win.requestAnimationFrame ? function (f) { return win.requestAnimationFrame(f); } : function (f) { return setTimeout(f, 16); };
  function push(b) {
    if (queue.length && queue[queue.length - 1].t === b.t) queue[queue.length - 1] = b;
    else queue.push(b);
    if (!holding) eng.soon(drainSome); // R6-frames
  }
  // some: a frame's own call. A queue that grew while no frame came (a tab in the background, a feed of many bars a
  // second: 400,000 of them held the page for 20 seconds) goes to the engine over the frames it takes, some 12 ms of it
  // in each, and the page answers meanwhile. Whoever needs every bar at once calls drain() and gets them.
  // (The clock is read at every 32nd bar: a bar costs the engine a tenth of a millisecond and more.)
  function drainSome() { drain(true); }
  function drain(some) {
    if (holding || !queue.length) return;
    var list = queue, i = 0, t0 = some === true ? Date.now() : 0, b;
    queue = [];
    for (; i < list.length && !(t0 && i % 32 === 31 && Date.now() - t0 > 12); i++) { b = list[i]; eng.update({ t: b.t, o: eclOrNull(b.o), h: eclOrNull(b.h), l: eclOrNull(b.l), c: b.c, v: eclOrNull(b.v) }); }
    if (i < list.length) { queue = list.slice(i).concat(queue); eng.soon(drainSome); }
    emit("bar", lastBar());
  }
  // The last bar as the engine holds it, as a row (time in Unix ms), or null.
  function lastBar() { var D = raw(), n = D.n; return n ? eclOut(D, n - 1) : null; }
  // The bar in the queue or the engine's last, for tick().
  function current() {
    if (queue.length) return queue[queue.length - 1];
    var D = raw(), n = D.n;
    return n ? { t: D.t[n - 1], o: D.o[n - 1], h: D.h[n - 1], l: D.l[n - 1], c: D.c[n - 1], v: D.v[n - 1] } : null;
  }
  function tzone() { return ecZone(eo.timeZone); }

  // ---- the datafeed ----
  var feed = null, req = 0, unsub = null, noMore = false, olderBusy = false, settling = false, symInfo = null, marksSeries = null, marksReq = 0;
  var countBack = eclOk(+options.countBack) && +options.countBack >= 10 ? Math.min(20000, Math.round(+options.countBack)) : 300;
  function feedStop() {
    var u = unsub;
    unsub = null;
    if (u) { try { if (typeof u === "function") u(); else if (u && typeof u.unsubscribe === "function") u.unsubscribe(); } catch (e) { eclWarn(e); } }
  }
  // The interval asked for; else 1 day where the feed offers it, else the feed's first.
  function feedRes() {
    if (res) return res;
    var list = resChoices();
    for (var i = 0; i < list.length; i++) if (list[i].code === "1D") return (res = list[i]);
    return (res = list[0] || eclRes("1D"));
  }
  // A feed's own reload(): at most one in 5 seconds, the next put off until then. (One that asked for its history again
  // at every tick asked its server 70 times a second.)
  var reAt = 0, reT = 0;
  function feedAgain() {
    var wait = reAt + 5000 - Date.now();
    if (reT) return;
    if (wait > 0) reT = setTimeout(function () { reT = 0; if (!dead && feed) feedAgain(); }, wait);
    else { reAt = Date.now(); feedLoad(); }
  }
  function feedLoad() {
    feedStop();
    var my = ++req, R0 = feedRes();
    noMore = false; olderBusy = false;
    queue = []; holding = true;
    moreEl.hidden = true;
    status("loading");
    // A feed that knows its symbols is asked about this one first: its name, price format and intervals. A symbol it
    // cannot tell anything about is loaded all the same (getBars then says what is wrong).
    if (typeof feed.resolveSymbol === "function") {
      eclAsk(feed, "resolveSymbol", [symbol], function (info, err) {
        if (my !== req || dead) return;
        applyInfo(err ? null : info);
        feedBars(my, feedRes());
      });
    } else { applyInfo(null); feedBars(my, R0); }
  }
  // What a feed told about the symbol: the name in the legend (unless the page named the chart), how prices are
  // written (unless the page gave its own format), its intervals in the menu, and with timeZone "exchange" its zone.
  function applyInfo(info) {
    var prev = symInfo, part = {};
    symInfo = info && typeof info === "object" ? info : null;
    if (!symInfo && !prev) return;
    if (!pageName) part.name = symInfo && (symInfo.description || symInfo.name) ? String(symInfo.description || symInfo.name) : symbol;
    if (!pagePrice) {
      var dec = symInfo ? +symInfo.decimals : -1;
      part.price = dec >= 0 && dec <= 12 ? function (v) { return ecFmtNum(v, dec, eo.locale); } : null;
    }
    if (zoneOpt === "exchange") { part.timeZone = symInfo && symInfo.timezone ? symInfo.timezone : "UTC"; eo.timeZone = part.timeZone; }
    // The interval in use must be one the symbol has.
    var list = resChoices(), ok = false;
    for (var i = 0; i < list.length; i++) if (res && list[i].code === res.code) ok = true;
    if (!ok && list.length && options.resolutions !== false) { res = null; feedRes(); part.intraday = res.ms < 864e5 * 0.9; emit("resolution", { resolution: res.code }); }
    engSet(part);
    showRes();
    if (symInfo) emit("symbolInfo", { symbol: symbol, info: symInfo });
  }
  function feedBars(my, R) {
    var to = Date.now();
    var params = eclParams(symbol, R, to - countBack * R.ms, to, countBack, true);
    eclCall(feed, "getBars", params, function (out, err) {
      if (my !== req || dead) return;
      if (err) { holding = false; status("error"); emit("error", { stage: "getBars", error: err, symbol: symbol, resolution: R.code }); return; }
      var got = eclBarsOf(out), kept = queue;
      noMore = got.noData;
      setCols(eclMine(got.bars) || eclColumns(got.bars));
      // Bars the page handed in while the history loaded go on after it.
      queue = kept;
      holding = false;
      status("");
      emit("load", { symbol: symbol, resolution: R.code, count: raw().n, older: false });
      drain();
      feedMarks();
      feedEvents();
      if (typeof feed.subscribe === "function") {
        try {
          var u = feed.subscribe(function (b) { if (my === req && !dead) onFeedBar(b); }, eclParams(symbol, R, NaN, NaN, 0, false), {
            // A feed whose history changed under the chart (a correction, a session's end) asks for it again.
            reload: function () { if (my === req && !dead && feed) feedAgain(); },
            error: function (e) { if (my === req && !dead) emit("error", { stage: "subscribe", error: e, symbol: symbol, resolution: R.code }); }
          });
          if (my === req && !dead) unsub = u; else if (typeof u === "function") u();
        } catch (e) { emit("error", { stage: "subscribe", error: e, symbol: symbol, resolution: R.code }); }
      }
    });
  }
  // The feed's marks (events it knows of: earnings, splits, news) for the bars loaded, shown as a series of markers.
  function feedMarks() {
    var D = eng._state().D;
    if (!feed || typeof feed.getMarks !== "function" || options.marks === false || !D.n) { clearMarks(); return; }
    var my = ++marksReq, at = req, R = feedRes();
    eclAsk(feed, "getMarks", [eclParams(symbol, R, D.t[0], D.t[D.n - 1] + R.ms, 0, false)], function (list, err) {
      if (my !== marksReq || at !== req || dead || err) return;
      var rows = [];
      for (var i = 0; list && i < list.length && rows.length < 2000; i++) {
        var m = list[i];
        if (!m) continue;
        rows.push({ time: m.time, position: m.kind === "time" ? "bottom" : "above", text: m.text, label: m.label, color: m.color || undefined, id: m.id });
      }
      if (!rows.length) { clearMarks(); return; }
      if (marksSeries) marksSeries.setData(rows);
      else marksSeries = X.addSeries({ id: "feedMarks", type: "markers", legend: false, data: rows });
    });
  }
  // R6-events: the feed's getEvents({ symbol }): earnings, dividends and splits with their figures, for the add-on
  // exchanges-chart.events (src/chart-events.js), which asks once a symbol, the first time its marks are shown. Without the
  // add-on, or with the page's own option events, the feed is not asked.
  var eventsOf = null;
  function feedEvents() {
    if (options.events !== undefined || !feed) return;
    var has = typeof feed.getEvents === "function", F = feed, s = symbol;
    if (!has && !eventsOf) return;
    if (has && eventsOf && eventsOf.feed === F && eventsOf.symbol === s) return;
    eventsOf = has ? { feed: F, symbol: s } : null;
    eng.setOptions({ events: has ? function (done) { eclAsk(F, "getEvents", [{ symbol: s }], function (x, err) { if (!err && !dead) done(x); }); } : null });
  }
  function clearMarks() { marksReq++; if (marksSeries) { marksSeries.remove(); marksSeries = null; } }
  function onFeedBar(b) {
    if (typeof b === "number") { api.tick(b); return; }
    if (b && typeof b === "object" && !eclHas(b, "close") && !eclHas(b, "c") && !eclHas(b, "value") && eclHas(b, "price") && !eclList(b)) { api.tick(b.price, b.time, b.volume); return; }
    api.update(b);
  }
  // Older bars when the reader reaches the start of what is loaded.
  function feedOlder() {
    var D = raw();
    if (!feed || noMore || olderBusy || holding || !D.n) return;
    var my = req, R = feedRes(), first = D.t[0];
    olderBusy = true;
    moreEl.hidden = false;
    eclCall(feed, "getBars", eclParams(symbol, R, first - countBack * R.ms, first - 1, countBack, false), function (out, err) {
      if (my !== req || dead) return;
      olderBusy = false;
      moreEl.hidden = true;
      if (err) { emit("error", { stage: "getBars", error: err, symbol: symbol, resolution: R.code, older: true }); return; }
      var got = eclBarsOf(out), cols = eclMine(got.bars) || eclColumns(got.bars), D2 = raw(), add = 0, i;
      // Only bars before the first one held: a feed that answers with the same bars again has nothing older.
      var older = { t: [], o: [], h: [], l: [], c: [], v: [] };
      for (i = 0; i < cols.t.length; i++) if (cols.t[i] < D2.t[0]) add++;
      if (add === cols.t.length) older = cols; // R6-frames: as they are
      else for (i = 0; i < cols.t.length; i++) if (cols.t[i] < D2.t[0]) { older.t.push(cols.t[i]); older.o.push(cols.o[i]); older.h.push(cols.h[i]); older.l.push(cols.l[i]); older.c.push(cols.c[i]); older.v.push(cols.v[i]); }
      if (got.noData || !add) noMore = true;
      if (add) {
        drain();
        // R6-engine: the engine joins them to the bars it holds without reading those again (handle.prepend), and the
        // same bars stay in view, now with the older ones to their left.
        eng.prepend(older);
        settling = true;
        raf(function () { settling = false; });
        feedMarks();
      }
      emit("load", { symbol: symbol, resolution: R.code, count: add, older: true });
    });
  }
  eng.on("range", function (r) {
    if (settling) return;
    if (!feed || (r && r.sync)) return;
    var v = eng.getView(), w = v.i1 - v.i0;
    if (v.i0 < w * 0.25) feedOlder();
  });
  // R5-data: the engine's own Interval menu (options.intervals) or undo changed the interval of bars handed in.
  eng.on("options", function (ch) {
    if (!ch || feed || !("interval" in ch)) return;
    var R = eclRes(ch.interval) || eclRes((baseRes() || {}).code);
    if (!R || (res && res.code === R.code)) return;
    res = R;
    showRes();
    emit("resolution", { resolution: R.code });
  });
  // Bars to the engine. The range event of the frame that draws them is the chart settling, not the reader
  // scrolling, so it loads nothing older: the engine asked for that frame first, so it runs before this one's end.
  function setCols(cols) {
    if (cols.skipped) eclWarn("ExchangesChart: " + cols.skipped + " bar" + (cols.skipped === 1 ? " was" : "s were") + " skipped: no readable time or close.");
    queue = [];
    eng.setData(cols);
    if (!feed && resList.length > 1) buildRes(); // R5-data: what the bars can give
    settling = true;
    raf(function () { settling = false; });
  }
  // setOptions on the engine, with the interval menu put back (the engine builds its toolbar again).
  function engSet(part) { eng.setOptions(part); buildRes(); }

  // ---- the handle ----
  var api = { engine: eng, element: el, version: ECL_VERSION };
  for (k = 0; k < ECL_PASS.length + ECL_PASS_TYPES.length; k++) (function (name) {
    if (k >= ECL_PASS.length && typeof eng[name] !== "function") return;
    api[name] = function () {
      if (!eng[name]) { eclSay("load exchanges-chart.share for " + name + "()"); return name === "share" ? api : ""; } // the core alone
      drain();
      var r = eng[name].apply(eng, arguments);
      // Drawings the page itself put on the chart are no news for the "drawing" event.
      if (drawSeen && (name === "setDrawings" || name === "resetLayout")) drawSeen = drawIndex(eng.getDrawings());
      return r === eng ? api : r;
    };
  })(k < ECL_PASS.length ? ECL_PASS[k] : ECL_PASS_TYPES[k - ECL_PASS.length]);

  // R5-trade: trading from the chart (src/chart-trade.js), put on the chart when it is first asked for. The times of fills
  // may be in any form the bars' times are.
  api.trading = function (o) {
    eng.use(ecrAddon);
    return eng.trading(o && o.parseTime === undefined ? Object.assign({ parseTime: eclTime }, o) : o);
  };
  // end R5-trade
  // The chart in 3D (src/chart-lib-3d.js, a file of its own): "price", "compare", "volume", or true for the picture
  // shown last; false goes back to 2D. With nothing given: the picture shown now, "" for the flat chart.
  api.view3d = function (view) {
    var V = eng.view3d;
    if (view === undefined) return V && V.isOpen() ? V.view() : "";
    if (!view) { if (V) V.close(); return api; }
    if (!V) {
      if (!ecAddon.of("view3d")) throw new Error("ExchangesChart: load exchanges-chart.3d for this");
      // A chart made before the file was loaded takes the 3D view and its button now.
      eng.use(ecAddon.of("view3d")).use(ecAddon.of("view3ddoor"));
      V = eng.view3d;
    }
    drain();
    V.open(view);
    return api;
  };
  // The strategy test (src/chart-lab.js, a file of its own): strategy() is the test's handle, strategy({ src, settings })
  // sets it first. The same test as engine.lab.
  api.strategy = function (x) {
    if (!eng.lab) {
      if (!ecAddon.of("lab")) throw new Error("ExchangesChart: load exchanges-chart.strategy for this");
      eng.use(ecAddon.of("lab"));
    }
    drain();
    return eng.lab.api(x);
  };
  // The developer's extension points: extra series and panes, primitives, the price scale (src/chart-ext.js).
  for (k = 0; k < ECL_EXT.length; k++) (function (name) { api[name] = function () { drain(); return X[name].apply(X, arguments); }; })(ECL_EXT[k]);
  api.series = function () { return X.series(); };
  api.panes = function () { return X.panes(); };
  // The helpers a primitive draws with, for code outside one too: timeToX, priceToY and back, barIndex, bar, visible.
  api.coords = X.api;
  api.openSymbolSearch = function () { X.openSearch(); return api; };

  api.setData = function (bars) { holding = false; setCols(eclMine(bars) || eclColumns(bars)); return api; };
  // A live bar: same time as the last bar replaces it, a newer one is appended, an older one is ignored (the engine's
  // rule). Drawn at the next frame; read back at once through getData().
  api.update = function (bar0) {
    var b = eclRow(bar0);
    if (!eclOk(b.c)) return api;
    if (!eclOk(b.t)) { var cur = current(); if (!cur) return api; b.t = cur.t; }
    push(b);
    return api;
  };
  // A trade at price (at time, Unix seconds or ms or a text; now when not given; volume added to the bar's): added to the
  // bar of the interval that holds it, or a new bar when it starts a new interval.
  api.tick = function (price, time, volume) {
    if (price && typeof price === "object") { volume = price.volume; time = price.time; price = price.price; }
    var p = eclNum(price);
    if (!eclOk(p)) return api;
    var t = time === undefined || time === null ? Date.now() : eclTime(time);
    if (!eclOk(t)) return api;
    // Without an interval set: the one the bars are spaced at, or 1 minute for a chart built from ticks alone.
    // R5-data: bars finer than the interval shown grow at their own interval, and the engine makes the longer one of them.
    var D = raw(), B = baseRes(), R = res && !(B && !feed && B.code !== res.code && eciCan(B, eciRes(res.code))) ? res : D.n >= 2 ? eclResOf(D.step) : eclRes("1"), cur = current(), vol = eclNum(volume);
    // The bar that holds the trade, on the clock the bars are written on: days, weeks and months written at 00:00 UTC are UTC's, whatever
    // zone the chart shows (eciUtcDays, src/chart-time.js). Until 1.12.2 the zone's own midnight was taken for them too: in Berlin or Tokyo
    // the trade fell before the bar of its own day and was dropped, and in New York it started a second bar for the same day.
    var Zt = tzone(), s = eclBucket(t, R, R.unit !== "min" && eciUtcDays(D, function (x) { return ecOffset(Zt, x); }, false) ? ecZone("UTC") : Zt);
    // Bars with closes only (a line) stay so: a tick moves the close and nothing else, rather than turning the chart
    // into candles.
    var ohlc = !D.n || D.hasOHLC;
    if (cur && s < cur.t) return api;
    if (cur && s === cur.t) {
      var v2 = eclOk(vol) ? (eclOk(cur.v) ? cur.v : 0) + vol : cur.v;
      if (!ohlc) push({ t: s, o: NaN, h: NaN, l: NaN, c: p, v: v2 });
      else push({ t: s, o: eclOk(cur.o) ? cur.o : cur.c, h: Math.max(eclOk(cur.h) ? cur.h : cur.c, p), l: Math.min(eclOk(cur.l) ? cur.l : cur.c, p), c: p, v: v2 });
    } else if (!ohlc) push({ t: s, o: NaN, h: NaN, l: NaN, c: p, v: eclOk(vol) ? vol : NaN });
    else push({ t: s, o: p, h: p, l: p, c: p, v: eclOk(vol) ? vol : NaN });
    return api;
  };
  // Every bar, oldest first, as rows (time in Unix ms; open, high and low as the close where the data has none).
  api.getData = function () {
    drain();
    var D = raw(), out = [];
    for (var i = 0; i < D.n; i++) out.push(eclOut(D, i));
    return out;
  };
  api.flush = function () { drain(); eng.flush(); return api; };
  api.setOptions = function (part) {
    part = part && typeof part === "object" ? part : {};
    var p = {}, key;
    for (key in part) if (Object.prototype.hasOwnProperty.call(part, key) && !ECL_OWN[key]) p[key] = part[key];
    if (p.indicators && !eclList(p.indicators)) delete p.indicators;
    if (p.timeZone === "local") p.timeZone = eclLocalZone();
    if ("timeZone" in p) { zoneOpt = p.timeZone; if (p.timeZone === "exchange") p.timeZone = symInfo && symInfo.timezone ? symInfo.timezone : "UTC"; eo.timeZone = p.timeZone; }
    if ("locale" in p && p.locale) eo.locale = p.locale;
    // A name or a price format the page gives from now on wins over the symbol's own; null gives it back.
    if ("name" in p) pageName = p.name != null && p.name !== "";
    if ("price" in p) pagePrice = typeof p.price === "function";
    for (key in LOOK) if (key in p) LOOK[key] = key === "indicators" ? ecIndList(p[key]) : p[key];
    look(p);
    if ("symbolSearch" in part) options.symbolSearch = part.symbolSearch;
    if ("marks" in part) { options.marks = part.marks; }
    if ("labels" in p) { options.labels = p.labels; W = ecWords(p.labels); retry.textContent = W.libRetry; moreEl.textContent = W.libLoading; }
    if ("theme" in part || "colors" in part) {
      if ("theme" in part) options.theme = part.theme;
      if ("colors" in part) options.colors = part.colors;
      theme = eclTheme(options.theme, options.colors);
      applyTheme();
      p.theme = theme.base;
    }
    // credit is another name for brand.
    if ("brand" in part || "credit" in part) p.brand = ("brand" in part ? part.brand : part.credit) || null;
    if ("licenceKey" in part) p.licence = part.licenceKey;
    if ("share" in part) p.share = eclShareOf(part.share);
    if ("resolutions" in part) options.resolutions = part.resolutions;
    drain();
    engSet(p);
    if ("symbolSearch" in part) wireSearch();
    if ("marks" in part) feedMarks();
    if ("resolution" in part) api.setResolution(part.resolution);
    if ("symbol" in part) api.setSymbol(part.symbol);
    if ("datafeed" in part) api.setDatafeed(part.datafeed);
    return api;
  };
  // A new look as a whole: the theme, and the colours over it (none when not given; setOptions({ colors }) changes
  // the colours alone).
  api.setTheme = function (t, colors) { return api.setOptions({ theme: t, colors: colors || null }); };
  // The interval: with a datafeed the bars load again; without one the bars of a longer interval are made from those handed
  // in, tick() starts its bars on it where the data is not finer, and the engine's intraday mode follows it.
  api.setResolution = function (r) {
    var R = eclRes(r);
    if (!R) throw new Error("ExchangesChart: unknown resolution " + r);
    var same = res && res.code === R.code;
    res = R;
    showRes();
    if (same) return api;
    engSet(feed ? { intraday: R.ms < 864e5 * 0.9 } : { intraday: R.ms < 864e5 * 0.9, interval: R.code });
    emit("resolution", { resolution: R.code });
    if (feed) feedLoad();
    return api;
  };
  api.getResolution = function () { return res ? res.code : null; };
  api.setSymbol = function (s, name) {
    s = s == null ? "" : String(s);
    var same = s === symbol;
    symbol = s;
    if (name !== undefined) pageName = name !== null && name !== "";
    if (name !== undefined || !same) engSet({ name: name !== undefined && name !== null && name !== "" ? String(name) : s });
    if (same) return api;
    clearMarks();
    emit("symbol", { symbol: s });
    if (feed) feedLoad();
    return api;
  };
  api.getSymbol = function () { return symbol; };
  api.setDatafeed = function (f) {
    var my = ++req;
    feedStop();
    clearMarks();
    holding = false;
    feed = f && typeof f.getBars === "function" ? f : null;
    if (f && !feed) throw new Error("ExchangesChart: a datafeed needs getBars(params)");
    symInfo = null;
    function start() {
      if (feed) { feedRes(); engSet({ intraday: res.ms < 864e5 * 0.9, interval: null }); }
      buildRes();
      showRes();
      wireSearch();
      status("");
      if (feed) feedLoad();
    }
    // A feed that has to ask its server what it offers (its intervals, whether it can search) is waited for first.
    if (feed && typeof feed.ready === "function") {
      status("loading");
      eclAsk(feed, "ready", [], function () { if (my === req && !dead) start(); });
    } else start();
    return api;
  };
  api.getDatafeed = function () { return feed; };
  // What the feed told about the symbol in view (resolveSymbol), or null.
  api.getSymbolInfo = function () { return symInfo; };
  // The symbol search in the toolbar: the page's own function (options.symbolSearch), else the feed's searchSymbols;
  // symbolSearch: false leaves it out. A choice becomes the chart's symbol.
  function wireSearch() {
    var own = typeof options.symbolSearch === "function" ? options.symbolSearch : null;
    var fn = options.symbolSearch === false ? null : own || (feed && typeof feed.searchSymbols === "function" ? function (q) { return feed.searchSymbols(q); } : null);
    X.setSearch(fn, { onPick: function (it) { var sym = typeof it === "string" ? it : it && (it.symbol || it.ticker || it.name); if (sym) api.setSymbol(String(sym)); } });
    buildRes();
  }
  // ---- the chart as one object, to keep and put back ----
  // getState(): { v: 1, symbol, interval, type, scale, indicators, drawings, compare, span or period, range, panes, ... }
  // in plain JSON: everything the reader set up, no prices and no series (those are the page's to give again).
  // setState(state) takes that object or its text, checks every part (src/chart-share.js: it may come from a link),
  // puts back what it holds and leaves the rest as it is; false when it is no state. A symbol or an interval other than
  // the one shown is loaded from the datafeed first, and the rest is set when its bars are here. The core build without
  // the share add-on keeps the type, scale, indicators, drawings and view.
  api.getState = function () {
    drain();
    var s, pr;
    if (typeof eng.getState === "function") s = eng.getState();
    else {
      s = { v: 1, type: LOOK.type || null, scale: LOOK.scale || "normal", indicators: JSON.parse(JSON.stringify(LOOK.indicators || [])), drawings: eng.getDrawings(), span: eng.getSpan() };
      pr = X.getPriceRange("price");
      if (pr && !pr.auto) s.range = [pr.min, pr.max];
    }
    if (symbol) s.symbol = symbol;
    if (res) s.interval = res.code;
    return s;
  };
  function putState(s) {
    var part = {};
    if (typeof eng.setState === "function") eng.setState(s);
    else {
      if (typeof s.type === "string" || s.type === null) part.type = s.type;
      if (s.scale === "normal" || s.scale === "log" || s.scale === "percent") part.scale = s.scale;
      if (eclList(s.indicators)) part.indicators = s.indicators.slice(0, 32);
      api.setOptions(part);
      if (eclList(s.drawings)) api.setDrawings(s.drawings);
      if (s.span && eclOk(+s.span.from) && eclOk(+s.span.to)) eng.setSpan(+s.span.from, +s.span.to);
      if (s.range && eclOk(+s.range[0]) && eclOk(+s.range[1])) X.setPriceRange({ min: +s.range[0], max: +s.range[1] }, "price");
    }
    buildRes();
  }
  api.setState = function (x) {
    if (typeof x === "string") { try { x = JSON.parse(x); } catch (e) { return false; } }
    if (!x || typeof x !== "object" || x.v !== 1) return false;
    var sh = eclShare(), s = sh ? sh.clean(x) : JSON.parse(JSON.stringify(x)), sym = typeof x.symbol === "string" && x.symbol.length <= 200 && x.symbol !== symbol ? x.symbol : "", r, off;
    if (!s) return false;
    drain();
    r = s.interval ? eclRes(s.interval) : null;
    delete s.interval;
    delete s.symbol;
    if (r && res && r.code === res.code) r = null;
    if (feed && (sym || r || holding)) off = api.on("load", function (d) { if (d && d.older) return; off(); putState(s); });
    // Both at once from a datafeed: one load, not two.
    if (feed && sym && r) { res = r; showRes(); engSet({ intraday: r.ms < 864e5 * 0.9 }); emit("resolution", { resolution: r.code }); r = null; }
    if (sym) api.setSymbol(sym);
    if (r) api.setResolution(r.code);
    if (!off) putState(s);
    return true;
  };
  // Loads the feed's bars again (as after an error).
  api.reload = function () { if (feed) feedLoad(); return api; };
  api.on = function (name, fn) {
    if (typeof fn !== "function") throw new Error("ExchangesChart: on(" + name + ", fn) needs a function");
    // The crosshair as one object (the engine sends the bar's index and its values): null when the pointer leaves.
    if (name === "crosshair") return eng.on(name, function (i, v) { fn(v ? eclCross(v) : null); });
    if (!ECL_EVENTS[name]) return eng.on(name, fn);
    if (name === "drawing") watchDrawings();
    (ev[name] = ev[name] || []).push(fn);
    return function () { var l = ev[name] || [], i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); };
  };
  // The "drawing" event: one drawing made, changed, removed or selected, worked out from the engine's list of them
  // (its "drawings" event carries the whole list). { action: "create" | "change" | "remove" | "select" | "deselect",
  // id, drawing }. Listened for only once a page asks.
  var drawSeen = null;
  function drawIndex(list) { var m = {}; for (var i = 0; i < list.length; i++) if (list[i] && list[i].id != null) m[list[i].id] = JSON.stringify(list[i]); return m; }
  function watchDrawings() {
    if (drawSeen) return;
    var byId = function (list, id) { for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return list[i]; return null; };
    drawSeen = drawIndex(eng.getDrawings());
    eng.on("drawings", function (list) {
      list = list || [];
      var now = drawIndex(list), id;
      for (id in now) if (!(id in drawSeen)) emit("drawing", { action: "create", id: id, drawing: byId(list, id) });
        else if (drawSeen[id] !== now[id]) emit("drawing", { action: "change", id: id, drawing: byId(list, id) });
      for (id in drawSeen) if (!(id in now)) emit("drawing", { action: "remove", id: id, drawing: JSON.parse(drawSeen[id]) });
      drawSeen = now;
    });
    eng.on("drawSelect", function (id) {
      if (id) emit("drawing", { action: "select", id: id, drawing: byId(eng.getDrawings(), id) });
      else emit("drawing", { action: "deselect", id: null, drawing: null });
    });
  }
  api.destroy = function () {
    if (dead) return;
    eclEach(eclCharts, function (r, at) { if (r === rec) eclCharts.splice(at, 1); });
    req++;
    feedStop();
    clearTimeout(reT);
    queue = [];
    dead = true;
    ev = {};
    eng.destroy();
  };

  // ---- start ----
  // The chart's type, scale and indicators as they are now: the page's, then what the reader changes in the toolbar
  // (the engine's "options" event), for getState().
  var LOOK = { type: eo.type === undefined ? null : eo.type, scale: eo.scale || "normal", indicators: ecIndList(eo.indicators) };
  eng.on("options", function (o2) {
    if (!o2) return;
    if ("type" in o2) LOOK.type = o2.type;
    if ("scale" in o2) LOOK.scale = o2.scale;
    if ("indicators" in o2) LOOK.indicators = ecIndList(o2.indicators);
  });
  // Names the chart does not know are told in the console, once what the page is doing now is done: an indicator that it
  // registers right after create() is known by then.
  function look(o2) {
    if (typeof setTimeout !== "function" || (!o2.type && !(o2.indicators && o2.indicators.length))) return;
    var t = o2.type, inds = o2.indicators;
    setTimeout(function () { if (!dead) eclCheck(t, inds); }, 0);
  }
  look(eo);
  // words(): the chart reads its words and its indicators again, after an indicator was registered or taken out.
  var rec = { eng: eng, words: function () { X.refresh(); api.setOptions({ labels: options.labels || null }); } };
  eclCharts.push(eclWeak(rec));
  applyTheme();
  if (theme.tokens) eng.setOptions({ theme: theme.base });
  buildRes();
  if (options.data) api.setData(options.data);
  if (options.datafeed) api.setDatafeed(options.datafeed);
  else if (options.symbolSearch) wireSearch();
  return api;
}

// ---- small helpers of create() ----
function eclOrNull(x) { return eclOk(x) ? x : null; }
function eclOut(D, i) {
  var r = { time: D.t[i], open: D.o[i], high: D.h[i], low: D.l[i], close: D.c[i] };
  if (D.v[i] === D.v[i]) r.volume = D.v[i];
  return r;
}
// The bar under the crosshair, from the engine's values at it (valuesAt() in src/chart-engine.js).
function eclCross(v) {
  return { index: v.i, time: v.t, open: eclOrNull(v.o), high: eclOrNull(v.h), low: eclOrNull(v.l), close: eclOrNull(v.c), volume: eclOrNull(v.v),
    change: eclOrNull(v.change), percent: eclOrNull(v.pct), indicators: v.ind || {}, markers: v.markers || [] };
}
function eclSetVar(style, name, v) {
  if (!style) return;
  if (v) { if (style.setProperty) style.setProperty(name, v); else style[name] = v; }
  else if (style.removeProperty) style.removeProperty(name);
  else delete style[name];
}
function eclLocalZone() { try { return new Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch (e) { return "UTC"; } }
// Is the element's height fixed by the page, so that a taller chart would run over what stands below it? An element that
// grows with what is in it (no height, or a least height) is not, nor is one that scrolls. Asked before the chart is in it.
function eclFixed(el, doc, win) {
  var h = el.clientHeight, cs = null, probe, same;
  if (!(h >= 120)) return false;
  try { cs = win.getComputedStyle ? win.getComputedStyle(el) : null; } catch (e) { cs = null; }
  if (cs && /auto|scroll/.test(cs.overflowY || "")) return false;
  probe = doc.createElement("div");
  probe.style.height = h + 200 + "px";
  probe.style.flex = "none";
  el.appendChild(probe);
  same = el.clientHeight === h;
  el.removeChild(probe);
  return same;
}
function eclLocale(doc, win) {
  var l = doc && doc.documentElement && doc.documentElement.getAttribute ? doc.documentElement.getAttribute("lang") : "";
  if (!l && win.navigator && win.navigator.language) l = win.navigator.language;
  return l && /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(l) ? l : "en";
}
function eclWarn(m) { if (typeof console !== "undefined" && console.warn) console.warn(m); }
// A chart type, an indicator or a setting of one that the chart does not know is left out of the picture, as it always
// was; eclCheck says so in the console, each thing once a page, with the name that was probably meant. type and inds: the
// options "type" and "indicators" as the page gave them.
var eclSaid = {};
function eclSay(m) { if (!eclSaid["$" + m]) { eclSaid["$" + m] = 1; eclWarn("ExchangesChart: " + m); } }
// How many letters to change, add, leave out or swap with their neighbour to make a into b.
function eclApart(a, b) {
  var d = [], i, j;
  for (i = 0; i <= a.length; i++) {
    d[i] = [i];
    for (j = 1; j <= b.length; j++) {
      d[i][j] = !i ? j : Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
      if (i > 1 && j > 1 && a.charAt(i - 1) === b.charAt(j - 2) && a.charAt(i - 2) === b.charAt(j - 1)) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 0.9);
    }
  }
  return d[a.length][b.length];
}
// Names in wide use elsewhere that are not a slip of the chart's own.
var ECL_ALSO = { bb: "boll", bbands: "boll", ma: "sma", movingaverage: "sma", vol: "volume", sar: "psar", parabolicsar: "psar", williamsr: "willr", volumeprofile: "vpvr", ohlc: "bars", mountain: "area", pointandfigure: "pnf" };
// The name of the list that x was probably meant to be, or "": the nearest that is a letter or two away (one in a short
// name), or that x starts with ("bollinger", "stochastic", "candlestick").
function eclNear(x, list) {
  var a = String(x).toLowerCase().replace(/[^a-z0-9]/g, ""), best = "", least = 99, k, b, n, i;
  if (!a || a.length > 40) return "";
  if (eclHas(ECL_ALSO, a) && list.indexOf(ECL_ALSO[a]) >= 0) return ECL_ALSO[a];
  for (k = 0; k < list.length; k++) {
    b = list[k].toLowerCase();
    n = eclApart(a, b);
    for (i = 0; i < a.length && a.charAt(i) === b.charAt(i);) i++;
    if (i === b.length && i > 2) n = Math.min(n, 1 - i / 100);
    if (n < least && (n <= (Math.min(a.length, b.length) < 5 ? 1 : 2) || i >= 5)) { least = n; best = list[k]; }
  }
  return best;
}
function eclMeant(x, list) { var n = eclNear(x, list); return n ? ' Did you mean "' + n + '"?' : ""; }
function eclKeys(o, out) { for (var k in o) if (eclHas(o, k)) out.push(k); return out; }
var ECL_IND_ALL = { type: 1, id: 1, color: 1, colors: 1, widths: 1, dashes: 1, hidden: 1 };
function eclCheck(type, inds) {
  var h = ecpTables(), types = h.types, all = h.ind, k, j, s, t, def, own, given;
  function name(x) { return '"' + String(x).slice(0, 60) + '"'; }
  if (type && types.indexOf(type) < 0) eclSay("there is no chart type " + name(type) + (types.length > 8 ? "." : " in what is loaded: more come with exchanges-chart.types.") + eclMeant(type, types) + " All of them: https://chart.info/docs/chart-types");
  for (k = 0; inds && k < inds.length && k < 100; k++) {
    s = inds[k];
    t = typeof s === "string" ? s : s && s.type;
    if (t === "formula") continue;
    if (typeof t !== "string" || !eclHas(all, t)) {
      eclSay((t ? "there is no indicator " + name(t) + (ecAddon.of("studies") ? "." : " in what is loaded: more come with exchanges-chart.studies.") + eclMeant(t, eclKeys(all, []).filter(function (n) { return n !== "ecp"; })) :
        'an indicator needs a type, as in { type: "sma", n: 50 }.') + " All of them: https://chart.info/docs/indicators");
      continue;
    }
    if (typeof s === "string") continue;
    def = all[t];
    own = eclKeys(def.f || {}, eclKeys(def.e || {}, eclKeys(def.p || {}, []))).concat(def.tm || [], def.src ? ["src"] : []);
    given = eclKeys(s, []);
    for (j = 0; j < given.length; j++) if (!ECL_IND_ALL[given[j]] && own.indexOf(given[j]) < 0) {
      eclSay("the indicator " + name(t) + " has no setting " + name(given[j]) + ". " + (own.length ? "It takes " + own.join(", ") + "." : "It takes none."));
    }
  }
}
// The params of a getBars() or subscribe() call: from and to in Unix ms and in seconds (many data servers count
// seconds), countBack bars wanted, firstRequest for the first load of a symbol and interval.
function eclParams(symbol, R, from, to, countBack, first) {
  var p = { symbol: symbol, resolution: R.code };
  if (eclOk(from)) { p.from = from; p.to = to; p.fromSeconds = Math.floor(from / 1000); p.toSeconds = Math.floor(to / 1000); p.countBack = countBack; p.firstRequest = first; }
  return p;
}
// What getBars() gave: a list of bars, { bars, noData }, or columns.
function eclBarsOf(out) {
  if (out && typeof out === "object" && !eclList(out) && out.bars) return { bars: out.bars, noData: out.noData === true };
  var empty = !out || (eclList(out) && !out.length);
  return { bars: out || [], noData: empty || !!(out && out.noData === true) };
}
// Calls feed[name] with args and hands its answer to done(answer, error) once: a promise or a plain value. A method
// that throws, or a promise that fails, is an error.
function eclAsk(feed, name, args, done) {
  var settled = false, r;
  function ok(v) { if (!settled) { settled = true; done(v, null); } }
  function bad(e) { if (!settled) { settled = true; done(null, e || new Error(name + " failed")); } }
  try { r = feed[name].apply(feed, args); } catch (e) { bad(e); return; }
  if (r && typeof r.then === "function") r.then(ok, bad); else ok(r);
}
// Calls feed[name](params) and hands its answer to done(answer, error) once: a promise, a plain value, or the callbacks
// it was given (getBars(params, onResult, onError)).
function eclCall(feed, name, params, done) {
  var settled = false;
  function ok(v) { if (!settled) { settled = true; done(v, null); } }
  function bad(e) { if (!settled) { settled = true; done(null, e || new Error("getBars failed")); } }
  var r;
  try { r = feed[name](params, ok, bad); } catch (e) { bad(e); return; }
  if (r && typeof r.then === "function") r.then(ok, bad);
  else if (r !== undefined) ok(r);
}

// ======================================================================================================================
// 5. A made-up datafeed for trying the library
// ======================================================================================================================
// randomWalkFeed({ start, volatility, seed, tickMs, resolutions }): a datafeed of invented prices, a random walk that
// ends near start at the present and moves about volatility (a fraction, 0.02) a day, less a shorter bar. Its history is the same for every request of
// one symbol and interval; subscribe() sends a new price every tickMs (1000) as the current bar. Never real prices.
function eclRandomWalkFeed(opt) {
  opt = opt || {};
  var start = eclOk(+opt.start) && +opt.start > 0 ? +opt.start : 100, vol = eclOk(+opt.volatility) && +opt.volatility > 0 ? Math.min(0.5, +opt.volatility) : 0.02;
  var seed = eclOk(+opt.seed) ? +opt.seed >>> 0 : 20261218, tickMs = eclOk(+opt.tickMs) && +opt.tickMs >= 50 ? +opt.tickMs : 1000;
  var sets = {};
  // Each symbol and interval's bars: times ascending, made backwards from the present when first asked for.
  function set(symbol, R) {
    var key = symbol + "|" + R.code;
    if (sets[key]) return sets[key];
    var h = seed;
    for (var i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 2654435761) >>> 0;
    // vol: one bar's usual move, the day's scaled by the square root of the bar's length.
    var S = sets[key] = { R: R, rnd: eclRng(h), bars: [], Z: ecZone("UTC"), vol: vol * Math.sqrt(R.ms / 864e5) };
    var now = eclBucket(Date.now(), R, S.Z);
    S.bars.push(eclWalkBar(S, now, start, R));
    return S;
  }
  function older(S, until, count) {
    var guard = 0;
    while ((S.bars[0].time > until || count > 0) && guard++ < 20000) {
      var first = S.bars[0], t = eclBucket(first.time - 1, S.R, S.Z);
      // Walked backwards: this bar closes at the next bar's open.
      var b = eclWalkBar(S, t, first.open, S.R, true);
      S.bars.unshift(b);
      if (t <= until) count--;
    }
  }
  var Pr = typeof Promise !== "undefined" ? Promise : null;
  return {
    resolutions: opt.resolutions || ECL_RES_DEFAULT.slice(),
    getBars: function (p) {
      var R = eclRes(p.resolution) || eclRes("1D"), S = set(p.symbol || "", R), to = eclOk(p.to) ? p.to : Date.now(), n = p.countBack || 300;
      older(S, to, n);
      var out = [];
      for (var i = S.bars.length - 1; i >= 0 && out.length < n; i--) if (S.bars[i].time <= to) out.unshift(eclCopyBar(S.bars[i]));
      return Pr ? Pr.resolve(out) : out;
    },
    subscribe: function (onBar, p) {
      var R = eclRes(p && p.resolution) || eclRes("1D"), S = set((p && p.symbol) || "", R);
      var tm = setInterval(function () {
        var last = S.bars[S.bars.length - 1], now = eclBucket(Date.now(), R, S.Z);
        if (now > last.time) { last = { time: now, open: last.close, high: last.close, low: last.close, close: last.close, volume: 0 }; S.bars.push(last); }
        var step = S.vol * Math.sqrt(Math.min(1, tickMs / R.ms)) * eclGauss(S.rnd);
        last.close = +(last.close * Math.exp(step)).toPrecision(8);
        if (last.close > last.high) last.high = last.close;
        if (last.close < last.low) last.low = last.close;
        last.volume = Math.round(last.volume + 5 + S.rnd() * 40);
        onBar(eclCopyBar(last));
      }, tickMs);
      return function () { clearInterval(tm); };
    }
  };
}
function eclCopyBar(b) { return { time: b.time, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume }; }
// One made-up bar at time t: from price p (its open, or with back its close) by one step of the walk.
function eclWalkBar(S, t, p, R, back) {
  var vol = S.vol, step = vol * eclGauss(S.rnd) + vol * 0.02;
  var a = p, b = p * Math.exp(back ? -step : step), hi = Math.max(a, b) * (1 + Math.abs(eclGauss(S.rnd)) * vol * 0.4), lo = Math.min(a, b) * (1 - Math.abs(eclGauss(S.rnd)) * vol * 0.4);
  var o = back ? b : a, c = back ? a : b;
  return { time: t, open: +o.toPrecision(8), high: +hi.toPrecision(8), low: +lo.toPrecision(8), close: +c.toPrecision(8), volume: Math.round(800 + S.rnd() * 2400) };
}
// A seeded random number generator (mulberry32) and a normal draw from it (Box-Muller).
function eclRng(a) {
  return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function eclGauss(rnd) { var u = 1 - rnd(), v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

// ======================================================================================================================
// 6. The library object
// ======================================================================================================================
// window.ExchangesChart in a page, module.exports under require(), the default export of the ES module. Every name is
// documented in src/chart-lib.d.ts and on /widgets/developers.
function eclShare() { return ecAddon.of("share"); }
// options.share as the engine takes it (src/chart-share.js). Left out: the Share button, with pictures and a plain link to the
// page the chart stands on; false: none; true, or an object without url: pictures alone. The core without the share part has no button.
function eclShareOf(s) { return s === undefined || s === null ? { url: "page" } : s; }
var ExchangesChart = {
  version: ECL_VERSION,
  create: eclCreate,
  // Any grid of figures as a 3D surface or 3D bars the reader can turn (src/chart-lib-3d.js, the 3D file).
  surface: function (target, options) {
    if (!eclSurfaceMake) throw new Error("ExchangesChart: load exchanges-chart.3d for this");
    return eclSurfaceMake(target, options);
  },
  // Charts side by side, moving and pointing together (the engine's ecSync on their engines; options.range or
  // options.crosshair false leaves that part out); returns a function that unjoins them, also as its destroy().
  sync: function (charts, opt) {
    var list = [];
    for (var i = 0; charts && i < charts.length; i++) list.push(charts[i] && charts[i].engine ? charts[i].engine : charts[i]);
    var s = ecSync(list, opt), off = function () { s.destroy(); };
    off.destroy = off;
    return off;
  },
  parseTime: eclTime,
  toColumns: function (bars) { var c = eclColumns(bars); delete c.skipped; return c; },
  resolution: function (r) { var R = eclRes(r); return R ? { code: R.code, unit: R.unit, n: R.n, ms: R.ms } : null; },
  // The chart's words in English with a note for each, for translating through options.labels.
  words: function () { return ecLabels(); },
  randomWalkFeed: eclRandomWalkFeed,
  // A chart's state (getState()) as a short text for a link, and such a text read back: { charts: [state], ... } or
  // { err: "cut" | "version" | "bad" }.
  // The symbol travels as the text's market.
  packState: function (state) {
    var s = eclShare(), x = {}, k;
    if (!s || !state || typeof state !== "object") return "";
    for (k in state) if (Object.prototype.hasOwnProperty.call(state, k)) x[k] = state[k];
    if (!x.market && typeof x.symbol === "string") x.market = x.symbol;
    delete x.symbol;
    return s.pack(x);
  },
  readState: function (text) {
    var s = eclShare(), r = s ? s.unpack(text) : { err: "bad" }, k;
    if (r && r.charts) for (k = 0; k < r.charts.length; k++) if (r.charts[k].market) r.charts[k].symbol = r.charts[k].market;
    return r;
  },
  tradingSimulator: ecrSimulator, // R5-trade: a paper broker for demonstrations and tests
  // Ready-made datafeeds (src/chart-feeds.js): feeds.udf(baseUrl), feeds.fromJsApi(datafeed), feeds.socket(options),
  // feeds.poll(getBars, options).
  feeds: ecuFeeds,
  // A developer's own indicator in every chart's menu (src/chart-ext.js says what a definition holds). Returns a
  // function that takes it out again. The charts already on the page read their words again, so that it has its name
  // in their menus too.
  registerIndicator: function (def) {
    var off = ecpRegisterIndicator(def), k;
    eclEach(eclCharts, function (r) { r.words(); });
    return function () { off(); eclEach(eclCharts, function (r) { r.words(); }); };
  },
  // The ids of the indicators registered so.
  indicators: function () { return ecpIndicators(); },
  // For the library's own add-on files (exchanges-chart.drawings and the like, loaded after the core build): the
  // modules' exports they need and the add-ons a build already holds. scripts/build.mjs fills it in (step 2b9).
  hooks: null
};
// Every chart the library makes has the developer's extension points, and they read times as the library does.
ecAddon(ecpAddon);
ecpUseTime(eclTime);

export { ExchangesChart, ECL_VERSION, eclFixed, ECL_PASS, ECL_EXT, ECL_EVENTS, ECL_TOKENS, ECL_BASE, ECL_RES_DEFAULT, eclCreate, eclTime, eclRow, eclColumns, eclMine, eclRes, eclResOf, eclBucket, eclResName, eclTheme, eclToken, eclRandomWalkFeed, eclUseCss, eclAddCss, eclPageCss, eclUseSurface, eclSetVar, eclLocale, eclShareOf };
