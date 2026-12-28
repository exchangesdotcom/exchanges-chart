// Daily price series and the indicators worked out from them, for every page that uses the history service
// (src/history.js, GET /api/history?a=<asset>): the backtester, and whatever is built on it later. Shared by the
// server and the browser: plain ES5 whose only import is the translation core; scripts/build.mjs drops that line and
// wraps the rest into public/seriesview.js, which sets window.EXS, and the tests load it alone. Every name starts hs.
//
// An asset's key (the alerts' pattern where one exists):
//   c:<coin id>         a coin, US dollars                         (CoinGecko, daily closes, two years)
//   f:<CODE>            units of the currency for one US dollar    (central bank reference rates from Frankfurter)
//   m:XAU|XAG|XPT|XPD   US dollars a troy ounce                    (the same reference prices)
//   s:<MIC>:<SYMBOL>    a share the site carries, its own currency (Twelve Data, open, high, low, close, volume)
//   q:<SYMBOL>          the minute feed's eight symbols, US dollars (Twelve Data, the same)
// The history's rows are compact: a date as the whole number YYYYMMDD (20261125), then either the close alone,
// [d, c], or [d, o, h, l, c, v]; oldest first, one row a day, days without a price left out.
// A series here is { n, d: [dates], c: [closes], o, h, l, v (null without them), ohlc }.
//
// The indicators follow TradingView's conventions, so a figure here is the figure its charts show:
//   SMA   the arithmetic mean of the last n values.
//   EMA   alpha = 2 / (n + 1), started from the SMA of the first n values; nothing before bar n.
//   RMA   Wilder's average: alpha = 1 / n, started the same way.
//   RSI   Up = max(change, 0), Down = max(-change, 0); RS = RMA(Up) / RMA(Down); 100 - 100 / (1 + RS); 100 when RMA(Down) is 0.
//   MACD  EMA(fast) - EMA(slow); signal = EMA of that line; histogram = line - signal.
//   Bollinger  SMA(n) plus and minus k population standard deviations (divided by n).
//   ATR   RMA of the true range: max(H - L, |H - previous C|, |L - previous C|), the first bar H - L. A series of
//         closes only has no range: its true range is |C - previous C|.
//   Donchian  the highest high and the lowest low of the n bars BEFORE this one (today left out).
//   ROC   close / close n bars ago - 1 (a fraction, not a percentage).
// A value that cannot be worked out yet is null.

import { _t } from "./i18n-core.js";

function hsOk(x) { return typeof x === "number" && isFinite(x); }

// ---- keys ----
var HS_METALS = ["XAU", "XAG", "XPT", "XPD"];
// The minute feed's symbols, as Twelve Data writes them (feed:quotes in src/twelve.js).
var HS_QUOTES = ["XBR/USD", "WTI/USD", "URALS/USD", "HG1", "SPY", "QQQ", "DIA", "IWM"];
// A key read strictly: { k: its kind, id, key (as it is written), mic and sym for a share }, or null.
function hsAsset() {}

// ---- dates ----
// A date as YYYYMMDD from a day number (days since 1 January 1970) or from milliseconds, and back. All in UTC.
function hsFromDay(k) { var t = new Date(k * 864e5); return t.getUTCFullYear() * 10000 + (t.getUTCMonth() + 1) * 100 + t.getUTCDate(); }
function hsFromMs(ms) { return hsFromDay(Math.floor(ms / 864e5)); }
function hsMs(d) { return Date.UTC(Math.floor(d / 10000), Math.floor(d / 100) % 100 - 1, d % 100); }
function hsDay(d) { return Math.round(hsMs(d) / 864e5); }
// "2026-11-25" as 20261125, or 0 when it is no date.
function hsFromIso(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  if (!m) return 0;
  var d = Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]);
  return hsFromMs(hsMs(d)) === d ? d : 0;
}
function hsIso(d) { var p = function (x) { return (x < 10 ? "0" : "") + x; }; return Math.floor(d / 10000) + "-" + p(Math.floor(d / 100) % 100) + "-" + p(d % 100); }
// 0 Sunday to 6 Saturday.
function hsWeekday(d) { return new Date(hsMs(d)).getUTCDay(); }

// ---- rows to a series ----
// Reads rows of either layout. A row that is not a date and positive prices is left out; the rest are put in date
// order, the later of two rows for one day kept. A row's high and low are widened to hold its open and close.
function hsSeries() {}
// Whether a day's prices (open, high, low, close) and the close before them look like the two sides of a share split: the
// source then has the day's prices for the new shares and the close before for the old ones, and the change between them
// is one that nobody made (22 December 2026). True only when the whole day is on the far side of the close before (its
// high under it, or its low over it) and the gap at the open is one that no ordinary market makes:
//   3.2 times or more, either way (splits of 1 for 4 and up, and every usual reverse split);
//   or within 8% of 2 or 3 times, or within 3% of 1.5 times, the plain ratios of the smaller splits.
// A real fall by half overnight looks the same: its change is then left out until the daily series, which is adjusted for
// splits, has been read in the evening (finalRow() in src/twelve.js). A price of one or two digits (0.002) moves by such
// steps anyway, so there only the large gap counts.
function hsSplit() {}
// Whether a day ([date, open, high, low, close, volume, the close before it as the source now has it, or null]) belongs to
// shares split since a history that ends with the close "last": the two do not go on one chart.
function hsOther() {}
// A share's long history (kept a day, so it can end a session early) brought up to the page's other figures: day is the
// last session's [YYYYMMDD, open, high, low, close, volume, the close before] or null, days the YYYYMMDD of the closes the page has for the
// past year. The series, with that session added where only it was missing, or put for its own copy of the same day (which
// may have been taken before the figures were final); null when others are missing too. A session of split shares after a
// history of the old ones is left out: the chart would show a fall that was not one.
function hsJoin() {}
// The part of a series from index a up to, not including, index b.
function hsCut() {}
// The first index whose date is at or after d (n when there is none), and the last at or before d (-1 when none).
function hsAtOrAfter(S, d) { var lo = 0, hi = S.n; while (lo < hi) { var m = (lo + hi) >> 1; if (S.d[m] < d) lo = m + 1; else hi = m; } return lo; }
function hsAtOrBefore(S, d) { return hsAtOrAfter(S, d + 1) - 1; }

// ---- two series ----
// The days both have: { d, a, b } with each one's close on those days.
function hsAlign() {}
// A currency pair from two f: series (each the currency's units for one US dollar): the price of one unit of the
// base in the quote currency, on the days both have. null stands for the US dollar itself (EUR/USD: hsPair(EUR, null)).
// Closes only.
function hsPair() {}
// Each value's change on the one before, as a fraction (0.02 for 2%); the first is null.
function hsReturns() {}

// ---- returns, risk and comparison (Phase B: one definition for every page that needs them) ----
// hsLogReturns(v): each value's log return on the one before, ln(v[i] / v[i - 1]); the first is null, and so is any
// where either value is not a positive number. Same length and layout as hsReturns().
function hsLogReturns() {}
// hsVol(returns, perYear): the SAMPLE standard deviation of the returns that are numbers (nulls skipped): the square
// root of the sum of squared differences from their mean divided by n - 1, not by n; then multiplied by
// the square root of perYear (252 for daily returns, 52 for weekly, 12 for monthly; 1 or nothing leaves it as it is).
// null under 2 values.
function hsVol() {}
// hsMaxDrawdown(c): the deepest fall of a list of closes from an earlier high, close to close:
//   dd        the fall as a fraction, 0 or below: c[trough] / c[peak] - 1 (-0.25 for a fall of 25%);
//   peak      the index of the high it fell from: the first index of the highest close so far (a later close equal
//             to it does not move it);
//   trough    the index of the low: the first close at which the deepest fall is reached;
//   recovered the first index after the trough whose close is back at or above the peak's close, -1 when none is.
// Values that are not positive numbers are passed over. Without any fall: { dd: 0, peak: 0, trough: 0, recovered: -1 }
// (indexes 0 point at the first value that is a number). The backtester (btStats() in src/backtest-view.js) and the
// what-if calculator (dcDrawdown() in src/dca-view.js) work it out the same way, in their own code.
function hsMaxDrawdown() {}
// hsCorr(x, y): Pearson's correlation coefficient of two lists taken index by index, over the indexes where both are
// numbers: the sum of the products of each one's differences from its mean, divided by the square root of the
// product of their sums of squared differences. { r, n }: n the number of pairs used; r null (never NaN) when n < 2
// or when either side has no variance (every value the same), and kept within -1 to 1 against rounding.
function hsCorr() {}
// hsResample(S, "w" | "m"): a series of one row for each ISO week (Monday to Sunday) or calendar month that has any
// row: its close is the last close of that week or month, and its date the last day of it that has a price. A
// series with opens, highs and lows gets the week's or month's first open, highest high, lowest low and summed
// volume. Any other period answers the series as it is.
function hsResample() {}
// hsRebase(c, base): each value divided by the first value that is a positive number and multiplied by base (100 when
// it is not given), so the list starts at base; values before that one, and any that is not a number, are null.
function hsRebase() {}

// ---- indicators ----
function hsWhole(n) { return hsOk(n) && n >= 1 && Math.floor(n) === n; }
function hsNulls(len) { var a = []; for (var i = 0; i < len; i++) a.push(null); return a; }
function hsSMA(v, n) {
  var out = hsNulls(v.length);
  if (!hsWhole(n)) return out;
  for (var i = n - 1; i < v.length; i++) {
    var s = 0, ok = true;
    for (var j = i - n + 1; j <= i; j++) { if (!hsOk(v[j])) { ok = false; break; } s += v[j]; }
    if (ok) out[i] = s / n;
  }
  return out;
}
// An average that follows alpha * value + (1 - alpha) * the one before, started from the mean of the first n values
// in a row (so a series that begins with nulls starts n values after they end).
function hsSmooth(v, n, alpha) {
  var out = hsNulls(v.length), run = 0, sum = 0, prev = null;
  if (!hsWhole(n)) return out;
  for (var i = 0; i < v.length; i++) {
    if (!hsOk(v[i])) { if (prev === null) { run = 0; sum = 0; } continue; }
    if (prev === null) {
      run++; sum += v[i];
      if (run === n) { prev = sum / n; out[i] = prev; }
    } else { prev = alpha * v[i] + (1 - alpha) * prev; out[i] = prev; }
  }
  return out;
}
function hsEMA(v, n) { return hsSmooth(v, n, 2 / (n + 1)); }
function hsRMA(v, n) { return hsSmooth(v, n, 1 / n); }
function hsRSI(c, n) {
  var up = [null], dn = [null], i;
  for (i = 1; i < c.length; i++) {
    var ch = hsOk(c[i]) && hsOk(c[i - 1]) ? c[i] - c[i - 1] : null;
    up.push(ch === null ? null : Math.max(ch, 0)); dn.push(ch === null ? null : Math.max(-ch, 0));
  }
  var u = hsRMA(up, n), d = hsRMA(dn, n), out = hsNulls(c.length);
  for (i = 0; i < c.length; i++) if (u[i] !== null && d[i] !== null) out[i] = d[i] === 0 ? 100 : 100 - 100 / (1 + u[i] / d[i]);
  return out;
}
function hsMACD(c, fast, slow, sig) {
  var f = hsEMA(c, fast), s = hsEMA(c, slow), line = hsNulls(c.length), i;
  for (i = 0; i < c.length; i++) if (f[i] !== null && s[i] !== null) line[i] = f[i] - s[i];
  var signal = hsEMA(line, sig), hist = hsNulls(c.length);
  for (i = 0; i < c.length; i++) if (line[i] !== null && signal[i] !== null) hist[i] = line[i] - signal[i];
  return { macd: line, signal: signal, hist: hist };
}
// The population standard deviation of the last n values.
function hsStdev(v, n) {
  var out = hsNulls(v.length), mean = hsSMA(v, n);
  for (var i = 0; i < v.length; i++) {
    if (mean[i] === null) continue;
    var s = 0;
    for (var j = i - n + 1; j <= i; j++) s += (v[j] - mean[i]) * (v[j] - mean[i]);
    out[i] = Math.sqrt(s / n);
  }
  return out;
}
function hsBoll(c, n, k) {
  var mid = hsSMA(c, n), sd = hsStdev(c, n), up = hsNulls(c.length), lo = hsNulls(c.length);
  for (var i = 0; i < c.length; i++) if (mid[i] !== null) { up[i] = mid[i] + k * sd[i]; lo[i] = mid[i] - k * sd[i]; }
  return { mid: mid, up: up, lo: lo };
}
// The true range of each bar of a series (see the head of this file for a series of closes only).
function hsTR(S) {
  var out = [], i;
  for (i = 0; i < S.n; i++) {
    if (S.ohlc) out.push(i ? Math.max(S.h[i] - S.l[i], Math.abs(S.h[i] - S.c[i - 1]), Math.abs(S.l[i] - S.c[i - 1])) : S.h[i] - S.l[i]);
    else out.push(i ? Math.abs(S.c[i] - S.c[i - 1]) : null);
  }
  return out;
}
function hsATR(S, n) { return hsRMA(hsTR(S), n); }
// The highest and the lowest of the last n values, this one included.
function hsHighest(v, n) {
  var out = hsNulls(v.length);
  if (!hsWhole(n)) return out;
  for (var i = n - 1; i < v.length; i++) { var m = -Infinity; for (var j = i - n + 1; j <= i; j++) if (v[j] > m) m = v[j]; out[i] = m; }
  return out;
}
function hsLowest(v, n) {
  var out = hsNulls(v.length);
  if (!hsWhole(n)) return out;
  for (var i = n - 1; i < v.length; i++) { var m = Infinity; for (var j = i - n + 1; j <= i; j++) if (v[j] < m) m = v[j]; out[i] = m; }
  return out;
}
// The Donchian channel of a series: the highest high and lowest low of the n bars before each bar (its closes where
// it has no highs and lows).
function hsDonchian(S, n) {
  var hi = hsHighest(S.ohlc ? S.h : S.c, n), lo = hsLowest(S.ohlc ? S.l : S.c, n), i;
  var H = hsNulls(S.n), L = hsNulls(S.n);
  for (i = 1; i < S.n; i++) { H[i] = hi[i - 1]; L[i] = lo[i - 1]; }
  return { hi: H, lo: L };
}
function hsROC(c, n) {
  var out = hsNulls(c.length);
  if (!hsWhole(n)) return out;
  for (var i = n; i < c.length; i++) if (hsOk(c[i]) && hsOk(c[i - n]) && c[i - n] !== 0) out[i] = c[i] / c[i - n] - 1;
  return out;
}

// ---- more indicators (18 December 2026), for the chart engine's menu; TradingView's definitions unless said ----
//   WMA   weights 1 to n, the newest bar weighing n: sum(w * value) / (n (n + 1) / 2).
//   HMA   Hull: WMA(2 WMA(v, floor(n / 2)) - WMA(v, n), floor(sqrt(n))).
//   VWMA  sum(close * volume) / sum(volume) over n bars; nothing where the n volumes add up to 0.
//   Keltner  EMA(close, n) plus and minus mult times ATR(atrN) (TradingView's "Average True Range" band style).
//   Parabolic SAR  Wilder's stop and reverse as TradingView's ta.sar(start, increment, maximum), from the second bar.
//   Ichimoku  conversion and base lines: the middle of the highest high and lowest low of 9 and 26 bars (this one
//         included); leading span A their average, span B the middle of 52 bars, both drawn displacement - 1 bars
//         ahead; the lagging span the close drawn displacement - 1 bars back (TradingView's offsets).
//   Supertrend  TradingView's ta.supertrend(factor, atrPeriod): bands hl2 -/+ factor * ATR that only tighten, flipping
//         when the close crosses the band in force; direction -1 up (the lower band), 1 down (the upper band).
//   Linear regression channel  least squares through the last n closes, drawn on those n bars only, with bands k times
//         the residuals' standard deviation (divided by n - 1).
//   Stochastic  %K = 100 (close - lowest low) / (highest high - lowest low) over n bars, smoothed by an SMA of sk;
//         %D = SMA(%K, sd). Nothing where the highest and lowest are the same.
//   Stochastic RSI  the stochastic of RSI(rn) over n bars, %K = SMA of it over sk, %D = SMA(%K, sd).
//   CCI   (tp - SMA(tp, n)) / (0.015 * mean absolute deviation of tp from that SMA); tp = (H + L + C) / 3.
//   Williams %R  100 (close - highest high) / (highest high - lowest low) over n bars: -100 to 0.
//   ADX, +DI, -DI  Wilder's directional movement: +DM = rise of the high when it beats the fall of the low and is
//         positive, -DM the other way; DI = 100 RMA(DM) / RMA(true range), each from the second bar (the true range
//         needs the close before); ADX = 100 RMA(|+DI - -DI| / (+DI + -DI)) over sm bars.
//   OBV   a running total from 0 on the first bar: the bar's volume added when the close rises, taken away when it falls.
//   Momentum  close - close n bars ago.  ROC (as a percentage)  100 (close / close n bars ago - 1).
//   MFI   the money flow (tp * volume) of the bars whose tp rose over n bars, against those whose tp fell:
//         100 - 100 / (1 + up / down); 100 when nothing fell. The first bar has no change, so the first value is bar n.
//   CMF   sum over n bars of volume * ((C - L) - (H - C)) / (H - L) (0 where H = L), divided by the n bars' volume.
//   AO    SMA(hl2, 5) - SMA(hl2, 34).   TRIX  10000 * the change of EMA(EMA(EMA(ln close, n), n), n).
// A series of closes only (no highs and lows) uses its closes for both. Window sums give nothing where any value in
// the window is missing; running sums (RMA, EMA, SAR, Supertrend, OBV) step over a bar without a price.

// Highs and lows of a series (closes where it has none), and the typical prices.
function hsHi(S) { return S.ohlc && S.h ? S.h : S.c; }
function hsLo(S) { return S.ohlc && S.l ? S.l : S.c; }
function hsMid(S) {
  var h = hsHi(S), l = hsLo(S), out = hsNulls(S.n);
  for (var i = 0; i < S.n; i++) if (hsOk(h[i]) && hsOk(l[i])) out[i] = (h[i] + l[i]) / 2;
  return out;
}
function hsTypical(S) {
  var h = hsHi(S), l = hsLo(S), out = hsNulls(S.n);
  for (var i = 0; i < S.n; i++) if (hsOk(h[i]) && hsOk(l[i]) && hsOk(S.c[i])) out[i] = (h[i] + l[i] + S.c[i]) / 3;
  return out;
}
// The highest and lowest of the last n values, this one included, with nothing where any of them is missing (a
// window kept with a queue: one pass, whatever n).
function hsMaxN(v, n) { return hsExtN(v, n, 1); }
function hsMinN(v, n) { return hsExtN(v, n, -1); }
function hsExtN(v, n, sgn) {
  var out = hsNulls(v.length), q = [], qh = 0, run = 0;
  if (!hsWhole(n)) return out;
  for (var i = 0; i < v.length; i++) {
    if (!hsOk(v[i])) { run = 0; q = []; qh = 0; continue; }
    run++;
    while (q.length > qh && (v[q[q.length - 1]] - v[i]) * sgn <= 0) q.pop();
    q.push(i);
    if (q[qh] <= i - n) qh++;
    if (run >= n) out[i] = v[q[qh]];
  }
  return out;
}
// The sum of the last n values; nothing where any is missing.
function hsSumN(v, n) {
  var out = hsNulls(v.length), s = 0, run = 0;
  if (!hsWhole(n)) return out;
  for (var i = 0; i < v.length; i++) {
    if (!hsOk(v[i])) { run = 0; s = 0; continue; }
    run++; s += v[i];
    if (run > n) s -= v[i - n];
    if (run >= n) out[i] = s;
  }
  return out;
}
// The indexes of the bars that have a close: the running indicators work on these alone.
function hsHave(S) { var out = []; for (var i = 0; i < S.n; i++) if (hsOk(S.c[i])) out.push(i); return out; }

function hsWMA(v, n) {
  var out = hsNulls(v.length);
  if (!hsWhole(n)) return out;
  var den = n * (n + 1) / 2;
  for (var i = n - 1; i < v.length; i++) {
    var s = 0, ok = true;
    for (var j = 0; j < n; j++) { var x = v[i - j]; if (!hsOk(x)) { ok = false; break; } s += x * (n - j); }
    if (ok) out[i] = s / den;
  }
  return out;
}
function hsHMA(v, n) {
  if (!hsWhole(n) || n < 2) return hsNulls(v.length);
  var a = hsWMA(v, Math.floor(n / 2)), b = hsWMA(v, n), d = hsNulls(v.length);
  for (var i = 0; i < v.length; i++) if (a[i] !== null && b[i] !== null) d[i] = 2 * a[i] - b[i];
  return hsWMA(d, Math.max(1, Math.floor(Math.sqrt(n))));
}
function hsVWMA(S, n) {
  var cv = hsNulls(S.n), v = hsNulls(S.n), i;
  for (i = 0; i < S.n; i++) if (S.v && hsOk(S.v[i]) && S.v[i] >= 0 && hsOk(S.c[i])) { cv[i] = S.c[i] * S.v[i]; v[i] = S.v[i]; }
  var a = hsSumN(cv, n), b = hsSumN(v, n), out = hsNulls(S.n);
  for (i = 0; i < S.n; i++) if (a[i] !== null && b[i] !== null && b[i] > 0) out[i] = a[i] / b[i];
  return out;
}
function hsKeltner(S, n, mult, atrN) {
  var mid = hsEMA(S.c, n), atr = hsATR(S, atrN), up = hsNulls(S.n), lo = hsNulls(S.n);
  for (var i = 0; i < S.n; i++) if (mid[i] !== null && atr[i] !== null) { up[i] = mid[i] + mult * atr[i]; lo[i] = mid[i] - mult * atr[i]; }
  return { mid: mid, up: up, lo: lo };
}
// { sar, up }: the stop at each bar and whether it lies under the price (an uptrend); null on the first bar.
function hsSAR(S, start, inc, max) {
  var H = hsHi(S), L = hsLo(S), C = S.c, ix = hsHave(S), sar = hsNulls(S.n), up = hsNulls(S.n);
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
    sar[i] = result; up[i] = below;
  }
  return { sar: sar, up: up };
}
// { conv, base, a, b, lag, shift }: a and b are as drawn, shift (displacement - 1) bars later than the bar they are
// worked out on, so they run shift bars past the last bar; lag[i] is the close of bar i + shift.
function hsIchimoku(S, conv, base, spanB, disp) {
  var H = hsHi(S), L = hsLo(S), n = S.n, shift = Math.max(0, disp - 1), i;
  function mid(len) { var hi = hsMaxN(H, len), lo = hsMinN(L, len), out = hsNulls(n); for (var j = 0; j < n; j++) if (hi[j] !== null && lo[j] !== null) out[j] = (hi[j] + lo[j]) / 2; return out; }
  var cv = mid(conv), bs = mid(base), sb = mid(spanB), a = hsNulls(n + shift), b = hsNulls(n + shift), lag = hsNulls(n);
  for (i = 0; i < n; i++) {
    if (cv[i] !== null && bs[i] !== null) a[i + shift] = (cv[i] + bs[i]) / 2;
    b[i + shift] = sb[i];
    if (i + shift < n && hsOk(S.c[i + shift])) lag[i] = S.c[i + shift];
  }
  return { conv: cv, base: bs, a: a, b: b, lag: lag, shift: shift };
}
// { st, dir }: the Supertrend line and its direction (-1 up, 1 down), from the first bar with an ATR.
function hsSupertrend(S, factor, n) {
  var atr = hsATR(S, n), H = hsHi(S), L = hsLo(S), C = S.c, ix = hsHave(S), st = hsNulls(S.n), dir = hsNulls(S.n);
  var pu = NaN, pl = NaN, pst = NaN, pc = NaN, had = false;
  for (var k = 0; k < ix.length; k++) {
    var i = ix[k];
    if (atr[i] === null) { had = false; pc = C[i]; continue; }
    var src = (H[i] + L[i]) / 2, ub = src + factor * atr[i], lb = src - factor * atr[i], d;
    if (had) {
      if (!(lb > pl || pc < pl)) lb = pl;
      if (!(ub < pu || pc > pu)) ub = pu;
      d = pst === pu ? (C[i] > ub ? -1 : 1) : (C[i] < lb ? 1 : -1);
    } else d = 1;
    st[i] = d === -1 ? lb : ub; dir[i] = d;
    pu = ub; pl = lb; pst = st[i]; pc = C[i]; had = true;
  }
  return { st: st, dir: dir };
}
// { mid, up, lo, slope }: the channel on the last n bars (nothing before them, nor at all when any of them has no
// close or there are fewer than n).
function hsLinReg(c, n, k) {
  var len = c.length, mid = hsNulls(len), up = hsNulls(len), lo = hsNulls(len), out = { mid: mid, up: up, lo: lo, slope: null }, i;
  if (!hsWhole(n) || n < 2 || len < n) return out;
  var a = len - n, sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (i = 0; i < n; i++) { var y = c[a + i]; if (!hsOk(y)) return out; sx += i; sy += y; sxx += i * i; sxy += i * y; }
  var slope = (n * sxy - sx * sy) / (n * sxx - sx * sx), icp = (sy - slope * sx) / n, ss = 0;
  for (i = 0; i < n; i++) { var r = c[a + i] - (icp + slope * i); ss += r * r; }
  var sd = Math.sqrt(ss / (n - 1));
  for (i = 0; i < n; i++) { var f = icp + slope * i; mid[a + i] = f; up[a + i] = f + k * sd; lo[a + i] = f - k * sd; }
  out.slope = slope;
  return out;
}
// The raw stochastic of v against highs h and lows l over n bars (0 to 100).
function hsStochRaw(v, h, l, n) {
  var hi = hsMaxN(h, n), lo = hsMinN(l, n), out = hsNulls(v.length);
  for (var i = 0; i < v.length; i++) if (hi[i] !== null && lo[i] !== null && hsOk(v[i]) && hi[i] > lo[i]) out[i] = 100 * (v[i] - lo[i]) / (hi[i] - lo[i]);
  return out;
}
function hsStoch(S, n, sk, sd) {
  var k = hsSMA(hsStochRaw(S.c, hsHi(S), hsLo(S), n), sk);
  return { k: k, d: hsSMA(k, sd) };
}
function hsStochRSI(c, rn, n, sk, sd) {
  var r = hsRSI(c, rn), k = hsSMA(hsStochRaw(r, r, r, n), sk);
  return { k: k, d: hsSMA(k, sd) };
}
function hsCCI(S, n) {
  var tp = hsTypical(S), ma = hsSMA(tp, n), out = hsNulls(S.n);
  for (var i = 0; i < S.n; i++) {
    if (ma[i] === null) continue;
    var dev = 0;
    for (var j = i - n + 1; j <= i; j++) dev += Math.abs(tp[j] - ma[i]);
    dev /= n;
    if (dev > 0) out[i] = (tp[i] - ma[i]) / (0.015 * dev);
  }
  return out;
}
function hsWillR(S, n) {
  var hi = hsMaxN(hsHi(S), n), lo = hsMinN(hsLo(S), n), out = hsNulls(S.n);
  for (var i = 0; i < S.n; i++) if (hi[i] !== null && lo[i] !== null && hsOk(S.c[i]) && hi[i] > lo[i]) out[i] = 100 * (S.c[i] - hi[i]) / (hi[i] - lo[i]);
  return out;
}
// { adx, plus, minus }.
function hsADX(S, n, sm) {
  var H = hsHi(S), L = hsLo(S), C = S.c, len = S.n, pdm = hsNulls(len), mdm = hsNulls(len), tr = hsNulls(len), i;
  for (i = 1; i < len; i++) {
    if (!(hsOk(H[i]) && hsOk(L[i]) && hsOk(H[i - 1]) && hsOk(L[i - 1]) && hsOk(C[i - 1]))) continue;
    var u = H[i] - H[i - 1], d = L[i - 1] - L[i];
    pdm[i] = u > d && u > 0 ? u : 0;
    mdm[i] = d > u && d > 0 ? d : 0;
    tr[i] = Math.max(H[i] - L[i], Math.abs(H[i] - C[i - 1]), Math.abs(L[i] - C[i - 1]));
  }
  var t = hsRMA(tr, n), p = hsRMA(pdm, n), m = hsRMA(mdm, n), plus = hsNulls(len), minus = hsNulls(len), dx = hsNulls(len), lp = null, lm = null;
  for (i = 0; i < len; i++) {
    if (t[i] === null) continue;
    // A true range of 0 leaves the last DI in place (TradingView's fixnan).
    if (t[i] > 0) { lp = 100 * p[i] / t[i]; lm = 100 * m[i] / t[i]; }
    if (lp === null) continue;
    plus[i] = lp; minus[i] = lm;
    var s = lp + lm;
    dx[i] = Math.abs(lp - lm) / (s === 0 ? 1 : s);
  }
  var a = hsRMA(dx, sm), adx = hsNulls(len);
  for (i = 0; i < len; i++) if (a[i] !== null) adx[i] = 100 * a[i];
  return { adx: adx, plus: plus, minus: minus };
}
function hsOBV(S) {
  var out = hsNulls(S.n), ix = hsHave(S), tot = 0;
  for (var k = 0; k < ix.length; k++) {
    var i = ix[k];
    if (k > 0) {
      var v = S.v && hsOk(S.v[i]) ? S.v[i] : 0, ch = S.c[i] - S.c[ix[k - 1]];
      tot += ch > 0 ? v : ch < 0 ? -v : 0;
    }
    out[i] = tot;
  }
  return out;
}
function hsMom(c, n) {
  var out = hsNulls(c.length);
  if (!hsWhole(n)) return out;
  for (var i = n; i < c.length; i++) if (hsOk(c[i]) && hsOk(c[i - n])) out[i] = c[i] - c[i - n];
  return out;
}
function hsMFI(S, n) {
  var tp = hsTypical(S), up = hsNulls(S.n), dn = hsNulls(S.n), i;
  for (i = 1; i < S.n; i++) {
    if (tp[i] === null || tp[i - 1] === null || !(S.v && hsOk(S.v[i]))) continue;
    var f = tp[i] * S.v[i];
    up[i] = tp[i] > tp[i - 1] ? f : 0;
    dn[i] = tp[i] < tp[i - 1] ? f : 0;
  }
  var su = hsSumN(up, n), sd = hsSumN(dn, n), out = hsNulls(S.n);
  for (i = 0; i < S.n; i++) {
    if (su[i] === null || sd[i] === null) continue;
    if (sd[i] > 0) out[i] = 100 - 100 / (1 + su[i] / sd[i]);
    else if (su[i] > 0) out[i] = 100;
  }
  return out;
}
function hsCMF(S, n) {
  var H = hsHi(S), L = hsLo(S), C = S.c, ad = hsNulls(S.n), vv = hsNulls(S.n), i;
  for (i = 0; i < S.n; i++) {
    if (!(hsOk(H[i]) && hsOk(L[i]) && hsOk(C[i]) && S.v && hsOk(S.v[i]))) continue;
    ad[i] = H[i] > L[i] ? ((C[i] - L[i]) - (H[i] - C[i])) / (H[i] - L[i]) * S.v[i] : 0;
    vv[i] = S.v[i];
  }
  var a = hsSumN(ad, n), b = hsSumN(vv, n), out = hsNulls(S.n);
  for (i = 0; i < S.n; i++) if (a[i] !== null && b[i] !== null && b[i] > 0) out[i] = a[i] / b[i];
  return out;
}
function hsAO(S, fast, slow) {
  var m = hsMid(S), f = hsSMA(m, fast || 5), s = hsSMA(m, slow || 34), out = hsNulls(S.n);
  for (var i = 0; i < S.n; i++) if (f[i] !== null && s[i] !== null) out[i] = f[i] - s[i];
  return out;
}
function hsTRIX(c, n) {
  var lg = hsNulls(c.length), i;
  for (i = 0; i < c.length; i++) if (hsOk(c[i]) && c[i] > 0) lg[i] = Math.log(c[i]);
  var e = hsEMA(hsEMA(hsEMA(lg, n), n), n), out = hsNulls(c.length);
  for (i = 1; i < c.length; i++) if (e[i] !== null && e[i - 1] !== null) out[i] = 10000 * (e[i] - e[i - 1]);
  return out;
}

// ---- round 5 of the chart engine (22 December 2026): more indicators, for the chart's menu (src/chart-studies.js) ----
// Each is written to its published definition, named below, and each is causal unless it says otherwise: the value at
// a bar uses that bar and earlier ones only. As above, a window gives nothing where any value in it is missing, a
// running sum steps over a bar without a price, and a series of closes only uses its closes for highs, lows and opens.
//   Sources  close, open, high, low, hl2 = (H + L) / 2, hlc3 = (H + L + C) / 3, ohlc4 = (O + H + L + C) / 4.
//   SMMA  the smoothed average, which is Wilder's RMA above under its other name.
//   DEMA  Mulloy: 2 EMA(v) - EMA(EMA(v)).   TEMA  3 EMA - 3 EMA(EMA) + EMA(EMA(EMA)).
//   KAMA  Kaufman: efficiency ratio ER = |v - v n bars ago| / the sum of the n absolute one-bar changes (0 when they
//         add up to 0); smoothing constant sc = (ER (2 / (fast + 1) - 2 / (slow + 1)) + 2 / (slow + 1)) squared;
//         KAMA = previous KAMA + sc (v - previous KAMA). Seeded, as in Kaufman's own tables, with the value of the
//         bar before the first efficiency ratio, so the first KAMA is on bar n + 1.
//   ALMA  Arnaud Legoux: weights exp(-(i - m)^2 / (2 s^2)) for i = 0 (oldest) to n - 1 (newest), m = offset (n - 1),
//         s = n / sigma; the weighted mean of the last n values.
//   McGinley Dynamic  MD = previous MD + (v - previous MD) / (k n (v / previous MD)^4), k = 0.6 in McGinley's paper;
//         the divisor is never let under 1 (it would overshoot the price), and the first MD is the mean of the first
//         n values.
//   %B    (v - lower Bollinger band) / (upper - lower).   Bandwidth  100 (upper - lower) / middle, in per cent.
//   Historical volatility  the sample standard deviation (divided by n - 1) of the last n log returns ln(v / v before),
//         times the square root of the periods in a year, times 100.
//   Aroon  over the last n + 1 bars: Up = 100 (n - bars since the highest high) / n, Down the same for the lowest low;
//         of equal highs (or lows) the newest counts. Oscillator = Up - Down.
//   Vortex  VM+ = |H - previous L|, VM- = |L - previous H|; VI+ = sum of VM+ over n bars / sum of the true ranges.
//   Choppiness  100 log10(sum of the true ranges over n / (highest high - lowest low over n)) / log10(n).
//   DPO   the value floor(n / 2) + 1 bars ago less SMA(v, n) of this bar (the form that does not look ahead).
//   PPO   100 (EMA(fast) - EMA(slow)) / EMA(slow); signal = EMA of it; histogram = PPO - signal.
//   TSI   Blau: 100 EMA(EMA(m, long), short) / EMA(EMA(|m|, long), short), m the one-bar change; signal = EMA(TSI).
//   Ultimate oscillator  Williams: buying pressure BP = C - min(L, previous C), true range TR = max(H, previous C) -
//         min(L, previous C); avg(k) = sum of BP over k / sum of TR over k; 100 (4 avg(7) + 2 avg(14) + avg(28)) / 7.
//   Connors RSI  the mean of three: RSI(v, 3); RSI(2) of the streak (the count of bars in a row the value has risen,
//         negative while it falls, 0 on a bar that is unchanged); and the percentage of the previous 100 one-bar
//         percentage changes that are smaller than this bar's.
//   Fisher transform  Ehlers: x = 0.66 ((hl2 - lowest hl2 of n) / (highest - lowest) - 0.5) + 0.67 previous x, held
//         inside +/-0.999; Fisher = 0.5 ln((1 + x) / (1 - x)) + 0.5 previous Fisher; the trigger is the Fisher of the
//         bar before.
//   Coppock curve  WMA(ROC(14) + ROC(11), 10), the rates of change in per cent.
//   KST   Pring: SMA(ROC(10), 10) + 2 SMA(ROC(15), 10) + 3 SMA(ROC(20), 10) + 4 SMA(ROC(30), 15); signal = SMA(KST, 9).
//   Elder ray  bull power = H - EMA(C, 13); bear power = L - EMA(C, 13).
//   Force index  Elder: EMA((C - previous C) x volume, 13).
//   Ease of movement  Arms: ((H + L) / 2 - (previous H + previous L) / 2) x (H - L) / (volume / 100,000,000), then
//         SMA(14); nothing for a bar without volume.
//   Accumulation/distribution  a running total from 0 of volume x ((C - L) - (H - C)) / (H - L) (0 where H = L).
//   Chaikin oscillator  EMA(A/D, 3) - EMA(A/D, 10).
//   Klinger oscillator  trend T = 1 when H + L + C is above the bar before's, else -1; dm = H - L; cm = previous cm +
//         dm while T is unchanged, else previous dm + dm; volume force VF = volume x |2 dm / cm - 1| x T x 100 (0 where
//         cm is 0); KVO = EMA(VF, 34) - EMA(VF, 55); signal = EMA(KVO, 13).
//   Price volume trend  a running total from 0 of volume x (C - previous C) / previous C.
//   Relative volume  the bar's volume / the mean volume of the n bars before it.
//   VWAP  from the first bar of each period (a day, week, month, quarter or year), or from one chosen bar (anchored):
//         sum(price x volume) / sum(volume), price hlc3 unless another source is asked for. Its deviation is the
//         volume-weighted one: sqrt(sum(volume x price^2) / sum(volume) - VWAP^2); the bands are VWAP +/- 1, 2 and 3
//         of it.
//   Volume profile  the price range of the bars is cut into rows of equal height; each bar's volume is spread evenly
//         over the rows its low-to-high range crosses (all of it in one row when H = L), as up volume when C >= O and
//         down volume otherwise (a series of closes only: against the close before). Point of control: the row with
//         the most volume (the lowest of equals). Value area: from the point of control, the larger of the row above
//         and the row below is added (the one above when equal) until the rows hold the asked share (70 %) of all
//         volume.
//   Pivot points  from the high H, low L and close C of the period before (a week, month or year):
//         classic    P = (H + L + C) / 3; R1 = 2P - L; S1 = 2P - H; R2 = P + (H - L); S2 = P - (H - L);
//                    R3 = H + 2 (P - L); S3 = L - 2 (H - P)
//         Fibonacci  the same P; R and S = P +/- 0.382, 0.618 and 1 times (H - L)
//         Camarilla  R and S 1 to 4 = C +/- 1.1 (H - L) / 12, / 6, / 4 and / 2; P as classic
//         Woodie     P = (H + L + 2C) / 4; R1 = 2P - L; S1 = 2P - H; R2 = P + (H - L); S2 = P - (H - L);
//                    R3 = H + 2 (P - L); S3 = L - 2 (H - P)
//   52-week high and low  the highest high and lowest low of the bars in the 52 weeks (364 days) up to and including
//         this bar, by their times; nothing until the history reaches back that far (less a week).
//   Williams fractals  an up fractal is a bar whose high is above the highs of the two bars before it and the two
//         after it; a down fractal the same with lows below. NOT causal: a fractal is known two bars later.
//   ZigZag  swings of at least pct per cent, from highs and lows: in an up leg the highest high is the leg's extreme;
//         a bar that does not raise it and whose low is pct per cent or more under it turns the extreme into a pivot
//         and starts a down leg from that bar's low; a down leg the same the other way. The first pivot is the lowest
//         low (or highest high) before the first such move. The last leg runs to the extreme so far and moves with it
//         (it repaints, as every ZigZag does).
//   Chandelier exit  Le Beau: long stop = highest high of n bars - mult x ATR(n); short stop = lowest low + mult x ATR.
//   Candlestick patterns  see hsCandles.

var HS_SOURCES = ["close", "open", "high", "low", "hl2", "hlc3", "ohlc4"];
function hsOp(S) { return S.ohlc && S.o ? S.o : S.c; }
// A series' prices by source name (its closes for a name it does not know).
function hsSource(S, name) {
  if (name === "open") return hsOp(S);
  if (name === "high") return hsHi(S);
  if (name === "low") return hsLo(S);
  if (name !== "hl2" && name !== "hlc3" && name !== "ohlc4") return S.c;
  var o = hsOp(S), h = hsHi(S), l = hsLo(S), c = S.c, out = hsNulls(S.n);
  for (var i = 0; i < S.n; i++) {
    if (!(hsOk(h[i]) && hsOk(l[i]) && hsOk(c[i]))) continue;
    out[i] = name === "hl2" ? (h[i] + l[i]) / 2 : name === "hlc3" ? (h[i] + l[i] + c[i]) / 3 : hsOk(o[i]) ? (o[i] + h[i] + l[i] + c[i]) / 4 : null;
  }
  return out;
}
// a[i] op b[i] where both have a value.
function hsZip(a, b, f) { var out = hsNulls(a.length); for (var i = 0; i < a.length; i++) if (a[i] !== null && b[i] !== null && hsOk(a[i]) && hsOk(b[i])) { var x = f(a[i], b[i]); if (hsOk(x)) out[i] = x; } return out; }
// The values that exist and where they were: { ix, x }, for the running indicators.
function hsPack(v) { var ix = [], x = []; for (var i = 0; i < v.length; i++) if (hsOk(v[i])) { ix.push(i); x.push(v[i]); } return { ix: ix, x: x }; }
// The true range of each bar that has prices, against the last close there was before it (the first bar: H - L).
function hsTrueRange(S) {
  var H = hsHi(S), L = hsLo(S), C = S.c, out = hsNulls(S.n), pc = null;
  for (var i = 0; i < S.n; i++) {
    if (!(hsOk(H[i]) && hsOk(L[i]) && hsOk(C[i]))) continue;
    out[i] = pc === null ? H[i] - L[i] : Math.max(H[i] - L[i], Math.abs(H[i] - pc), Math.abs(L[i] - pc));
    pc = C[i];
  }
  return out;
}
// A moving average by name: "ema", "wma", "smma" (Wilder's), "hma", else the simple one.
function hsMA(kind, v, n) { return kind === "ema" ? hsEMA(v, n) : kind === "wma" ? hsWMA(v, n) : kind === "smma" ? hsRMA(v, n) : kind === "hma" ? hsHMA(v, n) : hsSMA(v, n); }
function hsDEMA(v, n) {
  var e1 = hsEMA(v, n), e2 = hsEMA(e1, n);
  return hsZip(e1, e2, function (a, b) { return 2 * a - b; });
}
function hsTEMA(v, n) {
  var e1 = hsEMA(v, n), e2 = hsEMA(e1, n), e3 = hsEMA(e2, n), out = hsNulls(v.length);
  for (var i = 0; i < v.length; i++) if (e1[i] !== null && e2[i] !== null && e3[i] !== null) out[i] = 3 * e1[i] - 3 * e2[i] + e3[i];
  return out;
}
function hsKAMA(v, n, fast, slow) {
  var out = hsNulls(v.length), P = hsPack(v), x = P.x;
  if (!hsWhole(n)) return out;
  var f = 2 / ((fast || 2) + 1), s = 2 / ((slow || 30) + 1), vol = 0, prev = null;
  for (var k = 1; k < x.length; k++) {
    vol += Math.abs(x[k] - x[k - 1]);
    if (k > n) vol -= Math.abs(x[k - n] - x[k - n - 1]);
    if (k < n) continue;
    if (prev === null) prev = x[k - 1];
    var er = vol > 0 ? Math.abs(x[k] - x[k - n]) / vol : 0, sc = er * (f - s) + s;
    prev = prev + sc * sc * (x[k] - prev);
    out[P.ix[k]] = prev;
  }
  return out;
}
function hsALMA(v, n, offset, sigma) {
  var out = hsNulls(v.length);
  if (!hsWhole(n)) return out;
  var m = (hsOk(offset) ? offset : 0.85) * (n - 1), s = n / (hsOk(sigma) && sigma > 0 ? sigma : 6), w = [], tot = 0, i, j;
  for (j = 0; j < n; j++) { w.push(Math.exp(-((j - m) * (j - m)) / (2 * s * s))); tot += w[j]; }
  for (i = n - 1; i < v.length; i++) {
    var sum = 0, ok = true;
    for (j = 0; j < n; j++) { var q = v[i - n + 1 + j]; if (!hsOk(q)) { ok = false; break; } sum += q * w[j]; }
    if (ok) out[i] = sum / tot;
  }
  return out;
}
function hsMcGinley(v, n, k) {
  var out = hsNulls(v.length), P = hsPack(v), x = P.x, md = null, sum = 0;
  if (!hsWhole(n)) return out;
  if (!hsOk(k) || k <= 0) k = 0.6;
  for (var j = 0; j < x.length; j++) {
    if (md === null) {
      sum += x[j];
      if (j === n - 1) { md = sum / n; out[P.ix[j]] = md; }
      continue;
    }
    if (md !== 0) { var r = x[j] / md, den = k * n * r * r * r * r; md = md + (x[j] - md) / (den < 1 ? 1 : den); }
    out[P.ix[j]] = md;
  }
  return out;
}
function hsPctB(v, n, k) {
  var b = hsBoll(v, n, k), out = hsNulls(v.length);
  for (var i = 0; i < v.length; i++) if (b.up[i] !== null && hsOk(v[i]) && b.up[i] > b.lo[i]) out[i] = (v[i] - b.lo[i]) / (b.up[i] - b.lo[i]);
  return out;
}
function hsBBW(v, n, k) {
  var b = hsBoll(v, n, k), out = hsNulls(v.length);
  for (var i = 0; i < v.length; i++) if (b.up[i] !== null && b.mid[i] !== 0) out[i] = 100 * (b.up[i] - b.lo[i]) / b.mid[i];
  return out;
}
function hsHistVol(v, n, perYear) {
  var out = hsNulls(v.length), r = hsNulls(v.length), i;
  if (!hsWhole(n) || n < 2) return out;
  for (i = 1; i < v.length; i++) if (hsOk(v[i]) && hsOk(v[i - 1]) && v[i] > 0 && v[i - 1] > 0) r[i] = Math.log(v[i] / v[i - 1]);
  var mean = hsSMA(r, n), f = Math.sqrt(hsOk(perYear) && perYear > 0 ? perYear : 252) * 100;
  for (i = 0; i < v.length; i++) {
    if (mean[i] === null) continue;
    var s = 0;
    for (var j = i - n + 1; j <= i; j++) s += (r[j] - mean[i]) * (r[j] - mean[i]);
    out[i] = Math.sqrt(s / (n - 1)) * f;
  }
  return out;
}
// Where the highest (sgn 1) or lowest (sgn -1) of the last n values is, the newest of equals; nothing where one of
// them is missing.
function hsArgExtN(v, n, sgn) {
  var out = hsNulls(v.length), q = [], qh = 0, run = 0;
  if (!hsWhole(n)) return out;
  for (var i = 0; i < v.length; i++) {
    if (!hsOk(v[i])) { run = 0; q = []; qh = 0; continue; }
    run++;
    while (q.length > qh && (v[q[q.length - 1]] - v[i]) * sgn <= 0) q.pop();
    q.push(i);
    if (q[qh] <= i - n) qh++;
    if (run >= n) out[i] = q[qh];
  }
  return out;
}
// { up, down, osc }.
function hsAroon(S, n) {
  var hi = hsArgExtN(hsHi(S), n + 1, 1), lo = hsArgExtN(hsLo(S), n + 1, -1), up = hsNulls(S.n), down = hsNulls(S.n), osc = hsNulls(S.n);
  for (var i = 0; i < S.n; i++) {
    if (hi[i] === null || lo[i] === null) continue;
    up[i] = 100 * (n - (i - hi[i])) / n; down[i] = 100 * (n - (i - lo[i])) / n; osc[i] = up[i] - down[i];
  }
  return { up: up, down: down, osc: osc };
}
// { plus, minus }.
function hsVortex(S, n) {
  var H = hsHi(S), L = hsLo(S), C = S.c, vp = hsNulls(S.n), vm = hsNulls(S.n), tr = hsNulls(S.n), i;
  for (i = 1; i < S.n; i++) {
    if (!(hsOk(H[i]) && hsOk(L[i]) && hsOk(H[i - 1]) && hsOk(L[i - 1]) && hsOk(C[i - 1]))) continue;
    vp[i] = Math.abs(H[i] - L[i - 1]); vm[i] = Math.abs(L[i] - H[i - 1]);
    tr[i] = Math.max(H[i] - L[i], Math.abs(H[i] - C[i - 1]), Math.abs(L[i] - C[i - 1]));
  }
  var a = hsSumN(vp, n), b = hsSumN(vm, n), t = hsSumN(tr, n), plus = hsNulls(S.n), minus = hsNulls(S.n);
  for (i = 0; i < S.n; i++) if (t[i] !== null && t[i] > 0) { plus[i] = a[i] / t[i]; minus[i] = b[i] / t[i]; }
  return { plus: plus, minus: minus };
}
function hsChop(S, n) {
  var out = hsNulls(S.n);
  if (!hsWhole(n) || n < 2) return out;
  var t = hsSumN(hsTrueRange(S), n), hi = hsMaxN(hsHi(S), n), lo = hsMinN(hsLo(S), n), ln = Math.log(n);
  for (var i = 0; i < S.n; i++) if (t[i] !== null && hi[i] !== null && lo[i] !== null && hi[i] > lo[i] && t[i] > 0) out[i] = 100 * Math.log(t[i] / (hi[i] - lo[i])) / ln;
  return out;
}
function hsDPO(v, n) {
  var out = hsNulls(v.length), ma = hsSMA(v, n), back = Math.floor(n / 2) + 1;
  for (var i = back; i < v.length; i++) if (ma[i] !== null && hsOk(v[i - back])) out[i] = v[i - back] - ma[i];
  return out;
}
// { ppo, signal, hist }.
function hsPPO(v, fast, slow, sig) {
  var f = hsEMA(v, fast), s = hsEMA(v, slow), line = hsNulls(v.length), i;
  for (i = 0; i < v.length; i++) if (f[i] !== null && s[i] !== null && s[i] !== 0) line[i] = 100 * (f[i] - s[i]) / s[i];
  var signal = hsEMA(line, sig);
  return { ppo: line, signal: signal, hist: hsZip(line, signal, function (a, b) { return a - b; }) };
}
// { tsi, signal }.
function hsTSI(v, lng, sht, sig) {
  var m = hsNulls(v.length), am = hsNulls(v.length), i;
  for (i = 1; i < v.length; i++) if (hsOk(v[i]) && hsOk(v[i - 1])) { m[i] = v[i] - v[i - 1]; am[i] = Math.abs(m[i]); }
  var a = hsEMA(hsEMA(m, lng), sht), b = hsEMA(hsEMA(am, lng), sht), tsi = hsNulls(v.length);
  for (i = 0; i < v.length; i++) if (a[i] !== null && b[i] !== null && b[i] !== 0) tsi[i] = 100 * a[i] / b[i];
  return { tsi: tsi, signal: hsEMA(tsi, sig) };
}
function hsUO(S, n1, n2, n3) {
  var H = hsHi(S), L = hsLo(S), C = S.c, bp = hsNulls(S.n), tr = hsNulls(S.n), out = hsNulls(S.n), i;
  for (i = 1; i < S.n; i++) {
    if (!(hsOk(H[i]) && hsOk(L[i]) && hsOk(C[i]) && hsOk(C[i - 1]))) continue;
    var lo = Math.min(L[i], C[i - 1]);
    bp[i] = C[i] - lo; tr[i] = Math.max(H[i], C[i - 1]) - lo;
  }
  var b1 = hsSumN(bp, n1), t1 = hsSumN(tr, n1), b2 = hsSumN(bp, n2), t2 = hsSumN(tr, n2), b3 = hsSumN(bp, n3), t3 = hsSumN(tr, n3);
  for (i = 0; i < S.n; i++) if (b1[i] !== null && b2[i] !== null && b3[i] !== null && t1[i] > 0 && t2[i] > 0 && t3[i] > 0) out[i] = 100 * (4 * b1[i] / t1[i] + 2 * b2[i] / t2[i] + b3[i] / t3[i]) / 7;
  return out;
}
function hsConnorsRSI(v, rn, sn, pn) {
  var len = v.length, st = hsNulls(len), ch = hsNulls(len), pr = hsNulls(len), out = hsNulls(len), i, j;
  if (!hsWhole(pn)) return out;
  for (i = 0; i < len; i++) {
    if (!hsOk(v[i])) continue;
    if (i === 0 || !hsOk(v[i - 1])) { st[i] = 0; continue; }
    var p = st[i - 1] === null ? 0 : st[i - 1];
    st[i] = v[i] > v[i - 1] ? (p > 0 ? p + 1 : 1) : v[i] < v[i - 1] ? (p < 0 ? p - 1 : -1) : 0;
    if (v[i - 1] !== 0) ch[i] = 100 * (v[i] / v[i - 1] - 1);
  }
  for (i = pn; i < len; i++) {
    if (ch[i] === null) continue;
    var less = 0, ok = true;
    for (j = i - pn; j < i; j++) { if (ch[j] === null) { ok = false; break; } if (ch[j] < ch[i]) less++; }
    if (ok) pr[i] = 100 * less / pn;
  }
  var a = hsRSI(v, rn), b = hsRSI(st, sn);
  for (i = 0; i < len; i++) if (a[i] !== null && b[i] !== null && pr[i] !== null) out[i] = (a[i] + b[i] + pr[i]) / 3;
  return out;
}
// { fisher, trigger }.
function hsFisher(S, n) {
  var p = hsMid(S), hi = hsMaxN(p, n), lo = hsMinN(p, n), fisher = hsNulls(S.n), trigger = hsNulls(S.n), x = 0, f = 0, had = false;
  for (var i = 0; i < S.n; i++) {
    if (hi[i] === null || lo[i] === null) continue;
    x = 0.66 * ((hi[i] > lo[i] ? (p[i] - lo[i]) / (hi[i] - lo[i]) : 0.5) - 0.5) + 0.67 * x;
    if (x > 0.999) x = 0.999; else if (x < -0.999) x = -0.999;
    if (had) trigger[i] = f;
    f = 0.5 * Math.log((1 + x) / (1 - x)) + 0.5 * f;
    fisher[i] = f; had = true;
  }
  return { fisher: fisher, trigger: trigger };
}
// The rate of change in per cent.
function hsROCP(v, n) { var r = hsROC(v, n); for (var i = 0; i < r.length; i++) if (r[i] !== null) r[i] *= 100; return r; }
function hsCoppock(v, wn, r1, r2) {
  return hsWMA(hsZip(hsROCP(v, r1), hsROCP(v, r2), function (a, b) { return a + b; }), wn);
}
// { kst, signal }; r: the four rates of change's lengths, s: their averages' lengths.
function hsKST(v, r, s, sig) {
  var kst = hsNulls(v.length), parts = [], k, i;
  for (k = 0; k < 4; k++) parts.push(hsSMA(hsROCP(v, r[k]), s[k]));
  for (i = 0; i < v.length; i++) {
    var sum = 0, ok = true;
    for (k = 0; k < 4; k++) { if (parts[k][i] === null) { ok = false; break; } sum += (k + 1) * parts[k][i]; }
    if (ok) kst[i] = sum;
  }
  return { kst: kst, signal: hsSMA(kst, sig) };
}
// { bull, bear }.
function hsElderRay(S, n) {
  var e = hsEMA(S.c, n);
  return { bull: hsZip(hsHi(S), e, function (a, b) { return a - b; }), bear: hsZip(hsLo(S), e, function (a, b) { return a - b; }) };
}
function hsForce(S, n) {
  var raw = hsNulls(S.n);
  for (var i = 1; i < S.n; i++) if (hsOk(S.c[i]) && hsOk(S.c[i - 1]) && S.v && hsOk(S.v[i])) raw[i] = (S.c[i] - S.c[i - 1]) * S.v[i];
  return hsEMA(raw, n);
}
function hsEOM(S, n) {
  var H = hsHi(S), L = hsLo(S), raw = hsNulls(S.n);
  for (var i = 1; i < S.n; i++) {
    if (!(hsOk(H[i]) && hsOk(L[i]) && hsOk(H[i - 1]) && hsOk(L[i - 1]) && S.v && hsOk(S.v[i]) && S.v[i] > 0)) continue;
    raw[i] = ((H[i] + L[i]) / 2 - (H[i - 1] + L[i - 1]) / 2) * (H[i] - L[i]) / (S.v[i] / 1e8);
  }
  return hsSMA(raw, n);
}
function hsADL(S) {
  var H = hsHi(S), L = hsLo(S), C = S.c, out = hsNulls(S.n), tot = 0;
  for (var i = 0; i < S.n; i++) {
    if (!(hsOk(H[i]) && hsOk(L[i]) && hsOk(C[i]))) continue;
    var v = S.v && hsOk(S.v[i]) ? S.v[i] : 0;
    if (H[i] > L[i]) tot += v * ((C[i] - L[i]) - (H[i] - C[i])) / (H[i] - L[i]);
    out[i] = tot;
  }
  return out;
}
function hsChaikinOsc(S, fast, slow) {
  var a = hsADL(S);
  return hsZip(hsEMA(a, fast), hsEMA(a, slow), function (x, y) { return x - y; });
}
// { kvo, signal }.
function hsKlinger(S, fast, slow, sig) {
  var H = hsHi(S), L = hsLo(S), C = S.c, vf = hsNulls(S.n), ph = null, pdm = 0, pcm = 0, pt = 0;
  for (var i = 0; i < S.n; i++) {
    if (!(hsOk(H[i]) && hsOk(L[i]) && hsOk(C[i]))) continue;
    var hlc = H[i] + L[i] + C[i], dm = H[i] - L[i];
    if (ph !== null) {
      var t = hlc > ph ? 1 : -1, cm = t === pt ? pcm + dm : pdm + dm, v = S.v && hsOk(S.v[i]) ? S.v[i] : 0;
      vf[i] = cm !== 0 ? v * Math.abs(2 * dm / cm - 1) * t * 100 : 0;
      pt = t; pcm = cm;
    }
    ph = hlc; pdm = dm;
  }
  var kvo = hsZip(hsEMA(vf, fast), hsEMA(vf, slow), function (x, y) { return x - y; });
  return { kvo: kvo, signal: hsEMA(kvo, sig) };
}
function hsPVT(S) {
  var out = hsNulls(S.n), tot = 0, pc = null;
  for (var i = 0; i < S.n; i++) {
    if (!hsOk(S.c[i])) continue;
    if (pc !== null && pc !== 0) tot += (S.v && hsOk(S.v[i]) ? S.v[i] : 0) * (S.c[i] - pc) / pc;
    out[i] = tot; pc = S.c[i];
  }
  return out;
}
function hsRelVol(S, n) {
  var out = hsNulls(S.n), v = hsNulls(S.n), i;
  for (i = 0; i < S.n; i++) if (S.v && hsOk(S.v[i])) v[i] = S.v[i];
  var sum = hsSumN(v, n);
  for (i = 1; i < S.n; i++) if (v[i] !== null && sum[i - 1] !== null && sum[i - 1] > 0) out[i] = v[i] / (sum[i - 1] / n);
  return out;
}
// { vwap, sd }: p the prices to weigh (hsSource), pid a period's number for every bar (a new one starts the sums
// again; null for one period), first the first bar to count (the anchor; 0 when not given).
function hsVWAP(S, p, pid, first) {
  var vwap = hsNulls(S.n), sd = hsNulls(S.n), pv = 0, vv = 0, pv2 = 0, cur = null, started = false;
  for (var i = hsOk(first) && first > 0 ? Math.floor(first) : 0; i < S.n; i++) {
    if (pid && (!started || pid[i] !== cur)) { pv = vv = pv2 = 0; cur = pid[i]; }
    started = true;
    if (!hsOk(p[i])) continue;
    var v = S.v && hsOk(S.v[i]) && S.v[i] > 0 ? S.v[i] : 0;
    pv += p[i] * v; vv += v; pv2 += p[i] * p[i] * v;
    if (vv > 0) { vwap[i] = pv / vv; sd[i] = Math.sqrt(Math.max(0, pv2 / vv - vwap[i] * vwap[i])); }
  }
  return { vwap: vwap, sd: sd };
}
// The volume profile of bars i0 to i1: { lo, hi, step, rows, up, dn, tot (a list a row, the lowest first), max (the
// largest row), total, poc, vaLo, vaHi (rows), pocPrice, vah, val (prices) }; null without prices or volume there.
function hsVolProfile(S, i0, i1, rows, vaPct) {
  var H = hsHi(S), L = hsLo(S), C = S.c, O = S.ohlc && S.o ? S.o : null, lo = Infinity, hi = -Infinity, i, r;
  i0 = Math.max(0, i0); i1 = Math.min(S.n - 1, i1);
  rows = hsWhole(rows) ? Math.min(rows, 500) : 24;
  for (i = i0; i <= i1; i++) if (hsOk(C[i]) && hsOk(H[i]) && hsOk(L[i])) { if (L[i] < lo) lo = L[i]; if (H[i] > hi) hi = H[i]; }
  if (!(hi >= lo)) return null;
  if (hi === lo) rows = 1;
  var step = hi > lo ? (hi - lo) / rows : 1, up = [], dn = [], tot = [], total = 0, pc = null;
  for (r = 0; r < rows; r++) { up.push(0); dn.push(0); tot.push(0); }
  // The close before the first bar, for a series without opens.
  if (!O) for (i = i0 - 1; i >= 0 && i > i0 - 50; i--) if (hsOk(C[i])) { pc = C[i]; break; }
  for (i = i0; i <= i1; i++) {
    if (!(hsOk(C[i]) && hsOk(H[i]) && hsOk(L[i]))) continue;
    var v = S.v && hsOk(S.v[i]) && S.v[i] > 0 ? S.v[i] : 0, isUp = O && hsOk(O[i]) ? C[i] >= O[i] : pc === null || C[i] >= pc, side = isUp ? up : dn;
    pc = C[i];
    if (!v) continue;
    total += v;
    var a = Math.min(rows - 1, Math.max(0, Math.floor((L[i] - lo) / step))), b = Math.min(rows - 1, Math.max(0, Math.floor((H[i] - lo) / step)));
    if (!(H[i] > L[i]) || a === b) { side[a] += v; continue; }
    for (r = a; r <= b; r++) {
      var part = Math.min(H[i], lo + (r + 1) * step) - Math.max(L[i], lo + r * step);
      if (part > 0) side[r] += v * part / (H[i] - L[i]);
    }
  }
  if (!(total > 0)) return null;
  var poc = 0, max = 0;
  for (r = 0; r < rows; r++) { tot[r] = up[r] + dn[r]; if (tot[r] > max) { max = tot[r]; poc = r; } }
  return hsValueArea({ lo: lo, hi: hi, step: step, rows: rows, up: up, dn: dn, tot: tot, max: max, total: total, poc: poc }, vaPct);
}
// A profile's value area: from its busiest row out, the busier neighbour first, until it holds vaPct per cent of all.
function hsValueArea(p, vaPct) {
  var tot = p.tot, want = p.total * (hsOk(vaPct) && vaPct > 0 && vaPct <= 100 ? vaPct : 70) / 100, sum = tot[p.poc], vl = p.poc, vh = p.poc;
  while (sum < want && (vl > 0 || vh < p.rows - 1)) {
    var above = vh + 1 < p.rows ? tot[vh + 1] : -1, below = vl > 0 ? tot[vl - 1] : -1;
    if (above >= below) { vh++; sum += above; } else { vl--; sum += below; }
  }
  p.vaLo = vl; p.vaHi = vh;
  p.pocPrice = p.lo + (p.poc + 0.5) * p.step; p.vah = p.lo + (vh + 1) * p.step; p.val = p.lo + vl * p.step;
  return p;
}

// Pivot points: { p, r: [R1 ...], s: [S1 ...] }, each a list a bar, from the period before the bar's own; pid: a
// period's number for every bar; kind: "classic", "fib", "camarilla" or "woodie". Nothing in the first period.
function hsPivots(S, pid, kind) {
  var H = hsHi(S), L = hsLo(S), C = S.c, n = S.n, nl = kind === "camarilla" ? 4 : 3, out = { p: hsNulls(n), r: [], s: [] }, k, i;
  for (k = 0; k < nl; k++) { out.r.push(hsNulls(n)); out.s.push(hsNulls(n)); }
  var ph = -Infinity, pl = Infinity, pc = null, cur = null, lv = null, any = false;
  for (i = 0; i < n; i++) {
    if (!any || pid[i] !== cur) {
      // A new period: the levels come from the one that just ended (none when it had no prices).
      lv = null;
      if (pc !== null) {
        var h = ph, l = pl, c = pc, w = h - l, P = kind === "woodie" ? (h + l + 2 * c) / 4 : (h + l + c) / 3;
        if (kind === "fib") lv = { p: P, r: [P + 0.382 * w, P + 0.618 * w, P + w], s: [P - 0.382 * w, P - 0.618 * w, P - w] };
        else if (kind === "camarilla") lv = { p: P, r: [c + 1.1 * w / 12, c + 1.1 * w / 6, c + 1.1 * w / 4, c + 1.1 * w / 2], s: [c - 1.1 * w / 12, c - 1.1 * w / 6, c - 1.1 * w / 4, c - 1.1 * w / 2] };
        else lv = { p: P, r: [2 * P - l, P + w, h + 2 * (P - l)], s: [2 * P - h, P - w, l - 2 * (h - P)] };
      }
      ph = -Infinity; pl = Infinity; pc = null; cur = pid[i]; any = true;
    }
    if (lv) { out.p[i] = lv.p; for (k = 0; k < nl; k++) { out.r[k][i] = lv.r[k]; out.s[k][i] = lv.s[k]; } }
    if (hsOk(C[i]) && hsOk(H[i]) && hsOk(L[i])) { if (H[i] > ph) ph = H[i]; if (L[i] < pl) pl = L[i]; pc = C[i]; }
  }
  return out;
}
// { hi, lo }: the highest high and lowest low of the bars whose time is within span ms up to each bar (t: the bars'
// times in ms); nothing until the first bar is at least span less a week before it.
function hsHiLoSpan(S, t, span) {
  var H = hsHi(S), L = hsLo(S), n = S.n, hi = hsNulls(n), lo = hsNulls(n), qh = [], ql = [], a = 0, b = 0, first = -1;
  for (var i = 0; i < n; i++) {
    if (!(hsOk(H[i]) && hsOk(L[i]))) continue;
    if (first < 0) first = i;
    while (qh.length > a && H[qh[qh.length - 1]] <= H[i]) qh.pop();
    qh.push(i);
    while (ql.length > b && L[ql[ql.length - 1]] >= L[i]) ql.pop();
    ql.push(i);
    while (t[qh[a]] <= t[i] - span) a++;
    while (t[ql[b]] <= t[i] - span) b++;
    if (t[i] - t[first] >= span - 6048e5) { hi[i] = H[qh[a]]; lo[i] = L[ql[b]]; }
  }
  return { hi: hi, lo: lo };
}
// { up, down }: true on the bars that are Williams fractals (k bars either side, 2 when not given).
function hsFractals(S, k) {
  var H = hsHi(S), L = hsLo(S), n = S.n, up = [], down = [], i, j;
  k = hsWhole(k) ? k : 2;
  for (i = 0; i < n; i++) { up.push(false); down.push(false); }
  for (i = k; i < n - k; i++) {
    if (!(hsOk(H[i]) && hsOk(L[i]))) continue;
    var u = true, d = true;
    for (j = 1; j <= k; j++) {
      if (!(hsOk(H[i - j]) && hsOk(H[i + j]) && hsOk(L[i - j]) && hsOk(L[i + j]))) { u = d = false; break; }
      if (!(H[i - j] < H[i] && H[i + j] < H[i])) u = false;
      if (!(L[i - j] > L[i] && L[i + j] > L[i])) d = false;
    }
    up[i] = u; down[i] = d;
  }
  return { up: up, down: down };
}
// { piv: [{ i, v, hi, open? }], line }: the pivots in order (hi: a high; open: the last, unfinished one) and the line
// through them, a value a bar, straight between pivots.
function hsZigZag(S, pct) {
  var H = hsHi(S), L = hsLo(S), n = S.n, piv = [], line = hsNulls(n), f = (hsOk(pct) && pct > 0 ? pct : 5) / 100;
  var dir = 0, ei = -1, ev = 0, mxI = -1, mx = -Infinity, mnI = -1, mn = Infinity, i, k;
  // Whether x is the reversal or more above (rose) or under (fell) the level: as a share of the level, so that a
  // move of exactly the reversal counts (100 to 110 at 10 %).
  function rose(base, x) { return base > 0 && (x - base) / base >= f; }
  function fell(base, x) { return base > 0 && (base - x) / base >= f; }
  for (i = 0; i < n; i++) {
    if (!(hsOk(H[i]) && hsOk(L[i]))) continue;
    if (dir === 0) {
      if (mnI >= 0 && rose(mn, H[i])) { piv.push({ i: mnI, v: mn, hi: false }); dir = 1; ei = i; ev = H[i]; }
      else if (mxI >= 0 && fell(mx, L[i])) { piv.push({ i: mxI, v: mx, hi: true }); dir = -1; ei = i; ev = L[i]; }
      else { if (H[i] > mx) { mx = H[i]; mxI = i; } if (L[i] < mn) { mn = L[i]; mnI = i; } }
    } else if (dir === 1) {
      if (H[i] > ev) { ev = H[i]; ei = i; }
      else if (fell(ev, L[i])) { piv.push({ i: ei, v: ev, hi: true }); dir = -1; ei = i; ev = L[i]; }
    } else if (L[i] < ev) { ev = L[i]; ei = i; }
    else if (rose(ev, H[i])) { piv.push({ i: ei, v: ev, hi: false }); dir = 1; ei = i; ev = H[i]; }
  }
  if (dir !== 0) piv.push({ i: ei, v: ev, hi: dir === 1, open: true });
  for (k = 0; k < piv.length; k++) {
    line[piv[k].i] = piv[k].v;
    if (k === 0) continue;
    var a = piv[k - 1], b = piv[k];
    for (i = a.i + 1; i < b.i; i++) line[i] = a.v + (b.v - a.v) * (i - a.i) / (b.i - a.i);
  }
  return { piv: piv, line: line };
}
// { long, short }.
function hsChandelier(S, n, mult) {
  var atr = hsATR(S, n), hi = hsMaxN(hsHi(S), n), lo = hsMinN(hsLo(S), n), lng = hsNulls(S.n), sht = hsNulls(S.n);
  for (var i = 0; i < S.n; i++) if (atr[i] !== null && hi[i] !== null && lo[i] !== null) { lng[i] = hi[i] - mult * atr[i]; sht[i] = lo[i] + mult * atr[i]; }
  return { long: lng, short: sht };
}
// Candlestick patterns, each by one exact rule (there is no single agreed wording of any of them; these follow Nison's
// descriptions with the thresholds written out). For a bar: body = |C - O|, range = H - L, upper shadow = H - max(O, C),
// lower shadow = min(O, C) - L; "up" C > O, "down" C < O. "After a fall" means the bar before the pattern's first bar
// closed under the simple average of the five closes ending with it; "after a rise", above it. A pattern is marked on
// its last bar. The names in HS_PATTERNS, in order, with the bit each takes in the lists returned:
//   doji      (neutral) the body is at most 5 % of the range, and the range is not 0.
//   hammer    (bullish) after a fall: not a doji, the lower shadow at least twice the body, the upper shadow at most
//             10 % of the range.
//   star      shooting star (bearish) after a rise: not a doji, the upper shadow at least twice the body, the lower
//             shadow at most 10 % of the range.
//   engulf    bullish engulfing, after a fall: a down bar, then an up bar that opens at or under the first's close and
//             closes at or above its open, with a larger body. Bearish engulfing, after a rise: the mirror image.
//   harami    bullish, after a fall: a down bar, then an up bar whose body lies inside the first's body and is smaller.
//             Bearish, after a rise: the mirror image.
//   pierce    piercing line (bullish), after a fall: a down bar, then an up bar that opens under the first's close and
//             closes above the middle of its body but under its open. Dark cloud cover (bearish), after a rise: an up
//             bar, then a down bar that opens above its close and closes under the middle of its body but above its open.
//   mstar     morning star (bullish), after a fall: a down bar; a bar whose body is at most 30 % of the first's and lies
//             at or under the first's close; an up bar that closes above the middle of the first's body. Evening star
//             (bearish), after a rise: the mirror image.
//   soldiers  three white soldiers (bullish): three up bars, each closing above the one before, the second and third
//             opening inside the body of the bar before, each with an upper shadow of at most 25 % of its range.
//             Three black crows (bearish): the mirror image.
//   inside    (neutral) the high is under the high before and the low above the low before.
//   outside   (neutral) the high is above the high before and the low under the low before.
// Returns { bull, bear, neut }: for each bar a whole number whose bits say which patterns end there. A series without
// opens, highs and lows has no candles, so every list is zeros.
var HS_PATTERNS = ["doji", "hammer", "star", "engulf", "harami", "pierce", "mstar", "soldiers", "inside", "outside"];
function hsCandles(S) {
  var n = S.n, bull = [], bear = [], neut = [], i;
  for (i = 0; i < n; i++) { bull.push(0); bear.push(0); neut.push(0); }
  if (!S.ohlc || !S.o || !S.h || !S.l) return { bull: bull, bear: bear, neut: neut };
  var O = S.o, H = S.h, L = S.l, C = S.c, ma = hsSMA(C, 5);
  function ok(j) { return j >= 0 && hsOk(O[j]) && hsOk(H[j]) && hsOk(L[j]) && hsOk(C[j]); }
  function fall(j) { return j >= 0 && ma[j] !== null && C[j] < ma[j]; }
  function rise(j) { return j >= 0 && ma[j] !== null && C[j] > ma[j]; }
  function body(j) { return Math.abs(C[j] - O[j]); }
  function doji(j) { return H[j] > L[j] && body(j) <= 0.05 * (H[j] - L[j]); }
  for (i = 0; i < n; i++) {
    if (!ok(i)) continue;
    var rg = H[i] - L[i], bd = body(i), us = H[i] - Math.max(O[i], C[i]), ls = Math.min(O[i], C[i]) - L[i], up = C[i] > O[i], dn = C[i] < O[i];
    if (doji(i)) neut[i] |= 1;
    if (rg > 0 && !doji(i)) {
      if (fall(i - 1) && ls >= 2 * bd && us <= 0.1 * rg) bull[i] |= 2;
      if (rise(i - 1) && us >= 2 * bd && ls <= 0.1 * rg) bear[i] |= 4;
    }
    if (!ok(i - 1)) continue;
    var a = i - 1, ab = body(a), aUp = C[a] > O[a], aDn = C[a] < O[a], aMid = (O[a] + C[a]) / 2;
    if (H[i] < H[a] && L[i] > L[a]) neut[i] |= 256;
    if (H[i] > H[a] && L[i] < L[a]) neut[i] |= 512;
    if (fall(a) && aDn && up) {
      if (O[i] <= C[a] && C[i] >= O[a] && bd > ab) bull[i] |= 8;
      if (O[i] >= C[a] && C[i] <= O[a] && bd < ab) bull[i] |= 16;
      if (O[i] < C[a] && C[i] > aMid && C[i] < O[a]) bull[i] |= 32;
    }
    if (rise(a) && aUp && dn) {
      if (O[i] >= C[a] && C[i] <= O[a] && bd > ab) bear[i] |= 8;
      if (O[i] <= C[a] && C[i] >= O[a] && bd < ab) bear[i] |= 16;
      if (O[i] > C[a] && C[i] < aMid && C[i] > O[a]) bear[i] |= 32;
    }
    if (!ok(i - 2)) continue;
    var b = i - 2, bb = body(b), bMid = (O[b] + C[b]) / 2;
    if (fall(b) && C[b] < O[b] && ab <= 0.3 * bb && Math.max(O[a], C[a]) <= C[b] && up && C[i] > bMid) bull[i] |= 64;
    if (rise(b) && C[b] > O[b] && ab <= 0.3 * bb && Math.min(O[a], C[a]) >= C[b] && dn && C[i] < bMid) bear[i] |= 64;
    if (C[b] > O[b] && aUp && up && C[a] > C[b] && C[i] > C[a] && O[a] > O[b] && O[a] < C[b] && O[i] > O[a] && O[i] < C[a] &&
      H[b] - C[b] <= 0.25 * (H[b] - L[b]) && H[a] - C[a] <= 0.25 * (H[a] - L[a]) && us <= 0.25 * rg) bull[i] |= 128;
    if (C[b] < O[b] && aDn && dn && C[a] < C[b] && C[i] < C[a] && O[a] < O[b] && O[a] > C[b] && O[i] < O[a] && O[i] > C[a] &&
      C[b] - L[b] <= 0.25 * (H[b] - L[b]) && C[a] - L[a] <= 0.25 * (H[a] - L[a]) && ls <= 0.25 * rg) bear[i] |= 128;
  }
  return { bull: bull, bear: bear, neut: neut };
}

// ---- where the prices come from ----
// The credit that goes near every chart and table drawn from a history, by its source (the history's "src").
function hsCredit() { return ""; }

export { hsOk, hsZip, hsWhole, hsStochRaw, hsOp, hsNulls, hsMid, hsLo, hsHi, HS_METALS, HS_QUOTES, hsAsset, hsFromDay, hsFromMs, hsMs, hsDay, hsFromIso, hsIso, hsWeekday, hsSeries, hsSplit, hsOther, hsJoin, hsCut, hsAtOrAfter, hsAtOrBefore, hsAlign, hsPair, hsReturns,
  hsLogReturns, hsVol, hsMaxDrawdown, hsCorr, hsResample, hsRebase,
  hsSMA, hsSmooth, hsEMA, hsRMA, hsRSI, hsMACD, hsStdev, hsBoll, hsTR, hsATR, hsHighest, hsLowest, hsDonchian, hsROC,
  hsMaxN, hsMinN, hsSumN, hsWMA, hsHMA, hsVWMA, hsKeltner, hsSAR, hsIchimoku, hsSupertrend, hsLinReg, hsStoch, hsStochRSI, hsCCI, hsWillR, hsADX, hsOBV,
  hsMom, hsMFI, hsCMF, hsAO, hsTRIX, hsCredit,
  HS_SOURCES, HS_PATTERNS, hsSource, hsTrueRange, hsMA, hsDEMA, hsTEMA, hsKAMA, hsALMA, hsMcGinley, hsPctB, hsBBW, hsHistVol, hsAroon, hsVortex, hsChop, hsDPO, hsPPO, hsTSI, hsUO, hsConnorsRSI,
  hsFisher, hsROCP, hsCoppock, hsKST, hsElderRay, hsForce, hsEOM, hsADL, hsChaikinOsc, hsKlinger, hsPVT, hsRelVol, hsVWAP, hsVolProfile, hsValueArea, hsPivots, hsHiLoSpan, hsFractals, hsZigZag,
  hsChandelier, hsCandles };
