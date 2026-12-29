// The drawings of a price chart in its 3D view (29 December 2026): shown in the picture "Price" of src/chart-view3d.js, and made and
// edited there with the engine's own tools. In the same file as the 3D view when it is built (public/chartview3d.js; in the library
// exchanges-chart.3d), so a chart that stays 2D fetches nothing of it. Plain ES5, no outside code; every name on the file's own level starts ed3.
// What a reader sees, the list of the 50 tools and the rules are in docs/areas/charts/drawings-3d.md.
//
// How it works. A drawing is kept in time and price, and nothing here changes how. No tool is written twice: the engine draws and
// moves drawings on "the glass", a flat chart as large as the 3D chart's box and with the box's prices from edge to edge, which is put in the
// place of the flat chart while one of its functions runs (inGlass() in src/chart-engine.js). Then
//   showing   the engine paints each drawing on a canvas that only writes down what it is asked for (ed3Pen); those lines, areas and
//             words are carried from the glass into the box (ed3Map) and given their depth there (ed3Solid)
//   using     the ray under the pointer meets the upright plane through the middle of the candles; that point on the glass goes to the
//             engine's own drawDown(), drawMove(), drawUp(), with the magnet, the handles, undo and the rules for locked drawings
//
// What gets depth. Every line of a drawing is a sheet through the whole depth of the candles' row: a level is a shelf, a date a pane
// across, a sloping line a slanted sheet. Areas lie on the back of the row, so that the candles stay in front of them; those of a box (ED3_BOX) lie faintly
// on its front too. Lettering keeps its size and stands upright to the reader. Freehand strokes, rings and notes
// (ED3_FLAT, ED3_PIN) are flat, in the middle of the row, and painted over the candles: inside them nobody would see them.
//
// What lies in front. The candles are solid and stand apart along x, so a sheet is cut into runs that lie over the candles, under them or
// beside one (ed3Runs), and each run is painted before or after its candles by the side the camera is on (ed3Turn). A piece inside a candle
// is left out. The front edge of a sheet lies in the plane of the candles' fronts and is painted last, the back edge first.
// The part inside a ribbon (a market of closing prices alone) is left out in the same way.

// Drawings with a point or a price of their own keep their px size: a note, a price label, an arrow mark.
var ED3_PIN = { text: 1, callout: 1, plabel: 1, arrowup: 1, arrowdn: 1 };
var ED3_FLAT = { brush: 1, marker: 1, fibcirc: 1, fibarc: 1 };
var ED3_BOX = { rect: 1, measure: 1, daterange: 1, dprange: 1, long: 1, short: 1, gannbox: 1 };
var ED3_WALLS = { measure: 1, daterange: 1, dprange: 1, long: 1, short: 1 }; // boxes whose sides the flat chart does not draw
var ED3_ARROWS = { measure: 1, daterange: 1, dprange: 1 };                   // their lines are arrows across the front
var ED3_LEVELS = { fib: 1, fibext: 1 };                                      // the levels' words stand at the right end
var ED3_UNIT = 32;   // the glass's pixels in one of the page: the engine rounds to whole ones, which must not move a line
var ED3_EDGE = 0.2;  // seen flatter than this (the cosine) the upright plane is too near edge on for a point to be placed in it
var ED3_ROOM = 14;   // px beside the box where a press still counts as in it

function ed3Ok(x) { return typeof x === "number" && x - x === 0; }
function ed3In(x, a, b) { return x < a ? a : x > b ? b : x; }

// ======================================================================================================================
// 1. The glass and the box
// ======================================================================================================================
// M: { knots: [[bar, x], ...] from the box's left side to its right, X its width, W and H the glass in px, lo and hi the lowest and highest
// price, f and g the flat chart's scale and its inverse, y0 and ky (height = (price - y0) * ky), bent: true for a log scale }.

// Where the bars stand: G[k] = [first bar, last bar] of candle k, each cw wide from x0 on. A bar has its own place inside its candle.
// Between two candles whose bars do not follow on each other (bars without a price are in no candle) the border is halfway.
function ed3Knots(G, x0, cw) {
  var out = [[G[0][0] - 0.5, x0]], k;
  for (k = 1; k < G.length; k++) out.push([(G[k - 1][1] + G[k][0]) / 2, x0 + k * cw]);
  out.push([G[G.length - 1][1] + 0.5, x0 + G.length * cw]);
  return out;
}
// The other of the two figures of a knot (from: 0 a bar, 1 an x), past the ends as the first and the last candle go on.
function ed3Along(K, v, from) {
  var a = 0, b = K.length - 1, m, to = 1 - from;
  while (b - a > 1) { m = (a + b) >> 1; if (K[m][from] <= v) a = m; else b = m; }
  return K[a][to] + (v - K[a][from]) * (K[a + 1][to] - K[a][to]) / (K[a + 1][from] - K[a][from]);
}
// The glass for a chart: its size, and the bars and prices at its edges.
function ed3Map(p) {
  var K = p.knots, M = { knots: K, X: p.X, W: p.X * p.s, H: (p.hi - p.lo) * p.ky * p.s, f: p.f, g: p.g, y0: p.y0, ky: p.ky, bent: !!p.bent, lo: p.lo, hi: p.hi };
  M.from = K[0][0]; M.to = K[K.length - 1][0]; M.sp = M.W / (M.to - M.from);
  M.uLo = p.f(p.lo); M.uHi = p.f(p.hi);
  return M;
}
function ed3Price(M, y) { return M.g(M.uHi - y / M.H * (M.uHi - M.uLo)); }
// A point of the glass in the box, [x, height], and back.
function ed3To(M, x, y) { return [ed3Along(M.knots, M.from + x / M.sp, 0), (ed3Price(M, y) - M.y0) * M.ky]; }
function ed3Back(M, wx, wy) {
  var u = M.f(ed3In(wy / M.ky + M.y0, M.lo, M.hi));
  return { x: (ed3Along(M.knots, wx, 1) - M.from) * M.sp, y: (M.uHi - u) / (M.uHi - M.uLo) * M.H };
}
// A line on the glass (a list of points) in the box. Between two bars, and on a scale that is not even, it goes the way it goes on the flat
// chart, and so touches the same candles: a straight line of a log chart is bent here.
function ed3Path(M, pts) {
  var out = [], k, j, a, b, n, last = null, put = function (x, y) { var q = ed3To(M, x, y); if (ed3Ok(q[0]) && ed3Ok(q[1]) && !(last && last[0] === q[0] && last[1] === q[1])) out.push(last = q); };
  for (k = 0; k < pts.length; k++) {
    a = pts[k - 1]; b = pts[k];
    if (a) {
      var cuts = [], x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), odd = M.odd || (M.odd = ed3Odd(M));
      // The candles' borders where one candle holds another number of bars than its neighbour.
      for (j = 0; j < odd.length; j++) if (odd[j] > x0 + 1e-6 && odd[j] < x1 - 1e-6) cuts.push((odd[j] - a[0]) / (b[0] - a[0]));
      if (M.bent && Math.abs(b[1] - a[1]) > 1) { n = Math.min(24, 2 + Math.ceil(Math.abs(b[1] - a[1]) / 14)); for (j = 1; j < n; j++) cuts.push(j / n); }
      cuts.sort(function (p, q) { return p - q; });
      for (j = 0; j < cuts.length; j++) put(a[0] + (b[0] - a[0]) * cuts[j], a[1] + (b[1] - a[1]) * cuts[j]);
    }
    put(b[0], b[1]);
  }
  return out;
}
function ed3Odd(M) {
  var K = M.knots, out = [], k;
  for (k = 1; k < K.length - 1; k++) if (Math.abs((K[k][0] - K[k - 1][0]) - (K[k + 1][0] - K[k][0])) > 1e-9) out.push((K[k][0] - M.from) * M.sp);
  return out;
}

// A line cut to the glass: the pieces of it inside.
function ed3Cut(pts, W, H) {
  var out = [], run = null, k, e, i;
  for (k = 1; k < pts.length; k++) {
    var a = pts[k - 1], b = pts[k], dx = b[0] - a[0], dy = b[1] - a[1], t0 = 0, t1 = 1;
    e = [[-dx, a[0]], [dx, W - a[0]], [-dy, a[1]], [dy, H - a[1]]];
    if (!ed3Ok(dx) || !ed3Ok(dy)) { run = null; continue; }
    for (i = 0; i < 4 && t0 <= t1; i++) {
      if (!e[i][0]) { if (e[i][1] < 0) t1 = -1; continue; }
      var r = e[i][1] / e[i][0];
      if (e[i][0] < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
    }
    if (t0 > t1) { run = null; continue; }
    if (!run || t0 > 0) out.push(run = [[a[0] + dx * t0, a[1] + dy * t0]]);
    run.push([a[0] + dx * t1, a[1] + dy * t1]);
    if (t1 < 1) run = null;
  }
  return out;
}
// An area cut to the glass; an empty list where nothing of it is inside.
function ed3CutArea(p, W, H) {
  var side, k, out;
  for (side = 0; side < 4 && p.length; side++) {
    var at = side & 1, lim = side < 2 ? 0 : at ? H : W, sg = side < 2 ? 1 : -1;
    out = [];
    for (k = 0; k < p.length; k++) {
      var a = p[k], b = p[(k + 1) % p.length], da = (a[at] - lim) * sg, db = (b[at] - lim) * sg;
      if (da >= 0) out.push(a);
      if ((da > 0 && db < 0) || (da < 0 && db > 0)) { var t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    p = out;
  }
  return p.length > 2 ? p : [];
}

// ======================================================================================================================
// 2. The canvas that writes down
// ======================================================================================================================
// ed3Pen(measure): a stand-in for a canvas context. out: [{ k: "line", subs, col, a, w, dash } | { k: "area", pts, col, a, rect } |
// { k: "word", text, x, y, font, align, base, col, halo }], in the page's pixels, in the order they were painted.
// unit: the glass's pixels in one of the page (ED3_UNIT). With it given, small rings that make up one path (an indicator's dots) are one
// { k: "dots", list: [[x, y, r], ...], col }.
function ed3Pen(measure, unit) {
  var U = unit || ED3_UNIT, out = [], subs = [], on = null, dash = [], saved = [], ring = null, dots = [];
  function num(a, b) { return [a / U, b / U]; }
  function line(list, r) { out.push({ k: "line", subs: list, col: P.strokeStyle, a: P.globalAlpha, w: P.lineWidth / U, dash: dash, ring: r }); }
  var P = {
    out: out, fillStyle: "#000", strokeStyle: "#000", lineWidth: 1, globalAlpha: 1, font: "", textAlign: "left", textBaseline: "alphabetic", lineCap: "butt", lineJoin: "miter",
    save: function () { saved.push([P.fillStyle, P.strokeStyle, P.lineWidth, P.globalAlpha, P.font, P.textAlign, P.textBaseline, dash]); },
    restore: function () { var s = saved.pop(); if (s) { P.fillStyle = s[0]; P.strokeStyle = s[1]; P.lineWidth = s[2]; P.globalAlpha = s[3]; P.font = s[4]; P.textAlign = s[5]; P.textBaseline = s[6]; dash = s[7]; } },
    beginPath: function () { subs = []; on = null; ring = null; dots = []; },
    moveTo: function (x, y) { subs.push(on = [num(x, y)]); },
    lineTo: function (x, y) { if (on) on.push(num(x, y)); else P.moveTo(x, y); },
    closePath: function () { if (on && on.length > 1) on.push([on[0][0], on[0][1]]); },
    arc: function (x, y, r, a, b) {
      if (unit && on && on.length === 1 && Math.abs(b - a) > 6.28) { subs.pop(); on = null; dots.push([x / U, y / U, r / U]); return; }
      var n = Math.max(6, Math.min(64, Math.ceil(Math.abs(b - a) * Math.sqrt(Math.max(1, r / U)) * 1.6))), k, was = !!on;
      for (k = 0; k <= n; k++) P.lineTo(x + r * Math.cos(a + (b - a) * k / n), y + r * Math.sin(a + (b - a) * k / n));
      if (!was && Math.abs(b - a) > 6.28) ring = { x: x / U, y: y / U, r: r / U };
    },
    rect: function (x, y, w, h) { subs.push(on = [num(x, y), num(x + w, y), num(x + w, y + h), num(x, y + h), num(x, y)]); on = null; },
    clip: function () {}, setLineDash: function (d) { dash = d.map(function (v) { return v / U; }); },
    stroke: function () { if (subs.length) line(subs.slice(), ring); },
    fill: function () { if (dots.length) out.push({ k: "dots", list: dots, col: P.fillStyle, a: P.globalAlpha }); for (var k = 0; k < subs.length; k++) if (subs[k].length > 2) out.push({ k: "area", pts: subs[k].slice(), col: P.fillStyle, a: P.globalAlpha, ring: ring }); },
    fillRect: function (x, y, w, h) { out.push({ k: "area", pts: [num(x, y), num(x + w, y), num(x + w, y + h), num(x, y + h)], col: P.fillStyle, a: P.globalAlpha, rect: true }); },
    strokeRect: function (x, y, w, h) { line([[num(x, y), num(x + w, y), num(x + w, y + h), num(x, y + h), num(x, y)]], null); },
    fillText: function (t, x, y) { word(t, x, y, false); }, strokeText: function (t, x, y) { word(t, x, y, true); },
    measureText: function (t) { return { width: measure(t, ed3Font(P.font, U)) * U }; }
  };
  function word(t, x, y, halo) {
    var w = out[out.length - 1];
    if (!halo && w && w.k === "word" && w.text === t && w.x === x / U && w.y === y / U) { w.col = P.fillStyle; return; }
    out.push({ k: "word", text: t, x: x / U, y: y / U, font: ed3Font(P.font, U), align: P.textAlign, base: P.textBaseline, col: P.fillStyle, halo: halo });
  }
  return P;
}
var ed3Fonts = {};
function ed3Font(f, U) { var k = U + f; return ed3Fonts[k] || (ed3Fonts[k] = String(f).replace(/([\d.]+)px/, function (m, n) { return Math.round(n / U * 10) / 10 + "px"; })); }
function ed3Near(a, b) { return Math.abs(a - b) < 0.02; }
function ed3Bounds(pts) {
  var b = [Infinity, Infinity, -Infinity, -Infinity], k;
  for (k = 0; k < pts.length; k++) { b[0] = Math.min(b[0], pts[k][0]); b[1] = Math.min(b[1], pts[k][1]); b[2] = Math.max(b[2], pts[k][0]); b[3] = Math.max(b[3], pts[k][1]); }
  return b;
}
// What was written down, sorted: { lines, areas, words, dots, heads }. A word that was not written over a halo stands in a box, the area
// painted just before it; a small ring is a dot, a triangle with two sides of 11 px an arrowhead (dHead() in the engine): these keep their size.
function ed3Sort(ops) {
  var R = { lines: [], areas: [], words: [], dots: [], heads: [] }, k, box = null, rim = null, o;
  for (k = 0; k < ops.length; k++) {
    o = ops[k];
    if (o.k === "word") {
      var b = !o.halo && box ? ed3Bounds(box.pts) : null;
      if (b && o.x >= b[0] - 1 && o.x <= b[2] + 1 && o.y >= b[1] - 1 && o.y <= b[3] + 1 && b[3] - b[1] < 60) {
        R.areas.splice(R.areas.indexOf(box), 1);
        if (rim) R.lines.splice(R.lines.indexOf(rim), 1);
        o.box = { x: b[0] - o.x, y: b[1] - o.y, w: b[2] - b[0], h: b[3] - b[1], col: box.col, rim: rim ? rim.col : "", rw: rim ? rim.w : 0, r: box.rect ? 0 : 4 };
      }
      box = rim = null;
      R.words.push(o);
    } else if (o.k === "line") {
      if (o.ring && o.ring.r <= 5) { if (R.dots.length) R.dots[R.dots.length - 1].rim = o.col; continue; }
      R.lines.push(o); rim = box ? o : null;
    } else if (o.ring && o.ring.r <= 5) { R.dots.push({ x: o.ring.x, y: o.ring.y, r: o.ring.r, col: o.col }); box = null; } else {
      var t = o.pts;
      if (t.length === 4 && ed3Near(ed3Far(t[0], t[1]), 11) && ed3Near(ed3Far(t[0], t[2]), 11)) R.heads.push({ x: t[0][0], y: t[0][1], fx: (t[1][0] + t[2][0]) / 2, fy: (t[1][1] + t[2][1]) / 2, col: o.col });
      else { R.areas.push(o); box = o; rim = null; }
    }
  }
  return R;
}
function ed3Far(a, b) { var x = a[0] - b[0], y = a[1] - b[1]; return Math.sqrt(x * x + y * y); }

// ======================================================================================================================
// 3. Depth, and what lies in front
// ======================================================================================================================
// B: the solid bodies along x, cells of the same width: { n, x0, w, body(j) }; body(j) is null, or { a, b, lo, hi } for a candle's box from x a to
// b, or { a, b, ya, yb } for a piece of ribbon whose top runs from ya to yb (all below it is solid).
// ed3Runs(pts, B): a line in the box as runs [{ s, a, b, pts, h }], a and b the cells it goes over: s "u" over the bodies, "d" under them, "l"
// left and "r" right of its one body. What lies inside a body is in none. A run over whole cells is straight (within ED3_BEND), so that the
// plane it lies in has all its bodies on one side; a piece of a cell alone has a plane of its body instead: h is the body's top or
// bottom, a height or, for a ribbon's, [x, height, slope].
var ED3_BEND = 0.1;
function ed3Runs(pts, B) {
  var out = [], run = null, k, n;
  function put(s, j, p, q, h) {
    var l = run && run.pts[run.pts.length - 1], g = Math.atan2(q[1] - p[1], q[0] - p[0]);
    if (h !== undefined || !run || run.h !== undefined || run.s !== s || l[0] !== p[0] || l[1] !== p[1] || Math.abs(g - run.g) > ED3_BEND) { run = { s: s, a: j, b: j, pts: [p], h: h, g: g }; out.push(run); }
    // Three points in a row on one straight line are two.
    n = run.pts.length;
    var z = run.pts[n - 2], y = run.pts[n - 1];
    if (z && Math.abs((y[0] - z[0]) * (q[1] - z[1]) - (y[1] - z[1]) * (q[0] - z[0])) < 1e-10) run.pts[n - 1] = q; else run.pts.push(q);
    run.a = Math.min(run.a, j); run.b = Math.max(run.b, j);
  }
  function piece(j, p, q) {
    var o = B.body(j), cuts = [0, 1], dx = q[0] - p[0], dy = q[1] - p[1], i, t, parts = [], sl = 0;
    if (!o) { put("u", j, p, q); return; }
    var at = function (v) { return v === 0 ? p : v === 1 ? q : [p[0] + dx * v, p[1] + dy * v]; }, add = function (v) { if (v > 1e-9 && v < 1 - 1e-9) cuts.push(v); }, solid = o.lo !== undefined;
    if (dx) { add((o.a - p[0]) / dx); add((o.b - p[0]) / dx); }
    if (solid) { if (dy) { add((o.lo - p[1]) / dy); add((o.hi - p[1]) / dy); } }
    else { sl = (o.yb - o.ya) / (o.b - o.a); if (dy - sl * dx) add((o.ya + sl * (p[0] - o.a) - p[1]) / (dy - sl * dx)); }
    cuts.sort(function (x, y) { return x - y; });
    var whole = Math.min(p[0], q[0]) <= o.a + 1e-9 && Math.max(p[0], q[0]) >= o.b - 1e-9, was = "";
    for (i = 1; i < cuts.length; i++) {
      var m = at((cuts[i - 1] + cuts[i]) / 2), hi = solid ? o.hi : o.ya + sl * (m[0] - o.a), lo = solid ? o.lo : -Infinity;
      t = m[1] >= hi - 1e-9 ? "u" : m[1] <= lo + 1e-9 ? "d" : m[0] <= o.a ? "l" : m[0] >= o.b ? "r" : "";
      parts.push(t);
      if (t !== "l" && t !== "r") { if (was && was !== t || !t) whole = false; was = t; }
    }
    if (whole && was) { put(was, j, p, q); return; }
    for (i = 0; i < parts.length; i++) if (parts[i]) put(parts[i], j, at(cuts[i]), at(cuts[i + 1]), !solid ? [o.a, o.ya, sl] : parts[i] === "d" ? o.lo : o.hi);
    run = null;
  }
  for (k = 1; k < pts.length; k++) {
    var p = pts[k - 1], q = pts[k], up = q[0] >= p[0], j = ed3In(Math.floor((p[0] - B.x0) / B.w + (up ? 1e-9 : -1e-9)), 0, B.n - 1), je = ed3In(Math.floor((q[0] - B.x0) / B.w + (up ? -1e-9 : 1e-9)), 0, B.n - 1), from = p;
    if (up ? je < j : je > j) je = j;
    for (; j !== je; j += up ? 1 : -1) {
      var x = B.x0 + (up ? j + 1 : j) * B.w, mid = [x, p[1] + (q[1] - p[1]) * (x - p[0]) / (q[0] - p[0])];
      piece(j, from, mid);
      from = mid;
    }
    piece(j, from, q);
  }
  return out;
}
// The part of a run between two x.
function ed3Slice(pts, x0, x1) {
  var out = [], k;
  for (k = 0; k < pts.length; k++) {
    var a = pts[k - 1], b = pts[k], c = [], i;
    if (a && a[0] !== b[0]) { for (i = 0; i < 2; i++) { var x = (i ? x1 : x0), t = (x - a[0]) / (b[0] - a[0]); if (t > 0 && t < 1) c.push([t, [x, a[1] + (b[1] - a[1]) * t]]); } c.sort(function (p, q) { return p[0] - q[0]; }); }
    for (i = 0; i < c.length; i++) out.push(c[i][1]);
    if (b[0] >= x0 && b[0] <= x1) out.push(b);
  }
  return out;
}
// When each run is painted, for the camera at (px, py): into before[cell] and after[cell], the lists of what comes straight before and after that cell's
// body, the cells being painted from the farthest to the nearest. A run over many cells is cut at the cell nearest to the camera: on
// either side of it the cells come one after the other. A plane stands between a run and its bodies (ed3Runs): the run comes after the
// nearest of them when the camera is on the run's side of it, else before the farthest.
function ed3Turn(runs, B, px, py, before, after) {
  var c = ed3In(Math.floor((px - B.x0) / B.w), 0, B.n - 1), k, h;
  function put(list, j, r, pts) { if (pts.length > 1) (list[j] = list[j] || []).push([r, pts]); }
  for (k = 0; k < runs.length; k++) {
    var r = runs[k], last;
    if (r.s === "l" || r.s === "r") { put((r.s === "l") === (px < r.pts[0][0]) ? after : before, r.a, r, r.pts); continue; }
    if (typeof r.h === "number") last = (r.s === "u") === (py > r.h);
    else {
      var p = r.h || r.pts[0], q = r.pts[r.pts.length - 1], m = r.h ? r.h[2] : (q[1] - p[1]) / (q[0] - p[0] || 1e-9);
      last = (r.s === "u") === (py > p[1] + m * (px - p[0]));
    }
    if (r.a <= c && r.b > c) for (h = 0; h < 2; h++) {
      var x = B.x0 + (c + 1) * B.w, pts = ed3Slice(r.pts, h ? x : -Infinity, h ? Infinity : x), far = h ? r.b : r.a, near = h ? c + 1 : c;
      put(last ? after : before, last ? near : far, r, pts);
    } else put(last ? after : before, (r.b <= c) === last ? r.b : r.a, r, r.pts);
  }
}

// One drawing in the box, from what was written down of it: { sheets: [{ runs, path, col, a, w, dash }], lines (flat in the middle or, front: true,
// on the front), areas: [{ pts, col, a, front }], words, dots, heads, pins }. sh: its shape on the glass (dShape()).
function ed3Solid(type, ops, sh, M, B) {
  var S = ed3Sort(ops), out = { sheets: [], lines: [], areas: [], words: [], dots: [], heads: [], pin: null }, k, j, W = M.W, H = M.H, pin = ED3_PIN[type], box = ED3_BOX[type], last = null;
  var here = function (x, y, m) { return x >= -m && x <= W + m && y >= -m && y <= H + m; };
  if (pin) {
    // All of it hangs on its point, px by px; a callout's bubble on its own point, with the wedge between the two.
    var at = sh.P[type === "callout" ? 1 : 0], tip = sh.P[0];
    if (!at || !here(at.x, at.y, 0)) return out;
    out.pin = { at: ed3To(M, at.x, at.y), x: at.x, y: at.y, S: S, tip: type === "callout" && here(tip.x, tip.y, 0) ? ed3To(M, tip.x, tip.y) : null };
    if (type === "callout" && S.areas.length) S.areas.shift(); // the wedge
    if (type === "callout") S.dots = [];
    return out;
  }
  function sheet(list, o, w) {
    var cut = ed3Cut(list, W, H), i, path;
    for (i = 0; i < cut.length; i++) {
      path = ed3Path(M, cut[i]);
      if (path.length > 1) out.sheets.push({ runs: ed3Runs(path, B), path: path, col: o.col, a: o.a, w: w || o.w, dash: o.dash });
    }
  }
  for (k = 0; k < S.lines.length; k++) {
    var o = S.lines[k], helper = o.dash.length && (ed3Near(o.dash[0], 4) && ed3Near(o.dash[1], 4) || ed3Near(o.dash[0], 2) && ed3Near(o.dash[1], 3));
    for (j = 0; j < o.subs.length; j++) {
      if (!ED3_FLAT[type] && !helper && !ED3_ARROWS[type]) { sheet(o.subs[j], o); last = o.subs[j]; continue; }
      var cut = ed3Cut(o.subs[j], W, H), i;
      for (i = 0; i < cut.length; i++) out.lines.push({ pts: ed3Path(M, cut[i]), col: o.col, a: o.a, w: o.w, dash: o.dash, front: !!ED3_ARROWS[type] });
    }
  }
  if (ED3_WALLS[type] && sh.box) {
    var b = sh.box, side = S.lines[0] ? S.lines[0].col : "#888", rim = [[[b.x0, b.y0], [b.x0, b.y1]], [[b.x1, b.y0], [b.x1, b.y1]]];
    if (ED3_ARROWS[type]) rim.push([[b.x0, b.y0], [b.x1, b.y0]], [[b.x0, b.y1], [b.x1, b.y1]]);
    for (k = 0; k < rim.length; k++) sheet(rim[k], { col: side, a: 0.75, dash: [] }, 1);
  }
  for (k = 0; k < S.areas.length; k++) {
    var p = ed3CutArea(S.areas[k].pts, W, H);
    if (p.length) out.areas.push({ pts: ed3Path(M, p.concat([p[0]])), col: S.areas[k].col, a: S.areas[k].a, front: !!box });
  }
  for (k = 0; k < S.words.length; k++) {
    var w = S.words[k], x = w.x, y = w.y, al = w.align, bs = w.base;
    if (ED3_LEVELS[type]) {
      // At the level's right end, in line with it; the engine wrote it 2 px over the level.
      for (j = 0; j < S.lines.length; j++) { var q = S.lines[j].subs[0]; if (q.length === 2 && ed3Near(q[0][1], w.y + 2) && ed3Near(q[1][1], w.y + 2)) { x = Math.max(q[0][0], q[1][0]) + 6; y = q[0][1]; al = "left"; bs = "middle"; } }
      if (x > W) { x = W + 6; if (y >= 0 && y <= H) out.words.push({ w: w, at: ed3To(M, W, y), dx: 6, dy: 0, align: al, base: bs, front: true }); continue; }
    }
    if (here(x, y, w.box ? 40 : 4)) { var cx = ed3In(x, 0, W), cy = ed3In(y, 0, H); out.words.push({ w: w, at: ed3To(M, cx, cy), dx: x - cx, dy: y - cy, align: al, base: bs, front: true }); }
  }
  for (k = 0; k < S.dots.length; k++) if (here(S.dots[k].x, S.dots[k].y, 0)) out.dots.push({ at: ed3To(M, S.dots[k].x, S.dots[k].y), r: S.dots[k].r, col: S.dots[k].col });
  for (k = 0; k < S.heads.length; k++) if (here(S.heads[k].x, S.heads[k].y, 0)) out.heads.push({ at: ed3To(M, S.heads[k].x, S.heads[k].y), from: ed3To(M, S.heads[k].fx, S.heads[k].fy), col: S.heads[k].col });
  return out;
}

// ======================================================================================================================
// 4. The camera, there and back
// ======================================================================================================================
// As e3Project() in src/chart-3d.js; and the point of the upright plane at depth z that the screen's point (sx, sy) shows, [x, height].
function ed3Show(C, x, y, z) {
  var m = C.m, dx = x - C.tx, dy = y - C.ty, dz = z - C.tz, k = C.scale * C.dist / Math.max(0.05, C.dist - (m[6] * dx + m[7] * dy + m[8] * dz));
  return [C.cx + (m[0] * dx + m[1] * dy + m[2] * dz) * k, C.cy - (m[3] * dx + m[4] * dy + m[5] * dz) * k];
}
function ed3Meet(C, sx, sy, z) {
  var m = C.m, a = (sx - C.cx) / C.scale, b = -(sy - C.cy) / C.scale, q = [C.tx + m[0] * a + m[3] * b, C.ty + m[1] * a + m[4] * b, C.tz + m[2] * a + m[5] * b], t = (z - C.pz) / (q[2] - C.pz);
  return t > 0 && ed3Ok(t) ? [C.px + (q[0] - C.px) * t, C.py + (q[1] - C.py) * t] : null;
}
function ed3Flat(C) { return Math.abs(C.m[8]) < ED3_EDGE; }

// A canvas that only asks: what painted last at the point (x, y) is hit, a drawing when who is set (its place in the list), else -1. A line
// counts r px to either side.
function ed3Ask(x, y, r) {
  var subs = [], on = null, no = function () {};
  var c = {
    ask: true, who: -1, hit: -1, lineWidth: 1,
    beginPath: function () { subs = []; on = null; }, moveTo: function (a, b) { subs.push(on = [[a, b]]); }, lineTo: function (a, b) { if (on) on.push([a, b]); else c.moveTo(a, b); },
    closePath: function () { if (on) on.push(on[0]); }, setLineDash: no, save: no, restore: no, fillText: no, strokeText: no, arc: no, rect: no,
    fill: function () { for (var k = 0; k < subs.length; k++) if (ed3Inside(subs[k], x, y)) { c.hit = c.who; return; } },
    stroke: function () {
      if (c.who < 0) return;
      for (var k = 0; k < subs.length; k++) for (var i = 1; i < subs[k].length; i++) if (ed3Off(subs[k][i - 1], subs[k][i], x, y) <= Math.max(r, c.lineWidth / 2)) { c.hit = c.who; return; }
    }
  };
  return c;
}
function ed3Inside(p, x, y) {
  var inside = false, i, j = p.length - 1;
  for (i = 0; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) inside = !inside;
  return inside;
}
function ed3Off(a, b, x, y) {
  var dx = b[0] - a[0], dy = b[1] - a[1], q = dx * dx + dy * dy, f = q ? ed3In(((x - a[0]) * dx + (y - a[1]) * dy) / q, 0, 1) : 0;
  return ed3Far([a[0] + f * dx, a[1] + f * dy], [x, y]);
}

// ======================================================================================================================
// 5. On a chart
// ======================================================================================================================
// ed3Make(ctx, host): the layer that src/chart-3d.js paints and asks (its option layer, see there). ctx: the engine's parts for an add-on. host: { V() the 3D
// chart, price() whether its picture is the price, toPrice() makes it so, bars() { groups: [[first bar, last bar] of each candle] } }.
function ed3Make(ctx, host) {
  var G = null, M = null, B = null, key = "", list = [], kept = {}, stale = true, no = 0, tags = [], before = [], after = [];
  var at = null, ptr = null, act = null, took = -1e9, pic = false, e3 = null, off = [], widths = {}, bodyKey = null, tool = "", said = -1;
  function now() { return new Date().getTime(); }
  function V() { return host.V(); }
  function st3() { return V()._state(); }
  // The engine's drawing code. On the site it comes with the chart's second script, and the 3D view can be open before: no drawing is there then.
  function ready() { if (!G && e3 && (G = ctx.glass())) { G.set(side); again(); } return !!G; }
  function open() { return !!V() && host.price() && ready(); }

  // ---- the glass ----
  // Made again when the bars, the size, the prices at the edges or the scale are others.
  function fit() {
    var s = st3(), g = s.geo, b = host.bars(), p = ctx.panes()[0], T = g.ticks;
    if (!g.ok || !b || !p || !b.groups.length || b.groups.length !== s.G.C || !(s.L.fit > 0)) { M = null; return null; }
    var F = ctx.scaleOf(p), log = p.mode === "log", lo = T.lo, hi = T.hi, px = s.L.fit * s.cam.zoom, k = [no, px.toFixed(3), lo, hi, p.mode, s.G.C, g.X, g.mode].join("|");
    if (k === key && M && s.pal === bodyKey) return s;
    // A log scale has no price of 0: the glass then starts at half the lowest price there is.
    if (log && !(lo > 0)) { lo = Infinity; for (var i = 0; i < s.G.C; i++) { var v = s.G.K ? s.G.K.l[i] : s.G.z[i]; if (v > 0 && v < lo) lo = v; } lo = lo < Infinity ? lo / 2 : hi / 1000; }
    M = ed3Map({ knots: ed3Knots(b.groups, -g.X / 2, g.cw), X: g.X, s: px, lo: lo, hi: hi, f: F.f, g: F.g, y0: g.y0, ky: g.ky, bent: log });
    B = bodies(g, s.G);
    key = k; bodyKey = s.pal; kept = {}; stale = true;
    return s;
  }
  function bodies(g, Q) {
    if (g.mode === "candles") {
      var b = g.bars;
      return { n: Q.C, x0: -g.X / 2, w: g.cw, body: function (j) { var i = b.of[j]; return i < 0 ? null : { a: b.x0[i], b: b.x1[i], lo: b.y0[i], hi: b.y1[i] }; } };
    }
    return { n: Math.max(1, Q.C - 1), x0: g.colX[0], w: g.cw, body: function (j) {
      var a = (Q.z[j] - g.y0) * g.ky, c = (Q.z[j + 1] - g.y0) * g.ky;
      return a === a && c === c ? { a: g.colX[j], b: g.colX[j + 1], ya: a, yb: c } : null;
    } };
  }
  // other: { M, unit, aim }, another glass for a while (within()), as each of the indicators' has one; aim: the bar the crosshair is on then, -1 for none.
  var other = null;
  function within(m, unit, fn, aim) { var was = other, q; other = { M: m, unit: unit, aim: aim }; try { G.run(function () { q = fn(); }); } finally { other = was; } return q; }
  function glassFor(p, q, g) {
    var L = {}, P = {}, k, m = q.M, L0 = ctx.L(), on = q.aim >= 0;
    for (k in L0) L[k] = L0[k];
    for (k in p) P[k] = p[k];
    L.W = L.plotW = m.W; L.H = L.timeTop = m.H; L.timeH = 0; L.sp = m.sp; L.dpr = q.unit; L.i0 = g[0][0]; L.i1 = L.i1x = g[g.length - 1][1];
    P.top = 0; P.h = m.H; P.min = m.uLo; P.max = m.uHi;
    return { view: { from: m.from, to: m.to }, L: L, pane: P, cross: { on: on, i: on ? q.aim : 0, y: NaN, pane: P, src: "key" } };
  }
  function glass(p) {
    if (other) return glassFor(p, other, host.bars().groups);
    var s = fit(), k, L = {}, P = {}, L0 = ctx.L(), h = s ? s.hover : -1, b = host.bars();
    if (!s) return null;
    for (k in L0) L[k] = L0[k];
    for (k in p) P[k] = p[k];
    L.W = L.plotW = M.W; L.H = L.timeTop = M.H; L.timeH = 0; L.sp = M.sp; L.dpr = ED3_UNIT; L.i0 = b.groups[0][0]; L.i1 = b.groups[b.groups.length - 1][1];
    P.top = 0; P.h = M.H; P.min = M.uLo; P.max = M.uHi;
    return { view: { from: M.from, to: M.to }, L: L, pane: P, cross: { on: h >= 0 && h < b.groups.length, i: h >= 0 && h < b.groups.length ? b.groups[h][1] : 0, y: NaN, pane: P, src: "key" } };
  }

  // ---- what there is to paint ----
  function sigOf(d, hot, drag) {
    var s = d.type + (hot ? "h" : "") + (drag ? "g" : "") + "|" + (d.color || "") + "|" + (d.width || "") + (d.dash || "") + "|" + (d.text || "") + "|" + (d.dev || "") + (d.hidden ? "x" : "") + (d.show || ""), k;
    for (k = 0; k < d.points.length; k++) s += "|" + d.points[k].t + "," + d.points[k].price;
    return s;
  }
  function measure(t, font) {
    var k = font + "|" + t, w = widths[k], c = V() && V()._parts.pen;
    if (w === undefined) { if (c && c.measureText) { var f = c.font; c.font = font; w = c.measureText(t).width; c.font = f; } else w = t.length * 6.5; widths[k] = w; }
    return w;
  }
  function read() {
    var s = fit(), was = kept, S;
    if (!s) { list = []; tags = []; return; }
    if (!stale) return;
    stale = false; list = []; tags = []; kept = {};
    S = G.st();
    G.run(function () {
      G.each(function (d, isDraft, hot) {
        if (isDraft && pic) return;
        var dated = /^(vline|cross)$/.test(d.type) && !pic && (isDraft || hot || S.sel === d.id), sg = isDraft ? "" : (dated ? "t" : "") + sigOf(d, hot, S.drag && S.drag.dr === d && S.drag.moved), x = was[d.id];
        if (isDraft || !x || x.sg !== sg) {
          var c = ed3Pen(measure), tg = [], sh, k, j;
          G.paint(c, d, false, hot && !pic, tg, isDraft, null);
          sh = G.shape(d);
          x = { d: d, sg: sg, draft: isDraft, tags: tg, so: sh.ok ? ed3Solid(d.type, c.out, sh, M, B) : null };
          for (k = 0; x.so && k < x.so.sheets.length; k++) for (j = 0; j < x.so.sheets[k].runs.length; j++) { x.so.sheets[k].runs[j].of = x; x.so.sheets[k].runs[j].sh = x.so.sheets[k]; }
        }
        // The date of an upright line at its foot, while it is chosen or under the pointer.
        if (dated && x.so && !x.dated) { x.dated = true; var X = G.shape(d).P[0].x; if (X >= 0 && X <= M.W) x.so.words.push(plate(ctx.dateText(d.points[0].t, ctx.intraday() ? "dayT" : "day"), ed3To(M, X, M.H), d.color || ctx.pal().accent)); }
        x.d = d;
        if (!isDraft) kept[d.id] = x;
        if (!x.so) return;
        x.no = list.length;
        list.push(x);
        for (var q = 0; q < x.tags.length; q++) tags.push({ y: ed3To(M, 0, x.tags[q].y)[1], text: x.tags[q].text, color: x.tags[q].col });
      });
    });
  }

  function plate(t, p, col) {
    var f = "600 11px " + ctx.pal().font, w = measure(t, f) + 14;
    return { at: p, dx: 0, dy: 12, align: "center", base: "middle", w: { text: t, font: f, col: ctx.pal().bg, box: { x: -w / 2, y: -9, w: w, h: 18, col: col, rim: "", rw: 0, r: 3 } } };
  }

  // ---- painting, called by the 3D chart as it paints its own ----
  var C = null, zn = 0;
  function show(p, z) { return ed3Show(C, p[0], p[1], z); }
  function trace(c, pts, z) {
    c.beginPath();
    for (var k = 0; k < pts.length; k++) { var p = show(pts[k], z); if (k) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }
  }
  function area(c, a, z, f) { trace(c, a.pts, z); c.closePath(); c.globalAlpha = a.a * f; c.fillStyle = a.col; c.fill(); c.globalAlpha = 1; }
  function stroke(c, pts, z, col, w, a, dash) {
    trace(c, pts, z);
    if (c.setLineDash) c.setLineDash(dash || []);
    c.globalAlpha = a; c.strokeStyle = col; c.lineWidth = w; c.stroke(); c.globalAlpha = 1;
    if (c.setLineDash && dash && dash.length) c.setLineDash([]);
  }
  // Behind everything: the areas and the back edges.
  function first(c) {
    var k, j, x, s;
    before = []; after = [];
    if (!open()) { list = []; tags = []; return; }
    read();
    if (!list.length) return;
    s = st3(); C = s.CAM; zn = s.geo.Z * 0.42 * (C.pz >= 0 ? 1 : -1);
    for (k = 0; k < list.length; k++) {
      x = list[k].so;
      if (!c.ask) for (j = 0; j < x.areas.length; j++) area(c, x.areas[j], -zn, 1);
      for (j = 0; j < x.sheets.length; j++) {
        if (!c.ask) stroke(c, x.sheets[j].path, -zn, x.sheets[j].col, 1, 0.45 * x.sheets[j].a, null);
        ed3Turn(x.sheets[j].runs, B, C.px, C.py, before, after);
      }
    }
  }
  // Straight before (when: 0) and after (1) the body of cell j. Answers with the height at which a sheet over the body cuts its line up to the
  // high, so that the rest of that line can be painted once more over the sheet.
  function cell(c, j, when) {
    var q = when ? after[j] : before[j], k, i, p, top = NaN;
    if (!q) return top;
    if (when) after[j] = null; else before[j] = null;
    for (k = 0; k < q.length; k++) {
      var r = q[k][0], pts = q[k][1], o = r.sh;
      c.beginPath();
      for (i = 0; i < pts.length; i++) { p = show(pts[i], zn); if (i) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }
      for (i = pts.length - 1; i >= 0; i--) { p = show(pts[i], -zn); c.lineTo(p[0], p[1]); }
      c.closePath();
      if (c.ask) c.who = r.of.no;
      c.globalAlpha = (o.a < 1 ? 0.13 : 0.2) * (o.dash.length ? 0.7 : 1); c.fillStyle = o.col; c.fill(); c.globalAlpha = 1;
      if (c.ask) c.who = -1;
      if (when && r.s === "u") { p = (pts[0][1] + pts[pts.length - 1][1]) / 2; if (!(top > p)) top = p; }
    }
    return top;
  }
  // In front of everything: the fronts and front edges, and what is flat.
  function last(c) {
    var k, j, x, o, s, ribbon;
    if (!list.length || !open()) return;
    s = st3(); ribbon = s.geo.mode !== "candles";
    for (j = 0; j < B.n; j++) { cell(c, j, 0); cell(c, j, 1); } // of cells the chart painted nothing in
    c.lineJoin = "round"; c.lineCap = "round";
    for (k = 0; k < list.length; k++) {
      x = list[k].so;
      if (c.ask) c.who = k;
      for (j = 0; j < x.areas.length; j++) {
        o = x.areas[j];
        if (o.front && (!c.ask || j < 1)) area(c, o, zn, 0.45);
      }
      for (j = 0; j < x.sheets.length; j++) {
        o = x.sheets[j];
        // On a ribbon the line crosses its colour: a pale line under it keeps it apart, as for a level.
        if (ribbon && !c.ask) stroke(c, o.path, zn, s.pal.halo, o.w + 2, o.a, null);
        stroke(c, o.path, zn, o.col, o.w, o.a, o.dash);
      }
      for (j = 0; j < x.lines.length; j++) { o = x.lines[j]; stroke(c, o.pts, o.front ? zn : 0, o.col, o.w, o.a, o.dash); }
      for (j = 0; j < x.dots.length; j++) dot(c, show(x.dots[j].at, 0), x.dots[j].r, x.dots[j].col, "");
      for (j = 0; j < x.heads.length; j++) head(c, x.heads[j]);
      if (c.ask) c.who = -1;
    }
    c.lineCap = "butt";
  }
  function dot(c, p, r, col, rim) {
    if (c.ask) return;
    c.beginPath(); c.arc(p[0], p[1], r, 0, Math.PI * 2); c.fillStyle = col; c.fill();
    if (rim) { c.lineWidth = 2; c.strokeStyle = rim; c.stroke(); }
  }
  function head(c, h) {
    var z = zn, b = show(h.at, z), a = show(h.from, z), g = Math.atan2(b[1] - a[1], b[0] - a[0]), s = 11;
    if (ed3Far(a, b) < 0.5) return;
    c.beginPath(); c.moveTo(b[0], b[1]); c.lineTo(b[0] - s * Math.cos(g - 0.42), b[1] - s * Math.sin(g - 0.42)); c.lineTo(b[0] - s * Math.cos(g + 0.42), b[1] - s * Math.sin(g + 0.42)); c.closePath();
    c.fillStyle = h.col; c.fill();
  }
  // Lettering and signs that hang on a point, each dot of them as far from it as on the flat chart.
  function hang(c, p, room) {
    var o = show(p.at, 0), S = p.S, k, i, t = p.tip && show(p.tip, 0);
    if (t) {
      var dx = t[0] - o[0], dy = t[1] - o[1], l = Math.sqrt(dx * dx + dy * dy) || 1, w = S.words[0], col = S.areas[0] ? S.areas[0].col : w && w.box ? w.box.col : "#888";
      c.beginPath(); c.moveTo(o[0] - dy / l * 6, o[1] + dx / l * 6); c.lineTo(t[0], t[1]); c.lineTo(o[0] + dy / l * 6, o[1] - dx / l * 6); c.closePath();
      c.fillStyle = col; c.fill();
      dot(c, t, 2.5, col, "");
    }
    for (k = 0; k < S.areas.length; k++) {
      c.beginPath();
      for (i = 0; i < S.areas[k].pts.length; i++) { var q = S.areas[k].pts[i]; if (i) c.lineTo(o[0] + q[0] - p.x, o[1] + q[1] - p.y); else c.moveTo(o[0] + q[0] - p.x, o[1] + q[1] - p.y); }
      c.closePath(); c.globalAlpha = S.areas[k].a; c.fillStyle = S.areas[k].col; c.fill(); c.globalAlpha = 1;
      if (S.lines[k] && !c.ask) { c.strokeStyle = S.lines[k].col; c.lineWidth = S.lines[k].w; c.stroke(); }
    }
    for (k = 0; k < S.dots.length; k++) dot(c, [o[0] + S.dots[k].x - p.x, o[1] + S.dots[k].y - p.y], S.dots[k].r, S.dots[k].col, "");
    for (k = 0; k < S.words.length; k++) write(c, S.words[k], o[0] + S.words[k].x - p.x, o[1] + S.words[k].y - p.y, S.words[k].align, S.words[k].base, room, 0);
  }
  // A word, in its box or over a halo. room: the boxes of the words written so far; one without a box of its own that would touch
  // them is left out, and a box moves up or down from those of its own drawing (from place own on). Every word stays inside the picture.
  function write(c, w, x, y, al, bs, room, own) {
    var s = st3(), tw = measure(w.text, w.font), h = 13, b = w.box, l = al === "right" ? x - tw : al === "center" ? x - tw / 2 : x, t = bs === "bottom" ? y - h : bs === "top" ? y : y - h / 2, d;
    if (b) { l = x + b.x; t = y + b.y; tw = b.w; h = b.h; }
    d = ed3In(l, 3, Math.max(3, s.L.W - tw - 3)) - l; l += d; x += d;
    for (var i = own; b && i < room.length; i++) if (l < room[i][2] && room[i][0] < l + tw && t < room[i][3] + 1 && room[i][1] < t + h + 1) {
      d = t + h / 2 < (room[i][1] + room[i][3]) / 2 ? room[i][1] - h - 1 - t : room[i][3] + 1 - t; t += d; y += d;
    }
    if (b) { d = ed3In(t, 2, Math.max(2, s.L.H - h - 2)) - t; t += d; y += d; }
    for (var k = 0; k < room.length && !b; k++) if (l < room[k][2] + 2 && room[k][0] < l + tw + 2 && t < room[k][3] && room[k][1] < t + h) return;
    room.push([l, t, l + tw, t + h]);
    if (b) {
      box(c, l, t, tw, h, b.r);
      c.fillStyle = b.col; c.fill();
      if (b.rim && !c.ask) { c.strokeStyle = b.rim; c.lineWidth = b.rw; c.stroke(); }
    }
    if (c.ask) return;
    c.font = w.font; c.textAlign = al; c.textBaseline = bs;
    if (!b && c.strokeText) { c.lineWidth = 3; c.lineJoin = "round"; c.strokeStyle = s.pal.halo; c.strokeText(w.text, x, y); }
    c.fillStyle = w.col; c.fillText(w.text, x, y);
  }
  function box(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.lineTo(x + w - r, y);
    if (r) c.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
    c.lineTo(x + w, y + h - r);
    if (r) c.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
    c.lineTo(x + r, y + h);
    if (r) c.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
    c.lineTo(x, y + r);
    if (r) c.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
    c.closePath();
  }
  // The drawings' words, over the names of the axes. Seen from behind the bars run the other way, and so does the side a word stands at.
  function words(c) {
    var k, j, o, p, room = [], turned, own;
    if (!list.length || !open()) return;
    turned = C.m[0] < 0;
    for (k = 0; k < list.length; k++) if (list[k].so.pin) { if (c.ask) c.who = k; hang(c, list[k].so.pin, room); if (c.ask) c.who = -1; }
    for (k = list.length - 1; k >= 0; k--) for (j = 0, own = room.length; j < list[k].so.words.length; j++) {
      o = list[k].so.words[j];
      p = show(o.at, zn);
      if (c.ask) c.who = k;
      write(c, o.w, p[0] + (turned ? -o.dx : o.dx), p[1] + o.dy, turned ? (o.align === "left" ? "right" : o.align === "right" ? "left" : o.align) : o.align, o.base, room, own);
      if (c.ask) c.who = -1;
    }
  }
  // Prices of horizontal lines, for the names at the right of the chart.
  function names() { return open() ? tags : []; }

  // ---- over the chart: the handles, and where a point would go ----
  function handles(d) {
    var out = [], sh = G.run(function () { return G.shape(d); }), k;
    for (k = 0; sh && sh.ok && k < sh.handles.length; k++) {
      var h = sh.handles[k];
      if (h.x < -1 || h.x > M.W + 1 || h.y < -1 || h.y > M.H + 1) continue;
      var q = ed3To(M, h.x, h.y), p = ed3Show(C, q[0], q[1], 0);
      out.push({ x: p[0], y: p[1], k: h.k });
    }
    return out;
  }
  function over(c, d1) {
    var S, k, j, h, s, any = false;
    if (!open() || !fit()) return false;
    s = st3(); C = s.CAM; S = G.st();
    if (!C || !(S.tool || S.pick || S.sel)) return false;
    c.setTransform(d1, 0, 0, d1, 0, 0);
    if ((S.tool || S.pick) && ptr && !act && !ed3Flat(C)) {
      var g = spot(ptr), a, b;
      if (g) {
        var q = ed3To(M, ed3In((Math.round(M.from + g.x / M.sp) - M.from) * M.sp, 0, M.W), g.y), l = [[[q[0], s.geo.yLo], [q[0], s.geo.yHi]], [[-M.X / 2, q[1]], [M.X / 2, q[1]]]];
        if (c.setLineDash) c.setLineDash([3, 4]);
        for (k = S.pick ? 1 : 0; k < 2; k++) { a = show(l[k][0], 0); b = show(l[k][1], 0); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineWidth = 1; c.strokeStyle = s.pal.muted; c.stroke(); }
        if (c.setLineDash) c.setLineDash([]);
        any = true;
      }
    }
    for (k = 0; k < list.length; k++) {
      var d = list[k].d;
      if (!(list[k].draft || d.id === S.sel)) continue;
      h = handles(d);
      for (j = 0; j < h.length; j++) { dot(c, [h[j].x, h[j].y], 4.5, s.pal.bg, d.color || s.pal.accent); any = true; }
    }
    return any;
  }

  // ---- the pointer ----
  // A point of the drawing as a point on the glass; null beside the box or where the plane is seen edge on. held: a point beside it counts as its edge.
  function spot(pt, held) {
    var s = fit(), q;
    if (!s || !s.CAM || ed3Flat(s.CAM)) return null;
    q = ed3Meet(s.CAM, pt.x, pt.y, 0);
    if (!q) return null;
    var g = s.geo, e = ED3_ROOM / s.CAM.scale;
    if (!held && (Math.abs(q[0]) > g.X / 2 + e || q[1] < g.yLo - e || q[1] > g.yHi + e)) return null;
    q = ed3Back(M, ed3In(q[0], -g.X / 2, g.X / 2), q[1]);
    return { x: ed3In(q.x, 0, M.W - 0.01), y: ed3In(q.y, 0, M.H) };
  }
  // The engine's side is given no pointer to hold: the 3D chart holds it.
  function like(e) { return { pointerType: e.pointerType, pointerId: -1 }; }
  function engine(name, pt, e, held) { var g = spot(pt, held); at = pt; return !!g && !!G.run(function () { return name === "down" ? G.down(g, { k: "plot", p: ctx.panes()[0] }, e ? like(e) : null) : G[name](g); }); }
  // What the reader sees under the pointer: a handle of the selected drawing, else the drawing whose sheet, edge or words are in front there.
  function hit() {
    var S = G.st(), k, h, c, touch = finger;
    seen = null;
    if (!at || !list.length || !st3().CAM) return null;
    C = st3().CAM;
    for (k = 0; k < list.length; k++) if (list[k].d.id === S.sel && !list[k].draft) {
      h = handles(list[k].d);
      for (var j = 0; j < h.length; j++) if (Math.abs(h[j].x - at.x) <= (touch ? 18 : 9) && Math.abs(h[j].y - at.y) <= (touch ? 18 : 9)) return seen = { dr: list[k].d, part: h[j].k };
    }
    c = ed3Ask(at.x, at.y, touch ? 14 : 6);
    V()._parts.paint(c);
    return seen = c.hit >= 0 && !list[c.hit].draft ? { dr: list[c.hit].d, part: "body" } : null;
  }
  function find(pt, touch) { at = pt; finger = !!touch; return ctx.drawings().length ? hit() : null; }
  // A press: a chosen tool's, a handle's or the body's of the selected drawing. Any other turns the chart. A finger's point is made when it is lifted,
  // or when it has moved: a second finger, come to zoom, must find nothing begun.
  function down(e, pt, touch) {
    if (!open()) return false;
    var S = G.st(), h;
    act = null;
    if (S.tool || S.pick) {
      if (!spot(pt)) return false;
      if (touch) act = { id: e.pointerId, p: pt, wait: true };
      else if (engine("down", pt, e)) act = { id: e.pointerId, p: pt };
    } else if (S.sel) {
      h = find(pt, touch);
      if (h && h.dr.id === S.sel && !ctx.drawWhy(h.dr) && spot(pt, true) && engine("down", pt, e, true)) act = { id: e.pointerId, p: pt, own: true };
    }
    if (act) { act.touch = touch; ptr = null; }
    hints();
    return !!act;
  }
  function move(e, pt) {
    if (!open()) return false;
    var S = G.st();
    if (act) {
      if (act.id !== e.pointerId) return true;
      if (act.wait) {
        if (Math.abs(pt.x - act.p.x) + Math.abs(pt.y - act.p.y) <= 8) return true;
        act.gone = true;
        if (S.draft) engine("move", pt, e, true);
        else if (S.need > 1 && !S.pick && engine("down", act.p, e)) { act.wait = false; engine("move", pt, e, true); }
        return true;
      }
      act.gone = act.gone || Math.abs(pt.x - act.p.x) + Math.abs(pt.y - act.p.y) > 2;
      engine("move", pt, e, true);
      return true;
    }
    if (e.pointerType === "touch") return false;
    ptr = S.tool || S.pick ? pt : null;
    if (ptr) V()._parts.over();
    if (S.draft) { engine("move", pt, e, true); return true; }
    return false;
  }
  function up(e, pt, lost) {
    if (!act || act.id !== e.pointerId) return false;
    var a = act;
    act = null;
    if (lost) { if (!a.wait) G.back(); return true; }
    if (a.wait) { if (engine("down", pt, e, true)) engine("up", pt, e, true); }
    else engine("up", pt, e, true);
    if (!a.own) took = now();
    return !(a.own && a.touch && !a.gone); // a tap on the selected drawing is a tap like another
  }
  function pinch() { if (act) { if (!act.wait) G.back(); act = null; } }
  // A click or a tap that nothing took: it selects the drawing under it, or lets go of the one selected.
  function tap(pt, touch) {
    if (!open() || !ctx.drawings().length) return false;
    at = pt; finger = !!touch;
    return !!G.run(function () { return G.tap(pt); });
  }
  var finger = false, seen = null;
  // The second of two quick clicks: no reset of the view when they were two points of a drawing, or on one.
  function dbl(pt) {
    if (now() - took < 700) return true;
    if (!open()) return false;
    at = pt;
    return !!G.run(function () { return G.dbl(pt); });
  }
  // The pointer's look at pt, and the drawing under it picked out.
  function cursor(pt) {
    if (!open()) return "";
    var S = G.st(), h;
    if (S.tool || S.pick) return spot(pt) ? "e3-aim" : "";
    if (!ctx.drawings().length) return "";
    at = pt; finger = false; seen = null;
    G.run(function () { G.hover(pt); });
    h = seen;
    return !h ? "" : h.dr.id === S.sel && !ctx.drawWhy(h.dr) ? "e3-move" : "e3-point";
  }
  function leave() { if (ptr) { ptr = null; if (V()) V()._parts.over(); } if (!act && open()) { at = { x: -1e6, y: -1e6 }; G.run(function () { G.hover(at); }); } }

  // ---- the keyboard ----
  // Escape lets go of one thing at a time: the drawing begun, the tool, the drawing selected. False when there is nothing left to let go of.
  function step() {
    if (!G) return false;
    var S = G.st();
    if (moving() && ctx.ask("key", { key: "Escape" }).length) return true;
    if (S.draft) { G.drop(); return true; }
    if (S.tool) { G.tool(null); ptr = null; if (V()) V()._parts.over(); return true; }
    if (S.pick) return !!G.key({ key: "Escape" });
    if (S.sel) { ctx.drawSelect(null); return true; }
    return false;
  }
  // The keyboard has taken up a drawing to move it (D; src/chart-access.js).
  function moving() { return ctx.stage.classList.contains("ec-moving"); }
  function keys(e) { var did = keyed(e); hints(); return did; }
  function keyed(e) {
    if (e.altKey || !G) return false;
    var k = e.key, mod = e.ctrlKey || e.metaKey, S = G.st();
    if (k === "Escape") return step();
    if (!open()) return false;
    if (mod) return /^[cvd]$/i.test(k) && !!G.run(function () { return G.key(e); });
    if (moving() && /^(Arrow(Up|Down|Left|Right)| |Enter|Delete|Backspace)$/.test(k)) {
      if (G.run(function () { return ctx.ask("key", e).length; })) return true;
    }
    if (/^d$/i.test(k) && !S.tool) return ctx.ask("key", e).length > 0;
    if ((S.tool || S.pick) && (k === "Enter" || k === " ")) return !!G.run(function () { return G.key(e); });
    if (S.sel && (k === "Enter" || k === "Delete" || k === "Backspace")) return !!G.run(function () { return G.key(e); });
    return false;
  }
  // Another candle is picked out: a drawing placed with the keyboard follows it.
  function hovered() { var S = open() ? G.st() : null; if (S && S.draft && S.draft.kbd) again(); }

  // ---- the flat chart's own parts: the buttons over the selected drawing, the box to type a note ----
  function shift() {
    var a = e3.getBoundingClientRect(), b = ctx.stage.getBoundingClientRect();
    return { x: a.left - b.left, y: a.top - b.top };
  }
  // The engine's hints stand under the 3D view's own buttons, at the head of the picture.
  function hints() { var h = e3 && ctx.stage.querySelector ? ctx.stage.querySelector(".ec-hint") : null; if (h) h.style.top = Math.round(shift().y + 34) + "px"; }
  function bar() {
    hints();
    if (host.placed) host.placed();
    if (!open() || !fit() || !st3().CAM) return;
    var el, d, S, h, k, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, o, q, s = st3(), bw, bh;
    C = s.CAM;
    read(); // the engine asks before the next picture is painted, and the drawing may be new
    G.run(function () { G.bar(); });
    S = G.st();
    note(S);
    el = ctx.stage.querySelector ? ctx.stage.querySelector(".ec-dbar") : null;
    if (!el || el.hidden || !S.sel) return;
    for (k = 0; k < list.length; k++) if (list[k].d.id === S.sel) d = list[k];
    if (!d) return;
    h = handles(d.d);
    var add = function (p) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); };
    for (k = 0; k < h.length; k++) add([h[k].x, h[k].y]);
    if (d.so.pin) { q = show(d.so.pin.at, 0); add([q[0], q[1] - 34]); add([q[0], q[1] + 14]); }
    if (x0 > x1) for (k = 0; k < d.so.lines.length + d.so.sheets.length; k++) { q = d.so.lines[k] || d.so.sheets[k - d.so.lines.length]; for (o = 0; o < (q.pts || q.path).length; o++) add(show((q.pts || q.path)[o], 0)); }
    if (x0 > x1) return;
    o = shift(); bw = el.offsetWidth || 196; bh = el.offsetHeight || 36;
    var y = y0 - bh - 18;
    if (y < 4) y = y1 + 18;
    if (y > s.L.H - bh - 4) y = 4;
    el.style.left = Math.round(o.x + ed3In((Math.max(0, x0) + Math.min(s.L.W, x1)) / 2 - bw / 2, 4, Math.max(4, s.L.W - bw - 4))) + "px";
    el.style.top = Math.round(o.y + y) + "px";
  }
  function note(S) {
    if (!S.note || !e3) return;
    var d = S.note.dr, p = d.type === "callout" && d.points[1] ? d.points[1] : d.points[0], o = shift(), s = st3(), q, el = S.note.inp, w = el.offsetWidth || 160;
    q = G.run(function () { return { x: ctx.X(ctx.indexAtTime(p.t)), y: ctx.py(p.price) }; });
    if (!q) return;
    q = show(ed3To(M, q.x, q.y), 0);
    el.style.left = Math.round(o.x + ed3In(q[0], 4, Math.max(4, s.L.W - w - 4))) + "px";
    el.style.top = Math.round(o.y + ed3In(q[1] - 36, 4, s.L.H - 34)) + "px";
  }

  // ---- called by the engine and by the view ----
  // Something about the drawings changed (the engine asks for its own overlay then).
  function again() {
    stale = true;
    if (!V()) return;
    var S = G.st(), now = S.tool || S.pick || "";
    if (now !== tool) { tool = now; if (!now) ptr = null; }
    if (now && !host.price()) host.toPrice();
    if (e3) e3.classList[open() && (now || S.sel) ? "add" : "remove"]("e3-drawing");
    V()._parts.again();
  }
  // The actions of the list (Ctrl+K) that make sense while the flat chart is out of sight.
  var only = /^(draw:|ind(-set|-hide|-off|-tpl)?:|pane:|auto:|period:|interval:(?!days|left)|trade:|futures:|(undo|redo|compare|alert|share|keys|view3d|view:full|move:drawing)$)/;
  var side = { only: only, glass: glass, over: again, bar: bar, hit: hit };
  var layer = {
    first: first, cell: cell, last: last, words: words, names: names, over: over, down: down, move: move, up: up, tap: tap, dbl: dbl, pinch: pinch, cursor: cursor, leave: leave, key: keys, hover: hovered,
    busy: function () { return !!(act && (!act.wait || act.gone)); },
    // The saved picture: without the drawing begun and without what the pointer picks out.
    pic: function (on) { if (pic !== on) { pic = on; stale = true; kept = {}; } }
  };
  return {
    layer: layer, step: step,
    // For the indicators (src/chart-ind3d.js): the engine's side, a function run on another glass, the bodies that stand in the row, how words are measured
    // and written, and where the drawing stands over the flat chart.
    engine: function () { return ready() ? G : null; }, within: within, bars: bodies, measure: measure, write: write, shift: shift,
    // The price that a point of the drawing lies at (null beside the box), and the drawing under it, for the event "click".
    priceAt: function (pt) { var g = spot(pt); return g ? ed3Price(M, g.y) : null; },
    under: function (pt, touch) { var h = open() && find(pt, touch); return h && h.dr || null; },
    // The bar that a point of the drawing lies at, or -1.
    barAt: function (pt) { var g = spot(pt); return g ? Math.max(0, Math.round(M.from + g.x / M.sp)) : -1; },
    // The 3D chart is there: its stage takes the place of the flat chart's for the focus, and a press must not take the focus from a note being typed.
    on: function (stage) {
      var f = function (e) { if (G && G.st().note) e.preventDefault(); };
      e3 = stage;
      e3.addEventListener("mousedown", f);
      off.push(function () { e3.removeEventListener("mousedown", f); });
      ctx.stage.focus = function () { if (e3) e3.focus({ preventScroll: true }); };
      ready();
    },
    off: function () {
      while (off.length) off.pop()();
      delete ctx.stage.focus;
      if (G) G.set(null);
      G = null; e3 = null; act = null; ptr = null; M = null; list = []; kept = {}; key = "";
    },
    // The toolbar was looked over: a point of the chart may be asked for now (an alert's price), or no longer.
    check: function () { if (!ready()) return; var S = G.st(); if ((S.tool || S.pick || "") !== tool) again(); },
    // Other bars, or live ones: what is worked out from them is worked out again.
    fresh: function () { no++; stale = true; }
  };
}

export { ed3Make, ed3Knots, ed3Map, ed3To, ed3Back, ed3Path, ed3Cut, ed3CutArea, ed3Pen, ed3Sort, ed3Runs, ed3Slice, ed3Turn, ed3Solid, ed3Show, ed3Meet, ed3Ask, ED3_PIN, ED3_FLAT, ED3_BOX, ED3_UNIT };
