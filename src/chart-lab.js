// The strategy test of the exchanges.com price chart (round 5, 22 December 2026): a trader writes when to buy and sell
// in the chart's formula language (src/chart-formula.js: buy(), sell(), short(), cover(), stop(), target(), trail(),
// size()), or fills in a small form that writes it, and reads what those rules would have done on the bars the chart
// shows. Free, in the browser, with no account; nothing is sent anywhere and no order is placed. Plain ES5 like
// src/chart-engine.js. Its only import is the formula language; scripts/build.mjs drops that line, binds the names to
// window.EXCH and wraps this file as public/chartlab.js (window.EXLAB), which a page fetches only when a reader first
// presses "Strategy test" (options.lab, see ecFormulaLabDoor). Nothing here touches window or document when the file is
// loaded, so node can import it for the tests (test/chart-lab.mjs). Every name starts ecb.
//
// The rules of a test are those of the site's /backtest page (src/backtest-view.js), so the two agree to the last
// digit where both can run the same strategy (the tests hold that comparison), and they are said in the panel:
//   - A formula is worked out bar by bar. What it says on a bar's close is acted on at the NEXT bar's open (a series of
//     closes only: the next close). A signal on the last bar makes no trade. Nothing a bar decides can use a later bar:
//     the test's hook is called before the formula sees a bar, and reads only the bars before it.
//   - One position at a time. buy() opens a long and sell() closes it; short() opens a short and cover() closes it.
//     With both directions allowed, a short() also closes a long and a buy() also closes a short, and the opposite
//     trade opens at the same open. A trade closed by its exit condition is not opened again in the same direction at
//     that same open, even when the entry condition also held.
//   - Several conditions on one bar, with both directions allowed. A position is held: only the opposite trade can open
//     at the open that closes it, never the same one again. So a long with short() true becomes a short, whatever buy()
//     and sell() say on that bar; a short with buy() true becomes a long, whatever short() and cover() say. A long with
//     sell() and buy() true and short() not is closed, and nothing opens (a short with cover() and short(), the same).
//     No position is held, and buy() and short() are both true: the long opens, as on /backtest.
//   - Size: a percentage of the equity at the entry (100 unless set; never more: there is no borrowing), a fixed number
//     of units, or a fixed amount of money; the last two are cut to what the equity can pay for. The commission is paid
//     out of the stake. A short's stake stands as its margin.
//   - Slippage moves every fill against the trader by its percentage; commission is a percentage of each fill's value.
//   - stop() and target() in "percent", "points" or "atr" are measured from the entry price with the value the formula
//     gave on the signal's bar, and stay there for the trade. In "price" they are the level the formula gave on the bar
//     before each bar. trail() follows the highest high (lowest low, for a short) of the bars before, by the distance
//     the formula gave on the bar before; it is not held when that distance grows. The tighter of stop and trail counts.
//   - Inside a bar: a bar that opens beyond a level fills at the open (a gap; a level already passed when the trade
//     opens leaves at that same open); a bar that holds both the stop and the target takes the stop. On a series of
//     closes only the levels are tested against each later close and filled there.
//   - A position still open on the last bar is closed at its close; when that bar has no price, at the last close there is.
//     A position that has lost all of the equity is closed there and the test trades no more: a short at the price where
//     nothing is left, a long below it, which takes a price under nought (crude oil on 20 April 2020).
//   - Buy and hold, the yardstick, buys at the first fill the rules allow (the second bar's open; a price of nought or less
//     buys nothing) with all of the starting capital and pays no costs. It loses all of it below nought, as a long does.
// The figures (ecbStats), fractions throughout (0.25 for 25%), null where a figure has no meaning:
//   net, ret        the end equity less the starting capital, and that as a fraction of it
//   bh, out         buy and hold's return over the same bars, and ret less bh
//   dd              the deepest fall of the equity from an earlier high, close to close (ddFrom, ddTo: bar indexes)
//   n, wins, losses the trades; a result within rounding of nothing neither won nor lost; winRate = wins / n
//   pf              profit factor: the winners' profit over the losers' loss
//   avg, avgRet     expectancy: the net profit over the number of trades, and the mean of the trades' returns on stake
//   avgWin, avgLoss the mean profit of a winner and of a loser (money); payoff = avgWin / -avgLoss
//   exposure        the share of the bars on which a position was held at the close
//   cagr            (end / start)^(365 / days) - 1; not given for under 90 days
//   sharpe, sortino as /backtest (and TradingView's strategy tester): the equity's return in each calendar month (UTC),
//                   less a risk-free 2% a year taken as a twelfth a month, over the population standard deviation of
//                   those returns; Sortino divides by the downside deviation below that monthly rate, over all months.
//                   Monthly figures; sharpeY and sortinoY multiply them by the square root of 12. Only whole months
//                   count, and under 11 of them no ratio is given (null): a test of one year has 11, and a twelfth
//                   only when it begins on a month's first day. Left out are a first or last month that the bars do
//                   not cover (ecbWhole) and a month that follows one without a bar, whose return is not that of one
//                   month (so bars of three months give no ratio).
//   months          the calendar months the bars fall into, whole or not
//
// API:
//   ecbRun(src, bars, settings)   bars: { n, t (ms), o, h, l, c, v, hasOHLC } as the engine holds them. { ok: true,
//                                 i0, i1, eq, bh, dd (Float64Array, one a bar of the span), trades: [{ side, ei, xi, et,
//                                 xt, ep, xp, units, bars, ret, profit, fees, why, eq }], st, set, closes, plots } or
//                                 { ok: false, err } with err as the formula's ({ code, args, pos, end })
//   ecbSettings(x)                settings checked: { cap, fee, slip (percent), side: "long" | "short" | "both",
//                                 sizeKind: "percent" | "units" | "cash", sizeVal, from, to (ms; 0: the ends) }
//   ecbSplit(src, bars, set, share)   the first share (0.7) of the span and the rest, each as ecbRun gives it
//   ecbSubst(src, nums, values)   the formula with some of its numbers replaced (the sweep); ecbSteps(from, to, step)
//   ecbExamples(W), ecbFormText(form, W), ecbCopyText(result, W, fmt)
//   ecbAddon                      the add-on for ecAddon() / handle.use(); it gives the handle .lab: { open(), close(),
//                                 isOpen(), run(), result(), get(), set({ src, name, settings, marks, lines }) }. With
//                                 options.lab false the add-on shows no button, menu entry or command of its own.

import { ecFormulaCompile, ecFormulaRun, ecFormulaMessage, ecFormulaNumbers, ecFormulaInputs, ecFormulaSet, ecFormulaLimits } from "./chart-formula.js";

// ======================================================================================================================
// 1. The test
// ======================================================================================================================

var ECB_SET = { cap: 10000, fee: 0.1, slip: 0.05, side: "long", sizeKind: "percent", sizeVal: 100, from: 0, to: 0 };
var ECB_FEW = 30; // under this many trades the figures say little, and the panel says so
function ecbOk(x) { return typeof x === "number" && x - x === 0; }
function ecbNumIn(x, lo, hi, def) { x = x === "" || x === null || x === undefined ? NaN : +x; return ecbOk(x) && x >= lo && x <= hi ? x : def; }
function ecbSettings(x) {
  x = x || {};
  var s = {
    cap: ecbNumIn(x.cap, 1, 1e12, ECB_SET.cap), fee: ecbNumIn(x.fee, 0, 20, ECB_SET.fee), slip: ecbNumIn(x.slip, 0, 20, ECB_SET.slip),
    side: x.side === "short" || x.side === "both" ? x.side : "long",
    sizeKind: x.sizeKind === "units" || x.sizeKind === "cash" ? x.sizeKind : "percent", sizeVal: 0,
    from: ecbNumIn(x.from, 1, 1e15, 0), to: ecbNumIn(x.to, 1, 1e15, 0)
  };
  s.sizeVal = s.sizeKind === "percent" ? ecbNumIn(x.sizeVal, 0.01, 100, 100) : ecbNumIn(x.sizeVal, 1e-9, 1e12, s.sizeKind === "units" ? 1 : 1000);
  return s;
}
function ecbErr(code, args) { return { ok: false, err: { code: code, args: args || {}, pos: -1, end: -1 } }; }
// The first index whose time is at or after x, and the last at or before it.
function ecbAfter(t, n, x) { var lo = 0, hi = n; while (lo < hi) { var m = (lo + hi) >> 1; if (t[m] < x) lo = m + 1; else hi = m; } return lo; }
function ecbBefore(t, n, x) { var lo = 0, hi = n; while (lo < hi) { var m = (lo + hi) >> 1; if (t[m] <= x) lo = m + 1; else hi = m; } return lo - 1; }

function ecbRun(src, B, set) {
  var S = ecbSettings(set), n = B && B.n > 0 ? B.n : 0;
  if (n < 2 || !B.c || !B.t) return ecbErr("ecbErrNoData");
  var C0 = ecFormulaCompile(typeof src === "string" ? src : "");
  if (!C0.ok) return C0;
  if (!C0.prog.entry) return ecbErr("ecbErrNoEntry");
  var T = B.t, i0 = S.from ? ecbAfter(T, n, S.from) : 0, i1 = S.to ? ecbBefore(T, n, S.to) : n - 1;
  if (i1 - i0 < 1) return ecbErr("ecbErrSpan");
  var ohlc = B.hasOHLC !== undefined ? !!B.hasOHLC : !!(B.o && B.h && B.l), O = B.o, Hh = B.h, Ll = B.l, C = B.c;
  var fee = S.fee / 100, slip = S.slip / 100, canL = S.side !== "short", canS = S.side !== "long";
  var m = i1 - i0 + 1, eq = new Float64Array(m), bh = new Float64Array(m), dd = new Float64Array(m), trades = [];
  // E: the equity while flat. A position: pos (1, -1), units, pf (the entry fill), cash (what is not in the position;
  // for a short, the equity less the entry's commission), stake (what the trade took, commission included).
  var E = S.cap, pos = 0, units = 0, pf = 0, cash = 0, stake = 0, before = 0, ei = 0, ext = 0, feeIn = 0, fees = 0, held = 0;
  var stopD = NaN, tgtD = NaN, G = null, st = null, lastEq = S.cap, bu = NaN, end = i1;
  function num(a, i) { var v = a ? a[i] : NaN; return v === null || v === undefined ? NaN : +v; }
  while (end > i0 && num(C, end) !== num(C, end)) end--; // the last bar with a price
  function open(i, dir, px) {
    var j = i - 1, kind = S.sizeKind, val = S.sizeVal, f = px * (1 + dir * slip), want;
    if (G.size) { kind = G.size.kind; val = G.size.a[j]; }
    if (!(val > 0) || !(f > 0)) return;
    want = kind === "percent" ? E * Math.min(val, 100) / 100 : kind === "cash" ? Math.min(val, E) : Math.min(val * f * (1 + fee), E);
    if (!(want > 0)) return;
    pf = f; stake = want; units = stake / (pf * (1 + fee)); feeIn = units * pf * fee;
    cash = dir > 0 ? E - stake : E - feeIn;
    before = E; pos = dir; ei = i; ext = px; fees += feeIn;
    // The stop and the target of this trade, as distances from its entry price (NaN: none, or a level in "price").
    stopD = tgtD = NaN;
    if (G.stop && G.stop.kind !== "price") { val = G.stop.a[j]; if (val > 0) stopD = G.stop.kind === "percent" ? pf * val / 100 : val; }
    if (G.target && G.target.kind !== "price") { val = G.target.a[j]; if (val > 0) tgtD = G.target.kind === "percent" ? pf * val / 100 : val; }
  }
  function close(i, px, why) {
    var fill = px * (1 - (px < 0 ? -pos : pos) * slip), feeOut = units * Math.abs(fill) * fee, after = pos > 0 ? cash + units * fill - feeOut : cash + units * (pf - fill) - feeOut;
    if (!(after > 0) || why === "wiped") { after = 0; why = "wiped"; }
    fees += feeOut;
    trades.push({ side: pos, ei: ei, xi: i, et: T[ei], xt: T[i], ep: pf, xp: fill, units: units, bars: i - ei, ret: stake > 0 ? (after - before) / stake : 0, profit: after - before, fees: feeIn + feeOut, why: why, eq: after });
    E = after; pos = 0;
  }
  function bar(i) {
    var q = i - i0;
    if (i < i0 || i > i1) { st.pos[i] = 0; st.bit[i] = 0; st.ep[i] = NaN; st.opl[i] = NaN; return; }
    var c = num(C, i);
    if (c === c) {
      var o = ohlc ? num(O, i) : c, hi = ohlc ? num(Hh, i) : c, lo = ohlc ? num(Ll, i) : c, j = i - 1;
      if (!(o === o)) o = c;
      hi = hi === hi ? Math.max(hi, o, c) : Math.max(o, c);
      lo = lo === lo ? Math.min(lo, o, c) : Math.min(o, c);
      var px = o, next = 0; // next: the trade to open at this open (1, -1)
      if (!(bu === bu) && i > i0 && px > 0) bu = S.cap / px;
      if (lo < 0 && bu === bu) bu = 0;
      if (i > i0) {
        var pb = G.buy && G.buy[j], ps = G.sell && G.sell[j], psh = G["short"] && G["short"][j], pc = G.cover && G.cover[j];
        var goL = canL && pb, goS = canS && psh;
        if (pos > 0) { if (goS) next = -1; if (ps || goS) close(i, px, "signal"); }
        else if (pos < 0) { if (goL) next = 1; if (pc || goL) close(i, px, "signal"); }
        else next = goL ? 1 : goS ? -1 : 0;
        // Closes only: a fill at the last close would be closed at that same close, so none is made there.
        if (next && E > 0 && (ohlc || i < end)) open(i, next, px);
      }
      if (pos !== 0) {
        // The levels this bar is tested against, all known before it began.
        var stop = null, why = "stop", tgt = null, v, first = i === ei;
        if (G.stop) { if (G.stop.kind === "price") { v = G.stop.a[j]; if (v === v) stop = v; } else if (stopD === stopD) stop = pf - pos * stopD; }
        if (G.target) { if (G.target.kind === "price") { v = G.target.a[j]; if (v === v) tgt = v; } else if (tgtD === tgtD) tgt = pf + pos * tgtD; }
        if (G.trail) {
          v = G.trail.a[j];
          if (v > 0) {
            var tr = G.trail.kind === "percent" ? ext * (1 - pos * v / 100) : ext - pos * v;
            if (stop === null || (pos > 0 ? tr > stop : tr < stop)) { stop = tr; why = "trail"; }
          }
        }
        // A short has nothing left of the equity once the price has risen by cash / units; a long once it is that far under nought.
        var wipe = pos < 0 ? pf + cash / units : 0 - cash / units;
        if (pos < 0 ? stop === null || stop > wipe : lo < wipe && (stop === null || stop < wipe)) { stop = wipe; why = "wiped"; }
        if (ohlc) {
          if (stop !== null && (pos > 0 ? px <= stop : px >= stop)) close(i, px, why);
          else if (tgt !== null && (pos > 0 ? px >= tgt : px <= tgt)) close(i, px, "target");
          else if (stop !== null && (pos > 0 ? lo <= stop : hi >= stop)) close(i, stop, why);
          else if (tgt !== null && (pos > 0 ? hi >= tgt : lo <= tgt)) close(i, tgt, "target");
        } else if (!first) {
          if (stop !== null && (pos > 0 ? c <= stop : c >= stop)) close(i, c, why);
          else if (tgt !== null && (pos > 0 ? c >= tgt : c <= tgt)) close(i, c, "target");
        }
        if (pos > 0 && hi > ext) ext = hi;
        if (pos < 0 && lo < ext) ext = lo;
      }
      if (i === end && pos !== 0) close(i, c, "end");
      if (pos !== 0) held++;
      lastEq = pos === 0 ? E : pos > 0 ? cash + units * c : Math.max(0, cash + units * (pf - c));
      bh[q] = bu > 0 ? bu * c : bu === 0 ? 0 : S.cap;
      st.opl[i] = pos !== 0 ? pos * (c / pf - 1) * 100 : NaN;
    } else {
      // A bar without a price: nothing is done on it, and the figures stand.
      bh[q] = q > 0 ? bh[q - 1] : S.cap;
      st.opl[i] = NaN;
    }
    eq[q] = lastEq;
    st.pos[i] = pos; st.ep[i] = pos !== 0 ? pf : NaN; st.bit[i] = pos !== 0 ? i - ei + 1 : 0;
  }
  var r = ecFormulaRun(C0, B, { start: function (h) { G = h; st = h.state; }, bar: bar });
  if (!r.ok) return r;
  bh[0] = S.cap;
  return { ok: true, i0: i0, i1: i1, eq: eq, bh: bh, dd: dd, trades: trades, set: S, closes: !ohlc, plots: r.plots.length + r.bands.length + (r.hist ? 1 : 0), st: ecbStats(S, T, i0, eq, bh, dd, trades, held, fees, n) };
}

var ECB_MONTHS = 11; // under this many whole months there is no Sharpe or Sortino ratio: what a year always holds
function ecbMonth(ms) { var d = new Date(ms); return d.getUTCFullYear() * 12 + d.getUTCMonth(); }
// Whether a span that begins (dir -1) or ends (dir 1) on bar i covers that end of the bar's month. The bar beyond it
// says so when there is one: it is in the month next to it. Where the history itself begins or ends there, no day from Monday to
// Friday may be left between the bar and the month's edge (so a history that begins on 2 January counts from February).
function ecbWhole(T, n, i, dir) {
  var m = ecbMonth(T[i]), k = i + dir, t = T[i], d;
  if (k >= 0 && k < n) return ecbMonth(T[k]) === m + dir;
  for (t += dir * 864e5; ecbMonth(t) === m; t += dir * 864e5) { d = new Date(t).getUTCDay(); if (d > 0 && d < 6) return false; }
  return true;
}

// The figures of a result (the head of the file says what each is). T: the times of all the bars, all of them in number;
// i0: the span's first bar.
function ecbStats(S, T, i0, eq, bh, dd, trades, held, fees, all) {
  var n = eq.length, last = eq[n - 1], st = { cap: S.cap, end: last, net: last - S.cap, ret: last / S.cap - 1, from: T[i0], to: T[i0 + n - 1], bars: n, fees: fees }, i;
  st.days = (st.to - st.from) / 864e5;
  st.cagr = st.days >= 90 ? (last > 0 ? Math.pow(last / S.cap, 365 / st.days) - 1 : -1) : null;
  st.bh = bh[n - 1] / S.cap - 1; st.bhEnd = bh[n - 1]; st.out = st.ret - st.bh;
  var peak = eq[0], pi = 0;
  st.dd = 0; st.ddFrom = i0; st.ddTo = i0;
  for (i = 0; i < n; i++) {
    if (eq[i] > peak) { peak = eq[i]; pi = i; }
    var x = peak > 0 ? eq[i] / peak - 1 : 0;
    dd[i] = x;
    if (x < st.dd) { st.dd = x; st.ddFrom = i0 + pi; st.ddTo = i0 + i; }
  }
  st.exposure = held / n;
  var t = trades.length, w = 0, l = 0, gp = 0, gl = 0, rs = 0;
  for (i = 0; i < t; i++) {
    var tr = trades[i], s = tr.ret > 1e-12 ? 1 : tr.ret < -1e-12 ? -1 : 0;
    rs += tr.ret;
    if (s > 0) { w++; gp += tr.profit; }
    if (s < 0) { l++; gl += tr.profit; }
  }
  st.n = t; st.wins = w; st.losses = l; st.gp = gp; st.gl = gl;
  st.winRate = t ? w / t : null;
  st.pf = gl < 0 ? gp / -gl : null;
  st.avg = t ? (gp + gl) / t : null;
  st.avgRet = t ? rs / t : null;
  st.avgWin = w ? gp / w : null; st.avgLoss = l ? gl / l : null;
  st.payoff = w && l ? st.avgWin / -st.avgLoss : null;
  // The equity's return in each calendar month (UTC): the first from the starting capital, the last to the last bar.
  // Only whole months, each following on the one before, are kept.
  var mo = [], prev = S.cap, rf = 0.02 / 12, m0 = null, m1 = ecbMonth(T[i0]), m2;
  st.months = 0;
  for (i = 0; i < n; i++, m1 = m2) {
    m2 = i === n - 1 ? null : ecbMonth(T[i0 + i + 1]);
    if (m2 === m1) continue;
    if ((m0 === null ? ecbWhole(T, all, i0, -1) : m1 === m0 + 1) && (m2 !== null || ecbWhole(T, all, i0 + i, 1))) mo.push(prev > 0 ? eq[i] / prev - 1 : 0);
    st.months++; prev = eq[i]; m0 = m1;
  }
  st.sharpe = null; st.sortino = null; st.sharpeY = null; st.sortinoY = null;
  if (mo.length >= ECB_MONTHS) {
    var mean = 0, sd = 0, down = 0;
    for (i = 0; i < mo.length; i++) mean += mo[i];
    mean /= mo.length;
    for (i = 0; i < mo.length; i++) { sd += (mo[i] - mean) * (mo[i] - mean); if (mo[i] < rf) down += (mo[i] - rf) * (mo[i] - rf); }
    sd = Math.sqrt(sd / mo.length); down = Math.sqrt(down / mo.length);
    if (sd > 1e-12) { st.sharpe = (mean - rf) / sd; st.sharpeY = st.sharpe * Math.sqrt(12); }
    if (down > 1e-12 && sd > 1e-12) { st.sortino = (mean - rf) / down; st.sortinoY = st.sortino * Math.sqrt(12); }
  }
  return st;
}

// "Split the history": the same rules on the first share of the span (0.7 unless given) and on the rest, with the
// indicators warm from the bars before in both. The second part begins on the bar the first ends on, so a signal on
// that bar is acted on in the second part only when the first held nothing: each part starts with no position.
function ecbSplit(src, B, set, share) {
  var P = ecbParts(B, set, share);
  if (!P.ok) return P;
  var a = ecbRun(src, B, P.a);
  if (!a.ok) return a;
  var b = ecbRun(src, B, P.b);
  if (!b.ok) return b;
  return { ok: true, a: a, b: b, at: P.at };
}
// The two parts as settings: { ok, a, b, at } (at: the bar that ends the first).
function ecbParts(B, set, share) {
  var S = ecbSettings(set), n = B && B.n > 0 ? B.n : 0;
  if (n < 2 || !B.t) return ecbErr("ecbErrNoData");
  var i0 = S.from ? ecbAfter(B.t, n, S.from) : 0, i1 = S.to ? ecbBefore(B.t, n, S.to) : n - 1;
  if (i1 - i0 < 3) return ecbErr("ecbErrSpan");
  var k = i0 + Math.floor((i1 - i0) * (share > 0 && share < 1 ? share : 0.7));
  k = Math.max(i0 + 1, Math.min(i1 - 1, k));
  var sa = ecbSettings(S), sb = ecbSettings(S);
  sa.from = B.t[i0]; sa.to = B.t[k]; sb.from = B.t[k]; sb.to = B.t[i1];
  return { ok: true, a: sa, b: sb, at: k };
}
// The two numbers "Try 49 settings" varies: the formula's input()s when it has two, else its first two numbers that look
// like settings (2 or more, or not whole; not a bar count in [ ]). Their places in nums; fewer when there are fewer.
function ecbTwo(src, nums) {
  var ins = ecFormulaInputs(src), a = [], k, j;
  for (k = 0; k < ins.length; k++) for (j = 0; j < nums.length; j++) if (nums[j].e === ins[k].e && a.length < 2) a.push(j);
  if (a.length === 2) return a;
  a = [];
  for (j = 0; j < nums.length && a.length < 2; j++) if ((nums[j].v >= 2 || (nums[j].v > 0 && nums[j].v % 1)) && !/\[\s*$/.test(src.slice(0, nums[j].p))) a.push(j);
  return a;
}

// The sweep. ecbSteps: the values from a to b by step (at most max of them, 12 unless given), free of the dust of
// binary fractions. ecbSubst: the formula with the numbers nums[k] (from ecFormulaNumbers) written as values[k].
function ecbSteps(a, b, step, max) {
  var out = [];
  max = max || 12;
  if (!ecbOk(a) || !ecbOk(b) || !ecbOk(step) || step <= 0) return out;
  if (b < a) { var t = a; a = b; b = t; }
  for (var k = 0; k < max; k++) {
    var v = Number((a + k * step).toPrecision(12));
    if (v > b + step * 1e-9) break;
    out.push(v);
  }
  return out;
}
// The round number (1, 2, 2.5, 5 or 10 times a power of ten) at or above x.
function ecbNice(x) {
  if (!(x > 0) || !ecbOk(x)) return 1;
  var p = Math.pow(10, Math.floor(Math.log(x) / Math.LN10 + 1e-9)), m = x / p;
  return Number(((m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p).toPrecision(6));
}
function ecbNumText(v) { var s = String(Number(v.toPrecision(12))); return /e/i.test(s) ? v.toFixed(8).replace(/\.?0+$/, "") : s; }
function ecbSubst(src, nums, values) {
  var order = [], k;
  for (k = 0; k < nums.length; k++) order.push(k);
  order.sort(function (x, y) { return nums[y].p - nums[x].p; });
  for (k = 0; k < order.length; k++) { var q = nums[order[k]]; src = src.slice(0, q.p) + ecbNumText(values[order[k]]) + src.slice(q.e); }
  return src;
}

// ======================================================================================================================
// 2. Words, examples and the form that writes a formula
// ======================================================================================================================

var ECB_WORDS = [
  ["ecbTitle", "Strategy test", "title of the panel under a price chart that tests a trading strategy on past prices"],
  ["ecbFree", "Free", "small tag beside the Strategy test's title: the tool costs nothing"],
  ["ecbRegion", "Strategy test: results", "accessible name of the strategy test's panel"],
  ["ecbCollapse", "Collapse the strategy test", "button that folds the strategy test's panel down to its title row"],
  ["ecbExpand", "Expand the strategy test", "the same button while the panel is folded"],
  ["ecbClose", "Close the strategy test", "button that closes the strategy test's panel and takes its marks off the chart"],
  ["ecbTabs", "Parts of the strategy test", "accessible name of the row of tabs in the strategy test"],
  ["ecbTabSum", "Summary", "tab of the strategy test: the main figures"],
  ["ecbTabEq", "Equity", "tab of the strategy test: the chart of the account's value over time"],
  ["ecbTabTr", "Trades", "tab of the strategy test: the list of trades"],
  ["ecbTabRob", "Robustness", "tab of the strategy test: checks of whether the result holds up (split history, parameter sweep)"],
  ["ecbTabStr", "Strategy", "tab of the strategy test: where the rules are written"],
  ["ecbTabSet", "Settings", "tab of the strategy test: capital, costs, position size, dates"],
  ["ecbWorking", "Working it out\u2026", "shown while the strategy test is being worked out"],
  ["ecbStatus", "{ret} \u00b7 trades: {n}", "beside the Strategy test's title: the result in short; {ret}: net profit as a percentage with sign; {n}: the number of trades (may be 0 or 1)"],
  ["ecbHypo", "Hypothetical results on past prices. They are not a forecast and not advice: real trading meets costs, gaps and delays a test cannot know.", "the caution shown under every result of the strategy test"],
  ["ecbFew", "Trades: {n}. That is too few to tell skill from luck, so read these figures with care.", "warning when a strategy test made fewer than about 30 trades; {n}: a number from 1 to 29"],
  ["ecbNone", "These rules made no trade on these bars.", "shown when a strategy test opened no position"],
  ["ecbHead", "{net} net profit ({ret}), against {bh} for buying and holding.", "first sentence of a strategy test's result; {net}: an amount with sign; {ret}, {bh}: percentages with sign"],
  ["ecbHeadSpan", "{from} to {to}, {bars} bars.", "after the first sentence: the dates and number of bars a strategy test covered"],
  ["ecbSaid", "Strategy test done. Trades: {trades}. Net profit {ret}, buy and hold {bh}.", "said to screen readers when a strategy test finishes, and shown under the formula; {trades}: a number (may be 0 or 1); {ret}, {bh}: percentages"],
  ["ecbNet", "Net profit", "figure of a strategy test"],
  ["ecbBh", "Buy and hold", "figure of a strategy test: what simply buying at the start and keeping would have returned"],
  ["ecbVsBh", "Strategy against it: {diff}", "under the buy and hold figure of a strategy test: the strategy's return less buy and hold's; {diff}: percentage points with a sign"],
  ["ecbDd", "Maximum drawdown", "figure of a strategy test: the deepest fall of the account's value from an earlier high"],
  ["ecbTrades", "Trades", "figure of a strategy test: how many trades were made"],
  ["ecbWin", "Win rate", "figure of a strategy test: the share of trades that made money"],
  ["ecbWinOf", "{wins} of {n}", "under the win rate: how many trades won out of how many; numbers"],
  ["ecbPf", "Profit factor", "figure of a strategy test: gross profit divided by gross loss"],
  ["ecbExp", "Expectancy", "figure of a strategy test: the average profit of one trade"],
  ["ecbExpNote", "{pct} a trade", "under the expectancy: the average return of one trade; {pct}: a percentage"],
  ["ecbAvgWL", "Average win / loss", "figure of a strategy test: the average winning trade and the average losing trade"],
  ["ecbExposure", "Exposure", "figure of a strategy test: the share of the time a position was held"],
  ["ecbCagr", "CAGR", "figure of a strategy test: compound annual growth rate (an abbreviation; keep or use the usual local one)"],
  ["ecbSharpe", "Sharpe ratio", "figure of a strategy test (a proper name)"],
  ["ecbSortino", "Sortino ratio", "figure of a strategy test (a proper name)"],
  ["ecbYearly", "yearly; monthly {m}", "under the Sharpe and Sortino ratios: the tile shows the annualised figure, and {m} is the monthly one"],
  ["ecbFees", "Commission paid: {fees}", "under the number of trades of a strategy test; {fees}: an amount of money"],
  ["ecbDefs", "What the figures mean", "button that shows or hides the definitions of a strategy test's figures"],
  ["ecbDefNet", "Net profit: the final equity less the starting capital, after commission and slippage.", "definition in the strategy test"],
  ["ecbDefBh", "Buy and hold: buying with all of the capital at the first open the rules allow and never selling, with no costs.", "definition in the strategy test"],
  ["ecbDefDd", "Maximum drawdown: the deepest fall of the equity from an earlier high, measured at each bar's close.", "definition in the strategy test"],
  ["ecbDefPf", "Profit factor: the winners' total profit divided by the losers' total loss. Expectancy: the net profit divided by the number of trades.", "definition in the strategy test"],
  ["ecbDefExp", "Exposure: the share of bars on which a position was held at the close.", "definition in the strategy test"],
  ["ecbDefCagr", "CAGR: (final equity / starting capital) to the power of (365 / days), less one. Not given for tests shorter than 90 days.", "definition in the strategy test"],
  ["ecbDefSharpe", "Sharpe ratio: the average of the equity's monthly returns, less a risk-free 2% a year, divided by the standard deviation of those returns; the yearly figure multiplies it by the square root of 12. The Sortino ratio divides by the deviation of the months below the risk-free rate instead.", "definition in the strategy test"],
  ["ecbRules", "How a test fills its trades", "button that shows or hides the fixed rules of a strategy test"],
  ["ecbRule1", "A signal is read on a bar's close and filled at the next bar's open. A signal on the last bar makes no trade.", "rule of the strategy test"],
  ["ecbRule1c", "This chart has closing prices only, so a signal is filled at the next close, and stops and targets are tested against each later close.", "rule of the strategy test, shown for a line of closing prices without open, high and low"],
  ["ecbRule2", "One position at a time. Slippage moves every fill against you; commission is charged on each fill's value.", "rule of the strategy test"],
  ["ecbRule3", "A bar that opens beyond a stop or target fills at the open. A bar that touches both takes the stop.", "rule of the strategy test"],
  ["ecbRule4", "A position still open on the last bar is closed at its close. Nothing is borrowed: a trade never takes more than the equity.", "rule of the strategy test"],
  ["ecbEqAria", "Equity curve of the strategy against buy and hold, with the drawdown below. Arrow keys move along it.", "accessible name of the equity chart in the strategy test"],
  ["ecbEqLegS", "Strategy", "legend of the equity chart: the strategy's line"],
  ["ecbEqLegB", "Buy and hold", "legend of the equity chart: the dashed line of buying and holding"],
  ["ecbEqLegD", "Drawdown", "legend of the equity chart: the shaded fall from the last high"],
  ["ecbEqRead", "{date}: equity {eq}, buy and hold {bh}, drawdown {dd}", "readout over the equity chart; {date}: a date; {eq}, {bh}: amounts; {dd}: a percentage"],
  ["ecbColNo", "No.", "table heading: a trade's number; keep very short"],
  ["ecbColSide", "Side", "table heading: long or short"],
  ["ecbColIn", "Entry", "table heading: when and at what price a trade was opened"],
  ["ecbColOut", "Exit", "table heading: when and at what price a trade was closed"],
  ["ecbColBars", "Bars", "table heading in the strategy test: how many bars a trade lasted"],
  ["ecbColPl", "Profit", "table heading: a trade's profit or loss in money"],
  ["ecbColRet", "Return", "table heading: a trade's profit or loss in percent"],
  ["ecbColWhy", "Exit by", "table heading: what closed the trade (signal, stop, target ...)"],
  ["ecbLong", "Long", "a trade's side: bought first, to sell later"],
  ["ecbShort", "Short", "a trade's side: sold first, to buy back later"],
  ["ecbWhySignal", "Signal", "what closed a trade: the strategy's exit condition"],
  ["ecbWhyStop", "Stop", "what closed a trade: its stop-loss"],
  ["ecbWhyTarget", "Target", "what closed a trade: its profit target"],
  ["ecbWhyTrail", "Trailing stop", "what closed a trade"],
  ["ecbWhyEnd", "End of data", "what closed a trade: the test ended with the trade still open"],
  ["ecbWhyWiped", "Equity lost", "what closed a trade: a short lost all of the account"],
  ["ecbCopy", "Copy trades", "button that copies the list of hypothetical trades to the clipboard"],
  ["ecbCopied", "Trades copied to the clipboard: {n}.", "said after the Copy trades button; {n}: a number"],
  ["ecbCopyFail", "The browser did not allow copying.", "said when copying to the clipboard failed"],
  ["ecbShowAll", "Show all {n} trades", "button under a long list of trades that shows the rest; {n}: a number"],
  ["ecbTradeShow", "Show trade {no} on the chart", "accessible name of the button in a row of the list of trades; {no}: the trade's number"],
  ["ecbTradeHint", "Select a trade to see it on the chart.", "hint above the list of trades"],
  ["ecbTradeGo", "Trade {no}: {side}, {from} to {to}, {ret}. Shown on the chart.", "said to screen readers when a trade is selected; {no}: a number; {side}: Long or Short; {from}, {to}: dates; {ret}: a percentage"],
  ["ecbTip", "{side} {no}: {inP} \u2192 {outP}, {ret}, bars: {bars} ({why})", "tooltip of a trade's mark on the chart; {side}: Long or Short; {no}: the trade's number; {inP}, {outP}: prices; {ret}: a percentage; {bars}: a number; {why}: what closed it"],
  ["ecbCap", "Starting capital", "setting of the strategy test"],
  ["ecbFee", "Commission, % a side", "setting of the strategy test: the broker's fee as a percentage of each fill"],
  ["ecbSlip", "Slippage, % a side", "setting of the strategy test: how far each fill is moved against the trader"],
  ["ecbSide", "Direction", "setting of the strategy test: long only, short only or both"],
  ["ecbSideL", "Long only", "choice of the Direction setting"],
  ["ecbSideS", "Short only", "choice of the Direction setting"],
  ["ecbSideB", "Long and short", "choice of the Direction setting"],
  ["ecbSize", "Position size", "setting of the strategy test"],
  ["ecbSizeP", "% of equity", "choice of the Position size setting"],
  ["ecbSizeU", "Units", "choice of the Position size setting: a fixed number of shares or coins"],
  ["ecbSizeC", "Amount of money", "choice of the Position size setting: a fixed sum per trade"],
  ["ecbSizeV", "Size value", "accessible name of the number box beside the Position size choice"],
  ["ecbSizeF", "The formula sets the size with size().", "note in the settings when the strategy's formula sets the position size itself; size() is code"],
  ["ecbFrom", "From", "setting of the strategy test: the first date tested"],
  ["ecbTo", "To", "setting of the strategy test: the last date tested"],
  ["ecbDatesNote", "Empty: all the bars on the chart.", "note under the From and To date boxes"],
  ["ecbMarks", "Show trades on the chart", "check box of the strategy test"],
  ["ecbLines", "Show the strategy's lines on the chart", "check box of the strategy test: draw what the formula plots"],
  ["ecbDefaults", "Reset settings", "button that puts the strategy test's settings back to their defaults"],
  ["ecbStart", "Start from", "label of the list of ready strategies and saved formulas"],
  ["ecbExGroup", "Examples (not advice)", "heading in that list: ready example strategies"],
  ["ecbExNote", "An example to learn from, not advice.", "first line of every ready example strategy, as a comment in its formula"],
  ["ecbExGolden", "Golden cross", "ready example strategy: the 50-bar average crossing above the 200-bar one"],
  ["ecbExRsi", "RSI pullback", "ready example strategy: buying a dip of the RSI while the trend is up"],
  ["ecbExDonchian", "Donchian breakout", "ready example strategy: buying a new 20-bar high"],
  ["ecbExMacd", "MACD cross", "ready example strategy"],
  ["ecbExBoll", "Bollinger mean reversion", "ready example strategy: buying under the lower Bollinger band and selling at the middle"],
  ["ecbExSuper", "Supertrend", "ready example strategy: following the Supertrend indicator"],
  ["ecbExHigh", "20-bar high", "label of a line on the chart, in the ready example strategy 'Donchian breakout': the highest price of the last 20 bars (candles); keep it short"],
  ["ecbExLow", "10-bar low", "label of a line on the chart, in the ready example strategy 'Donchian breakout': the lowest price of the last 10 bars (candles); keep it short"],
  ["ecbExMid", "Middle", "label of a line on the chart, in the ready example strategy with Bollinger Bands: their middle line"],
  ["ecbCode", "Rules, as a formula", "label of the box where the strategy's formula is written"],
  ["ecbRun", "Run test", "button that runs the strategy test"],
  ["ecbSaveLib", "Save to My formulas", "button that keeps the strategy's formula in the reader's saved list in this browser"],
  ["ecbSavedLib", "Saved to My formulas as {name}.", "said after saving; {name}: the formula's name"],
  ["ecbName", "Name", "label of the box for a strategy's name"],
  ["ecbNameDef", "My strategy", "name given to a strategy when the box is empty"],
  ["ecbHelp", "How to write rules", "button that shows or hides a short guide to the strategy functions"],
  ["ecbHelp1", "buy(condition) opens a long trade and sell(condition) closes it; short(condition) and cover(condition) do the same for a short. Example: buy(crossover(sma(close, 50), sma(close, 200))).", "syntax guide; the function names and the example are code: keep them in English"],
  ["ecbHelp2", "stop(5) leaves at a 5% loss and target(10) at a 10% gain; trail(3) follows the best price by 3%. Add \"atr\", \"points\" or \"price\" as a second value: stop(2, \"atr\").", "syntax guide; the functions and quoted words are code"],
  ["ecbHelp3", "size(50) puts half of the equity into each trade; size(10, \"units\") and size(1000, \"cash\") fix the amount.", "syntax guide; the functions and quoted words are code"],
  ["ecbHelp4", "Inside exits you can use position, entry_price, bars_in_trade and open_profit (in percent): sell(bars_in_trade >= 20).", "syntax guide; the names and the example are code"],
  ["ecbHelp5", "Everything else is the chart's formula language: prices, sma, ema, rsi, atr, highest, lowest, crossover and plot() to draw a line.", "syntax guide; the names are code"],
  ["ecbForm", "Build it with a form", "button that shows or hides the form that writes a strategy without code"],
  ["ecbFormBuy", "Buy when", "form of the strategy test: start of the entry rule"],
  ["ecbFormSell", "Sell when", "form of the strategy test: start of the exit rule"],
  ["ecbFormNoSell", "no exit rule", "choice in the form: the strategy has no exit condition (only stops and targets)"],
  ["ecbFormLen", "Length", "accessible name of a number box in the form: an indicator's length in bars"],
  ["ecbFormVal", "Value", "accessible name of a number box in the form: a fixed number to compare with"],
  ["ecbFormStop", "Stop-loss %", "box in the form; empty for none"],
  ["ecbFormTarget", "Target %", "box in the form: profit target in percent; empty for none"],
  ["ecbFormTrail", "Trailing stop %", "box in the form; empty for none"],
  ["ecbFormWrite", "Write the formula", "button of the form: turns the form's choices into a formula and runs it"],
  ["ecbFormHead", "Written by the form: change it freely.", "first line of a formula the form wrote, as a comment"],
  ["ecbOpXa", "crosses above", "comparison in the form"],
  ["ecbOpXb", "crosses below", "comparison in the form"],
  ["ecbOpGt", "is above", "comparison in the form"],
  ["ecbOpLt", "is below", "comparison in the form"],
  ["ecbVPrice", "Price (close)", "value in the form"],
  ["ecbVSma", "Simple moving average", "value in the form"],
  ["ecbVEma", "Exponential moving average", "value in the form"],
  ["ecbVRsi", "RSI", "value in the form"],
  ["ecbVMacd", "MACD line", "value in the form"],
  ["ecbVMacdS", "MACD signal line", "value in the form"],
  ["ecbVBbu", "Bollinger upper band", "value in the form"],
  ["ecbVBbl", "Bollinger lower band", "value in the form"],
  ["ecbVBbm", "Bollinger middle band", "value in the form"],
  ["ecbVHigh", "Highest high before", "value in the form: the highest high of the bars before this one"],
  ["ecbVLow", "Lowest low before", "value in the form: the lowest low of the bars before this one"],
  ["ecbVNum", "A number", "value in the form: a fixed number the reader types"],
  ["ecbSplit", "Split the history", "heading and button of a robustness check: test the first 70% and the last 30% of the bars separately"],
  ["ecbSplitNote", "Rules that only fit the past tend to fail on the part they were not tuned on. Compare the first 70% of the bars with the last 30%.", "explanation of the split-history check"],
  ["ecbSplitRun", "Run the split", "button"],
  ["ecbSplitA", "First 70%", "table heading of the split-history check"],
  ["ecbSplitB", "Last 30%", "table heading of the split-history check"],
  ["ecbSplitSaid", "Net profit in the first 70%: {a}. In the last 30%: {b}.", "said to screen readers after the split-history check; {a}, {b}: percentages with a sign"],
  ["ecbSplitSpan", "Bars tested", "row of the split-history table: the dates of each part"],
  ["ecbSweep", "Parameter sweep", "heading of a robustness check: run the test over a range of values of one or two numbers in the formula"],
  ["ecbSweepNote", "Vary one or two numbers of the formula and compare. A good setting has good neighbours; one bright cell among poor ones is a fluke.", "explanation of the parameter sweep"],
  ["ecbSweepOver", "The best cell of a sweep is fitted to the past (overfitting). Do not expect it to repeat.", "caution shown with a sweep's result"],
  ["ecbSweepP1", "First number", "label of the first number of the formula to vary"],
  ["ecbSweepP2", "Second number", "label of the optional second number to vary"],
  ["ecbSweepNo", "none", "choice: no second number is varied"],
  ["ecbSweepOpt", "Line {line}: {value}", "a number of the formula in the sweep's list; {line}: its line; {value}: the number as written"],
  ["ecbSweepFrom", "from", "label of a box in the sweep: the first value; keep very short"],
  ["ecbSweepTo", "to", "label of a box in the sweep: the last value; keep very short"],
  ["ecbSweepStep", "step", "label of a box in the sweep: the distance between values; keep very short"],
  ["ecbSweepShow", "Show", "label of the list of figures a sweep can show"],
  ["ecbSweepRun", "Run sweep", "button"],
  ["ecbSweepStop", "Stop", "button that cancels a running sweep"],
  ["ecbSweepProg", "Tests: {done} of {total}", "progress of a running sweep; numbers"],
  ["ecbSweepDone", "Sweep done. Tests: {total}. Best {metric}: {best}.", "said when a sweep finishes; {metric}: the figure's name; {best}: its best value"],
  ["ecbSweepStopped", "Sweep stopped.", "said when a sweep was cancelled"],
  ["ecbSweepBad", "Give a range of at most 12 values for each number.", "shown when a sweep's range cannot be used"],
  ["ecbTry", "Try 49 settings at once", "button of the strategy test: varies two numbers of the formula, seven values each, and tests all 49 combinations"],
  ["ecbTryNote", "The best of many settings often fails on new data. Hold back the last 30% of the bars: the settings are chosen without them, and the best one is then tested on them.", "beside the button 'Try 49 settings at once'"],
  ["ecbHold", "Hold back the last 30% of the bars", "check box of the parameter sweep"],
  ["ecbHeldBest", "Best on the first 70%: {set}. Net profit there: {a}. On the last 30%, held back: {b}. Buy and hold there: {bh}.", "result of the check on held-back bars; {set}: one or two numbers, the settings; the others percentages with a sign"],
  ["ecbHeldPick", "Settings {set}. Net profit on the first 70%: {a}. On the last 30%, held back: {b}. Buy and hold there: {bh}.", "the same for the settings the reader chose in the table"],
  ["ecbInputs", "Settings of the formula", "heading over the boxes for the numbers a strategy's formula offers with input()"],
  ["ecbSweepNoNum", "The formula has no number to vary.", "shown when the strategy's formula holds no number"],
  ["ecbSweepCell", "{a}, {b}: net profit {ret}, drawdown {dd}, trades {trades}, profit factor {pf}", "description of one cell of a sweep's heat map; {a}, {b}: the two numbers' values; the rest figures"],
  ["ecbSweepUse", "Use these values", "button under a sweep: write the selected cell's values into the formula"],
  ["ecbSweepPick", "Select a cell to use its values in the formula.", "hint under a sweep's heat map"],
  ["ecbErrNoData", "The chart has too few bars to test.", "strategy test error"],
  ["ecbErrSpan", "The dates leave fewer than two bars to test.", "strategy test error"],
  ["ecbErrNoEntry", "Nothing to test yet: add buy() or short().", "strategy test error; buy() and short() are code"],
  ["ecbErrBusy", "The formula could not be read.", "strategy test error when no better message exists"]
];

// The form's values: [key, formula text with {n} for its length, default length (0: none), whether it is on the price
// scale (and so worth a plot)].
var ECB_VALS = [
  ["price", "close", 0, 0], ["sma", "sma(close, {n})", 50, 1], ["ema", "ema(close, {n})", 20, 1], ["rsi", "rsi(close, {n})", 14, 0],
  ["macd", "(ema(close, 12) - ema(close, 26))", 0, 0], ["macds", "ema(ema(close, 12) - ema(close, 26), 9)", 0, 0],
  ["bbu", "(sma(close, {n}) + 2 * stdev(close, {n}))", 20, 1], ["bbm", "sma(close, {n})", 20, 1], ["bbl", "(sma(close, {n}) - 2 * stdev(close, {n}))", 20, 1],
  ["high", "highest(high, {n})[1]", 20, 1], ["low", "lowest(low, {n})[1]", 20, 1], ["num", "{v}", 0, 0]
];
var ECB_VAL_WORD = { price: "ecbVPrice", sma: "ecbVSma", ema: "ecbVEma", rsi: "ecbVRsi", macd: "ecbVMacd", macds: "ecbVMacdS", bbu: "ecbVBbu", bbm: "ecbVBbm", bbl: "ecbVBbl", high: "ecbVHigh", low: "ecbVLow", num: "ecbVNum" };
var ECB_OPS = [["xa", "ecbOpXa"], ["xb", "ecbOpXb"], ["gt", "ecbOpGt"], ["lt", "ecbOpLt"]];
function ecbVal(key) { for (var k = 0; k < ECB_VALS.length; k++) if (ECB_VALS[k][0] === key) return ECB_VALS[k]; return null; }
function ecbLine(s) { return String(s == null ? "" : s).replace(/[\r\n]+/g, " "); }
// One side of a rule as formula text: { v: a key of ECB_VALS, n: its length, x: the number for "num" }.
function ecbSideText(s) {
  var V = ecbVal(s && s.v) || ECB_VALS[0], n = Math.round(ecbNumIn(s && s.n, 1, 1000, V[2] || 1)), x = ecbNumIn(s && s.x, -1e12, 1e12, 0);
  return V[1].replace(/\{n\}/g, String(n)).replace(/\{v\}/g, x < 0 ? "(" + ecbNumText(x) + ")" : ecbNumText(x));
}
function ecbCondText(c) {
  var a = ecbSideText(c.a), b = ecbSideText(c.b);
  return c.op === "xa" ? "crossover(" + a + ", " + b + ")" : c.op === "xb" ? "crossunder(" + a + ", " + b + ")" : a + (c.op === "lt" ? " < " : " > ") + b;
}
// The formula the form writes. form: { buy: { a, op, b }, sell: the same or null, stop, target, trail (percent, or
// empty) }. The averages and bands it names are plotted, so the chart shows what the rules look at.
function ecbFormText(form, W) {
  W = W || {};
  var out = "// " + ecbLine(W.ecbFormHead || "Written by the form: change it freely.") + "\n", seen = {}, plots = 0;
  function plot(s) {
    var V = ecbVal(s && s.v);
    if (!V || !V[3] || plots >= 4) return "";
    var t = ecbSideText(s);
    if (seen[t]) return "";
    seen[t] = 1; plots++;
    return "plot(" + t + ")\n";
  }
  out += "buy(" + ecbCondText(form.buy) + ")\n";
  if (form.sell) out += "sell(" + ecbCondText(form.sell) + ")\n";
  var st = ecbNumIn(form.stop, 0.01, 99, 0), tg = ecbNumIn(form.target, 0.01, 10000, 0), tr = ecbNumIn(form.trail, 0.01, 99, 0);
  if (st) out += "stop(" + ecbNumText(st) + ")\n";
  if (tg) out += "target(" + ecbNumText(tg) + ")\n";
  if (tr) out += "trail(" + ecbNumText(tr) + ")\n";
  out += plot(form.buy.a) + plot(form.buy.b);
  if (form.sell) out += plot(form.sell.a) + plot(form.sell.b);
  return out;
}

// The six ready strategies, each marked as an example in its first line.
function ecbExamples(W) {
  W = W || {};
  function head(k, d) { return "// " + ecbLine(W[k] || d) + ". " + ecbLine(W.ecbExNote || "An example to learn from, not advice.") + "\n"; }
  // A line's name in the chart's legend, as text of the formula; a quotation mark in a translation would end it.
  function label(k, d) { return "\"" + ecbLine(W[k] || d).replace(/["\\]/g, "") + "\""; }
  function ex(key, wk, d, body) { return { key: key, name: W[wk] || d, src: head(wk, d) + body }; }
  return [
    ex("golden", "ecbExGolden", "Golden cross", "fast = sma(close, 50)\nslow = sma(close, 200)\nbuy(crossover(fast, slow))\nsell(crossunder(fast, slow))\nplot(fast, \"SMA 50\")\nplot(slow, \"SMA 200\")\n"),
    ex("rsi", "ecbExRsi", "RSI pullback", "trend = sma(close, 200)\nr = rsi(close, 14)\nbuy(close > trend and crossover(r, 35))\nsell(r > 65)\nstop(2.5, \"atr\")\nplot(trend, \"SMA 200\")\n"),
    ex("donchian", "ecbExDonchian", "Donchian breakout", "top = highest(high, 20)[1]\nfloor10 = lowest(low, 10)[1]\nbuy(close > top)\nsell(close < floor10)\nplot(top, " + label("ecbExHigh", "20-bar high") + ")\nplot(floor10, " + label("ecbExLow", "10-bar low") + ")\n"),
    ex("macd", "ecbExMacd", "MACD cross", "macd = ema(close, 12) - ema(close, 26)\nsig = ema(macd, 9)\nbuy(crossover(macd, sig) and macd < 0)\nsell(crossunder(macd, sig))\n"),
    ex("boll", "ecbExBoll", "Bollinger mean reversion", "mid = sma(close, 20)\ndev = 2 * stdev(close, 20)\nbuy(close < mid - dev)\nsell(close >= mid)\nstop(8)\nplot(mid, " + label("ecbExMid", "Middle") + ")\nband(mid + dev, mid - dev)\n"),
    ex("super", "ecbExSuper", "Supertrend", "st = supertrend(3, 10)\nbuy(crossover(close, st))\nsell(crossunder(close, st))\nplot(st, \"Supertrend\")\n")
  ];
}

// The trades as text for the clipboard: tab-separated, one a line, with a heading row; fmt: { date(ms), price(v),
// money(v), pct(fraction), num(v) }. The reader's own hypothetical trades, not the site's prices.
function ecbCopyText(R, W, fmt) {
  var rows = [[W.ecbColNo, W.ecbColSide, W.ecbColIn, W.ecbColIn, W.ecbColOut, W.ecbColOut, W.ecbColBars, W.ecbColPl, W.ecbColRet, W.ecbColWhy].join("\t")];
  for (var k = 0; k < R.trades.length; k++) {
    var t = R.trades[k];
    rows.push([k + 1, t.side > 0 ? W.ecbLong : W.ecbShort, fmt.date(t.et), fmt.price(t.ep), fmt.date(t.xt), fmt.price(t.xp), t.bars, fmt.money(t.profit), fmt.pct(t.ret), ecbWhy(W, t.why)].join("\t"));
  }
  return rows.join("\n") + "\n";
}
function ecbWhy(W, why) { return W[{ signal: "ecbWhySignal", stop: "ecbWhyStop", target: "ecbWhyTarget", trail: "ecbWhyTrail", end: "ecbWhyEnd", wiped: "ecbWhyWiped" }[why]] || why; }

// ======================================================================================================================
// 3. The add-on: the panel under the chart, the marks on it, and what is kept
// ======================================================================================================================
// What is kept in this browser (through the chart's own storage, options.storage; a chart without one keeps nothing):
// the strategy being tested and its settings under "exc.chlab", one for every market, since a formula is at most
// ecFormulaLimits().len characters; "Save to My formulas" adds it to the formula editor's own list ("exc.chf"), where
// both the editor and this panel offer it again. The strategy's lines are put on the chart as a formula indicator of id
// "ecblab" without reporting the change, and taken off when the panel closes.

var ECB_KEY = "exc.chlab", ECB_LIB = "exc.chf", ECB_LIB_MAX = 20, ECB_ROWS = 200, ECB_IND = "ecblab", ECB_SEQ = 0, ECB_H = null;
var ECB_TABS = [["sum", "ecbTabSum"], ["eq", "ecbTabEq"], ["tr", "ecbTabTr"], ["rob", "ecbTabRob"], ["str", "ecbTabStr"], ["set", "ecbTabSet"]];
var ECB_METRICS = [["ret", "ecbNet"], ["pf", "ecbPf"], ["dd", "ecbDd"], ["sharpeY", "ecbSharpe"], ["n", "ecbTrades"]];

function ecbMake(ctx, handle) {
  var H = ECB_H, doc = ctx.doc, mk = ctx.mk, on = ctx.on, attr = ctx.attr, uid = "ecb" + (++ECB_SEQ);
  var isOpen = false, built = false, folded = false, tab = "sum", R = null, sel = -1, hot = -1, eqCur = -1, runT = 0, dataT = 0, dataSoon = false, dataNew = false, seen = [], took = 0, typeT = 0, allRows = false, dead = false;
  var S = { src: "", name: "", set: ecbSettings(null), marks: true, lines: true };
  var P = {}; // the panel's parts
  var holdOn = false; // whether a sweep leaves the last 30% of the bars out
  var sweep = null, split = null, eqCols = null, tbBtn = null, formOpen = false, helpOpen = false, defsOpen = false, rulesOpen = false;
  var form = { buy: { a: { v: "sma", n: 50 }, op: "xa", b: { v: "sma", n: 200 } }, sell: { a: { v: "sma", n: 50 }, op: "xb", b: { v: "sma", n: 200 } }, stop: "", target: "", trail: "" };

  function W() { return ctx.W(); }
  function loc() { return ctx.o().locale; }
  function fNum(v, d) { return v === null || v === undefined ? "\u2013" : H.minus(H.fmtNum(v, d || 0, loc())); }
  // Amounts and percentages; a figure too long to read (a test that compounds for decades) is written short.
  function fMoney(v, signed) {
    if (v === null || v === undefined) return "\u2013";
    return H.minus((signed && v > 0 ? "+" : "") + (Math.abs(v) >= 1e9 ? H.compact(v, loc()) : H.fmtNum(v, Math.abs(v) >= 1e6 ? 0 : 2, loc())));
  }
  function fPct(fr, signed, d) {
    if (fr === null || fr === undefined) return "\u2013";
    if (Math.abs(fr) >= 1e5) return H.minus((signed && fr > 0 ? "+" : "") + H.compact(fr * 100, loc()) + "%");
    return H.minus(H.fmtPct(fr * 100, d === undefined ? 1 : d, loc(), !!signed));
  }
  function fDate(ms) { return ctx.dateText(ms, ctx.intraday() ? "shortT" : "short"); }
  function tone(v) { return v > 1e-12 ? " ecb-up" : v < -1e-12 ? " ecb-down" : ""; }
  function txt(tag, cls, parent, text) { var e = mk(tag, cls, parent); if (text !== undefined && text !== null) e.textContent = text; return e; }
  function button(cls, parent, text, fn) { var b = txt("button", cls, parent, text); b.type = "button"; on(b, "click", fn); return b; }
  function clear(e) { e.textContent = ""; }
  // Keys typed in the panel's boxes are the boxes' own: none reaches the chart or the page's shortcuts.
  function own(el) { on(el, "keydown", function (e) { if (e.key !== "Escape" && e.stopPropagation) e.stopPropagation(); }); return el; }

  // ---- what is kept ----
  function keep() {
    ctx.store.set(ECB_KEY, JSON.stringify({ src: S.src, name: S.name, set: S.set, marks: S.marks, lines: S.lines, h: share }));
  }
  // R8-screen: the panel's share of a chart that fills its place (the /charts workspace), in per cent of the chart's height:
  // 42 to begin with, so that the plot keeps the larger part, and the reader's own once they moved the line over the panel.
  var share = 42, SHARE = [20, 75];
  function setShare(v, tell) {
    share = Math.max(SHARE[0], Math.min(SHARE[1], Math.round(v)));
    if (!P.root) return;
    if (P.root.style && P.root.style.setProperty) P.root.style.setProperty("--ecb-h", share + "%");
    if (P.size) attr(P.size, "aria-valuenow", share);
    ctx.relayout();
    if (tell) keep();
  }
  // The line over the panel: dragged, moved with the arrow keys (Home and End to the ends), or pressed, which goes round
  // three sizes, for those who cannot drag.
  function sizer(root) {
    var s = mk("div", "ecb-size", root), g = null;
    s.tabIndex = 0;
    attr(s, "role", "separator");
    attr(s, "aria-orientation", "horizontal");
    attr(s, "aria-label", W().resize + ": " + W().ecbTitle);
    s.title = W().resize;
    attr(s, "aria-valuemin", SHARE[0]); attr(s, "aria-valuemax", SHARE[1]); attr(s, "aria-valuenow", share);
    on(s, "pointerdown", function (e) { e.preventDefault(); g = { y: e.clientY, s: share, h: ctx.root.clientHeight || 1, moved: false }; try { s.setPointerCapture(e.pointerId); } catch (x) { /* gone */ } });
    on(s, "pointermove", function (e) { if (!g) return; if (Math.abs(e.clientY - g.y) > 3) g.moved = true; if (g.moved) setShare(g.s - (e.clientY - g.y) * 100 / g.h, false); });
    on(s, "pointerup", function () { if (!g) return; var m = g.moved; g = null; if (m) keep(); else setShare(share < 38 ? 45 : share < 55 ? 62 : 28, true); });
    on(s, "pointercancel", function () { if (g) { setShare(g.s, false); g = null; } });
    on(s, "keydown", function (e) {
      var d = e.key === "ArrowUp" ? 5 : e.key === "ArrowDown" ? -5 : e.key === "Home" ? 100 : e.key === "End" ? -100 : 0;
      if (!d) return;
      e.preventDefault();
      setShare(share + d, true);
    });
    return s;
  }
  function restore() {
    var x = null, max = ecFormulaLimits().len;
    try { x = JSON.parse(ctx.store.get(ECB_KEY) || "null"); } catch (e) { x = null; }
    if (x && typeof x === "object" && typeof x.h === "number" && x.h >= SHARE[0] && x.h <= SHARE[1]) share = Math.round(x.h); // R8-screen
    if (x && typeof x === "object" && typeof x.src === "string" && x.src && x.src.length <= max) {
      S.src = x.src; S.name = typeof x.name === "string" ? x.name.slice(0, 40) : "";
      S.set = ecbSettings(x.set); S.marks = x.marks !== false; S.lines = x.lines !== false;
      // The dates were another visit's, perhaps another market's: a test starts on all the bars.
      S.set.from = S.set.to = 0;
    } else { var ex = ecbExamples(W())[0]; S.src = ex.src; S.name = ex.name; }
  }
  var loaded = false;
  function ensure() { if (!loaded) { loaded = true; restore(); } }
  // "My formulas", the formula editor's list: [{ name, src, pane }], newest first.
  function lib() {
    var x, out = [], max = ecFormulaLimits().len;
    try { x = JSON.parse(ctx.store.get(ECB_LIB) || "[]"); } catch (e) { x = []; }
    if (!x || typeof x.length !== "number") return out;
    for (var k = 0; k < x.length && out.length < ECB_LIB_MAX; k++) {
      var it = x[k];
      if (it && typeof it.src === "string" && it.src && it.src.length <= max) out.push({ name: typeof it.name === "string" ? it.name.slice(0, 40) : "", src: it.src, pane: it.pane === true });
    }
    return out;
  }
  function libPut(item) {
    var list = lib(), out = [item];
    for (var k = 0; k < list.length && out.length < ECB_LIB_MAX; k++) if (list[k].name !== item.name) out.push(list[k]);
    ctx.store.set(ECB_LIB, JSON.stringify(out));
  }

  // ---- the test ----
  function bars() { return ctx.D(); }
  function errText(r) {
    var e = r && r.err;
    if (!e) return W().ecbErrBusy;
    return ecFormulaMessage(e, S.src, W(), function (v) { return fNum(v, 0); }) || W().ecbErrBusy;
  }
  // Works the test out now. tell: say the result to screen readers. live: only the price moved, or bars were added after
  // the ones last tested (not when the history begins elsewhere or ends sooner, as in a replay that goes back). What the
  // reader made then stays: the chosen trade while it is still there, the whole list, and the split and the sweep as they
  // were worked out (each says its dates), with a sweep under way going on. Any other run clears them.
  function run(tell, live) {
    ctx.unlater(runT); runT = 0;
    ctx.unlater(dataT); dataT = 0; dataNew = false;
    ensure();
    var D = bars(), t0 = Date.now(), was = R, a, b;
    if (!(D.n && D.t[0] === seen[0] && D.t[D.n - 1] >= seen[1])) live = false;
    seen = D.n ? [D.t[0], D.t[D.n - 1]] : [];
    if (live) { a = tradeAt(sel); b = tradeAt(hot); }
    R = ecbRun(S.src, D, S.set);
    took = Date.now() - t0;
    sel = tradeNo(a); hot = tradeNo(b); eqCur = -1; eqCols = null;
    if (!live) {
      allRows = false; split = null;
      if (sweep && sweep.on) sweepStop(false);
      sweep = null;
    }
    lines();
    if (built) render(live && was && was.ok === R.ok);
    ctx.want(true);
    if (tell) ctx.announce(R.ok ? H.fill(W().ecbSaid, { trades: fNum(R.st.n, 0), ret: fPct(R.st.ret, true), bh: fPct(R.st.bh, true) }) : errText(R));
    return R;
  }
  // A trade is known by its side and the time it was opened: its number and its bar change with the bars before it.
  function tradeAt(k) { return R && R.ok && R.trades[k] || null; }
  function tradeNo(t) {
    for (var k = t && R.ok ? R.trades.length - 1 : -1; k >= 0; k--) if (R.trades[k].et === t.et && R.trades[k].side === t.side) return k;
    return -1;
  }
  // The same after the page has drawn "Working it out": a long history takes a moment.
  function runSoon(tell, ms) {
    ctx.unlater(runT);
    if (built && P.status) { P.status.textContent = W().ecbWorking; P.status.className = "ecb-status"; }
    runT = ctx.later(function () { runT = 0; if (!dead && isOpen) run(tell); }, ms || 20);
  }
  // The strategy's own lines on the chart, while the panel is open and the reader wants them.
  function lines() {
    var list = ctx.indicators(), out = [], had = null, k;
    for (k = 0; k < list.length; k++) { if (list[k] && list[k].type === "formula" && list[k].id === ECB_IND) had = list[k]; else out.push(list[k]); }
    var want = isOpen && S.lines && R && R.ok && R.plots > 0 ? { type: "formula", id: ECB_IND, name: S.name || W().ecbTitle, src: S.src } : null;
    if (!want && !had) return;
    if (want && had && had.src === want.src && had.name === want.name) return;
    // A change the reader made to the indicators while the lines were on (a moving average added from the menu) kept
    // them in this market's layout with the rest: taking them off is then reported, so that the layout forgets them.
    var kept = false, lay = !want && handle.getLayout ? handle.getLayout() : null, ind = lay && lay.ind ? lay.ind : [];
    for (k = 0; k < ind.length; k++) if (ind[k] && ind[k].id === ECB_IND) kept = true;
    if (want) out.push(want);
    ctx.setIndicators(out, kept);
  }

  // R6-faults: the reader took the strategy's lines off with the chart's own means ("Remove all", the legend, the
  // menu) or undid that: the panel's switch follows, so that the next test does not bring them back. The lines were put
  // on without a report, so an undo step from before them has none: they are then put back, unless they were taken off.
  var linesOff = false;
  function linesHeard(x) {
    var l = x && x.indicators, has = false, k;
    if (!l || !isOpen || !R || !R.ok || !(R.plots > 0)) return;
    for (k = 0; k < l.length; k++) if (l[k] && l[k].id === ECB_IND) has = true;
    if (has === S.lines && !(x.history && linesOff)) return;
    if (x.history && !has && l.length) { linesOff = false; S.lines = true; lines(); }
    else { linesOff = !has; S.lines = has; }
    keep();
    if (built) { P.setBuilt = false; P.done.set = 0; if (P.panes.set) clear(P.panes.set); if (tab === "set" && !folded) drawTab(); }
  }

  // ---- the panel ----
  function build() {
    built = true;
    var w = W(), root = mk("section", "ecb");
    P.root = root;
    // R8-faults: Escape on one of its buttons closes the panel, which keeps what is in it (in a box it is the box's).
    on(root, "keydown", function (e) {
      if (e.key !== "Escape" || e.defaultPrevented || /^(INPUT|TEXTAREA|SELECT|CANVAS)$/i.test(e.target.tagName)) return;
      e.preventDefault();
      if (e.stopPropagation) e.stopPropagation();
      close(true);
    });
    root.id = uid;
    attr(root, "aria-label", w.ecbRegion);
    if (ctx.stage.nextSibling) ctx.root.insertBefore(root, ctx.stage.nextSibling); else ctx.root.appendChild(root);
    P.size = sizer(root); // R8-screen
    if (root.style && root.style.setProperty) root.style.setProperty("--ecb-h", share + "%");
    var head = mk("div", "ecb-head", root), title = txt("h3", "ecb-title", head, w.ecbTitle);
    title.id = uid + "-t";
    txt("span", "ecb-free", head, w.ecbFree);
    P.status = txt("span", "ecb-status", head, "");
    attr(P.status, "role", "status");
    P.fold = button("ecb-ic", head, "", function () { setFolded(!folded); });
    P.x = button("ecb-ic", head, "", function () { close(true); });
    ctx.icon("caret", P.fold);
    if (ctx.icons.close) ctx.icon("close", P.x); else P.x.textContent = "\u00d7";
    attr(P.x, "aria-label", w.ecbClose);
    P.x.title = w.ecbClose;
    P.main = mk("div", "ecb-main", root);
    P.main.id = uid + "-m";
    attr(P.fold, "aria-controls", P.main.id);
    var tabs = mk("div", "ecb-tabs", P.main);
    attr(tabs, "role", "tablist");
    attr(tabs, "aria-label", w.ecbTabs);
    P.tabs = {}; P.panes = {};
    for (var k = 0; k < ECB_TABS.length; k++) (function (id, key, at) {
      var b = button("ecb-tab", tabs, w[key], function () { setTab(id, false); });
      b.id = uid + "-tab-" + id;
      attr(b, "role", "tab");
      attr(b, "aria-controls", uid + "-p-" + id);
      on(b, "keydown", function (e) {
        var to = e.key === "ArrowRight" ? at + 1 : e.key === "ArrowLeft" ? at - 1 : e.key === "Home" ? 0 : e.key === "End" ? ECB_TABS.length - 1 : -1;
        if (to < 0 && e.key !== "ArrowLeft") return;
        // In a right-to-left page the arrows follow the row as it is laid out.
        if (rtl() && (e.key === "ArrowRight" || e.key === "ArrowLeft")) to = e.key === "ArrowRight" ? at - 1 : at + 1;
        to = (to + ECB_TABS.length) % ECB_TABS.length;
        e.preventDefault();
        if (e.stopPropagation) e.stopPropagation();
        setTab(ECB_TABS[to][0], true);
      });
      P.tabs[id] = b;
      var pn = mk("div", "ecb-pane ecb-p-" + id, P.main);
      pn.id = uid + "-p-" + id;
      attr(pn, "role", "tabpanel");
      attr(pn, "aria-labelledby", b.id);
      pn.tabIndex = 0;
      P.panes[id] = pn;
    })(ECB_TABS[k][0], ECB_TABS[k][1], k);
    txt("p", "ecb-hypo", P.main, w.ecbHypo);
    setFolded(folded);
    setTab(tab, false);
  }
  function rtl() { try { return ctx.win.getComputedStyle(P.root).direction === "rtl"; } catch (e) { return false; } }
  function setFolded(f) {
    folded = !!f;
    P.main.hidden = folded;
    attr(P.fold, "aria-expanded", folded ? "false" : "true");
    attr(P.fold, "aria-label", folded ? W().ecbExpand : W().ecbCollapse);
    P.fold.title = folded ? W().ecbExpand : W().ecbCollapse;
    ctx.relayout();
    if (!folded) drawTab();
  }
  function setTab(id, focus) {
    tab = id;
    for (var k in P.tabs) {
      attr(P.tabs[k], "aria-selected", k === id ? "true" : "false");
      P.tabs[k].tabIndex = k === id ? 0 : -1;
      P.panes[k].hidden = k !== id;
    }
    if (focus && P.tabs[id].focus) P.tabs[id].focus();
    // Long words or a phone: the row of tabs scrolls, and the chosen one is brought wholly into view (either direction).
    var row = P.tabs[id].parentNode, a, b;
    if (row && row.scrollWidth > row.clientWidth + 1 && row.getBoundingClientRect) {
      a = row.getBoundingClientRect(); b = P.tabs[id].getBoundingClientRect();
      if (b.left < a.left + 8) row.scrollLeft -= a.left + 8 - b.left;
      else if (b.right > a.right - 8) row.scrollLeft += b.right - a.right + 8;
    }
    drawTab();
  }
  // Fills the tab in view; the others are filled when they are shown. live: the Robustness tab is left as it is, with
  // what is being typed in it, since a moving price changes nothing there.
  function render(live) {
    var w = W();
    if (!R) { P.status.textContent = ""; return; }
    if (R.ok) {
      P.status.textContent = H.fill(w.ecbStatus, { ret: fPct(R.st.ret, true), n: fNum(R.st.n, 0) });
      P.status.className = "ecb-status" + tone(R.st.ret);
    } else { P.status.textContent = errText(R); P.status.className = "ecb-status ecb-down"; }
    P.done = live && P.done && P.done.rob ? { rob: 1 } : {};
    drawTab();
  }
  function drawTab() {
    if (!built || folded || !isOpen) return;
    P.done = P.done || {};
    if (!P.done[tab]) {
      P.done[tab] = 1;
      var pn = P.panes[tab];
      if (tab === "str") { if (!P.code) paneStr(pn); else strMsg(); }
      else if (tab === "set") { if (!P.setBuilt) paneSet(pn); setNote(); }
      else { clear(pn); if (tab === "sum") paneSum(pn); else if (tab === "eq") paneEq(pn); else if (tab === "tr") paneTr(pn); else paneRob(pn); }
    }
    if (tab === "eq") eqDraw();
  }
  function problem(pn) {
    if (R && R.ok) return false;
    var p = txt("p", "ecb-msg ecb-bad", pn, R ? errText(R) : W().ecbWorking);
    if (R) { txt("span", "", p, " "); button("ecb-link", p, W().ecbTabStr, function () { setTab("str", true); }); }
    return true;
  }

  // ---- Summary ----
  function paneSum(pn) {
    if (problem(pn)) return;
    var w = W(), st = R.st, k;
    var lead = txt("p", "ecb-lead", pn, H.fill(w.ecbHead, { net: fMoney(st.net, true), ret: fPct(st.ret, true), bh: fPct(st.bh, true) }));
    txt("span", "ecb-span", lead, " " + H.fill(w.ecbHeadSpan, { from: fDate(st.from), to: fDate(st.to), bars: fNum(st.bars, 0) }));
    if (!st.n) txt("p", "ecb-msg ecb-warn", pn, w.ecbNone);
    else if (st.n < ECB_FEW) txt("p", "ecb-msg ecb-warn", pn, H.fill(w.ecbFew, { n: fNum(st.n, 0) }));
    var grid = mk("dl", "ecb-grid", pn);
    function tile(label, value, cls, note) {
      var d = mk("div", "ecb-tile", grid);
      txt("dt", "", d, label);
      txt("dd", "ecb-v" + (cls || ""), d, value);
      if (note) txt("dd", "ecb-n", d, note);
    }
    tile(w.ecbNet, fMoney(st.net, true), tone(st.net), fPct(st.ret, true));
    tile(w.ecbBh, fPct(st.bh, true), tone(st.bh), H.fill(w.ecbVsBh, { diff: fPct(st.out, true) }));
    tile(w.ecbDd, fPct(st.dd, false), st.dd < 0 ? " ecb-down" : "", st.dd < 0 ? ctx.dateText(bars().t[st.ddFrom], "short") + (rtl() ? " \u200f\u2190\u200f " : " \u2192 ") + ctx.dateText(bars().t[st.ddTo], "short") : "");
    tile(w.ecbTrades, fNum(st.n, 0), "", st.n ? H.fill(w.ecbFees, { fees: fMoney(st.fees) }) : "");
    tile(w.ecbWin, fPct(st.winRate, false), "", st.n ? H.fill(w.ecbWinOf, { wins: fNum(st.wins, 0), n: fNum(st.n, 0) }) : "");
    tile(w.ecbPf, st.pf === null ? "\u2013" : fNum(st.pf, 2), st.pf === null ? "" : tone(st.pf - 1), "");
    tile(w.ecbExp, fMoney(st.avg, true), st.avg === null ? "" : tone(st.avg), st.n ? H.fill(w.ecbExpNote, { pct: fPct(st.avgRet, true, 2) }) : "");
    tile(w.ecbAvgWL, fMoney(st.avgWin, true) + " / " + fMoney(st.avgLoss, true), "", "");
    tile(w.ecbExposure, fPct(st.exposure, false), "", "");
    tile(w.ecbCagr, fPct(st.cagr, true), st.cagr === null ? "" : tone(st.cagr), "");
    tile(w.ecbSharpe, st.sharpeY === null ? "\u2013" : fNum(st.sharpeY, 2), "", st.sharpe === null ? "" : H.fill(w.ecbYearly, { m: fNum(st.sharpe, 2) }));
    tile(w.ecbSortino, st.sortinoY === null ? "\u2013" : fNum(st.sortinoY, 2), "", st.sortino === null ? "" : H.fill(w.ecbYearly, { m: fNum(st.sortino, 2) }));
    // Closing prices only: said in plain sight, not only among the rules (stops and targets inside the bar cannot be tested).
    if (R.closes) txt("p", "ecb-note", pn, w.ecbRule1c);
    var more = mk("div", "ecb-more", pn);
    function fold(label, isOn, setOn, keys) {
      var b = button("ecb-link", more, label, function () { var v = box.hidden; box.hidden = !v; attr(b, "aria-expanded", v ? "true" : "false"); setOn(v); ctx.relayout(); }), box = mk("div", "ecb-defs", pn);
      box.id = uid + "-d" + (++k);
      box.hidden = !isOn;
      attr(b, "aria-expanded", isOn ? "true" : "false");
      attr(b, "aria-controls", box.id);
      for (var q = 0; q < keys.length; q++) txt("p", "", box, w[keys[q]]);
    }
    k = 0;
    fold(w.ecbDefs, defsOpen, function (v) { defsOpen = v; }, ["ecbDefNet", "ecbDefBh", "ecbDefDd", "ecbDefPf", "ecbDefExp", "ecbDefCagr", "ecbDefSharpe"]);
    fold(w.ecbRules, rulesOpen, function (v) { rulesOpen = v; }, (R.closes ? [] : ["ecbRule1"]).concat("ecbRule2", "ecbRule3", "ecbRule4"));
  }

  // ---- Equity ----
  // The curve against buy and hold and, under them, the drawdown, on a canvas in the chart's own colours. The whole test
  // is always in view; the pointer (or the arrow keys) reads a bar, and the chart's crosshair goes to the same bar.
  function paneEq(pn) {
    P.eq = null;
    if (problem(pn)) return;
    var w = W(), leg = mk("div", "ecb-leg", pn);
    txt("span", "ecb-k ecb-k-s", leg, w.ecbEqLegS);
    txt("span", "ecb-k ecb-k-b", leg, w.ecbEqLegB);
    txt("span", "ecb-k ecb-k-d", leg, w.ecbEqLegD);
    P.eqRead = txt("p", "ecb-read", pn, "\u00a0");
    attr(P.eqRead, "aria-live", "polite");
    var box = mk("div", "ecb-eq", pn), cv = mk("canvas", "ecb-cv", box);
    attr(box, "dir", "ltr");
    cv.tabIndex = 0;
    attr(cv, "role", "img");
    attr(cv, "aria-label", w.ecbEqAria);
    P.eq = cv; P.eqBox = box;
    function at(e) {
      var r = cv.getBoundingClientRect ? cv.getBoundingClientRect() : { left: 0, width: 1 }, g = eqGeom();
      return Math.round(H.clamp((e.clientX - r.left - g.x0) / Math.max(1, g.w), 0, 1) * (R.eq.length - 1));
    }
    on(cv, "pointermove", function (e) { eqSet(at(e), true); });
    on(cv, "pointerdown", function (e) { eqSet(at(e), true); });
    on(cv, "pointerleave", function () { eqSet(-1, true); });
    on(cv, "keydown", function (e) {
      var n = R.eq.length, q = eqCur < 0 ? n - 1 : eqCur, stepN = e.shiftKey ? Math.max(1, Math.round(n / 20)) : 1;
      if (e.key === "ArrowLeft") q -= stepN; else if (e.key === "ArrowRight") q += stepN; else if (e.key === "Home") q = 0; else if (e.key === "End") q = n - 1;
      else if (e.key === "Escape") { eqSet(-1, true); return; } else return;
      e.preventDefault();
      if (e.stopPropagation) e.stopPropagation();
      eqSet(H.clamp(q, 0, n - 1), true);
    });
  }
  function eqGeom() {
    var cw = Math.max(200, P.eqBox.clientWidth || 600), ch = cw < 480 ? 190 : 230, axis = 52;
    return { W: cw, H: ch, x0: 4, w: cw - axis - 8, top: 8, hEq: Math.round((ch - 30) * 0.7), gap: 10, hDd: (ch - 30) - Math.round((ch - 30) * 0.7) - 10, axisX: cw - axis };
  }
  // The bar under the pointer: q in the span, or -1. tellChart: move the chart's crosshair there too.
  function eqSet(q, tellChart) {
    if (!R || !R.ok || q === eqCur) return;
    eqCur = q;
    if (tellChart) handle.setCrosshair(q < 0 ? null : bars().t[R.i0 + q]);
    if (P.eqRead) P.eqRead.textContent = q < 0 ? "\u00a0" : H.fill(W().ecbEqRead, { date: fDate(bars().t[R.i0 + q]), eq: fMoney(R.eq[q]), bh: fMoney(R.bh[q]), dd: fPct(R.dd[q], false) });
    if (tab === "eq" && !folded) eqDraw();
  }
  function eqDraw() {
    var cv = P.eq;
    if (!cv || !R || !R.ok || !cv.getContext) return;
    var c = cv.getContext("2d"), g = eqGeom(), d = ctx.L().dpr || 1, pal = ctx.pal(), n = R.eq.length, k, x;
    if (!c) return;
    var dw = Math.round(g.W * d), dh = Math.round(g.H * d);
    if (cv.width !== dw) cv.width = dw;
    if (cv.height !== dh) cv.height = dh;
    cv.style.width = g.W + "px"; cv.style.height = g.H + "px";
    // One column of the canvas holds many bars of a long test: each line is drawn through every column's low and high,
    // worked out once for a result and a width.
    var cols = Math.max(2, Math.min(n, Math.round(g.w)));
    if (!eqCols || eqCols.cols !== cols) {
      var Q = { cols: cols, eLo: new Float64Array(cols), eHi: new Float64Array(cols), bLo: new Float64Array(cols), bHi: new Float64Array(cols), dLo: new Float64Array(cols), min: Infinity, max: -Infinity, dMin: 0 };
      for (k = 0; k < cols; k++) { Q.eLo[k] = Q.bLo[k] = Infinity; Q.eHi[k] = Q.bHi[k] = -Infinity; Q.dLo[k] = 0; }
      for (k = 0; k < n; k++) {
        var col = n === 1 ? 0 : Math.min(cols - 1, Math.floor(k * (cols - 1) / (n - 1) + 0.5)), e = R.eq[k], b = R.bh[k], dv = R.dd[k];
        if (e < Q.eLo[col]) Q.eLo[col] = e; if (e > Q.eHi[col]) Q.eHi[col] = e;
        if (b < Q.bLo[col]) Q.bLo[col] = b; if (b > Q.bHi[col]) Q.bHi[col] = b;
        if (dv < Q.dLo[col]) Q.dLo[col] = dv;
        if (e < Q.min) Q.min = e; if (e > Q.max) Q.max = e; if (b < Q.min) Q.min = b; if (b > Q.max) Q.max = b;
        if (dv < Q.dMin) Q.dMin = dv;
      }
      if (!(Q.max > Q.min)) { Q.max = Q.min + 1; Q.min -= 1; }
      var padV = (Q.max - Q.min) * 0.06;
      Q.min -= padV; Q.max += padV;
      eqCols = Q;
    }
    var E = eqCols;
    function X(col) { return (g.x0 + (cols === 1 ? 0 : col * g.w / (cols - 1))) * d; }
    function Y(v) { return (g.top + (E.max - v) / (E.max - E.min) * g.hEq) * d; }
    var ddTop = g.top + g.hEq + g.gap, ddMin = E.dMin < 0 ? E.dMin : -0.01;
    function Yd(v) { return (ddTop + v / ddMin * g.hDd) * d; }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, dw, dh);
    var lw = Math.max(1, Math.floor(d));
    // The grid: the starting capital and three levels, and the drawdown's zero and floor.
    c.font = ctx.font(11, 500);
    c.textBaseline = "middle";
    c.textAlign = "left";
    // Round amounts on the scale, about four of them.
    var tStep = ecbNice((E.max - E.min) / 4), ticks = [];
    for (var tv = Math.ceil(E.min / tStep) * tStep; tv <= E.max && ticks.length < 8; tv += tStep) ticks.push(Number(tv.toPrecision(12)));
    for (k = 0; k < ticks.length; k++) {
      c.fillStyle = pal.grid || pal.line;
      c.fillRect(g.x0 * d, Math.round(Y(ticks[k])), g.w * d, lw);
      c.fillStyle = pal.muted;
      c.fillText(H.minus(H.compact(ticks[k], loc())), (g.axisX + 6) * d, Y(ticks[k]));
    }
    c.fillStyle = pal.grid || pal.line;
    c.fillRect(g.x0 * d, Math.round(ddTop * d), g.w * d, lw);
    c.fillStyle = pal.muted;
    c.fillText(fPct(0, false, 0), (g.axisX + 6) * d, ddTop * d + 6 * d);
    c.fillText(fPct(ddMin, false, 0), (g.axisX + 6) * d, Yd(ddMin) - 5 * d);
    // The drawdown, shaded down from zero.
    c.beginPath();
    c.moveTo(X(0), Yd(0));
    for (k = 0; k < cols; k++) c.lineTo(X(k), Yd(E.dLo[k]));
    c.lineTo(X(cols - 1), Yd(0));
    c.closePath();
    c.fillStyle = H.rgba(pal.fallC, pal.dark ? 0.32 : 0.22);
    c.fill();
    // Buy and hold, dashed, under the strategy's line.
    function path(lo, hi) {
      c.beginPath();
      for (k = 0; k < cols; k++) {
        x = X(k);
        if (k === 0) c.moveTo(x, Y(lo[k])); else c.lineTo(x, Y(lo[k]));
        if (hi[k] !== lo[k]) c.lineTo(x, Y(hi[k]));
      }
    }
    c.lineJoin = "round";
    c.lineWidth = 1.25 * d;
    c.strokeStyle = pal.muted;
    if (c.setLineDash) c.setLineDash([4 * d, 3 * d]);
    path(E.bLo, E.bHi);
    c.stroke();
    if (c.setLineDash) c.setLineDash([]);
    c.lineWidth = 1.75 * d;
    c.strokeStyle = pal.accent;
    path(E.eLo, E.eHi);
    c.stroke();
    // The dates at the ends.
    c.fillStyle = pal.muted;
    c.textBaseline = "alphabetic";
    c.fillText(ctx.dateText(R.st.from, "short"), g.x0 * d, (g.H - 4) * d);
    c.textAlign = "right";
    c.fillText(ctx.dateText(R.st.to, "short"), (g.x0 + g.w) * d, (g.H - 4) * d);
    // The bar being read.
    if (eqCur >= 0 && eqCur < n) {
      var cx = (g.x0 + (n === 1 ? 0 : eqCur * g.w / (n - 1))) * d;
      c.fillStyle = pal.cross || pal.muted;
      c.fillRect(Math.round(cx), g.top * d, lw, (g.hEq + g.gap + g.hDd) * d);
      c.beginPath();
      c.arc(cx, Y(R.eq[eqCur]), 3.5 * d, 0, Math.PI * 2);
      c.fillStyle = pal.accent;
      c.fill();
      c.beginPath();
      c.arc(cx, Y(R.bh[eqCur]), 3 * d, 0, Math.PI * 2);
      c.fillStyle = pal.muted;
      c.fill();
    }
  }

  // ---- Trades ----
  function paneTr(pn) {
    P.rows = {};
    if (problem(pn)) return;
    var w = W(), T = R.trades, n = T.length, k;
    if (!n) { txt("p", "ecb-msg ecb-warn", pn, w.ecbNone); return; }
    var bar = mk("div", "ecb-bar", pn);
    txt("span", "ecb-hint", bar, w.ecbTradeHint);
    button("ecb-btn", bar, w.ecbCopy, copy);
    var wrap = mk("div", "ecb-scroll", pn), tb = mk("table", "ecb-tbl", wrap), hd = mk("tr", "", mk("thead", "", tb)), body = mk("tbody", "", tb);
    var heads = [w.ecbColNo, w.ecbColSide, w.ecbColIn, w.ecbColOut, w.ecbColBars, w.ecbColPl, w.ecbColRet, w.ecbColWhy];
    // On a phone the list keeps to what fits: the bars, the profit in money and the reason stay out (ecb-opt), and the
    // copied text and the trade's label on the chart still carry them.
    for (k = 0; k < heads.length; k++) { var th = txt("th", (k >= 4 && k <= 6 ? "ecb-r" : "") + (k === 4 || k === 5 || k === 7 ? " ecb-opt" : ""), hd, heads[k]); attr(th, "scope", "col"); }
    var shown = allRows ? n : Math.min(n, ECB_ROWS);
    // The newest first, as the site's backtester lists them.
    for (k = n - 1; k >= n - shown; k--) (function (no) {
      var t = T[no], tr = mk("tr", "ecb-row" + (no === sel ? " ecb-sel" : ""), body), c0 = mk("td", "", tr);
      var b = button("ecb-no", c0, fNum(no + 1, 0), function (e) { if (e && e.stopPropagation) e.stopPropagation(); pick(no, true); });
      attr(b, "aria-label", H.fill(w.ecbTradeShow, { no: fNum(no + 1, 0) }));
      txt("td", t.side > 0 ? "ecb-up" : "ecb-down", tr, t.side > 0 ? w.ecbLong : w.ecbShort);
      var a = mk("td", "", tr), z = mk("td", "", tr);
      txt("span", "ecb-d", a, fDate(t.et)); txt("span", "ecb-px", a, ctx.priceText(t.ep));
      txt("span", "ecb-d", z, fDate(t.xt)); txt("span", "ecb-px", z, ctx.priceText(t.xp));
      txt("td", "ecb-r ecb-opt", tr, fNum(t.bars, 0));
      txt("td", "ecb-r ecb-opt" + tone(t.profit), tr, fMoney(t.profit, true));
      txt("td", "ecb-r" + tone(t.ret), tr, fPct(t.ret, true, 2));
      txt("td", "ecb-opt", tr, ecbWhy(w, t.why));
      on(tr, "click", function () { pick(no, true); });
      P.rows[no] = tr;
    })(k);
    if (shown < n) button("ecb-btn ecb-all", pn, H.fill(w.ecbShowAll, { n: fNum(n, 0) }), function () { allRows = true; P.done.tr = 0; drawTab(); });
  }
  // A trade chosen in the list: the chart goes to it and its mark is drawn stronger, with its label.
  function pick(no, move) {
    if (!R || !R.ok || !R.trades[no]) return;
    var t = R.trades[no], D = bars(), was = sel, padN = Math.max(12, Math.round(t.bars * 0.6));
    sel = no;
    if (P.rows) { if (P.rows[was]) P.rows[was].className = "ecb-row"; if (P.rows[no]) P.rows[no].className = "ecb-row ecb-sel"; }
    if (move) handle.setVisible(D.t[Math.max(0, t.ei - padN)], D.t[Math.min(D.n - 1, t.xi + padN)]);
    ctx.want(true);
    ctx.announce(H.fill(W().ecbTradeGo, { no: fNum(no + 1, 0), side: t.side > 0 ? W().ecbLong : W().ecbShort, from: fDate(t.et), to: fDate(t.xt), ret: fPct(t.ret, true, 2) }));
  }
  function copy() {
    if (!R || !R.ok) return;
    var w = W(), text = ecbCopyText(R, w, { date: fDate, price: function (v) { return ctx.priceText(v); }, money: function (v) { return fMoney(v, true); }, pct: function (v) { return fPct(v, true, 2); } });
    var okSaid = H.fill(w.ecbCopied, { n: fNum(R.trades.length, 0) }), nav = ctx.win.navigator;
    function fallback() {
      var ta = mk("textarea", "ec-vh", P.root), ok = false;
      ta.value = text;
      try { if (ta.select) ta.select(); ok = !!(doc.execCommand && doc.execCommand("copy")); } catch (e) { ok = false; }
      P.root.removeChild(ta);
      said(ok);
    }
    function said(ok) { ctx.announce(ok ? okSaid : w.ecbCopyFail); ctx.flash(ok ? okSaid : w.ecbCopyFail); }
    if (nav && nav.clipboard && nav.clipboard.writeText) {
      try { nav.clipboard.writeText(text).then(function () { said(true); }, fallback); } catch (e) { fallback(); }
    } else fallback();
  }

  // ---- Robustness ----
  function paneRob(pn) {
    if (problem(pn)) return;
    var w = W(), k;
    var s1 = mk("div", "ecb-sec", pn);
    txt("h4", "", s1, w.ecbSplit);
    txt("p", "ecb-note", s1, w.ecbSplitNote);
    button("ecb-btn", s1, w.ecbSplitRun, function () {
      split = ecbSplit(S.src, bars(), S.set, 0.7);
      P.done.rob = 0; drawTab();
      if (split.ok) ctx.announce(H.fill(w.ecbSplitSaid, { a: fPct(split.a.st.ret, true), b: fPct(split.b.st.ret, true) }));
    });
    if (split && !split.ok) txt("p", "ecb-msg ecb-bad", s1, errText(split));
    if (split && split.ok) {
      var sw = mk("div", "ecb-scroll", s1), tb = mk("table", "ecb-tbl ecb-split", sw), hr = mk("tr", "", mk("thead", "", tb)), body = mk("tbody", "", tb), a = split.a.st, b = split.b.st;
      txt("td", "", hr, "");
      attr(txt("th", "ecb-r", hr, w.ecbSplitA), "scope", "col");
      attr(txt("th", "ecb-r", hr, w.ecbSplitB), "scope", "col");
      var row = function (label, va, vb, ca, cb) {
        var tr = mk("tr", "", body);
        attr(txt("th", "", tr, label), "scope", "row");
        txt("td", "ecb-r" + (ca || ""), tr, va); txt("td", "ecb-r" + (cb || ""), tr, vb);
      };
      row(w.ecbSplitSpan, fDate(a.from) + " \u2013 " + fDate(a.to), fDate(b.from) + " \u2013 " + fDate(b.to), " ecb-wrap", " ecb-wrap");
      row(w.ecbNet, fPct(a.ret, true), fPct(b.ret, true), tone(a.ret), tone(b.ret));
      row(w.ecbBh, fPct(a.bh, true), fPct(b.bh, true), tone(a.bh), tone(b.bh));
      row(w.ecbDd, fPct(a.dd, false), fPct(b.dd, false));
      row(w.ecbTrades, fNum(a.n, 0), fNum(b.n, 0));
      row(w.ecbWin, fPct(a.winRate, false), fPct(b.winRate, false));
      row(w.ecbPf, a.pf === null ? "\u2013" : fNum(a.pf, 2), b.pf === null ? "\u2013" : fNum(b.pf, 2));
      row(w.ecbSharpe, a.sharpeY === null ? "\u2013" : fNum(a.sharpeY, 2), b.sharpeY === null ? "\u2013" : fNum(b.sharpeY, 2));
      if (a.n < ECB_FEW || b.n < ECB_FEW) txt("p", "ecb-msg ecb-warn", s1, H.fill(w.ecbFew, { n: fNum(Math.min(a.n, b.n), 0) }));
    }
    // The sweep.
    var s2 = mk("div", "ecb-sec", pn), nums = ecFormulaNumbers(S.src);
    txt("h4", "", s2, w.ecbSweep);
    txt("p", "ecb-note", s2, w.ecbSweepNote);
    if (!nums.length) { txt("p", "ecb-msg ecb-warn", s2, w.ecbSweepNoNum); return; }
    var pair = ecbTwo(S.src, nums), offer = mk("div", "ecb-bar", s2);
    if (pair.length === 2) button("ecb-btn", offer, w.ecbTry, tryAll);
    txt("span", "ecb-hint", offer, w.ecbTryNote);
    if (!sweep) sweep = { on: false, p: [sweepDef(nums, 0), null], hold: holdOn, metric: "ret", cells: null, pickA: -1, pickB: -1, done: 0, total: 0, id: 0 };
    var formEl = mk("div", "ecb-sweep", s2);
    function param(at, label) {
      var line = mk("div", "ecb-sw-row", formEl), lab = mk("label", "ecb-f", line), q = sweep.p[at];
      txt("span", "ecb-l", lab, label);
      var se = own(mk("select", "", lab));
      if (at === 1) opt(se, "", w.ecbSweepNo);
      for (var j = 0; j < nums.length; j++) opt(se, String(j), H.fill(w.ecbSweepOpt, { line: fNum(nums[j].line, 0), value: S.src.slice(nums[j].p, nums[j].e) }) + " \u2014 " + lineOf(nums[j]));
      se.value = q ? String(q.at) : "";
      on(se, "change", function () {
        sweep.p[at] = se.value === "" ? null : sweepDef(nums, +se.value);
        sweep.cells = null; P.done.rob = 0; drawTab();
      });
      if (!q) return;
      var box = function (key, word) {
        var l2 = mk("label", "ecb-f ecb-f-s", line);
        txt("span", "ecb-l", l2, word);
        var inp = own(mk("input", "", l2));
        inp.type = "number";
        attr(inp, "step", "any");
        attr(inp, "inputmode", "decimal");
        inp.value = String(q[key]);
        on(inp, "change", function () { var v = parseFloat(inp.value); if (ecbOk(v)) q[key] = v; });
      };
      box("from", w.ecbSweepFrom); box("to", w.ecbSweepTo); box("step", w.ecbSweepStep);
    }
    param(0, w.ecbSweepP1);
    param(1, w.ecbSweepP2);
    var line3 = mk("div", "ecb-sw-row", formEl), ml = mk("label", "ecb-f", line3);
    txt("span", "ecb-l", ml, w.ecbSweepShow);
    var ms = own(mk("select", "", ml));
    for (k = 0; k < ECB_METRICS.length; k++) opt(ms, ECB_METRICS[k][0], w[ECB_METRICS[k][1]]);
    ms.value = sweep.metric;
    on(ms, "change", function () { sweep.metric = ms.value; if (sweep.cells && !sweep.on) heat(); });
    var hl = mk("label", "ecb-chk", line3), hc = mk("input", "", hl);
    hc.type = "checkbox";
    hc.checked = sweep.hold;
    txt("span", "", hl, w.ecbHold);
    on(hc, "change", function () { if (sweep.on) sweepStop(true); sweep.hold = holdOn = !!hc.checked; sweep.cells = null; clear(P.swOut); });
    P.swRun = button("ecb-btn ecb-primary", line3, sweep.on ? w.ecbSweepStop : w.ecbSweepRun, function () { if (sweep.on) sweepStop(true); else sweepStart(nums); });
    P.swProg = txt("span", "ecb-prog", line3, "");
    attr(P.swProg, "role", "status");
    P.swOut = mk("div", "ecb-heat", s2);
    if (sweep.cells) heat();
  }
  // "Try 49 settings at once": two numbers, seven values each, on the first 70% of the bars.
  function tryAll() {
    var nums = ecFormulaNumbers(S.src), pair = ecbTwo(S.src, nums), was = sweep;
    if (pair.length < 2) return;
    if (was && was.on) sweepStop(false);
    sweep = { on: false, p: [sweepDef(nums, pair[0]), sweepDef(nums, pair[1])], hold: true, metric: was ? was.metric : "ret", cells: null, pickA: -1, pickB: -1, done: 0, total: 0, id: was ? was.id + 1 : 0 };
    holdOn = true;
    P.done.rob = 0;
    if (tab === "rob") drawTab(); else setTab("rob");
    sweepStart(nums);
  }
  function opt(parent, value, text) { var o = doc.createElement("option"); o.value = value; o.textContent = text; parent.appendChild(o); return o; }
  // The line of the formula a number is on, cut short, so two equal numbers can be told apart.
  function lineOf(q) {
    var a = S.src.lastIndexOf("\n", q.p - 1) + 1, b = S.src.indexOf("\n", q.p), s = S.src.slice(a, b < 0 ? S.src.length : b).trim();
    return s.length > 34 ? s.slice(0, 33) + "\u2026" : s;
  }
  // A number's range to begin with: seven values around it, a round step apart (about an eighth of the number), whole
  // where the number is written whole.
  function sweepDef(nums, at) {
    var v = nums[at].v, whole = Math.floor(v) === v && !/[.eE]/.test(S.src.slice(nums[at].p, nums[at].e)), st = ecbNice(Math.abs(v) / 8 || 0.1), a;
    if (whole) { st = Math.max(1, Math.round(st)); a = Math.max(1, v - 3 * st); }
    else a = Number((v - 3 * st).toPrecision(10));
    return { at: at, from: a, to: Number((a + 6 * st).toPrecision(10)), step: st };
  }
  // The bars as they are now: the chart changes its own in place while the price moves, and every cell of a sweep, and
  // the held-back part under it, must stand on the same ones.
  function barsNow() {
    var D = bars(), o = {}, k;
    for (k in D) o[k] = D[k] && D[k].slice && typeof D[k] !== "string" ? D[k].slice(0, D.n) : D[k];
    return o;
  }
  function sweepStart(nums) {
    var w = W(), A = ecbSteps(sweep.p[0].from, sweep.p[0].to, sweep.p[0].step, 13), Bv = sweep.p[1] ? ecbSteps(sweep.p[1].from, sweep.p[1].to, sweep.p[1].step, 13) : [null];
    if (!A.length || A.length > 12 || !Bv.length || Bv.length > 12 || (sweep.p[1] && sweep.p[1].at === sweep.p[0].at)) { P.swProg.textContent = w.ecbSweepBad; ctx.announce(w.ecbSweepBad); return; }
    sweep.A = A; sweep.B = Bv; sweep.cells = []; sweep.done = 0; sweep.total = A.length * Bv.length; sweep.on = true; sweep.pickA = sweep.pickB = -1;
    var id = ++sweep.id, D = barsNow(), use = sweep.p[1] ? [nums[sweep.p[0].at], nums[sweep.p[1].at]] : [nums[sweep.p[0].at]], src = S.src, parts = sweep.hold ? ecbParts(D, S.set, 0.7) : null, set = parts && parts.ok ? parts.a : S.set, me = sweep;
    me.parts = parts && parts.ok ? parts : null;
    me.D = D; me.span = null;
    P.swRun.textContent = w.ecbSweepStop;
    clear(P.swOut);
    // A few tests at a time, so the page never waits long for the sweep: the pointer and the Stop button stay alive.
    function slice() {
      if (dead || sweep !== me || !me.on || me.id !== id) return;
      var t0 = Date.now();
      do {
        var k = me.done, ia = k % A.length, ib = Math.floor(k / A.length), r = ecbRun(ecbSubst(src, use, sweep.p[1] ? [A[ia], Bv[ib]] : [A[ia]]), D, set);
        if (r.ok && !me.span) me.span = r.st;
        me.cells.push(r.ok ? { ret: r.st.ret, pf: r.st.pf, dd: r.st.dd, sharpeY: r.st.sharpeY, n: r.st.n } : null);
        me.done++;
      } while (me.done < me.total && Date.now() - t0 < 24);
      if (P.swProg) P.swProg.textContent = H.fill(w.ecbSweepProg, { done: fNum(me.done, 0), total: fNum(me.total, 0) });
      if (me.done < me.total) { ctx.later(slice, 0); return; }
      me.on = false;
      if (tab === "rob" && P.swRun) { P.swRun.textContent = w.ecbSweepRun; heat(); } else if (P.done) P.done.rob = 0;
      var best = sweepBest();
      ctx.announce(H.fill(w.ecbSweepDone, { total: fNum(me.total, 0), metric: metricName(), best: best === null ? "\u2013" : metricText(best) }));
    }
    ctx.later(slice, 0);
  }
  function sweepStop(tell) {
    if (!sweep || !sweep.on) return;
    sweep.on = false; sweep.id++; sweep.cells = null;
    if (P.swRun) P.swRun.textContent = W().ecbSweepRun;
    if (P.swProg) P.swProg.textContent = tell ? W().ecbSweepStopped : "";
    if (tell) ctx.announce(W().ecbSweepStopped);
  }
  function metricName() { for (var k = 0; k < ECB_METRICS.length; k++) if (ECB_METRICS[k][0] === sweep.metric) return W()[ECB_METRICS[k][1]]; return ""; }
  function metricText(v) { var m = sweep.metric; return v === null || v === undefined ? "\u2013" : m === "ret" ? fPct(v, true) : m === "dd" ? fPct(v, false) : m === "n" ? fNum(v, 0) : fNum(v, 2); }
  function sweepBest() {
    var best = null, m = sweep.metric;
    for (var k = 0; sweep.cells && k < sweep.cells.length; k++) { var c = sweep.cells[k]; if (c && c[m] !== null && (best === null || c[m] > best)) best = c[m]; }
    return best;
  }
  // The sweep's result as a small table of coloured cells (a heat map): each cell a button that names its figures.
  function heat() {
    var w = W(), out = P.swOut, A = sweep.A, Bv = sweep.B, m = sweep.metric, pal = ctx.pal(), k, j, big = 0, two = !!sweep.p[1];
    clear(out);
    if (!sweep.cells || sweep.cells.length < sweep.total) return;
    var mid = m === "pf" ? 1 : 0;
    for (k = 0; k < sweep.cells.length; k++) { var c0 = sweep.cells[k]; if (c0 && c0[m] !== null) big = Math.max(big, Math.abs(c0[m] - mid)); }
    var sc = mk("div", "ecb-scroll", out), tb = mk("table", "ecb-hm", sc), hr = mk("tr", "", mk("thead", "", tb)), body = mk("tbody", "", tb);
    txt("td", "", hr, "");
    for (k = 0; k < A.length; k++) attr(txt("th", "", hr, ecbNumText(A[k])), "scope", "col");
    for (j = 0; j < Bv.length; j++) {
      var tr = mk("tr", "", body);
      if (two) attr(txt("th", "", tr, ecbNumText(Bv[j])), "scope", "row"); else txt("td", "", tr, "");
      for (k = 0; k < A.length; k++) (function (ia, ib) {
        var c = sweep.cells[ib * A.length + ia], td = mk("td", "", tr), v = c ? c[m] : null;
        var b = button("ecb-cell" + (ia === sweep.pickA && ib === sweep.pickB ? " ecb-on" : ""), td, metricText(v), function () { sweep.pickA = ia; sweep.pickB = ib; heat(); });
        attr(b, "aria-pressed", ia === sweep.pickA && ib === sweep.pickB ? "true" : "false");
        if (c) {
          attr(b, "aria-label", H.fill(w.ecbSweepCell, { a: ecbNumText(A[ia]), b: two ? ecbNumText(Bv[ib]) : "", ret: fPct(c.ret, true), dd: fPct(c.dd, false), trades: fNum(c.n, 0), pf: c.pf === null ? "\u2013" : fNum(c.pf, 2) }).replace(", :", ":"));
          b.title = b.getAttribute("aria-label");
          if (v !== null && big > 0) {
            var f = (v - mid) / big, good = m === "n" ? null : f >= 0;
            td.style.backgroundColor = H.rgba(good === null ? pal.accentC : good ? pal.riseC : pal.fallC, 0.06 + 0.42 * Math.abs(f));
          }
        } else b.disabled = true;
      })(k, j);
    }
    if (sweep.parts) {
      // The settings chosen (or the best) on the bars they were not chosen by.
      var pa = sweep.pickA, pb = sweep.pickB, own2 = pa >= 0;
      if (!own2) { for (k = 0; k < sweep.cells.length; k++) { var c2 = sweep.cells[k], top2 = pa < 0 ? null : sweep.cells[pb * A.length + pa]; if (c2 && c2[m] !== null && (!top2 || c2[m] > top2[m])) { pa = k % A.length; pb = Math.floor(k / A.length); } } }
      if (pa >= 0) {
        var nn = ecFormulaNumbers(S.src), at2 = two ? [nn[sweep.p[0].at], nn[sweep.p[1].at]] : [nn[sweep.p[0].at]], vals = two ? [A[pa], Bv[pb]] : [A[pa]], c3 = sweep.cells[pb * A.length + pa];
        var rb = c3 ? ecbRun(ecbSubst(S.src, at2, vals), sweep.D, sweep.parts.b) : null;
        if (rb && rb.ok) attr(txt("p", "ecb-msg", out, H.fill(own2 ? w.ecbHeldPick : w.ecbHeldBest, { set: vals.map(ecbNumText).join(", "), a: fPct(c3.ret, true), b: fPct(rb.st.ret, true), bh: fPct(rb.st.bh, true) })), "role", "status");
      }
    }
    if (sweep.span) txt("p", "ecb-note", out, H.fill(w.ecbHeadSpan, { from: fDate(sweep.span.from), to: fDate(sweep.span.to), bars: fNum(sweep.span.bars, 0) }));
    txt("p", "ecb-msg ecb-warn", out, w.ecbSweepOver);
    var foot = mk("div", "ecb-bar", out);
    if (sweep.pickA < 0) txt("span", "ecb-hint", foot, w.ecbSweepPick);
    else button("ecb-btn ecb-primary", foot, w.ecbSweepUse, function () {
      var nums = ecFormulaNumbers(S.src), use = two ? [nums[sweep.p[0].at], nums[sweep.p[1].at]] : [nums[sweep.p[0].at]];
      setSrc(ecbSubst(S.src, use, two ? [A[sweep.pickA], Bv[sweep.pickB]] : [A[sweep.pickA]]));
      runSoon(true);
    });
  }

  // ---- Strategy ----
  function setSrc(src, name) {
    S.src = src;
    if (name !== undefined) S.name = name;
    if (P.code) { P.code.value = src; P.name.value = S.name; insBoxes(); }
    keep();
  }
  function paneStr(pn) {
    var w = W(), k;
    var top = mk("div", "ecb-str-top", pn);
    var l1 = mk("label", "ecb-f", top);
    txt("span", "ecb-l", l1, w.ecbStart);
    var pickEl = own(mk("select", "", l1)), EX = ecbExamples(w), mine = [];
    function fillPick() {
      clear(pickEl);
      opt(pickEl, "", "\u2014");
      var g1 = doc.createElement("optgroup");
      attr(g1, "label", w.ecbExGroup);
      pickEl.appendChild(g1);
      for (k = 0; k < EX.length; k++) opt(g1, "ex:" + k, EX[k].name);
      // Only the saved formulas that trade: an indicator has nothing to test.
      mine = [];
      var all = lib();
      for (k = 0; k < all.length; k++) { var C = ecFormulaCompile(all[k].src); if (C.ok && C.prog.entry) mine.push(all[k]); }
      if (mine.length) {
        var g2 = doc.createElement("optgroup");
        attr(g2, "label", w.fxMine);
        pickEl.appendChild(g2);
        for (k = 0; k < mine.length; k++) opt(g2, "lib:" + k, mine[k].name || w.ecbNameDef);
      }
      pickEl.value = "";
    }
    fillPick();
    on(pickEl, "change", function () {
      var v = String(pickEl.value || ""), it = v.indexOf("ex:") === 0 ? EX[+v.slice(3)] : v.indexOf("lib:") === 0 ? mine[+v.slice(4)] : null;
      if (!it) return;
      setSrc(it.src, it.name);
      runSoon(true);
    });
    var l2 = mk("label", "ecb-f", top);
    txt("span", "ecb-l", l2, w.ecbName);
    P.name = own(mk("input", "", l2));
    P.name.type = "text";
    P.name.maxLength = 40;
    P.name.value = S.name;
    attr(P.name, "autocomplete", "off");
    on(P.name, "change", function () { S.name = String(P.name.value || "").slice(0, 40); keep(); lines(); });
    // R6-words: "Describe it in plain words", from the door in the engine's script when the page has it.
    ctx.ask("labTop", { box: pn, set: function (src, name, side) { if (side && side !== "long" && S.set.side !== side) S.set = ecbSettings({ cap: S.set.cap, fee: S.set.fee, slip: S.set.slip, side: side, sizeKind: S.set.sizeKind, sizeVal: S.set.sizeVal, from: S.set.from, to: S.set.to }); setSrc(src, name); runSoon(true); } });
    // The form that writes a formula for people who do not code.
    var fb = button("ecb-link", pn, w.ecbForm, function () { formOpen = !formOpen; fbox.hidden = !formOpen; attr(fb, "aria-expanded", formOpen ? "true" : "false"); ctx.relayout(); });
    var fbox = mk("div", "ecb-form", pn);
    fbox.id = uid + "-form";
    fbox.hidden = !formOpen;
    attr(fb, "aria-expanded", formOpen ? "true" : "false");
    attr(fb, "aria-controls", fbox.id);
    function side(parent, s, name) {
      var se = own(mk("select", "", parent)), n = own(mk("input", "ecb-n1", parent));
      attr(se, "aria-label", name);
      for (var j = 0; j < ECB_VALS.length; j++) opt(se, ECB_VALS[j][0], w[ECB_VAL_WORD[ECB_VALS[j][0]]]);
      se.value = s.v;
      n.type = "number";
      attr(n, "inputmode", "decimal");
      attr(n, "step", "any");
      function show() {
        var V = ecbVal(s.v), isNum = s.v === "num";
        n.hidden = !isNum && !V[2];
        attr(n, "aria-label", isNum ? w.ecbFormVal : w.ecbFormLen);
        n.value = isNum ? String(ecbNumIn(s.x, -1e12, 1e12, 0)) : String(s.n || V[2] || "");
      }
      on(se, "change", function () { s.v = se.value; s.n = ecbVal(s.v)[2]; show(); });
      on(n, "change", function () { var v = parseFloat(n.value); if (!ecbOk(v)) return; if (s.v === "num") s.x = v; else s.n = v; });
      show();
    }
    function rule(label, r, optional) {
      var row = mk("div", "ecb-rule", fbox), lab = txt("span", "ecb-rl", row, label), box = mk("span", "ecb-rb", row), offC = null;
      lab.id = uid + "-r" + (optional ? "s" : "b");
      attr(row, "role", "group");
      attr(row, "aria-labelledby", lab.id);
      side(box, r.a, label);
      var op = own(mk("select", "", box));
      attr(op, "aria-label", label);
      for (var j = 0; j < ECB_OPS.length; j++) opt(op, ECB_OPS[j][0], w[ECB_OPS[j][1]]);
      op.value = r.op;
      on(op, "change", function () { r.op = op.value; });
      side(box, r.b, label);
      if (optional) {
        var cl = mk("label", "ecb-chk", row);
        offC = mk("input", "", cl);
        offC.type = "checkbox";
        offC.checked = !!form.noSell;
        txt("span", "", cl, w.ecbFormNoSell);
        on(offC, "change", function () { form.noSell = !!offC.checked; });
      }
    }
    rule(w.ecbFormBuy, form.buy, false);
    rule(w.ecbFormSell, form.sell, true);
    var lv = mk("div", "ecb-rule", fbox);
    function pctBox(key, label) {
      var l = mk("label", "ecb-f ecb-f-s", lv);
      txt("span", "ecb-l", l, label);
      var inp = own(mk("input", "", l));
      inp.type = "number";
      attr(inp, "min", "0"); attr(inp, "step", "any"); attr(inp, "inputmode", "decimal");
      inp.value = form[key];
      on(inp, "change", function () { form[key] = inp.value; });
    }
    pctBox("stop", w.ecbFormStop); pctBox("target", w.ecbFormTarget); pctBox("trail", w.ecbFormTrail);
    button("ecb-btn ecb-primary", fbox, w.ecbFormWrite, function () {
      setSrc(ecbFormText({ buy: form.buy, sell: form.noSell ? null : form.sell, stop: form.stop, target: form.target, trail: form.trail }, w));
      runSoon(true);
    });
    // The formula itself.
    var l3 = mk("label", "ecb-f ecb-code", pn);
    txt("span", "ecb-l", l3, w.ecbCode);
    P.code = own(mk("textarea", "", l3));
    P.code.rows = 9;
    P.code.value = S.src;
    attr(P.code, "spellcheck", "false"); attr(P.code, "autocapitalize", "off"); attr(P.code, "autocomplete", "off"); attr(P.code, "autocorrect", "off"); attr(P.code, "wrap", "off");
    attr(P.code, "aria-describedby", uid + "-msg");
    P.ins = mk("div", "ecb-sec", pn);
    insBoxes();
    P.msg = mk("div", "ecb-msg", pn);
    P.msg.id = uid + "-msg";
    attr(P.msg, "role", "status");
    function typed(now) {
      ctx.unlater(typeT);
      typeT = ctx.later(function () {
        S.src = String(P.code.value || "");
        keep(); insBoxes();
        var C = ecFormulaCompile(S.src);
        // A text that reads well is tested at once; one that does not says what is wrong and waits.
        if (C.ok && C.prog.entry) run(false); else { R = C.ok ? ecbErr("ecbErrNoEntry") : C; lines(); render(); ctx.want(true); }
      }, now ? 0 : 600);
    }
    on(P.code, "input", function () { typed(false); });
    on(P.code, "change", function () { typed(true); });
    var acts = mk("div", "ecb-bar", pn);
    button("ecb-btn ecb-primary", acts, w.ecbRun, function () { S.src = String(P.code.value || ""); keep(); ctx.unlater(typeT); run(true); });
    if (ecbTwo(S.src, ecFormulaNumbers(S.src)).length === 2) attr(button("ecb-btn", acts, w.ecbTry, tryAll), "title", w.ecbTryNote);
    button("ecb-btn", acts, w.ecbSaveLib, function () {
      var nm = S.name || w.ecbNameDef;
      libPut({ name: nm, src: S.src, pane: false });
      fillPick();
      ctx.announce(H.fill(w.ecbSavedLib, { name: nm })); ctx.flash(H.fill(w.ecbSavedLib, { name: nm }));
    });
    var hb = button("ecb-link", acts, w.ecbHelp, function () { helpOpen = !helpOpen; hbox.hidden = !helpOpen; attr(hb, "aria-expanded", helpOpen ? "true" : "false"); ctx.relayout(); });
    var hbox = mk("div", "ecb-defs", pn);
    hbox.id = uid + "-help";
    hbox.hidden = !helpOpen;
    attr(hb, "aria-expanded", helpOpen ? "true" : "false");
    attr(hb, "aria-controls", hbox.id);
    for (k = 1; k <= 5; k++) txt("p", "", hbox, w["ecbHelp" + k]);
    strMsg();
  }
  // A box for each input() of the formula: its number changed without touching the text.
  function insBoxes() {
    if (!P.ins) return;
    var a = ecFormulaInputs(S.src), k, had = doc.activeElement && doc.activeElement.id, row;
    clear(P.ins);
    P.ins.hidden = !a.length;
    if (!a.length) return;
    txt("h4", "", P.ins, W().ecbInputs);
    row = mk("div", "ecb-sw-row", P.ins);
    for (k = 0; k < a.length; k++) (function (q, at) {
      var l = mk("label", "ecb-f ecb-f-s", row), inp;
      txt("span", "ecb-l", l, q.name);
      inp = own(mk("input", "", l));
      inp.id = uid + "-in" + at; inp.type = "number"; inp.value = String(q.v);
      attr(inp, "step", String(q.step));
      if (q.min !== null) attr(inp, "min", String(q.min));
      if (q.max !== null) attr(inp, "max", String(q.max));
      on(inp, "change", function () { var v = parseFloat(inp.value), o2 = {}; if (!ecbOk(v)) return; o2[q.name] = v; setSrc(ecFormulaSet(S.src, o2)); runSoon(true); });
      if (had === inp.id && inp.focus) inp.focus();
    })(a[k], k);
  }
  // Under the formula: what is wrong with it (a button that puts the cursor there), or the result in a line.
  function strMsg() {
    if (!P.msg) return;
    clear(P.msg);
    if (!R) { P.msg.className = "ecb-msg"; return; }
    if (R.ok) {
      P.msg.className = "ecb-msg ecb-ok";
      P.msg.textContent = H.fill(W().ecbSaid, { trades: fNum(R.st.n, 0), ret: fPct(R.st.ret, true), bh: fPct(R.st.bh, true) });
      return;
    }
    P.msg.className = "ecb-msg ecb-bad";
    var e = R.err, text = errText(R);
    if (e && e.pos >= 0) {
      button("ecb-goto", P.msg, text, function () {
        if (P.code.focus) P.code.focus();
        if (P.code.setSelectionRange) try { P.code.setSelectionRange(e.pos, Math.max(e.pos + 1, e.end)); } catch (x) { /* not shown */ }
      });
    } else P.msg.textContent = text;
  }

  // ---- Settings ----
  function isoDay(ms) { return ms ? new Date(ms).toISOString().slice(0, 10) : ""; }
  function paneSet(pn) {
    P.setBuilt = true;
    var w = W(), grid = mk("div", "ecb-set", pn);
    function changed() { S.set = ecbSettings(S.set); keep(); runSoon(true); }
    function numBox(key, label, lo, hi) {
      var l = mk("label", "ecb-f", grid);
      txt("span", "ecb-l", l, label);
      var inp = own(mk("input", "", l));
      inp.type = "number";
      attr(inp, "min", String(lo)); attr(inp, "max", String(hi)); attr(inp, "step", "any"); attr(inp, "inputmode", "decimal");
      inp.value = String(S.set[key]);
      on(inp, "change", function () { var v = parseFloat(inp.value); S.set[key] = v; changed(); inp.value = String(S.set[key]); });
      return inp;
    }
    function choice(key, label, opts) {
      var l = mk("label", "ecb-f", grid);
      txt("span", "ecb-l", l, label);
      var se = own(mk("select", "", l));
      for (var j = 0; j < opts.length; j++) opt(se, opts[j][0], opts[j][1]);
      se.value = S.set[key];
      on(se, "change", function () { S.set[key] = se.value; if (key === "sizeKind") { S.set.sizeVal = se.value === "percent" ? 100 : se.value === "units" ? 1 : 1000; P.sizeVal.value = String(S.set.sizeVal); } changed(); });
      return se;
    }
    numBox("cap", w.ecbCap, 1, 1e12);
    numBox("fee", w.ecbFee, 0, 20);
    numBox("slip", w.ecbSlip, 0, 20);
    choice("side", w.ecbSide, [["long", w.ecbSideL], ["short", w.ecbSideS], ["both", w.ecbSideB]]);
    P.sizeKind = choice("sizeKind", w.ecbSize, [["percent", w.ecbSizeP], ["units", w.ecbSizeU], ["cash", w.ecbSizeC]]);
    P.sizeVal = numBox("sizeVal", w.ecbSizeV, 0, 1e12);
    function dateBox(key, label, end) {
      var l = mk("label", "ecb-f", grid);
      txt("span", "ecb-l", l, label);
      var inp = own(mk("input", "", l));
      inp.type = "date";
      inp.value = isoDay(S.set[key]);
      on(inp, "change", function () {
        var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(inp.value || "")), ms = m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : 0;
        S.set[key] = ms ? ms + (end ? 864e5 - 1 : 0) : 0;
        changed();
      });
    }
    dateBox("from", w.ecbFrom, false);
    dateBox("to", w.ecbTo, true);
    txt("p", "ecb-note", pn, w.ecbDatesNote);
    P.sizeNote = txt("p", "ecb-note", pn, w.ecbSizeF);
    function check(key, label) {
      var l = mk("label", "ecb-chk", pn), cb = mk("input", "", l);
      cb.type = "checkbox";
      cb.checked = !!S[key];
      txt("span", "", l, label);
      on(cb, "change", function () { S[key] = !!cb.checked; keep(); lines(); ctx.want(true); });
    }
    check("marks", w.ecbMarks);
    check("lines", w.ecbLines);
    button("ecb-btn", pn, w.ecbDefaults, function () { S.set = ecbSettings(null); S.marks = S.lines = true; keep(); P.setBuilt = false; clear(pn); P.done.set = 0; runSoon(true); drawTab(); });
  }
  // The size boxes stand aside while the formula sets the size itself.
  function setNote() {
    var C = ecFormulaCompile(S.src), own2 = false, k;
    if (C.ok) for (k = 0; k < C.prog.st.length; k++) if (C.prog.st[k].k === "lvl" && C.prog.st[k].lvl === "size") own2 = true;
    if (P.sizeNote) P.sizeNote.hidden = !own2;
    if (P.sizeKind) { P.sizeKind.disabled = own2; P.sizeVal.disabled = own2; }
  }

  // ---- on the chart ----
  // The trades in view: the first whose exit is at or after the first bar in view, on to the last whose entry is at or
  // before the last bar in view (the trades are in order and never overlap).
  function inView(fn) {
    if (!R || !R.ok) return;
    var T = R.trades, Lq = ctx.L(), a = Lq.i0, b = Lq.i1, lo = 0, hi = T.length;
    while (lo < hi) { var m = (lo + hi) >> 1; if (T[m].xi < a) lo = m + 1; else hi = m; }
    for (var k = lo; k < T.length && T[k].ei <= b; k++) fn(T[k], k);
  }
  function paint(p, c) {
    if (!isOpen || !S.marks || !p.price || !R || !R.ok || !R.trades.length) return;
    var Lq = ctx.L(), d = Lq.dpr, pal = ctx.pal(), marks = Lq.sp >= 1.2, bg = pal.bg;
    inView(function (t, k) {
      var x0 = ctx.X(t.ei) * d, x1 = ctx.X(t.xi) * d, y0 = ctx.py(t.ep) * d, y1 = ctx.py(t.xp) * d, strong = k === sel || k === hot;
      if (!(y0 === y0) || !(y1 === y1)) return;
      var col = t.profit > 0 ? pal.rise : t.profit < 0 ? pal.fall : pal.muted;
      c.strokeStyle = col;
      c.lineWidth = (strong ? 2.25 : 1.25) * d;
      if (c.setLineDash) c.setLineDash(strong ? [] : [4 * d, 3 * d]);
      c.beginPath();
      c.moveTo(x0, y0); c.lineTo(x1, y1);
      c.stroke();
      if (c.setLineDash) c.setLineDash([]);
      if (!marks && !strong) return;
      // The entry: a triangle pointing the trade's way, its tip on the entry price. The exit: a ring on the exit price.
      var s = (strong ? 6 : 5) * d, up = t.side > 0;
      c.beginPath();
      c.moveTo(x0, y0);
      c.lineTo(x0 + s * 0.8, y0 + (up ? s * 1.5 : -s * 1.5));
      c.lineTo(x0 - s * 0.8, y0 + (up ? s * 1.5 : -s * 1.5));
      c.closePath();
      c.fillStyle = up ? pal.rise : pal.fall;
      c.fill();
      c.lineWidth = d;
      c.strokeStyle = bg;
      c.stroke();
      c.beginPath();
      c.arc(x1, y1, (strong ? 4 : 3.25) * d, 0, Math.PI * 2);
      c.fillStyle = bg;
      c.fill();
      c.lineWidth = 1.75 * d;
      c.strokeStyle = col;
      c.stroke();
    });
  }
  // The label of the trade under the pointer, or of the one chosen in the list, over everything.
  function over(c, pic) {
    if (pic || !isOpen || !S.marks || !R || !R.ok) return;
    var k = hot >= 0 ? hot : sel, t = k >= 0 ? R.trades[k] : null;
    if (!t) return;
    var Lq = ctx.L(), d = Lq.dpr, pal = ctx.pal(), w = W();
    if (t.xi < Lq.i0 || t.ei > Lq.i1) return;
    var s = H.fill(w.ecbTip, { side: t.side > 0 ? w.ecbLong : w.ecbShort, no: fNum(k + 1, 0), inP: ctx.priceText(t.ep), outP: ctx.priceText(t.xp), ret: fPct(t.ret, true, 2), bars: fNum(t.bars, 0), why: ecbWhy(w, t.why) });
    var tw = ctx.textW(s, 11, 600) + 14, x = (ctx.X(t.ei) + ctx.X(t.xi)) / 2 - tw / 2, yTop = Math.min(ctx.py(t.ep), ctx.py(t.xp)), y = yTop - 30;
    if (!(yTop === yTop)) return;
    x = H.clamp(x, 4, Math.max(4, Lq.plotW - tw - 4));
    if (y < 4) y = Math.max(ctx.py(t.ep), ctx.py(t.xp)) + 12;
    c.fillStyle = pal.bg;
    c.fillRect(Math.round(x * d), Math.round(y * d), Math.round(tw * d), Math.round(20 * d));
    c.lineWidth = Math.max(1, Math.floor(d));
    c.strokeStyle = t.profit > 0 ? pal.rise : t.profit < 0 ? pal.fall : pal.muted;
    if (c.strokeRect) c.strokeRect(Math.round(x * d) + 0.5, Math.round(y * d) + 0.5, Math.round(tw * d), Math.round(20 * d));
    c.font = ctx.font(11, 600);
    c.textAlign = "left";
    c.textBaseline = "middle";
    c.fillStyle = pal.ink;
    c.fillText(s, (x + 7) * d, (y + 10.5) * d);
  }
  // The trade whose line or marks the pointer is on (within 7 px), or -1.
  function hit(pt) {
    var best = -1, bd = 7;
    inView(function (t, k) {
      var x0 = ctx.X(t.ei), x1 = ctx.X(t.xi), y0 = ctx.py(t.ep), y1 = ctx.py(t.xp), dx = x1 - x0, dy = y1 - y0, len = dx * dx + dy * dy;
      var u = len > 0 ? H.clamp(((pt.x - x0) * dx + (pt.y - y0) * dy) / len, 0, 1) : 0, ex = x0 + u * dx - pt.x, ey = y0 + u * dy - pt.y, dist = Math.sqrt(ex * ex + ey * ey);
      if (dist < bd) { bd = dist; best = k; }
    });
    return best;
  }
  function hover(pt, z) {
    if (!isOpen || !S.marks || !R || !R.ok || !R.trades.length) return "";
    var k = z && z.k === "plot" && z.p && z.p.price ? hit(pt) : -1;
    if (k !== hot) { hot = k; ctx.want(true); }
    return "";
  }
  // A press on a trade's mark chooses it, as its row in the list does (the press still scrolls the chart as usual).
  function down(pt, z) {
    if (!isOpen || !S.marks || !R || !R.ok || !z || z.k !== "plot" || !z.p || !z.p.price) return false;
    var k = hit(pt);
    if (k >= 0 && k !== sel) pick(k, false);
    return false;
  }

  // ---- open and close ----
  function open() {
    if (dead) return;
    ensure();
    if (!built) { isOpen = true; build(); }
    isOpen = true;
    P.root.hidden = false;
    if (folded) setFolded(false);
    ctx.refreshToolbar();
    ctx.relayout();
    if (!R) run(true); else { lines(); render(); ctx.want(true); }
    if (P.tabs[tab].focus) P.tabs[tab].focus();
  }
  function close(focus) {
    if (!isOpen) return;
    isOpen = false;
    ctx.unlater(runT); ctx.unlater(dataT); ctx.unlater(typeT);
    runT = dataT = 0; dataNew = false;
    if (sweep && sweep.on) sweepStop(false);
    if (built) P.root.hidden = true;
    lines();
    ctx.refreshToolbar();
    ctx.relayout();
    ctx.want(true);
    if (focus) { var mb = ctx.TB().more; if (tbBtn && !tbBtn.hidden && tbBtn.focus) tbBtn.focus(); else if (tbBtn && mb && !mb.hidden && mb.focus) mb.focus(); else ctx.focusStage(); } // R8-faults: the menu it is in on a narrow chart
  }
  function toggle() { if (isOpen) close(true); else open(); }

  handle.lab = {
    open: function () { open(); return handle; },
    close: function () { close(false); return handle; },
    isOpen: function () { return isOpen; },
    run: function () { return run(false); },
    result: function () { return R; },
    get: function () { ensure(); return { src: S.src, name: S.name, settings: ecbSettings(S.set), marks: S.marks, lines: S.lines }; },
    // The strategy and its settings from the page: { src?, name?, settings?, marks?, lines? }. Tested again when open.
    set: function (x) {
      x = x || {};
      ensure();
      if (typeof x.src === "string" && x.src.length <= ecFormulaLimits().len) setSrc(x.src, typeof x.name === "string" ? x.name.slice(0, 40) : undefined);
      if (x.settings) { var m = ecbSettings(S.set), q; for (q in x.settings) m[q] = x.settings[q]; S.set = ecbSettings(m); }
      if (x.marks !== undefined) S.marks = !!x.marks;
      if (x.lines !== undefined) S.lines = !!x.lines;
      keep();
      if (built) { P.setBuilt = false; P.done = {}; if (P.panes.set) clear(P.panes.set); }
      if (isOpen) run(false);
      return handle;
    }
  };

  // The library's chart.strategy(): the same test, with functions that hand back this object or what they made.
  var pub = {
    set: function (x) { handle.lab.set(x); return pub; },
    get: handle.lab.get,
    run: function () { handle.lab.run(); return R; },
    result: handle.lab.result,
    open: function () { open(); return pub; },
    close: function () { close(false); return pub; },
    isOpen: handle.lab.isOpen
  };
  handle.lab.api = function (x) { return x ? pub.set(x) : pub; };

  return {
    // options.lab false: the test stays the page's own to open (handle.lab), with no button, menu entry or command.
    toolbar: function (group, list) {
      var w = W();
      tbBtn = null;
      if (ctx.o().lab === false) return;
      tbBtn = ctx.btn(group, "ec-lab-btn", w.lab, w.labTip, toggle);
      attr(tbBtn, "aria-pressed", isOpen ? "true" : "false");
      if (built) attr(tbBtn, "aria-controls", uid);
      list.push(tbBtn);
    },
    refresh: function () { if (tbBtn) attr(tbBtn, "aria-pressed", isOpen ? "true" : "false"); },
    more: function (box, sub, act) { if (ctx.o().lab !== false && (!tbBtn || tbBtn.hidden)) act(W().lab, isOpen, toggle); },
    commands: function (add) { if (ctx.o().lab !== false) add("lab:open", W().lab, isOpen ? W().ecbClose : W().labTip, toggle, { on: isOpen, kw: "backtest|strategy" }); },
    // New bars: the test is worked out again, soon after a new bar and more slowly while the last bar only ticks. A run
    // that waits is only ever brought forward, so steady ticks cannot put it off, and the wait is at least eight times what
    // the last run took, so that a long history on a fast market leaves the page free; "set" (another history) clears what the
    // reader made. A run the reader asked for that is about to begin (runT) reads the new bars too.
    data: function (how) {
      if (!isOpen) { R = null; return; }
      if (how === "set") dataNew = true;
      if (dataT && (dataSoon || how === "tick")) return;
      ctx.unlater(dataT);
      dataSoon = how !== "tick";
      dataT = ctx.later(function () { var live = !dataNew; dataT = 0; dataNew = false; if (!dead && isOpen && !runT) run(false, live); }, Math.max(dataSoon ? 150 : 2000, dataNew ? 0 : 8 * took));
    },
    // New words or another locale: the panel is written again.
    options: function (part) {
      if (!built || !part || !("labels" in part || "locale" in part || "timeZone" in part)) return;
      var was = isOpen;
      if (P.root.parentNode) P.root.parentNode.removeChild(P.root);
      P = {}; built = false;
      if (was) { build(); render(); }
    },
    event: function (name, i) {
      if (name === "options") { linesHeard(i); return; }
      if (name !== "crosshair" || !isOpen || tab !== "eq" || folded || !R || !R.ok) return;
      eqSet(i >= R.i0 && i <= R.i1 ? i - R.i0 : -1, false);
    },
    paint: paint, over: over, hover: hover, down: down,
    close: function () { dead = true; ctx.unlater(runT); ctx.unlater(dataT); ctx.unlater(typeT); if (sweep) sweep.on = false; if (built && P.root.parentNode) P.root.parentNode.removeChild(P.root); }
  };
}

var ecbAddon = {
  name: "lab",
  setup: function (h) { ECB_H = h; for (var k = 0; k < ECB_WORDS.length; k++) h.words.push(ECB_WORDS[k]); },
  make: ecbMake
};

export { ecbRun, ecbSettings, ecbStats, ecbSplit, ecbSteps, ecbSubst, ecbExamples, ecbFormText, ecbCopyText, ecbAddon };
