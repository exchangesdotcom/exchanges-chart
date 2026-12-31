// A video of a chart (31 December 2026; docs/areas/charts/video.md): what the video shows, its pictures and the window where it is made.
// scripts/build.mjs wraps this file, with src/video-file.js (the file itself) and src/chart-mark.js, as public/chartvideo.js (window.EXVD),
// which public/chartdoors.js (video()) fetches at the first press on "Video" or "Save video": no page pays for it before.
// It knows no page: evoOpen(x) is handed all it needs, for the developers' library (src/chart-lib-video.js) and the widgets have it too. Plain ES5, no words of its
// own (public/videowords.js), nothing touches window or document when the file is loaded.
//
//   evoOpen(x) opens the window and returns { close(focus), box() }. x:
//     ctx, api, own     a price chart: its add-on's parts, its handle, and echOf(api) of src/chart-share.js (the second chart, bare pictures)
//     solid             or one of the site's other 3D charts, its handle
//     lib               { make3: e3Create, view: evAddon, fits: eoFits }
//                       (lib.foot: false where the 3D chart has no strip of volume; make3 and view may be missing where 3D is not to be had)
//     words, ec         the words of public/videowords.js or evwWords(); the charts' own (the Share window's among them)
//     frame             { saves(win), allowed(doc, name) } of src/chart-share.js, for a chart that may stand in a frame on another page
//     credit(code)      the sources of the page's bars of minutes, for "Play the last session"; left out: those of the chart
//     back, picture     the button pressed, for the focus; a function that opens the Share window, or null
//
// How a video comes about. A second chart is laid out out of sight for the video's own size and kept for all its pictures; the reader's
// chart is never touched. evoScene() makes it and answers with { n, draw(i) }: picture i of n, painted on a canvas of the video's size with the
// name, the days, the price, the sources and the mark. The preview is the same scene with fewer dots, so what is seen is what is made.
//   turn, sway          the 3D chart with its camera moved (setView)
//   play, race, session, from, trade     time goes on: the second chart replays (its own replay, whose rule is that nothing of a later
//                       day shows), over the whole period's width; in 3D by view3d._run (src/chart-view3d.js). The price axis glides
//                       (evoAxis()) and knows at each moment the prices up to then and no more.
import { ECM_W, ECM_H, ecmDraw } from "./chart-mark.js";
import { evfWays, evfMake } from "./video-file.js";

// w, h: the video's dots; s: dots to one px of the chart's own, which settles how large its words are (a video 1080 wide is seen some 390 px wide on
// a phone); m: what is kept free at the top, the right, the foot and the left, in those px: the apps lay their buttons over tall videos there.
var EVO_SHAPES = {
  tall: { w: 1080, h: 1920, s: 2.6, m: [66, 36, 122, 36] },
  square: { w: 1080, h: 1080, s: 2.5, m: [14, 14, 13, 14] },
  wide: { w: 1920, h: 1080, s: 2.25, m: [16, 20, 14, 20] }
};
var EVO_FPS = 30, EVO_TIMES = [6, 10, 15, 30];
var EVO_PLAYS = { play: 1, race: 1, session: 1, from: 1, trade: 1 };

function evoOk(x) { return typeof x === "number" && isFinite(x); }
function evoClamp(x, a, b) { return x < a ? a : x > b ? b : x; }

// ---- the movements ----
// From 0 to 1 with a soft start and end, at an even pace between.
function evoEase(u) {
  var r = 0.12;
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  return u < r ? u * u / (2 * r * (1 - r)) : u > 1 - r ? 1 - (1 - u) * (1 - u) / (2 * r * (1 - r)) : (u - r / 2) / (1 - r);
}
// The camera of picture i of n. Both ways end one step before where they began, so that the video joins itself.
function evoView(kind, v, i, n) {
  var a = 2 * Math.PI * i / n;
  return kind === "turn" ? { yaw: v.yaw + a, pitch: v.pitch, zoom: 1 } : { yaw: v.yaw + 0.42 * Math.sin(a), pitch: evoClamp(v.pitch + 0.1 * Math.sin(2 * a), -1.4, 1.4), zoom: 1 };
}
// The last bar to be seen in each of n pictures: from bar a to bar b, standing still for some time at both ends.
function evoSteps(a, b, n, still0, still1) {
  var out = [], i, go = Math.max(1, n - 1 - still0 - still1);
  for (i = 0; i < n; i++) out.push(a + Math.floor((b - a) * evoEase((i - still0) / go) + 1e-6));
  return out;
}
// The price axis of each picture, [low, high]. at: evoSteps(); lo(i), hi(i): the least and the greatest up to bar i, which only widen; least: the
// smallest span; up, down: the parts of the axis kept free. It follows softly, and never leaves out what is to be seen.
function evoAxis(at, lo, hi, least, up, down) {
  var out = [], a = NaN, b = NaN, i, l, h, k, m;
  for (i = 0; i < at.length; i++) {
    l = lo(at[i]); h = hi(at[i]);
    if (h - l < least) { m = (h + l) / 2; l = m - least / 2; h = m + least / 2; }
    k = (h - l) / Math.max(0.2, 1 - up - down);
    if (i && at[i] === at[i - 1] && Math.abs(l - k * down - a) + Math.abs(h + k * up - b) < k * 1e-4) { out.push([a, b]); continue; }
    a = i ? a + (l - k * down - a) * 0.16 : l - k * down;
    b = i ? b + (h + k * up - b) * 0.16 : h + k * up;
    a = Math.min(a, l - k * 0.012); b = Math.max(b, h + k * 0.012);
    out.push([a, b]);
  }
  return out;
}
// The first and the last bar of the last trading day in times t: the day of the zone, or the last 24 hours (all: a market that never closes).
function evoSession(t, n, zone, all) {
  var a = n - 1, f, d;
  if (all) { while (a > 0 && t[a - 1] > t[n - 1] - 864e5) a--; return [a, n - 1]; }
  try { f = new Intl.DateTimeFormat("en-CA", { timeZone: zone || "UTC", year: "numeric", month: "2-digit", day: "2-digit" }); } catch (e) { f = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC" }); }
  d = f.format(new Date(t[n - 1]));
  while (a > 0 && f.format(new Date(t[a - 1])) === d) a--;
  return [a, n - 1];
}

// ---- what there is to choose ----
function evoFlat(x) { var c = x.ctx; return c.src().n === c.D().n; } // not made of bricks, which have no bar for each time
// The bars in view: [first, last].
function evoSeen(ctx) {
  var v = ctx.view(), n = ctx.D().n;
  return [evoClamp(Math.ceil(v.from - 0.5 + 1e-6) , 0, n - 1), evoClamp(Math.floor(v.to + 0.5 - 1e-6), 0, n - 1)];
}
function evoSolid(x) { var V = x.api && x.api.view3d; return !x.ctx || !!(V && V.isOpen()) || (!!x.lib.fits && x.lib.fits(x.ctx, x.api, false)); }
// The bars of minutes that a session is made of: "" for the chart's own, else the interval to ask the page's feed for; null where there are none.
function evoMinutes(x) {
  var c = x.ctx, f = c.o().fetched, k, want = ["5", "15", "30", "60"];
  if (c.src().step < 0.5 * 864e5 && c.D().n > 12) return "";
  if (!f || typeof f.load !== "function" || !f.intervals) return null;
  for (k = 0; k < want.length; k++) if (f.intervals.indexOf(want[k]) >= 0) return want[k];
  return null;
}
function evoTrades(ctx) { return ctx.page().markers.filter(function (m) { return (m.side === "buy" || m.side === "sell") && evoOk(m.t); }); }
// The bars around a trade: a third of its length before and after, and at least six.
function evoAround(ctx) {
  var M = evoTrades(ctx).map(function (m) { return Math.round(ctx.indexAtTime(m.t)); }).sort(function (a, b) { return a - b; }), n = ctx.D().n, a = M[0], b = M[M.length - 1], q = Math.max(6, Math.round((b - a) / 3));
  return [Math.max(0, a - q), Math.min(n - 1, b + q), Math.max(0, a - Math.max(2, Math.round(q / 2)))];
}
// Where "Play from here" begins at first: at the last point of the drawing that ends last and leaves some bars to play.
function evoHere(ctx, seen) {
  var at = -1, last = seen[1] - Math.max(3, Math.round((seen[1] - seen[0]) * 0.08));
  ctx.drawList().forEach(function (d) { (d.points || []).forEach(function (p) { if (evoOk(p.t)) { var i = Math.round(ctx.indexAtTime(p.t)); if (i <= last && i > seen[0] + 2) at = Math.max(at, i); } }); });
  return at > 0 ? at : Math.round((seen[0] + seen[1]) / 2);
}
function evoKinds(x) {
  var out = [], c = x.ctx, s, many;
  if (c && evoTrades(c).length && evoFlat(x)) out.push("trade");
  if (evoSolid(x)) out.push("turn", "sway");
  if (!c || !evoFlat(x)) return out;
  s = evoSeen(c); many = s[1] - s[0];
  if (c.compares().length) { if (many >= 5) out.push("race"); return out; }
  if (many >= 5) out.push("play");
  if (many >= 9 && c.drawList().length) out.push("from");
  if (evoMinutes(x) !== null) out.push("session");
  return out;
}

// ---- the words of a picture ----
function evoWords(text, lang) {
  var out = [], s;
  try { if (window.Intl && Intl.Segmenter) { s = new Intl.Segmenter(lang || "en", { granularity: "word" }).segment(text)[Symbol.iterator](); for (var r = s.next(); !r.done; r = s.next()) { if (out.length && (/^[\s.,;:!?)\]\u00b7\u3001\u3002\uff09\uff0c]+$/.test(r.value.segment) || /[(\[\u2019'\/.-]$/.test(out[out.length - 1]))) out[out.length - 1] += r.value.segment; else out.push(r.value.segment); } return out; } } catch (e) { /* at spaces */ }
  return String(text).match(/\S+\s*|\s+/g) || [];
}
function evoWrap(c, text, max, most, lang) {
  var bits = evoWords(String(text || "").slice(0, 2000), lang), out = [], line = "", k;
  for (k = 0; k < bits.length; k++) if (!line || c.measureText((line + bits[k]).trim()).width <= max) line += bits[k]; else { out.push(line.trim()); line = bits[k]; }
  if (line.trim()) out.push(line.trim());
  if (out.length > most) { out.length = most; out[most - 1] = evoFit(c, out[most - 1] + "\u2026", max); }
  return out;
}
function evoFit(c, t, max) {
  t = String(t).slice(0, 300);
  if (c.measureText(t).width <= max) return t;
  t = t.replace(/\u2026$/, "");
  while (t.length > 1 && c.measureText(t + "\u2026").width > max) t = t.slice(0, -1);
  return t + "\u2026";
}

// ---- a scene ----
// c: the choice { kind, shape, sec, dark, draws, flat, from }; k: the part of the video's dots that it has (1, or less for the preview).
// done(scene, or null when the prices of a session could not be had). scene: { n, w, h, canvas, draw(i), end() }.
function evoScene(x, c, k, done) {
  var S = EVO_SHAPES[c.shape], sc = S.s * k, W = Math.round(S.w * k), H = Math.round(S.h * k), n = c.sec * EVO_FPS, doc = x.doc, win = x.win, lang = doc.documentElement.getAttribute("lang") || "en";
  var wide = Math.round(S.w / S.s), high = Math.round(S.h / S.s), ends = [], over = false, plays = !!EVO_PLAYS[c.kind];
  var cv = doc.createElement("canvas"), g = null, P = null, foot = null, box = null, rtl = win.getComputedStyle(x.root).direction === "rtl";
  function end() { if (over) return; over = true; for (var j = ends.length - 1; j >= 0; j--) try { ends[j](); } catch (e) { /* gone */ } cv.width = cv.height = 0; }
  function font(px, weight) { return weight + " " + (px * sc).toFixed(2) + "px " + P.font; }

  // The room of the chart: between the lines at the top and the sources at the foot.
  function lay(credit, rows) {
    var c0 = doc.createElement("canvas").getContext("2d"), mark = c.shape === "wide" ? 17 : 18, mw = ECM_W / ECM_H * mark, full = wide - S.m[1] - S.m[3], lines, beside = c.shape === "wide", px = 9.5;
    P = P || { font: "sans-serif" };
    c0.font = weightless(px);
    lines = credit ? evoWrap(c0, credit, beside ? full - mw - 24 : full, beside ? 2 : c.shape === "tall" ? 4 : 3, lang) : [];
    foot = { mark: mark, mw: mw, lines: lines, beside: beside, px: px, h: beside ? 32 : mark + 13 + lines.length * 12.5 };
    box = { x: S.m[3], y: S.m[0] + rows, w: full, h: Math.floor(high - S.m[0] - rows - S.m[2] - foot.h) };
  }
  function weightless(px) { return "500 " + px + "px " + (P && P.font || "sans-serif"); }

  // t: { name (one line, or more in a list), small (its letters), under, price, pct, up, rows: [[name, colour, text, up]] }
  function top(t) {
    var a = S.m[3] * sc, b = (wide - S.m[1]) * sc, x0 = rtl ? b : a, x1 = rtl ? a : b, y = S.m[0] * sc, used = 0, used2 = 0, j, names = [].concat(t.name), r;
    g.textBaseline = "alphabetic";
    g.direction = "ltr";
    g.textAlign = rtl ? "left" : "right";
    if (t.price) { g.font = font(20, 700); g.fillStyle = P.ink; g.fillText(t.price, x1, y + 19 * sc); used = g.measureText(t.price).width; }
    if (t.pct) { g.font = font(14.5, 700); g.fillStyle = t.up ? P.rise : P.fall; g.fillText(t.pct, x1, y + 37 * sc); used2 = g.measureText(t.pct).width + 10 * sc; }
    if (used) used += 12 * sc;
    g.direction = rtl ? "rtl" : "ltr"; g.textAlign = rtl ? "right" : "left";
    for (j = 0; j < names.length; j++) { g.font = font(t.small ? 16 : 20, 700); g.fillStyle = P.ink; g.fillText(evoFit(g, names[j], b - a - used), x0, y + (t.small ? 17 : 19) * sc + j * 20 * sc); }
    if (t.under) { g.font = font(12.5, 500); g.fillStyle = P.muted; g.fillText(evoFit(g, t.under, b - a - used2), x0, y + 37 * sc); }
    for (j = 0; t.rows && j < t.rows.length; j++) {
      r = t.rows[j]; y = (S.m[0] + 57 + j * 19) * sc;
      g.fillStyle = r[1]; g.beginPath(); g.arc(rtl ? b - 5 * sc : a + 5 * sc, y - 4.5 * sc, 4.5 * sc, 0, 7); g.fill();
      g.direction = "ltr"; g.textAlign = rtl ? "left" : "right"; g.font = font(14, 700); g.fillStyle = r[3] ? P.rise : P.fall; g.fillText(r[2], x1, y); used = g.measureText(r[2]).width + 10 * sc;
      g.direction = rtl ? "rtl" : "ltr"; g.textAlign = rtl ? "right" : "left"; g.font = font(14, 600); g.fillStyle = P.ink; g.fillText(evoFit(g, r[0], b - a - used - 16 * sc), rtl ? b - 16 * sc : a + 16 * sc, y);
    }
  }
  function under() {
    var y = (high - S.m[2] - foot.h) * sc, a = S.m[3] * sc, b = (wide - S.m[1]) * sc, j, m = foot.mark * sc, lh = 12.5 * sc, y0 = foot.beside ? y + foot.h * sc / 2 - m / 2 : y + 7 * sc;
    g.fillStyle = P.line; g.fillRect(a, y, b - a, Math.max(1, sc));
    ecmDraw(win, g, rtl ? b - foot.mw * sc : a, y0, m, P.ink, P.muted, "");
    g.font = font(foot.px, 500); g.fillStyle = P.muted; g.textBaseline = "middle"; g.direction = rtl ? "rtl" : "ltr"; g.textAlign = foot.beside ? (rtl ? "left" : "right") : rtl ? "right" : "left";
    for (j = 0; j < foot.lines.length; j++) g.fillText(foot.lines[j], foot.beside !== rtl ? b : a, foot.beside ? y0 + m / 2 + (j - (foot.lines.length - 1) / 2) * lh : y0 + m + 10 * sc + j * lh);
  }
  function picture(img, t) {
    if (!img || !img.width) throw new Error("no picture of the chart");
    g.fillStyle = P.bg; g.fillRect(0, 0, W, H);
    g.drawImage(img, Math.round(box.x * sc), Math.round(box.y * sc), Math.round(box.w * sc), Math.round(box.w * sc / img.width * img.height));
    top(t);
    under();
  }
  function ready(draw) {
    cv.width = W; cv.height = H;
    g = cv.getContext("2d", { alpha: false });
    if (!g) throw new Error("no canvas");
    done({ n: n, w: W, h: H, canvas: cv, draw: draw, end: end });
  }
  // The 3D chart V as it stands, its names and drawings with it.
  function shot(V) { V.flush(); return V._parts.stage.getElementsByTagName("canvas")[0]; }

  // ---- one of the site's own 3D charts ----
  function solid() {
    var v = x.solid, of = v._parts.of(), o = {}, key, host = doc.createElement("div"), V, home = v.getView(), name, credit, one;
    for (key in of[0]) o[key] = of[0][key];
    P = v._state().pal;
    credit = typeof o.picture === "function" ? o.picture() : o.picture || (o.source && o.source.text) || "";
    var c0 = doc.createElement("canvas").getContext("2d");
    c0.font = "700 20px " + P.font;
    one = c0.measureText(v._parts.title()).width <= wide - S.m[1] - S.m[3];
    c0.font = "700 16px " + P.font;
    name = one ? [v._parts.title()] : evoWrap(c0, v._parts.title(), wide - S.m[1] - S.m[3], c.shape === "wide" ? 1 : 3, lang);
    lay(credit, 8 + 20 * name.length);
    host.className = "ec-shr-off ec-vid"; host.setAttribute("aria-hidden", "true"); host.style.width = box.w + "px";
    (x.root.parentNode || doc.body).appendChild(host);
    ends.push(function () { host.parentNode.removeChild(host); });
    o.theme = c.dark === undefined || c.dark === !!P.dark ? o.theme : c.dark ? "dark" : "light";
    o.height = box.h; o.toolbar = false; o.share = o.video = null; o.autoRotate = false; o.pixelRatio = sc; o.within = false;
    o.mode = v._state().geo.mode === "bars" ? "bars" : o.mode;
    V = x.lib.make3(host, o);
    // A page's own colours, set on the chart itself (the developers' library), when the video keeps its light or dark.
    if (o.theme === of[0].theme) {
      var from = v._parts.root.style, to = host.firstChild.style, any = false;
      for (key = 0; from && key < from.length; key++) if (from[key].indexOf("--e3-") === 0) { to.setProperty(from[key], from.getPropertyValue(from[key])); any = true; }
      if (any) V.setOptions({});
    }
    ends.push(function () { V.destroy(); });
    V.setGrid(of[1]);
    V.flush();
    P = V._state().pal;
    P = { font: P.font, bg: P.bg, ink: P.ink, muted: P.muted, line: P.grid, rise: P.ink, fall: P.ink };
    ready(function (i) {
      var u = evoView(c.kind, home, i, n);
      if (o.fit === "view") u.zoom = 0.9; // room for the names that such a chart cuts at its edge
      V.setView(u);
      var img = shot(V);
      if (v._ink) v._ink(img.getContext("2d"), V._state());
      picture(img, { name: name, small: !one });
    });
  }

  // ---- a price chart ----
  function price(bars, zone, session) {
    var X = x.ctx, three = c.kind !== "race" && (!c.flat || !plays), credit = X.credits(), rows = 46, C = null, T, ch, V = null, home = null, was = x.api.view3d;
    var cmp = c.kind === "race" ? X.compares() : [], minutes = !!bars || X.intraday();
    P = X.pal();
    if (cmp.length) rows = 46 + 19 * (cmp.length + 1);
    credit = [credit[0], [].concat((bars && x.credit && x.credit(evoMinutes(x))) || credit[1] || []).join(" ")].filter(Boolean); // the page's own name, the sources
    lay(credit.join(" \u00b7 "), rows);
    T = x.own.twin(box.w, box.h, sc, { dark: c.dark, drawings: c.draws, bars: bars, zone: zone, session: session });
    ch = T.chart;
    ends.push(T.end);
    ch.use({ name: "video", quiet: true, make: function (q) { C = q; return {}; } });
    C.root.parentNode.classList.add("ec-vid");
    P = C.pal();
    if (three) {
      ch.flush(); // laid out first: the 3D view takes the drawing's own size
      ch.use(x.lib.view);
      ch.view3d._foot = was ? !!was._foot : x.lib.foot !== false;
      ch.view3d.open(plays ? "price" : was && was.isOpen() ? was.view() : C.compares().length ? "compare" : "price");
      V = ch.view3d.chart();
      home = was && was.isOpen() ? was.chart().getView() : null;
      V.setOptions({ toolbar: false, pixelRatio: sc });
      if (!plays && was && was.isOpen() && was.view() === "volume") V.setOptions({ mode: was.chart()._state().geo.mode });
      ch.view3d._draw();
      V.flush();
      if (home) V.setView({ yaw: home.yaw, pitch: home.pitch, zoom: 1 });
      home = V.getView();
      // The drawings and the indicators' names go on the picture itself, as on a saved one.
      var layer = V._parts.of()[0].layer;
      if (layer) layer.pic(true);
      V._parts.again();
    }
    if (plays) { time(); return; }
    var s = evoSeen(C), Q = C.D(), a = s[0], b = s[1], g0, t;
    while (a < b && !evoOk(Q.c[a])) a++;
    while (b > a && !evoOk(Q.c[b])) b--;
    g0 = (Q.c[b] / Q.c[a] - 1) * 100;
    t = { name: X.chartName(), under: x.own.days(), price: C.priceText(Q.c[b]), pct: evoOk(g0) ? C.pctText(g0) : "", up: g0 >= 0 };
    ready(function (i) { V.setView(evoView(c.kind, home, i, n)); picture(shot(V), t); });

    // Time goes on. i0 to i1: the bars of the whole period; i2: the one it starts with.
    function time() {
      var D = C.src(), N = D.n, i0, i1, i2, A, k, j, F, p, lo = [], hi = [], l = Infinity, h = -Infinity, still = [0.4, 1.2], at, axis, now = -1, lines, times, closes, sum = 0, cnt = 0, up = 0.05, down = 0.05, u, list = [], more = [], pad, L0;
      if (c.kind === "session") A = evoSession(D.t, N, zone || x.api.getZone(), !session);
      else if (c.kind === "trade") A = evoAround(X);
      else A = evoSeen(X);
      i0 = A[0]; i1 = A[1];
      times = Array.prototype.slice.call(D.t, 0, N); closes = Array.prototype.slice.call(D.c, 0, N);
      while (i0 < i1 && !evoOk(closes[i0])) i0++;
      i2 = c.kind === "from" ? evoClamp(c.from, i0 + 1, i1 - 1) : c.kind === "trade" ? Math.max(i0 + 1, A[2]) : Math.min(i1 - 1, i0 + Math.max(1, Math.round((i1 - i0) * 0.03)));
      if (c.kind === "from") still[0] = Math.min(1.6, c.sec * 0.2);
      pad = Math.max(0.6, (i1 - i0) * 0.02);
      // The whole period once, for the room that names and volume take and the width of the figures.
      ch.setOptions(c.kind === "race" ? { rightOffset: N + 40, minBars: 3, type: "line" } : { rightOffset: N + 40, minBars: 3 });
      C.setView(i0 - 0.5, i1 + 0.5 + pad);
      p = C.panes()[0]; p.auto = true;
      ch.flush();
      p = C.panes()[0]; F = p.F;
      // (The scale of a per cent axis counts from the first bar in view, which stays the same.)
      C.inds().forEach(function (it) { if (!it.own && !it.off) it.R.lines.forEach(function (q) { if (!q.noscale && !q.ns) more.push(q.a); }); });
      if (p.mode === "percent") C.compares().forEach(function (q, m) { list[m] = [q.a, evoOk(q.base) ? q.base : NaN]; });
      function take(v) { if (evoOk(v)) { l = Math.min(l, v); h = Math.max(h, v); } }
      function bar(i) {
        take(F.f(closes[i]));
        if (D.hasOHLC) { take(F.f(D.h[i])); take(F.f(D.l[i])); }
        for (var q = 0; q < more.length; q++) take(F.f(more[q][i]));
        for (q = 0; q < list.length; q++) take((list[q][0][i] / list[q][1] - 1) * 100);
      }
      for (k = i0; k <= i1; k++) { bar(k); lo[k] = l; hi[k] = h; }
      // Kept free on the flat chart: the rows of the indicators' names, the volume's bars, a fill's mark and words. (Not taken from the chart's own scale,
      // whose names are as wide as the period's largest price.)
      if (!three) {
        k = C.inds().filter(function (it) { return !it.own; }).length;
        up = evoClamp((k ? 12 + 17 * Math.ceil(k / 2) : 10) / p.h, 0.06, 0.3); down = C.hasVol() && X.o().volume !== false ? 0.21 : 0.06;
        if (c.kind === "trade") { up = Math.max(up, 34 / p.h); down = Math.max(down, 34 / p.h); }
      }
      // What the reader put on the chart is known from the start: the page's lines, and the drawings where they stand from the start.
      // But a trade's stop and target begin with its first fill.
      if (c.kind === "trade") {
        k = evoTrades(X).reduce(function (t, m) { return Math.min(t, m.t); }, Infinity);
        ch.setLines(C.page().lines.map(function (q) { var y = {}, z; for (z in q) y[z] = q[z]; y.t = k; return y; }));
        l = Infinity; h = -Infinity;
        C.page().lines.forEach(function (q) { take(F.f(q.price)); });
        for (j = i0; j <= i1; j++) if (times[j] >= k) { lo[j] = Math.min(lo[j], l); hi[j] = Math.max(hi[j], h); }
        lines = [];
      } else lines = C.page().lines.map(function (q) { return q.price; });
      if (c.kind === "from" && c.draws) C.drawings().forEach(function (d) { (d.points || []).forEach(function (q) { lines.push(q.price); }); });
      u = hi[i2] - lo[i2] || Math.abs(hi[i2]) * 0.02 || 1;
      l = lo[i2]; h = hi[i2];
      lines.forEach(function (q) { q = F.f(q); if (evoOk(q) && q > lo[i2] - u && q < hi[i2] + u) take(q); });
      // No smaller than some bars' usual step, so that the first few do not fill the picture; of the bars up to the start alone.
      for (k = Math.max(1, i2 - 40); k <= i2; k++) { u = Math.abs(F.f(closes[k]) - F.f(closes[k - 1])); if (evoOk(u)) { sum += u; cnt++; } }
      at = evoSteps(i2, i1, n, Math.round(still[0] * EVO_FPS), Math.round(still[1] * EVO_FPS));
      L0 = [l, h];
      axis = evoAxis(at, function (i) { return Math.min(lo[i], L0[0]); }, function (i) { return Math.max(hi[i], L0[1]); }, (cnt ? sum / cnt : 0) * 9 || Math.abs(hi[i2]) * 0.01 || 1, up, down);
      if (three) {
        ch.view3d._run = { i0: i0, i1: i1, t: times, axis: null };
        // The widest figures of the axis first: they settle the room beside the picture for the whole video.
        for (k = n - 1; k >= 0; k -= Math.ceil(n / 12)) { ch.view3d._run.axis = axis[k]; ch.view3d._draw(); V.flush(); }
      }
      ch.replay(times[i2]);
      if (c.kind === "from" && c.draws) { // the reader's own lines are there from the first picture: that is the point
        C.drawings().forEach(function (d) { C.drawSelect(d.id); C.drawChanged(); });
        C.drawSelect(null);
      }
      var name = X.chartName(), kindT = minutes ? "shortT" : "short", i3 = c.kind === "from" ? i2 : i0, since = C.dateText(times[i3], kindT) + " \u2013 "; // what came after the point picked, or since the start
      while (i3 < i1 && !evoOk(closes[i3])) i3++;
      function row(nm, colour, v) { return [nm, colour, evoOk(v) ? C.pctText(v) : "\u2013", !(v < 0)]; }
      ready(function (i) {
        var q = at[i], a = axis[i], j = q, t, img, pn;
        if (q !== now) { ch.replay(times[q]); now = q; }
        if (three) {
          ch.view3d._run.axis = a;
          ch.view3d._draw();
          img = shot(V);
        } else {
          C.setView(i0 - 0.5, i1 + 0.5 + pad);
          pn = C.panes()[0]; pn.auto = false; pn.min = a[0]; pn.max = a[1];
          // (With a scale of our own the chart does not ask anew where the compared lines start.)
          C.compares().forEach(function (y, m) { if (list[m]) y.base = list[m][1]; });
          C.want(true);
          ch.flush();
          quiet();
          img = x.own.of(ch).canvas();
        }
        while (j > i0 && !evoOk(closes[j])) j--;
        var ch0 = (closes[j] / closes[i3] - 1) * 100;
        t = { name: name, under: since + C.dateText(times[q], kindT), price: C.priceText(closes[j]), pct: evoOk(ch0) ? C.pctText(ch0) : "", up: ch0 >= 0 };
        if (cmp.length) {
          t.price = t.pct = "";
          t.name = names(cmp);
          t.rows = [row(name, P.accent, ch0)].concat(list.map(function (y, m) { var e = q; while (e > i0 && !evoOk(y[0][e])) e--; return row(cmp[m].name, C.compares()[m].color || P.cmp[m % P.cmp.length], (y[0][e] / y[1] - 1) * 100); }));
        }
        picture(img, t);
        if (!three) img.width = 0; // its memory back at once: it is a new one for each picture
      });
    }
    // The row of figures over the bars says again what stands at the top, and changes with every bar: it goes, the indicators' rows stay.
    function quiet() {
      var l = C.root.getElementsByClassName("ec-lg-row"), k;
      for (k = c.kind === "race" ? l.length - 1 : l.length ? 0 : -1; k >= 0; k--) if (l[k].getElementsByClassName("ec-lg-date").length || c.kind === "race") l[k].parentNode.removeChild(l[k]);
    }
    function names(l) { return [X.chartName()].concat(l.map(function (q) { return q.name; })).join(" \u00b7 "); }
  }

  function start() {
    var code, f, stop, timer, told = false;
    if (x.solid) { solid(); return; }
    code = c.kind === "session" ? evoMinutes(x) : "";
    if (!code) { price(null, undefined, c.kind === "session" && x.ctx.o().fetched ? x.ctx.o().fetched.session : undefined); return; }
    f = x.ctx.o().fetched;
    function got(b) {
      if (told) return;
      told = true;
      win.clearTimeout(timer);
      win.setTimeout(function () { if (stop) try { (stop.stop || stop)(); } catch (e) { /* the page's own */ } }, 0);
      if (over) return;
      if (!b || !b.t || b.t.length < 8) { end(); done(null); return; }
      x.bars = { key: x.ctx.chartName() + code, b: b };
      try { price(b, f.timeZone, f.session || ""); } catch (e) { end(); done(null, e); }
    }
    if (x.bars && x.bars.key === x.ctx.chartName() + code) { got(x.bars.b); return; }
    timer = win.setTimeout(function () { got(null); }, 20000);
    stop = f.load(code, got);
  }
  try { start(); } catch (e) { end(); done(null, e); }
  return { end: end };
}

// ---- the window ----
var evoKept = null; // the reader's last shape, length and colours, while the page is open
function evoOpen(x) {
  var P3 = x.solid ? x.solid._parts : null, w = x.words, ec = x.ec, doc, win, root, ctx = x.ctx, host = null;
  var B = null, scene = null, wait = null, job = null, made = null, lock = null, timer = 0, playing = false, t0 = 0, frame = 0, kinds, url = "", ways = [], ask = 0;
  if (P3) {
    doc = P3.root.ownerDocument; win = doc.defaultView;
    var p = x.solid._state().pal;
    root = host = P3.mk("div", "ec ec-shr-3d" + (p.dark ? " ec-dark" : " ec-light"), P3.root);
    [["bg", p.bg], ["ink", p.ink], ["muted", p.muted], ["line", p.grid], ["accent", p.accent], ["font", p.font]].forEach(function (q) { root.style.setProperty("--ec-" + q[0], q[1]); });
  } else { doc = ctx.doc; win = ctx.win; root = ctx.root; }
  x.doc = doc; x.win = win; x.root = root;
  kinds = evoKinds(x);
  if (!kinds.length) { if (host) host.parentNode.removeChild(host); return null; }

  var dark0 = P3 ? !!x.solid._state().pal.dark : !!ctx.pal().dark, in3 = !ctx || !!(x.api.view3d && x.api.view3d.isOpen()), draws = !!ctx && ctx.drawList().length > 0 && ctx.o().drawHide !== true, seen = ctx ? evoSeen(ctx) : null;
  var K = evoKept || {}, c = { kind: kinds.indexOf("trade") >= 0 ? "trade" : in3 ? kinds[0] : kinds.filter(function (k) { return EVO_PLAYS[k]; })[0] || kinds[0], shape: K.shape || ((win.top !== win && win.screen ? win.screen.width : win.innerWidth) < 720 ? "tall" : "square"), sec: K.sec || 10, dark: undefined, draws: draws, flat: !in3, from: 0 };
  if (kinds.indexOf("from") >= 0) c.from = evoHere(ctx, seen);

  function el(tag, cls, parent, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (parent) parent.appendChild(e); if (text !== undefined) e.textContent = text; return e; }
  function button(parent, cls, text, fn) { var b = el("button", cls, parent, text); b.type = "button"; b.addEventListener("click", fn); return b; }
  function seg(parent, label, list, cur, fn, head) {
    var part = head ? el("div", "ec-vid-part", parent) : parent, g, bs = [];
    if (head) el("div", "ec-shr-h", part, label);
    g = el("div", "ec-seg ec-shr-seg", part);
    g.setAttribute("role", "group"); g.setAttribute("aria-label", label);
    list.forEach(function (q) {
      var b = button(g, "", q[1], function () { bs.forEach(function (y) { y.setAttribute("aria-pressed", y === b ? "true" : "false"); }); fn(q[0]); });
      if (q[2]) b.title = q[2];
      b.setAttribute("aria-pressed", q[0] === cur ? "true" : "false");
      bs.push(b);
    });
    return part;
  }
  function say(t, soft) { if (!B) return; if (soft) { B.words.textContent = t; return; } B.words.textContent = t; B.live.textContent = B.live.textContent === t ? t + "\u00a0" : t; }

  // ---- the preview ----
  function still() { return EVO_PLAYS[c.kind] ? scene.n - 1 : 0; }
  function show() { var g = B.cv.getContext("2d"); if (B.cv.width !== scene.w) B.cv.width = scene.w; if (B.cv.height !== scene.h) B.cv.height = scene.h; g.drawImage(scene.canvas, 0, 0); }
  function tick() {
    if (!B || !scene || !playing || job) return;
    var a = Date.now(), i = Math.floor((a - t0) / 1000 * EVO_FPS) % scene.n, cost;
    if (!doc.hidden && i !== frame) {
      try { scene.draw(i); show(); frame = i; } catch (e) { oops(e); return; }
    }
    // At most half of the time goes into it, so that a slow phone's buttons still answer.
    cost = Date.now() - a;
    timer = win.setTimeout(tick, Math.max(12, cost));
  }
  function play(on) {
    playing = on;
    win.clearTimeout(timer);
    B.play.textContent = on ? w.pause : w.play;
    if (on && scene) { t0 = Date.now() - (frame >= scene.n - 1 ? 0 : frame / EVO_FPS * 1000); tick(); }
  }
  function drop() { win.clearTimeout(timer); if (wait) { wait.end(); wait = null; } if (scene) { scene.end(); scene = null; } }
  function log(e) { if (e && win.console && win.console.error) win.console.error("chart video: ", e); }
  function oops(e) { log(e); drop(); if (B) { B.pic.removeAttribute("aria-busy"); say(w.failed); } }
  // A small scene for the choice as it is, a moment later, so that the press itself answers at once.
  function preview() {
    var no = ++ask, k;
    drop();
    B.pic.setAttribute("aria-busy", "true");
    B.cv.setAttribute("aria-label", w.alt(w.kinds[c.kind], x.solid ? P3.title() : ctx.chartName()));
    timer = win.setTimeout(function () {
      if (!B || no !== ask) return;
      k = Math.max(1.05 / EVO_SHAPES[c.shape].s, c.shape === "wide" ? 0.47 : 0.43);
      if (c.kind === "session" && !x.bars && evoMinutes(x)) say(w.bars, true);
      var h = evoScene(x, c, k, function (s, e) {
        if (!B || no !== ask) { if (s) s.end(); return; }
        wait = null;
        B.pic.removeAttribute("aria-busy");
        if (!s) { log(e); B.make.disabled = true; say(e ? w.failed : w.noBars); return; }
        scene = s;
        if (B.words.textContent === w.bars) say("", true);
        B.make.disabled = !ways.length;
        frame = playing ? 0 : still();
        try { s.draw(frame); show(); } catch (e2) { oops(e2); return; }
        if (playing) { t0 = Date.now(); tick(); }
      });
      if (!scene) wait = h;
    }, 40);
  }
  // Another choice: what was made is no longer what is seen.
  function changed() { forget(); if (B.wall) return; kept(); find(); preview(); mode(""); }
  function kept() { evoKept = { shape: c.shape, sec: c.sec }; }
  function forget() { made = null; if (url) { var u = url; url = ""; win.setTimeout(function () { win.URL.revokeObjectURL(u); }, 60000); } }

  // ---- making ----
  // Which ways this browser has for that size and length.
  function find() {
    var S = EVO_SHAPES[c.shape], me = c.shape + c.sec;
    evfWays(win, S.w, S.h, EVO_FPS, c.sec, function (l) {
      if (!B || me !== c.shape + c.sec) return;
      ways = l;
      B.make.disabled = !l.length;
      B.note.textContent = !l.length ? w.none : l[0].kind === "h264" ? "" : (l[0].kind === "webm" ? w.webm + " " : "") + w.live;
    });
  }
  function awake(on) {
    try {
      if (on && win.navigator.wakeLock && (!x.frame || x.frame.allowed(doc, "screen-wake-lock"))) win.navigator.wakeLock.request("screen").then(function (l) { if (job) lock = l; else l.release(); }, function () {});
      else if (lock) { lock.release(); lock = null; }
    } catch (e) { /* the phone may dim */ }
  }
  function make() {
    if (job || !ways.length) return;
    var S = EVO_SHAPES[c.shape], told = 0, seenAt = 0, me = {}, choice = {}, key;
    for (key in c) choice[key] = c[key];
    forget();
    ask++; // a preview still on its way is not wanted
    drop();
    job = me;
    mode("busy");
    progress(0);
    say(w.making(0));
    awake(true);
    me.cancel = function () { if (me.run) me.run.cancel(); if (me.scene) me.scene.end(); if (me.wait) me.wait.end(); };
    function over() { if (me.scene) me.scene.end(); job = null; awake(false); }
    timer = win.setTimeout(function () {
      if (job !== me) return;
      me.wait = evoScene(x, choice, 1, function (s, e) {
        if (job !== me) { if (s) s.end(); return; }
        if (!s) { over(); log(e); mode(""); say(e ? w.failed : w.noBars); preview(); return; }
        me.scene = s;
        me.run = evfMake({
          win: win, w: S.w, h: S.h, fps: EVO_FPS, frames: s.n, canvas: s.canvas, draw: s.draw, ways: ways.slice(),
          on: function (share) {
            var t = Date.now(), q = Math.floor(share * 4) * 25;
            if (t - seenAt > 200) { seenAt = t; progress(share); try { var g = B.cv.getContext("2d"); g.drawImage(s.canvas, 0, 0, B.cv.width, B.cv.height); } catch (e1) { /* the preview alone */ } }
            if (q > told && q < 100) { told = q; B.live.textContent = w.making(q); }
          },
          done: function (r) {
            over();
            made = r;
            made.name = file(r.ext, choice.kind);
            try { made.file = new win.File([r.blob], made.name, { type: r.type }); } catch (e3) { made.file = null; }
            mode("done");
            say(w.ready(choice.sec, S.w, S.h, r.blob.size / 1e6));
            (B.apps && !B.apps.hidden && coarse() ? B.apps : B.save).focus();
            preview();
          },
          fail: function (e4) { over(); log(e4); mode(""); say(/page was left/.test(e4 && e4.message) ? w.left : w.failed); B.make.focus(); preview(); }
        });
      });
    }, 30);
  }
  function stop() { var m = job; if (!m) return; job = null; m.cancel(); awake(false); mode(""); say(w.cancelled); B.make.focus(); preview(); }
  function progress(q) { q = Math.round(q * 100); B.bar.setAttribute("aria-valuenow", q); B.bar.firstChild.style.width = q + "%"; B.words.textContent = w.making(q); }
  function coarse() { try { return !!win.matchMedia("(pointer: coarse)").matches; } catch (e) { return false; } }
  function file(ext, kind) {
    var name = x.solid ? P3.title() : ctx.chartName(), slug = String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50);
    return "chart" + (slug ? "-" + slug : "") + "-" + kind + "-" + new Date().toISOString().slice(0, 10) + "." + ext;
  }
  function save() {
    if (!made) return;
    url = url || win.URL.createObjectURL(made.blob);
    var a = el("a", "", root);
    a.href = url; a.download = made.name; a.hidden = true;
    a.click();
    root.removeChild(a);
    say(!x.frame || x.frame.saves(win) ? w.saved : w.asked);
  }
  function share() {
    if (!made || !made.file) return;
    function no(e) { if (!B || (e && (e.name === "AbortError" || e.name === "InvalidStateError"))) return; B.apps.hidden = true; B.save.focus(); say(ec.shAppNo); }
    try { win.navigator.share({ files: [made.file] }).then(null, no); } catch (e) { no(e); }
  }
  function canShare(ext, type) { var n = win.navigator; if (x.frame && !x.frame.allowed(doc, "web-share")) return false; try { return typeof n.share === "function" && !!n.canShare && n.canShare({ files: [new win.File(["a"], "a." + ext, { type: type })] }); } catch (e) { return false; } }
  // "": to choose; "busy": it is being made; "done": it can be saved.
  function mode(m) {
    B.wall = m === "busy";
    B.make.hidden = m !== ""; B.stop.hidden = B.bar.hidden = m !== "busy"; B.play.disabled = m === "busy";
    B.save.hidden = m !== "done";
    B.apps.hidden = m !== "done" || !made || !canShare(made.ext, made.type);
    B.tip.hidden = B.apps.hidden || !coarse();
    B.side.disabled = m === "busy";
    if (m === "busy") B.stop.focus();
    if (m === "" ) say("", true);
    if (x.picture) B.tabs.inert = m === "busy";
  }

  function close(focus) {
    if (!B) return;
    var b = B, f = x.back && doc.documentElement.contains(x.back) && !x.back.hidden ? x.back : null;
    if (job) { job.cancel(); job = null; awake(false); }
    ask++;
    drop();
    forget();
    B = null;
    win.removeEventListener("pagehide", gone);
    if (b.ov.parentNode) b.ov.parentNode.removeChild(b.ov);
    b.cv.width = b.cv.height = 0;
    if (host && host.parentNode) host.parentNode.removeChild(host);
    if (focus) { f = f || (P3 ? P3.stage : ctx.stage); if (f.focus) f.focus(); }
    if (x.closed) x.closed();
  }
  function gone(e) { if (!e.persisted) close(false); }
  function keys(e) {
    e.stopPropagation();
    if (e.key === "Escape") { e.preventDefault(); if (job) stop(); else close(true); return; }
    if (e.key !== "Tab" || !B) return;
    var l = [].filter.call(B.box.querySelectorAll("button,input"), function (q) { return !q.disabled && !q.closest("[inert]") && !(q.closest("fieldset") && q.closest("fieldset").disabled) && q.getClientRects().length; }), k = l.indexOf(doc.activeElement);
    if (!l.length) return;
    if (e.shiftKey ? k <= 0 : k === l.length - 1 || k < 0) { e.preventDefault(); l[e.shiftKey ? l.length - 1 : 0].focus(); }
  }

  (function build() {
    var ov = el("div", "ec-shr ec-vid-ov", root), box = el("div", "ec-shr-box", ov), hd = el("div", "ec-shr-hd", box), title = el("div", "ec-shr-title", hd, w.title), body, left, side, k, acts, downOn = null, xb, uid = "evo" + Date.now();
    title.id = uid; title.setAttribute("role", "heading"); title.setAttribute("aria-level", "2");
    box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-labelledby", uid);
    xb = button(hd, "ec-shr-x", "\u00d7", function () { close(true); });
    xb.setAttribute("aria-label", w.close); xb.title = w.close;
    B = { ov: ov, box: box };
    ov.addEventListener("pointerdown", function (e) { downOn = e.target; e.stopPropagation(); });
    // A press beside the window closes it, but not while a video is being made or waits to be saved.
    ov.addEventListener("click", function (e) { if (e.target === ov && downOn === ov && !job && !made) close(true); });
    ov.addEventListener("keydown", keys);
    if (x.picture) B.tabs = seg(el("div", "ec-vid-tabs", box), w.which, [["pic", ec.shPicture], ["video", w.video]], "video", function (v) { if (v === "pic") { close(true); x.picture(); } });
    body = el("div", "ec-shr-body", box);
    left = el("div", "ec-shr-pic", body);
    B.pic = el("div", "ec-shr-cv", left);
    B.cv = el("canvas", "ec-shr-img ec-vid-cv", B.pic);
    B.cv.setAttribute("role", "img");
    B.play = button(left, "ec-shr-btn ec-vid-play", w.pause, function () { play(!playing); });
    acts = el("div", "ec-vid-acts", left);
    B.make = button(acts, "ec-shr-btn ec-shr-main", w.make, make);
    B.make.disabled = true;
    B.apps = button(acts, "ec-shr-btn ec-shr-main", ec.shApps, share);
    B.save = button(acts, "ec-shr-btn ec-shr-main", w.save, save);
    B.bar = el("div", "ec-vid-bar", acts); el("i", "", B.bar);
    B.bar.setAttribute("role", "progressbar"); B.bar.setAttribute("aria-label", w.make); B.bar.setAttribute("aria-valuemin", "0"); B.bar.setAttribute("aria-valuemax", "100");
    B.stop = button(acts, "ec-shr-btn", w.cancel, stop);
    B.words = el("p", "ec-vid-words", left);
    B.tip = el("p", "ec-shr-note", left, w.phone);
    B.note = el("p", "ec-shr-note", left);
    B.live = el("p", "ec-vh", box); B.live.setAttribute("role", "status");
    side = B.side = el("fieldset", "ec-shr-side ec-vid-side", body);
    k = el("div", "ec-vid-part", side);
    el("div", "ec-shr-h", k, w.what);
    var list = el("div", "ec-vid-kinds", k), bs = [];
    list.setAttribute("role", "group"); list.setAttribute("aria-label", w.what);
    kinds.forEach(function (id) {
      var b = button(list, "ec-vid-kind", undefined, function () { c.kind = id; bs.forEach(function (q) { q.setAttribute("aria-pressed", q === b ? "true" : "false"); }); fit(); changed(); });
      el("b", "", b, w.kinds[id]);
      el("span", "", b, id === "session" && !(ctx.o().fetched && ctx.o().fetched.session) && !ctx.o().session ? w.about.day : w.about[id]);
      b.setAttribute("aria-pressed", id === c.kind ? "true" : "false");
      bs.push(b);
    });
    // Play from here: the bar, by a slider that a finger and the arrow keys move.
    var from = B.from = el("div", "ec-vid-part", side), fl = el("label", "ec-shr-h", from, w.from), fr = el("input", "ec-vid-range", from), fd = el("output", "ec-shr-note", from), ft = 0;
    if (kinds.indexOf("from") >= 0) {
      fr.type = "range"; fr.min = seen[0] + 1; fr.max = seen[1] - 1; fr.value = c.from; fr.id = uid + "r"; fl.setAttribute("for", fr.id);
      var day = function () { var t = ctx.dateText(ctx.src().t[c.from], ctx.intraday() ? "shortT" : "short"); fd.textContent = t; fr.setAttribute("aria-valuetext", t); };
      day();
      fr.addEventListener("input", function () { c.from = +fr.value; day(); win.clearTimeout(ft); ft = win.setTimeout(function () { if (B) changed(); }, 250); });
    }
    B.look = evoSolid(x) && ctx ? seg(side, w.look, [["3", ec.v3On || "3D"], ["2", ec.v3Off || "2D"]], c.flat ? "2" : "3", function (v) { c.flat = v === "2"; changed(); }, true) : null;
    seg(side, w.shape, [["tall", w.tall, w.tallTip + " 1080 \u00d7 1920"], ["square", ec.shSquare, "1080 \u00d7 1080"], ["wide", ec.shWide, "1920 \u00d7 1080"]], c.shape, function (v) { c.shape = v; changed(); }, true);
    seg(side, w.length, EVO_TIMES.map(function (s) { return [s, w.sec(s)]; }), c.sec, function (v) { c.sec = v; changed(); }, true);
    seg(side, w.colours, [["light", ec.shLight], ["dark", ec.shDark]], dark0 ? "dark" : "light", function (v) { c.dark = v === "dark"; changed(); }, true);
    if (draws) {
      var dl = el("label", "ec-shr-chk", side), dc = el("input", "", dl);
      dc.type = "checkbox"; dc.checked = true;
      el("span", "", dl, ec.shDraw);
      dc.addEventListener("change", function () { c.draws = !!dc.checked; changed(); });
    }
    function fit() { from.hidden = c.kind !== "from"; if (B.look) B.look.hidden = !EVO_PLAYS[c.kind] || c.kind === "race"; }
    fit();
  })();
  if (evoSolid(x) === false) c.flat = true;
  try { playing = !win.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { playing = true; }
  B.play.textContent = playing ? w.pause : w.play;
  win.addEventListener("pagehide", gone);
  mode("");
  find();
  preview();
  // (The button is still asleep until the browser has said what it can make: the focus goes to the window's first choice then.)
  (x.picture ? B.tabs.querySelector("[aria-pressed=true]") : B.play).focus();
  return { close: close, box: function () { return B; }, choice: c, escape: function () { if (!B) return false; close(true); return true; } };
}

export { evoOpen, evoScene, evoKinds, evoEase, evoView, evoSteps, evoAxis, evoSession, evoWrap, EVO_SHAPES };
