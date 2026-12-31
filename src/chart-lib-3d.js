// The free chart library's 3D file (22 December 2026): exchanges-chart.3d.min.js, an add-on file for either build of the
// library (LIB_ADDONS in scripts/build.mjs), so that a page without 3D loads nothing of it. It holds the 3D chart
// (src/chart-3d.js), a price chart's 3D view (src/chart-view3d.js), the 3D / 2D button (src/chart-view3d-door.js, which
// registers itself), how a chart opens (src/chart-lib-open3d.js) and their stylesheet (public/chart3d.css). Every chart made after it
// is loaded opens in 3D and has the button (options.view3d: "flat" or false otherwise). Since version 1.17 the whole library fetches this file by itself;
// chart.view3d() (src/chart-lib.js) turns a chart from code. The words of the 3D chart join the chart's own, each name
// after "e3_", so that options.labels and ExchangesChart.words() hold every word. Plain ES5.
//
// Since version 1.5.0 (23 December 2026) it also gives a page the 3D chart by itself, for any grid of figures:
//   var s = ExchangesChart.surface(element or selector, {
//     data: { z: [[...], ...], rows: [...], cols: [...], rowName, colName, rowsLong, colsLong },   (or the rows alone)
//     mode: "surface" | "bars", title, format, base, tone, theme, colors, view: { yaw, pitch, zoom }, ... });
// view: angles in radians; pitch is the tilt, from 1.45 (nearly straight down) to -1.45 (from underneath, nearly straight up).
// z is a list of rows, each a list of numbers; null where there is no figure; at most ECS_MAX rows and as many columns.
// format: "number" (as many decimals as the figures need), "percent" (the figures are percentages, written with their
//   sign), a number of decimals, or a function that writes one figure.
// base: the figure the picture stands on and is coloured from (0): above it the up colour, below it the down colour.
//   "min": a round figure at or under the lowest one, for levels such as a volatility or a temperature.
// tone: "updown" or "accent" (one colour); "accent" when base is "min".
// barShape, rowColors, shades (1.12.0): how the bars look, each off unless asked for; the head of src/chart-3d.js says what they do.
// The 3D chart itself always stands on nought: the figures are handed to it less the base, and every place that writes
// one, or reports one in the event "hover", adds the base again.
// share: as on a price chart (src/chart-lib.js), with the picture as shown; the window is the share part's.
// The handle's functions are listed in src/chart-lib.d.ts (Surface). The mark is the 3D chart's own.

import { ecAddon } from "./chart-engine.js";
import { eclShareOf, eclTheme, eclPageCss, eclUseSurface, eclSetVar, eclLocale, eclFixed, ECL_BASE, ECL_VERSION } from "./chart-lib.js";
import { e3Create, e3Labels, e3NiceTicks } from "./chart-3d.js";
import { eoAddon, eoFits } from "./chart-open3d.js";
import { evAddon } from "./chart-view3d.js";

var ECS_MAX = 200;
var ECS_VARS = { background: "--e3-bg", text: "--e3-ink", muted: "--e3-muted", grid: "--e3-line", up: "--e3-rise", down: "--e3-fall", accent: "--e3-accent", font: "--e3-font" };
// The options handed to the 3D chart as they are.
var ECS_PASS = ["mode", "title", "locale", "height", "autoRotate", "toolbar", "wheel", "mesh", "source", "barShape", "rowColors", "shades"];

function ecsOk(x) { return typeof x === "number" && isFinite(x); }
function ecsList(x) { return !!x && typeof x === "object" && typeof x.length === "number"; }
// The page's data as { z, rows, cols, ... }, checked: a mistake is said, never drawn as something else.
// The option "data" left out or null is an empty surface, at the start and in setOptions alike (setData() with nothing is a mistake, and said).
function ecsNone(d) { return d === undefined || d === null ? [] : d; }
function ecsData(d) {
  if (ecsList(d)) d = { z: d };
  if (!d || !ecsList(d.z)) throw new Error("ExchangesChart.surface: data needs z, a list of rows, each a list of numbers");
  var z = d.z, C = 0, i, j, lo = Infinity, hi = -Infinity;
  for (i = 0; i < z.length; i++) {
    if (!ecsList(z[i])) throw new Error("ExchangesChart.surface: row " + i + " of z is not a list of numbers");
    C = Math.max(C, z[i].length);
  }
  if (z.length > ECS_MAX || C > ECS_MAX) throw new Error("ExchangesChart.surface: at most " + ECS_MAX + " rows and " + ECS_MAX + " columns, and z has " + z.length + " by " + C + ". Join neighbouring cells first");
  for (i = 0; i < z.length; i++) for (j = 0; j < z[i].length; j++) if (ecsOk(z[i][j])) { lo = Math.min(lo, z[i][j]); hi = Math.max(hi, z[i][j]); }
  return { d: d, z: z, lo: lo, hi: hi, any: hi >= lo };
}
// The colours of the rows, checked in the same way: a list with a colour, a list of colours or null for each row.
function ecsColors(x) {
  if (x === undefined || x === null) return;
  if (!ecsList(x)) throw new Error("ExchangesChart.surface: rowColors is a list with a colour for each row, such as [\"#e2620f\", \"#1f6fd6\"]");
  for (var i = 0; i < x.length; i++) {
    var c = x[i], ok = c === null || c === undefined || typeof c === "string", j;
    if (!ok && ecsList(c) && c.length) for (j = 0, ok = true; j < c.length; j++) if (typeof c[j] !== "string") ok = false;
    if (!ok) throw new Error("ExchangesChart.surface: rowColors[" + i + "] is not a colour, a list of colours or null");
  }
}
// The base as a number.
function ecsBase(base, D) {
  if (base === "min") return D.any ? e3NiceTicks(D.lo, D.hi, 5).lo : 0;
  return ecsOk(base) ? base : 0;
}
// Writes one figure (format as in the head of this file); null leaves it to the 3D chart, which writes percentages.
function ecsWriter(format, locale, D) {
  if (typeof format === "function") return function (v) { return String(format(v)); };
  if (format === "percent") return null;
  var size = D.any ? Math.max(D.hi - D.lo, 1e-9) : 1, dec = ecsOk(format) ? format : 3 - Math.floor(Math.log(size) / Math.LN10), f = null;
  dec = Math.max(0, Math.min(10, Math.round(dec)));
  var o = { maximumFractionDigits: dec, minimumFractionDigits: ecsOk(format) ? dec : 0 };
  try { f = new Intl.NumberFormat(locale, o); } catch (e) { try { f = new Intl.NumberFormat("en", o); } catch (e2) { f = null; } }
  return function (v) { v = Math.abs(v) < 1e-12 ? 0 : v; return f ? f.format(v) : v.toFixed(dec); };
}
// The labels of a chart, those of the 3D chart after "e3_", as the 3D chart takes them.
function ecsLabels(labels) {
  var out = {}, k;
  for (k in labels || {}) if (k.slice(0, 3) === "e3_") out[k.slice(3)] = labels[k];
  return out;
}

function eclSurface(target, options) {
  var doc = target && target.ownerDocument ? target.ownerDocument : typeof document !== "undefined" ? document : null;
  var el = typeof target === "string" ? (doc && doc.querySelector ? doc.querySelector(target) : null) : target;
  if (!el || typeof el.appendChild !== "function") throw new Error("ExchangesChart.surface: no element " + (typeof target === "string" ? "matches " + target : "was given"));
  doc = el.ownerDocument || doc;
  var win = (doc && doc.defaultView) || (typeof window !== "undefined" ? window : {}), o = {}, k, base = 0, D, v3, root;
  for (k in options || {}) o[k] = options[k];
  if (!o.locale) o.locale = eclLocale(doc, win);
  if (o.height === undefined && el.clientHeight >= 120) o.height = "fill";
  D = ecsData(ecsNone(o.data));

  function tone() { return (o.tone || (o.base === "min" ? "accent" : "updown")) === "accent" ? "accent" : ""; }
  // The Share button, as on a price chart (options.share; the window is the share part's: without that file there is no button).
  function openShare(v, btn) { var A = ecAddon.of("share"), S = {}, s = eclShareOf(o.share), k; if (!A || o.share === false) return; for (k in s) S[k] = s[k]; S.video = filmer(); A.share3(v, S, o.labels, btn); }
  function sharer() { return ecAddon.of("share") && o.share !== false ? openShare : null; }
  // "Save video", as on a price chart (options.video; src/chart-lib-video-door.js).
  function filmer() {
    var A = ecAddon.of("videodoor");
    return A && A.film && o.share !== false && o.video !== false ? A.film(v3, { labels: o.labels, locale: o.locale, picture: function (b) { openShare(v3, b); } }) : null;
  }
  function film() { var F = filmer(); return F ? { text: F.save, fn: function (v, b) { F.open(b); } } : null; }
  // The options that follow from the page's: the writer of figures and the tone.
  function derived(p) {
    var w = ecsWriter(o.format, o.locale, D);
    p.value = p.tick = w ? function (v) { return w(v + base); } : base ? function (v) { return percent(v + base); } : null;
    p.tone = tone();
    return p;
  }
  function percent(v) {
    var s = Math.abs(v).toFixed(Math.abs(v) >= 1000 ? 0 : 1).replace(/\.0$/, "");
    return (v > 0 ? "+" : v < 0 ? "\u2212" : "") + s + "%";
  }
  function grid() {
    var d = D.d, z = [], i, j, r;
    for (i = 0; i < D.z.length; i++) {
      for (j = 0, r = []; j < D.z[i].length; j++) r.push(ecsOk(D.z[i][j]) ? D.z[i][j] - base : null);
      z.push(r);
    }
    return { z: z, rows: d.rows, cols: d.cols, rowsLong: d.rowsLong, colsLong: d.colsLong, rowName: d.rowName, colName: d.colName };
  }
  function paint() {
    var T = eclTheme(o.theme, o.colors), t, side = T.base === "dark" ? "dark" : "light";
    for (t in ECS_VARS) eclSetVar(root.style, ECS_VARS[t], T.tokens ? T.tokens[t] || (t === "font" || T.base === "auto" ? "" : ECL_BASE[side][t]) : "");
    v3.setOptions({ theme: T.base });
  }
  // The first view, and the one Reset view goes back to.
  function look(view) {
    var h = v3.getView(), w = view || {};
    v3.setOptions({ home: { yaw: ecsOk(w.yaw) ? w.yaw : h.yaw, pitch: ecsOk(w.pitch) ? w.pitch : h.pitch } });
    v3.setView({ yaw: w.yaw, pitch: w.pitch, zoom: w.zoom });
  }

  ecsColors(o.rowColors);
  eclPageCss(doc, o, el);
  base = ecsBase(o.base, D);
  var first = derived({ labels: ecsLabels(o.labels) });
  for (k = 0; k < ECS_PASS.length; k++) if (o[ECS_PASS[k]] !== undefined) first[ECS_PASS[k]] = o[ECS_PASS[k]];
  first.within = eclFixed(el, doc, win);
  first.share = sharer();
  // Under a saved or shared picture: options.share.credit, as on a price chart, else the source's name.
  first.picture = function () {
    var c = o.share && typeof o.share === "object" ? o.share.credit : "";
    try { if (typeof c === "function") c = c(); } catch (e) { c = ""; }
    return c ? [].concat(c).join(" ") : (o.source && o.source.text) || "";
  };
  v3 = e3Create(el, first);
  v3.setOptions({ video: film() });
  root = el.firstChild;
  paint();
  v3.setGrid(grid());
  if (o.view) look(o.view);

  var api = { element: el, version: ECL_VERSION };
  api.setData = function (data) {
    D = ecsData(data);
    o.data = data;
    base = ecsBase(o.base, D);
    v3.setOptions(derived({}));
    v3.setGrid(grid());
    return api;
  };
  api.setOptions = function (part) {
    part = part || {};
    var p = {}, i, again = "base" in part;
    if ("data" in part) ecsData(ecsNone(part.data));
    ecsColors(part.rowColors);
    for (i in part) o[i] = part[i];
    for (i = 0; i < ECS_PASS.length; i++) if (ECS_PASS[i] in part) p[ECS_PASS[i]] = part[ECS_PASS[i]];
    if ("labels" in part) p.labels = ecsLabels(o.labels);
    if ("data" in part) D = ecsData(ecsNone(part.data));
    base = ecsBase(o.base, D);
    if ("share" in part) p.share = sharer();
    if ("share" in part || "video" in part || "labels" in part) p.video = film();
    v3.setOptions(derived(p));
    if ("theme" in part || "colors" in part) paint();
    if (again || "data" in part) v3.setGrid(grid());
    if (part.view) look(part.view);
    return api;
  };
  api.setTheme = function (theme, colors) { return api.setOptions({ theme: theme, colors: colors || null }); };
  api.getView = function () { return v3.getView(); };
  api.setView = function (view) { v3.setView(view); return api; };
  // "hover": the cell under the pointer or the arrow keys, with its own figure; "options": what the reader changed.
  api.on = function (name, fn) {
    if (name !== "hover") return v3.on(name, fn);
    return v3.on(name, function (h) {
      if (!h) { fn(null); return; }
      fn({ row: h.row, col: h.col, rowLabel: h.rowLabel, colLabel: h.colLabel, value: ecsOk(h.value) ? D.z[h.row][h.col] : null, source: h.source });
    });
  };
  api.share = function () { openShare(v3, null); return api; };
  api.video = function () { var F = filmer(); if (F) F.open(null); return api; };
  api.toPNG = function () { return v3.toPNG(); };
  api.resize = function () { v3.resize(); return api; };
  api.flush = function () { v3.flush(); return api; };
  api.destroy = function () { v3.destroy(); };
  return api;
}

ecAddon({
  name: "lib3d", make3: e3Create, view: evAddon, fits: eoFits, // for the video file (src/chart-lib-video.js)
  quiet: true, // nothing on the toolbar: a chart that takes it later keeps the interval menu that the library put there
  setup: function (h) { var W = e3Labels(); for (var k in W) h.words.push(["e3_" + k, W[k].text, W[k].note]); },
  make: function () { return {}; }
});
// With the button's chart, the 3D view as the site has it: the buttons that rest in 3D lead to the flat chart, and the pictures are those seen.
eoAddon.lib = eoAddon.quiet = true;
eoAddon.sharer = function () { return ecAddon.of("share"); };
ecAddon(eoAddon);
eclUseSurface(eclSurface);

export { eclSurface, ecsData, ecsBase, ecsWriter };
