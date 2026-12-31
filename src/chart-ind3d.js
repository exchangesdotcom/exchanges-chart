// The indicators of a price chart in its 3D view (29 December 2026): shown in the picture "Price" of src/chart-view3d.js, among the candles
// and the drawings (src/chart-draw3d.js). In the same file as the 3D view when it is built, so a chart that stays 2D fetches nothing of it.
// Plain ES5, no outside code; every name on the file's own level starts ei3. What a reader sees and the rules: docs/areas/charts/indicators-3d.md.
//
// How it works. No indicator is written twice. The engine paints each one on a flat chart as large as the box ("the glass", as for the
// drawings), on a canvas that only writes down what it is asked for (ed3Pen); that is carried into the box and given its depth (ei3Solid). So a
// formula, a page's own indicator and a new one of ours work here by themselves. Only bars that stand up from a floor (volume, histograms) are
// made from the figures, since here they are real bars, one to a candle.
//   on the price     a line is a ribbon through the depth of the row, a band's or a cloud's filling lies behind the candles and faintly before
//                    them, a profile lies on the back wall, dots and marks keep their size
//   with a pane      a storey under the price box: the same width and the same columns, an axis of its own
//   the volume       that the flat chart has at the foot of its prices without being asked: a low storey, "the strip", first under the price box. On the
//                    site's own charts alone (host.foot(); not in the library and the widgets). It is no indicator: ctx.inds() does not know of it.
//
// The layer handed to the 3D chart is the drawings' with the indicators put round it (ei3Make().layer).

import { ed3Knots, ed3Map, ed3To, ed3Path, ed3Cut, ed3CutArea, ed3Pen, ed3Sort, ed3Runs, ed3Turn, ed3Show, ed3Meet } from "./chart-draw3d.js";

var EI3_UNIT = 8;     // the glass's pixels in one of the page: many bars in one of them are drawn as one column, as on the flat chart
var EI3_FAR = 0.25;   // how far the axis makes room for an indicator, on either side, as a part of the candles' own range
var EI3_ROWS = 4;     // the indicators named in the readout of a candle
var EI3_LEAST = 38;   // px that a storey needs
var EI3_GAP = 0.05;   // between two storeys, in the 3D chart's units
var EI3_ROUGH = 0.6;  // px by which a ribbon's depth may miss its line (twice that with joined candles): a third of the painting, and nobody sees it
var EI3_FOOT = 0.17;  // the strip's part of the height
var EI3_FOOTS = [300, 290]; // px, the width and height of a drawing that has room for it
var EI3_PTS = 5;      // points of a line for each candle, at the most

function ei3Ok(x) { return typeof x === "number" && x - x === 0; }
function ei3Same(v) { return v; }

// ======================================================================================================================
// 1. The sums
// ======================================================================================================================
// A line of many points with fewer, none of it farther than tol from where it was; x runs to the right.
function ei3Thin(p, tol) {
  if (p.length < 3) return p;
  var out = [p[0]], a = p[0], last = p[1], lo = -Infinity, hi = Infinity, k;
  function take(q) { var dx = q[0] - a[0]; if (!(dx > 0)) { lo = 1; hi = 0; return; } lo = Math.max(lo, (q[1] - tol - a[1]) / dx); hi = Math.min(hi, (q[1] + tol - a[1]) / dx); }
  take(last);
  for (k = 2; k < p.length; k++) {
    var q = p[k], dx = q[0] - a[0], s = (q[1] - a[1]) / dx;
    if (dx > 0 && s >= lo && s <= hi) { take(q); last = q; continue; }
    out.push(last); a = last; lo = -Infinity; hi = Infinity; take(q); last = q;
  }
  out.push(last);
  return out;
}
// The same until at most max are left.
function ei3Few(p, max) { for (var t = 0.25; p.length > max && t < 40; t *= 2) p = ei3Thin(p, t); return p; }

// A cloud is painted as one small shape for each bar. Those of one colour that share an upright side are one shape: [[x, y], ...] each.
function ei3Strips(areas) {
  var out = [], run = null, k;
  function end() { if (run) { run.o.pts = run.top.concat(run.bot.slice().reverse()); out.push(run.o); } run = null; }
  function same(a, b) { return Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6; }
  for (k = 0; k < areas.length; k++) {
    var o = areas[k], p = o.pts, n = p.length, l, r;
    if (n > 3 && same(p[0], p[n - 1])) n--;
    // [left top, right top, right bottom, left bottom], or with a point for one of the sides.
    if (!o.rect && n === 4 && p[0][0] === p[3][0] && p[1][0] === p[2][0]) { l = [p[0], p[3]]; r = [p[1], p[2]]; }
    else if (!o.rect && n === 3 && p[0][0] === p[2][0]) { l = [p[0], p[2]]; r = [p[1], p[1]]; }
    else if (!o.rect && n === 3 && p[1][0] === p[2][0]) { l = [p[0], p[0]]; r = [p[1], p[2]]; }
    else { end(); out.push(o); continue; }
    if (!(run && run.o.col === o.col && same(run.top[run.top.length - 1], l[0]) && same(run.bot[run.bot.length - 1], l[1]))) { end(); run = { o: { k: "area", col: o.col, a: o.a }, top: [l[0]], bot: [l[1]] }; }
    run.top.push(r[0]); run.bot.push(r[1]);
  }
  end();
  return out;
}

// The amounts a of the bars in each candle, G = [[first bar, last bar], ...], added up; NaN where there is none.
function ei3Sums(a, G) {
  var out = [], k, i, v, s;
  for (k = 0; k < G.length; k++) { s = NaN; for (i = G[k][0]; i <= G[k][1]; i++) { v = a[i]; if (v >= 0) s = (s === s ? s : 0) + v; } out.push(s); }
  return out;
}
// The figures of the lines that the axis makes room for: [lowest, highest], or null. lo and hi: the candles'. What is farther from them than
// EI3_FAR of their range counts for nothing, so that an average far away does not flatten the candles; it is cut at the box.
function ei3Room(lines, i0, i1, lo, hi) {
  var far = (hi - lo) * EI3_FAR, a = lo, b = hi, k, i, v;
  for (k = 0; k < lines.length; k++) for (i = i0; i <= i1; i++) { v = lines[k][i]; if (v < a && v >= lo - far) a = v; else if (v > b && v <= hi + far) b = v; }
  return a < lo || b > hi ? [a, b] : null;
}
// The heights of the storeys for a price box of the height T by itself: { tall, all, storeys: [{ down, h }] }, down from the price box's floor. weights: the
// price pane's and theirs on the flat chart, so that a pane a reader made larger is larger here.
function ei3Heights(T, weights) {
  var n = weights.length - 1, whole = Math.min(2.9, T * (1 + 0.12 * n)) - n * EI3_GAP, sum = 0, k, out = { tall: T, all: 0, storeys: [] }, at = 0, price;
  if (!n) return out;
  for (k = 1; k <= n; k++) sum += weights[k];
  price = Math.min(0.75, Math.max(0.42, weights[0] / (weights[0] + sum)));
  out.tall = whole * price;
  for (k = 1; k <= n; k++) { var h = whole * (1 - price) * weights[k] / sum; at += EI3_GAP; out.storeys.push({ down: at, h: h }); at += h; }
  out.all = at;
  return out;
}
// The same with the strip of volume first under the price box, which takes its part of all the others: storeys[0] is the strip.
function ei3Foot(T, weights) {
  var out = ei3Heights(T * (1 - EI3_FOOT * 0.7), weights), h = T * EI3_FOOT, k;
  for (k = 0; k < out.storeys.length; k++) out.storeys[k].down += h + EI3_GAP;
  out.storeys.unshift({ down: EI3_GAP, h: h });
  out.all += h + EI3_GAP;
  return out;
}

// ======================================================================================================================
// 2. An indicator in the box
// ======================================================================================================================
// From what was written down of it: { sheets: [{ runs, path, col, a, w, dash }], areas: [{ pts, col, a, wall, front }], walls (lines on the back wall),
// words, dots: [{ at, r, col }], glyphs: [{ at, pts: [[dx, dy], ...], col, fill, w }] }. o: { M, B, cells, wall: its areas lie on the back wall, marks: its small
// shapes are marks, storey }.
function ei3Solid(ops, o) {
  var out = { sheets: [], areas: [], walls: [], words: [], dots: [], glyphs: [] }, M = o.M, W = M.W, H = M.H, rest = [], S, k, j, i, max = Math.max(24, o.cells * EI3_PTS);
  function here(x, y, m) { return x >= -m && x <= W + m && y >= -m && y <= H + m; }
  function sheet(pts, q) {
    var cut = ed3Cut(o.many ? ei3Few(pts, max) : pts, W, H), n, path;
    for (n = 0; n < cut.length; n++) { path = ed3Path(M, cut[n]); if (path.length > 1) out.sheets.push({ path: path, runs: ed3Runs(ed3Path(M, ei3Thin(cut[n], o.many ? EI3_ROUGH * 2 : EI3_ROUGH)), o.B), col: q.col, a: q.a, w: q.w, dash: q.dash }); }
  }
  function wall(pts, q) { var cut = ed3Cut(pts, W, H), n; for (n = 0; n < cut.length; n++) out.walls.push({ pts: ed3Path(M, cut[n]), front: !!o.storey, col: q.col, a: q.a, w: q.w, dash: q.dash }); }
  function small(p) { var x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, n; for (n = 0; n < p.length; n++) { x0 = Math.min(x0, p[n][0]); x1 = Math.max(x1, p[n][0]); y0 = Math.min(y0, p[n][1]); y1 = Math.max(y1, p[n][1]); } return x1 - x0 <= 18 && y1 - y0 <= 18 ? [(x0 + x1) / 2, (y0 + y1) / 2] : null; }
  function glyph(p, q, fill) {
    var at = small(p);
    if (!at) return false;
    if (here(at[0], at[1], 0)) out.glyphs.push({ at: ed3To(M, at[0], at[1]), pts: p.map(function (z) { return [z[0] - at[0], z[1] - at[1]]; }), col: q.col, fill: fill, w: q.w });
    return true;
  }
  for (k = 0; k < ops.length; k++) {
    var q = ops[k];
    if (q.k === "dots") { for (j = 0; j < q.list.length; j++) if (here(q.list[j][0], q.list[j][1], 0)) out.dots.push({ at: ed3To(M, q.list[j][0], q.list[j][1]), r: q.list[j][2], col: q.col }); continue; }
    // A rectangle a pixel high or wide is a line. (The rows of a profile can be as thin: they are see-through, its line is not.)
    if (q.k === "area" && q.rect) {
      var a = q.pts[0], b = q.pts[2], w = Math.abs(b[0] - a[0]), h = Math.abs(b[1] - a[1]);
      if (Math.min(w, h) <= 1.6 && !(o.wall && /^rgba/.test(q.col))) {
        var ln = { col: q.col, a: q.a, w: Math.max(1, Math.min(w, h)), dash: [] }, mid = w > h ? [[a[0], (a[1] + b[1]) / 2], [b[0], (a[1] + b[1]) / 2]] : [[(a[0] + b[0]) / 2, a[1]], [(a[0] + b[0]) / 2, b[1]]];
        if (o.wall) wall(mid, ln); else sheet(mid, ln);
        continue;
      }
    }
    if (o.marks && q.k === "area" && !q.rect && q.pts.length <= 4 && glyph(q.pts, q, true)) continue;
    if (o.marks && q.k === "line" && q.subs[0].length === 3 && small(q.subs[0])) { for (j = 0; j < q.subs.length; j++) glyph(q.subs[j], q, false); continue; }
    rest.push(q);
  }
  S = ed3Sort(rest);
  for (k = 0; k < S.lines.length; k++) for (j = 0; j < S.lines[k].subs.length; j++) {
    var p = S.lines[k].subs[j];
    // A level across the whole of a storey (30 and 70) lies on its wall.
    if (o.storey && p.length === 2 && p[0][1] === p[1][1] && p[0][0] < 0.5 && p[1][0] > W - 0.5) wall(p, S.lines[k]); else if (p.length > 1) sheet(p, S.lines[k]);
  }
  S.areas = ei3Strips(S.areas);
  for (k = 0; k < S.areas.length; k++) {
    i = S.areas[k];
    var c = ed3CutArea(o.many && !i.rect ? ei3Few(i.pts, max * 2) : i.pts, W, H);
    if (c.length) out.areas.push({ pts: ed3Path(M, c.concat([c[0]])), col: i.col, a: i.a, wall: o.wall || (o.storey && i.rect), front: !o.wall && (!i.rect || !!o.storey) });
  }
  for (k = 0; k < S.words.length; k++) {
    var t = S.words[k], x = Math.max(0, Math.min(W, t.x)), y = Math.max(0, Math.min(H, t.y));
    if (here(t.x, t.y, t.box ? 30 : 4)) out.words.push({ w: t, at: ed3To(M, x, y), dx: t.x - x, dy: t.y - y, align: t.align, base: t.base });
  }
  for (k = 0; k < S.dots.length; k++) if (here(S.dots[k].x, S.dots[k].y, 0)) out.dots.push({ at: ed3To(M, S.dots[k].x, S.dots[k].y), r: S.dots[k].r, col: S.dots[k].col });
  return out;
}

// ======================================================================================================================
// 3. Painting a box
// ======================================================================================================================
// ei3Painter(): paints the solids of one box, among bodies B that stand along x (as ed3Runs takes them). first(c, C, Z, items, B, look), then for each body, the
// farthest first, cell(c, j, 0), the body, cell(c, j, 1), and last(c). look: { fill: how see-through a sheet is, halo: a colour under the front lines or "" }.
function ei3Painter() {
  var C = null, zn = 0, zw = 0, list = [], B = null, look = null, before = [], after = [];
  function trace(c, pts, z) { c.beginPath(); for (var k = 0; k < pts.length; k++) { var p = ed3Show(C, pts[k][0], pts[k][1], z); if (k) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); } }
  function area(c, a, z, f) { trace(c, a.pts, z); c.closePath(); c.globalAlpha = a.a * f; c.fillStyle = a.col; c.fill(); c.globalAlpha = 1; }
  function stroke(c, pts, z, col, w, a, dash) {
    trace(c, pts, z);
    if (dash && dash.length && c.setLineDash) c.setLineDash(dash);
    c.globalAlpha = a; c.strokeStyle = col; c.lineWidth = w; c.stroke(); c.globalAlpha = 1;
    if (dash && dash.length && c.setLineDash) c.setLineDash([]);
  }
  var P = {
    first: function (c, cam, Z, items, bodies, how) {
      var k, j, x, near = cam.pz >= 0 ? 1 : -1;
      C = cam; zn = Z * 0.42 * near; zw = -Z / 2 * near; list = items; B = bodies; look = how; before = []; after = [];
      for (k = 0; k < list.length; k++) {
        x = list[k];
        for (j = 0; j < x.areas.length; j++) area(c, x.areas[j], x.areas[j].wall ? zw : -zn, x.areas[j].front ? 1.5 : 1);
        for (j = 0; j < x.walls.length; j++) stroke(c, x.walls[j].pts, zw, x.walls[j].col, x.walls[j].w, x.walls[j].a, x.walls[j].dash);
        for (j = 0; j < x.sheets.length; j++) {
          if (look.fill > 0.1) stroke(c, x.sheets[j].path, -zn, x.sheets[j].col, 1, 0.35 * x.sheets[j].a, null);
          for (var r = 0; r < x.sheets[j].runs.length; r++) x.sheets[j].runs[r].sh = x.sheets[j];
          ed3Turn(x.sheets[j].runs, B, C.px, C.py, before, after);
        }
      }
    },
    // The height at which a sheet over the body cuts the line up to its high, as the drawings' cell() answers.
    cell: function (c, j, when) {
      var q = when ? after[j] : before[j], k, i, p, top = NaN;
      if (!q) return top;
      if (when) after[j] = null; else before[j] = null;
      for (k = 0; k < q.length; k++) {
        var r = q[k][0], pts = q[k][1];
        c.beginPath();
        for (i = 0; i < pts.length; i++) { p = ed3Show(C, pts[i][0], pts[i][1], zn); if (i) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }
        for (i = pts.length - 1; i >= 0; i--) { p = ed3Show(C, pts[i][0], pts[i][1], -zn); c.lineTo(p[0], p[1]); }
        c.closePath();
        c.globalAlpha = look.fill * r.sh.a * (r.sh.dash.length ? 0.7 : 1); c.fillStyle = r.sh.col; c.fill(); c.globalAlpha = 1;
        if (when && r.s === "u") { p = (pts[0][1] + pts[pts.length - 1][1]) / 2; if (!(top > p)) top = p; }
      }
      return top;
    },
    last: function (c) {
      var k, j, x, o, p, i;
      for (j = 0; B && j < B.n; j++) if (before[j] || after[j]) { P.cell(c, j, 0); P.cell(c, j, 1); }
      c.lineJoin = "round"; c.lineCap = "round";
      for (k = 0; k < list.length; k++) for (j = 0; j < list[k].areas.length; j++) if (list[k].areas[j].front) area(c, list[k].areas[j], zn, 0.5);
      for (k = 0; k < list.length; k++) {
        x = list[k];
        // The levels of a storey once more on the side towards the reader, where its line is.
        for (j = 0; j < x.walls.length; j++) if (x.walls[j].front) stroke(c, x.walls[j].pts, zn, x.walls[j].col, x.walls[j].w, 0.7 * x.walls[j].a, x.walls[j].dash);
        for (j = 0; j < x.sheets.length; j++) {
          o = x.sheets[j];
          if (look.halo) stroke(c, o.path, zn, look.halo, o.w + 2, o.a, null);
          stroke(c, o.path, zn, o.col, o.w, o.a, o.dash);
        }
        for (j = 0; j < x.dots.length; j++) { p = ed3Show(C, x.dots[j].at[0], x.dots[j].at[1], 0); c.beginPath(); c.arc(p[0], p[1], x.dots[j].r, 0, Math.PI * 2); c.fillStyle = x.dots[j].col; c.fill(); }
        for (j = 0; j < x.glyphs.length; j++) {
          o = x.glyphs[j]; p = ed3Show(C, o.at[0], o.at[1], 0);
          c.beginPath();
          for (i = 0; i < o.pts.length; i++) if (i) c.lineTo(p[0] + o.pts[i][0], p[1] + o.pts[i][1]); else c.moveTo(p[0] + o.pts[i][0], p[1] + o.pts[i][1]);
          if (o.fill) { c.closePath(); c.fillStyle = o.col; c.fill(); } else { c.strokeStyle = o.col; c.lineWidth = o.w; c.stroke(); }
        }
      }
      c.lineCap = "butt";
    },
    near: function () { return zn; }, wall: function () { return zw; }
  };
  return P;
}

// ======================================================================================================================
// 4. On a chart
// ======================================================================================================================
// ei3Make(ctx, host, drawn): ctx the engine's parts for an add-on; host: as for ed3Make, and h() the engine's helpers; drawn: what ed3Make() gave. Answers with
//   layer         what the 3D chart paints and asks: the drawings' layer with the indicators
//   plan(S, K, at, tall)   the storeys and the axis for the candles K, before the grid is set: { tall, below, room, top }, below and room null without need
//   sig()         what the picture depends on, as a text; rows(j)   the readout's rows for candle j
//   place()       the names (the flat chart's legend) put where they belong; off()   the 3D view is closed
function ei3Make(ctx, host, drawn) {
  var storeys = [], left = [], price = ei3Painter(), solids = null, made = "", geo0 = null, no = 0, kept = {}, own = {}, pic = false, C = null, planned = "";
  function V() { return host.V(); }
  function st3() { return V()._state(); }
  function H() { return host.h(); }
  function G() { return V() ? drawn.engine() : null; }

  // ---- the indicators ----
  // On bricks (Renko and the like) the flat chart's indicators are worked out from the bricks; here stand the bars, so theirs are.
  function list() {
    var a = ctx.inds(), k, out = [], S = ctx.src(), g = G(), was = own, id;
    if (ctx.D() === S || !g) return a;
    own = {};
    for (k = 0; k < a.length; k++) {
      if (a[k].ext) continue;
      if (a[k].off || a[k].wait) { out.push(a[k]); continue; }
      id = a[k].spec.key + "|" + ctx.dataVer();
      own[id] = was[id] || g.calc(a[k].spec, S);
      out.push(over(a[k], { R: own[id] }));
    }
    return out;
  }
  function over(o, more) { var x = Object.create(o), k; for (k in more) x[k] = more[k]; return x; }
  function any() { return ctx.inds().length > 0; }
  // The strip: what the flat chart paints at the foot of its prices, by the same rule (volOverlay() in src/chart-engine.js). An item as the indicators
  // are, so that it is painted and read like the indicator Volume, and in no list of theirs.
  var FOOT = { own: true, foot: true, spec: { id: "", key: "foot", type: "volume" }, R: { vol: true, lines: [] } };
  function footed() {
    var a = ctx.inds(), k;
    if (!host.foot() || !ctx.hasVol() || !ctx.src().hasVol || ctx.o().volume === false || ctx.paneMaxed()) return false;
    for (k = 0; k < a.length; k++) if (a[k].spec.type === "volume" && !a[k].off) return false;
    return true;
  }
  function footOnly() { return !!storeys.length && storeys[0].it.foot && storeys.length < 2; }
  // Whether it has room beside n panes, which go first (so with them it takes twice what a pane does), and there is volume among the candles K.
  function roomy(K, n) {
    var w = ctx.stage.clientWidth || 640, h = ctx.stage.clientHeight || 400, v = ctx.src().v || [], G = K.groups, i;
    if (w < EI3_FOOTS[0] || h < EI3_FOOTS[1] || (h - 110) * 0.55 / EI3_LEAST < n + (n ? 2 : 1)) return false;
    for (i = G[0][0]; i <= G[G.length - 1][1]; i++) if (v[i] > 0) return true;
    return false;
  }

  // ---- before the grid is set ----
  // How tall the names over the chart are: px. It grows and does not shrink while the indicators and the names' width are the same (a chart opened in 3D at
  // once has not been laid out yet), or the chart would jump when a figure under the pointer is a digit longer and the names wrap.
  var most = 0, mostOf = "";
  function above() {
    var b = boxes(), p = ctx.panes(), a = ctx.inds(), k, j, h = 0, key = [ctx.paneMaxed(), b[0] ? b[0].style.maxWidth : ""];
    for (k = 0; k < a.length; k++) key.push(a[k].spec.key, a[k].off ? 1 : 0);
    for (k = 0; k < p.length && k < b.length; k++) {
      if (p[k].price) for (j = 1; j < b[k].childNodes.length; j++) h += b[k].childNodes[j].offsetHeight || 0;
      else if (left.indexOf(p[k].key) >= 0) h += b[k].offsetHeight || 0;
    }
    if (mostOf !== (key = key.join())) { mostOf = key; most = 0; }
    most = Math.max(most, h);
    return Math.round(most);
  }
  function panesNow() { var p = ctx.panes(), s = [ctx.paneMaxed(), above()], k; for (k = 0; k < p.length; k++) s.push(p[k].weight); return s.join(); }
  function plan(S, K, at, tall) {
    planned = panesNow();
    var g = G(), a = g ? list() : [], k, j, lines = [], lo = Infinity, hi = -Infinity, panes = ctx.panes(), alone = ctx.paneMaxed(), out = { tall: tall, below: null, room: null, top: 0 }, W = [panes[0] ? panes[0].weight : 3], up = [], room, ticks = [], h, foot = footed();
    storeys = []; left = []; no++;
    if (!(a.length || foot) || !K.c.length) return out;
    for (k = 0; k < K.c.length; k++) { lo = Math.min(lo, K.l[k]); hi = Math.max(hi, K.h[k]); }
    room = Math.max(1, Math.floor((Math.max(60, (ctx.stage.clientHeight || 400) - 110)) * 0.55 / EI3_LEAST));
    for (k = 0; k < a.length; k++) {
      var it = a[k];
      if (it.own) {
        if (alone && alone !== it.spec.id) continue;
        if (up.length >= room) { left.push(it.spec.id); continue; }
        up.push(it);
        for (j = 1, h = 1; j < panes.length; j++) if (panes[j].key === it.spec.id) h = panes[j].weight;
        W.push(alone ? W[0] * 0.8 : h);
      } else if (!it.off) for (j = 0; j < it.R.lines.length; j++) if (!it.R.lines[j].noscale && !it.R.lines[j].ns) lines.push(it.R.lines[j].a);
    }
    out.room = ei3Room(lines, at[0], at[1], lo, hi);
    out.top = above();
    planned = panesNow();
    foot = foot && !left.length && roomy(K, up.length);
    if (foot) up.unshift(FOOT);
    if (!up.length) return out;
    h = (foot ? ei3Foot : ei3Heights)(tall, W);
    out.tall = h.tall;
    for (k = 0; k < up.length; k++) {
      var s = { it: up[k], down: h.storeys[k].down, h: h.storeys[k].h, paint: ei3Painter(), solid: null, bars: null };
      scale(s, K);
      // The strip has no row in the legend and its bars leave no room: its name stands at its axis, before its figures.
      if (s.it.foot) ticks.push({ down: s.down + ((ctx.stage.clientHeight || 400) < 500 ? 0.115 : 0.06), text: nameOf(FOOT) });
      for (j = 0; j < s.ticks.length; j++) ticks.push({ down: s.down + s.h * (s.max - s.ticks[j].v) / (s.max - s.min), text: s.ticks[j].text, hold: up[k].foot ? hold(s.ticks[j].v) : "" });
      storeys.push(s);
    }
    out.below = { h: h.all, ticks: ticks };
    return out;
  }
  // The room that a figure of the strip keeps on the axis: that of three digits, or the picture would move when a live volume gets a digit longer.
  function hold(v) { return v > 0 ? H().compact(888 * Math.pow(1000, Math.floor(Math.log(v) / Math.log(1000) + 1e-9)), ctx.o().locale) : ""; }
  // A storey's own axis: the flat chart's rule for a pane (autoscale() in the engine), for the bars in view; its bars, one to a candle.
  function scale(s, K) {
    var R = s.it.R, px = Math.max(24, s.h * 200), g = G(), h = H(), o = ctx.o(), M = ed3Map({ knots: ed3Knots(K.groups, 0, 1), X: K.groups.length, s: 8, lo: 0, hi: 1, f: ei3Same, g: ei3Same, y0: 0, ky: px / 8 }), P = { price: false, ind: s.it, key: s.it.spec.id, F: { f: ei3Same, g: ei3Same }, top: 0, h: px, min: 0, max: 1 }, k, T, v, v0 = 0;
    s.ticks = [];
    if (s.it.wait) { s.min = 0; s.max = 1; return; }
    if (R.vol) {
      s.vals = ei3Sums(ctx.src().v || [], K.groups);
      s.vals.forEach(function (x) { if (x > v0) v0 = x; });
      P.max = s.cut = (g ? g.cut(s.vals.map(function (x) { return x || 0; }), 0, s.vals.length) : v0) || 1; // (the strip can be there before the engine's second script)
    } else {
      drawn.within(M, EI3_UNIT, function () { g.fit(P); }, -1);
      if (R.hist) s.vals = K.groups.map(function (q) { return R.hist[q[1]]; });
      // Room for its name over the figures, as the flat chart leaves it.
      if (!R.fixed) P.max += (P.max - P.min) * Math.min(0.34, 14 / px);
    }
    s.min = P.min; s.max = P.max;
    if (R.fixed) { v = R.levels && R.levels.length === 2 ? R.levels : R.fixed; T = { step: 10, ticks: [v[0], (v[0] + v[1]) / 2, v[1]] }; }
    else T = h.niceTicks(s.min, s.max, Math.max(2, Math.min(5, Math.floor(px / 34))));
    for (k = 0; k < T.ticks.length; k++) {
      v = T.ticks[k];
      if (v < s.min + (s.max - s.min) * 0.02 && !R.vol || v > s.max - (s.max - s.min) * 0.02) continue;
      s.ticks.push({ v: v, text: R.vol || R.big ? h.minus(h.compact(v, o.locale)) : h.fmtNum(v, Math.min(12, h.decimalsOf(T.step)), o.locale) });
    }
  }

  // ---- what there is to paint ----
  function record(it, M, P, after) {
    var pen = ed3Pen(drawn.measure, EI3_UNIT), g = G(), x;
    drawn.within(M, EI3_UNIT, function () {
      // On the price the pane is the engine's own first one, which the glass has taken the place of.
      var p = P || ctx.panes()[0];
      g.ink(pen, [it], function () {
        g.fx(p, false);
        x = { it: it, p: p, c: pen, after: false };
        ctx.ask("ink", x);
        if (P) g.own(p); else g.on(p);
        x.after = true;
        ctx.ask("ink", x);
        g.fx(p, true);
      });
    }, -1);
    return pen.out;
  }
  function marked(R) { var k; if (R.fx) return true; for (k = 0; k < R.lines.length; k++) if (R.lines[k].ax === "mark") return true; return false; }
  // The solids, made again when the grid, the size of the page's pixel in the box or the colours are others.
  function ready() {
    var s = st3(), g = s.geo, b = host.bars(), p = ctx.panes()[0], T = g.ticks, k, key, a, was = kept, F, log, lo, M, B, v;
    if (!g.ok || !b || !p || !b.groups.length || b.groups.length !== s.G.C || !(s.L.fit > 0) || !(G() || footOnly())) { solids = null; return false; }
    key = no + "|" + s.L.fit.toFixed(3) + "|" + p.mode + "|" + g.mode;
    if (solids && key === made && geo0 === g && kept.pal === s.pal) return true;
    made = key; geo0 = g; kept = { pal: s.pal };
    F = ctx.scaleOf(p); log = p.mode === "log"; lo = T.lo;
    if (log && !(lo > 0)) { lo = Infinity; for (k = 0; k < s.G.C; k++) { v = s.G.K ? s.G.K.l[k] : s.G.z[k]; if (v > 0 && v < lo) lo = v; } lo = lo < Infinity ? lo / 2 : T.hi / 1000; }
    var knots = ed3Knots(b.groups, -g.X / 2, g.cw), many = b.groups[b.groups.length - 1][1] - b.groups[0][0] + 1 > b.groups.length * 1.5;
    M = ed3Map({ knots: knots, X: g.X, s: s.L.fit, lo: lo, hi: T.hi, f: F.f, g: F.g, y0: g.y0, ky: g.ky, bent: log });
    B = drawn.bars(g, s.G);
    solids = []; a = G() ? list() : [];
    for (k = 0; k < a.length; k++) {
      var it = a[k];
      if (it.own || it.off || it.wait) continue;
      solids.push(ei3Solid(record(over(it, { R: over(it.R, { handles: null }) }), M, null), { M: M, B: B, cells: s.G.C, many: many, wall: !!it.R.vp || it.spec.type === "fut_liq", marks: marked(it.R) || it.ext }));
    }
    for (k = 0; k < storeys.length; k++) storey(storeys[k], g, s, knots, many);
    price.B = B;
    return !!was;
  }
  function storey(s, g, st, knots, many) {
    var it = s.it, R = it.R, ky = s.h / (s.max - s.min), foot = g.yLo - s.down - s.h, y0 = s.min - foot / ky, M, P, up = [], k, pal = ctx.pal(), h = H(), bg = pal.bgC || h.rgb(pal.bg), pv = NaN, S = ctx.src(), K = host.bars();
    s.foot = foot; s.top = foot + s.h;
    M = ed3Map({ knots: knots, X: g.X, s: st.L.fit, lo: s.min, hi: s.max, f: ei3Same, g: ei3Same, y0: y0, ky: ky });
    function mix(c, t) { return [c[0] + (bg[0] - c[0]) * t, c[1] + (bg[1] - c[1]) * t, c[2] + (bg[2] - c[2]) * t, 1]; }
    s.bars = null; s.solid = null;
    if (it.wait) return;
    if (s.vals) {
      s.bars = [];
      for (k = 0; k < s.vals.length; k++) {
        var v = s.vals[k], col, z0 = Math.max(s.min, Math.min(s.max, 0)), z1 = Math.max(s.min, Math.min(s.max, v)), a = (Math.min(z0, z1) - y0) * ky, b = (Math.max(z0, z1) - y0) * ky;
        if (!ei3Ok(v) || (R.vol && !(v > 0))) { s.bars.push(null); if (ei3Ok(v)) pv = v; continue; }
        if (R.vol) col = mix(up4(K, k, S) ? pal.riseC : pal.fallC, 0.45);
        else {
          var kind = R.histCol ? R.histCol[K.groups[k][1]] : R.histDiff ? (pv === pv && v < pv ? 2 : 0) : (v >= 0 ? 0 : 2) + (pv === pv && Math.abs(v) < Math.abs(pv) ? 1 : 0);
          col = mix(kind === 4 ? pal.mutedC : kind > 1 ? pal.fallC : pal.riseC, kind === 4 ? 0.4 : kind % 2 ? 0.6 : 0.2);
        }
        pv = v;
        if (b - a < 0.004) b = a + 0.004;
        s.bars.push({ a: g.colX[k] - g.cw * 0.36, b: g.colX[k] + g.cw * 0.36, lo: a, hi: b, col: shades(col, h), cut: R.vol && v > s.cut });
      }
    }
    P = { price: false, ind: over(it, { R: over(R, { hist: null, vol: false, handles: null }) }), key: it.spec.id, F: { f: ei3Same, g: ei3Same }, mode: "normal", top: 0, h: M.H, min: s.min, max: s.max, ticks: [], labels: [] };
    s.B = { n: st.G.C, x0: -g.X / 2, w: g.cw, body: function (j) { return s.bars ? s.bars[j] : null; } };
    s.solid = ei3Solid(it.foot ? [] : record(P.ind, M, P), { M: M, B: s.B, cells: st.G.C, many: many, marks: marked(R) || it.ext, storey: true });
  }
  // Whether candle k closed higher: as its body on the flat chart, or against the candle before where there are closes alone.
  function up4(K, k, S) { return S.hasOHLC ? K.c[k] >= K.o[k] : !k || K.c[k] >= K.c[k - 1]; }
  // The five faces of a bar: towards the reader, to the side, on top, underneath, and its edge.
  function shades(c, h) {
    function f(m) { return h.rgba(m < 1 ? [c[0] * m, c[1] * m, c[2] * m, 1] : [c[0] + (255 - c[0]) * (m - 1), c[1] + (255 - c[1]) * (m - 1), c[2] + (255 - c[2]) * (m - 1), 1], 1); }
    return [f(1), f(0.86), f(1.16), f(0.76)];
  }

  // ---- painting ----
  function open() { return !!V() && host.price() && (any() || storeys.length > 0) && ready(); }
  // How see-through the ribbons are: with many of them the candles must still be what one sees first.
  function thin(l) { var n = 0, k; for (k = 0; k < l.length; k++) n += l[k].sheets.length ? Math.min(3, l[k].sheets.length) : 0; return Math.max(0.05, Math.min(0.2, 0.7 / Math.max(1, n))); }
  function face(c, p, col) { c.beginPath(); for (var k = 0; k < 4; k++) { var q = ed3Show(C, p[k][0], p[k][1], p[k][2]); if (k) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); } c.closePath(); if (col) { c.fillStyle = col; c.fill(); } }
  function bar(c, b, z) {
    var zf = C.pz >= 0 ? z : -z, k;
    if (C.py > b.hi) face(c, [[b.a, b.hi, -z], [b.b, b.hi, -z], [b.b, b.hi, z], [b.a, b.hi, z]], b.col[2]);
    else if (C.py < b.lo) face(c, [[b.a, b.lo, -z], [b.b, b.lo, -z], [b.b, b.lo, z], [b.a, b.lo, z]], b.col[3]);
    if (C.px > b.b) face(c, [[b.b, b.lo, -z], [b.b, b.hi, -z], [b.b, b.hi, z], [b.b, b.lo, z]], b.col[1]);
    else if (C.px < b.a) face(c, [[b.a, b.lo, -z], [b.a, b.hi, -z], [b.a, b.hi, z], [b.a, b.lo, z]], b.col[1]);
    if (Math.abs(C.pz) > z) face(c, [[b.a, b.lo, zf], [b.b, b.lo, zf], [b.b, b.hi, zf], [b.a, b.hi, zf]], b.col[0]);
    // Volume far over the rest is drawn cut, with two gaps near its top, as on the flat chart.
    for (k = 1; b.cut && k < 3; k++) { var y = b.hi - (b.hi - b.lo) * 0.07 * k; face(c, [[b.a, y, zf], [b.b, y, zf], [b.b, y - (b.hi - b.lo) * 0.03, zf], [b.a, y - (b.hi - b.lo) * 0.03, zf]], ctx.pal().bg); }
  }
  // A storey: its floor, its two far walls with a line at each figure, and what stands in it.
  function drawStorey(c, s, st) {
    var g = st.geo, X = g.X / 2, Z = g.Z / 2, xf = C.px < 0 ? X : -X, zf = C.pz < 0 ? Z : -Z, pal = st.pal, k, p, order = [];
    c.lineWidth = 1;
    if (C.py >= s.foot) { face(c, [[-X, s.foot, -Z], [X, s.foot, -Z], [X, s.foot, Z], [-X, s.foot, Z]], pal.floor); c.strokeStyle = pal.lineS; c.stroke(); }
    face(c, [[xf, s.foot, -Z], [xf, s.foot, Z], [xf, s.top, Z], [xf, s.top, -Z]], pal.wall);
    face(c, [[-X, s.foot, zf], [X, s.foot, zf], [X, s.top, zf], [-X, s.top, zf]], pal.wall);
    c.beginPath();
    for (k = 0; k < s.ticks.length; k++) {
      var y = s.foot + (s.ticks[k].v - s.min) / (s.max - s.min) * s.h;
      p = ed3Show(C, xf, y, -zf); c.moveTo(p[0], p[1]); p = ed3Show(C, xf, y, zf); c.lineTo(p[0], p[1]); p = ed3Show(C, -xf, y, zf); c.lineTo(p[0], p[1]);
    }
    c.strokeStyle = pal.grid; c.stroke();
    c.beginPath();
    var e = [[xf, -zf], [xf, zf], [-xf, zf]];
    for (k = 0; k < 3; k++) { p = ed3Show(C, e[k][0], s.foot, e[k][1]); c.moveTo(p[0], p[1]); p = ed3Show(C, e[k][0], s.top, e[k][1]); c.lineTo(p[0], p[1]); }
    c.strokeStyle = pal.lineS; c.stroke();
    if (!s.solid) return;
    s.paint.first(c, C, g.Z, [s.solid], s.B, { fill: 0.24, halo: s.bars ? pal.halo : "" });
    for (k = 0; k < g.colX.length; k++) order.push(k);
    order.sort(function (a, b) { return Math.abs(g.colX[b] - C.px) - Math.abs(g.colX[a] - C.px); });
    for (k = 0; k < order.length; k++) { s.paint.cell(c, order[k], 0); if (s.bars && s.bars[order[k]]) bar(c, s.bars[order[k]], g.Z * 0.42); s.paint.cell(c, order[k], 1); }
    s.paint.last(c);
    if (C.py < s.foot) { face(c, [[-X, s.foot, -Z], [X, s.foot, -Z], [X, s.foot, Z], [-X, s.foot, Z]], ""); c.lineWidth = 1; c.strokeStyle = pal.lineS; c.stroke(); }
  }
  // The storeys, the farthest from the camera's height first.
  function below(c) {
    if (!open()) return;
    var st = st3(), l = storeys.slice(), k;
    C = st.CAM;
    l.sort(function (a, b) { return Math.abs(C.py - (b.foot + b.top) / 2) - Math.abs(C.py - (a.foot + a.top) / 2); });
    for (k = 0; k < l.length; k++) drawStorey(c, l[k], st);
  }
  var on = false; // the indicators are in the picture being painted
  function first(c) {
    on = !c.ask && open();
    if (on) { var s = st3(); C = s.CAM; price.first(c, C, s.geo.Z, solids, price.B, { fill: thin(solids), halo: s.geo.mode === "candles" ? "" : s.pal.halo }); }
    drawn.layer.first(c);
  }
  function cell(c, j, when) {
    var a = on ? price.cell(c, j, when) : NaN, b = drawn.layer.cell(c, j, when);
    return a < b || b !== b ? a : b;
  }
  function last(c) { if (on) price.last(c); drawn.layer.last(c); }
  function words(c) {
    var k, j, o, p, room = [], turned, all;
    if (on) {
      turned = C.m[0] < 0; all = solids.concat(storeys.map(function (s) { return s.solid; }));
      if (pic) names(c, room);
      for (k = 0; k < all.length; k++) for (j = 0; all[k] && j < all[k].words.length; j++) {
        o = all[k].words[j]; p = ed3Show(C, o.at[0], o.at[1], price.near());
        drawn.write(c, o.w, p[0] + (turned ? -o.dx : o.dx), p[1] + o.dy, turned ? (o.align === "left" ? "right" : o.align === "right" ? "left" : o.align) : o.align, o.base, room, room.length);
      }
    }
    drawn.layer.words(c);
    if (!c.ask) place();
  }
  // Over the picture: the candle picked out, followed down through the storeys.
  function overlay(c, d) {
    var did = drawn.layer.over(c, d), s = st3(), k, p, z;
    if (!later && any()) later = ctx.later(clear, 0);
    if (!storeys.length || s.hover < 0 || s.hover >= s.G.C || !open()) return did;
    C = s.CAM; z = s.geo.Z * 0.42 * (C.pz >= 0 ? 1 : -1);
    c.setTransform(d, 0, 0, d, 0, 0);
    for (k = 0; k < storeys.length; k++) { c.beginPath(); p = ed3Show(C, s.geo.colX[s.hover], storeys[k].foot, z); c.moveTo(p[0], p[1]); p = ed3Show(C, s.geo.colX[s.hover], storeys[k].top, z); c.lineTo(p[0], p[1]); c.lineWidth = 1.5; c.strokeStyle = s.pal.accent; c.stroke(); }
    return true;
  }
  // The candle over a point of a storey; -1 beside them, and where they are seen nearly edge on.
  function pick(x, y) {
    var s = st3(), q, g = s.geo, k;
    if (!storeys.length || !s.CAM || Math.abs(s.CAM.m[8]) < 0.2) return -1;
    q = ed3Meet(s.CAM, x, y, 0);
    if (!q || Math.abs(q[0]) > g.X / 2) return -1;
    for (k = 0; k < storeys.length; k++) if (q[1] <= storeys[k].top && q[1] >= storeys[k].foot) return Math.max(0, Math.min(s.G.C - 1, g.mode === "candles" ? Math.floor((q[0] + g.X / 2) / g.cw) : Math.round((q[0] - g.colX[0]) / g.cw)));
    return -1;
  }

  // ---- the names ----
  // The flat chart's own legend, shown over the 3D view: the price's indicators at the top left, a storey's name in its corner.
  function boxes() { var a = ctx.stage.childNodes, k; for (k = 0; k < a.length; k++) if (/(^| )ec-legends( |$)/.test(a[k].className || "")) return a[k].childNodes; return []; }
  // Where a storey's name stands, on the drawing: the upper corner farthest to the left, pushed down past y.
  function corner(s, y) {
    var g = st3().geo, k, p, best = null;
    for (k = 0; k < 4; k++) { p = ed3Show(C, (k & 1 ? 0.5 : -0.5) * g.X, s.top, (k & 2 ? 0.5 : -0.5) * g.Z); if (!best || p[0] < best[0]) best = p; }
    return [Math.max(4, Math.min(best[0] + 6, st3().L.W * 0.6)), Math.max(y, best[1] + 2)];
  }
  function place() {
    var show = !!V() && host.price() && any() && !!st3().CAM && st3().geo.ok, b, panes = ctx.panes(), o, k, j, y, q, x, st, row;
    ctx.root.classList[show ? "add" : "remove"]("ec-3i");
    if (!show) return;
    C = st3().CAM; b = boxes(); o = drawn.shift(); y = 4;
    for (k = 0; k < panes.length && k < b.length; k++) if (panes[k].price) {
      // Its first row, the market and its prices, is out of sight: the 3D view has a title and a readout.
      row = b[k].childNodes;
      set(b[k], 8, o.y + y - (row[0] ? row[0].offsetHeight || 17 : 0));
      for (j = 1; j < row.length; j++) y += row[j].offsetHeight || 17;
    }
    for (q = 0; q < 2; q++) for (k = 0; k < panes.length && k < b.length; k++) {
      if (panes[k].price || b[k].hidden) continue;
      for (j = 0, st = null; j < storeys.length; j++) if (storeys[j].it.spec.id === panes[k].key) st = storeys[j];
      // One that has no room for a storey of its own keeps its name and its figures, fainter, under the price's.
      if (!st === !!q) continue;
      b[k].style.opacity = st ? "" : "0.65";
      x = st && st.top !== undefined ? corner(st, y) : [8, y];
      set(b[k], o.x + x[0], o.y + x[1]);
      y = x[1] + (b[k].offsetHeight || 17);
    }
  }
  // The readout lies under the names: one that would stand on it is out of sight while it is there.
  var later = 0;
  function clear() {
    var t = V() && V()._parts.tip, b = boxes(), k, q, p, on;
    later = 0;
    if (!t) return;
    q = t.hidden ? null : t.getBoundingClientRect();
    for (k = 0; k < b.length; k++) { p = q && b[k].getBoundingClientRect(); on = !!q && p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom; p = on ? "hidden" : ""; if ((b[k].style.visibility || "") !== p) b[k].style.visibility = p; }
  }
  // Back where the flat chart has them, which sets their height only when its panes change (relayout() in src/chart-engine.js).
  function home() {
    var b = boxes(), p = ctx.panes(), k;
    for (k = 0; k < b.length; k++) { b[k].style.left = b[k].style.opacity = b[k].style.visibility = ""; if (p[k]) b[k].style.top = Math.round(p[k].top + (p[k].price ? 6 : 4)) + "px"; }
  }
  function set(el, x, y) { x = Math.round(x) + "px"; y = Math.round(y) + "px"; if (el.style.left !== x) el.style.left = x; if (el.style.top !== y) el.style.top = y; }
  // In a saved picture, where the page's own legend is not: each name in its indicator's colour.
  function names(c, room) {
    var a = list(), s = st3(), f = "600 11px " + s.pal.font, x = 8, y = 12, k, j, w, t, st;
    function col(it) { for (var q = 0; q < it.R.lines.length; q++) if (!it.R.lines[q].nolg) return ctx.indColor(it, q); return s.pal.muted; }
    for (k = 0; k < a.length; k++) {
      if (a[k].off || (ctx.paneMaxed() && a[k].own && ctx.paneMaxed() !== a[k].spec.id)) continue;
      for (j = 0, st = null; j < storeys.length; j++) if (storeys[j].it.spec.id === a[k].spec.id) st = storeys[j];
      if (st) continue;
      t = nameOf(a[k]); w = drawn.measure(t, f);
      if (x > 8 && x + w > s.L.W - 8) { x = 8; y += 15; }
      drawn.write(c, { text: t, font: f, col: col(a[k]) }, x, y, "left", "middle", room, room.length);
      x += w + 12;
    }
    for (j = 0; j < storeys.length; j++) if (!storeys[j].it.foot) { t = corner(storeys[j], y + 8); y = t[1]; drawn.write(c, { text: nameOf(storeys[j].it), font: f, col: col(storeys[j].it) }, t[0], y + 8, "left", "middle", room, room.length); }
  }
  function nameOf(it) { return it.R.vol ? ctx.W().volS : ctx.indName(it); }
  // An indicator's first figures at a bar, as its legend writes them.
  function figures(it, i, j) {
    var R = it.R, t = [], k, v;
    if (R.vol) { v = ei3Sums(ctx.src().v, [host.bars().groups[j]])[0]; return v === v ? H().compact(v, ctx.o().locale) : ""; }
    for (k = 0; k < R.lines.length; k++) if (!R.lines[k].nolg && ei3Ok(R.lines[k].a[i])) t.push(ctx.indText(it, R.lines[k].a[i]));
    if (R.text) { v = R.text(i, it, ctx.W(), function (x) { return ctx.indText(it, x); }); if (v) t.push(v); }
    if (R.hist && ei3Ok(R.hist[i])) t.push(ctx.indText(it, R.hist[i]));
    return t.slice(0, 3).join(" \u00b7 ") + (t.length > 3 ? " \u2026" : "");
  }
  // The readout's rows: the first few with a figure there, and how many more there are; the names over the chart have the figures of all.
  function rows(j) {
    var a = any() ? list() : [], b = host.bars(), out = [], k, t, more = 0, i, most = (ctx.stage.clientWidth || 640) < 520 ? EI3_ROWS / 2 : EI3_ROWS;
    if (!b || !b.groups[j]) return out;
    i = b.groups[j][1];
    // The strip's own row does not count among those of the indicators.
    if (storeys.length && storeys[0].it.foot && (t = figures(FOOT, i, j))) { out.push([nameOf(FOOT), t]); most++; }
    for (k = 0; k < a.length; k++) {
      if (a[k].off || a[k].wait || !(t = figures(a[k], i, j))) continue;
      if (out.length < most) out.push([nameOf(a[k]), t]); else more++;
    }
    if (more) out.push([ctx.W().indicators, "+" + H().fmtNum(more, 0, ctx.o().locale)]);
    return out;
  }
  // The names' figures are those of the candle picked out, else the newest bar's.
  function hovered(j) {
    var g = G(), b = host.bars(), k, x, v, p = ctx.panes(), i;
    drawn.layer.hover(j);
    if (!g || !host.price() || !any() || !b || ctx.D() !== ctx.src()) return;
    i = b.groups[j] ? b.groups[j][1] : -1;
    if (geo0) drawn.within(ed3Map({ knots: ed3Knots(b.groups, 0, 1), X: b.groups.length, s: 8, lo: 0, hi: 1, f: ei3Same, g: ei3Same, y0: 0, ky: 9 }), EI3_UNIT, g.say, i);
    // A candle of several bars has their volume together.
    x = boxes();
    for (k = 0; i >= 0 && k < p.length && k < x.length; k++) if (p[k].ind && p[k].ind.R.vol && b.groups[j][1] > b.groups[j][0]) {
      v = x[k].childNodes[0].childNodes[0]; v = v && v.childNodes; v = v && find(v);
      if (v) v.ecT = v.textContent = figures(p[k].ind, i, j);
    }
  }
  function find(l) { for (var k = 0; k < l.length; k++) if (/(^| )ec-lg-v( |$)/.test(l[k].className || "")) return l[k]; return null; }

  // ---- a bar asked for (the start of an anchored average, the ends of a range) ----
  function waits() { return ctx.ask("busy").length > 0; }
  function aim(i, key) { return drawn.within(ed3Map({ knots: ed3Knots(host.bars().groups, 0, 1), X: 1, s: 8, lo: 0, hi: 1, f: ei3Same, g: ei3Same, y0: 0, ky: 9 }), EI3_UNIT, function () { return ctx.ask("key", { key: key }).length > 0; }, i); }
  function tap(pt, touch) {
    if (host.price() && G() && waits()) { var i = drawn.barAt(pt); if (i >= 0) { aim(i, "Enter"); return true; } }
    return drawn.layer.tap(pt, touch);
  }
  function key(e) {
    if (host.price() && G() && !e.altKey && !e.ctrlKey && !e.metaKey && waits() && (e.key === "Enter" || e.key === " ")) {
      var j = st3().hover, b = host.bars();
      aim(b.groups[j] ? b.groups[j][1] : b.groups[b.groups.length - 1][1], "Enter");
      return true;
    }
    return e.key === "Escape" ? step() : drawn.layer.key(e);
  }
  // Escape lets go of one thing at a time: the bar asked for, the drawings' own, then one pane shown alone.
  function step() {
    if (waits() && ctx.ask("key", { key: "Escape" }).length) return true;
    if (drawn.step()) return true;
    return !!ctx.paneMaxed() && host.price() && ctx.ask("key", { key: "Escape" }).length > 0;
  }

  var layer = {}, n;
  for (n in drawn.layer) layer[n] = drawn.layer[n];
  layer.first = first; layer.cell = cell; layer.last = last; layer.words = words; layer.over = overlay; layer.below = below; layer.pick = pick; layer.hover = hovered; layer.tap = tap; layer.key = key;
  layer.cursor = function (pt) { return host.price() && G() && waits() ? (drawn.barAt(pt) >= 0 ? "e3-aim" : "") : drawn.layer.cursor(pt); };
  layer.pic = function (x) { pic = x; drawn.layer.pic(x); };
  return {
    layer: layer, plan: plan, rows: rows, place: place, step: step,
    // The panes of the flat chart changed since the storeys were made: one is shown alone, or has another height.
    moved: function () { return any() && host.price() && planned !== panesNow(); },
    sig: function () {
      var a = ctx.inds(), s = [], k, foot = footed() ? "|foot" + (G() ? 1 : 0) : "";
      if (!a.length) return foot && foot + ctx.dataVer();
      for (k = 0; k < a.length; k++) s.push(a[k].spec.key, a[k].spec.id, a[k].off ? 1 : 0, a[k].wait ? 1 : 0, JSON.stringify([a[k].spec.color, a[k].spec.colors, a[k].spec.widths, a[k].spec.dashes]), a[k].R.futV || "");
      return "|" + ctx.dataVer() + "|" + panesNow() + "|" + ctx.o().scale + foot + "|" + s.join(",");
    },
    off: function () { if (later) { ctx.unlater(later); later = 0; } solids = null; storeys = []; kept = {}; own = {}; geo0 = null; ctx.root.classList.remove("ec-3i"); home(); },
    // For the tests.
    _of: function () { return { solids: solids, storeys: storeys, left: left }; }
  };
}

export { ei3Make, ei3Thin, ei3Strips, ei3Sums, ei3Room, ei3Heights, ei3Foot, ei3Solid, ei3Painter, EI3_FAR };
