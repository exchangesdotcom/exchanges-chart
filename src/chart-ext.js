// The developer's extension points of the exchanges.com price chart (round 5, Dec 2026): an add-on of the chart engine
// (src/chart-engine.js, section 18) that the free chart library (src/chart-lib.js) puts on every chart it makes. Plain
// ES5 like the engine (var, function; no arrow functions, classes or template strings), drawn on the chart's canvas
// only, never with innerHTML. Nothing here touches window or document when the file is loaded, so node imports it for
// the tests (test/chart-ext.mjs). Every name starts ecp (ECP_ for constants).
//
// What it gives a developer, each through a method of the library's chart (src/chart-lib.js passes them on):
//   1  their own indicators: ecpRegisterIndicator({ id, name, params, inputs, pane, compute(bars, params), back }).
//      It joins the engine's own tables (EC_IND, EC_IND_GROUPS, EC_IND_ORDER, the words), so it is in the Indicators
//      menu and the command palette, takes its settings there, and is kept in a saved layout like a built-in. Its
//      compute() is the developer's code: it runs inside a try, its answer is checked value by value, and one that
//      throws or is slow never stops the chart (ecpIndCompute).
//   2  more series on a chart: addSeries({ type, pane, scale, data, color, width, name, format }), of the types
//      ECP_TYPES, each aligned on the main bars' times, drawn at the engine's speed (the engine's own merged pixel
//      columns and block minima, so 100,000 points cost what the screen is wide), and present wherever the engine's own
//      indicators are: the legend, the crosshair's readout and event, the data table, the saved picture and the scale.
//      They are handed to the engine as indicator items it did not make itself (the hook "inds"), so nothing of them
//      is in options.indicators or in a saved layout: a page's data is the page's to give again.
//   3  more panes: addPane({ height, title }), with move, resize, collapse and remove; a second price scale on the left
//      of a pane (scale: "left") and series that only keep their shape (scale: "none").
//   4  primitives: attach({ draw, drawOver, hitTest, onClick, onHover, autoscale, axisLabels }), a developer's own
//      drawing in the chart's coordinates, with helpers both ways (time and x, price and y, bar index) and the
//      pixel ratio handled: the context is scaled, so a primitive draws in CSS pixels.
//   5  events: "click" with what was hit (a primitive, a series, a marker, a drawing, a bar), from the mouse, a finger
//      or the Enter key at the keyboard's crosshair; "scale" when a pane's price scale changes (the wheel on the price
//      axis zooms it: the engine's own, marked R5-ext there), with getPriceRange() and setPriceRange().
//   6  a symbol search in the toolbar: a button that opens a search box (an ARIA combobox with a list of results) fed
//      by any function the page gives, usually a datafeed adapter's (src/chart-feeds.js).
//
// How a series is aligned: each point belongs to the main bar whose time is the last at or before the point's own (a
// point before the first bar, or more than one bar's usual length after the last, belongs to none). Two points on one
// bar: the later wins. A bar with no point has no value (the line breaks there) unless gaps is "carry", which keeps the
// last value until the next point.
//
// How a scale of its own is worked out (scale "left" and "none"): the lowest and highest values in view, read from
// block minima, fill the pane between its legend and its foot. "left" series of one pane share one such range, which
// is labelled at the pane's left edge; a "none" series has its own and no labels.

var ECP_TYPES = ["line", "area", "histogram", "candles", "bars", "baseline", "step", "markers", "band", "custom"];
var ECP_SHAPES = ["circle", "square", "diamond", "arrowUp", "arrowDown"];
// The words this file shows: [key, English, note for translators]; public/charts.js repeats them for the site's pages.
var ECP_WORDS = [
  ["ecpGroup", "More indicators", "heading in the chart's Indicators menu over the indicators that the website showing the chart added itself"],
  ["ecpBroken", "not working", "after an indicator's name in the chart's legend when the website's own code for it failed, as in 'My indicator \u2013 not working'"],
  ["ecpSymbol", "Symbol", "button in the chart's toolbar that opens the search for another market by its ticker symbol or name; keep short"],
  ["ecpSymbolTip", "Search for a symbol", "tooltip and accessible name of the Symbol button in the chart's toolbar, and the name of the search box it opens"],
  ["ecpSearchHint", "Name or ticker", "greyed hint inside the chart's symbol search box: what to type; a ticker is a market's short code, like BTCUSD"],
  ["ecpSearching", "Searching\u2026", "status under the chart's symbol search box while results load"],
  ["ecpNoMatch", "No symbols found.", "status under the chart's symbol search box when a search found nothing"],
  ["ecpFound", "Symbols found: {count}", "said to screen readers after a symbol search in the chart; {count}: a number"],
  ["ecpSearchFail", "The search could not be loaded.", "status under the chart's symbol search box when the search failed"],
  ["ecpPicked", "Now showing {name}.", "said to screen readers after a symbol was chosen in the chart's search; {name}: the market's symbol or name"],
  ["ecpScaleSay", "Price scale from {min} to {max}.", "said to screen readers after the price scale was zoomed with the mouse wheel on the price axis; {min} and {max}: prices"]
];

function ecpOk(x) { return typeof x === "number" && isFinite(x); }
function ecpHas(o, k) { return o != null && Object.prototype.hasOwnProperty.call(o, k) && o[k] !== undefined && o[k] !== null; }
function ecpIsArr(x) { return !!x && typeof x === "object" && typeof x.length === "number" && typeof x !== "string"; }
function ecpNum(x) { if (x === null || x === undefined || x === "" || typeof x === "boolean") return NaN; x = +x; return isFinite(x) ? x : NaN; }
function ecpWarn(a, b) { if (typeof console !== "undefined" && console.error) console.error(a, b === undefined ? "" : b); }
// A colour as a developer gave it, if it is safe to hand to a canvas or to put in element.style.color: a short text of
// the characters colours are written in. Anything else is no colour (the chart's own is used).
function ecpColor(x) { return typeof x === "string" && x.length > 0 && x.length < 64 && /^[#\w\s.,%()/+-]+$/.test(x) ? x : ""; }
// An id as a developer gave it: letters, digits, "-" and "_", at most 40.
function ecpId(x) { return typeof x === "string" && /^[A-Za-z][\w-]{0,39}$/.test(x) ? x : ""; }

// A time as Unix milliseconds. The library hands in its own reader (eclTime of src/chart-lib.js: seconds, milliseconds,
// ISO texts, Dates, business days) through ecpUseTime; alone, this file reads numbers (under 1e11: seconds) and Dates.
var ecpTime = function (x) {
  if (typeof x === "number") return isFinite(x) ? (Math.abs(x) < 1e11 ? x * 1000 : x) : NaN;
  if (x && typeof x.getTime === "function") return x.getTime();
  if (typeof x === "string") { var p = Date.parse(x); return isFinite(p) ? p : NaN; }
  return NaN;
};
function ecpUseTime(fn) { if (typeof fn === "function") ecpTime = fn; }

// The engine's helpers and tables, handed to setup() once (ecAddonSetup in src/chart-engine.js).
var ecpH = null;

// ======================================================================================================================
// 1. A developer's own indicators
// ======================================================================================================================
// ecpRegisterIndicator(def) adds an indicator to every chart's menu:
//   id       letters and digits, the indicator's type in options.indicators and in a saved layout ("myosc")
//   name     its name in the menu; short: its name in the legend (the name when not given)
//   params   its settings: { length: 14 } or { length: { value: 14, min: 2, max: 500, step: 1, label: "Length" } }.
//            A setting is a number. One whose name the engine already uses (n, k, fast, slow, sig, mult ...) takes the
//            engine's label and range; any other is a whole number from 1 to 1000 unless min, max or step say more.
//   inputs   the columns it reads, of "open", "high", "low", "close", "volume" (all are handed over either way): an
//            indicator that lists "volume" is not offered for prices without volume
//   pane     "own" (the default: a pane under the chart) or "price" (drawn over the prices)
//   compute(bars, params)  bars: { length, time (Unix ms), open, high, low, close, volume }, each a Float64Array with NaN
//            where there is no value (copies: changing them changes nothing). Answers one of:
//              an array of numbers                       one line
//              { name: array, ... }                      a line for each name
//              { lines: [{ name, values, color, width, style: "line" | "dots" | "step" }], histogram: array or
//                { values }, bands: [{ upper, lower, color }], levels: [30, 70], range: [0, 100], zero: true }
//            A value that is no finite number is a gap. Arrays shorter than the bars are filled with gaps at the end.
//   back     how many earlier bars one bar's values depend on (14 for a 14-bar average), when that is a fixed number.
//            With it, a live price works out only the last bars again instead of all of them. Leave it out for an
//            indicator that carries a running value (an exponential average).
//   format   how its values are written: "price" (as the prices), "2" (two decimals), "big" (short form), a function
//            of the value, or nothing (four significant digits)
//   group    the menu group it joins: "gMa", "gBand", "gTrend", "gMom", "gVol", or its own group "More indicators"
// Returns a function that takes the indicator out of the menu again. Charts made before the call show it once their
// words are read again (the library does that for its own charts).
var ecpDefs = {}, ecpPending = [];
function ecpRegisterIndicator(def) {
  if (!def || typeof def.compute !== "function") throw new Error("registerIndicator: compute(bars, params) is needed");
  var id = ecpId(def.id);
  if (!id || !/^[A-Za-z][A-Za-z0-9]*$/.test(id)) throw new Error("registerIndicator: id must be letters and digits, starting with a letter");
  var d = {
    id: id, name: String(def.name == null ? id : def.name).slice(0, 80), short: String(def.short == null ? (def.name == null ? id : def.name) : def.short).slice(0, 40),
    own: def.pane !== "price" && def.pane !== "main", compute: def.compute, back: ecpOk(+def.back) && +def.back >= 0 ? Math.floor(+def.back) : -1,
    format: typeof def.format === "function" || def.format === "price" || def.format === "2" || def.format === "big" ? def.format : null,
    vol: ecpIsArr(def.inputs) && Array.prototype.indexOf.call(def.inputs, "volume") >= 0, group: typeof def.group === "string" ? def.group : "",
    params: [], broken: false, warned: false
  };
  var ps = def.params || {}, k;
  for (k in ps) if (Object.prototype.hasOwnProperty.call(ps, k) && /^[A-Za-z][A-Za-z0-9]{0,19}$/.test(k)) {
    var p = ps[k], spec = typeof p === "object" && p ? p : { value: p };
    var v = ecpNum(spec.value);
    if (!ecpOk(v)) continue;
    d.params.push({ key: k, value: v, min: ecpNum(spec.min), max: ecpNum(spec.max), step: ecpNum(spec.step), label: typeof spec.label === "string" ? spec.label.slice(0, 40) : "" });
  }
  if (ecpH) ecpInstall(d); else ecpPending.push(d);
  return function () { ecpRemove(d); };
}
// Puts a checked definition into the engine's tables. An id that one of src/chart-studies.js has (those have a calc) is the page's: ours steps
// aside until the page's is taken out, so that an indicator we add in a new version never breaks a page that had the name first. The names the
// engine itself has had from the start, such as "sma", are refused.
function ecpInstall(d) {
  var h = ecpH, k, was;
  if (ecpDefs[d.id]) ecpRemove(ecpDefs[d.id]);
  if (Object.prototype.hasOwnProperty.call(h.ind, d.id)) {
    was = h.ind[d.id];
    if (!was.calc) throw new Error("registerIndicator: " + d.id + " is one of the chart's own indicators");
    d.was = { def: was, words: [], order: h.indOrder.indexOf(d.id) };
    for (k = h.words.length - 1; k >= 0; k--) if (h.words[k][0] === d.id || h.words[k][0] === d.id + "S") d.was.words.push(h.words.splice(k, 1)[0]);
    for (k = 0; k < h.indGroups.length; k++) if ((d.was.at = h.indGroups[k][1].indexOf(d.id)) >= 0) { d.was.g = h.indGroups[k][1]; d.was.g.splice(d.was.at, 1); break; }
    if (d.was.order >= 0) h.indOrder.splice(d.was.order, 1);
    delete h.ind[d.id];
  }
  // The settings' names the engine's own indicators use: those keep the engine's label and range.
  var used = {}, t, q;
  for (t in h.ind) if (!ecpDefs[t]) for (q in h.ind[t].p) used[q] = 1;
  var p = {};
  d.par = [];
  for (k = 0; k < d.params.length; k++) {
    var P = d.params[k], whole = !(P.step > 0 && P.step % 1 !== 0) && P.value % 1 === 0;
    p[P.key] = P.value;
    if (used[P.key]) continue;
    var has = false;
    for (q = 0; q < h.words.length; q++) if (h.words[q][0] === P.key) has = true;
    if (!has) { h.words.push([P.key, P.label || P.key, "a setting of an indicator that the website showing the chart added itself"]); d.wordsAdded = (d.wordsAdded || []).concat(P.key); }
    // A range of its own: only for a name no other indicator has given one, and only when it is not the usual whole
    // number from 1 to 1000.
    if (h.par && !h.par[P.key] && (!whole || ecpOk(P.min) || ecpOk(P.max))) {
      h.par[P.key] = [ecpOk(P.min) ? P.min : whole ? 1 : 0.001, ecpOk(P.max) ? P.max : whole ? 1000 : 1000000, P.step > 0 ? P.step : whole ? 1 : 0.1];
      d.par.push(P.key);
    }
  }
  h.ind[d.id] = { p: p, own: d.own, fmt: d.format, vol: d.vol, back: d.back >= 0 ? d.back : undefined, compute: function (spec, D) { return ecpIndCompute(d, spec, D); } };
  // (The fourth: a page's labels in another language name ours, not the page's own: ecWords passes them over.)
  h.words.push([d.id, d.name, "the name of an indicator that the website showing the chart added itself", !!was], [d.id + "S", d.short, "the short name of that indicator in the chart's legend", !!was]);
  var g = null;
  for (k = 0; k < h.indGroups.length; k++) if (h.indGroups[k][0] === (d.group || "ecpGroup")) g = h.indGroups[k];
  if (!g) { g = ["ecpGroup", []]; h.indGroups.push(g); }
  g[1].push(d.id);
  h.indOrder.push(d.id);
  ecpDefs[d.id] = d;
}
function ecpRemove(d) {
  var h = ecpH, k, i;
  i = ecpPending.indexOf(d);
  if (i >= 0) ecpPending.splice(i, 1);
  if (!h || ecpDefs[d.id] !== d) return;
  delete ecpDefs[d.id];
  delete h.ind[d.id];
  for (k = 0; k < h.indGroups.length; k++) { i = h.indGroups[k][1].indexOf(d.id); if (i >= 0) h.indGroups[k][1].splice(i, 1); }
  for (k = h.indGroups.length - 1; k >= 0; k--) if (h.indGroups[k][0] === "ecpGroup" && !h.indGroups[k][1].length) h.indGroups.splice(k, 1);
  i = h.indOrder.indexOf(d.id);
  if (i >= 0) h.indOrder.splice(i, 1);
  var gone = [d.id, d.id + "S"].concat(d.wordsAdded || []);
  for (k = h.words.length - 1; k >= 0; k--) if (gone.indexOf(h.words[k][0]) >= 0) h.words.splice(k, 1);
  for (k = 0; k < (d.par || []).length; k++) delete h.par[d.par[k]];
  var was = d.was;
  if (!was) return;
  d.was = null;
  h.ind[d.id] = was.def;
  h.words.push.apply(h.words, was.words);
  if (was.g) was.g.splice(was.at, 0, d.id);
  if (was.order >= 0) h.indOrder.splice(was.order, 0, d.id);
}
// The engine's tables: ind (every indicator's settings) and types (the chart types' names), as they are at that moment.
function ecpTables() { return ecpH; }
// The ids of the registered indicators.
function ecpIndicators() { var out = [], k; for (k in ecpDefs) out.push(k); return out; }

// A developer's list of values as a Float64Array of n: a value that is no finite number is NaN.
function ecpValues(x, n) {
  var out = new Float64Array(n), i, m;
  if (!ecpIsArr(x)) { for (i = 0; i < n; i++) out[i] = NaN; return out; }
  m = Math.min(n, x.length);
  for (i = 0; i < m; i++) { var v = x[i]; out[i] = typeof v === "number" && v === v && v !== Infinity && v !== -Infinity ? v : NaN; }
  for (i = m; i < n; i++) out[i] = NaN;
  return out;
}
// What compute() answered, in the engine's own form (ecIndCompute in src/chart-engine.js): lines, a histogram, bands
// (R.fx.bands, which the engine shades as it does a formula's), levels and a fixed range.
function ecpIndResult(out, n) {
  var R = { lines: [], hist: null, levels: null, fixed: null, fx: { bands: [], sig: [] } }, k, key;
  function line(name, values, more) {
    if (R.lines.length >= 12) return;
    var ln = { a: ecpValues(values, n), name: String(name || "").slice(0, 40), ci: R.lines.length };
    if (more) {
      var col = ecpColor(more.color);
      if (col) ln.color = col;
      if (ecpOk(+more.width)) ln.w = Math.min(6, Math.max(0.5, +more.width));
      if (more.style === "dots") ln.dots = true;
      if (more.hide) { ln.hide = true; ln.nolg = true; }
    }
    R.lines.push(ln);
  }
  if (ecpIsArr(out)) line("", out);
  else if (out && typeof out === "object") {
    var known = ecpHas(out, "lines") || ecpHas(out, "histogram") || ecpHas(out, "bands") || ecpHas(out, "levels") || ecpHas(out, "range");
    if (!known) { for (key in out) if (Object.prototype.hasOwnProperty.call(out, key) && ecpIsArr(out[key])) line(key, out[key]); }
    else {
      var ls = ecpIsArr(out.lines) ? out.lines : [];
      for (k = 0; k < ls.length; k++) if (ls[k]) { if (ecpIsArr(ls[k])) line("", ls[k]); else line(ls[k].name, ls[k].values, ls[k]); }
      var visible = R.lines.length, bs = ecpIsArr(out.bands) ? out.bands : [];
      for (k = 0; k < bs.length && k < 4; k++) if (bs[k] && R.lines.length < 11) {
        R.fx.bands.push({ i: R.lines.length, j: R.lines.length + 1, color: ecpColor(bs[k].color) });
        line("band" + (k + 1) + "a", bs[k].upper, { hide: true });
        line("band" + (k + 1) + "b", bs[k].lower, { hide: true });
        R.lines[R.lines.length - 1].ci = R.lines[R.lines.length - 2].ci = 0;
      }
      if (ecpHas(out, "histogram")) { R.hist = ecpValues(ecpIsArr(out.histogram) ? out.histogram : out.histogram.values, n); R.zero = true; }
      if (ecpIsArr(out.levels)) { R.levels = []; for (k = 0; k < out.levels.length && k < 8; k++) if (ecpOk(+out.levels[k])) R.levels.push(+out.levels[k]); if (!R.levels.length) R.levels = null; }
      if (ecpIsArr(out.range) && ecpOk(+out.range[0]) && ecpOk(+out.range[1]) && +out.range[1] > +out.range[0]) R.fixed = [+out.range[0], +out.range[1]];
      if (out.zero === true) R.zero = true;
      R.ncol = Math.max(1, visible);
    }
  }
  if (!R.ncol) R.ncol = Math.max(1, R.lines.length);
  return R;
}
function ecpIndBlocks(R) {
  for (var k = 0; k < R.lines.length; k++) R.lines[k].B = ecpH.blocks(R.lines[k].a);
  if (R.hist) R.histB = ecpH.blocks(R.hist);
  return R;
}
function ecpNowMs() { return typeof performance !== "undefined" && performance.now ? performance.now() : Date.now(); }
// The bars compute() is given, from a to n (copies of the engine's own columns).
function ecpBarsFor(D, a, n) {
  return { length: n - a, time: D.t.slice(a, n), open: D.o.slice(a, n), high: D.h.slice(a, n), low: D.l.slice(a, n), close: D.c.slice(a, n), volume: D.v.slice(a, n) };
}
// The figures of a developer's indicator for bars D, never throwing. A compute() that throws draws nothing and says
// so in the legend (R.err; the first error goes to the console). While prices tick, the engine asks for the last bars
// alone when the definition has back (src/chart-time.js checks first that this gives the same figures), and otherwise
// works a slow one out less often.
function ecpIndCompute(d, spec, D) {
  var n = D.n, params = {}, k, R, t0 = ecpNowMs(), cost;
  for (k = 0; k < d.params.length; k++) params[d.params[k].key] = ecpOk(spec[d.params[k].key]) ? spec[d.params[k].key] : d.params[k].value;
  try {
    R = ecpIndResult(n ? d.compute(ecpBarsFor(D, 0, n), params) : [], n);
    cost = ecpNowMs() - t0;
    if (cost > 250 && !d.warned) { d.warned = true; ecpWarn("chart indicator " + d.id + ": compute() took " + Math.round(cost) + " ms for " + n + " bars; while prices tick its figures are worked out less often"); }
  } catch (e) {
    if (!d.broken) { d.broken = true; ecpWarn("chart indicator " + d.id + ": compute() failed: ", e); }
    R = { lines: [], hist: null, levels: null, fixed: null, fx: { bands: [], sig: [] }, err: String(e && e.message ? e.message : e).slice(0, 200) };
  }
  return ecpIndBlocks(R);
}

// ======================================================================================================================
// 2. Series: their points and how they are put on the main bars
// ======================================================================================================================

// A series' points in any form a developer has them, as sorted columns: { n, t (Unix ms), c, o, h, l, up, lo (each a
// Float64Array, NaN where a point lacks it), rows (the points as given, in the same order, for markers and custom
// series), skipped }. Rows name their fields long or short ({ time, value }, { time, open, high, low, close },
// { time, upper, lower }, { t, c }); a list is [time, value] or [time, open, high, low, close]; columns are
// { t or time: [...], c or value or close: [...], o, h, l, upper, lower }. Two points with one time: the later wins.
function ecpPoints(input) {
  var T = [], C = [], O = [], H = [], L = [], U = [], W = [], rows = [], skipped = 0, i, n, any = { o: false, u: false };
  function one(t, c, o, h, l, u, w, row) {
    t = ecpTime(t);
    if (!ecpOk(t)) { skipped++; return; }
    T.push(t); C.push(ecpNum(c)); O.push(ecpNum(o)); H.push(ecpNum(h)); L.push(ecpNum(l)); U.push(ecpNum(u)); W.push(ecpNum(w)); rows.push(row);
  }
  function pick(r, a, b, c2, d) { return ecpHas(r, a) ? r[a] : b && ecpHas(r, b) ? r[b] : c2 && ecpHas(r, c2) ? r[c2] : d && ecpHas(r, d) ? r[d] : undefined; }
  if (ecpIsArr(input)) {
    for (i = 0; i < input.length; i++) {
      var r = input[i];
      if (r === null || r === undefined) { skipped++; continue; }
      if (ecpIsArr(r)) { if (r.length <= 2) one(r[0], r[1], NaN, NaN, NaN, NaN, NaN, r); else one(r[0], r[4], r[1], r[2], r[3], NaN, NaN, r); continue; }
      if (typeof r !== "object") { skipped++; continue; }
      one(pick(r, "time", "t", "timestamp", "date"), pick(r, "value", "close", "c", "price"), pick(r, "open", "o"), pick(r, "high", "h"), pick(r, "low", "l"), pick(r, "upper", "up"), pick(r, "lower", "lo"), r);
    }
  } else if (input && typeof input === "object") {
    var ct = input.t || input.time, cc = input.c || input.value || input.close, co = input.o || input.open, ch = input.h || input.high, cl = input.l || input.low, cu = input.upper || input.up, cw = input.lower || input.lo;
    n = ecpIsArr(ct) ? ct.length : 0;
    for (i = 0; i < n; i++) one(ct[i], cc ? cc[i] : NaN, co ? co[i] : NaN, ch ? ch[i] : NaN, cl ? cl[i] : NaN, cu ? cu[i] : NaN, cw ? cw[i] : NaN, null);
  }
  n = T.length;
  var idx = new Array(n), sorted = true;
  for (i = 0; i < n; i++) { idx[i] = i; if (i && T[i] < T[i - 1]) sorted = false; }
  if (!sorted) idx.sort(function (a, b) { return T[a] - T[b] || a - b; });
  var keep = [];
  for (i = 0; i < n; i++) { if (i + 1 < n && T[idx[i + 1]] === T[idx[i]]) continue; keep.push(idx[i]); }
  n = keep.length;
  var out = { n: n, t: new Float64Array(n), c: new Float64Array(n), o: new Float64Array(n), h: new Float64Array(n), l: new Float64Array(n), up: new Float64Array(n), lo: new Float64Array(n), rows: new Array(n), skipped: skipped, hasOHLC: false, hasBand: false };
  for (i = 0; i < n; i++) {
    var j = keep[i];
    out.t[i] = T[j]; out.c[i] = C[j]; out.o[i] = O[j]; out.h[i] = H[j]; out.l[i] = L[j]; out.up[i] = U[j]; out.lo[i] = W[j]; out.rows[i] = rows[j];
    if (O[j] === O[j] || H[j] === H[j] || L[j] === L[j]) any.o = true;
    if (U[j] === U[j] || W[j] === W[j]) any.u = true;
  }
  out.hasOHLC = any.o; out.hasBand = any.u;
  return out;
}
// The main bar each point belongs to: idx[k] is the index of the last bar at or before point k's time, or -1 for a
// point before the first bar or more than a bar and a half's usual length after the last. Both lists are sorted, so
// one pass does it.
function ecpAlign(pt, pn, bt, bn, step, idx) {
  if (!idx || idx.length < pn) idx = new Int32Array(pn);
  var i = -1, k;
  for (k = 0; k < pn; k++) {
    var t = pt[k];
    while (i + 1 < bn && bt[i + 1] <= t) i++;
    idx[k] = i < 0 || (i === bn - 1 && t > bt[i] + (step || 864e5) * 1.5) ? -1 : i;
  }
  return idx;
}
// A column of a series on the main bars: out[idx[k]] = src[k] (the later of two points on one bar), NaN elsewhere,
// or with carry the last value until the next point.
function ecpSpread(src, idx, pn, bn, carry, out) {
  if (!out || out.length !== bn) out = new Float64Array(bn);
  var i, k;
  for (i = 0; i < bn; i++) out[i] = NaN;
  for (k = 0; k < pn; k++) if (idx[k] >= 0) out[idx[k]] = src[k];
  if (carry) { var last = NaN, seen = false; for (i = 0; i < bn; i++) { if (out[i] === out[i]) { last = out[i]; seen = true; } else if (seen) out[i] = last; } }
  return out;
}

// ======================================================================================================================
// 3. The add-on
// ======================================================================================================================
var ecpAddon = {
  name: "ext",
  setup: function (h) {
    ecpH = h;
    for (var k = 0; k < ECP_WORDS.length; k++) h.words.push(ECP_WORDS[k]);
    // The type the engine knows this file's series and panes by: never offered in a menu, and worked out here.
    h.ind.ecp = { p: {}, own: false, compute: function () { return { lines: [], hist: null, levels: null, fixed: null }; } };
    var wait = ecpPending;
    ecpPending = [];
    for (k = 0; k < wait.length; k++) try { ecpInstall(wait[k]); } catch (e) { ecpWarn(e); }
  },
  make: function (ctx, handle) { return ecpMake(ctx, handle); }
};

function ecpMake(ctx, handle) {
  var h = ecpH, doc = ctx.doc;
  var series = [], panes = [], prims = [], seq = 0, colorSeq = 0, dead = false;
  var mm = [0, 0], scaleSeen = {}, hover = null, downAt = null, markBoxes = [], tipEl = null, tipFor = null;
  var search = null, searchBtn = null;

  function W() { return ctx.W(); }
  function D() { return ctx.D(); }
  function paneOf(key) { var ps = ctx.panes(); for (var k = 0; k < ps.length; k++) if (ps[k].key === key) return ps[k]; return null; }
  function keyOf(paneId) { return paneId === "price" ? "price" : "pane:" + paneId; }
  function findPane(id) { for (var k = 0; k < panes.length; k++) if (panes[k].id === id) return panes[k]; return null; }
  function findSeries(id) { for (var k = 0; k < series.length; k++) if (series[k].id === id) return series[k]; return null; }

  // ---- series ----
  // The columns a type draws from.
  function colsOf(S) { return S.type === "candles" || S.type === "bars" ? ["o", "h", "l", "c"] : S.type === "band" ? ["up", "lo"] : S.type === "markers" ? [] : ["c"]; }
  // Puts a series' points on the main bars again (after its data or the main bars changed).
  function align(S) {
    var d = D(), n = d.n, P = S.pts, cols = colsOf(S), k;
    S.idx = ecpAlign(P.t, P.n, d.t, n, d.step, S.idx);
    S.a = S.a || {}; S.B = S.B || {};
    // A custom series keeps its values (if it has any) for the legend and the scale.
    for (k = 0; k < cols.length; k++) { S.a[cols[k]] = ecpSpread(P[cols[k]], S.idx, P.n, n, S.gaps === "carry", S.a[cols[k]]); S.B[cols[k]] = h.blocks(S.a[cols[k]]); }
    // The bars the series is on: new bars come in new columns, a live one at the end of the same.
    S.alD = d.t; S.alN = n;
    S.colorAt = null;
    if (S.type === "histogram" && P.rows) {
      for (k = 0; k < P.n; k++) if (S.idx[k] >= 0 && P.rows[k] && !ecpIsArr(P.rows[k]) && ecpColor(P.rows[k].color)) { (S.colorAt = S.colorAt || {})[S.idx[k]] = ecpColor(P.rows[k].color); }
    }
    lines(S);
  }
  // The engine's lines of a series: what the legend, the crosshair's readout and the scale read (all hidden from the
  // engine's own drawing; this file draws them).
  function lines(S) {
    var ns = S.scale !== "right", out = [], col = S.color || "";
    function ln(a, name, quiet) { var x = { a: a, B: h.blocks(a), name: name, hide: true, ci: 0 }; if (col) x.color = col; if (ns) x.ns = true; if (quiet) x.nolg = true; out.push(x); }
    if (!S.visible) { S.lines = out; return; }
    if (S.type === "candles" || S.type === "bars") { ln(S.a.o, "open", true); ln(S.a.h, "high", true); ln(S.a.l, "low", true); ln(S.a.c, "close", false); }
    else if (S.type === "band") { ln(S.a.up, "upper", false); ln(S.a.lo, "lower", false); }
    else if (S.type !== "markers" && S.a.c) ln(S.a.c, "value", false);
    S.lines = out;
  }
  // The items handed to the engine: one for each series on the price pane, one for each pane with its series' lines.
  function itemOf(S) {
    if (!S.item) S.item = { spec: { type: "ecp", id: S.id, key: "ecp:" + S.id, color: "" }, R: null, own: false, ext: true, colors: [S.ci] };
    S.item.spec.label = S.name;
    S.item.spec.fmt = S.format;
    S.item.colors[0] = S.color || S.ci;
    S.item.R = { lines: S.lines, hist: null, levels: null, fixed: null };
    return S.item;
  }
  function paneItem(P) {
    if (!P.item) P.item = { spec: { type: "ecp", id: "pane:" + P.id, key: "ecp:pane:" + P.id, color: "" }, R: null, own: true, ext: true, colors: [] };
    var ls = [], names = [], fmt = null, zero = false, k, j;
    P.item.colors = [];
    for (k = 0; k < series.length; k++) {
      var S = series[k];
      if (S.paneId !== P.id || !S.visible || !S.legend) continue;
      names.push(S.name);
      if (fmt === null && S.format != null) fmt = S.format;
      if (S.type === "histogram" && S.scale === "right") zero = true;
      for (j = 0; j < S.lines.length; j++) {
        var x = {}, key;
        for (key in S.lines[j]) x[key] = S.lines[j][key];
        x.ci = P.item.colors.length;
        x.name = S.lines.length > 1 ? S.id + "." + x.name : S.id;
        ls.push(x);
      }
      P.item.colors.push(S.color || S.ci);
    }
    if (!P.item.colors.length) P.item.colors.push(0);
    // The pane's name in its legend; the values after it are its series', in their colours and this order.
    P.item.spec.label = P.title ? (names.length > 1 ? P.title + " (" + names.join(", ") + ")" : P.title) : names.join(", ");
    P.item.spec.fmt = fmt;
    P.item.R = { lines: ls, hist: null, levels: null, fixed: P.fixed || null, zero: zero };
    return P.item;
  }
  // The engine asks for the items after it worked out its own indicators (the hook "inds"): the series on the price
  // pane, then the panes in their order, each put where its place among the panes says.
  function giveItems(inds) {
    var k, d = D();
    // A developer's indicator whose compute() failed says so after its name in the legend.
    for (k = 0; k < inds.length; k++) if (inds[k].R && inds[k].R.err && ecpDefs[inds[k].spec.type]) inds[k].spec.label = ecpDefs[inds[k].spec.type].short + " \u2013 " + W().ecpBroken;
    for (k = 0; k < series.length; k++) if (series[k].alD !== d.t || series[k].alN !== d.n) align(series[k]);
    for (k = 0; k < series.length; k++) if (series[k].paneId === "price" && series[k].visible && series[k].legend) inds.push(itemOf(series[k]));
    for (k = 0; k < panes.length; k++) {
      var P = panes[k], it = paneItem(P);
      if (P.at == null) { inds.push(it); continue; }
      // P.at: its place among the panes under the prices (0 is the first under the price pane).
      var own = 0, j, put = false;
      for (j = 0; j < inds.length; j++) if (inds[j].own) { if (own === P.at) { inds.splice(j, 0, it); put = true; break; } own++; }
      if (!put) inds.push(it);
    }
  }
  function changed() { if (!dead) ctx.reindicate(); }
  // A live bar was added at the end of the chart's columns: the series put on the bars again, their items kept.
  function follow() {
    var d = D(), k, any = false;
    for (k = 0; k < series.length; k++) if (series[k].alD !== d.t || series[k].alN !== d.n) { align(series[k]); any = true; if (series[k].item) { itemOf(series[k]).dpOf = null; } }
    for (k = 0; any && k < panes.length; k++) if (panes[k].item) paneItem(panes[k]).dpOf = null;
  }

  function addSeries(opt) {
    opt = opt || {};
    var type = ECP_TYPES.indexOf(opt.type) >= 0 ? opt.type : "line";
    var id = ecpId(opt.id) || "series" + (++seq);
    if (findSeries(id)) throw new Error("addSeries: there is a series " + id + " already");
    var paneId = "price";
    if (opt.pane && typeof opt.pane === "object" && opt.pane.id) paneId = opt.pane.id;
    else if (typeof opt.pane === "string" && opt.pane !== "price" && opt.pane !== "main") paneId = opt.pane;
    if (paneId === "new" || (paneId !== "price" && !findPane(paneId))) paneId = addPane({ id: paneId === "new" ? "" : paneId, title: "" }).id;
    var S = {
      id: id, type: type, paneId: paneId, scale: opt.scale === "left" || opt.scale === "none" ? opt.scale : "right", name: String(opt.name == null ? id : opt.name).slice(0, 60),
      // Without a colour of its own a series takes the next of the chart's indicator colours, starting past the ones
      // the first indicators take.
      color: ecpColor(opt.color), ci: 3 + colorSeq++, width: ecpOk(+opt.width) ? Math.min(8, Math.max(0.5, +opt.width)) : type === "line" || type === "step" ? 1.5 : 2,
      visible: opt.visible !== false, legend: opt.legend === undefined ? type !== "markers" : opt.legend !== false, format: fmtOf(opt.format), gaps: opt.gaps === "carry" ? "carry" : "break", opt: {}, pts: opt.data && opt.data.skipped >= 0 ? opt.data : ecpPoints(opt.data) /* read already: copyTo */, a: null, B: null, idx: null, lines: [], item: null, M: null, M2: null, alD: null
    };
    styleOf(S, opt);
    series.push(S);
    align(S);
    changed();
    return seriesHandle(S);
  }
  function fmtOf(f) { return typeof f === "function" || f === "price" || f === "2" || f === "big" ? f : ecpOk(+f) && f !== null && f !== "" && f !== true && f !== false ? decimals(Math.max(0, Math.min(10, Math.round(+f)))) : null; }
  function decimals(dp) { return function (v) { return h.fmtNum(v, dp, ctx.o().locale); }; }
  // The options of a series that only change how it is drawn.
  function styleOf(S, opt) {
    var o2 = S.opt, k, cols = ["upColor", "downColor", "fillColor", "lineColor"];
    for (k = 0; k < cols.length; k++) if (opt[cols[k]] !== undefined) o2[cols[k]] = ecpColor(opt[cols[k]]);
    if (opt.base !== undefined) o2.base = ecpNum(opt.base);
    if (opt.shape !== undefined) o2.shape = ECP_SHAPES.indexOf(opt.shape) >= 0 ? opt.shape : "circle";
    if (opt.size !== undefined) o2.size = ecpOk(+opt.size) ? Math.min(24, Math.max(3, +opt.size)) : 8;
    if (opt.tag !== undefined) o2.tag = opt.tag !== false;
    if (opt.draw !== undefined) o2.draw = typeof opt.draw === "function" ? opt.draw : null;
    if (opt.fill !== undefined) o2.fill = opt.fill !== false;
  }
  function seriesHandle(S) {
    var api = {
      id: S.id,
      setData: function (data) { S.pts = ecpPoints(data); S.alD = null; align(S); changed(); return api; },
      // A live point: the same time as the last point replaces it, a newer one is added, an older one is ignored.
      update: function (point) {
        var one = ecpPoints([point]), P = S.pts;
        if (!one.n) return api;
        if (P.n && one.t[0] < P.t[P.n - 1]) return api;
        var grow = !P.n || one.t[0] > P.t[P.n - 1], n = P.n + (grow ? 1 : 0), cols = ["t", "c", "o", "h", "l", "up", "lo"], k;
        for (k = 0; k < cols.length; k++) {
          var a = P[cols[k]];
          if (grow && a.length < n) { var b = new Float64Array(Math.max(16, n + (n >> 1))); b.set(a.subarray(0, P.n)); a = P[cols[k]] = b; }
          a[n - 1] = one[cols[k]][0];
        }
        P.rows[n - 1] = one.rows[0];
        P.n = n;
        // Only the last point moved: put on its bar without going through the others, when the bars are the same.
        var d = D(), i = h.atOrBefore(d.t, d.n, P.t[n - 1]), cs = colsOf(S);
        if (S.alD === d.t && S.alN === d.n && S.idx && S.idx.length >= n && S.gaps !== "carry" && !S.colorAt && i >= 0 && !(i === d.n - 1 && P.t[n - 1] > d.t[i] + d.step * 1.5)) {
          S.idx[n - 1] = i;
          for (k = 0; k < cs.length; k++) { S.a[cs[k]][i] = P[cs[k]][n - 1]; S.B[cs[k]] = h.blocks(S.a[cs[k]]); }
          for (k = 0; k < S.lines.length; k++) S.lines[k].B = h.blocks(S.lines[k].a);
          if (S.item && S.item.R) S.item.dpOf = null;
          ctx.want(true);
        } else { S.alD = null; align(S); changed(); }
        return api;
      },
      setOptions: function (part) {
        part = part || {};
        if (part.name !== undefined) S.name = String(part.name).slice(0, 60);
        if (part.color !== undefined) S.color = ecpColor(part.color);
        if (part.width !== undefined && ecpOk(+part.width)) S.width = Math.min(8, Math.max(0.5, +part.width));
        if (part.format !== undefined) S.format = fmtOf(part.format);
        if (part.scale !== undefined) S.scale = part.scale === "left" || part.scale === "none" ? part.scale : "right";
        if (part.type !== undefined && ECP_TYPES.indexOf(part.type) >= 0) { S.type = part.type; S.alD = null; }
        if (part.gaps !== undefined) { S.gaps = part.gaps === "carry" ? "carry" : "break"; S.alD = null; }
        if (part.visible !== undefined) S.visible = part.visible !== false;
        if (part.legend !== undefined) S.legend = part.legend !== false;
        styleOf(S, part);
        if (S.alD === null) align(S); else lines(S);
        changed();
        return api;
      },
      visible: function (on) { if (on === undefined) return S.visible; S.visible = on !== false; lines(S); changed(); return api; },
      // The points as the chart holds them: [{ time (Unix ms), value }] or with open, high, low, close, or upper, lower.
      getData: function () {
        var out = [], P = S.pts, k;
        for (k = 0; k < P.n; k++) {
          var r = { time: P.t[k] };
          if (S.type === "candles" || S.type === "bars") { r.open = P.o[k]; r.high = P.h[k]; r.low = P.l[k]; r.close = P.c[k]; }
          else if (S.type === "band") { r.upper = P.up[k]; r.lower = P.lo[k]; }
          else if (P.c[k] === P.c[k]) r.value = P.c[k];
          out.push(r);
        }
        return out;
      },
      options: function () { return { id: S.id, type: S.type, pane: S.paneId, scale: S.scale, name: S.name, color: S.color, width: S.width, visible: S.visible }; },
      remove: function () { var i = series.indexOf(S); if (i < 0) return; series.splice(i, 1); changed(); }
    };
    S.handle = api;
    return api;
  }

  // ---- panes ----
  function addPane(opt) {
    opt = opt || {};
    var id = ecpId(opt.id) || "pane" + (++seq);
    if (findPane(id)) throw new Error("addPane: there is a pane " + id + " already");
    var P = { id: id, title: String(opt.title == null ? "" : opt.title).slice(0, 60), wantH: ecpOk(+opt.height) && +opt.height >= 24 ? +opt.height : 0, at: null, fixed: null, collapsed: false, item: null, back: 0 };
    if (ecpIsArr(opt.range) && ecpOk(+opt.range[0]) && ecpOk(+opt.range[1]) && +opt.range[1] > +opt.range[0]) P.fixed = [+opt.range[0], +opt.range[1]];
    panes.push(P);
    changed();
    return paneHandle(P);
  }
  // Gives a pane a height in pixels by its share of the chart (the engine stacks panes by weight).
  function sizePane(P, px) {
    var p = paneOf(keyOf(P.id)), ps = ctx.panes(), avail = ctx.L().timeTop, rest = 0, k;
    if (!p || !(avail > 0) || ps.length < 2) return false;
    px = Math.max(20, Math.min(avail - 60 * (ps.length - 1), px));
    for (k = 0; k < ps.length; k++) if (ps[k] !== p) rest += ps[k].weight;
    p.weight = rest * px / Math.max(1, avail - px);
    return true;
  }
  function paneHandle(P) {
    var api = {
      id: P.id,
      // Its place among the panes under the prices: 0 is the first under the price pane.
      move: function (to) { if (!ecpOk(+to)) return api; P.at = Math.max(0, Math.round(+to)); changed(); return api; },
      index: function () { var ps = ctx.panes(); for (var k = 0; k < ps.length; k++) if (ps[k].key === keyOf(P.id)) return k - 1; return -1; },
      resize: function (px) { if (!ecpOk(+px)) return api; P.collapsed = false; P.wantH = +px; if (sizePane(P, +px)) { P.wantH = 0; ctx.relayout(); } return api; },
      height: function () { var p = paneOf(keyOf(P.id)); return p ? p.h : 0; },
      // Collapsed, a pane is a strip as tall as its legend; opened again it has the height it had.
      collapse: function (on) {
        on = on !== false;
        if (on === P.collapsed) return api;
        var p = paneOf(keyOf(P.id));
        if (on) { P.back = p ? p.h : 0; P.collapsed = true; P.wantH = 24; }
        else { P.collapsed = false; P.wantH = P.back || 120; }
        if (sizePane(P, P.wantH)) { P.wantH = 0; ctx.relayout(); }
        return api;
      },
      collapsed: function () { return P.collapsed; },
      setOptions: function (part) {
        part = part || {};
        if (part.title !== undefined) P.title = String(part.title == null ? "" : part.title).slice(0, 60);
        if (part.range !== undefined) P.fixed = ecpIsArr(part.range) && ecpOk(+part.range[0]) && ecpOk(+part.range[1]) && +part.range[1] > +part.range[0] ? [+part.range[0], +part.range[1]] : null;
        if (part.height !== undefined) api.resize(part.height);
        changed();
        return api;
      },
      series: function () { var out = []; for (var k = 0; k < series.length; k++) if (series[k].paneId === P.id) out.push(series[k].handle); return out; },
      remove: function () {
        var i = panes.indexOf(P);
        if (i < 0) return;
        panes.splice(i, 1);
        for (var k = series.length - 1; k >= 0; k--) if (series[k].paneId === P.id) series.splice(k, 1);
        changed();
      }
    };
    P.handle = api;
    return api;
  }

  // ---- scales ----
  // The scale a series is drawn on in pane p: tf(value) is the pane's own scale value (what the engine's Y() takes).
  // "right" is the pane's scale. "left" and "none" fit the values in view between the legend and the pane's foot.
  function leftRange(p, paneId) {
    var lo = Infinity, hi = -Infinity, k;
    for (k = 0; k < series.length; k++) { var S = series[k]; if (S.paneId === paneId && S.visible && S.scale === "left") { var r = rangeOf(S); if (r[0] < lo) lo = r[0]; if (r[1] > hi) hi = r[1]; } }
    return fit(lo, hi);
  }
  function fit(lo, hi) {
    if (!(hi >= lo) || !ecpOk(lo) || !ecpOk(hi)) return null;
    if (hi === lo) { var pad = Math.abs(hi) * 0.01 || 1; lo -= pad; hi += pad; }
    return [lo, hi];
  }
  // [lowest, highest] of a series over the bars in view.
  function rangeOf(S) {
    var L = ctx.L(), lo = Infinity, hi = -Infinity, cols = S.type === "candles" || S.type === "bars" ? ["l", "h"] : S.type === "band" ? ["lo", "up"] : ["c"], k;
    if (!S.a) return [lo, hi];
    for (k = 0; k < cols.length; k++) if (S.a[cols[k]]) { h.rangeMinMax(S.a[cols[k]], S.B[cols[k]], L.i0, L.i1, mm); if (mm[0] < lo) lo = mm[0]; if (mm[1] > hi) hi = mm[1]; }
    if (S.type === "histogram") { var b = ecpOk(S.opt.base) ? S.opt.base : 0; if (b < lo) lo = b; if (b > hi) hi = b; }
    return [lo, hi];
  }
  // The linear map of an own range [lo, hi] into pane p: u = ka + kb * value.
  function mapOwn(p, r) {
    var mt = Math.min(p.h * 0.34, ctx.legendH(p) + 6), mb = 8;
    mt = Math.max(8, mt);
    var inner = Math.max(8, p.h - mt - mb), K = (p.max - p.min) / p.h;
    return { ka: p.max - (mt + r[1] * inner / (r[1] - r[0])) * K, kb: inner / (r[1] - r[0]) * K, lo: r[0], hi: r[1] };
  }
  function scaleOf(S, p, left) {
    if (S.scale === "right") return p.price ? p.F.f : null;
    var r = S.scale === "left" ? left : fit.apply(null, rangeOf(S));
    if (!r) return false;
    var m = mapOwn(p, r);
    return function (v) { return m.ka + m.kb * v; };
  }
  function ident(v) { return v; }

  // ---- drawing ----
  function colorOf(S) { if (S.color) return S.color; var set = ctx.pal().ind; return set[S.ci % set.length]; }
  function alpha(col, a) { var c = h.rgb(col); return c ? h.rgba(c, a) : col; }
  function fillRuns(c, R, yb, style, step) {
    var P = R.p, b = 0, s, j;
    c.beginPath();
    for (s = 0; s < R.n; s++) {
      var e = R.e[s];
      c.moveTo(P[b], yb);
      c.lineTo(P[b], P[b + 1]);
      for (j = b + 2; j < e; j += 2) { if (step) c.lineTo(P[j], P[j - 1]); c.lineTo(P[j], P[j + 1]); }
      c.lineTo(P[e - 2], yb);
      c.closePath();
      b = e;
    }
    c.fillStyle = style;
    c.fill();
  }
  function paintSeries(S, p, c, left) {
    var tf = scaleOf(S, p, left);
    if (tf === false) return;
    if (tf === null) tf = ident;
    var L = ctx.L(), d = L.dpr, col = colorOf(S), pal = ctx.pal(), i;
    var top = p.top * d, bot = (p.top + p.h) * d, key = "x" + S.id;
    if (S.type === "line" || S.type === "step") { ctx.strokeSegs(ctx.linePts(S.a.c, tf, p, key), col, S.width * d, S.type === "step"); return; }
    if (S.type === "area") {
      var R = ctx.linePts(S.a.c, tf, p, key);
      if (S.opt.fill !== false) fillRuns(c, R, bot, S.opt.fillColor || alpha(col, pal.dark ? 0.22 : 0.14), false);
      ctx.strokeSegs(R, S.opt.lineColor || col, S.width * d);
      return;
    }
    if (S.type === "baseline") {
      var base = S.opt.base, pw = ctx.R(L.plotW), pass;
      if (!ecpOk(base)) for (i = Math.max(0, L.i0); i <= L.i1; i++) if (S.a.c[i] === S.a.c[i]) { base = S.a.c[i]; break; }
      var yb = ecpOk(base) ? ctx.yd(p, tf(base)) : (top + bot) / 2, R2 = ctx.linePts(S.a.c, tf, p, key);
      for (pass = 0; pass < 2; pass++) {
        var cc = pass ? (S.opt.downColor || pal.fall) : (S.opt.upColor || pal.rise);
        c.save();
        c.beginPath();
        if (pass) c.rect(0, yb, pw, Math.max(0, bot - yb)); else c.rect(0, top, pw, Math.max(0, yb - top));
        c.clip();
        if (S.opt.fill !== false) fillRuns(c, R2, yb, alpha(cc, 0.16), false);
        ctx.strokeSegs(R2, cc, S.width * d);
        c.restore();
      }
      ctx.dashH(0, pw, yb, [2 * d, 3 * d], alpha(pal.muted, 0.7));
      return;
    }
    if (S.type === "histogram") { paintHist(S, p, c, tf, col); return; }
    if (S.type === "candles" || S.type === "bars") { paintCandles(S, p, c, tf); return; }
    if (S.type === "band") {
      var A = ctx.linePts(S.a.up, tf, p, key + "u"), B = ctx.linePts(S.a.lo, tf, p, key + "l");
      if (S.opt.fill !== false && A.n === B.n) {
        var b0 = 0, b1 = 0, s, j;
        c.beginPath();
        for (s = 0; s < A.n; s++) {
          var ea = A.e[s], eb = B.e[s];
          c.moveTo(A.p[b0], A.p[b0 + 1]);
          for (j = b0 + 2; j < ea; j += 2) c.lineTo(A.p[j], A.p[j + 1]);
          for (j = eb - 2; j >= b1; j -= 2) c.lineTo(B.p[j], B.p[j + 1]);
          c.closePath();
          b0 = ea; b1 = eb;
        }
        c.fillStyle = S.opt.fillColor || alpha(col, pal.dark ? 0.18 : 0.1);
        c.fill();
      }
      ctx.strokeSegs(A, S.opt.lineColor || col, S.width * d * 0.75);
      ctx.strokeSegs(B, S.opt.lineColor || col, S.width * d * 0.75);
      return;
    }
    if (S.type === "markers") { paintMarkers(S, p, c, tf, col); return; }
    if (S.type === "custom" && S.opt.draw) {
      c.save();
      try {
        c.scale(d, d);
        S.opt.draw(c, papi, { series: S.handle, pane: paneInfo(p), from: Math.max(0, L.i0), to: Math.min(D().n - 1, L.i1), values: S.a.c || null, points: S.pts.rows, barOf: S.idx, color: col, y: function (v) { return ctx.Y(p, tf(v)); } });
      } catch (e) { S.opt.draw = null; ecpWarn("chart series " + S.id + ": draw() failed: ", e); }
      c.restore();
    }
  }
  // A histogram: a bar from the base (0) to each value, in the series' colour, or without one in the rise colour above
  // the base and the fall colour below; zoomed out, each pixel column's largest swing.
  function paintHist(S, p, c, tf, col) {
    var L = ctx.L(), d = L.dpr, view = ctx.view(), spd = L.sp * d, pal = ctx.pal(), a = S.a.c, base = ecpOk(S.opt.base) ? S.opt.base : 0, y0 = Math.round(ctx.yd(p, tf(base)));
    var up = S.color ? col : alpha(S.opt.upColor || pal.rise, 0.8), dn = S.color ? col : alpha(S.opt.downColor || pal.fall, 0.8), w = ctx.lw1(), i, y, pass;
    var i0 = Math.max(0, L.i0 - 1), i1 = Math.min(a.length - 1, L.i1 + 1);
    if (spd < 2) {
      var M = S.M = h.merge(a, a, a, a, i0, i1, view.from, spd, S.M);
      for (pass = 0; pass < 2; pass++) {
        c.fillStyle = pass ? dn : up;
        for (i = 0; i < M.n; i++) {
          var v = Math.abs(M.h[i] - base) >= Math.abs(M.l[i] - base) ? M.h[i] : M.l[i];
          if ((v >= base) === !!pass) continue;
          y = Math.round(ctx.yd(p, tf(v)));
          if (y === y) c.fillRect(M.x[i], Math.min(y, y0), w, Math.max(1, Math.abs(y - y0)));
        }
      }
      return;
    }
    var g = ctx.bodyW(), half = g.body >> 1, CA = S.colorAt;
    for (pass = 0; pass < 2; pass++) {
      c.fillStyle = pass ? dn : up;
      for (i = i0; i <= i1; i++) {
        var x = a[i];
        if (x !== x || (x >= base) === !!pass) continue;
        y = Math.round(ctx.yd(p, tf(x)));
        if (CA && CA[i]) { c.fillStyle = CA[i]; c.fillRect(Math.round((i - view.from) * spd) - half, Math.min(y, y0), Math.max(w, g.body), Math.max(1, Math.abs(y - y0))); c.fillStyle = pass ? dn : up; continue; }
        c.fillRect(Math.round((i - view.from) * spd) - half, Math.min(y, y0), Math.max(w, g.body), Math.max(1, Math.abs(y - y0)));
      }
    }
  }
  // Candles or bars of a series' own open, high, low and close, drawn as the engine draws the main ones: merged into
  // pixel columns when several bars share one, else a wick and a body in whole device pixels.
  function paintCandles(S, p, c, tf) {
    var L = ctx.L(), d = L.dpr, view = ctx.view(), spd = L.sp * d, pal = ctx.pal(), A = S.a, pass, i, k;
    var up = S.opt.upColor || pal.rise, dn = S.opt.downColor || pal.fall, i0 = Math.max(0, L.i0 - 1), i1 = Math.min(A.c.length - 1, L.i1 + 1), w = ctx.lw1();
    if (spd < 3) {
      var M = S.M = h.merge(A.o, A.h, A.l, A.c, i0, i1, view.from, spd, S.M);
      for (pass = 0; pass < 2; pass++) {
        c.fillStyle = pass ? dn : up;
        for (k = 0; k < M.n; k++) {
          if ((M.c[k] >= M.o[k]) === !!pass) continue;
          var yh = Math.floor(ctx.yd(p, tf(M.h[k]))), yl = Math.ceil(ctx.yd(p, tf(M.l[k])));
          if (yh === yh && yl === yl) c.fillRect(M.x[k], yh, w, Math.max(w, yl - yh));
        }
      }
      return;
    }
    var g = ctx.bodyW(), half = g.body >> 1, wh = g.wick >> 1, bars = S.type === "bars";
    for (pass = 0; pass < 2; pass++) {
      c.fillStyle = pass ? dn : up;
      for (i = i0; i <= i1; i++) {
        var cv = A.c[i];
        if (cv !== cv) continue;
        var ov = A.o[i] === A.o[i] ? A.o[i] : cv, hv = A.h[i] === A.h[i] ? Math.max(A.h[i], ov, cv) : Math.max(ov, cv), lv = A.l[i] === A.l[i] ? Math.min(A.l[i], ov, cv) : Math.min(ov, cv);
        if ((cv >= ov) === !!pass) continue;
        var xc = Math.round((i - view.from) * spd), y1 = Math.round(ctx.yd(p, tf(hv))), y2 = Math.round(ctx.yd(p, tf(lv))), yo = Math.round(ctx.yd(p, tf(ov))), yc = Math.round(ctx.yd(p, tf(cv)));
        var bt = Math.min(yo, yc), bb = Math.max(yo, yc);
        if (!(y1 === y1 && y2 === y2 && bt === bt)) continue;
        if (bars) {
          var tw = Math.max(g.wick, half);
          c.fillRect(xc - wh, y1, g.wick, Math.max(g.wick, y2 - y1));
          c.fillRect(xc - wh - tw, yo - wh, tw, g.wick);
          c.fillRect(xc - wh + g.wick, yc - wh, tw, g.wick);
          continue;
        }
        if (bb - bt < g.wick) { bt = Math.round((bt + bb) / 2) - wh; bb = bt + g.wick; }
        c.fillRect(xc - wh, y1, g.wick, Math.max(g.wick, y2 - y1));
        if (g.body > g.wick) c.fillRect(xc - half, bt, g.body, bb - bt);
      }
    }
  }
  // Markers: a shape at each point's value, or above or below its bar. Only those in view are visited (the points are
  // in time order, so the first in view is found by halving), and zoomed out one a pixel column is drawn.
  function paintMarkers(S, p, c, tf, col) {
    var L = ctx.L(), d = L.dpr, P = S.pts, idx = S.idx, n = P.n, lo = 0, hi = n, d0 = D(), lastX = -1e9, k;
    while (lo < hi) { var m = (lo + hi) >> 1; if (idx[m] < L.i0) lo = m + 1; else hi = m; }
    var F = p.price ? p.F.f : ident, size = (S.opt.size || 8) * d, lastLabel = -1e9;
    c.font = ctx.font(11, 600);
    c.textAlign = "center";
    for (k = lo; k < n && idx[k] <= L.i1; k++) {
      var i = idx[k], row = P.rows[k] || {}, x = ctx.R(ctx.X(i));
      if (i < 0) continue;
      if (x - lastX < 2 * d && L.sp < 2) continue;
      var pos = row.position === "above" || row.position === "below" || row.position === "at" || row.position === "top" || row.position === "bottom" ? row.position : P.c[k] === P.c[k] ? "at" : "above", y;
      if (pos === "at") { if (P.c[k] !== P.c[k]) continue; y = ctx.yd(p, tf(P.c[k])); }
      else if (pos === "top" || pos === "bottom" || !p.price) y = pos === "above" || pos === "top" ? (p.top + ctx.legendH(p) + 12) * d : (p.top + p.h - 12) * d;
      else { var ref = pos === "above" ? d0.h[i] : d0.l[i]; if (ref !== ref) continue; y = ctx.yd(p, F(ref)) + (pos === "above" ? -1 : 1) * (size + 4 * d); }
      if (y !== y) continue;
      var sh = ECP_SHAPES.indexOf(row.shape) >= 0 ? row.shape : S.opt.shape || (pos === "below" ? "arrowUp" : pos === "above" ? "arrowDown" : pos === "bottom" ? "square" : "circle"), cc = ecpColor(row.color) || col, r = (ecpOk(+row.size) ? Math.min(24, Math.max(3, +row.size)) * d : size) / 2;
      c.fillStyle = cc;
      c.beginPath();
      if (sh === "circle") c.arc(x, y, r, 0, 2 * Math.PI);
      else if (sh === "square") c.rect(x - r, y - r, 2 * r, 2 * r);
      else if (sh === "diamond") { c.moveTo(x, y - r * 1.2); c.lineTo(x + r * 1.2, y); c.lineTo(x, y + r * 1.2); c.lineTo(x - r * 1.2, y); c.closePath(); }
      else if (sh === "arrowUp") { c.moveTo(x, y - r * 1.2); c.lineTo(x + r * 1.2, y + r); c.lineTo(x - r * 1.2, y + r); c.closePath(); }
      else { c.moveTo(x, y + r * 1.2); c.lineTo(x + r * 1.2, y - r); c.lineTo(x - r * 1.2, y - r); c.closePath(); }
      c.fill();
      var label = row.label == null ? "" : String(row.label).slice(0, 12);
      // A letter on the marker, where the one before leaves it room.
      if (label && x - lastLabel >= 14 * d) { lastLabel = x; c.textBaseline = pos === "below" || pos === "top" ? "top" : "bottom"; c.fillText(label, x, pos === "below" || pos === "top" ? y + r + 3 * d : y - r - 3 * d); }
      if (markBoxes.length < 600) markBoxes.push({ x: x / d, y: y / d, r: Math.max(8, r / d + 3), S: S, k: k, i: i });
      lastX = x;
    }
  }
  // The labels of a pane's left scale: at its left edge, each on a patch of the background so that it reads over what is
  // drawn there.
  function paintLeft(p, c, left) {
    var L = ctx.L(), d = L.dpr, pal = ctx.pal(), m = mapOwn(p, left), T = h.niceTicks(m.lo, m.hi, Math.max(2, Math.min(8, Math.floor(p.h / 44)))), k;
    var dp = Math.min(8, h.decimalsOf(T.step));
    c.font = ctx.font(11);
    c.textBaseline = "middle";
    c.textAlign = "left";
    for (k = 0; k < T.ticks.length; k++) {
      var y = ctx.yd(p, m.ka + m.kb * T.ticks[k]);
      if (!(y > (p.top + ctx.legendH(p) + 8) * d && y < (p.top + p.h - 8) * d)) continue;
      var text = h.fmtNum(T.ticks[k], dp, ctx.o().locale), tw = ctx.textW(text, 11) * d;
      c.fillStyle = alpha(pal.bg, 0.82);
      c.fillRect(2 * d, Math.round(y - 8 * d), tw + 8 * d, 16 * d);
      c.fillStyle = pal.muted;
      c.fillText(text, 6 * d, Math.round(y));
    }
  }

  // ---- primitives ----
  // The helpers a primitive (and a custom series) draws with: everything in CSS pixels of the chart's stage.
  function paneInfo(p) { var L = ctx.L(); return { id: p.price ? "price" : p.key.replace(/^pane:/, ""), top: p.top, left: 0, width: L.plotW, height: p.h }; }
  function paneFor(id) { return paneOf(id == null || id === "price" || id === "main" ? "price" : findPane(id) ? "pane:" + id : id); }
  var papi = {
    timeToX: function (t) { t = ecpTime(t); var i = ctx.indexAtTime(t); return ecpOk(i) ? ctx.X(i) : NaN; },
    xToTime: function (x) { return ctx.timeAt(ctx.idxAt(x)); },
    indexToX: function (i) { return ctx.X(i); },
    xToIndex: function (x) { return ctx.idxAt(x); },
    // The index of the bar a time falls in (the last bar at or before it), or -1.
    barIndex: function (t) { var d = D(); return h.atOrBefore(d.t, d.n, ecpTime(t)); },
    priceToY: function (price, pane) { var p = paneFor(pane); return p ? ctx.Y(p, p.price && p.F ? p.F.f(price) : price) : NaN; },
    yToPrice: function (y, pane) { var p = pane === undefined ? ctx.paneAt(y) : paneFor(pane); return p ? (p.price && p.F ? p.F.g(ctx.U(p, y)) : ctx.U(p, y)) : NaN; },
    bar: function (i) { var d = D(); i = Math.round(i); return i >= 0 && i < d.n ? { index: i, time: d.t[i], open: d.o[i], high: d.h[i], low: d.l[i], close: d.c[i], volume: d.v[i] } : null; },
    bars: function () { return D().n; },
    visible: function () { var L = ctx.L(), v = ctx.view(), d = D(); return { from: Math.max(0, L.i0), to: Math.min(d.n - 1, L.i1), fromIndex: v.from, toIndex: v.to, barWidth: L.sp }; },
    pane: function (id) { var p = paneFor(id); return p ? paneInfo(p) : null; },
    size: function () { var L = ctx.L(); return { width: L.W, height: L.H, plotWidth: L.plotW, plotHeight: L.timeTop }; },
    pixelRatio: function () { return ctx.L().dpr; },
    colors: function () { var p = ctx.pal(); return { background: p.bg, text: p.ink, muted: p.muted, grid: p.line, up: p.rise, down: p.fall, accent: p.accent, dark: p.dark }; },
    redraw: function () { ctx.want(true); }
  };
  function broke(P, what, e) { P[what] = null; ecpWarn("chart primitive: " + what + "() failed: ", e); }
  function attach(def) {
    if (!def || typeof def !== "object") throw new Error("attach: a primitive is an object with draw(ctx, api)");
    var P = { def: def, pane: def.pane == null ? "price" : def.pane, draw: typeof def.draw === "function" ? def.draw : null, drawOver: typeof def.drawOver === "function" ? def.drawOver : null,
      hitTest: typeof def.hitTest === "function" ? def.hitTest : null, onClick: typeof def.onClick === "function" ? def.onClick : null, onHover: typeof def.onHover === "function" ? def.onHover : null,
      autoscale: typeof def.autoscale === "function" ? def.autoscale : null, axisLabels: typeof def.axisLabels === "function" ? def.axisLabels : null };
    prims.push(P);
    ctx.want(true);
    var api = { redraw: function () { ctx.want(true); return api; }, detach: function () { var i = prims.indexOf(P); if (i >= 0) prims.splice(i, 1); if (hover && hover.P === P) hover = null; ctx.want(true); } };
    P.handle = api;
    return api;
  }
  // The canvas a drawing is handed: in the chart's own pixels, with plain settings, whatever was drawn before.
  function plain(c, d) {
    c.scale(d, d);
    c.textAlign = "left"; c.textBaseline = "alphabetic"; c.font = "10px sans-serif";
    c.fillStyle = c.strokeStyle = "#000"; c.lineWidth = 1; c.lineJoin = "miter"; c.lineCap = "butt"; c.globalAlpha = 1;
    if (c.setLineDash) c.setLineDash([]);
  }
  function call(P, what, a, b) { try { return P[what].call(P.def, a, b); } catch (e) { broke(P, what, e); return null; } }
  // The primitive under a point, newest first: { P, hit } or null.
  function primAt(pt) {
    for (var k = prims.length - 1; k >= 0; k--) if (prims[k].hitTest) { var r = call(prims[k], "hitTest", pt.x, pt.y); if (r) return { P: prims[k], hit: r }; }
    return null;
  }

  // ---- what is under a point: for the click event ----
  function markerAt(pt) {
    for (var k = markBoxes.length - 1; k >= 0; k--) { var b = markBoxes[k]; if (Math.abs(b.x - pt.x) <= b.r && Math.abs(b.y - pt.y) <= b.r) return b; }
    return null;
  }
  function seriesAt(pt, p, i) {
    var best = null, bd = 9, left = null, k;
    for (k = series.length - 1; k >= 0; k--) {
      var S = series[k];
      if (!S.visible || keyOf(S.paneId) !== p.key || S.type === "markers" || S.type === "custom" || !S.a) continue;
      if (S.scale === "left" && !left) left = leftRange(p, S.paneId);
      var tf = scaleOf(S, p, left);
      if (tf === false) continue;
      if (tf === null) tf = ident;
      var dist = 99, v = NaN;
      if (S.type === "candles" || S.type === "bars") { var y1 = ctx.Y(p, tf(S.a.h[i])), y2 = ctx.Y(p, tf(S.a.l[i])); v = S.a.c[i]; if (pt.y >= y1 - 3 && pt.y <= y2 + 3) dist = 0; }
      else if (S.type === "band") { var ya = ctx.Y(p, tf(S.a.up[i])), yb = ctx.Y(p, tf(S.a.lo[i])); v = S.a.up[i]; if (pt.y >= ya - 3 && pt.y <= yb + 3) dist = 0; }
      else if (S.type === "histogram") { var yv = ctx.Y(p, tf(S.a.c[i])), yz = ctx.Y(p, tf(ecpOk(S.opt.base) ? S.opt.base : 0)); v = S.a.c[i]; if (pt.y >= Math.min(yv, yz) - 3 && pt.y <= Math.max(yv, yz) + 3) dist = 0; }
      else { v = S.a.c[i]; dist = Math.abs(ctx.Y(p, tf(v)) - pt.y); }
      if (dist < bd) { bd = dist; best = { S: S, value: v }; }
    }
    return best;
  }
  // What a click (or the Enter key at the crosshair) at pt hit, as the "click" event carries it.
  function clickInfo(pt, how) {
    var z = ctx.zoneAt(pt), d = D(), out = { x: pt.x, y: pt.y, by: how, area: z ? z.k : "", pane: z && z.p ? (z.p.price ? "price" : z.p.key.replace(/^pane:/, "")) : null, index: -1, time: null, price: null, hit: { kind: "none" } };
    if (!z || z.k === "time" || !d.n) { if (z && z.k === "time" && d.n) { out.time = ctx.timeAt(ctx.idxAt(pt.x)); } return out; }
    var p = z.p;
    out.price = p.price && p.F ? p.F.g(ctx.U(p, pt.y)) : ctx.U(p, pt.y);
    if (z.k !== "plot") return out;
    var i = Math.max(0, Math.min(d.n - 1, Math.round(ctx.idxAt(pt.x))));
    out.index = i; out.time = d.t[i];
    var pr = primAt(pt), mk, dh, sr, mi;
    if (pr) { out.hit = { kind: "primitive", primitive: pr.P.handle, detail: pr.hit }; out.prim = pr; return out; }
    if ((mk = markerAt(pt))) { out.hit = { kind: "marker", series: mk.S.id, point: mk.S.pts.rows[mk.k] || null, time: mk.S.pts.t[mk.k] }; return out; }
    if (p.price && (mi = ctx.markHit(pt)) >= 0) { out.hit = { kind: "marker", series: null, index: mi, time: d.t[mi] }; return out; }
    try { dh = ctx.drawHit(pt); } catch (e) { dh = null; }
    if (dh && dh.dr) { out.hit = { kind: "drawing", id: dh.dr.id, type: dh.dr.type }; return out; }
    if ((sr = seriesAt(pt, p, i))) { out.hit = { kind: "series", series: sr.S.id, value: sr.value === sr.value ? sr.value : null }; return out; }
    if (p.price && d.c[i] === d.c[i]) {
      var yh = ctx.Y(p, p.F.f(d.h[i])), yl = ctx.Y(p, p.F.f(d.l[i])), yc = ctx.Y(p, p.F.f(d.c[i]));
      if ((d.hasOHLC && pt.y >= yh - 4 && pt.y <= yl + 4) || Math.abs(pt.y - yc) <= 8) out.hit = { kind: "bar", index: i, time: d.t[i], open: d.o[i], high: d.h[i], low: d.l[i], close: d.c[i] };
    }
    return out;
  }
  function click(pt, how) {
    var info = clickInfo(pt, how), pr = info.prim;
    delete info.prim;
    if (pr && pr.P.onClick) call(pr.P, "onClick", pr.hit, info);
    ctx.emit("click", info);
  }
  // A click is a press let go where it began, on the chart's canvas (not on a button, a legend or a line between panes).
  ctx.on(ctx.stage, "click", function (e) {
    if (dead || !downAt || downAt.used) return;
    var t = e.target, pt = ctx.local(e);
    if (t !== ctx.stage && !(t && /^canvas$/i.test(t.tagName || ""))) return;
    if (Math.abs(pt.x - downAt.x) > 5 || Math.abs(pt.y - downAt.y) > 5) return;
    downAt.used = true;
    click(pt, downAt.touch ? "touch" : "mouse");
  });

  // ---- the tip of a marker ----
  function tip(b) {
    if (!b) { if (tipEl) tipEl.hidden = true; tipFor = null; return; }
    var row = b.S.pts.rows[b.k] || {}, text = row.text == null ? "" : String(row.text).slice(0, 300);
    if (!text) { tip(null); return; }
    if (!tipEl) { tipEl = ctx.mk("div", "ec-tip ecp-tip", ctx.stage); ctx.attr(tipEl, "role", "status"); }
    if (tipFor !== row) { tipEl.textContent = text; tipFor = row; }
    var L = ctx.L(), right = b.x > L.plotW * 0.6;
    tipEl.hidden = false;
    tipEl.style.left = right ? "" : Math.round(b.x + 12) + "px";
    tipEl.style.right = right ? Math.round(L.W - b.x + 12) + "px" : "";
    tipEl.style.top = Math.round(Math.max(4, Math.min(L.timeTop - 40, b.y - 14))) + "px";
  }
  // The markers on bar i (for the keyboard's and a finger's crosshair, which has no pointer to hover with).
  function tipAtBar(i) {
    for (var k = markBoxes.length - 1; k >= 0; k--) if (markBoxes[k].i === i && markBoxes[k].S.pts.rows[markBoxes[k].k] && markBoxes[k].S.pts.rows[markBoxes[k].k].text) { tip(markBoxes[k]); return; }
    tip(null);
  }

  // ---- the symbol search ----
  // setSearch(fn, opt): fn(query, done) answers done(items) or returns a promise or a list; an item is { symbol, name?,
  // description?, exchange?, type? } or a text. opt.onPick(item) is called with the reader's choice. null takes the
  // search out of the toolbar.
  function setSearch(fn, opt) {
    search = typeof fn === "function" ? { fn: fn, onPick: opt && typeof opt.onPick === "function" ? opt.onPick : null, seq: 0 } : null;
    ctx.rebuildToolbar();
  }
  function searchBox() {
    var Wd = W(), uid = ctx.uid + "-ss", box = ctx.mk("div", "ecp-search"), S = search, items = [], active = -1, timer = 0;
    ctx.attr(box, "role", "dialog");
    ctx.attr(box, "aria-label", Wd.ecpSymbolTip);
    var input = ctx.mk("input", "ecp-search-in", box);
    input.type = "text";
    input.maxLength = 80;
    ctx.attr(input, "role", "combobox");
    ctx.attr(input, "aria-label", Wd.ecpSymbolTip);
    ctx.attr(input, "aria-autocomplete", "list");
    ctx.attr(input, "aria-expanded", "false");
    ctx.attr(input, "aria-controls", uid + "-l");
    ctx.attr(input, "autocomplete", "off");
    ctx.attr(input, "autocapitalize", "characters");
    ctx.attr(input, "spellcheck", "false");
    ctx.attr(input, "placeholder", Wd.ecpSearchHint);
    ctx.attr(input, "data-ec-item", "1");
    var list = ctx.mk("div", "ecp-search-list", box);
    list.id = uid + "-l";
    ctx.attr(list, "role", "listbox");
    ctx.attr(list, "aria-label", Wd.ecpSymbolTip);
    var status = ctx.mk("p", "ecp-search-st", box);
    ctx.attr(status, "role", "status");
    function say(text) { status.textContent = text; status.hidden = !text; }
    function mark(n) {
      for (var k = 0; k < list.childNodes.length; k++) { var o2 = list.childNodes[k], on = k === n; ctx.attr(o2, "aria-selected", on ? "true" : "false"); o2.classList[on ? "add" : "remove"]("ecp-on"); }
      active = n;
      ctx.attr(input, "aria-activedescendant", n >= 0 && list.childNodes[n] ? list.childNodes[n].id : null);
      if (n >= 0 && list.childNodes[n] && list.childNodes[n].scrollIntoView) try { list.childNodes[n].scrollIntoView({ block: "nearest" }); } catch (e) { /* an old browser */ }
    }
    function pick(n) {
      var it = items[n];
      if (!it) return;
      ctx.closeMenu(true);
      ctx.announce(h.fill(Wd.ecpPicked, { name: it.symbol }));
      if (S && S.onPick) try { S.onPick(it.raw); } catch (e) { ecpWarn(e); }
      ctx.emit("symbolPick", it.raw);
    }
    function show(got) {
      var k;
      while (list.firstChild) list.removeChild(list.firstChild);
      items = [];
      for (k = 0; got && k < got.length && items.length < 50; k++) {
        var g = got[k], sym = typeof g === "string" ? g : g && (g.symbol || g.ticker || g.name);
        if (!sym) continue;
        var it = { symbol: String(sym).slice(0, 60), name: g && typeof g === "object" ? String(g.description || g.full_name || (g.name !== sym ? g.name : "") || "").slice(0, 120) : "", note: g && typeof g === "object" ? [g.exchange, g.type].filter(function (x) { return typeof x === "string" && x; }).join(" \u00b7 ").slice(0, 60) : "", raw: g };
        items.push(it);
        (function (n, it2) {
          var o2 = ctx.mk("div", "ecp-opt", list);
          o2.id = uid + "-o" + n;
          ctx.attr(o2, "role", "option");
          ctx.attr(o2, "aria-selected", "false");
          ctx.mk("span", "ecp-opt-s", o2).textContent = it2.symbol;
          if (it2.name) ctx.mk("span", "ecp-opt-n", o2).textContent = it2.name;
          if (it2.note) ctx.mk("span", "ecp-opt-x", o2).textContent = it2.note;
          ctx.on(o2, "click", function () { pick(n); });
          // A press on a result must not take the focus from the box before the click arrives.
          ctx.on(o2, "pointerdown", function (e) { if (e.preventDefault) e.preventDefault(); });
        })(items.length - 1, it);
      }
      ctx.attr(input, "aria-expanded", items.length ? "true" : "false");
      mark(items.length ? 0 : -1);
      say(items.length ? "" : Wd.ecpNoMatch);
      if (items.length) ctx.announce(h.fill(Wd.ecpFound, { count: h.fmtNum(items.length, 0, ctx.o().locale) }));
    }
    function run() {
      if (!S) return;
      var q = String(input.value || "").trim().slice(0, 80), my = ++S.seq, done = false;
      say(Wd.ecpSearching);
      function ok(got) { if (done || my !== S.seq || dead) return; done = true; show(ecpIsArr(got) ? got : got && ecpIsArr(got.items) ? got.items : []); }
      function bad() { if (done || my !== S.seq || dead) return; done = true; show([]); say(Wd.ecpSearchFail); }
      var r;
      try { r = S.fn(q, ok, bad); } catch (e) { bad(); return; }
      if (r && typeof r.then === "function") r.then(ok, bad);
      else if (ecpIsArr(r)) ok(r);
    }
    ctx.on(input, "input", function () { clearTimeout(timer); timer = setTimeout(run, 180); });
    ctx.on(input, "keydown", function (e) {
      var k = e.key, n = items.length;
      if (k === "ArrowDown" || k === "ArrowUp") { e.preventDefault(); e.stopPropagation(); if (n) mark((active + (k === "ArrowDown" ? 1 : -1) + n) % n); }
      else if (k === "Home" || k === "End") { e.stopPropagation(); }
      else if (k === "Enter") { e.preventDefault(); if (active >= 0) pick(active); else { clearTimeout(timer); run(); } }
    });
    box.ecOnClose = function () { clearTimeout(timer); if (S) S.seq++; };
    // The list as it is before anything is typed: what the page offers for an empty search.
    run();
    return box;
  }

  // ---- the price range of a pane ----
  function rangeNow(p) { return p.price && p.F ? { min: p.F.g(p.min), max: p.F.g(p.max) } : { min: p.min, max: p.max }; }
  function getPriceRange(pane) { var p = paneFor(pane); if (!p) return null; var r = rangeNow(p); return { pane: p.price ? "price" : p.key.replace(/^pane:/, ""), min: r.min, max: r.max, auto: !!p.auto }; }
  // setPriceRange({ min, max }, pane) fixes a pane's scale; null (or auto: true) lets the chart fit it again.
  function setPriceRange(r, pane) {
    var p = paneFor(pane);
    if (!p) return false;
    if (!r || r.auto === true) p.auto = true;
    else {
      var lo = +r.min, hi = +r.max;
      if (!ecpOk(lo) || !ecpOk(hi) || !(hi > lo)) return false;
      if (p.price) {
        // The prices are turned into the scale's own values (powers of ten on a log scale). A scale not drawn yet, or
        // chosen since the last frame, is drawn first, as a kept layout does: read by the scale before it, 100 to 500
        // on a log scale were ten to the power 100 to 500, past every number.
        var was = p.F ? p.mode : null, F = ctx.scaleOf(p);
        // (The frame may lay the panes out anew: the pane is found again.)
        if (was !== p.mode) { ctx.flush(); p = paneFor(pane) || p; F = p.F || F; }
        lo = F.f(lo); hi = F.f(hi);
        if (!ecpOk(lo) || !ecpOk(hi)) return false;
      }
      p.auto = false; p.min = lo; p.max = hi;
      ctx.fitRange(p);
    }
    ctx.want(true);
    ctx.refreshToolbar();
    return true;
  }

  // ---- what the library's chart gets ----
  var X = {
    addSeries: addSeries, addPane: addPane, attach: attach, api: papi,
    series: function () { var out = []; for (var k = 0; k < series.length; k++) out.push(series[k].handle); return out; },
    panes: function () { var out = []; for (var k = 0; k < panes.length; k++) out.push(panes[k].handle); return out; },
    getSeries: function (id) { var S = findSeries(id); return S ? S.handle : null; },
    getPane: function (id) { var P = findPane(id); return P ? P.handle : null; },
    getPriceRange: getPriceRange, setPriceRange: setPriceRange, setSearch: setSearch,
    // The indicators worked out again: after one was registered or taken out, a chart that holds it must not keep
    // figures of an indicator the engine no longer knows.
    refresh: changed,
    // On a narrow chart the Symbol button is in the "…" menu, whose button the search then opens at.
    openSearch: function () { if (searchBtn) ctx.toggleMenu(searchBtn.hidden && ctx.TB().more ? ctx.TB().more : searchBtn, searchBox); },
    clickAt: function (x, y) { click({ x: +x, y: +y }, "code"); }
  };
  handle.ext = X;

  // ---- the hooks the engine calls ----
  return {
    // A shared picture is drawn by a second chart: the same panes, series and primitives there (their pictures alone).
    copyTo: function (ch) {
      var y = ch.ext, k, p, S, x, q;
      for (k = 0; k < panes.length; k++) { p = y.addPane({ id: panes[k].id, title: panes[k].title, range: panes[k].fixed }); if (panes[k].at != null) p.move(panes[k].at); }
      for (k = 0; k < series.length; k++) {
        S = series[k]; x = { pane: S.paneId, data: S.pts };
        for (q in S.opt) x[q] = S.opt[q];
        for (q in { id: 1, type: 1, scale: 1, name: 1, width: 1, visible: 1, legend: 1, gaps: 1, format: 1 }) x[q] = S[q];
        x.color = colorOf(S);
        y.addSeries(x);
      }
      for (k = 0; k < prims.length; k++) { p = prims[k].def; y.attach({ pane: prims[k].pane, draw: p.draw && p.draw.bind(p), drawOver: p.drawOver && p.drawOver.bind(p), autoscale: p.autoscale && p.autoscale.bind(p), axisLabels: p.axisLabels && p.axisLabels.bind(p) }); }
    },
    inds: function (inds) { giveItems(inds); },
    data: function (how) { if (how === "add") follow(); },
    // The price pane's scale also holds what a primitive says it needs.
    range: function (p, i0, i1) {
      var lo = Infinity, hi = -Infinity, k;
      for (k = 0; k < prims.length; k++) if (prims[k].autoscale && (prims[k].pane === "price" || prims[k].pane === "main")) {
        var r = call(prims[k], "autoscale", i0, i1);
        if (r && ecpOk(+r[0]) && ecpOk(+r[1])) { lo = Math.min(lo, +r[0], +r[1]); hi = Math.max(hi, +r[0], +r[1]); }
        else if (r && ecpOk(+r.min) && ecpOk(+r.max)) { lo = Math.min(lo, +r.min); hi = Math.max(hi, +r.max); }
      }
      return hi >= lo ? [lo, hi] : null;
    },
    // Called for each pane when its scale is worked out: the last value of each series on the price pane's own scale
    // as a tag on the axis, a primitive's labels, a pane's wanted height, and the "scale" event.
    tags: function (p, list) {
      var k, d = D(), pal = ctx.pal();
      if (p.price) {
        for (k = 0; k < series.length; k++) {
          var S = series[k];
          if (S.paneId !== "price" || !S.visible || S.scale !== "right" || S.opt.tag === false || !S.a || !S.a.c || S.type === "markers" || S.type === "band") continue;
          var li = -1, i;
          for (i = d.n - 1; i >= 0 && i > d.n - 400; i--) if (S.a.c[i] === S.a.c[i]) { li = i; break; }
          if (li < 0) continue;
          var col = colorOf(S), y = ctx.Y(p, p.F.f(S.a.c[li]));
          if (y === y) list.push({ y: y, text: typeof S.format === "function" ? String(S.format(S.a.c[li])) : ctx.priceText(S.a.c[li]), bg: col, fg: h.textOn(h.rgb(col) || [0, 0, 0, 1]) });
        }
      }
      for (k = 0; k < prims.length; k++) if (prims[k].axisLabels && paneFor(prims[k].pane) === p) {
        var ls = call(prims[k], "axisLabels", papi);
        for (var j = 0; ecpIsArr(ls) && j < ls.length && j < 20; j++) {
          var lb = ls[j], yy = lb ? papi.priceToY(+lb.price, prims[k].pane) : NaN, bg = ecpColor(lb && lb.color) || pal.accent;
          if (yy === yy && yy >= p.top && yy <= p.top + p.h) list.push({ y: yy, text: String(lb.text == null ? ctx.priceText(+lb.price) : lb.text).slice(0, 24), bg: bg, fg: h.textOn(h.rgb(bg) || [0, 0, 0, 1]) });
        }
      }
      // A pane's wanted height (addPane({ height }), resize() or collapse() before the chart had a size).
      var P = p.price ? null : findPane(p.key.replace(/^pane:/, ""));
      if (P && P.wantH && ctx.L().timeTop > 0) { var px = P.wantH; P.wantH = 0; if (Math.abs(p.h - px) > 1 && sizePane(P, px)) ctx.relayout(); }
      // The scale as it now is, sent when it changed.
      var seen = scaleSeen[p.key], r = rangeNow(p);
      if (!seen || seen.min !== r.min || seen.max !== r.max || seen.auto !== !!p.auto) {
        var first = !seen, was = seen && seen.auto;
        scaleSeen[p.key] = { min: r.min, max: r.max, auto: !!p.auto };
        if (!first) ctx.emit("scale", { pane: p.price ? "price" : p.key.replace(/^pane:/, ""), min: r.min, max: r.max, auto: !!p.auto });
        // A scale a person just took hold of (the wheel on the axis, a drag of it) is said once it rests.
        if (!first && was && !p.auto) ctx.announce(h.fill(W().ecpScaleSay, { min: p.price ? ctx.priceText(r.min) : h.fmtNum(r.min, 2, ctx.o().locale), max: p.price ? ctx.priceText(r.max) : h.fmtNum(r.max, 2, ctx.o().locale) }));
      }
    },
    // The price pane is drawn first: the markers' places are found again with each frame.
    under: function () { markBoxes.length = 0; },
    paint: function (p, c) {
      var k, paneId = p.price ? "price" : p.key.replace(/^pane:/, ""), d = ctx.L().dpr;
      var left = leftRange(p, paneId); // null without a series on a scale of its own
      for (k = 0; k < series.length; k++) {
        var S = series[k];
        if (S.paneId !== paneId || !S.visible || !S.a) continue;
        c.save();
        try { paintSeries(S, p, c, left); } catch (e) { ecpWarn("chart series " + S.id + ": ", e); S.visible = false; }
        c.restore();
      }
      if (left) paintLeft(p, c, left);
      for (k = 0; k < prims.length; k++) if (prims[k].draw && paneFor(prims[k].pane) === p) {
        c.save();
        plain(c, d);
        call(prims[k], "draw", c, papi);
        c.restore();
      }
    },
    // For the 3D view (src/chart-ind3d.js): the series of one of the items of giveItems(). What a page draws with its own code stays on the flat chart.
    ink: function (x) {
      for (var k = 0; k < series.length; k++) {
        var S = series[k];
        if (x.after && S.visible && S.a && S.type !== "custom" && x.it.spec.id === (S.paneId === "price" ? S.id : "pane:" + S.paneId)) paintSeries(S, x.p, x.c, leftRange(x.p, S.paneId));
      }
    },
    // What the 3D view leaves out: such a chart opens flat (src/chart-fits3d.js).
    only2d: function () { return prims.length || series.some(function (S) { return S.type === "custom"; }); },
    over: function (c) {
      var d = ctx.L().dpr, k;
      for (k = 0; k < prims.length; k++) if (prims[k].drawOver) {
        c.save();
        plain(c, d);
        call(prims[k], "drawOver", c, papi);
        c.restore();
      }
    },
    // A press is never taken: it is remembered, and the click that follows it where it began is the "click" event.
    down: function (pt, z, e, touch) { downAt = { x: pt.x, y: pt.y, touch: !!touch, used: false }; return false; },
    hover: function (pt) {
      var b = markerAt(pt);
      tip(b);
      var pr = prims.length ? primAt(pt) : null, P = pr ? pr.P : null;
      if ((hover ? hover.P : null) !== P || (pr && hover && hover.hit !== pr.hit && typeof pr.hit !== "object")) {
        if (hover && hover.P.onHover) call(hover.P, "onHover", null, papi);
        if (pr && P.onHover) call(P, "onHover", pr.hit, papi);
      }
      hover = pr;
      return pr || b ? "ec-move" : "";
    },
    key: function (e) {
      // Enter at the keyboard's crosshair is a click on that bar's close.
      if (e.key !== "Enter" || e.ctrlKey || e.metaKey || e.shiftKey || ctx.busy()) return false; // busy: Enter places a point
      var cr = ctx.cross(), d = D(), p = paneOf("price");
      if (!cr || !cr.on || cr.i < 0 || cr.i >= d.n || !p || !p.F || d.c[cr.i] !== d.c[cr.i]) return false;
      click({ x: ctx.X(cr.i), y: ctx.Y(p, p.F.f(d.c[cr.i])) }, "key");
      return false;
    },
    toolbar: function (group, list) {
      searchBtn = null;
      if (!search) return;
      var Wd = W();
      // The market comes first in the toolbar, in a group of its own.
      group = ctx.mk("div", "ec-tb-group");
      ctx.bar.insertBefore(group, ctx.bar.firstChild);
      searchBtn = ctx.btn(group, "ec-menu-btn ecp-sym", Wd.ecpSymbol, Wd.ecpSymbolTip, function () { ctx.toggleMenu(searchBtn, searchBox); });
      ctx.icon("caret", searchBtn);
      ctx.attr(searchBtn, "aria-haspopup", "dialog");
      ctx.attr(searchBtn, "aria-expanded", "false");
      list.push(searchBtn);
    },
    more: function (box, sub) { if (search && searchBtn && searchBtn.hidden) sub(W().ecpSymbolTip, "", searchBox); },
    commands: function (add) { if (search) add("ecpSearch", "", W().ecpSymbolTip, function () { X.openSearch(); }); },
    table: function (t, b, stop) {
      // A column for each series with values, after the engine's own: the heading its name, the cells its values.
      var head = t.childNodes[1] && t.childNodes[1].childNodes[0], body = t.childNodes[2], k, i, r = 0;
      if (!head || !body) return;
      for (k = 0; k < series.length; k++) {
        var S = series[k];
        if (!S.visible || !S.a || !S.lines.length) continue;
        var cols = S.type === "band" ? [["up", S.name + " \u2191"], ["lo", S.name + " \u2193"]] : [["c", S.name]];
        for (var q = 0; q < cols.length; q++) {
          var th = ctx.mk("th", "ec-num", head), a = S.a[cols[q][0]];
          ctx.attr(th, "scope", "col");
          th.textContent = cols[q][1];
          for (i = b, r = 0; i >= stop; i--, r++) {
            var tr = body.childNodes[r];
            if (!tr) break;
            var v = a[i];
            ctx.mk("td", "ec-num", tr).textContent = v === v ? (typeof S.format === "function" ? String(S.format(v)) : S.format === "price" || S.format === null ? ctx.priceText(v) : h.fmtNum(v, 2, ctx.o().locale)) : "\u2013";
          }
        }
      }
    },
    event: function (name, a) {
      if (name === "crosshair") { if (typeof a === "number" && a >= 0 && ctx.cross() && ctx.cross().src !== "mouse") tipAtBar(a); else if (a === -1) tip(null); }
    },
    options: function (part) { if (part && ("theme" in part || "labels" in part)) scaleSeen = {}; },
    close: function () { dead = true; series = []; panes = []; prims = []; markBoxes = []; search = null; }
  };
}

export { ecpAddon, ecpRegisterIndicator, ecpIndicators, ecpTables, ecpUseTime, ecpPoints, ecpAlign, ecpSpread, ecpIndResult, ECP_TYPES, ECP_SHAPES, ECP_WORDS };
