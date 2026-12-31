// Sharing for the exchanges.com price chart (src/chart-engine.js), added in round 5 (Dec 2026): a chart's whole state as
// one small object, a link that carries it, pictures laid out for social posts, and the Share dialog. Plain ES5 like the
// engine (var, function; no arrow functions, classes or template strings); nothing is ever put in the page as markup.
//
// How it joins the engine: an add-on (section 18 of the engine). It registers itself for every chart when it is loaded;
// scripts/build.mjs puts it after the engine in public/chart.js and in the developers' library. The engine's hooks made
// for it are marked "R5-share". What it offers without a chart is on ecAddon.of("share"): pack, unpack, clean, more,
// type and MAX.
//
// On every chart's handle:
//   getState()          everything a person set up on the chart, as one plain object (JSON), version 1:
//                       { v: 1, type, typeSettings?, scale, indicators: [], drawings: [], compare: [ids], magnet,
//                         hideDrawings?, interval?, period or span: { from, to } (ms), panes?: [[key, weight]],
//                         range?: [low, high] (a price scale set by hand), extra?: { add-on's name: its own state } }
//   setState(state)     puts such an object (or its JSON text) on the chart. It may come from a stranger's link: every
//                       part is checked (echState), what does not check out is left out, a part that is missing leaves
//                       the chart as it is, and it never throws. Before the first setData() the view waits for the bars.
//                       It is the page's own change, as setOptions() is: it sends no "options" or "drawings" event and
//                       undo starts again from it. The engine fetches nothing: a page with intervals reads state.interval.
//   on("state", fn)     told, at most four times a second, that something getState() gives has changed (to save it)
//   picture(options)    a PNG data address: { size: "shown" | "wide" (1200 x 630) | "square" (1080 x 1080), theme:
//                       "light" | "dark", drawings: false }, with the market's name, the days shown, exchanges.com (or a
//                       licensed business's name) and the credit of the prices' source, always
//   shareLink(options)  the link options.share.url makes of the state ({ drawings: false } leaves the drawings out)
//   share()             opens the Share dialog
// The button "Share" stands at the end of the toolbar at every width, and is never put into the "more" menu: a wide chart shows
// its word too. The places in the window are those of public/share.js, in its order. On a phone or tablet the device's own
// list of apps comes first; where a browser refuses it (another site's frame) its button is left out, or goes with a sentence.
// options.share (the engine has no Share button without it; the developers' library, src/chart-lib.js, passes { url: "page" }
// where a page says nothing): true for pictures alone, or
//   { url: "page" for the address of the page the chart stands on (echPageUrl; pictures alone in a frame), or
//       function (state) -> an https address, or { href, plain: true } for one that does not carry the state,
//     title: the words of a post (a text, or a function that gives one); without it "... chart on Exchanges.com" on our own
//       site, and the chart's name, else the page's title, on any other,
//     credit: the credit of the prices' source for pictures (a text, a list of texts, or a function that gives one),
//       where the page has no options.source,
//     all: { charts: function () -> the handles of all charts on screen, layout: function () -> "2h" ..., url: function
//       (states) } }     a page with several charts: the dialog then offers all of them in one picture and one link
//
// ---- the link's text ----
// pack(x) makes a text of a state (or of { charts: [states, each with its market], layout, sync, active }) for the part
// of an address after "#": it never reaches a server, and needs no storage. unpack(text) reads it back, checked, or says
// why not: { err: "cut" | "version" | "bad" }. The text is "s1" (the format's version), three characters of checksum (so
// a link cut short is known as such), the packed bytes in base64url, and a closing "e" (some apps drop a "-" or "_" at
// the end of a link). The packed bytes are a short JSON (echShort: one-letter keys, defaults left out, drawings' times
// and prices as steps from the one before, in the largest unit that fits) put through echCode, a small coder of our own.
//
// Why a coder of our own and not deflate: measured on Dec 22 2026, a chart with 6 indicators and 20 drawings takes 496
// bytes with deflate, 355 with deflate and a dictionary, 286 with this; it is the same code in every browser, answers at
// once (CompressionStream does not, and a phone lets a page copy only at once after a tap), and stops at a fixed size
// whatever it is fed. It guesses each bit from the bytes before it (the last one to five, and the longest repeat), mixes
// the guesses (as the PAQ family of compressors does) and writes the bits by arithmetic coding; both sides first read
// ECH_DICT, so even a short text finds its words known. All of it is whole-number arithmetic, so every browser agrees.
// ECH_DICT, ECH_UNITS and every constant of echModel are FROZEN: a change to any of them breaks every link ever shared.
// A better coder must take a new version ("s2") and leave "s1" readable; test/chart-share.mjs holds links that must open.
//
// ---- a hostile link ----
// Whoever makes a link decides what is in it. So: a link longer than ECH_MAX.link or a text larger than ECH_MAX.text is
// refused before it is read; the JSON is only ever read for the names known here; drawings, indicators, formulas, types
// and their settings pass the engine's own checks (ecLayoutParse); times, prices and colours are bounded; texts lose
// control characters and those that turn the direction of writing, and are only drawn on the canvas or set as textContent
// or a box's value; formulas are never run as code, and those of one link may together do no more work than one formula
// may (ECH_MAX.cost). A page opens only the markets it carries, by its own check (unpack's second argument).

import { ecAddon, ecBareFor, ecCreate, ecLayoutParse, ecIndSpec } from "./chart-engine.js";
import { ecFormulaCompile } from "./chart-formula.js";
import { ECM_W, ECM_H, ecmDraw, ecmOurs } from "./chart-mark.js";

// link: the longest link's text; text: the largest JSON in one, in bytes; formulas, cost: the most formulas a link's
// charts bring together, and the steps a bar they may take together; long: from here the dialog says a link is long;
// state: the longest JSON setState() takes.
var ECH_MAX = { link: 16000, text: 100000, formulas: 12, cost: 20000, charts: 4, long: 2000, state: 2000000 };
var ECH_PERIODS = ["1D", "5D", "1M", "3M", "6M", "YTD", "1Y", "3Y", "5Y", "All"];
var ECH_LAYOUTS = ["1", "2h", "2v", "3", "4"];
var ECH_SYNC = ["cross", "range", "market", "draw"];
var echHas = Object.prototype.hasOwnProperty;
var ECH_H = null; // the engine's tables and helpers, from setup()

// The words of this file, as the engine's EC_WORDS holds them: [key, English, note for translators].
var ECH_WORDS = [
  ["shTitle", "Share this chart", "button and title of the window where a reader shares the price chart they made: as a link or as a picture (share: pass on to others, not a company's share)"],
  ["shTitleAll", "Share these charts", "title of the same window when it shares all the charts on the page at once"],
  ["shClose", "Close the share window", "accessible name of the × button of the window where a reader shares a chart"],
  ["shScope", "What to share", "accessible name of a pair of buttons: This chart, All 4 charts"],
  ["shOne", "This chart", "a choice of what to share: only the chart whose Share button was pressed; keep short"],
  ["shAll", "All {n} charts", "a choice of what to share: every chart on the page in one link and one picture; {n}: how many, 2 to 4; keep short"],
  ["shLink", "Link", "label of the box with the link to a shared chart; keep short"],
  ["shCopyLink", "Copy link", "button: copy the link to the shared chart"],
  ["shCopied", "Copied", "shown in place of a copy button's words for a moment after it was pressed"],
  ["shLinkCopied", "The link was copied.", "said to screen readers after Copy link"],
  ["shCopyFail", "Your browser did not allow copying. Select the link and copy it yourself.", "shown when the Copy link button did not work"],
  ["shCarries", "The link holds the settings, drawings, notes and formulas themselves. Anyone who has the link can read them.", "under the link to a shared chart: what whoever gets it will see"],
  ["shPlain", "This link opens this market’s page. It does not carry your drawings or settings; a picture does.", "under the link to a shared chart, for a market whose chart cannot be carried by a link"],
  ["shTooLong", "This chart is too large for a link. Leave out the drawings, or share a picture.", "shown in place of the link when the chart holds too much"],
  ["shLong", "This link is {n} characters long, and some apps cut long links. Without the drawings it is shorter.", "a caution under the link to a shared chart; {n}: a number"],
  ["shDraw", "Include my drawings and notes", "check box: whether the shared link and picture show the lines and notes the reader drew on the chart"],
  ["shPicture", "Picture", "heading of the part of the share window that shows a picture of the chart; keep short"],
  ["shAlt", "Picture of the chart: {name}, {from} to {to}", "accessible name of the picture to share; {name}: the market, as 'Bitcoin'; {from}, {to}: dates"],
  ["shSize", "Picture size", "accessible name of the buttons As shown, Wide and Square"],
  ["shShown", "As shown", "a choice of picture size: the size the chart has on the screen; keep short"],
  ["shWide", "Wide", "a choice of picture size: 1200 by 630, the shape of a link's picture in social posts; keep short"],
  ["shSquare", "Square", "a choice of picture size: 1080 by 1080; keep short"],
  ["shTheme", "Picture colours", "accessible name of the buttons Light and Dark, which choose the picture's colours"],
  ["shLight", "Light", "a choice of the picture's colours: a white background; keep short"],
  ["shDark", "Dark", "a choice of the picture's colours: a dark background; keep short"],
  ["shCopyPic", "Copy picture", "button: copy the picture of the chart, to paste it in a message"],
  ["shPicCopied", "The picture was copied.", "said to screen readers after Copy picture"],
  ["shPicFail", "The picture could not be copied. Save it instead.", "shown when Copy picture did not work"],
  ["shSaved", "The picture was saved.", "said to screen readers after Save picture"],
  ["shSaveAsk", "Your browser was asked to save the picture. If no file appears, this page does not allow it.", "shown after Save picture in place of 'The picture was saved.', where the chart stands inside another website's page and nobody can tell whether the browser saved the file"],
  ["shApps", "Share with an app", "button that opens the phone's or computer's own list of apps to share the link and the picture with"],
  ["shPost", "Post the link", "heading over a row of links to social networks (X, Reddit, Telegram ...) and email, each opening a new post with the link in it"],
  ["shPostNote", "If a post opens the page without your chart, paste the copied link into the post instead.", "under the links to social networks: some of them shorten the address they are given"],
  ["shEmail", "Email", "a link that starts an email with the link to the shared chart in it"],
  ["shNewTab", "opens in a new tab", "read out by screen readers after the name of a social network whose link opens another website"],
  ["shText", "{name} chart on Exchanges.com", "the words of a social post that shares a chart, before the link; {name}: the market, as 'Bitcoin'; keep the name Exchanges.com"],
  ["shTextAll", "{names}: charts on Exchanges.com", "the words of a social post that shares several charts, before the link; {names}: the markets, separated by commas"],
  ["shOpened", "Share window open.", "said to screen readers when the share window opens"],
  // ---- 25 December 2026. shBtn is the word of the button at the head of the site's pages (src/share.js), shElse the last line
  // of its window (public/share.js): one translation each. In public/charts.js shBtn is a select, as it is there.
  ["shBtn", "Share", "a button (verb) at the head of every page: send this page to somebody, or post it. To pass on, not a company's share. One short word; the same in both branches"],
  ["shElse", "For Slack, Messenger or anywhere else, copy the link and paste it in.", "the last line of the window that shares a page, under the links to WhatsApp, Facebook and others"],
  ["shPage", "This link opens this page. It does not carry your drawings or settings; a picture does.", "under the link to a shared chart, where the link is the address of the page the chart stands on"],
  ["shAppNo", "Sharing with an app is not allowed here. Use the other buttons.", "in the window that shares a chart, when the browser refused to open the device's own list of apps, as inside another website's page; the other buttons copy the link and save the picture"]
];

// ======================================================================================================================
// 1. A state, checked
// ======================================================================================================================

function echOk(x) { return typeof x === "number" && isFinite(x); }
// Control characters, and those that turn the direction of the text around them, which could make a text read as another.
var ECH_CTRL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]/g;
function echText(s, max) { return typeof s === "string" ? s.replace(ECH_CTRL, "").slice(0, max) : ""; }
// A colour as the drawing tools and formulas write one: #rgb to #rrggbbaa, rgb(), hsl() or a name.
function echColor(s) { return typeof s === "string" && s.length < 64 && /^(#[0-9a-f]{3,8}|(rgb|hsl)a?\([\d\s.,%\/deg]+\)|[a-z]{3,20})$/i.test(s) ? s : ""; }
// A plain value of an add-on's own state: numbers, texts, true and false, lists and objects at most 6 deep and B.n parts
// in all, with no key that means something to JavaScript itself.
function echPlain(x, B, depth) {
  var out, k, v;
  if (B.n-- <= 0) return undefined;
  if (x === null || typeof x === "boolean") return x;
  if (typeof x === "number") return isFinite(x) ? x : undefined;
  if (typeof x === "string") return echText(x, 4000);
  if (typeof x !== "object" || depth >= 6) return undefined;
  if (Object.prototype.toString.call(x) === "[object Array]") {
    out = [];
    for (k = 0; k < x.length && B.n > 0; k++) { v = echPlain(x[k], B, depth + 1); out.push(v === undefined ? null : v); }
    return out;
  }
  out = {};
  for (k in x) if (echHas.call(x, k) && k.length <= 64 && k !== "__proto__" && k !== "constructor" && k !== "prototype") {
    v = echPlain(x[k], B, depth + 1);
    if (v !== undefined) out[k] = v;
  }
  return out;
}
// Drawings within what a chart can show: times JavaScript's dates reach, prices under 1e15 either way, colours that are
// colours. An hline keeps NaN for its missing time and a vline for its missing price, as the engine has them.
function echDraws(list) {
  var out = [];
  for (var k = 0; k < list.length; k++) {
    var d = list[k], ok = true;
    for (var j = 0; j < d.points.length; j++) if (Math.abs(d.points[j].t) > 8.64e15 || Math.abs(d.points[j].price) > 1e15) ok = false;
    if (!ok) continue;
    if (d.color !== undefined && !echColor(d.color)) delete d.color;
    if (d.text !== undefined) { d.text = echText(d.text, 140); if (!d.text) continue; }
    d.id = echText(d.id, 64);
    out.push(d);
  }
  return out;
}
// The checks of charts that came in a text from anyone and not in a link (the import of "My saved charts", src/chart-workspace.js):
// a link's rules for colours, drawings and formulas. One call for each set of charts, which then has one allowance of formulas, as a link has.
// ind and dr: the engine's own checks of a list (ecLayoutInd, ecDrawings).
function echStrict(ind, dr) {
  var fx = 0, cost = 0;
  return {
    ind: function (v) {
      var L = ind(v) || [], out = [], k, F, n;
      for (k = 0; k < L.length; k++) {
        if (L[k].color !== undefined && !echColor(L[k].color)) delete L[k].color;
        if (L[k].type === "formula") {
          L[k].src = echText(L[k].src, 4000); F = ecFormulaCompile(L[k].src); n = F.ok ? F.prog.cost : 0;
          if (++fx > ECH_MAX.formulas || cost + n > ECH_MAX.cost) continue;
          cost += n;
        }
        out.push(L[k]);
      }
      return out;
    },
    dr: function (v) { return echDraws(dr(v) || []); }
  };
}
// A state (or its JSON text) with only what checks out: null for what is no state at all. Unknown names are left out, so
// a state of a later version still gives the parts this one knows. Passing it through JSON first means that nothing but
// plain data is left: no getters, no cycles, no functions.
function echState(x) {
  var s = x, y, L, out = { v: 1 }, k;
  try {
    if (typeof s !== "string") s = JSON.stringify(s);
    if (typeof s !== "string" || !s || s.length > ECH_MAX.state) return null;
    y = JSON.parse(s);
    if (!y || typeof y !== "object" || echLen(y) >= 0 || !(y.v >= 1)) return null;
    // The engine's own checks of a kept layout: type, scale, indicators and formulas, drawings, magnet, types' settings.
    L = ecLayoutParse(JSON.stringify({ v: 1, type: y.type, scale: y.scale, ind: y.indicators, dr: y.drawings, mag: y.magnet, ts: y.typeSettings })) || {};
  } catch (e) { return null; }
  if (typeof y.market === "string" && y.market && y.market.length <= 100) out.market = echText(y.market, 100);
  if (L.type) out.type = L.type; else if (y.type === null) out.type = null;
  if (L.ts) out.typeSettings = L.ts;
  if (L.scale) out.scale = L.scale;
  if (L.ind) {
    out.indicators = L.ind;
    for (k = 0; k < L.ind.length; k++) {
      if (L.ind[k].color !== undefined && !echColor(L.ind[k].color)) delete L.ind[k].color;
      if (L.ind[k].type === "formula") L.ind[k].src = echText(L.ind[k].src, 4000);
    }
  }
  if (L.dr) out.drawings = echDraws(L.dr);
  if (echLen(y.compare) >= 0) {
    out.compare = [];
    for (k = 0; k < y.compare.length && out.compare.length < 4; k++) if (typeof y.compare[k] === "string" && y.compare[k] && y.compare[k].length <= 100 && out.compare.indexOf(y.compare[k]) < 0) out.compare.push(echText(y.compare[k], 100));
  }
  if (typeof y.magnet === "boolean") out.magnet = y.magnet;
  if (typeof y.hideDrawings === "boolean") out.hideDrawings = y.hideDrawings;
  if (typeof y.interval === "string" && /^[0-9]{0,5}[A-Za-z]{0,6}$/.test(y.interval) && y.interval) out.interval = y.interval;
  if (typeof y.period === "string" && ECH_PERIODS.indexOf(y.period) >= 0) out.period = y.period;
  else if (y.span && typeof y.span === "object" && echOk(y.span.from) && echOk(y.span.to) && y.span.to > y.span.from && Math.abs(y.span.from) < 8.64e15 && Math.abs(y.span.to) < 8.64e15) out.span = { from: y.span.from, to: y.span.to };
  if (echLen(y.panes) >= 0) {
    out.panes = [];
    for (k = 0; k < y.panes.length && out.panes.length < 8; k++) {
      var p = y.panes[k];
      if (echLen(p) === 2 && typeof p[0] === "string" && p[0] && p[0].length <= 5000 && echOk(p[1]) && p[1] > 0) out.panes.push([p[0], Math.min(1e6, Math.max(1e-6, p[1]))]);
    }
  }
  if (echLen(y.range) === 2 && echOk(y.range[0]) && echOk(y.range[1]) && y.range[1] > y.range[0] && Math.abs(y.range[0]) < 1e15 && Math.abs(y.range[1]) < 1e15) out.range = [y.range[0], y.range[1]];
  if (y.extra && typeof y.extra === "object" && echLen(y.extra) < 0) {
    var ex = echPlain(y.extra, { n: 4000 }, 0);
    for (k in ex) if (echHas.call(ex, k)) { out.extra = ex; break; }
  }
  return out;
}
// A list's length, or -1 for what is no list.
function echLen(x) { return Object.prototype.toString.call(x) === "[object Array]" ? x.length : -1; }
// The parts of a state a page that keeps the rest itself (the workspace: market, period, type, scale, indicators,
// drawings, Compare) must keep besides; null for none.
var ECH_MORE = ["typeSettings", "magnet", "hideDrawings", "panes", "range", "extra"];
function echMore(x) {
  var s = echState(x), out = null;
  for (var k = 0; s && k < ECH_MORE.length; k++) if (s[ECH_MORE[k]] !== undefined && s[ECH_MORE[k]] !== false) { if (!out) out = { v: 1 }; out[ECH_MORE[k]] = s[ECH_MORE[k]]; }
  return out;
}

// ======================================================================================================================
// 2. The short form
// ======================================================================================================================
// A chart: { m market, t type, z type settings, s scale ("l" log, "p" percent), i indicators, d drawings, c compare,
// g 1 magnet, h 1 drawings hidden, v interval, p period or w [unit, first, length] span, n pane heights, r range,
// x extra }; several: { l layout, a active, y sync (bits, in the order of ECH_SYNC), c: [charts] }.

var ECH_UNITS = [864e5, 36e5, 6e4, 1e3, 1]; // a day, an hour, a minute, a second, a millisecond
// The largest unit every time in the list is a whole number of (loose: whose rounding is under a 300th of their span).
function echUnit(ts, loose) {
  var lo = Infinity, hi = -Infinity, k, u;
  for (k = 0; k < ts.length; k++) { lo = Math.min(lo, ts[k]); hi = Math.max(hi, ts[k]); }
  for (u = 0; u < ECH_UNITS.length - 1; u++) {
    var ok = true;
    if (loose && ECH_UNITS[u] <= (hi - lo) / 300) return u;
    for (k = 0; k < ts.length && ok; k++) if (ts[k] % ECH_UNITS[u]) ok = false;
    if (ok) return u;
  }
  return u;
}
// A price as a link carries it: as it is when eight figures write it (one the magnet put on a close, say), else rounded
// to six, far finer than a pixel.
function echPrice(v) { return +v.toPrecision(8) === v ? v : +v.toPrecision(6); }
function echDp(v) {
  var m = /^-?\d+(?:\.(\d+))?(?:e([+-]\d+))?$/.exec(String(v));
  return m ? Math.max(0, (m[1] ? m[1].length : 0) - (m[2] ? +m[2] : 0)) : 0;
}
// Drawings: [decimals, then for each [type, unit of its times, time and price of each point (null where it has none), and
// { c color, w width, a dash, l locked, t text, and anything else under its own name } when it has any]]. Times and prices
// are whole numbers (of the unit, of the last decimal), each the step from the one before, across drawings too.
// Decimals of -1: the prices as they are, when they are too far apart in size for that.
function echDrawIn(list) {
  var dp = 0, big = 0, k, j, pt = 0, pp = 0, out;
  for (k = 0; k < list.length; k++) for (j = 0; j < list[k].points.length; j++) {
    var v = list[k].points[j].price;
    if (v === v) { v = echPrice(v); dp = Math.max(dp, echDp(v)); big = Math.max(big, Math.abs(v)); }
  }
  if (dp > 15 || big * Math.pow(10, dp) > 9e14) dp = -1;
  var ten = Math.pow(10, Math.max(0, dp));
  out = [dp];
  for (k = 0; k < list.length; k++) {
    var d = list[k], ts = [], st = {}, any = false;
    for (j = 0; j < d.points.length; j++) if (d.points[j].t === d.points[j].t && d.points[j].t !== null) ts.push(Math.round(d.points[j].t));
    var u = echUnit(ts, d.type === "brush"), a = [d.type, u], U = ECH_UNITS[u];
    for (j = 0; j < d.points.length; j++) {
      var t = d.points[j].t, p = d.points[j].price;
      if (t === t && t !== null) { t = Math.round(t / U); a.push(t - Math.round(pt / U)); pt = t * U; } else a.push(null);
      if (p === p && p !== null) { p = echPrice(p); if (dp >= 0) { p = Math.round(p * ten); a.push(p - pp); pp = p; } else a.push(p); } else a.push(null);
    }
    for (var q in d) if (echHas.call(d, q) && q !== "id" && q !== "type" && q !== "points") {
      st[q === "color" ? "c" : q === "width" ? "w" : q === "dash" ? "a" : q === "locked" ? "l" : q === "text" ? "t" : q] = q === "locked" ? 1 : d[q];
      any = true;
    }
    if (any) a.push(st);
    out.push(a);
  }
  return out;
}
var ECH_STYLE = { c: "color", w: "width", a: "dash", l: "locked", t: "text" };
function echDrawOut(a) {
  var out = [], dp = a[0], pt = 0, pp = 0;
  if (typeof dp !== "number" || !(dp >= -1 && dp <= 15) || dp % 1) return out;
  var ten = Math.pow(10, Math.max(0, dp));
  for (var k = 1; k < a.length && out.length < 500; k++) {
    var x = a[k];
    if (echLen(x) < 4 || typeof x[0] !== "string" || typeof x[1] !== "number" || !ECH_UNITS[x[1]]) return out;
    var d = { id: "", type: x[0], points: [] }, U = ECH_UNITS[x[1]], n = x.length, st = null;
    if (x[n - 1] && typeof x[n - 1] === "object") st = x[--n];
    for (var j = 2; j + 1 < n; j += 2) {
      var P = {};
      if (typeof x[j] === "number") { pt = (Math.round(pt / U) + x[j]) * U; P.t = pt; }
      if (typeof x[j + 1] === "number") { if (dp >= 0) { pp += x[j + 1]; P.price = pp / ten; } else P.price = x[j + 1]; }
      d.points.push(P);
    }
    for (var q in st) if (echHas.call(st, q) && q !== "type" && q !== "points" && q !== "id" && q !== "__proto__") d[echHas.call(ECH_STYLE, q) ? ECH_STYLE[q] : q] = q === "l" ? st[q] === 1 : st[q];
    out.push(d);
  }
  return out;
}
// Indicators: a name for one with its first settings, else [name, its settings in the engine's order, color?, { anything
// else }?]; a formula is { n name, s text, p 1 in its own pane, c color, and anything else }.
function echIndIn(it) {
  var a, k, d, own = false, rest = {}, any = false;
  if (it.type === "formula") {
    a = { s: it.src };
    if (it.name) a.n = it.name;
    if (it.pane) a.p = 1;
    if (it.color) a.c = it.color;
    for (k in it) if (echHas.call(it, k) && !/^(type|id|name|src|pane|color)$/.test(k)) a[k] = it[k];
    return a;
  }
  d = ECH_H.ind[it.type].p; a = [it.type];
  for (k in d) if (echHas.call(d, k)) { a.push(it[k]); if (it[k] !== d[k]) own = true; }
  for (k in it) if (echHas.call(it, k) && k !== "type" && k !== "color" && !echHas.call(d, k)) { rest[k] = it[k]; any = true; }
  if (!own) a.length = 1;
  if (own || it.color || any) { if (!own) for (k in d) if (echHas.call(d, k)) a.push(d[k]); if (it.color) a.push(it.color); if (any) a.push(rest); }
  return a.length === 1 ? it.type : a;
}
function echIndOut(x, at) {
  var o = {}, k, j = 1, d;
  if (typeof x === "string") return x;
  if (echLen(x) >= 0) {
    if (typeof x[0] !== "string" || !echHas.call(ECH_H.ind, x[0])) return null;
    d = ECH_H.ind[x[0]].p;
    if (x[x.length - 1] && typeof x[x.length - 1] === "object") { for (k in x[x.length - 1]) if (echHas.call(x[x.length - 1], k) && k !== "__proto__") o[k] = x[x.length - 1][k]; }
    o.type = x[0];
    for (k in d) if (echHas.call(d, k)) o[k] = x[j++];
    if (typeof x[j] === "string") o.color = x[j];
    return o;
  }
  if (!x || typeof x !== "object") return null;
  for (k in x) if (echHas.call(x, k) && k.length > 1 && k !== "__proto__") o[k] = x[k];
  o.type = "formula"; o.id = "fx" + (at + 1); o.src = x.s; o.name = x.n; o.pane = x.p === 1; o.color = x.c;
  return o;
}
function echShort(s) {
  var o = {}, k, U, I = s.indicators || [];
  if (s.market) o.m = s.market;
  if (s.type) o.t = s.type;
  if (s.scale === "log" || s.scale === "percent") o.s = s.scale.charAt(0);
  if (s.typeSettings && s.type && s.typeSettings[s.type]) { o.z = {}; o.z[s.type] = s.typeSettings[s.type]; }
  if (s.interval) o.v = s.interval;
  if (s.period) o.p = s.period;
  else if (s.span) { U = echUnit([Math.round(s.span.from), Math.round(s.span.to)], true); o.w = [U, Math.round(s.span.from / ECH_UNITS[U]), Math.max(1, Math.round((s.span.to - s.span.from) / ECH_UNITS[U]))]; }
  if (I.length) { o.i = []; for (k = 0; k < I.length; k++) o.i.push(echIndIn(I[k])); }
  if (s.compare && s.compare.length) o.c = s.compare;
  if (s.magnet) o.g = 1;
  if (s.drawings && s.drawings.length) { o.d = echDrawIn(s.drawings); if (s.hideDrawings) o.h = 1; }
  if (s.panes && s.panes.length > 1) {
    // The price pane's share of the height and that of each indicator in the list, in hundredths of all.
    var n = [0], tot = 0, own = false;
    for (k = 0; k < s.panes.length; k++) tot += s.panes[k][1];
    for (k = 0; k < I.length; k++) n.push(0);
    for (k = 0; k < s.panes.length; k++) {
      var w = Math.max(1, Math.round(s.panes[k][1] / tot * 100));
      if (s.panes[k][0] === "price") n[0] = w; else for (var j = 0; j < I.length; j++) { var sp = ecIndSpec(I[j]); if (sp && sp.id === s.panes[k][0]) n[j + 1] = w; }
      if (Math.abs(s.panes[k][1] - (s.panes[k][0] === "price" ? 3 : 1)) > 1e-9) own = true;
    }
    while (n.length > 1 && !n[n.length - 1]) n.pop();
    if (own) o.n = n; // the heights every chart starts with say nothing
  }
  if (s.range) o.r = [echPrice(s.range[0]), echPrice(s.range[1])];
  if (s.extra) o.x = s.extra;
  return o;
}
function echLong(o) {
  var s = { v: 1, type: null, scale: "normal", indicators: [], drawings: [], compare: [], magnet: false }, k;
  if (!o || typeof o !== "object" || echLen(o) >= 0) return null;
  s.market = o.m;
  if (typeof o.t === "string") s.type = o.t;
  if (o.s === "l") s.scale = "log"; else if (o.s === "p") s.scale = "percent";
  if (o.z) s.typeSettings = o.z;
  if (o.v) s.interval = o.v;
  if (o.p) s.period = o.p;
  else if (echLen(o.w) === 3 && typeof o.w[0] === "number" && ECH_UNITS[o.w[0]] && echOk(o.w[1]) && echOk(o.w[2])) s.span = { from: o.w[1] * ECH_UNITS[o.w[0]], to: (o.w[1] + o.w[2]) * ECH_UNITS[o.w[0]] };
  for (k = 0; k < echLen(o.i) && k < 16; k++) { var it = echIndOut(o.i[k], k); if (it) s.indicators.push(it); }
  if (echLen(o.c) >= 0) s.compare = o.c;
  if (o.g === 1) s.magnet = true;
  if (echLen(o.d) > 1) s.drawings = echDrawOut(o.d);
  if (o.h === 1) s.hideDrawings = true;
  if (echLen(o.n) > 1) {
    s.panes = [["price", o.n[0]]];
    for (k = 1; k < o.n.length && k <= echLen(o.i); k++) { var z = o.n[k] ? echIndOut(o.i[k - 1], k - 1) : null, sp = z ? ecIndSpec(z) : null; if (sp) s.panes.push([sp.id, o.n[k]]); }
  }
  if (o.r) s.range = o.r;
  if (o.x) s.extra = o.x;
  return s;
}

// ======================================================================================================================
// 3. The coder (frozen: see the head of the file)
// ======================================================================================================================

var ECH_DICT = '"infoline","pitchfork","mschiff","schiff","fibtime","fibfan","fibarc","fibext","daterange","dprange","arrowdn","arrowup","brush","cross","vline","hray","xline","arrow","long","short","callout","measure","channel","regch","text","linebreak":{"lines":3},"kagi","pnf","range","volcandle","hilo","columns","step","baseline","heikin","hollow","bars","renko":{"mode":"atr","n":14,"box":0},"donchian","keltner","ichimoku","supertrend","psar","linreg","hma","wma","vwma","stoch","stochrsi","cci","willr","adx","mom","roc","ao","trix","obv","mfi","cmf","atr",' +
  '#ec4899#0ea5e9#8b5cf6#f59e0b#16a34a#e53935#2962ff support resistance target breakout Buy zone. The stop is below // plot(close > open ? high : low, \\"Name\\", \\"orange\\")\\nif(volume > 2 * avg, 1, 0)\\nlen = 20\\nbasis = sma(close, len)\\ndev = 2 * stdev(close, len)\\nband(basis + dev, basis - dev)\\nfast = ema(close, 12)\\nslow = ema(close, 26)\\nsig = ema(macd, 9)\\nhist(macd - sig)\\nr = rsi(close, 14)\\nlevel(30, 70)\\nstop = nz(stop[1], close - 3 * atr(14))\\nplot(highest(high, 20)[1], \\"Stop\\")\\nsignal(crossover(close, stop) and close[1] > open, \\"Buy\\", \\"up\\")\\nsignal(crossunder(close, stop), \\"Sell\\", \\"down\\")\\n' +
  '{"l":"4","a":0,"y":9,"c":[{"m":"c:ethereum","t":"candles","s":"l","p":"3Y","c":["c:solana","q:QQQ"]},{"m":"s:XNAS:AAPL","p":"5Y","t":"area","g":1},{"m":"m:XAU","p":"All"},{"m":"f:EUR-USD","p":"6M","t":"line"},{"m":"q:SPY","v":"1h","p":"3M","i":[["ema",50],["ema",200],"macd","volume",{"s":"","n":"","p":1}]},{"m":"c:bitcoin","t":"candles","w":[1,470200,8760],"i":["sma",["sma",50],["sma",200],["boll",20,2,"#e53935"],"rsi"],"d":[2,["trend",0,20120,64512,31,-1204,{"c":"#2962ff","w":2}],["hline",0,null,-4210],["rect",0,-91,2230,120,-1870,{"w":3,"a":"dot","l":1}],["fib",0,-33,1520,77,-960,{"c":"#e53935","a":"dash"}],["ray",0,14,-335,56,870],["text",0,9,310,{"t":"Support"}]],"n":[60,20,20],"r":[58000,72000]},{"m":"c:bitcoin","p":"1Y"';

// The logistic curve and its inverse as tables: ECH_SQ[x] the chance (of 65536) for a score x - 2048 (in 256ths), ECH_ST[p]
// the score for a chance p (of 4096). Worked out with + - * / alone, whose results every browser must agree on.
var ECH_SQ = null, ECH_ST = null;
function echTables() {
  var i, j, k, x, n, t, s, lo = 0;
  ECH_SQ = new Int32Array(4096); ECH_ST = new Int32Array(4096);
  for (i = 0; i < 4096; i++) {
    x = (2048 - i) / 256; n = 0; t = 1; s = 1;
    while (x > 0.125 || x < -0.125) { x /= 2; n++; }
    for (j = 1; j < 10; j++) { t = t * x / j; s += t; }
    while (n--) s *= s;
    k = Math.floor(65536 / (1 + s));
    ECH_SQ[i] = k < 24 ? 24 : k > 65512 ? 65512 : k;
  }
  for (i = 0; i < 4096; i++) { k = ECH_SQ[i] >> 4; while (lo <= k) ECH_ST[lo++] = i - 2048; }
  while (lo < 4096) ECH_ST[lo++] = 2047;
}
// The model both sides keep: p() the chance, of 65536, that the next bit is 1; up(bit) tells it the bit. Six guessers
// by context (none, the last byte, two, three, four, the word so far), one by the longest repeat, one fixed.
var ECH_N = 6;
function echModel() {
  if (!ECH_SQ) echTables();
  var P = [], C = [], W = [], S = [], at = [], h = [], rate = new Int32Array(32), i;
  for (i = 0; i < 32; i++) rate[i] = Math.floor(65536 / (i + 1.6));
  for (i = 0; i < ECH_N; i++) { var z = new Uint16Array(65536); for (var q = 0; q < 65536; q++) z[q] = 32768; P.push(z); C.push(new Uint8Array(65536)); h.push(i * 7919); }
  for (i = 0; i < ECH_N + 2; i++) { W.push(20000); S.push(0); }
  var rp = new Int32Array(32), rc = new Int32Array(32), buf = [], seen = {}, c0 = 1, bl = 0, word = 0, ptr = 0, len = 0, want = -1, pr = 32768;
  for (i = 0; i < 32; i++) rp[i] = 32768;
  function p() {
    var dot = 0, i;
    for (i = 0; i < ECH_N; i++) {
      at[i] = (h[i] + Math.imul(c0, 0x9E35)) & 65535;
      S[i] = C[i][at[i]] ? ECH_ST[P[i][at[i]] >> 4] : 0;
      dot += W[i] * S[i];
    }
    want = -1; S[ECH_N] = 0;
    if (len > 0) {
      var b = buf[ptr] + 256;
      if ((b >> (8 - bl)) === c0) { want = (b >> (7 - bl)) & 1; i = ECH_ST[rp[len > 31 ? 31 : len] >> 4]; S[ECH_N] = want ? i : -i; } else len = 0;
    }
    S[ECH_N + 1] = 77;
    dot += W[ECH_N] * S[ECH_N] + W[ECH_N + 1] * 77;
    dot = Math.floor(dot / 65536) + 2048;
    pr = ECH_SQ[dot < 0 ? 0 : dot > 4095 ? 4095 : dot];
    return pr;
  }
  function up(bit) {
    var err = (bit ? 65536 : 0) - pr, i, n, a;
    for (i = 0; i < ECH_N + 2; i++) W[i] += Math.floor((err * S[i] + 8192) / 16384);
    for (i = 0; i < ECH_N; i++) {
      a = at[i]; n = C[i][a];
      P[i][a] += Math.floor(((bit ? 65535 : 0) - P[i][a]) * rate[n] / 65536);
      if (n < 30) C[i][a] = n + 1;
    }
    if (want >= 0) {
      a = len > 31 ? 31 : len;
      rp[a] += Math.floor(((bit === want ? 65535 : 0) - rp[a]) * rate[rc[a]] / 65536);
      if (rc[a] < 30) rc[a]++;
      if (bit !== want) len = 0;
    }
    c0 = c0 * 2 + bit;
    if (++bl < 8) return;
    var c = c0 & 255, m, c1, c2, c3, key;
    buf.push(c); c0 = 1; bl = 0;
    if (len > 0) { ptr++; len++; }
    m = buf.length; c1 = m > 1 ? buf[m - 2] : 0; c2 = m > 2 ? buf[m - 3] : 0; c3 = m > 3 ? buf[m - 4] : 0;
    word = c >= 97 && c <= 122 ? Math.imul(word + c + 1, 0x2F0B4C47) : 0;
    var f = [0, c + 1, (c1 << 8) + c + 77777, (c2 << 16) + (c1 << 8) + c + 1234567, ((c3 << 24) ^ (c2 << 16) ^ (c1 << 8) ^ c) + 3, word + (c >= 48 && c <= 57 ? 991 : c === 44 ? 7 : 0)];
    for (i = 0; i < ECH_N; i++) { a = Math.imul((f[i] + i * 0x51ED27) | 0, 0x2545F491); h[i] = (a ^ (a >>> 15)) & 0x7fffffff; }
    key = c3 * 16777216 + c2 * 65536 + c1 * 256 + c;
    if (len === 0 && seen[key] !== undefined) {
      ptr = seen[key]; len = 1;
      while (len < 32 && ptr - 1 - len >= 0 && buf[ptr - 1 - len] === buf[m - 1 - len]) len++;
    }
    seen[key] = m;
  }
  for (i = 0; i < ECH_DICT.length; i++) for (var b = 7; b >= 0; b--) { p(); up((ECH_DICT.charCodeAt(i) >> b) & 1); }
  return { p: p, up: up };
}
// Bytes to packed bytes: the count of bytes (17 even bits), then their bits, by a carryless arithmetic coder over 32 bits.
function echCode(bytes) {
  var M = echModel(), lo = 0, hi = 4294967295, out = [], i, b;
  function put(bit, p) {
    var mid = lo + Math.floor((hi - lo) * p / 65536);
    if (bit) hi = mid; else lo = mid + 1;
    while (Math.floor(lo / 16777216) === Math.floor(hi / 16777216)) { out.push(Math.floor(hi / 16777216)); lo = (lo % 16777216) * 256; hi = (hi % 16777216) * 256 + 255; }
  }
  for (i = 16; i >= 0; i--) put((bytes.length >> i) & 1, 32768);
  for (i = 0; i < bytes.length; i++) for (b = 7; b >= 0; b--) { var bit = (bytes[i] >> b) & 1; put(bit, M.p()); M.up(bit); }
  // The fewest bytes that say a number between the two ends (what is missing at the end is read as zeros).
  for (i = 1; i <= 4; i++) {
    var u = Math.pow(256, 4 - i), v = Math.ceil(lo / u) * u;
    if (v <= hi) { for (b = 0; b < i; b++) out.push(Math.floor(v / Math.pow(256, 3 - b)) % 256); break; }
  }
  return out;
}
// Back again; null when the count is over max, whatever was fed in.
function echDecode(inp, max) {
  var lo = 0, hi = 4294967295, x = 0, at = 0, n = 0, i, b, out = [], M;
  function next() { return at < inp.length ? inp[at++] : (at++, 0); }
  for (i = 0; i < 4; i++) x = x * 256 + next();
  function get(p) {
    var mid = lo + Math.floor((hi - lo) * p / 65536), bit = x <= mid ? 1 : 0;
    if (bit) hi = mid; else lo = mid + 1;
    while (Math.floor(lo / 16777216) === Math.floor(hi / 16777216)) { lo = (lo % 16777216) * 256; hi = (hi % 16777216) * 256 + 255; x = (x % 16777216) * 256 + next(); }
    return bit;
  }
  for (i = 0; i < 17; i++) n = n * 2 + get(32768);
  if (n > max) return null;
  M = echModel();
  for (i = 0; i < n; i++) {
    var c = 0;
    for (b = 0; b < 8; b++) { var bit = get(M.p()); M.up(bit); c = c * 2 + bit; }
    out.push(c);
    if (at > inp.length + 8) return null; // reading long past the end: a damaged text
  }
  return out;
}
// Text and bytes (UTF-8; half a surrogate pair becomes the replacement character).
function echUtf8(s) {
  var out = [], i, c, d;
  for (i = 0; i < s.length; i++) {
    c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdfff) { d = s.charCodeAt(i + 1); if (c < 0xdc00 && d >= 0xdc00 && d <= 0xdfff) { c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00); i++; } else c = 0xfffd; }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | c >> 6, 0x80 | c & 63);
    else if (c < 0x10000) out.push(0xe0 | c >> 12, 0x80 | c >> 6 & 63, 0x80 | c & 63);
    else out.push(0xf0 | c >> 18, 0x80 | c >> 12 & 63, 0x80 | c >> 6 & 63, 0x80 | c & 63);
  }
  return out;
}
function echFromUtf8(b) {
  var out = "", i = 0, c, n, k;
  while (i < b.length) {
    c = b[i++];
    // How many bytes follow the first one; -1 for a byte that cannot come first.
    n = c < 0x80 ? 0 : c >> 5 === 6 ? 1 : c >> 4 === 14 ? 2 : c >> 3 === 30 ? 3 : -1;
    if (n > 0) c &= 63 >> n;
    for (k = 0; k < n && c !== 0xfffd; k++) if ((b[i] & 0xc0) === 0x80) c = c << 6 | b[i++] & 63; else c = 0xfffd;
    if (n < 0 || c > 0x10ffff) c = 0xfffd;
    out += c < 0x10000 ? String.fromCharCode(c) : String.fromCharCode(0xd800 + (c - 0x10000 >> 10), 0xdc00 + (c - 0x10000 & 1023));
  }
  return out;
}
var ECH_B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
function echB64(b) {
  var out = "";
  for (var i = 0; i < b.length; i += 3) {
    var x = b[i] << 16 | (b[i + 1] || 0) << 8 | (b[i + 2] || 0), n = b.length - i;
    out += ECH_B64.charAt(x >> 18) + ECH_B64.charAt(x >> 12 & 63) + (n > 1 ? ECH_B64.charAt(x >> 6 & 63) : "") + (n > 2 ? ECH_B64.charAt(x & 63) : "");
  }
  return out;
}
function echUnB64(s) {
  var out = [], x = 0, n = 0;
  for (var i = 0; i < s.length; i++) { var v = ECH_B64.indexOf(s.charAt(i)); if (v < 0) return null; x = (x << 6 | v) & 0xffffff; n += 6; if (n >= 8) { n -= 8; out.push(x >> n & 255); } }
  return out;
}
// Three characters that say whether a link's text arrived whole.
function echSum(s) {
  var h = 2166136261;
  for (var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = (h ^ h >>> 15) >>> 0;
  return ECH_B64.charAt(h & 63) + ECH_B64.charAt(h >>> 6 & 63) + ECH_B64.charAt(h >>> 12 & 63);
}

// ---- pack and unpack ----

// A link's text for one state, or for { charts: [states], layout, sync, active }; "" for what is no state or is too
// large. Drawings two charts of one market share are written once when the charts keep them in step.
function echPack(x) {
  var many = x && typeof x === "object" && echLen(x.charts) >= 0, list = many ? x.charts : [x], C = [], k, j, doc;
  for (k = 0; k < list.length && C.length < ECH_MAX.charts; k++) { var s = echState(list[k]); if (s) C.push(s); }
  if (!C.length || (many && C.length !== list.length)) return "";
  if (C.length === 1) doc = { c: [echShort(C[0])] };
  else {
    var bits = 0, sy = x.sync || {};
    for (k = 0; k < ECH_SYNC.length; k++) if (sy[ECH_SYNC[k]] === true) bits |= 1 << k;
    if (sy.draw === true) for (k = 1; k < C.length; k++) for (j = 0; j < k; j++) if (C[j].market && C[j].market === C[k].market && C[j].drawings) C[k].drawings = [];
    doc = { l: ECH_LAYOUTS.indexOf(x.layout) >= 0 ? x.layout : "4", a: x.active > 0 ? Math.floor(x.active) : 0, y: bits, c: [] };
    for (k = 0; k < C.length; k++) doc.c.push(echShort(C[k]));
  }
  var b = echUtf8(JSON.stringify(doc));
  if (b.length > ECH_MAX.text) return "";
  var t = echB64(echCode(b));
  t = "s1" + echSum(t) + t + "e";
  return t.length > ECH_MAX.link ? "" : t;
}
// Whether an address's fragment (with or without its "#") is meant to be one of ours.
function echIs(text) { return typeof text === "string" && /^#?s\d/.test(text) && text.length > 6; }
// A link's text read back: { layout, sync: { cross, range, market, draw }, active, charts: [states, each with its market],
// left: how many parts were left out }, or { err }. market(key) says whether the page carries a market and gives its key
// as the page writes it, or "" (a chart of another market is refused; a Compare pick of another left out).
function echUnpack(text, market) {
  var s = String(text == null ? "" : text).replace(/^#/, ""), doc, b, k, j, out, left = 0, cost = 0, fx = 0;
  if (s.length > ECH_MAX.link) return { err: "bad" };
  if (!/^s\d/.test(s)) return { err: "bad" };
  if (s.charAt(1) !== "1") return { err: "version" };
  // What an app may have added after the link's end: a full stop, a bracket, its own "&..." (the text itself has none).
  s = /^[A-Za-z0-9_-]*/.exec(s)[0];
  if (s.charAt(s.length - 1) !== "e" || echSum(s.slice(5, -1)) !== s.slice(2, 5)) return { err: "cut" };
  try {
    b = echUnB64(s.slice(5, -1));
    b = b && echDecode(b, ECH_MAX.text);
    doc = b && JSON.parse(echFromUtf8(b));
  } catch (e) { doc = null; }
  if (!doc || typeof doc !== "object" || echLen(doc.c) < 1) return { err: "bad" };
  out = { layout: "1", sync: {}, active: 0, charts: [], left: 0 };
  for (k = 0; k < doc.c.length && k < ECH_MAX.charts; k++) {
    var st = null;
    try { st = echState(echLong(doc.c[k])); } catch (e) { st = null; }
    if (st && market) {
      var key = market(st.market || "");
      if (!key) st = null;
      else {
        st.market = key;
        var cmp = [];
        for (j = 0; st.compare && j < st.compare.length; j++) { var ck = market(st.compare[j]); if (ck && ck !== key && cmp.indexOf(ck) < 0) cmp.push(ck); else left++; }
        st.compare = cmp;
      }
    }
    if (!st) { left++; continue; }
    // The formulas of the whole link share one allowance: a link must not be able to hold a reader's browser up.
    for (j = 0; j < st.indicators.length; j++) if (st.indicators[j].type === "formula") {
      var F = ecFormulaCompile(st.indicators[j].src), n = F.ok ? F.prog.cost : 0;
      if (++fx > ECH_MAX.formulas || cost + n > ECH_MAX.cost) { st.indicators.splice(j--, 1); left++; } else cost += n;
    }
    out.charts.push(st);
  }
  if (!out.charts.length) return { err: "bad" };
  for (k = 0; k < ECH_SYNC.length; k++) out.sync[ECH_SYNC[k]] = out.charts.length > 1 && typeof doc.y === "number" ? !!(doc.y >> k & 1) : ECH_SYNC[k] === "cross" || ECH_SYNC[k] === "draw";
  if (out.charts.length > 1) out.layout = ECH_LAYOUTS.indexOf(doc.l) > 0 ? doc.l : out.charts.length === 2 ? "2h" : out.charts.length === 3 ? "3" : "4";
  if (typeof doc.a === "number" && doc.a > 0 && doc.a < out.charts.length) out.active = Math.floor(doc.a);
  out.left = left;
  return out;
}

// ======================================================================================================================
// 4. The add-on: the state of a chart, its pictures, the Share dialog
// ======================================================================================================================

// The sizes of a picture: its pixels, and the chart's own pixels across it (one chart, several), which settle how large
// the words come out: a wide picture is seen about 500 pixels wide in a social post, so its words are drawn large.
var ECH_SIZES = { wide: { w: 1200, h: 630, css: 680, all: 960 }, square: { w: 1080, h: 1080, css: 560, all: 760 } };
var ECH_HEAD = 50; // the height of the name and days over a chart in a picture
// The longest text a picture fits to a width or breaks into lines: the rest is left out, and a credit cut there ends with
// an ellipsis. A name or a credit comes from the page, which may hand over a text of any length.
var ECH_TEXT = 2000;

// What a chart's share add-on gives the others for a card of several charts, and the chart made for a picture gives its maker: its part
// of the card and its picture, both without the mark, which the card carries once. Kept here and not on the handle, where a page could
// ask any chart for them (chart.engine._ech, until 28 December 2026).
var ECH_OF = [];
function echOf(api) { for (var k = 0; k < ECH_OF.length; k++) if (ECH_OF[k][0] === api) return ECH_OF[k][1]; return null; }
function echMake(ctx, api, bare) {
  var doc = ctx.doc, win = ctx.win, H = ECH_H, pend = null, stT = 0, D0 = null, dead = false;
  function W() { return ctx.W(); }
  function o() { return ctx.o(); }
  function fill(t, v) { return H.fill(t, v); }

  // ---- getState and setState ----
  function getState() {
    var oo = o(), s = { v: 1, type: oo.type == null ? null : oo.type }, ps = ctx.panes(), pr = ctx.pressed(), sp = ctx.getSpan(), k, x;
    if (oo.typeSettings) s.typeSettings = oo.typeSettings;
    s.scale = ctx.ownScale();
    s.indicators = oo.indicators || [];
    s.drawings = ctx.drawList();
    s.compare = api.getCompare();
    s.magnet = oo.magnet === true;
    if (oo.drawHide === true) s.hideDrawings = true;
    if (oo.interval !== undefined && oo.interval !== null) s.interval = String(oo.interval);
    // A pressed period button, where the chart shows them; a page with buttons of its own hands the chart one period's
    // bars, so there the days in view say more.
    if (pend && pend.span && !ctx.D().n) s.span = pend.span;
    else if (pr && (oo.ranges !== false || !sp)) s.period = pr;
    else if (sp) s.span = sp;
    if (ps.length > 1) { s.panes = []; for (k = 0; k < ps.length; k++) s.panes.push([ps[k].key, ps[k].weight]); }
    if (ps[0] && !ps[0].auto && ps[0].F) { x = [ps[0].F.g(ps[0].min), ps[0].F.g(ps[0].max)]; if (H.ok(x[0]) && H.ok(x[1]) && x[1] > x[0]) s.range = x; }
    x = ctx.states();
    if (x) s.extra = x;
    // Through the same check as a state that comes in, so that what is given out can always be put back.
    return echState(s) || { v: 1 };
  }
  function setState(x) {
    var s = echState(x), part = {}, oo;
    if (!s || dead) return api;
    try {
      if (s.type !== undefined) part.type = s.type;
      if (s.typeSettings) part.typeSettings = s.typeSettings;
      if (s.scale) part.scale = s.scale;
      if (s.indicators) part.indicators = s.indicators;
      if (s.magnet !== undefined) part.magnet = s.magnet;
      if (s.hideDrawings !== undefined) part.drawHide = s.hideDrawings;
      if (s.interval) part.interval = s.interval;
      if (s.period) part.period = s.period;
      if (s.scale || s.period || s.span) { var p0 = ctx.panes()[0]; if (p0) p0.auto = true; }
      api.setOptions(part);
      // Compare after the scale: its lines turn the per cent scale on and remember the scale under it.
      oo = o();
      if (s.compare && oo.compare && typeof oo.compare === "object") api.setOptions({ compare: H.copy(H.copy({}, oo.compare), { picked: s.compare }) });
      if (s.drawings) api.setDrawings(s.drawings);
      if (s.extra) ctx.setStates(s.extra);
      pend = s.span || s.panes || s.range ? { span: s.span, panes: s.panes, range: s.range } : null;
      if (ctx.D().n) place();
    } catch (e) { if (win.console && win.console.error) win.console.error("chart share: ", e); }
    return api;
  }
  // The view, the panes' heights and a price scale set by hand, once there are bars to place them on.
  function place() {
    var s = pend, ps, k, j;
    pend = null;
    if (!s) return;
    if (s.span) api.setSpan(s.span.from, s.span.to, true); // R8-history: true
    if (s.panes) {
      ps = ctx.panes();
      for (k = 0; k < s.panes.length; k++) for (j = 0; j < ps.length; j++) if (ps[j].key === s.panes[k][0]) ps[j].weight = s.panes[k][1];
      ctx.relayout();
    }
    if (s.range) {
      api.flush(); // the scale of the view just set (a per cent scale counts from its first bar)
      ps = ctx.panes()[0];
      if (ps && ps.F) {
        var lo = ps.F.f(s.range[0]), hi = ps.F.f(s.range[1]);
        if (H.ok(lo) && H.ok(hi) && hi > lo) { ps.auto = false; ps.min = lo; ps.max = hi; ctx.want(true); ctx.refreshToolbar(); }
      }
    }
  }
  function changed() {
    if (stT || dead) return;
    stT = ctx.later(function () { stT = 0; if (!dead) ctx.emit("state"); }, 250) || 1;
  }

  // ---- the link ----
  function share() { var s = o().share; return s && typeof s === "object" ? s : {}; }
  function all() {
    var a = share().all, list = [];
    try { list = a && typeof a.charts === "function" ? a.charts() : []; } catch (e) { list = []; }
    return list && list.length > 1 ? list : [];
  }
  function strip(s, draws) { if (!draws) { s.drawings = []; delete s.hideDrawings; } return s; }
  // { href, plain, page } for this chart, or for all of them; href "" when there is none (too large, or no link maker).
  function linkOf(many, draws) {
    var S = share(), k, list, sts = [];
    try {
      if (!many) return echLink(win, S.url, function () { return strip(getState(), draws); });
      list = all();
      for (k = 0; k < list.length; k++) sts.push(strip(list[k].getState(), draws));
      return echLink(win, S.all.url, function () { return sts; });
    } catch (e) { return { href: "", plain: false }; }
  }
  function names(many) {
    var list = many ? all() : [], out = [];
    if (!many) return o().name || W().chart;
    for (var k = 0; k < list.length; k++) { var n = list[k]._echName ? list[k]._echName() : ""; if (n && out.indexOf(n) < 0) out.push(n); }
    return out.join(", ");
  }
  function titleOf(many) { return echTitle(ctx, share().title, many ? names(true) : o().name, many); }

  // ---- the picture ----
  // One chart with its name, the days shown, its last price and its change over them, on a canvas of w by h of its own
  // pixels at scale s: drawn by a second chart, made for the moment out of sight with the same bars and settings, so that
  // it is laid out for that size and its words are sharp; no crosshair, no alert lines, nothing of the page's.
  function cell(w, h, s, opt) {
    var cv = doc.createElement("canvas"), c, out, T = twin(w, h - ECH_HEAD, s, opt);
    cv.width = Math.round(w * s); cv.height = Math.round(h * s);
    c = cv.getContext ? cv.getContext("2d") : null;
    try {
      out = echOf(T.chart).canvas();
      if (c) {
        var P = echOf(T.chart).pal();
        c.fillStyle = P.bg; c.fillRect(0, 0, cv.width, cv.height);
        if (out && c.drawImage) c.drawImage(out, 0, Math.round(ECH_HEAD * s));
        head(c, w, s, P, T.chart);
        cv._pal = P;
      }
    } finally { T.end(); }
    return cv;
  }
  // The second chart itself: { chart, end() }, for whoever needs it longer than a picture does (src/chart-video.js). opt.bars: other bars than
  // the chart's own, with their zone and session.
  function twin(w, h, s, opt) {
    var oo = o(), src = opt.bars || ctx.src(), dark = !!ctx.pal().dark, own = opt.dark === undefined || opt.dark === dark, st = strip(getState(), opt.drawings !== false && oo.drawHide !== true), k;
    var host = ctx.mk("div", "ec-shr-off", ctx.root);
    host.style.width = w + "px";
    ctx.attr(host, "aria-hidden", "true");
    var ch = null;
    function end() { if (ch) ch.destroy(); ch = null; if (host.parentNode) host.parentNode.removeChild(host); }
    try {
      ch = ecCreate(host, {
        name: oo.name, legendName: false, locale: oo.locale, labels: oo.labels, timeZone: opt.zone || api.getZone() || oo.timeZone, session: opt.session !== undefined ? opt.session : oo.fetched && api.getFetched() ? oo.fetched.session : oo.session, separators: oo.separators, intraday: opt.bars ? true : oo.intraday, price: oo.price, currency: oo.currency, volume: oo.volume, change: oo.change,
        grid: oo.grid, minBars: oo.minBars, rightOffset: oo.rightOffset, theme: own ? oo.theme : opt.dark ? "dark" : "light", toolbar: false, ranges: false, drawTools: false, replay: false,
        alerts: false, commands: false, view3d: false, height: Math.max(120, h), pixelRatio: s
      });
      // A page's own colours, set on this chart (the developers' library), when the picture keeps its light or dark.
      var from = ctx.root.style, to = host.firstChild ? host.firstChild.style : null, any = false;
      if (own && to && to.setProperty && from.length) for (k = 0; k < from.length; k++) if (String(from[k]).indexOf("--ec-") === 0) { to.setProperty(from[k], from.getPropertyValue(from[k])); any = true; }
      if (any) ch.setOptions({});
      ctx.ask("copyTo", ch);
      ch.setData(src);
      var cs = ctx.compares(), list = [], pg = ctx.page();
      for (k = 0; k < cs.length; k++) list.push({ name: cs[k].name, t: cs[k].raw.t, c: cs[k].raw.c, color: cs[k].color });
      delete st.compare; delete st.period;
      st.span = ctx.getSpan() || undefined;
      if (opt.bars) { delete st.interval; delete st.range; delete st.span; }
      st.type = ctx.type();
      if (st.drawings) for (k = 0; k < st.drawings.length; k++) st.drawings[k].id = "";
      ch.setState(st);
      if (list.length) ch.setCompare(list);
      ch.setRanges(pg.ranges);
      ch.setMarkers(pg.markers);
      ch.setLines(pg.lines.filter(function (l) { return l.kind !== "alert"; }));
      if (list.length && st.range) ch.setState({ v: 1, range: st.range });
      return { chart: ch, end: end };
    } catch (e) { end(); throw e; }
  }
  function rtl() { try { return win.getComputedStyle(ctx.root).direction === "rtl"; } catch (e) { return false; } }
  function font(P, size, weight, s) { return weight + " " + (size * s).toFixed(1) + "px " + P.font; }
  // The length of the longest start of a text that is no wider than max, found by halving: a few measurements whatever
  // the text's length.
  function fits(c, t, max) {
    var a = 0, b = t.length, m;
    while (a < b) { m = (a + b + 1) >> 1; if (c.measureText(t.slice(0, m)).width <= max) a = m; else b = m - 1; }
    return a;
  }
  // A text cut to a width, with an ellipsis. A long text is first cut near the width, so that a name of a hundred thousand
  // letters is fitted as quickly as one of twenty.
  function fit(c, t, max) {
    t = String(t).slice(0, ECH_TEXT);
    if (t.length > 64) t = t.slice(0, fits(c, t, max) + 2);
    if (c.measureText(t).width <= max) return t;
    while (t.length > 1 && c.measureText(t + "\u2026").width > max) t = t.slice(0, -1);
    return t + "\u2026";
  }
  function daysText() {
    var D = ctx.D(), v = api.getView(), kind = ctx.intraday() ? "shortT" : "short", per = ctx.pressed(), w = W();
    if (!D.n) return "";
    // The first bar with any of it in view: a period starts at the edge between two bars.
    var t = ctx.dateText(D.t[Math.max(0, Math.min(D.n - 1, Math.ceil(v.i0 - 0.5 + 1e-6)))], kind) + " \u2013 " + ctx.dateText(v.to, kind);
    // Minutes, weeks and longer bars are named; a day's need no word.
    var iv = api.getIntervals().filter(function (x) { return x.on && x.code !== "1D"; })[0];
    if (iv) t = iv.name + " \u00b7 " + t;
    return per && per !== "All" && o().ranges !== false && w["p" + per + "Tip"] ? w["p" + per + "Tip"] + " \u00b7 " + t : t;
  }
  function head(c, w, s, P, ch) {
    var L = ch._state().L, D = ctx.D(), a = L.i0, b = Math.min(L.i1, D.n - 1), R = rtl(), pad = 12 * s, small = w < 420, x0 = R ? w * s - pad : pad, x1 = R ? pad : w * s - pad, used = 0;
    c.textBaseline = "alphabetic";
    // Figures run left to right on every page (else a sign would jump behind its number); the name as the page's text does.
    if ("direction" in c) c.direction = "ltr";
    while (a <= b && !(D.c[a] === D.c[a])) a++;
    while (b >= a && !(D.c[b] === D.c[b])) b--;
    if (b >= a && D.n) {
      var pt = ctx.priceText(D.c[b]), g = D.c[a] ? (D.c[b] / D.c[a] - 1) * 100 : NaN, gt = g === g ? ctx.pctText(g) : "";
      c.textAlign = R ? "left" : "right";
      c.font = font(P, small ? 13 : 16, 700, s); c.fillStyle = P.ink; c.fillText(pt, x1, 22 * s); used = c.measureText(pt).width;
      c.font = font(P, 12, 600, s); c.fillStyle = g >= 0 ? P.rise : P.fall; if (gt) c.fillText(gt, x1, 39 * s);
      used = Math.max(used, c.measureText(gt).width) + 14 * s;
    }
    c.textAlign = R ? "right" : "left";
    if ("direction" in c) c.direction = R ? "rtl" : "ltr";
    c.font = font(P, small ? 14 : 18, 700, s); c.fillStyle = P.ink;
    c.fillText(fit(c, o().name || W().chart, w * s - 2 * pad - used), x0, 22 * s);
    c.font = font(P, 12, 500, s); c.fillStyle = P.muted;
    c.fillText(fit(c, daysText(), w * s - 2 * pad - used), x0, 39 * s);
  }
  // The places of the charts of a layout in a w by h box: [x, y, w, h] each.
  function places(n, lay, w, h) {
    var a = Math.floor(w / 2), b = Math.floor(h / 2), g = Math.floor(w * 0.58);
    if (n < 2) return [[0, 0, w, h]];
    if (n === 2) return lay === "2v" ? [[0, 0, w, b], [0, b, w, h - b]] : [[0, 0, a, h], [a, 0, w - a, h]];
    if (n === 3) return [[0, 0, g, h], [g, 0, w - g, b], [g, b, w - g, h - b]];
    return [[0, 0, a, b], [a, 0, w - a, b], [0, b, a, h - b], [a, b, w - a, h - b]];
  }
  // The whole picture: the charts, and under them whose it is and the credit of every source, in as many lines as it takes.
  function picture(opt) {
    opt = opt || {};
    var list = opt.all ? all() : [], n = list.length, S = ECH_SIZES[opt.size], L = ctx.L(), w, h, s, k;
    if (!n) { list = [api]; n = 1; }
    if (S) { w = n > 1 ? S.all : S.css; s = S.w / w; h = S.h / s; }
    else if (n > 1) { w = 1200; h = 780; s = 1.5; }
    else { w = Math.max(300, L.W || 600); h = Math.max(160, L.H || 380) + ECH_HEAD + 30; s = Math.max(1, Math.min(4, Math.max(2, +win.devicePixelRatio || 1), 3600 / w)); }
    var cv = doc.createElement("canvas"), c = cv.getContext ? cv.getContext("2d") : null, own = "", srcs = [], cr, lines = [], pad = 12 * s, mh = 17 * s;
    cv.width = S ? S.w : Math.round(w * s); cv.height = S ? S.h : Math.round(h * s);
    if (!c) return null;
    for (k = 0; k < n; k++) if (echOf(list[k])) { cr = echOf(list[k]).credits(); own = own || cr[0]; for (var j = 0; j < cr[1].length; j++) if (srcs.indexOf(cr[1][j]) < 0) srcs.push(cr[1][j]); }
    var P0 = ctx.pal(), fnt = P0.font;
    if (own) srcs.unshift(own + " \u00b7"); // a licensed business's name
    // The credit beside the mark where it fits in two lines, else under it.
    var mw = ECM_W / ECM_H * mh + 18 * s, room = cv.width - 2 * pad - mw, under = false;
    c.font = font(P0, 10.5, 500, s);
    lines = wrap(c, srcs.join(" "), room);
    if (lines.length > 2) { under = true; lines = wrap(c, srcs.join(" "), cv.width - 2 * pad); }
    // The credit takes four tenths of the picture at most: the lines after that are left out, with an ellipsis.
    var lh = 13.5 * s, most = Math.max(2, Math.floor((cv.height * 0.4 - 38 * s) / lh));
    if (lines.length > most) { lines.length = most; lines[most - 1] = lines[most - 1].replace(/.\u2026?$/, "\u2026"); }
    var foot = Math.round(Math.max(28 * s, (under ? 24 * s : 0) + lines.length * lh + 14 * s)), P = null, at = places(n, opt.layout || layoutOf(), w, (cv.height - foot) / s);
    for (k = 0; k < n && k < at.length; k++) {
      var q = at[k], one = echOf(list[k]) ? echOf(list[k]).cell(q[2], q[3], s, opt) : null;
      if (!one) continue;
      if (!P) { P = one._pal || P0; c.fillStyle = P.bg; c.fillRect(0, 0, cv.width, cv.height); }
      if (c.drawImage) c.drawImage(one, Math.round(q[0] * s), Math.round(q[1] * s));
      c.fillStyle = P.line;
      if (q[0]) c.fillRect(Math.round(q[0] * s), Math.round(q[1] * s), Math.max(1, Math.round(s)), Math.round(q[3] * s));
      if (q[1]) c.fillRect(Math.round(q[0] * s), Math.round(q[1] * s), Math.round(q[2] * s), Math.max(1, Math.round(s)));
    }
    P = P || P0;
    var R = rtl(), top = cv.height - foot, y;
    c.fillStyle = P.line; c.fillRect(0, top, cv.width, Math.max(1, Math.round(s)));
    if ("direction" in c) c.direction = R ? "rtl" : "ltr";
    c.textBaseline = "middle";
    y = under ? top + 15 * s : top + foot / 2 + s * 0.5;
    c.font = font({ font: fnt }, 13, 700, s);
    ecmDraw(win, c, R ? cv.width - pad - ECM_W / ECM_H * mh : pad, y - mh / 2, mh, P.ink, P.muted, "");
    c.textBaseline = "middle"; c.textAlign = R ? "right" : "left";
    c.font = font({ font: fnt }, 10.5, 500, s); c.fillStyle = P.muted;
    if (!under) c.textAlign = R ? "left" : "right";
    y = under ? top + 24 * s + 7 * s + lh / 2 : top + foot / 2 + s * 0.5 - (lines.length - 1) * lh / 2;
    for (k = 0; k < lines.length; k++) c.fillText(lines[k], under === R ? cv.width - pad : under || R ? pad : cv.width - pad, y + k * lh);
    return cv;
  }
  function layoutOf() { var a = share().all; try { return a && typeof a.layout === "function" ? a.layout() : ""; } catch (e) { return ""; } }
  // Lines no wider than max: broken at spaces, between the characters of Chinese and Japanese (which have no spaces; a
  // closing mark stays with what it closes), and anywhere in a word too long for a line (Thai).
  // A text longer than ECH_TEXT is cut there and ends with an ellipsis; a long word is cut near the width by halving
  // (fits() above) before the letters are tried one at a time.
  function wrap(c, text, max) {
    var ws = String(text || ""), out = [], line = "", k, j, bits;
    ws = (ws.length > ECH_TEXT ? ws.slice(0, ECH_TEXT) + "\u2026" : ws).split(" ");
    function add(bit, gap) {
      var t = line ? line + gap + bit : bit;
      if (!line || c.measureText(t).width <= max) line = t; else { out.push(line); line = bit; }
      if (c.measureText(line).width <= max || line.length < 2) return;
      var rest = line, n;
      while (rest.length > 1 && c.measureText(rest).width > max) {
        for (n = rest.length > 64 ? Math.min(rest.length - 1, fits(c, rest, max) + 2) : rest.length - 1; n > 1 && c.measureText(rest.slice(0, n)).width > max; ) n--;
        // (not before a mark that is written over or under the letter before it, nor inside a pair)
        while (n > 1 && /[\u0300-\u036f\u0e31\u0e34-\u0e3a\u0e47-\u0e4e\udc00-\udfff]/.test(rest.charAt(n))) n--;
        out.push(rest.slice(0, n)); rest = rest.slice(n);
      }
      line = rest;
    }
    for (k = 0; k < ws.length; k++) {
      bits = ws[k].match(/[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef\u3000-\u303f][\u3001\u3002\u300d\u300f\u30fb\u30fc\uff01\uff09\uff0c\uff1a\uff1b\uff1f]*|[^\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef\u3000-\u303f]+/g) || [ws[k]];
      for (j = 0; j < bits.length; j++) add(bits[j], j ? "" : " ");
    }
    if (line) out.push(line);
    return out;
  }
  function pictureURL(opt) {
    opt = opt || {};
    var cv = picture({ size: opt.size, dark: opt.theme === "dark" ? true : opt.theme === "light" ? false : undefined, drawings: opt.drawings, all: opt.all === true });
    return cv && cv.toDataURL ? cv.toDataURL("image/png") : "";
  }

  // ---- the window (echWindow, below), made at its first use ----
  var me = null;
  function open(many) {
    if (!o().share || dead) return api;
    ctx.closeMenu(false);
    if (!me) me = echWindow(ctx, {
      share: share, all: all, link: linkOf, title: titleOf, back: function () { return shBtn && shBtn.parentNode ? shBtn : null; },
      picture: function (c) { return picture({ size: c.size === "shown" ? "" : c.size, dark: c.dark, drawings: c.draws, all: c.many }); },
      alt: function (many) { var v = api.getView(), n = ctx.D().n; return fill(W().shAlt, { name: names(many), from: n ? ctx.dateText(v.from, "short") : "", to: n ? ctx.dateText(v.to, "short") : "" }); },
      file: fileName, num: function (n) { return H.fmtNum(n, 0, o().locale); },
      draws: function () { return o().drawHide !== true; },
      video: function () { return ctx.ask("video")[0] || null; }
    });
    me.open(many);
    return api;
  }
  function fileName(many) {
    var oo = o(), slug = String(many ? "" : oo.name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), D = ctx.D(), t = D.n ? D.t[D.n - 1] : Date.now();
    return (W().saveName || "chart") + (slug ? "-" + slug : "") + "-" + new Date(t).toISOString().slice(0, 10) + ".png";
  }

  // ---- the toolbar, the phone's menu, the command palette ----
  var shBtn = null;
  function on() { return !!o().share; }
  api.getState = getState;
  api.setState = setState;
  api.picture = pictureURL;
  api.shareLink = function (opt) { return linkOf(!!(opt && opt.all), !(opt && opt.drawings === false)).href; };
  api.share = function (opt) { return open(!!(opt && opt.all)); };
  api._echName = function () { return String(o().name || W().chart); };
  ECH_OF.push([api, { cell: cell, twin: twin, days: daysText, credits: ctx.credits, canvas: function () { return bare ? bare() : ctx.canvas(); }, pal: ctx.pal, box: function () { return me && me.box(); } }]);
  return {
    data: function () { if (pend && ctx.D().n) place(); },
    event: function (name) { if (name === "options" || name === "drawings" || name === "compare" || name === "range" || name === "panes") changed(); },
    escape: function (t) { return !!me && me.escape(t); },
    // At the end of the row at every width, never in the "more" menu; its word gives way where room is short (the engine's
    // fitToolbar and applyNarrow).
    last: function (g) {
      shBtn = null;
      if (!on()) return;
      var w = W(), b = shBtn = ctx.btn(g, "ec-shr-open", "", w.shTitle, function () { open(all().length > 1 && share().all.first === true); }), t;
      ctx.icon("share", b);
      t = ctx.TB().shareT = ctx.mk("span", "ec-btn-t", b);
      t.textContent = w.shBtn;
      // The name holds the word shown, for who speaks to the computer.
      ctx.attr(b, "aria-label", w.shTitle.toLowerCase().indexOf(w.shBtn.toLowerCase()) < 0 ? w.shBtn + ", " + w.shTitle : w.shTitle);
      ctx.attr(b, "aria-haspopup", "dialog");
    },
    commands: function (add) { if (on()) add("share", W().cmdTools || W().cmdView, W().shTitle, function () { open(false); }, { kw: W().shCopyLink + " " + W().shPicture }); },
    close: function () { dead = true; ctx.unlater(stT); if (me) me.close(false); for (var k = ECH_OF.length - 1; k >= 0; k--) if (ECH_OF[k][0] === api) ECH_OF.splice(k, 1); }
  };
}
// ---- window: the Share window by itself. scripts/build.mjs puts this part (to "window end"), with the words above, into
// public/chartshare.js too, which the site's 3D charts fetch at the first press of their Share button, so it names nothing
// outside itself but ecmOurs() of src/chart-mark.js.
// echWindow(ctx, K): ctx, the chart's own parts (doc, win, root, stage, uid, mk, attr, on, icon, later, unlater, announce, W, pal);
// K, what it shares: share() (its options), all() (the charts there are to share together), link(many, draws), title(many),
// picture(choice) (a canvas), alt(many), file(many), num(n), back() (the button, for the focus), video() (another window, for a video, or null), and draws() where the picture has
// drawings, sizes and colours to choose. Returns { open(many), close(focus), escape(target), box() }.
function echWindow(ctx, K) {
  var doc = ctx.doc, win = ctx.win;
  // One window over the page (a sheet over the whole screen on a phone): the picture as it will be, with its size and
  // colours; the link, the reader's to copy; the device's own share sheet where there is one; and plain links that open a
  // new post on each network, which load nothing of theirs here.
  function W() { return ctx.W(); }
  var B = null, choice = { size: "wide", dark: undefined, draws: true };
  function el(tag, cls, parent, text) { var e = ctx.mk(tag, cls, parent); if (text !== undefined) e.textContent = text; return e; }
  function button(parent, cls, text, fn) { var b = el("button", cls, parent, text); b.type = "button"; ctx.on(b, "click", fn); return b; }
  function seg(parent, label, list, cur, fn) {
    var g = el("div", "ec-seg ec-shr-seg", parent), bs = [];
    ctx.attr(g, "role", "group"); ctx.attr(g, "aria-label", label);
    list.forEach(function (x) {
      var b = button(g, "", x[1], function () { for (var k = 0; k < bs.length; k++) ctx.attr(bs[k], "aria-pressed", bs[k] === b ? "true" : "false"); fn(x[0]); });
      if (x[2]) b.title = x[2];
      ctx.attr(b, "aria-pressed", x[0] === cur ? "true" : "false");
      bs.push(b);
    });
    return g;
  }
  // What the window says stands at its foot, over whatever is scrolled there: the button pressed (at) stays above it.
  function say(t, at) {
    if (!B) return;
    B.status.textContent = ""; B.status.textContent = t;
    var under = at && at.getBoundingClientRect ? at.getBoundingClientRect().bottom + 8 - B.status.getBoundingClientRect().top : 0;
    if (under > 0) B.box.scrollTop += under;
  }
  // The words of a button give way to "Copied" for two seconds.
  function flash(b, text) {
    var was = b._was || b.textContent;
    b._was = was; b.textContent = text; b.className += " ec-shr-done";
    ctx.unlater(b._t);
    b._t = ctx.later(function () { b.textContent = was; b._was = ""; b.className = b.className.replace(/ ec-shr-done/g, ""); }, 2000);
  }
  function close(focus) {
    if (!B) return;
    var b = B;
    B = null;
    ctx.unlater(b.t);
    if (b.ov.parentNode) b.ov.parentNode.removeChild(b.ov);
    // The button may have been drawn anew while the window was open (the page's figures came): then the one in its place.
    if (focus) { var f = b.back && doc.documentElement.contains(b.back) && !b.back.hidden ? b.back : K.back() || ctx.stage; if (f && f.focus) f.focus(); }
  }
  function open(many) {
    var w = W(), S = K.share(), nav = win.navigator || {}, hasUrl = typeof S.url === "function" || (S.url === "page" && !!echPageUrl(win)), list = K.all(), app = appsOk(hasUrl), first = app && coarse();
    close(false);
    choice.draws = K.draws ? K.draws() : true;
    choice.dark = undefined;
    choice.many = many === true && list.length > 1;
    var back = doc.activeElement && doc.activeElement !== doc.body ? doc.activeElement : null;
    var ov = ctx.mk("div", "ec-shr", ctx.root), box = el("div", "ec-shr-box", ov), hd = el("div", "ec-shr-hd", box), title = el("div", "ec-shr-title", hd, choice.many ? w.shTitleAll : w.shTitle);
    B = { ov: ov, head: title, box: box, back: back, link: { href: "" }, blob: null, cv: null, t: 0, posts: [] };
    title.id = ctx.uid + "-shr"; ctx.attr(title, "role", "heading"); ctx.attr(title, "aria-level", "2");
    ctx.attr(box, "role", "dialog"); ctx.attr(box, "aria-modal", "true"); ctx.attr(box, "aria-labelledby", title.id);
    var x = button(hd, "ec-shr-x", "", function () { close(true); });
    if (ctx.icons.close) ctx.icon("close", x); else x.textContent = "\u00d7";
    ctx.attr(x, "aria-label", w.shClose); x.title = w.shClose;
    // A press on the dimmed page closes it; one that began inside the window (selecting the link) does not.
    var downOn = null;
    ctx.on(ov, "pointerdown", function (e) { downOn = e.target; e.stopPropagation(); });
    ctx.on(ov, "click", function (e) { if (e.target === ov && downOn === ov) close(true); });
    ctx.on(ov, "keydown", keys);
    if (list.length > 1) seg(box, w.shScope, [["one", w.shOne], ["all", echFill(w.shAll, { n: K.num(list.length) })]], choice.many ? "all" : "one", function (v) { choice.many = v === "all"; renew(); });
    // Where videos can be made too (src/chart-video-door.js): { text, pic, label, open(button, done) } leads to the other window.
    var vid = K.video && K.video();
    if (vid) var vseg = seg(box, vid.label, [["pic", w.shPicture], ["video", vid.text]], "pic", function (v) {
      var b = B, at = vseg.lastChild;
      if (v !== "video") return;
      ctx.attr(vseg, "aria-busy", "true");
      vid.open(b.back, function (err) { if (B !== b) return; if (err) { ctx.attr(vseg, "aria-busy", null); ctx.attr(at, "aria-pressed", "false"); ctx.attr(vseg.firstChild, "aria-pressed", "true"); say(err); } else close(false); });
    });
    // On a phone or tablet the device's own list of apps comes first, large; elsewhere among the rest.
    function appBtn(at, cls) { B.apps = button(at, "ec-shr-btn " + cls, w.shApps, apps); }
    if (first) appBtn(box, "ec-shr-main ec-shr-first");
    var body = el("div", "ec-shr-body", box);

    var right = el("div", "ec-shr-side", body);
    if (hasUrl) {
      var lk = el("div", "ec-shr-part", right), lab = el("label", "ec-shr-h", lk, w.shLink), row = el("div", "ec-shr-row", lk), inp = B.inp = el("input", "ec-shr-in", row);
      inp.type = "text"; inp.id = ctx.uid + "-shl"; inp.readOnly = true; ctx.attr(inp, "readonly", "readonly"); ctx.attr(lab, "for", inp.id); ctx.attr(inp, "spellcheck", "false"); ctx.attr(inp, "dir", "ltr");
      B.lnote = el("p", "ec-shr-note", lk); B.lnote.id = ctx.uid + "-shn"; ctx.attr(inp, "aria-describedby", B.lnote.id);
      ctx.on(inp, "focus", function () { if (inp.select) inp.select(); });
      B.copy = button(row, "ec-shr-btn ec-shr-main", w.shCopyLink, copyLink);
    }
    if (K.draws) {
    var dl = el("label", "ec-shr-chk", right), dc = B.dc = el("input", "", dl);
    dc.type = "checkbox"; dc.checked = choice.draws;
    el("span", "", dl, w.shDraw);
    ctx.on(dc, "change", function () { choice.draws = !!dc.checked; renew(); });
    }
    if (app && !first) appBtn(right, "ec-shr-wide");
    if (hasUrl) {
      var po = el("div", "ec-shr-part", right), ph = el("div", "ec-shr-h", po, w.shPost), ul = el("ul", "ec-shr-posts", po);
      ph.id = ctx.uid + "-shp"; ctx.attr(ul, "aria-labelledby", ph.id);
      B.po = po;
      echPosts(w).forEach(function (p) {
        var a = el("a", "ec-shr-post", el("li", "", ul));
        echMark(ctx, a, p[2], p[4]);
        el("span", "", a, p[0]);
        if (p[3]) { ctx.attr(a, "target", "_blank"); ctx.attr(a, "rel", "noopener noreferrer nofollow"); el("span", "ec-vh", a, " (" + w.shNewTab + ")"); }
        B.posts.push([a, p[1]]);
      });
      el("p", "ec-shr-note", po, w.shElse);
      B.pnote = el("p", "ec-shr-note", po, w.shPostNote);
    }

    var left = el("div", "ec-shr-pic", body), pic = B.pic = el("div", "ec-shr-cv", left);
    ctx.attr(left, "role", "group"); ctx.attr(left, "aria-label", w.shPicture);
    if (K.draws) {
    var opts = el("div", "ec-shr-opts", left);
    seg(opts, w.shSize, [["wide", w.shWide, "1200 \u00d7 630"], ["square", w.shSquare, "1080 \u00d7 1080"], ["shown", w.shShown]], choice.size, function (v) { choice.size = v; draw(); });
    seg(opts, w.shTheme, [["light", w.shLight], ["dark", w.shDark]], ctx.pal().dark ? "dark" : "light", function (v) { choice.dark = v === "dark"; draw(); });
    }
    var acts = el("div", "ec-shr-row ec-shr-acts", left);
    if (win.ClipboardItem && echAllowed(doc, "clipboard-write") && nav.clipboard && nav.clipboard.write) B.copyPic = button(acts, "ec-shr-btn", w.shCopyPic, copyPic);
    B.save = button(acts, "ec-shr-btn", w.save, savePic);
    pic.hidden = false;
    B.status = el("p", "ec-shr-status", box);
    ctx.attr(B.status, "role", "status");
    link();
    draw();
    var f = first ? B.apps : B.copy && !B.copy.disabled ? B.copy : B.save;
    if (f.focus) f.focus();
    ctx.announce(w.shOpened);
  }
  // Tab stays in the window, Escape closes it, and no key in it is the chart's or the page's.
  function keys(e) {
    e.stopPropagation();
    if (!B) return;
    if (e.key === "Escape") { e.preventDefault(); close(true); return; }
    if (e.key !== "Tab") return;
    var list = [], k;
    (function walk(n) {
      for (var j = 0; n.childNodes && j < n.childNodes.length; j++) {
        var c = n.childNodes[j];
        if (c.hidden || c.nodeType !== 1) continue;
        if (/^(BUTTON|INPUT|A)$/i.test(c.tagName) && !c.disabled && (c.tagName.toUpperCase() !== "A" || c.getAttribute("href"))) list.push(c); else walk(c);
      }
    })(B.box);
    if (!list.length) return;
    k = list.indexOf(doc.activeElement);
    if (e.shiftKey ? k <= 0 : k === list.length - 1 || k < 0) { e.preventDefault(); list[e.shiftKey ? list.length - 1 : 0].focus(); }
  }
  function renew() { B.head.textContent = choice.many ? W().shTitleAll : W().shTitle; link(); draw(); }
  function link() {
    if (!B || !B.inp) return;
    var w = W(), L = K.link(choice.many, choice.draws), t = K.title(choice.many), k, n = L.href.length;
    B.link = L; B.title = t;
    B.inp.value = L.href;
    B.copy.disabled = !n;
    B.po.hidden = !n;
    B.pnote.hidden = L.plain;
    B.lnote.textContent = !n ? w.shTooLong : L.page ? w.shPage : L.plain ? w.shPlain : n > 2000 ? echFill(w.shLong, { n: K.num(n) }) + " " + w.shCarries : w.shCarries;
    for (k = 0; k < B.posts.length; k++) ctx.attr(B.posts[k][0], "href", n ? B.posts[k][1](encodeURIComponent(L.href), encodeURIComponent(t)) : null);
  }
  // The picture is made a moment after the window shows, so that the window opens at once however long the chart takes.
  function draw() {
    if (!B) return;
    var b = B;
    b.blob = null;
    ctx.attr(b.pic, "aria-busy", "true");
    ctx.unlater(b.t);
    b.t = ctx.later(function () {
      if (B !== b) return;
      var cv = null;
      try { cv = K.picture(choice); }
      catch (e) { if (win.console && win.console.error) win.console.error("chart share: ", e); }
      while (b.pic.firstChild) b.pic.removeChild(b.pic.firstChild);
      ctx.attr(b.pic, "aria-busy", null);
      b.cv = cv;
      b.save.disabled = !cv;
      if (!cv) return;
      cv.className = "ec-shr-img";
      ctx.attr(cv, "role", "img");
      ctx.attr(cv, "aria-label", K.alt(choice.many));
      b.pic.appendChild(cv);
      // Ready before it is asked for: a phone lets a page copy or share only at once after a tap.
      if (cv.toBlob) cv.toBlob(function (x) { if (B === b && b.cv === cv) b.blob = x; }, "image/png");
    }, 30);
  }
  function blob() { return new win.Promise(function (ok, no) { if (B && B.blob) ok(B.blob); else if (B && B.cv && B.cv.toBlob) B.cv.toBlob(function (x) { if (x) ok(x); else no(new Error("no picture")); }, "image/png"); else no(new Error("no picture")); }); }
  function copyLink() {
    var b = B, nav = win.navigator || {}, w = W();
    if (!b || !b.link.href) return;
    function done() { if (B === b) { flash(b.copy, w.shCopied); say(w.shLinkCopied, b.copy); } }
    // The older way, for a browser without the Clipboard interface or one that refuses it.
    function old() {
      var ok = false;
      if (B !== b) return;
      try { b.inp.focus(); b.inp.select(); ok = !!(doc.execCommand && doc.execCommand("copy")); } catch (e) { ok = false; }
      if (ok) { b.copy.focus(); done(); } else say(w.shCopyFail, b.copy);
    }
    if (nav.clipboard && nav.clipboard.writeText) { try { nav.clipboard.writeText(b.link.href).then(done, old); } catch (e) { old(); } } else old();
  }
  function copyPic() {
    var b = B, nav = win.navigator, w = W();
    if (!b) return;
    function bad() { if (B === b) say(w.shPicFail, b.copyPic); }
    // (the picture's promise has a reader of its own: a window closed before the picture is made is no error to report)
    var pic = b.blob || blob();
    if (pic.then) pic.then(null, function () {});
    try { nav.clipboard.write([new win.ClipboardItem({ "image/png": pic })]).then(function () { if (B === b) { flash(b.copyPic, w.shCopied); say(w.shPicCopied, b.copyPic); } }, bad); } catch (e) { bad(); }
  }
  function savePic() {
    if (!B || !B.cv) return;
    var a = ctx.mk("a", "", ctx.root);
    a.href = B.cv.toDataURL("image/png");
    a.download = K.file(choice.many);
    a.hidden = true;
    a.click();
    ctx.root.removeChild(a);
    say(echSaves(win) ? W().shSaved : W().shSaveAsk, B.save);
  }
  // The device's own share sheet, with the picture where it takes files. Closing the sheet is no error. Whether a browser
  // is known to refuse it (a frame whose page did not allow it), or has nothing to send: a picture alone, and no way to send files.
  function appsOk(link) {
    var nav = win.navigator || {}, d = { url: "https://exchanges.com/" };
    if (typeof nav.share !== "function" || !echAllowed(doc, "web-share")) return false;
    try { if (!link) d = { files: [new win.File([""], "a.png", { type: "image/png" })] }; return nav.canShare ? !!nav.canShare(d) : link; } catch (e) { return false; }
  }
  function coarse() { try { return !!win.matchMedia("(pointer: coarse)").matches; } catch (e) { return false; } }
  function apps() {
    var b = B, nav = win.navigator, d = {}, f;
    if (!b) return;
    // Refused: the button goes, and the window says so.
    function no(e) {
      if (B !== b || !b.apps || (e && (e.name === "AbortError" || e.name === "InvalidStateError"))) return;
      b.apps.parentNode.removeChild(b.apps); b.apps = null;
      (b.copy && !b.copy.disabled ? b.copy : b.save).focus();
      say(W().shAppNo);
    }
    function go() {
      if (B !== b) return;
      d.title = b.title || K.title(choice.many); d.text = d.title;
      if (b.link.href) d.url = b.link.href;
      if (b.blob && win.File && nav.canShare) try { f = new win.File([b.blob], K.file(choice.many), { type: "image/png" }); if (nav.canShare({ files: [f], url: d.url, text: d.text })) d.files = [f]; } catch (e) { /* no files then */ }
      if (!d.url && !d.files) { no(); return; }
      try { var r = nav.share(d); if (r && r.then) r.then(null, no); } catch (e) { no(e); }
    }
    // Without a link the picture is all there is: wait the moment it takes.
    if (b.link.href || b.blob) go(); else blob().then(function (x) { b.blob = x; go(); }, no);
  }
  return { open: open, close: close, box: function () { return B; }, escape: function (t) { if (!B || (B.ov.contains && B.ov.contains(t))) return false; close(true); return true; } };
}
function echFill(t, v) { return String(t).replace(/\{(\w+)\}/g, function (m, k) { return v[k] === undefined ? m : String(v[k]); }); }
// { href, plain, page } of what options.share.url gives: "page", or a function of the state. Only an address of the web, and
// one that a link and a text box take as it is.
function echLink(win, url, state) {
  var r = url === "page" ? { href: echPageUrl(win), plain: true, page: true } : null;
  try { if (typeof url === "function") r = url(state()); } catch (e) { r = null; }
  if (typeof r === "string") r = { href: r };
  if (!r || typeof r.href !== "string" || !/^https?:\/\/[^\s"<>]+$/i.test(r.href)) return { href: "", plain: false };
  return { href: r.href, plain: r.plain === true, page: r.page === true };
}
// The words of a post: the page's own (title), else the chart's name. On other people's sites they do not speak of ours: the
// name, else the page's title.
function echTitle(ctx, title, name, many) {
  var w = ctx.W(), l = ctx.win.location;
  try { if (typeof title === "function") title = title(many); } catch (e) { title = ""; }
  if (typeof title === "string" && title) return title;
  if (!ecmOurs(l && l.hostname)) return name || ctx.doc.title || w.chart;
  return many ? echFill(w.shTextAll, { names: name }) : echFill(w.shText, { name: name || w.chart });
}
// The places a link can be sent to, the same in the same order as in public/share.js, the window of the site's pages: [name,
// its new-post address (u: the link, t: the words, both encoded), colour, whether it opens another website, mark]. The marks
// are Simple Icons 9.21 (CC0), 24 x 24. Their names are their own in every language. Nothing of theirs is loaded.
function echPosts(w) {
  return [
    ["WhatsApp", function (u, t) { return "https://wa.me/?text=" + t + "%20" + u; }, "#1da851", true,
      "M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"],
    [w.shEmail, function (u, t) { return "mailto:?subject=" + t + "&body=" + u; }, "#56657d", false,
      "M2 4h20a1 1 0 0 1 1 1v.6L12 13 1 5.6V5a1 1 0 0 1 1-1zm-1 4v11a1 1 0 0 0 1 1h20a1 1 0 0 0 1-1V8l-11 7.4z"],
    ["X", function (u, t) { return "https://x.com/intent/post?text=" + t + "&url=" + u; }, "#000", true,
      "M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"],
    ["LinkedIn", function (u) { return "https://www.linkedin.com/sharing/share-offsite/?url=" + u; }, "#0a66c2", true,
      "M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"],
    ["Facebook", function (u) { return "https://www.facebook.com/sharer/sharer.php?u=" + u; }, "#0866ff", true,
      "M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z"],
    ["Telegram", function (u, t) { return "https://t.me/share/url?url=" + u + "&text=" + t; }, "#2298d6", true,
      "M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"],
    ["Teams", function (u, t) { return "https://teams.microsoft.com/share?href=" + u + "&msgText=" + t; }, "#6264a7", true,
      "M20.625 8.127q-.55 0-1.025-.205-.475-.205-.832-.563-.358-.357-.563-.832Q18 6.053 18 5.502q0-.54.205-1.02t.563-.837q.357-.358.832-.563.474-.205 1.025-.205.54 0 1.02.205t.837.563q.358.357.563.837.205.48.205 1.02 0 .55-.205 1.025-.205.475-.563.832-.357.358-.837.563-.48.205-1.02.205zm0-3.75q-.469 0-.797.328-.328.328-.328.797 0 .469.328.797.328.328.797.328.469 0 .797-.328.328-.328.328-.797 0-.469-.328-.797-.328-.328-.797-.328zM24 10.002v5.578q0 .774-.293 1.46-.293.685-.803 1.194-.51.51-1.195.803-.686.293-1.459.293-.445 0-.908-.105-.463-.106-.85-.329-.293.95-.855 1.729-.563.78-1.319 1.336-.756.557-1.67.861-.914.305-1.898.305-1.148 0-2.162-.398-1.014-.399-1.805-1.102-.79-.703-1.312-1.664t-.674-2.086h-5.8q-.411 0-.704-.293T0 16.881V6.873q0-.41.293-.703t.703-.293h8.59q-.34-.715-.34-1.5 0-.727.275-1.365.276-.639.75-1.114.475-.474 1.114-.75.638-.275 1.365-.275t1.365.275q.639.276 1.114.75.474.475.75 1.114.275.638.275 1.365t-.275 1.365q-.276.639-.75 1.113-.475.475-1.114.75-.638.276-1.365.276-.188 0-.375-.024-.188-.023-.375-.058v1.078h10.875q.469 0 .797.328.328.328.328.797zM12.75 2.373q-.41 0-.78.158-.368.158-.638.434-.27.275-.428.639-.158.363-.158.773 0 .41.158.78.159.368.428.638.27.27.639.428.369.158.779.158.41 0 .773-.158.364-.159.64-.428.274-.27.433-.639.158-.369.158-.779 0-.41-.158-.773-.159-.364-.434-.64-.275-.275-.639-.433-.363-.158-.773-.158zM6.937 9.814h2.25V7.94H2.814v1.875h2.25v6h1.875zm10.313 7.313v-6.75H12v6.504q0 .41-.293.703t-.703.293H8.309q.152.809.556 1.5.405.691.985 1.19.58.497 1.318.779.738.281 1.582.281.926 0 1.746-.352.82-.351 1.436-.966.615-.616.966-1.43.352-.815.352-1.752zm5.25-1.547v-5.203h-3.75v6.855q.305.305.691.452.387.146.809.146.469 0 .879-.176.41-.175.715-.48.304-.305.48-.715t.176-.879Z"],
    ["Reddit", function (u, t) { return "https://www.reddit.com/submit?url=" + u + "&title=" + t; }, "#ff4500", true,
      "M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0zm5.01 4.744c.688 0 1.25.561 1.25 1.249a1.25 1.25 0 0 1-2.498.056l-2.597-.547-.8 3.747c1.824.07 3.48.632 4.674 1.488.308-.309.73-.491 1.207-.491.968 0 1.754.786 1.754 1.754 0 .716-.435 1.333-1.01 1.614a3.111 3.111 0 0 1 .042.52c0 2.694-3.13 4.87-7.004 4.87-3.874 0-7.004-2.176-7.004-4.87 0-.183.015-.366.043-.534A1.748 1.748 0 0 1 4.028 12c0-.968.786-1.754 1.754-1.754.463 0 .898.196 1.207.49 1.207-.883 2.878-1.43 4.744-1.487l.885-4.182a.342.342 0 0 1 .14-.197.35.35 0 0 1 .238-.042l2.906.617a1.214 1.214 0 0 1 1.108-.701zM9.25 12C8.561 12 8 12.562 8 13.25c0 .687.561 1.248 1.25 1.248.687 0 1.248-.561 1.248-1.249 0-.688-.561-1.249-1.249-1.249zm5.5 0c-.687 0-1.248.561-1.248 1.25 0 .687.561 1.248 1.249 1.248.688 0 1.249-.561 1.249-1.249 0-.687-.562-1.249-1.25-1.249zm-5.466 3.99a.327.327 0 0 0-.231.094.33.33 0 0 0 0 .463c.842.842 2.484.913 2.961.913.477 0 2.105-.056 2.961-.913a.361.361 0 0 0 .029-.463.33.33 0 0 0-.464 0c-.547.533-1.684.73-2.512.73-.828 0-1.979-.196-2.512-.73a.326.326 0 0 0-.232-.095z"]
  ];
}
function echMark(ctx, parent, color, path) {
  var i = ctx.mk("span", "ec-shr-mk", parent), NS = "http://www.w3.org/2000/svg", s, p;
  i.style.background = color;
  if (!ctx.doc.createElementNS) return;
  s = ctx.doc.createElementNS(NS, "svg"); p = ctx.doc.createElementNS(NS, "path");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.setAttribute("focusable", "false");
  p.setAttribute("d", path);
  s.appendChild(p); i.appendChild(s);
}
// The address of the page the chart stands on (options.share.url "page"), without the part after "#" and without what only
// says where a visitor came from (the list of query() in public/app.js); "" in a frame, whose address is not the page the
// reader sees, and where the address is none of the web's.
var ECH_FROM = /^(utm_[a-z]+|fbclid|gclid|gbraid|wbraid|msclkid|igshid|mc_cid|mc_eid|source|ref|now)(=|$)/i;
function echPageUrl(win) {
  var l, q;
  try {
    l = win.location;
    if ((win.top && win.top !== win.self) || !/^https?:$/.test(l.protocol) || !l.host) return "";
    q = String(l.search || "").replace(/^\?/, "").split("&").filter(function (x) { return x && !ECH_FROM.test(x); }).join("&");
    return l.protocol + "//" + l.host + (l.pathname || "/") + (q ? "?" + q : "");
  } catch (e) { return ""; }
}
// Whether the page may use a feature ("web-share"), as far as the browser says: false only where it is known to be refused.
// Whether a file the chart saves surely arrives: a frame whose page left out allow-downloads saves nothing and tells nobody, and in
// a frame of another website's page the chart cannot see which it is.
function echSaves(win) {
  try {
    for (var w = win, f; w.top && w.top !== w.self; w = w.parent) {
      f = w.frameElement;
      if (!f || (f.hasAttribute("sandbox") && !/(^|\s)allow-downloads(\s|$)/i.test(f.getAttribute("sandbox")))) return false;
    }
    return true;
  } catch (e) { return false; }
}
function echAllowed(doc, name) {
  var P = doc.permissionsPolicy || doc.featurePolicy;
  try { return !P || P.features().indexOf(name) < 0 || P.allowsFeature(name); } catch (e) { return true; }
}

// The window for a 3D chart (src/chart-3d.js), whose picture is the one shown: v its handle, S as options.share, words (each
// key's text; English where one is missing), back: the button pressed. The window's colours are the 3D chart's.
function echShare3(v, S, words, back) {
  var P = v._parts, doc = P.root.ownerDocument, win = doc.defaultView, W = {}, k, p = v._state().pal, host, ctx, me;
  if (S === false || !p) return null;
  for (k = 0; k < ECH_WORDS.length; k++) W[ECH_WORDS[k][0]] = (words && words[ECH_WORDS[k][0]]) || ECH_WORDS[k][1];
  W.save = P.W().save; W.chart = (words && words.chart) || "";
  S = S && typeof S === "object" ? S : {};
  if (v._shr) v._shr(); // the one before
  host = P.mk("div", "ec ec-shr-3d" + (p.dark ? " ec-dark" : " ec-light"), S.root || P.root); // S.root: the chart round it, whose 2D / 3D toggle would lie over the window
  if (host.style.setProperty) [["bg", p.bg], ["ink", p.ink], ["muted", p.muted], ["line", p.grid], ["accent", p.accent], ["font", p.font]].forEach(function (x) { host.style.setProperty("--ec-" + x[0], x[1]); });
  ctx = {
    doc: doc, win: win, root: host, stage: P.stage, uid: P.uid, mk: P.mk, attr: P.attr, icons: {}, W: function () { return W; }, announce: P.announce,
    on: function (e, type, fn) { e.addEventListener(type, fn); }, later: function (f, ms) { return setTimeout(f, ms); }, unlater: function (t) { clearTimeout(t); }
  };
  me = echWindow(ctx, {
    share: function () { return S; }, all: function () { return []; }, back: function () { return back && back.parentNode ? back : null; },
    link: function () { return echLink(win, S.url, function () { return null; }); }, title: function () { return echTitle(ctx, S.title, P.title(), false); },
    video: function () { return S.video || null; },
    picture: function () { return v.canvas(); }, alt: P.title, file: P.file, num: String
  });
  v._shr = function () { me.close(false); if (host.parentNode) host.parentNode.removeChild(host); };
  me.open(false);
  return me;
}
// ---- window end ----

var ECH_PLUGIN = {
  name: "share",
  setup: function (h) { ECH_H = h; for (var k = 0; k < ECH_WORDS.length; k++) h.words.push(ECH_WORDS[k]); },
  make: echMake,
  // Without a chart (ecAddon.of("share")).
  share3: echShare3, at: echOf, saves: echSaves, allowed: echAllowed, pack: echPack, unpack: echUnpack, is: echIs, clean: echState, more: echMore, strict: echStrict, MAX: ECH_MAX,
  type: function (t) { return typeof t === "string" && ECH_H.types.indexOf(t) >= 0; }
};
ecBareFor(ECH_PLUGIN);
ecAddon(ECH_PLUGIN);

export { echOf, echState, echMore, echPack, echUnpack, echIs, echCode, echDecode, echUtf8, echFromUtf8, echShort, echLong, echPrice, ECH_MAX, ECH_WORDS, ECH_DICT };
