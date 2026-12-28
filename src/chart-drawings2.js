// More drawing tools for the exchanges.com price chart (src/chart-engine.js, section 14), added in round 4 (Dec 2026):
// the tools professional traders rely on, and the editing that every drawing gets. Plain ES5 like the engine (var,
// function; no arrow functions, classes or template strings), drawn on the chart's canvas only, never with innerHTML.
//
// How it joins the engine: this file calls the engine's ecDrawPlugin() once when it is loaded, handing it ECX_PLUGIN.
// The engine then (a) lets setup() add the new types to EC_DRAW, the Draw menu's groups and the words (EC_WORDS), (b)
// asks ECX_PLUGIN.check() about a saved drawing of a new type (in ecDrawings, so getDrawings/setDrawings, kept layouts
// and the embeds all go through it) and (c) gives every chart its own helper from make(api): the one-line hooks marked
// "DX" in section 14 of the engine hand it the drawings of its own types and the moments it needs (painting, a handle
// dragged, a key). scripts/build.mjs puts this file after the engine in public/chart.js; the tests import both.
//
// New types, and the points each keeps ({ t, price } in time and price, like every drawing):
//   infoline  2  a trend line labelled with its change, %, bars and angle
//   cross     1  a horizontal and a vertical line through one point (its price and date on the axes)
//   regch     2  regression trend channel: the least-squares line through the closes between two dates, with bands
//                dev standard deviations away (dev, default 2); its points' prices are the line's, refitted on change
//   pitchfork 3  Andrews' pitchfork: the median from the first point through the middle of the other two, and its
//                parallels through them; schiff (median from halfway up between the first two points, at the first's
//                time) and mschiff (modified Schiff: from the middle of the first two points) are its variants
//   fibtime   2  Fibonacci time zones: lines at 0, 1, 2, 3, 5, 8, 13 ... times the bars between the two points
//   fibfan    2  Fibonacci fan: rays from the first point through the levels of the move at the second point's time
//   fibarc    2  Fibonacci arcs: half circles round the second point through the levels of the move
//   long      3  long position: entry (placed with one click), target and stop (both at the right edge's time)
//   short     3  short position: the same, the target under the entry
//   daterange 2  date range: bars, time and volume between two dates
//   dprange   2  date and price range: change, %, bars and time
//   callout   2  a note in a filled bubble (second point) pointing at the first point; text as a text note's
//   arrowup   1  an arrow marker under a price, pointing up (arrowdn: over it, pointing down)
//   brush     2+ a freehand stroke: press, drag and let go (at most ECX_BRUSH_MAX points)
// Added in December 2026 for library 1.8.0:
//   xabcd 5, abcd 4  price patterns, each leg labelled with how much of the one before it takes back
//   hns       7  head and shoulders, with its neckline; elliott 6 and elliottabc 4: a wave count (0 to 5; 0, A, B, C)
//   fibchan   3  Fibonacci channel: a line and its parallels at the levels of the distance to the third point
//   fibcirc   2  Fibonacci circles round the first point; fibttime 3: a move's length in bars laid off from a third point
//   gannfan   2  rays from the first point; the second gives the one that is one of price by one of time
//   gannbox   2  a box divided in price and in time; tri 3, circle 2 (centre, edge), ellipse 2 (a box's corners)
//   polyline, path  2+ straight pieces, as many as are clicked (at most ECX_MANY_MAX points): the last point clicked again
//                ends it, the first one closes it; a path ends in an arrowhead
//   curve     3  a bend from the first point to the second through the third; marker 2+: a highlighter, as the brush
//   plabel    1  a price in a label; dvwap 1: the volume-weighted average price from a bar on; dprofile 2: the volume at
//                each price between two dates (both worked out from the chart's bars, never kept)
// Every drawing may also keep hidden (true: not shown) and show (the kinds of interval it is shown on, ECX_SPANS). What
// is the reader's own habit and not the chart's (favourite tools, a style for each tool, "keep drawing", "lock all") is in
// the page's storage under ECX_KEY, or for the visit only where the page gave none.
// Every drawing, old types too, may also keep: width (1 to 4 pixels), dash ("dash" or "dot") and locked (true: it is
// selected but neither moved nor removed by Delete). The chart's option drawHide (a switch in the Draw menu) hides them
// all. A selected drawing gets a small bar of buttons over it: colour, width, line style, lock, duplicate and remove.
// Ctrl+C / Ctrl+V (Cmd on a Mac) copy and paste the selected drawing, also from one chart to another on the page, and
// Ctrl+D duplicates it.

import { ecDrawPlugin } from "./chart-engine.js";
import { hsVolProfile } from "./series-view.js";

// The number of points each new tool is placed with (one click each, or press, drag and let go for the first two),
// and what it keeps when that differs (n), as the engine's EC_DRAW holds for its own.
var ECX_TOOLS = {
  infoline: { place: 2 }, cross: { place: 1, full: true }, regch: { place: 2 },
  pitchfork: { place: 3 }, schiff: { place: 3 }, mschiff: { place: 3 },
  fibtime: { place: 2 }, fibfan: { place: 2 }, fibarc: { place: 2 },
  long: { place: 1, n: 3 }, short: { place: 1, n: 3 }, daterange: { place: 2 }, dprange: { place: 2 },
  callout: { place: 2, text: true }, arrowup: { place: 1 }, arrowdn: { place: 1 }, brush: { place: 2, free: true },
  xabcd: { place: 5 }, abcd: { place: 4 }, hns: { place: 7 }, elliott: { place: 6 }, elliottabc: { place: 4 },
  fibchan: { place: 3 }, fibcirc: { place: 2 }, fibttime: { place: 3 }, gannfan: { place: 2 }, gannbox: { place: 2 },
  tri: { place: 3 }, circle: { place: 2 }, ellipse: { place: 2 }, polyline: { place: 2, many: true }, path: { place: 2, many: true },
  curve: { place: 3 }, marker: { place: 2, free: true }, plabel: { place: 1 }, dvwap: { place: 1, vol: true }, dprofile: { place: 2, vol: true }
};
// free: drawn by dragging; many: as many points as are clicked; vol: needs trading volume.
var ECX_BRUSH_MAX = 400, ECX_MANY_MAX = 100;
var ECX_CHAN = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618];
var ECX_CIRC = [0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618];
var ECX_TTIME = [0, 0.382, 0.5, 0.618, 1, 1.382, 1.618, 2, 2.618];
var ECX_GANN = [[1, 8], [1, 4], [1, 3], [1, 2], [1, 1], [2, 1], [3, 1], [4, 1], [8, 1]]; // [price, time]
var ECX_GBOX = [0, 0.25, 0.382, 0.5, 0.618, 0.75, 1];
// The letters at a pattern's points.
var ECX_MARKS = { xabcd: "XABCD", abcd: "ABCD", elliott: "012345", elliottabc: "0ABC" };
// The kinds of interval a drawing can be kept to, by the length of a bar up to which each reaches.
var ECX_SPANS = [["min", 36e5, "spMin"], ["hour", 864e5, "spHour"], ["day", 6048e5, "spDay"], ["week", 24192e5, "spWeek"], ["month", Infinity, "spMonth"]];
// The reader's habits: { fav: [types], st: { type: { color?, width?, dash? } }, stay, lock }.
var ECX_KEY = "exc.ch.draw", ECX_HABITS = null;
var ECX_FIBT = [0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233];
var ECX_FAN = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
var ECX_ARC = [0.236, 0.382, 0.5, 0.618, 0.786, 1];
// The colours a drawing can be given from its bar: lines that read on the light and the dark background alike. ""
// is the theme's accent (no colour kept).
var ECX_COLORS = [["", "colTheme"], ["#2962ff", "colBlue"], ["#e53935", "colRed"], ["#16a34a", "colGreen"], ["#f59e0b", "colAmber"],
  ["#9333ea", "colPurple"], ["#0891b2", "colTeal"], ["#db2777", "colPink"], ["#78859b", "colGrey"]];
// The copied drawing (Ctrl+C), shared by the charts on the page: { dr, at, close }, close the price of its market at its
// first point's time (at).
var ECX_CLIP = null;
var ECX_H = null;

// The words of the new tools, as the engine's EC_WORDS holds them: [key, English, note for translators].
var ECX_WORDS = [
  // drawing tools added in round 4 (Dec 2026)
  ["infoline", "Info line", "drawing tool: a trend line labelled with its change in price, in percent, its number of bars and its angle"],
  ["cross", "Cross line", "drawing tool: a horizontal and a vertical line crossing at one point"],
  ["regch", "Regression trend channel", "drawing tool: the straight line that best fits the closing prices between two dates, with a band on each side two standard deviations wide"],
  ["pitchfork", "Andrews' pitchfork", "drawing tool: a median line and two parallel lines from three points (Andrews: a proper name)"],
  ["schiff", "Schiff pitchfork", "drawing tool: a variant of Andrews' pitchfork whose median line starts halfway up between its first two points (Schiff: a proper name)"],
  ["mschiff", "Modified Schiff pitchfork", "drawing tool: a variant of Andrews' pitchfork whose median line starts halfway between its first two points (Schiff: a proper name)"],
  ["fibtime", "Fibonacci time zones", "drawing tool: vertical lines at Fibonacci numbers (1, 2, 3, 5, 8 ...) of the bars between two points"],
  ["fibfan", "Fibonacci fan", "drawing tool: lines fanning out from one point through the Fibonacci levels of a move"],
  ["fibarc", "Fibonacci arcs", "drawing tool: half circles round the end of a move through its Fibonacci levels"],
  ["long", "Long position", "drawing tool: a planned buy, with its entry price, profit target and stop loss, and the risk/reward ratio"],
  ["short", "Short position", "drawing tool: a planned short sale, with its entry price, profit target and stop loss, and the risk/reward ratio"],
  ["daterange", "Date range", "drawing tool: measures the number of bars, the time and the volume between two dates"],
  ["dprange", "Date and price range", "drawing tool: measures the change in price, in percent, the number of bars and the time between two points"],
  ["callout", "Callout", "drawing tool: a note in a filled bubble with a pointer to a place on the chart"],
  ["arrowup", "Arrow up", "drawing tool: an arrow marker under a price, pointing up"],
  ["arrowdn", "Arrow down", "drawing tool: an arrow marker over a price, pointing down"],
  ["brush", "Brush", "drawing tool: a freehand line the reader draws by dragging"],
  ["drawChan", "Channels and pitchforks", "heading in the menu of drawing tools, over Parallel channel, Regression trend channel and the pitchforks"],
  ["drawMeas", "Measure and positions", "heading in the menu of drawing tools, over Long position, Short position and the range tools"],
  ["drawHide", "Hide all drawings", "a switch in the menu of drawing tools: hides every drawing on the chart until it is switched off"],
  ["brushHint", "Press and drag to draw. Select a drawing and press Delete to remove it.", "hint while the Brush tool is chosen"],
  ["infoText", "{change} ({pct}), {bars} bars, {angle}", "label of the Info line tool; {change}: the change in price with its sign, as '+1,250.00'; {pct}: as '+5.20%'; {bars}: a number of bars; {angle}: as '32.5°'"],
  ["posTarget", "Target {price}: {change} ({pct})", "label of a Long or Short position tool at its profit target; {price}: a price; {change}: the change in price from the entry, as '+12.50'; {pct}: as '+5.20%'"],
  ["posStop", "Stop {price}: {change} ({pct})", "label of a Long or Short position tool at its stop loss; {price}: a price; {change}: the change in price from the entry, as '-6.25'; {pct}: as '-2.60%'"],
  ["posRR", "Entry {price}, risk/reward {rr}", "label of a Long or Short position tool on its entry line; {price}: the entry price; {rr}: the profit target's distance divided by the stop's, as '2.00'"],
  ["posHitT", "Target reached in {bars} bars", "said on a Long or Short position tool when a later bar reached its profit target first; {bars}: a number"],
  ["posHitS", "Stop reached in {bars} bars", "said on a Long or Short position tool when a later bar reached its stop loss first; {bars}: a number"],
  ["dateText", "{bars} bars, {span}", "label of the Date range tool; {bars}: a number of bars; {span}: a length of time, as '12d 4h'"],
  ["dateVol", "{bars} bars, {span}, volume {vol}", "label of the Date range tool when the market has volume; {vol}: the volume traded over the range, as '1.2M'"],
  ["dpText", "{change} ({pct}), {bars} bars, {span}", "label of the Date and price range tool; {change}: the change in price with its sign; {pct}: as '+5.20%'; {bars}: a number; {span}: a length of time, as '12d 4h'"],
  ["durD", "{d}d", "a length of time in days, very short: {d} is a number of days, as '12d'"],
  ["durDH", "{d}d {h}h", "a length of time in days and hours, very short, as '3d 4h'"],
  ["durH", "{h}h", "a length of time in hours, very short, as '5h'"],
  ["durHM", "{h}h {m}m", "a length of time in hours and minutes, very short, as '2h 15m'"],
  ["durM", "{m}m", "a length of time in minutes, very short, as '45m'"],
  ["drawBar", "Drawing settings", "accessible name of the small row of buttons shown over a selected drawing"],
  ["drawColor", "Colour", "button over a selected drawing that opens its colours"],
  ["drawWidth", "Line width: {n}", "button over a selected drawing that makes its lines thicker in turn; {n}: the width now, 1 to 4"],
  ["drawDash", "Line style", "button over a selected drawing that turns its lines solid, dashed or dotted in turn"],
  ["drawLock", "Lock", "button over a selected drawing: lock it so that it cannot be moved or removed by mistake"],
  ["drawDup", "Duplicate", "button over a selected drawing that adds a copy of it, a little to the right"],
  ["drawDel", "Remove", "button over a selected drawing that removes it"],
  ["drawLocked", "This drawing is locked. Unlock it to move or remove it.", "hint when the reader tries to move or delete a locked drawing"],
  ["drawCopied", "{kind} copied. Press {key}+V to paste it.", "said when a drawing is copied; {kind}: as 'Trend line'; {key}: Ctrl, or the command key sign on a Mac"],
  ["drawPasted", "{kind} pasted.", "said when a copied drawing is pasted; {kind}: as 'Trend line'"],
  // drawing tools added in library 1.8.0 (Dec 2026)
  ["xabcd", "XABCD pattern", "drawing tool: a price pattern of five points called X, A, B, C and D"],
  ["abcd", "ABCD pattern", "drawing tool: a price pattern of four points called A, B, C and D"],
  ["hns", "Head and shoulders", "drawing tool: a price pattern of three peaks, the middle one the highest"],
  ["elliott", "Elliott wave, 1 to 5", "drawing tool: numbers the five waves of a move (Elliott: a proper name)"],
  ["elliottabc", "Elliott wave, A to C", "drawing tool: letters for the three waves of a correction (Elliott: a proper name)"],
  ["fibchan", "Fibonacci channel", "drawing tool: a line and parallels to it at the Fibonacci levels of a distance"],
  ["fibcirc", "Fibonacci circles", "drawing tool: circles round a point at the Fibonacci levels of a distance"],
  ["fibttime", "Fibonacci time extension", "drawing tool: vertical lines at Fibonacci multiples of the length of an earlier move, counted from a third point"],
  ["gannfan", "Gann fan", "drawing tool: lines fanning out from one point at fixed slopes (Gann: a proper name)"],
  ["gannbox", "Gann box", "drawing tool: a box divided in price and in time (Gann: a proper name)"],
  ["tri", "Triangle", "drawing tool: the shape"],
  ["circle", "Circle", "drawing tool: the shape"],
  ["ellipse", "Ellipse", "drawing tool: the shape, an oval"],
  ["polyline", "Polyline", "drawing tool: straight pieces joined at as many points as the reader clicks"],
  ["path", "Path with arrow", "drawing tool: straight pieces joined at as many points as the reader clicks, ending in an arrowhead"],
  ["curve", "Curve", "drawing tool: a bent line between two points"],
  ["marker", "Highlighter", "drawing tool: a broad see-through stroke, like a highlighter pen's"],
  ["plabel", "Price label", "drawing tool: a label with the price at a point of the chart"],
  ["dvwap", "VWAP from a point", "drawing tool: the volume-weighted average price from a chosen bar on (VWAP: the usual abbreviation)"],
  ["dprofile", "Volume profile of a range", "drawing tool: how much was traded at each price between two dates"],
  ["drawPat", "Patterns", "heading in the menu of drawing tools, over the price patterns (Head and shoulders ...)"],
  ["drawGann", "Fibonacci and Gann", "heading in the menu of drawing tools (two proper names)"],
  ["drawVol", "Volume", "heading in the menu of drawing tools, over the two tools that use trading volume"],
  ["drawFav", "Favourites", "heading in the menu of drawing tools, over the tools the reader marked with a star"],
  ["drawStar", "Add {name} to your favourites", "the star beside a drawing tool; {name}: the tool, as 'Trend line'"],
  ["drawUnstar", "Take {name} out of your favourites", "the star beside a favourite drawing tool; {name}: the tool, as 'Trend line'"],
  ["drawStay", "Keep drawing with the same tool", "a switch in the menu of drawing tools: the tool stays chosen after a drawing is placed"],
  ["drawLockAll", "Lock all drawings", "a switch in the menu of drawing tools: no drawing can be moved or removed until it is switched off"],
  ["drawAllLocked", "All drawings are locked. Unlock them in the Draw menu.", "hint when the reader tries to move or delete a drawing while all are locked; the menu is called 'Draw'"],
  ["drawList", "List of drawings", "opens a list of the drawings on this chart; also the list's title"],
  ["drawListX", "Close the list of drawings", "the cross that closes that list"],
  ["drawNone", "Nothing is drawn on this chart yet.", "in the list of drawings when there is none"],
  ["drawPick", "Show {name} on the chart", "a drawing's name in the list of drawings: a press selects it; {name}: as 'Trend line, 5 Dec 2026'"],
  ["drawHideOne", "Hide", "button: hides one drawing"],
  ["drawShowOne", "Show", "button: shows a hidden drawing again"],
  ["drawUnlock", "Unlock", "button: a locked drawing can be moved again"],
  ["drawHidden", "Hidden. The list of drawings in the Draw menu brings it back.", "hint after a drawing was hidden; the menu is called 'Draw'"],
  ["drawMore", "More settings", "button over a selected drawing that opens further settings"],
  ["drawStyle", "Use this style for new ones", "button over a selected drawing: its colour, width and line style are used for every new drawing of its kind"],
  ["drawStyled", "New drawings of this kind will look like this one.", "hint after that button was pressed"],
  ["drawFavOne", "Favourite tool", "button over a selected drawing: puts its tool among the favourites at the top of the menu"],
  ["drawOn", "Show on bars of", "heading over a row of switches: Minutes, Hours, Days, Weeks, Months; the drawing is shown only when the chart's bars are of a chosen length"],
  ["spMin", "Minutes", "a switch after 'Show on bars of'"],
  ["spHour", "Hours", "a switch after 'Show on bars of'"],
  ["spDay", "Days", "a switch after 'Show on bars of'"],
  ["spWeek", "Weeks", "a switch after 'Show on bars of'"],
  ["spMonth", "Months", "a switch after 'Show on bars of'"],
  ["drawNoVol", "This needs trading volume, and this chart has none.", "shown in place of a drawing that is worked out from the volume traded"],
  ["drawTurn", "Place {n} points in turn, from left to right.", "hint while a drawing tool with four to seven points is chosen; {n}: their number"],
  ["drawMany", "Place as many points as you like. Choose the last one again to finish, or the first one to close the shape.", "hint while the Polyline or Path tool is chosen"],
  ["drawPoint", "Point {n} of {count}: move with the arrow keys and press Enter.", "said to screen readers while a drawing with several points is placed"],
  ["drawPointM", "Point {n}: move with the arrow keys and press Enter. Press Enter twice on a bar to finish.", "said to screen readers while a drawing with any number of points is placed"],
  ["hnsL", "Left shoulder", "label on the Head and shoulders tool"],
  ["hnsH", "Head", "label on the Head and shoulders tool"],
  ["hnsR", "Right shoulder", "label on the Head and shoulders tool"],
  ["colTheme", "Theme colour", "a colour choice for a drawing: the chart's own accent colour"],
  ["colBlue", "Blue", "a colour choice for a drawing"],
  ["colRed", "Red", "a colour choice for a drawing"],
  ["colGreen", "Green", "a colour choice for a drawing"],
  ["colAmber", "Amber", "a colour choice for a drawing"],
  ["colPurple", "Purple", "a colour choice for a drawing"],
  ["colTeal", "Teal", "a colour choice for a drawing"],
  ["colPink", "Pink", "a colour choice for a drawing"],
  ["colGrey", "Grey", "a colour choice for a drawing"]
];

// ======================================================================================================================
// Pure parts (also used by the tests)
// ======================================================================================================================

// The volume-weighted average price from bar a on ("VWAP from a point"), without a list as long as the bars: 500 of
// these on 200,000 bars kept two gigabytes of them. The two sums the average is made of are kept for every 64th bar
// (V.pv and V.vv: before bar a + 64 j), and the average at a bar is worked out from the nearest of them, or from the bar
// asked for before it (V.k, V.p, V.v). The same additions in the same order as hsVWAP() of src/series-view.js makes, so
// the same figures to the last digit (test/chart-drawings2.mjs compares them). A bar's price is the middle of its high,
// low and close; null where there is no average (no price at the bar, or no volume yet).
var ECX_VW = 64;
function ecxVwTp(D, k) { return D.hasOHLC && D.h[k] === D.h[k] && D.l[k] === D.l[k] ? (D.h[k] + D.l[k] + D.c[k]) / 3 : D.c[k]; }
function ecxVwMake(D, a) {
  var m = Math.floor((D.n - 1 - a) / ECX_VW) + 1, V = { a: a, pv: new Float64Array(m), vv: new Float64Array(m), k: -1, p: 0, v: 0 }, pv = 0, vv = 0, k, x, v;
  for (k = a; k < D.n; k++) {
    if ((k - a) % ECX_VW === 0) { V.pv[(k - a) / ECX_VW] = pv; V.vv[(k - a) / ECX_VW] = vv; }
    x = ecxVwTp(D, k);
    if (x - x !== 0) continue;
    v = D.v[k] > 0 && D.v[k] !== Infinity ? D.v[k] : 0;
    pv += x * v; vv += v;
  }
  return V;
}
function ecxVwAt(D, V, k) {
  var j = Math.floor((k - V.a) / ECX_VW), i = V.a + j * ECX_VW, pv = V.pv[j], vv = V.vv[j], x, v;
  if (V.k >= i && V.k < k) { i = V.k + 1; pv = V.p; vv = V.v; }
  for (; i <= k; i++) {
    x = ecxVwTp(D, i);
    if (x - x !== 0) continue;
    v = D.v[i] > 0 && D.v[i] !== Infinity ? D.v[i] : 0;
    pv += x * v; vv += v;
  }
  V.k = k; V.p = pv; V.v = vv;
  return x - x === 0 && vv > 0 ? pv / vv : null;
}
// The least-squares line through the closes c[lo..hi] (bars without a close left out): price = a + b * i, the
// standard deviation of the closes about it, and Pearson's r; null with fewer than two closes.
function ecxRegression(c, lo, hi) {
  var n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0, i;
  for (i = lo; i <= hi; i++) {
    var y = c[i];
    if (!(typeof y === "number" && isFinite(y))) continue;
    n++; sx += i; sy += y; sxx += i * i; sxy += i * y; syy += y * y;
  }
  if (n < 2) return null;
  var vx = sxx - sx * sx / n, vy = syy - sy * sy / n, cv = sxy - sx * sy / n;
  var b = vx > 0 ? cv / vx : 0, a = (sy - b * sx) / n, ss = 0;
  for (i = lo; i <= hi; i++) {
    var yy = c[i];
    if (!(typeof yy === "number" && isFinite(yy))) continue;
    var r = yy - (a + b * i);
    ss += r * r;
  }
  return { a: a, b: b, sd: Math.sqrt(ss / n), r: vx > 0 && vy > 0 ? cv / Math.sqrt(vx * vy) : 0, n: n };
}
// A long or short position's sums: the distances of its target and stop from the entry (signed, as prices move),
// in percent, and the risk/reward ratio (the target's distance over the stop's).
function ecxPosition(side, entry, target, stop) {
  var up = side === "long", reward = up ? target - entry : entry - target, risk = up ? entry - stop : stop - entry;
  return {
    tChange: target - entry, sChange: stop - entry,
    tPct: entry ? (target / entry - 1) * 100 : NaN, sPct: entry ? (stop / entry - 1) * 100 : NaN,
    rr: risk > 0 && reward >= 0 ? reward / risk : NaN
  };
}
// What a later bar reached first, scanning bars from+1 .. to (inclusive) of h, l (or c alone): { hit: "target" |
// "stop", bars } or null. A bar that reaches both counts as the stop (the careful reading: its order is unknown).
function ecxPositionHit(side, entry, target, stop, D, from, to) {
  var up = side === "long", n = D.n;
  for (var i = Math.max(0, from + 1); i <= Math.min(to, n - 1); i++) {
    var hi = D.hasOHLC && D.h[i] === D.h[i] ? D.h[i] : D.c[i], lo = D.hasOHLC && D.l[i] === D.l[i] ? D.l[i] : D.c[i];
    if (!(hi === hi) || !(lo === lo)) continue;
    var stopHit = up ? lo <= stop : hi >= stop, tgtHit = up ? hi >= target : lo <= target;
    if (stopHit) return { hit: "stop", bars: i - from };
    if (tgtHit) return { hit: "target", bars: i - from };
  }
  return null;
}
// A pitchfork's median line: where it starts (by variant) and the middle of the second and third points, from three
// points { x, y } (on the screen, or as bar index and scale value: the maths is the same).
function ecxFork(type, P0, P1, P2) {
  var M = { x: (P1.x + P2.x) / 2, y: (P1.y + P2.y) / 2 }, S = P0;
  if (type === "schiff") S = { x: P0.x, y: (P0.y + P1.y) / 2 };
  else if (type === "mschiff") S = { x: (P0.x + P1.x) / 2, y: (P0.y + P1.y) / 2 };
  return { S: S, M: M };
}
// The bar indexes of Fibonacci time zones from bar a, s bars apart (s may be negative: they then run left).
function ecxFibTimes(a, s) { var out = []; if (!s) return out; for (var k = 0; k < ECX_FIBT.length; k++) out.push({ f: ECX_FIBT[k], i: a + s * ECX_FIBT[k] }); return out; }

// How much of one leg the next takes back, as a share: |c - b| / |b - a| (NaN for a leg of nothing).
function ecxRatio(a, b, c) { return a === b ? NaN : Math.abs(c - b) / Math.abs(b - a); }
// The kind of interval (ECX_SPANS) of bars step ms apart. A day's bars can stand a little under a day apart on average.
function ecxSpan(step) { for (var k = 0; k < ECX_SPANS.length; k++) if (step < ECX_SPANS[k][1] * 0.9) return ECX_SPANS[k][0]; return "month"; }
// The kinds of interval a drawing is kept to, checked: a list with at least one and not all of them, else null (always shown).
function ecxShow(a) {
  var out = [];
  if (a && typeof a === "object" && typeof a.length === "number") for (var k = 0; k < ECX_SPANS.length; k++) for (var j = 0; j < a.length && j < 9; j++) if (a[j] === ECX_SPANS[k][0]) { out.push(a[j]); break; }
  return out.length && out.length < ECX_SPANS.length ? out : null;
}
// The reader's habits from their stored text, with only what checks out.
function ecxHabits(text) {
  var out = { fav: [], st: {}, stay: false, lock: false }, x = null, k;
  try { x = typeof text === "string" && text.length < 20000 ? JSON.parse(text) : null; } catch (e) { x = null; }
  if (!x || typeof x !== "object") return out;
  var known = function (t) { return typeof t === "string" && Object.prototype.hasOwnProperty.call(ECX_H.draw, t); };
  if (x.fav && typeof x.fav.length === "number") for (k = 0; k < x.fav.length && k < 99; k++) if (known(x.fav[k]) && out.fav.indexOf(x.fav[k]) < 0) out.fav.push(x.fav[k]);
  if (x.st && typeof x.st === "object") for (k in x.st) if (known(k) && x.st[k] && typeof x.st[k] === "object") {
    var s = {}, c = x.st[k].color;
    if (typeof c === "string" && c.length < 64) s.color = c;
    ECX_PLUGIN.style({ width: x.st[k].width, dash: x.st[k].dash }, s);
    out.st[k] = s;
  }
  out.stay = x.stay === true;
  out.lock = x.lock === true;
  return out;
}

// ======================================================================================================================
// The plugin
// ======================================================================================================================

var ECX_PLUGIN = {
  // h: the engine's tables and helpers (see ecDrawPlugin in src/chart-engine.js).
  setup: function (h) { ECX_H = h; this.join(h); },
  join: function (h) { // R6-split: apart from setup(), since the site fetches it later
    var t, k;
    for (t in ECX_TOOLS) if (Object.prototype.hasOwnProperty.call(ECX_TOOLS, t)) h.draw[t] = ECX_TOOLS[t].place;
    var have = {};
    for (k = 0; k < h.words.length; k++) have[h.words[k][0]] = 1;
    for (k = 0; k < ECX_WORDS.length; k++) if (!have[ECX_WORDS[k][0]]) h.words.push(ECX_WORDS[k]);
    // The Draw menu: Lines; Channels and pitchforks; Fibonacci; Measure and positions; Shapes and notes.
    var G = h.groups, by = {};
    for (k = 0; k < G.length; k++) by[G[k][0]] = G[k][1].slice();
    var drop = function (list, a) { var out = []; for (var j = 0; j < list.length; j++) if (a.indexOf(list[j]) < 0) out.push(list[j]); return out; };
    var lines = (by.drawLines || []).concat(["infoline", "cross"]);
    var chan = ["channel", "regch", "pitchfork", "schiff", "mschiff"];
    var fibs = (by.drawFibs || []).concat(["fibtime", "fibfan", "fibarc"]);
    var meas = ["long", "short", "measure", "daterange", "dprange"];
    fibs = fibs.concat(["fibchan", "fibcirc", "fibttime", "gannfan", "gannbox"]);
    var shapes = drop(by.drawShapes || [], chan.concat(meas)).concat(["callout", "plabel", "arrowup", "arrowdn", "brush", "marker", "tri", "circle", "ellipse", "polyline", "path", "curve"]);
    var next = [["drawLines", lines], ["drawChan", chan], ["drawPat", ["xabcd", "abcd", "hns", "elliott", "elliottabc"]], ["drawGann", fibs], ["drawMeas", meas], ["drawVol", ["dvwap", "dprofile"]], ["drawShapes", shapes]];
    for (k in ECX_ICO) h.ico[k] = ECX_ICO[k];
    // Any other group (another part's tools) keeps its place after these.
    for (k = 0; k < G.length; k++) if (["drawLines", "drawShapes", "drawFibs"].indexOf(G[k][0]) < 0) next.push(G[k]);
    G.length = 0;
    for (k = 0; k < next.length; k++) G.push(next[k]);
  },
  has: function (type) { return Object.prototype.hasOwnProperty.call(ECX_TOOLS, type); },
  // A saved drawing of a new type, checked: { id: "", type, points, color?, text?, dev? } or null. The engine adds the
  // id and the style.
  check: function (a) {
    var H = ECX_H, T = a.type, def = ECX_TOOLS[T], n = def.n || def.place, pts = [], k;
    if (def.free || def.many) { n = Math.min(a.points.length, def.free ? ECX_BRUSH_MAX : ECX_MANY_MAX); if (n < 2) return null; }
    for (k = 0; k < n; k++) {
      var q = a.points[k] && typeof a.points[k] === "object" ? a.points[k] : {}, t = H.num(q.t), pr = H.num(q.price);
      if (!H.ok(t) || !H.ok(pr)) return null;
      pts.push({ t: t, price: pr });
    }
    var dr = { type: T, points: pts };
    if (T === "callout") { dr.text = H.text(a.text); if (!dr.text) return null; }
    if (T === "regch") { var dv = H.num(a.dev); if (H.ok(dv) && dv > 0 && dv <= 10) dr.dev = dv; }
    if (T === "long" || T === "short") {
      // The target on the profit side of the entry and the stop on the loss side, the end after the entry.
      var up = T === "long", e = pts[0].price;
      if (up ? !(pts[1].price > e && pts[2].price < e) : !(pts[1].price < e && pts[2].price > e)) return null;
      if (!(pts[1].t > pts[0].t) || pts[2].t !== pts[1].t) return null;
    }
    return dr;
  },
  // The style every drawing may keep, checked, from a onto dr.
  style: function (a, dr) {
    var w = ECX_H.num(a.width);
    if (ECX_H.ok(w) && w >= 1 && w <= 4 && Math.round(w) === w) dr.width = w;
    if (a.dash === "dash" || a.dash === "dot") dr.dash = a.dash;
    if (a.locked === true) dr.locked = true;
    if (a.hidden === true) dr.hidden = true;
    var on = ecxShow(a.show);
    if (on) dr.show = on;
  },
  make: function (X) { return ecxMake(X); }
};

// A chart's own helper (the engine's api X: see section 14 of src/chart-engine.js).
function ecxMake(X) {
  var H = ECX_H, bar = null, barW = null, palBox = null, barKey = "", moreBox = null, panel = null;
  function st() { return X.st(); }
  function has(type) { return Object.prototype.hasOwnProperty.call(ECX_TOOLS, type); }
  function okp(a) { return a && a.x === a.x && a.y === a.y && isFinite(a.x) && isFinite(a.y); }
  function mid(a, b) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
  function plus(a, v) { return { x: a.x + v.x, y: a.y + v.y }; }
  function W() { return st().W; }

  // ---- shapes: segments and a box that select a drawing, its handles ----
  function shape(dr) {
    var S = st(), p = X.pane(), T = dr.type, P = [], k, out = { segs: [], handles: [], box: null, ok: false };
    if (!p || off(dr)) return out;
    for (k = 0; k < dr.points.length; k++) P.push(X.xy(dr.points[k]));
    out.P = P;
    var A = P[0], B = P[1], top = p.top, bot = p.top + p.h, Lw = S.L.plotW;
    if (!okp(A)) return out;
    var two = function () { if (!okp(B)) return false; out.handles.push({ x: A.x, y: A.y, k: 0 }, { x: B.x, y: B.y, k: 1 }); return true; };
    if (T === "cross") {
      out.segs.push([{ x: -1e5, y: A.y }, { x: 1e5, y: A.y }], [{ x: A.x, y: top - 1e4 }, { x: A.x, y: bot + 1e4 }]);
      out.handles.push({ x: A.x, y: A.y, k: 0 });
    } else if (T === "arrowup" || T === "arrowdn") {
      var up = T === "arrowup";
      out.box = { x0: A.x - 9, x1: A.x + 9, y0: up ? A.y + 2 : A.y - 26, y1: up ? A.y + 26 : A.y - 2 };
      out.segs.push([A, A]);
      out.handles.push({ x: A.x, y: A.y, k: 0 });
    } else if (ECX_TOOLS[T].free) {
      for (k = 1; k < P.length; k++) if (okp(P[k - 1]) && okp(P[k])) out.segs.push([P[k - 1], P[k]]);
      if (P.length === 1) out.segs.push([A, A]);
    } else if (T === "long" || T === "short") {
      if (P.length < 3 || !okp(B) || !okp(P[2])) return out;
      var x0 = Math.min(A.x, B.x), x1 = Math.max(A.x, B.x), ys = [A.y, B.y, P[2].y];
      out.box = { x0: x0, x1: x1, y0: Math.min.apply(null, ys), y1: Math.max.apply(null, ys) };
      out.segs.push([{ x: x0, y: A.y }, { x: x1, y: A.y }]);
      out.handles.push({ x: A.x, y: A.y, k: 0 }, { x: A.x, y: B.y, k: 1 }, { x: A.x, y: P[2].y, k: 2 }, { x: B.x, y: A.y, k: "end" });
    } else if (T === "fibtime") {
      if (!two()) return out;
      var ia = X.iAt(dr.points[0].t), ib = X.iAt(dr.points[1].t), z = ecxFibTimes(ia, ib - ia);
      out.zones = [];
      for (k = 0; k < z.length; k++) {
        var zx = X.xOf(z[k].i);
        if (zx < -1e5 || zx > 1e5) continue;
        out.zones.push({ f: z[k].f, x: zx });
        out.segs.push([{ x: zx, y: top }, { x: zx, y: bot }]);
      }
      out.segs.push([A, B]);
    } else if (T === "fibfan") {
      if (!two()) return out;
      out.rays = [];
      for (k = 0; k < ECX_FAN.length; k++) {
        var E = { x: B.x, y: B.y + (A.y - B.y) * ECX_FAN[k] };
        var far = A.x === E.x && A.y === E.y ? E : X.far(A, E);
        out.rays.push({ lv: ECX_FAN[k], E: E, far: far, price: p.F.g(p.F.f(dr.points[1].price) + (p.F.f(dr.points[0].price) - p.F.f(dr.points[1].price)) * ECX_FAN[k]) });
        out.segs.push([A, far]);
      }
    } else if (T === "fibarc") {
      if (!two()) return out;
      var r0 = Math.sqrt((A.x - B.x) * (A.x - B.x) + (A.y - B.y) * (A.y - B.y)), lowSide = A.y >= B.y;
      out.arcs = [];
      out.segs.push([A, B]);
      for (k = 0; k < ECX_ARC.length && r0 > 0; k++) {
        var r = r0 * ECX_ARC[k], a0 = lowSide ? 0 : Math.PI, prev = null;
        out.arcs.push({ lv: ECX_ARC[k], r: r, a0: a0, a1: a0 + Math.PI, low: lowSide });
        for (var j = 0; j <= 16; j++) {
          var an = a0 + Math.PI * j / 16, q = { x: B.x + r * Math.cos(an), y: B.y + r * Math.sin(an) };
          if (prev) out.segs.push([prev, q]);
          prev = q;
        }
      }
    } else if (T === "pitchfork" || T === "schiff" || T === "mschiff") {
      if (!two()) return out;
      if (P.length < 3 || !okp(P[2])) { out.segs.push([A, B]); out.ok = true; return out; }
      var C = P[2], f = ecxFork(T, A, B, C), v = { x: f.M.x - f.S.x, y: f.M.y - f.S.y };
      out.handles.push({ x: C.x, y: C.y, k: 2 });
      out.segs.push([B, C]);
      if (v.x || v.y) {
        out.fork = { S: f.S, M: f.M, med: X.far(f.S, f.M), t1: X.far(B, plus(B, v)), t2: X.far(C, plus(C, v)) };
        out.segs.push([f.S, out.fork.med], [B, out.fork.t1], [C, out.fork.t2]);
      }
      if (T !== "pitchfork") out.segs.push([A, f.S]);
    } else if (T === "regch") {
      if (!two()) return out;
      var rg = regFit(dr);
      if (!rg) { out.segs.push([A, B]); out.ok = true; return out; }
      out.reg = rg;
      // The handles on the line's ends, whatever prices the points keep (the first point may be the later one).
      var aFirst = Math.round(X.iAt(dr.points[0].t)) <= Math.round(X.iAt(dr.points[1].t));
      out.handles[0].y = rg.mid[aFirst ? 0 : rg.mid.length - 1].y;
      out.handles[1].y = rg.mid[aFirst ? rg.mid.length - 1 : 0].y;
      var stp = Math.max(1, Math.floor(rg.mid.length / 40));
      for (k = stp; k < rg.mid.length; k += stp) {
        var a2 = k - stp;
        out.segs.push([rg.mid[a2], rg.mid[k]], [rg.upper[a2], rg.upper[k]], [rg.lower[a2], rg.lower[k]]);
      }
      var e2 = rg.mid.length - 1, s2 = e2 - (e2 % stp);
      if (s2 < e2) out.segs.push([rg.mid[s2], rg.mid[e2]], [rg.upper[s2], rg.upper[e2]], [rg.lower[s2], rg.lower[e2]]);
    } else if (T === "callout") {
      if (!two()) return out;
      var bx = dr._bx || { x0: B.x - 30, y0: B.y - 13, x1: B.x + 30, y1: B.y + 13 };
      out.box = { x0: bx.x0, y0: bx.y0, x1: bx.x1, y1: bx.y1 };
      out.segs.push([A, B]);
    } else if (T === "daterange" || T === "dprange") {
      if (!two()) return out;
      var c01 = { x: A.x, y: B.y }, c10 = { x: B.x, y: A.y };
      out.segs.push([A, c10], [c10, B], [B, c01], [c01, A]);
      out.box = { x0: Math.min(A.x, B.x), y0: Math.min(A.y, B.y), x1: Math.max(A.x, B.x), y1: Math.max(A.y, B.y) };
    } else if (T === "infoline") {
      if (!two()) return out;
      out.segs.push([A, B]);
    } else return shapeMore(dr, out);
    out.ok = true;
    return out;
  }
  // The same for the tools of library 1.8.0.
  function shapeMore(dr, out) {
    var T = dr.type, P = out.P, A = P[0], B = P[1], C = P[2], p = X.pane(), k, j, S = st();
    var join = function (list) { for (var i = 1; i < list.length; i++) if (okp(list[i - 1]) && okp(list[i])) out.segs.push([list[i - 1], list[i]]); };
    if (T === "dvwap" || T === "dprofile") return shapeVol(dr, out);
    for (k = 0; k < P.length; k++) if (okp(P[k]) && !(k && k === P.length - 1 && closed(dr))) out.handles.push({ x: P[k].x, y: P[k].y, k: k });
    out.ok = true;
    if (T === "plabel") {
      var bx = dr._bx || { x0: A.x + 8, y0: A.y - 34, x1: A.x + 68, y1: A.y - 12 };
      out.box = { x0: bx.x0, y0: bx.y0, x1: bx.x1, y1: bx.y1 };
      out.segs.push([A, A]);
      return out;
    }
    if (!okp(B)) { out.ok = false; return out; }
    if (T === "polyline" || T === "path" || ECX_MARKS[T] || T === "hns") {
      join(P);
      if (T === "hns" && okp(C) && okp(P[4])) out.neck = neck(P);
      if (out.neck) out.segs.push(out.neck);
    } else if (T === "tri") {
      join(okp(C) ? [A, B, C, A] : [A, B]);
    } else if (T === "curve") {
      out.line = okp(C) ? bend(A, B, C) : [A, B];
      join(out.line);
    } else if (T === "circle" || T === "ellipse") {
      var cx = T === "circle" ? A.x : (A.x + B.x) / 2, cy = T === "circle" ? A.y : (A.y + B.y) / 2;
      var r = Math.sqrt((A.x - B.x) * (A.x - B.x) + (A.y - B.y) * (A.y - B.y));
      out.line = oval(cx, cy, T === "circle" ? r : Math.abs(A.x - B.x) / 2, T === "circle" ? r : Math.abs(A.y - B.y) / 2);
      join(out.line);
      if (T === "ellipse") out.handles.push({ x: A.x, y: B.y, k: "c01" }, { x: B.x, y: A.y, k: "c10" });
    } else if (T === "fibcirc") {
      var r1 = Math.sqrt((A.x - B.x) * (A.x - B.x) + (A.y - B.y) * (A.y - B.y));
      out.segs.push([A, B]);
      out.rings = [];
      for (k = 0; k < ECX_CIRC.length && r1 > 0; k++) { out.rings.push({ lv: ECX_CIRC[k], r: r1 * ECX_CIRC[k] }); join(oval(A.x, A.y, r1 * ECX_CIRC[k], r1 * ECX_CIRC[k])); }
    } else if (T === "fibchan") {
      out.segs.push([A, B]);
      if (okp(C)) {
        var ia = X.iAt(dr.points[0].t), ib = X.iAt(dr.points[1].t), ic = X.iAt(dr.points[2].t), ua = p.F.f(dr.points[0].price), ub = p.F.f(dr.points[1].price), uc = p.F.f(dr.points[2].price);
        var gap = ib === ia ? uc - ua : uc - (ua + (ub - ua) * (ic - ia) / (ib - ia));
        out.par = [];
        for (k = 0; k < ECX_CHAN.length; k++) {
          var a2 = { x: A.x, y: X.Y(p, ua + gap * ECX_CHAN[k]) }, b2 = { x: B.x, y: X.Y(p, ub + gap * ECX_CHAN[k]) };
          if (okp(a2) && okp(b2)) { out.par.push({ lv: ECX_CHAN[k], a: a2, b: b2 }); out.segs.push([a2, b2]); }
        }
      }
    } else if (T === "fibttime") {
      join(P);
      out.zones = [];
      if (okp(C)) for (k = 0; k < ECX_TTIME.length; k++) {
        var zx = X.xOf(X.iAt(dr.points[2].t) + (X.iAt(dr.points[1].t) - X.iAt(dr.points[0].t)) * ECX_TTIME[k]);
        if (zx > -1e5 && zx < 1e5) { out.zones.push({ f: ECX_TTIME[k], x: zx }); out.segs.push([{ x: zx, y: p.top }, { x: zx, y: p.top + p.h }]); }
      }
    } else if (T === "gannfan") {
      out.rays = [];
      for (k = 0; k < ECX_GANN.length; k++) {
        var f = ECX_GANN[k][0] / ECX_GANN[k][1], E = f <= 1 ? { x: B.x, y: A.y + (B.y - A.y) * f } : { x: A.x + (B.x - A.x) / f, y: B.y };
        var far = A.x === E.x && A.y === E.y ? E : X.far(A, E);
        out.rays.push({ n: ECX_GANN[k], E: E, far: far });
        out.segs.push([A, far]);
      }
    } else if (T === "gannbox") {
      out.handles.push({ x: A.x, y: B.y, k: "c01" }, { x: B.x, y: A.y, k: "c10" });
      out.grid = [];
      var pa = p.F.f(dr.points[0].price), pb = p.F.f(dr.points[1].price);
      for (j = 0; j < ECX_GBOX.length; j++) {
        var gy = X.Y(p, pa + (pb - pa) * ECX_GBOX[j]), gx = A.x + (B.x - A.x) * ECX_GBOX[j];
        out.grid.push({ lv: ECX_GBOX[j], x: gx, y: gy });
        out.segs.push([{ x: A.x, y: gy }, { x: B.x, y: gy }], [{ x: gx, y: A.y }, { x: gx, y: B.y }]);
      }
    }
    return out;
  }
  // The tools worked out from the bars: the average price from a bar on, and the volume at each price between two dates.
  function shapeVol(dr, out) {
    var S = st(), D = S.D, n = D.n, p = X.pane(), P = out.P, k;
    if (!n || (dr.type === "dprofile" && !okp(P[1]))) return out;
    var bars = { n: n, ohlc: D.hasOHLC, o: D.o, h: D.h, l: D.l, c: D.c, v: D.v }, a = ecxClampI(Math.round(X.iAt(dr.points[0].t)), 0, n - 1);
    // R8-faults: from a day before the first bar on, or for days without one, the figures would be those of other days.
    var i0 = X.iAt(dr.points[0].t), i1 = dr.type === "dprofile" ? X.iAt(dr.points[1].t) : i0;
    if (Math.max(i0, i1) < -0.5 || Math.min(i0, i1) > n - 0.5) return out;
    var tail = n + "|" + D.t[0] + "|" + D.c[n - 1] + "|" + D.v[n - 1];
    out.ok = true;
    if (!D.hasVol) {
      // Nothing to work it out from: the points stay where they are, under the reason.
      for (k = 0; k < P.length; k++) if (okp(P[k])) out.handles.push({ x: P[k].x, y: P[k].y, k: k });
      out.none = true;
      out.segs.push([P[0], P[1] && okp(P[1]) ? P[1] : P[0]]);
      return out;
    }
    if (dr.type === "dvwap") {
      var key = a + "|" + tail;
      if (!dr._vw || dr._vw.key !== key) { dr._vw = ecxVwMake(D, a); dr._vw.key = key; }
      var from = Math.max(a, S.L.i0 - 1), to = Math.min(n - 1, S.L.i1 + 1), by = Math.max(1, Math.floor((to - from) / 600)), q;
      out.line = [];
      for (k = from; k <= to; k = k < to && k + by > to ? to : k + by) { q = ecxVwAt(D, dr._vw, k); if (q !== null) out.line.push({ x: X.xOf(k), y: X.Y(p, p.F.f(q)) }); }
      for (k = 1; k < out.line.length; k++) out.segs.push([out.line[k - 1], out.line[k]]);
      out.at = ecxVwAt(D, dr._vw, a);
      out.last = ecxVwAt(D, dr._vw, n - 1);
      out.handles.push({ x: X.xOf(a), y: out.at === null ? P[0].y : X.Y(p, p.F.f(out.at)), k: 0 });
      return out;
    }
    var b = ecxClampI(Math.round(X.iAt(dr.points[1].t)), 0, n - 1), lo = Math.min(a, b), hi = Math.max(a, b), pk = lo + "|" + hi + "|" + tail;
    if (!dr._vp || dr._vp.key !== pk) dr._vp = { key: pk, f: hsVolProfile(bars, lo, hi, 24, 70) };
    var f = dr._vp.f, x0 = X.xOf(lo - 0.5), x1 = X.xOf(hi + 0.5);
    out.prof = f;
    if (!f) { out.handles.push({ x: P[0].x, y: P[0].y, k: 0 }, { x: P[1].x, y: P[1].y, k: 1 }); out.segs.push([P[0], P[1]]); return out; }
    var y0 = X.Y(p, p.F.f(f.hi)), y1 = X.Y(p, p.F.f(f.lo));
    out.box = { x0: x0, x1: x1, y0: Math.min(y0, y1), y1: Math.max(y0, y1) };
    out.handles.push({ x: a <= b ? x0 : x1, y: (y0 + y1) / 2, k: 0 }, { x: a <= b ? x1 : x0, y: (y0 + y1) / 2, k: 1 });
    return out;
  }
  // Whether a polyline or path ends where it began.
  function closed(dr) { var q = dr.points, n = q.length; return !!ECX_TOOLS[dr.type].many && n > 3 && q[0].t === q[n - 1].t && q[0].price === q[n - 1].price; }
  // The neckline of a head and shoulders, through the two lows beside the head, on to the outer legs' ends.
  function neck(P) {
    var a = P[2], b = P[4], g = b.x === a.x ? 0 : (b.y - a.y) / (b.x - a.x), x0 = P[0].x, x1 = okp(P[6]) ? P[6].x : b.x;
    return [{ x: x0, y: a.y + g * (x0 - a.x) }, { x: x1, y: a.y + g * (x1 - a.x) }];
  }
  // A bend from a to b through c halfway along, and an oval, as many short pieces.
  function bend(a, b, c) {
    var q = { x: 2 * c.x - (a.x + b.x) / 2, y: 2 * c.y - (a.y + b.y) / 2 }, out = [];
    for (var k = 0; k <= 32; k++) { var f = k / 32, g = 1 - f; out.push({ x: g * g * a.x + 2 * g * f * q.x + f * f * b.x, y: g * g * a.y + 2 * g * f * q.y + f * f * b.y }); }
    return out;
  }
  function oval(cx, cy, rx, ry) { var out = []; for (var k = 0; k <= 48; k++) out.push({ x: cx + rx * Math.cos(Math.PI * k / 24), y: cy + ry * Math.sin(Math.PI * k / 24) }); return out; }
  // The regression line of a channel on the screen: the line, its bands and the fit (kept on the drawing while the
  // bars and its dates are the same).
  function regFit(dr) {
    var S = st(), D = S.D, p = X.pane(), n = D.n;
    if (!p || n < 2) return null;
    var ia = X.iAt(dr.points[0].t), ib = X.iAt(dr.points[1].t), lo = Math.max(0, Math.round(Math.min(ia, ib))), hi = Math.min(n - 1, Math.round(Math.max(ia, ib)));
    if (hi - lo < 1) return null;
    var dev = dr.dev || 2, key = lo + "|" + hi + "|" + n + "|" + D.t[n - 1] + "|" + D.c[n - 1] + "|" + D.t[0];
    var f = dr._rc && dr._rc.key === key ? dr._rc.f : ecxRegression(D.c, lo, hi);
    if (!f) return null;
    dr._rc = { key: key, f: f };
    var out = { mid: [], upper: [], lower: [], lo: lo, hi: hi, f: f, dev: dev };
    // Sampled at every bar (a few hundred at most), so the bands curve as they should on a log scale.
    var st2 = Math.max(1, Math.ceil((hi - lo) / 300));
    for (var i = lo; ; i = Math.min(hi, i + st2)) {
      var x = X.xOf(i), v = f.a + f.b * i;
      out.mid.push({ x: x, y: X.Y(p, p.F.f(v)) });
      out.upper.push({ x: x, y: X.Y(p, p.F.f(v + dev * f.sd)) });
      out.lower.push({ x: x, y: X.Y(p, p.F.f(v - dev * f.sd)) });
      if (i >= hi) break;
    }
    return out;
  }
  // A regression channel's points take the line's prices (after it is placed or moved).
  function regKeep(dr) {
    var D = st().D;
    dr._rc = null;
    var rg = regFit(dr);
    if (!rg) return;
    for (var k = 0; k < 2; k++) {
      var i = ecxClampI(Math.round(X.iAt(dr.points[k].t)), 0, D.n - 1), v = rg.f.a + rg.f.b * i;
      if (H.ok(v)) dr.points[k].price = v;
    }
  }
  function ecxClampI(x, a, b) { return x < a ? a : x > b ? b : x; }

  // ---- painting ----
  function dpr() { return st().L.dpr; }
  function rgbOf(col) { return H.rgb(col) || H.rgb(st().pal.accent) || [23, 104, 209, 1]; }
  function rrect(c, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y);
    c.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
    c.lineTo(x + w, y + h - r);
    c.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
    c.lineTo(x + r, y + h);
    c.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
    c.lineTo(x, y + r);
    c.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
    c.closePath();
  }
  // R8-faults: a label is kept inside the pane, so it is written only while what it belongs to is in view, or the labels of
  // drawings far away pile up at the chart's edge. inView(): whether any of a box is; onView(): the part of the line from
  // a to b that is, as [from, to] (0 at a, 1 at b), or null.
  function inView(x0, y0, x1, y1) { var p = X.pane(); return Math.max(x0, x1) >= 0 && Math.min(x0, x1) <= st().L.plotW && Math.max(y0, y1) >= p.top && Math.min(y0, y1) <= p.top + p.h; }
  function onView(a, b) {
    if (!okp(a) || !okp(b)) return null;
    var p = X.pane(), t0 = 0, t1 = 1, dx = b.x - a.x, dy = b.y - a.y, e = [[-dx, a.x], [dx, st().L.plotW - a.x], [-dy, a.y - p.top], [dy, p.top + p.h - a.y]], k, r;
    for (k = 0; k < 4; k++) {
      if (!e[k][0]) { if (e[k][1] < 0) return null; continue; }
      r = e[k][1] / e[k][0];
      if (e[k][0] < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
    }
    return t0 <= t1 ? [t0, t1] : null;
  }
  function seen(sh) {
    var k, h = sh.handles, b = sh.box, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (k = 0; k < sh.segs.length; k++) if (onView(sh.segs[k][0], sh.segs[k][1])) return true;
    for (k = 0; k < h.length; k++) if (okp(h[k])) { x0 = Math.min(x0, h[k].x); x1 = Math.max(x1, h[k].x); y0 = Math.min(y0, h[k].y); y1 = Math.max(y1, h[k].y); }
    return (x0 <= x1 && inView(x0, y0, x1, y1)) || !!(b && inView(b.x0, b.y0, b.x1, b.y1));
  }
  // A label in a rounded box at (cx, cy) in CSS pixels: solid (filled with col, text in the colour that reads on it)
  // or soft (the chart's background, a border in col); kept inside the price pane. Returns its box.
  function pill(c, txt, cx, cy, col, solid, align) {
    var S = st(), d = S.L.dpr, p = X.pane(), pal = S.pal;
    var w = X.textW(txt, 11.5, 600) + 14, h = 22;
    var x0 = align === "left" ? cx : align === "right" ? cx - w : cx - w / 2;
    x0 = ecxClampN(x0, 2, Math.max(2, S.L.plotW - w - 2));
    var y0 = ecxClampN(cy - h / 2, p.top + 2, Math.max(p.top + 2, p.top + p.h - h - 2));
    rrect(c, Math.round(x0 * d), Math.round(y0 * d), Math.round(w * d), Math.round(h * d), 4 * d);
    c.fillStyle = solid ? col : H.rgba(pal.bgC, 0.94);
    c.fill();
    if (!solid) { c.lineWidth = d; c.strokeStyle = col; if (c.setLineDash) c.setLineDash([]); c.stroke(); }
    c.font = X.font(11.5, 600);
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = solid ? H.textOn(rgbOf(col)) : pal.ink;
    c.fillText(txt, Math.round((x0 + w / 2) * d), Math.round((y0 + h / 2) * d));
    return { x0: x0, y0: y0, x1: x0 + w, y1: y0 + h };
  }
  function ecxClampN(x, a, b) { return x < a ? a : x > b ? b : x; }
  // The style of a drawing's lines: its width (thicker while hovered or selected) and dashes.
  function style(c, dr, sel, hot) {
    var d = dpr(), w = dr.width || 1.5;
    c.lineWidth = (w + (hot || sel ? 0.5 : 0)) * d;
    if (!c.setLineDash) return;
    if (dr.dash === "dash") c.setLineDash([Math.max(6, 3 * w) * d, Math.max(4, 2 * w) * d]);
    else if (dr.dash === "dot") c.setLineDash([0.001, (2 * w + 2) * d]);
    else c.setLineDash([]);
  }
  function solid(c) { if (c.setLineDash) c.setLineDash([]); }
  // The engine's text with a halo, leaving the pen as it was: the halo sets its own stroke colour and width, and
  // the lines drawn after a label (the next arc, the next time zone) must keep the drawing's own.
  function halo(c, s, x, y, col) {
    var ss = c.strokeStyle, lw = c.lineWidth, lj = c.lineJoin;
    X.halo(c, s, x, y, col);
    c.strokeStyle = ss;
    c.lineWidth = lw;
    c.lineJoin = lj;
  }
  function thin(c, dr) { var d = dpr(); c.lineWidth = Math.max(1, (dr.width || 1.5) - 0.5) * d; }
  function numText(v, dp) { return H.fmtNum(v, dp, st().o.locale); }
  function spanText(ms) {
    var Wd = W(), m = Math.round(Math.abs(ms) / 6e4), dd = Math.floor(m / 1440), hh = Math.floor((m % 1440) / 60), mm = m % 60;
    if (dd >= 1) return hh && dd < 10 ? H.fill(Wd.durDH, { d: numText(dd, 0), h: numText(hh, 0) }) : H.fill(Wd.durD, { d: numText(dd + (dd >= 10 && hh >= 12 ? 1 : 0), 0) });
    if (hh >= 1) return mm ? H.fill(Wd.durHM, { h: numText(hh, 0), m: numText(mm, 0) }) : H.fill(Wd.durH, { h: numText(hh, 0) });
    return H.fill(Wd.durM, { m: numText(mm, 0) });
  }

  function paint(c, dr, sh, sel, hot, tags, isDraft, times) {
    var S = st(), d = S.L.dpr, pal = S.pal, p = X.pane(), T = dr.type, P = sh.P, A = P[0], B = P[1], col = X.color(dr), k;
    c.strokeStyle = col;
    if (T === "cross") {
      var y = Math.round(A.y * d) + 0.5, x = Math.round(A.x * d) + 0.5;
      c.beginPath(); c.moveTo(0, y); c.lineTo(X.R(S.L.plotW), y); c.stroke();
      c.beginPath(); c.moveTo(x, 0); c.lineTo(x, X.R(S.L.timeTop)); c.stroke();
      if (A.y >= p.top && A.y <= p.top + p.h) tags.push({ text: X.priceText(dr.points[0].price), y: A.y, col: col });
      if (times && A.x >= 0 && A.x <= S.L.plotW) times.push({ x: A.x, text: X.dateText(dr.points[0].t, X.intraday() ? "dayT" : "day"), col: col });
    } else if (T === "arrowup" || T === "arrowdn") {
      paintArrow(c, dr, A, sel || hot);
    } else if (ECX_TOOLS[T].free) {
      if (T === "marker") { c.lineWidth = (dr.width || 3) * (sel || hot ? 4.6 : 4) * d; c.globalAlpha = 0.35; solid(c); }
      if (P.length > 1) {
        c.lineJoin = "round";
        c.beginPath();
        var started = false;
        for (k = 0; k < P.length; k++) {
          if (!okp(P[k])) { started = false; continue; }
          if (!started) { c.moveTo(P[k].x * d, P[k].y * d); started = true; } else c.lineTo(P[k].x * d, P[k].y * d);
        }
        c.stroke();
      }
      c.globalAlpha = 1;
    } else if (T === "long" || T === "short") {
      paintPosition(c, dr, sh, col, sel || hot);
    } else if (T === "fibtime") {
      paintFibTime(c, dr, sh, col);
    } else if (T === "fibfan") {
      paintFan(c, dr, sh, col);
    } else if (T === "fibarc") {
      paintArcs(c, dr, sh, col);
    } else if (T === "pitchfork" || T === "schiff" || T === "mschiff") {
      paintFork(c, dr, sh, col);
    } else if (T === "regch") {
      paintReg(c, dr, sh, col);
    } else if (T === "callout") {
      paintCallout(c, dr, A, B, col, sel || hot);
    } else if (T === "daterange" || T === "dprange") {
      paintRange(c, dr, sh, col);
    } else if (T === "infoline") {
      X.line(c, A, B);
      paintInfo(c, dr, A, B, col);
    } else paintMore(c, dr, sh, col, sel || hot, isDraft);
    solid(c);
    if (sel) {
      for (k = 0; k < sh.handles.length; k++) X.handle(c, sh.handles[k].x * d, sh.handles[k].y * d, col);
      if (dr.locked) paintLock(c, sh, col);
    }
  }
  // A small padlock beside a locked drawing's first handle (or box) while it is selected.
  function paintLock(c, sh, col) {
    var d = dpr(), at = sh.handles[0] || (sh.box ? { x: sh.box.x1, y: sh.box.y0 } : sh.segs[0] && sh.segs[0][0]);
    if (!at || !okp(at)) return;
    var x = (at.x + 10) * d, y = (at.y - 16) * d;
    c.fillStyle = col;
    c.fillRect(Math.round(x), Math.round(y + 4 * d), Math.round(8 * d), Math.round(6 * d));
    c.lineWidth = 1.5 * d;
    solid(c);
    c.beginPath(); c.arc(x + 4 * d, y + 4 * d, 2.6 * d, Math.PI, 0); c.stroke();
  }
  // The tools of library 1.8.0.
  function trace(c, list) {
    var d = dpr(), on = false;
    c.beginPath();
    for (var k = 0; k < list.length; k++) { if (!okp(list[k])) { on = false; continue; } if (on) c.lineTo(list[k].x * d, list[k].y * d); else c.moveTo(list[k].x * d, list[k].y * d); on = true; }
  }
  function tint(c, col, list, a) { for (var k = 0; k < list.length; k++) if (!okp(list[k])) return; trace(c, list); c.closePath(); X.fill(c, col, a * (st().pal.dark ? 1.4 : 1)); c.fill(); }
  // A faint dashed line, as the ones that join a tool's points.
  function dashed(c, a, b, note, col) {
    if (!okp(a) || !okp(b)) return;
    var d = dpr(), lw = c.lineWidth;
    c.lineWidth = d;
    if (c.setLineDash) c.setLineDash([4 * d, 4 * d]);
    c.globalAlpha = 0.7;
    X.line(c, a, b);
    c.globalAlpha = 1;
    solid(c);
    c.lineWidth = lw;
    if (note) { c.font = X.font(10.5, 600); c.textAlign = "center"; c.textBaseline = "middle"; halo(c, note, (a.x + b.x) / 2 * d, (a.y + b.y) / 2 * d, col); }
  }
  function level(v) { return (numText(v, 3).replace(/0+$/, "").replace(/[.,\u066b]$/, "")) || numText(0, 0); }
  // A word at point k of P: over a point its neighbours lie under, under one they lie over.
  function mark(c, P, k, txt, col, size) {
    var d = dpr(), q = P[k], a = okp(P[k - 1]) ? P[k - 1].y : null, b = okp(P[k + 1]) ? P[k + 1].y : null;
    if (!okp(q)) return;
    var over = a === null ? b === null || b >= q.y : b === null ? a >= q.y : (a + b) / 2 >= q.y;
    c.font = X.font(size || 12, 700);
    c.textAlign = "center";
    c.textBaseline = over ? "bottom" : "top";
    halo(c, txt, q.x * d, (q.y + (over ? -8 : 8)) * d, col);
  }
  function paintMore(c, dr, sh, col, strong, isDraft) {
    var S = st(), d = S.L.dpr, p = X.pane(), T = dr.type, P = sh.P, A = P[0], B = P[1], C = P[2], k, q = dr.points;
    var ratio = function (i, j, m) { var r = q[m] ? ecxRatio(q[i].price, q[j].price, q[m].price) : NaN; return H.ok(r) ? numText(r, 3) : ""; };
    if (T === "dvwap" || T === "dprofile") { paintVol(c, dr, sh, col); return; }
    if (T === "plabel") {
      var pt = X.priceText(q[0].price), pw = X.textW(pt, 12, 700) + 16, right = A.x + 14 + pw < S.L.plotW, px = right ? A.x + 10 : A.x - 10 - pw, py = A.y >= p.top && A.y - 34 < p.top + 2 ? A.y + 10 : A.y - 34;
      if (A.x > S.L.plotW) return; // R8-faults
      dr._bx = { x0: px, y0: py, x1: px + pw, y1: py + 24 };
      c.fillStyle = col;
      c.beginPath(); c.moveTo(A.x * d, A.y * d); c.lineTo((right ? px + 4 : px + pw - 14) * d, (py + 12) * d); c.lineTo((right ? px + 14 : px + pw - 4) * d, (py + 12) * d); c.closePath(); c.fill();
      rrect(c, Math.round(px * d), Math.round(py * d), Math.round(pw * d), Math.round(24 * d), 5 * d);
      c.fill();
      if (strong) { c.lineWidth = 2 * d; c.strokeStyle = H.rgba(S.pal.inkC, 0.35); solid(c); c.stroke(); }
      c.font = X.font(12, 700); c.textAlign = "center"; c.textBaseline = "middle";
      c.fillStyle = H.textOn(rgbOf(col));
      c.fillText(pt, Math.round((px + pw / 2) * d), Math.round((py + 12) * d));
      return;
    }
    if (ECX_MARKS[T] || T === "hns") {
      if (T === "xabcd") { if (okp(P[2])) tint(c, col, [A, B, P[2]], 0.09); if (okp(P[4])) tint(c, col, [P[2], P[3], P[4]], 0.09); }
      if (sh.neck) for (k = 1; k < 6; k += 2) if (okp(P[k]) && okp(P[k + 1])) tint(c, col, [P[k - 1], P[k], P[k + 1]], 0.09);
    }
    if (T === "tri" || T === "circle" || T === "ellipse" || closed(dr)) tint(c, col, T === "tri" ? P : sh.line || P, 0.09);
    c.strokeStyle = col;
    style(c, dr, strong, false);
    c.lineJoin = "round";
    if (ECX_MARKS[T] || T === "hns" || T === "polyline" || T === "path" || T === "tri" || sh.line) {
      trace(c, T === "tri" && okp(C) ? [A, B, C, A] : sh.line || P);
      c.stroke();
    }
    solid(c);
    if (T === "path") { for (k = P.length - 1; k > 0; k--) if (okp(P[k]) && okp(P[k - 1]) && (P[k].x !== P[k - 1].x || P[k].y !== P[k - 1].y)) { X.head(c, P[k - 1], P[k], col); break; } }
    if (isDraft && T === "curve" && !okp(C)) return;
    if (sh.neck) dashed(c, sh.neck[0], sh.neck[1]);
    if (T === "xabcd") { dashed(c, A, P[2], ratio(0, 1, 2), col); dashed(c, B, P[3], ratio(1, 2, 3), col); dashed(c, P[2], P[4], ratio(2, 3, 4), col); if (q[4]) dashed(c, A, P[4], ratio(0, 1, 4), col); }
    if (T === "abcd") { dashed(c, A, P[2], ratio(0, 1, 2), col); dashed(c, B, P[3], ratio(1, 2, 3), col); }
    if (ECX_MARKS[T]) for (k = 0; k < P.length; k++) { var ch = ECX_MARKS[T].charAt(k); mark(c, P, k, ch >= "0" && ch <= "9" ? numText(+ch, 0) : ch, col, 13); }
    if (T === "hns") { mark(c, P, 1, W().hnsL, col); mark(c, P, 3, W().hnsH, col); mark(c, P, 5, W().hnsR, col); }
    if (sh.par) {
      for (k = 1; k < sh.par.length; k++) tint(c, col, [sh.par[k - 1].a, sh.par[k - 1].b, sh.par[k].b, sh.par[k].a], k % 2 ? 0.05 : 0.08);
      for (k = 0; k < sh.par.length; k++) { style(c, dr, strong, false); if (k && sh.par[k].lv !== 1) thin(c, dr); X.line(c, sh.par[k].a, sh.par[k].b); }
      solid(c);
      c.font = X.font(10.5, 600); c.textBaseline = "middle";
      var lx = A.x <= B.x ? "a" : "b", last = 1e9;
      c.textAlign = "right";
      for (k = 0; k < sh.par.length; k++) { var e = sh.par[k][lx]; if (Math.abs(e.y - last) < 12) continue; halo(c, level(sh.par[k].lv), (e.x - 6) * d, e.y * d, col); last = e.y; }
    } else if (T === "fibchan") X.line(c, A, B);
    if (sh.rings) {
      dashed(c, A, B);
      for (k = 0; k < sh.rings.length; k++) {
        style(c, dr, strong, false);
        if (sh.rings[k].lv !== 1) thin(c, dr);
        c.beginPath(); c.arc(A.x * d, A.y * d, sh.rings[k].r * d, 0, Math.PI * 2);
        X.fill(c, col, 0.035); c.fill(); c.stroke();
        solid(c);
        if (sh.rings[k].r >= 14) { c.font = X.font(10.5, 600); c.textAlign = "center"; c.textBaseline = "bottom"; halo(c, level(sh.rings[k].lv), A.x * d, (A.y - sh.rings[k].r - 2) * d, col); }
      }
    }
    if (T === "fibttime") {
      dashed(c, A, B); dashed(c, B, C);
      c.font = X.font(10.5, 600); c.textAlign = "left"; c.textBaseline = "top";
      var lastX = -1e9;
      for (k = 0; k < sh.zones.length; k++) {
        style(c, dr, strong, false);
        var zx = Math.round(sh.zones[k].x * d) + 0.5;
        c.beginPath(); c.moveTo(zx, p.top * d); c.lineTo(zx, (p.top + p.h) * d); c.stroke();
        solid(c);
        if (Math.abs(sh.zones[k].x - lastX) >= 30) { halo(c, level(sh.zones[k].f), zx + 3 * d, (p.top + 4) * d, col); lastX = sh.zones[k].x; }
      }
    }
    if (T === "gannfan") {
      for (k = 1; k < sh.rays.length; k++) tint(c, col, [A, sh.rays[k - 1].far, sh.rays[k].far], k % 2 ? 0.04 : 0.07);
      for (k = 0; k < sh.rays.length; k++) { style(c, dr, strong, false); if (k !== 4) thin(c, dr); X.line(c, A, sh.rays[k].far); }
      solid(c);
      c.font = X.font(10.5, 600); c.textAlign = "center"; c.textBaseline = "middle";
      if (Math.abs(B.x - A.x) + Math.abs(B.y - A.y) > 70) for (k = 0; k < sh.rays.length; k++) halo(c, numText(sh.rays[k].n[0], 0) + "\u00d7" + numText(sh.rays[k].n[1], 0), sh.rays[k].E.x * d, sh.rays[k].E.y * d, col);
    }
    if (sh.grid) {
      tint(c, col, [A, { x: B.x, y: A.y }, B, { x: A.x, y: B.y }], 0.05);
      c.font = X.font(10.5, 600);
      var room = Math.abs(B.x - A.x) > 150 && Math.abs(B.y - A.y) > 90;
      for (k = 0; k < sh.grid.length; k++) {
        var g = sh.grid[k];
        style(c, dr, strong, false);
        if (g.lv !== 0 && g.lv !== 1) { thin(c, dr); c.globalAlpha = 0.75; }
        X.line(c, { x: A.x, y: g.y }, { x: B.x, y: g.y });
        X.line(c, { x: g.x, y: A.y }, { x: g.x, y: B.y });
        c.globalAlpha = 1;
        solid(c);
        if (!room) continue;
        c.textAlign = "right"; c.textBaseline = "middle"; halo(c, level(g.lv), (Math.min(A.x, B.x) - 5) * d, g.y * d, col);
        c.textAlign = "center"; c.textBaseline = "top"; halo(c, level(g.lv), g.x * d, (Math.max(A.y, B.y) + 5) * d, col);
      }
    }
  }
  function paintVol(c, dr, sh, col) {
    var S = st(), d = S.L.dpr, pal = S.pal, p = X.pane(), P = sh.P, k;
    if (sh.none || (dr.type === "dprofile" && !sh.prof) || (sh.line && !sh.line.length && sh.at === null)) {
      if (P[1] && okp(P[1])) dashed(c, P[0], P[1]);
      if (onView(P[0], P[1] && okp(P[1]) ? P[1] : P[0])) pill(c, W().drawNoVol, P[0].x, P[0].y - 18, col, false); // R8-faults: onView
      return;
    }
    if (dr.type === "dvwap") {
      trace(c, sh.line);
      c.stroke();
      solid(c);
      var h = sh.handles[0];
      c.beginPath(); c.arc(h.x * d, h.y * d, 3 * d, 0, Math.PI * 2); c.fillStyle = col; c.fill();
      var e = sh.line[sh.line.length - 1];
      if (e && sh.last !== null && okp(e)) { c.font = X.font(11, 600); c.textAlign = "right"; c.textBaseline = "bottom"; halo(c, "VWAP " + X.priceText(sh.last), Math.min(e.x, S.L.plotW - 6) * d, (e.y - 5) * d, col); }
      return;
    }
    var f = sh.prof, b = sh.box, w = (b.x1 - b.x0) * 0.6, own = !!dr.color;
    X.fill(c, col, pal.dark ? 0.09 : 0.05);
    c.fillRect(Math.round(b.x0 * d), Math.round(b.y0 * d), Math.round((b.x1 - b.x0) * d), Math.max(1, Math.round((b.y1 - b.y0) * d)));
    for (k = 0; k < f.rows; k++) {
      var ya = X.Y(p, p.F.f(f.lo + k * f.step)), yb = X.Y(p, p.F.f(f.lo + (k + 1) * f.step)), a = k < f.vaLo || k > f.vaHi ? 0.25 : 0.55;
      if (!(ya === ya && yb === yb)) continue;
      var top = Math.round(Math.min(ya, yb) * d), hh = Math.max(1, Math.round(Math.abs(ya - yb) * d) - Math.max(1, Math.floor(d))), lu = f.up[k] / f.max * w, ld = f.dn[k] / f.max * w;
      if (own) { X.fill(c, col, a); c.fillRect(Math.round(b.x0 * d), top, Math.round((lu + ld) * d), hh); continue; }
      c.fillStyle = H.rgba(pal.riseC, a); c.fillRect(Math.round(b.x0 * d), top, Math.round(lu * d), hh);
      c.fillStyle = H.rgba(pal.fallC, a); c.fillRect(Math.round((b.x0 + lu) * d), top, Math.round(ld * d), hh);
    }
    c.strokeStyle = col;
    X.line(c, { x: b.x0, y: b.y0 }, { x: b.x0, y: b.y1 });
    X.line(c, { x: b.x1, y: b.y0 }, { x: b.x1, y: b.y1 });
    var yp = X.Y(p, p.F.f(f.pocPrice));
    X.line(c, { x: b.x0, y: yp }, { x: b.x1, y: yp });
    solid(c);
    c.font = X.font(10.5, 600); c.textAlign = "right"; c.textBaseline = "bottom";
    if (b.x1 - b.x0 > 50) halo(c, X.priceText(f.pocPrice), (b.x1 - 4) * d, (yp - 3) * d, col);
  }
  function paintInfo(c, dr, A, B, col) {
    var d = dpr(), pa = dr.points[0].price, pb = dr.points[1].price, ia = X.iAt(dr.points[0].t), ib = X.iAt(dr.points[1].t);
    var ang = Math.atan2(-(B.y - A.y), B.x - A.x) * 180 / Math.PI;
    if (Math.abs(ang) > 90) ang = ang > 0 ? 180 - ang : -180 - ang;
    var txt = H.fill(W().infoText, {
      change: X.chgText(pb - pa, X.priceDp(Math.abs(pa) || Math.abs(pb))), pct: pa > 0 ? X.pctText((pb / pa - 1) * 100) : "\u2013",
      bars: numText(Math.round(Math.abs(ib - ia)), 0), angle: H.minus(numText(ang, 1)) + "\u00b0"
    });
    // R8-faults: at the end of the part in view.
    var v = onView(A, B);
    if (v) pill(c, txt, A.x + (B.x - A.x) * v[1] + (B.x >= A.x ? 10 : -10), A.y + (B.y - A.y) * v[1] + (B.y <= A.y ? -16 : 16), col, false, B.x >= A.x ? "left" : "right");
  }
  function paintArrow(c, dr, A, strong) {
    var S = st(), d = S.L.dpr, pal = S.pal, up = dr.type === "arrowup", col = dr.color ? X.color(dr) : up ? pal.rise : pal.fall;
    var s = up ? 1 : -1, y0 = A.y + 3 * s, hw = 8, hh = 10, sw = 3, len = 22;
    // Head then shaft, as one outline: tip at y0, pointing at the price.
    var pts = [[0, 0], [hw, hh], [sw, hh], [sw, len], [-sw, len], [-sw, hh], [-hw, hh]];
    c.beginPath();
    for (var k = 0; k < pts.length; k++) {
      var x = (A.x + pts[k][0]) * d, y = (y0 + pts[k][1] * s) * d;
      if (k) c.lineTo(x, y); else c.moveTo(x, y);
    }
    c.closePath();
    c.fillStyle = col;
    c.fill();
    c.lineWidth = (strong ? 2 : 1.25) * d;
    c.strokeStyle = H.rgba(pal.bgC, 0.9);
    solid(c);
    c.stroke();
  }
  function paintPosition(c, dr, sh, col, strong) {
    var S = st(), d = S.L.dpr, pal = S.pal, D = S.D, up = dr.type === "long", b = sh.box, P = sh.P;
    var E = dr.points[0].price, Tg = dr.points[1].price, St = dr.points[2].price, yE = P[0].y, yT = P[1].y, yS = P[2].y;
    var x0 = b.x0, x1 = b.x1, w = Math.max(1, x1 - x0);
    var zone = function (ya, yb, cc, a) {
      c.fillStyle = H.rgba(cc, a);
      c.fillRect(Math.round(x0 * d), Math.round(Math.min(ya, yb) * d), Math.max(1, Math.round(w * d)), Math.max(1, Math.round(Math.abs(yb - ya) * d)));
    };
    zone(yE, yT, pal.riseC, pal.dark ? 0.2 : 0.16);
    zone(yE, yS, pal.fallC, pal.dark ? 0.2 : 0.16);
    solid(c);
    c.lineWidth = d;
    c.strokeStyle = pal.rise; X.line(c, { x: x0, y: yT }, { x: x1, y: yT });
    c.strokeStyle = pal.fall; X.line(c, { x: x0, y: yS }, { x: x1, y: yS });
    // The entry line in the drawing's own colour and style.
    style(c, dr, strong, false);
    c.strokeStyle = col;
    X.line(c, { x: x0, y: yE }, { x: x1, y: yE });
    solid(c);
    var s = ecxPosition(dr.type, E, Tg, St), dp = X.priceDp(Math.abs(E)), Wd = W(), cx = (x0 + x1) / 2;
    var tTxt = H.fill(Wd.posTarget, { price: X.priceText(Tg), change: X.chgText(s.tChange, dp), pct: X.pctText(s.tPct) });
    var sTxt = H.fill(Wd.posStop, { price: X.priceText(St), change: X.chgText(s.sChange, dp), pct: X.pctText(s.sPct) });
    // R8-faults: each label while its line is in view.
    var row = function (y) { return inView(x0, y, x1, y); };
    if (row(yT)) pill(c, tTxt, cx, yT + (yT < yE ? -14 : 14), pal.rise, true);
    if (row(yS)) pill(c, sTxt, cx, yS + (yS < yE ? -14 : 14), pal.fall, true);
    var rr = H.ok(s.rr) ? numText(s.rr, 2) : "\u2013";
    var eBox = !row(yE) ? null : pill(c, H.fill(Wd.posRR, { price: X.priceText(E), rr: rr }), cx, yE, col, false);
    // What the bars after the entry did: the first of the target and the stop they reached, joined by a dotted line.
    var iE = Math.round(X.iAt(dr.points[0].t)), iEnd = Math.floor(X.iAt(dr.points[1].t) + 1e-9);
    var hit = D.n && iE >= 0 ? ecxPositionHit(dr.type, E, Tg, St, D, iE, iEnd) : null;
    if (hit) {
      var hx = X.xOf(iE + hit.bars), hy = hit.hit === "target" ? yT : yS, hc = hit.hit === "target" ? pal.rise : pal.fall;
      c.strokeStyle = hc;
      c.lineWidth = 1.5 * d;
      if (c.setLineDash) c.setLineDash([2 * d, 3 * d]);
      X.line(c, P[0], { x: hx, y: hy });
      solid(c);
      c.beginPath(); c.arc(hx * d, hy * d, 3.5 * d, 0, Math.PI * 2); c.fillStyle = hc; c.fill();
      if (!eBox) return; // R8-faults
      var one = hit.bars === 1, ht = H.fill(hit.hit === "target" ? one ? Wd.rfHitT1 : Wd.posHitT : one ? Wd.rfHitS1 : Wd.posHitS, { // R6-faults: "1 bars"
        bars: numText(hit.bars, 0) });
      c.font = X.font(11, 600);
      c.textAlign = "center";
      c.textBaseline = "top";
      // R6-faults: with no room between the entry and the line under it, under that one's words.
      var hyT = eBox.y1 + 3, yLow = Math.max(yT, yS);
      if (yLow - hyT < 14) hyT = yLow + 27;
      halo(c, ht, Math.round(((eBox.x0 + eBox.x1) / 2) * d), Math.round(hyT * d), hc);
    }
  }
  function paintFibTime(c, dr, sh, col) {
    var S = st(), d = S.L.dpr, pal = S.pal, p = X.pane(), z = sh.zones || [], k, top = p.top, h = p.h;
    // Every other zone faintly shaded, the lines over them, each labelled with its number at the top.
    for (k = 1; k < z.length; k++) if (k % 2) {
      var xa = Math.min(z[k - 1].x, z[k].x), xb = Math.max(z[k - 1].x, z[k].x);
      X.fill(c, col, pal.dark ? 0.05 : 0.035);
      c.fillRect(Math.round(xa * d), Math.round(top * d), Math.max(1, Math.round((xb - xa) * d)), Math.round(h * d));
    }
    c.font = X.font(10.5, 600);
    c.textAlign = "left";
    c.textBaseline = "top";
    var lastX = -1e9;
    for (k = 0; k < z.length; k++) {
      var x = Math.round(z[k].x * d) + 0.5;
      c.strokeStyle = col;
      c.globalAlpha = k < 2 ? 1 : 0.8;
      c.beginPath(); c.moveTo(x, top * d); c.lineTo(x, (top + h) * d); c.stroke();
      c.globalAlpha = 1;
      if (Math.abs(z[k].x - lastX) >= 18 && z[k].x >= 0 && z[k].x <= S.L.plotW) { halo(c, numText(z[k].f, 0), x + 3 * d, (top + 4) * d, col); lastX = z[k].x; }
    }
    solid(c);
    c.lineWidth = d;
    if (c.setLineDash) c.setLineDash([4 * d, 4 * d]);
    c.globalAlpha = 0.6;
    X.line(c, sh.P[0], sh.P[1]);
    c.globalAlpha = 1;
    solid(c);
  }
  function paintFan(c, dr, sh, col) {
    var S = st(), d = S.L.dpr, pal = S.pal, A = sh.P[0], R = sh.rays || [], k;
    for (k = 1; k < R.length; k++) {
      X.fill(c, col, (k % 2 ? 0.06 : 0.1) * (pal.dark ? 1.2 : 1));
      c.beginPath(); c.moveTo(A.x * d, A.y * d); c.lineTo(R[k - 1].far.x * d, R[k - 1].far.y * d); c.lineTo(R[k].far.x * d, R[k].far.y * d); c.closePath(); c.fill();
    }
    for (k = 0; k < R.length; k++) {
      c.globalAlpha = R[k].lv === 0 || R[k].lv === 1 ? 1 : 0.8;
      c.strokeStyle = col;
      X.line(c, A, R[k].far);
    }
    c.globalAlpha = 1;
    solid(c);
    c.font = X.font(10.5, 600);
    c.textAlign = "left";
    c.textBaseline = "middle";
    var lastY = 1e9;
    for (k = 0; k < R.length; k++) {
      if (Math.abs(R[k].E.y - lastY) < 13) continue;
      halo(c, numText(R[k].lv, R[k].lv === 0 || R[k].lv === 1 ? 0 : 3).replace(/0+$/, "").replace(/[.,]$/, "") || "0", (R[k].E.x + 5) * d, R[k].E.y * d, col);
      lastY = R[k].E.y;
    }
    c.lineWidth = d;
    if (c.setLineDash) c.setLineDash([4 * d, 4 * d]);
    c.globalAlpha = 0.6;
    X.line(c, sh.P[0], sh.P[1]);
    c.globalAlpha = 1;
    solid(c);
  }
  function paintArcs(c, dr, sh, col) {
    var S = st(), d = S.L.dpr, pal = S.pal, B = sh.P[1], R = sh.arcs || [], k;
    if (R.length) {
      var big = R[R.length - 1];
      X.fill(c, col, pal.dark ? 0.07 : 0.05);
      c.beginPath(); c.moveTo(B.x * d, B.y * d); c.arc(B.x * d, B.y * d, big.r * d, big.a0, big.a1); c.closePath(); c.fill();
    }
    c.strokeStyle = col;
    c.font = X.font(10.5, 600);
    c.textAlign = "center";
    for (k = 0; k < R.length; k++) {
      c.globalAlpha = R[k].lv === 1 ? 1 : 0.8;
      c.beginPath(); c.arc(B.x * d, B.y * d, R[k].r * d, R[k].a0, R[k].a1); c.stroke();
      c.globalAlpha = 1;
      if (R[k].r >= 14) {
        c.textBaseline = R[k].low ? "top" : "bottom";
        halo(c, numText(R[k].lv, 3).replace(/0+$/, "").replace(/[.,]$/, ""), B.x * d, (B.y + (R[k].low ? R[k].r + 2 : -R[k].r - 2)) * d, col);
      }
    }
    solid(c);
    c.lineWidth = d;
    if (c.setLineDash) c.setLineDash([4 * d, 4 * d]);
    c.globalAlpha = 0.6;
    X.line(c, sh.P[0], sh.P[1]);
    c.globalAlpha = 1;
    solid(c);
  }
  function paintFork(c, dr, sh, col) {
    var S = st(), d = S.L.dpr, pal = S.pal, P = sh.P, F = sh.fork, A = P[0], B = P[1], C = P[2];
    if (!C || !okp(C)) { X.line(c, A, B); return; }
    if (F) {
      // The space between the tines: the side of the second point a little darker than the side of the third.
      X.fill(c, col, pal.dark ? 0.1 : 0.08);
      c.beginPath(); c.moveTo(B.x * d, B.y * d); c.lineTo(F.t1.x * d, F.t1.y * d); c.lineTo(F.med.x * d, F.med.y * d); c.lineTo(F.M.x * d, F.M.y * d); c.closePath(); c.fill();
      X.fill(c, col, pal.dark ? 0.06 : 0.045);
      c.beginPath(); c.moveTo(C.x * d, C.y * d); c.lineTo(F.t2.x * d, F.t2.y * d); c.lineTo(F.med.x * d, F.med.y * d); c.lineTo(F.M.x * d, F.M.y * d); c.closePath(); c.fill();
      c.strokeStyle = col;
      X.line(c, F.S, F.med);
      X.line(c, B, F.t1);
      X.line(c, C, F.t2);
    }
    solid(c);
    c.lineWidth = d;
    c.globalAlpha = 0.8;
    X.line(c, B, C);
    if (dr.type !== "pitchfork" && F) {
      if (c.setLineDash) c.setLineDash([4 * d, 4 * d]);
      X.line(c, A, F.S);
    }
    c.globalAlpha = 1;
    solid(c);
  }
  function paintReg(c, dr, sh, col) {
    var S = st(), d = S.L.dpr, pal = S.pal, rg = sh.reg, k;
    if (!rg) { X.line(c, sh.P[0], sh.P[1]); return; }
    var U = rg.upper, Lo = rg.lower, M = rg.mid, path = function (list) {
      var on = false;
      c.beginPath();
      for (var j = 0; j < list.length; j++) {
        if (!okp(list[j])) { on = false; continue; }
        if (on) c.lineTo(list[j].x * d, list[j].y * d); else { c.moveTo(list[j].x * d, list[j].y * d); on = true; }
      }
      c.stroke();
    };
    // The band between the outer lines, faintly.
    var ok = true;
    for (k = 0; k < U.length; k++) if (!okp(U[k]) || !okp(Lo[k])) { ok = false; break; }
    if (ok) {
      X.fill(c, col, pal.dark ? 0.09 : 0.07);
      c.beginPath();
      for (k = 0; k < U.length; k++) { if (k) c.lineTo(U[k].x * d, U[k].y * d); else c.moveTo(U[k].x * d, U[k].y * d); }
      for (k = Lo.length - 1; k >= 0; k--) c.lineTo(Lo[k].x * d, Lo[k].y * d);
      c.closePath();
      c.fill();
    }
    c.strokeStyle = col;
    path(U);
    path(Lo);
    // The line itself dashed, unless its own style says otherwise.
    if (!dr.dash && c.setLineDash) c.setLineDash([6 * d, 4 * d]);
    path(M);
    solid(c);
  }
  function paintCallout(c, dr, A, B, col, strong) {
    var S = st(), d = S.L.dpr, pal = S.pal, txt = dr.text || "";
    var tw = Math.min(X.textW(txt || " ", 12.5, 600), 300) + 18, th = 26, x0 = B.x - tw / 2, y0 = B.y - th / 2;
    dr._bx = { x0: x0, y0: y0, x1: x0 + tw, y1: y0 + th };
    // The pointer: a wedge from the bubble's middle to the point.
    var dx = A.x - B.x, dy = A.y - B.y, len = Math.sqrt(dx * dx + dy * dy) || 1, nx = -dy / len * 6, ny = dx / len * 6;
    c.fillStyle = col;
    c.beginPath(); c.moveTo((B.x + nx) * d, (B.y + ny) * d); c.lineTo(A.x * d, A.y * d); c.lineTo((B.x - nx) * d, (B.y - ny) * d); c.closePath(); c.fill();
    c.beginPath(); c.arc(A.x * d, A.y * d, 2.5 * d, 0, Math.PI * 2); c.fill();
    rrect(c, Math.round(x0 * d), Math.round(y0 * d), Math.round(tw * d), Math.round(th * d), 6 * d);
    c.fillStyle = col;
    c.fill();
    if (strong) { c.lineWidth = 2 * d; c.strokeStyle = H.rgba(pal.inkC, 0.35); solid(c); c.stroke(); }
    if (!txt) return;
    c.save();
    c.beginPath();
    c.rect(Math.round(x0 * d), Math.round(y0 * d), Math.round(tw * d), Math.round(th * d));
    c.clip();
    c.font = X.font(12.5, 600);
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = H.textOn(rgbOf(col));
    c.fillText(txt, Math.round((x0 + tw / 2) * d), Math.round((y0 + th / 2) * d));
    c.restore();
  }
  function paintRange(c, dr, sh, col0) {
    var S = st(), d = S.L.dpr, pal = S.pal, D = S.D, b = sh.box, A = sh.P[0], B = sh.P[1], Wd = W();
    var pa = dr.points[0].price, pb = dr.points[1].price, ia = X.iAt(dr.points[0].t), ib = X.iAt(dr.points[1].t);
    var both = dr.type === "dprange", col = both && !dr.color ? (pb >= pa ? pal.rise : pal.fall) : col0;
    var mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
    X.fill(c, col, pal.dark ? 0.16 : 0.12);
    c.fillRect(Math.round(b.x0 * d), Math.round(b.y0 * d), Math.max(1, Math.round((b.x1 - b.x0) * d)), Math.max(1, Math.round((b.y1 - b.y0) * d)));
    c.strokeStyle = col;
    solid(c);
    c.lineWidth = 1.5 * d;
    X.line(c, { x: A.x, y: my }, { x: B.x, y: my });
    X.head(c, { x: A.x, y: my }, { x: B.x, y: my }, col);
    if (both) { X.line(c, { x: mx, y: A.y }, { x: mx, y: B.y }); X.head(c, { x: mx, y: A.y }, { x: mx, y: B.y }, col); }
    var bars = numText(Math.round(Math.abs(ib - ia)), 0), span = spanText(dr.points[1].t - dr.points[0].t), txt;
    if (both) {
      txt = H.fill(Wd.dpText, { change: X.chgText(pb - pa, X.priceDp(Math.abs(pa) || Math.abs(pb))), pct: pa > 0 ? X.pctText((pb / pa - 1) * 100) : "\u2013", bars: bars, span: span });
    } else {
      var lo = Math.max(0, Math.ceil(Math.min(ia, ib) - 1e-9)), hi = Math.min(D.n - 1, Math.floor(Math.max(ia, ib) + 1e-9)), vol = 0, any = false;
      if (D.hasVol) for (var i = lo; i <= hi; i++) if (D.v[i] === D.v[i]) { vol += D.v[i]; any = true; }
      txt = any ? H.fill(Wd.dateVol, { bars: bars, span: span, vol: H.compact(vol, S.o.locale) }) : H.fill(Wd.dateText, { bars: bars, span: span });
    }
    var below = both ? pb < pa : true, p = X.pane();
    var ly = below ? b.y1 + 17 : b.y0 - 17;
    if (ly > p.top + p.h - 12) ly = b.y0 - 17;
    if (inView(b.x0, b.y0, b.x1, b.y1)) pill(c, txt, mx, ly, col, true); // R8-faults: inView
  }

  // ---- placing, moving and editing ----
  // A new drawing of a new type, as placed: a position gets its target, stop and right edge; a channel the line's prices.
  function init(dr) {
    var S = st(), p = X.pane(), T = dr.type, own = habits().st[T];
    if (T === "marker" && !own) { dr.color = "#f59e0b"; dr.width = 3; }
    if (own) { if (own.color) dr.color = own.color; if (own.width) dr.width = own.width; if (own.dash) dr.dash = own.dash; }
    if ((T === "long" || T === "short") && dr.points.length === 1 && p) {
      var E = dr.points[0], uE = p.F.f(E.price), du = (p.max - p.min) * 0.06, s = T === "long" ? 1 : -1;
      var iE = X.iAt(E.t), w = Math.max(8, Math.round((S.view.to - S.view.from) * 0.18)), tEnd = X.timeAt(Math.round(iE) + w);
      var tg = p.F.g(uE + 2 * du * s), sp = p.F.g(uE - du * s);
      if (!H.ok(tg) || !H.ok(sp)) { tg = E.price * (1 + 0.1 * s); sp = E.price * (1 - 0.05 * s); }
      dr.points = [{ t: E.t, price: E.price }, { t: tEnd, price: tg }, { t: tEnd, price: sp }];
    } else after(dr);
  }
  // A handle of a new type's drawing dragged to at ({ t, price }): true when it was this file's to move.
  function drag(g, at) {
    var dr = g.dr, T = dr.type, P = dr.points, k = g.part;
    if (!has(T)) return false;
    if (T === "long" || T === "short") {
      var up = T === "long", E = P[0].price;
      if (k === 0) {
        if (up ? at.price < P[1].price && at.price > P[2].price : at.price > P[1].price && at.price < P[2].price) P[0].price = at.price;
        if (at.t < P[1].t) P[0].t = at.t;
      } else if (k === 1) { if (up ? at.price > E : at.price < E) P[1].price = at.price; }
      else if (k === 2) { if (up ? at.price < E : at.price > E) P[2].price = at.price; }
      else if (k === "end") { if (at.t > P[0].t) P[1].t = P[2].t = at.t; }
      return true;
    }
    if (T === "circle" && k === 0) {
      // The centre takes its edge along.
      var F = X.pane().F, r = F.g(g.q[1].u + F.f(at.price) - g.q[0].u);
      if (!H.ok(r)) return true;
      P[0].t = at.t; P[0].price = at.price;
      P[1].t = X.timeAt(Math.round(g.q[1].i + X.iAt(at.t) - g.q[0].i)); P[1].price = r;
      return true;
    }
    if (k === 0 && closed(dr)) { P[0].t = P[P.length - 1].t = at.t; P[0].price = P[P.length - 1].price = at.price; return true; }
    if (T === "regch" && typeof k === "number") { P[k].t = at.t; regKeep(dr); return true; }
    return false;
  }
  // The whole drawing moved by di bars and du scale units (from where it was, g.q): a brush keeps its shape between bars.
  function move(g, di, du) {
    var dr = g.dr, p = X.pane();
    if (has(dr.type) && ECX_TOOLS[dr.type].free && p) {
      for (var k = 0; k < dr.points.length; k++) {
        var q = g.q[k], np = dr.points[k], pr = p.F.g(q.u + du);
        if (q.i === q.i) np.t = X.timeAt(q.i + di);
        if (H.ok(pr)) np.price = pr;
      }
      return true;
    }
    return false;
  }
  function after(dr) {
    if (dr.type === "regch") regKeep(dr);
    if (dr.type !== "dvwap" || !st().D.n) return;
    // Its point stands on a bar, at the average there.
    var D = st().D, i = ecxClampI(Math.round(X.iAt(dr.points[0].t)), 0, D.n - 1), sh = shape(dr);
    dr.points[0].t = D.t[i];
    if (H.ok(sh.at)) dr.points[0].price = sh.at;
  }
  // What getDrawings() hands out beyond the engine's own: the style, a callout's text, a channel's deviations.
  function copyOut(dr, out) {
    if (dr.width) out.width = dr.width;
    if (dr.dash) out.dash = dr.dash;
    if (dr.locked) out.locked = true;
    if (dr.hidden) out.hidden = true;
    if (dr.show) out.show = dr.show.slice(0);
    if (dr.type === "callout") out.text = dr.text || "";
    if (dr.type === "regch" && dr.dev) out.dev = dr.dev;
  }
  // While a brush is being drawn: every few pixels of the pointer's path is a point (the magnet left out).
  function draftMove(pt) {
    var S = st(), dft = S.draft, p = X.pane();
    if (!dft || !has(dft.type) || !ECX_TOOLS[dft.type].free || !dft.press || !p) return false;
    if (!dft.bp) dft.bp = [dft.pts[0]];
    var last = X.xy(dft.bp[dft.bp.length - 1]);
    if (!okp(last) || Math.abs(pt.x - last.x) + Math.abs(pt.y - last.y) >= 3) {
      if (dft.bp.length < ECX_BRUSH_MAX) {
        var y = ecxClampN(pt.y, p.top, p.top + p.h), at = { t: X.timeAt(S.view.from + pt.x / S.L.sp), price: p.F.g(X.U(p, y)) };
        if (H.ok(at.t) && H.ok(at.price)) dft.bp.push(at);
      }
      dft.pts = dft.bp;
      dft.phase = dft.bp.length - 1;
      X.over();
    }
    return true;
  }
  // A brush let go after a drag is done (a press and let go in place waits for a second click, as other tools).
  function draftUp() {
    var dft = st().draft;
    if (!dft || !has(dft.type) || !ECX_TOOLS[dft.type].free || !dft.press || !dft.bp || dft.bp.length < 3) return false;
    X.add(dft.type, dft.bp.slice(0));
    return true;
  }
  // A point was placed on a draft that has the points its tool needs: true when the drawing goes on (a polyline's), after
  // the last point clicked twice or the first one clicked again false, with the draft's points as they are to be kept.
  function goesOn(dft) {
    if (!has(dft.type) || !ECX_TOOLS[dft.type].many) return false;
    var q = dft.pts, n = dft.phase, near = function (a, b) { if (dft.kbd) return a.t === b.t; var A = X.xy(a), B = X.xy(b), r = X.finger && X.finger() ? 16 : 7; return Math.abs(A.x - B.x) <= r && Math.abs(A.y - B.y) <= r; };
    if (near(q[n - 1], q[n - 2])) { dft.phase = n - 1; return n < 3; }
    if (n > 3 && near(q[n - 1], q[0])) { q[n - 1] = { t: q[0].t, price: q[0].price }; return false; }
    return n < ECX_MANY_MAX;
  }
  // The hint for a tool as it is chosen, and (at: the points placed so far) what is said before the next one.
  function hintFor(t, at) {
    var Wd = W(), d = ECX_TOOLS[t];
    if (!d) return "";
    if (at) return d.many ? H.fill(Wd.drawPointM, { n: numText(at + 1, 0) }) : d.place > 3 ? H.fill(Wd.drawPoint, { n: numText(at + 1, 0), count: numText(d.place, 0) }) : "";
    return d.vol && !st().D.hasVol ? Wd.drawNoVol : d.free ? Wd.brushHint : d.many ? Wd.drawMany : d.place > 3 ? H.fill(Wd.drawTurn, { n: numText(d.place, 0) }) : "";
  }
  function isText(t) { return !!(ECX_TOOLS[t] && ECX_TOOLS[t].text); }
  function textPt(dr) { return dr.type === "callout" && dr.points[1] ? dr.points[1] : dr.points[0]; }
  function full(dr) { return !!(ECX_TOOLS[dr.type] && ECX_TOOLS[dr.type].full); }
  function hidden() { return st().o.drawHide === true; }
  function show() { var o = st().o; if (o.drawHide === true) { o.drawHide = false; X.emit("options", { drawHide: false }); } }

  // ---- the reader's habits ----
  function habits() {
    var s = st().o.storage, text = null;
    if (!s || typeof s.getItem !== "function") return ECX_HABITS || (ECX_HABITS = ecxHabits(null));
    try { text = s.getItem(ECX_KEY); } catch (e) { text = null; }
    return ecxHabits(text);
  }
  function keep(fn) {
    var h = habits(), s = st().o.storage;
    fn(h);
    ECX_HABITS = h;
    if (s && typeof s.setItem === "function") try { s.setItem(ECX_KEY, JSON.stringify(h)); } catch (e) { /* full, or not allowed: for this visit */ }
  }
  // The chart's options drawStay and drawLock where the page or the reader set them, else the habit.
  function opt(name, habit) { var v = st().o[name]; return v === undefined || v === null ? habits()[habit] : v === true; }
  function setOpt(name, habit, v) { var part = {}; st().o[name] = part[name] = v; keep(function (h) { h[habit] = v; }); X.emit("options", part); }
  function stay(type) { return type !== "text" && !isText(type) && opt("drawStay", "stay"); }
  function lockAll() { return opt("drawLock", "lock"); }
  // Whether a drawing is not shown now: hidden by the reader, or kept to other intervals.
  function off(dr) { return dr.hidden === true || !!(dr.show && dr.show.indexOf(ecxSpan(st().D.step)) < 0); }

  // ---- copy, paste, duplicate, lock ----
  function kindOf(type) { return W()[type] || type; }
  function copySel() {
    var S = st(), dr = S.sel ? X.find(S.sel) : null;
    if (!dr) return false;
    ECX_CLIP = { dr: X.copy(dr), at: dr.points[0].t, close: closeAt(dr.points[0].t) };
    var mac = /Mac|iPhone|iPad/.test((X.doc && X.doc.defaultView && X.doc.defaultView.navigator && X.doc.defaultView.navigator.platform) || "");
    X.announce(H.fill(W().drawCopied, { kind: kindOf(dr.type), key: mac ? "\u2318" : "Ctrl" }));
    return true;
  }
  // R8-faults. A copy goes to the same dates and prices, which is its place on another chart and on another market of like
  // prices. Where the same drawing is there already (this chart, or one that shares its drawings) it goes a little to the
  // right, a horizontal line a little lower, as often as it takes to find a free place. On a market of other prices (on the
  // drawing's days) it stands as far from that market's price as it did from its own; without a bar on its days, in the middle of the view.
  function closeAt(t) { var S = st(), i = Math.round(X.iAt(t)); return H.ok(t) && i >= 0 && i < S.D.n ? S.D.c[i] : NaN; }
  function paste(src, from) {
    var S = st(), D = S.D, p = X.pane(), k, n, obj, dr = null, all = X.all();
    if (!src || !p || !D.n) return false;
    var pts = JSON.parse(JSON.stringify(src.points)), other = from && H.ok(from.close) ? closeAt(from.at) : NaN, lo = Infinity, hi = -Infinity, a = Infinity, b = -Infinity, off = false;
    if (from && other !== from.close) {
      // R8-review: like prices are judged on the drawing's own day, where both markets have a bar there: within a factor of two.
      // Anywhere in the history is no measure: a share that cost 70 thirty years ago and 670 now took a line from 70 where it stood,
      // far out of sight, and "pasted" was said.
      if (H.ok(other) && H.ok(from.close) && other > 0 && from.close > 0) off = other > from.close * 2 || other < from.close / 2;
      else {
        for (k = 0; k < D.n; k++) if (D.c[k] === D.c[k]) { lo = Math.min(lo, D.c[k]); hi = Math.max(hi, D.c[k]); }
        for (k = 0; k < pts.length; k++) if (H.ok(H.num(pts[k].price)) && (pts[k].price < lo - (hi - lo) / 4 || pts[k].price > hi + (hi - lo) / 4)) off = true;
      }
      if (off) {
        var was = H.ok(from.close) ? from.close : pts[0].price, now = H.ok(other) ? other : closeAt(X.timeAt(Math.min(D.n - 1, Math.round(S.view.to)))), f = now / was;
        if (H.ok(f) && f > 0) for (k = 0; k < pts.length; k++) if (H.ok(H.num(pts[k].price))) pts[k].price *= f;
      }
    }
    if (src.type !== "hline") {
      for (k = 0; k < pts.length; k++) { var i = X.iAt(pts[k].t); a = Math.min(a, i); b = Math.max(b, i); }
      if (b < 0 || a > D.n - 1 + (S.view.to - S.view.from) / 2) { n = Math.round((S.view.from + S.view.to) / 2 - (a + b) / 2); for (k = 0; k < pts.length; k++) pts[k].t = X.timeAt(X.iAt(pts[k].t) + n); }
    }
    var by = Math.max(3, Math.round(16 / S.L.sp)), same = function (q) {
      if (q.type !== src.type || q.points.length !== obj.points.length) return false;
      for (var j = 0; j < q.points.length; j++) if ((src.type !== "hline" && q.points[j].t !== obj.points[j].t) || Math.abs(q.points[j].price - obj.points[j].price) > 1e-9 * Math.abs(q.points[j].price)) return false;
      return true;
    };
    for (n = 0; n < 100; n++) {
      obj = JSON.parse(JSON.stringify(src));
      for (k = 0; k < obj.points.length; k++) {
        var q = obj.points[k];
        q.price = pts[k].price; q.t = pts[k].t;
        if (!n) continue;
        if (obj.type === "hline") { var pr = p.F.g(p.F.f(q.price) - (p.max - p.min) * 0.03 * n); if (H.ok(pr)) q.price = pr; } else if (H.ok(H.num(q.t))) q.t = X.timeAt(X.iAt(q.t) + by * n);
      }
      if (!all.some(same)) break;
    }
    delete obj.locked;
    dr = X.load(obj);
    if (!dr) return false;
    X.put(dr);
    bring(dr);
    X.announce(H.fill(W().drawPasted, { kind: kindOf(dr.type) }));
    return true;
  }
  function dup() {
    var S = st(), dr = S.sel ? X.find(S.sel) : null;
    return dr ? paste(X.copy(dr)) : false;
  }
  // Why a drawing (or with none, any of them) cannot be moved or removed now, in words, or "".
  function why(dr) { return dr && dr.locked ? W().drawLocked : lockAll() ? W().drawAllLocked : ""; }
  function locked(id) { var dr = id ? X.find(id) : null; return !!(dr && why(dr)); }
  function whyLocked(id) { return why(X.find(id)); }
  function selText() { var w = X.doc.defaultView, q = w && w.getSelection ? w.getSelection() : null; return q && String(q) !== ""; }
  // Keys on the chart (before the engine's own): copy, paste, duplicate; Delete on a locked drawing only says why not.
  function key(e) {
    var S = st(), k = e.key, mod = e.ctrlKey || e.metaKey;
    if (S.tool || S.draft || S.note) return false;
    if (mod && !e.shiftKey && /^[cv]$/i.test(k) && selText()) return false; // R8-faults: words chosen on the page are what is copied
    if (mod && !e.shiftKey && (k === "c" || k === "C")) return copySel();
    if (mod && !e.shiftKey && (k === "v" || k === "V")) { return !!ECX_CLIP && paste(ECX_CLIP.dr, ECX_CLIP); }
    if (mod && !e.shiftKey && (k === "d" || k === "D")) return dup();
    if ((k === "Delete" || k === "Backspace") && locked(S.sel)) { X.hint(whyLocked(S.sel)); return true; }
    return false;
  }
  // ---- the Draw menu ----
  // Its groups flow in columns under the reader's favourites, each tool with a star; then the switches and the list.
  function menu(box, item, close) {
    var Wd = W(), hab = habits(), by = {}, cols = X.mk("div", "ec-dm-cols"), g = 0, k, favs = null;
    box.insertBefore(cols, box.firstChild);
    for (k = 1; k < box.childNodes.length && g < H.groups.length;) {
      var grp = box.childNodes[k];
      if (!/ec-mg/.test(grp.className)) { k++; continue; }
      cols.appendChild(grp);
      for (var j = 0, kids = [].slice.call(grp.childNodes, 1); j < kids.length; j++) starred(H.groups[g][1][j], kids[j]);
      g++;
    }
    function starred(t, b) {
      var row = X.mk("div", "ec-dm-row"), s = X.mk("span", "ec-dm-star"), name = Wd[t] || t;
      b.parentNode.insertBefore(row, b);
      row.appendChild(b); row.appendChild(s);
      by[t] = b;
      if (ECX_TOOLS[t] && ECX_TOOLS[t].vol && !st().D.hasVol) { b.disabled = true; b.title = Wd.drawNoVol; }
      // For the pointer; the keyboard has the same under "More settings" of a selected drawing.
      X.attr(s, "aria-hidden", "true");
      svg(s, ICO.star);
      var show = function () { var on = hab.fav.indexOf(t) >= 0; s.className = "ec-dm-star" + (on ? " ec-dm-on" : ""); s.title = H.fill(on ? Wd.drawUnstar : Wd.drawStar, { name: name }); };
      show();
      X.on(s, "click", function (e) { if (e && e.stopPropagation) e.stopPropagation(); fav(t); hab = habits(); show(); fill(); });
    }
    function fill() {
      if (favs) box.removeChild(favs);
      favs = null;
      if (!hab.fav.length) return;
      favs = X.mk("div", "ec-mg ec-dm-favs");
      X.attr(favs, "role", "group");
      X.attr(favs, "aria-label", Wd.drawFav);
      X.mk("div", "ec-mh", favs).textContent = Wd.drawFav;
      for (var i = 0; i < hab.fav.length; i++) (function (t) {
        if (!by[t]) return;
        var b = item(favs, Wd[t] || t, st().tool === t, function () { by[t].click(); });
        b.disabled = by[t].disabled;
        svg(b, H.icon(t));
        b.insertBefore(b.lastChild, b.firstChild);
      })(hab.fav[i]);
      box.insertBefore(favs, box.firstChild);
    }
    fill();
    item(box, Wd.drawStay, opt("drawStay", "stay"), function () { setOpt("drawStay", "stay", !opt("drawStay", "stay")); close(); }, "menuitemcheckbox");
    item(box, Wd.drawLockAll, lockAll(), function () { setOpt("drawLock", "lock", !lockAll()); close(); }, "menuitemcheckbox");
    item(box, W().drawHide, hidden(), function () {
      var o = st().o;
      o.drawHide = !hidden();
      close();
      if (o.drawHide) X.select(null);
      X.over();
      X.emit("options", { drawHide: o.drawHide });
    }, "menuitemcheckbox");
    item(box, Wd.drawList + "\u2026", null, function () { close(); openList(); }, "menuitem");
  }
  function fav(t) { keep(function (h) { var at = h.fav.indexOf(t); if (at < 0) h.fav.push(t); else h.fav.splice(at, 1); }); }

  // ---- the list of drawings ----
  // Every drawing on the chart, the topmost first: its name selects it (and brings it into view), and beside it are Hide,
  // Lock and Remove. It stays open beside the chart and follows what is drawn. The look is the indicators' settings dialog's.
  function nameOf(dr) {
    var t = dr.points[0], when = dr.type !== "hline" && H.ok(t.t) ? X.dateText(t.t, X.intraday() ? "shortT" : "short") : H.ok(t.price) ? X.priceText(t.price) : "";
    return (W()[dr.type] || dr.type) + (dr.text ? ": " + dr.text : when ? ", " + when : "");
  }
  function openList() {
    if (panel) { closeList(); return; }
    var S = st(), root = X.stage.parentNode, Wd = W(), box = X.mk("div", "ecv-dlg ec-dl" + (S.L.sheet ? " ecv-sheet" : ""), root), top = X.mk("div", "ecv-dlg-top", box), h = X.mk("h3", "ecv-dlg-t", top);
    X.attr(box, "role", "dialog");
    X.attr(box, "aria-label", Wd.drawList);
    h.textContent = Wd.drawList;
    if (!S.L.sheet && S.L.axisW) box.style.right = Math.round(S.L.axisW + 8) + "px";
    var was = X.doc.activeElement; // R8-faults: the focus goes back to what opened it
    panel = { box: box, sig: null, body: null, back: was && was !== X.doc.body && was.focus ? was : X.stage };
    panel.x = mini(top, ICO.x, Wd.drawListX, function () { listBack(); });
    panel.body = X.mk("div", "ecv-dlg-body ec-dl-body", box);
    X.on(box, "pointerdown", function (e) { if (e && e.stopPropagation) e.stopPropagation(); });
    X.on(box, "keydown", function (e) { if (e.key !== "Escape") return; e.preventDefault(); e.stopPropagation(); listBack(); });
    listNow();
    var first = panel.body.querySelector("button") || panel.x;
    if (first.focus) first.focus();
  }
  function listBack() { var b = panel.back && panel.back.parentNode ? panel.back : X.stage; closeList(); if (b.focus) b.focus(); }
  function closeList() { if (panel && panel.box.parentNode) panel.box.parentNode.removeChild(panel.box); panel = null; }
  function mini(parent, d, label, fn, pressed) {
    var b = X.mk("button", "ecv-mini", parent);
    b.type = "button"; b.title = label;
    X.attr(b, "aria-label", label);
    if (pressed !== undefined) X.attr(b, "aria-pressed", pressed ? "true" : "false");
    svg(b, d);
    X.on(b, "click", function (e) { if (e && e.stopPropagation) e.stopPropagation(); fn(); });
    return b;
  }
  function listNow() {
    if (!panel) return;
    var S = st(), Wd = W(), all = X.all(), sig = (S.sel || "") + "|" + (lockAll() ? 1 : 0), k, body = panel.body, doc = X.doc;
    if (!panel.box.parentNode) { panel = null; return; }
    for (k = 0; k < all.length; k++) sig += "|" + all[k].id + all[k].type + (all[k].hidden ? "h" : "") + (off(all[k]) ? "o" : "") + (all[k].locked ? "l" : "") + (all[k].text || "") + all[k].points[0].t;
    if (sig === panel.sig || (S.drag && S.drag.moved)) return;
    panel.sig = sig;
    // The focus stays on the same button of the same row.
    var was = doc.activeElement && body.contains(doc.activeElement) ? doc.activeElement.ecxAt : null, back = null;
    while (body.firstChild) body.removeChild(body.firstChild);
    if (!all.length) X.mk("p", "ecv-none", body).textContent = Wd.drawNone;
    for (k = all.length - 1; k >= 0; k--) (function (dr) {
      var row = X.mk("div", "ec-ind-row ecv-row ec-dl-row" + (dr.id === S.sel ? " ec-dl-on" : ""), body), name = nameOf(dr);
      var add = function (b, n) { b.ecxAt = dr.id + "/" + n; if (was === b.ecxAt) back = b; return b; };
      var pick = add(X.mk("button", "ec-dl-n" + (off(dr) ? " ecv-dim" : ""), row), "n");
      pick.type = "button";
      svg(pick, H.icon(dr.type));
      X.mk("span", "ecv-row-n", pick).textContent = name;
      X.attr(pick, "aria-label", H.fill(Wd.drawPick, { name: name }));
      X.attr(pick, "aria-pressed", dr.id === S.sel ? "true" : "false");
      X.on(pick, "click", function () { goTo(dr); });
      add(mini(row, dr.hidden ? ICO.eyeOff : ICO.eye, (dr.hidden ? Wd.drawShowOne : Wd.drawHideOne) + ": " + name, function () { if (dr.hidden) delete dr.hidden; else { dr.hidden = true; if (st().sel === dr.id) X.select(null); } X.changed(); }), "h");
      add(mini(row, dr.locked ? ICO.lock : ICO.unlock, (dr.locked ? Wd.drawUnlock : Wd.drawLock) + ": " + name, function () { if (dr.locked) delete dr.locked; else dr.locked = true; barKey = ""; X.changed(); }), "l");
      var del = add(mini(row, ICO.del, Wd.drawDel + ": " + name, function () { X.remove(dr.id); }), "d");
      if (lockAll()) del.disabled = true;
    })(all[k]);
    if (was) { back = back && !back.disabled ? back : body.querySelector("button") || panel.x; if (back.focus) back.focus(); }
  }
  // Selects a drawing of the list, shown again if it was hidden, and moves the view to it when none of it is in sight.
  function goTo(dr) {
    if (dr.hidden) { delete dr.hidden; X.changed(); }
    show();
    bring(dr);
    X.select(dr.id);
  }
  function bring(dr) {
    var S = st(), a = Infinity, b = -Infinity, k, w = S.view.to - S.view.from;
    if (dr.type !== "hline") for (k = 0; k < dr.points.length; k++) { var i = X.iAt(dr.points[k].t); if (i === i) { a = Math.min(a, i); b = Math.max(b, i); } }
    if (a <= b && (b < S.view.from || a > S.view.to)) X.setView((a + b) / 2 - w / 2, (a + b) / 2 + w / 2);
  }

  // ---- the bar over a selected drawing ----
  var SVGNS = "http://www.w3.org/2000/svg";
  var ICO = {
    star: "M8 2.2l1.8 3.7 4 .6-2.9 2.8.7 4L8 11.4l-3.6 1.9.7-4L2.2 6.5l4-.6z", x: "M4 4l8 8M12 4l-8 8", more: "M3.5 8h.01M8 8h.01M12.5 8h.01",
    eye: "M1.8 8S4 3.8 8 3.8 14.2 8 14.2 8 12 12.2 8 12.2 1.8 8 1.8 8zM6.2 8a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0",
    eyeOff: "M1.8 8S4 3.8 8 3.8 14.2 8 14.2 8 12 12.2 8 12.2 1.8 8 1.8 8zM3 13.5l10-11",
    lock: "M4.5 7.5h7v6h-7zM6 7.5V5.5a2 2 0 0 1 4 0v2",
    unlock: "M4.5 7.5h7v6h-7zM6 7.5V5.5a2 2 0 0 1 3.9-.6",
    dup: "M5.5 5.5h7v7h-7zM3.5 10.5v-7h7",
    del: "M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 9h5.6l.7-9M7 7v4.5M9 7v4.5"
  };
  function svg(parent, d, extra) {
    var doc = X.doc;
    if (!doc || !doc.createElementNS) return null;
    var s = doc.createElementNS(SVGNS, "svg"), p = doc.createElementNS(SVGNS, "path");
    s.setAttribute("viewBox", "0 0 16 16"); s.setAttribute("width", "16"); s.setAttribute("height", "16");
    s.setAttribute("aria-hidden", "true"); s.setAttribute("focusable", "false"); s.setAttribute("class", "ec-ico");
    p.setAttribute("d", d); p.setAttribute("fill", "none"); p.setAttribute("stroke", "currentColor");
    p.setAttribute("stroke-width", extra && extra.w ? String(extra.w) : "1.5");
    p.setAttribute("stroke-linecap", "round"); p.setAttribute("stroke-linejoin", "round");
    if (extra && extra.dash) p.setAttribute("stroke-dasharray", extra.dash);
    s.appendChild(p);
    parent.appendChild(s);
    return s;
  }
  function bbtn(parent, label, fn, cls) {
    var b = X.mk("button", "ec-dbar-b" + (cls ? " " + cls : ""), parent);
    b.type = "button";
    X.attr(b, "aria-label", label);
    b.title = label;
    X.on(b, "click", function (e) { if (e && e.stopPropagation) e.stopPropagation(); fn(); });
    return b;
  }
  function selDr() { var S = st(); return S.sel ? X.find(S.sel) : null; }
  function edit(fn) { var dr = selDr(); if (!dr) return; fn(dr); dr._bx = null; X.changed(); barKey = ""; }
  function buildBar() {
    var Wd = W();
    if (bar && barW === Wd) return;
    if (bar && bar.parentNode) bar.parentNode.removeChild(bar);
    barW = Wd;
    bar = X.mk("div", "ec-dbar", X.stage);
    bar.hidden = true;
    X.attr(bar, "role", "toolbar");
    X.attr(bar, "aria-label", Wd.drawBar);
    // The chart under the bar is not pressed through it.
    var stop = function (e) { if (e && e.stopPropagation) e.stopPropagation(); };
    X.on(bar, "pointerdown", stop); X.on(bar, "pointerup", stop); X.on(bar, "dblclick", stop); X.on(bar, "wheel", stop);
    X.on(bar, "keydown", function (e) {
      if (e && e.stopPropagation) e.stopPropagation();
      if ((e.ctrlKey || e.metaKey) && key(e)) { e.preventDefault(); return; } // R8-faults: copy, paste and duplicate from its buttons too
      if (e.key === "Escape") { if (palBox && !palBox.hidden) { palBox.hidden = true; X.attr(bar._col, "aria-expanded", "false"); bar._col.focus(); } else if (moreBox && !moreBox.hidden) { moreBtn(true); bar._more.focus(); } else if (X.stage.focus) X.stage.focus(); }
    });
    var row = X.mk("div", "ec-dbar-row", bar);
    bar._col = bbtn(row, Wd.drawColor, function () {
      palBox.hidden = !palBox.hidden;
      moreBtn(true);
      X.attr(bar._col, "aria-expanded", palBox.hidden ? "false" : "true");
    });
    X.attr(bar._col, "aria-haspopup", "true");
    X.attr(bar._col, "aria-expanded", "false");
    bar._sw = X.mk("span", "ec-dbar-sw", bar._col);
    // Width: 1, 2, 3, 4 and round again (a drawing with none, 1.5, goes to 2).
    bar._w = bbtn(row, "", function () { edit(function (dr) { var w = dr.width || 1; dr.width = w >= 4 ? 1 : w + 1; }); });
    bar._d = bbtn(row, Wd.drawDash, function () { edit(function (dr) { if (!dr.dash) dr.dash = "dash"; else if (dr.dash === "dash") dr.dash = "dot"; else delete dr.dash; }); });
    X.mk("span", "ec-dbar-sep", row);
    bar._lock = bbtn(row, Wd.drawLock, function () { edit(function (dr) { if (dr.locked) delete dr.locked; else dr.locked = true; }); });
    bar._dup = bbtn(row, Wd.drawDup, function () { dup(); });
    svg(bar._dup, ICO.dup);
    if (X.barMore) X.barMore(row, bbtn, svg); // R6-alerts: an add-on's button (an alert on this line)
    bar._del = bbtn(row, Wd.drawDel, function () { var dr = selDr(); if (dr && lockAll()) { X.hint(W().drawAllLocked); return; } if (dr) { X.remove(dr.id); if (X.stage.focus) X.stage.focus(); } }, "ec-dbar-del");
    svg(bar._del, ICO.del);
    bar._more = bbtn(row, Wd.drawMore, function () { palBox.hidden = true; X.attr(bar._col, "aria-expanded", "false"); moreBtn(!moreBox.hidden); });
    svg(bar._more, ICO.more, { w: 2.2 });
    X.attr(bar._more, "aria-haspopup", "true");
    X.attr(bar._more, "aria-expanded", "false");
    palBox = X.mk("div", "ec-dbar-pal", bar);
    palBox.hidden = true;
    X.attr(palBox, "role", "group");
    X.attr(palBox, "aria-label", Wd.drawColor);
    for (var k = 0; k < ECX_COLORS.length; k++) (function (cv, name) {
      var b = bbtn(palBox, Wd[name], function () {
        edit(function (dr) { if (cv) dr.color = cv; else delete dr.color; });
        palBox.hidden = true;
        X.attr(bar._col, "aria-expanded", "false");
      }, "ec-dbar-c");
      var sw = X.mk("span", "ec-dbar-sw", b);
      if (cv) sw.style.backgroundColor = cv; else sw.className += " ec-dbar-sw-t";
      b._cv = cv;
    })(ECX_COLORS[k][0], ECX_COLORS[k][1]);
    // Less used: hide it, its style for the next ones, its tool a favourite, the intervals it is shown on.
    moreBox = X.mk("div", "ec-dbar-more", bar);
    moreBox.hidden = true;
    X.attr(moreBox, "role", "group");
    X.attr(moreBox, "aria-label", Wd.drawMore);
    var word = function (parent, text, fn) { var b = bbtn(parent, text, fn, "ec-dbar-w"); b.textContent = text; b.title = ""; return b; };
    word(moreBox, Wd.drawHideOne, function () { var dr = selDr(); if (!dr) return; dr.hidden = true; moreBtn(true); X.select(null); X.changed(); X.hint(W().drawHidden, 4000); if (X.stage.focus) X.stage.focus(); });
    word(moreBox, Wd.drawStyle, function () { var dr = selDr(); if (!dr) return; keep(function (h) { h.st[dr.type] = { color: dr.color, width: dr.width, dash: dr.dash }; }); X.hint(W().drawStyled); X.announce(W().drawStyled); });
    moreBox._fav = word(moreBox, Wd.drawFavOne, function () { var dr = selDr(); if (!dr) return; fav(dr.type); barKey = ""; fillBar(dr); });
    X.mk("span", "ec-dbar-h", moreBox).textContent = Wd.drawOn;
    moreBox._sp = [];
    var spans = X.mk("div", "ec-dbar-sp", moreBox);
    X.attr(spans, "role", "group"); X.attr(spans, "aria-label", Wd.drawOn);
    for (k = 0; k < ECX_SPANS.length; k++) (function (id, name) {
      moreBox._sp.push(word(spans, Wd[name], function () {
        edit(function (dr) {
          var on = [], j;
          for (j = 0; j < ECX_SPANS.length; j++) if ((!dr.show || dr.show.indexOf(ECX_SPANS[j][0]) >= 0) !== (ECX_SPANS[j][0] === id)) on.push(ECX_SPANS[j][0]);
          // The kind of bars the chart has now stays on: the drawing would vanish under the reader's hand.
          if (on.indexOf(ecxSpan(st().D.step)) < 0) on.push(ecxSpan(st().D.step));
          on = ecxShow(on);
          if (on) dr.show = on; else delete dr.show;
        });
      }));
    })(ECX_SPANS[k][0], ECX_SPANS[k][2]);
    barKey = "";
  }
  function moreBtn(shut) { if (!moreBox) return; moreBox.hidden = shut; X.attr(bar._more, "aria-expanded", shut ? "false" : "true"); X.over(); }
  // Fills the bar's buttons from the drawing (only when its style changed) and puts the bar over it.
  function fillBar(dr) {
    var Wd = W(), key = (dr.id || "") + "|" + (dr.color || "") + "|" + (dr.width || "") + "|" + (dr.dash || "") + "|" + (dr.locked ? 1 : 0) + "|" + (dr.show || "") + "|" + ecxSpan(st().D.step);
    if (key === barKey) return;
    barKey = key;
    bar._sw.style.backgroundColor = dr.color || st().pal.accent; // a colour and nothing else: "background" would take a picture's address
    while (bar._w.firstChild) bar._w.removeChild(bar._w.firstChild);
    var w = dr.width || 1.5, lab = H.fill(Wd.drawWidth, { n: numText(w, w % 1 ? 1 : 0) });
    X.attr(bar._w, "aria-label", lab); bar._w.title = lab;
    svg(bar._w, "M2.5 8h11", { w: Math.max(1, w) });
    X.mk("span", "ec-dbar-n", bar._w).textContent = numText(w, w % 1 ? 1 : 0); // R6-faults: told apart from the dashes beside it
    while (bar._d.firstChild) bar._d.removeChild(bar._d.firstChild);
    svg(bar._d, "M2 8h12", { dash: dr.dash === "dash" ? "3.5 2.5" : dr.dash === "dot" ? "0.1 3" : "" });
    while (bar._lock.firstChild) bar._lock.removeChild(bar._lock.firstChild);
    svg(bar._lock, dr.locked ? ICO.lock : ICO.unlock);
    X.attr(bar._lock, "aria-pressed", dr.locked ? "true" : "false");
    X.attr(moreBox._fav, "aria-pressed", habits().fav.indexOf(dr.type) >= 0 ? "true" : "false");
    for (var j = 0; j < ECX_SPANS.length; j++) X.attr(moreBox._sp[j], "aria-pressed", !dr.show || dr.show.indexOf(ECX_SPANS[j][0]) >= 0 ? "true" : "false");
    var cs = palBox.childNodes;
    for (var k = 0; k < cs.length; k++) X.attr(cs[k], "aria-pressed", (cs[k]._cv || "") === (dr.color || "") ? "true" : "false");
  }
  function placeBar() {
    var S = st(), dr = selDr(), p = X.pane();
    listNow();
    var out = !dr || !p || !S.pal || S.tool || S.draft || S.note || hidden() || (S.drag && S.drag.moved);
    if (out) {
      if (bar && !bar.hidden) { bar.hidden = true; if (palBox) palBox.hidden = true; moreBtn(true); }
      return;
    }
    var sh = X.shape(dr);
    // R8-faults: nor over a drawing that is out of view (unless the keyboard is in it).
    if (!sh.ok || (!seen(sh) && !(bar && bar.contains(X.doc.activeElement)))) { if (bar) bar.hidden = true; return; }
    buildBar();
    fillBar(dr);
    // Over the drawing's handles (or its box), in the plot; below them when there is no room above.
    var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, k, add = function (q) { if (!okp(q)) return; x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); };
    for (k = 0; k < sh.handles.length; k++) add(sh.handles[k]);
    if (sh.box) { add({ x: sh.box.x0, y: sh.box.y0 }); add({ x: sh.box.x1, y: sh.box.y1 }); }
    if (x0 > x1) for (k = 0; k < sh.segs.length; k++) { add(sh.segs[k][0]); add(sh.segs[k][1]); }
    if (x0 > x1) { bar.hidden = true; return; }
    if (bar.hidden) bar.hidden = false; // R6-faults: before its width is read, or its end stood outside a phone's chart
    var pw = S.L.plotW, bw = bar.offsetWidth || 196, bh = X.finger && X.finger() ? 46 : 36, gap = bh > 36 ? 34 : 14, top = p.top, bot = p.top + p.h; // R6-faults: for a finger, clear of the ends it takes hold of
    if (dr.type === "long" || dr.type === "short") gap += 20; // R6-faults: clear of the words at the target and the stop
    y0 = Math.max(y0, top); y1 = Math.min(y1, bot);
    var cx = ecxClampN((Math.max(x0, 0) + Math.min(x1, pw)) / 2, 0, pw), y = y0 - bh - gap;
    if (y < top + 2) y = y1 + gap;
    if (y > bot - bh - 2) y = top + 4;
    bar.style.left = Math.round(ecxClampN(cx - bw / 2, 4, Math.max(4, pw - bw - 4))) + "px";
    bar.style.top = Math.round(y) + "px";
  }

  return {
    has: has, shape: shape, paint: paint, style: style, init: init, drag: drag, move: move, after: after,
    draftMove: draftMove, draftUp: draftUp, hintFor: hintFor, isText: isText, textPt: textPt, full: full,
    off: off, why: why, stay: stay, goesOn: goesOn, list: openList, hidden: hidden, show: show, key: key, menu: menu, bar: placeBar, copyOut: copyOut,
    // Exposed for the tests: copy and paste as the keys do them.
    copySel: copySel, pasteClip: function () { return !!ECX_CLIP && paste(ECX_CLIP.dr, ECX_CLIP); }
  };
}

// The pictures of the tools here, 16 by 16 as the engine's own ("o3 13": a small ring at 3, 13).
var ECX_ICO = {
  infoline: "o3 11M4 10l5-5o10 4M9.5 10h5M9.5 13h5",
  cross: "M8 2v12M2 8h12",
  regch: "M2 7.5L13 2M2 14l11-5.5M2 10.7l2.2-1.1M6.4 8.6l2.2-1.1M10.8 6.4L13 5.3",
  pitchfork: "M2 8h12M5 3.5v9M5 3.5h9M5 12.5h9",
  schiff: "M2 5.5L5 8h9M5 3.5v9M5 3.5h9M5 12.5h9",
  mschiff: "M2 2.5L5 8h9M5 3.5v9M5 3.5h9M5 12.5h9",
  fibtime: "M2.5 3v10M4.8 3v10M8.3 3v10M13.5 3v10",
  fibfan: "M2.5 13.5l11-11M2.5 13.5L14 8M2.5 13.5L8 2M2.5 13.5H14",
  fibarc: "M2.5 13.5H14M6 13.5A3.5 3.5 0 0 0 2.5 10M9.5 13.5a7 7 0 0 0-7-7M13.2 13.5A10.7 10.7 0 0 0 2.5 2.8",
  "long": "M2.5 2.5h11v11h-11zM2.5 10.5h11M8 8.3V5M6.3 6.5L8 4.8l1.7 1.7",
  "short": "M2.5 2.5h11v11h-11zM2.5 5.5h11M8 7.7V11M6.3 9.5L8 11.2l1.7-1.7",
  daterange: "M2 3v10M14 3v10M5 8h6M6.3 6.2L4.5 8l1.8 1.8M9.7 6.2L11.5 8 9.7 9.8",
  dprange: "M2.5 2.5h11v11h-11zM5.3 10.7l5-5M7 5.3h3.7V9",
  callout: "M2 3h12v7.5H8l-3 3v-3H2z",
  arrowup: "M8 13.5v-11M4 6.5l4-4 4 4",
  arrowdn: "M8 2.5v11M4 9.5l4 4 4-4",
  brush: "M2 13.5c2.8 0 4.2-.8 4.2-2.6M6.2 10.4L12.4 3l1.4 1.2-6.4 7.2z",
  xabcd: "M1.5 13L4 3l3.5 6.5L11 5l3.5 8.5",
  abcd: "M2 13L6 3.5l4 6L14 2.5",
  hns: "M1 13l2.5-5 2 3L8 3l2.5 8 2-3 2.5 5",
  elliott: "M1.5 13.5l3-6 1.5 3 3.5-7 1.5 3.5 3-5",
  elliottabc: "M2 3l4 7.5 3-4.5 5 7.5",
  fibchan: "M2 7l9-5M2 10l11-6M3 12.5l11-6M6 14l8-4.5",
  fibcirc: "M6 8a2 2 0 1 0 4 0a2 2 0 1 0-4 0M3.8 8a4.2 4.2 0 1 0 8.4 0a4.2 4.2 0 1 0-8.4 0M1.5 8a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0-13 0",
  fibttime: "M1.5 12L4 5l2.5 5M8 2.5v11M10.5 2.5v11M14 2.5v11",
  gannfan: "M2 14L5 2M2 14l6-12M2 14L14 2M2 14l12-6M2 14l12-3",
  gannbox: "M2 2.5h12v11H2zM5 2.5v11M8 2.5v11M2 6h12M2 9.5h12",
  tri: "M8 2.5l6 11H2z",
  circle: "M2 8a6 6 0 1 0 12 0a6 6 0 1 0-12 0",
  ellipse: "M1.5 8a6.5 4 0 1 0 13 0a6.5 4 0 1 0-13 0",
  polyline: "M2 11l3.5-6 4 5L14 4",
  path: "M2 13l3-6 4 3.5L13.5 3M9.8 3.3l3.7-.3.5 3.7",
  curve: "M2 13C3 4 9 2.5 14 3",
  marker: "M2 14h7M5.5 11.5L4 10l7-7.5 2.5 2.5-7 7.5zM4 10l-1 3 3-1",
  plabel: "M1.8 8l4-4h8.4v8H5.8zM7.5 8h4",
  dvwap: "o3.5 11M5 10.5c3-1 4-5 9-5.5M3.5 8V2.5",
  dprofile: "M2.5 2v12M2.5 3.5h4M2.5 6.5h9M2.5 9.5h11M2.5 12.5h6"
};

ecDrawPlugin(ECX_PLUGIN);

export { ecxVwMake, ecxVwAt, ecxRatio, ecxSpan, ecxShow, ecxHabits, ECX_SPANS, ecxRegression, ecxPosition, ecxPositionHit, ecxFork, ecxFibTimes, ECX_TOOLS, ECX_WORDS, ECX_COLORS };
