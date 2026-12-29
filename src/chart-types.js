// Professional chart types, undo and redo, and the keyboard command palette for the exchanges.com price chart
// (src/chart-engine.js), added in round 4 (Dec 2026). Plain ES5 like the engine (var, function; no arrow functions,
// classes or template strings); drawn on the chart's canvas, never with innerHTML.
//
// How it joins the engine: this file calls the engine's ecTypesPlugin() once when it is loaded, handing it ECT_PLUGIN.
// The engine then (a) lets setup() add the new types to EC_TYPES (so options.type, the kept layouts and the embeds take
// them) and their words to EC_WORDS, and (b) gives every chart its own helper from make(ctx), which the one-line hooks
// marked "TY" in the engine call (section 17 of the engine lists them). scripts/build.mjs puts this file after the
// engine in public/chart.js; the tests import both.
//
// The new chart types:
//   volcandle  Volume candles: candles whose body is as wide as the bar's volume is large (the largest in view fills
//              the bar's room); without volume, plain candles.
//   hilo       High-low: a bar from each bar's low to its high, coloured by whether it closed above its open.
//   columns    Columns from the foot of the pane up to each close, coloured by the change from the previous close.
//   renko      Renko: bricks of one size (the box). A brick up when a close reaches a box above the last brick's top, a
//              brick down when it reaches a box under its bottom, so a turn takes two boxes. Box: ATR(14) of the bars
//              (rounded to two significant digits) or a fixed amount. Closes only.
//   linebreak  Line break (three-line break by default): a new line in the trend's direction whenever a close goes past
//              the last line's end; a line the other way only when a close breaks the extreme of the last n lines.
//   kagi       Kagi: one line that turns only when the price reverses by the reversal amount (ATR, a percentage of the
//              price, or fixed). Thick (yang, the rise colour) once it rises above the last shoulder, thin (yin, the fall
//              colour) once it falls below the last waist; the thickness changes at that level.
//   pnf        Point and figure: columns of X (rising) and O (falling) boxes; a new column when the price turns by the
//              reversal boxes (3). From the closes, or from the highs and lows.
//   range      Range bars: bars that each cover the same price range from their low to their high, whatever the time.
//              Each bar's path is walked open, low and high (in the order that fits the candle), close.
// The last five are price only: they do not keep time to scale, so the chart draws the bricks, lines or columns they
// make (one per bar index) in place of the bars. Each takes the time of the bar it began in (bricks made in one bar a
// millisecond apart, so the times stay in order), its volume the volume of the bars it covers, and the chart's
// indicators, data table, legend, crosshair, markers, drawings and periods all work on them as on bars. Their settings
// are options.typeSettings ({ renko: { mode: "atr" | "fixed", n, box }, linebreak: { lines }, kagi: { mode: "atr" |
// "pct" | "fixed", n, pct, box }, pnf: { mode, n, box, rev, src: "close" | "hl" }, range: { mode, n, box } }), set in
// the small settings box beside each in the Type menu, and kept with the reader's layout. A size that would make more
// than ECT_MAX bricks is doubled until it does not (the settings box says so).
//
// Undo and redo: Ctrl+Z (Cmd+Z), Ctrl+Shift+Z or Ctrl+Y, and the toolbar's two arrows. Every change the reader makes
// to the drawings, the indicators, the chart type and its settings, or the scale is a step: the chart reports it with
// its "options" or "drawings" event, and the helper keeps a snapshot of all five (the drawings as getDrawings() gives
// them) after each, so it works whatever made the change, the drawing plugin's tools included. Changes the page makes
// (setDrawings, setOptions) start the history again.
//
// The command palette: Ctrl+K (Cmd+K), or "/" while the chart has the focus, or the toolbar's magnifier. A box to type
// in over a list of every chart action (chart types and their settings, indicators to add or remove, periods, scales,
// zoom, full screen, picture, data table, replay, compare, alerts, drawing tools, undo, redo, the shortcut list). The
// list is an ARIA listbox: the arrow keys move, Enter does it, Escape closes. "?" opens the list of keyboard shortcuts.

import { ecTypesPlugin } from "./chart-engine.js";

// ---- the types ------------------------------------------------------------------------------------------------------

var ECT_NEW = ["volcandle", "hilo", "columns", "renko", "linebreak", "kagi", "pnf", "range"];
// Drawn from bars (the candle family: they need opens, highs and lows), and price only (made from the bars, not time).
var ECT_OHLC = { candles: 1, hollow: 1, bars: 1, heikin: 1, volcandle: 1, hilo: 1 };
var ECT_BRICK = { renko: 1, linebreak: 1, kagi: 1, pnf: 1, range: 1 };
// The Type menu's groups (a type the engine gains later that is in none goes in the first).
var ECT_GROUPS = [
  ["tyGBars", ["candles", "hollow", "bars", "heikin", "volcandle", "hilo"]],
  ["tyGLines", ["line", "area", "baseline", "step", "columns"]],
  ["tyGPrice", ["renko", "linebreak", "kagi", "pnf", "range"]]
];
// Each price-only type's settings and their defaults (TradingView's), and the ways its size can be set.
var ECT_DEF = {
  renko: { mode: "atr", n: 14, box: 0 },
  linebreak: { lines: 3 },
  kagi: { mode: "atr", n: 14, pct: 4, box: 0 },
  pnf: { mode: "atr", n: 14, box: 0, rev: 3, src: "close" },
  range: { mode: "atr", n: 14, box: 0 }
};
var ECT_MODES = { renko: ["atr", "fixed"], kagi: ["atr", "pct", "fixed"], pnf: ["atr", "fixed"], range: ["atr", "fixed"] };
// The most bricks (lines, columns, bars) a price-only type makes, and the most point and figure boxes.
var ECT_MAX = 20000, ECT_MAX_BOXES = 400000;
// The steps of undo kept.
var ECT_UNDO_MAX = 100;
// The most rows the command palette lists at once.
var ECT_ROWS = 150;
var ectHas = Object.prototype.hasOwnProperty;
var ECT_H = null; // the engine's helpers, from setup()

// The words of this file, as the engine's EC_WORDS holds them: [key, English, note for translators].
var ECT_WORDS = [
  // chart types added in round 4 (Dec 2026)
  ["volcandle", "Volume candles", "chart type: candlesticks whose width shows how much was traded in the bar"],
  ["hilo", "High-low", "chart type: a bar from each bar's lowest price to its highest"],
  ["columns", "Columns", "chart type: a column up to each closing price"],
  ["renko", "Renko", "chart type: bricks of one price size, drawn only when the price moves that much, whatever the time (a proper name, usually not translated)"],
  ["linebreak", "Line break", "chart type: three-line break, lines that turn only when the price breaks the last three lines"],
  ["kagi", "Kagi", "chart type: one line that turns only when the price reverses by a set amount (a proper name, usually not translated)"],
  ["pnf", "Point & figure", "chart type: columns of X's for rises and O's for falls, each box one price step"],
  ["range", "Range bars", "chart type: bars that each cover the same price range, whatever the time"],
  ["tyGBars", "Bars and candles", "heading in the menu of chart types"],
  ["tyGLines", "Lines and areas", "heading in the menu of chart types"],
  ["tyGPrice", "Price only (time not to scale)", "heading in the menu of chart types, over Renko, Kagi and the other types that draw a new brick or line only when the price moves, whatever the time"],
  ["tySettings", "{kind} settings", "button beside a chart type in the menu, and the title of its settings; {kind}: the chart type, as 'Renko'"],
  ["tyBox", "Box size", "a chart type's setting (Renko, point & figure): the price size of each brick or box"],
  ["tyRange", "Range", "the range bars' setting: the price range each bar covers"],
  ["tyRev", "Reversal", "Kagi's setting: how far the price must turn before the line turns"],
  ["tyRevBoxes", "Reversal boxes", "point & figure's setting: by how many boxes the price must turn before a new column starts"],
  ["tyLines", "Lines", "line break's setting: how many lines a turn must break (3 in a three-line break)"],
  ["tyAtr", "ATR", "a choice for a box size: worked out from the average true range (keep the abbreviation short)"],
  ["tyFixed", "Fixed", "a choice for a box size: a price amount the reader types"],
  ["tyPct", "Percent", "a choice for Kagi's reversal: a percentage of the price; also the name of its box"],
  ["tyAtrLen", "ATR length", "setting: the number of bars of the average true range a box size is worked out from"],
  ["tyAmount", "Price step", "setting of Renko, Kagi, point & figure and range bars: the price size of a box, a range or a reversal, in the price's own units"],
  ["tySource", "Prices", "point & figure's setting: which prices make the columns"],
  ["tyClose", "Closes", "a choice for point & figure's prices: the closing prices"],
  ["tyHL", "Highs and lows", "a choice for point & figure's prices: the highs and the lows"],
  ["tyNow", "Now: {value}", "under a chart type's settings: the box size, range or reversal in use, worked out from the prices; {value}: a price amount, as '250' or '4%'"],
  ["tyRaised", "Raised to {value} so that the chart stays readable.", "note under a chart type's settings when the size asked for would make too many bricks; {value}: a price amount"],
  ["tyDone", "Done", "button that closes a chart type's settings"],
  ["tyLgBox", "box {box}", "in the chart's legend after 'Renko': the box size; {box}: a price amount"],
  ["tyLgLines", "{n} lines", "in the chart's legend after 'Line break'; {n}: a number"],
  ["tyLgRev", "reversal {rev}", "in the chart's legend after 'Kagi'; {rev}: a price amount, or a percentage as '4%'"],
  ["tyLgPnf", "{box} × {rev}", "in the chart's legend after 'Point & figure': the box size times the reversal boxes, as '250 × 3'"],
  ["tyLgRange", "range {box}", "in the chart's legend after 'Range bars'; {box}: a price amount"],
  // undo, redo, the command palette and the shortcut list
  ["undo", "Undo", "button and action: take back the last change to the chart (drawings, indicators, type, scale)"],
  ["redo", "Redo", "button and action: make again the change just taken back"],
  ["undoTip", "Undo ({key}+Z)", "tooltip of the Undo button; {key}: Ctrl, or the command key sign on a Mac"],
  ["redoTip", "Redo ({key}+Shift+Z)", "tooltip of the Redo button; {key}: Ctrl, or the command key sign on a Mac"],
  ["undone", "Undone.", "said to screen readers and shown briefly over the chart after an undo"],
  ["redone", "Redone.", "said to screen readers and shown briefly over the chart after a redo"],
  ["undoNone", "Nothing to undo.", "said when Undo is pressed with nothing to take back"],
  ["redoNone", "Nothing to redo.", "said when Redo is pressed with nothing to make again"],
  ["cmd", "Find a chart action", "toolbar button and title of the box where the reader types to find any chart action (a chart type, an indicator, full screen ...)"],
  ["cmdTip", "Find a chart action ({key}+K)", "tooltip of the button that opens the box of chart actions; {key}: Ctrl, or the command key sign on a Mac"],
  ["cmdPh", "Type an action, an indicator or a chart type", "placeholder in the box where the reader types to find a chart action"],
  ["cmdNone", "No action matches.", "shown in the list of chart actions when nothing matches what was typed"],
  ["cmdCount", "{count} actions", "said to screen readers as the reader types in the box of chart actions; {count}: a number"],
  ["cmdAdd", "Add {name}", "an action in the list of chart actions; {name}: an indicator, as 'Bollinger Bands'"],
  ["cmdRemove", "Remove {name}", "an action in the list of chart actions; {name}: an indicator that is on the chart"],
  ["cmdScale", "Scale", "a group in the list of chart actions: the price scale"],
  ["cmdView", "View", "a group in the list of chart actions: zoom, full screen, picture, table"],
  ["cmdTools", "Tools", "a group in the list of chart actions: replay, compare, alerts"],
  ["cmdEdit", "Edit", "a group in the list of chart actions: undo and redo"],
  ["cmdHelp", "Help", "a group in the list of chart actions: the list of keyboard shortcuts"],
  ["cmdZoomIn", "Zoom in", "an action in the list of chart actions"],
  ["cmdZoomOut", "Zoom out", "an action in the list of chart actions"],
  ["cmdReset", "Reset the view", "an action in the list of chart actions: back to the first zoom and scale"],
  ["keysTitle", "Keyboard shortcuts", "title of the list of the chart's keyboard shortcuts, and the action that opens it"],
  ["keysClose", "Close", "button that closes the list of keyboard shortcuts"],
  ["keysMore", "{key}+K or the slash key finds any chart action, the question mark lists the keyboard shortcuts, {key}+Z undoes and {key}+Shift+Z redoes.", "help read by screen readers when the chart has focus, after the help on the arrow keys; {key}: Ctrl, or the command key on a Mac"],
  ["kMove", "Move the crosshair one bar (with Shift, ten)", "a row of the keyboard shortcut list"],
  ["kEnds", "First or last bar", "a row of the keyboard shortcut list"],
  ["kZoom", "Zoom in or out", "a row of the keyboard shortcut list"],
  ["kPage", "Scroll by one screen", "a row of the keyboard shortcut list"],
  ["kEsc", "Hide the crosshair, cancel a drawing", "a row of the keyboard shortcut list"],
  ["kDel", "Remove the selected drawing", "a row of the keyboard shortcut list"],
  ["kKeys", "Show this list", "a row of the keyboard shortcut list: the question mark key shows it"],
  ["kbShift", "Shift", "the name of the Shift key, as printed on keyboards"],
  ["kbHome", "Home", "the name of the Home key, as printed on keyboards"],
  ["kbEnd", "End", "the name of the End key, as printed on keyboards"],
  ["kbPgUp", "Page Up", "the name of the Page Up key, as printed on keyboards"],
  ["kbPgDn", "Page Down", "the name of the Page Down key, as printed on keyboards"],
  ["kbEsc", "Esc", "the name of the Escape key, as printed on keyboards"],
  ["kbDel", "Del", "the name of the Delete key, as printed on keyboards (Del, Entf, Suppr…)"],
  ["kbCtrl", "Ctrl", "the name of the Control key, as printed on keyboards"]
];

// Small line icons in a 16-pixel box, one for each chart type in the menu, and the toolbar's.
var ECT_ICONS = {
  candles: "M5 1.8v2.4M5 11.6v2.6M3.4 4.2h3.2v7.4H3.4zM11 3v2.4M11 10.4v2.2M9.4 5.4h3.2v5H9.4z",
  hollow: "M5 1.8v2.4M5 11.6v2.6M3.4 4.2h3.2v7.4H3.4zM11 3v2.4M11 10.4v2.2M9.4 5.4h3.2v5H9.4zM10.2 7.9h1.6",
  bars: "M5 2v12M3 4.5h2M5 11h2M11 3.5v9M9 10h2M11 6h2",
  heikin: "M5 2.5v2M5 12v1.5M3.4 4.5h3.2V12H3.4zM11 2v2M11 10v2M9.4 4h3.2v6H9.4z",
  volcandle: "M4 2.5v2.5M4 11v2.5M2.8 5h2.4v6H2.8zM11 1.8v2.4M11 11.4v2.6M8 4.2h6v7.2H8z",
  hilo: "M3.5 3h2.4v8H3.5zM10 5.5h2.4v8.5H10z",
  line: "M2 11.5 5.5 7.5l3 2.5L14 3.5",
  area: "M2 11.5 5.5 7.5l3 2.5L14 3.5M2 11.5V14h12V3.5",
  baseline: "M1.8 8.5h12.4M2 12l3-6 3 4 3-7 3 5",
  step: "M2 12.5h3v-4h4v2h3v-6h2",
  columns: "M3 14V9.5M6.5 14V6M10 14V8M13.5 14V3",
  renko: "M2 10.5h3v3H2zM5 7.5h3v3H5zM8 4.5h3v3H8zM11 7.5h3v3h-3z",
  linebreak: "M2 9h2.6v4.6H2zM4.6 5.2h2.6V9H4.6zM7.2 2.4h2.6v2.8H7.2zM9.8 5.2h3.6v7H9.8z",
  kagi: "M2 13.5V7.5h4V3h4.5v8.5H14V6",
  pnf: "M2.4 3.2l3 3M5.4 3.2l-3 3M2.4 8.6l3 3M5.4 8.6l-3 3M9.3 5.6a1.75 1.75 0 1 0 3.5 0a1.75 1.75 0 1 0-3.5 0M9.3 10.6a1.75 1.75 0 1 0 3.5 0a1.75 1.75 0 1 0-3.5 0",
  range: "M3 9v5M2 10h1M3 13h1M7 6v5M6 7h1M7 10h1M11 2.5v5M10 3.5h1M11 6.5h1M14 5.5v5M13 6.5h1M14 9.5h1",
  undo: "M5.5 3.5 2.5 6.5l3 3M3 6.5h6.8a3.7 3.7 0 0 1 0 7.4H8",
  redo: "M10.5 3.5l3 3-3 3M13 6.5H6.2a3.7 3.7 0 0 0 0 7.4H8",
  search: "M7 2.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 1 0 0-9M10.4 10.4l3.3 3.3",
  gear: "M8 5.6a2.4 2.4 0 1 0 0 4.8a2.4 2.4 0 1 0 0-4.8M8 1.6v1.8M8 12.6v1.8M1.6 8h1.8M12.6 8h1.8M3.5 3.5l1.3 1.3M11.2 11.2l1.3 1.3M3.5 12.5l1.3-1.3M11.2 4.8l1.3-1.3"
};

// ---- settings -------------------------------------------------------------------------------------------------------

// A price-only type's settings as handed in or kept, checked: unknown modes and numbers out of range take the defaults;
// a fixed size needs its amount (else ATR). null for a type that has none.
function ectClean(type, s) {
  var d = ECT_DEF[type], out = {}, v;
  if (!d) return null;
  if (!s || typeof s !== "object") s = {};
  if (d.mode) out.mode = ECT_MODES[type].indexOf(s.mode) >= 0 ? s.mode : d.mode;
  if (ectHas.call(d, "n")) { v = +s.n; out.n = isFinite(v) && v >= 1 ? Math.min(500, Math.round(v)) : d.n; }
  if (ectHas.call(d, "pct")) { v = +s.pct; out.pct = isFinite(v) && v > 0 ? Math.min(50, Math.max(0.01, v)) : d.pct; }
  if (ectHas.call(d, "box")) { v = +s.box; out.box = isFinite(v) && v > 0 && v < 1e15 ? v : 0; }
  if (ectHas.call(d, "rev")) { v = +s.rev; out.rev = isFinite(v) && v >= 1 ? Math.min(10, Math.round(v)) : d.rev; }
  if (ectHas.call(d, "lines")) { v = +s.lines; out.lines = isFinite(v) && v >= 1 ? Math.min(10, Math.round(v)) : d.lines; }
  if (ectHas.call(d, "src")) out.src = s.src === "hl" ? "hl" : "close";
  if (out.mode === "fixed" && !(out.box > 0)) out.mode = "atr";
  return out;
}
// Every type's settings (options.typeSettings, a kept layout's "ts"), checked; null when none is left.
function ectAll(x) {
  if (!x || typeof x !== "object") return null;
  var out = {}, any = false;
  for (var t in ECT_DEF) if (ectHas.call(ECT_DEF, t) && ectHas.call(x, t)) { out[t] = ectClean(t, x[t]); any = true; }
  return any ? out : null;
}

// ---- the maths ------------------------------------------------------------------------------------------------------
// Each works on the engine's bars (ecBars: { n, t, o, h, l, c, v, hasOHLC, hasVol, step, dp }, NaN where a bar has no
// prices) and returns a builder { t (the source bar each began in), o, h, l, c, v } of plain lists, or null when it
// would make more than ECT_MAX. ectSeries turns a builder into bars the chart draws.

function ectBuilder() { return { s: [], o: [], h: [], l: [], c: [], v: [] }; }
function ectPush(B, s, o, h, l, c, v) { B.s.push(s); B.o.push(o); B.h.push(h); B.l.push(l); B.c.push(c); B.v.push(v); }
// k boxes as a price, without the float dust of k * box (0.30000000000000004).
function ectQ(k, box) { return +(k * box).toPrecision(12); }

// Wilder's average true range at the last bar: the first value is the plain average of the first n true ranges, then
// each is (previous * (n - 1) + true range) / n. Without highs and lows the true range is the move from close to close
// (the first bar, with none before it, is skipped). A short series gives the average of what there is; NaN for none.
// R6-engine: Z, here and in the five builders below, lets a live price cost the same however long the history is. Each
// of them goes through the bars once with a handful of figures in hand, and what it has made before a bar never changes
// afterwards. So the figures in hand before the last bar are kept in Z (ectKeep: with a builder, how many bricks there
// were), and a call with the same Z for the same bars with another last bar, or with bars added, starts from there
// (ectBack) and does only the bars from that one on: the same answer as from the first bar, by the same steps.
function ectKeep(Z, B, i, a, b, c, d, e, f, g) { Z.on = true; Z.B = B; Z.i = i; Z.len = B ? B.c.length : 0; Z.a = a; Z.b = b; Z.c = c; Z.d = d; Z.e = e; Z.f = f; Z.g = g; }
// Too many bricks: nothing, and Z says at which bar the builder gave up.
function ectFail(Z, i) { if (Z) Z.fail = i; return null; }
function ectBack(Z) { var B = Z.B, n = Z.len; B.s.length = n; B.o.length = n; B.h.length = n; B.l.length = n; B.c.length = n; B.v.length = n; return B; }
function ectATR(D, n, Z) {
  var pc = NaN, cnt = 0, sum = 0, atr = NaN, i0 = 0;
  n = Math.max(1, Math.round(n) || 14);
  if (Z && Z.on) { pc = Z.a; cnt = Z.b; sum = Z.c; atr = Z.d; i0 = Z.i; }
  for (var i = i0; i < D.n; i++) {
    if (Z && i === D.n - 1) ectKeep(Z, null, i, pc, cnt, sum, atr);
    var c = D.c[i];
    if (c !== c) continue;
    var h = D.hasOHLC ? D.h[i] : c, l = D.hasOHLC ? D.l[i] : c;
    if (pc !== pc && !D.hasOHLC) { pc = c; continue; }
    var tr = pc === pc ? Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc)) : h - l;
    pc = c;
    cnt++;
    if (cnt < n) sum += tr;
    else if (cnt === n) { sum += tr; atr = sum / n; }
    else atr = (atr * (n - 1) + tr) / n;
  }
  if (atr !== atr && cnt) atr = sum / cnt;
  return atr;
}
// Two significant digits (2,345.6 to 2,300; 0.00734 to 0.0073), so the bricks sit on round prices.
function ectNice(x) { return x > 0 && isFinite(x) ? +x.toPrecision(2) : NaN; }
function ectLastClose(D) { for (var i = D.n - 1; i >= 0; i--) if (D.c[i] === D.c[i]) return D.c[i]; return NaN; }
// The size a type's settings ask for: the fixed amount, or ATR(n) at the last bar, rounded; 1% of the last price when
// neither can be had.
function ectSize(D, s, Z) {
  if (s.mode === "fixed" && s.box > 0) return s.box;
  var a = ectNice(ectATR(D, s.n || 14, Z));
  if (a > 0) return a;
  var lc = Math.abs(ectLastClose(D));
  return lc > 0 ? ectNice(lc * 0.01) : 1;
}

// Renko from the closes. The grid starts at the first close rounded down to a box. With the last brick from lo to hi
// (both the first close's level at the start), a close at or above hi + box makes bricks up from hi, one per box; else a
// close at or below lo - box makes bricks down from lo. The volume of the bars since the last brick is shared among
// the bricks a bar makes.
function ectRenko(D, box, Z) {
  var B = ectBuilder(), kLo = NaN, kHi = NaN, pend = 0, eps = 1e-9, i0 = 0;
  if (!(box > 0)) return null;
  if (Z && Z.on) { B = ectBack(Z); kLo = Z.a; kHi = Z.b; pend = Z.c; i0 = Z.i; }
  for (var i = i0; i < D.n; i++) {
    if (Z && i === D.n - 1) ectKeep(Z, B, i, kLo, kHi, pend);
    var c = D.c[i], v = D.v[i];
    if (v === v) pend += v;
    if (c !== c) continue;
    var q = c / box;
    if (kLo !== kLo) { kLo = kHi = Math.floor(q + eps); continue; }
    var made = 0;
    while (q >= kHi + 1 - eps) {
      ectPush(B, i, ectQ(kHi, box), ectQ(kHi + 1, box), ectQ(kHi, box), ectQ(kHi + 1, box), 0);
      kLo = kHi; kHi++; made++;
      if (B.c.length > ECT_MAX) return ectFail(Z, i);
    }
    if (!made) while (q <= kLo - 1 + eps) {
      ectPush(B, i, ectQ(kLo, box), ectQ(kLo, box), ectQ(kLo - 1, box), ectQ(kLo - 1, box), 0);
      kHi = kLo; kLo--; made++;
      if (B.c.length > ECT_MAX) return ectFail(Z, i);
    }
    if (made) { for (var j = B.v.length - made; j < B.v.length; j++) B.v[j] = pend / made; pend = 0; }
  }
  return B;
}
// Line break of n lines, from the closes. The first line runs from the first close to the first close that differs.
// Then a close past the last line's end in its direction makes a line from that end to the close; a close the other
// way makes a line only when it breaks the lowest low (after a rise) or highest high (after a fall) of the last n
// lines, and that line starts where the last line started.
function ectLineBreak(D, n, Z) {
  var B = ectBuilder(), first = NaN, pend = 0, i0 = 0;
  n = Math.max(1, Math.round(n) || 3);
  if (Z && Z.on) { B = ectBack(Z); first = Z.a; pend = Z.b; i0 = Z.i; }
  for (var i = i0; i < D.n; i++) {
    if (Z && i === D.n - 1) ectKeep(Z, B, i, first, pend);
    var c = D.c[i], v = D.v[i], m = B.c.length, from = NaN;
    if (v === v) pend += v;
    if (c !== c) continue;
    if (first !== first) { first = c; continue; }
    if (!m) { if (c !== first) from = first; }
    else {
      var lo = B.o[m - 1], lc = B.c[m - 1], up = lc > lo;
      if (up ? c > lc : c < lc) from = lc;
      else {
        var ext = up ? Infinity : -Infinity;
        for (var j = Math.max(0, m - n); j < m; j++) ext = up ? Math.min(ext, B.l[j]) : Math.max(ext, B.h[j]);
        if (up ? c < ext : c > ext) from = lo;
      }
    }
    if (from !== from) continue;
    ectPush(B, i, from, Math.max(from, c), Math.min(from, c), c, pend);
    pend = 0;
    if (B.c.length > ECT_MAX) return ectFail(Z, i);
  }
  return B;
}
// Kagi from the closes. The line runs from start to end in its direction; a close past the end moves the end, a close
// that turns from it by the reversal amount (rev, or pct percent of the end's price) ends the line there and starts the
// next from that end. The first line starts at the first close and takes the direction of the first move as large as
// the reversal. The last line is the one still forming. Each line's volume: the bars from the one it began in.
// Also returns yang0 (1 where the line starts thick) and sw (the price where its thickness changes, NaN for none):
// the first line is thick when it rises; a rise above the last shoulder (the top of the last line up) makes it thick,
// a fall below the last waist (the bottom of the last line down) thin.
function ectKagi(D, rev, pct, Z) {
  var B = ectBuilder(), start = NaN, end = NaN, dir = 0, s0 = 0, acc = 0, i0 = 0;
  if (!(rev > 0) && !(pct > 0)) return null;
  function finish() { ectPush(B, s0, start, Math.max(start, end), Math.min(start, end), end, acc); acc = 0; }
  if (Z && Z.on) { B = ectBack(Z); start = Z.a; end = Z.b; dir = Z.c; s0 = Z.d; acc = Z.e; i0 = Z.i; }
  for (var i = i0; i < D.n; i++) {
    if (Z && i === D.n - 1) ectKeep(Z, B, i, start, end, dir, s0, acc);
    var c = D.c[i], v = D.v[i];
    if (c === c) {
      if (start !== start) { start = end = c; s0 = i; }
      else {
        var r = pct > 0 ? Math.abs(end) * pct / 100 : rev;
        if (dir === 0) { if (c - start >= r) { dir = 1; end = c; } else if (start - c >= r) { dir = -1; end = c; } }
        else if (dir > 0) { if (c > end) end = c; else if (end - c >= r) { finish(); start = end; end = c; dir = -1; s0 = i; } }
        else if (c < end) end = c;
        else if (c - end >= r) { finish(); start = end; end = c; dir = 1; s0 = i; }
        if (B.c.length > ECT_MAX) return ectFail(Z, i);
      }
    }
    if (v === v) acc += v;
  }
  if (dir !== 0) finish();
  var n = B.c.length, yang0 = new Uint8Array(n), sw = new Float64Array(n);
  if (n) {
    var yang = B.c[0] > B.o[0], shoulder = yang ? NaN : B.o[0], waist = yang ? B.o[0] : NaN;
    for (var j = 0; j < n; j++) {
      var upj = B.c[j] > B.o[j];
      yang0[j] = yang ? 1 : 0;
      sw[j] = NaN;
      if (upj && !yang && shoulder === shoulder && B.c[j] > shoulder) { sw[j] = shoulder; yang = true; }
      else if (!upj && yang && waist === waist && B.c[j] < waist) { sw[j] = waist; yang = false; }
      if (upj) shoulder = B.c[j]; else waist = B.c[j];
    }
  }
  B.yang0 = yang0;
  B.sw = sw;
  return B;
}
// Point and figure, in box levels (price / box, whole numbers): the first close's nearest level is the anchor; the
// first column starts when a price gets a box from it (an X column from the anchor up, or an O column down). An X
// column from lo to hi grows when a high (or close) reaches hi + 1; else a low (or close) at or under hi - rev starts an
// O column from hi - 1 down to it. An O column grows when a low reaches lo - 1; else a high at or over lo + rev starts
// an X column from lo + 1 up to it. A column keeps o (the level it started at), c (where it ends), h and l as prices.
function ectPnF(D, box, rev, hl, Z) {
  var B = ectBuilder(), anchor = NaN, dir = 0, lo = 0, hi = 0, s0 = 0, acc = 0, boxes = 0, eps = 1e-9, useHL = hl && D.hasOHLC, i0 = 0;
  rev = Math.max(1, Math.round(rev) || 3);
  if (!(box > 0)) return null;
  if (Z && Z.on) { B = ectBack(Z); anchor = Z.a; dir = Z.b; lo = Z.c; hi = Z.d; s0 = Z.e; acc = Z.f; boxes = Z.g; i0 = Z.i; }
  function finish() {
    if (dir > 0) ectPush(B, s0, ectQ(lo, box), ectQ(hi, box), ectQ(lo, box), ectQ(hi, box), acc);
    else ectPush(B, s0, ectQ(hi, box), ectQ(hi, box), ectQ(lo, box), ectQ(lo, box), acc);
    boxes += hi - lo + 1;
    acc = 0;
  }
  for (var i = i0; i < D.n; i++) {
    if (Z && i === D.n - 1) ectKeep(Z, B, i, anchor, dir, lo, hi, s0, acc, boxes);
    var c = D.c[i], v = D.v[i];
    if (c === c) {
      var up = Math.floor((useHL ? D.h[i] : c) / box + eps), dn = Math.ceil((useHL ? D.l[i] : c) / box - eps);
      if (anchor !== anchor) { anchor = Math.round(c / box); s0 = i; }
      else if (dir === 0) {
        if (up >= anchor + 1) { dir = 1; lo = anchor; hi = up; s0 = i; }
        else if (dn <= anchor - 1) { dir = -1; hi = anchor; lo = dn; s0 = i; }
      } else if (dir > 0) {
        if (up >= hi + 1) hi = up;
        else if (dn <= hi - rev) { finish(); dir = -1; hi = hi - 1; lo = dn; s0 = i; }
      } else if (dn <= lo - 1) lo = dn;
      else if (up >= lo + rev) { finish(); dir = 1; lo = lo + 1; hi = up; s0 = i; }
      if (B.c.length > ECT_MAX || boxes + hi - lo > ECT_MAX_BOXES) return ectFail(Z, i);
    }
    if (v === v) acc += v;
  }
  if (dir !== 0) finish();
  return B;
}
// Range bars: each bar's prices are walked in order (close only: from close to close; with opens, highs and lows: the
// open, then the low and high, low first when the bar closed up, then the close). While a price lies beyond the
// forming bar's low + range (or under its high - range), the bar closes at that edge and the next opens there. The last
// bar is the one still forming. A source bar's volume is shared among the range bars it touched.
function ectRangeBars(D, r, Z) {
  var B = ectBuilder(), O = NaN, H = NaN, L = NaN, C = NaN, s0 = 0, acc = 0, eps = r * 1e-9, i0 = 0;
  if (!(r > 0)) return null;
  if (Z && Z.on) { B = ectBack(Z); O = Z.a; H = Z.b; L = Z.c; C = Z.d; s0 = Z.e; acc = Z.f; i0 = Z.i; }
  function walk(p, i) {
    if (p !== p) return true;
    for (;;) {
      if (p > L + r + eps) { H = L + r; C = H; ectPush(B, s0, O, H, L, C, acc); acc = 0; O = H = L = C; s0 = i; }
      else if (p < H - r - eps) { L = H - r; C = L; ectPush(B, s0, O, H, L, C, acc); acc = 0; O = H = L = C; s0 = i; }
      else { if (p > H) H = p; if (p < L) L = p; C = p; return true; }
      if (B.c.length > ECT_MAX) return false;
    }
  }
  for (var i = i0; i < D.n; i++) {
    if (Z && i === D.n - 1) ectKeep(Z, B, i, O, H, L, C, s0, acc);
    var c = D.c[i], v = D.v[i], before = B.c.length;
    if (c === c) {
      var o = D.hasOHLC ? D.o[i] : c;
      if (O !== O) { O = H = L = C = o; s0 = i; }
      var path = D.hasOHLC ? (c >= o ? [o, D.l[i], D.h[i], c] : [o, D.h[i], D.l[i], c]) : [c];
      for (var k = 0; k < path.length; k++) if (!walk(path[k], i)) return ectFail(Z, i);
    }
    if (v === v) {
      var made = B.c.length - before, share = v / (made + 1);
      for (var j = before; j < B.c.length; j++) B.v[j] += share;
      acc += share;
    }
  }
  if (O === O) ectPush(B, s0, O, H, L, C, acc);
  return B;
}
// A builder as bars for the chart: each takes the time of the source bar it began in, a millisecond after the brick
// before it when they share one (so the times stay in order); the step and the price decimals are the source's, so
// dates are written as for its bars.
function ectSeries(B, D) {
  var n = B.c.length, S = { n: n, t: new Float64Array(n), o: new Float64Array(n), h: new Float64Array(n), l: new Float64Array(n), c: new Float64Array(n), v: new Float64Array(n), hasOHLC: true, hasVol: D.hasVol, step: D.step, dp: D.dp, src: new Int32Array(n) };
  var last = -Infinity;
  for (var i = 0; i < n; i++) {
    var t = Math.max(D.t[B.s[i]], last + 1);
    S.t[i] = last = t;
    S.o[i] = B.o[i]; S.h[i] = B.h[i]; S.l[i] = B.l[i]; S.c[i] = B.c[i];
    S.v[i] = D.hasVol ? B.v[i] : NaN;
    S.src[i] = B.s[i];
  }
  return S;
}
// The bars a price-only type draws for the source bars D with settings s (checked here), and what it used in S.ty:
// { type, s, box (the size: box, range or reversal amount), pct (Kagi's percentage, when that is the mode), raised
// (true when the size asked for made too many and was doubled), yang0 and sw (Kagi) }. When the prices never moved a
// box, one flat brick at the last close stands in, so the chart is never empty while the market has prices.
function ectDerive(D, type, s, K) {
  s = ectClean(type, s);
  if (!s) return D;
  var B = null, size = NaN, pct = 0, raised = false, tries = 0, from = -1, t0 = 0;
  // R6-engine: K ({} the first time) is kept by the caller from one live price to the next for the same bars, type and
  // settings: what the builder and the ATR had in hand before the last bar (ectKeep), the size they were made with, and
  // the answer, which is handed back as the same object when the last bars made nothing new.
  if (K) {
    if (!(K.n > 0 && D.n >= K.n && K.z)) { K.z = {}; K.za = {}; K.tries = 0; K.out = null; K.size = NaN; K.pct = 0; K.fail = -1; }
    // A size that was doubled because the one asked for made too many bricks stands only while the smaller sizes still
    // make too many: certain where they gave up at a bar before the one that may have changed.
    if (K.tries > 0 && !(K.z.on && K.fail < K.z.i)) { K.z = {}; K.tries = 0; K.out = null; K.fail = -1; }
    K.n = D.n;
    from = K.out ? K.cmp : -1;
  }
  if (type === "linebreak") { B = ectLineBreak(D, s.lines, K ? K.z : null); if (!B) B = ectBuilder(); } // R6-engine: lines without end (more than the chart draws) left nothing to read: one flat line stands in
  else {
    if (type === "kagi" && s.mode === "pct") pct = s.pct; else size = ectSize(D, s, K ? K.za : null);
    if (K) {
      // Another size (the ATR moved on to another round figure): from the first bar again.
      if (!(K.size === size || (K.size !== K.size && size !== size)) || K.pct !== pct) { K.z = {}; K.tries = 0; K.out = null; from = -1; K.fail = -1; }
      K.size = size; K.pct = pct;
      t0 = K.tries;
    }
    for (; tries < 24 && !B; tries++) {
      if (tries) { if (pct) pct *= 2; else size *= 2; raised = true; }
      if (tries < t0) continue;
      var Z = K ? (tries === t0 ? K.z : (K.z = {})) : null;
      if (K && tries !== t0) { K.out = null; from = -1; }
      if (type === "renko") B = ectRenko(D, size, Z);
      else if (type === "kagi") B = ectKagi(D, pct ? 0 : size, pct, Z);
      else if (type === "pnf") B = ectPnF(D, size, s.rev, s.src === "hl", Z);
      else if (type === "range") B = ectRangeBars(D, size, Z);
      if (K && !B) K.fail = Math.max(K.fail, Z.fail >= 0 ? Z.fail : D.n);
    }
    if (K) { K.tries = B ? tries - 1 : 0; if (!B) { K.z = {}; K.out = null; from = -1; K.fail = -1; } }
    if (!B) B = ectBuilder();
  }
  if (!B.c.length && D.n) {
    var lc = ectLastClose(D), li = D.n - 1;
    while (li > 0 && D.c[li] !== D.c[li]) li--;
    if (lc === lc) ectPush(B, li, lc, lc, lc, lc, NaN);
  }
  // The same bricks as last time (those made before the bar kept then cannot have changed): the same answer.
  if (K && K.out && from >= 0 && ectSameEnd(K.out, B, D, from, size, pct, raised)) { K.cmp = Math.min(K.out.n, K.z.on ? K.z.len : 0); return K.out; }
  var S = ectSeries(B, D);
  S.ty = { type: type, s: s, box: size, pct: pct, raised: raised, yang0: B.yang0 || null, sw: B.sw || null };
  if (K) { K.out = S; K.cmp = K.z.on ? K.z.len : 0; }
  return S;
}
// Whether the builder B, for bars D, is the series S made before: as many bricks, the ones from index `from` on the same.
function ectSameEnd(S, B, D, from, size, pct, raised) {
  var n = B.c.length, T = S.ty, i, e = function (a, b) { return a === b || (a !== a && b !== b); };
  if (S.n !== n || S.step !== D.step || S.dp !== D.dp || S.hasVol !== D.hasVol || !e(T.box, size) || T.pct !== pct || T.raised !== raised) return false;
  for (i = Math.max(0, Math.min(from, n - 1)); i < n; i++) {
    if (S.src[i] !== B.s[i] || !e(S.o[i], B.o[i]) || !e(S.h[i], B.h[i]) || !e(S.l[i], B.l[i]) || !e(S.c[i], B.c[i]) || !e(S.v[i], D.hasVol ? B.v[i] : NaN)) return false;
  }
  return true;
}
function ectFold(s) {
  s = String(s == null ? "" : s).toLowerCase();
  if (s.normalize) s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return s;
}
function ectSubseq(w, s) { var j = 0; for (var i = 0; i < s.length && j < w.length; i++) if (s.charAt(i) === w.charAt(j)) j++; return j === w.length; }
// The commands that match the words typed, best first: every word must be found in the command's name, its group or
// its other names (kw, separated by "|"), at the start of a word (best), inside one, or (in the name only, for words of
// three letters or more) as letters in order ("hka" finds Heikin Ashi). A word that is one of the other names whole
// ("rsi") counts most after a name that starts with what was typed; a command that cannot be done now goes after those
// that can. Nothing typed: every command in its order.
function ectSearch(list, q) {
  var words = ectFold(q).trim().split(/\s+/), res = [], k, j;
  if (words.length === 1 && !words[0]) return list.slice();
  var whole = words.join(" ");
  for (k = 0; k < list.length; k++) {
    var cmd = list[k], lab = ectFold(cmd.label), kw = ectFold(cmd.kw || ""), hay = lab + " \u0001 " + ectFold(cmd.group) + " " + kw.replace(/\|/g, " "), score = 0, ok = true;
    var alias = "|" + kw.replace(/\s*\|\s*/g, "|") + "|";
    for (j = 0; j < words.length; j++) {
      var w = words[j], at = hay.indexOf(w), best = -1;
      while (at >= 0) {
        var st = at === 0 || /[\s(\-:/&]/.test(hay.charAt(at - 1)), sc = (at < lab.length ? 3 : 1) + (st ? 3 : 0);
        if (sc > best) best = sc;
        at = hay.indexOf(w, at + 1);
      }
      if (best < 0) { if (w.length >= 3 && ectSubseq(w, lab)) best = 1; else { ok = false; break; } }
      if (alias.indexOf("|" + w + "|") >= 0) best += 8;
      score += best;
    }
    if (!ok) continue;
    if (lab === whole) score += 12;
    else if (lab.indexOf(whole) === 0) score += 6;
    if (cmd.off) score -= 20;
    res.push({ c: cmd, s: score, k: k });
  }
  res.sort(function (a, b) { return b.s - a.s || a.k - b.k; });
  var out = [];
  for (k = 0; k < res.length; k++) out.push(res[k].c);
  return out;
}

// ---- each chart's helper --------------------------------------------------------------------------------------------
// ctx (from the engine's section 17) hands it the chart's state and actions; see the hooks there.

function ectMake(ctx) {
  var H = ECT_H, doc = ctx.doc, win = ctx.win, uid = ctx.uid;
  var cache = { src: null, key: "", out: null }, lastKey = "";
  var U = { past: [], future: [], cur: null, curK: "", busy: false, merge: false };
  var pal0 = null, pick = null, keyHelp = null, mergeBuf = null;
  function W() { return ctx.W(); }
  function o() { return ctx.o(); }
  function fill(tpl, vals) { return H.fill(tpl, vals); }
  function mac() { return /Mac|iPhone|iPad/.test((win.navigator && win.navigator.platform) || ""); }
  function modKey() { return mac() ? "\u2318" : W().kbCtrl; }

  // ---- the series ----
  function wantKey() {
    var t = o().type;
    if (!ECT_BRICK[t]) return "";
    var ts = o().typeSettings;
    return t + ":" + JSON.stringify(ectClean(t, ts && typeof ts === "object" ? ts[t] : null));
  }
  // The bars the chart draws for the source bars D (called by load()).
  // R6-engine: live: D is the bars of the last call with another last bar, or with bars added (a live price): only those
  // are gone through (ectDerive's K), and when they make no new brick the answer is the very object given before.
  function bars(D, live) {
    var k = wantKey();
    lastKey = k;
    if (!k) return D;
    if (cache.src === D && cache.key === k) return cache.out;
    var t = o().type, ts = o().typeSettings, K = live && cache.key === k && cache.K ? cache.K : {};
    var out = ectDerive(D, t, ts && typeof ts === "object" ? ts[t] : null, K);
    cache = { src: D, key: k, out: out, K: K };
    return out;
  }
  // Whether the bars drawn must be made again for the type and settings asked for now.
  function need() { return wantKey() !== lastKey; }

  // ---- painting (in the engine's base layer; true when the type was drawn here) ----
  function rgba(c, a) { return H.rgba(c, a); }
  function draw(p) {
    var t = ctx.type();
    if (t === "renko" || t === "linebreak") return drawBricks(p);
    if (t === "kagi") return drawKagi(p);
    if (t === "pnf") return drawPnF(p);
    if (t === "volcandle") return drawVolCandles(p);
    if (t === "hilo") return drawHiLo(p);
    if (t === "columns") return drawColumns(p);
    return false;
  }
  // A filled box with a crisp outline, in device pixels.
  function box(c, x, y, w, h, lw) {
    c.fillRect(x, y, w, lw);
    c.fillRect(x, y + h - lw, w, lw);
    c.fillRect(x, y, lw, h);
    c.fillRect(x + w - lw, y, lw, h);
  }
  // Renko bricks and line break lines: boxes from open to close that fill their place but for a small gap, the body a
  // little lighter than the outline. Far out (under three device pixels a brick) the engine's candles draw them.
  function drawBricks(p) {
    var S = ctx.base(), c = S.c, D = ctx.D(), L = S.L, pal = S.pal, spd = L.sp * L.dpr, F = p.F, lw = S.w, i, pass;
    if (spd < 3 || !pal) return false;
    var gap = Math.max(1, Math.round(spd * 0.12)), w = Math.max(lw * 2 + 1, Math.round(spd) - gap);
    for (pass = 0; pass < 2; pass++) {
      var col = pass ? pal.fallC : pal.riseC;
      for (var step = 0; step < 2; step++) {
        c.fillStyle = step ? rgba(col, 1) : rgba(col, pal.dark ? 0.62 : 0.72);
        for (i = L.i0; i <= L.i1; i++) {
          var ov = D.o[i], cv = D.c[i];
          if (cv !== cv || (cv >= ov) === !!pass) continue;
          var y1 = Math.round(ctx.yd(p, F.f(Math.max(ov, cv)))), y2 = Math.round(ctx.yd(p, F.f(Math.min(ov, cv))));
          if (!(y1 === y1 && y2 === y2)) continue;
          if (y2 - y1 < lw * 2) y2 = y1 + lw * 2;
          var x = Math.round((i - S.view.from) * spd - w / 2);
          if (step) box(c, x, y1, w, y2 - y1, lw); else c.fillRect(x, y1, w, y2 - y1);
        }
      }
    }
    return true;
  }
  // Kagi: each line a vertical stroke at its bar from start to end, joined to the one before by a horizontal stroke at
  // its start; thick in the rise colour while yang, thin in the fall colour while yin, changing at the level sw.
  function drawKagi(p) {
    var S = ctx.base(), c = S.c, D = ctx.D(), L = S.L, pal = S.pal, d = L.dpr, spd = L.sp * d, F = p.F, ty = D.ty;
    if (!pal || !ty || !ty.yang0) return false;
    var thick = Math.max(2, Math.round(2.5 * d)), thin = Math.max(1, Math.round(1.15 * d));
    var a = Math.max(0, L.i0 - 1), b = Math.min(D.n - 1, L.i1 + 1), seg = [[], []], i;
    function X(i) { return Math.round((i - S.view.from) * spd); }
    function yv(v) { return ctx.yd(p, F.f(v)); }
    for (i = a; i <= b; i++) {
      var y0 = yv(D.o[i]), y1 = yv(D.c[i]), x = X(i), yg = ty.yang0[i] ? 0 : 1;
      if (!(y0 === y0 && y1 === y1)) continue;
      if (i > 0) seg[yg].push(X(i - 1), y0, x, y0);
      var sv = ty.sw[i], ys = sv === sv ? yv(sv) : NaN;
      if (ys === ys) { seg[yg].push(x, y0, x, ys); seg[1 - yg].push(x, ys, x, y1); }
      else seg[yg].push(x, y0, x, y1);
    }
    c.save();
    c.lineCap = "square";
    c.lineJoin = "miter";
    for (var k = 0; k < 2; k++) {
      var P = seg[k], w = k ? thin : thick, off = w % 2 ? 0.5 : 0;
      if (!P.length) continue;
      c.beginPath();
      for (var j = 0; j < P.length; j += 4) { c.moveTo(P[j] + off, Math.round(P[j + 1]) + off); c.lineTo(P[j + 2] + off, Math.round(P[j + 3]) + off); }
      c.strokeStyle = k ? pal.fall : pal.rise;
      c.lineWidth = w;
      c.stroke();
    }
    c.restore();
    return true;
  }
  // Point and figure: each column's boxes, an X (rise colour) or an O (fall colour) centred on each level. Where a box
  // is under five device pixels, the column is a light bar over its boxes instead.
  function drawPnF(p) {
    var S = ctx.base(), c = S.c, D = ctx.D(), L = S.L, pal = S.pal, d = L.dpr, spd = L.sp * d, F = p.F, ty = D.ty, i;
    if (!pal || !ty || !(ty.box > 0)) return false;
    var bx = ty.box, cw = Math.max(1, spd * 0.82), lw = Math.max(1, Math.round(1.4 * d));
    c.save();
    c.lineCap = "round";
    c.lineWidth = lw;
    for (var pass = 0; pass < 2; pass++) {
      var col = pass ? pal.fallC : pal.riseC, path = false;
      c.beginPath();
      for (i = L.i0; i <= L.i1; i++) {
        var up = D.c[i] > D.o[i] || (D.c[i] === D.o[i] && (i === 0 || D.c[i] >= D.c[i - 1]));
        if (up === !!pass || D.c[i] !== D.c[i]) continue;
        var lo = D.l[i], hi = D.h[i], nb = Math.round((hi - lo) / bx) + 1, xc = (i - S.view.from) * spd;
        var yT = ctx.yd(p, F.f(hi + bx / 2)), yB = ctx.yd(p, F.f(lo - bx / 2));
        if (!(yT === yT && yB === yB)) continue;
        var cell = Math.min(cw, (yB - yT) / nb);
        if (!(cell >= 5 * Math.min(d, 1.5))) { // (also where prices too far apart for a number leave no size for a cell)
          var bw = Math.max(1, Math.round(cw * 0.7));
          c.fillStyle = rgba(col, pal.dark ? 0.75 : 0.65);
          c.fillRect(Math.round(xc - bw / 2), Math.round(yT), bw, Math.max(1, Math.round(yB - yT)));
          continue;
        }
        for (var k = 0; k < nb; k++) {
          var lvl = lo + k * bx, ya = ctx.yd(p, F.f(lvl + bx / 2)), yb = ctx.yd(p, F.f(lvl - bx / 2));
          if (!(ya === ya && yb === yb)) continue;
          var ym = (ya + yb) / 2, r = Math.max(1.5, Math.min(cw, yb - ya) * 0.38);
          if (pass) { c.moveTo(xc + r, ym); c.arc(xc, ym, r, 0, Math.PI * 2); }
          else { c.moveTo(xc - r, ym - r); c.lineTo(xc + r, ym + r); c.moveTo(xc + r, ym - r); c.lineTo(xc - r, ym + r); }
          path = true;
        }
      }
      if (path) { c.strokeStyle = rgba(col, 1); c.stroke(); }
    }
    c.restore();
    return true;
  }
  // Volume candles: a candle's body as wide as its volume against the largest in view (at least a little wider than
  // its wick). Far out, or without volume, the engine's own candles.
  function drawVolCandles(p) {
    var S = ctx.base(), c = S.c, D = ctx.D(), L = S.L, pal = S.pal, spd = L.sp * L.dpr, F = p.F, g = S.g, i, pass;
    if (spd < 2 || !D.hasVol || !pal) return false;
    var vmax = 0;
    for (i = L.i0; i <= L.i1; i++) if (D.v[i] > vmax) vmax = D.v[i];
    if (!(vmax > 0)) return false;
    var full = Math.max(g.wick, Math.floor(spd * 0.94) - 1), wh = g.wick >> 1;
    for (pass = 0; pass < 2; pass++) {
      c.fillStyle = pass ? pal.fall : pal.rise;
      for (i = L.i0; i <= L.i1; i++) {
        var cv = D.c[i], ov = D.o[i];
        if (cv !== cv || (cv >= ov) === !!pass) continue;
        var xc = Math.round((i - S.view.from) * spd), y1 = Math.round(ctx.yd(p, F.f(D.h[i]))), y2 = Math.round(ctx.yd(p, F.f(D.l[i])));
        var yo = Math.round(ctx.yd(p, F.f(ov))), yc = Math.round(ctx.yd(p, F.f(cv))), bt = Math.min(yo, yc), bb = Math.max(yo, yc);
        if (!(y1 === y1 && y2 === y2 && bt === bt && bb === bb)) continue;
        var v = D.v[i], bw = v === v ? Math.round(g.wick + 2 + (full - g.wick - 2) * Math.min(1, v / vmax)) : g.wick + 2;
        if ((bw - g.wick) % 2) bw--;
        if (bw < g.wick) bw = g.wick;
        if (bb - bt < g.wick) { bt = Math.round((bt + bb) / 2) - wh; bb = bt + g.wick; }
        c.fillRect(xc - wh, y1, g.wick, Math.max(g.wick, y2 - y1));
        c.fillRect(xc - (bw >> 1), bt, bw, bb - bt);
      }
    }
    return true;
  }
  // High-low: a bar from low to high, the candle body's width, in the rise colour when it closed at or over its open.
  function drawHiLo(p) {
    var S = ctx.base(), c = S.c, D = ctx.D(), L = S.L, pal = S.pal, spd = L.sp * L.dpr, F = p.F, g = S.g, i, pass;
    if (spd < 2 || !pal) return false;
    var half = g.body >> 1;
    for (pass = 0; pass < 2; pass++) {
      c.fillStyle = rgba(pass ? pal.fallC : pal.riseC, 0.9);
      for (i = L.i0; i <= L.i1; i++) {
        var cv = D.c[i];
        if (cv !== cv || (cv >= D.o[i]) === !!pass) continue;
        var xc = Math.round((i - S.view.from) * spd), y1 = Math.round(ctx.yd(p, F.f(D.h[i]))), y2 = Math.round(ctx.yd(p, F.f(D.l[i])));
        if (!(y1 === y1 && y2 === y2)) continue;
        c.fillRect(xc - half, y1, Math.max(g.wick, g.body), Math.max(g.wick, y2 - y1));
      }
    }
    return true;
  }
  // Columns: from the foot of the pane up to each close, coloured by the change from the close before (the first by its
  // open). Far out, one column per pixel column: its highest close, coloured by its last close against its first.
  function drawColumns(p) {
    var S = ctx.base(), c = S.c, D = ctx.D(), L = S.L, pal = S.pal, d = L.dpr, spd = L.sp * d, F = p.F, g = S.g, i, pass;
    if (!pal) return false;
    var foot = Math.round((p.top + p.h) * d), al = pal.dark ? 0.72 : 0.62;
    if (spd < 2) {
      var M = mergeBuf = H.merge(D.c, D.c, D.c, D.c, L.i0, L.i1, S.view.from, spd, mergeBuf);
      for (pass = 0; pass < 2; pass++) {
        c.fillStyle = rgba(pass ? pal.fallC : pal.riseC, al);
        for (var k = 0; k < M.n; k++) {
          if ((M.c[k] >= M.o[k]) === !!pass) continue;
          var yh = Math.floor(ctx.yd(p, F.f(M.h[k])));
          if (yh === yh) c.fillRect(M.x[k], yh, S.w, Math.max(0, foot - yh));
        }
      }
      return true;
    }
    var bw = Math.max(1, Math.min(Math.round(spd) - 1, g.body + 2)), half = bw >> 1;
    for (pass = 0; pass < 2; pass++) {
      var col = pass ? pal.fallC : pal.riseC;
      c.fillStyle = rgba(col, al);
      for (i = L.i0; i <= L.i1; i++) {
        var cv = D.c[i], pv = i > 0 && D.c[i - 1] === D.c[i - 1] ? D.c[i - 1] : D.o[i];
        if (cv !== cv || (cv >= pv) === !!pass) continue;
        var y = Math.round(ctx.yd(p, F.f(cv)));
        if (y !== y) continue;
        var xc = Math.round((i - S.view.from) * spd);
        c.fillRect(xc - half, y, bw, Math.max(0, foot - y));
      }
      // The top of each column in the full colour, so its close reads exactly.
      c.fillStyle = rgba(col, 1);
      for (i = L.i0; i <= L.i1; i++) {
        var cv2 = D.c[i], pv2 = i > 0 && D.c[i - 1] === D.c[i - 1] ? D.c[i - 1] : D.o[i];
        if (cv2 !== cv2 || (cv2 >= pv2) === !!pass) continue;
        var y2 = Math.round(ctx.yd(p, F.f(cv2)));
        if (y2 === y2) c.fillRect(Math.round((i - S.view.from) * spd) - half, y2, bw, Math.max(1, Math.round(1.5 * d)));
      }
    }
    return true;
  }

  // ---- the legend: the type and its size after the date, for the price-only types ----
  function sizeText(D) {
    var ty = D && D.ty, w = W();
    if (!ty) return "";
    if (ty.type === "linebreak") return fill(w.tyLgLines, { n: H.fmtNum(ty.s.lines, 0, o().locale) });
    if (ty.type === "kagi" && ty.pct) return fill(w.tyLgRev, { rev: H.fmtNum(ty.pct, H.decimalsOf(ty.pct) > 2 ? 2 : H.decimalsOf(ty.pct), o().locale) + "%" });
    var b = ctx.priceText(ty.box);
    if (ty.type === "kagi") return fill(w.tyLgRev, { rev: b });
    if (ty.type === "pnf") return fill(w.tyLgPnf, { box: b, rev: H.fmtNum(ty.s.rev, 0, o().locale) });
    if (ty.type === "range") return fill(w.tyLgRange, { box: b });
    return fill(w.tyLgBox, { box: b });
  }
  function legend(row) {
    var D = ctx.D();
    if (!D.ty || !ECT_BRICK[ctx.type()]) return;
    var s = ctx.mk("span", "ec-lg-ty", row);
    s.textContent = W()[D.ty.type] + " \u00b7 " + sizeText(D);
  }

  // ---- icons ----
  function icon(name, parent, cls) {
    if (!doc.createElementNS || !ECT_ICONS[name]) return null;
    var NS = "http://www.w3.org/2000/svg", s = doc.createElementNS(NS, "svg"), p = doc.createElementNS(NS, "path");
    s.setAttribute("viewBox", "0 0 16 16");
    s.setAttribute("width", "16"); s.setAttribute("height", "16");
    s.setAttribute("aria-hidden", "true");
    s.setAttribute("focusable", "false");
    s.setAttribute("class", cls || "ec-ico");
    p.setAttribute("d", ECT_ICONS[name]);
    p.setAttribute("fill", "none");
    p.setAttribute("stroke", "currentColor");
    p.setAttribute("stroke-width", "1.5");
    p.setAttribute("stroke-linecap", "round");
    p.setAttribute("stroke-linejoin", "round");
    s.appendChild(p);
    parent.appendChild(s);
    return s;
  }

  // ---- the Type menu: the types in three groups, each with its icon; the price-only ones with a settings button ----
  function typeOk(t) { return !ECT_OHLC[t] || ctx.src().hasOHLC || !!ctx.src().oc; } // R5-data: oc, a longer interval's bars made from closes
  function grouped() {
    var seen = {}, out = [], k, j;
    for (k = 0; k < ECT_GROUPS.length; k++) { out.push([ECT_GROUPS[k][0], []]); for (j = 0; j < ECT_GROUPS[k][1].length; j++) if (H.types.indexOf(ECT_GROUPS[k][1][j]) >= 0) { out[k][1].push(ECT_GROUPS[k][1][j]); seen[ECT_GROUPS[k][1][j]] = 1; } }
    for (k = 0; k < H.types.length; k++) if (!seen[H.types[k]]) out[0][1].push(H.types[k]);
    return out;
  }
  function menu() {
    var w = W(), box = ctx.mk("div", "ec-ty-menu"), cur = ctx.type(), G = grouped();
    ctx.attr(box, "role", "menu");
    ctx.attr(box, "aria-label", w.typeTip);
    // R6-faults: a group of which this chart can draw none goes to the foot, under the reason; the types that work come first.
    function dead(l) { for (var z = 0; z < l.length; z++) if (typeOk(l[z])) return false; return true; }
    var last = [], first = [];
    for (var y = 0; y < G.length; y++) (ctx.src().n && dead(G[y][1]) ? last : first).push(G[y]);
    G = first.concat(last);
    for (var g = 0; g < G.length; g++) {
      if (!G[g][1].length) continue;
      var grp = ctx.mk("div", "ec-mg", box), hd = ctx.mk("div", "ec-mh", grp);
      hd.id = uid + "-tyg" + g;
      hd.textContent = w[G[g][0]];
      ctx.attr(grp, "role", "group");
      ctx.attr(grp, "aria-labelledby", hd.id);
      if (g >= first.length) { var why = ctx.mk("p", "ec-ty-why", grp); why.id = uid + "-tyw" + g; why.textContent = w.rfNoOhlc; ctx.attr(grp, "aria-describedby", why.id); }
      for (var j = 0; j < G[g][1].length; j++) (function (t) {
        var row = ctx.mk("div", "ec-ty-row", grp);
        ctx.attr(row, "role", "none");
        var b = ctx.menuItem(row, "", t === cur, function () { ctx.closeMenu(true); if (t !== ctx.type() || o().type !== t) ctx.setType(t); });
        icon(t, b, "ec-ico ec-ty-ico");
        ctx.mk("span", "ec-ty-name", b).textContent = w[t];
        if (!typeOk(t)) b.disabled = true;
        if (ECT_DEF[t]) {
          var gear = ctx.mk("button", "ec-ty-gear", row), lab = fill(w.tySettings, { kind: w[t] });
          gear.type = "button";
          gear.tabIndex = -1;
          ctx.attr(gear, "role", "menuitem");
          ctx.attr(gear, "data-ec-item", "1");
          ctx.attr(gear, "aria-label", lab);
          ctx.attr(gear, "aria-haspopup", "dialog");
          gear.title = lab;
          icon("gear", gear);
          ctx.on(gear, "click", function () { settings(t); });
        }
      })(G[g][1][j]);
    }
    return box;
  }

  // ---- a price-only type's settings: a small box in the menu's place ----
  function curSettings(t) { var ts = o().typeSettings; return ectClean(t, ts && typeof ts === "object" ? ts[t] : null); }
  function settings(t) {
    var anchor = ctx.openBtn();
    ctx.closeMenu(false);
    if (o().type !== t) ctx.setType(t);
    ctx.toggleMenu(anchor, function () { return settingsBox(t); });
  }
  function settingsBox(t) {
    var w = W(), box = ctx.mk("div", "ec-ty-set"), s = curSettings(t), tmr = 0, title = fill(w.tySettings, { kind: w[t] });
    ctx.attr(box, "role", "dialog");
    ctx.attr(box, "aria-label", title);
    var head = ctx.mk("div", "ec-ty-title", box);
    icon(t, head, "ec-ico ec-ty-ico");
    ctx.mk("span", "", head).textContent = title;
    var form = ctx.mk("div", "ec-ty-form", box), now = ctx.mk("p", "ec-ty-now", box);
    ctx.attr(now, "role", "status");
    var foot = ctx.mk("div", "ec-ty-foot", box), done = ctx.mk("button", "ec-ty-done", foot);
    done.type = "button";
    done.textContent = w.tyDone;
    ctx.attr(done, "data-ec-item", "1");
    ctx.on(done, "click", function () { ctx.closeMenu(true); });
    function effective() {
      var D = ctx.D(), ty = D.ty && D.ty.type === t ? D.ty : null;
      if (!ty) return "";
      if (t === "linebreak") return "";
      return ty.pct ? H.fmtNum(ty.pct, 2, o().locale) + "%" : ctx.priceText(ty.box);
    }
    function showNow() {
      var D = ctx.D(), ty = D.ty && D.ty.type === t ? D.ty : null, e = effective();
      now.textContent = !e ? "" : ty && ty.raised ? fill(w.tyRaised, { value: e }) : fill(w.tyNow, { value: e });
      now.hidden = !e;
    }
    function apply() {
      s = ectClean(t, s);
      ctx.setTypeSettings(t, s);
      showNow();
    }
    function numField(label, key, min, max, step, dec) {
      var f = ctx.mk("label", "ec-par ec-ty-num", form), inp = ctx.mk("input", "", null);
      ctx.mk("span", "ec-par-t", f).textContent = label;
      f.appendChild(inp);
      inp.type = "number";
      inp.min = String(min);
      if (max) inp.max = String(max);
      inp.step = step;
      inp.inputMode = dec ? "decimal" : "numeric";
      inp.value = String(s[key]);
      function read() {
        var v = +inp.value;
        if (!(isFinite(v) && v > 0)) return;
        s[key] = v;
        apply();
      }
      ctx.on(inp, "input", function () { clearTimeout(tmr); tmr = setTimeout(read, 400); });
      ctx.on(inp, "change", function () { clearTimeout(tmr); read(); });
      return inp;
    }
    // A row of choices as buttons (one pressed), so the arrow keys and Tab work as in the rest of the menus.
    function seg(label, list, cur, fn) {
      var f = ctx.mk("div", "ec-ty-field", form), lb = ctx.mk("span", "ec-ty-lab", f), g = ctx.mk("div", "ec-seg", f);
      lb.id = uid + "-tys" + (++ECT_SEQ);
      lb.textContent = label;
      ctx.attr(g, "role", "group");
      ctx.attr(g, "aria-labelledby", lb.id);
      for (var k = 0; k < list.length; k++) (function (v, text) {
        var b = ctx.mk("button", "", g);
        b.type = "button";
        b.textContent = text;
        ctx.attr(b, "aria-pressed", v === cur ? "true" : "false");
        ctx.attr(b, "data-ec-item", "1");
        ctx.attr(b, "data-v", v);
        ctx.on(b, "click", function () { if (v !== cur) fn(v); });
      })(list[k][0], list[k][1]);
    }
    function render(focusV) {
      while (form.firstChild) form.removeChild(form.firstChild);
      var lab = t === "range" ? w.tyRange : t === "kagi" ? w.tyRev : w.tyBox;
      if (ECT_MODES[t]) {
        var modes = [];
        for (var k = 0; k < ECT_MODES[t].length; k++) { var m = ECT_MODES[t][k]; modes.push([m, m === "atr" ? w.tyAtr : m === "pct" ? w.tyPct : w.tyFixed]); }
        seg(lab, modes, s.mode, function (m) {
          // A fixed size starts at the size in use, so the bricks do not jump.
          if (m === "fixed" && !(s.box > 0)) { var D = ctx.D(); s.box = D.ty && D.ty.box > 0 ? D.ty.box : 1; }
          s.mode = m;
          apply();
          render(m);
        });
        if (s.mode === "atr") numField(w.tyAtrLen, "n", 1, 500, "1", false);
        else if (s.mode === "pct") numField(w.tyPct, "pct", 0.01, 50, "0.1", true);
        else numField(w.tyAmount, "box", "any", 0, "any", true);
      }
      if (t === "linebreak") numField(w.tyLines, "lines", 1, 10, "1", false);
      if (t === "pnf") {
        numField(w.tyRevBoxes, "rev", 1, 10, "1", false);
        if (ctx.src().hasOHLC) seg(w.tySource, [["close", w.tyClose], ["hl", w.tyHL]], s.src, function (v) { s.src = v; apply(); render(v); });
      }
      showNow();
      if (focusV) {
        var bs = form.querySelectorAll ? form.querySelectorAll("[data-v]") : [];
        for (var q = 0; q < bs.length; q++) if (bs[q].getAttribute("data-v") === focusV && bs[q].focus) bs[q].focus();
      }
    }
    render("");
    return box;
  }

  // ---- undo and redo ----
  function clone(x) { return x == null ? null : JSON.parse(JSON.stringify(x)); }
  function snap() {
    var oo = o();
    return { dr: ctx.drawList(), type: oo.type == null ? null : oo.type, ts: clone(ectAll(oo.typeSettings)), scale: oo.scale || "normal", ind: clone(oo.indicators || []), iv: oo.interval || null, pd: ctx.periodNo() }; // R5-data: iv; R6-faults: pd, which choice of a period this is
  }
  // R6-faults: a step made by a period button also puts back the view there was: vw, the view when a state was left, which
  // is not part of the state itself (moving the chart is no step of undo).
  function keyOf(s) { var v = s.vw, k; s.vw = undefined; k = JSON.stringify(s); s.vw = v; return k; }
  function leaving() { if (U.cur) U.cur.vw = ctx.viewNow(); }
  // The history starts again from what the chart shows now: the page set the drawings, or options that undo keeps
  // (part: what setOptions() was handed; other options, such as the theme, leave the history as it is).
  var ECT_KEPT = ["type", "typeSettings", "scale", "indicators", "remember", "interval"];
  function rebase(part) {
    if (U.busy) return;
    if (part && typeof part === "object" && U.cur) {
      var rel = false;
      for (var k = 0; k < ECT_KEPT.length; k++) if (ectHas.call(part, ECT_KEPT[k])) rel = true;
      if (!rel) return;
    }
    U.past = []; U.future = [];
    U.cur = snap(); U.curK = JSON.stringify(U.cur);
    refresh();
  }
  // A change the reader made, as the chart reported it: one step. Reset chart reports its options (reset: true) and
  // then its drawings: the two are one step.
  function emitted(name, a) {
    if (U.busy || (name !== "options" && name !== "drawings")) return;
    if (!U.cur) { U.cur = snap(); U.curK = JSON.stringify(U.cur); return; }
    var s = snap(), k = JSON.stringify(s);
    if (k === U.curK) return;
    var joined = U.merge && name === "drawings";
    U.merge = name === "options" && !!a && a.reset === true;
    if (!joined) {
      U.past.push(U.cur);
      if (U.past.length > ECT_UNDO_MAX) U.past.shift();
    }
    U.future = [];
    U.cur = s; U.curK = k;
    refresh();
    ctx.emit("history", history());
  }
  function history() { return { undo: U.past.length, redo: U.future.length }; }
  function step(back) {
    var from = back ? U.past : U.future, to = back ? U.future : U.past, w = W();
    ctx.cancel();
    if (!from.length || !U.cur) { ctx.flash(back ? w.undoNone : w.redoNone); ctx.announce(back ? w.undoNone : w.redoNone); return false; }
    var s = from.pop();
    leaving();
    to.push(U.cur);
    U.busy = true;
    try { ctx.apply(clone(s)); } finally { U.busy = false; }
    U.cur = s; U.curK = keyOf(s);
    U.merge = false;
    refresh();
    ctx.flash(back ? w.undone : w.redone);
    ctx.announce(back ? w.undone : w.redone);
    ctx.emit("history", history());
    return true;
  }
  function undo() { return step(true); }
  function redo() { return step(false); }

  // ---- the toolbar: undo, redo and the command palette, before Reset ----
  var B0 = {};
  function ibtn(g, name, label, fn) {
    var b = ctx.btn(g, "ec-ico-btn", "", label, fn);
    icon(name, b);
    ctx.attr(b, "aria-label", label);
    return b;
  }
  function toolbar(g) {
    var w = W(), mk = modKey(), TB = ctx.TB();
    B0 = {};
    if (o().undo !== false) {
      TB.undo = B0.undo = ibtn(g, "undo", fill(w.undoTip, { key: mk }), function () { undo(); });
      TB.redo = B0.redo = ibtn(g, "redo", fill(w.redoTip, { key: mk }), function () { redo(); });
      ctx.attr(B0.undo, "aria-keyshortcuts", mac() ? "Meta+Z" : "Control+Z");
      ctx.attr(B0.redo, "aria-keyshortcuts", mac() ? "Meta+Shift+Z" : "Control+Shift+Z Control+Y");
    }
    if (o().commands !== false) {
      TB.cmdk = B0.cmd = ibtn(g, "search", fill(w.cmdTip, { key: mk }), function () { openPalette(); });
      ctx.attr(B0.cmd, "aria-haspopup", "dialog");
      ctx.attr(B0.cmd, "aria-expanded", "false");
      ctx.attr(B0.cmd, "aria-keyshortcuts", mac() ? "Meta+K /" : "Control+K /");
    }
  }
  // After the engine's refreshToolbar: Undo and Redo only while there is a step to take.
  function refresh() {
    var has = ctx.D().n > 0;
    if (B0.undo) B0.undo.disabled = !has || !U.past.length;
    if (B0.redo) B0.redo.disabled = !has || !U.future.length;
  }
  // After the engine's updateLabels: the screen readers' help on this file's keys.
  function labels() {
    if (keyHelp) keyHelp.textContent = fill(W().keysMore, { key: mac() ? "\u2318" : W().kbCtrl });
  }
  // The phone's "more" menu: Undo, Redo and the palette at its foot.
  function more(box) {
    var w = W();
    if (B0.undo && B0.undo.hidden) {
      var u = ctx.menuItem(box, w.undo, null, function () { ctx.closeMenu(true); undo(); }, "menuitem");
      u.disabled = !U.past.length;
      var r = ctx.menuItem(box, w.redo, null, function () { ctx.closeMenu(true); redo(); }, "menuitem");
      r.disabled = !U.future.length;
    }
    if (B0.cmd && B0.cmd.hidden) ctx.menuItem(box, w.cmd, null, function () { ctx.closeMenu(true); openPalette(); }, "menuitem");
  }

  // ---- the commands ----
  // Every action the palette offers now: { id, group, label, kw (other names it is found by), on (a switch that is
  // on, or the choice in use), off (cannot be done now), key (its shortcut, shown), run }.
  function commands() {
    var w = W(), oo = o(), out = [], cur = ctx.type(), D = ctx.D(), k, t;
    function add(id, group, label, run, more) { var c = { id: id, group: group, label: label, run: run }; if (more) for (var q in more) c[q] = more[q]; out.push(c); }
    if (!ctx.D().n && !ctx.src().n) return out;
    var G = grouped();
    for (k = 0; k < G.length; k++) for (var j = 0; j < G[k][1].length; j++) (function (t) {
      add("type:" + t, w.typeTip, w[t], function () { ctx.setType(t); }, { on: t === cur, off: !typeOk(t), kw: w[G[k][0]] });
    })(G[k][1][j]);
    if (ctx.TB().type) for (t in ECT_DEF) if (ectHas.call(ECT_DEF, t)) (function (t) {
      add("typeset:" + t, w.typeTip, fill(w.tySettings, { kind: w[t] }), function () { ctx.focusStage(); var b = ctx.TB().type; if (o().type !== t) ctx.setType(t); ctx.toggleMenu(b && !b.hidden ? b : ctx.TB().more, function () { return settingsBox(t); }); });
    })(t);
    // R5-studies: with src/chart-studies.js on the chart there may be many of one indicator, and it lists them itself
    // (through ctx.more, below): to add one more, and each on the chart to set, hide or remove.
    if (!(ctx.indByAddon && ctx.indByAddon())) for (k = 0; k < H.indOrder.length; k++) (function (t) {
      if (H.ind[t].vol && !D.hasVol) return;
      var onNow = ctx.indOn(t);
      add((onNow ? "ind-off:" : "ind:") + t, w.indicators, fill(onNow ? w.cmdRemove : w.cmdAdd, { name: w[t] }), function () { ctx.setIndicator(t, !onNow); }, { kw: (w[t + "S"] || "") + "|" + t });
    })(H.indOrder[k]);
    if (ctx.TB().ind) add("ind:menu", w.indicators, w.indicators + "\u2026", function () { ctx.openMenu("ind"); });
    var per = ctx.periods();
    for (k = 0; k < per.length; k++) (function (key) {
      add("period:" + key, w.periods, w["p" + key + "Tip"], function () { ctx.choosePeriod(key); }, { on: ctx.pressed() === key, kw: w["p" + key] });
    })(per[k]);
    add("scale:log", w.cmdScale, w.logTip, function () { ctx.setScale(oo.scale === "log" ? "normal" : "log"); }, { on: oo.scale === "log", kw: w.log });
    add("scale:pct", w.cmdScale, w.pctTip, function () { ctx.setScale(oo.scale === "percent" ? "normal" : "percent"); }, { on: oo.scale === "percent", kw: w.pct });
    add("scale:auto", w.cmdScale, w.autoTip, function () { ctx.toggleAuto(); }, { on: ctx.autoOn(), kw: w.auto });
    add("view:in", w.cmdView, w.cmdZoomIn, function () { ctx.zoom(0.8); }, { key: "+" });
    add("view:out", w.cmdView, w.cmdZoomOut, function () { ctx.zoom(1.25); }, { key: "\u2212" });
    add("view:reset", w.cmdView, w.cmdReset, function () { ctx.reset(); if (ctx.sayView) ctx.sayView(); }, { key: "0", kw: w.reset });
    add("view:full", w.cmdView, ctx.fullOn() ? w.fullExit : w.full, function () { ctx.full(); }, { on: ctx.fullOn() });
    add("view:save", w.cmdView, w.save, function () { ctx.save(); });
    add("view:table", w.cmdView, ctx.tableOn() ? w.tableHide : w.table, function () { ctx.table(); }, { on: ctx.tableOn() });
    if (oo.replay !== false) add("replay", w.cmdTools, ctx.replayOn() ? w.replayExit : w.replayTip, function () { ctx.replay(); }, { kw: w.replay, off: !ctx.replayOn() && ctx.src().n < 3 });
    if (ctx.TB().cmp) add("compare", w.cmdTools, w.compareTip, function () { ctx.openMenu("cmp"); }, { kw: w.compare });
    if (oo.alerts === true) add("alert", w.cmdTools, w.alertTip, function () { ctx.alert(); }, { kw: w.alert });
    if (oo.drawTools !== false) {
      for (k = 0; k < H.drawGroups.length; k++) for (var q = 0; q < H.drawGroups[k][1].length; q++) (function (t) {
        add("draw:" + t, w.draw, w[t] || t, function () { ctx.focusStage(); ctx.setTool(t); }, { kw: w[H.drawGroups[k][0]] });
      })(H.drawGroups[k][1][q]);
      add("draw:magnet", w.draw, w.magnet, function () { ctx.magnet(); }, { on: oo.magnet === true });
      add("draw:clear", w.draw, w.clearDraw, function () { ctx.clearDrawings(); }, { off: !ctx.drawList().length });
      if (ctx.layKey()) add("draw:resetChart", w.draw, w.resetChart, function () { ctx.resetLayout(); });
    }
    if (oo.undo !== false) {
      add("undo", w.cmdEdit, w.undo, function () { undo(); }, { off: !U.past.length, key: modKey() + "+Z" });
      add("redo", w.cmdEdit, w.redo, function () { redo(); }, { off: !U.future.length, key: modKey() + "+" + (mac() ? "\u21e7" : w.kbShift) + "+Z" });
    }
    if (ctx.more) ctx.more(add); // the add-ons' own (src/chart-engine.js, section 18)
    add("keys", w.cmdHelp, w.keysTitle, function () { openKeys(); }, { key: "?" });
    return out;
  }
  function runCommand(id) {
    var list = commands() || []; // R6-review: no list yet while the second file is on its way (src/chart-late.js): not found, and no TypeError
    for (var k = 0; k < list.length; k++) if (list[k].id === id) { if (list[k].off) return false; list[k].run(); return true; }
    return false;
  }

  // ---- the palette ----
  function closeOverlays(focus) { closePalette(focus); closeKeys(focus); }
  function overlay(cls) {
    ctx.closeMenu(false);
    var ov = ctx.mk("div", "ec-ovl", ctx.root), bx = ctx.mk("div", cls, ov);
    ctx.on(ov, "mousedown", function (e) { if (e.target === ov) { e.preventDefault(); closeOverlays(true); } });
    ctx.on(ov, "click", function (e) { if (e.target === ov) closeOverlays(true); });
    return { ov: ov, box: bx, back: doc.activeElement && doc.activeElement !== doc.body ? doc.activeElement : ctx.stage };
  }
  function closePalette(focus) {
    if (!pal0) return;
    var P = pal0;
    pal0 = null;
    clearTimeout(P.tmr);
    if (P.ov.parentNode) P.ov.parentNode.removeChild(P.ov);
    if (B0.cmd) ctx.attr(B0.cmd, "aria-expanded", "false");
    if (focus) { var b = P.back && P.back.parentNode ? P.back : ctx.stage; if (b.focus) b.focus(); }
  }
  function openPalette() {
    if (pal0) { pal0.input.focus(); return; }
    closeKeys(false);
    if (o().commands === false) return;
    var w = W(), P = overlay("ec-cmdk"), box = P.box;
    pal0 = P;
    ctx.attr(box, "role", "dialog");
    ctx.attr(box, "aria-modal", "true");
    ctx.attr(box, "aria-label", w.cmd);
    var top = ctx.mk("div", "ec-cmdk-top", box);
    icon("search", top, "ec-ico ec-cmdk-ico");
    var inp = P.input = ctx.mk("input", "ec-cmdk-in", top);
    inp.type = "text";
    inp.id = uid + "-cmdin";
    inp.placeholder = w.cmdPh;
    inp.autocomplete = "off";
    inp.spellcheck = false;
    inp.maxLength = 300; // a sentence for "Describe it" is the longest thing typed here
    ctx.attr(inp, "role", "combobox");
    ctx.attr(inp, "aria-expanded", "true");
    ctx.attr(inp, "aria-autocomplete", "list");
    ctx.attr(inp, "aria-controls", uid + "-cmdlist");
    ctx.attr(inp, "aria-label", w.cmd);
    var lb = P.list = ctx.mk("div", "ec-cmdk-list", box);
    lb.id = uid + "-cmdlist";
    ctx.attr(lb, "role", "listbox");
    ctx.attr(lb, "aria-label", w.cmd);
    var none = ctx.mk("p", "ec-cmdk-none", box), status = ctx.mk("p", "ec-vh", box);
    none.textContent = w.cmdNone;
    none.hidden = true;
    ctx.attr(status, "role", "status");
    var all = commands(), only = ctx.only && ctx.only();
    if (only) all = all.filter(function (c) { return only.test(c.id); }); // the 3D view: what works there
    P.all = all; P.shown = []; P.at = 0;
    function render() {
      var found = ectSearch(all, String(inp.value || "").slice(0, 300)); // (a text put in by a script is no longer than one typed)
      if (!inp.value) found = found.filter(function (c) { return !c.off; }).concat(found.filter(function (c) { return c.off; })); // R6-faults: what works comes first
      P.shown = found.slice(0, ECT_ROWS);
      var typed = ctx.typed ? ctx.typed(inp.value) : null; // R6-words: "Describe it" for a sentence typed here
      if (typed) P.shown.push(typed);
      while (lb.firstChild) lb.removeChild(lb.firstChild);
      P.at = 0;
      for (var k = 0; k < P.shown.length; k++) if (!P.shown[k].off) { P.at = k; break; }
      for (k = 0; k < P.shown.length; k++) (function (c, k) {
        var op = ctx.mk("div", "ec-cmdk-opt", lb);
        op.id = uid + "-cmd" + k;
        ctx.attr(op, "role", "option");
        if (c.off) ctx.attr(op, "aria-disabled", "true");
        if (c.on) op.className += " ec-cmdk-on";
        ctx.mk("span", "ec-cmdk-g", op).textContent = c.group;
        ctx.mk("span", "ec-cmdk-l", op).textContent = c.label;
        if (c.key) ctx.mk("kbd", "ec-kbd", op).textContent = c.key;
        ctx.on(op, "mousedown", function (e) { e.preventDefault(); });
        ctx.on(op, "mousemove", function () { if (P.at !== k) { P.at = k; mark(); } });
        ctx.on(op, "click", function () { choose(k); });
      })(P.shown[k], k);
      none.hidden = P.shown.length > 0;
      mark();
      clearTimeout(P.tmr);
      P.tmr = setTimeout(function () { status.textContent = fill(w.cmdCount, { count: H.fmtNum(P.shown.length, 0, o().locale) }); }, 450);
    }
    function mark() {
      var ch = lb.childNodes;
      for (var k = 0; k < ch.length; k++) ctx.attr(ch[k], "aria-selected", k === P.at ? "true" : "false");
      if (ch[P.at]) {
        ctx.attr(inp, "aria-activedescendant", ch[P.at].id);
        if (ch[P.at].scrollIntoView) try { ch[P.at].scrollIntoView({ block: "nearest" }); } catch (e) { /* old browser */ }
      } else ctx.attr(inp, "aria-activedescendant", null);
    }
    function move(d) {
      var m = P.shown.length;
      if (!m) return;
      P.at = Math.max(0, Math.min(m - 1, P.at + d));
      mark();
    }
    function choose(k) {
      var c = P.shown[k];
      if (!c || c.off) return;
      closePalette(true);
      c.run();
    }
    ctx.on(inp, "input", render);
    ctx.on(inp, "keydown", function (e) {
      var k = e.key;
      if (k === "ArrowDown" || k === "ArrowUp") { e.preventDefault(); var m = P.shown.length; if (m) { P.at = (P.at + (k === "ArrowDown" ? 1 : -1) + m) % m; mark(); } }
      else if (k === "PageDown" || k === "PageUp") { e.preventDefault(); move(k === "PageDown" ? 8 : -8); }
      else if (k === "Enter") { e.preventDefault(); choose(P.at); }
      else if (k === "Escape") { e.preventDefault(); if (e.stopPropagation) e.stopPropagation(); closePalette(true); }
      else if (k === "Tab") e.preventDefault();
    });
    if (B0.cmd) ctx.attr(B0.cmd, "aria-expanded", "true");
    render();
    inp.focus();
  }

  // ---- the shortcut list ----
  function closeKeys(focus) {
    if (!pick) return;
    var P = pick;
    pick = null;
    if (P.ov.parentNode) P.ov.parentNode.removeChild(P.ov);
    if (focus) { var b = P.back && P.back.parentNode ? P.back : ctx.stage; if (b.focus) b.focus(); }
  }
  function openKeys() {
    if (pick) { closeKeys(true); return; }
    closePalette(false);
    var w = W(), P = pick = overlay("ec-keys"), box = P.box, m = modKey(), sh = mac() ? "\u21e7" : w.kbShift;
    ctx.attr(box, "role", "dialog");
    ctx.attr(box, "aria-modal", "true");
    var hd = ctx.mk("div", "ec-keys-title", box);
    hd.id = uid + "-keys-t";
    hd.textContent = w.keysTitle;
    ctx.attr(box, "aria-labelledby", hd.id);
    var rows = [
      [["\u2190", "\u2192"], w.kMove], [[w.kbHome, w.kbEnd], w.kEnds], [["+", "\u2212"], w.kZoom], [[w.kbPgUp, w.kbPgDn], w.kPage],
      [["0"], w.cmdReset], [[w.kbEsc], w.kEsc], [[w.kbDel], w.kDel]
    ];
    if (o().drawTools !== false && w.drawDup) rows.push([[m + "+D"], w.drawDup]);
    if (o().undo !== false) { rows.push([[m + "+Z"], w.undo]); rows.push([[m + "+" + sh + "+Z", m + "+Y"], w.redo]); }
    if (o().commands !== false) rows.push([[m + "+K", "/"], w.cmd]);
    if (ctx.TB().iv) rows.push([["I"], w.interval]); // R5-data
    rows.push([["?"], w.kKeys]);
    if (ctx.keys) ctx.keys(rows); // R5-access: the add-ons' own keys
    var tb = ctx.mk("table", "ec-keys-tbl", box), body = ctx.mk("tbody", "", tb);
    for (var k = 0; k < rows.length; k++) {
      var tr = ctx.mk("tr", "", body), th = ctx.mk("td", "ec-keys-k", tr);
      for (var j = 0; j < rows[k][0].length; j++) {
        if (j) ctx.mk("span", "ec-keys-or", th).textContent = " ";
        ctx.mk("kbd", "ec-kbd", th).textContent = rows[k][0][j];
      }
      ctx.mk("td", "", tr).textContent = rows[k][1];
    }
    var foot = ctx.mk("div", "ec-ty-foot", box), cl = ctx.mk("button", "ec-ty-done", foot);
    cl.type = "button";
    cl.textContent = w.keysClose;
    ctx.on(cl, "click", function () { closeKeys(true); });
    ctx.on(box, "keydown", function (e) {
      if (e.key === "Escape" || e.key === "?") { e.preventDefault(); if (e.stopPropagation) e.stopPropagation(); closeKeys(true); }
      else if (e.key === "Tab") { e.preventDefault(); cl.focus(); }
    });
    // R5-access: the focus starts on the list itself, so it is read and seen from its top, not from the Close button.
    box.tabIndex = -1;
    box.focus();
  }

  // ---- the keys, on the whole chart (its toolbar and menus too) ----
  function typing(t) {
    var tag = t && t.tagName ? String(t.tagName).toUpperCase() : "";
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || !!(t && t.isContentEditable);
  }
  function onKey(e) {
    var k = e.key, t = e.target, mod = (e.ctrlKey || e.metaKey) && !e.altKey, kl = typeof k === "string" && k.length === 1 ? k.toLowerCase() : k;
    if (e.defaultPrevented) return;
    if (mod && kl === "k" && o().commands !== false && (!typing(t) || (pal0 && t === pal0.input))) {
      e.preventDefault();
      if (pal0) closePalette(true); else openPalette();
      return;
    }
    if (typing(t) || pal0 || pick) return;
    if (mod && o().undo !== false && (kl === "z" || (kl === "y" && !e.shiftKey))) {
      e.preventDefault();
      if (kl === "y" || e.shiftKey) redo(); else undo();
      return;
    }
    if (t !== ctx.stage || mod || e.altKey) return;
    if (k === "/" && o().commands !== false) { e.preventDefault(); openPalette(); }
    else if (k === "?") { e.preventDefault(); openKeys(); }
  }
  ctx.on(ctx.root, "keydown", onKey);
  // The screen readers' help: the engine's on the arrow keys, then this file's.
  keyHelp = ctx.mk("p", "ec-vh", ctx.root);
  keyHelp.id = uid + "-keys2";
  var desc = ctx.stage.getAttribute("aria-describedby") || "";
  ctx.attr(ctx.stage, "aria-describedby", desc.replace(uid + "-keys", uid + "-keys " + keyHelp.id));
  ctx.attr(ctx.stage, "aria-keyshortcuts", mac() ? "Meta+K / ? Meta+Z" : "Control+K / ? Control+Z");

  // ---- the chart's handle: undo(), redo(), history(), commands(query?), runCommand(id), openCommands() ----
  function apiOf(api) {
    api.undo = function () { undo(); return api; };
    api.redo = function () { redo(); return api; };
    api.history = history;
    api.commands = function (q) {
      var list = ectSearch(commands(), q == null ? "" : String(q)), out = [];
      for (var k = 0; k < list.length; k++) out.push({ id: list[k].id, group: list[k].group, label: list[k].label, on: !!list[k].on, disabled: !!list[k].off });
      return out;
    };
    api.runCommand = function (id) { return runCommand(String(id)); };
    api.openCommands = function () { openPalette(); return api; };
    api.closeCommands = function () { closeOverlays(false); return api; };
  }

  return {
    bars: bars, need: need, draw: draw, legend: legend, menu: menu, emitted: emitted, rebase: rebase, leaving: leaving,
    escape: function (t) {
      var P = pal0 || pick;
      if (!P || (P.ov.contains && P.ov.contains(t))) return false;
      closeOverlays(true);
      return true;
    },
    toolbar: toolbar, refresh: refresh, more: more, labels: labels, api: apiOf, close: function () { closeOverlays(false); },
    _undo: U, _commands: commands, _palette: function () { return pal0; }, _keys: function () { return pick; }
  };
}
var ECT_SEQ = 0;

// ---- registration ---------------------------------------------------------------------------------------------------

var ECT_PLUGIN = {
  // h: the engine's tables and helpers. The new types join EC_TYPES (the candle family and the price-only ones join
  // EC_CANDLE too, so the scale, the legend and the markers read their opens, highs and lows), the words EC_WORDS.
  setup: function (h) {
    ECT_H = h;
    for (var k = 0; k < ECT_NEW.length; k++) {
      var t = ECT_NEW[k];
      if (h.types.indexOf(t) < 0) h.types.push(t);
      if (t !== "columns") h.candle[t] = 1;
    }
    var have = {};
    for (k = 0; k < h.words.length; k++) have[h.words[k][0]] = 1;
    for (k = 0; k < ECT_WORDS.length; k++) if (!have[ECT_WORDS[k][0]]) h.words.push(ECT_WORDS[k]);
  },
  make: ectMake,
  // A kept layout's settings, checked (null for none).
  ts: ectAll,
  brick: function (t) { return !!ECT_BRICK[t]; }
};
ecTypesPlugin(ECT_PLUGIN);

export { ectClean, ectAll, ectATR, ectNice, ectSize, ectRenko, ectLineBreak, ectKagi, ectPnF, ectRangeBars, ectSeries, ectDerive, ectSearch, ectFold, ECT_WORDS, ECT_DEF, ECT_NEW };
