// The exchanges.com 3D chart: an optional three-dimensional view of a grid of figures (rows by columns, a height for
// each cell), drawn on canvas with no outside code, for the pages that already show the site's own 2D price chart
// (src/chart-engine.js) and for the embeds other sites put on their pages. Plain ES5 (var, function; no arrow
// functions, classes or template strings) like src/series-view.js. Its only imports are three small helpers of
// src/series-view.js and the mark of src/chart-mark.js; scripts/build.mjs drops those lines and wraps this file as public/chart3d.js, which sets
// window.EXC3 (the names bound to window.EXS). Nothing here touches window or document when the file is loaded, so
// node can import it for the tests. Every exported name starts e3.
//
// What it shows (from the daily price histories the site holds):
//   e3Seasonality(S)       one market: rows are years, columns the twelve months, each cell that month's return in %
//   e3Terrain(list, n)     several markets: rows are markets, columns time buckets (weeks over a year, say), each cell
//                          the cumulative % change from the market's first bucket
// Either as a smooth shaded surface or as 3D bars; the reader switches between them.
//
// var v = EXC3.e3Create(el, options) fills an empty element with the chart and returns its handle:
//   v.setGrid({ z: [[...]], rows: [labels], cols: [labels], title, rowsLong?, colsLong?, rowName?, colName?, kind? })
//       z: rows x columns of numbers (in %), null where a cell has no figure. rowsLong and colsLong, where given, are
//       the fuller labels the readout and the data table use (a month's whole name, a week's full date).
//       Two more forms, for the price charts' 3D view (src/chart-view3d.js), named by form (22 December 2026):
//       "candles": one row; z holds the closes and o, h, l each bar's open, high and low;
//       "ribbons": each row a strip of its own standing on zero (or on the floor), in the colour colors[row].
//       fit: true lets the axis start near the lowest figure instead of at zero (these two forms only); x, depth
//       and tall are the box's sides in world units, where the caller knows the shape of its chart better than the grid does.
//       For these two forms with one row: marks [{ col, value, dir: 1 | -1 | 0 }] (a buy's triangle under its price, a
//       sell's over it, or a dot), links [{ col, value, col2, value2, up }] (a dotted line from an entry to its exit) and
//       levels [{ value, text, price, color, solid }] (a line at a price across the chart, its name and price at the right; where
//       there is little room the name is cut, never the price). One farther from the
//       figures than half their range is left out, so that it does not flatten them. room: [lowest, highest], figures besides that the
//       axis makes room for. below: { h, ticks: [{ down, text, hold }] } (hold: the text whose width is kept free, else its own), for a layer: h world units under the floor that belong to it, for
//       storeys of its own (a price chart's indicators, src/chart-ind3d.js), and the figures at their left edge, each down under the floor.
//       axis: [low, high], the axis exactly so and not on round figures, for a picture whose scale glides (src/chart-video.js).
//       top: the height in px of names of the page's that lie over the top of the drawing, so that they cover no figure.
//   v.setOptions(partial)    any option (see E3_DEFAULTS); redraws
//   v.on("hover", fn)        fn({ row, col, rowLabel, colLabel, value, source }) or fn(null); returns a function that
//                            stops listening. Also "options" ({ mode } or { autoRotate }) when the reader changes one, and "click"
//                            ({ row, col, x, y, by: "mouse" | "touch" | "key" }; row and col -1 beside the figures; x and y on the drawing).
//   v.toPNG()                a data: address of the chart as drawn, with its title, colour scale and credit
//   v.getView() / v.setView({ yaw, pitch, zoom })   the camera, in radians
//   v.resize() / v.flush() / v.destroy()
// Options: mode "surface" | "bars"; theme "site" | "light" | "dark" | "auto"; locale (Intl number formats); value(v)
// (a function that writes a value, in %, for the readout, the ticks, the scale and the table); labels ({ key: text },
// see e3Labels()); credit and source ({ text, href }, real links); height (px, or "fill"); autoRotate (a slow turn
// until the reader touches it; never started by itself under prefers-reduced-motion); toolbar (false hides the
// buttons); wheel "zoom" | "ctrl" | "off"; mesh true | false | "auto" (lines along the surface's cells); tone "accent"
// (one colour for figures that are neither rise nor fall, as volume); home ({ yaw, pitch }, the first view); dist (how far the camera
// stands, for a gentler perspective); fit "view"
// (the size follows the turn, for a footprint much wider than deep); views ([{ id, text, tip, icon, off }]) and view, a
// choice of pictures at the start of the toolbar, told by the event "view" (id); cell(row, col) (what the readout says
// of a cell: { head, value, more: [[name, text]], dir }); tick(v) (a figure on the axis); narrow (the width in px
// under which the buttons show their icons alone, 560); picture (the sources under a
// saved picture, a text or a function that gives it); share(handle, button): the Share button was pressed (without it there is
// none); the page opens the window (echShare3 in src/chart-share.js), which draws on handle.canvas(); video ({ text, fn(handle,
// button) }: a button beside "Save picture", for a page that makes videos, src/chart-video.js); pixelRatio (dots to a px, for a picture's own size); layer (what else is painted among
// candles or a single ribbon and takes a part of the pointer and the keys: a price chart's drawings, src/chart-draw3d.js. None of its functions
// is asked for by a chart without one: first(c), cell(c, j, when), last(c), words(c), names(), over(c), down, move, up, tap, dbl, pinch, cursor,
// leave, key, hover, busy, pic; and, with grid.below, below(c) and pick(x, y)).
// Three for how bars look (27 December 2026), each off unless asked for: barShape "tube" (round bars; "box"); rowColors, a list with a
// colour for each row of bars, or a list of colours from the smallest figure to the largest, null for the usual ones (the colour key
// then has a scale for each row, up to E3_KEYS); shades "strong" (from pale to dark, so that figures are told apart by their colour;
// "soft"), for bars and the surface.
//
// How it is drawn. The cells stand on a footprint in the x-z plane: columns along x, rows along z (row 0 at the back),
// height y = value x ky. The camera turns round the footprint's centre: yaw about the vertical axis, then pitch (held
// between 83 degrees above and 83 below, so it never goes over the top), at a fixed distance, with a gentle perspective. Every
// piece of the picture lies inside the vertical prism over its own cell (a bar) or over the square between four cell
// centres (a patch of the surface), and those prisms do not overlap, so painting them in grid order, the rows farthest
// from the camera first and, within a row, the columns farthest first, is an exact painter's order (e3Order): nothing
// drawn later can lie behind anything drawn earlier. The surface is cut at the zero plane once, when the grid is set
// (e3ClipY), so what lies below zero is painted first, then the translucent zero plane, then what lies above it (the
// reverse when the camera is below zero). Each face is lit by a light fixed to the viewer (upper left; seen from underneath, lower left), with
// its colour from a table worked out once per palette, so a frame builds no colour strings.
//
// From underneath (29 December 2026: until then the tilt stopped at 7 degrees above level). From E3_ABOVE up every picture is
// what it was; under it (low) these differ. Two things are easily confused: CAM.py < 0, the camera is below zero, decides what lies in front of
// the zero plane; the tilt is about the middle of the axis, so on a chart of rises alone it is below level before the camera is below
// zero. The rest is in docs/areas/charts/underside.md.
//
// The parts of the file:
//   1 small helpers   2 words   3 numbers   4 data: seasonality and terrain   5 geometry maths   6 colours
//   7 the instance (page parts, layout, drawing, pointer and keyboard, toolbar, table, picture, themes)

import { hsOk, hsMs, hsFromMs } from "./series-view.js";
// The mark "Charts by Exchanges.com" on every chart, in the same wrapper (scripts/build.mjs).
import { ecmDraw, ecmGuard, ecmPress, ecmPut } from "./chart-mark.js";

// ======================================================================================================================
// 1. Small helpers
// ======================================================================================================================

function e3Clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
function e3Copy(dst, src) { if (src) for (var k in src) if (Object.prototype.hasOwnProperty.call(src, k)) dst[k] = src[k]; return dst; }
// "{row}, {col}" with the values given; a missing value leaves nothing.
function e3Fill(tpl, vals) {
  return String(tpl == null ? "" : tpl).replace(/\{(\w+)\}/g, function (m, k) { return vals && vals[k] != null ? String(vals[k]) : ""; });
}
var e3Seq = 0;
var E3_DASH = "\u2013";

// ======================================================================================================================
// 2. Words
// ======================================================================================================================
// Every word the chart shows, in English, with a note for translators. The site passes its translations as
// options.labels ({ key: text }); e3Labels() hands it this list so it can make them _t() calls.

var E3_WORDS = [
  ["toolbar", "3D chart tools", "accessible name of the row of buttons above a 3D chart"],
  ["style", "Chart style", "accessible name of the pair of buttons Surface and Bars"],
  ["surface", "Surface", "button: show the 3D chart as a smooth shaded surface; keep short"],
  ["surfaceTip", "Show a smooth shaded surface", "tooltip of the Surface button"],
  ["bars", "Bars", "button: show the 3D chart as a column for each cell; keep short"],
  ["barsTip", "Show a 3D bar for each cell", "tooltip of the Bars button"],
  ["reset", "Reset view", "button that turns the 3D chart back to its first angle and zoom"],
  ["resetTip", "Reset the angle and zoom (or double-click the chart)", "tooltip of the Reset view button"],
  ["rotate", "Auto-rotate", "toggle button: the 3D chart turns slowly by itself"],
  ["rotateTip", "Turn the chart slowly by itself", "tooltip of the Auto-rotate button"],
  ["save", "Save picture", "button that downloads the 3D chart as a PNG picture"],
  ["saveName", "chart-3d", "file name of the saved picture, before the chart's title and the date; letters, digits and hyphens only"],
  ["share", "Share", "a button (verb) at the head of every page: send this page to somebody, or post it. To pass on, not a company's share. One short word; the same in both branches"],
  ["shareTip", "Share this chart", "button and title of the window where a reader shares the price chart they made: as a link or as a picture (share: pass on to others, not a company's share)"],
  ["table", "Data table", "button that shows every figure of the 3D chart as a table"],
  ["tableHide", "Hide data table", "the same button while the table is shown"],
  ["noData", "No data to show", "shown in place of a 3D chart that has no figures"],
  ["noValue", "no data", "the readout of a cell without a figure (a month not finished or missing)"],
  ["seasonTitle", "Seasonality: each month's return, by year", "default title of the seasonality 3D chart"],
  ["terrainTitle", "Returns terrain: change since the first week", "default title of the 3D chart of several markets' cumulative change"],
  ["year", "Year", "what the rows of the seasonality 3D chart are (table heading)"],
  ["month", "Month", "what the columns of the seasonality 3D chart are"],
  ["market", "Market", "what the rows of the terrain 3D chart are (table heading)"],
  ["week", "Week ending", "what the columns of the terrain 3D chart are: the last day of each week"],
  ["rowsW", "Rows", "generic name of a 3D chart's rows when nothing better is known (table heading)"],
  ["colsW", "Columns", "generic name of a 3D chart's columns when nothing better is known"],
  ["figure", "{title}: a 3D chart, {rowName} by {colName} ({rows} \u00d7 {cols}), values from {min} to {max}. The Data table button shows every figure.",
    "accessible description of the whole 3D chart; {rowName} and {colName} name the rows and columns (Year, Month), {rows} and {cols} are counts, {min} and {max} percentages"],
  ["figureEmpty", "{title}: a 3D chart with no data.", "accessible description of a 3D chart with nothing in it"],
  ["stage", "Interactive 3D chart", "accessible name of the drawing area that takes the keyboard"],
  ["keys", "Arrow keys move between cells and read each one. Shift and the arrow keys turn the chart. Plus and minus zoom, 0 resets the view, Escape clears the highlight.",
    "said to screen readers on the 3D chart: how to use it with the keyboard"],
  ["sayCell", "{row}, {col}: {value}", "said to screen readers when a cell is highlighted; {row} a year or market, {col} a month or week, {value} a percentage"],
  ["sayView", "Turned to {yaw} degrees, tilted {pitch} degrees, zoom {zoom}.", "said to screen readers after the reader turns or zooms the 3D chart with the keyboard"],
  ["sayReset", "View reset.", "said to screen readers when the 3D chart's view is reset"],
  ["sayMode", "Now showing: {mode}.", "said to screen readers when the reader switches between Surface and Bars; {mode}: one of those words"],
  ["scale", "Colour key", "heading of the colour scale beside the 3D chart"],
  ["scaleTip", "Height and colour: above zero in the rise colour, below zero in the fall colour", "accessible description of the colour scale"],
  ["wheelHint", "Hold {key} and scroll to zoom", "a hint shown when a person scrolls over the 3D chart; {key}: Ctrl or the Mac command key"],
  ["dragHint", "Drag to turn", "a short hint shown the first time the pointer is over the 3D chart"]
];

// The English words and a note for each: { key: { text, note } }.
function e3Labels() {
  var out = {};
  for (var i = 0; i < E3_WORDS.length; i++) out[E3_WORDS[i][0]] = { text: E3_WORDS[i][1], note: E3_WORDS[i][2] };
  return out;
}
// The words in use: the English ones, each replaced by the caller's where it gave a text.
function e3Words(over) {
  var out = {};
  for (var i = 0; i < E3_WORDS.length; i++) {
    var k = E3_WORDS[i][0];
    out[k] = over && typeof over[k] === "string" && over[k] ? over[k] : E3_WORDS[i][1];
  }
  return out;
}

// ======================================================================================================================
// 3. Numbers
// ======================================================================================================================
// Only through Intl, in the chart's locale; formatters are made once and kept. A locale Intl does not know falls back
// to English.

var e3Fmts = {};
function e3NF(locale, opts, key) {
  var k = locale + "|" + key, f = e3Fmts[k];
  if (f !== undefined) return f;
  try { f = new Intl.NumberFormat(locale, opts); } catch (e) { try { f = new Intl.NumberFormat("en", opts); } catch (e2) { f = null; } }
  e3Fmts[k] = f;
  return f;
}
// A percentage, v in percent (2.5 for 2.5%), with d decimals, written the locale's way ("2,5 %"); signed: a plus sign
// on rises.
function e3FmtPct(v, d, locale, signed) {
  if (!hsOk(v)) return E3_DASH;
  d = e3Clamp(d | 0, 0, 6);
  var o = { style: "percent", minimumFractionDigits: d, maximumFractionDigits: d };
  if (signed) o.signDisplay = "exceptZero";
  var f = e3NF(locale || "en", o, (signed ? "ps" : "p") + d), s = f ? f.format(v / 100) : v.toFixed(d) + "%";
  if (signed && v > 0 && Number(v.toFixed(d)) !== 0 && !/[+\u002b]/.test(s)) s = "+" + s;
  // A fall written with the true minus sign (\u2212), as the site's own figures are.
  return s.replace(/-/g, "\u2212");
}
// The decimals a tick step needs (5 -> 0, 0.5 -> 1, 0.25 -> 2).
function e3StepDecimals(step) {
  step = Math.abs(step);
  if (!(step > 0)) return 0;
  for (var d = 0; d < 6; d++) if (Math.abs(Number(step.toFixed(d)) - step) <= step * 1e-9) return d;
  return 6;
}
// A step of 1, 2, 2.5 or 5 times a power of ten that cuts span into about count parts.
function e3NiceStep(span, count) {
  if (!(span > 0) || !hsOk(span)) return 1;
  var raw = span / Math.max(1, count), p = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), f = raw / p;
  if (f > 9.999999) { p *= 10; f /= 10; }
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}
// Round ticks covering [min, max]: { lo, hi, step, ticks }; lo and hi are ticks themselves, so 0 is one whenever the
// range holds it.
function e3NiceTicks(min, max, count) {
  if (!hsOk(min) || !hsOk(max)) { min = 0; max = 1; }
  if (max < min) { var s = min; min = max; max = s; }
  if (max === min) { var a = Math.abs(min) || 1; min -= a * 0.5; max += a * 0.5; }
  var step = e3NiceStep(max - min, count || 5), lo = Math.floor(min / step + 1e-9) * step, hi = Math.ceil(max / step - 1e-9) * step;
  var dp = Math.min(12, e3StepDecimals(step) + 1), ticks = [];
  for (var k = 0; k < 60; k++) {
    var v = lo + k * step;
    if (v > hi + step * 1e-6) break;
    v = Number(v.toFixed(dp));
    ticks.push(v === 0 ? 0 : v);
  }
  return { lo: ticks[0], hi: ticks[ticks.length - 1], step: step, ticks: ticks };
}

// ======================================================================================================================
// 4. Data: seasonality and terrain
// ======================================================================================================================

var E3_MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
var E3_MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
var e3DFs = {};
function e3DF(locale, opts, key) {
  var k = locale + "|" + key, f = e3DFs[k];
  if (f !== undefined) return f;
  try { f = new Intl.DateTimeFormat(locale, opts); } catch (e) { try { f = new Intl.DateTimeFormat("en", opts); } catch (e2) { f = null; } }
  e3DFs[k] = f;
  return f;
}
// The twelve months' names in a locale, short ("Jan") or whole ("January").
function e3MonthNames(locale, long) {
  var f = e3DF(locale || "en", { month: long ? "long" : "short", timeZone: "UTC" }, long ? "ml" : "ms"), out = [];
  for (var m = 0; m < 12; m++) out.push(f ? f.format(new Date(Date.UTC(2023, m, 15))) : (long ? E3_MONTH : E3_MON)[m]);
  return out;
}
// A date as YYYYMMDD from a series' list, or 0 when it is no date.
function e3Day(d) { return hsOk(d) && d >= 19000101 && d <= 99991231 && hsFromMs(hsMs(d)) === d ? d : 0; }
function e3YM(d) { return Math.floor(d / 10000) * 12 + Math.floor(d / 100) % 100 - 1; }

// The seasonality grid of a daily series S ({ n, d: [YYYYMMDD], c: [closes] }, src/series-view.js's): one row a year,
// one column a month, each cell that month's return in percent: the month's last close over the previous month's last
// close, less 1 (the rule of /seasonality, src/seasonality-view.js). A cell is null when the month or the month before
// it has no close (the first month of a series that starts mid-month has no return), and for the month that holds
// opts.today and everything after it, since that month is not finished. Without opts.today the series' last day is
// taken as yesterday: a series that ends on a month's last day counts that month as finished. Years with no returns at
// either end are left out. opts.locale names the months. Returns { z, rows, cols, rowsLong, colsLong, rowKeys, kind }.
function e3Seasonality(S, opts) {
  opts = opts || {};
  var n = S && S.d && S.c ? Math.min(S.d.length, S.c.length) : 0, pts = [], i, k;
  for (i = 0; i < n; i++) {
    var d = e3Day(S.d[i]), c = S.c[i];
    if (d && hsOk(c) && c > 0) pts.push([d, c]);
  }
  pts.sort(function (a, b) { return a[0] - b[0]; });
  var cols = e3MonthNames(opts.locale, false), colsLong = e3MonthNames(opts.locale, true);
  var out = { z: [], rows: [], cols: cols, rowsLong: [], colsLong: colsLong, rowKeys: [], kind: "seasonality" };
  if (!pts.length) return out;
  // The last close of each month: [year x 12 + month - 1, close].
  var ends = [];
  for (i = 0; i < pts.length; i++) {
    k = e3YM(pts[i][0]);
    if (ends.length && ends[ends.length - 1][0] === k) ends[ends.length - 1][1] = pts[i][1]; else ends.push([k, pts[i][1]]);
  }
  var today = e3Day(opts.today) || hsFromMs(hsMs(pts[pts.length - 1][0]) + 864e5), stop = e3YM(today), ret = {}, any = false;
  for (i = 1; i < ends.length; i++) {
    k = ends[i][0];
    if (k >= stop || ends[i - 1][0] !== k - 1) continue;
    ret[k] = (ends[i][1] / ends[i - 1][1] - 1) * 100;
    any = true;
  }
  if (!any) return out;
  var y0 = Math.floor(ends[0][0] / 12), y1 = Math.floor(Math.min(ends[ends.length - 1][0], stop - 1) / 12), y, rows = [];
  for (y = y0; y <= y1; y++) {
    var row = [], has = false;
    for (var m = 0; m < 12; m++) { var r = ret[y * 12 + m]; row.push(r === undefined ? null : r); if (r !== undefined) has = true; }
    rows.push({ y: y, row: row, has: has });
  }
  while (rows.length && !rows[0].has) rows.shift();
  while (rows.length && !rows[rows.length - 1].has) rows.pop();
  for (i = 0; i < rows.length; i++) {
    out.z.push(rows[i].row);
    out.rows.push(String(rows[i].y));
    out.rowsLong.push(String(rows[i].y));
    out.rowKeys.push(rows[i].y);
  }
  return out;
}

// The terrain grid of several markets ([{ name, t: [ms], c: [closes] }]): one row a market, one column a time bucket,
// each cell the market's cumulative change in percent from its first bucket. buckets: a number of buckets (52 when not
// given) spread evenly from the earliest first time to the latest last time of the markets (opts.from and opts.to set
// that span), the first at its start and the last at its end; or a list of times in ms, each a bucket's end. A bucket's
// figure is the market's last close at or before the bucket's end; null before the market's first close, and when its
// last close is more than one and a half buckets (and at least four days) older than the bucket's end. A market's base
// is its figure in the first bucket where it has one, so every market starts at 0 (one that starts later starts later).
// Returns { z, rows, cols, rowsLong, colsLong, colT, kind }; the columns are labelled with each bucket's end date in
// opts.locale.
function e3Terrain(list, buckets, opts) {
  opts = opts || {};
  var mk = [], lo = Infinity, hi = -Infinity, i, j, k;
  for (i = 0; i < (list ? list.length : 0); i++) {
    var M = list[i] || {}, n = M.t && M.c ? Math.min(M.t.length, M.c.length) : 0, pts = [];
    for (j = 0; j < n; j++) if (hsOk(M.t[j]) && hsOk(M.c[j]) && M.c[j] > 0) pts.push([M.t[j], M.c[j]]);
    pts.sort(function (a, b) { return a[0] - b[0]; });
    if (pts.length) { lo = Math.min(lo, pts[0][0]); hi = Math.max(hi, pts[pts.length - 1][0]); }
    mk.push({ name: M.name == null ? "" : String(M.name), pts: pts });
  }
  var edges = [];
  if (buckets && typeof buckets === "object" && buckets.length != null) {
    for (k = 0; k < buckets.length; k++) if (hsOk(buckets[k])) edges.push(buckets[k]);
    edges.sort(function (a, b) { return a - b; });
  } else if (lo <= hi) {
    var N = hsOk(buckets) && buckets >= 1 ? Math.min(1000, Math.floor(buckets)) : 52;
    var from = hsOk(opts.from) ? opts.from : lo, to = hsOk(opts.to) ? opts.to : hi;
    if (to < from) { var sw = to; to = from; from = sw; }
    if (N === 1) edges.push(to);
    else for (k = 0; k < N; k++) edges.push(Math.round(from + (to - from) * k / (N - 1)));
  }
  var gap = 864e5 * 7;
  if (edges.length > 1) { var gs = []; for (k = 1; k < edges.length; k++) gs.push(edges[k] - edges[k - 1]); gs.sort(function (a, b) { return a - b; }); gap = gs[gs.length >> 1]; }
  var stale = Math.max(gap * 1.5, 4 * 864e5);
  var out = { z: [], rows: [], cols: [], rowsLong: [], colsLong: [], colT: edges.slice(), kind: "terrain" };
  for (i = 0; i < mk.length; i++) {
    var P = mk[i].pts, row = [], base = NaN, at = -1;
    for (k = 0; k < edges.length; k++) {
      var e = edges[k];
      while (at + 1 < P.length && P[at + 1][0] <= e) at++;
      var v = at >= 0 && e - P[at][0] <= stale ? P[at][1] : NaN;
      if (hsOk(v) && !hsOk(base)) base = v;
      row.push(hsOk(v) ? (v / base - 1) * 100 : null);
    }
    out.z.push(row);
    out.rows.push(mk[i].name);
    out.rowsLong.push(mk[i].name);
  }
  var span = edges.length ? edges[edges.length - 1] - edges[0] : 0, loc = opts.locale || "en";
  var fs = e3DF(loc, { month: "short", day: "numeric", timeZone: "UTC" }, "md"), fl = e3DF(loc, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }, "dmy");
  var fy = e3DF(loc, { month: "short", year: "2-digit", timeZone: "UTC" }, "my");
  for (k = 0; k < edges.length; k++) {
    var dt = new Date(edges[k]);
    // Over more than about fourteen months the short label is the month and year; otherwise the day and month.
    out.cols.push(span > 430 * 864e5 ? (fy ? fy.format(dt) : dt.toISOString().slice(0, 7)) : (fs ? fs.format(dt) : dt.toISOString().slice(5, 10)));
    out.colsLong.push(fl ? fl.format(dt) : dt.toISOString().slice(0, 10));
  }
  return out;
}

// A grid as the caller gave it, checked and made flat: { R, C, z (Float64Array, NaN for no figure), rows, cols,
// rowsLong, colsLong, title, rowName, colName, kind, vmin, vmax, M (the largest size of a figure), count }. Rows may be
// of different lengths; the longest sets the columns. At most 200 rows and 200 columns.
function e3Grid(g) {
  g = g || {};
  var src = g.z && g.z.length ? g.z : [], R = Math.min(200, src.length), C = 0, i, j;
  for (i = 0; i < R; i++) C = Math.max(C, src[i] && src[i].length ? Math.min(200, src[i].length) : 0);
  if (!C) R = 0;
  var z = new Float64Array(R * C), vmin = Infinity, vmax = -Infinity, cnt = 0;
  for (i = 0; i < R; i++) for (j = 0; j < C; j++) {
    var v = src[i] ? src[i][j] : null;
    v = typeof v === "number" && isFinite(v) ? v : NaN;
    z[i * C + j] = v;
    if (v === v) { cnt++; if (v < vmin) vmin = v; if (v > vmax) vmax = v; }
  }
  if (!cnt) { vmin = 0; vmax = 0; }
  function lab(list, k, fb) { var x = list && list[k] != null ? String(list[k]) : ""; return x || fb; }
  var rows = [], cols = [], rowsLong = [], colsLong = [];
  for (i = 0; i < R; i++) { rows.push(lab(g.rows, i, String(i + 1))); rowsLong.push(lab(g.rowsLong, i, rows[i])); }
  for (j = 0; j < C; j++) { cols.push(lab(g.cols, j, String(j + 1))); colsLong.push(lab(g.colsLong, j, cols[j])); }
  var form = g.form === "candles" && R === 1 ? "candles" : g.form === "ribbons" ? "ribbons" : "", K = null;
  if (form === "candles") {
    // Each bar whole: a missing open, high or low is the close, and the high and low hold the open and the close.
    K = { o: new Float64Array(C), h: new Float64Array(C), l: new Float64Array(C) };
    for (j = 0; j < C; j++) {
      var cl = z[j], op = g.o ? g.o[j] : NaN, hi = g.h ? g.h[j] : NaN, lw = g.l ? g.l[j] : NaN;
      if (!hsOk(op)) op = cl;
      K.o[j] = op; K.h[j] = Math.max(hsOk(hi) ? hi : cl, op, cl); K.l[j] = Math.min(hsOk(lw) ? lw : cl, op, cl);
      if (cl === cl) { vmin = Math.min(vmin, K.l[j]); vmax = Math.max(vmax, K.h[j]); }
    }
  }
  // The marks, links and levels near enough to the figures; the axis makes room for them.
  var one = form && R === 1 && cnt, far = (vmax - vmin) * 0.5 || Math.abs(vmax) * 0.05, a0 = vmin - far, a1 = vmax + far;
  function near(v) { if (g.axis) return !!one && hsOk(v) && v >= g.axis[0] && v <= g.axis[1]; if (!one || !hsOk(v) || v < a0 || v > a1) return false; vmin = Math.min(vmin, v); vmax = Math.max(vmax, v); return true; }
  function some(list, ok) { var out = [], k; for (k = 0; list && k < list.length && out.length < 400; k++) if (list[k] && ok(list[k])) out.push(list[k]); return out; }
  function col(x) { return x >= 0 && x < C; }
  // room: [lowest, highest] figure besides that the axis makes room for; whoever asks for it has held it near the figures (src/chart-ind3d.js).
  if (one && g.room && hsOk(g.room[0]) && hsOk(g.room[1])) { vmin = Math.min(vmin, g.room[0]); vmax = Math.max(vmax, g.room[1]); }
  var marks = some(g.marks, function (m) { return col(m.col) && near(m.value); }), levels = some(g.levels, function (l) { return near(l.value); });
  var links = some(g.links, function (l) { return col(l.col) && col(l.col2) && near(l.value) && near(l.value2); });
  return {
    marks: marks, links: links, levels: levels, below: one && g.below && g.below.h > 0 ? g.below : null, top: one && g.top > 0 ? g.top : 0,
    form: form, K: K, fit: !!form && !!g.fit, colors: form === "ribbons" && g.colors ? g.colors : null,
    x: g.x > 0 ? e3Clamp(g.x, 0.5, 6) : 0, depth: g.depth > 0 ? e3Clamp(g.depth, 0.1, 4) : 0, tall: g.tall > 0 ? e3Clamp(g.tall, 0.3, 3) : E3_HEIGHT,
    R: R, C: C, z: z, rows: rows, cols: cols, rowsLong: rowsLong, colsLong: colsLong,
    axis: g.axis && g.axis[1] > g.axis[0] ? g.axis : null, title: g.title ? String(g.title) : "", rowName: g.rowName ? String(g.rowName) : "", colName: g.colName ? String(g.colName) : "",
    kind: g.kind === "seasonality" || g.kind === "terrain" ? g.kind : "", vmin: vmin, vmax: vmax,
    M: Math.max(Math.abs(vmin), Math.abs(vmax)) || 1, count: cnt
  };
}

// ======================================================================================================================
// 5. Geometry maths
// ======================================================================================================================
// The camera: the world is turned by R = Rx(pitch) x Ry(yaw) about the target T, then seen from distance dist along
// +z. A point p goes to view space v = R (p - T); its depth is zc = dist - v.z (larger is farther); on the screen it is
// at (cx + v.x k, cy - v.y k) with k = scale x dist / zc, so scale is pixels per world unit at the target's depth.

function e3Camera(v) {
  v = v || {};
  var yaw = hsOk(v.yaw) ? v.yaw : 0, pitch = hsOk(v.pitch) ? v.pitch : 0;
  var cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  var dist = v.dist > 0 ? v.dist : 6, tx = v.tx || 0, ty = v.ty || 0, tz = v.tz || 0;
  var m = [cy, 0, sy, sp * sy, cp, -sp * cy, -cp * sy, sp, cp * cy];
  return {
    m: m, dist: dist, scale: v.scale > 0 ? v.scale : 1, cx: v.cx || 0, cy: v.cy || 0, tx: tx, ty: ty, tz: tz, yaw: yaw, pitch: pitch,
    // The camera's place in the world: T + R^T (0, 0, dist).
    px: tx + dist * m[6], py: ty + dist * m[7], pz: tz + dist * m[8]
  };
}
// A world point on the screen: out = [x, y, depth] (a new array when out is not given).
function e3Project(cam, x, y, z, out) {
  var m = cam.m, dx = x - cam.tx, dy = y - cam.ty, dz = z - cam.tz;
  var vx = m[0] * dx + m[1] * dy + m[2] * dz, vy = m[3] * dx + m[4] * dy + m[5] * dz, vz = m[6] * dx + m[7] * dy + m[8] * dz;
  var zc = cam.dist - vz;
  if (zc < 0.05) zc = 0.05;
  var k = cam.scale * cam.dist / zc;
  out = out || [0, 0, 0];
  out[0] = cam.cx + vx * k; out[1] = cam.cy - vy * k; out[2] = zc;
  return out;
}
// The world point at screen (sx, sy) and depth zc: e3Project's inverse.
function e3Unproject(cam, sx, sy, zc) {
  var m = cam.m, k = cam.scale * cam.dist / zc, vx = (sx - cam.cx) / k, vy = -(sy - cam.cy) / k, vz = cam.dist - zc;
  return [
    cam.tx + m[0] * vx + m[3] * vy + m[6] * vz,
    cam.ty + m[1] * vx + m[4] * vy + m[7] * vz,
    cam.tz + m[2] * vx + m[5] * vy + m[8] * vz
  ];
}
// The order to paint a grid's cells in (see the head of the file): an Int32Array of r x nc + c, the rows farthest from
// the camera first (by the distance of the row's centre rowZ[r] from the camera's z) and, within each row, the columns
// farthest first. Exact for anything that stays inside its own cell's vertical prism.
function e3Order(nr, nc, rowZ, colX, camX, camZ) {
  var rs = e3Far(rowZ, nr, camZ), cs = e3Far(colX, nc, camX), out = new Int32Array(nr * nc), k = 0;
  for (var a = 0; a < nr; a++) for (var b = 0; b < nc; b++) out[k++] = rs[a] * nc + cs[b];
  return out;
}
// The indexes 0 .. n-1, farthest from at first (ties: the lower index first).
function e3Far(pos, n, at) {
  var idx = [];
  for (var i = 0; i < n; i++) idx.push(i);
  idx.sort(function (a, b) { var d = Math.abs(pos[b] - at) - Math.abs(pos[a] - at); return d || a - b; });
  return idx;
}
// A polygon (flat [x, y, z, ...]) cut by the plane y = 0: { lo: the part at or below it, hi: the part at or above it },
// each flat, or null when that part has no area. A polygon lying in the plane is all hi.
function e3ClipY(p) {
  var n = p.length / 3, lo = [], hi = [], neg = false, pos = false, i;
  for (i = 0; i < n; i++) { if (p[i * 3 + 1] < 0) neg = true; else if (p[i * 3 + 1] > 0) pos = true; }
  if (!neg) return { lo: null, hi: p.slice() };
  if (!pos) return { lo: p.slice(), hi: null };
  for (i = 0; i < n; i++) {
    var j = (i + 1) % n, ax = p[i * 3], ay = p[i * 3 + 1], az = p[i * 3 + 2], bx = p[j * 3], by = p[j * 3 + 1], bz = p[j * 3 + 2];
    if (ay <= 0) lo.push(ax, ay, az);
    if (ay >= 0) hi.push(ax, ay, az);
    if ((ay < 0 && by > 0) || (ay > 0 && by < 0)) {
      var t = ay / (ay - by), x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      lo.push(x, 0, z); hi.push(x, 0, z);
    }
  }
  return { lo: lo.length >= 9 ? lo : null, hi: hi.length >= 9 ? hi : null };
}
// Whether two label boxes ({ l, t, r, b }) come within gap of each other.
function e3Hit(a, b, gap) { return a.l < b.r + gap && b.l < a.r + gap && a.t < b.b + gap && b.t < a.b + gap; }
// The box of a text of size w x h written at (x, y) with a canvas textAlign and textBaseline.
function e3Box(x, y, w, h, align, base) {
  var l = align === "right" ? x - w : align === "center" ? x - w / 2 : x, t = base === "bottom" ? y - h : base === "middle" ? y - h / 2 : y;
  return { l: l, t: t, r: l + w, b: t + h };
}
var E3_STRIDES = [1, 2, 3, 4, 5, 6, 8, 10, 12, 13, 15, 20, 25, 26, 30, 40, 50, 52, 60, 100, 200];
// Which of a row of labels to write so that none overlaps: every s-th from the first, s the smallest stride under which
// no two of them come within gap, less any that would touch a box already taken (another axis's labels). Returns the
// indexes kept.
function e3Thin(boxes, taken, gap) {
  var n = boxes.length, keep = [], s, i, j, ok;
  for (var q = 0; q < E3_STRIDES.length; q++) {
    s = E3_STRIDES[q];
    keep = [];
    for (i = 0; i < n; i += s) keep.push(i);
    ok = true;
    for (i = 0; i < keep.length && ok; i++) for (j = i + 1; j < keep.length; j++) if (e3Hit(boxes[keep[i]], boxes[keep[j]], gap)) { ok = false; break; }
    if (ok || s >= n) break;
  }
  if (!ok) keep = n ? [0] : [];
  var out = [];
  for (i = 0; i < keep.length; i++) {
    var hit = false;
    for (j = 0; taken && j < taken.length; j++) if (e3Hit(boxes[keep[i]], taken[j], gap)) { hit = true; break; }
    if (!hit) out.push(keep[i]);
  }
  return out;
}
// Whether point (x, y) is inside the polygon of n points xs, ys (from index at in a flat [x, y, x, y ...] list).
function e3Inside(pts, at, n, x, y) {
  var inside = false;
  for (var i = 0, j = n - 1; i < n; j = i++) {
    var xi = pts[at + i * 2], yi = pts[at + i * 2 + 1], xj = pts[at + j * 2], yj = pts[at + j * 2 + 1];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// ======================================================================================================================
// 6. Colours
// ======================================================================================================================
// The chart reads its colours from chart3d.css's --e3-* properties, which take the site's own (--ink, --rise ...) where
// the page has them, so it follows the site's palettes, light and dark. These are the fallbacks when nothing can be
// read (the tests, or a page without chart3d.css); they are the 2D engine's, so the two charts agree.
var E3_LIGHT = { bg: "#ffffff", ink: "#131722", muted: "#5b6475", line: "#e3e7ee", rise: "#08875d", fall: "#d1293d", accent: "#1768d1", font: "system-ui,-apple-system,\"Segoe UI\",Roboto,sans-serif" };
var E3_DARK = { bg: "#0f141c", ink: "#e6ebf2", muted: "#98a2b3", line: "#222a36", rise: "#2fcf8f", fall: "#ff5d6c", accent: "#4a90f5", font: E3_LIGHT.font };
// The colour table: E3_NS steps of size (0 to the largest figure) by E3_NL steps of light.
var E3_NS = 32, E3_NL = 24;

// [r, g, b, a] of a colour written as #rgb, #rrggbb, #rrggbbaa, rgb() or rgba(); null otherwise.
function e3Rgb(s) {
  s = String(s || "").trim();
  var m;
  if ((m = /^#([0-9a-f]{3,8})$/i.exec(s))) {
    var h = m[1];
    if (h.length === 3 || h.length === 4) h = h.replace(/(.)/g, "$1$1");
    if (h.length !== 6 && h.length !== 8) return null;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
  }
  if ((m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i.exec(s))) {
    var a = m[4] == null ? 1 : /%$/.test(m[4]) ? parseFloat(m[4]) / 100 : +m[4];
    return [+m[1], +m[2], +m[3], a];
  }
  return null;
}
function e3Rgba(c, a) { return "rgba(" + Math.round(c[0]) + "," + Math.round(c[1]) + "," + Math.round(c[2]) + "," + (+(a * (c[3] == null ? 1 : c[3])).toFixed(3)) + ")"; }
function e3Css(c) { return "rgb(" + Math.round(e3Clamp(c[0], 0, 255)) + "," + Math.round(e3Clamp(c[1], 0, 255)) + "," + Math.round(e3Clamp(c[2], 0, 255)) + ")"; }
function e3Mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, 1]; }
function e3Lum(c) {
  var f = function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
}
function e3Contrast(a, b) { var x = e3Lum(a), y = e3Lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
// The colour of a figure of size t (0 to 1 of the largest) on the side of zero given (1 rise, 0 fall), before light:
// from a quiet grey near zero to the full rise or fall colour.
function e3Tone(P, side, t, strong) { return e3Shade(P, side ? P.riseC : P.fallC, t, strong); }
// The same for any colour. strong: from a pale tint of it (nearly the background) through the colour itself to a deep shade, or on a dark
// background to a light one: its lightness runs evenly over the whole range, where the soft one keeps to the colour's own.
function e3Shade(P, c, t, strong) {
  t = e3Clamp(t, 0, 1);
  if (!strong) return e3Mix(P.neutral, c, 0.3 + 0.7 * Math.pow(t, 0.6));
  return t < 0.5 ? e3Mix(e3Mix(P.bgC, c, P.dark ? 0.4 : 0.32), c, t * 2) : e3Mix(c, e3Mix(c, P.dark ? [255, 255, 255] : [0, 0, 0], P.dark ? 0.66 : 0.58), t * 2 - 1);
}
// A list of colours, from the smallest figure to the largest.
function e3Between(list, t) {
  var x = e3Clamp(t, 0, 1) * (list.length - 1), k = Math.min(Math.max(0, list.length - 2), x | 0);
  return list.length < 2 ? list[0] : e3Mix(list[k], list[k + 1], x - k);
}
// The colour table for a palette: lut[side][size x E3_NL + light] as an rgb() string. Light runs from the shadow side
// (0.6 of the colour) to a face turned full to the light (1.08, with a little white).
function e3Lut(P, strong) {
  return [0, 1].map(function (side) { return e3LutOf(function (t) { return e3Tone(P, side, t, strong); }, strong); });
}
// One side of it, from the colour of(t) of each size. strong: less shadow, so that a face keeps close to its colour in the key.
function e3LutOf(of, strong) {
  var out = [];
  for (var ci = 0; ci < E3_NS; ci++) {
    var base = of(ci / (E3_NS - 1));
    for (var li = 0; li < E3_NL; li++) {
      var s = li / (E3_NL - 1), k = strong ? 0.82 + 0.26 * s : 0.6 + 0.48 * s, w = Math.pow(s, 6) * 26;
      out.push(e3Css([base[0] * k + w, base[1] * k + w, base[2] * k + w]));
    }
  }
  return out;
}

// ======================================================================================================================
// 7. The instance
// ======================================================================================================================

var E3_DEFAULTS = {
  mode: "surface", theme: "site", locale: "en", value: null, labels: null, credit: null, source: null, height: null,
  autoRotate: false, title: "", toolbar: true, wheel: "zoom", mesh: "auto",
  tone: "", home: null, dist: 0, fit: "", views: null, view: "", cell: null, tick: null, picture: null, share: null, layer: null,
  barShape: "box", rowColors: null, shades: "soft"
};
// The first view: from the front left, a little above. Radians.
var E3_HOME = { yaw: 0.62, pitch: 0.5, zoom: 1 };
var E3_PITCH = [-1.45, 1.45];
var E3_ABOVE = 0.12;      // from this tilt up nothing differs from the time when it was the lowest one
var E3_SWING = 0.32;      // the tilt under it over which the light swings from above the viewer to below
var E3_EDGE = 0.035;      // how far past level with the floor the names change their edge (and back): no flicker at one angle
var E3_ZOOM = [0.45, 4];
var E3_DIST = 6;          // the camera's distance from the target, in world units (the footprint is at most 2 wide)
var E3_HEIGHT = 1.1;      // the height the tick range takes, in world units
var E3_SPIN = 0.00012;    // auto-rotate, radians a millisecond (a turn in about 52 seconds)
// A turn by hand (pace() below), in radians and milliseconds: how far one dot turns and tilts (about a third of a degree), the top
// speed sideways (150 degrees a second) and in the tilt (110), the most time that is saved up for the next movement, and how soon a
// turn let go by a finger dies down. Why these: docs/areas/charts/turning.md.
var E3_HAND = { turn: 0.006, tilt: 0.006, vTurn: 150 * Math.PI / 180000, vTilt: 110 * Math.PI / 180000, save: 40, rest: 250 };
var E3_KEYS = 8;           // the most rows with a colour scale of their own in the colour key
var E3_F = { layout: 1, base: 2, over: 4, dom: 8 };
// The light, in view space (fixed to the viewer): from the upper left, a little in front.
var E3_LIGHT_V = (function () { var x = -0.42, y = 0.78, z = 0.46, l = Math.sqrt(x * x + y * y + z * z); return [x / l, y / l, z / l]; })();

// A text in lines no wider than max: broken at spaces, and inside what has none (Chinese, Japanese, Thai). Of a text
// longer than E3_TEXT the rest is left out: a title comes from the page, which may hand over one of any length.
var E3_TEXT = 2000;
function e3Wrap(c, text, max) {
  var out = [], line = "", w = String(text).slice(0, E3_TEXT).split(" "), k, n, a, m;
  for (k = 0; k < w.length; k++) {
    if (line && c.measureText(line + " " + w[k]).width > max) { out.push(line); line = w[k]; } else line = line ? line + " " + w[k] : w[k];
    while (line.length > 1 && c.measureText(line).width > max) {
      // A long word is cut near the width by halving before its letters are tried one at a time.
      for (a = 0, n = line.length - 1; line.length > 64 && a < n; ) { m = (a + n + 1) >> 1; if (c.measureText(line.slice(0, m)).width <= max) a = m; else n = m - 1; }
      for (n = line.length > 64 ? Math.min(line.length - 1, a + 2) : line.length - 1; n > 1 && c.measureText(line.slice(0, n)).width > max; ) n--;
      out.push(line.slice(0, n)); line = line.slice(n);
    }
  }
  if (line) out.push(line);
  return out;
}
function e3Create(el, options) {
  var doc = el.ownerDocument || (typeof document !== "undefined" ? document : null);
  var win = (doc && doc.defaultView) || (typeof window !== "undefined" ? window : {});
  var uid = "e3c" + (++e3Seq);
  var o = e3Copy(e3Copy({}, E3_DEFAULTS), options || {});
  var W = e3Words(o.labels);
  var raf = win.requestAnimationFrame ? function (f) { return win.requestAnimationFrame(f); } : function (f) { return setTimeout(function () { f(now()); }, 16); };
  var unraf = win.cancelAnimationFrame ? function (k) { win.cancelAnimationFrame(k); } : function (k) { clearTimeout(k); };
  function now() { return win.performance && win.performance.now ? win.performance.now() : Date.now(); }

  // ---- state ----
  var given = null, G = e3Grid(null), geo = { ok: false };
  var cam = { yaw: E3_HOME.yaw, pitch: E3_HOME.pitch, zoom: E3_HOME.zoom }, CAM = null;
  var L = { W: 0, H: 0, dpr: 1, fit: 1, fitP: NaN, scale: 1, mx: 0, my: 0 };
  var pal = null, lut = null, rowLut = [], dirty = 0, rafId = 0, dead = false, ev = {}, anim = null, spin = false, spinLast = 0, shown = true;
  var hover = -1, hoverSrc = "", lastEmit = -2, obs = [], docListeners = [], tblOn = false, hintTimer = 0, hinted = false;
  var SP = new Float64Array(0), hitN = 0, hitId = new Int32Array(0), hitAt = new Int32Array(0), hitCnt = new Uint8Array(0), hitXY = new Float64Array(0);
  var lab = { cols: [], rows: [] }, widths = {}, widthsFont = "", widthsOf = {};
  var LW = [0, 1, 0], lv6 = [0, 0, 0, 0, 0, 0];
  // low: the tilt is under E3_ABOVE. over: the camera's height over the floor, as a part of its distance. under: the names stand at the far edges.
  var low = false, over = 1, under = false, painting = -1;

  // ---- page parts ----
  function mk(tag, cls, parent) {
    var e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (parent) parent.appendChild(e);
    return e;
  }
  function attr(e, k, v) { if (v === null || v === undefined) e.removeAttribute(k); else e.setAttribute(k, String(v)); }
  function on(target, type, fn, opt) {
    if (!target || !target.addEventListener) return;
    target.addEventListener(type, fn, opt || false);
    docListeners.push([target, type, fn, opt || false]);
  }
  while (el.firstChild) el.removeChild(el.firstChild);
  var root = mk("div", "e3", el);
  attr(root, "role", "figure");
  var bar = mk("div", "e3-bar", root);
  var titleEl = mk("div", "e3-title", bar);
  var tools = mk("div", "e3-tools", bar);
  attr(tools, "role", "group");
  var stage = mk("div", "e3-stage e3-grab", root);
  stage.tabIndex = 0;
  attr(stage, "role", "application");
  attr(stage, "dir", "ltr");
  attr(stage, "aria-describedby", uid + "-keys");
  var cvB = mk("canvas", "e3-cv", stage), cvO = mk("canvas", "e3-cv e3-cv-o", stage);
  attr(cvB, "aria-hidden", "true"); attr(cvO, "aria-hidden", "true");
  var bctx = cvB.getContext ? cvB.getContext("2d") : null, octx = cvO.getContext ? cvO.getContext("2d") : null;
  var tip = mk("div", "e3-tip", stage);
  tip.hidden = true;
  attr(tip, "aria-hidden", "true");
  var tipHead = mk("div", "e3-tip-h", tip), tipVal = mk("div", "e3-tip-v", tip), tipMore = mk("div", "e3-tip-m", tip);
  var hint = mk("div", "e3-hint", stage);
  attr(hint, "aria-hidden", "true");
  var empty = mk("div", "e3-empty", stage);
  empty.hidden = true;
  var credit = mk("a", "e3-credit", stage);
  var foot = mk("div", "e3-foot", root);
  var legend = mk("div", "e3-legend", foot);
  var legT = mk("span", "e3-legend-t", legend);
  var legBox = mk("span", "e3-legend-box", legend);
  var ramp = mk("span", "e3-ramp", legBox), keyWas = "", keyRows = null;
  attr(ramp, "aria-hidden", "true");
  var legNums = mk("span", "e3-legend-n", legBox);
  var legLo = mk("span", "", legNums), legMid = mk("span", "", legNums), legHi = mk("span", "", legNums);
  var source = mk("p", "e3-source", foot);
  source.hidden = true;
  var keysEl = mk("p", "e3-vh", root);
  keysEl.id = uid + "-keys";
  var live = mk("div", "e3-vh", root);
  attr(live, "aria-live", "polite");
  attr(live, "aria-atomic", "true");
  var tblBox = mk("div", "e3-table", root);
  tblBox.id = uid + "-tbl";
  tblBox.hidden = true;

  // ---- words, numbers ----
  function title() { return G.title || o.title || (G.kind === "seasonality" ? W.seasonTitle : G.kind === "terrain" ? W.terrainTitle : ""); }
  function rowName() { return G.rowName || (G.kind === "seasonality" ? W.year : G.kind === "terrain" ? W.market : W.rowsW); }
  function colName() { return G.colName || (G.kind === "seasonality" ? W.month : G.kind === "terrain" ? W.week : W.colsW); }
  // A figure as the readout, the table and the scale write it: the caller's value(v) where it gave one.
  function valText(v) {
    if (!hsOk(v)) return W.noValue;
    if (typeof o.value === "function") {
      try { var s = o.value(v); if (typeof s === "string" && s) return s; } catch (e) { /* the caller's own formatter failed: ours instead */ }
    }
    return e3FmtPct(v, Math.abs(v) >= 1000 ? 0 : 1, o.locale, true);
  }
  function tickText(v) {
    if (typeof o.tick === "function") {
      try { var tk = o.tick(v); if (typeof tk === "string" && tk) return tk; } catch (e) { /* ours instead */ }
    }
    if (typeof o.value === "function") {
      try { var s = o.value(v); if (typeof s === "string" && s) return s; } catch (e) { /* ours instead */ }
    }
    return e3FmtPct(v, e3StepDecimals(geo.ticks ? geo.ticks.step : 1), o.locale, v !== 0);
  }
  // What the readout and a screen reader are told of a cell: the caller's own words (o.cell), or the row, the column and
  // the figure.
  function cellInfo(r, j) {
    var v = G.z[r * G.C + j], x = null;
    if (typeof o.cell === "function") try { x = o.cell(r, j); } catch (e) { x = null; }
    x = x || {};
    return {
      head: x.head || G.rowsLong[r] + " \u00b7 " + G.colsLong[j], value: x.value || valText(v), more: x.more || [],
      dir: hsOk(x.dir) ? x.dir : o.tone === "accent" || !(v === v) ? 0 : v
    };
  }
  function announce(text) {
    // The same words twice in a row are still read: the second time with a space that cannot be seen.
    live.textContent = live.textContent === text ? text + "\u00a0" : text;
  }
  function emit(name, a) {
    var list = ev[name];
    if (!list) return;
    list = list.slice();
    for (var i = 0; i < list.length; i++) list[i](a);
  }
  function reduced() { try { return !!(win.matchMedia && win.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; } }

  // ---- painting is always done in one animation frame ----
  function want(f) {
    dirty |= f;
    if (!rafId && !dead) rafId = raf(frame);
  }
  function frame() {
    rafId = 0;
    if (dead) return;
    var t = now();
    if (anim) stepAnim(t);
    if (spin && shown && geo.ok) {
      cam.yaw += Math.min(100, Math.max(0, t - spinLast)) * E3_SPIN;
      dirty |= E3_F.base;
    }
    spinLast = t;
    var f = dirty;
    dirty = 0;
    if (f & E3_F.layout) measure();
    if (f & (E3_F.layout | E3_F.base)) { drawBase(); f |= E3_F.over; }
    if (f & E3_F.over) drawOver();
    if (f & E3_F.dom) updateDom();
    // (updateDom may have asked for the next frame already.)
    if (!rafId && ((spin && shown && geo.ok) || anim)) rafId = raf(frame);
  }
  function flush() {
    if (rafId) { unraf(rafId); rafId = 0; }
    if (dirty || anim) frame();
  }

  // ---- the grid's layout in the world ----
  // Columns along x, rows along z (row 0 at the back, z < 0), the longer side 2 wide and neither under 0.9; heights from
  // the round ticks over the figures and 0.
  function build() {
    var R = G.R, C = G.C, i, j;
    geo = { ok: G.count > 0 };
    if (!geo.ok) { hitN = 0; return; }
    var mx = Math.max(R, C), X = G.x || Math.max(0.9, 2 * C / mx), Z = G.depth || Math.max(0.9, 2 * R / mx), cw = X / C, cd = Z / R;
    var colX = new Float64Array(C), rowZ = new Float64Array(R);
    for (j = 0; j < C; j++) colX[j] = -X / 2 + (j + 0.5) * cw;
    for (i = 0; i < R; i++) rowZ[i] = -Z / 2 + (i + 0.5) * cd;
    // y0: the figure that stands at height 0: zero itself, or the lowest tick where the axis starts near the figures.
    var T = G.fit ? e3NiceTicks(G.vmin, G.vmax, 5) : e3NiceTicks(Math.min(0, G.vmin), Math.max(allNought() ? 1 : 0, G.vmax), 5);
    if (G.axis) T = { lo: G.axis[0], hi: G.axis[1], step: T.step, ticks: e3NiceTicks(G.axis[0], G.axis[1], 5).ticks.filter(function (v) { return v >= G.axis[0] && v <= G.axis[1]; }) };
    var ky = G.tall / (T.hi - T.lo), y0 = G.fit ? T.lo : 0;
    geo = { ok: true, X: X, Z: Z, cw: cw, cd: cd, colX: colX, rowZ: rowZ, ticks: T, ky: ky, y0: y0, yLo: (T.lo - y0) * ky, yHi: (T.hi - y0) * ky, mode: mode() };
    // The foot of the whole: under the floor stand the storeys of the layer, where it has any (grid.below).
    geo.foot = geo.yLo - (G.below ? G.below.h : 0);
    if (geo.mode === "candles") buildCandles();
    else if (geo.mode === "ribbons") buildRibbons();
    else if (geo.mode === "bars") buildBars();
    else buildSurface();
    fitScale();
  }
  // Amounts (one colour) that are all nought, such as a month without rain, stand on their axis: they have nothing below it.
  function allNought() { return o.tone === "accent" && !G.vmin && !G.vmax; }
  function mode() { return G.form || (o.mode === "bars" ? "bars" : "surface"); }
  function yOf(v) { return (v - geo.y0) * geo.ky; }
  function sizeIdx(v) { return Math.min(E3_NS - 1, Math.round(Math.abs(v) / G.M * (E3_NS - 1))); }

  // The surface: a vertex at each cell's centre (a single row or column is drawn as a strip of two), a patch between
  // each four, cut at the zero plane into the part below and the part above. Each part keeps its corners in the world,
  // its normal, its centre and its colour; all of that is fixed until the grid or the mode changes.
  function buildSurface() {
    var R = G.R, C = G.C, Rv = R > 1 ? R : 2, Cv = C > 1 ? C : 2, i, j, k;
    var vx = new Float64Array(Cv), vz = new Float64Array(Rv), qx = new Float64Array(Cv - 1), qz = new Float64Array(Rv - 1);
    for (j = 0; j < Cv; j++) vx[j] = C > 1 ? geo.colX[j] : geo.colX[0] + (j ? 0.4 : -0.4) * geo.cw;
    for (i = 0; i < Rv; i++) vz[i] = R > 1 ? geo.rowZ[i] : geo.rowZ[0] + (i ? 0.4 : -0.4) * geo.cd;
    for (j = 0; j < Cv - 1; j++) qx[j] = (vx[j] + vx[j + 1]) / 2;
    for (i = 0; i < Rv - 1; i++) qz[i] = (vz[i] + vz[i + 1]) / 2;
    var nq = (Rv - 1) * (Cv - 1), qp = new Int32Array(nq * 2), PV = [], pS = [], pN = [], pSide = [], pCol = [], pNorm = [], pCen = [], pQ = [];
    for (k = 0; k < qp.length; k++) qp[k] = -1;
    function cell(a, b) { return (R > 1 ? a : 0) * C + (C > 1 ? b : 0); }
    function add(q, side, f) {
      if (!f) return;
      var n = f.length / 3, nx = 0, ny = 0, nz = 0, cx = 0, cy = 0, cz = 0, sz = 0, a;
      for (a = 0; a < n; a++) {
        var b = (a + 1) % n, x1 = f[a * 3], y1 = f[a * 3 + 1], z1 = f[a * 3 + 2], x2 = f[b * 3], y2 = f[b * 3 + 1], z2 = f[b * 3 + 2];
        nx += (y1 - y2) * (z1 + z2); ny += (z1 - z2) * (x1 + x2); nz += (x1 - x2) * (y1 + y2);
        cx += x1; cy += y1; cz += z1; sz += Math.abs(y1);
      }
      var l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      if (ny < 0) l = -l;
      var p = pS.length;
      pS.push(PV.length / 3); pN.push(n); pSide.push(side); pQ.push(q); pCol.push(sizeIdx(sz / n / geo.ky));
      pNorm.push(nx / l, ny / l, nz / l); pCen.push(cx / n, cy / n, cz / n);
      for (a = 0; a < f.length; a++) PV.push(f[a]);
      qp[q * 2 + side] = p;
    }
    for (i = 0; i < Rv - 1; i++) for (j = 0; j < Cv - 1; j++) {
      var corners = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]], poly = [];
      for (k = 0; k < 4; k++) {
        var v = G.z[cell(corners[k][0], corners[k][1])];
        if (v === v) poly.push(vx[corners[k][1]], v * geo.ky, vz[corners[k][0]]);
      }
      if (poly.length < 9) continue;
      var cut = e3ClipY(poly), q = i * (Cv - 1) + j;
      add(q, 0, cut.lo);
      add(q, 1, cut.hi);
    }
    var np = pS.length;
    geo.surf = {
      Rv: Rv, Cv: Cv, vx: vx, vz: vz, qx: qx, qz: qz, nq: nq, qp: qp, PV: new Float64Array(PV), pS: new Int32Array(pS), pN: new Uint8Array(pN),
      pSide: new Uint8Array(pSide), pQ: new Int32Array(pQ), pCol: new Uint8Array(pCol), pNorm: new Float64Array(pNorm), pCen: new Float64Array(pCen)
    };
    SP = new Float64Array(PV.length / 3 * 2);
    sizeHits(np, 1);
  }
  // Bars: one for each cell with a figure, a little narrower than its cell, from 0 to the figure (a figure of 0 is a
  // thin tile, so it still shows).
  function buildBars() {
    var R = G.R, C = G.C, f = R * C > 900 ? 0.86 : 0.78, of = new Int32Array(R * C), list = [], i;
    for (i = 0; i < R * C; i++) { of[i] = -1; if (G.z[i] === G.z[i]) { of[i] = list.length; list.push(i); } }
    var n = list.length, B = {
      of: of, cell: new Int32Array(list), x0: new Float64Array(n), x1: new Float64Array(n), z0: new Float64Array(n), z1: new Float64Array(n),
      y0: new Float64Array(n), y1: new Float64Array(n), side: new Uint8Array(n), col: new Uint8Array(n)
    };
    var hw = geo.cw * f / 2, hd = geo.cd * f / 2, tiny = G.tall * 0.004;
    for (var b = 0; b < n; b++) {
      var c = list[b], r = (c / C) | 0, j = c % C, v = G.z[c], y = v * geo.ky;
      B.x0[b] = geo.colX[j] - hw; B.x1[b] = geo.colX[j] + hw; B.z0[b] = geo.rowZ[r] - hd; B.z1[b] = geo.rowZ[r] + hd;
      if (Math.abs(y) < tiny) y = v < 0 ? -tiny : tiny;
      B.y0[b] = Math.min(0, y); B.y1[b] = Math.max(0, y);
      B.side[b] = v < 0 ? 0 : 1;
      B.col[b] = sizeIdx(v);
    }
    geo.bars = B;
    sizeHits(n * 3, 4);
  }
  // Candles: a box from the open to the close, and a line from the low to the high through its middle.
  function buildCandles() {
    var C = G.C, K = G.K, of = new Int32Array(C), list = [], i, n, b, B, tiny = G.tall * 0.003;
    for (i = 0; i < C; i++) { of[i] = -1; if (G.z[i] === G.z[i]) { of[i] = list.length; list.push(i); } }
    n = list.length;
    B = {
      of: of, cell: new Int32Array(list), x0: new Float64Array(n), x1: new Float64Array(n), z0: new Float64Array(n), z1: new Float64Array(n),
      y0: new Float64Array(n), y1: new Float64Array(n), lo: new Float64Array(n), hi: new Float64Array(n), side: new Uint8Array(n)
    };
    for (b = 0; b < n; b++) {
      i = list[b];
      var a = yOf(K.o[i]), c = yOf(G.z[i]);
      B.x0[b] = geo.colX[i] - geo.cw * 0.36; B.x1[b] = geo.colX[i] + geo.cw * 0.36; B.z0[b] = -geo.Z * 0.42; B.z1[b] = geo.Z * 0.42;
      B.side[b] = c >= a ? 1 : 0;
      B.y0[b] = Math.min(a, c); B.y1[b] = Math.max(a, c, B.y0[b] + tiny);
      B.lo[b] = yOf(K.l[i]); B.hi[b] = yOf(K.h[i]);
    }
    geo.bars = B;
    sizeHits(1, 1);
  }
  // Ribbons: each row's figures as runs of points [x, y] without a gap, with a point more wherever a run crosses zero, so
  // that the part above it and the part below are each a plain shape.
  function buildRibbons() {
    var R = G.R, C = G.C, i, j, list = [];
    for (i = 0; i < R; i++) {
      var runs = [], run = null, lx = 0, ly = 0;
      for (j = 0; j < C; j++) {
        var v = G.z[i * C + j], x = geo.colX[j], y;
        if (v !== v) { run = null; continue; }
        y = yOf(v);
        if (!run) { run = []; runs.push(run); }
        else if ((ly < 0 && y > 0) || (ly > 0 && y < 0)) run.push([lx + (x - lx) * ly / (ly - y), 0]);
        run.push([x, y]);
        lx = x; ly = y;
      }
      // A single point is drawn as a short piece, so that it shows.
      for (j = 0; j < runs.length; j++) if (runs[j].length === 1) runs[j] = [[runs[j][0][0] - geo.cw * 0.4, runs[j][0][1]], [runs[j][0][0] + geo.cw * 0.4, runs[j][0][1]]];
      list.push(runs);
    }
    geo.rib = { runs: list, hd: geo.cd * (R > 1 ? 0.31 : 0.42), pal: null, col: [], css: [], line: [] };
    sizeHits(1, 1);
  }
  // The colours of a ribbon in the palette now read: a list by light (as numbers and as texts), and the line along its edge.
  function ribColors() {
    var Q = geo.rib, k, li;
    if (Q.pal === pal) return;
    Q.pal = pal; Q.col = []; Q.css = []; Q.line = [];
    for (k = 0; k < G.R; k++) {
      var base = (G.colors && G.colors[k] && e3Rgb(G.colors[k])) || pal.accentC, row = [];
      for (li = 0; li < E3_NL; li++) { var f = 0.62 + 0.42 * li / (E3_NL - 1); row.push([base[0] * f, base[1] * f, base[2] * f]); }
      Q.col.push(row);
      Q.css.push(row.map(e3Css));
      Q.line.push(e3Css(e3Mix(base, pal.dark ? [255, 255, 255] : [0, 0, 0], 0.22)));
    }
  }
  // The list of what was painted, for finding what is under the pointer: up to n polygons of up to 8 points (k points
  // each when k is given).
  function sizeHits(n, k) {
    hitId = new Int32Array(Math.max(1, n));
    hitAt = new Int32Array(Math.max(1, n));
    hitCnt = new Uint8Array(Math.max(1, n));
    hitXY = new Float64Array(Math.max(1, n) * (k || 5) * 2);
    hitN = 0;
  }
  // The scale (pixels per world unit) that fits the footprint and the tick range in the stage at the first tilt from
  // every side, leaving room round it for the labels.
  // The box round the grid, seen from twelve turns at the tilt given: the scale that fits it in the stage and the
  // centre of its picture (perspective makes the near side larger, so the picture is not even about the target).
  // (With o.fit "view", seen from the one turn given instead.)
  function fitAt(pitch, yaw) {
    var ty = (geo.foot + geo.yHi) / 2, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, p = [0, 0, 0];
    var one = o.fit === "view";
    for (var a = 0; a < (one ? 1 : 12); a++) {
      var C0 = e3Camera({ yaw: one ? yaw : a * Math.PI / 6, pitch: pitch, dist: dist(), scale: 1, ty: ty });
      for (var k = 0; k < 8; k++) {
        e3Project(C0, (k & 1 ? 0.5 : -0.5) * geo.X, k & 2 ? geo.yHi : geo.foot, (k & 4 ? 0.5 : -0.5) * geo.Z, p);
        if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1];
      }
    }
    var padX = Math.min(88, L.W * 0.14), padY = Math.min(40, L.H * 0.1);
    // Seen from one turn (o.fit "view") the labels' own widths say how much room each side needs: the figures of the axis on
    // the left, the ribbons' names beside their near end.
    // The mark in the corner has a row of its own there, on a narrow drawing, so that it covers no date.
    // The names of the page's (o.grid top) have the room over the box; what is missing of it, as in a low drawing or with several rows, is kept free.
    L.left = L.side = 0; L.foot = one && L.W < 560 ? 24 : 0; L.top = one && G.top ? e3Clamp(G.top + 12 - padY, 0, L.H * 0.3) : 0;
    var room = L.W - 2 * padX, q;
    if (one && bctx) {
      bctx.font = font(11, 0);
      for (q = 0; q < geo.ticks.ticks.length; q++) L.left = Math.max(L.left, textW(bctx, tickText(geo.ticks.ticks[q])) + 14);
      for (q = 0; G.below && q < G.below.ticks.length; q++) L.left = Math.max(L.left, textW(bctx, G.below.ticks[q].hold || G.below.ticks[q].text) + 14);
      if (G.axis) L.left = L.hold = Math.max(L.hold || 0, L.left); // a scale that glides: neither its figures nor the levels' names take room back, or the picture would twitch
      if (G.R > 1) for (q = 0; q < G.R; q++) L.side = Math.max(L.side, textW(bctx, clip(G.rows[q], 18)) + 14);
      bctx.font = font(11, 600);
      for (q = 0; q < G.levels.length; q++) L.side = Math.max(L.side, textW(bctx, levelText(bctx, G.levels[q])) + 14);
      if (G.axis) L.side = L.hold2 = Math.max(L.hold2 || 0, L.side);
      L.left = Math.min(L.left, L.W * 0.3); L.side = Math.max(16, Math.min(L.side, L.W * (G.levels.length || G.axis ? 0.36 : 0.26)));
      room = L.W - L.left - L.side;
    }
    return { fit: Math.max(10, Math.min(room / ((x1 - x0) || 1), (L.H - 2 * padY - L.foot - L.top) / ((y1 - y0) || 1))), mx: (x0 + x1) / 2, my: (y0 + y1) / 2 };
  }
  // The scale is the one that fits at the home tilt, so turning and tilting do not change the size, except that a
  // tilt that would no longer fit (looking from high above) shrinks it to fit; the picture stays centred at any tilt.
  function fitScale() {
    if (!geo.ok || !L.W) return;
    L.fit = fitAt(home().pitch, home().yaw).fit;
    L.fitP = NaN;
  }
  function fitPitch() {
    if (L.fitP === cam.pitch && (o.fit !== "view" || L.fitY === cam.yaw)) return;
    var f = fitAt(cam.pitch, cam.yaw);
    L.fitP = cam.pitch; L.fitY = cam.yaw; L.scale = Math.min(L.fit, f.fit); L.mx = f.mx; L.my = f.my;
  }
  function dist() { return o.dist > 3 ? +o.dist : E3_DIST; }
  function home() { return o.home && hsOk(o.home.yaw) && hsOk(o.home.pitch) ? { yaw: o.home.yaw, pitch: e3Clamp(o.home.pitch, E3_PITCH[0], E3_PITCH[1]), zoom: 1 } : E3_HOME; }
  // Twice where the picture's middle stands across the drawing, so that the figures on the left and the names beside it have their room.
  function middleX() {
    var a = L.left || 0, b = L.side || 0, k = e3Clamp(-6 * Math.sin(cam.yaw), -1, 1), was = L.W + a - b * k, now;
    if (!low || !b) return was;
    // Under E3_ABOVE the names change their side with the edge they stand at; levels are always on the right. Names on the left
    // stand under the figures there, so that the two share the wider one's room and the right keeps the other's.
    k = G.R > 1 ? k * e3Clamp(over / E3_ABOVE, -1, 1) : 1;
    now = L.W + (k >= 0 ? a - b * k : a * (1 + k) - Math.abs(a - b) * k);
    return was + (now - was) * Math.min(1, (E3_ABOVE - cam.pitch) / 0.15);
  }
  // The room kept free at the foot for the mark. From underneath the lowest corner of a wide picture is on the mark's side.
  function footH() { return low && L.side ? Math.max(L.foot, 24 * Math.min(1, (E3_ABOVE - cam.pitch) / 0.3)) : L.foot || 0; }
  function camera() {
    if (geo.ok) fitPitch();
    var sc = (geo.ok ? L.scale : L.fit) * cam.zoom;
    low = cam.pitch < E3_ABOVE;
    over = Math.sin(cam.pitch) + (geo.ok ? (geo.yHi - geo.foot) / 2 / dist() : 0);
    if (under ? over > E3_EDGE : over < -E3_EDGE) under = !under;
    CAM = e3Camera({ yaw: cam.yaw, pitch: cam.pitch, dist: dist(), scale: sc, cx: middleX() / 2 - L.mx * sc, cy: (L.H - footH() + (L.top || 0)) / 2 - L.my * sc, ty: geo.ok ? (geo.foot + geo.yHi) / 2 : 0 });
    // From underneath the light comes from below, or every underside would have the one darkest shade; it swings there while the tops
    // and undersides are seen edge on.
    var m = CAM.m, l = E3_LIGHT_V, l1 = low ? l[1] * Math.max(-1, 1 - 2 * (E3_ABOVE - cam.pitch) / E3_SWING) : l[1];
    // The light in the world: R^T times its direction in view space.
    LW[0] = m[0] * l[0] + m[3] * l1 + m[6] * l[2]; LW[1] = m[1] * l[0] + m[4] * l1 + m[7] * l[2]; LW[2] = m[2] * l[0] + m[5] * l1 + m[8] * l[2];
    // The light on faces turned +x, -x, +y, -y, +z, -z (the bars' faces).
    for (var k = 0; k < 6; k++) lv6[k] = level((k & 1 ? -1 : 1) * LW[k >> 1]);
  }
  function level(ndl) { return ndl <= 0 ? 0 : Math.min(E3_NL - 1, (ndl * (E3_NL - 1) + 0.5) | 0); }

  // ---- layout ----
  // The room inside the element: its height without its padding.
  function inside() {
    var cs = null;
    try { cs = win.getComputedStyle ? win.getComputedStyle(el) : null; } catch (e) { cs = null; }
    return (el.clientHeight || 0) - (cs ? (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0) : 0);
  }
  function measure() {
    L.dpr = e3Clamp(+o.pixelRatio || +win.devicePixelRatio || 1, 1, 3);
    var w = Math.max(200, stage.clientWidth || el.clientWidth || 640), h;
    var fill = o.height === "fill";
    // On a phone the drawing's words grow a little, to be read at arm's length.
    var coarse = false;
    try { coarse = !!(win.matchMedia && win.matchMedia("(pointer: coarse)").matches); } catch (e) { coarse = false; }
    L.fs = coarse && w < 560 ? 12 / 11 : 1;
    root.classList[fill ? "add" : "remove"]("e3-fill");
    root.classList[w < (+o.narrow || 560) ? "add" : "remove"]("e3-narrow");
    if (fill) { stage.style.height = ""; h = stage.clientHeight || 420; }
    else {
      h = hsOk(+o.height) && +o.height >= 160 ? Math.round(+o.height) : w < 560 ? Math.round(Math.max(280, Math.min(420, w * 0.8))) : 440;
      // o.within (ExchangesChart.surface()): in an element of a fixed height the whole chart stays inside it.
      if (o.within) h = Math.min(h, Math.max(160, inside() - ((root.offsetHeight || 0) - (stage.offsetHeight || 0))));
      stage.style.height = h + "px";
    }
    h = Math.max(160, h);
    L.W = w; L.H = h;
    var dw = Math.round(w * L.dpr), dh = Math.round(h * L.dpr);
    for (var k = 0; k < 2; k++) {
      var cv = k ? cvO : cvB;
      if (cv.width !== dw) cv.width = dw;
      if (cv.height !== dh) cv.height = dh;
      cv.style.width = w + "px"; cv.style.height = h + "px";
    }
    fitScale();
  }

  // ---- drawing the scene ----
  function font(px, weight) { return (weight ? weight + " " : "") + Math.round(px * (L.fs || 1) * 10) / 10 + "px " + (pal ? pal.font : E3_LIGHT.font); }
  function forgetWidths() { widthsOf = {}; widthsFont = ""; }
  function textW(c, t) {
    // Kept for each font: with levels on the chart every frame writes in two.
    if (c.font !== widthsFont) { widthsFont = c.font; widths = widthsOf[widthsFont] || (widthsOf[widthsFont] = {}); }
    var w = widths[t];
    if (w === undefined) { w = c.measureText ? c.measureText(t).width : t.length * 6.5; widths[t] = w; }
    return w;
  }
  var P3 = [0, 0, 0];
  function pj(x, y, z) { return e3Project(CAM, x, y, z, P3); }
  // A flat quadrilateral of world points on the canvas (a path, not yet filled).
  function quad(c, pts) {
    c.beginPath();
    for (var k = 0; k < 4; k++) {
      var p = pj(pts[k * 3], pts[k * 3 + 1], pts[k * 3 + 2]);
      if (k) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]);
    }
    c.closePath();
  }
  function drawBase() {
    var c = bctx;
    if (!c) return;
    if (!pal) readPalette();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cvB.width, cvB.height);
    hitN = 0;
    if (!geo.ok || !L.W) return;
    c.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
    camera();
    c.lineJoin = "round";
    var first = CAM.py >= 0 ? 0 : 1, Y = layer();
    // The storeys under the floor lie wholly behind what stands on it, or wholly before it, by the side of the floor the camera is on.
    if (G.below && Y && CAM.py >= geo.yLo) Y.below(c);
    drawBack(c);
    if (Y) Y.first(c);
    if (geo.mode === "candles") {
      if (!first) drawPlane(c);
      drawLevels(c, 0); drawCandles(c);
      if (first) drawPlane(c);
      if (Y) Y.last(c);
      drawMarks(c);
    }
    else if (geo.mode === "ribbons") { ribColors(); drawRibbons(c, first); drawPlane(c); drawRibbons(c, 1 - first); drawLevels(c, nearZ()); if (Y) Y.last(c); drawMarks(c); }
    else if (geo.mode === "bars") {
      var ob = e3Order(G.R, G.C, geo.rowZ, geo.colX, CAM.px, CAM.pz);
      drawBars(c, ob, first); drawPlane(c); drawBars(c, ob, 1 - first);
    } else {
      var S = geo.surf, os = e3Order(S.Rv - 1, S.Cv - 1, S.qz, S.qx, CAM.px, CAM.pz);
      projectSurface();
      drawSurface(c, os, first); drawPlane(c); drawSurface(c, os, 1 - first);
    }
    if (geo.yLo < 0 && CAM.py < geo.yLo) drawFloor(c);
    if (G.below && Y && CAM.py < geo.yLo) Y.below(c);
    drawLabels(c);
    if (Y) Y.words(c);
  }
  // The layer belongs to one row of candles or one ribbon.
  function layer() { return o.layer && geo.ok && G.form && G.R === 1 ? o.layer : null; }
  // The bodies and the layer alone, in their order, on a canvas that asks what lies in front (ed3Ask in src/chart-draw3d.js).
  function paintOn(c) {
    var Y = layer();
    if (!Y || !CAM) return;
    Y.first(c);
    if (geo.mode === "candles") drawCandles(c); else { ribColors(); drawRibbons(c, 1); }
    Y.last(c); Y.words(c);
  }
  // The floor, when the ticks go below zero. From underneath it lies in front of everything: then its edges alone, last.
  function drawFloor(c) {
    var X = geo.X / 2, Z = geo.Z / 2, lo = geo.yLo;
    c.lineWidth = 1;
    quad(c, [-X, lo, -Z, X, lo, -Z, X, lo, Z, -X, lo, Z]);
    if (CAM.py >= lo) { c.fillStyle = pal.floor; c.fill(); }
    c.strokeStyle = pal.lineS; c.stroke();
  }
  // The floor and the two walls on the far sides, with a line at each tick.
  function drawBack(c) {
    var X = geo.X / 2, Z = geo.Z / 2, lo = geo.yLo, hi = geo.yHi, xf = CAM.px < 0 ? X : -X, zf = CAM.pz < 0 ? Z : -Z, T = geo.ticks, k;
    c.lineWidth = 1;
    if (lo < 0 && CAM.py >= lo) drawFloor(c);
    var walls = [[xf, lo, -Z, xf, lo, Z, xf, hi, Z, xf, hi, -Z], [-X, lo, zf, X, lo, zf, X, hi, zf, -X, hi, zf]];
    for (k = 0; k < 2; k++) { quad(c, walls[k]); c.fillStyle = pal.wall; c.fill(); }
    c.beginPath();
    for (k = 0; k < T.ticks.length; k++) {
      var y = yOf(T.ticks[k]), a = pj(xf, y, -zf), p;
      c.moveTo(a[0], a[1]);
      p = pj(xf, y, zf); c.lineTo(p[0], p[1]);
      p = pj(-xf, y, zf); c.lineTo(p[0], p[1]);
    }
    c.strokeStyle = pal.grid; c.stroke();
    c.beginPath();
    var e = [[xf, -zf], [xf, zf], [-xf, zf]];
    for (k = 0; k < 3; k++) { var b = pj(e[k][0], lo, e[k][1]); c.moveTo(b[0], b[1]); b = pj(e[k][0], hi, e[k][1]); c.lineTo(b[0], b[1]); }
    c.strokeStyle = pal.lineS; c.stroke();
  }
  // The zero plane: translucent, so what lies below it shows through, dimmed; a light line at each cell's edge, or at
  // every few cells' edges when the cells are small (no more than about 24 lines each way). From underneath a chart with nothing below
  // zero it is a pane in front of all there is to see: then its lines alone.
  function drawPlane(c) {
    var X = geo.X / 2, Z = geo.Z / 2, k, p, sc = Math.ceil(G.C / 24), sr = Math.ceil(G.R / 24);
    quad(c, [-X, 0, -Z, X, 0, -Z, X, 0, Z, -X, 0, Z]);
    if (geo.yLo < 0 || CAM.py >= 0) { c.fillStyle = pal.plane; c.fill(); }
    c.lineWidth = 1;
    c.strokeStyle = pal.lineS; c.stroke();
    if (G.R + G.C <= 160) {
      c.beginPath();
      for (k = sc; k < G.C; k += sc) { var x = -X + k * geo.cw; p = pj(x, 0, -Z); c.moveTo(p[0], p[1]); p = pj(x, 0, Z); c.lineTo(p[0], p[1]); }
      for (k = sr; k < G.R; k += sr) { var z = -Z + k * geo.cd; p = pj(-X, 0, z); c.moveTo(p[0], p[1]); p = pj(X, 0, z); c.lineTo(p[0], p[1]); }
      c.strokeStyle = pal.planeGrid; c.stroke();
    }
  }
  function projectSurface() {
    var PV = geo.surf.PV, n = PV.length / 3, m = CAM.m, tx = CAM.tx, ty = CAM.ty, tz = CAM.tz, d = CAM.dist, s = CAM.scale * d, cx = CAM.cx, cy = CAM.cy;
    for (var i = 0; i < n; i++) {
      var dx = PV[i * 3] - tx, dy = PV[i * 3 + 1] - ty, dz = PV[i * 3 + 2] - tz;
      var zc = d - (m[6] * dx + m[7] * dy + m[8] * dz);
      if (zc < 0.05) zc = 0.05;
      var k = s / zc;
      SP[i * 2] = cx + (m[0] * dx + m[1] * dy + m[2] * dz) * k;
      SP[i * 2 + 1] = cy - (m[3] * dx + m[4] * dy + m[5] * dz) * k;
    }
  }
  function meshOn() { return o.mesh === true || (o.mesh !== false && G.R * G.C <= 1600); }
  function drawSurface(c, order, side) {
    var S = geo.surf, qp = S.qp, L6 = lut[side], mesh = meshOn(), px = CAM.px, py = CAM.py, pz = CAM.pz, lx = LW[0], ly = LW[1], lz = LW[2];
    if (mesh) { c.strokeStyle = pal.edge; c.lineWidth = 0.6; }
    for (var k = 0; k < order.length; k++) {
      var p = qp[order[k] * 2 + side];
      if (p < 0) continue;
      var nx = S.pNorm[p * 3], ny = S.pNorm[p * 3 + 1], nz = S.pNorm[p * 3 + 2];
      // Lit on whichever side faces the camera.
      if (nx * (px - S.pCen[p * 3]) + ny * (py - S.pCen[p * 3 + 1]) + nz * (pz - S.pCen[p * 3 + 2]) < 0) { nx = -nx; ny = -ny; nz = -nz; }
      c.fillStyle = L6[S.pCol[p] * E3_NL + level(nx * lx + ny * ly + nz * lz)];
      var a = S.pS[p] * 2, n = S.pN[p], mx = 0, my = 0, i;
      for (i = 0; i < n; i++) { mx += SP[a + i * 2]; my += SP[a + i * 2 + 1]; }
      mx /= n; my /= n;
      // Each patch is pushed out by a third of a pixel, so no hairline of background shows between neighbours.
      c.beginPath();
      for (i = 0; i < n; i++) {
        var x = SP[a + i * 2], y = SP[a + i * 2 + 1], ex = x - mx, ey = y - my, l = Math.sqrt(ex * ex + ey * ey) || 1;
        x += ex / l * 0.35; y += ey / l * 0.35;
        if (i) c.lineTo(x, y); else c.moveTo(x, y);
      }
      c.closePath();
      c.fill();
      if (mesh) c.stroke();
      if (hitN < hitId.length) { hitId[hitN] = p; hitAt[hitN] = a; hitCnt[hitN] = n; hitN++; }
    }
  }
  var BX = new Float64Array(8), BY = new Float64Array(8);
  // The faces of a bar the camera can see (at most two sides and the top or the bottom), as corner numbers of BX/BY
  // (corner k: x1 when k & 1, the top when k & 2, z1 when k & 4) and the light level of each.
  function barFaces(B, b, out) {
    var n = 0;
    if (CAM.px < B.x0[b]) face(out[n++], 0, 4, 6, 2, 1); else if (CAM.px > B.x1[b]) face(out[n++], 1, 3, 7, 5, 0);
    if (CAM.pz < B.z0[b]) face(out[n++], 0, 2, 3, 1, 5); else if (CAM.pz > B.z1[b]) face(out[n++], 4, 5, 7, 6, 4);
    if (CAM.py > B.y1[b]) face(out[n++], 2, 3, 7, 6, 2); else if (CAM.py < B.y0[b]) face(out[n++], 0, 1, 5, 4, 3);
    return n;
  }
  function face(F, a, b, c, d, side) { F[0] = a; F[1] = b; F[2] = c; F[3] = d; F[4] = lv6[side]; }
  function barCorners(B, b) {
    for (var k = 0; k < 8; k++) {
      var p = pj(k & 1 ? B.x1[b] : B.x0[b], k & 2 ? B.y1[b] : B.y0[b], k & 4 ? B.z1[b] : B.z0[b]);
      BX[k] = p[0]; BY[k] = p[1];
    }
  }
  // (The same three lists for every bar: a frame leaves nothing behind for each of them.)
  var FACES = [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0]];
  function drawBars(c, order, side) {
    var B = geo.bars, L6 = lut[side], edge = meshOn(), own = rowsOwn(), tube = o.barShape === "tube";
    if (tube) edge = tubeFor(B.cell.length) && edge;
    c.lineWidth = 0.7;
    c.strokeStyle = pal.edge;
    for (var k = 0; k < order.length; k++) {
      var b = B.of[order[k]];
      if (b < 0 || B.side[b] !== side) continue;
      if (own) L6 = lutOf((B.cell[b] / G.C) | 0, side);
      if (tube) { drawTube(c, B, b, L6, edge); continue; }
      barCorners(B, b);
      var nf = barFaces(B, b, FACES);
      for (var f = 0; f < nf; f++) {
        var F = FACES[f];
        // A face with almost no area on the screen (the side of a bar of about zero height) is left out: many
        // fewer fills for a big flat grid, and nothing to see.
        if (Math.abs((BX[F[2]] - BX[F[0]]) * (BY[F[3]] - BY[F[1]]) - (BX[F[3]] - BX[F[1]]) * (BY[F[2]] - BY[F[0]])) < 0.8) continue;
        c.beginPath();
        c.moveTo(BX[F[0]], BY[F[0]]); c.lineTo(BX[F[1]], BY[F[1]]); c.lineTo(BX[F[2]], BY[F[2]]); c.lineTo(BX[F[3]], BY[F[3]]);
        c.closePath();
        c.fillStyle = L6[B.col[b] * E3_NL + F[4]];
        c.fill();
        if (edge) c.stroke();
        if (hitN < hitId.length) {
          var at = hitN * 8;
          for (var q = 0; q < 4; q++) { hitXY[at + q * 2] = BX[F[q]]; hitXY[at + q * 2 + 1] = BY[F[q]]; }
          hitId[hitN] = B.cell[b]; hitAt[hitN] = at; hitCnt[hitN] = 4; hitN++;
        }
      }
    }
  }

  // The colours of a row of bars: its own (options.rowColors), else those of its side. Each table is made at its first use.
  function rowsOwn() { return !!o.rowColors && typeof o.rowColors.length === "number" && typeof o.rowColors !== "string" && mode() === "bars"; }
  function rowColor(r) {
    var x = rowsOwn() ? o.rowColors[r] : null, list = x == null ? [] : typeof x === "string" ? [x] : x, out = [], k, c;
    for (k = 0; k < list.length; k++) { c = typeof list[k] === "string" ? canvasColor(list[k]) : null; if (c) out.push(c); }
    return out.length ? out : null;
  }
  // The colour of a figure of size t in row r, before light; null for a row without colours of its own.
  function rowTone(r) {
    var list = rowColor(r);
    return !list ? null : list.length > 1 ? function (t) { return e3Between(list, t); } : function (t) { return e3Shade(pal, list[0], t, strong()); };
  }
  function strong() { return o.shades === "strong"; }
  function lutOf(r, side) {
    if (rowLut[r] === undefined) { var of = rowTone(r); rowLut[r] = of ? e3LutOf(of, strong() || rowColor(r).length > 1) : null; }
    return rowLut[r] || lut[side];
  }
  // Round bars. A tube stands in its cell, so the order of the bars holds for tubes too. What the camera sees of one is the near half of
  // its side, between the two edges where the line of sight just touches it, and its top, or its underside. The side is one fill,
  // shaded across by the light at TUBE_S places round that half; its colours come from the same table as a box's faces.
  var TUBE_N = 9, TUBE_S = 6, TX = new Float64Array(TUBE_N * 2), TY = new Float64Array(TUBE_N * 2), TR = [0, 0, 0, 0], tubeN = TUBE_N, tubeS = TUBE_S;
  // Hundreds of tubes are a few pixels wide each: fewer corners and shades, and no line round them, keep a turning chart smooth.
  function tubeFor(n) { tubeN = n > 400 ? 5 : TUBE_N; tubeS = n > 400 ? 3 : TUBE_S; return n <= 400; }
  // The tube's outline into TX and TY: the near edge of its foot from one side to the other, then of its top, back. TR: its middle, its
  // radius and the angle of that near half's middle; the half's width is returned.
  function tubeSide(B, b) {
    var x = (B.x0[b] + B.x1[b]) / 2, z = (B.z0[b] + B.z1[b]) / 2, r = Math.min(B.x1[b] - B.x0[b], B.z1[b] - B.z0[b]) * 0.56;
    r = Math.min(r, geo.cw * 0.48, geo.cd * 0.48);
    var dx = CAM.px - x, dz = CAM.pz - z, d = Math.sqrt(dx * dx + dz * dz), a = Math.atan2(dz, dx), w = Math.acos(Math.min(0.999, r / Math.max(d, 1e-6)));
    for (var k = 0; k < tubeN; k++) {
      var g = a + w * (2 * k / (tubeN - 1) - 1), gx = x + r * Math.cos(g), gz = z + r * Math.sin(g), p = pj(gx, B.y0[b], gz), m = tubeN * 2 - 1 - k;
      TX[k] = p[0]; TY[k] = p[1];
      p = pj(gx, B.y1[b], gz);
      TX[m] = p[0]; TY[m] = p[1];
    }
    TR[0] = x; TR[1] = z; TR[2] = r; TR[3] = a;
    return w;
  }
  function tubeSidePath(c) {
    c.moveTo(TX[0], TY[0]);
    for (var k = 1; k < tubeN * 2; k++) c.lineTo(TX[k], TY[k]);
    c.closePath();
  }
  // Its round end at the height y.
  function tubeEndPath(c, y) {
    var n = (tubeN - 1) * 2;
    for (var k = 0; k < n; k++) {
      var g = TR[3] + k / n * Math.PI * 2, p = pj(TR[0] + TR[2] * Math.cos(g), y, TR[1] + TR[2] * Math.sin(g));
      if (k) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]);
    }
    c.closePath();
  }
  // Which end the camera sees: 1 the top, -1 the underside, 0 neither.
  function tubeEnd(B, b) { return CAM.py > B.y1[b] ? 1 : CAM.py < B.y0[b] ? -1 : 0; }
  function drawTube(c, B, b, L6, edge) {
    var w = tubeSide(B, b), at = B.col[b] * E3_NL, m = tubeN * 2 - 1, end = tubeEnd(B, b), fill = null, k, q;
    var ax = (TX[0] + TX[m]) / 2, ay = (TY[0] + TY[m]) / 2, bx = (TX[tubeN - 1] + TX[tubeN]) / 2, by = (TY[tubeN - 1] + TY[tubeN]) / 2;
    if (Math.abs((TX[tubeN] - TX[0]) * (TY[m] - TY[tubeN - 1]) - (TX[m] - TX[tubeN - 1]) * (TY[tubeN] - TY[0])) >= 0.8) {
      if (c.createLinearGradient) {
        fill = c.createLinearGradient(ax, ay, bx, by);
        for (k = 0; k < tubeS; k++) {
          q = 2 * k / (tubeS - 1) - 1;
          // Where on the screen an angle stands: near the edges the side turns away, so equal steps on the screen are not equal steps round.
          var g = TR[3] + Math.asin(q * Math.sin(w));
          fill.addColorStop(k / (tubeS - 1), L6[at + level(Math.cos(g) * LW[0] + Math.sin(g) * LW[2])]);
        }
      }
      c.beginPath(); tubeSidePath(c);
      c.fillStyle = fill || L6[at + lv6[4]]; c.fill();
      if (edge) c.stroke();
      hitQuad(B.cell[b], TX[0], TY[0], TX[tubeN - 1], TY[tubeN - 1], TX[tubeN], TY[tubeN], TX[m], TY[m]);
    }
    if (!end) return;
    var y = end > 0 ? B.y1[b] : B.y0[b];
    c.beginPath(); tubeEndPath(c, y);
    c.fillStyle = L6[at + lv6[end > 0 ? 2 : 3]]; c.fill();
    if (edge) c.stroke();
    // Under a pointer the end is the square round it.
    var h = TR[2], X = TR[0], Z = TR[1], p0 = pj(X - h, y, Z - h).slice(), p1 = pj(X + h, y, Z - h).slice(), p2 = pj(X + h, y, Z + h).slice(), p3 = pj(X - h, y, Z + h);
    hitQuad(B.cell[b], p0[0], p0[1], p1[0], p1[1], p2[0], p2[1], p3[0], p3[1]);
  }
  function hitQuad(cell, x0, y0, x1, y1, x2, y2, x3, y3) {
    if (hitN >= hitId.length) return;
    var at = hitN * 8;
    hitXY[at] = x0; hitXY[at + 1] = y0; hitXY[at + 2] = x1; hitXY[at + 3] = y1; hitXY[at + 4] = x2; hitXY[at + 5] = y2; hitXY[at + 6] = x3; hitXY[at + 7] = y3;
    hitId[hitN] = cell; hitAt[hitN] = at; hitCnt[hitN] = 4; hitN++;
  }

  // Candles, the farthest first. Seen from above the lower wick is behind the box and the upper one in front of it; from
  // below, the other way round.
  function wick(c, x, a, b, color) {
    if (Math.abs(b - a) < 1e-9) return;
    var p = pj(x, a, 0), px = p[0], py = p[1], w = e3Clamp(geo.cw * 0.13 * CAM.scale * CAM.dist / p[2], 1, 4);
    p = pj(x, b, 0);
    c.beginPath(); c.moveTo(px, py); c.lineTo(p[0], p[1]);
    c.lineWidth = w; c.strokeStyle = color; c.stroke();
  }
  function drawCandles(c) {
    var B = geo.bars, order = e3Far(geo.colX, G.C, CAM.px), edge = G.C <= 110, top = (E3_NS - 1) * E3_NL, Y = layer();
    for (var k = 0; k < order.length; k++) {
      var b = B.of[order[k]];
      if (Y) Y.cell(c, order[k], 0);
      if (b < 0) continue;
      painting = order[k];
      var L6 = lut[B.side[b]], x = geo.colX[order[k]], line = L6[top + ((E3_NL * 0.55) | 0)], up = CAM.py > B.y1[b], down = CAM.py < B.y0[b];
      if (!down) wick(c, x, B.lo[b], B.y0[b], line);
      if (!up) wick(c, x, B.y1[b], B.hi[b], line);
      barCorners(B, b);
      var nf = barFaces(B, b, FACES);
      for (var f = 0; f < nf; f++) {
        var F = FACES[f];
        c.beginPath();
        c.moveTo(BX[F[0]], BY[F[0]]); c.lineTo(BX[F[1]], BY[F[1]]); c.lineTo(BX[F[2]], BY[F[2]]); c.lineTo(BX[F[3]], BY[F[3]]);
        c.closePath();
        c.fillStyle = L6[top + F[4]];
        c.fill();
        if (edge) { c.lineWidth = 0.7; c.strokeStyle = pal.edge; c.stroke(); }
      }
      if (up) wick(c, x, B.y1[b], B.hi[b], line);
      if (down) wick(c, x, B.lo[b], B.y0[b], line);
      if (Y) { var cut = Y.cell(c, order[k], 1); if (up && cut < B.hi[b]) wick(c, x, Math.max(cut, B.y1[b]), B.hi[b], line); }
    }
  }
  // Ribbons, the farthest row first: the part above zero (side 1) or below it (0). Of each run the tops, the farthest
  // first, then the end the camera sees, then the long side towards it. A part has two such faces: along the figures and at
  // zero. From E3_ABOVE up the one that looks up is painted; under it each one that the camera sees, the one at zero over the other.
  function drawRibbons(c, side) {
    var Q = geo.rib, rs = e3Far(geo.rowZ, G.R, CAM.pz), alpha = G.R > 1 ? 0.9 : 1, k, q, i, p, Y = side ? layer() : null, j;
    function h(y) { return side ? (y > 0 ? y : 0) : y < 0 ? y : 0; }
    for (k = 0; k < rs.length; k++) {
      painting = rs[k];
      var r = rs[k], runs = Q.runs[r], za = geo.rowZ[r] - Q.hd, zb = geo.rowZ[r] + Q.hd, zn = CAM.pz >= geo.rowZ[r] ? zb : za, col = Q.col[r], css = Q.css[r];
      for (q = 0; q < runs.length; q++) {
        var P = runs[q], n = P.length, any = false, mid = [];
        for (i = 0; i < n; i++) if (Math.abs(h(P[i][1])) > 1e-9) any = true;
        for (i = 0; i < n - 1; i++) mid.push((P[i][0] + P[i + 1][0]) / 2);
        var order = e3Far(mid, n - 1, CAM.px);
        c.lineWidth = 1;
        for (i = 0; i < order.length; i++) {
          var a = P[order[i]], b = P[order[i] + 1];
          if ((a[1] < 0 || b[1] < 0) === !!side) continue; // the other side's piece (none crosses zero)
          if (Y) Y.cell(c, j = Math.floor((a[0] + b[0] - 2 * geo.colX[0]) / 2 / geo.cw), 0);
          if (side || low) ribFace(c, a[0], side ? h(a[1]) : a[1], b[0], side ? h(b[1]) : b[1], za, zb, side ? 1 : -1, css);
          if (!side || low) ribFace(c, a[0], 0, b[0], 0, za, zb, side ? -1 : 1, css);
          if (Y) Y.cell(c, j, 1);
        }
        var end = CAM.px > P[n - 1][0] ? P[n - 1] : CAM.px < P[0][0] ? P[0] : null;
        if (end && h(end[1])) {
          quad(c, [end[0], 0, za, end[0], h(end[1]), za, end[0], h(end[1]), zb, end[0], 0, zb]);
          c.fillStyle = css[lv6[end === P[0] ? 1 : 0]]; c.fill();
        }
        if (!any) continue;
        c.beginPath();
        for (i = 0; i < n; i++) { p = pj(P[i][0], h(P[i][1]), zn); if (i) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }
        p = pj(P[n - 1][0], 0, zn); c.lineTo(p[0], p[1]);
        p = pj(P[0][0], 0, zn); c.lineTo(p[0], p[1]);
        c.closePath();
        // (Straight before the ribbon's end the camera is between its two long sides and sees neither.)
        if (!low || CAM.pz > zb || CAM.pz < za) { c.fillStyle = e3Rgba(col[lv6[zn === zb ? 4 : 5]], alpha); c.fill(); }
        c.beginPath();
        for (i = 0; i < n; i++) { p = pj(P[i][0], h(P[i][1]), zn); if (i) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }
        c.lineWidth = 1.4; c.strokeStyle = Q.line[r]; c.stroke();
      }
    }
  }
  // One of a ribbon's faces between two of its points; up: 1 when it looks up, -1 when down.
  function ribFace(c, xa, ya, xb, yb, za, zb, up, css) {
    var nx = (ya - yb) * up, ny = (xb - xa) * up, l = Math.sqrt(nx * nx + ny * ny) || 1;
    if (nx * (CAM.px - xa) + ny * (CAM.py - ya) <= 0) return; // the camera sees its other side: hidden in the ribbon
    quad(c, [xa, ya, za, xb, yb, za, xb, yb, zb, xa, ya, zb]);
    c.fillStyle = c.strokeStyle = css[level((nx * LW[0] + ny * LW[1]) / l)];
    c.fill(); c.stroke();
  }

  // Prices of the page's or the reader's own on a chart of one row: lines across at a price, in the middle of the candles'
  // depth or on the ribbon's side towards the camera (it would hide them), and marks at a bar and a price on that side.
  function nearZ() { return (geo.mode === "candles" ? geo.Z * 0.42 : geo.rib ? geo.rib.hd : 0) * (CAM.pz >= 0 ? 1 : -1); }
  function levelColor(l) { var b = l.color ? e3Rgb(l.color) : null; return b ? e3Css(b) : pal.muted; }
  function drawLevels(c, z) {
    var X = geo.X / 2, k, a, p;
    for (k = 0; k < G.levels.length; k++) {
      var l = G.levels[k], y = yOf(l.value);
      a = pj(-X, y, z).slice(); p = pj(X, y, z);
      c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(p[0], p[1]);
      // On a ribbon the line crosses its colour: a pale line under it keeps it apart.
      if (z) { c.lineWidth = 3.4; c.strokeStyle = pal.halo; c.stroke(); }
      if (c.setLineDash) c.setLineDash(l.solid ? [] : [6, 4]);
      c.lineWidth = 1.4; c.strokeStyle = levelColor(l); c.stroke();
    }
    if (c.setLineDash) c.setLineDash([]);
  }
  function drawMarks(c) {
    var k, a, p, zn = nearZ(), s = 5.5;
    if (c.setLineDash) c.setLineDash([2, 3]);
    for (k = 0; k < G.links.length; k++) {
      var q = G.links[k];
      a = pj(geo.colX[q.col], yOf(q.value), zn).slice(); p = pj(geo.colX[q.col2], yOf(q.value2), zn);
      c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(p[0], p[1]);
      c.lineWidth = 1.6; c.strokeStyle = e3Css(q.up ? pal.buyC : pal.sellC); c.stroke();
    }
    if (c.setLineDash) c.setLineDash([]);
    for (k = 0; k < G.marks.length; k++) {
      var m = G.marks[k], d = m.dir > 0 ? 1 : m.dir < 0 ? -1 : 0;
      p = pj(geo.colX[m.col], yOf(m.value), zn);
      c.beginPath();
      if (d) { c.moveTo(p[0], p[1]); c.lineTo(p[0] + s, p[1] + d * 10); c.lineTo(p[0] - s, p[1] + d * 10); c.closePath(); } else c.arc(p[0], p[1], 4, 0, Math.PI * 2);
      c.lineWidth = 3.5; c.strokeStyle = pal.bg; c.stroke();
      c.fillStyle = e3Css(d > 0 ? pal.buyC : d < 0 ? pal.sellC : pal.accentC); c.fill();
    }
  }
  // A level's name and price, the name cut to what a third of the drawing holds.
  function levelText(c, l) {
    var n = clip(String(l.text || ""), 30), v = l.price ? String(l.price) : "", t = n && v ? n + " " + v : n || v;
    while (n && textW(c, t) > L.W * 0.34) { n = n.replace(/\u2026$/, "").slice(0, -1).replace(/\s+$/, ""); n = n.length > 2 ? n + "\u2026" : ""; t = n && v ? n + " " + v : n || v; }
    return t;
  }
  // The levels' names at the end of their lines that is further right on the screen, moved apart where they would touch.
  function layoutLevels(c) {
    var X = geo.X / 2, out = [], k, xe = pj(X, 0, 0)[0] >= pj(-X, 0, 0)[0] ? X : -X, h = 15;
    c.font = font(11, 600);
    for (k = 0; k < G.levels.length; k++) {
      var l = G.levels[k], p = pj(xe, yOf(l.value), geo.mode === "candles" ? 0 : nearZ()), t = levelText(c, l);
      if (t) out.push({ text: t, w: textW(c, t), x: p[0] + 7, y: p[1], at: p[1], color: levelColor(l) });
    }
    var more = layer() ? o.layer.names() : [];
    for (k = 0; k < more.length; k++) { p = pj(xe, more[k].y, 0); out.push({ text: more[k].text, w: textW(c, more[k].text), x: p[0] + 7, y: p[1], at: p[1], color: more[k].color }); }
    out.sort(function (a, b) { return a.y - b.y; });
    for (k = 1; k < out.length; k++) out[k].y = Math.max(out[k].y, out[k - 1].y + h);
    var low = L.H - (L.foot || 0) - h / 2;
    for (k = out.length - 1; k >= 0; k--) { out[k].y = Math.min(out[k].y, low); low = out[k].y - h; }
    for (k = 0; k < out.length; k++) { out[k].x = Math.min(out[k].x, L.W - out[k].w - 4); out[k].box = e3Box(out[k].x, out[k].y, out[k].w, h, "left", "middle"); }
    return out;
  }

  // ---- labels: the value ticks up a back edge, the columns along the front, the rows along the near side ----
  // The direction, on the screen, from a world point a to the point a + d: [dx, dy] of length 1.
  function screenDir(x, y, z, ddx, ddz) {
    var a = pj(x, y, z), ax = a[0], ay = a[1], b = pj(x + ddx, y, z + ddz), dx = b[0] - ax, dy = b[1] - ay, l = Math.sqrt(dx * dx + dy * dy) || 1;
    return [dx / l, dy / l];
  }
  function alignOf(d) { return d[0] > 0.38 ? "left" : d[0] < -0.38 ? "right" : "center"; }
  function baseOf(d) { return d[1] > 0.38 ? "top" : d[1] < -0.38 ? "bottom" : "middle"; }
  // Under E3_ABOVE the names go round their edge without a jump: written about their middle, pushed out along d, and more and more
  // straight down as the floor is seen edge on and has no outside of its own on the screen.
  function lowDir(d) {
    var m = Math.max(0, 1 - Math.abs(over) / E3_ABOVE), x = d[0] * (1 - m), y = Math.max(0, d[1]) * (1 - m) + m, l = Math.sqrt(x * x + y * y) || 1;
    return [x / l, y / l];
  }
  function lowName(p, d, t, w, h) {
    var x = p[0] + d[0] * (w / 2 + 5), y = p[1] + d[1] * (h / 2 + 5);
    return { text: t, x: x, y: y, align: "center", base: "middle", box: e3Box(x, y, w, h, "center", "middle") };
  }
  function clip(t, n) { return t.length > n ? t.slice(0, n - 1) + "\u2026" : t; }
  function layoutLabels(c) {
    var X = geo.X / 2, Z = geo.Z / 2, lo = geo.foot, T = geo.ticks, k, p, h = 13, out = { ticks: [], cols: [], rows: [], below: [] };
    c.font = font(11, 0);
    // Value ticks: on whichever of the two outer back edges is further left on the screen, written to its left.
    var xf = CAM.px < 0 ? X : -X, zf = CAM.pz < 0 ? Z : -Z, e1 = pj(xf, (lo + geo.yHi) / 2, -zf)[0], e2 = pj(-xf, (lo + geo.yHi) / 2, zf)[0];
    var ex = e1 <= e2 ? xf : -xf, ez = e1 <= e2 ? -zf : zf;
    for (k = 0; k < T.ticks.length; k++) {
      p = pj(ex, yOf(T.ticks[k]), ez);
      var tt = tickText(T.ticks[k]);
      out.ticks.push({ text: tt, x: p[0] - 7, y: p[1], align: "right", base: "middle", box: e3Box(p[0] - 7, p[1], textW(c, tt), h, "right", "middle") });
    }
    for (k = 0; G.below && k < G.below.ticks.length; k++) {
      var bt = G.below.ticks[k];
      p = pj(ex, geo.yLo - bt.down, ez);
      out.below.push({ text: bt.text, x: p[0] - 7, y: p[1], align: "right", base: "middle", box: e3Box(p[0] - 7, p[1], textW(c, bt.text), h, "right", "middle") });
    }
    // Columns: along the front edge, just outside it. From underneath the floor's far edges are the lowest on the screen, and the near
    // ones lie across the picture: the names stand at the far ones then.
    var zn = (CAM.pz >= 0) !== under ? Z : -Z, sz = zn > 0 ? 1 : -1, dC = screenDir(0, lo, zn, 0, sz * 0.4), aC = alignOf(dC), bC = baseOf(dC);
    if (low) dC = lowDir(dC);
    for (k = 0; k < G.C; k++) {
      p = pj(geo.colX[k], lo, zn + sz * 0.05);
      if (low) { ct = clip(G.cols[k], 16); out.cols.push(lowName(p, dC, ct, textW(c, ct), h)); continue; }
      var cx = p[0] + dC[0] * 5, cy = p[1] + dC[1] * 5, ct = clip(G.cols[k], 16);
      out.cols.push({ text: ct, x: cx, y: cy, align: aC, base: bC, box: e3Box(cx, cy, textW(c, ct), h, aC, bC) });
    }
    // On a video's picture (src/chart-video.js) nothing beside it gives a long clock time room: a name that the edge would cut moves in.
    for (k = 0; o.pixelRatio && k < out.cols.length; k++) {
      var cn = out.cols[k], off = Math.max(0, 2 - cn.box.l) || Math.min(0, L.W - 2 - cn.box.r);
      cn.x += off; cn.box.l += off; cn.box.r += off;
    }
    // Rows: along the side edge nearer the camera (the farther one from underneath).
    var xn = (CAM.px >= 0) !== under ? X : -X, sx = xn > 0 ? 1 : -1, dR = screenDir(xn, lo, 0, sx * 0.4, 0), aR = alignOf(dR), bR = baseOf(dR);
    if (low) dR = lowDir(dR);
    for (k = 0; k < G.R; k++) {
      p = pj(xn + sx * 0.05, lo, geo.rowZ[k]);
      var rx = p[0] + dR[0] * 5, ry = p[1] + dR[1] * 5, rt = clip(G.rows[k], 18), room = aR === "right" ? rx - 3 : aR === "left" ? L.W - rx - 3 : Infinity;
      if (low) room = 2 * Math.min((L.W - 3 - rx) / Math.max(0.01, 1 + dR[0]), (rx - 3) / Math.max(0.01, 1 - dR[0]));
      // A letter less each time, down to three and the dots: a text that is as long as it was would keep the page here for ever.
      while (rt.length > 4 && textW(c, rt) > room) rt = rt.slice(0, rt.charAt(rt.length - 1) === "\u2026" ? -2 : -1) + "\u2026";
      out.rows.push(low ? lowName(p, dR, rt, textW(c, rt), h) : { text: rt, x: rx, y: ry, align: aR, base: bR, box: e3Box(rx, ry, textW(c, rt), h, aR, bR) });
    }
    return out;
  }
  function drawLabels(c) {
    var names = layoutLevels(c), A = layoutLabels(c), taken = names.map(function (n) { return n.box; }), k, i;
    // (Under E3_ABOVE no name stands on the mark in the corner.)
    if (low) taken.push({ l: 0, t: L.H - 27, r: 178, b: L.H });
    function boxes(list) { var b = []; for (var q = 0; q < list.length; q++) b.push(list[q].box); return b; }
    // From underneath the rows' names can stand on the figures' side: a ribbon's name goes before a figure of the axis.
    var keepR = under ? e3Thin(boxes(A.rows), taken, 4) : null;
    for (k = 0; under && k < keepR.length; k++) taken.push(A.rows[keepR[k]].box);
    var keepT = e3Thin(boxes(A.ticks), under ? taken : [], 1);
    for (k = 0; k < keepT.length; k++) taken.push(A.ticks[keepT[k]].box);
    // The storeys' figures, each where there is room for it.
    var keepB = [];
    for (k = 0; k < A.below.length; k++) if (e3Thin([A.below[k].box], taken, 0).length) { keepB.push(k); taken.push(A.below[k].box); }
    var keepC = e3Thin(boxes(A.cols), taken, 4);
    for (k = 0; k < keepC.length; k++) taken.push(A.cols[keepC[k]].box);
    if (!under) keepR = e3Thin(boxes(A.rows), taken, 4);
    lab = A;
    A.levels = names;
    c.lineWidth = 3;
    c.strokeStyle = pal.halo;
    c.font = font(11, 600);
    c.textAlign = "left"; c.textBaseline = "middle";
    for (k = 0; k < names.length; k++) { if (c.strokeText) c.strokeText(names[k].text, names[k].x, names[k].y); c.fillStyle = names[k].color; c.fillText(names[k].text, names[k].x, names[k].y); }
    c.font = font(11, 0);
    c.fillStyle = pal.muted;
    var sets = [[A.ticks, keepT], [A.cols, keepC], [A.rows, keepR], [A.below, keepB]];
    for (k = 0; k < 4; k++) for (i = 0; i < sets[k][1].length; i++) {
      var L1 = sets[k][0][sets[k][1][i]];
      c.textAlign = L1.align; c.textBaseline = L1.base;
      if (c.strokeText) c.strokeText(L1.text, L1.x, L1.y);
      c.fillText(L1.text, L1.x, L1.y);
    }
  }

  // ---- the highlighted cell, on the overlay ----
  var inked = false;
  function drawOver() {
    var c = octx;
    if (!c) return;
    // While the chart turns nothing is on it: then it is left alone, not wiped with every frame.
    if (inked) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cvO.width, cvO.height); inked = false; }
    if (layer() && CAM && layer().over(c, L.dpr)) inked = true;
    if (hover < 0 || !geo.ok || !CAM || hover >= G.R * G.C) { tip.hidden = true; return; }
    inked = true;
    c.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
    var r = (hover / G.C) | 0, j = hover % G.C, v = G.z[hover], x = geo.colX[j], z = geo.rowZ[r], at = null, k;
    c.lineJoin = "round"; c.lineCap = "round";
    if (v !== v) {
      // No figure: the cell's outline on the zero plane, dashed.
      var hw = geo.cw / 2, hd = geo.cd / 2;
      quad(c, [x - hw, 0, z - hd, x + hw, 0, z - hd, x + hw, 0, z + hd, x - hw, 0, z + hd]);
      if (c.setLineDash) c.setLineDash([4, 3]);
      c.lineWidth = 1.5; c.strokeStyle = pal.accent; c.stroke();
      if (c.setLineDash) c.setLineDash([]);
      at = pj(x, 0, z).slice();
    } else if (geo.mode === "ribbons") {
      // The ribbon's edge at that column: a line up from the floor, and a dot.
      var fz = CAM.pz >= z ? z + geo.rib.hd : z - geo.rib.hd, f0 = pj(x, 0, fz).slice();
      at = pj(x, yOf(v), fz).slice();
      c.beginPath(); c.moveTo(f0[0], f0[1]); c.lineTo(at[0], at[1]); c.lineWidth = 1.5; c.strokeStyle = pal.ink; c.stroke();
      c.beginPath(); c.arc(at[0], at[1], 4.5, 0, Math.PI * 2);
      c.fillStyle = geo.rib.line[r] || pal.accent; c.fill(); c.lineWidth = 2; c.strokeStyle = pal.bg; c.stroke();
    } else if (geo.mode === "bars" || geo.mode === "candles") {
      var B = geo.bars, b = B.of[hover];
      var round = geo.mode === "bars" && o.barShape === "tube", nf = 0;
      c.beginPath();
      if (round) {
        tubeFor(B.cell.length); tubeSide(B, b); tubeSidePath(c);
        if (tubeEnd(B, b)) tubeEndPath(c, tubeEnd(B, b) > 0 ? B.y1[b] : B.y0[b]);
      } else { barCorners(B, b); nf = barFaces(B, b, FACES); }
      for (var f = 0; f < nf; f++) {
        var F = FACES[f];
        c.moveTo(BX[F[0]], BY[F[0]]); c.lineTo(BX[F[1]], BY[F[1]]); c.lineTo(BX[F[2]], BY[F[2]]); c.lineTo(BX[F[3]], BY[F[3]]); c.closePath();
      }
      c.fillStyle = pal.accentSoft; c.fill();
      c.lineWidth = 2; c.strokeStyle = pal.accent; c.stroke();
      // The end of it that the reader sees: from underneath the lower one.
      at = CAM.py < 0 ? pj(x, B.lo ? B.lo[b] : B.y0[b], z).slice() : pj(x, B.hi ? B.hi[b] : v < 0 ? B.y0[b] : B.y1[b], z).slice();
    } else {
      // The surface: the cell's row and column traced across it, a line down to zero and a dot on the cell.
      c.lineWidth = 1.5; c.strokeStyle = pal.accentLine;
      c.beginPath();
      var pen = false, p;
      for (k = 0; k < G.C; k++) { var w = G.z[r * G.C + k]; if (w !== w) { pen = false; continue; } p = pj(geo.colX[k], w * geo.ky, z); if (pen) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); pen = true; }
      pen = false;
      for (k = 0; k < G.R; k++) { var u = G.z[k * G.C + j]; if (u !== u) { pen = false; continue; } p = pj(x, u * geo.ky, geo.rowZ[k]); if (pen) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); pen = true; }
      c.stroke();
      at = pj(x, v * geo.ky, z).slice();
      var z0 = pj(x, 0, z);
      if (c.setLineDash) c.setLineDash([3, 3]);
      c.beginPath(); c.moveTo(at[0], at[1]); c.lineTo(z0[0], z0[1]); c.lineWidth = 1.25; c.strokeStyle = pal.accent; c.stroke();
      if (c.setLineDash) c.setLineDash([]);
      c.beginPath(); c.arc(at[0], at[1], 4.5, 0, Math.PI * 2);
      c.fillStyle = pal.accent; c.fill(); c.lineWidth = 2; c.strokeStyle = pal.bg; c.stroke();
    }
    // The row's and the column's labels, picked out.
    c.font = font(11, 650);
    var pick = [lab.rows[r], lab.cols[j]];
    for (k = 0; k < 2; k++) {
      var Lb = pick[k];
      if (!Lb || !Lb.text.trim()) continue;
      var bx = e3Box(Lb.x, Lb.y, textW(c, Lb.text), 14, Lb.align, Lb.base);
      c.beginPath();
      c.rect(bx.l - 4, bx.t - 1, bx.r - bx.l + 8, bx.b - bx.t + 2);
      c.fillStyle = pal.bg; c.fill();
      c.lineWidth = 1; c.strokeStyle = pal.accent; c.stroke();
      c.fillStyle = pal.accent; c.textAlign = Lb.align; c.textBaseline = Lb.base;
      c.fillText(Lb.text, Lb.x, Lb.y);
    }
    placeTip(at, r, j);
  }
  function placeTip(at, r, j) {
    var x = cellInfo(r, j), k;
    tipHead.textContent = x.head;
    tipVal.textContent = x.value;
    tipVal.className = "e3-tip-v" + (x.dir > 0 ? " e3-up" : x.dir < 0 ? " e3-down" : "");
    while (tipMore.firstChild) tipMore.removeChild(tipMore.firstChild);
    tipMore.hidden = !x.more.length;
    for (k = 0; k < x.more.length; k++) { mk("span", "e3-tip-k", tipMore).textContent = x.more[k][0]; mk("span", "", tipMore).textContent = x.more[k][1]; }
    tip.hidden = false;
    var tw = tip.offsetWidth || 120, th = tip.offsetHeight || 40, x = at[0] + 14, y = at[1] - th - 10;
    if (x + tw > L.W - 4) x = at[0] - 14 - tw;
    // From underneath a bar comes down towards the reader: the readout stands under its end, over it where there is no room.
    if (y < 4 || (CAM.py < 0 && at[1] + 14 + th <= L.H - 4)) y = at[1] + 14;
    tip.style.left = Math.round(e3Clamp(x, 4, Math.max(4, L.W - tw - 4))) + "px";
    tip.style.top = Math.round(e3Clamp(y, 4, Math.max(4, L.H - th - 4))) + "px";
  }

  // ---- which cell is under a point ----
  // The last polygon painted that holds the point (the front one); on the surface, the nearest of its patch's corners
  // that has a figure. -1 when none.
  // Candles and ribbons: a point inside a ribbon's near side is that ribbon's, the front one first; otherwise the nearest
  // candle, or ribbon's edge, within reach.
  function segDist(x, y, a, b) {
    var dx = b[0] - a[0], dy = b[1] - a[1], t = dx * dx + dy * dy, u = t ? e3Clamp(((x - a[0]) * dx + (y - a[1]) * dy) / t, 0, 1) : 0;
    dx = a[0] + dx * u - x; dy = a[1] + dy * u - y;
    return dx * dx + dy * dy;
  }
  // Under E3_ABOVE a candle or a ribbon is found by the faces that are painted: they are painted once more, on a canvas that only
  // asks which of them hold the point. The answer is the last one's candle or row, -1 for none.
  function painted(x, y) {
    var pts = [], hit = -1, none = function () {}, add = function (a, b) { pts.push(a, b); }, first = CAM.py >= 0 ? 0 : 1;
    var c = { beginPath: function () { pts = []; }, moveTo: add, lineTo: add, closePath: none, stroke: none, fill: function () { if (e3Inside(pts, 0, pts.length / 2, x, y)) hit = painting; } };
    if (geo.mode === "candles") drawCandles(c); else { ribColors(); drawRibbons(c, first); drawRibbons(c, 1 - first); }
    return hit;
  }
  function pickForm(x, y) {
    var best = -1, bd = 32 * 32, j, d, k, seen = low ? painted(x, y) : -1;
    if (G.below && layer() && (j = layer().pick(x, y)) >= 0) return j;
    if (seen >= 0 && geo.mode === "candles") return seen;
    if (geo.mode === "candles") {
      for (j = 0; j < G.C; j++) {
        var b = geo.bars.of[j];
        if (b < 0) continue;
        d = segDist(x, y, pj(geo.colX[j], geo.bars.lo[b], 0).slice(), pj(geo.colX[j], geo.bars.hi[b], 0));
        if (d < bd) { bd = d; best = j; }
      }
      return best;
    }
    var rs = e3Far(geo.rowZ, G.R, CAM.pz);
    for (k = rs.length - 1; k >= 0; k--) {
      var r = rs[k], zf = CAM.pz >= geo.rowZ[r] ? geo.rowZ[r] + geo.rib.hd : geo.rowZ[r] - geo.rib.hd, runs = geo.rib.runs[r], q, i, p, inside = seen === r;
      if (seen >= 0 && !inside) continue;
      for (q = 0; q < runs.length && !inside; q++) {
        var pts = [], P = runs[q];
        for (i = 0; i < P.length; i++) { p = pj(P[i][0], P[i][1], zf); pts.push(p[0], p[1]); }
        p = pj(P[P.length - 1][0], 0, zf); pts.push(p[0], p[1]);
        p = pj(P[0][0], 0, zf); pts.push(p[0], p[1]);
        inside = e3Inside(pts, 0, pts.length / 2, x, y);
      }
      var rb = -1, rd = Infinity;
      for (j = 0; j < G.C; j++) {
        var v = G.z[r * G.C + j];
        if (v !== v) continue;
        var f0 = pj(geo.colX[j], 0, zf).slice(), t0 = pj(geo.colX[j], yOf(v), zf);
        if (inside) { d = segDist(x, y, f0, t0); if (d < rd) { rd = d; rb = r * G.C + j; } }
        else { d = (t0[0] - x) * (t0[0] - x) + (t0[1] - y) * (t0[1] - y); if (d < bd) { bd = d; best = r * G.C + j; } }
      }
      if (inside) return rb;
    }
    return best;
  }
  function pick(x, y) {
    if (!geo.ok || !CAM) return -1;
    if (G.form) return pickForm(x, y);
    var pts = geo.mode === "bars" ? hitXY : SP;
    for (var k = hitN - 1; k >= 0; k--) {
      if (!e3Inside(pts, hitAt[k], hitCnt[k], x, y)) continue;
      if (geo.mode === "bars") return hitId[k];
      var S = geo.surf, q = S.pQ[hitId[k]], a;
      var i = (q / (S.Cv - 1)) | 0, j = q % (S.Cv - 1), best = -1, bd = Infinity;
      for (a = 0; a < 4; a++) {
        var ii = i + (a >> 1), jj = j + (a & 1), r = G.R > 1 ? ii : 0, cc = G.C > 1 ? jj : 0, cell = r * G.C + cc, v = G.z[cell];
        if (v !== v) continue;
        var s = pj(geo.colX[cc], v * geo.ky, geo.rowZ[r]), d = (s[0] - x) * (s[0] - x) + (s[1] - y) * (s[1] - y);
        if (d < bd) { bd = d; best = cell; }
      }
      return best;
    }
    return -1;
  }
  function setHover(cell, src) {
    if (cell >= G.R * G.C) cell = -1;
    hoverSrc = cell < 0 ? "" : src;
    if (cell === hover) return;
    hover = cell;
    want(E3_F.over);
    if (o.layer) o.layer.hover(cell);
    if (hover !== lastEmit) {
      lastEmit = hover;
      if (hover < 0) emit("hover", null);
      else {
        var r = (hover / G.C) | 0, j = hover % G.C, v = G.z[hover];
        emit("hover", { row: r, col: j, rowLabel: G.rowsLong[r], colLabel: G.colsLong[j], value: v === v ? v : null, source: src });
      }
    }
  }
  function clicked(pt, cell, by) { emit("click", { row: cell < 0 ? -1 : (cell / G.C) | 0, col: cell < 0 ? -1 : cell % G.C, x: pt.x, y: pt.y, by: by }); }
  function sayCell() {
    if (hover < 0) return;
    var r = (hover / G.C) | 0, j = hover % G.C;
    var x = cellInfo(r, j), more = "";
    for (var k = 0; k < x.more.length; k++) more += ", " + x.more[k][0] + " " + x.more[k][1];
    announce(e3Fill(W.sayCell, { row: G.rowsLong[r], col: G.colsLong[j], value: x.value + more }));
  }

  // ---- the camera: moves, the reset, auto-rotate ----
  function setCam(yaw, pitch, zoom) {
    cam.yaw = hsOk(yaw) ? yaw : cam.yaw;
    cam.pitch = e3Clamp(hsOk(pitch) ? pitch : cam.pitch, E3_PITCH[0], E3_PITCH[1]);
    cam.zoom = e3Clamp(hsOk(zoom) ? zoom : cam.zoom, E3_ZOOM[0], E3_ZOOM[1]);
    want(E3_F.base);
  }
  function stopAnim() { anim = null; }
  function reset(smooth) {
    stopAnim();
    // The shortest way round to the first angle.
    var H = home(), dy = ((H.yaw - cam.yaw) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
    if (!smooth || reduced()) { setCam(H.yaw, H.pitch, H.zoom); return; }
    anim = { s: now(), dur: 420, y0: cam.yaw, y1: cam.yaw + dy, p0: cam.pitch, p1: H.pitch, z0: cam.zoom, z1: H.zoom };
    want(E3_F.base);
  }
  function stepAnim(t) {
    var a = anim;
    // A turn let go while moving carries on and slows down (never under reduced motion: see fling).
    if (a.k === "kin") {
      if (!shown) { anim = null; return; }
      var dt = Math.min(64, Math.max(0, t - a.last));
      a.last = t;
      cam.yaw += a.v * dt;
      a.v *= Math.exp(-dt / E3_HAND.rest);
      dirty |= E3_F.base;
      if (Math.abs(a.v) < 0.00004) anim = null;
      return;
    }
    var q = Math.min(1, (t - a.s) / a.dur), e = 1 - Math.pow(1 - q, 3);
    cam.yaw = a.y0 + (a.y1 - a.y0) * e; cam.pitch = a.p0 + (a.p1 - a.p0) * e; cam.zoom = a.z0 + (a.z1 - a.z0) * e;
    dirty |= E3_F.base;
    if (q >= 1) anim = null;
  }
  function setSpin(onOff) {
    onOff = !!onOff;
    if (onOff === spin) return;
    spin = onOff;
    spinLast = now();
    refreshTools();
    if (spin) want(E3_F.base);
  }
  // Any touch of the chart stops the turning: the reader has taken over.
  function touched() { stopAnim(); if (spin) { setSpin(false); o.autoRotate = false; emit("options", { autoRotate: false }); } }
  // A tilt below level with its minus as the language writes it.
  function tiltText(d) {
    var f = d < 0 ? e3NF(o.locale || "en", { maximumFractionDigits: 0 }, "n0") : null;
    return f ? f.format(d).replace(/-/g, "\u2212") : String(d || 0);
  }
  function sayView() {
    var deg = function (r) { return Math.round(((r * 180 / Math.PI) % 360 + 360) % 360); };
    announce(e3Fill(W.sayView, { yaw: deg(cam.yaw), pitch: tiltText(Math.round(cam.pitch * 180 / Math.PI)), zoom: e3FmtPct(cam.zoom * 100, 0, o.locale, false) }));
  }

  // ---- pointer, touch, wheel and keyboard ----
  // Mouse: drag to turn (sideways) and tilt (up and down), no faster than E3_HAND allows; the readout follows the pointer; double-click resets.
  // Touch: the page keeps vertical scrolling (touch-action: pan-y, and a drag that starts upright is left to the page);
  // a drag that starts sideways turns the chart, and tilts it too once it has started, and keeps turning for a moment
  // when let go (not under reduced motion); two fingers pinch to zoom; a tap shows a cell's readout and a second tap on
  // it (or a tap outside) hides it; a double tap resets the view.
  var drag = null, touches = {}, tp = null, pinch = null, lastTap = null, dblTouchAt = -1e9, touchAt = -1e9;
  // The top speed of a turn by hand. Time that passes is saved up, E3_HAND.save at the most, and a movement spends it: as much as the
  // turn and the tilt together need at top speed. What it cannot pay for is dropped, never kept for later, so the chart rests when the
  // hand rests and turns back when the hand does. How many events tell of a movement makes no difference.
  var saved = E3_HAND.save, savedAt = -1e9;
  function pace(dyaw, dpitch) {
    var t = now(), dp = e3Clamp(cam.pitch + dpitch, E3_PITCH[0], E3_PITCH[1]) - cam.pitch, a = dyaw / E3_HAND.vTurn, b = dp / E3_HAND.vTilt, need = Math.sqrt(a * a + b * b);
    saved = Math.min(E3_HAND.save, saved + Math.max(0, t - savedAt));
    savedAt = t;
    var part = need > saved ? saved / need : 1;
    saved -= need * part;
    setCam(cam.yaw + dyaw * part, cam.pitch + dp * part, cam.zoom);
  }
  // Where a finger and the chart's turn were over the last 100 ms, and the turn carrying on when it is let go moving: at the
  // speed the chart had, not the finger, and not at all when the finger had stopped, was slow or had just turned back.
  function samplesPush(S, x) { var t = now(); S.push([t, x, cam.yaw]); while (S.length > 2 && t - S[0][0] > 100) S.shift(); }
  function fling(S) {
    if (S.length < 2 || reduced()) return;
    var a = S[0], b = S[S.length - 1], dt = b[0] - a[0];
    if (now() - b[0] > 80 || dt <= 0) return;
    var vx = (b[1] - a[1]) / dt, v = e3Clamp((b[2] - a[2]) / dt, -E3_HAND.vTurn, E3_HAND.vTurn);
    if (Math.abs(vx) < 0.25 || vx * v <= 0) return;
    anim = { k: "kin", v: v, last: now() };
    want(E3_F.base);
  }
  function local(e) {
    var r = stage.getBoundingClientRect ? stage.getBoundingClientRect() : { left: 0, top: 0 };
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function capture(e) { try { if (stage.setPointerCapture) stage.setPointerCapture(e.pointerId); } catch (x) { /* the pointer is gone */ } }
  var press = ecmPress(on, stage, capture); // a press on the mark, a link on the chart
  function cursor(k) {
    stage.classList.remove("e3-grab", "e3-grabbing", "e3-aim", "e3-move", "e3-point");
    if (k) stage.classList.add(k);
  }
  // Turns by what the pointer moved since the last time (g.x, g.y).
  function turn(g, pt) {
    var dx = pt.x - g.x, dy = pt.y - g.y;
    g.x = pt.x; g.y = pt.y;
    pace(dx * E3_HAND.turn, dy * E3_HAND.tilt);
  }
  function onDown(e) {
    if (dead) return;
    touched();
    var pt = local(e);
    if (e.pointerType === "touch") { touchDown(e, pt); return; }
    if (e.button !== 0) return;
    if (o.layer && o.layer.down(e, pt, false)) { capture(e); setHover(-1, ""); return; }
    press(1, e);
    drag = { id: e.pointerId, x0: pt.x, y0: pt.y, x: pt.x, y: pt.y, moved: false };
    cursor("e3-grabbing");
  }
  function onMove(e) {
    if (dead) return;
    var pt = local(e);
    if (e.pointerType === "touch") { touchMove(e, pt); return; }
    if (drag && drag.id === e.pointerId) {
      if (!drag.moved && Math.abs(pt.x - drag.x0) + Math.abs(pt.y - drag.y0) > 3) { drag.moved = true; press(2, e); setHover(-1, ""); }
      if (drag.moved) turn(drag, pt);
      return;
    }
    if (o.layer && o.layer.move(e, pt)) { setHover(-1, ""); return; }
    var own = o.layer ? o.layer.cursor(pt) : "";
    if (!hinted && geo.ok && !own) { hinted = true; showHint(W.dragHint); }
    if (o.layer) cursor(own || "e3-grab");
    setHover(pick(pt.x, pt.y), "mouse");
  }
  function onUp(e) {
    if (dead) return;
    if (e.pointerType === "touch") { touchUp(e, false); return; }
    var pt = local(e);
    if (o.layer && o.layer.up(e, pt, false)) return;
    if (!drag || drag.id !== e.pointerId) return;
    var still = !drag.moved;
    drag = null;
    if (!press(0) && still) { if (o.layer) o.layer.tap(pt, false); clicked(pt, pick(pt.x, pt.y), "mouse"); }
    cursor("e3-grab");
    setHover(pick(pt.x, pt.y), "mouse");
  }
  function onCancel(e) {
    if (e.pointerType === "touch") { touchUp(e, true); return; }
    if (o.layer) o.layer.up(e, local(e), true);
    drag = null;
    press(0);
    cursor("e3-grab");
  }
  function onLeave(e) {
    if (e.pointerType !== "touch" && press(0)) drag = null;
    if (e.pointerType === "touch" || drag) return;
    if (o.layer) o.layer.leave();
    if (hoverSrc === "mouse") setHover(-1, "");
  }
  // A double tap was already handled by the touch code (some phones send a double click as well).
  function onDbl(e) { if (geo.ok && now() - dblTouchAt > 700 && !(o.layer && o.layer.dbl(local(e)))) { reset(true); announce(W.sayReset); } }
  function touchCount() { return Object.keys(touches).length; }
  function pinchDist() {
    var a = [];
    for (var k in touches) a.push(touches[k]);
    if (a.length < 2) return 0;
    var dx = a[0].x - a[1].x, dy = a[0].y - a[1].y;
    return Math.max(20, Math.sqrt(dx * dx + dy * dy));
  }
  function touchDown(e, pt) {
    // The first finger on the glass: any other still noted here has left without a word (the page was busy, or the phone took
    // the gesture), and would make a pinch of every later turn.
    if (e.isPrimary) { touches = {}; pinch = null; tp = null; }
    touches[e.pointerId] = pt;
    touchAt = now();
    var n = touchCount();
    if (n > 1 && o.layer) o.layer.pinch();
    if (n === 2) { pinch = { d0: pinchDist(), z0: cam.zoom }; tp = null; lastTap = null; capture(e); setHover(-1, ""); return; }
    if (n > 2) return;
    if (o.layer && o.layer.down(e, pt, true)) { tp = null; lastTap = null; capture(e); setHover(-1, ""); return; }
    tp = { id: e.pointerId, x0: pt.x, y0: pt.y, x: pt.x, y: pt.y, t0: now(), mode: null, S: [] };
    samplesPush(tp.S, pt.x);
  }
  function touchMove(e, pt) {
    if (!(e.pointerId in touches)) return;
    touches[e.pointerId] = pt;
    if (pinch) { setCam(cam.yaw, cam.pitch, pinch.z0 * pinchDist() / pinch.d0); return; }
    if (o.layer && o.layer.move(e, pt)) return;
    if (!tp || tp.id !== e.pointerId) return;
    var dx = pt.x - tp.x0, dy = pt.y - tp.y0;
    if (!tp.mode) {
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) { tp.mode = "turn"; capture(e); setHover(-1, ""); }
      else if (Math.abs(dy) > 8) tp.mode = "scroll";
    }
    if (tp.mode === "turn") { turn(tp, pt); samplesPush(tp.S, pt.x); }
  }
  function touchUp(e, cancelled) {
    delete touches[e.pointerId];
    if (o.layer && o.layer.up(e, local(e), cancelled)) { lastTap = null; return; }
    if (pinch) {
      if (touchCount() < 2) {
        pinch = null;
        tp = null;
        // The finger still down carries on turning from where it is now.
        for (var k in touches) if (!cancelled) tp = { id: +k, x0: touches[k].x, y0: touches[k].y, x: touches[k].x, y: touches[k].y, t0: now(), mode: "turn", S: [] };
      }
      return;
    }
    if (!tp || tp.id !== e.pointerId) return;
    var g = tp, pt = local(e), t = now();
    tp = null;
    if (cancelled) return;
    if (g.mode === "turn") { fling(g.S); return; }
    if (g.mode) return;
    if (t - g.t0 < 500 && Math.abs(pt.x - g.x0) < 10 && Math.abs(pt.y - g.y0) < 10) {
      // A double tap resets the view, as a double click does.
      if (lastTap && t - lastTap.t <= 320 && Math.abs(pt.x - lastTap.x) <= 30 && Math.abs(pt.y - lastTap.y) <= 30) {
        lastTap = null;
        dblTouchAt = t;
        if (o.layer && o.layer.dbl(pt)) return;
        setHover(-1, "");
        if (geo.ok) { reset(true); announce(W.sayReset); }
        return;
      }
      lastTap = { t: t, x: pt.x, y: pt.y };
      var cell = pick(pt.x, pt.y), took = o.layer && o.layer.tap(pt, true);
      clicked(pt, cell, "touch");
      if (took) { setHover(-1, ""); return; }
      setHover(cell === hover ? -1 : cell, "touch");
    }
  }
  function onWheel(e) {
    if (dead || !geo.ok || o.wheel === "off") return;
    var zoomKey = e.ctrlKey || e.metaKey;
    if (o.wheel === "ctrl" && !zoomKey) { showHint(e3Fill(W.wheelHint, { key: /Mac|iPhone|iPad/.test((win.navigator && win.navigator.platform) || "") ? "\u2318" : "Ctrl" })); return; }
    var unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? L.H : 1, dy = (e.deltaY || 0) * unit;
    if (!dy) return;
    var nz = e3Clamp(cam.zoom * Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0015)), E3_ZOOM[0], E3_ZOOM[1]);
    // At the end of the zoom the wheel is the page's again, so a reader scrolling past the chart is never held up.
    if (nz === cam.zoom) return;
    e.preventDefault();
    touched();
    setCam(cam.yaw, cam.pitch, nz);
  }
  function showHint(text) {
    hint.textContent = text;
    hint.classList.add("e3-show");
    clearTimeout(hintTimer);
    hintTimer = setTimeout(function () { hint.classList.remove("e3-show"); }, 1400);
  }
  function onKey(e) {
    if (e.target === stage && geo.ok && o.layer && o.layer.key(e)) { e.preventDefault(); return; }
    if (e.target !== stage || e.altKey || e.ctrlKey || e.metaKey || !geo.ok) return;
    var k = e.key, R = G.R, C = G.C, r = hover < 0 ? -1 : (hover / C) | 0, j = hover < 0 ? -1 : hover % C;
    var arrow = k === "ArrowLeft" || k === "ArrowRight" || k === "ArrowUp" || k === "ArrowDown";
    if (arrow && e.shiftKey) {
      touched();
      // A press is a step of 15 degrees, or 5 in the tilt; a key held down keeps to the hand's top speed.
      var st = k === "ArrowLeft" ? -Math.PI / 12 : k === "ArrowRight" ? Math.PI / 12 : 0, sp = k === "ArrowUp" ? Math.PI / 36 : k === "ArrowDown" ? -Math.PI / 36 : 0;
      if (e.repeat) pace(st, sp); else setCam(cam.yaw + st, cam.pitch + sp, cam.zoom);
      sayView();
    } else if (arrow || k === "Home" || k === "End" || k === "PageUp" || k === "PageDown") {
      if (r < 0) { r = 0; j = 0; }
      else if (k === "ArrowLeft") j = Math.max(0, j - 1);
      else if (k === "ArrowRight") j = Math.min(C - 1, j + 1);
      else if (k === "ArrowUp") r = Math.max(0, r - 1);
      else if (k === "ArrowDown") r = Math.min(R - 1, r + 1);
      else if (k === "Home") j = 0;
      else if (k === "End") j = C - 1;
      else if (k === "PageUp") r = 0;
      else r = R - 1;
      setHover(r * C + j, "key");
      sayCell();
    } else if (k === "+" || k === "=") { touched(); setCam(cam.yaw, cam.pitch, cam.zoom * 1.2); sayView(); }
    else if (k === "-" || k === "_") { touched(); setCam(cam.yaw, cam.pitch, cam.zoom / 1.2); sayView(); }
    else if (k === "0") { touched(); reset(true); announce(W.sayReset); }
    else if (k === "Escape") { if (hover < 0) return; setHover(-1, ""); }
    else if (k === "Enter" && hover >= 0) { var q = pj(geo.colX[j], G.z[hover] * geo.ky, geo.rowZ[r]); clicked({ x: Math.round(q[0]), y: Math.round(q[1]) }, hover, "key"); }
    else return;
    e.preventDefault();
  }
  on(stage, "pointerdown", onDown);
  on(stage, "pointermove", onMove);
  on(stage, "pointerup", onUp);
  on(stage, "pointercancel", onCancel);
  on(stage, "pointerleave", onLeave);
  on(stage, "dblclick", onDbl);
  // A turn or a pinch holds the page still (an upright drag never becomes a turn, so the page always scrolls past).
  on(stage, "touchmove", function (e) { if (pinch || (tp && tp.mode === "turn") || (o.layer && o.layer.busy())) { if (e.cancelable !== false) e.preventDefault(); } }, { passive: false });
  on(stage, "contextmenu", function (e) { if (now() - touchAt < 1500) e.preventDefault(); });
  on(stage, "wheel", onWheel, { passive: false });
  on(stage, "keydown", onKey);
  on(stage, "blur", function () { if (hoverSrc === "key") setHover(-1, ""); });
  // A touch outside the chart hides a readout a tap showed.
  on(doc, "pointerdown", function (e) { if (hoverSrc === "touch" && root.contains && !root.contains(e.target)) setHover(-1, ""); });

  // ---- toolbar ----
  var TB = {}, SVG = "http://www.w3.org/2000/svg";
  // Small line icons, drawn with paths in a 16-pixel box.
  var ICONS = {
    surface: "M1.5 11.5c2-4 3.5-6 5-6s2 3 3.5 3 2.5-2.5 4.5-5M1.5 14h13",
    bars: "M2.5 14V9h2.5v5M6.75 14V4h2.5v10M11 14V7h2.5v7M1.5 14h13",
    candles: "M4.5 2v2.5M4.5 10v3M3 4.5h3V10H3zM11.5 3v3M11.5 11.5V14M10 6h3v5.5h-3z",
    ribbons: "M1.5 6.5 5 3.5l3 2 5-3.5M2.5 10 6 7l3 2 5-3.5M3.5 13.5l3.5-3 3 2 4.5-3",
    volume: "M1.5 13.5h13M2.5 11V8h2v3M6 11V4h2v7M9.5 11V6h2v5M12.5 11V9h1.5v2",
    reset: "M3 8a5 5 0 1 0 1.5-3.5M3 2.5V5h2.5",
    rotate: "M13.5 8c0 1.9-2.5 3.5-5.5 3.5S2.5 9.9 2.5 8 5 4.5 8 4.5c1.3 0 2.5.3 3.4.8M9.6 3.4l1.9 1.9-1.9 1.9",
    share: "M8 9.8V2.3M5.2 5 8 2.2 10.8 5M5.2 7.3H3.3v6.2h9.4V7.3h-1.9",
    video: "M1.5 4.5h8.5v7H1.5zM10 7.2l4.5-2.4v6.4L10 8.8",
    save: "M8 2.5v7.5M4.8 7l3.2 3.2L11.2 7M3 12.5v1h10v-1",
    table: "M2.5 3h11v10h-11zM2.5 6.3h11M2.5 9.6h11M6.5 3v10"
  };
  function icon(name, parent) {
    if (!doc.createElementNS) return;
    var s = doc.createElementNS(SVG, "svg"), p = doc.createElementNS(SVG, "path");
    s.setAttribute("viewBox", "0 0 16 16");
    s.setAttribute("width", "16"); s.setAttribute("height", "16");
    s.setAttribute("aria-hidden", "true");
    s.setAttribute("focusable", "false");
    s.setAttribute("class", "e3-ico");
    p.setAttribute("d", ICONS[name]);
    s.appendChild(p);
    parent.appendChild(s);
  }
  function btn(parent, name, text, tipText, fn) {
    var b = mk("button", "e3-btn", parent);
    b.type = "button";
    icon(name, b);
    var t = mk("span", "e3-btn-t", b);
    t.textContent = text;
    if (tipText) b.title = tipText;
    // (Not through on(): the button and its listener go together when the buttons are made again.)
    b.addEventListener("click", fn);
    return b;
  }
  var viewsWere = "";
  function viewsNow() { return JSON.stringify([!!o.share, !!o.video, o.toolbar === false, o.viewsLabel || "", o.views || 0]); }
  function buildTools() {
    viewsWere = viewsNow();
    while (tools.firstChild) tools.removeChild(tools.firstChild);
    TB = {};
    attr(tools, "aria-label", W.toolbar);
    tools.hidden = o.toolbar === false;
    if (o.toolbar === false) return;
    // The caller's own choice of pictures (o.views), before everything else.
    TB.views = [];
    if (o.views && o.views.length) {
      var vg = mk("div", "e3-seg e3-seg-v", tools);
      attr(vg, "role", "group");
      if (o.viewsLabel) attr(vg, "aria-label", o.viewsLabel);
      for (var q = 0; q < o.views.length; q++) (function (V) {
        var b = btn(vg, ICONS[V.icon] ? V.icon : "surface", V.text, V.tip || "", function () { if (!V.off && o.view !== V.id) { o.view = V.id; refreshTools(); emit("view", V.id); } });
        b.disabled = !!V.off;
        TB.views.push([b, V]);
      })(o.views[q]);
    }
    var g = TB.seg = mk("div", "e3-seg", tools);
    attr(g, "role", "group");
    attr(g, "aria-label", W.style);
    TB.surface = btn(g, "surface", W.surface, W.surfaceTip, function () { chooseMode("surface"); });
    TB.bars = btn(g, "bars", W.bars, W.barsTip, function () { chooseMode("bars"); });
    TB.reset = btn(tools, "reset", W.reset, W.resetTip, function () { touched(); reset(true); announce(W.sayReset); });
    TB.rotate = btn(tools, "rotate", W.rotate, W.rotateTip, function () {
      // Pressed by the reader, the turning starts even under reduced motion: it is their choice.
      o.autoRotate = !spin;
      setSpin(o.autoRotate);
      emit("options", { autoRotate: o.autoRotate });
    });
    TB.save = btn(tools, "save", W.save, "", savePNG);
    if (o.video) { TB.video = btn(tools, "video", o.video.text, "", function () { if (o.video) o.video.fn(api, TB.video); }); attr(TB.video, "aria-haspopup", "dialog"); }
    TB.table = btn(tools, "table", W.table, "", function () { tblOn = !tblOn; tblBox.hidden = !tblOn; renderTable(); refreshTools(); });
    attr(TB.table, "aria-controls", tblBox.id);
    if (o.share) {
      TB.share = btn(tools, "share", W.share, W.shareTip, function () { if (o.share) o.share(api, TB.share); });
      TB.share.className += " e3-share";
      attr(TB.share, "aria-haspopup", "dialog");
    }
    refreshTools();
  }
  function refreshTools() {
    if (!TB.surface) return;
    var m = mode();
    attr(TB.surface, "aria-pressed", m === "surface" ? "true" : "false");
    attr(TB.bars, "aria-pressed", m === "bars" ? "true" : "false");
    attr(TB.rotate, "aria-pressed", spin ? "true" : "false");
    attr(TB.table, "aria-expanded", tblOn ? "true" : "false");
    var t = TB.table.lastChild;
    if (t) t.textContent = tblOn ? W.tableHide : W.table;
    for (var k = 0; k < TB.views.length; k++) attr(TB.views[k][0], "aria-pressed", TB.views[k][1].id === o.view ? "true" : "false");
    // Candles and ribbons are what they are: no surface or bars to choose; a row of candles is the page's own table.
    TB.seg.hidden = !!G.form;
    TB.table.hidden = G.form === "candles";
    var off = !geo.ok;
    TB.surface.disabled = TB.bars.disabled = TB.reset.disabled = TB.rotate.disabled = TB.save.disabled = off;
    if (TB.share) TB.share.disabled = off;
    if (TB.video) TB.video.disabled = off;
  }
  function chooseMode(m) {
    if (mode() === m) return;
    o.mode = m;
    build();
    refreshTools();
    want(E3_F.base | E3_F.dom);
    announce(e3Fill(W.sayMode, { mode: m === "bars" ? W.bars : W.surface }));
    emit("options", { mode: m });
  }

  // ---- the data table ----
  function renderTable() {
    while (tblBox.firstChild) tblBox.removeChild(tblBox.firstChild);
    if (!tblOn) return;
    var t = mk("table", "e3-tbl", tblBox), cap = mk("caption", "", t), i, j;
    cap.textContent = title() || W.table;
    var head = mk("thead", "", t), tr = mk("tr", "", head), th = mk("th", "", tr);
    th.textContent = rowName();
    attr(th, "scope", "col");
    for (j = 0; j < G.C; j++) { th = mk("th", "e3-num", tr); th.textContent = G.colsLong[j]; attr(th, "scope", "col"); }
    var body = mk("tbody", "", t);
    for (i = 0; i < G.R; i++) {
      tr = mk("tr", "", body);
      th = mk("th", "", tr);
      th.textContent = G.rowsLong[i];
      attr(th, "scope", "row");
      for (j = 0; j < G.C; j++) {
        var v = G.z[i * G.C + j], td = mk("td", "e3-num" + (v > 0 ? " e3-up" : v < 0 ? " e3-down" : ""), tr);
        td.textContent = v === v ? valText(v) : E3_DASH;
      }
    }
  }

  // ---- the words round the drawing: title, description, colour key, empty state ----
  function updateDom() {
    var t = title();
    titleEl.textContent = t;
    titleEl.hidden = !t;
    attr(stage, "aria-label", W.stage);
    keysEl.textContent = W.keys;
    empty.hidden = geo.ok;
    empty.textContent = W.noData;
    stage.classList[geo.ok ? "remove" : "add"]("e3-none");
    if (geo.ok) attr(root, "aria-label", e3Fill(W.figure, { title: t || W.stage, rows: G.R, cols: G.C, rowName: rowName(), colName: colName(), min: valText(G.vmin), max: valText(G.vmax) }));
    else attr(root, "aria-label", e3Fill(W.figureEmpty, { title: t || W.stage }));
    legend.hidden = !geo.ok || !!G.form;
    legT.textContent = W.scale;
    attr(legBox, "title", o.tone === "accent" ? null : W.scaleTip);
    if (G.form === "candles" && tblOn) { tblOn = false; tblBox.hidden = true; }
    if (geo.ok && pal && !G.form) {
      var neg = G.vmin < 0, pos = G.vmax > 0 || allNought(), M = G.M;
      legLo.textContent = neg ? valText(-M) : valText(0);
      legMid.textContent = neg && pos ? valText(0) : "";
      legHi.textContent = pos ? valText(M) : valText(0);
      ramp.style.backgroundImage = "linear-gradient(to right," + rampStops(neg, pos).join(",") + ")";
      keyDom(neg, pos);
    }
    refreshTools();
    if (tblOn) renderTable();
    // Words under the drawing that came or went have changed the room of a drawing that fills its place.
    if (o.height === "fill" && stage.clientHeight && Math.max(160, stage.clientHeight) !== L.H) want(E3_F.layout | E3_F.base);
  }
  // The colour key's colours from left to right: the fall colour at -M, grey at 0, the rise colour at +M (one half only
  // when the figures are all on one side of zero).
  function rampStops(neg, pos, own) {
    var out = [], k, n = own || strong() ? 8 : 4;
    function css(side, t) { return e3Css(own ? own(t) : e3Tone(pal, side, t, strong())); }
    if (neg) for (k = n; k >= 0; k--) out.push(css(0, k / n));
    if (pos) for (k = neg ? 1 : 0; k <= n; k++) out.push(css(1, k / n));
    if (out.length < 2) out.push(out[0] || e3Css(pal.neutral));
    return out;
  }
  // With colours of their own the rows have a scale each in the colour key, the front row first: [{ name, stops }], or null for the one
  // scale. More than E3_KEYS of them say nothing at a glance: then there is no key, and the rows' names stand at the drawing.
  function keyOf(neg, pos) {
    if (!rowsOwn()) return null;
    var out = [], r;
    if (G.R <= E3_KEYS) for (r = G.R - 1; r >= 0; r--) out.push({ name: String(G.rowsLong[r]), stops: rampStops(neg, pos, rowTone(r)) });
    return out;
  }
  // The rows' scales on the page, made again only when they change.
  function keyDom(neg, pos) {
    var K = keyOf(neg, pos), is = K ? JSON.stringify(K) : "", k, line;
    if (K && !K.length) legend.hidden = true;
    ramp.hidden = !!K;
    if (is === keyWas) return;
    keyWas = is;
    if (keyRows) legBox.removeChild(keyRows);
    keyRows = null;
    legend.classList[K ? "add" : "remove"]("e3-legend-rows");
    if (!K || !K.length) return;
    keyRows = mk("span", "e3-keys");
    for (k = 0; k < K.length; k++) {
      line = mk("span", "e3-key", keyRows);
      mk("span", "e3-key-n", line).textContent = K[k].name;
      var bar = mk("span", "e3-ramp", line);
      attr(bar, "aria-hidden", "true");
      bar.style.backgroundImage = "linear-gradient(to right," + K[k].stops.join(",") + ")";
    }
    legBox.insertBefore(keyRows, legNums);
  }
  function safeHref(h) { h = String(h || ""); return /^(https?:\/\/|\/(?!\/))/i.test(h) ? h : ""; }
  // The mark: a link everywhere but on exchanges.com (there only where the page asks: options.credit.href).
  function markPut() { ecmPut(doc, win, credit, o.credit ? safeHref(o.credit.href) : ""); }
  var markGuard = ecmGuard(win, stage, credit, markPut);
  function updateMeta() {
    markPut();
    markGuard.now();
    var s = o.source;
    while (source.firstChild) source.removeChild(source.firstChild);
    source.hidden = !(s && s.text);
    if (s && s.text) {
      var hh = safeHref(s.href);
      if (hh) { var a = mk("a", "", source); a.href = hh; a.textContent = String(s.text); if (s.rel) attr(a, "rel", s.rel); }
      else source.textContent = String(s.text);
    }
  }

  // ---- the picture ----
  // The chart as drawn on its background, with its title above and the colour key and the credit below: a data:
  // address of a PNG.
  function toPNG() {
    flush();
    var cv = toCanvas();
    return cv && cv.toDataURL ? cv.toDataURL("image/png") : "";
  }
  function keyBar(c, stops, x, y, w, h) {
    if (c.createLinearGradient) {
      var gr = c.createLinearGradient(x, 0, x + w, 0);
      for (var k = 0; k < stops.length; k++) gr.addColorStop(k / (stops.length - 1), stops[k]);
      c.fillStyle = gr;
    } else c.fillStyle = stops[stops.length - 1];
    c.fillRect(x, y, w, h);
  }
  // The rows' scales in the picture: one under the other across its width, over the figures of the axis.
  function drawKeys(c, K, y, neg, pos) {
    var nameW = 0, k, T = geo.ticks, lo = neg ? -G.M : 0, hi = pos ? G.M : 0, end = -Infinity;
    c.font = font(11.5, 600);
    var names = K.map(function (q) { var t = clip(q.name, 22); nameW = Math.max(nameW, textW(c, t)); return t; });
    var x = 12 + Math.min(nameW, L.W * 0.4) + 12, w = L.W - 12 - x;
    for (k = 0; k < K.length; k++) {
      c.font = font(11.5, 600); c.fillStyle = pal.ink; c.textAlign = "left"; c.textBaseline = "middle";
      c.fillText(names[k], 12, y + k * 18 + 7);
      keyBar(c, K[k].stops, x, y + k * 18, w, 13);
    }
    c.font = font(10.5, 0); c.fillStyle = pal.muted; c.textBaseline = "top";
    for (k = 0; k < T.ticks.length; k++) {
      var v = T.ticks[k], t = tickText(v), tw = textW(c, t), tx = hi > lo ? x + (v - lo) / (hi - lo) * w : x;
      if (v < lo - 1e-9 || v > hi + 1e-9) continue;
      tx = Math.min(Math.max(tx, x + tw / 2), x + w - tw / 2);
      if (tx - tw / 2 < end + 8) continue;
      c.textAlign = "center"; c.fillText(t, tx, y + K.length * 18 + 1);
      end = tx + tw / 2;
    }
  }
  function toCanvas() {
    if (o.layer) { o.layer.pic(true); dirty |= E3_F.base; }
    flush();
    if (o.layer) { o.layer.pic(false); want(E3_F.base); }
    var d = L.dpr, head = 34, footH = 34, lines = [], name = [], rw = 0, lo = legLo.textContent, mid = legMid.textContent, hi = legHi.textContent;
    var row = L.W < 480 ? 24 : 0; // on a phone the mark has a row of its own: over the drawing it met the numbers of the axes
    var under = typeof o.picture === "function" ? String(o.picture() || "") : o.picture ? String(o.picture) : o.source && o.source.text ? String(o.source.text) : "";
    var cv = doc.createElement("canvas"), neg = G.vmin < 0, pos = G.vmax > 0 || allNought(), K = geo.ok && !G.form ? keyOf(neg, pos) : null, keyH = K && K.length ? K.length * 18 + 22 : 0;
    // The title takes the lines it needs, and the colour key the width of its figures: the middle one goes where there is no room for
    // three. The sources stand beside the key where they fit, else under it, in as many lines as they take.
    if (bctx) {
      bctx.save();
      bctx.setTransform(1, 0, 0, 1, 0, 0);
      bctx.font = font(15, 650);
      name = e3Wrap(bctx, title() || "", L.W - 24);
      head += Math.max(0, name.length - 1) * 19;
      var wide = function (t) { return bctx.measureText(t).width; }, room = L.W - 24, side;
      if (geo.ok && !G.form && !K) {
        bctx.font = font(11, 600);
        room -= wide(W.scale) + 8;
        bctx.font = font(10.5, 0);
        side = Math.max(wide(lo), wide(hi));
        if (mid && wide(mid) + 2 * side + 16 > room) mid = "";
        rw = Math.min(room, Math.max(Math.min(160, L.W * 0.3), mid ? wide(mid) + 2 * side + 16 : wide(lo) + wide(hi) + 8));
        room -= rw + 16;
      }
      bctx.font = font(11, 600);
      if (under && wide(under) > room) lines = e3Wrap(bctx, under, L.W - 24);
      bctx.restore();
    }
    cv.width = cvB.width; cv.height = cvB.height + Math.round((head + row + footH + (lines.length ? lines.length * 15 + 4 : 0) + keyH) * d);
    var c = cv.getContext ? cv.getContext("2d") : null;
    if (!c || !pal) return null;
    c.fillStyle = pal.bg;
    c.fillRect(0, 0, cv.width, cv.height);
    c.setTransform(d, 0, 0, d, 0, 0);
    c.textAlign = "left"; c.textBaseline = "middle";
    c.font = font(15, 650); c.fillStyle = pal.ink;
    for (var k = 0; k < name.length; k++) c.fillText(name[k], 12, 19 + k * 19);
    c.setTransform(1, 0, 0, 1, 0, 0);
    if (c.drawImage) c.drawImage(cvB, 0, Math.round(head * d));
    c.setTransform(d, 0, 0, d, 0, 0);
    var y = head + L.H + row + footH / 2;
    if (!geo.ok) {
      c.font = font(13, 0); c.fillStyle = pal.muted; c.textAlign = "center";
      c.fillText(W.noData, L.W / 2, head + L.H / 2);
      c.textAlign = "left";
    } else if (K) drawKeys(c, K, cv.height / d - keyH, neg, pos);
    else if (!G.form) {
      var rx = L.W - 12 - rw;
      keyBar(c, rampStops(neg, pos), rx, y - 9, rw, 7);
      c.font = font(10.5, 0); c.fillStyle = pal.muted; c.textBaseline = "top";
      c.textAlign = "left"; c.fillText(lo, rx, y + 1);
      c.textAlign = "center"; c.fillText(mid, rx + rw / 2, y + 1);
      c.textAlign = "right"; c.fillText(hi, rx + rw, y + 1);
      c.textAlign = "right"; c.textBaseline = "middle"; c.font = font(11, 600);
      c.fillText(W.scale, rx - 8, y - 5);
    }
    // The mark, over the drawing's corner as on the page, and the source at the foot.
    c.font = font(11, 600);
    ecmDraw(win, c, 12, head + L.H - 22 + row, 16, pal.ink, pal.muted, "");
    c.fillStyle = pal.muted; c.textAlign = "left"; c.textBaseline = "middle"; c.font = font(11, 600);
    var rtl = false;
    try { rtl = win.getComputedStyle(root).direction === "rtl"; } catch (e) { /* left to right */ }
    if ("direction" in c) c.direction = rtl ? "rtl" : "ltr"; // or an Arabic sentence's full stop stands at its wrong end
    if (under && !lines.length) c.fillText(under, 12, y);
    if (rtl) c.textAlign = "right";
    for (k = 0; k < lines.length; k++) c.fillText(lines[k], rtl ? L.W - 12 : 12, head + L.H + row + footH + 6 + k * 15);
    return cv;
  }
  function fileName() {
    var slug = String(title() || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
    return (W.saveName || "chart-3d") + (slug ? "-" + slug : "") + "-" + new Date().toISOString().slice(0, 10) + ".png";
  }
  function savePNG() {
    var url = toPNG();
    if (!url) return;
    var a = mk("a", "", root);
    a.href = url;
    a.download = fileName();
    a.hidden = true;
    a.click();
    root.removeChild(a);
  }

  // ---- themes ----
  var mqDark = null;
  try { mqDark = win.matchMedia ? win.matchMedia("(prefers-color-scheme: dark)") : null; } catch (e) { mqDark = null; }
  function applyTheme() {
    var t = o.theme, dark = t === "dark" || (t === "auto" && !!(mqDark && mqDark.matches));
    root.classList.remove("e3-dark", "e3-light");
    if (t === "dark" || t === "light" || t === "auto") root.classList.add(dark ? "e3-dark" : "e3-light");
    readPalette();
    want(E3_F.base | E3_F.over | E3_F.dom);
  }
  // A colour the canvas understands, as [r, g, b, a]; null when it does not.
  function canvasColor(v) {
    if (!bctx) return e3Rgb(v);
    var probe = "#010203";
    bctx.fillStyle = probe;
    bctx.fillStyle = v;
    var r = String(bctx.fillStyle);
    if (r.toLowerCase() === probe && v.toLowerCase() !== probe) return null;
    return e3Rgb(r) || e3Rgb(v);
  }
  // The colours: chart3d.css's --e3-* properties as the page has them, else the light or dark fallbacks.
  function readPalette() {
    var cs = null;
    try { cs = win.getComputedStyle ? win.getComputedStyle(root) : null; } catch (e) { cs = null; }
    function raw(name) { return cs && cs.getPropertyValue ? String(cs.getPropertyValue(name) || "").trim() : ""; }
    function get(name, fb) { var v = raw(name), c = v ? canvasColor(v) : null; return c || e3Rgb(fb); }
    var forced = root.classList.contains("e3-dark") ? E3_DARK : root.classList.contains("e3-light") ? E3_LIGHT : null;
    var bgC = get("--e3-bg", (forced || E3_LIGHT).bg), dark = e3Lum(bgC) < 0.2, fb = forced || (dark ? E3_DARK : E3_LIGHT);
    var P = {
      dark: dark, font: raw("--e3-font") || fb.font, bgC: bgC, inkC: get("--e3-ink", fb.ink), mutedC: get("--e3-muted", fb.muted), lineC: get("--e3-line", fb.line),
      riseC: get("--e3-rise", fb.rise), fallC: get("--e3-fall", fb.fall), accentC: get("--e3-accent", fb.accent)
    };
    P.buyC = P.riseC; P.sellC = P.fallC;
    if (o.tone === "accent") P.riseC = P.accentC;
    P.bg = e3Rgba(P.bgC, 1); P.ink = e3Rgba(P.inkC, 1); P.muted = e3Rgba(P.mutedC, 1); P.accent = e3Rgba(P.accentC, 1);
    P.neutral = e3Mix(P.bgC, P.mutedC, dark ? 0.42 : 0.3);
    P.lineS = e3Rgba(P.mutedC, dark ? 0.5 : 0.45);
    P.grid = e3Rgba(P.lineC, dark ? 0.95 : 1);
    P.wall = e3Rgba(P.inkC, dark ? 0.035 : 0.025);
    P.floor = e3Rgba(P.inkC, dark ? 0.04 : 0.03);
    P.plane = e3Rgba(e3Mix(P.bgC, P.lineC, 0.5), dark ? 0.34 : 0.3);
    P.planeGrid = e3Rgba(P.mutedC, dark ? 0.22 : 0.2);
    P.edge = dark ? "rgba(0,0,0,0.32)" : "rgba(10,20,40,0.14)";
    P.halo = e3Rgba(P.bgC, 0.85);
    P.accentSoft = e3Rgba(P.accentC, 0.22);
    P.accentLine = e3Rgba(P.accentC, 0.85);
    pal = P;
    lut = e3Lut(P, strong());
    rowLut = [];
    forgetWidths();
  }
  function themeWatch() {
    if (win.MutationObserver && doc.documentElement) {
      var mo = new win.MutationObserver(function () { readPalette(); want(E3_F.base | E3_F.over | E3_F.dom); });
      mo.observe(doc.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-palette", "data-moves", "class"] });
      obs.push(mo);
    }
    if (mqDark) {
      var f = function () { if (o.theme === "auto" || o.theme === "site") applyTheme(); };
      if (mqDark.addEventListener) mqDark.addEventListener("change", f); else if (mqDark.addListener) mqDark.addListener(f);
      obs.push({ disconnect: function () { if (mqDark.removeEventListener) mqDark.removeEventListener("change", f); else if (mqDark.removeListener) mqDark.removeListener(f); } });
    }
    if (win.ResizeObserver) {
      var ro = new win.ResizeObserver(function () { want(E3_F.layout | E3_F.base); });
      ro.observe(root);
      if (o.within) ro.observe(el);
      obs.push(ro);
    } else on(win, "resize", function () { want(E3_F.layout | E3_F.base); });
    // Auto-rotate pauses while the chart is off the screen or the tab is hidden.
    if (win.IntersectionObserver) {
      var io = new win.IntersectionObserver(function (list) {
        var vis = list.length ? list[list.length - 1].isIntersecting : true;
        if (vis !== shown) { shown = vis; spinLast = now(); if (shown) want(E3_F.base); }
      });
      io.observe(root);
      obs.push(io);
    }
    on(doc, "visibilitychange", function () { spinLast = now(); if (!doc.hidden) want(E3_F.base); });
  }

  // ======================================================================================================================

  var api = {
    setGrid: function (g) {
      G = e3Grid(g); given = g;
      hover = -1; lastEmit = -2; hoverSrc = "";
      forgetWidths(); // of the grid before's words
      build();
      want(E3_F.layout | E3_F.base | E3_F.dom);
      return api;
    },
    setOptions: function (part) {
      part = part || {};
      var prevMode = mode();
      o = e3Copy(o, part);
      if ("labels" in part) W = e3Words(o.labels);
      if ("theme" in part) applyTheme(); else readPalette();
      if (mode() !== prevMode || "mesh" in part || "tone" in part && !G.vmin && !G.vmax) build();
      if ("autoRotate" in part) setSpin(!!o.autoRotate && !reduced());
      // The buttons are made again only when they say or offer something else: a page may set options with every new price,
      // and a button under a finger or with the keyboard's focus has to stay.
      if ("labels" in part || viewsNow() !== viewsWere) buildTools(); else refreshTools();
      updateMeta();
      want(E3_F.layout | E3_F.base | E3_F.dom);
      return api;
    },
    on: function (name, fn) {
      (ev[name] = ev[name] || []).push(fn);
      return function () { var l = ev[name] || [], k = l.indexOf(fn); if (k >= 0) l.splice(k, 1); };
    },
    getView: function () { return { yaw: cam.yaw, pitch: cam.pitch, zoom: cam.zoom }; },
    setView: function (v) { v = v || {}; stopAnim(); setCam(v.yaw, v.pitch, v.zoom); return api; },
    toPNG: toPNG, canvas: toCanvas,
    // For the Share window (echShare3 in src/chart-share.js).
    // of(): its options and its grid as they were given, for a second chart like it (src/chart-video.js).
    _parts: { of: function () { return [o, given]; }, root: root, stage: stage, tip: tip, uid: uid, mk: mk, attr: attr, announce: announce, title: title, file: fileName, W: function () { return W; },
      // For the layer (options.layer): a canvas to measure with, the drawing painted again, its overlay, and the bodies and the layer on a canvas of its own.
      pen: bctx, again: function () { want(E3_F.base); }, over: function () { want(E3_F.over); }, paint: paintOn },
    resize: function () { want(E3_F.layout | E3_F.base); return api; },
    flush: function () { flush(); return api; },
    // For tests and pages that place things over the chart.
    _state: function () { return { G: G, geo: geo, cam: cam, CAM: CAM, L: L, pal: pal, hover: hover, hitN: hitN, spin: spin, labels: lab }; },
    destroy: function () {
      markGuard.stop();
      if (dead) return;
      dead = true;
      if (rafId) unraf(rafId);
      clearTimeout(hintTimer);
      for (var k = 0; k < obs.length; k++) try { obs[k].disconnect(); } catch (e) { /* gone */ }
      for (k = 0; k < docListeners.length; k++) docListeners[k][0].removeEventListener(docListeners[k][1], docListeners[k][2], docListeners[k][3]);
      if (root.parentNode) root.parentNode.removeChild(root);
      ev = {};
    }
  };

  // ---- start ----
  cam.yaw = home().yaw; cam.pitch = home().pitch;
  applyTheme();
  buildTools();
  updateMeta();
  themeWatch();
  spin = !!o.autoRotate && !reduced();
  spinLast = now();
  refreshTools();
  want(E3_F.layout | E3_F.base | E3_F.dom);
  return api;
}

export { e3Create, e3Labels, e3Words, e3Seasonality, e3Terrain, e3Grid, e3Camera, e3Project, e3Unproject, e3Order, e3ClipY, e3Thin, e3Box, e3Hit, e3Inside, e3NiceTicks, e3NiceStep, e3FmtPct, e3MonthNames, e3Rgb, e3Contrast, e3Lut, e3Tone, e3Shade, e3Between };
