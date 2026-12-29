// Indicators as a professional uses them, for the exchanges.com price chart (src/chart-engine.js), added in round 5
// (Dec 2026): many of each kind on one chart, each with its own settings and look; a menu to add them from with a
// search box; buttons on each line of the legend; one settings dialog; named set-ups; panes that move and can be shown
// alone; and forty more indicators. Plain ES5 like the engine (var, function; no arrow functions, classes or template
// strings); the page parts are made with createElement, never with innerHTML. Every name starts ecv or ECV.
//
// How it joins the engine: this file registers ECV_PLUGIN with ecAddon() once when it is loaded. setup(h) puts the new
// indicators into the engine's own table (EC_IND, with the menu's groups and the words), so options.indicators, the
// kept layouts, undo and the workspace take them as they take "sma"; make(ctx) gives each chart its helper, whose
// hooks the engine calls: indMenu (the menu), legendItem (the buttons on a line of the legend), indName (a legend
// name with its source and choices), under and paint (what a line cannot show: volume profiles, pivot levels, marks),
// down, move, up, hover and key (picking and moving a start time on the chart), commands (the command palette), event
// and close. scripts/build.mjs puts this file after the engine in public/chart.js and in the library; the tests import
// both. Without this file the engine still draws every indicator of rounds 1 to 4 and shows its older menu.
//
// One indicator on a chart is one entry of options.indicators: { type, its settings, id?, src?, colors?, widths?,
// dashes?, hidden? } (ecIndSpec in the engine checks it). Two entries with the same settings are one indicator unless
// each has an id; the menu gives the second EMA 21 the id "ema:21#2". The order of the entries with a pane of their own
// is the order of the panes.
//
// The table below says, for every indicator, how many bars back its last value depends on (back: a number, a function
// of the checked settings, or "all" for a running sum or average that never forgets): what a live feed needs to work
// out the newest bar alone. ecvBack(spec) answers for one indicator; ECV_BACK holds the same for the engine's own.
//
// What the reader keeps in this browser, through the storage the page hands the chart (options.storage; the embeds pass
// none and keep nothing): "exc.ch.sets", the named set-ups ("My set-ups": each a name and a list of indicators), and
// "exc.ch.inddef", the settings saved as "my default" for a kind of indicator.

import { ecAddon, ecIndSpec, ecIndEntry, ecLayoutInd, ecRgb, ecFill, ecDrawText, ecFmtNum } from "./chart-engine.js";
import { hsAO, hsHi, hsLo, hsMACD, hsMaxN, hsMid, hsMinN, hsNulls, hsOk, hsOp, hsSMA, hsStochRaw, hsSumN, hsValueArea, hsWhole, hsZip, hsRSI, hsMom, hsROC, hsROCP, hsRMA, hsStdev, hsSource, hsMA, hsDEMA, hsTEMA, hsKAMA, hsALMA, hsMcGinley, hsPctB, hsBBW, hsHistVol, hsAroon, hsVortex, hsChop, hsDPO, hsPPO, hsTSI, hsUO, hsConnorsRSI, hsFisher, hsCoppock, hsKST, hsElderRay, hsForce, hsEOM, hsADL, hsChaikinOsc, hsKlinger, hsPVT, hsRelVol, hsVWAP, hsVolProfile, hsTrueRange, hsEMA, hsPivots, hsHiLoSpan, hsFractals, hsZigZag, hsChandelier, hsCandles, HS_PATTERNS } from "./series-view.js";

// ======================================================================================================================
// 1. The indicators
// ======================================================================================================================

var ECV_H = null; // the engine's tables and helpers, from setup()
var ECV_DAY = 864e5;
// The candlestick patterns' settings (each on or off), in the order of HS_PATTERNS, whose bits they are.
var ECV_PAT = ["cpDoji", "cpHammer", "cpStar", "cpEngulf", "cpHarami", "cpPierce", "cpMstar", "cpSoldiers", "cpInside", "cpOutside"];

// A period's number for every bar, from the bars' calendar fields in the chart's time zone (P, the engine's ecParts):
// days count from 1 January 1970, weeks start on Monday, quarters are the calendar's.
function ecvPeriods(P, n, per) {
  var out = new Array(n), i;
  for (i = 0; i < n; i++) out[i] = per === "day" ? P.day[i] : per === "week" ? Math.floor((P.day[i] + 3) / 7) : per === "quarter" ? P.y[i] * 4 + Math.floor(P.mo[i] / 3) : per === "year" ? P.y[i] : P.y[i] * 12 + P.mo[i];
  return out;
}
// The period a VWAP starts again on when it is left to the chart ("auto"): each day for bars shorter than a day, each
// month for daily bars, each year for longer ones.
function ecvAutoAnchor(D) { return D.step < ECV_DAY * 0.9 ? "day" : D.step < ECV_DAY * 4 ? "month" : "year"; }
// The first bar at or after a time (the first bar when the time is missing; none, n, when it is past the last).
function ecvBarAt(D, t) {
  if (!(t === t)) return 0;
  var lo = 0, hi = D.n;
  while (lo < hi) { var m = (lo + hi) >> 1; if (D.t[m] < t) lo = m + 1; else hi = m; }
  return lo;
}
// VWAP's lines: the average and as many pairs of bands as asked for. Each is one line for the legend, the axis and the
// settings (not drawn itself when pid is given) and, where the average starts again each period (pid: the periods'
// numbers), two drawn pieces that take turns period by period, so that no line joins the end of one period to the
// start of the next.
function ecvVwapLines(x, bands, line, pid) {
  var n = x.vwap.length, k, i;
  function put(a, name, more) {
    var at = -1, own = { hide: !!pid, ax: pid ? "own" : undefined }, q;
    for (q in more) own[q] = more[q];
    // Its place among the lines is where the next line goes.
    var ln = line(a, name, own);
    if (!pid) return;
    at = ln.at;
    var odd = new Array(n), even = new Array(n);
    for (i = 0; i < n; i++) { var o2 = pid[i] % 2 !== 0; odd[i] = o2 ? a[i] : null; even[i] = o2 ? null : a[i]; }
    var piece = { nolg: true, as: at, ci: more.ci == null ? 0 : more.ci, w: more.w, alpha: more.alpha, noscale: more.noscale };
    line(odd, name + "a", piece); line(even, name + "b", piece);
  }
  put(x.vwap, "vwap", { lab: "svLnVwap", ci: 0 });
  for (k = 1; k <= bands; k++) {
    var up = new Array(n), lo = new Array(n);
    for (i = 0; i < n; i++) { up[i] = x.vwap[i] === null ? null : x.vwap[i] + k * x.sd[i]; lo[i] = x.vwap[i] === null ? null : x.vwap[i] - k * x.sd[i]; }
    put(up, "up" + k, { lab: "svLnUpN", labN: k, w: 1, nolg: true, noscale: true, ci: 0, alpha: 0.75 - 0.15 * k });
    put(lo, "lo" + k, { lab: "svLnLoN", labN: k, w: 1, nolg: true, noscale: true, ci: 0, alpha: 0.75 - 0.15 * k });
  }
}
// A list of yes and no as prices where yes (the bar's high or low), for the marks drawn at them.
function ecvAt(flags, price) { var n = flags.length, out = new Array(n); for (var i = 0; i < n; i++) out[i] = flags[i] ? price[i] : null; return out; }

var ECV_LET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"; // the market profile's letters

// Each new indicator. p: its number settings and their defaults; par: their ranges ([least, most, step]; a whole number
// from 1 to 1000 when not given); e and ed: settings that are one of a list, and the default of each; f: yes-or-no
// settings; tm: settings that are a time; src: the prices it works on by default (it then takes a source); own: a pane
// of its own; fmt: how its values are written (as in the engine); vol: needs volume; hl: uses highs and lows (a market
// with closes only is told that its closes stand in); ohlc: needs opens, highs and lows (not offered without them);
// cmp: reads the markets compared (env.cmp());
// g: the menu's group; lg: the number settings named in the legend (all when not given); lgE: the choices named
// there (none when not given); back: see the head of
// this file; calc(spec, S, D, env, line, R, c): works it out (S: the bars as the hs* functions take them, c: the
// source's prices, line(list, name, more): adds a line).
var ECV_IND = {
  smma: { p: { n: 7 }, src: "close", fmt: "price", g: "gMa", back: "all", calc: function (s, S, D, env, line, R, c) { line(hsRMA(c, s.n)); } },
  dema: { p: { n: 9 }, src: "close", fmt: "price", g: "gMa", back: "all", calc: function (s, S, D, env, line, R, c) { line(hsDEMA(c, s.n)); } },
  tema: { p: { n: 9 }, src: "close", fmt: "price", g: "gMa", back: "all", calc: function (s, S, D, env, line, R, c) { line(hsTEMA(c, s.n)); } },
  kama: { p: { n: 10, fast: 2, slow: 30 }, src: "close", fmt: "price", g: "gMa", back: "all",
    fix: function (o, d) { if (o.fast >= o.slow) { o.fast = d.fast; o.slow = d.slow; } },
    calc: function (s, S, D, env, line, R, c) { line(hsKAMA(c, s.n, s.fast, s.slow)); } },
  alma: { p: { n: 9, almaOff: 0.85, almaSig: 6 }, par: { almaOff: [0, 1, 0.05], almaSig: [0.5, 20, 0.5] }, src: "close", fmt: "price", g: "gMa", back: function (s) { return s.n - 1; },
    calc: function (s, S, D, env, line, R, c) { line(hsALMA(c, s.n, s.almaOff, s.almaSig)); } },
  mcginley: { p: { n: 14, mcK: 0.6 }, par: { mcK: [0.1, 2, 0.1] }, src: "close", fmt: "price", g: "gMa", back: "all",
    calc: function (s, S, D, env, line, R, c) { line(hsMcGinley(c, s.n, s.mcK)); } },
  ribbon: { p: { ribFirst: 10, ribStep: 10, ribCount: 6 }, par: { ribFirst: [1, 500, 1], ribStep: [1, 100, 1], ribCount: [2, 12, 1] }, e: { ma: ["ema", "sma", "wma", "smma"] }, src: "close", fmt: "price", g: "gMa",
    back: function (s) { return s.ma === "sma" || s.ma === "wma" ? s.ribFirst + s.ribStep * (s.ribCount - 1) - 1 : "all"; },
    calc: function (s, S, D, env, line, R, c) {
      for (var k = 0; k < s.ribCount; k++) { var len = s.ribFirst + k * s.ribStep; line(hsMA(s.ma, c, Math.min(1000, len)), "ma" + (k + 1), { lab: "svLnAvg", labN: len, ci: 0, alpha: 1 - 0.6 * k / Math.max(1, s.ribCount - 1), w: 1.25, nolg: k > 0 && k < s.ribCount - 1 }); }
    } },
  pctb: { p: { n: 20, k: 2 }, src: "close", own: true, g: "gBand", back: function (s) { return s.n - 1; },
    calc: function (s, S, D, env, line, R, c) { line(hsPctB(c, s.n, s.k)); R.levels = [0, 1]; } },
  bbw: { p: { n: 20, k: 2 }, src: "close", own: true, g: "gBand", back: function (s) { return s.n - 1; },
    calc: function (s, S, D, env, line, R, c) { line(hsBBW(c, s.n, s.k)); } },
  stdev: { p: { n: 20 }, par: { n: [2, 1000, 1] }, src: "close", own: true, g: "gBand", back: function (s) { return s.n - 1; },
    calc: function (s, S, D, env, line, R, c) { line(hsStdev(c, s.n)); } },
  hv: { p: { n: 10, hvPer: 252 }, par: { n: [2, 1000, 1], hvPer: [1, 100000, 1] }, src: "close", own: true, fmt: "2", g: "gBand", lg: ["n"], back: function (s) { return s.n; },
    calc: function (s, S, D, env, line, R, c) { line(hsHistVol(c, s.n, s.hvPer)); } },
  chandelier: { p: { n: 22, mult: 3 }, fmt: "price", hl: true, g: "gBand", back: "all",
    calc: function (s, S, D, env, line) { var x = hsChandelier(S, s.n, s.mult); line(x.long, "long", { lab: "svLnLong", role: "rise", noscale: true }); line(x.short, "short", { lab: "svLnShort", role: "fall", noscale: true }); } },
  aroon: { p: { n: 14 }, own: true, fmt: "2", hl: true, g: "gTrend", back: function (s) { return s.n; },
    calc: function (s, S, D, env, line, R) { var x = hsAroon(S, s.n); line(x.up, "up", { lab: "svLnAroonUp", role: "rise" }); line(x.down, "down", { lab: "svLnAroonDn", role: "fall" }); R.fixed = [0, 100]; R.levels = [30, 70]; } },
  aroonosc: { p: { n: 14 }, own: true, fmt: "2", hl: true, g: "gTrend", back: function (s) { return s.n; },
    calc: function (s, S, D, env, line, R) { line(hsAroon(S, s.n).osc); R.zero = true; R.fixed = [-100, 100]; R.levels = [-50, 50]; } },
  vortex: { p: { n: 14 }, par: { n: [2, 1000, 1] }, own: true, ohlc: true, g: "gTrend", back: function (s) { return s.n; },
    calc: function (s, S, D, env, line, R) { var x = hsVortex(S, s.n); line(x.plus, "plus", { lab: "svLnViP", role: "rise" }); line(x.minus, "minus", { lab: "svLnViM", role: "fall" }); R.levels = [1]; } },
  chop: { p: { n: 14 }, par: { n: [2, 1000, 1] }, own: true, fmt: "2", hl: true, g: "gTrend", back: "all",
    calc: function (s, S, D, env, line, R) { line(hsChop(S, s.n)); R.levels = [38.2, 61.8]; } },
  dpo: { p: { n: 21 }, src: "close", own: true, g: "gTrend", back: function (s) { return Math.max(s.n - 1, Math.floor(s.n / 2) + 1); },
    calc: function (s, S, D, env, line, R, c) { line(hsDPO(c, s.n)); R.zero = true; } },
  zigzag: { p: { zzDev: 5 }, par: { zzDev: [0.1, 50, 0.1] }, fmt: "price", hl: true, g: "gTrend", back: "all",
    calc: function (s, S, D, env, line, R) { var z = hsZigZag(S, s.zzDev); line(z.line, "", { noscale: true }); R.zz = z.piv; } },
  fractals: { p: {}, fmt: "price", ohlc: true, g: "gTrend", back: 4,
    calc: function (s, S, D, env, line, R) {
      var f = hsFractals(S, 2);
      line(ecvAt(f.up, S.h), "up", { lab: "svLnFracUp", role: "rise", hide: true, nolg: true, noscale: true, ax: "mark", glyph: "chevUp", above: true });
      line(ecvAt(f.down, S.l), "down", { lab: "svLnFracDn", role: "fall", hide: true, nolg: true, noscale: true, ax: "mark", glyph: "chevDown", above: false });
      R.text = function (i, it, W) { return f.up[i] && f.down[i] ? W.svLnFracUp + ", " + W.svLnFracDn : f.up[i] ? W.svLnFracUp : f.down[i] ? W.svLnFracDn : ""; };
    } },
  pivots: { p: {}, e: { kind: ["classic", "fib", "camarilla", "woodie"], per: ["day", "week", "month", "year"] }, ed: { per: "month" }, fmt: "price", hl: true, g: "gTrend", lgE: ["kind", "per"], back: "all",
    calc: function (s, S, D, env, line, R) {
      var x = hsPivots(S, ecvPeriods(env.P, S.n, s.per), s.kind), k;
      line(x.p, "p", { lab: "svLnPivot", hide: true, noscale: true, ax: "flat", tag: "P", ci: 0 });
      for (k = 0; k < x.r.length; k++) line(x.r[k], "r" + (k + 1), { lab: "svLnRes", labN: k + 1, hide: true, noscale: true, ax: "flat", tag: "R" + (k + 1), role: "fall", nolg: k > 0, w: 1 });
      for (k = 0; k < x.s.length; k++) line(x.s[k], "s" + (k + 1), { lab: "svLnSup", labN: k + 1, hide: true, noscale: true, ax: "flat", tag: "S" + (k + 1), role: "rise", nolg: k > 0, w: 1 });
    } },
  hilo52: { p: { weeks: 52 }, par: { weeks: [1, 520, 1] }, fmt: "price", hl: true, g: "gTrend", back: "all",
    calc: function (s, S, D, env, line) { var x = hsHiLoSpan(S, D.t, s.weeks * 7 * ECV_DAY); line(x.hi, "hi", { lab: "svLnHigh", role: "rise", w: 1.25, noscale: true }); line(x.lo, "lo", { lab: "svLnLow", role: "fall", w: 1.25, noscale: true }); } },
  ppo: { p: { fast: 12, slow: 26, sig: 9 }, src: "close", own: true, g: "gMom", back: "all",
    fix: function (o, d) { if (o.fast >= o.slow) { o.fast = d.fast; o.slow = d.slow; } },
    calc: function (s, S, D, env, line, R, c) { var x = hsPPO(c, s.fast, s.slow, s.sig); line(x.ppo, "ppo"); line(x.signal, "signal", { lab: "svLnSignal" }); R.hist = ECV_H.f64(x.hist); R.zero = true; R.ncol = 2; } },
  tsi: { p: { lng: 25, sht: 13, sig: 13 }, src: "close", own: true, g: "gMom", back: "all",
    calc: function (s, S, D, env, line, R, c) { var x = hsTSI(c, s.lng, s.sht, s.sig); line(x.tsi, "tsi"); line(x.signal, "signal", { lab: "svLnSignal" }); R.zero = true; R.ncol = 2; } },
  uo: { p: { len1: 7, len2: 14, len3: 28 }, own: true, fmt: "2", hl: true, g: "gMom", back: function (s) { return Math.max(s.len1, s.len2, s.len3); },
    calc: function (s, S, D, env, line, R) { line(hsUO(S, s.len1, s.len2, s.len3)); R.levels = [30, 70]; R.fixed = [0, 100]; } },
  crsi: { p: { rn: 3, sn: 2, pn: 100 }, par: { rn: [2, 1000, 1], sn: [2, 1000, 1] }, src: "close", own: true, fmt: "2", g: "gMom", back: "all",
    calc: function (s, S, D, env, line, R, c) { line(hsConnorsRSI(c, s.rn, s.sn, s.pn)); R.levels = [30, 70]; R.fixed = [0, 100]; } },
  fisher: { p: { n: 9 }, own: true, hl: true, g: "gMom", back: "all",
    calc: function (s, S, D, env, line, R) { var x = hsFisher(S, s.n); line(x.fisher, "fisher"); line(x.trigger, "trigger", { lab: "svLnTrigger" }); R.zero = true; R.ncol = 2; } },
  coppock: { p: { wn: 10, r1: 14, r2: 11 }, src: "close", own: true, g: "gMom", back: function (s) { return s.wn - 1 + Math.max(s.r1, s.r2); },
    calc: function (s, S, D, env, line, R, c) { line(hsCoppock(c, s.wn, s.r1, s.r2)); R.zero = true; } },
  kst: { p: { r1: 10, r2: 15, r3: 20, r4: 30, s1: 10, s2: 10, s3: 10, s4: 15, sig: 9 }, src: "close", own: true, g: "gMom", lg: [],
    back: function (s) { return Math.max(s.r1 + s.s1, s.r2 + s.s2, s.r3 + s.s3, s.r4 + s.s4) + s.sig - 2; },
    calc: function (s, S, D, env, line, R, c) { var x = hsKST(c, [s.r1, s.r2, s.r3, s.r4], [s.s1, s.s2, s.s3, s.s4], s.sig); line(x.kst, "kst"); line(x.signal, "signal", { lab: "svLnSignal" }); R.zero = true; R.ncol = 2; } },
  elder: { p: { n: 13 }, own: true, hl: true, g: "gMom", back: "all",
    calc: function (s, S, D, env, line, R) { var x = hsElderRay(S, s.n); line(x.bull, "bull", { lab: "svLnBull", role: "rise" }); line(x.bear, "bear", { lab: "svLnBear", role: "fall" }); R.zero = true; } },
  force: { p: { n: 13 }, own: true, vol: true, fmt: "big", g: "gVol", back: "all",
    calc: function (s, S, D, env, line, R) { line(hsForce(S, s.n)); R.zero = true; R.big = true; } },
  eom: { p: { n: 14 }, own: true, vol: true, hl: true, g: "gVol", back: function (s) { return s.n; },
    calc: function (s, S, D, env, line, R) { line(hsEOM(S, s.n)); R.zero = true; } },
  ad: { p: {}, own: true, vol: true, hl: true, fmt: "big", g: "gVol", back: "all",
    calc: function (s, S, D, env, line, R) { line(hsADL(S)); R.big = true; } },
  chaikin: { p: { fast: 3, slow: 10 }, own: true, vol: true, hl: true, fmt: "big", g: "gVol", back: "all",
    fix: function (o, d) { if (o.fast >= o.slow) { o.fast = d.fast; o.slow = d.slow; } },
    calc: function (s, S, D, env, line, R) { line(hsChaikinOsc(S, s.fast, s.slow)); R.zero = true; R.big = true; } },
  klinger: { p: { fast: 34, slow: 55, sig: 13 }, own: true, vol: true, hl: true, fmt: "big", g: "gVol", back: "all",
    fix: function (o, d) { if (o.fast >= o.slow) { o.fast = d.fast; o.slow = d.slow; } },
    calc: function (s, S, D, env, line, R) { var x = hsKlinger(S, s.fast, s.slow, s.sig); line(x.kvo, "kvo"); line(x.signal, "signal", { lab: "svLnSignal" }); R.zero = true; R.big = true; R.ncol = 2; } },
  pvt: { p: {}, own: true, vol: true, fmt: "big", g: "gVol", back: "all",
    calc: function (s, S, D, env, line, R) { line(hsPVT(S)); R.big = true; } },
  relvol: { p: { n: 20 }, own: true, vol: true, fmt: "2", g: "gVol", back: function (s) { return s.n; },
    calc: function (s, S, D, env, line, R) { var x = hsRelVol(S, s.n); line(x, "", { hide: true, nolg: true }); R.hist = ECV_H.f64(x); R.zero = true; R.levels = [1]; } },
  vwap: { p: { bandsN: 1 }, par: { bandsN: [0, 3, 1] }, e: { anchor: ["auto", "day", "week", "month", "quarter", "year"] }, src: "hlc3", vol: true, fmt: "price", g: "gVol", lg: [], lgE: ["anchor"], back: "all",
    calc: function (s, S, D, env, line, R, c) {
      var per = s.anchor === "auto" ? ecvAutoAnchor(D) : s.anchor;
      var pid = ecvPeriods(env.P, S.n, per);
      ecvVwapLines(hsVWAP(S, s.src === "close" ? S.c : c, pid, 0), s.bandsN, line, pid);
      R.anchorPer = per;
    } },
  avwap: { p: { bandsN: 0 }, par: { bandsN: [0, 3, 1] }, tm: ["at"], src: "hlc3", vol: true, fmt: "price", g: "gVol", lg: [], back: "all",
    calc: function (s, S, D, env, line, R, c) {
      var a = Math.min(Math.max(0, D.n - 1), ecvBarAt(D, s.at));
      ecvVwapLines(hsVWAP(S, s.src === "close" ? S.c : c, null, a), s.bandsN, line, null);
      R.handles = [{ k: "at", i: a }];
    } },
  vpvr: { p: { vpRows: 24, vpWidth: 30, vpVa: 70 }, par: { vpRows: [4, 200, 1], vpWidth: [5, 80, 1], vpVa: [10, 100, 1] }, e: { mode: ["updown", "total"], side: ["right", "left"] }, f: { vpPoc: true, vpArea: true }, vol: true, fmt: "price", g: "gVol", lg: [],
    back: "view", calc: function (s, S, D, env, line, R) { R.vp = { live: true }; R.text = ecvVpText; } },
  vpfr: { p: { vpRows: 24, vpWidth: 100, vpVa: 70 }, par: { vpRows: [4, 200, 1], vpWidth: [5, 100, 1], vpVa: [10, 100, 1] }, e: { mode: ["updown", "total"], side: ["left", "right"] }, f: { vpPoc: true, vpArea: true }, tm: ["from", "to"], vol: true, fmt: "price", g: "gVol", lg: [],
    back: "all", calc: function (s, S, D, env, line, R) {
      var a = ecvBarAt(D, s.from), b = s.to === s.to ? ecvBarAt(D, s.to + 1) - 1 : D.n - 1;
      if (!(s.from === s.from)) a = Math.max(0, D.n - 100);
      if (b < a) { var sw = a; a = Math.min(D.n - 1, b + 1); b = sw; }
      a = Math.min(Math.max(0, D.n - 1), a); b = Math.min(D.n - 1, Math.max(a, b));
      R.vp = { i0: a, i1: b, prof: D.n ? hsVolProfile(S, a, b, s.vpRows, s.vpVa) : null };
      R.handles = [{ k: "from", i: a }, { k: "to", i: b }];
      R.text = ecvVpText;
    } },
  patterns: { p: {}, f: { cpDoji: false, cpHammer: true, cpStar: true, cpEngulf: true, cpHarami: true, cpPierce: true, cpMstar: true, cpSoldiers: true, cpInside: false, cpOutside: false }, fmt: "price", ohlc: true, g: "gPat", back: 7,
    calc: function (s, S, D, env, line, R) {
      var x = hsCandles(S), mask = 0, k, i, n = S.n, bu = new Array(n), be = new Array(n), ne = new Array(n);
      for (k = 0; k < ECV_PAT.length; k++) if (s[ECV_PAT[k]]) mask |= 1 << k;
      for (i = 0; i < n; i++) { bu[i] = x.bull[i] & mask ? S.l[i] : null; be[i] = x.bear[i] & mask ? S.h[i] : null; ne[i] = x.neut[i] & mask ? S.h[i] : null; }
      line(bu, "bullish", { lab: "svLnBullish", role: "rise", hide: true, nolg: true, noscale: true, ax: "mark", glyph: "up", above: false });
      line(be, "bearish", { lab: "svLnBearish", role: "fall", hide: true, nolg: true, noscale: true, ax: "mark", glyph: "down", above: true });
      line(ne, "neutral", { lab: "svLnNeutral", hide: true, nolg: true, noscale: true, ax: "mark", glyph: "dot", above: true, ci: 0 });
      R.text = function (i, it, W) { return ecvPatNames(x.bull[i] & mask, x.bear[i] & mask, x.neut[i] & mask, W); };
      R.pat = x;
    } },
  // Added in December 2026 for library 1.8.0.
  svp: { p: { vpRows: 24, vpWidth: 70, vpVa: 70 }, par: { vpRows: [4, 200, 1], vpWidth: [5, 100, 1], vpVa: [10, 100, 1] }, e: { anchor: ["auto", "day", "week", "month", "quarter", "year"], mode: ["updown", "total"], side: ["left", "right"] }, f: { vpPoc: true, vpArea: true }, vol: true, fmt: "price", g: "gVol", lg: [], lgE: ["anchor"], back: "all",
    calc: function (s, S, D, env, line, R) { ecvSessions(s, S, D, env, R, function (a, b) { return hsVolProfile(S, a, b, s.vpRows, s.vpVa); }); } },
  tpo: { p: { vpRows: 24, vpWidth: 90, vpVa: 70, tpoMin: 30 }, par: { vpRows: [4, 200, 1], vpWidth: [5, 100, 1], vpVa: [10, 100, 1], tpoMin: [1, 1440, 1] }, e: { anchor: ["auto", "day", "week", "month", "quarter", "year"], side: ["left", "right"] }, f: { vpPoc: true, vpArea: true }, hl: true, fmt: "price", g: "gVol", lg: [], lgE: ["anchor"], back: "all",
    calc: function (s, S, D, env, line, R) { ecvSessions(s, S, D, env, R, function (a, b) { return ecvTPO(S, D.t, a, b, s.vpRows, s.tpoMin * 6e4, s.vpVa); }); } },
  volosc: { p: { fast: 5, slow: 10 }, own: true, vol: true, fmt: "2", g: "gVol", back: "all", fix: function (o, d) { ecvFastSlow(o, d); },
    calc: function (s, S, D, env, line, R) { line(ecvVolOsc(S, s.fast, s.slow)); R.zero = true; } },
  bop: { p: { n: 14 }, own: true, ohlc: true, g: "gVol", back: function (s) { return s.n - 1; },
    calc: function (s, S, D, env, line, R) { line(ecvBOP(S, s.n)); R.zero = true; } },
  alligator: { p: { jawN: 13, jawS: 8, teethN: 8, teethS: 5, lipsN: 5, lipsS: 3 }, par: { jawS: [0, 100, 1], teethS: [0, 100, 1], lipsS: [0, 100, 1] }, fmt: "price", hl: true, g: "gTrend", lg: [], back: "all",
    calc: function (s, S, D, env, line, R) {
      var x = ecvAlligator(S, [[s.jawN, s.jawS], [s.teethN, s.teethS], [s.lipsN, s.lipsS]]);
      line(x[0], "jaw", { lab: "svLnJaw", ci: 0 }); line(x[1], "teeth", { lab: "svLnTeeth", role: "fall" }); line(x[2], "lips", { lab: "svLnLips", role: "rise" });
      R.future = Math.max(s.jawS, s.teethS, s.lipsS);
    } },
  guppy: { p: {}, e: { ma: ["ema", "sma", "wma", "smma"] }, src: "close", fmt: "price", g: "gTrend", back: function (s) { return s.ma === "sma" || s.ma === "wma" ? 59 : "all"; },
    calc: function (s, S, D, env, line, R, c) {
      for (var k = 0; k < ECV_GUPPY.length; k++) line(hsMA(s.ma, c, ECV_GUPPY[k]), "ma" + ECV_GUPPY[k], { lab: "svLnAvg", labN: ECV_GUPPY[k], ci: k < 6 ? 0 : 1, alpha: 0.95 - 0.09 * (k % 6), w: 1.25, nolg: k % 6 > 0 && k % 6 < 5 });
      R.ncol = 2;
    } },
  envelope: { p: { n: 20, envPct: 2.5 }, par: { envPct: [0.1, 50, 0.1] }, e: { ma: ["sma", "ema", "wma", "smma"] }, src: "close", fmt: "price", g: "gBand", back: function (s) { return s.ma === "sma" || s.ma === "wma" ? s.n - 1 : "all"; },
    calc: function (s, S, D, env, line, R, c) { var m = hsMA(s.ma, c, s.n); ecvBand(line, R, m, ecvTimes(m, s.envPct / 100)); } },
  atrband: { p: { n: 14, mult: 3 }, src: "close", fmt: "price", hl: true, g: "gBand", back: "all",
    calc: function (s, S, D, env, line, R, c) { ecvBand(line, R, c, ecvTimes(hsRMA(hsTrueRange(S), s.n), s.mult), true); } },
  cksp: { p: { n: 10, mult: 1, csQ: 9 }, fmt: "price", hl: true, g: "gBand", back: "all",
    calc: function (s, S, D, env, line) { var x = ecvChandeKroll(S, s.n, s.mult, s.csQ); line(x.long, "long", { lab: "svLnLong", role: "rise", noscale: true }); line(x.short, "short", { lab: "svLnShort", role: "fall", noscale: true }); } },
  impulse: { p: { n: 13, fast: 12, slow: 26, sig: 9 }, src: "close", own: true, g: "gTrend", back: "all", fix: function (o, d) { ecvFastSlow(o, d); },
    calc: function (s, S, D, env, line, R, c) {
      var x = ecvImpulse(c, s.n, s.fast, s.slow, s.sig), st = x.state;
      R.hist = ECV_H.f64(x.hist); R.zero = true;
      R.histCol = st.map(function (v) { return v === 1 ? 0 : v === -1 ? 2 : 4; });
      R.text = function (i, it, W) { return st[i] === 1 ? W.svImpUp : st[i] === -1 ? W.svImpDown : st[i] === 0 ? W.svImpMix : ""; };
    } },
  lsma: { p: { n: 25 }, par: { n: [2, 1000, 1] }, src: "close", fmt: "price", g: "gMa", back: function (s) { return s.n - 1; },
    calc: function (s, S, D, env, line, R, c) { line(ecvLinRegs(c, s.n).end); } },
  lrslope: { p: { n: 14 }, par: { n: [2, 1000, 1] }, src: "close", own: true, g: "gTrend", back: function (s) { return s.n - 1; },
    calc: function (s, S, D, env, line, R, c) { line(ecvLinRegs(c, s.n).slope); R.zero = true; } },
  cmo: { p: { n: 9 }, src: "close", own: true, fmt: "2", g: "gMom", back: function (s) { return s.n; },
    calc: function (s, S, D, env, line, R, c) { line(ecvCMO(c, s.n)); R.levels = [-50, 50]; R.fixed = [-100, 100]; } },
  kdj: { p: { n: 9, sk: 3, sd: 3 }, own: true, fmt: "2", hl: true, g: "gMom", back: "all",
    calc: function (s, S, D, env, line, R) { var x = ecvKDJ(S, s.n, s.sk, s.sd); line(x.k, "k", { lab: "svLnK" }); line(x.d, "d", { lab: "svLnD" }); line(x.j, "j", { lab: "svLnJ" }); R.ncol = 3; R.levels = [20, 80]; } },
  rvgi: { p: { n: 10 }, own: true, ohlc: true, g: "gMom", back: function (s) { return s.n + 5; },
    calc: function (s, S, D, env, line, R) { var x = ecvRVGI(S, s.n); line(x.rvgi, "rvgi"); line(x.signal, "signal", { lab: "svLnSignal" }); R.zero = true; R.ncol = 2; } },
  rvi: { p: { n: 10, sm: 14 }, par: { n: [2, 1000, 1] }, src: "close", own: true, fmt: "2", g: "gMom", back: "all",
    calc: function (s, S, D, env, line, R, c) { line(ecvRVI(c, s.n, s.sm)); R.levels = [40, 60]; R.fixed = [0, 100]; } },
  smii: { p: { lng: 20, sht: 5, sig: 5 }, src: "close", own: true, g: "gMom", back: "all",
    calc: function (s, S, D, env, line, R, c) {
      var x = hsTSI(c, s.lng, s.sht, s.sig);
      line(x.tsi, "smi"); line(x.signal, "signal", { lab: "svLnSignal" });
      R.hist = ECV_H.f64(x.tsi.map(function (v, i) { return v === null || x.signal[i] === null ? null : v - x.signal[i]; })); R.zero = true; R.ncol = 2;
    } },
  ac: { p: {}, own: true, hl: true, g: "gMom", back: 37,
    calc: function (s, S, D, env, line, R) { R.hist = ECV_H.f64(ecvAC(S)); R.histDiff = true; R.zero = true; } },
  corr: { p: { n: 20, cmpN: 1 }, par: { n: [2, 1000, 1], cmpN: [1, 4, 1] }, src: "close", own: true, fmt: "2", cmp: true, g: "gStat", lg: ["n"], back: "all",
    calc: function (s, S, D, env, line, R, c) {
      var all = env.cmp ? env.cmp() : [], m = all[s.cmpN - 1];
      line(m && m.a && m.a.length === S.n ? ecvCorrN(c, m.a, s.n) : new Array(S.n));
      R.levels = [-1, 0, 1]; R.fixed = [-1, 1];
      R.text = function (i, it, W) { return m ? m.name : W.rfNoCmp; };
    } },
  massi: { p: { n: 25 }, own: true, fmt: "2", ohlc: true, g: "gStat", back: "all",
    calc: function (s, S, D, env, line, R) { line(ecvMass(S, s.n)); R.levels = [26.5, 27]; } },
  // ---- library 1.11.0 (December 2026), block A: marks, boxes, longer intervals, compared markets ----
  mapair: { p: { len1: 20, len2: 50 }, e: { ma: ["sma", "ema", "wma", "smma"] }, src: "close", fmt: "price", g: "gMa", lgE: [], back: function (s) { return ecvMaBack(s, Math.max(s.len1, s.len2)); },
    calc: function (s, S, D, env, line, R, c) { ecvMaLines(s, c, [s.len1, s.len2], line, R); } },
  matrio: { p: { len1: 10, len2: 20, len3: 50 }, e: { ma: ["sma", "ema", "wma", "smma"] }, src: "close", fmt: "price", g: "gMa", back: function (s) { return ecvMaBack(s, Math.max(s.len1, s.len2, s.len3)); },
    calc: function (s, S, D, env, line, R, c) { ecvMaLines(s, c, [s.len1, s.len2, s.len3], line, R); } },
  macross: { p: { fast: 9, slow: 21 }, e: { ma: ["sma", "ema", "wma", "smma"], ma2: ["same", "sma", "ema", "wma", "smma"] }, src: "close", fmt: "price", g: "gMa", back: "all", fix: function (o, d) { ecvFastSlow(o, d); },
    calc: function (s, S, D, env, line, R, c) {
      var a = hsMA(s.ma, c, s.fast), b = hsMA(s.ma2 === "same" ? s.ma : s.ma2, c, s.slow), x = ecvCrosses(a, b);
      line(a, "fast", { lab: "svLnFast", ci: 0 }); line(b, "slow", { lab: "svLnSlow", ci: 1 });
      line(ecvAt(x.up, b), "up", { lab: "svLnCrossUp", role: "rise", hide: true, nolg: true, noscale: true, ax: "mark", glyph: "up", above: false });
      line(ecvAt(x.down, b), "down", { lab: "svLnCrossDn", role: "fall", hide: true, nolg: true, noscale: true, ax: "mark", glyph: "down", above: true });
      R.ncol = 2;
    } },
  machan: { p: { upN: 20, loN: 20, upS: 0, loS: 0 }, par: { upS: [0, 100, 1], loS: [0, 100, 1] }, e: { ma: ["sma", "ema", "wma", "smma"] }, fmt: "price", hl: true, g: "gMa", lg: ["upN", "loN"], back: function (s) { return ecvMaBack(s, Math.max(s.upN, s.loN)); },
    calc: function (s, S, D, env, line, R) {
      line(ecvLater(hsMA(s.ma, hsHi(S), s.upN), s.upS), "up", { lab: "svLnUp", ci: 0 }); line(ecvLater(hsMA(s.ma, hsLo(S), s.loN), s.loS), "lo", { lab: "svLnLo", ci: 0 });
      R.future = Math.max(s.upS, s.loS);
      if (s.upS === s.loS) R.band = [0, 1];
    } },
  mtfma: { p: { n: 20 }, e: { tf: ["auto", "hour", "hours4", "day", "week", "month", "quarter", "year"], ma: ["sma", "ema", "wma", "smma"] }, fmt: "price", g: "gMa", lgE: ["tf"], back: "all",
    calc: function (s, S, D, env, line, R) {
      var tf = s.tf === "auto" ? ecvNextTf(D) : s.tf, ok = D.step < ECV_TF[tf] * 0.9;
      line(ok ? ecvLonger(S.c, ecvTfIds(env.P, S.n, tf), function (v) { return hsMA(s.ma, v, s.n); }) : hsNulls(S.n), "", { noscale: true });
      if (!ok) R.text = function (i, it, W) { return W.svTfShort; };
    } },
  avgprice: { p: {}, fmt: "price", ohlc: true, g: "gMa", back: 0, calc: function (s, S, D, env, line) { line(hsSource(S, "ohlc4")); } },
  medprice: { p: {}, fmt: "price", hl: true, g: "gMa", back: 0, calc: function (s, S, D, env, line) { line(hsSource(S, "hl2")); } },
  typprice: { p: {}, fmt: "price", hl: true, g: "gMa", back: 0, calc: function (s, S, D, env, line) { line(hsSource(S, "hlc3")); } },
  wclose: { p: {}, fmt: "price", hl: true, g: "gMa", back: 0, calc: function (s, S, D, env, line) { line(ecvWClose(S)); } },
  adr: { p: { n: 14 }, f: { adrPct: false }, own: true, ohlc: true, g: "gBand", back: "all",
    calc: function (s, S, D, env, line, R) { line(ecvADR(S, D.step < ECV_DAY * 0.9 ? env.P.day : null, s.n, s.adrPct)); } },
  vstop: { p: { n: 7, mult: 3 }, fmt: "price", hl: true, g: "gBand", back: "all",
    calc: function (s, S, D, env, line) {
      var x = ecvVolStop(S, s.n, s.mult);
      line(x.stop, "", { hide: true });
      line(x.stop.map(function (v, i) { return x.long[i] === true ? v : null; }), "long", { lab: "svLnLong", role: "rise", dots: true, nolg: true, noscale: true });
      line(x.stop.map(function (v, i) { return x.long[i] === false ? v : null; }), "short", { lab: "svLnShort", role: "fall", dots: true, nolg: true, noscale: true });
    } },
  chopzone: { p: { n: 34, czN: 30 }, own: true, fmt: "2", hl: true, g: "gTrend", lg: ["n"], back: "all",
    calc: function (s, S, D, env, line, R) {
      var a = ecvChopZone(S, s.n, s.czN);
      line(a, "", { hide: true, nolg: true }); R.hist = ECV_H.f64(a); R.histCol = a.map(ecvCzCol); R.zero = true;
      R.text = function (i, it, W) { return a[i] === null || a[i] === undefined ? "" : W[["svCzUp2", "svCzUp", "svCzDn2", "svCzDn", "svCzFlat"][ecvCzCol(a[i])]]; };
    } },
  demark: { p: {}, e: { per: ["auto", "day", "week", "month", "year"] }, fmt: "price", ohlc: true, g: "gTrend", lgE: ["per"], back: "all",
    calc: function (s, S, D, env, line, R) {
      var x = ecvDeMark(S, ecvPeriods(env.P, S.n, s.per === "auto" ? ecvAutoAnchor(D) : s.per));
      line(x.hi, "hi", { lab: "svLnProjHi", role: "rise", hide: true, noscale: true, ax: "flat", tag: "H" }); line(x.lo, "lo", { lab: "svLnProjLo", role: "fall", hide: true, noscale: true, ax: "flat", tag: "L" });
    } },
  fvg: { p: { minPct: 0, fvMax: 10 }, par: { minPct: [0, 10, 0.05], fvMax: [1, 100, 1] }, f: { fvFilled: false }, fmt: "price", ohlc: true, g: "gPat", lg: [], back: "all",
    calc: function (s, S, D, env, line, R) { ecvBoxes(R, line, S, ecvGaps(S, s.minPct), s.fvFilled, s.fvMax, ["svLnBullGap", "svLnBearGap"]); } },
  oblocks: { p: { n: 5, obMax: 5 }, par: { n: [1, 100, 1], obMax: [1, 50, 1] }, f: { obBroken: false }, fmt: "price", ohlc: true, g: "gPat", lg: ["n"], back: "all",
    calc: function (s, S, D, env, line, R) { ecvBoxes(R, line, S, ecvBlocks(S, s.n), s.obBroken, s.obMax, ["svLnBullBlk", "svLnBearBlk"]); } },
  rsidiv: { p: { n: 14, dvL: 5, dvR: 5, dvMin: 5, dvMax: 60 }, par: { dvL: [1, 50, 1], dvR: [1, 50, 1] }, f: { dvHid: false }, src: "close", own: true, fmt: "2", hl: true, g: "gMom", lg: ["n"], back: "all",
    fix: function (o, d) { if (o.dvMin > o.dvMax) { o.dvMin = d.dvMin; o.dvMax = d.dvMax; } },
    calc: function (s, S, D, env, line, R, c) {
      var r = hsRSI(c, s.n), x = ecvDiverge(r, hsLo(S), hsHi(S), s.dvL, s.dvR, s.dvMin, s.dvMax);
      line(r, "rsi", { ci: 0 });
      line(ecvJoin(r, x.bull), "bull", { lab: "svLnBullDiv", role: "rise", nolg: true, w: 2 }); line(ecvJoin(r, x.bear), "bear", { lab: "svLnBearDiv", role: "fall", nolg: true, w: 2 });
      line(ecvJoin(r, s.dvHid ? x.hbull : []), "hbull", { lab: "svLnBullHid", role: "rise", nolg: true, w: 1 }); line(ecvJoin(r, s.dvHid ? x.hbear : []), "hbear", { lab: "svLnBearHid", role: "fall", nolg: true, w: 1 });
      R.levels = [30, 70]; R.fixed = [0, 100];
      R.text = ecvDivText(x, s.dvHid); R.both = true;
    } },
  binwave: { p: { n: 20, fast: 12, slow: 26, sig: 9, rocN: 12, stN: 14 }, src: "close", own: true, fmt: "0", hl: true, g: "gMom", lg: [], back: "all", fix: function (o, d) { ecvFastSlow(o, d); },
    calc: function (s, S, D, env, line, R, c) { var a = ecvBinWave(S, c, s.n, s.fast, s.slow, s.sig, s.rocN, s.stN); line(a, "", { hide: true, nolg: true }); R.hist = ECV_H.f64(a); R.zero = true; R.fixed = [-4, 4]; } },
  advdecl: { p: { n: 10 }, own: true, fmt: "2", ohlc: true, g: "gMom", back: function (s) { return s.n - 1; },
    calc: function (s, S, D, env, line, R) { line(ecvAdvDec(S, s.n)); R.levels = [1]; } },
  voldelta: { p: {}, e: { vdMode: ["each", "cum"], vdHow: ["range", "body"], anchor: ["never", "auto", "day", "week", "month", "quarter", "year"] }, own: true, vol: true, ohlc: true, fmt: "big", g: "gVol", lgE: ["vdMode"], back: "all",
    calc: function (s, S, D, env, line, R) {
      var a = ecvVolDelta(S, s.vdHow === "body");
      if (s.vdMode === "cum") line(ecvRunning(a, s.anchor === "never" ? null : ecvPeriods(env.P, S.n, s.anchor === "auto" ? ecvAutoAnchor(D) : s.anchor)));
      else { line(a, "", { hide: true, nolg: true }); R.hist = ECV_H.f64(a); }
      R.zero = true; R.big = true;
    } },
  netvol: { p: {}, own: true, vol: true, fmt: "big", g: "gVol", back: 1,
    calc: function (s, S, D, env, line, R) { var a = ecvNetVol(S); line(a, "", { hide: true, nolg: true }); R.hist = ECV_H.f64(a); R.zero = true; R.big = true; } },
  volchg: { p: {}, own: true, vol: true, fmt: "big", g: "gVol", back: 1,
    calc: function (s, S, D, env, line, R) { line(S.v, "", { hide: true, nolg: true }); R.hist = ECV_H.f64(S.v); R.histCol = ecvMoreThan(S.v); R.zero = true; R.big = true; } },
  spread: { p: { cmpN: 1 }, par: { cmpN: [1, 4, 1] }, e: { spKind: ["diff", "ratio"] }, src: "close", own: true, cmp: true, g: "gStat", lg: [], lgE: ["spKind"], back: "all",
    calc: function (s, S, D, env, line, R, c) {
      var m = ecvOther(s, S, env);
      line(m ? hsZip(c, m.a, function (a, b) { return s.spKind === "ratio" ? (b === 0 ? null : a / b) : a - b; }) : new Array(S.n));
      if (s.spKind === "diff") R.zero = true;
      R.text = function (i, it, W) { return m ? m.name : W.rfNoCmp; }; R.both = true;
    } },
  corrlog: { p: { n: 20, cmpN: 1 }, par: { n: [2, 1000, 1], cmpN: [1, 4, 1] }, src: "close", own: true, fmt: "2", cmp: true, g: "gStat", lg: ["n"], back: "all",
    calc: function (s, S, D, env, line, R, c) {
      var m = ecvOther(s, S, env);
      line(m ? ecvCorrN(ecvLogs(c), ecvLogs(m.a), s.n) : new Array(S.n));
      R.levels = [-1, 0, 1]; R.fixed = [-1, 1];
      R.text = function (i, it, W) { return m ? m.name : W.rfNoCmp; }; R.both = true;
    } },
  beta: { p: { n: 30, cmpN: 1 }, par: { n: [2, 1000, 1], cmpN: [1, 4, 1] }, src: "close", own: true, fmt: "2", cmp: true, g: "gStat", lg: ["n"], back: "all",
    calc: function (s, S, D, env, line, R, c) {
      var m = ecvOther(s, S, env);
      line(m ? ecvBeta(c, m.a, s.n) : new Array(S.n));
      R.levels = [0, 1];
      R.text = function (i, it, W) { return m ? m.name : W.rfNoCmp; }; R.both = true;
    } },
  // ---- library 1.11.0, block A ends ----
  // ---- library 1.11.0 (December 2026), block B: worked out from the bars alone ----
  hamma: { p: { n: 10 }, par: { n: [2, 1000, 1] }, src: "close", fmt: "price", g: "gMa", back: function (s) { return s.n - 1; },
    calc: function (s, S, D, env, line, R, c) { line(ecvHamming(c, s.n)); } },
  tsf: { p: { n: 14 }, par: { n: [2, 1000, 1] }, src: "close", fmt: "price", g: "gMa", back: function (s) { return s.n - 1; },
    calc: function (s, S, D, env, line, R, c) { line(ecvTSF(c, s.n)); } },
  seb: { p: { n: 21, seK: 2, smN: 3 }, par: { n: [3, 1000, 1], seK: [0.1, 10, 0.1] }, src: "close", fmt: "price", g: "gBand", back: function (s) { return s.n + s.smN - 2; },
    calc: function (s, S, D, env, line, R, c) { var x = ecvStdErrBands(c, s.n, s.seK, s.smN); ecvBand(line, R, x.mid, x.off); } },
  stderr: { p: { n: 14 }, par: { n: [3, 1000, 1] }, src: "close", own: true, g: "gBand", back: function (s) { return s.n - 1; },
    calc: function (s, S, D, env, line, R, c) { line(ecvStdErr(c, s.n)); } },
  chvol: { p: { n: 10, rocN: 10 }, own: true, fmt: "2", ohlc: true, g: "gBand", back: "all",
    calc: function (s, S, D, env, line, R) { line(ecvChaikinVol(S, s.n, s.rocN)); R.zero = true; } },
  gkvol: { p: { n: 10, hvPer: 252 }, par: { hvPer: [1, 100000, 1] }, own: true, fmt: "2", ohlc: true, g: "gBand", lg: ["n"], back: function (s) { return s.n - 1; },
    calc: function (s, S, D, env, line) { line(ecvGarmanKlass(S, s.n, s.hvPer)); } },
  zvol: { p: { n: 10, hvPer: 252 }, par: { hvPer: [1, 100000, 1] }, src: "close", own: true, fmt: "2", g: "gBand", lg: ["n"], back: function (s) { return s.n; },
    calc: function (s, S, D, env, line, R, c) { line(ecvZeroVol(c, s.n, s.hvPer)); } },
  ulcer: { p: { n: 14 }, src: "close", own: true, fmt: "2", g: "gBand", back: function (s) { return 2 * s.n - 2; },
    calc: function (s, S, D, env, line, R, c) { line(ecvUlcer(c, s.n)); } },
  truerange: { p: {}, own: true, hl: true, g: "gBand", back: 1, calc: function (s, S, D, env, line) { line(hsTrueRange(S)); } },
  atrstop: { p: { n: 5, mult: 3.5 }, src: "close", fmt: "price", hl: true, g: "gBand", back: "all",
    calc: function (s, S, D, env, line, R, c) {
      var x = ecvAtrStop(S, c, s.n, s.mult);
      line(x.stop, "", { hide: true });
      line(x.stop.map(function (v, i) { return x.long[i] === true ? v : null; }), "long", { lab: "svLnLong", role: "rise", nolg: true, noscale: true });
      line(x.stop.map(function (v, i) { return x.long[i] === false ? v : null; }), "short", { lab: "svLnShort", role: "fall", nolg: true, noscale: true });
    } },
  vhf: { p: { n: 28 }, par: { n: [2, 1000, 1] }, src: "close", own: true, g: "gTrend", back: function (s) { return s.n; },
    calc: function (s, S, D, env, line, R, c) { line(ecvVHF(c, s.n)); } },
  rwi: { p: { n: 14 }, par: { n: [2, 200, 1] }, own: true, hl: true, g: "gTrend", back: function (s) { return s.n + 1; },
    calc: function (s, S, D, env, line, R) { var x = ecvRWI(S, s.n); line(x.hi, "hi", { lab: "svLnRwiHi", role: "rise" }); line(x.lo, "lo", { lab: "svLnRwiLo", role: "fall" }); R.levels = [1]; } },
  rsq: { p: { n: 14 }, par: { n: [3, 1000, 1] }, src: "close", own: true, g: "gTrend", back: function (s) { return s.n - 1; },
    calc: function (s, S, D, env, line, R, c) { line(ecvRSquared(c, s.n)); R.fixed = [0, 1]; } },
  trendstr: { p: { n: 14 }, par: { n: [2, 1000, 1] }, src: "close", own: true, g: "gTrend", back: function (s) { return s.n - 1; },
    calc: function (s, S, D, env, line, R, c) { line(ecvTrendStr(c, s.n)); R.zero = true; R.fixed = [-1, 1]; } },
  asi: { p: { asiLim: 10 }, par: { asiLim: [0.01, 1000000, 0.01] }, own: true, fmt: "2", ohlc: true, g: "gTrend", lg: [], back: "all",
    calc: function (s, S, D, env, line, R) { line(ecvASI(S, s.asiLim)); R.zero = true; } },
  stc: { p: { fast: 23, slow: 50, cyc: 10 }, par: { cyc: [2, 1000, 1] }, src: "close", own: true, fmt: "2", g: "gMom", back: "all", fix: function (o, d) { ecvFastSlow(o, d); },
    calc: function (s, S, D, env, line, R, c) { line(ecvSTC(c, s.fast, s.slow, s.cyc)); R.levels = [25, 75]; R.fixed = [0, 100]; } },
  rmi: { p: { n: 20, momN: 5 }, src: "close", own: true, fmt: "2", g: "gMom", back: "all",
    calc: function (s, S, D, env, line, R, c) { line(ecvRMI(c, s.n, s.momN)); R.levels = [30, 70]; R.fixed = [0, 100]; } },
  smi: { p: { n: 10, smN: 3, sig: 3 }, own: true, fmt: "2", hl: true, g: "gMom", back: "all",
    calc: function (s, S, D, env, line, R) { var x = ecvSMI(S, s.n, s.smN, s.sig); line(x.smi, "smi"); line(x.signal, "signal", { lab: "svLnSignal" }); R.levels = [-40, 40]; R.fixed = [-100, 100]; R.ncol = 2; } },
  dispar: { p: { n: 14 }, e: { ma: ["sma", "ema", "wma", "smma"], dvAs: ["pct", "diff"] }, src: "close", own: true, g: "gMom", back: function (s) { return ecvMaBack(s, s.n); },
    calc: function (s, S, D, env, line, R, c) { line(ecvDisparity(c, hsMA(s.ma, c, s.n), s.dvAs === "pct")); R.zero = true; } },
  cfo: { p: { n: 14 }, par: { n: [2, 1000, 1] }, src: "close", own: true, fmt: "2", g: "gMom", back: function (s) { return s.n - 1; },
    calc: function (s, S, D, env, line, R, c) { line(ecvCFO(c, s.n)); R.zero = true; } },
  rci: { p: { n: 9 }, par: { n: [2, 1000, 1] }, src: "close", own: true, fmt: "2", g: "gMom", back: function (s) { return s.n - 1; },
    calc: function (s, S, D, env, line, R, c) { line(ecvRCI(c, s.n)); R.levels = [-80, 80]; R.fixed = [-100, 100]; } },
  qstick: { p: { n: 8 }, own: true, ohlc: true, g: "gMom", back: function (s) { return s.n - 1; },
    calc: function (s, S, D, env, line, R) { line(ecvQstick(S, s.n)); R.zero = true; } },
  pgo: { p: { n: 14 }, own: true, fmt: "2", hl: true, g: "gMom", back: "all",
    calc: function (s, S, D, env, line, R) { line(ecvPGO(S, s.n)); R.levels = [-3, 0, 3]; } },
  apo: { p: { fast: 10, slow: 21 }, e: { ma: ["sma", "ema", "wma", "smma"] }, src: "close", own: true, g: "gMom", back: function (s) { return ecvMaBack(s, s.slow); }, fix: function (o, d) { ecvFastSlow(o, d); },
    calc: function (s, S, D, env, line, R, c) { line(ecvLess(hsMA(s.ma, c, s.fast), hsMA(s.ma, c, s.slow))); R.zero = true; } },
  sroc: { p: { n: 13, rocN: 21 }, src: "close", own: true, fmt: "2", g: "gMom", back: "all",
    calc: function (s, S, D, env, line, R, c) { line(ecvPctOver(hsEMA(c, s.n), s.rocN)); R.zero = true; } },
  sonar: { p: { n: 20, sonN: 9, sig: 9 }, src: "close", own: true, g: "gMom", back: "all",
    calc: function (s, S, D, env, line, R, c) { var e = hsEMA(c, s.n), x = ecvLess(e, ecvBefore(e, s.sonN)); line(x, "sonar"); line(hsEMA(x, s.sig), "signal", { lab: "svLnSignal" }); R.zero = true; R.ncol = 2; } },
  zscore: { p: { n: 20 }, par: { n: [2, 1000, 1] }, src: "close", own: true, fmt: "2", g: "gMom", back: function (s) { return s.n - 1; },
    calc: function (s, S, D, env, line, R, c) { line(ecvZScore(c, s.n)); R.levels = [-2, 0, 2]; } },
  psy: { p: { n: 10 }, src: "close", own: true, fmt: "2", g: "gMom", back: function (s) { return s.n; },
    calc: function (s, S, D, env, line, R, c) { line(ecvPsy(c, s.n)); R.levels = [25, 75]; R.fixed = [0, 100]; } },
  npsy: { p: { n: 10 }, src: "close", own: true, fmt: "2", g: "gMom", back: function (s) { return s.n; },
    calc: function (s, S, D, env, line, R, c) { line(ecvNewPsy(c, s.n)); R.levels = [-50, 50]; R.fixed = [-100, 100]; } },
  abratio: { p: { n: 26 }, own: true, fmt: "2", ohlc: true, g: "gMom", back: function (s) { return s.n; },
    calc: function (s, S, D, env, line, R) { var x = ecvABRatio(S, s.n); line(x.a, "a", { lab: "svLnRatA" }); line(x.b, "b", { lab: "svLnRatB" }); R.levels = [100]; R.ncol = 2; } },
  vroc: { p: { n: 14 }, own: true, vol: true, fmt: "2", g: "gVol", back: function (s) { return s.n; },
    calc: function (s, S, D, env, line, R) { line(ecvPctOver(S.v, s.n)); R.zero = true; } },
  wad: { p: {}, own: true, hl: true, g: "gVol", back: "all", calc: function (s, S, D, env, line) { line(ecvWAD(S)); } },
  nvi: { p: { sig: 255 }, own: true, vol: true, fmt: "2", g: "gVol", back: "all",
    calc: function (s, S, D, env, line, R) { var x = ecvVolIndex(S, -1); line(x, "nvi"); line(hsEMA(x, s.sig), "signal", { lab: "svLnSignal" }); R.ncol = 2; } },
  pvi: { p: { sig: 255 }, own: true, vol: true, fmt: "2", g: "gVol", back: "all",
    calc: function (s, S, D, env, line, R) { var x = ecvVolIndex(S, 1); line(x, "pvi"); line(hsEMA(x, s.sig), "signal", { lab: "svLnSignal" }); R.ncol = 2; } },
  volratio: { p: { n: 20 }, own: true, vol: true, fmt: "2", g: "gVol", back: function (s) { return s.n; },
    calc: function (s, S, D, env, line, R) { line(ecvVolRatio(S, s.n)); R.levels = [70, 150, 450]; } },
  turnover: { p: {}, own: true, vol: true, fmt: "big", g: "gVol", back: 1,
    calc: function (s, S, D, env, line, R) { var x = ecvTurnover(S); line(x.v, "", { hide: true, nolg: true }); R.hist = ECV_H.f64(x.v); R.histCol = x.col; R.zero = true; R.big = true; } }
  // ---- library 1.11.0, block B ends ----
};
var ECV_GUPPY = [3, 5, 8, 10, 12, 15, 30, 35, 40, 45, 50, 60];
function ecvFastSlow(o, d) { if (o.fast >= o.slow) { o.fast = d.fast; o.slow = d.slow; } }
function ecvTimes(v, k) { return v.map(function (x) { return x === null ? null : x * k; }); }
// A middle line (drawn unless hide) and one as far above it as one under it.
function ecvBand(line, R, mid, off, hide) {
  var at = function (k) { return off.map(function (x, i) { return x === null || mid[i] === null || !(mid[i] === mid[i]) ? null : mid[i] + k * x; }); };
  line(mid, "mid", { lab: "svLnMid", hide: hide, nolg: hide }); line(at(1), "up", { lab: "svLnUp", w: 1 }); line(at(-1), "lo", { lab: "svLnLo", w: 1 });
  R.band = [1, 2];
}
// A profile for each day, week, month ... (R.vp.list: { i0, i1, prof() }), worked out when it is first drawn or read.
function ecvSessions(s, S, D, env, R, make) {
  var per = s.anchor === "auto" ? ecvAutoAnchor(D) : s.anchor, pid = ecvPeriods(env.P, S.n, per), list = [], a = 0, i;
  function add(i0, i1) { var kept; list.push({ i0: i0, i1: i1, prof: function () { return kept === undefined ? (kept = make(i0, i1)) : kept; } }); }
  for (i = 1; i <= S.n; i++) if (i === S.n || pid[i] !== pid[a]) { add(a, i - 1); a = i; }
  R.vp = { list: list };
  R.anchorPer = per;
  R.text = function (i, it, W, fmt) { var k = ecvSessionAt(list, i); return k < 0 ? "" : ecvVpText(i, { vp: list[k].prof() }, W, fmt); };
}
// Which of the periods bar i is in; -1 with none.
function ecvSessionAt(list, i) { var lo = 0, hi = list.length - 1; while (lo < hi) { var m = (lo + hi + 1) >> 1; if (list[m].i0 <= i) lo = m; else hi = m - 1; } return list.length ? lo : -1; }
// The names of the patterns in three sets of bits, for the legend: "Bullish engulfing, Inside bar".
function ecvPatNames(bull, bear, neut, W) {
  var out = [], k;
  for (k = 0; k < HS_PATTERNS.length; k++) {
    var b = 1 << k;
    if (bull & b) out.push(W["svP" + k + "u"] || W[ECV_PAT[k]]);
    if (bear & b) out.push(W["svP" + k + "d"] || W[ECV_PAT[k]]);
    if (neut & b) out.push(W[ECV_PAT[k]]);
  }
  return out.join(", ");
}
// A volume profile's figures for the legend: its point of control and value area (the chart fills in the profile it
// drew last: item.vp).
function ecvVpText(i, it, W, fmt) {
  var pr = it.vp || (it.R && it.R.vp && it.R.vp.prof);
  if (!pr) return "";
  return W.svPoc + " " + fmt(pr.pocPrice) + "  " + W.svVah + " " + fmt(pr.vah) + "  " + W.svVal + " " + fmt(pr.val);
}
// Other names under which readers look for an indicator, read by the menu's search box and the list of chart actions; they
// are never shown, so they are not translated.
var ECV_AKA = {
  sma: "moving average ma", ema: "moving average exponential", wma: "moving average weighted", hma: "hull", adx: "directional movement dmi", donchian: "price channel", cmf: "intraday intensity", lsma: "linear regression curve",
  kama: "moving average adaptive", ribbon: "moving average multiple rainbow", mapair: "moving average double", matrio: "moving average triple", macross: "ema cross ma with ema cross golden cross death cross",
  hv: "volatility close-to-close", gkvol: "volatility ohlc", zvol: "volatility zero trend close-to-close", vstop: "volatility index stop and reverse", atrstop: "supertrend stop loss", hilo52: "52 week high/low", pivots: "pivot points standard",
  relvol: "volume vs average", volchg: "volume comparison", voldelta: "cumulative volume delta cvd", turnover: "dollar volume", dispar: "bias distance", apo: "price oscillator", zscore: "standard score",
  smii: "smi ergodic indicator", crsi: "crsi", fvg: "fvg imbalance smart money", oblocks: "supply demand smart money", corrlog: "correlation log", spread: "ratio pair", advdecl: "advance decline ratio", trendstr: "tsi trend"
};
// Where each joins the menu: after the engine's own in its group; the patterns have a group of their own.
var ECV_ORDER = {
  gMa: ["smma", "dema", "tema", "kama", "alma", "lsma", "tsf", "hamma", "mcginley", "ribbon", "macross", "mapair", "matrio", "machan", "mtfma", "avgprice", "medprice", "typprice", "wclose"],
  gBand: ["pctb", "bbw", "stdev", "hv", "gkvol", "zvol", "chvol", "ulcer", "truerange", "adr", "stderr", "seb", "envelope", "atrband", "chandelier", "atrstop", "cksp", "vstop"],
  gTrend: ["aroon", "aroonosc", "vortex", "chop", "chopzone", "vhf", "rwi", "trendstr", "rsq", "dpo", "zigzag", "fractals", "pivots", "demark", "hilo52", "alligator", "guppy", "impulse", "lrslope", "asi"],
  gMom: ["ppo", "apo", "tsi", "uo", "crsi", "rsidiv", "rmi", "stc", "smi", "fisher", "coppock", "kst", "elder", "ac", "cmo", "kdj", "rvgi", "rvi", "smii", "cfo", "rci", "sroc", "sonar", "dispar", "pgo", "qstick", "zscore", "psy", "npsy", "abratio", "advdecl", "binwave"],
  gVol: ["vwap", "avwap", "vpvr", "vpfr", "svp", "tpo", "relvol", "volosc", "vroc", "volchg", "volratio", "netvol", "voldelta", "turnover", "bop", "ad", "wad", "chaikin", "klinger", "pvt", "force", "eom", "nvi", "pvi"],
  gStat: ["corr", "corrlog", "beta", "spread", "massi"],
  gPat: ["patterns", "fvg", "oblocks"]
};
// How many bars back the last value of each of the engine's own indicators depends on (see the head of this file).
var ECV_BACK = {
  sma: function (s) { return s.n - 1; }, ema: "all", boll: function (s) { return s.n - 1; }, donchian: function (s) { return s.n; }, rsi: "all", macd: "all", atr: "all", volume: 0,
  wma: function (s) { return s.n - 1; }, hma: function (s) { return s.n - 1 + Math.max(1, Math.floor(Math.sqrt(s.n))) - 1; }, vwma: function (s) { return s.n - 1; }, keltner: "all", psar: "all",
  ichimoku: function (s) { return Math.max(s.conv, s.base, s.spanB) - 1 + Math.max(0, s.disp - 1); }, supertrend: "all", linreg: function (s) { return s.n - 1; },
  stoch: function (s) { return s.n + s.sk + s.sd - 3; }, stochrsi: "all", cci: function (s) { return s.n - 1; }, willr: function (s) { return s.n - 1; }, adx: "all", obv: "all",
  mom: function (s) { return s.n; }, roc: function (s) { return s.n; }, mfi: function (s) { return s.n; }, cmf: function (s) { return s.n - 1; }, ao: 33, trix: "all", formula: "all"
};
// The engine's own indicators that read highs and lows (a market with closes only uses its closes for them).
var ECV_HL = ["donchian", "atr", "keltner", "psar", "ichimoku", "supertrend", "stoch", "cci", "willr", "adx", "mfi", "cmf", "ao"];
// How far back an indicator's last value reaches: a number of bars, "all", or "view" (it depends on what is in view).
function ecvBack(spec) {
  var s = typeof spec === "string" || !spec || !spec.key ? ecIndSpec(spec) : spec;
  if (!s) return null;
  var b = ECV_H && ECV_H.ind[s.type] ? ECV_H.ind[s.type].back : undefined;
  if (b === undefined) b = ECV_BACK[s.type];
  return typeof b === "function" ? b(s) : b === undefined ? "all" : b;
}

// ======================================================================================================================
// 1b. The sums behind the indicators of library 1.8.0 (December 2026)
// ======================================================================================================================
// They are here and not in series-view.js, which the library's core carries. Lists in, lists out, null where there is no
// figure, as the hs* functions.

// a - b, a list each; a list moved k bars later (as long as it was plus k).
function ecvLess(a, b) { return hsZip(a, b, function (x, y) { return x - y; }); }
function ecvLater(v, k) { return hsNulls(k).concat(v); }
// Volume oscillator: how far, in per cent, a short EMA of the volume is above a long one.
function ecvVolOsc(S, fast, slow) { return hsZip(hsEMA(S.v, fast), hsEMA(S.v, slow), function (a, b) { return b === 0 ? null : (a - b) / b * 100; }); }
// Balance of power (Livshin): (close - open) / (high - low), 0 for a bar with no range, averaged over n bars.
function ecvBOP(S, n) {
  var H = hsHi(S), L = hsLo(S), O = hsOp(S), v = hsNulls(S.n);
  for (var i = 0; i < S.n; i++) if (hsOk(S.c[i]) && hsOk(O[i]) && hsOk(H[i]) && hsOk(L[i])) v[i] = H[i] > L[i] ? (S.c[i] - O[i]) / (H[i] - L[i]) : 0;
  return hsSMA(v, n);
}
// Williams Alligator: smoothed averages of the bars' middles, each moved some bars ahead. three: [[length, shift] ...].
function ecvAlligator(S, three) { var m = hsMid(S), out = []; for (var k = 0; k < three.length; k++) out.push(ecvLater(hsRMA(m, three[k][0]), three[k][1])); return out; }
// Chande Kroll stop: the highest high of n bars less x average true ranges, and of that the highest of q bars (the stop of
// a long position); the lowest low plus as much, and of that the lowest (of a short one).
function ecvChandeKroll(S, n, x, q) {
  var atr = hsRMA(hsTrueRange(S), n);
  return { long: hsMaxN(hsZip(hsMaxN(hsHi(S), n), atr, function (h, a) { return h - x * a; }), q), short: hsMinN(hsZip(hsMinN(hsLo(S), n), atr, function (l, a) { return l + x * a; }), q) };
}
// The straight line that fits the last n values best, at each bar: its height there, and its slope a bar.
function ecvLinRegs(v, n) {
  var end = hsNulls(v.length), slope = hsNulls(v.length), mid = (n - 1) / 2, sxx = n * (n * n - 1) / 12, i, j;
  if (hsWhole(n) && n > 1) for (i = n - 1; i < v.length; i++) {
    var sy = 0, sxy = 0, ok = true;
    for (j = 0; j < n; j++) { var y = v[i - n + 1 + j]; if (!hsOk(y)) { ok = false; break; } sy += y; sxy += (j - mid) * y; }
    if (ok) { slope[i] = sxy / sxx; end[i] = sy / n + slope[i] * mid; }
  }
  return { end: end, slope: slope };
}
// Elder impulse: 1 where both the EMA of n and the MACD's histogram rose from the bar before, -1 where both fell, else 0.
function ecvImpulse(v, n, fast, slow, sig) {
  var e = hsEMA(v, n), h = hsMACD(v, fast, slow, sig).hist, st = hsNulls(v.length);
  for (var i = 1; i < v.length; i++) if (hsOk(e[i]) && hsOk(e[i - 1]) && hsOk(h[i]) && hsOk(h[i - 1])) st[i] = e[i] > e[i - 1] && h[i] > h[i - 1] ? 1 : e[i] < e[i - 1] && h[i] < h[i - 1] ? -1 : 0;
  return { hist: h, state: st };
}
// Rises and falls from the bar before, each a list (0 where it went the other way).
function ecvUpDown(v) {
  var up = hsNulls(v.length), dn = hsNulls(v.length);
  for (var i = 1; i < v.length; i++) if (hsOk(v[i]) && hsOk(v[i - 1])) { up[i] = Math.max(0, v[i] - v[i - 1]); dn[i] = Math.max(0, v[i - 1] - v[i]); }
  return { up: up, dn: dn };
}
// Chande momentum oscillator: 100 (rises - falls) / (rises + falls) over n bars; 0 where nothing moved.
function ecvCMO(v, n) { var x = ecvUpDown(v); return hsZip(hsSumN(x.up, n), hsSumN(x.dn, n), function (u, d) { return u + d === 0 ? 0 : 100 * (u - d) / (u + d); }); }
// KDJ: the raw stochastic of n bars smoothed 1/sk and 1/sd from 50 on, and J = 3K - 2D.
function ecvKDJ(S, n, sk, sd) {
  var raw = hsStochRaw(S.c, hsHi(S), hsLo(S), n), len = raw.length, k = hsNulls(len), d = hsNulls(len), j = hsNulls(len), a = 50, b = 50;
  for (var i = 0; i < len; i++) if (hsOk(raw[i])) { a = (raw[i] + (sk - 1) * a) / sk; b = (a + (sd - 1) * b) / sd; k[i] = a; d[i] = b; j[i] = 3 * a - 2 * b; }
  return { k: k, d: d, j: j };
}
// (a + 2b + 2c + d) / 6 of the last four values.
function ecvSWMA(v) { var out = hsNulls(v.length); for (var i = 3; i < v.length; i++) if (hsOk(v[i]) && hsOk(v[i - 1]) && hsOk(v[i - 2]) && hsOk(v[i - 3])) out[i] = (v[i] + 2 * v[i - 1] + 2 * v[i - 2] + v[i - 3]) / 6; return out; }
// Relative vigor index (Ehlers): the bars' bodies against their ranges, both so weighted, over n bars; and its signal.
function ecvRVGI(S, n) {
  var r = hsZip(hsSMA(ecvSWMA(ecvLess(S.c, hsOp(S))), n), hsSMA(ecvSWMA(ecvLess(hsHi(S), hsLo(S))), n), function (a, b) { return b === 0 ? 0 : a / b; });
  return { rvgi: r, signal: ecvSWMA(r) };
}
// Relative volatility index (Dorsey): as an RSI, of the standard deviation of n bars on the days that rose and that fell,
// averaged (EMA) over sm.
function ecvRVI(v, n, sm) {
  var sd = hsStdev(v, n), up = hsNulls(v.length), dn = hsNulls(v.length);
  for (var i = 1; i < v.length; i++) if (hsOk(sd[i]) && hsOk(v[i - 1])) { up[i] = v[i] > v[i - 1] ? sd[i] : 0; dn[i] = v[i] > v[i - 1] ? 0 : sd[i]; }
  return hsZip(hsEMA(up, sm), hsEMA(dn, sm), function (u, d) { return u + d === 0 ? 50 : 100 * u / (u + d); });
}
// Accelerator oscillator (Williams): the awesome oscillator less its own average of five bars.
function ecvAC(S) { var ao = hsAO(S, 5, 34); return ecvLess(ao, hsSMA(ao, 5)); }
// Pearson's correlation of two lists over the last n values; null where one of them did not move.
function ecvCorrN(a, b, n) {
  var out = hsNulls(a.length);
  if (hsWhole(n) && n > 1) for (var i = n - 1; i < a.length; i++) {
    var sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, ok = true, j;
    for (j = i - n + 1; j <= i; j++) { if (!hsOk(a[j]) || !hsOk(b[j])) { ok = false; break; } sa += a[j]; sb += b[j]; }
    if (!ok) continue;
    sa /= n; sb /= n;
    for (j = i - n + 1; j <= i; j++) { var x = a[j] - sa, y = b[j] - sb; saa += x * x; sbb += y * y; sab += x * y; }
    if (saa > 0 && sbb > 0) out[i] = Math.max(-1, Math.min(1, sab / Math.sqrt(saa * sbb)));
  }
  return out;
}
// Mass index (Dorsey): the sum over n bars of a 9-bar EMA of the ranges over the 9-bar EMA of that EMA.
function ecvMass(S, n) { var e = hsEMA(ecvLess(hsHi(S), hsLo(S)), 9); return hsSumN(hsZip(e, hsEMA(e, 9), function (a, b) { return b === 0 ? 1 : a / b; }), n); }
// Time price opportunity (market profile) of the bars from i0 to i1: rows of price, and in each the time slots (slotMs
// long, counted from the first bar; a bar longer than that is a slot of its own) in which the price was there. As a
// volume profile, with the number of slots for the volume and slots: each row's slots, in order. The busiest row is, of
// several as busy, the one nearest the middle.
function ecvTPO(S, t, i0, i1, rows, slotMs, vaPct) {
  var H = hsHi(S), L = hsLo(S), lo = Infinity, hi = -Infinity, i, r;
  i0 = Math.max(0, i0); i1 = Math.min(S.n - 1, i1);
  rows = hsWhole(rows) ? Math.min(rows, 500) : 24;
  for (i = i0; i <= i1; i++) if (hsOk(H[i]) && hsOk(L[i])) { if (L[i] < lo) lo = L[i]; if (H[i] > hi) hi = H[i]; }
  if (!(hi >= lo)) return null;
  if (hi === lo) rows = 1;
  var step = hi > lo ? (hi - lo) / rows : 1, tot = [], dn = [], lets = [], total = 0, slot = -1, was = NaN;
  for (r = 0; r < rows; r++) { tot.push(0); dn.push(0); lets.push([]); }
  for (i = i0; i <= i1; i++) {
    if (!(hsOk(H[i]) && hsOk(L[i]))) continue;
    var at = Math.floor((t[i] - t[i0]) / slotMs);
    if (at !== was) { was = at; slot++; }
    var a = Math.min(rows - 1, Math.max(0, Math.floor((L[i] - lo) / step))), b = Math.min(rows - 1, Math.max(0, Math.floor((H[i] - lo) / step)));
    for (r = a; r <= b; r++) if (lets[r][lets[r].length - 1] !== slot) { lets[r].push(slot); tot[r]++; total++; }
  }
  var poc = 0, max = 0, mid = (rows - 1) / 2;
  for (r = 0; r < rows; r++) if (tot[r] > max || (tot[r] === max && Math.abs(r - mid) < Math.abs(poc - mid))) { max = tot[r]; poc = r; }
  return hsValueArea({ lo: lo, hi: hi, step: step, rows: rows, up: tot, dn: dn, tot: tot, max: max, total: total, poc: poc, slots: lets }, vaPct);
}

// ======================================================================================================================
// 1c. The sums behind block A of library 1.11.0 (December 2026)
// ======================================================================================================================
// As in 1b: lists in, lists out, null where there is no figure.

// How many bars back an average of n bars reaches: all of them for the ones that never forget.
function ecvMaBack(s, n) { return s.ma === "sma" || s.ma === "wma" ? n - 1 : "all"; }
// Moving averages of c, one for each length.
function ecvMaLines(s, c, lens, line, R) {
  for (var k = 0; k < lens.length; k++) line(hsMA(s.ma, c, lens[k]), "ma" + (k + 1), { lab: "svLnAvg", labN: lens[k], ci: k });
  R.ncol = lens.length;
}
// Where a comes to stand over b (up) or under it (down), having stood on the other side; a bar on which they are equal
// belongs to the side before it.
function ecvCrosses(a, b) {
  var n = a.length, up = new Array(n), dn = new Array(n), side = 0, i;
  for (i = 0; i < n; i++) {
    up[i] = dn[i] = false;
    if (!hsOk(a[i]) || !hsOk(b[i]) || a[i] === b[i]) continue;
    var now = a[i] > b[i] ? 1 : -1;
    if (side && now !== side) { if (now > 0) up[i] = true; else dn[i] = true; }
    side = now;
  }
  return { up: up, down: dn };
}
// The longer intervals of the moving average of a longer interval: how long each is at the least, in ms.
var ECV_TF = { hour: 36e5, hours4: 144e5, day: ECV_DAY, week: 7 * ECV_DAY, month: 28 * ECV_DAY, quarter: 90 * ECV_DAY, year: 365 * ECV_DAY };
// The interval taken when it is left to the chart: some twenty of its bars or more on short ones, the next longer on long ones.
function ecvNextTf(D) { var d = D.step / ECV_DAY; return d < 0.0104 ? "hour" : d < 0.0416 ? "hours4" : d < 0.9 ? "day" : d < 4 ? "week" : d < 20 ? "month" : d < 80 ? "quarter" : "year"; }
// A number for the longer interval each bar stands in, by the clock and calendar of the chart (P, as in ecvPeriods).
function ecvTfIds(P, n, tf) {
  if (tf !== "hour" && tf !== "hours4") return ecvPeriods(P, n, tf);
  var out = new Array(n), h = tf === "hour" ? 1 : 4;
  for (var i = 0; i < n; i++) out[i] = P.day[i] * 24 / h + Math.floor(P.hh[i] / h);
  return out;
}
// f of the longer bars' last prices, and for each bar the figure of the last longer bar that was over before it: what
// was known then, so a line in the past never changes.
function ecvLonger(v, ids, f) {
  var n = v.length, last = [], at = new Array(n), m = -1, was = null, out = hsNulls(n), i;
  for (i = 0; i < n; i++) {
    if (hsOk(v[i])) { if (ids[i] !== was) { was = ids[i]; m++; } last[m] = v[i]; }
    at[i] = hsOk(v[i]) ? m : -1;
  }
  var x = f(last);
  for (i = 0; i < n; i++) if (at[i] > 0) out[i] = x[at[i] - 1];
  return out;
}
// Weighted close: (high + low + twice the close) / 4.
function ecvWClose(S) { return hsZip(hsSource(S, "hl2"), S.c, function (m, c) { return (m + c) / 2; }); }
// Average day range: the mean of high - low over n bars; on bars shorter than a day (day: each bar's day) over the last n
// days that were over. pct: how far, in per cent, the high is above the low.
function ecvADR(S, day, n, pct) {
  var H = hsHi(S), L = hsLo(S), of = function (h, l) { return pct ? (l > 0 ? 100 * (h / l - 1) : null) : h - l; };
  if (!day) return hsSMA(hsZip(H, L, of), n);
  var hi = [], lo = [], at = new Array(S.n), m = -1, was = null, out = hsNulls(S.n), i, r = [];
  for (i = 0; i < S.n; i++) {
    at[i] = -1;
    if (!hsOk(H[i]) || !hsOk(L[i])) continue;
    if (day[i] !== was) { was = day[i]; m++; hi[m] = H[i]; lo[m] = L[i]; }
    else { if (H[i] > hi[m]) hi[m] = H[i]; if (L[i] < lo[m]) lo[m] = L[i]; }
    at[i] = m;
  }
  for (i = 0; i <= m; i++) r.push(of(hi[i], lo[i]));
  r = hsSMA(r, n);
  for (i = 0; i < S.n; i++) if (at[i] > 0) out[i] = r[at[i] - 1];
  return out;
}
// Volatility stop (Wilder's volatility system, 1978): mult average true ranges under the highest close since the stop
// last turned to a long position, or over the lowest close since it turned to a short one; it turns when a close crosses
// the stop of the bar before. The first side is long unless the close is under the first one there was.
function ecvVolStop(S, n, mult) {
  var atr = hsRMA(hsTrueRange(S), n), C = S.c, stop = hsNulls(S.n), side = hsNulls(S.n), long = null, best = 0, prev = null, first = null;
  for (var i = 0; i < S.n; i++) {
    if (!hsOk(C[i])) continue;
    if (first === null) first = C[i];
    if (!hsOk(atr[i])) continue;
    if (long === null) { long = C[i] >= first; best = C[i]; }
    else if (long ? C[i] < prev : C[i] > prev) { long = !long; best = C[i]; }
    else best = long ? Math.max(best, C[i]) : Math.min(best, C[i]);
    prev = stop[i] = long ? best - mult * atr[i] : best + mult * atr[i];
    side[i] = long;
  }
  return { stop: stop, long: side };
}
// Chop zone: the angle, in degrees, at which the EMA of n closes rises, its change of one bar measured against the typical
// price and the range of the last m bars (25 of the range's parts to its height).
function ecvChopZone(S, n, m) {
  var e = hsEMA(S.c, n), hi = hsMaxN(hsHi(S), m), lo = hsMinN(hsLo(S), m), t = hsSource(S, "hlc3"), out = hsNulls(S.n);
  for (var i = 1; i < S.n; i++) if (hsOk(e[i]) && hsOk(e[i - 1]) && hsOk(hi[i]) && hsOk(lo[i]) && t[i] > 0) out[i] = hi[i] > lo[i] ? Math.atan((e[i] - e[i - 1]) / t[i] * 25 * lo[i] / (hi[i] - lo[i])) * 180 / Math.PI : 0;
  return out;
}
// Its zones, as the histogram's colours (histCol): steep from 5 degrees, no trend under 0.71.
function ecvCzCol(a) { return !hsOk(a) || Math.abs(a) < 0.71 ? 4 : a > 0 ? (a >= 5 ? 0 : 1) : a <= -5 ? 2 : 3; }
// DeMark's projected range: from the period before (pid: the periods' numbers), x = high + low + close and once more the
// low when it closed under its open, the high when over, the close when neither; the range runs from x / 2 - high to
// x / 2 - low.
function ecvDeMark(S, pid) {
  var O = hsOp(S), H = hsHi(S), L = hsLo(S), C = S.c, hi = hsNulls(S.n), lo = hsNulls(S.n), o = null, h, l, c, was = null, a = null, b = null;
  for (var i = 0; i < S.n; i++) {
    if (pid[i] !== was) {
      a = b = null;
      if (o !== null) { var x = (h + l + c + (c < o ? l : c > o ? h : c)) / 2; a = x - l; b = x - h; }
      was = pid[i]; o = null;
    }
    hi[i] = a; lo[i] = b;
    if (!(hsOk(O[i]) && hsOk(H[i]) && hsOk(L[i]) && hsOk(C[i]))) continue;
    if (o === null) { o = O[i]; h = H[i]; l = L[i]; } else { if (H[i] > h) h = H[i]; if (L[i] < l) l = L[i]; }
    c = C[i];
  }
  return { hi: hi, lo: lo };
}
// Fair value gaps: three bars of which the first and the third leave a space between them that only the middle one
// traded in. up: the third's low is over the first's high; else its high is under the first's low. Each: { up, i0: the
// middle bar, at: the third, at whose close the gap is known, hi, lo, end: the first later bar that trades through all of
// it, or -1 }. least: the smallest one kept, in per cent of its lower price. In the order they formed.
function ecvGaps(S, least) {
  var H = hsHi(S), L = hsLo(S), out = [], open = [[], []], i, k;
  // The open ones of each side by the price that would fill them, the next to be filled last.
  function add(g) { var a = open[g.up ? 1 : 0], q = a.length; while (q && (g.up ? a[q - 1].lo > g.lo : a[q - 1].hi < g.hi)) q--; a.splice(q, 0, g); out.push(g); }
  for (i = 0; i < S.n; i++) {
    if (!hsOk(H[i]) || !hsOk(L[i])) continue;
    for (k = open[1]; k.length && L[i] <= k[k.length - 1].lo;) k.pop().end = i;
    for (k = open[0]; k.length && H[i] >= k[k.length - 1].hi;) k.pop().end = i;
    if (i < 2 || !hsOk(H[i - 1]) || !hsOk(H[i - 2]) || !hsOk(L[i - 2])) continue;
    var up = L[i] > H[i - 2], lo = up ? H[i - 2] : H[i], hi = up ? L[i] : L[i - 2];
    if (hi > lo && (lo <= 0 || 100 * (hi / lo - 1) >= least)) add({ up: up, i0: i - 1, at: i, hi: hi, lo: lo, end: -1 });
  }
  return out;
}
// The turns of a list: bars whose value is over (sgn 1) or under (sgn -1) those of the a bars before and not under (over)
// those of the b bars after. A turn is known b bars later.
function ecvTurns(v, a, b, sgn) {
  var out = [], i, j;
  for (i = a; i < v.length - b; i++) {
    if (!hsOk(v[i])) continue;
    for (j = i + 1; j <= i + b; j++) if (!hsOk(v[j]) || sgn * (v[j] - v[i]) > 0) break;
    if (j <= i + b) continue;
    for (j = i - 1; j >= i - a; j--) if (!hsOk(v[j]) || sgn * (v[j] - v[i]) >= 0) break;
    if (j < i - a) out.push(i);
  }
  return out;
}
// Order blocks: when a close first goes over the last swing high (a bar higher than the n on each side), the bar with the
// lowest low from the swing up to that close is a bullish block, from its high to its low; under the last swing low, the
// bar with the highest high a bearish one. A swing makes one block. Each as a gap: at: the bar whose close broke the
// swing, end: the first later bar to close through the block.
function ecvBlocks(S, n) {
  var H = hsHi(S), L = hsLo(S), C = S.c, hs = ecvTurns(H, n, n, 1), ls = ecvTurns(L, n, n, -1), a = 0, b = 0, sh = -1, sl = -1, out = [], open = [[], []], i, k, j;
  function add(g) { var q = open[g.up ? 1 : 0], x = q.length; while (x && (g.up ? q[x - 1].lo > g.lo : q[x - 1].hi < g.hi)) x--; q.splice(x, 0, g); out.push(g); }
  for (i = 0; i < S.n; i++) {
    while (a < hs.length && hs[a] + n <= i) sh = hs[a++];
    while (b < ls.length && ls[b] + n <= i) sl = ls[b++];
    if (!hsOk(C[i])) continue;
    for (k = open[1]; k.length && C[i] < k[k.length - 1].lo;) k.pop().end = i;
    for (k = open[0]; k.length && C[i] > k[k.length - 1].hi;) k.pop().end = i;
    if (sh >= 0 && C[i] > H[sh]) {
      for (k = sh, j = sh + 1; j < i; j++) if (hsOk(L[j]) && L[j] <= L[k]) k = j;
      add({ up: true, i0: k, at: i, hi: H[k], lo: L[k], end: -1 }); sh = -1;
    }
    if (sl >= 0 && C[i] < L[sl]) {
      for (k = sl, j = sl + 1; j < i; j++) if (hsOk(H[j]) && H[j] >= H[k]) k = j;
      add({ up: false, i0: k, at: i, hi: H[k], lo: L[k], end: -1 }); sl = -1;
    }
  }
  return out;
}
// Gaps or blocks as what the chart draws (R.boxes) and says. all: the ended ones too; most: only the newest so many of
// each side. The two lines carry the sides' names and colours, and at the bar on which one is known its nearer edge.
function ecvBoxes(R, line, S, list, all, most, labs) {
  var up = hsNulls(S.n), dn = hsNulls(S.n), left = [most, most], keep = [], k;
  for (k = list.length - 1; k >= 0; k--) {
    var g = list[k], q = g.up ? 1 : 0;
    if ((!all && g.end >= 0) || left[q] <= 0) continue;
    left[q]--; keep.push(g);
    if (g.up) up[g.at] = g.hi; else dn[g.at] = g.lo;
  }
  keep.reverse();
  line(up, "bull", { lab: labs[0], role: "rise", hide: true, nolg: true, noscale: true, ax: "box" });
  line(dn, "bear", { lab: labs[1], role: "fall", hide: true, nolg: true, noscale: true, ax: "box" });
  R.boxes = keep;
  // The newest that stood at bar i.
  R.text = function (i, it, W, fmt) {
    var lo = 0, hi = keep.length;
    while (lo < hi) { var m = (lo + hi) >> 1; if (keep[m].at <= i) lo = m + 1; else hi = m; }
    for (var j = lo - 1; j >= 0 && j > lo - 200; j--) if (keep[j].end < 0 || keep[j].end > i) return W[labs[keep[j].up ? 0 : 1]] + " " + fmt(keep[j].lo) + " \u2013 " + fmt(keep[j].hi);
    return "";
  };
}
// Divergences between the prices and an oscillator r, read at r's turns (a bars before, b after), each against the turn of
// its kind before it, least to most bars away. bull: the lows fell and r's did not; bear: the highs rose and r's did not;
// hbull, hbear, the hidden ones: r's low fell and the price's did not, r's high rose and the price's did not. Lists of
// [first bar, second bar]; one is known b bars after its second.
function ecvDiverge(r, lows, highs, a, b, least, most) {
  var x = { bull: [], bear: [], hbull: [], hbear: [], late: b };
  function side(t, p, sgn, reg, hid) {
    for (var k = 1; k < t.length; k++) {
      var i = t[k - 1], j = t[k], dp = sgn * (p[j] - p[i]), dr = sgn * (r[j] - r[i]);
      if (j - i < least || j - i > most || !hsOk(p[i]) || !hsOk(p[j])) continue;
      if (dp > 0 && dr < 0) reg.push([i, j]); else if (dp < 0 && dr > 0) hid.push([i, j]);
    }
  }
  side(ecvTurns(r, a, b, -1), lows, -1, x.bull, x.hbull);
  side(ecvTurns(r, a, b, 1), highs, 1, x.bear, x.hbear);
  return x;
}
// Straight lines between the pairs' values of r, null elsewhere.
function ecvJoin(r, pairs) {
  var out = hsNulls(r.length);
  for (var k = 0; k < pairs.length; k++) for (var i = pairs[k][0], j = pairs[k][1], q = i; q <= j; q++) out[q] = r[i] + (r[j] - r[i]) * (q - i) / (j - i);
  return out;
}
// The name of the divergence that ends at bar i.
function ecvDivText(x, hidden) {
  var at = {}, put = function (list, w) { for (var k = 0; k < list.length; k++) at[list[k][1]] = w; };
  if (hidden) { put(x.hbull, "svLnBullHid"); put(x.hbear, "svLnBearHid"); }
  put(x.bull, "svLnBullDiv"); put(x.bear, "svLnBearDiv");
  return function (i, it, W) { return at[i] ? W[at[i]] : ""; };
}
// Binary wave: four questions, each 1 for yes, -1 for no and 0 for neither, added up: is the price over its average of n
// bars, the MACD over its signal, the change over roc bars over 0, the raw stochastic of st bars over 50?
function ecvBinWave(S, c, n, fast, slow, sig, roc, st) {
  var a = ecvLess(c, hsSMA(c, n)), h = hsMACD(c, fast, slow, sig).hist, m = hsMom(c, roc), k = hsStochRaw(c, hsHi(S), hsLo(S), st), out = hsNulls(S.n);
  function vote(x) { return x > 0 ? 1 : x < 0 ? -1 : 0; }
  for (var i = 0; i < S.n; i++) if (hsOk(a[i]) && hsOk(h[i]) && hsOk(m[i]) && hsOk(k[i])) out[i] = vote(a[i]) + vote(h[i]) + vote(m[i]) + vote(k[i] - 50);
  return out;
}
// Of the last n bars, those that closed over their open to those that closed under it (their number where none did).
function ecvAdvDec(S, n) {
  var O = hsOp(S), up = hsSumN(hsZip(S.c, O, function (c, o) { return c > o ? 1 : 0; }), n), dn = hsSumN(hsZip(S.c, O, function (c, o) { return c < o ? 1 : 0; }), n);
  return hsZip(up, dn, function (u, d) { return d === 0 ? u : u / d; });
}
// Volume delta, estimated from the bar: bought less sold volume. body: all bought where it closed at or over its open, else
// all sold; otherwise shared out by where the close stands between the low (all sold) and the high (all bought).
function ecvVolDelta(S, body) {
  var O = hsOp(S), H = hsHi(S), L = hsLo(S), C = S.c, V = S.v, out = hsNulls(S.n);
  for (var i = 0; i < S.n; i++) if (hsOk(O[i]) && hsOk(H[i]) && hsOk(L[i]) && hsOk(C[i]) && hsOk(V[i])) out[i] = body ? (C[i] >= O[i] ? V[i] : -V[i]) : H[i] > L[i] ? V[i] * (2 * C[i] - H[i] - L[i]) / (H[i] - L[i]) : 0;
  return out;
}
// The values added up, from nothing again in each period (pid; never without it).
function ecvRunning(v, pid) {
  var out = hsNulls(v.length), sum = 0, was = null;
  for (var i = 0; i < v.length; i++) { if (pid && pid[i] !== was) { was = pid[i]; sum = 0; } if (hsOk(v[i])) out[i] = sum += v[i]; }
  return out;
}
// Net volume: the bar's volume, less than nothing where it closed under the bar before, 0 where it closed the same.
function ecvNetVol(S) {
  var m = hsMom(S.c, 1);
  return hsZip(m, S.v, function (d, v) { return d > 0 ? v : d < 0 ? -v : 0; });
}
// For the volumes' colours (histCol): at least as much as the bar before, less, or no bar before.
function ecvMoreThan(v) { return v.map(function (x, i) { return !i || !hsOk(x) || !hsOk(v[i - 1]) ? 4 : x >= v[i - 1] ? 0 : 2; }); }
// The compared market an indicator was told to read, or null.
function ecvOther(s, S, env) { var m = (env.cmp ? env.cmp() : [])[s.cmpN - 1]; return m && m.a && m.a.length === S.n ? m : null; }
// A list of any kind (the compared markets are columns) as logarithms.
function ecvLogs(v) { var out = hsNulls(v.length); for (var i = 0; i < v.length; i++) if (hsOk(v[i]) && v[i] > 0) out[i] = Math.log(v[i]); return out; }
// Beta: how much a moves for each move of b: the covariance of their changes from bar to bar over the last n, over the
// variance of b's.
function ecvBeta(a, b, n) {
  var out = hsNulls(a.length), x = hsROC(a, 1), y = hsROC(b, 1), i, j;
  if (hsWhole(n) && n > 1) for (i = n; i < a.length; i++) {
    var mx = 0, my = 0, xy = 0, yy = 0;
    for (j = i - n + 1; j <= i; j++) { if (x[j] === null || y[j] === null) break; mx += x[j]; my += y[j]; }
    if (j <= i) continue;
    mx /= n; my /= n;
    for (j = i - n + 1; j <= i; j++) { xy += (x[j] - mx) * (y[j] - my); yy += (y[j] - my) * (y[j] - my); }
    if (yy > 0) out[i] = xy / yy;
  }
  return out;
}
// ---- end of 1c ----

// ======================================================================================================================
// 1d. The sums behind block B of library 1.11.0 (December 2026)
// ======================================================================================================================
// As in 1b.

// The value r bars before each bar; how far, in per cent, each value is over that one.
function ecvBefore(v, r) { return hsNulls(Math.min(r, v.length)).concat(Array.prototype.slice.call(v, 0, Math.max(0, v.length - r))); }
function ecvPctOver(v, r) { return hsZip(v, ecvBefore(v, r), function (a, b) { return 100 * (a / b - 1); }); }
// The sum of the last n values, added up afresh for each bar, so that a sum of noughts is exactly 0.
function ecvSums(v, n) {
  var out = hsNulls(v.length), run = 0, i, j, s;
  if (hsWhole(n)) for (i = 0; i < v.length; i++) {
    run = hsOk(v[i]) ? run + 1 : 0;
    if (run < n) continue;
    for (s = 0, j = i - n + 1; j <= i; j++) s += v[j];
    out[i] = s;
  }
  return out;
}
// For each bar, whether the last n values are all the same (their mean, rounded, can differ from them by a hair).
function ecvStill(v, n) {
  var out = [], run = 0;
  for (var i = 0; i < v.length; i++) { run = !hsOk(v[i]) ? 0 : i > 0 && v[i] === v[i - 1] ? run + 1 : 1; out.push(run >= n); }
  return out;
}
// Hamming average: the last n values weighted by Hamming's window, 0.54 - 0.46 cos(2 pi k / (n - 1)).
function ecvHamming(v, n) {
  var out = hsNulls(v.length), w = [], sum = 0, run = 0, i, k, s;
  if (!hsWhole(n) || n < 2) return out;
  for (k = 0; k < n; k++) { w.push(0.54 - 0.46 * Math.cos(2 * Math.PI * k / (n - 1))); sum += w[k]; }
  for (i = 0; i < v.length; i++) {
    run = hsOk(v[i]) ? run + 1 : 0;
    if (run < n) continue;
    for (s = 0, k = 0; k < n; k++) s += w[k] * v[i - n + 1 + k];
    out[i] = s / sum;
  }
  return out;
}
// The least-squares line of the last n values with how well it fits: end and slope as in ecvLinRegs; err: the sum of the
// squared distances from the line; all: that from the mean, 0 where the values are all the same.
function ecvFit(v, n) {
  var x = ecvLinRegs(v, n), still = ecvStill(v, n), err = hsNulls(v.length), all = hsNulls(v.length), mid = (n - 1) / 2, i, j;
  for (i = 0; i < v.length; i++) {
    if (x.end[i] === null) continue;
    if (still[i]) { err[i] = 0; all[i] = 0; continue; }
    var mean = x.end[i] - x.slope[i] * mid, e = 0, a = 0;
    for (j = 0; j < n; j++) { var d = v[i - j] - mean, r = d - x.slope[i] * (mid - j); e += r * r; a += d * d; }
    err[i] = e; all[i] = a;
  }
  return { end: x.end, slope: x.slope, err: err, all: all };
}
// Time series forecast: that line, one bar on.
function ecvTSF(v, n) { var x = ecvLinRegs(v, n); return hsZip(x.end, x.slope, function (a, b) { return a + b; }); }
// The standard error of that line (fit: its ecvFit(), where it is there already): the root of the squared distances' sum over n - 2.
function ecvStdErr(v, n, fit) { return (fit || ecvFit(v, n)).err.map(function (e) { return e === null || !(n > 2) ? null : Math.sqrt(e / (n - 2)); }); }
// Standard error bands (Andersen): the line's end averaged over m bars, and k of its standard errors, averaged too.
function ecvStdErrBands(v, n, k, m) { var x = ecvFit(v, n); return { mid: hsSMA(x.end, m), off: ecvTimes(hsSMA(ecvStdErr(v, n, x), m), k) }; }
// How much of the values' movement the line explains, 0 to 1; null where they did not move.
function ecvRSquared(v, n) { var x = ecvFit(v, n); return hsZip(x.err, x.all, function (e, a) { return a === 0 ? null : Math.max(0, 1 - e / a); }); }
// Pearson's correlation of the last n values with the bars' numbers, -1 to 1; null where they did not move.
function ecvTrendStr(v, n) {
  var x = ecvFit(v, n), sxx = n * (n * n - 1) / 12;
  return hsZip(x.slope, x.all, function (b, a) { return a === 0 ? null : Math.max(-1, Math.min(1, b * Math.sqrt(sxx / a))); });
}
// Chande forecast oscillator: how far, in per cent of the price, it is from the line's end.
function ecvCFO(v, n) { return hsZip(v, ecvLinRegs(v, n).end, function (a, b) { return 100 * (a - b) / a; }); }
// Chaikin volatility: how much the EMA of the bars' ranges grew in r bars, in per cent.
function ecvChaikinVol(S, n, r) { return ecvPctOver(hsEMA(ecvLess(hsHi(S), hsLo(S)), n), r); }
// Garman-Klass volatility: from each bar's range and body, a year's in per cent (per: the bars in a year).
function ecvGarmanKlass(S, n, per) {
  var H = hsHi(S), L = hsLo(S), O = hsOp(S), v = hsNulls(S.n);
  for (var i = 0; i < S.n; i++) if (H[i] > 0 && L[i] > 0 && O[i] > 0 && S.c[i] > 0) {
    var r = Math.log(H[i] / L[i]), b = Math.log(S.c[i] / O[i]), g = 0.5 * r * r - (2 * Math.LN2 - 1) * b * b;
    if (hsOk(g)) v[i] = g;
  }
  return hsSMA(v, n).map(function (m) { return m === null ? null : 100 * Math.sqrt(Math.max(0, m) * per); });
}
// Volatility about zero: the root of the mean squared log change, a year's in per cent.
function ecvZeroVol(v, n, per) {
  var q = hsNulls(v.length);
  for (var i = 1; i < v.length; i++) if (hsOk(v[i]) && hsOk(v[i - 1]) && v[i] > 0 && v[i - 1] > 0) { var r = Math.log(v[i] / v[i - 1]); q[i] = r * r; }
  return hsSMA(q, n).map(function (m) { return m === null ? null : 100 * Math.sqrt(m * per); });
}
// Ulcer index (Martin): the root of the mean squared fall, in per cent, from the highest of n bars.
function ecvUlcer(v, n) {
  var q = hsZip(v, hsMaxN(v, n), function (a, h) { var d = 100 * (a / h - 1); return d * d; });
  return hsSMA(q, n).map(function (m) { return m === null ? null : Math.sqrt(m); });
}
// ATR trailing stop: mult average true ranges from the price, moved only the price's way until the price crosses it.
// It starts under the price, as that of a long position.
function ecvAtrStop(S, v, n, mult) {
  var atr = hsRMA(hsTrueRange(S), n), stop = hsNulls(v.length), long = hsNulls(v.length), was = null, pv = null;
  for (var i = 0; i < v.length; i++) {
    if (!hsOk(v[i])) continue;
    if (atr[i] !== null) {
      var x = v[i], loss = mult * atr[i];
      if (was === null) was = x - loss;
      else if (x > was && pv > was) was = Math.max(was, x - loss);
      else if (x < was && pv < was) was = Math.min(was, x + loss);
      else was = x > was ? x - loss : x + loss;
      stop[i] = was; long[i] = x > was;
    }
    pv = v[i];
  }
  return { stop: stop, long: long };
}
// Vertical horizontal filter (White): the span of the last n values against the way walked in n bars.
function ecvVHF(v, n) {
  var x = ecvUpDown(v), way = ecvSums(hsZip(x.up, x.dn, function (u, d) { return u + d; }), n);
  return hsZip(hsZip(hsMaxN(v, n), hsMinN(v, n), function (h, l) { return h - l; }), way, function (a, b) { return a / b; });
}
// Random walk index (Poulos): the largest, over 2 to n bars, of the way made up (hi) and down (lo) against what a random
// walk would make: the mean true range of the bars before this one times the root of their number. A length whose bars
// had no range is passed over.
function ecvRWI(S, n) {
  var H = hsHi(S), L = hsLo(S), tr = hsTrueRange(S), hi = hsNulls(S.n), lo = hsNulls(S.n), root = [], run = 0, i, k;
  if (!hsWhole(n) || n < 2) return { hi: hi, lo: lo };
  for (k = 0; k <= n; k++) root.push(Math.sqrt(k));
  for (i = 0; i < S.n; i++) {
    run = tr[i] === null ? 0 : run + 1;
    if (run <= n) continue;
    var sum = tr[i - 1], a = -Infinity, b = -Infinity;
    for (k = 2; k <= n; k++) {
      sum += tr[i - k];
      if (sum === 0) continue;
      var w = sum / k * root[k], u = (H[i] - L[i - k]) / w, d = (H[i - k] - L[i]) / w;
      if (u > a) a = u;
      if (d > b) b = d;
    }
    if (hsOk(a)) { hi[i] = a; lo[i] = b; }
  }
  return { hi: hi, lo: lo };
}
// Accumulative swing index (Wilder): the running sum of each bar's swing, -100 to 100 at the limit move; 0 on the first bar.
function ecvASI(S, limit) {
  var H = hsHi(S), L = hsLo(S), O = hsOp(S), C = S.c, out = hsNulls(S.n), tot = 0, pc = null, po = null;
  for (var i = 0; i < S.n; i++) {
    if (!(hsOk(H[i]) && hsOk(L[i]) && hsOk(O[i]) && hsOk(C[i]))) continue;
    if (pc !== null) {
      var a = Math.abs(H[i] - pc), b = Math.abs(L[i] - pc), r = H[i] - L[i], q = 0.25 * Math.abs(pc - po);
      var R = (a >= b && a >= r ? a - 0.5 * b : b >= a && b >= r ? b - 0.5 * a : r) + q;
      if (R > 0) tot += 50 * (C[i] - pc + 0.5 * (C[i] - O[i]) + 0.25 * (pc - po)) / R * Math.max(a, b) / limit;
    }
    out[i] = tot; pc = C[i]; po = O[i];
  }
  return out;
}
// One pass of the Schaff trend cycle: where v is between the lowest and highest of n bars (0 to 100; as before where they
// are the same), smoothed by a half.
function ecvHalfStoch(v, n) {
  var hi = hsMaxN(v, n), lo = hsMinN(v, n), out = hsNulls(v.length), raw = null, f = null;
  for (var i = 0; i < v.length; i++) {
    if (hi[i] === null || lo[i] === null) continue;
    if (hi[i] > lo[i]) raw = 100 * ((v[i] - lo[i]) / (hi[i] - lo[i]));
    if (raw === null) continue;
    f = f === null ? raw : f + 0.5 * (raw - f);
    out[i] = f;
  }
  return out;
}
// Schaff trend cycle: the MACD line put through that twice.
function ecvSTC(v, fast, slow, cyc) { return ecvHalfStoch(ecvHalfStoch(ecvLess(hsEMA(v, fast), hsEMA(v, slow)), cyc), cyc); }
// Relative momentum index (Altman): an RSI of the changes over m bars.
function ecvRMI(v, n, m) {
  var d = ecvLess(v, ecvBefore(v, m)), part = function (k) { return hsRMA(d.map(function (x) { return x === null ? null : Math.max(0, k * x); }), n); };
  return hsZip(part(1), part(-1), function (u, w) { return w === 0 ? 100 : 100 - 100 / (1 + u / w); });
}
// Stochastic momentum index (Blau): how far the close is from the middle of n bars' range, against half that range, both
// smoothed twice (EMA of m); and its signal.
function ecvSMI(S, n, m, sig) {
  var hh = hsMaxN(hsHi(S), n), ll = hsMinN(hsLo(S), n), off = hsNulls(S.n), span = hsNulls(S.n);
  for (var i = 0; i < S.n; i++) if (hh[i] !== null && ll[i] !== null && hsOk(S.c[i])) { off[i] = S.c[i] - (hh[i] + ll[i]) / 2; span[i] = hh[i] - ll[i]; }
  var x = hsZip(hsEMA(hsEMA(off, m), m), hsEMA(hsEMA(span, m), m), function (a, b) { return b === 0 ? 0 : 100 * a / (0.5 * b); });
  return { smi: x, signal: hsEMA(x, sig) };
}
// Disparity: how far a value is from its average, in per cent of it or in price.
function ecvDisparity(v, avg, pct) { return pct ? hsZip(v, avg, function (a, b) { return 100 * (a / b - 1); }) : ecvLess(v, avg); }
// Rank correlation index: Spearman's correlation of the last n values with their order in time, in per cent. rank: twice
// each value's rank among the n (a ring; equal values share the mean rank), kept up as one value goes and one comes. The
// correlation is taken in full: the short formula, 1 - 6 sum d^2 / (n^3 - n), gives 50 for a price that never moves. That is 0 here.
function ecvRCI(v, n) {
  var out = hsNulls(v.length), rank = [], run = 0, full = (n * n * n - n) / 3, i, j;
  if (!hsWhole(n) || n < 2) return out;
  for (i = 0; i < v.length; i++) {
    if (!hsOk(v[i])) { run = 0; continue; }
    var x = v[i], old = run >= n, gone = old ? v[i - n] : 0, mine = 2, s = 0, own = 0;
    run++;
    for (j = i - Math.min(run, n) + 1; j < i; j++) {
      var y = v[j], at = j % n;
      if (old) rank[at] -= y > gone ? 2 : y === gone ? 1 : 0;
      if (y > x) rank[at] += 2; else if (y < x) mine += 2; else { rank[at]++; mine++; }
    }
    rank[i % n] = mine;
    if (run < n) continue;
    for (j = 0; j < n; j++) { var r = rank[(i - n + 1 + j) % n], d = r - 2 * (j + 1); s += d * d; own += (r - n - 1) * (r - n - 1); }
    out[i] = own ? 100 * (own + full - s) / (2 * Math.sqrt(own * full)) : 0;
  }
  return out;
}
// Qstick (Chande): the average of the bars' bodies.
function ecvQstick(S, n) { return hsSMA(ecvLess(S.c, hsOp(S)), n); }
// Pretty good oscillator (Johnson): how many average true ranges the close is from its average.
function ecvPGO(S, n) { return hsZip(ecvLess(S.c, hsSMA(S.c, n)), hsEMA(hsTrueRange(S), n), function (a, b) { return a / b; }); }
// Z-score: how many standard deviations a value is from the mean of the last n; 0 where they are all the same.
function ecvZScore(v, n) {
  var out = hsNulls(v.length), s, mean = hsSMA(v, n), still = ecvStill(v, n), i, j;
  for (i = 0; i < v.length; i++) {
    if (mean[i] === null) continue;
    if (still[i]) { out[i] = 0; continue; }
    for (s = 0, j = i - n + 1; j <= i; j++) s += (v[j] - mean[i]) * (v[j] - mean[i]);
    if (s > 0) out[i] = (v[i] - mean[i]) / Math.sqrt(s / n);
  }
  return out;
}
// Psychological line: the share, in per cent, of the last n bars that closed over the bar before.
function ecvPsy(v, n) { return hsSumN(ecvUpDown(v).up.map(function (u) { return u === null ? null : u > 0 ? 1 : 0; }), n).map(function (k) { return k === null ? null : 100 * k / n; }); }
// New psychological line: rises and falls counted and weighed by how far they went, -100 to 100; 0 where nothing moved.
function ecvNewPsy(v, n) {
  var x = ecvUpDown(v), su = ecvSums(x.up, n), sd = ecvSums(x.dn, n), out = hsNulls(v.length), one = function (a) { return a === null ? null : a > 0 ? 1 : 0; };
  var cu = hsSumN(x.up.map(one), n), cd = hsSumN(x.dn.map(one), n);
  for (var i = 0; i < v.length; i++) if (su[i] !== null) out[i] = su[i] + sd[i] === 0 ? 0 : 100 * (cu[i] * su[i] - cd[i] * sd[i]) / ((su[i] + sd[i]) * n);
  return out;
}
// The A and B ratios (AR and BR): the way up against the way down over n bars, in per cent, from the open and from the
// close before.
function ecvABRatio(S, n) {
  var H = hsHi(S), L = hsLo(S), O = hsOp(S), C = S.c, a = hsNulls(S.n), b = hsNulls(S.n), ra = 0, rb = 0, i, j;
  if (hsWhole(n)) for (i = 0; i < S.n; i++) {
    var full = hsOk(H[i]) && hsOk(L[i]), u = 0, d = 0, up = 0, dn = 0;
    ra = full && hsOk(O[i]) ? ra + 1 : 0;
    rb = full && i > 0 && hsOk(C[i - 1]) ? rb + 1 : 0;
    if (ra >= n) { for (j = i - n + 1; j <= i; j++) { u += H[j] - O[j]; d += O[j] - L[j]; } if (d !== 0) a[i] = 100 * u / d; }
    if (rb >= n) { for (j = i - n + 1; j <= i; j++) { up += Math.max(0, H[j] - C[j - 1]); dn += Math.max(0, C[j - 1] - L[j]); } if (dn !== 0) b[i] = 100 * up / dn; }
  }
  return { a: a, b: b };
}
// Williams accumulation/distribution: the running sum of the way from the true low on a higher close, from the true high
// on a lower one.
function ecvWAD(S) {
  var H = hsHi(S), L = hsLo(S), C = S.c, out = hsNulls(S.n), tot = 0, pc = null;
  for (var i = 0; i < S.n; i++) {
    if (!(hsOk(H[i]) && hsOk(L[i]) && hsOk(C[i]))) continue;
    if (pc !== null) tot += C[i] > pc ? C[i] - Math.min(pc, L[i]) : C[i] < pc ? C[i] - Math.max(pc, H[i]) : 0;
    out[i] = tot; pc = C[i];
  }
  return out;
}
// Negative and positive volume index (Dysart, Fosback): from 1000 on, moved with the price only on bars whose volume is
// under (dir -1) or over (dir 1) that of the bar before.
function ecvVolIndex(S, dir) {
  var out = hsNulls(S.n), V = S.v || [], x = 1000, p = -1;
  for (var i = 0; i < S.n; i++) {
    if (!hsOk(S.c[i])) continue;
    if (p >= 0 && hsOk(V[i]) && hsOk(V[p]) && S.c[p] !== 0 && dir * (V[i] - V[p]) > 0) x *= S.c[i] / S.c[p];
    out[i] = x; p = i;
  }
  return out;
}
// Volume ratio: the volume of the bars that rose against that of those that fell, in per cent; half of an unchanged bar's
// goes to each.
function ecvVolRatio(S, n) {
  var x = ecvUpDown(S.c), V = S.v || hsNulls(S.n);
  function part(a, b) { return ecvSums(hsZip(ecvLess(a, b), V, function (d, q) { return d > 0 ? q : d < 0 ? 0 : q / 2; }), n); }
  return hsZip(part(x.up, x.dn), part(x.dn, x.up), function (a, b) { return 100 * a / b; });
}
// Turnover: price times volume; col: 0 where the close is over the one before, 2 where it is under, else 4.
function ecvTurnover(S) {
  var x = ecvUpDown(S.c);
  return { v: hsZip(S.c, S.v || hsNulls(S.n), function (c, q) { return c * q; }), col: x.up.map(function (u, i) { return u > 0 ? 0 : x.dn[i] > 0 ? 2 : 4; }) };
}
// ---- end of 1d ----

// ======================================================================================================================
// 2. Words
// ======================================================================================================================
// [key, English, note for translators]; they join the engine's list (EC_WORDS), and the site's translations reach the
// chart the same way (public/charts.js has one _t() call for each).
var ECV_NAMES = [
  ["smma", "Smoothed moving average (SMMA, RMA)", "SMMA"], ["dema", "Double exponential moving average", "DEMA"], ["tema", "Triple exponential moving average", "TEMA"],
  ["kama", "Kaufman adaptive moving average", "KAMA"], ["alma", "Arnaud Legoux moving average", "ALMA"], ["mcginley", "McGinley Dynamic", "MGD"],
  ["ribbon", "Moving average ribbon", "Ribbon"], ["pctb", "Bollinger %B", "%B"], ["bbw", "Bollinger bandwidth", "BBW"], ["stdev", "Standard deviation", "StDev"],
  ["hv", "Historical volatility", "HV"], ["chandelier", "Chandelier exit (ATR trailing stop)", "CE"], ["aroon", "Aroon", "Aroon"], ["aroonosc", "Aroon oscillator", "Aroon Osc"],
  ["vortex", "Vortex indicator", "VI"], ["chop", "Choppiness index", "CHOP"], ["dpo", "Detrended price oscillator", "DPO"], ["zigzag", "ZigZag", "ZigZag"],
  ["fractals", "Williams fractals", "Fractals"], ["pivots", "Pivot points", "Pivots"], ["hilo52", "52-week high and low", "52W"], ["ppo", "Percentage price oscillator", "PPO"],
  ["tsi", "True strength index", "TSI"], ["uo", "Ultimate oscillator", "UO"], ["crsi", "Connors RSI", "CRSI"], ["fisher", "Fisher transform", "Fisher"],
  ["coppock", "Coppock curve", "Coppock"], ["kst", "Know sure thing (KST)", "KST"], ["elder", "Elder ray (bull and bear power)", "Elder"], ["force", "Force index", "FI"],
  ["eom", "Ease of movement", "EOM"], ["ad", "Accumulation/distribution", "A/D"], ["chaikin", "Chaikin oscillator", "CHO"], ["klinger", "Klinger volume oscillator", "KVO"],
  ["pvt", "Price volume trend", "PVT"], ["relvol", "Relative volume", "RVOL"], ["vwap", "VWAP (volume-weighted average price)", "VWAP"], ["avwap", "Anchored VWAP", "AVWAP"],
  ["vpvr", "Volume profile, visible range", "VP"], ["vpfr", "Volume profile, fixed range", "VPFR"], ["patterns", "Candlestick patterns", "Patterns"],
  ["svp", "Session volume profile", "SVP"], ["tpo", "Market profile (time price opportunity)", "TPO"], ["volosc", "Volume oscillator", "VO"], ["bop", "Balance of power", "BOP"],
  ["alligator", "Williams Alligator", "Alligator"], ["guppy", "Guppy multiple moving averages", "GMMA"], ["envelope", "Envelopes", "Env"], ["atrband", "ATR bands", "ATRB"], ["cksp", "Chande Kroll stop", "CKS"],
  ["impulse", "Elder impulse", "Impulse"], ["lsma", "Least squares moving average", "LSMA"], ["lrslope", "Linear regression slope", "LRS"], ["cmo", "Chande momentum oscillator", "CMO"], ["kdj", "KDJ (stochastic with a J line)", "KDJ"],
  ["rvgi", "Relative vigor index", "RVGI"], ["rvi", "Relative volatility index", "RVI"], ["smii", "SMI ergodic oscillator", "SMIO"], ["ac", "Accelerator oscillator", "AC"],
  ["corr", "Correlation coefficient", "CC"], ["massi", "Mass index", "MI"],
  // library 1.11.0
  ["macross", "Moving average cross", "MA Cross"], ["mapair", "Two moving averages (double MA)", "2 MA"], ["matrio", "Three moving averages (triple MA)", "3 MA"], ["machan", "Moving average channel", "MAC"],
  ["mtfma", "Moving average of a longer interval", "MTF MA"], ["avgprice", "Average price (OHLC/4)", "OHLC4"], ["medprice", "Median price (HL/2)", "HL2"], ["typprice", "Typical price (HLC/3)", "HLC3"],
  ["wclose", "Weighted close (HLCC/4)", "HLCC4"], ["hamma", "Hamming moving average", "Hamming"], ["tsf", "Time series forecast", "TSF"], ["adr", "Average day range", "ADR"],
  ["vstop", "Volatility stop (Wilder)", "VStop"], ["atrstop", "ATR trailing stop, from the close", "ATR Stop"], ["seb", "Standard error bands", "SEB"], ["stderr", "Standard error", "SE"], ["chvol", "Chaikin volatility", "CHV"],
  ["gkvol", "Garman-Klass volatility (O-H-L-C)", "GK"], ["zvol", "Zero-trend volatility (close to close)", "ZVol"], ["ulcer", "Ulcer index", "Ulcer"], ["truerange", "True range", "TR"],
  ["chopzone", "Chop zone", "CZ"], ["demark", "DeMark projected range", "DeMark"], ["vhf", "Vertical horizontal filter", "VHF"], ["rwi", "Random walk index", "RWI"], ["rsq", "R-squared", "R\u00b2"],
  ["trendstr", "Trend strength index", "TrendSI"], ["asi", "Accumulative swing index", "ASI"], ["rsidiv", "RSI divergence", "RSI Div"], ["rmi", "Relative momentum index", "RMI"],
  ["stc", "Schaff trend cycle", "STC"], ["smi", "Stochastic momentum index", "SMI"], ["apo", "Absolute price oscillator", "APO"], ["sroc", "Smoothed rate of change", "SROC"],
  ["sonar", "Sonar momentum", "Sonar"], ["dispar", "Disparity index (moving average deviation)", "Disparity"], ["cfo", "Chande forecast oscillator", "CFO"], ["rci", "Rank correlation index", "RCI"], ["pgo", "Pretty good oscillator", "PGO"], ["qstick", "Qstick", "Qstick"], ["zscore", "Z-score (sigma)", "Z"],
  ["psy", "Psychological line (majority rule)", "PSY"], ["npsy", "New psychological line", "NPSY"], ["abratio", "AB ratio", "AB"], ["advdecl", "Advance/decline of the bars", "Adv/Dec"],
  ["binwave", "Binary wave", "BW"], ["vroc", "Volume rate of change", "VROC"], ["volchg", "Volume change (more or less than the bar before)", "Vol \u00b1"], ["volratio", "Volume ratio (VR)", "VR"],
  ["netvol", "Net volume", "NV"], ["voldelta", "Volume delta (estimated)", "Delta"], ["turnover", "Trade value (price \u00d7 volume)", "Value"], ["wad", "Williams accumulation/distribution", "WAD"],
  ["nvi", "Negative volume index", "NVI"], ["pvi", "Positive volume index", "PVI"], ["spread", "Spread or ratio of two markets", "Spread"], ["corrlog", "Correlation of log prices", "CC log"], ["beta", "Beta against another market", "Beta"],
  ["fvg", "Fair value gaps", "FVG"], ["oblocks", "Order blocks", "OB"]
];
var ECV_WORDS = (function () {
  var out = [], k;
  for (k = 0; k < ECV_NAMES.length; k++) {
    out.push([ECV_NAMES[k][0], ECV_NAMES[k][1], "indicator name in the chart's menu of indicators"]);
    out.push([ECV_NAMES[k][0] + "S", ECV_NAMES[k][2], "short name of the indicator \u201c" + ECV_NAMES[k][1] + "\u201d in the chart's legend; an abbreviation traders know is best left as it is"]);
  }
  return out.concat([
    ["gPat", "Patterns", "heading of a group in the menu of indicators: candlestick patterns"],
    ["gStat", "Statistics", "heading of a group in the menu of indicators: Correlation coefficient, Mass index"],
    ["rfNoCmp", "Pick a market in the Compare menu first.", "why an indicator that compares two markets cannot be chosen or shows nothing; the menu is called 'Compare'"],
    // settings
    ["envPct", "Distance %", "the envelopes' setting: how far, in per cent, each line is from the average"],
    ["csQ", "Stop length", "the Chande Kroll stop's setting: over how many bars its second step looks"],
    ["tpoMin", "Minutes a letter", "the market profile's setting: how many minutes each letter stands for"],
    ["cmpN", "Compared market", "the correlation's setting: which of the markets in the Compare menu, by its number"],
    ["jawN", "Jaw length", "the Alligator's setting (its three lines are called jaw, teeth and lips)"], ["jawS", "Jaw offset", "the Alligator's setting: how many bars ahead the jaw line is drawn"],
    ["teethN", "Teeth length", "the Alligator's setting"], ["teethS", "Teeth offset", "the Alligator's setting: how many bars ahead the teeth line is drawn"],
    ["lipsN", "Lips length", "the Alligator's setting"], ["lipsS", "Lips offset", "the Alligator's setting: how many bars ahead the lips line is drawn"],
    ["svLnJaw", "Jaw", "name of the Alligator's slowest line"], ["svLnTeeth", "Teeth", "name of the Alligator's middle line"], ["svLnLips", "Lips", "name of the Alligator's fastest line"],
    ["svLnJ", "%J line", "name of the KDJ's third line"],
    ["svImpUp", "Rising", "the Elder impulse's word for a bar on which trend and momentum both rise"], ["svImpDown", "Falling", "the Elder impulse's word for a bar on which trend and momentum both fall"], ["svImpMix", "Mixed", "the Elder impulse's word for any other bar"],
    // library 1.11.0
    ["momN", "Momentum length", "the relative momentum index's setting: over how many bars the price's change is measured"],
    ["rocN", "Change over", "a setting of Chaikin volatility, the smoothed rate of change and the binary wave: over how many bars a change is measured"],
    ["cyc", "Cycle length", "the Schaff trend cycle's setting"],
    ["smN", "Smoothing", "a setting of the standard error bands and the stochastic momentum index: over how many bars a line is smoothed"],
    ["seK", "Standard errors", "the standard error bands' setting: how many standard errors each band is from the middle"],
    ["asiLim", "Limit move", "the accumulative swing index's setting: the most a price may move in one bar, in price units"],
    ["sonN", "Bars back", "Sonar momentum's setting: with the average of how many bars before the average is compared"],
    ["stN", "Stochastic length", "the binary wave's setting"],
    ["czN", "Range length", "the chop zone's setting: over how many bars the highest and lowest prices are looked for"],
    ["upN", "Upper length", "the moving average channel's setting: the length of the average of the highs"], ["loN", "Lower length", "the moving average channel's setting: the length of the average of the lows"],
    ["upS", "Upper offset", "the moving average channel's setting: how many bars ahead the upper line is drawn"], ["loS", "Lower offset", "the moving average channel's setting: how many bars ahead the lower line is drawn"],
    ["tf", "Longer interval", "setting of the moving average of a longer interval: an hour, a day, a week ..."], ["svO_hour", "1 hour", "choice of an interval"], ["svO_hours4", "4 hours", "choice of an interval"],
    ["svTfShort", "Choose an interval longer than the chart\u2019s bars.", "why the moving average of a longer interval shows nothing"],
    ["minPct", "Smallest gap %", "the fair value gaps' setting: smaller gaps, in per cent of the price, are left out"], ["fvFilled", "Show filled gaps", "checkbox in the settings of the fair value gaps: also those the price has come back through"],
    ["fvMax", "Gaps shown", "the fair value gaps' setting: how many of the newest gaps of each kind are drawn"], ["obMax", "Blocks shown", "the order blocks' setting: how many of the newest blocks of each kind are drawn"], ["obBroken", "Show broken blocks", "checkbox in the settings of the order blocks: also those the price has closed through"],
    ["dvL", "Bars before a turn", "the RSI divergence's setting: how many bars before a high or low must be less extreme"], ["dvR", "Bars after a turn", "the RSI divergence's setting: how many bars after a high or low must be less extreme"],
    ["dvMin", "Fewest bars between", "the RSI divergence's setting: the least distance of the two turns it compares"], ["dvMax", "Most bars between", "the RSI divergence's setting: the greatest distance of the two turns it compares"],
    ["dvHid", "Hidden divergences", "checkbox in the settings of the RSI divergence; a hidden divergence is a trader's term for one that says the trend goes on"],
    ["ma2", "Second average", "the moving average cross's setting: which kind the slower average is"], ["svO_same", "The same", "choice of the second average's kind: the same kind as the first"],
    ["dvAs", "Distance", "the disparity index's setting: how the price's distance from its average is written"], ["svO_pct", "In per cent", "choice: a distance in per cent of the average"],
    ["adrPct", "In per cent of the price", "checkbox in the settings of the average day range"],
    ["vdMode", "Shown as", "the volume delta's setting: each bar's own figure, or their running total"], ["svO_each", "Each bar", "choice: each bar's own figure"], ["svO_cum", "Running total", "choice: the bars' figures added up"],
    ["vdHow", "Estimated from", "the volume delta's setting: how the share of buyers and sellers in a bar is estimated"], ["svO_range", "Where the close stands in the bar", "choice: the nearer a bar closes to its high, the more of its volume counts as bought"], ["svO_body", "Rising or falling bar", "choice: all of a bar's volume counts as bought when it closed at or above its open, else as sold"],
    ["svO_never", "Never", "choice under 'Starts again each': the running total never starts again"],
    ["spKind", "Compared by", "setting: how two markets are compared, by their difference or their ratio"], ["svO_diff", "Difference", "choice: one price less the other"], ["svO_ratio", "Ratio", "choice: one price divided by the other"],
    ["svLnFast", "Fast average", "name of a line: the shorter of two moving averages"], ["svLnSlow", "Slow average", "name of a line: the longer of two moving averages"],
    ["svLnCrossUp", "Cross up", "name of a mark: the fast average rose above the slow one"], ["svLnCrossDn", "Cross down", "name of a mark: the fast average fell below the slow one"],
    ["svLnBullGap", "Bullish gaps", "name of the fair value gaps left by a rise"], ["svLnBearGap", "Bearish gaps", "name of the fair value gaps left by a fall"],
    ["svLnBullBlk", "Bullish blocks", "name of the order blocks before a rise"], ["svLnBearBlk", "Bearish blocks", "name of the order blocks before a fall"],
    ["svLnBullDiv", "Bullish divergence", "name of a line under two lows of the RSI: the price fell lower, the RSI did not"], ["svLnBearDiv", "Bearish divergence", "name of a line over two highs of the RSI: the price rose higher, the RSI did not"],
    ["svLnBullHid", "Hidden bullish divergence", "name of a line under two lows of the RSI: the RSI fell lower, the price did not"], ["svLnBearHid", "Hidden bearish divergence", "name of a line over two highs of the RSI: the RSI rose higher, the price did not"],
    ["svLnProjHi", "Projected high", "name of the DeMark range's upper line"], ["svLnProjLo", "Projected low", "name of the DeMark range's lower line"],
    ["svLnRwiHi", "Upward walk", "name of the random walk index's line for rises"], ["svLnRwiLo", "Downward walk", "name of the random walk index's line for falls"],
    ["svLnRatA", "A line", "name of the AB ratio's first line"], ["svLnRatB", "B line", "name of the AB ratio's second line"],
    ["svCzUp2", "Steep rise", "the chop zone's word for a bar"], ["svCzUp", "Rise", "the chop zone's word for a bar"], ["svCzFlat", "No trend", "the chop zone's word for a bar"], ["svCzDn", "Fall", "the chop zone's word for a bar"], ["svCzDn2", "Steep fall", "the chop zone's word for a bar"],
    ["src", "Source", "an indicator's setting: which price of each bar it is worked out from (close, open, high ...)"],
    ["almaOff", "Offset", "the Arnaud Legoux average's setting, from 0 to 1: nearer 1 follows the price more closely"],
    ["almaSig", "Sigma", "the Arnaud Legoux average's setting: how sharp its weights are"],
    ["mcK", "Constant", "the McGinley Dynamic's setting: the constant in its formula (0.6 in the original)"],
    ["ribFirst", "First length", "the moving average ribbon's setting: the length of its shortest average"],
    ["ribStep", "Step", "the moving average ribbon's setting: how much longer each next average is"],
    ["ribCount", "Averages", "the moving average ribbon's setting: how many averages it draws"],
    ["ma", "Average", "the moving average ribbon's setting: which kind of moving average"],
    ["hvPer", "Periods a year", "historical volatility's setting: how many bars make a year (252 trading days, 365 for markets that never close)"],
    ["zzDev", "Reversal %", "ZigZag's setting: how far, in per cent, the price must turn to start a new swing"],
    ["weeks", "Weeks", "the 52-week high and low's setting: how many weeks back it looks"],
    ["lng", "Long length", "the true strength index's setting: the length of its first, longer average"],
    ["sht", "Short length", "the true strength index's setting: the length of its second, shorter average"],
    ["len1", "Length 1", "the ultimate oscillator's setting: the shortest of its three lengths"],
    ["len2", "Length 2", "the ultimate oscillator's setting: the middle one of its three lengths"],
    ["len3", "Length 3", "the ultimate oscillator's setting: the longest of its three lengths"],
    ["sn", "Streak length", "Connors RSI's setting: the length of the RSI of the up and down streak"],
    ["pn", "Rank length", "Connors RSI's setting: how many earlier bars today's change is ranked against"],
    ["wn", "WMA length", "the Coppock curve's setting: the length of its weighted moving average"],
    ["r1", "ROC 1", "an indicator's setting: the length of its first rate of change"],
    ["r2", "ROC 2", "an indicator's setting: the length of its second rate of change"],
    ["r3", "ROC 3", "the KST's setting: the length of its third rate of change"],
    ["r4", "ROC 4", "the KST's setting: the length of its fourth rate of change"],
    ["s1", "Average 1", "the KST's setting: the length of the average of its first rate of change"],
    ["s2", "Average 2", "the KST's setting: the length of the average of its second rate of change"],
    ["s3", "Average 3", "the KST's setting: the length of the average of its third rate of change"],
    ["s4", "Average 4", "the KST's setting: the length of the average of its fourth rate of change"],
    ["bandsN", "Bands", "VWAP's setting: how many pairs of deviation bands are drawn round it (0 to 3)"],
    ["anchor", "Starts again each", "VWAP's setting, followed by a choice (Day, Week, Month ...): the period after which the average starts again"],
    ["kind", "Formula", "pivot points' setting, followed by a choice (Classic, Fibonacci, Camarilla, Woodie)"],
    ["per", "From the previous", "pivot points' setting, followed by a choice (Day, Week, Month, Year): the period whose high, low and close the levels come from"],
    ["vpRows", "Rows", "a volume profile's setting: how many price rows it is cut into"],
    ["vpWidth", "Width %", "a volume profile's setting: how wide its longest row is, in per cent of the chart or of the range"],
    ["vpVa", "Value area %", "a volume profile's setting: the share of all volume the value area holds (70 is usual)"],
    ["mode", "Volume shown", "a volume profile's setting, followed by a choice (Up and down, Total)"],
    ["side", "Drawn from the", "a volume profile's setting, followed by a choice (Right, Left): the edge its rows grow from"],
    ["vpPoc", "Point of control", "a volume profile's setting (a checkbox): mark the price row with the most volume"],
    ["vpArea", "Value area", "a volume profile's setting (a checkbox): shade the rows that hold most of the volume"],
    ["tmAt", "Starts at", "anchored VWAP's setting: the bar it starts from"],
    ["tmFrom", "From", "a fixed-range volume profile's setting: its first bar"],
    ["tmTo", "To", "a fixed-range volume profile's setting: its last bar"],
    // choices
    ["svO_close", "Close", "choice of an indicator's source: each bar's closing price"],
    ["svO_open", "Open", "choice of an indicator's source: each bar's opening price"],
    ["svO_high", "High", "choice of an indicator's source: each bar's highest price"],
    ["svO_low", "Low", "choice of an indicator's source: each bar's lowest price"],
    ["svO_hl2", "HL2 (high + low) / 2", "choice of an indicator's source; keep the abbreviation"],
    ["svO_hlc3", "HLC3 (high + low + close) / 3", "choice of an indicator's source; keep the abbreviation"],
    ["svO_ohlc4", "OHLC4 (open + high + low + close) / 4", "choice of an indicator's source; keep the abbreviation"],
    ["svO_auto", "Auto", "choice of the period a VWAP starts again on: the chart chooses by the length of its bars"],
    ["svO_day", "Day", "choice of a period"], ["svO_week", "Week", "choice of a period"], ["svO_month", "Month", "choice of a period"],
    ["svO_quarter", "Quarter", "choice of a period (three months)"], ["svO_year", "Year", "choice of a period"],
    ["svO_classic", "Classic", "choice of pivot point formula"], ["svO_fib", "Fibonacci", "choice of pivot point formula"],
    ["svO_camarilla", "Camarilla", "choice of pivot point formula (a proper name)"], ["svO_woodie", "Woodie", "choice of pivot point formula (a proper name)"],
    ["svO_ema", "Exponential", "choice of moving average kind"], ["svO_sma", "Simple", "choice of moving average kind"],
    ["svO_wma", "Weighted", "choice of moving average kind"], ["svO_smma", "Smoothed", "choice of moving average kind"],
    ["svO_updown", "Up and down", "choice of what a volume profile shows: the volume of rising and of falling bars, side by side"],
    ["svO_total", "Total", "choice of what a volume profile shows: all volume together"],
    ["svO_right", "Right", "choice of the edge a volume profile's rows grow from"], ["svO_left", "Left", "choice of the edge a volume profile's rows grow from"],
    // lines, in the settings dialog and for screen readers
    ["svLnLine", "Line", "name of an indicator's only line, in its settings"],
    ["svLnMid", "Middle line", "name of a band's middle line, in an indicator's settings"],
    ["svLnUp", "Upper line", "name of a band's upper line"], ["svLnLo", "Lower line", "name of a band's lower line"],
    ["svLnUpN", "Upper band {n}", "name of a line; {n}: 1, 2 or 3, the number of deviations"],
    ["svLnLoN", "Lower band {n}", "name of a line; {n}: 1, 2 or 3, the number of deviations"],
    ["svLnSignal", "Signal line", "name of an oscillator's signal line"], ["svLnTrigger", "Trigger line", "name of the Fisher transform's second line"],
    ["svLnK", "%K line", "name of a stochastic's fast line"], ["svLnD", "%D line", "name of a stochastic's slow line"],
    ["svLnPlus", "+DI line", "name of the positive directional indicator's line"], ["svLnMinus", "\u2212DI line", "name of the negative directional indicator's line"],
    ["svLnViP", "VI+ line", "name of the vortex indicator's positive line"], ["svLnViM", "VI\u2212 line", "name of the vortex indicator's negative line"],
    ["svLnRising", "While rising", "name of the part of a line drawn while the trend is up (Supertrend, parabolic SAR)"],
    ["svLnFalling", "While falling", "name of the part of a line drawn while the trend is down"],
    ["svLnAvg", "Average {n}", "name of one line of a moving average ribbon; {n}: its length"],
    ["svLnVwap", "VWAP line", "name of the VWAP's own line"],
    ["svLnLong", "Long stop", "name of the chandelier exit's line under the price"], ["svLnShort", "Short stop", "name of the chandelier exit's line above the price"],
    ["svLnAroonUp", "Aroon up", "name of a line"], ["svLnAroonDn", "Aroon down", "name of a line"],
    ["svLnBull", "Bull power", "name of the Elder ray's line"], ["svLnBear", "Bear power", "name of the Elder ray's line"],
    ["svLnHigh", "High", "name of the line of the highest price"], ["svLnLow", "Low", "name of the line of the lowest price"],
    ["svLnPivot", "Pivot", "name of the pivot level's line"], ["svLnRes", "Resistance {n}", "name of a pivot level above the pivot; {n}: 1 to 4"],
    ["svLnSup", "Support {n}", "name of a pivot level under the pivot; {n}: 1 to 4"],
    ["svLnFracUp", "Up fractal", "a mark over a bar whose high is above its neighbours'"], ["svLnFracDn", "Down fractal", "a mark under a bar whose low is under its neighbours'"],
    ["svLnBullish", "Bullish patterns", "name of the marks under bars that end a bullish candlestick pattern"],
    ["svLnBearish", "Bearish patterns", "name of the marks over bars that end a bearish candlestick pattern"],
    ["svLnNeutral", "Neutral patterns", "name of the marks over bars that end a pattern that is neither bullish nor bearish"],
    ["svLnConv", "Conversion line", "name of an Ichimoku line"], ["svLnBase", "Base line", "name of an Ichimoku line"], ["svLnSpanA", "Leading span A", "name of an Ichimoku line"],
    ["svLnSpanB", "Leading span B", "name of an Ichimoku line"], ["svLnLag", "Lagging span", "name of an Ichimoku line"],
    // candlestick patterns: the settings (a checkbox each) and the names in the legend
    ["cpDoji", "Doji", "candlestick pattern (a checkbox, and its name in the legend)"],
    ["cpHammer", "Hammer", "candlestick pattern"], ["cpStar", "Shooting star", "candlestick pattern"],
    ["cpEngulf", "Engulfing", "candlestick pattern (a checkbox for the bullish and the bearish one together)"],
    ["cpHarami", "Harami", "candlestick pattern (a checkbox for the bullish and the bearish one together)"],
    ["cpPierce", "Piercing line and dark cloud cover", "two candlestick patterns, one checkbox"],
    ["cpMstar", "Morning star and evening star", "two candlestick patterns, one checkbox"],
    ["cpSoldiers", "Three white soldiers and three black crows", "two candlestick patterns, one checkbox"],
    ["cpInside", "Inside bar", "candlestick pattern"], ["cpOutside", "Outside bar", "candlestick pattern"],
    ["svP3u", "Bullish engulfing", "candlestick pattern, in the legend"], ["svP3d", "Bearish engulfing", "candlestick pattern, in the legend"],
    ["svP4u", "Bullish harami", "candlestick pattern, in the legend"], ["svP4d", "Bearish harami", "candlestick pattern, in the legend"],
    ["svP5u", "Piercing line", "candlestick pattern, in the legend"], ["svP5d", "Dark cloud cover", "candlestick pattern, in the legend"],
    ["svP6u", "Morning star", "candlestick pattern, in the legend"], ["svP6d", "Evening star", "candlestick pattern, in the legend"],
    ["svP7u", "Three white soldiers", "candlestick pattern, in the legend"], ["svP7d", "Three black crows", "candlestick pattern, in the legend"],
    ["svPatHow", "How each pattern is found", "button in the candlestick patterns' settings that opens the exact rules"],
    ["svPat0", "Terms: the body is the distance between open and close; the range is high less low; the shadows are the parts of the range above and under the body. \u201cAfter a fall\u201d: the bar before the pattern closed under the average of its last five closes. \u201cAfter a rise\u201d: above it. A pattern is marked on its last bar.", "the candlestick patterns' rules, first paragraph"],
    ["svPat1", "Doji: the body is at most 5% of the range.", "a candlestick pattern's exact rule"],
    ["svPat2", "Hammer: after a fall, the lower shadow is at least twice the body and the upper shadow at most 10% of the range. Shooting star: after a rise, the same upside down.", "a candlestick pattern's exact rule"],
    ["svPat3", "Engulfing: after a fall, a falling bar and then a rising bar that opens at or under its close and closes at or above its open, with a larger body (bullish); after a rise, the reverse (bearish).", "a candlestick pattern's exact rule"],
    ["svPat4", "Harami: after a fall, a falling bar and then a rising bar whose smaller body lies inside the first bar\u2019s body (bullish); after a rise, the reverse (bearish).", "a candlestick pattern's exact rule"],
    ["svPat5", "Piercing line: after a fall, a falling bar and then a rising bar that opens under its close and closes above the middle of its body, but under its open. Dark cloud cover: after a rise, the reverse.", "a candlestick pattern's exact rule"],
    ["svPat6", "Morning star: after a fall, a falling bar; a bar whose body is at most 30% of the first\u2019s and lies at or under its close; a rising bar that closes above the middle of the first body. Evening star: after a rise, the reverse.", "a candlestick pattern's exact rule"],
    ["svPat7", "Three white soldiers: three rising bars, each closing higher, the second and third opening inside the body before, each with an upper shadow of at most 25% of its range. Three black crows: the reverse.", "a candlestick pattern's exact rule"],
    ["svPat8", "Inside bar: its high is under the high before and its low above the low before. Outside bar: its high is above and its low under.", "a candlestick pattern's exact rule"],
    ["svPoc", "POC", "legend of a volume profile: abbreviation of point of control, the price with the most volume; usually left as it is"],
    ["svVah", "VAH", "legend of a volume profile: abbreviation of value area high; usually left as it is"],
    ["svVal", "VAL", "legend of a volume profile: abbreviation of value area low; usually left as it is"],
    // the menu
    ["svSearch", "Search indicators", "placeholder and accessible name of the search box at the top of the menu of indicators"],
    ["svNoMatch", "No indicator matches \u201c{text}\u201d.", "note in the menu of indicators when the search finds nothing; {text}: what was typed"],
    ["svOnChart", "On this chart", "heading in the menu of indicators: the list of indicators the chart shows now"],
    ["svNone", "No indicators yet. Choose one below: you can add several of the same kind.", "note under the heading 'On this chart' when the chart has no indicators"],
    ["svAddTip", "Add: {name}", "accessible name of a row in the menu of indicators; {name}: an indicator"],
    ["svAdded", "{name} added.", "said to screen readers when an indicator is added; {name}: as in the legend, 'EMA 21'"],
    ["svRemoved", "{name} removed from the chart.", "said to screen readers when an indicator is removed"],
    ["svHiddenNow", "{name} hidden.", "said to screen readers when an indicator is hidden"],
    ["svShownNow", "{name} shown.", "said to screen readers when a hidden indicator is shown again"],
    ["svMoved", "{name} moved.", "said to screen readers when an indicator's pane is moved up or down"],
    ["svNoRoom", "No room for another pane at this height. Make the chart taller, use full screen, or remove a pane first.", "note in the menu of indicators when no more panes fit under the chart"],
    ["svLeftOut", "Indicators that do not fit at this height and are not shown: {count}. They come back when the chart is taller.", "note in the menu of indicators; {count}: a number of 1 or more"],
    ["svClosesOnly", "This market has closing prices only, so its closes stand in for highs and lows.", "note beside an indicator that normally reads each bar's high and low"],
    ["svClear", "Remove all", "button in the menu of indicators: take every indicator off the chart"],
    ["svCleared", "All indicators removed.", "said to screen readers"],
    ["svHidden", "hidden", "a word after an indicator's name in the list 'On this chart' when it is hidden"],
    // the legend's buttons and the menu they open
    ["svOptions", "{name}: options", "accessible name of an indicator's name in the chart's legend, which is a button that opens a small menu; {name}: 'EMA 21'"],
    ["svHide", "Hide", "button and menu item: stop drawing an indicator but keep it on the list"],
    ["svShow", "Show", "button and menu item: draw a hidden indicator again"],
    ["svSettings", "Settings", "button and menu item: open an indicator's settings"],
    ["svRemove", "Remove", "button and menu item: take an indicator off the chart"],
    ["svUp", "Move pane up", "button and menu item: move an indicator's pane above the one before it"],
    ["svDown", "Move pane down", "button and menu item: move an indicator's pane under the next one"],
    ["svAlone", "Show this pane alone", "button and menu item: let one pane fill the chart"],
    ["svAll", "Show all panes", "button and menu item: back from one pane filling the chart"],
    ["svAloneNow", "{name} fills the chart. Press Escape for all panes.", "said to screen readers when one pane is shown alone"],
    ["svAllNow", "All panes shown.", "said to screen readers"],
    ["svPriceAlone", "Show the price pane alone", "menu item"],
    // the settings dialog
    ["svTitle", "Settings: {name}", "title of the settings dialog; {name}: an indicator's full name"],
    ["svInputs", "Inputs", "heading in an indicator's settings: its lengths, source and other figures"],
    ["svStyle", "Style", "heading in an indicator's settings: colours, widths and line styles"],
    ["svColor", "Colour", "label of a colour picker for one line of an indicator"],
    ["svColorOf", "Colour of {line}", "accessible name of a colour picker; {line}: a line's name"],
    ["svAuto", "Auto", "choice of a line's width, and a button that gives a line the chart's own colour again"],
    ["svAutoColor", "Use the chart\u2019s own colour for {line}", "accessible name of the Auto button beside a colour picker"],
    ["svWidth", "Width", "label of a choice of line width"], ["svWidthOf", "Width of {line}", "accessible name of a choice of line width"],
    ["svPx", "{n} px", "choice of a line's width in pixels; {n}: 1 to 4"],
    ["svDash", "Line style", "label of a choice between solid, dashed and dotted"], ["svDashOf", "Line style of {line}", "accessible name of that choice"],
    ["svSolid", "Solid", "choice of line style"], ["svDashed", "Dashed", "choice of line style"], ["svDotted", "Dotted", "choice of line style"],
    ["svVisible", "Show on the chart", "checkbox in an indicator's settings"],
    ["svReset", "Reset to defaults", "button in an indicator's settings"],
    ["svResetDone", "{name}: settings reset.", "said to screen readers"],
    ["svSaveDef", "Save as my default", "button in an indicator's settings: new ones of this kind start with these settings, in this browser"],
    ["svSavedDef", "Saved. New {name} indicators start with these settings in this browser.", "said after 'Save as my default'; {name}: an indicator's short name"],
    ["svNoStore", "This chart cannot keep settings in this browser.", "said when 'Save as my default' or a set-up cannot be kept (an embedded chart)"],
    ["svDone", "Done", "button that closes an indicator's settings"],
    ["svCloseTip", "Close settings", "accessible name of the cross that closes an indicator's settings"],
    ["svPick", "Pick on the chart", "button in an indicator's settings: choose a bar by clicking the chart"],
    ["svEarlier", "One bar earlier", "accessible name of a small arrow button"], ["svLater", "One bar later", "accessible name of a small arrow button"],
    ["svPickHint", "Click the bar it should start from. With the keyboard: move with the arrow keys, then press Enter. Escape cancels.", "hint over the chart while the reader chooses where an anchored VWAP starts"],
    ["svPickFrom", "Click the first bar of the range, or move with the arrow keys and press Enter. Escape cancels.", "hint over the chart while the reader chooses where a volume profile starts"],
    ["svPickTo", "Now the last bar of the range.", "hint over the chart after the first bar of a range was chosen"],
    ["svPickCancel", "Cancel", "button in the hint: stop choosing a bar on the chart"],
    ["svPicked", "{name} now starts on {date}.", "said to screen readers after a start was chosen; {date}: a date"],
    ["svRanged", "{name} now covers {from} to {to}.", "said to screen readers after a range was chosen; {from}, {to}: dates"],
    ["svDragTip", "Drag to move the start of {name}", "tooltip of the small handle at the foot of the chart"],
    // set-ups
    ["svSets", "My set-ups", "heading in the menu of indicators: named sets of indicators the reader saved"],
    ["svSetsNone", "Save the indicators on this chart under a name, and put them on any chart with one click. Free, kept in this browser.", "note under 'My set-ups' when there are none"],
    ["svSetName", "Name of the set-up", "placeholder and accessible name of a text box"],
    ["svSetSave", "Save set-up", "button: keep the chart's indicators under the name typed"],
    ["svSetSaved", "Set-up \u201c{name}\u201d saved.", "said to screen readers"],
    ["svSetApply", "Use \u201c{name}\u201d", "accessible name of a set-up's row, a button that puts its indicators on the chart"],
    ["svSetApplied", "Set-up \u201c{name}\u201d is on the chart. Indicators: {count}.", "said to screen readers; {count}: a number"],
    ["svSetDelete", "Delete \u201c{name}\u201d", "accessible name of the button that deletes a set-up"],
    ["svSetDeleted", "Set-up \u201c{name}\u201d deleted.", "said to screen readers"],
    ["svSetNeed", "Add an indicator first, and type a name.", "note when Save set-up is pressed with nothing to save or no name"],
    ["svSetCount", "Indicators: {count}", "note beside a set-up's name; {count}: a number"],
    // the command palette
    ["svCmdSettings", "Settings of {name}", "an action in the list of chart actions; {name}: an indicator on the chart"],
    ["svCmdHide", "Hide {name}", "an action in the list of chart actions"], ["svCmdShow", "Show {name}", "an action in the list of chart actions"],
    ["svCmdSet", "Use set-up \u201c{name}\u201d", "an action in the list of chart actions"]
  ]);
})();

// ======================================================================================================================
// 3. The list of indicators on a chart, changed (pure: the chart is told the new list)
// ======================================================================================================================

// The entries that check out, one of each id: [{ at (its place in the list), spec }].
function ecvSpecs(list) {
  var out = [], seen = {};
  for (var k = 0; list && k < list.length; k++) {
    var s = ecIndSpec(list[k]);
    if (!s || seen[s.id]) continue;
    seen[s.id] = 1;
    out.push({ at: k, spec: s });
  }
  return out;
}
function ecvFind(list, id) { var a = ecvSpecs(list); for (var k = 0; k < a.length; k++) if (a[k].spec.id === id) return a[k]; return null; }
// An id for a new entry with this key that no entry has: the key, else "key#2", "key#3" ...
function ecvFreeId(list, key, but) {
  var a = ecvSpecs(list), used = {}, k, n = 2;
  for (k = 0; k < a.length; k++) if (a[k].spec.id !== but) used[a[k].spec.id] = 1;
  if (!used[key]) return key;
  while (used[key + "#" + n]) n++;
  return key + "#" + n;
}
// Whether an id is one the menu made from the settings (the key, or the key and a number), not a page's own name.
function ecvAutoId(spec) { return spec.id === spec.key || (spec.id.indexOf(spec.key + "#") === 0 && /^\d+$/.test(spec.id.slice(spec.key.length + 1))); }
// An entry as kept (ecIndEntry), with the id it must have to be itself: none when the id is the key.
function ecvEntry(spec, id) {
  if (spec.type === "formula") return null;
  var e = ecIndEntry(spec);
  delete e.id;
  if (id && id !== spec.key) e.id = id;
  return e;
}
// One more indicator: { list, id }. Asked for twice with the same settings, the second gets an id of its own.
function ecvAdd(list, entry) {
  var out = (list || []).slice(), s = ecIndSpec(entry);
  if (!s || s.type === "formula") return { list: out, id: "" };
  var given = entry && typeof entry === "object" && typeof entry.id === "string" && entry.id ? entry.id : "";
  var id = ecvFreeId(out, given || s.key, null);
  out.push(ecvEntry(s, id));
  return { list: out, id: id };
}
// An indicator's settings or look changed: { list, id } (its id follows its settings when the menu made it, and then
// never becomes another entry's); null when there is none with that id. patch: what changes; reset: true puts every
// setting and the look back to the defaults first.
function ecvPatch(list, id, patch, reset) {
  var f = ecvFind(list, id);
  if (!f || f.spec.type === "formula") return null;
  var out = list.slice(), auto = ecvAutoId(f.spec), e = reset ? { type: f.spec.type } : ecIndEntry(f.spec), k;
  if (reset && f.spec.hidden) e.hidden = true;
  // A time setting is the reader's choice of place, not a default: it stays through a reset.
  if (reset && ECV_H && ECV_H.ind[e.type].tm) for (k = 0; k < ECV_H.ind[e.type].tm.length; k++) { var tk = ECV_H.ind[e.type].tm[k]; if (f.spec[tk] === f.spec[tk]) e[tk] = f.spec[tk]; }
  delete e.id;
  for (k in patch || {}) if (Object.prototype.hasOwnProperty.call(patch, k)) { if (patch[k] === undefined) delete e[k]; else e[k] = patch[k]; }
  if ("colors" in e) delete e.color;
  var s = ecIndSpec(e);
  if (!s) return null;
  var nid = auto ? ecvFreeId(list, s.key, id) : id;
  out[f.at] = ecvEntry(s, nid);
  return { list: out, id: nid };
}
function ecvRemove(list, id) {
  var f = ecvFind(list, id), out = (list || []).slice();
  if (f) out.splice(f.at, 1);
  return out;
}
// An indicator with a pane of its own changes places with the one before (dir -1) or after it (1); null when it
// cannot. own(spec): whether an indicator has a pane.
function ecvMove(list, id, dir, own) {
  var a = ecvSpecs(list), panes = [], k, at = -1;
  for (k = 0; k < a.length; k++) if (own(a[k].spec) && !a[k].spec.hidden) { if (a[k].spec.id === id) at = panes.length; panes.push(a[k]); }
  if (at < 0 || at + dir < 0 || at + dir >= panes.length) return null;
  var out = list.slice(), x = panes[at].at, y = panes[at + dir].at, t = out[x];
  out[x] = out[y]; out[y] = t;
  return out;
}

// ---- what is kept in the browser ----
var ECV_SETS = "exc.ch.sets", ECV_DEF = "exc.ch.inddef", ECV_SETS_MAX = 24;
// The set-ups as stored text, read back and checked: [{ name, ind }], newest first.
function ecvSetsParse(text) {
  var x, out = [], seen = {};
  if (typeof text !== "string" || !text || text.length > 400000) return out;
  try { x = JSON.parse(text); } catch (e) { return out; }
  if (!x || x.v !== 1 || !x.sets || typeof x.sets.length !== "number") return out;
  for (var k = 0; k < x.sets.length && out.length < ECV_SETS_MAX; k++) {
    var it = x.sets[k], name = it ? ecDrawText(it.name).slice(0, 40) : "";
    if (!name || seen[name]) continue;
    var ind = ecLayoutInd(it.ind);
    if (!ind.length) continue;
    seen[name] = 1;
    out.push({ name: name, ind: ind });
  }
  return out;
}
function ecvSetsText(sets) { return JSON.stringify({ v: 1, sets: sets }); }
// The reader's own defaults as stored text, read back: { type: entry }, each checked.
function ecvDefParse(text) {
  var x, out = {};
  if (typeof text !== "string" || !text || text.length > 200000) return out;
  try { x = JSON.parse(text); } catch (e) { return out; }
  if (!x || x.v !== 1 || !x.d || typeof x.d !== "object") return out;
  for (var t in x.d) if (Object.prototype.hasOwnProperty.call(x.d, t) && x.d[t] && typeof x.d[t] === "object" && x.d[t].type === t) {
    var s = ecIndSpec(x.d[t]);
    if (!s || s.type === "formula") continue;
    var e = ecvEntry(s, "");
    delete e.hidden;
    if (ECV_H && ECV_H.ind[t].tm) for (var k = 0; k < ECV_H.ind[t].tm.length; k++) delete e[ECV_H.ind[t].tm[k]];
    out[t] = e;
  }
  return out;
}
// Letters and digits of a text in lower case, for the search box: "Bollinger %B" finds "bollinger b" and "%b".
function ecvFold(s) { return String(s == null ? "" : s).toLowerCase().replace(/\s+/g, " ").replace(/^ | $/g, ""); }
// Whether every word typed is in the text searched.
function ecvMatch(hay, query) {
  var q = ecvFold(query).split(" "), h = ecvFold(hay);
  for (var k = 0; k < q.length; k++) if (q[k] && h.indexOf(q[k]) < 0) return false;
  return true;
}
// A colour as #rrggbb for a colour picker (black when it cannot be read).
function ecvHex(color) {
  var c = ecRgb(color) || [0, 0, 0];
  function h(v) { v = Math.max(0, Math.min(255, Math.round(v))).toString(16); return v.length < 2 ? "0" + v : v; }
  return "#" + h(c[0]) + h(c[1]) + h(c[2]);
}

// ======================================================================================================================
// 4. A chart's helper
// ======================================================================================================================

// The small icons of the legend's buttons, as paths in a 16-pixel box.
var ECV_ICONS = {
  eye: "M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8s-2.5 4.5-6.5 4.5S1.5 8 1.5 8zM8 6.2a1.8 1.8 0 1 0 0 3.6a1.8 1.8 0 1 0 0-3.6",
  eyeOff: "M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8s-2.5 4.5-6.5 4.5S1.5 8 1.5 8zM2.5 2.5l11 11",
  gear: "M2.5 4.5h6M11.5 4.5h2M2.5 11.5h2M7.5 11.5h6M10 3v3M6 10v3",
  x: "M4 4l8 8M12 4l-8 8",
  up: "M8 12.5v-9M4.5 7 8 3.5 11.5 7",
  down: "M8 3.5v9M4.5 9 8 12.5 11.5 9",
  max: "M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10",
  min: "M6 2.5V6H2.5M13.5 6H10V2.5M10 13.5V10h3.5M2.5 10H6v3.5",
  plus: "M8 3.5v9M3.5 8h9",
  prev: "M10 3.5 5.5 8l4.5 4.5",
  next: "M6 3.5 10.5 8 6 12.5"
};
var ECV_SVG = "http://www.w3.org/2000/svg";

function ecvMake(ctx, handle) {
  var H = ECV_H, doc = ctx.doc, mk = ctx.mk, attr = ctx.attr, on = ctx.on, uid = ctx.uid;
  var dlg = null, pick = null, drag = null, nameBtns = {}, vpKeep = {}, vpTimer = 0, hintEl = null, restoreEl = null, menuNow = null, seq = 0;

  function W() { return ctx.W(); }
  function list() { return ctx.o().indicators || []; }
  function fill(t, v) { return ecFill(t, v); }
  function num(v) { return ecFmtNum(v, Math.min(6, H.decimalsOf(v)), ctx.o().locale); }
  function set(l, tell) { ctx.setIndicators(l, tell !== false); }
  function itemOf(id) { var a = ctx.inds(); for (var k = 0; k < a.length; k++) if (a[k].spec.id === id) return a[k]; return null; }
  function stop(e) { if (e && e.stopPropagation) e.stopPropagation(); }
  function svg(name, parent) {
    if (!doc.createElementNS) return null;
    var s = doc.createElementNS(ECV_SVG, "svg"), p = doc.createElementNS(ECV_SVG, "path");
    s.setAttribute("viewBox", "0 0 16 16"); s.setAttribute("width", "16"); s.setAttribute("height", "16");
    s.setAttribute("aria-hidden", "true"); s.setAttribute("focusable", "false"); s.setAttribute("class", "ec-ico");
    p.setAttribute("d", ECV_ICONS[name]); p.setAttribute("fill", "none"); p.setAttribute("stroke", "currentColor");
    p.setAttribute("stroke-width", "1.5"); p.setAttribute("stroke-linecap", "round"); p.setAttribute("stroke-linejoin", "round");
    s.appendChild(p);
    parent.appendChild(s);
    return s;
  }
  // A small button with an icon and a name.
  function mini(parent, ico, label, fn, cls) {
    var b = mk("button", "ecv-mini" + (cls ? " " + cls : ""), parent);
    b.type = "button";
    b.title = label;
    attr(b, "aria-label", label);
    svg(ico, b);
    on(b, "pointerdown", stop);
    on(b, "click", function (e) { stop(e); fn(e); });
    return b;
  }
  // R6-faults: why an indicator cannot be on this chart, in words; "" when it can, or before there are any bars.
  function lacks(t) { var d = H.ind[t], D = ctx.D(), w = W(); return !d || t === "formula" || !D.n ? "" : d.vol && !D.hasVol ? w.rfNoVol : d.ohlc && !D.hasOHLC ? w.rfNoOhlc : d.cmp && !ctx.compares().length ? w.rfNoCmp : ""; }
  function has(t) { var d = H.ind[t], D = ctx.D(); return !!d && t !== "formula" && !(d.vol && !D.hasVol) && !(d.ohlc && !D.hasOHLC) && !(d.cmp && !ctx.compares().length); }

  // ---- names ----
  // An indicator as the legend names it: its short name, its numbers, the choices that tell two of a kind apart and
  // its source when that is not the usual one ("EMA 21", "VWAP Week", "SMA 50 HL2").
  function nameOf(s) {
    var w = W(), def = H.ind[s.type], ps = [], k;
    if (s.type === "formula") return s.name || w.fxShort;
    for (k in def.p) if (!def.lg || def.lg.indexOf(k) >= 0) ps.push(num(s[k]));
    var out = (s.type === "volume" ? w.volS : w[s.type + "S"] || s.type) + (ps.length ? " " + ps.join(" ") : "");
    if (def.lgE) for (k = 0; k < def.lgE.length; k++) if (s[def.lgE[k]] !== "auto") out += " " + w["svO_" + s[def.lgE[k]]];
    if (def.src && s.src !== def.src) out += " " + (s.src.length > 3 && /\d$/.test(s.src) || s.src === "hl2" ? s.src.toUpperCase() : w["svO_" + s.src]);
    return out;
  }
  function longName(s) { var w = W(); return s.type === "formula" ? s.name || w.fxShort : w[s.type] || s.type; }
  // A line's name for the settings dialog.
  function lineName(it, j) {
    var w = W(), ln = it.R.lines[j], m = { mid: "svLnMid", up: "svLnUp", lo: "svLnLo", hi: "svLnUp", signal: "svLnSignal", k: "svLnK", d: "svLnD", plusDI: "svLnPlus", minusDI: "svLnMinus",
      conversion: "svLnConv", base: "svLnBase", spanA: "svLnSpanA", spanB: "svLnSpanB", lagging: "svLnLag" };
    if (ln.lab) return fill(w[ln.lab], { n: ln.labN == null ? "" : num(ln.labN) });
    if (ln.role && (ln.name === "up" || ln.name === "down")) return ln.role === "fall" ? w.svLnFalling : w.svLnRising;
    if (m[ln.name] && !(it.R.lines.length === 1)) return w[m[ln.name]];
    return it.R.lines.length > 1 ? (w[it.spec.type + "S"] || w.svLnLine) : w.svLnLine;
  }

  // ---- changes ----
  function ownCount() {
    var a = ecvSpecs(list()), n = 0;
    for (var k = 0; k < a.length; k++) if (!a[k].spec.hidden && ctx.indOwn(a[k].spec) && (a[k].spec.type === "formula" || has(a[k].spec.type))) n++;
    return n;
  }
  function defaults() { return ctx.store.has() ? ecvDefParse(ctx.store.get(ECV_DEF)) : {}; }
  function refocus(id) {
    var b = nameBtns[id];
    if (b && b.focus && ctx.root.contains && ctx.root.contains(b)) b.focus(); else ctx.focusStage();
  }
  // Adds one more indicator of a kind, with the reader's own defaults for it if there are any; "" when it cannot be
  // (no room for a pane, or the market lacks what it needs). entry: settings to start from, for a caller that has them.
  function add(t, entry) {
    var def = H.ind[t], D = ctx.D(), L = ctx.L(), w = W(), e = {}, k;
    if (!has(t)) return "";
    H.copy(e, entry || defaults()[t] || { type: t });
    e.type = t;
    if (def.tm && D.n) {
      // A start time: the bar of the lowest low in view (the anchored VWAP); the middle half of the view (a range).
      var i0 = Math.max(0, L.i0), i1 = Math.max(i0, Math.min(D.n - 1, L.i1));
      if (def.tm.length === 1 && !(e[def.tm[0]] === e[def.tm[0]] && e[def.tm[0]] != null)) {
        var lo = i0;
        for (k = i0; k <= i1; k++) if (D.l[k] < D.l[lo] || !(D.l[lo] === D.l[lo])) lo = k;
        e[def.tm[0]] = D.t[lo];
      } else if (def.tm.length === 2 && e.from == null) { var q = Math.floor((i1 - i0) / 4); e.from = D.t[i0 + q]; e.to = D.t[i1 - q]; }
    }
    var s = ecIndSpec(e);
    if (!s) return "";
    if (ctx.indOwn(s) && ownCount() >= ctx.paneCap()) { ctx.announce(w.svNoRoom); return ""; }
    var r = ecvAdd(list(), e);
    set(r.list);
    ctx.announce(fill(w.svAdded, { name: nameOf(s) }));
    return r.id;
  }
  function remove(id) {
    var f = ecvFind(list(), id);
    if (!f) return;
    if (dlg && dlg.id === id) closeDlg(false);
    if (pick && pick.id === id) endPick(false);
    set(ecvRemove(list(), id));
    ctx.announce(fill(W().svRemoved, { name: nameOf(f.spec) }));
    ctx.focusStage();
  }
  // Changes an indicator and returns its id after the change (its id follows its settings when the menu made it).
  function patch(id, part, tell, reset) {
    var r = ecvPatch(list(), id, part, reset);
    if (!r) return id;
    if (r.id !== id) {
      ctx.paneKey(id, r.id);
      if (dlg && dlg.id === id) dlg.id = r.id;
      if (pick && pick.id === id) pick.id = r.id;
      if (drag && drag.id === id) drag.id = r.id;
      if (vpKeep[id]) { vpKeep[r.id] = vpKeep[id]; delete vpKeep[id]; }
    }
    set(r.list, tell);
    return r.id;
  }
  function toggleHidden(id, stay) {
    var f = ecvFind(list(), id), w = W();
    if (!f) return;
    if (f.spec.type === "formula") {
      var l = list().slice(), e = H.copy({}, l[f.at]);
      if (f.spec.hidden) delete e.hidden; else e.hidden = true;
      l[f.at] = e;
      set(l);
    } else {
      if (f.spec.hidden && ctx.indOwn(f.spec) && ownCount() >= ctx.paneCap()) { ctx.announce(w.svNoRoom); return; }
      id = patch(id, { hidden: f.spec.hidden ? undefined : true });
    }
    ctx.announce(fill(f.spec.hidden ? w.svShownNow : w.svHiddenNow, { name: nameOf(f.spec) }));
    if (dlg && dlg.id === id) renderDlg();
    if (!stay) refocus(id);
  }
  function move(id, dir) {
    var f = ecvFind(list(), id), l = ecvMove(list(), id, dir, ctx.indOwn);
    if (!l) return;
    set(l);
    ctx.announce(fill(W().svMoved, { name: nameOf(f.spec) }));
    refocus(id);
  }
  function canMove(id, dir) { return !!ecvMove(list(), id, dir, ctx.indOwn); }
  // One pane alone ("" or the pane already alone: all of them again).
  function alone(key, name) {
    var on2 = key && ctx.paneMaxed() !== key;
    ctx.paneMax(on2 ? key : "");
    ctx.announce(on2 ? fill(W().svAloneNow, { name: name || "" }) : W().svAllNow);
    syncRestore();
    if (key && key !== "price") refocus(key);
  }
  // The button that brings all panes back, at the top of the chart while one is shown alone.
  function syncRestore() {
    var mx = ctx.paneMaxed();
    if (!mx) { if (restoreEl && restoreEl.parentNode) restoreEl.parentNode.removeChild(restoreEl); restoreEl = null; return; }
    if (restoreEl) return;
    restoreEl = mk("button", "ecv-restore", ctx.stage);
    restoreEl.type = "button";
    if (ctx.L().axisW) restoreEl.style.right = Math.round(ctx.L().axisW + 10) + "px";
    svg("min", restoreEl);
    ctx.span("", restoreEl, W().svAll);
    on(restoreEl, "pointerdown", stop);
    on(restoreEl, "click", function (e) { stop(e); alone(""); ctx.focusStage(); });
  }

  // ---- the legend ----
  // A line of the legend gets its buttons: the name becomes a button that opens the indicator's small menu (the way
  // in for the keyboard and for touch), and beside it, for a mouse, the same actions as icons that show on hover.
  function legendItem(gi, it, p) {
    var s = it.spec, w = W(), kEl = gi.firstChild, name = kEl ? kEl.textContent : nameOf(s), k;
    gi.className += " ecv-it";
    var b = mk("button", "ecv-nm");
    b.type = "button";
    b.textContent = name;
    attr(b, "aria-label", fill(w.svOptions, { name: name }));
    attr(b, "aria-haspopup", "menu");
    attr(b, "aria-expanded", "false");
    attr(b, "data-ec-lg", s.id); // the engine gives the focus back to the same name after it draws the legend again
    if (kEl) { gi.insertBefore(b, kEl); gi.removeChild(kEl); } else gi.appendChild(b);
    for (k = 1; k < gi.childNodes.length; k++) attr(gi.childNodes[k], "aria-hidden", "true");
    var acts = mk("span", "ecv-acts", gi), own = !!(p && !p.price), mx = ctx.paneMaxed() === s.id;
    attr(acts, "aria-hidden", "true");
    function m(ico, label, fn) { var x = mini(acts, ico, label, fn); x.tabIndex = -1; return x; }
    m(it.off ? "eye" : "eyeOff", it.off ? w.svShow : w.svHide, function () { toggleHidden(s.id); });
    m("gear", w.svSettings, function () { openDlg(s.id); });
    if (own && !mx) {
      if (canMove(s.id, -1)) m("up", w.svUp, function () { move(s.id, -1); });
      if (canMove(s.id, 1)) m("down", w.svDown, function () { move(s.id, 1); });
    }
    if (own) m(mx ? "min" : "max", mx ? w.svAll : w.svAlone, function () { alone(s.id, name); });
    m("x", w.svRemove, function () { remove(s.id); });
    on(gi, "pointerdown", stop);
    on(gi, "dblclick", stop);
    // Near the right edge the icons go under the line, not past the end of the chart.
    on(gi, "pointerenter", function () {
      if (!gi.getBoundingClientRect || !ctx.stage.getBoundingClientRect) return;
      var r = gi.getBoundingClientRect(), rs = ctx.stage.getBoundingClientRect(), room = rs.left + ctx.L().plotW - r.right;
      gi.classList[room === room && room < acts.childNodes.length * 25 + 8 ? "add" : "remove"]("ecv-it-end");
    });
    on(b, "click", function (e) { stop(e); rowMenu(b, s.id, own); });
    nameBtns[s.id] = b;
    syncRestore();
  }
  // The small menu of one indicator, under its name in the legend (a sheet on a phone).
  function rowMenu(b, id, own) {
    ctx.toggleMenu(b, function () {
      var w = W(), f = ecvFind(list(), id), box = mk("div", "ecv-rowmenu"), name = f ? nameOf(f.spec) : "", mx = ctx.paneMaxed() === id;
      attr(box, "role", "menu");
      attr(box, "aria-label", name);
      function item(text, fn) { return ctx.menuItem(box, text, null, function () { ctx.closeMenu(false); fn(); }, "menuitem"); }
      if (!f) return box;
      item(w.svSettings + "\u2026", function () { openDlg(id); });
      ctx.ask("indItems", { id: id, spec: f.spec }).forEach(function (more) { more.forEach(function (m) { item(m[0], m[1]); }); }); // R6-alerts: an add-on's items (an alert on this indicator)
      item(f.spec.hidden ? w.svShow : w.svHide, function () { toggleHidden(id); });
      if (own && !mx) {
        if (canMove(id, -1)) item(w.svUp, function () { move(id, -1); });
        if (canMove(id, 1)) item(w.svDown, function () { move(id, 1); });
      }
      if (own) item(mx ? w.svAll : w.svAlone, function () { alone(id, name); });
      item(w.svRemove, function () { remove(id); });
      return box;
    });
    // Under the name, wherever in the chart that is (the engine places a menu under a toolbar button).
    var box = ctx.openMenuBox(), L = ctx.L();
    if (box && !L.sheet && b.getBoundingClientRect && ctx.root.getBoundingClientRect) {
      var rb = b.getBoundingClientRect(), rr = ctx.root.getBoundingClientRect(), x = rb.left - rr.left, y = rb.bottom - rr.top + 4;
      if (x === x && y === y) {
        var bw = box.offsetWidth || 180, rw = ctx.root.clientWidth || L.W;
        box.style.left = Math.max(4, Math.min(x, rw - bw - 4)) + "px";
        box.style.top = y + "px";
      }
    }
  }

  // ---- the menu of indicators ----
  // A search box, the indicators on the chart, the reader's set-ups, then every indicator by group: a press adds one
  // more of it, and the menu stays open for the next.
  function menu() {
    var w = W(), D = ctx.D(), L = ctx.L(), box = mk("div", "ec-ind ecv-menu"), rows = [], heads = [], g, k;
    attr(box, "role", "dialog");
    attr(box, "aria-label", w.indicators);
    var sb = mk("div", "ecv-search", box), q = mk("input", "ecv-q", sb);
    q.type = "search";
    q.placeholder = w.svSearch;
    attr(q, "aria-label", w.svSearch);
    attr(q, "maxlength", "60");
    attr(q, "autocomplete", "off");
    attr(q, "spellcheck", "false");
    // On a phone the first row takes the focus, not the box, so that the keyboard does not cover the list at once.
    if (!L.sheet) attr(q, "data-ec-item", "1");
    var note = mk("p", "ec-ind-note", box);
    attr(note, "role", "status");
    note.hidden = true;
    function say(text) { note.textContent = text || ""; note.hidden = !text; }
    function standing() { var left = ctx.indLeft(); say(left > 0 ? fill(w.svLeftOut, { count: num(left) }) : ""); }

    // On this chart.
    var onBox = mk("div", "ec-ind-grp ecv-on", box), fresh = true; // R6-faults: fresh: a menu opened with nothing on the chart begins with the indicators
    function renderOn() {
      while (onBox.firstChild) onBox.removeChild(onBox.firstChild);
      var a = ecvSpecs(list()), head = mk("div", "ec-ind-head ecv-head", onBox), n = 0;
      ctx.span("", head, w.svOnChart);
      head.id = uid + "-svon";
      attr(onBox, "role", "group");
      attr(onBox, "aria-labelledby", head.id);
      for (var j = 0; j < a.length; j++) (function (s) {
        var ok = s.type === "formula" || has(s.type), lk = ok ? "" : lacks(s.type); // R6-faults: a formula's line is on the chart too (its own list, with its text, is at the foot)
        if (!ok && !lk) return;
        n++;
        var row = mk("div", "ec-ind-row ecv-row", onBox), it = itemOf(s.id), sw = mk("span", "ecv-sw", row), name = nameOf(s);
        sw.style.background = it && !it.off && it.R.lines.length ? ctx.indColor(it, 0) : "transparent";
        ctx.span("ecv-row-n" + (s.hidden ? " ecv-dim" : ""), row, name + (s.hidden ? " (" + w.svHidden + ")" : ""));
        function b(ico, label, fn) { var x = mini(row, ico, label + ": " + name, fn); attr(x, "data-ec-item", "1"); x.tabIndex = -1; return x; }
        if (lk) { row.title = lk; row.className += " ecv-lacks"; } // R6-faults: kept with the reader's others, but not drawn on a market without what it needs
        else b(s.hidden ? "eye" : "eyeOff", s.hidden ? w.svShow : w.svHide, function () { toggleHidden(s.id); renderOn(); standing(); });
        if (s.id !== "ecblab" && !lk) b("gear", w.svSettings, function () { openDlg(s.id); }); // R6-faults: the strategy test's lines are set in its own panel
        b("x", w.svRemove, function () { remove(s.id); renderOn(); standing(); if (q.focus) q.focus(); });
      })(a[j].spec);
      onBox.hidden = fresh && !n;
      if (setBox && n) setBox.hidden = false;
      fresh = false;
      if (!n) { var none = mk("p", "ecv-none", onBox); none.textContent = w.svNone; }
      else if (n > 1) {
        var cl = mk("button", "ecv-link", head);
        cl.type = "button";
        cl.textContent = w.svClear;
        attr(cl, "data-ec-item", "1");
        cl.tabIndex = -1;
        on(cl, "click", function () {
          closeDlg(false);
          if (pick) endPick(false);
          set([]); // R6-faults: the custom formulas and the strategy test's lines too; one step of undo brings all back
          ctx.announce(w.svCleared);
          renderOn(); standing();
          if (q.focus) q.focus();
        });
      }
    }
    var setBox = null;
    renderOn();

    // My set-ups (only where the page gave the chart somewhere to keep them).
    if (ctx.store.has()) {
      setBox = mk("div", "ec-ind-grp ecv-sets", box);
      var renderSets = function () {
        while (setBox.firstChild) setBox.removeChild(setBox.firstChild);
        var sets = ecvSetsParse(ctx.store.get(ECV_SETS)), head = mk("div", "ec-ind-head", setBox);
        head.textContent = w.svSets;
        head.id = uid + "-svsets";
        attr(setBox, "role", "group");
        attr(setBox, "aria-labelledby", head.id);
        if (!sets.length) { var none = mk("p", "ecv-none", setBox); none.textContent = w.svSetsNone; }
        for (var j = 0; j < sets.length; j++) (function (st) {
          var row = mk("div", "ecv-set", setBox), use = mk("button", "ec-mi ecv-use", row);
          use.type = "button";
          use.tabIndex = -1;
          attr(use, "data-ec-item", "1");
          attr(use, "aria-label", fill(w.svSetApply, { name: st.name }));
          ctx.span("ecv-add-n", use, st.name);
          ctx.span("ec-mi-note", use, fill(w.svSetCount, { count: num(st.ind.length) }));
          on(use, "click", function () {
            closeDlg(false);
            set(ecLayoutInd(st.ind));
            ctx.announce(fill(w.svSetApplied, { name: st.name, count: num(st.ind.length) }));
            renderOn(); standing();
          });
          var del = mini(row, "x", fill(w.svSetDelete, { name: st.name }), function () {
            var left = [], all = ecvSetsParse(ctx.store.get(ECV_SETS));
            for (var z = 0; z < all.length; z++) if (all[z].name !== st.name) left.push(all[z]);
            ctx.store.set(ECV_SETS, left.length ? ecvSetsText(left) : null);
            ctx.announce(fill(w.svSetDeleted, { name: st.name }));
            renderSets();
            if (nm.focus) nm.focus();
          });
          attr(del, "data-ec-item", "1");
          del.tabIndex = -1;
        })(sets[j]);
        var form = mk("div", "ecv-setform", setBox), nm = mk("input", "ecv-q", form), sv = mk("button", "ecv-btn", form);
        nm.type = "text";
        nm.maxLength = 40;
        nm.placeholder = w.svSetName;
        attr(nm, "aria-label", w.svSetName);
        attr(nm, "autocomplete", "off");
        sv.type = "button";
        sv.textContent = w.svSetSave;
        attr(sv, "data-ec-item", "1");
        sv.tabIndex = -1;
        function save() {
          var name = ecDrawText(nm.value).slice(0, 40), ind = ecLayoutInd(list());
          if (!name || !ind.length) { say(w.svSetNeed); ctx.announce(w.svSetNeed); return; }
          var out = [{ name: name, ind: ind }], all = ecvSetsParse(ctx.store.get(ECV_SETS));
          for (var z = 0; z < all.length && out.length < ECV_SETS_MAX; z++) if (all[z].name !== name) out.push(all[z]);
          ctx.store.set(ECV_SETS, ecvSetsText(out));
          ctx.announce(fill(w.svSetSaved, { name: name }));
          standing();
          renderSets();
        }
        on(sv, "click", save);
        on(nm, "keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); save(); } });
      };
      renderSets();
      setBox.hidden = onBox.hidden && !ecvSetsParse(ctx.store.get(ECV_SETS)).length; // R6-faults: nothing to save and none saved
    }

    // Every indicator, by group.
    for (g = 0; g < H.indGroups.length; g++) {
      var grp = mk("div", "ec-ind-grp", box), head = mk("div", "ec-ind-head", grp), any = false;
      head.id = uid + "-svg" + g;
      head.textContent = w[H.indGroups[g][0]];
      var no = {}; // R6-faults: the ones this chart lacks something for, by what it is
      attr(grp, "role", "group");
      attr(grp, "aria-labelledby", head.id);
      for (k = 0; k < H.indGroups[g][1].length; k++) (function (t) {
        if (!has(t)) { var why = lacks(t); if (why) (no[why] = no[why] || []).push(t); return; }
        any = true;
        var b = mk("button", "ec-mi ecv-add", grp), def = H.ind[t];
        b.type = "button";
        b.tabIndex = -1;
        attr(b, "data-ec-item", "1");
        var note = t === "volume" ? w.volS : w[t + "S"] || ""; // seen beside the name, so it is in the name that is read too
        attr(b, "aria-label", fill(w.svAddTip, { name: w[t] + (note && w[t].indexOf(note) < 0 ? ", " + note : "") }));
        ctx.span("ecv-add-n", b, w[t]);
        attr(ctx.span("ec-mi-note", b, note), "aria-hidden", "true");
        svg("plus", b);
        if ((def.hl || ECV_HL.indexOf(t) >= 0) && !D.hasOHLC) b.title = w.svClosesOnly;
        on(b, "click", function () {
          var id = add(t);
          if (!id) { say(w.svNoRoom); return; }
          renderOn(); standing();
          // One that starts at a bar is placed on the chart at once: the menu makes way for it.
          if (def.tm) { ctx.closeMenu(false); startPick(id); }
        });
        rows.push({ b: b, grp: grp, hay: w[t] + " " + (w[t + "S"] || "") + " " + t + " " + (ECV_AKA[t] || "") });
      })(H.indGroups[g][1][k]);
      // R6-faults: greyed at the end of the group, under the reason, so that nobody looks for a VWAP that is not there.
      for (var ry in no) (function (why, l) {
        any = true;
        var p = mk("p", "ecv-why", grp);
        p.id = uid + "-svw" + (++seq);
        p.textContent = why;
        for (var z = 0; z < l.length; z++) {
          var b = mk("button", "ec-mi ecv-add ecv-off", grp), t = l[z];
          b.type = "button";
          b.tabIndex = -1;
          attr(b, "data-ec-item", "1");
          attr(b, "aria-disabled", "true");
          attr(b, "aria-describedby", p.id);
          ctx.span("ecv-add-n", b, w[t]);
          attr(ctx.span("ec-mi-note", b, t === "volume" ? w.volS : w[t + "S"] || ""), "aria-hidden", "true");
          on(b, "click", function () { ctx.announce(why); });
          rows.push({ b: b, grp: grp, off: p, hay: w[t] + " " + (w[t + "S"] || "") + " " + t + " " + (ECV_AKA[t] || "") });
        }
      })(ry, no[ry]);
      if (!any) box.removeChild(grp); else heads.push(grp);
    }
    function filter() {
      var text = q.value || "", shown = 0, j;
      for (j = 0; j < heads.length; j++) heads[j].ecvN = 0;
      for (j = 0; j < rows.length; j++) if (rows[j].off) rows[j].off.hidden = true;
      for (j = 0; j < rows.length; j++) {
        var ok = ecvMatch(rows[j].hay, text);
        rows[j].b.hidden = !ok;
        if (ok && rows[j].off) rows[j].off.hidden = false;
        if (ok) { rows[j].grp.ecvN++; shown++; }
      }
      for (j = 0; j < heads.length; j++) heads[j].hidden = !heads[j].ecvN;
      // While something is typed, the list of what is on the chart and the set-ups make way for what was found.
      var typing = !!ecvFold(text);
      onBox.hidden = typing;
      if (setBox) setBox.hidden = typing;
      if (!shown) say(fill(w.svNoMatch, { text: text.slice(0, 40) })); else standing();
    }
    on(q, "input", filter);
    // Enter in the search box adds the first indicator found.
    on(q, "keydown", function (e) {
      if (e.key !== "Enter") return;
      e.preventDefault();
      for (var j = 0; j < rows.length; j++) if (!rows[j].b.hidden && !rows[j].off) { rows[j].b.click(); return; }
    });
    // The arrow keys step through the rows that show: the engine's own stepping would stop at one the search has
    // hidden. (This listener is added before the engine's, so it answers first.)
    on(box, "keydown", function (e) {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Home" && e.key !== "End") return;
      if (e.target && (e.target.type === "number" || (e.target.type === "text" && e.key !== "ArrowDown" && e.key !== "ArrowUp"))) return;
      if ((e.key === "Home" || e.key === "End") && e.target === q) return;
      var all = box.querySelectorAll ? box.querySelectorAll("[data-ec-item]") : [], arr = [], j;
      for (j = 0; j < all.length; j++) {
        var n = all[j], shown = true;
        while (n && n !== box) { if (n.hidden) { shown = false; break; } n = n.parentNode; }
        if (shown && !all[j].disabled) arr.push(all[j]);
      }
      if (!arr.length) return;
      var at = arr.indexOf(e.target), to = e.key === "Home" ? 0 : e.key === "End" ? arr.length - 1 : (at + (e.key === "ArrowDown" ? 1 : -1) + arr.length) % arr.length;
      e.preventDefault();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
      if (arr[to].focus) arr[to].focus();
    });
    standing();
    menuNow = { box: box, renderOn: renderOn, standing: standing };
    return box;
  }

  // ---- the settings dialog ----
  // One dialog for every indicator: its inputs, then its look. Every change shows on the chart at once (it is the
  // chart's own list that changes, so undo takes each step back). The dialog is not modal: the chart beside it can be
  // scrolled while a length is tried out. Escape or Done closes it and gives the focus back to where it came from.
  function closeDlg(focus) {
    if (!dlg) return;
    var d = dlg;
    dlg = null;
    clearTimeout(d.timer);
    if (d.box.parentNode) d.box.parentNode.removeChild(d.box);
    if (focus) refocus(d.id);
  }
  function openDlg(id) {
    var f = ecvFind(list(), id);
    if (!f) return;
    // A formula with input()s has its boxes here; one without has nothing to set but its text.
    if (f.spec.type === "formula" && !H.fx.inputs(f.spec.src).length) { ctx.closeMenu(false); ctx.editFormula(id); return; }
    ctx.closeMenu(false);
    closeDlg(false);
    var box = mk("div", "ecv-dlg" + (ctx.L().sheet ? " ecv-sheet" : ""), ctx.root);
    attr(box, "role", "dialog");
    attr(box, "aria-labelledby", uid + "-svt");
    // Beside the price axis, not over it: the last price stays in sight (on the right in every page, as the axis is).
    if (!ctx.L().sheet && ctx.L().axisW) box.style.right = Math.round(ctx.L().axisW + 8) + "px";
    dlg = { id: id, box: box, timer: 0, n: ++seq };
    on(box, "keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); stop(e); closeDlg(true); } });
    on(box, "pointerdown", stop);
    renderDlg();
    var first = box.querySelector ? box.querySelector("[data-ecv-first]") : null;
    if (first && first.focus) first.focus();
  }
  function renderDlg() {
    if (!dlg) return;
    var f = ecvFind(list(), dlg.id);
    if (!f) { closeDlg(false); return; }
    var box = dlg.box, w = W(), s = f.spec, def = H.ind[s.type], D = ctx.D(), k, did = uid + "-sv" + dlg.n, firstSet = false;
    while (box.firstChild) box.removeChild(box.firstChild);
    var top = mk("div", "ecv-dlg-top", box), title = mk("h3", "ecv-dlg-t", top);
    title.id = uid + "-svt";
    title.textContent = fill(w.svTitle, { name: longName(s) });
    mini(top, "x", w.svCloseTip, function () { closeDlg(true); }, "ecv-dlg-x");
    var body = mk("div", "ecv-dlg-body", box);
    function first(el) { if (!firstSet) { firstSet = true; attr(el, "data-ecv-first", "1"); } }
    function spec() { var x = ecvFind(list(), dlg.id); return x ? x.spec : s; }
    // A change from the inputs: the chart at once, then the look's rows again (a setting may add or take lines).
    function apply(part, quiet) {
      if (!dlg) return;
      dlg.id = patch(dlg.id, part);
      title.textContent = fill(w.svTitle, { name: longName(spec()) });
      if (!quiet) renderStyle();
    }
    function field(parent, label, id) {
      var fl = mk("div", "ecv-f", parent), lb = mk("label", "ecv-l", fl);
      lb.textContent = label;
      attr(lb, "for", id);
      return fl;
    }
    function select(parent, id, opts, cur, fn) {
      var sel = mk("select", "ecv-sel", parent);
      sel.id = id;
      for (var j = 0; j < opts.length; j++) { var op = mk("option", "", sel); op.value = opts[j][0]; op.textContent = opts[j][1]; if (opts[j][0] === cur) op.selected = true; }
      sel.value = cur;
      on(sel, "change", function () { fn(sel.value); });
      return sel;
    }

    // A formula's own settings, its input()s: the number in its text is replaced, so whatever keeps the text keeps them.
    if (s.type === "formula") {
      var fs = mk("div", "ecv-sec", body), fh = mk("h4", "ecv-h", fs), fg = mk("div", "ecv-grid", fs), bad = mk("p", "ecv-note", fs), al = H.fx.inputs(s.src);
      fh.textContent = w.svInputs;
      bad.hidden = true;
      attr(bad, "role", "status");
      for (k = 0; k < al.length; k++) (function (q, at) {
        var id = did + "-x" + at, fl = field(fg, q.name, id), inp = mk("input", "ecv-in", fl);
        inp.id = id; inp.type = "number"; inp.step = String(q.step); inp.value = String(q.v);
        if (q.min !== null) inp.min = String(q.min);
        if (q.max !== null) inp.max = String(q.max);
        inp.inputMode = q.step < 1 ? "decimal" : "numeric";
        first(inp);
        function go(sync) {
          var v = H.num(inp.value), g = ecvFind(list(), dlg.id), part = {}, l, e, C, t;
          if (H.ok(v) && g) {
            part[q.name] = v;
            t = H.fx.set(g.spec.src, part); C = H.fx.compile(t);
            bad.hidden = C.ok;
            bad.textContent = C.ok ? "" : H.fx.message(C.err, t, w);
            if (C.ok && t !== g.spec.src) { l = list().slice(); e = H.copy({}, l[g.at]); e.src = t; delete e.inputs; l[g.at] = e; set(l); }
          }
          if (sync && g) { g = ecvFind(list(), dlg.id); inp.value = String(H.fx.inputs(g.spec.src)[at].v); }
        }
        on(inp, "input", function () { clearTimeout(dlg.timer); dlg.timer = setTimeout(function () { if (dlg && dlg.box === box) go(false); }, 300); });
        on(inp, "change", function () { clearTimeout(dlg.timer); go(true); });
      })(al[k], k);
      var fe = mk("button", "ecv-btn", fs);
      fe.type = "button";
      fe.textContent = w.fxSettings;
      on(fe, "click", function () { var id = dlg.id; closeDlg(false); ctx.editFormula(id); });
      return;
    }

    // Inputs.
    var anyIn = false, sec = mk("div", "ecv-sec", body), h1 = mk("h4", "ecv-h", sec), grid = mk("div", "ecv-grid", sec);
    h1.textContent = w.svInputs;
    for (k in def.p) (function (p) {
      anyIn = true;
      var id = did + "-p-" + p, r = (def.par && def.par[p]) || H.par[p] || [1, 1000, 1], fl = field(grid, w[p] || p, id), inp = mk("input", "ecv-in", fl);
      inp.id = id;
      inp.type = "number";
      inp.min = String(r[0]); inp.max = String(r[1]); inp.step = String(r[2]);
      inp.value = String(s[p]);
      inp.inputMode = r[2] < 1 ? "decimal" : "numeric";
      first(inp);
      function go(sync) {
        var v = H.num(inp.value);
        if (H.ok(v)) { var part = {}; part[p] = v; apply(part); }
        if (sync) inp.value = String(spec()[p]);
      }
      on(inp, "input", function () { clearTimeout(dlg.timer); dlg.timer = setTimeout(function () { if (dlg && dlg.box === box) go(false); }, 300); });
      on(inp, "change", function () { clearTimeout(dlg.timer); go(true); });
    })(k);
    if (def.src) {
      anyIn = true;
      var so = [];
      for (k = 0; k < H.sources.length; k++) so.push([H.sources[k], w["svO_" + H.sources[k]]]);
      first(select(field(grid, w.src, did + "-src"), did + "-src", so, s.src, function (v) { apply({ src: v }); }));
    }
    if (def.e) for (k in def.e) (function (e) {
      anyIn = true;
      var eo = [];
      for (var j = 0; j < def.e[e].length; j++) eo.push([def.e[e][j], w["svO_" + def.e[e][j]]]);
      first(select(field(grid, w[e] || e, did + "-e-" + e), did + "-e-" + e, eo, s[e], function (v) { var part = {}; part[e] = v; apply(part); }));
    })(k);
    if (def.tm && D.n) {
      anyIn = true;
      for (k = 0; k < def.tm.length; k++) (function (tk) {
        var fl = mk("div", "ecv-f ecv-f-wide", grid), lb = mk("span", "ecv-l", fl), line = mk("div", "ecv-tm", fl), out = mk("span", "ecv-tm-v", line);
        lb.textContent = w["tm" + tk.charAt(0).toUpperCase() + tk.slice(1)];
        function at() { var it = itemOf(dlg.id), hs = it && it.R.handles; for (var j = 0; hs && j < hs.length; j++) if (hs[j].k === tk) return hs[j].i; return -1; }
        function show() { var i = at(); out.textContent = i >= 0 ? ctx.barDate(i, true) : ""; }
        function step(dir) {
          var i = at(), DD = ctx.D();
          if (i < 0) return;
          i = Math.max(0, Math.min(DD.n - 1, i + dir));
          var part = {};
          part[tk] = DD.t[i];
          apply(part, true);
          show();
        }
        first(mini(line, "prev", w.svEarlier + ": " + lb.textContent, function () { step(-1); }));
        mini(line, "next", w.svLater + ": " + lb.textContent, function () { step(1); });
        show();
      })(def.tm[k]);
      var pk = mk("button", "ecv-btn ecv-f-wide", grid);
      pk.type = "button";
      pk.textContent = w.svPick;
      on(pk, "click", function () { var id = dlg.id; closeDlg(false); startPick(id); });
    }
    if (def.f) {
      var fb = mk("div", "ecv-checks", sec);
      for (k in def.f) (function (fk) {
        anyIn = true;
        var lb = mk("label", "ecv-chk", fb), cb = mk("input", "", lb);
        cb.type = "checkbox";
        cb.checked = !!s[fk];
        first(cb);
        ctx.span("", lb, w[fk] || fk);
        on(cb, "change", function () { var part = {}; part[fk] = !!cb.checked; apply(part); });
      })(k);
    }
    if (s.type === "patterns") {
      // The exact rules, a press away.
      var how = mk("button", "ecv-link", sec), rules = mk("div", "ecv-rules", sec);
      how.type = "button";
      how.textContent = w.svPatHow;
      rules.id = did + "-rules";
      rules.hidden = true;
      attr(how, "aria-expanded", "false");
      attr(how, "aria-controls", rules.id);
      for (k = 0; k <= 8; k++) { var pr = mk("p", "", rules); pr.textContent = w["svPat" + k]; }
      on(how, "click", function () { rules.hidden = !rules.hidden; attr(how, "aria-expanded", rules.hidden ? "false" : "true"); });
    }
    if ((def.hl || ECV_HL.indexOf(s.type) >= 0) && !D.hasOHLC) { var cn = mk("p", "ecv-note", sec); cn.textContent = w.svClosesOnly; }
    if (!anyIn) { h1.hidden = true; grid.hidden = true; }

    // Style.
    var sec2 = mk("div", "ecv-sec", body), h2 = mk("h4", "ecv-h", sec2), vis = mk("label", "ecv-chk", sec2), vcb = mk("input", "", vis), st = mk("div", "ecv-style", sec2);
    h2.textContent = w.svStyle;
    vcb.type = "checkbox";
    vcb.checked = !s.hidden;
    first(vcb);
    ctx.span("", vis, w.svVisible);
    attr(vcb, "data-ecv-vis", "1");
    // The dialog is drawn again (the look's rows come or go): the focus goes back to this box.
    on(vcb, "change", function () {
      toggleHidden(dlg.id, true);
      var again = dlg && dlg.box.querySelector ? dlg.box.querySelector("[data-ecv-vis]") : null;
      if (again && again.focus) again.focus();
    });
    function listOf(key, none, j, v) {
      var cur = spec()[key], a = cur ? cur.slice() : [];
      while (a.length <= j) a.push(none);
      a[j] = v;
      return a;
    }
    function renderStyle() {
      while (st.firstChild) st.removeChild(st.firstChild);
      var it = itemOf(dlg.id), sp = spec();
      if (!it || it.off) return;
      for (var j = 0; j < it.R.lines.length; j++) (function (j) {
        var ln = it.R.lines[j];
        if ((ln.hide && !ln.ax) || ln.as != null) return;
        var name = lineName(it, j), row = mk("div", "ecv-ln", st), cid = did + "-c" + j;
        attr(row, "role", "group");
        attr(row, "aria-label", name);
        ctx.span("ecv-ln-n", row, name);
        var col = mk("input", "ecv-col", row);
        col.type = "color";
        col.id = cid;
        col.value = ecvHex(ctx.indColor(it, j));
        attr(col, "aria-label", fill(w.svColorOf, { line: name }));
        on(col, "input", function () { apply({ colors: listOf("colors", "", j, col.value) }, true); au.disabled = false; });
        var au = mk("button", "ecv-link", row);
        au.type = "button";
        au.textContent = w.svAuto;
        attr(au, "aria-label", w.svAuto + ": " + fill(w.svAutoColor, { line: name })); // the name holds the word on the button (WCAG 2.5.3)
        au.disabled = !(sp.colors && sp.colors[j]);
        on(au, "click", function () { apply({ colors: listOf("colors", "", j, "") }, true); var i2 = itemOf(dlg.id); if (i2) col.value = ecvHex(ctx.indColor(i2, j)); au.disabled = true; });
        if (ln.ax === "mark" || ln.ax === "box" || ln.dots) return;
        var wo = [["0", w.svAuto]], q;
        for (q = 1; q <= 4; q++) wo.push([String(q), fill(w.svPx, { n: num(q) })]);
        var ws = select(row, did + "-w" + j, wo, String((sp.widths && sp.widths[j]) || 0), function (v) { apply({ widths: listOf("widths", 0, j, +v) }, true); });
        attr(ws, "aria-label", fill(w.svWidthOf, { line: name }));
        var ds = select(row, did + "-d" + j, [["", w.svSolid], ["dash", w.svDashed], ["dot", w.svDotted]], (sp.dashes && sp.dashes[j]) || "", function (v) { apply({ dashes: listOf("dashes", "", j, v) }, true); });
        attr(ds, "aria-label", fill(w.svDashOf, { line: name }));
      })(j);
    }
    renderStyle();

    // The foot.
    var foot = mk("div", "ecv-dlg-foot", box), rs = mk("button", "ecv-link", foot), sd = mk("button", "ecv-btn", foot), dn = mk("button", "ecv-btn ecv-main", foot);
    rs.type = sd.type = dn.type = "button";
    rs.textContent = w.svReset; sd.textContent = w.svSaveDef; dn.textContent = w.svDone;
    on(rs, "click", function () {
      dlg.id = patch(dlg.id, {}, true, true);
      ctx.announce(fill(w.svResetDone, { name: longName(spec()) }));
      renderDlg();
      var b2 = dlg && dlg.box.querySelector ? dlg.box.querySelector("[data-ecv-first]") : null;
      if (b2 && b2.focus) b2.focus();
    });
    sd.hidden = !ctx.store.has();
    on(sd, "click", function () {
      if (!ctx.store.has()) { ctx.announce(w.svNoStore); return; }
      var d = defaults(), sp = spec(), e = ecvEntry(sp, ""), j;
      delete e.hidden;
      if (def.tm) for (j = 0; j < def.tm.length; j++) delete e[def.tm[j]];
      d[sp.type] = e;
      // Settings that are the built-in ones need no keeping.
      var plain = true;
      for (j in e) if (j !== "type" && String(e[j]) !== String(ecvEntry(ecIndSpec(sp.type), "")[j])) plain = false;
      if (plain) delete d[sp.type];
      var anyD = false;
      for (j in d) anyD = true;
      ctx.store.set(ECV_DEF, anyD ? JSON.stringify({ v: 1, d: d }) : null);
      ctx.announce(fill(w.svSavedDef, { name: w[sp.type + "S"] || sp.type }));
      ctx.flash(w.svSaveDef + " \u2713");
    });
    on(dn, "click", function () { closeDlg(true); });
  }

  // ---- a start chosen on the chart ----
  // The reader clicks the bar an anchored VWAP starts from, or the first and last bar of a fixed range; with the
  // keyboard, the arrow keys move the chart's crosshair and Enter chooses the bar under it. Escape cancels.
  function showHint(text) {
    hideHint();
    hintEl = mk("div", "ecv-hint", ctx.stage);
    attr(hintEl, "role", "status");
    ctx.span("", hintEl, text);
    var c = mk("button", "ecv-link", hintEl);
    c.type = "button";
    c.textContent = W().svPickCancel;
    on(hintEl, "pointerdown", stop);
    on(c, "click", function (e) { stop(e); endPick(false); ctx.focusStage(); });
    ctx.announce(text);
  }
  function hideHint() { if (hintEl && hintEl.parentNode) hintEl.parentNode.removeChild(hintEl); hintEl = null; }
  function startPick(id) {
    var f = ecvFind(list(), id), def = f ? H.ind[f.spec.type] : null, w = W();
    if (!def || !def.tm || !ctx.D().n) return;
    endPick(false);
    pick = { id: id, keys: def.tm, at: 0, vals: {} };
    ctx.stage.classList.add("ec-drawing");
    var fg = ctx.media("(pointer: coarse)"); // R6-faults
    showHint(def.tm.length > 1 ? fg ? w.rfTapFrom : w.svPickFrom : fg ? w.rfTapStart : w.svPickHint);
    ctx.focusStage();
  }
  function endPick() {
    if (!pick) return;
    pick = null;
    ctx.stage.classList.remove("ec-drawing");
    hideHint();
    ctx.want();
  }
  function pickAt(i) {
    var D = ctx.D(), w = W();
    if (!pick || !D.n) return;
    i = Math.max(0, Math.min(D.n - 1, i));
    pick.vals[pick.keys[pick.at]] = D.t[i];
    pick.at++;
    if (pick.at < pick.keys.length) { showHint(w.svPickTo); ctx.want(); return; }
    var part = {}, id = pick.id, k, f = ecvFind(list(), id), name = f ? nameOf(f.spec) : "";
    for (k = 0; k < pick.keys.length; k++) part[pick.keys[k]] = pick.vals[pick.keys[k]];
    if (pick.keys.length === 2 && part[pick.keys[0]] > part[pick.keys[1]]) { var sw = part[pick.keys[0]]; part[pick.keys[0]] = part[pick.keys[1]]; part[pick.keys[1]] = sw; }
    endPick();
    id = patch(id, part);
    if (pick === null) {
      var dt = function (t) { return ctx.dateText(t, ctx.intraday() ? "shortT" : "short"); };
      ctx.announce(part.from != null ? fill(w.svRanged, { name: name, from: dt(part.from), to: dt(part.to) }) : fill(w.svPicked, { name: name, date: dt(part[Object.keys ? Object.keys(part)[0] : "at"]) }));
    }
  }
  // The handles of the starts in view: [{ id, k, i, x }], for the pointer.
  function handles() {
    var a = ctx.inds(), out = [], L = ctx.L();
    for (var k = 0; k < a.length; k++) {
      var hs = a[k].R.handles;
      if (!hs || a[k].off) continue;
      for (var j = 0; j < hs.length; j++) { var x = ctx.X(hs[j].i + (hs[j].k === "to" ? 0.5 : hs[j].k === "from" ? -0.5 : 0)); if (x >= -4 && x <= L.plotW + 4) out.push({ id: a[k].spec.id, k: hs[j].k, i: hs[j].i, x: x }); }
    }
    return out;
  }
  function handleAt(pt, z, touch) {
    if (!z || z.k !== "plot" || !z.p || !z.p.price) return null;
    var hs = handles(), r = touch ? 14 : 7, foot = z.p.top + z.p.h, best = null;
    if (pt.y < foot - (touch ? 30 : 18)) return null;
    for (var k = 0; k < hs.length; k++) if (Math.abs(pt.x - hs[k].x) <= r && (!best || Math.abs(pt.x - hs[k].x) < Math.abs(pt.x - best.x))) best = hs[k];
    return best;
  }

  // ---- drawing what a line cannot show ----
  function Xd(i) { return ctx.X(i) * ctx.L().dpr; }
  // The profile of the bars in view, worked out again only when the view holds other bars; while a very long history
  // is being scrolled it is worked out a few times a second at most, and the last one drawn in between.
  function liveProfile(it) {
    var L = ctx.L(), D = ctx.D(), s = it.spec, i0 = Math.max(0, L.i0), i1 = Math.min(D.n - 1, L.i1);
    var key = i0 + ":" + i1 + ":" + s.vpRows + ":" + s.vpVa + ":" + ctx.dataVer(), c = vpKeep[s.id], now = Date.now();
    if (c && c.key === key) return c.prof;
    if (c && i1 - i0 > 20000 && now - c.at < 150) {
      if (!vpTimer) vpTimer = ctx.later(function () { vpTimer = 0; ctx.want(true); }, 160);
      return c.prof;
    }
    var prof = i1 >= i0 ? hsVolProfile({ n: D.n, ohlc: D.hasOHLC, o: D.o, h: D.h, l: D.l, c: D.c, v: D.v }, i0, i1, s.vpRows, s.vpVa) : null;
    vpKeep[s.id] = { key: key, prof: prof, at: now };
    return prof;
  }
  function drawProfile(p, c, it, vp) {
    var s = it.spec, L = ctx.L(), d = L.dpr, pal = ctx.pal(), pr, x0 = 0, x1 = L.plotW, r;
    if (vp.list) {
      // One for each period in view, the ones too narrow to read left out.
      for (r = Math.max(0, ecvSessionAt(vp.list, Math.max(0, L.i0))); r < vp.list.length && vp.list[r].i0 <= L.i1; r++) if ((vp.list[r].i1 - vp.list[r].i0 + 1) * L.sp >= 14) drawProfile(p, c, it, { i0: vp.list[r].i0, i1: vp.list[r].i1, prof: vp.list[r].prof() });
      return;
    }
    if (vp.live) pr = liveProfile(it);
    else { pr = vp.prof; x0 = ctx.X(vp.i0 - 0.5); x1 = ctx.X(vp.i1 + 0.5); }
    it.vp = pr;
    if (!pr || x1 < 0 || x0 > L.plotW) return;
    var width = (x1 - x0) * s.vpWidth / 100, right = s.side === "right", total = s.mode === "total" || !!pr.slots, rowH = Math.abs(ctx.yd(p, p.F.f(pr.lo + pr.step)) - ctx.yd(p, p.F.f(pr.lo))), cell = width / pr.max;
    // Market profile: the letters themselves where there is room for them.
    var spell = pr.slots && rowH >= 9 * d && cell >= 6;
    var cu = [H.rgba(pal.riseC, 0.5), H.rgba(pal.riseC, 0.22)], cd = [H.rgba(pal.fallC, 0.5), H.rgba(pal.fallC, 0.22)], ct = [H.rgba(pal.accentC, 0.42), H.rgba(pal.accentC, 0.18)];
    for (r = 0; r < pr.rows; r++) {
      var ya = ctx.yd(p, p.F.f(pr.lo + r * pr.step)), yb = ctx.yd(p, p.F.f(pr.lo + (r + 1) * pr.step));
      if (!(ya === ya && yb === yb)) continue;
      var top = Math.round(Math.min(ya, yb)), hh = Math.max(1, Math.round(Math.abs(ya - yb)) - (Math.abs(ya - yb) > 3 * d ? Math.max(1, Math.floor(d)) : 0));
      var dim = s.vpArea && (r < pr.vaLo || r > pr.vaHi) ? 1 : 0, lu = pr.up[r] / pr.max * width, ld = pr.dn[r] / pr.max * width;
      if (spell) {
        c.font = ctx.font(Math.min(12, rowH / d - 1, cell * 1.4), 600);
        c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = H.rgba(pal.accentC, dim ? 0.5 : 1);
        for (var q = 0; q < pr.slots[r].length; q++) c.fillText(ECV_LET.charAt(pr.slots[r][q] % 52), Math.round((right ? x1 - (q + 0.5) * Math.min(cell, 12) : x0 + 2 + (q + 0.5) * Math.min(cell, 12)) * d), Math.round((ya + yb) / 2));
        continue;
      }
      if (total) { c.fillStyle = ct[dim]; c.fillRect(Math.round((right ? x1 - lu - ld : x0) * d), top, Math.max(1, Math.round((lu + ld) * d)), hh); continue; }
      if (lu > 0) { c.fillStyle = cu[dim]; c.fillRect(Math.round((right ? x1 - lu : x0) * d), top, Math.max(1, Math.round(lu * d)), hh); }
      if (ld > 0) { c.fillStyle = cd[dim]; c.fillRect(Math.round((right ? x1 - lu - ld : x0 + lu) * d), top, Math.max(1, Math.round(ld * d)), hh); }
    }
    if (!vp.live) {
      // The range's own edges, faintly.
      c.fillStyle = H.rgba(pal.mutedC, 0.45);
      c.fillRect(Math.round(x0 * d), ctx.R(p.top), ctx.lw1(), ctx.R(p.h));
      c.fillRect(Math.round(x1 * d), ctx.R(p.top), ctx.lw1(), ctx.R(p.h));
    }
    if (s.vpPoc && (vp.live || x1 - x0 >= 40)) {
      var yp = ctx.yd(p, p.F.f(pr.pocPrice));
      if (yp === yp) {
        c.fillStyle = pal.accent;
        c.fillRect(Math.round(Math.max(0, x0) * d), Math.round(yp) - Math.floor(ctx.lw1() / 2), Math.round((Math.min(L.plotW, x1) - Math.max(0, x0)) * d), ctx.lw1());
        c.font = ctx.font(10, 600);
        c.textBaseline = "bottom";
        c.textAlign = right ? "left" : "right";
        ctx.halo(c, W().svPoc, Math.round((right ? Math.max(0, x0) + 5 : Math.min(L.plotW, x1) - 5) * d), Math.round(yp) - 2 * d, pal.accent);
      }
    }
  }
  // Where a flat level's value changes (the first bar of each period), found once for an indicator's figures.
  function runsOf(R) {
    if (R.runs) return R.runs;
    var a = R.lines[0].a, n = a.length, out = [], prev = NaN;
    for (var i = 0; i < n; i++) { var v = a[i]; if (v !== prev && (v === v || prev === prev)) { out.push(i); prev = v; } }
    R.runs = out;
    return out;
  }
  // Pivot levels: a level across each period, with its name at the end of the last one in view. Periods narrower
  // than six pixels are not drawn: the levels would be a blur.
  function drawFlats(p, c, it) {
    var L = ctx.L(), d = L.dpr, R = it.R, runs = runsOf(R), D = ctx.D(), i0 = Math.max(0, L.i0), i1 = Math.min(D.n - 1, L.i1), lo = 0, hi = runs.length, j, r;
    if (i1 < i0 || !runs.length) return;
    while (lo < hi) { var mid = (lo + hi) >> 1; if (runs[mid] <= i0) lo = mid + 1; else hi = mid; }
    var r0 = Math.max(0, lo - 1), lastR = -1, pw = L.plotW * d;
    for (j = 0; j < R.lines.length; j++) {
      var ln = R.lines[j];
      if (ln.ax !== "flat") continue;
      var a = ln.a, col = ctx.indColor(it, j), wd = ((it.spec.widths && it.spec.widths[j]) || ln.w || 1.5) * d, ds = it.spec.dashes && it.spec.dashes[j], any = false;
      c.beginPath();
      for (r = r0; r < runs.length && runs[r] <= i1; r++) {
        var s0 = runs[r], e0 = r + 1 < runs.length ? runs[r + 1] : D.n, v = a[s0];
        if (!(v === v)) continue;
        var xa = Xd(s0 - 0.5), xb = r + 1 < runs.length ? Xd(e0 - 0.5) : Math.max(Xd(e0 - 0.5), pw), y = ctx.yd(p, p.F.f(v));
        if (xb - xa < 6 * d || !(y === y)) continue;
        y = Math.round(y) + (Math.round(wd) % 2 ? 0.5 : 0);
        c.moveTo(Math.max(0, xa), y); c.lineTo(Math.min(pw, xb), y);
        any = true; lastR = r;
      }
      if (!any) continue;
      if (ds && c.setLineDash) c.setLineDash(ds === "dot" ? [0.01, 2.5 * wd] : [5 * wd, 3.5 * wd]);
      c.strokeStyle = col; c.lineWidth = wd; c.lineCap = ds === "dot" ? "round" : "butt";
      c.stroke();
      if (ds && c.setLineDash) c.setLineDash([]);
    }
    if (lastR < 0) return;
    // The names, at the right end of the last period drawn.
    var e1 = lastR + 1 < runs.length ? runs[lastR + 1] : D.n, xe = Math.min(pw, lastR + 1 < runs.length ? Xd(e1 - 0.5) : pw) - 4 * d;
    c.font = ctx.font(10, 600);
    c.textAlign = "right";
    c.textBaseline = "bottom";
    for (j = 0; j < R.lines.length; j++) {
      var l2 = R.lines[j], v2 = l2.a[runs[lastR]];
      if (l2.ax !== "flat" || !l2.tag || !(v2 === v2)) continue;
      var y2 = ctx.yd(p, p.F.f(v2));
      if (y2 === y2 && y2 > (p.top + 12) * d && y2 < (p.top + p.h) * d) ctx.halo(c, l2.tag, xe, Math.round(y2) - 2 * d, ctx.indColor(it, j));
    }
  }
  // Fair value gaps and order blocks (R.boxes): each a shaded box from its bar to the bar that ended it, or to the right
  // edge while it stands. Those in view alone.
  function drawBoxes(p, c, it) {
    var L = ctx.L(), d = L.dpr, a = it.R.boxes, k, pw = Math.round(L.plotW * d), rgb = [ecRgb(ctx.indColor(it, 0)), ecRgb(ctx.indColor(it, 1))];
    for (k = 0; k < a.length; k++) {
      var g = a[k], col = rgb[g.up ? 0 : 1];
      if (!col || g.i0 > L.i1 || (g.end >= 0 && g.end < L.i0)) continue;
      var x0 = Math.max(0, Math.round(Xd(g.i0))), x1 = g.end >= 0 ? Math.min(pw, Math.round(Xd(g.end))) : pw, y0 = Math.round(ctx.yd(p, p.F.f(g.hi))), y1 = Math.round(ctx.yd(p, p.F.f(g.lo)));
      if (!(y0 === y0 && y1 === y1) || x1 <= x0 || y1 < p.top * d || y0 > (p.top + p.h) * d) continue;
      c.fillStyle = H.rgba(col, g.end >= 0 ? 0.1 : 0.18);
      c.fillRect(x0, y0, x1 - x0, Math.max(1, y1 - y0));
      c.fillStyle = H.rgba(col, g.end >= 0 ? 0.35 : 0.6);
      c.fillRect(x0, y0, x1 - x0, ctx.lw1());
      c.fillRect(x0, Math.max(y0, y1 - ctx.lw1()), x1 - x0, ctx.lw1());
    }
  }
  // Marks over or under bars (fractals, candlestick patterns): small triangles and dots, drawn while a bar is at
  // least three pixels wide. Marks of two kinds on one side of a bar stand one above the other.
  function drawMarks(p, c, it) {
    var L = ctx.L(), d = L.dpr, R = it.R, D = ctx.D(), i0 = Math.max(0, L.i0), i1 = Math.min(D.n - 1, L.i1), j, i, used = null;
    if (L.sp < 3 || i1 < i0) return;
    var s = Math.max(2.5, Math.min(4.5, L.sp * 0.3)) * d, gap = 4 * d;
    for (j = 0; j < R.lines.length; j++) {
      var ln = R.lines[j];
      if (ln.ax !== "mark") continue;
      var a = ln.a, n = 0, chev = ln.glyph === "chevUp" || ln.glyph === "chevDown";
      c.beginPath();
      for (i = i0; i <= i1; i++) {
        var v = a[i];
        if (!(v === v)) continue;
        var y = ctx.yd(p, p.F.f(v));
        if (!(y === y)) continue;
        var x = Xd(i), key = (ln.above ? "a" : "b") + i, off = 0;
        if (used && used[key]) off = used[key];
        if (!used) used = {};
        used[key] = off + 2 * s + 3 * d;
        var yc = ln.above ? y - gap - s - off : y + gap + s + off;
        if (ln.glyph === "dot") { c.moveTo(x + s * 0.55, yc); c.arc(x, yc, s * 0.55, 0, 2 * Math.PI); }
        else if (chev) { var sg = ln.glyph === "chevUp" ? 1 : -1; c.moveTo(x - s, yc + sg * s * 0.5); c.lineTo(x, yc - sg * s * 0.5); c.lineTo(x + s, yc + sg * s * 0.5); }
        else if (ln.glyph === "up") { c.moveTo(x, yc - s); c.lineTo(x + s, yc + s * 0.8); c.lineTo(x - s, yc + s * 0.8); c.closePath(); }
        else { c.moveTo(x, yc + s); c.lineTo(x + s, yc - s * 0.8); c.lineTo(x - s, yc - s * 0.8); c.closePath(); }
        n++;
      }
      if (!n) continue;
      var col = ln.role ? ctx.indColor(it, j) : (it.spec.colors && it.spec.colors[j]) || ctx.pal().muted;
      // Fractals are open chevrons, patterns filled shapes, so the two can be told apart on one chart.
      if (chev) { c.strokeStyle = col; c.lineWidth = 1.5 * d; c.lineJoin = "round"; c.lineCap = "round"; c.stroke(); }
      else { c.fillStyle = col; c.fill(); }
    }
  }
  // A start's handle: a faint line up the pane and a small tab at its foot, which can be dragged.
  function drawHandles(p, c) {
    var hs = handles(), L = ctx.L(), d = L.dpr, pal = ctx.pal(), foot = (p.top + p.h) * d;
    for (var k = 0; k < hs.length; k++) {
      var x = Math.round(hs[k].x * d), hot = (drag && drag.id === hs[k].id && drag.k === hs[k].k);
      c.fillStyle = H.rgba(pal.accentC, hot ? 0.9 : 0.45);
      for (var y = p.top * d; y < foot - 12 * d; y += 6 * d) c.fillRect(x, Math.round(y), ctx.lw1(), Math.round(3 * d));
      c.beginPath();
      c.moveTo(x, foot - 13 * d); c.lineTo(x + 5 * d, foot - 7 * d); c.lineTo(x + 5 * d, foot - 1 * d); c.lineTo(x - 5 * d, foot - 1 * d); c.lineTo(x - 5 * d, foot - 7 * d);
      c.closePath();
      c.fillStyle = pal.accent;
      c.fill();
    }
  }

  // ---- the hooks ----
  var out = {
    indMenu: menu,
    indName: function (it) { return it.spec.type === "formula" ? "" : nameOf(it.spec); },
    legendItem: legendItem,
    busy: function () { return !!pick; },
    escape: function (t) { if (!dlg || (dlg.box.contains && dlg.box.contains(t))) return false; closeDlg(true); return true; },
    under: function (p, c) {
      if (!p.price) return;
      var a = ctx.inds();
      for (var k = 0; k < a.length; k++) if (!a[k].off) { if (a[k].R.vp) drawProfile(p, c, a[k], a[k].R.vp); if (a[k].R.boxes) drawBoxes(p, c, a[k]); }
    },
    paint: function (p, c) {
      if (!p.price) return;
      var a = ctx.inds(), k, j, flat, mark, any = false;
      for (k = 0; k < a.length; k++) {
        if (a[k].off) continue;
        flat = mark = false;
        for (j = 0; j < a[k].R.lines.length; j++) { if (a[k].R.lines[j].ax === "flat") flat = true; else if (a[k].R.lines[j].ax === "mark") mark = true; }
        if (flat) drawFlats(p, c, a[k]);
        if (mark) drawMarks(p, c, a[k]);
        if (a[k].R.handles) any = true;
      }
      if (any) drawHandles(p, c);
      if (!!ctx.paneMaxed() !== !!restoreEl) syncRestore();
    },
    // For the 3D view (src/chart-ind3d.js), whose list of indicators then holds one alone.
    ink: function (x) { out[x.after ? "paint" : "under"](x.p, x.c); },
    down: function (pt, z, e, touch) {
      if (pick) { if (z && z.k === "plot") { pickAt(ctx.idxAt(pt.x)); return true; } return false; }
      var h = handleAt(pt, z, touch);
      if (!h) return false;
      drag = { id: h.id, k: h.k, i: h.i, moved: false };
      return true;
    },
    move: function (pt) {
      if (!drag) return;
      var D = ctx.D(), i = Math.round(ctx.view().from + pt.x / ctx.L().sp + (drag.k === "to" ? -0.5 : drag.k === "from" ? 0.5 : 0));
      i = Math.max(0, Math.min(D.n - 1, i));
      if (i === drag.i) return;
      drag.i = i; drag.moved = true;
      var part = {};
      part[drag.k] = D.t[i];
      patch(drag.id, part, false);
    },
    up: function () {
      if (!drag) return;
      var g = drag;
      drag = null;
      // The last place is the change that is reported and kept; the steps on the way there were not.
      if (g.moved) { var part = {}; part[g.k] = ctx.D().t[g.i]; patch(g.id, part, true); }
      ctx.want(true);
    },
    hover: function (pt, z) { return pick ? "ec-cross" : handleAt(pt, z, false) ? "ec-ew" : ""; },
    key: function (e) {
      if (pick) {
        if (e.key === "Escape") { endPick(); return true; }
        if (e.key === "Enter" || e.key === " ") { var cr = ctx.cross(), L = ctx.L(); pickAt(cr.on && cr.i >= 0 ? cr.i : Math.min(ctx.D().n - 1, L.i1)); return true; }
        return false;
      }
      if (e.key === "Escape" && ctx.paneMaxed()) { alone(""); return true; }
      return false;
    },
    commands: function (add2) {
      var w = W(), g = w.indicators, k, a = ecvSpecs(list());
      for (k = 0; k < H.indOrder.length; k++) (function (t) {
        if (!has(t)) { if (lacks(t)) add2("ind:" + t, g, w[t] + ": " + lacks(t), function () { ctx.announce(lacks(t)); }, { off: true, kw: (w[t + "S"] || "") + "|" + t + "|" + (ECV_AKA[t] || "") }); return; } // R6-faults
        add2("ind:" + t, g, fill(w.cmdAdd || w.svAddTip, { name: w[t] }), function () { var id = add(t); if (id && H.ind[t].tm) startPick(id); }, { kw: (t === "volume" ? w.volS : w[t + "S"] || "") + "|" + t + "|" + (ECV_AKA[t] || "") });
      })(H.indOrder[k]);
      for (k = 0; k < a.length; k++) (function (s) {
        if (s.type !== "formula" && !has(s.type)) return;
        var name = nameOf(s);
        add2("ind-set:" + s.id, g, fill(w.svCmdSettings, { name: name }), function () { openDlg(s.id); }, { kw: s.type });
        add2("ind-hide:" + s.id, g, fill(s.hidden ? w.svCmdShow : w.svCmdHide, { name: name }), function () { toggleHidden(s.id); }, { kw: s.type });
        add2("ind-off:" + s.id, g, fill(w.cmdRemove || w.svRemove + " {name}", { name: name }), function () { remove(s.id); }, { kw: s.type });
      })(a[k].spec);
      if (ctx.store.has()) {
        var sets = ecvSetsParse(ctx.store.get(ECV_SETS));
        for (k = 0; k < sets.length; k++) (function (st) {
          add2("ind-tpl:" + st.name, g, fill(w.svCmdSet, { name: st.name }), function () { closeDlg(false); set(ecLayoutInd(st.ind)); ctx.announce(fill(w.svSetApplied, { name: st.name, count: num(st.ind.length) })); }, { kw: w.svSets });
        })(sets[k]);
      }
      if (ctx.panes().length > 1) add2("pane:alone", g, ctx.paneMaxed() ? w.svAll : w.svPriceAlone, function () { alone(ctx.paneMaxed() ? "" : "price"); });
    },
    event: function (name, a) {
      if (name === "options" && dlg) {
        if (!ecvFind(list(), dlg.id)) closeDlg(false);
        else if (a && (a.history || a.reset)) renderDlg();
      }
      if (name === "options" && pick && !ecvFind(list(), pick.id)) endPick();
      if (name === "panes" && menuNow && menuNow.box.parentNode) menuNow.standing();
    },
    options: function (part) { if (part && "labels" in part && dlg) renderDlg(); },
    close: function () { closeDlg(false); endPick(); if (vpTimer) ctx.unlater(vpTimer); },
    // For pages and tests: the same actions as the menu, the legend and the dialog.
    api: { add: add, remove: remove, patch: function (id, part) { return patch(id, part); }, hide: toggleHidden, move: move, alone: alone, settings: openDlg, closeSettings: function () { closeDlg(false); }, pick: startPick, name: nameOf, dialog: function () { return dlg ? dlg.box : null; } }
  };
  // c.studies on the chart's handle: add(type, settings?) gives the new indicator's id; remove(id); patch(id, part)
  // gives the id after the change; hide(id) hides or shows; move(id, -1 | 1); alone(id); settings(id) opens the dialog.
  if (handle) handle.studies = out.api;
  return out;
}

// ======================================================================================================================
// 5. Registration
// ======================================================================================================================

var ECV_PLUGIN = {
  name: "studies",
  // h: the engine's tables and helpers. The new indicators join EC_IND and the menu's groups, the words EC_WORDS; the
  // engine's own indicators get their "back" (ECV_BACK) and, where they read highs and lows, hl.
  setup: function (h) { ECV_H = h; this.join(h); },
  join: function (h) { // R6-split: apart from setup(), since the site fetches it later
    var t, g, k, have = {};
    for (t in ECV_IND) if (Object.prototype.hasOwnProperty.call(ECV_IND, t) && !h.ind[t]) { h.ind[t] = ECV_IND[t]; if (h.ind[t].own === undefined) h.ind[t].own = false; }
    for (t in ECV_BACK) if (h.ind[t] && h.ind[t].back === undefined) h.ind[t].back = ECV_BACK[t];
    for (k = 0; k < ECV_HL.length; k++) if (h.ind[ECV_HL[k]]) h.ind[ECV_HL[k]].hl = true;
    for (g in ECV_ORDER) {
      var grp = null;
      // Each goes to the end in turn, so the menu has them in this order whoever made a group first (src/chart-auto.js may).
      for (k = 0; k < h.indGroups.length; k++) if (h.indGroups[k][0] === g) grp = h.indGroups.splice(k, 1)[0];
      h.indGroups.push(grp = grp || [g, []]);
      for (k = 0; k < ECV_ORDER[g].length; k++) if (grp[1].indexOf(ECV_ORDER[g][k]) < 0 && h.ind[ECV_ORDER[g][k]] === ECV_IND[ECV_ORDER[g][k]]) { grp[1].push(ECV_ORDER[g][k]); if (h.indOrder.indexOf(ECV_ORDER[g][k]) < 0) h.indOrder.push(ECV_ORDER[g][k]); }
    }
    for (k = 0; k < h.words.length; k++) have[h.words[k][0]] = 1;
    for (k = 0; k < ECV_WORDS.length; k++) if (!have[ECV_WORDS[k][0]]) h.words.push(ECV_WORDS[k]);
  },
  make: ecvMake
};
ecAddon(ECV_PLUGIN);

export { ecvBefore, ecvPctOver, ecvHamming, ecvTSF, ecvStdErr, ecvStdErrBands, ecvRSquared, ecvTrendStr, ecvCFO, ecvChaikinVol, ecvGarmanKlass, ecvZeroVol, ecvUlcer, ecvAtrStop, ecvVHF, ecvRWI, ecvASI, ecvSTC, ecvRMI, ecvSMI, ecvDisparity, ecvRCI, ecvQstick, ecvPGO, ecvZScore, ecvPsy, ecvNewPsy, ecvABRatio, ecvWAD, ecvVolIndex, ecvVolRatio, ecvTurnover, ecvCrosses, ecvLonger, ecvTfIds, ecvNextTf, ecvWClose, ecvADR, ecvVolStop, ecvChopZone, ecvCzCol, ecvDeMark, ecvGaps, ecvTurns, ecvBlocks, ecvDiverge, ecvJoin, ecvBinWave, ecvAdvDec, ecvVolDelta, ecvRunning, ecvNetVol, ecvMoreThan, ecvLogs, ecvBeta, ecvTPO, ecvVolOsc, ecvBOP, ecvAlligator, ecvChandeKroll, ecvLinRegs, ecvImpulse, ecvCMO, ecvKDJ, ecvRVGI, ecvRVI, ecvAC, ecvCorrN, ecvMass, ECV_PLUGIN, ECV_IND, ECV_WORDS, ECV_BACK, ECV_ORDER, ECV_PAT, ecvBack, ecvPeriods, ecvBarAt, ecvSpecs, ecvFind, ecvFreeId, ecvAdd, ecvPatch, ecvRemove, ecvMove, ecvSetsParse, ecvSetsText, ecvDefParse, ecvMatch, ecvHex };
