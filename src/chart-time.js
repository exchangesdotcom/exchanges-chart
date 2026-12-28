// The chart engine's work on time (round 5, Dec 2026): live bars that cost the same however long the history is, and
// bars of other intervals made from the ones a page hands in (weekly from daily, hourly from minutes). The engine
// (src/chart-engine.js) imports it and scripts/build.mjs puts it into the same wrapper, before the engine; it imports
// nothing and is handed the engine's helpers once, through eciUse(). Plain ES5, nothing touches window or document.
// Every name starts eci.
//
//   1  columns that grow             eciSet, eciWrite, eciBlock: one figure at the end of a Float64Array changed or added,
//                                    with its block summaries (ecBlocks, ecPyramid) brought up to date in place
//   2  a bar put into a series       eciPut
//   3  indicators brought up to date eciLive, eciLivePut: only the last value, where that is provably the same figure a
//                                    full recompute gives; every other indicator is worked out again by the engine, at
//                                    its own pace (see "live bars" in the engine's section 8)
//   4  intervals                     eciRes, eciResOf, eciCan, eciName, eciClock, eciAggregate, eciAggPut, eciLeft

var ECI_H = null;
// The engine's helpers: { zone (ecZone), offset (ecOffset), bars (ecBars), dp (ecDataDecimals), compute (ecIndCompute) }.
function eciUse(h) { ECI_H = h; }
function eciNum(x) { if (x === null || x === undefined || x === "") return NaN; x = +x; return isFinite(x) ? x : NaN; }

// ======================================================================================================================
// 1. Columns that grow
// ======================================================================================================================
// A chart's column is a Float64Array of exactly n figures. The first time one is changed it is copied into a buffer with
// room to grow (the arrays a page or an indicator handed over are never written to); from then on a figure is written in
// place, and a figure more is a view one longer on the same buffer, so 1,000,000 bars cost no more than 1,000. The
// buffer (a.ecOwn) and the summaries the drawing keeps on a column (a.ecP, ecPyramid) go from view to view.

// Room for the figures to come: double, or half as much again past a quarter of a million (8 bytes each).
function eciRoom(n) { return n < 262144 ? Math.max(256, n * 2) : Math.ceil(n * 1.5); }
// The column with a[i] = x, i being an index it has or the next one. Returns the view to use from now on.
function eciSet(a, i, x) {
  var P = a.ecP, own = a.ecOwn, b = a;
  if (!own || i >= own.length) {
    // An array that was handed over keeps its summary: it describes that array, which another chart may draw from. The copy gets a copy
    // of it. Moved along, it gave the other chart lows and highs that its bars do not hold.
    if (!own && P) P = { n: P.n, mn8: P.mn8.slice(), mx8: P.mx8.slice(), mn64: P.mn64.slice(), mx64: P.mx64.slice() };
    own = new Float64Array(eciRoom(Math.max(a.length, i + 1)));
    own.set(a);
    b = own.subarray(0, Math.max(a.length, i + 1));
    b.ecOwn = own;
  } else if (i >= a.length) {
    b = own.subarray(0, i + 1);
    b.ecOwn = own;
  }
  b[i] = x;
  if (P && P.n === a.length) { eciPyramid(P, b, i); b.ecP = P; }
  return b;
}
// An array of any typed kind with room for index i, its figures kept.
function eciFit(a, i) {
  if (i < a.length) return a;
  var b = new a.constructor(eciRoom(i + 1));
  b.set(a);
  return b;
}
// The block of 64 that holds a[i], summed up again in B ({ mn, mx }, ecBlocks).
function eciBlock(B, a, i) {
  var b = i >> 6, lo = Infinity, hi = -Infinity, e = Math.min(a.length, (b + 1) * 64);
  B.mn = eciFit(B.mn, b); B.mx = eciFit(B.mx, b);
  for (var j = b * 64; j < e; j++) { var v = a[j]; if (v < lo) lo = v; if (v > hi) hi = v; }
  B.mn[b] = lo; B.mx[b] = hi;
}
// The blocks B that a chart keeps of column a, after figure i changed. They are the summary's own blocks of 64 where the column has one
// (ecBlocks): eciSet has brought those up to date, and when it copied the column they are the copy's, not the handed array's any more.
function eciBlockOf(B, a, i) {
  var P = a.ecP;
  if (P && P.n === a.length) { B.mn = P.mn64; B.mx = P.mx64; }
  else eciBlock(B, a, i);
}
// The same for the summaries of 8 and 64 (ecPyramid), whose blocks of 64 are read from those of 8.
function eciPyramid(P, a, i) {
  var b = i >> 3, n = a.length, lo = Infinity, hi = -Infinity, e = Math.min(n, b * 8 + 8), j;
  P.mn8 = eciFit(P.mn8, b); P.mx8 = eciFit(P.mx8, b);
  for (j = b * 8; j < e; j++) { var v = a[j]; if (v < lo) lo = v; if (v > hi) hi = v; }
  P.mn8[b] = lo; P.mx8[b] = hi;
  var q = i >> 6, n8 = Math.ceil(n / 8);
  P.mn64 = eciFit(P.mn64, q); P.mx64 = eciFit(P.mx64, q);
  lo = Infinity; hi = -Infinity; e = Math.min(n8, q * 8 + 8);
  for (j = q * 8; j < e; j++) { if (P.mn8[j] < lo) lo = P.mn8[j]; if (P.mx8[j] > hi) hi = P.mx8[j]; }
  P.mn64[q] = lo; P.mx64[q] = hi;
  P.n = n;
}
// A figure of a column and its blocks held on an object: x.a with x.B, or x.hist with x.histB.
function eciWrite(x, ka, kb, i, v) {
  x[ka] = eciSet(x[ka], i, v);
  if (x[kb]) eciBlockOf(x[kb], x[ka], i);
}

// ======================================================================================================================
// 2. A bar put into a series
// ======================================================================================================================

// The usual time between bars: the median of the last 200 gaps, as ecBars finds it.
function eciStep(t, n) {
  var gaps = [], i;
  for (i = Math.max(1, n - 200); i < n; i++) gaps.push(t[i] - t[i - 1]);
  gaps.sort(function (a, c) { return a - c; });
  return gaps.length ? gaps[gaps.length >> 1] : 864e5;
}
// Bars D (the engine's form, ecBars) with the figures given at its last bar, or at one more (add). Returns { D: the
// bars as a new object (so that what is kept by the bars' identity is made again), add, turn: true when something the
// whole chart depends on changed (its first bar, its first volume) }.
function eciRow(D, add, t, o, h, l, c, v) {
  var n = D.n, i = add ? n : n - 1, E = {}, k, hv = D.hasVol, was = i < n ? D.v[i] : NaN;
  for (k in D) E[k] = D[k];
  E.ecS = null; // R6-engine: the lists kept for the indicators (ecIndLists) are of the bars before
  if (v > 0) hv = true;
  else if (hv && was > 0) { hv = false; for (k = i - 1; k >= 0 && !hv; k--) if (D.v[k] > 0) hv = true; }
  E.n = i + 1;
  if (add) { E.t = eciSet(D.t, i, t); E.step = eciStep(E.t, E.n); }
  E.o = eciSet(D.o, i, o); E.h = eciSet(D.h, i, h); E.l = eciSet(D.l, i, l); E.c = eciSet(D.c, i, c); E.v = eciSet(D.v, i, v);
  E.dp = ECI_H.dp(E.c, E);
  E.hasVol = hv;
  return { D: E, add: add, turn: hv !== D.hasVol || !n };
}
// The bar b ({ t, o, h, l, c, v }) put into D by ecBars' own rules: it replaces the last bar when its time is the same and
// is added otherwise (the caller has checked that it is not older and has a close). turn is true, too, when the first
// open, high or low comes to a series of closes.
function eciPut(D, b) {
  var n = D.n, t = +b.t, c = eciNum(b.c), o = eciNum(b.o), h = eciNum(b.h), l = eciNum(b.l), v = eciNum(b.v);
  var any = o === o || h === h || l === l;
  if (o !== o) o = c;
  h = h === h ? Math.max(h, o, c) : Math.max(o, c);
  l = l === l ? Math.min(l, o, c) : Math.min(o, c);
  var r = eciRow(D, !(n && t === D.t[n - 1]), t, o, h, l, c, v >= 0 ? v : NaN);
  if (any && !D.hasOHLC) { r.D.hasOHLC = true; r.turn = true; }
  return r;
}

// ======================================================================================================================
// 3. Indicators brought up to date
// ======================================================================================================================
// An indicator's figures R (ecIndCompute) were worked out for all the bars; a new last bar changes only the end of them.
// Two ways to get exactly the figure a full recompute would give:
//   a window   (ECI_WIN) the last value depends on a known number of bars and is worked out from those bars alone, in the
//              same order: ecIndCompute itself is run on that many bars and the end of its answer copied over.
//              ECI_WIN[type](spec) = [bars needed, how many values at the end can change].
//   a running  (ECI_RUN) the last value depends on every bar before it (an EMA, Wilder's average, a running sum whose
//              rounding carries on). The state after the last but one bar is kept; a tick takes one step from a copy of
//              it, a new bar first moves it on by one. step(s, D, i, z, out) does for bar i what the function of
//              src/series-view.js does in its loop, operation for operation, z being the state and out the figures of
//              each line (the histogram last).
// An indicator that is in neither table (a formula, one added later) is left to the engine. So is one that is in a table
// but whose figures are not what the table's rule gives: before a rule is used it is checked against the figures there
// are (every bar for a running one, the last bar and a few others for a window), to the last bit. A setting this file
// does not know of therefore costs speed, never a wrong figure.
var ECI_WIN = {
  sma: function (s) { return [s.n, 1]; }, boll: function (s) { return [s.n, 1]; }, donchian: function (s) { return [s.n + 1, 1]; },
  wma: function (s) { return [s.n, 1]; }, hma: function (s) { return [s.n + Math.ceil(Math.sqrt(s.n)), 1]; },
  linreg: function (s) { return [s.n + 1, s.n + 1]; }, stoch: function (s) { return [s.n + s.sk + s.sd, 1]; },
  cci: function (s) { return [s.n, 1]; }, willr: function (s) { return [s.n, 1]; }, mom: function (s) { return [s.n + 1, 1]; },
  roc: function (s) { return [s.n + 1, 1]; }, ao: function () { return [34, 1]; },
  ichimoku: function (s) { return [Math.max(s.conv, s.base, s.spanB) + s.disp, Math.max(1, s.disp)]; }
};
// One step of hsSmooth (EMA with alpha 2 / (n + 1), Wilder's with 1 / n): z[q] how many values so far, z[q + 1] their
// sum, z[q + 2] the average (NaN before there is one).
function eciSm(z, q, x, n, al) {
  var p = z[q + 2];
  if (x !== x) { if (p !== p) { z[q] = 0; z[q + 1] = 0; } return NaN; }
  if (p !== p) {
    z[q]++; z[q + 1] += x;
    if (z[q] === n) return (z[q + 2] = z[q + 1] / n);
    return NaN;
  }
  return (z[q + 2] = al * x + (1 - al) * p);
}
// One step of hsSumN: z[q] the values in a row, z[q + 1] the running sum; old: the value n bars back.
function eciSum(z, q, x, n, old) {
  if (x !== x) { z[q] = 0; z[q + 1] = 0; return NaN; }
  z[q]++; z[q + 1] += x;
  if (z[q] > n) z[q + 1] -= old;
  return z[q] >= n ? z[q + 1] : NaN;
}
function eciZ(x) { return x === x ? x : 0; }
// One step of hsRSI from the close and the one before; its two averages at z[q] and z[q + 3].
function eciRsi(z, q, D, i, n) {
  var ch = i ? D.c[i] - D.c[i - 1] : NaN, u = eciSm(z, q, ch === ch ? Math.max(ch, 0) : NaN, n, 1 / n), d = eciSm(z, q + 3, ch === ch ? Math.max(-ch, 0) : NaN, n, 1 / n);
  return u === u && d === d ? (d === 0 ? 100 : 100 - 100 / (1 + u / d)) : NaN;
}
// The true range as hsTR gives it (a missing price counts as nothing there), NaN for the first of a series of closes.
function eciTR(D, i) {
  var c0 = i ? eciZ(D.c[i - 1]) : 0, h = eciZ(D.h[i]), l = eciZ(D.l[i]);
  if (D.hasOHLC) return i ? Math.max(h - l, Math.abs(h - c0), Math.abs(l - c0)) : h - l;
  return i ? Math.abs(eciZ(D.c[i]) - c0) : NaN;
}
function eciHi(D) { return D.hasOHLC ? D.h : D.c; }
function eciLo(D) { return D.hasOHLC ? D.l : D.c; }
// The money flow of bar i (hsMFI): up 1 the flow when the typical price rose, 0 when it did not; up 0 the same for a fall.
function eciFlow(D, i, up) {
  if (i < 1) return NaN;
  var H = eciHi(D), L = eciLo(D), a = (H[i] + L[i] + D.c[i]) / 3, b = (H[i - 1] + L[i - 1] + D.c[i - 1]) / 3, v = D.v[i];
  if (a !== a || b !== b || v !== v) return NaN;
  return (up ? a > b : a < b) ? a * v : 0;
}
// Chaikin's part of bar i: the volume times where the close lies in the bar.
function eciAd(D, i) {
  var h = eciHi(D)[i], l = eciLo(D)[i], c = D.c[i], v = D.v[i];
  if (c !== c || v !== v) return NaN;
  return h > l ? ((c - l) - (h - c)) / (h - l) * v : 0;
}
var ECI_RUN = {
  // z: how many numbers the state is; out: how many figures a bar has; nan: the places of the state that start as NaN.
  ema: { z: 3, out: 1, nan: [2], step: function (s, D, i, z, out) { out[0] = eciSm(z, 0, D.c[i], s.n, 2 / (s.n + 1)); } },
  rsi: { z: 6, out: 1, nan: [2, 5], step: function (s, D, i, z, out) { out[0] = eciRsi(z, 0, D, i, s.n); } },
  macd: { z: 9, out: 3, nan: [2, 5, 8], step: function (s, D, i, z, out) {
    var f = eciSm(z, 0, D.c[i], s.fast, 2 / (s.fast + 1)), w = eciSm(z, 3, D.c[i], s.slow, 2 / (s.slow + 1)), ln = f === f && w === w ? f - w : NaN;
    var g = eciSm(z, 6, ln, s.sig, 2 / (s.sig + 1));
    out[0] = ln; out[1] = g; out[2] = ln - g;
  } },
  atr: { z: 3, out: 1, nan: [2], step: function (s, D, i, z, out) { out[0] = eciSm(z, 0, eciTR(D, i), s.n, 1 / s.n); } },
  keltner: { z: 6, out: 3, nan: [2, 5], step: function (s, D, i, z, out) {
    var m = eciSm(z, 0, D.c[i], s.n, 2 / (s.n + 1)), a = eciSm(z, 3, eciTR(D, i), s.an, 1 / s.an);
    out[0] = m; out[1] = m + s.mult * a; out[2] = m - s.mult * a;
  } },
  trix: { z: 10, out: 1, nan: [2, 5, 8, 9], step: function (s, D, i, z, out) {
    var al = 2 / (s.n + 1), e = eciSm(z, 6, eciSm(z, 3, eciSm(z, 0, D.c[i] > 0 ? Math.log(D.c[i]) : NaN, s.n, al), s.n, al), s.n, al);
    out[0] = 10000 * (e - z[9]);
    z[9] = e;
  } },
  obv: { z: 3, out: 1, step: function (s, D, i, z, out) {
    var c = D.c[i];
    if (c !== c) { out[0] = NaN; return; }
    if (z[2]) { var ch = c - z[1], v = eciZ(D.v[i]); z[0] += ch > 0 ? v : ch < 0 ? -v : 0; }
    z[1] = c; z[2] = 1;
    out[0] = z[0];
  } },
  vwma: { z: 4, out: 1, step: function (s, D, i, z, out) {
    var v = D.v[i], x = D.c[i] * v, j = i - s.n, a = eciSum(z, 0, x, s.n, j < 0 ? 0 : D.c[j] * D.v[j]), b = eciSum(z, 2, x === x ? v : NaN, s.n, j < 0 ? 0 : D.v[j]);
    out[0] = b > 0 ? a / b : NaN;
  } },
  mfi: { z: 4, out: 1, step: function (s, D, i, z, out) {
    var u = eciSum(z, 0, eciFlow(D, i, 1), s.n, eciFlow(D, i - s.n, 1)), d = eciSum(z, 2, eciFlow(D, i, 0), s.n, eciFlow(D, i - s.n, 0));
    out[0] = u === u && d === d ? (d > 0 ? 100 - 100 / (1 + u / d) : u > 0 ? 100 : NaN) : NaN;
  } },
  cmf: { z: 4, out: 1, step: function (s, D, i, z, out) {
    var x = eciAd(D, i), j = i - s.n, a = eciSum(z, 0, x, s.n, j < 0 ? 0 : eciAd(D, j)), b = eciSum(z, 2, x === x ? D.v[i] : NaN, s.n, j < 0 ? 0 : D.v[j]);
    out[0] = b > 0 ? a / b : NaN;
  } },
  // Averages of the true range and the two movements at 0, 3 and 6, of the index at 9; the last +DI and -DI at 12, 13.
  adx: { z: 14, out: 3, nan: [2, 5, 8, 11, 12, 13], step: function (s, D, i, z, out) {
    var H = eciHi(D), L = eciLo(D), pd = NaN, md = NaN, tr = NaN, dx = NaN;
    out[0] = out[1] = out[2] = NaN;
    if (i && D.c[i] === D.c[i] && D.c[i - 1] === D.c[i - 1]) {
      var u = H[i] - H[i - 1], d = L[i - 1] - L[i];
      pd = u > d && u > 0 ? u : 0; md = d > u && d > 0 ? d : 0;
      tr = Math.max(H[i] - L[i], Math.abs(H[i] - D.c[i - 1]), Math.abs(L[i] - D.c[i - 1]));
    }
    var t = eciSm(z, 0, tr, s.n, 1 / s.n), p = eciSm(z, 3, pd, s.n, 1 / s.n), m = eciSm(z, 6, md, s.n, 1 / s.n);
    if (t === t) {
      if (t > 0) { z[12] = 100 * p / t; z[13] = 100 * m / t; }
      if (z[12] === z[12]) { out[1] = z[12]; out[2] = z[13]; var q = z[12] + z[13]; dx = Math.abs(z[12] - z[13]) / (q === 0 ? 1 : q); }
    }
    out[0] = 100 * eciSm(z, 9, dx, s.sm, 1 / s.sm);
  } },
  // hsSupertrend: the ATR at 0; the bands, the line and the close of the bar before at 3 to 6; whether it had an ATR at 7.
  supertrend: { z: 8, out: 3, nan: [2, 3, 4, 5, 6], step: function (s, D, i, z, out) {
    var atr = eciSm(z, 0, eciTR(D, i), s.n, 1 / s.n), c = D.c[i];
    out[0] = out[1] = out[2] = NaN;
    if (c !== c) return;
    if (atr !== atr) { z[7] = 0; z[6] = c; return; }
    var mid = (eciHi(D)[i] + eciLo(D)[i]) / 2, ub = mid + s.mult * atr, lb = mid - s.mult * atr, d = 1;
    if (z[7]) {
      if (!(lb > z[4] || z[6] < z[4])) lb = z[4];
      if (!(ub < z[3] || z[6] > z[3])) ub = z[3];
      d = z[5] === z[3] ? (c > ub ? -1 : 1) : (c < lb ? 1 : -1);
    }
    var st = d === -1 ? lb : ub;
    z[3] = ub; z[4] = lb; z[5] = st; z[6] = c; z[7] = 1;
    out[0] = st; out[d === -1 ? 1 : 2] = st;
  } },
  // hsSAR over the bars that have a price: 0 how many, 1 the stop, 2 the extreme, 3 the acceleration, 4 below; then the
  // high, low and close of the bar before (5 to 7) and the high and low of the one before that (8, 9).
  psar: { z: 10, out: 3, step: function (s, D, i, z, out) {
    var c = D.c[i], h = eciHi(D)[i], l = eciLo(D)[i], k = z[0];
    out[0] = out[1] = out[2] = NaN;
    if (c !== c) return;
    if (k > 0) {
      var res = z[1], mm = z[2], acc = z[3], below = !!z[4], first = false;
      if (k === 1) {
        if (c > z[7]) { below = true; mm = h; res = z[6]; } else { below = false; mm = l; res = z[5]; }
        first = true; acc = s.af0;
      }
      res = res + acc * (mm - res);
      if (below) { if (res > l) { first = true; below = false; res = Math.max(h, mm); mm = l; acc = s.af0; } }
      else if (res < h) { first = true; below = true; res = Math.min(l, mm); mm = h; acc = s.af0; }
      if (!first) {
        if (below) { if (h > mm) { mm = h; acc = Math.min(acc + s.afInc, s.afMax); } }
        else if (l < mm) { mm = l; acc = Math.min(acc + s.afInc, s.afMax); }
      }
      if (below) { res = Math.min(res, z[6]); if (k > 1) res = Math.min(res, z[9]); }
      else { res = Math.max(res, z[5]); if (k > 1) res = Math.max(res, z[8]); }
      z[1] = res; z[2] = mm; z[3] = acc; z[4] = below ? 1 : 0;
      out[0] = res; out[below ? 1 : 2] = res;
    }
    z[8] = z[5]; z[9] = z[6]; z[5] = h; z[6] = l; z[7] = c; z[0] = k + 1;
  } }
};
// The stochastic RSI is both: a running RSI, whose values are kept (r), and a window over them, worked out by the
// stochastic itself on those values as a series of closes.
var ECI_RSI = { z: 6, out: 1, nan: [2, 5], step: function (s, D, i, z, out) { out[0] = eciRsi(z, 0, D, i, s.rn); } };

// The last w bars up to and with bar i, as bars of their own.
function eciCut(D, i, w) {
  var a = Math.max(0, i + 1 - w), b = i + 1, E = { n: b - a, hasOHLC: D.hasOHLC, hasVol: D.hasVol, step: D.step, dp: D.dp }, ks = ["t", "o", "h", "l", "c", "v"];
  for (var k = 0; k < 6; k++) E[ks[k]] = D[ks[k]].subarray(a, b);
  return E;
}
function eciEq(a, b) { return a === b || (a !== a && b !== b); }
// Whether R holds only what this file knows how to extend: lines, a histogram, and settings that are no list of the bars.
function eciPlain(R, n) {
  var k, j, x;
  if (R.err || (R.fx && !(R.fx.sig && !R.fx.sig.length))) return false;
  for (k in R) if (k !== "hist" && R[k] && R[k].BYTES_PER_ELEMENT) return false;
  if (R.hist && R.hist.length !== n) return false;
  for (j = 0; j < R.lines.length; j++) {
    x = R.lines[j];
    if (!x.a || !x.a.BYTES_PER_ELEMENT || x.a.length < n) return false;
    for (k in x) if (k !== "a" && x[k] && x[k].BYTES_PER_ELEMENT) return false;
  }
  return true;
}
// Compares the last k values of each column of a window's answer r with R's columns up to (and with) bar i; how many
// figures agree, or -1 when one does not.
function eciAgree(R, r, D, i, w, k) {
  var got = 0, back = D.n - 1 - i, j, q;
  if (R.lines.length !== r.lines.length || !R.hist !== !r.hist) return -1;
  for (j = 0; j <= R.lines.length; j++) {
    var A = j < R.lines.length ? R.lines[j].a : R.hist, a = j < R.lines.length ? r.lines[j].a : r.hist;
    if (!A) continue;
    if (A.length - D.n !== a.length - w) return -1;
    for (q = 1; q <= k; q++) { if (!eciEq(A[A.length - back - q], a[a.length - q])) return -1; if (a[a.length - q] === a[a.length - q]) got++; }
  }
  return got;
}
// The window of an indicator that is in neither table but says itself how many bars back its last value reads
// (EC_IND[type].back, src/chart-studies.js, and a developer's own, src/chart-ext.js): one bar more than that, and one more to be safe. Null for one that reads the
// whole series or the view, that changes bars before the last, that carries a running sum (uo: its rounding goes back to the
// first bar), or whose figures are more than plain lines and columns.
// (fx: the bands between two lines of a developer's indicator; with signals on bars it is looked at as a whole.)
var ECI_PLAIN = { lines: 1, hist: 1, histB: 1, levels: 1, fixed: 1, band: 1, cloud: 1 };
function eciBack(t, R) {
  var I = ECI_H.ind && ECI_H.ind[t], b = I && I.back, k;
  if (!I || t === "fractals" || t === "uo" || (typeof b !== "number" && typeof b !== "function") || (!R.lines.length && !R.hist)) return null;
  for (k in R) if (!ECI_PLAIN[k] && R[k] && typeof R[k] === "object" && !(k === "fx" && !R.fx.sig.length)) return null;
  return function (s) { var x = typeof b === "function" ? b(s) : b; return typeof x === "number" && x >= 0 ? [Math.ceil(x) + 2, 1] : [Infinity, 1]; };
}
// How the indicator of spec with the figures R, worked out for bars D, can be kept up to date: a state for eciLivePut, or
// null when it has to be worked out again as a whole (unknown, or not what the tables say), 0 when the bars there are do
// not show it yet (too few, or none with a value to compare).
function eciLive(spec, R, D) {
  var t = spec.type, n = D.n, T = ECI_RUN[t], W = ECI_WIN[t], i, j, k, r;
  if (!T && !W && t !== "stochrsi") W = eciBack(t, R);
  if (R.vol && !R.lines.length && !R.hist) return { k: "none" };
  if (!T && !W && t !== "stochrsi") return null;
  if (!eciPlain(R, n)) return null;
  if (W) {
    var w = W(spec);
    if (w[0] === Infinity) return null;
    if (w[0] * 2 > n) return 0;
    for (i = 0, k = 0; i < 30 && (i < 7 || k < 3); i++) {
      // The last bar, and for values that later bars leave alone six more down the series (further ones while gaps in the
      // prices leave nothing to compare).
      var at = n - 1 - Math.floor((n - w[0]) * (i % 7 + Math.floor(i / 7) / 5) / 7);
      if (i && w[1] > 1) break;
      r = eciAgree(R, ECI_H.compute(spec, eciCut(D, at, w[0])), D, at, w[0], w[1]);
      if (r < 0) return null;
      k += r;
    }
    return k >= 3 ? { k: "win", w: w[0], tail: w[1] } : 0;
  }
  var S = { k: "run", T: T || ECI_RSI, z: null, y: null, out: null, r: null, w: 0 }, seen = 0;
  if (t === "stochrsi") {
    S.w = spec.n + spec.sk + spec.sd;
    if (S.w * (spec.sk + spec.sd) > 200000) return null;
    if (S.w * 2 > n) return 0;
    S.r = new Float64Array(n);
    S.sub = { type: "stoch", n: spec.n, sk: spec.sk, sd: spec.sd };
  }
  S.z = new Float64Array(S.T.z); S.y = new Float64Array(S.T.z); S.out = new Float64Array(S.T.out);
  for (j = 0; S.T.nan && j < S.T.nan.length; j++) S.z[S.T.nan[j]] = NaN;
  var L = R.lines.length, out = S.out;
  if (!S.r && L + (R.hist ? 1 : 0) !== S.T.out) return null;
  for (i = 0; i < n; i++) {
    if (i === n - 1) S.y.set(S.z);
    S.T.step(spec, D, i, i === n - 1 ? S.y : S.z, out);
    if (S.r) { S.r[i] = out[0]; continue; }
    for (j = 0; j < L; j++) if (!eciEq(R.lines[j].a[i], out[j])) return null;
    if (R.hist && !eciEq(R.hist[i], out[L])) return null;
    if (out[0] === out[0]) seen++;
  }
  if (S.r) {
    r = eciAgree(R, eciStochOf(S, n), D, n - 1, S.w, 1);
    if (r < 1) return r < 0 ? null : 0;
    seen = n;
  }
  return seen >= 3 ? S : 0;
}
function eciStochOf(S, n) {
  var r = S.r.subarray(n - S.w, n);
  return ECI_H.compute(S.sub, { n: S.w, hasOHLC: false, hasVol: false, t: r, o: r, h: r, l: r, c: r, v: r });
}
// The indicator's figures R brought up to date for bars D, whose last bar changed or (add) is new. S from eciLive.
function eciLivePut(S, spec, R, D, add) {
  var n = D.n, j, q, L = R.lines.length;
  if (S.k === "none") return;
  if (S.k === "win") {
    eciCopy(R, ECI_H.compute(spec, eciCut(D, n - 1, S.w)), n, S.w, S.tail);
    return;
  }
  if (add) S.T.step(spec, D, n - 2, S.z, S.out);
  if (add && S.r) S.r = eciSet(S.r, n - 2, S.out[0]);
  S.y.set(S.z);
  S.T.step(spec, D, n - 1, S.y, S.out);
  if (S.r) { S.r = eciSet(S.r, n - 1, S.out[0]); eciCopy(R, eciStochOf(S, n), n, S.w, 1); return; }
  for (j = 0; j < L; j++) eciWrite(R.lines[j], "a", "B", n - 1, S.out[j]);
  if (R.hist) eciWrite(R, "hist", "histB", n - 1, S.out[L]);
}
// The last k values of each column of r (worked out from w bars) to the end of R's, for n bars.
function eciCopy(R, r, n, w, k) {
  for (var j = 0; j <= R.lines.length; j++) {
    var X = j < R.lines.length ? R.lines[j] : R, ka = X === R ? "hist" : "a", kb = X === R ? "histB" : "B", a = X === R ? r.hist : r.lines[j].a;
    if (!X[ka]) continue;
    var N = n + a.length - w;
    // The newest first, so the column is made long enough once.
    if (N > X[ka].length) X[ka] = eciSet(X[ka], N - 1, a[a.length - 1]);
    for (var q = k; q >= 1; q--) {
      X[ka] = eciSet(X[ka], N - q, a[a.length - q]);
      if (X[kb] && (q === 1 || ((N - q) & 63) === 63)) eciBlock(X[kb], X[ka], N - q);
    }
  }
}
// A column one bar longer with nothing in it yet, for an indicator that is still to be worked out for the new bar.
function eciWait(R) {
  for (var j = 0; j < R.lines.length; j++) if (R.lines[j].a && R.lines[j].a.BYTES_PER_ELEMENT) eciWrite(R.lines[j], "a", "B", R.lines[j].a.length, NaN);
  if (R.hist) eciWrite(R, "hist", "histB", R.hist.length, NaN);
}

// ======================================================================================================================
// 4. Intervals
// ======================================================================================================================

// An interval as { code, unit ("min", "D", "W", "M"), n, ms (its usual length) }; null when it cannot be read. Codes as
// data feeds write them ("1", "5", "60", "240" minutes; "1D", "D", "1W", "W", "1M", "3M", "M") and as people do ("1m",
// "15m", "1h", "4h", "1d", "1w", "1mo", "1y"): lower-case m is minutes, capital M is months. code is the canonical form.
function eciRes(x) {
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
  else if (/^(y|yr|years?)$/i.test(u)) { unit = "M"; n *= 12; }
  if (!unit) return null;
  // Whole days and weeks written in minutes or hours ("2880", "48h") are days and weeks: minutes are counted from each midnight, so such an
  // interval gave one bar a day under the name of two. "1440" itself stays as it is written: a day of minutes is a day.
  if (unit === "min" && n > 1440 && n % 1440 === 0) { n /= 1440; unit = "D"; if (n % 7 === 0) { n /= 7; unit = "W"; } }
  var ms = unit === "min" ? n * 6e4 : unit === "D" ? n * 864e5 : unit === "W" ? n * 6048e5 : n * 2629746e3;
  return { code: unit === "min" ? String(n) : n + unit, unit: unit, n: n, ms: ms };
}
// The interval that suits bars spaced step ms apart (the engine's median gap): the nearest of the usual ones.
var ECI_USUAL = ["1", "2", "3", "5", "10", "15", "30", "45", "60", "120", "180", "240", "360", "480", "720", "1D", "1W", "1M", "3M", "12M"];
function eciResOf(step) {
  if (!(step > 0)) return eciRes("1D");
  var best = null, bd = Infinity;
  for (var i = 0; i < ECI_USUAL.length; i++) { var r = eciRes(ECI_USUAL[i]), d = Math.abs(Math.log(r.ms / step)); if (d < bd) { bd = d; best = r; } }
  return best;
}
// Whether bars of interval R can be made exactly from bars of interval B (both from eciRes): each bar of B has to fall
// whole into one of R. Months cannot be made from weeks, and no count of minutes longer than a day that is not whole days ("36h"): the
// clock counts minutes from each midnight (eciClock).
function eciCan(B, R) {
  if (!B || !R) return false;
  if (B.code === R.code) return true;
  if (B.unit === "min") return R.unit === "min" ? R.n > B.n && R.n % B.n === 0 && R.n <= 1440 : true;
  if (B.unit === "D") return R.unit === "D" ? R.n > B.n && R.n % B.n === 0 : B.n === 1 && R.unit !== "min";
  if (B.unit === "W") return R.unit === "W" && R.n > B.n && R.n % B.n === 0;
  return R.unit === "M" && R.n > B.n && R.n % B.n === 0;
}
// An interval's name, from the chart's words ("1 day", "4 hours").
function eciName(R, W) {
  var one = { min: "rs1min", D: "rs1day", W: "rs1week", M: "rs1month" }, many = { min: "rsMin", D: "rsDay", W: "rsWeek", M: "rsMonth" };
  if (R.unit === "min" && R.n % 60 === 0) return R.n === 60 ? W.rs1hour : W.rsHour.replace("{n}", String(R.n / 60));
  return R.n === 1 ? W[one[R.unit]] : W[many[R.unit]].replace("{n}", String(R.n));
}
// A trading session's start as minutes after midnight, from "0930-1600", "18:00-17:00" or "0930"; -1 for none.
function eciSession(s) {
  var m = /^\s*(\d{1,2}):?(\d{2})/.exec(s == null ? "" : String(s));
  return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : -1;
}
// Which bar of interval R a moment falls in. off(t): the time zone's offset at t, ms (0 for UTC); start: the session's
// start in minutes (eciSession), or -1. Returns { key(t): a number that is the same for every moment of one bar and
// grows with time (but in the hour a clock is put back: there it is only another for each bar that follows), end(t): when that bar ends, ms }.
// Minutes and hours count from the zone's midnight, or from the session's start: 60-minute bars of a session from 9:30
// start at 9:30, 10:30 ... and the last bar before the next start is cut short. A day is the zone's; with a session that
// starts at noon or later (futures from 18:00) the day is the one it ends in. Weeks start on Monday, months on the 1st,
// quarters in January, April, July and October.
function eciClock(R, off, start) {
  var A = start > 0 ? start * 6e4 : 0, roll = start >= 720 ? 864e5 - A : 0;
  function utc(lt, t) { return lt - off(lt - off(t)); }
  // The hour that comes twice when a clock is put back has the same wall clock both times, so both went into one bar of 120 minutes. twice(t):
  // t is in the second of the two, and its bar lies whole inside it (so "60", "30", "15" in New York; not "45", whose bars straddle the change,
  // and not "240", which is one longer bar that night as before). Its key is half a step on. Three hours back is before any such change.
  function twice(t, o) {
    if (R.ms > 72e5) return false;
    var p = off(t - 108e5), s = p - o;
    if (!(s > 0) || s % R.ms || off(t - s) !== p) return false;
    var x = t + o - A, d = Math.floor(x / 864e5) * 864e5, a = t - (x - d) % R.ms, z = a + R.ms - 1;
    return off(a) === o && off(a - s) === p && off(z) === o && off(z - s) === p;
  }
  if (R.unit === "min") return {
    key: function (t) { var o = off(t), x = t + o - A, d = Math.floor(x / 864e5); return d * 1440 + Math.floor((x - d * 864e5) / R.ms) + (twice(t, o) ? 0.5 : 0); },
    // The bar before the clock is put back ends at that moment, not an hour later with its twin.
    end: function (t) {
      var x = t + off(t) - A, d = Math.floor(x / 864e5) * 864e5, e = utc(Math.min(d + (Math.floor((x - d) / R.ms) + 1) * R.ms, d + 864e5) + A, t), r = t - (x - d) % R.ms + R.ms;
      return e > r && twice(r, off(r)) ? r : e;
    }
  };
  function key(t) {
    var d = Math.floor((t + off(t) + roll) / 864e5);
    if (R.unit === "D") return Math.floor(d / R.n);
    if (R.unit === "W") return Math.floor(Math.floor((d + 3) / 7) / R.n);
    var dt = new Date(d * 864e5);
    return Math.floor((dt.getUTCFullYear() * 12 + dt.getUTCMonth()) / R.n);
  }
  return { key: key, end: function (t) {
    var k = (key(t) + 1) * R.n, lt = R.unit === "D" ? k * 864e5 : R.unit === "W" ? (k * 7 - 3) * 864e5 : Date.UTC(Math.floor(k / 12), k % 12, 1);
    return utc(lt - roll, t);
  } };
}
// The clock for bars D in a chart's zone (Z from ecZone). Daily bars are written at 00:00 UTC everywhere on this site and
// by most feeds: when every one of the last bars is, the days are UTC days whatever zone the chart shows its times in,
// so that Monday's bar is Monday's for a reader in New York too.
function eciClockFor(D, R, Z, start) {
  var utc = D.n > 0 && D.step >= 864e5 * 0.9;
  for (var i = Math.max(0, D.n - 50); utc && i < D.n; i++) if (D.t[i] % 864e5 !== 0) utc = false;
  return eciClock(R, utc ? function () { return 0; } : function (t) { return ECI_H.offset(Z, t); }, utc ? -1 : start == null ? -1 : start);
}

// Whether the bars D are written at 00:00 UTC without that being the midnight of the chart's own zone (off(t): its offset at t, ms): the
// form "2026-12-16", and what most feeds give for a day, a week or a month. Such bars are UTC days whatever zone the chart shows: their
// dates are read in UTC (the engine's axZone) and a trade finds its bar on UTC's clock (the library's tick()). all: every bar is looked
// at, for the dates; otherwise the last 50, for where the next bar starts. In a zone that is at UTC when the bars are written (London in
// winter) the bars may as well be the zone's own days, and are read as those.
function eciUtcDays(D, off, all) {
  var a = all ? 0 : Math.max(0, D.n - 50), i;
  if (!(D.n > 0)) return false;
  for (i = a; i < D.n; i++) if (D.t[i] % 864e5 !== 0) return false;
  for (i = D.n - 1; i >= a; i--) if (off(D.t[i]) !== 0) return true;
  return false;
}

// One more bar (index i of D) taken into the bar being made, f ({ m: bars so far, t, o, h, l, c, v, te }), as a new one.
function eciFold(f, D, i) {
  var v = D.v[i];
  if (!f || !f.m) return { m: 1, t: D.t[i], o: D.o[i], h: D.h[i], l: D.l[i], c: D.c[i], v: v, te: D.t[i] };
  return { m: f.m + 1, t: f.t, o: f.o, h: Math.max(f.h, D.h[i]), l: Math.min(f.l, D.l[i]), c: D.c[i], v: f.v === f.v ? (v === v ? f.v + v : f.v) : v, te: D.t[i] };
}
// Bars of interval code ("1W", "1M", "240" ...) made from finer ones: each has the first open, the highest high, the
// lowest low, the last close and the sum of the volumes of the bars it covers, and the time of the first of them (the
// week's first trading day). A bar without a price is passed over, and an interval with none has no bar. The bar at the
// end is as far as the data goes. bars: the engine's form (ecBars) or { t, o, h, l, c, v } with nulls; zone: a time zone
// name (or ecZone's object), UTC when not given; opt.start: the session's start in minutes (eciSession).
// A series of closes gives its bars a real open, high and low, those of its closes: hasOHLC stays false (they are not the
// market's own) and oc says that they are there. te holds the time of the last bar each one covers.
function eciAggregate(bars, code, zone, opt) {
  var D = bars && typeof bars.n === "number" && bars.t instanceof Float64Array ? bars : ECI_H.bars(bars), R = eciRes(code);
  var Z = zone && typeof zone === "object" ? zone : ECI_H.zone(zone), n = D.n, m = -1, i, k, last = NaN, ks = ["t", "o", "h", "l", "c", "v", "te"];
  if (!R) return D;
  var C = eciClockFor(D, R, Z, opt && opt.start), S = {}, f = null, pre = null, a = 0;
  for (i = 0; i < 7; i++) S[ks[i]] = new Float64Array(n);
  for (i = 0; i < n; i++) {
    if (D.c[i] !== D.c[i]) continue;
    k = C.key(D.t[i]);
    if (k !== last) { last = k; a = i; m++; S.t[m] = D.t[i]; S.o[m] = D.o[i]; S.h[m] = D.h[i]; S.l[m] = D.l[i]; S.v[m] = NaN; }
    else { if (D.h[i] > S.h[m]) S.h[m] = D.h[i]; if (D.l[i] < S.l[m]) S.l[m] = D.l[i]; }
    S.c[m] = D.c[i]; S.te[m] = D.t[i];
    if (D.v[i] === D.v[i]) S.v[m] = S.v[m] === S.v[m] ? S.v[m] + D.v[i] : D.v[i];
  }
  m++;
  for (i = 0; i < 7; i++) S[ks[i]] = S[ks[i]].slice(0, m);
  S.n = m; S.hasOHLC = D.hasOHLC; S.oc = !D.hasOHLC; S.hasVol = false;
  for (i = m - 1; i >= 0 && !S.hasVol; i--) if (S.v[i] > 0) S.hasVol = true;
  S.step = eciStep(S.t, m); S.dp = ECI_H.dp(S.c);
  S.ag = { R: R, C: C, k: last, pre: null, cur: null, ok: n > 0 && D.c[n - 1] === D.c[n - 1] };
  // The bar at the end made once more from its first part on (a), with the state before its last part, which the live bars
  // to come go on from (eciAggPut).
  if (S.ag.ok) {
    for (i = a; i < n; i++) if (D.c[i] === D.c[i]) { pre = f; f = eciFold(f, D, i); }
    S.ag.pre = pre; S.ag.cur = f;
  }
  return S;
}
// The bars S made by eciAggregate brought up to date for the finer bars D, whose last bar changed or (add) is new.
// Returns { D, add, turn } as eciRow does, or null when they have to be made again as a whole.
function eciAggPut(S, D, add) {
  var g = S.ag, i = D.n - 1, k, fresh, cur, r;
  if (!g || !g.ok || D.c[i] !== D.c[i] || !S.n) return null;
  k = g.C.key(D.t[i]);
  if (add) { fresh = k !== g.k; g.pre = fresh ? null : g.cur; } else fresh = false;
  cur = eciFold(g.pre, D, i);
  r = eciRow(S, fresh, cur.t, cur.o, cur.h, cur.l, cur.c, cur.v);
  r.D.te = eciSet(S.te, r.D.n - 1, cur.te);
  g.k = k; g.cur = cur;
  return r;
}
// The time left in a bar, ms, as text: "04:32", "1:04:32"; from a day up, days in the locale's short form and the hours
// and minutes: "2d 05:10". num(x): a whole number in the locale's digits with at least two places when pad is set.
function eciLeft(ms, num, days) {
  var s = Math.max(0, Math.ceil(ms / 1000)), d = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60;
  if (d) return days(d) + " " + num(h, true) + ":" + num(m, true);
  return (h ? num(h, false) + ":" : "") + num(m, true) + ":" + num(s % 60, true);
}

export { eciUse, eciSet, eciBlock, eciBlockOf, eciWrite, eciFit, eciRow, eciPut, eciStep, eciLive, eciLivePut, eciWait, eciRes, eciResOf, eciCan, eciName, eciSession, eciClock, eciClockFor, eciUtcDays, eciAggregate, eciAggPut, eciLeft, eciRoom, ECI_WIN, ECI_RUN };
