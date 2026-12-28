// The chart engine's fast indicator maths (round 6, Dec 2026): the twenty-eight indicators of rounds 1 to 3 worked out
// on the chart's own columns (Float64Array, NaN where there is no figure) with no list made on the way. Each function
// here does what its namesake in src/series-view.js does (hsSMA and ecqSMA, hsRSI and ecqRSI ...), operation for
// operation and in the same order, so that every figure is the same number to the last bit; only the form differs: a
// list with nulls there, a column with NaN here. A million bars with twenty indicators are then worked out in about a
// tenth of the time, and without the tens of millions of small objects the lists cost. test/chart-fast.mjs compares the
// two, figure by figure, on made-up bars with gaps, flat stretches and missing volumes.
//
// How it joins the engine: this file calls the engine's ecFastPlugin() once when it is loaded (scripts/build.mjs puts
// it after the engine in public/chart.js and in the developers' library). ecIndCompute (src/chart-engine.js) then asks
// compute(spec, D) first; null means "not one of mine" (an indicator of src/chart-studies.js, a formula, a developer's
// own) and the engine works it out as before. Without this file every chart works as it did, only slower.
// Plain ES5, nothing touches window or document. Every name starts ecq.
//
// A missing figure: the lists hold null, which the list functions test with hsOk (a finite number). Here that is
// x - x === 0, true of every finite number and of nothing else. Two places in src/series-view.js let a null take part
// in a sum as 0 (the true range, hsTR) or in a comparison as 0 (hsHighest and hsLowest, for the Donchian channel);
// those are copied as they are (ecqTR, ecqHighest, ecqLowest), odd as they look, because the figures have to agree.

import { ecFastPlugin } from "./chart-engine.js";

var ECQ_H = null;
// A column of n figures, all missing. It is this file's own, and says so (ecOwn, as src/chart-time.js marks a column it
// may write to): a live price then changes its last figure in place, where a column of unknown origin is copied first.
// A long one has room behind it for the bars to come (a sixteenth as many again, at most 65,536), so that a bar added to
// a million does not copy forty columns of a million.
function ecqNew(n) {
  var room = n < 4096 ? 0 : Math.min(65536, n >> 4), buf = new Float64Array(n + room), a = buf;
  if (buf.fill) buf.fill(NaN); else for (var i = 0; i < buf.length; i++) buf[i] = NaN;
  if (room) a = buf.subarray(0, n);
  a.ecOwn = buf;
  return a;
}
function ecqWhole(n) { return typeof n === "number" && n - n === 0 && n >= 1 && Math.floor(n) === n; }

// hsSMA. The sum of each window is added up afresh, oldest first, as there (a running sum would round differently).
// bad: the last index whose value is missing, so a window with one is found without reading it.
function ecqSMA(v, n) {
  var len = v.length, out = ecqNew(len);
  if (!ecqWhole(n)) return out;
  var bad = -1, i, j, s, x, n1 = n - 1;
  for (i = 0; i < len; i++) {
    x = v[i];
    if (x - x !== 0) { bad = i; continue; }
    if (i < n1 || bad > i - n) continue;
    s = 0;
    for (j = i - n1; j <= i; j++) s += v[j];
    out[i] = s / n;
  }
  return out;
}
// hsSmooth: alpha * value + (1 - alpha) * the one before, started from the mean of the first n values in a row.
function ecqSmooth(v, n, alpha) {
  var len = v.length, out = ecqNew(len), run = 0, sum = 0, prev = NaN, x;
  if (!ecqWhole(n)) return out;
  for (var i = 0; i < len; i++) {
    x = v[i];
    if (x - x !== 0) { if (prev !== prev) { run = 0; sum = 0; } continue; }
    if (prev !== prev) {
      run++; sum += x;
      if (run === n) { prev = sum / n; out[i] = prev; }
    } else { prev = alpha * x + (1 - alpha) * prev; out[i] = prev; }
  }
  return out;
}
function ecqEMA(v, n) { return ecqSmooth(v, n, 2 / (n + 1)); }
function ecqRMA(v, n) { return ecqSmooth(v, n, 1 / n); }
function ecqRSI(c, n) {
  var len = c.length, up = ecqNew(len), dn = ecqNew(len), i, a, b;
  for (i = 1; i < len; i++) {
    a = c[i]; b = c[i - 1];
    if (a - a === 0 && b - b === 0) { var ch = a - b; up[i] = Math.max(ch, 0); dn[i] = Math.max(-ch, 0); }
  }
  var u = ecqRMA(up, n), d = ecqRMA(dn, n), out = up;
  for (i = 0; i < len; i++) { a = u[i]; b = d[i]; out[i] = a === a && b === b ? (b === 0 ? 100 : 100 - 100 / (1 + a / b)) : NaN; }
  return out;
}
function ecqMACD(c, fast, slow, sig) {
  var len = c.length, f = ecqEMA(c, fast), s = ecqEMA(c, slow), line = f, i;
  for (i = 0; i < len; i++) line[i] = f[i] === f[i] && s[i] === s[i] ? f[i] - s[i] : NaN;
  var signal = ecqEMA(line, sig), hist = s;
  for (i = 0; i < len; i++) hist[i] = line[i] === line[i] && signal[i] === signal[i] ? line[i] - signal[i] : NaN;
  return { macd: line, signal: signal, hist: hist };
}
// hsStdev, given the windows' means (hsSMA of the same values).
function ecqStdev(v, n, mean) {
  var len = v.length, out = ecqNew(len), i, j, s, m, d;
  for (i = 0; i < len; i++) {
    m = mean[i];
    if (m !== m) continue;
    s = 0;
    for (j = i - n + 1; j <= i; j++) { d = v[j] - m; s += d * d; }
    out[i] = Math.sqrt(s / n);
  }
  return out;
}
function ecqBoll(c, n, k) {
  var len = c.length, mid = ecqSMA(c, n), sd = ecqStdev(c, n, mid), up = ecqNew(len), lo = sd;
  for (var i = 0; i < len; i++) if (mid[i] === mid[i]) { var w = k * sd[i]; up[i] = mid[i] + w; lo[i] = mid[i] - w; }
  return { mid: mid, up: up, lo: lo };
}
// hsTR. A missing price counts as 0 there (null in a sum), so it does here.
function ecqTR(D) {
  var n = D.n, out = ecqNew(n), H = D.h, L = D.l, C = D.c, i, h, l, c0;
  if (D.hasOHLC) {
    for (i = 0; i < n; i++) {
      h = H[i]; l = L[i];
      if (h !== h) h = 0;
      if (l !== l) l = 0;
      if (i) { c0 = C[i - 1]; if (c0 !== c0) c0 = 0; out[i] = Math.max(h - l, Math.abs(h - c0), Math.abs(l - c0)); }
      else out[i] = h - l;
    }
  } else for (i = 1; i < n; i++) { h = C[i]; c0 = C[i - 1]; out[i] = Math.abs((h === h ? h : 0) - (c0 === c0 ? c0 : 0)); }
  return out;
}
function ecqATR(D, n) { return ecqRMA(ecqTR(D), n); }
// hsHighest and hsLowest: the largest (smallest) of the last n values, where a missing value is compared as 0 and, when
// it wins, leaves nothing (the list functions' "null > m").
function ecqHighest(v, n) { return ecqEdge(v, n, 1); }
function ecqLowest(v, n) { return ecqEdge(v, n, -1); }
// Both at once (sgn 1 the highest, -1 the lowest). A window in which every value is a number other than 0 is read from
// a queue of indexes kept as the window moves (ecqExtN's): the largest of a set of numbers is the same number whatever
// way it is found. A window with a missing value or a 0 in it (0 and -0 compare equal and are told apart only by which
// came first) is read value by value, exactly as the list function reads it.
function ecqEdge(v, n, sgn) {
  var len = v.length, out = ecqNew(len), i, j, m, nul, x;
  if (!ecqWhole(n)) return out;
  var q = new Int32Array(len + 1), qt = 0, qh = 0, odd = -1;
  for (i = 0; i < len; i++) {
    x = v[i];
    if (x - x !== 0 || x === 0) { odd = i; qt = 0; qh = 0; }
    else {
      while (qt > qh && (v[q[qt - 1]] - x) * sgn <= 0) qt--;
      q[qt++] = i;
      if (q[qh] <= i - n) qh++;
    }
    if (i < n - 1) continue;
    if (odd <= i - n) { out[i] = v[q[qh]]; continue; }
    if (sgn > 0) {
      m = -Infinity; nul = false;
      for (j = i - n + 1; j <= i; j++) { x = v[j]; if (x !== x) { if (0 > m) { m = 0; nul = true; } } else if (x > m) { m = x; nul = false; } }
    } else {
      m = Infinity; nul = false;
      for (j = i - n + 1; j <= i; j++) { x = v[j]; if (x !== x) { if (0 < m) { m = 0; nul = true; } } else if (x < m) { m = x; nul = false; } }
    }
    if (!nul) out[i] = m;
  }
  return out;
}
function ecqHi(D) { return D.hasOHLC ? D.h : D.c; }
function ecqLo(D) { return D.hasOHLC ? D.l : D.c; }
function ecqDonchian(D, n) {
  var hi = ecqHighest(ecqHi(D), n), lo = ecqLowest(ecqLo(D), n), len = D.n, i;
  // Each value moved one bar on: from the end, in place.
  for (i = len - 1; i >= 1; i--) { hi[i] = hi[i - 1]; lo[i] = lo[i - 1]; }
  if (len) { hi[0] = NaN; lo[0] = NaN; }
  return { hi: hi, lo: lo };
}
function ecqROC(c, n) {
  var len = c.length, out = ecqNew(len), a, b;
  if (!ecqWhole(n)) return out;
  for (var i = n; i < len; i++) { a = c[i]; b = c[i - n]; if (a - a === 0 && b - b === 0 && b !== 0) out[i] = a / b - 1; }
  return out;
}
function ecqMid(D) {
  var h = ecqHi(D), l = ecqLo(D), n = D.n, out = ecqNew(n);
  for (var i = 0; i < n; i++) if (h[i] - h[i] === 0 && l[i] - l[i] === 0) out[i] = (h[i] + l[i]) / 2;
  return out;
}
function ecqTypical(D) {
  var h = ecqHi(D), l = ecqLo(D), c = D.c, n = D.n, out = ecqNew(n);
  for (var i = 0; i < n; i++) if (h[i] - h[i] === 0 && l[i] - l[i] === 0 && c[i] - c[i] === 0) out[i] = (h[i] + l[i] + c[i]) / 3;
  return out;
}
// hsExtN (hsMaxN with sgn 1, hsMinN with -1): a window kept with a queue of indexes; nothing where a value is missing.
function ecqExtN(v, n, sgn) {
  var len = v.length, out = ecqNew(len), q = new Int32Array(len + 1), qt = 0, qh = 0, run = 0, x;
  if (!ecqWhole(n)) return out;
  for (var i = 0; i < len; i++) {
    x = v[i];
    if (x - x !== 0) { run = 0; qt = 0; qh = 0; continue; }
    run++;
    while (qt > qh && (v[q[qt - 1]] - x) * sgn <= 0) qt--;
    q[qt++] = i;
    if (q[qh] <= i - n) qh++;
    if (run >= n) out[i] = v[q[qh]];
  }
  return out;
}
// hsSumN: a running sum of the last n values; nothing where any is missing.
function ecqSumN(v, n) {
  var len = v.length, out = ecqNew(len), s = 0, run = 0, x;
  if (!ecqWhole(n)) return out;
  for (var i = 0; i < len; i++) {
    x = v[i];
    if (x - x !== 0) { run = 0; s = 0; continue; }
    run++; s += x;
    if (run > n) s -= v[i - n];
    if (run >= n) out[i] = s;
  }
  return out;
}
// The indexes of the bars that have a close (hsHave).
function ecqHave(D) {
  var n = D.n, c = D.c, ix = new Int32Array(n), k = 0;
  for (var i = 0; i < n; i++) if (c[i] - c[i] === 0) ix[k++] = i;
  return ix.subarray(0, k);
}
function ecqWMA(v, n) {
  var len = v.length, out = ecqNew(len);
  if (!ecqWhole(n)) return out;
  var den = n * (n + 1) / 2, bad = -1, i, j, s, x, n1 = n - 1;
  for (i = 0; i < len; i++) {
    x = v[i];
    if (x - x !== 0) { bad = i; continue; }
    if (i < n1 || bad > i - n) continue;
    s = 0;
    for (j = 0; j < n; j++) s += v[i - j] * (n - j);
    out[i] = s / den;
  }
  return out;
}
function ecqHMA(v, n) {
  var len = v.length;
  if (!ecqWhole(n) || n < 2) return ecqNew(len);
  var a = ecqWMA(v, Math.floor(n / 2)), b = ecqWMA(v, n), d = a;
  for (var i = 0; i < len; i++) d[i] = a[i] === a[i] && b[i] === b[i] ? 2 * a[i] - b[i] : NaN;
  return ecqWMA(d, Math.max(1, Math.floor(Math.sqrt(n))));
}
function ecqVWMA(D, n) {
  var len = D.n, cv = ecqNew(len), vv = ecqNew(len), C = D.c, V = D.v, i, c, v;
  for (i = 0; i < len; i++) { c = C[i]; v = V[i]; if (v - v === 0 && v >= 0 && c - c === 0) { cv[i] = c * v; vv[i] = v; } }
  var a = ecqSumN(cv, n), b = ecqSumN(vv, n), out = cv;
  for (i = 0; i < len; i++) out[i] = a[i] === a[i] && b[i] === b[i] && b[i] > 0 ? a[i] / b[i] : NaN;
  return out;
}
function ecqKeltner(D, n, mult, atrN) {
  var len = D.n, mid = ecqEMA(D.c, n), atr = ecqATR(D, atrN), up = ecqNew(len), lo = atr;
  for (var i = 0; i < len; i++) {
    if (mid[i] === mid[i] && atr[i] === atr[i]) { var w = mult * atr[i]; up[i] = mid[i] + w; lo[i] = mid[i] - w; } else lo[i] = NaN;
  }
  return { mid: mid, up: up, lo: lo };
}
// hsSAR: { sar, rise (the stop where it lies under the price), fall (where over it) }.
function ecqSAR(D, start, inc, max) {
  var H = ecqHi(D), L = ecqLo(D), C = D.c, ix = ecqHave(D), n = D.n, sar = ecqNew(n), rise = ecqNew(n), fall = ecqNew(n);
  var result = NaN, maxMin = NaN, acc = start, below = false;
  for (var k = 1; k < ix.length; k++) {
    var i = ix[k], p = ix[k - 1], first = false;
    if (k === 1) {
      if (C[i] > C[p]) { below = true; maxMin = H[i]; result = L[p]; }
      else { below = false; maxMin = L[i]; result = H[p]; }
      first = true; acc = start;
    }
    result = result + acc * (maxMin - result);
    if (below) {
      if (result > L[i]) { first = true; below = false; result = Math.max(H[i], maxMin); maxMin = L[i]; acc = start; }
    } else if (result < H[i]) { first = true; below = true; result = Math.min(L[i], maxMin); maxMin = H[i]; acc = start; }
    if (!first) {
      if (below) { if (H[i] > maxMin) { maxMin = H[i]; acc = Math.min(acc + inc, max); } }
      else if (L[i] < maxMin) { maxMin = L[i]; acc = Math.min(acc + inc, max); }
    }
    if (below) { result = Math.min(result, L[p]); if (k > 1) result = Math.min(result, L[ix[k - 2]]); }
    else { result = Math.max(result, H[p]); if (k > 1) result = Math.max(result, H[ix[k - 2]]); }
    sar[i] = result;
    if (below) rise[i] = result; else fall[i] = result;
  }
  return { sar: sar, rise: rise, fall: fall };
}
function ecqIchimoku(D, conv, base, spanB, disp) {
  var H = ecqHi(D), L = ecqLo(D), C = D.c, n = D.n, shift = Math.max(0, disp - 1), i;
  function mid(len) { var hi = ecqExtN(H, len, 1), lo = ecqExtN(L, len, -1); for (var j = 0; j < n; j++) hi[j] = hi[j] === hi[j] && lo[j] === lo[j] ? (hi[j] + lo[j]) / 2 : NaN; return hi; }
  var cv = mid(conv), bs = mid(base), sb = mid(spanB), a = ecqNew(n + shift), b = ecqNew(n + shift), lag = ecqNew(n);
  for (i = 0; i < n; i++) {
    if (cv[i] === cv[i] && bs[i] === bs[i]) a[i + shift] = (cv[i] + bs[i]) / 2;
    b[i + shift] = sb[i];
    if (i + shift < n && C[i + shift] - C[i + shift] === 0) lag[i] = C[i + shift];
  }
  return { conv: cv, base: bs, a: a, b: b, lag: lag, shift: shift };
}
// hsSupertrend: { st, rise (the line where the trend is up, direction -1), fall (where it is down) }.
function ecqSupertrend(D, factor, n) {
  var atr = ecqATR(D, n), H = ecqHi(D), L = ecqLo(D), C = D.c, ix = ecqHave(D), len = D.n, st = ecqNew(len), rise = ecqNew(len), fall = ecqNew(len);
  var pu = NaN, pl = NaN, pst = NaN, pc = NaN, had = false;
  for (var k = 0; k < ix.length; k++) {
    var i = ix[k], at = atr[i];
    if (at !== at) { had = false; pc = C[i]; continue; }
    var src = (H[i] + L[i]) / 2, ub = src + factor * at, lb = src - factor * at, d;
    if (had) {
      if (!(lb > pl || pc < pl)) lb = pl;
      if (!(ub < pu || pc > pu)) ub = pu;
      d = pst === pu ? (C[i] > ub ? -1 : 1) : (C[i] < lb ? 1 : -1);
    } else d = 1;
    var s = d === -1 ? lb : ub;
    st[i] = s;
    if (d === -1) rise[i] = s; else fall[i] = s;
    pu = ub; pl = lb; pst = s; pc = C[i]; had = true;
  }
  return { st: st, rise: rise, fall: fall };
}
function ecqLinReg(c, n, k) {
  var len = c.length, mid = ecqNew(len), up = ecqNew(len), lo = ecqNew(len), out = { mid: mid, up: up, lo: lo }, i, y;
  if (!ecqWhole(n) || n < 2 || len < n) return out;
  var a = len - n, sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (i = 0; i < n; i++) { y = c[a + i]; if (y - y !== 0) return out; sx += i; sy += y; sxx += i * i; sxy += i * y; }
  var slope = (n * sxy - sx * sy) / (n * sxx - sx * sx), icp = (sy - slope * sx) / n, ss = 0;
  for (i = 0; i < n; i++) { var r = c[a + i] - (icp + slope * i); ss += r * r; }
  var sd = Math.sqrt(ss / (n - 1));
  for (i = 0; i < n; i++) { var f = icp + slope * i; mid[a + i] = f; up[a + i] = f + k * sd; lo[a + i] = f - k * sd; }
  return out;
}
function ecqStochRaw(v, h, l, n) {
  var len = v.length, hi = ecqExtN(h, n, 1), lo = ecqExtN(l, n, -1), out = hi, a, b, x;
  for (var i = 0; i < len; i++) { a = hi[i]; b = lo[i]; x = v[i]; out[i] = a === a && b === b && x - x === 0 && a > b ? 100 * (x - b) / (a - b) : NaN; }
  return out;
}
function ecqStoch(D, n, sk, sd) {
  var k = ecqSMA(ecqStochRaw(D.c, ecqHi(D), ecqLo(D), n), sk);
  return { k: k, d: ecqSMA(k, sd) };
}
function ecqStochRSI(c, rn, n, sk, sd) {
  var r = ecqRSI(c, rn), k = ecqSMA(ecqStochRaw(r, r, r, n), sk);
  return { k: k, d: ecqSMA(k, sd) };
}
function ecqCCI(D, n) {
  var len = D.n, tp = ecqTypical(D), ma = ecqSMA(tp, n), out = ecqNew(len), i, j, dev, m;
  for (i = 0; i < len; i++) {
    m = ma[i];
    if (m !== m) continue;
    dev = 0;
    for (j = i - n + 1; j <= i; j++) dev += Math.abs(tp[j] - m);
    dev /= n;
    if (dev > 0) out[i] = (tp[i] - m) / (0.015 * dev);
  }
  return out;
}
function ecqWillR(D, n) {
  var len = D.n, hi = ecqExtN(ecqHi(D), n, 1), lo = ecqExtN(ecqLo(D), n, -1), C = D.c, out = hi, a, b, x;
  for (var i = 0; i < len; i++) { a = hi[i]; b = lo[i]; x = C[i]; out[i] = a === a && b === b && x - x === 0 && a > b ? 100 * (x - a) / (a - b) : NaN; }
  return out;
}
function ecqADX(D, n, sm) {
  var H = ecqHi(D), L = ecqLo(D), C = D.c, len = D.n, pdm = ecqNew(len), mdm = ecqNew(len), tr = ecqNew(len), i;
  for (i = 1; i < len; i++) {
    var h = H[i], l = L[i], h0 = H[i - 1], l0 = L[i - 1], c0 = C[i - 1];
    if (!(h - h === 0 && l - l === 0 && h0 - h0 === 0 && l0 - l0 === 0 && c0 - c0 === 0)) continue;
    var u = h - h0, d = l0 - l;
    pdm[i] = u > d && u > 0 ? u : 0;
    mdm[i] = d > u && d > 0 ? d : 0;
    tr[i] = Math.max(h - l, Math.abs(h - c0), Math.abs(l - c0));
  }
  var t = ecqRMA(tr, n), p = ecqRMA(pdm, n), m = ecqRMA(mdm, n), plus = pdm, minus = mdm, dx = tr, lp = NaN, lm = NaN, ti;
  for (i = 0; i < len; i++) {
    ti = t[i];
    plus[i] = minus[i] = dx[i] = NaN;
    if (ti !== ti) continue;
    if (ti > 0) { lp = 100 * p[i] / ti; lm = 100 * m[i] / ti; }
    if (lp !== lp) continue;
    plus[i] = lp; minus[i] = lm;
    var s = lp + lm;
    dx[i] = Math.abs(lp - lm) / (s === 0 ? 1 : s);
  }
  var adx = ecqRMA(dx, sm);
  for (i = 0; i < len; i++) if (adx[i] === adx[i]) adx[i] = 100 * adx[i];
  return { adx: adx, plus: plus, minus: minus };
}
function ecqOBV(D) {
  var n = D.n, out = ecqNew(n), ix = ecqHave(D), C = D.c, V = D.v, tot = 0;
  for (var k = 0; k < ix.length; k++) {
    var i = ix[k];
    if (k > 0) {
      var v = V[i] - V[i] === 0 ? V[i] : 0, ch = C[i] - C[ix[k - 1]];
      tot += ch > 0 ? v : ch < 0 ? -v : 0;
    }
    out[i] = tot;
  }
  return out;
}
function ecqMom(c, n) {
  var len = c.length, out = ecqNew(len), a, b;
  if (!ecqWhole(n)) return out;
  for (var i = n; i < len; i++) { a = c[i]; b = c[i - n]; if (a - a === 0 && b - b === 0) out[i] = a - b; }
  return out;
}
function ecqMFI(D, n) {
  var len = D.n, tp = ecqTypical(D), up = ecqNew(len), dn = ecqNew(len), V = D.v, i, a, b;
  for (i = 1; i < len; i++) {
    a = tp[i]; b = tp[i - 1];
    if (a !== a || b !== b || V[i] - V[i] !== 0) continue;
    var f = a * V[i];
    up[i] = a > b ? f : 0;
    dn[i] = a < b ? f : 0;
  }
  var su = ecqSumN(up, n), sd = ecqSumN(dn, n), out = up;
  for (i = 0; i < len; i++) {
    a = su[i]; b = sd[i];
    out[i] = a !== a || b !== b ? NaN : b > 0 ? 100 - 100 / (1 + a / b) : a > 0 ? 100 : NaN;
  }
  return out;
}
function ecqCMF(D, n) {
  var H = ecqHi(D), L = ecqLo(D), C = D.c, V = D.v, len = D.n, ad = ecqNew(len), vv = ecqNew(len), i;
  for (i = 0; i < len; i++) {
    var h = H[i], l = L[i], c = C[i], v = V[i];
    if (!(h - h === 0 && l - l === 0 && c - c === 0 && v - v === 0)) continue;
    ad[i] = h > l ? ((c - l) - (h - c)) / (h - l) * v : 0;
    vv[i] = v;
  }
  var a = ecqSumN(ad, n), b = ecqSumN(vv, n), out = ad;
  for (i = 0; i < len; i++) out[i] = a[i] === a[i] && b[i] === b[i] && b[i] > 0 ? a[i] / b[i] : NaN;
  return out;
}
function ecqAO(D, fast, slow) {
  var m = ecqMid(D), f = ecqSMA(m, fast || 5), s = ecqSMA(m, slow || 34), len = D.n;
  for (var i = 0; i < len; i++) f[i] = f[i] === f[i] && s[i] === s[i] ? f[i] - s[i] : NaN;
  return f;
}
function ecqTRIX(c, n) {
  var len = c.length, lg = ecqNew(len), i, x;
  for (i = 0; i < len; i++) { x = c[i]; if (x - x === 0 && x > 0) lg[i] = Math.log(x); }
  var e = ecqEMA(ecqEMA(ecqEMA(lg, n), n), n), out = lg;
  for (i = 0; i < len; i++) out[i] = i && e[i] === e[i] && e[i - 1] === e[i - 1] ? 10000 * (e[i] - e[i - 1]) : NaN;
  return out;
}
// hsSource: the prices an indicator works on. A series of closes uses its closes for every one.
function ecqSource(D, name) {
  if (!name || name === "close") return D.c;
  if (name === "open") return D.hasOHLC ? D.o : D.c;
  if (name === "high") return ecqHi(D);
  if (name === "low") return ecqLo(D);
  if (name !== "hl2" && name !== "hlc3" && name !== "ohlc4") return D.c;
  var o = D.hasOHLC ? D.o : D.c, h = ecqHi(D), l = ecqLo(D), c = D.c, n = D.n, out = ecqNew(n), i, k = name === "hl2" ? 2 : name === "hlc3" ? 3 : 4;
  for (i = 0; i < n; i++) {
    if (!(h[i] - h[i] === 0 && l[i] - l[i] === 0 && c[i] - c[i] === 0)) continue;
    out[i] = k === 2 ? (h[i] + l[i]) / 2 : k === 3 ? (h[i] + l[i] + c[i]) / 3 : o[i] - o[i] === 0 ? (o[i] + h[i] + l[i] + c[i]) / 4 : NaN;
  }
  return out;
}

// The figures of one of the twenty-eight in ecIndCompute's form (the same lines, names and marks as there), or null for
// any other type. D: the chart's bars (ecBars).
function ecqCompute(spec, D) {
  var t = spec.type, I = ECQ_H.ind[t];
  if (!I || !ECQ_T[t] || I.calc || I.compute) return null;
  var R = { lines: [], hist: null, levels: null, fixed: null }, c = D.c, x, i;
  function line(a, name, more) { var ln = { a: a, name: name || "" }; if (more) for (var k in more) ln[k] = more[k]; ln.at = R.lines.length; R.lines.push(ln); return ln; }
  if (I.src && spec.src && spec.src !== "close") c = ecqSource(D, spec.src);
  if (t === "sma") line(ecqSMA(c, spec.n));
  else if (t === "ema") line(ecqEMA(c, spec.n));
  else if (t === "boll") { x = ecqBoll(c, spec.n, spec.k); R.lines.push({ a: x.mid, name: "mid" }, { a: x.up, name: "up" }, { a: x.lo, name: "lo" }); R.band = [1, 2]; }
  else if (t === "donchian") { x = ecqDonchian(D, spec.n); R.lines.push({ a: x.hi, name: "hi" }, { a: x.lo, name: "lo" }); R.band = [0, 1]; }
  else if (t === "rsi") { R.lines.push({ a: ecqRSI(c, spec.n), name: "" }); R.levels = [30, 70]; R.fixed = [0, 100]; }
  else if (t === "macd") { x = ecqMACD(c, spec.fast, spec.slow, spec.sig); R.lines.push({ a: x.macd, name: "macd" }, { a: x.signal, name: "signal" }); R.hist = x.hist; R.zero = true; R.ncol = 2; }
  else if (t === "atr") R.lines.push({ a: ecqATR(D, spec.n), name: "" });
  else if (t === "volume") R.vol = true;
  else if (t === "wma") line(ecqWMA(c, spec.n));
  else if (t === "hma") line(ecqHMA(c, spec.n));
  else if (t === "vwma") line(ecqVWMA(D, spec.n));
  else if (t === "keltner") { x = ecqKeltner(D, spec.n, spec.mult, spec.an); line(x.mid, "mid"); line(x.up, "up", { w: 1 }); line(x.lo, "lo", { w: 1 }); R.band = [1, 2]; }
  else if (t === "linreg") { x = ecqLinReg(c, spec.n, spec.k); line(x.mid, "mid"); line(x.up, "up", { w: 1 }); line(x.lo, "lo", { w: 1 }); R.band = [1, 2]; }
  else if (t === "psar") {
    x = ecqSAR(D, spec.af0, spec.afInc, spec.afMax);
    line(x.sar, "", { hide: true }); line(x.rise, "up", { role: "rise", dots: true, nolg: true }); line(x.fall, "down", { role: "fall", dots: true, nolg: true });
  } else if (t === "supertrend") {
    x = ecqSupertrend(D, spec.mult, spec.n);
    line(x.st, "", { hide: true }); line(x.rise, "up", { role: "rise", nolg: true }); line(x.fall, "down", { role: "fall", nolg: true });
  } else if (t === "ichimoku") {
    x = ecqIchimoku(D, spec.conv, spec.base, spec.spanB, spec.disp);
    line(x.conv, "conversion", { ci: 0 }); line(x.base, "base", { ci: 1 });
    line(x.a, "spanA", { role: "rise", w: 1 }); line(x.b, "spanB", { role: "fall", w: 1 });
    line(x.lag, "lagging", { ci: 2 });
    R.cloud = [2, 3]; R.ncol = 3; R.future = x.shift;
  } else if (t === "stoch" || t === "stochrsi") {
    x = t === "stoch" ? ecqStoch(D, spec.n, spec.sk, spec.sd) : ecqStochRSI(c, spec.rn, spec.n, spec.sk, spec.sd);
    line(x.k, "k"); line(x.d, "d");
    R.ncol = 2; R.levels = [20, 80]; R.fixed = [0, 100];
  } else if (t === "cci") { line(ecqCCI(D, spec.n)); R.levels = [-100, 100]; }
  else if (t === "willr") { line(ecqWillR(D, spec.n)); R.levels = [-80, -20]; R.fixed = [-100, 0]; }
  else if (t === "adx") {
    x = ecqADX(D, spec.n, spec.sm);
    line(x.adx, "adx"); line(x.plus, "plusDI", { role: "rise", w: 1 }); line(x.minus, "minusDI", { role: "fall", w: 1 });
    R.levels = [25];
  } else if (t === "obv") { line(ecqOBV(D)); R.big = true; }
  else if (t === "mom") { line(ecqMom(c, spec.n)); R.zero = true; }
  else if (t === "roc") { x = ecqROC(c, spec.n); for (i = 0; i < x.length; i++) if (x[i] === x[i]) x[i] *= 100; line(x); R.zero = true; }
  else if (t === "mfi") { line(ecqMFI(D, spec.n)); R.levels = [20, 80]; R.fixed = [0, 100]; }
  else if (t === "cmf") { line(ecqCMF(D, spec.n)); R.zero = true; }
  else if (t === "ao") { R.hist = ecqAO(D, 5, 34); R.histDiff = true; R.zero = true; }
  else if (t === "trix") { line(ecqTRIX(c, spec.n)); R.zero = true; }
  for (i = 0; i < R.lines.length; i++) R.lines[i].B = ECQ_H.blocks(R.lines[i].a);
  if (R.hist) R.histB = ECQ_H.blocks(R.hist);
  return R;
}
// ---- long windows, a piece at a time ----
// A window's sum is added up afresh for every bar (see ecqSMA), so an average of 200 bars over a million takes a few
// tenths of a second: too long to keep a page waiting. ecqJob gives the same figures in pieces: job.run(ms) works for
// about ms milliseconds (one piece at least) and gives the figures (ecqCompute's form) once they are whole, null until
// then. Only for the indicators whose time is all in such windows (ECQ_JOBS), and only where there is enough to do
// (bars times window at least ECQ_JOB_MIN); null otherwise, and the caller works the indicator out in one go.
// The pieces are the same loops over a part of the bars: sums in the same order, the same figures.
var ECQ_JOB_MIN = 2e6;
// ecqSMA for bars i0 to i1 - 1 alone, written into out. bad: the last index before i0 whose value is missing (so far);
// returns the same for i1.
function ecqSMAPart(v, n, out, i0, i1, bad) {
  var n1 = n - 1, i, j, s, x;
  for (i = i0; i < i1; i++) {
    x = v[i];
    if (x - x !== 0) { bad = i; continue; }
    if (i < n1 || bad > i - n) continue;
    s = 0;
    for (j = i - n1; j <= i; j++) s += v[j];
    out[i] = s / n;
  }
  return bad;
}
function ecqWMAPart(v, n, out, i0, i1, bad) {
  var den = n * (n + 1) / 2, n1 = n - 1, i, j, s, x;
  for (i = i0; i < i1; i++) {
    x = v[i];
    if (x - x !== 0) { bad = i; continue; }
    if (i < n1 || bad > i - n) continue;
    s = 0;
    for (j = 0; j < n; j++) s += v[i - j] * (n - j);
    out[i] = s / den;
  }
  return bad;
}
function ecqStdevPart(v, n, mean, out, i0, i1) {
  var i, j, s, m, d;
  for (i = i0; i < i1; i++) {
    m = mean[i];
    if (m !== m) continue;
    s = 0;
    for (j = i - n + 1; j <= i; j++) { d = v[j] - m; s += d * d; }
    out[i] = Math.sqrt(s / n);
  }
  return -1;
}
// ecqCCI's second half: the mean deviation and the index, from the typical prices and their average.
function ecqCCIPart(tp, n, ma, out, i0, i1) {
  var i, j, dev, m;
  for (i = i0; i < i1; i++) {
    m = ma[i];
    if (m !== m) continue;
    dev = 0;
    for (j = i - n + 1; j <= i; j++) dev += Math.abs(tp[j] - m);
    dev /= n;
    if (dev > 0) out[i] = (tp[i] - m) / (0.015 * dev);
  }
  return -1;
}
var ECQ_JOBS = { sma: 1, wma: 1, boll: 1, hma: 1, cci: 1 };
function ecqJob(spec, D) {
  var t = spec.type, I = ECQ_H.ind[t], len = D.n, n = spec.n;
  if (!I || !ECQ_JOBS[t] || !ECQ_T[t] || I.calc || I.compute || !ecqWhole(n) || !(len * n >= ECQ_JOB_MIN) || (t === "hma" && n < 2)) return null;
  var c = I.src && spec.src && spec.src !== "close" ? ecqSource(D, spec.src) : D.c, R = { lines: [], hist: null, levels: null, fixed: null };
  // The steps: each a part function over all the bars (f(i0, i1, bad) gives bad), or a thing done at once (once).
  var steps = [], k = 0, at = 0, bad = -1, x1, x2, x3, x4, now = ECQ_H.now;
  function line(a, name, more) { var ln = { a: a, name: name || "" }; if (more) for (var q in more) ln[q] = more[q]; ln.at = R.lines.length; R.lines.push(ln); return ln; }
  function part(w, f) { steps.push({ w: w, f: f }); }
  function once(f) { steps.push({ once: f }); }
  if (t === "sma") { x1 = ecqNew(len); part(n, function (a, b, z) { return ecqSMAPart(c, n, x1, a, b, z); }); once(function () { line(x1); }); }
  else if (t === "wma") { x1 = ecqNew(len); part(n, function (a, b, z) { return ecqWMAPart(c, n, x1, a, b, z); }); once(function () { line(x1); }); }
  else if (t === "boll") {
    x1 = ecqNew(len); x2 = ecqNew(len); x3 = ecqNew(len);
    part(n, function (a, b, z) { return ecqSMAPart(c, n, x1, a, b, z); });
    part(n, function (a, b) { return ecqStdevPart(c, n, x1, x2, a, b); });
    once(function () {
      var kk = spec.k, lo = x2;
      for (var i = 0; i < len; i++) if (x1[i] === x1[i]) { var w = kk * x2[i]; x3[i] = x1[i] + w; lo[i] = x1[i] - w; }
      R.lines.push({ a: x1, name: "mid" }, { a: x3, name: "up" }, { a: lo, name: "lo" }); R.band = [1, 2];
    });
  } else if (t === "hma") {
    var h1 = Math.floor(n / 2), h3 = Math.max(1, Math.floor(Math.sqrt(n)));
    x1 = ecqNew(len); x2 = ecqNew(len); x3 = ecqNew(len);
    part(h1, function (a, b, z) { return ecqWMAPart(c, h1, x1, a, b, z); });
    part(n, function (a, b, z) { return ecqWMAPart(c, n, x2, a, b, z); });
    once(function () { for (var i = 0; i < len; i++) x1[i] = x1[i] === x1[i] && x2[i] === x2[i] ? 2 * x1[i] - x2[i] : NaN; });
    part(h3, function (a, b, z) { return ecqWMAPart(x1, h3, x3, a, b, z); });
    once(function () { line(x3); });
  } else {
    x4 = ecqTypical(D); x1 = ecqNew(len); x2 = ecqNew(len);
    part(n, function (a, b, z) { return ecqSMAPart(x4, n, x1, a, b, z); });
    part(n, function (a, b) { return ecqCCIPart(x4, n, x1, x2, a, b); });
    once(function () { line(x2); R.levels = [-100, 100]; });
  }
  return {
    run: function (ms) {
      var t0 = now(), i;
      for (;;) {
        var S = steps[k];
        if (!S) break;
        if (S.once) { S.once(); k++; at = 0; bad = -1; continue; }
        // About two million sums to a piece, then a look at the clock.
        var to = Math.min(len, at + Math.max(256, Math.floor(2e6 / S.w)));
        bad = S.f(at, to, bad);
        at = to;
        if (at >= len) { k++; at = 0; bad = -1; }
        if (k < steps.length && !(now() - t0 < ms)) return null;
      }
      for (i = 0; i < R.lines.length; i++) R.lines[i].B = ECQ_H.blocks(R.lines[i].a);
      return R;
    }
  };
}

// The types this file works out. One that a later file gives a calc or compute of its own is left to that.
var ECQ_T = {
  sma: 1, ema: 1, boll: 1, donchian: 1, rsi: 1, macd: 1, atr: 1, volume: 1, wma: 1, hma: 1, vwma: 1, keltner: 1, linreg: 1, psar: 1, supertrend: 1,
  ichimoku: 1, stoch: 1, stochrsi: 1, cci: 1, willr: 1, adx: 1, obv: 1, mom: 1, roc: 1, mfi: 1, cmf: 1, ao: 1, trix: 1
};
var ECQ_PLUGIN = { setup: function (h) { ECQ_H = h; }, compute: ecqCompute, job: ecqJob };
ecFastPlugin(ECQ_PLUGIN);

export { ECQ_PLUGIN, ECQ_T, ECQ_JOBS, ecqJob, ecqCompute, ecqSMA, ecqEMA, ecqRMA, ecqRSI, ecqMACD, ecqBoll, ecqATR, ecqDonchian, ecqROC, ecqWMA, ecqHMA, ecqVWMA, ecqKeltner, ecqSAR, ecqIchimoku, ecqSupertrend, ecqLinReg, ecqStoch, ecqStochRSI, ecqCCI, ecqWillR, ecqADX, ecqOBV, ecqMom, ecqMFI, ecqCMF, ecqAO, ecqTRIX, ecqSource };
