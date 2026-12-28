// Custom formulas for the exchanges.com price chart (round 4, 18 December 2026): a small language in which a trader
// writes an indicator or a screen of their own, worked out in the browser on the chart's own bars, free and with no
// account. Plain ES5 like src/chart-engine.js, which imports it; scripts/build.mjs puts this file into the same script
// as the engine (public/chart.js, window.EXCH), so its exports are EXCH's too. Nothing here touches window or document
// when the file is loaded, so node can import it for the tests (test/chart-formula.mjs).
//
// Safety. A formula is text a reader typed (or a kept layout brought back), so it is never run as code: there is no
// eval and no new Function. It is read by its own tokenizer and parser into a tree, checked, and worked out by small
// functions over arrays. The language has no loops, no calls of its own and no way to reach the page, so the work it
// does on each bar is known before it runs: the check adds it up (a window of n bars counts n steps) and refuses a
// formula over ECF_LIM.perBar steps a bar, or over ECF_LIM.total steps for the bars at hand; a clock check every 1024
// bars stops one that still runs past ECF_LIM.ms on a slow phone. Texts in quotes (a name, a label) are only drawn on
// the canvas or set as textContent.
// The count is the guard for the functions of the bars (atr() to supertrend()): each is worked out for all bars in one
// go, where no clock is read. Until 27 December 2026 each counted 2 steps whatever its length, and a formula of 199
// cci() of 800 to 1,000 bars passed as 400 steps a bar: 3 seconds on 5,000 bars and 52 on 100,000 with the page standing
// still, again with every new bar, and a share link could carry three such formulas. Their work is in ECF_FN now.
//
// The language, by example:
//     // a line starting with // is a note
//     fast = ema(close, 12)          one name for a value; a line ends at its end or at ;
//     slow = ema(close, 26)
//     plot(fast - slow, "MACD")      a line of the formula's own (or on the prices)
//     signal(crossover(fast, slow), "Buy", "up")   a marker on each bar where the condition holds
//   Prices: open high low close volume (o h l c v), hl2 hlc3 ohlc4, tr (true range), bar_index; na, true, false, pi.
//   Operators: + - * / % ^, < <= > >= == !=, and or not (&& || !), cond ? a : b, if(cond, a, b). close[1] is the close a
//   bar back (a fixed whole number of bars, at most ECF_LIM.look). A name may use its own value on earlier bars
//   (stop = max(nz(stop[1]), close - 2 * atr(14))) and, a bar back or more, a name defined further down.
//   Functions of a series: sma ema rma wma hma vwma stdev highest lowest sum change mom roc rsi linreg trix cum,
//   crossover crossunder cross; of the bars: atr cci willr mfi cmf obv ao adx plusdi minusdi stoch sar supertrend;
//   maths: abs min max sqrt log log10 exp pow round floor ceil sign nz na if. Lengths are fixed whole numbers from 1 to
//   ECF_LIM.look (a name for one, len = 14, will do). Pine's "ta." and "math." before a name are read as the name.
//   Settings (library 1.8.0): len = input(14, "Length", 1, 200, 1) is the number 14, with a name, the least and the most it
//   may be and its step (all but the first may be left out). A reader changes it in a box of the indicator's settings or
//   of the strategy test: the number written in the formula is replaced (ecFormulaSet), so a kept layout, a link and an
//   alert hold the changed formula and need nothing else.
//   Longer intervals (library 1.8.0): higher("day", sma(close, 20)) is the value on the last day that was FINISHED before
//   the bar, so a formula never sees a day's close before that day is over, in the past no more than live. The interval is
//   "day", "week", "month", "quarter", "year" or as data feeds write it ("60", "4h", "1D"); its bars are made from the
//   chart's, by the days of the market's own time zone and trading hours (B.clock; UTC days without it). What stands
//   inside is worked out on those longer bars, names of the formula too (with the lines they stand on).
//   What it shows: plot(value, "name", "colour"), band(upper, lower, "colour") (the space between shaded),
//   hist(value, "name") (a histogram), signal(condition, "label", "up" or "down"), level(70, 30) (dashed levels),
//   pane() (the formula's own pane under the chart; hist() and level() ask for it too).
//   Missing values (na) pass through sums; a comparison with one is false; a condition that is na counts as false. Both
//   sides of a ? : and of if() are worked out on every bar, so a moving average inside one never skips a bar.
//
// Strategies (round 5, 22 December 2026). The same language also says when to trade, for the free "Strategy test" of
// src/chart-lab.js, which works the trades out; nothing here places an order anywhere.
//     buy(crossover(fast, slow))     open a long position where the condition holds on a bar's close
//     sell(crossunder(fast, slow))   close the long; short(condition) and cover(condition) are the same for a short
//     stop(5)                        leave at a loss of 5 percent of the entry price; stop(2, "atr") two ATR(14) away,
//                                    stop(1.5, "points") 1.5 in price, stop(lowest(low, 10), "price") at a price
//     target(10)                     leave at a gain; the same kinds as stop()
//     trail(3)                       a stop that follows the best price since the entry: "percent", "atr" or "points"
//     size(50)                       how much each trade takes: percent of the equity, size(10, "units"),
//                                    size(1000, "cash")
//   While a test runs, a formula can read where it stands, as it was at each bar's close: position (1 long, -1 short, 0
//   none), entry_price, bars_in_trade (1 on the bar the trade was opened) and open_profit (percent, before costs), so
//   sell(bars_in_trade >= 20) and sell(open_profit < -3 and rsi(close, 14) > 50) can be written. On a chart without a
//   test they are na. These twelve names (the eight functions and four values) came after people had written formulas,
//   so a formula's own name wins: stop = close - 2 * atr(14) still names a value, and that formula cannot call stop().
//   ecFormulaRun's third value is the test's hook: { start({ buy, sell, short, cover (Uint8Array or null), stop, target,
//   trail, size ({ a, kind } or null), state: { pos, ep, bit, opl } }), bar(i) }; bar(i) is called before the formula is
//   worked out for bar i and may read what the formula gave for the bars before it, never bar i's own.
//
// The figures are the site's: ema, rma, sma, wma, stdev, rsi and sum follow src/series-view.js's hs* functions step for
// step (an EMA starts from the mean of its first n values, as TradingView's), and the functions of the bars are those
// hs* functions themselves, so a formula's rsi(close, 14) is the chart's own RSI 14 to the last digit.
//
// API (every name starts ecFormula):
//   ecFormulaCompile(src)        { ok: true, prog } or { ok: false, err }; err: { code, args, pos, end } (code: a key of
//                                the engine's words, the fe* texts; pos -1 when it is about the whole formula)
//   ecFormulaRun(src, bars)      bars: { n, o, h, l, c, v (arrays, NaN or null where missing), hasOHLC }. { ok: true,
//                                plots: [{ a, name, color }], bands: [{ a, b, color }], hist: { a, name } or null,
//                                signals: [{ at: [bar indexes], label, side: "up" | "down" }], levels, own, cost,
//                                strat (null when the formula trades nothing) } or { ok: false, err }
//   ecFormulaNumbers(src)        the numbers written in a formula, for the strategy test's sweep: [{ p, e, v, line }]
//   ecFormulaInputs(src)         the input()s of a formula: [{ name, v, min, max (null: none), step, p, e (the number's
//                                place in the text) }]; none from a text that cannot be read
//   ecFormulaSet(src, values)    the formula with those numbers replaced, by name ({ Length: 20 }), kept in their range
//   ecFormulaLabDoor             the add-on that puts the "Strategy test" button on a chart whose page hands in a
//                                loader (options.lab); see the end of the file
//   ecFormulaMessage(err, src, W)   the error as words (W: the engine's words), with its line and column
//   ecFormulaSpec(s) / ecFormulaKeep(s)   an indicator { type: "formula", src, name, pane, color, id } checked for the
//                                chart, and as a kept layout holds it
//   ecFormulaExamples(W)         the six examples of the editor: [{ key, name, src, pane }]
//   ecFormulaEditor(ctx)         the editor in the Indicators menu (the engine hands it its page helpers; see below)
//   ecFormulaLimits()            a copy of ECF_LIM

import { eciRes, eciClock } from "./chart-time.js";
import { hsATR, hsCCI, hsWillR, hsMFI, hsCMF, hsOBV, hsAO, hsADX, hsStoch, hsSAR, hsSupertrend } from "./series-view.js";

// The limits. len: characters; depth: brackets and operators inside one another; nodes: parts of the formula; names:
// names defined; look: bars back and lengths; perBar, total: steps (see the head of the file); ms: the clock's limit;
// the rest: how many of each output (acts: of each of buy(), sell(), short() and cover()).
var ECF_LIM = { len: 4000, depth: 32, nodes: 800, names: 40, look: 1000, perBar: 20000, total: 40000000, ms: 4000, plots: 8, bands: 4, hists: 1, signals: 8, levels: 4, text: 40, acts: 4, inputs: 12 };
var ECF_FIELDS = { open: "o", o: "o", high: "h", h: "h", low: "l", l: "l", close: "c", c: "c", volume: "v", v: "v", hl2: "hl2", hlc3: "hlc3", ohlc4: "ohlc4", tr: "tr", bar_index: "bi" };
// The strategy's names (round 5). They came after formulas were being written, so a formula's own name of the same
// spelling wins over them (see the head of the file). ECF_STATE: the values of a running test, by their array.
var ECF_STATE = { position: "pos", entry_price: "ep", bars_in_trade: "bit", open_profit: "opl" };
var ECF_SOFT = { position: 1, entry_price: 1, bars_in_trade: 1, open_profit: 1, buy: 1, sell: 1, "short": 1, cover: 1, stop: 1, target: 1, trail: 1, size: 1, input: 1, higher: 1 };
var ECF_PER = { day: "1D", daily: "1D", week: "1W", weekly: "1W", month: "1M", monthly: "1M", quarter: "3M", quarterly: "3M", year: "12M", yearly: "12M" };
// The kinds a level or a size can be given in, by the words people write for them.
var ECF_KINDS = {
  stop: { percent: "percent", "%": "percent", pct: "percent", price: "price", level: "price", atr: "atr", points: "points", point: "points" },
  trail: { percent: "percent", "%": "percent", pct: "percent", atr: "atr", points: "points", point: "points" },
  size: { percent: "percent", "%": "percent", pct: "percent", units: "units", unit: "units", shares: "units", coins: "units", cash: "cash", amount: "cash", money: "cash" }
};
ECF_KINDS.target = ECF_KINDS.stop;
var ECF_CONST = { na: NaN, "true": 1, "false": 0, pi: Math.PI };
var ECF_WORDOPS = { and: 1, or: 1, not: 1 };
// The functions. a: the kind of each value: s a series (any value), n a length (a fixed whole number from 1 to
// ECF_LIM.look), x a fixed number, t text in quotes, c a colour in quotes, d "up" or "down", k a kind of level or size in quotes (ECF_KINDS); min: how many must be
// given (all when missing); def: the defaults of the others; w: steps a bar per bar of its length (wi: which of its
// fixed values that length is, the first when missing: the smoothing of stoch() is its second); x: the steps a bar a
// function of the bars takes besides, whatever its length; out: an output, on a line of its own; more: takes up to 8
// values of the last kind.
// w and x of the functions of the bars are measured ones: the table ALX_FN of src/alerts-chart.js, whose step is the
// time of one bar of a moving average's window, with x in this file's coarser steps (a plain part of a formula counts
// 1 here and 8 there). cci() takes a mean and a mean deviation over its window for every bar, stoch() an average over
// its smoothing. A new function of the bars gets both, and its row there.
var ECF_FN = {
  sma: { a: "sn", w: 1 }, ema: { a: "sn" }, rma: { a: "sn" }, wma: { a: "sn", w: 1 }, stdev: { a: "sn", w: 2 },
  highest: { a: "sn", min: 1, w: 1 }, lowest: { a: "sn", min: 1, w: 1 }, sum: { a: "sn" }, change: { a: "sn", min: 1, def: [null, 1] },
  mom: { a: "sn", min: 1, def: [null, 1] }, roc: { a: "sn" }, rsi: { a: "sn" }, linreg: { a: "sn", w: 2 }, cum: { a: "s" },
  crossover: { a: "ss" }, crossunder: { a: "ss" }, cross: { a: "ss" }, hma: { a: "sn" }, vwma: { a: "sn" }, trix: { a: "sn" },
  atr: { a: "n", bar: 1, x: 4 }, cci: { a: "n", bar: 1, w: 3, x: 7 }, willr: { a: "n", bar: 1, x: 9 }, mfi: { a: "n", bar: 1, x: 10 }, cmf: { a: "n", bar: 1, x: 7 },
  obv: { a: "", bar: 1, x: 3 }, ao: { a: "", bar: 1, x: 8 }, adx: { a: "nn", min: 1, bar: 1, x: 17 }, plusdi: { a: "n", bar: 1, x: 16 }, minusdi: { a: "n", bar: 1, x: 16 },
  stoch: { a: "nn", min: 1, def: [null, 1], bar: 1, w: 2, wi: 1, x: 11 }, sar: { a: "xxx", min: 0, def: [0.02, 0.02, 0.2], bar: 1, x: 5 },
  supertrend: { a: "xn", min: 0, def: [3, 10], bar: 1, x: 9 },
  abs: { a: "s" }, sqrt: { a: "s" }, log: { a: "s" }, log10: { a: "s" }, exp: { a: "s" }, round: { a: "s" }, floor: { a: "s" },
  ceil: { a: "s" }, sign: { a: "s" }, pow: { a: "ss" }, min: { a: "ss", more: 1 }, max: { a: "ss", more: 1 }, nz: { a: "ss", min: 1, def: [null, 0] },
  na: { a: "s" }, "if": { a: "sss" }, input: { a: "xtxxx", min: 1 }, higher: { a: "ts" },
  plot: { a: "stc", min: 1, out: 1 }, band: { a: "ssc", min: 2, out: 1 }, hist: { a: "st", min: 1, out: 1 }, signal: { a: "std", min: 1, out: 1 },
  level: { a: "x", more: 1, out: 1 }, pane: { a: "", out: 1 },
  buy: { a: "s", out: 1 }, sell: { a: "s", out: 1 }, "short": { a: "s", out: 1 }, cover: { a: "s", out: 1 },
  stop: { a: "sk", min: 1, out: 1 }, target: { a: "sk", min: 1, out: 1 }, trail: { a: "sk", min: 1, out: 1 }, size: { a: "sk", min: 1, out: 1 }
};
// Plain words for the colours a formula may name; any other must be written #rgb or #rrggbb.
var ECF_COLORS = { red: "#e11d48", green: "#16a34a", blue: "#2563eb", orange: "#ea580c", yellow: "#ca8a04", purple: "#7c3aed", violet: "#7c3aed", pink: "#db2777", teal: "#0d9488", cyan: "#0891b2", gray: "#64748b", grey: "#64748b", black: "#111827", white: "#f8fafc", brown: "#92400e" };
// Names people often write for one of ours, offered as "Did you mean".
var ECF_ALIAS = { avg: "sma", ma: "sma", mean: "sma", average: "sma", std: "stdev", stddev: "stdev", dev: "stdev", price: "close", vol: "volume", iff: "if", crossabove: "crossover", crossbelow: "crossunder", max_of: "max", min_of: "min", vwap: "vwma", sqr: "sqrt", ln: "log" };

// What every object has (constructor, toString, __proto__ ...): never a name a formula may give.
var ECF_PLAIN = {};
// A table's own entry: names a formula uses never reach what every object has (constructor, toString, __proto__ ...).
function ecfOwn(o, k) { return Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined; }
function ecfErr(code, pos, end, args) { return { ecf: true, code: code, pos: pos, end: end == null ? pos : end, args: args || {} }; }
// A value that is a finite number, or NaN: every sum of the formula goes through it, so no infinity reaches the chart.
function ecfFin(x) { return x - x === 0 ? x : NaN; }
function ecfTrue(x) { return x === x && x !== 0; }
// Text in quotes made safe to show: control characters and the marks that turn the direction of text taken out, at
// most ECF_LIM.text characters.
function ecfText(s, max) {
  if (s === null || s === undefined) return "";
  s = String(s).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]/g, " ").replace(/\s+/g, " ").replace(/^ | $/g, "");
  return s.length > (max || ECF_LIM.text) ? s.slice(0, max || ECF_LIM.text) : s;
}
// Two 32-bit string hashes as one short key.
function ecfHash(s) {
  var a = 5381, b = 52711, i;
  for (i = 0; i < s.length; i++) { var c = s.charCodeAt(i); a = (a * 33) ^ c; b = (b * 31 + c) | 0; }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

// ---- reading the text ----
// Tokens: { t: "num" | "id" | "str" | "op" | "nl" | "eof", v, p (first character), e (after the last) }. A line break
// inside brackets is a space; outside them it ends the statement. Typed or pasted look-alikes are read as what they look
// like: the minus sign and dashes as -, x and the division sign, curly quotes as quotes.
function ecfLex(src) {
  var out = [], i = 0, n = src.length, depth = 0, m;
  function push(t, v, p, e) { out.push({ t: t, v: v, p: p, e: e }); }
  while (i < n) {
    var ch = src.charAt(i), cc = src.charCodeAt(i), p = i;
    if (ch === "\n") { if (depth === 0) push("nl", "\n", i, i + 1); i++; continue; }
    if (ch === " " || ch === "\t" || ch === "\r" || cc === 0xa0 || cc === 0xfeff || cc === 0x200b || cc === 0x3000) { i++; continue; }
    if (ch === "/" && src.charAt(i + 1) === "/") { while (i < n && src.charAt(i) !== "\n") i++; continue; }
    if ((ch >= "0" && ch <= "9") || (ch === "." && src.charAt(i + 1) >= "0" && src.charAt(i + 1) <= "9")) {
      m = /^(\d*\.?\d*)([eE][+-]?\d+)?/.exec(src.slice(i, i + 64));
      var txt = m[0];
      i += txt.length;
      var nx = src.charAt(i);
      if (/[A-Za-z0-9_.]/.test(nx)) { var e2 = i; while (e2 < n && /[A-Za-z0-9_.]/.test(src.charAt(e2))) e2++; throw ecfErr("feNumber", p, e2, { text: src.slice(p, e2) }); }
      var v = parseFloat(txt);
      if (!(v - v === 0)) throw ecfErr("feNumber", p, i, { text: txt });
      push("num", v, p, i);
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i, i + 200));
      var id = m[0];
      i += id.length;
      // Pine's namespaces: ta.sma, math.max.
      if ((id === "ta" || id === "math") && src.charAt(i) === "." && /[A-Za-z_]/.test(src.charAt(i + 1))) {
        m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i + 1, i + 201));
        id = m[0];
        i += 1 + id.length;
      }
      push("id", id, p, i);
      continue;
    }
    var q = ch === "\"" || ch === "'" || cc === 0x201c || cc === 0x201d || cc === 0x2018 || cc === 0x2019 ? ch : "";
    if (q) {
      // A text ends at the same mark, or at its curly partner.
      var close = cc === 0x201c ? "\u201d" : cc === 0x2018 ? "\u2019" : q, s = "", j = i + 1;
      while (j < n && src.charAt(j) !== close && !(close !== q && src.charAt(j) === q) && src.charAt(j) !== "\n") {
        if (src.charAt(j) === "\\" && j + 1 < n && src.charAt(j + 1) !== "\n") j++;
        s += src.charAt(j); j++;
      }
      if (j >= n || src.charAt(j) === "\n") throw ecfErr("feQuote", p, j);
      if (s.length > ECF_LIM.text) throw ecfErr("feTextLong", p, j + 1, { max: ECF_LIM.text });
      i = j + 1;
      push("str", s, p, i);
      continue;
    }
    var two = src.substr(i, 2);
    if (two === "==" || two === "!=" || two === "<=" || two === ">=" || two === "&&" || two === "||") { push("op", two, p, i + 2); i += 2; continue; }
    var op = ch;
    if (cc === 0x2212 || cc === 0x2013 || cc === 0x2014) op = "-";
    else if (cc === 0xd7) op = "*";
    else if (cc === 0xf7) op = "/";
    else if (cc === 0x2264) op = "<=";
    else if (cc === 0x2265) op = ">=";
    else if (cc === 0x2260) op = "!=";
    if ("+-*/%^<>!?:,()[]=;".indexOf(op) >= 0 || op.length === 2) {
      if (op === "(" || op === "[") depth++;
      if ((op === ")" || op === "]") && depth > 0) depth--;
      push("op", op, p, i + 1);
      i++;
      continue;
    }
    // One character, or both halves of a surrogate pair, named in the error.
    var len = cc >= 0xd800 && cc <= 0xdbff && i + 1 < n ? 2 : 1;
    throw ecfErr("feChar", p, p + len, { ch: src.substr(p, len) });
  }
  push("eof", "", n, n);
  return out;
}

// The tree: { k, p, e, ... } with k num | str | id | un | bin | cond | call | idx; statements { k: "let", name, x } or
// { k: "do", x } (an expression on its own line).
function ecfParse(src) {
  var T = ecfLex(src), at = 0, depth = 0, nodes = 0;
  function peek() { return T[at]; }
  function next() { return T[at++]; }
  function isOp(t, v) { return t.t === "op" && t.v === v; }
  function isWord(t, v) { return t.t === "id" && t.v === v; }
  function node(k, p, e, more) {
    if (++nodes > ECF_LIM.nodes) throw ecfErr("feBig", p, e, { max: ECF_LIM.nodes });
    var x = { k: k, p: p, e: e };
    for (var q in more) if (Object.prototype.hasOwnProperty.call(more, q)) x[q] = more[q];
    return x;
  }
  function skipNl() { while (peek().t === "nl") at++; }
  function deeper(t) { if (++depth > ECF_LIM.depth) throw ecfErr("feDeep", t.p, t.e); }
  function expect(v, open) {
    var t = peek();
    if (isOp(t, v)) return next();
    if (t.t === "eof" || t.t === "nl") throw ecfErr("feClose", open.p, open.e, { ch: v });
    if (isOp(t, "=")) throw ecfErr("feEq", t.p, t.e);
    throw ecfErr("feExtra", t.p, t.e, { text: src.slice(t.p, t.e) });
  }
  function expr() { return ternary(); }
  function ternary() {
    var c = or();
    if (isOp(peek(), "?")) {
      var q = next();
      deeper(q);
      skipNl();
      var a = ternary();
      skipNl();
      expect(":", q);
      skipNl();
      var b = ternary();
      depth--;
      return node("cond", c.p, b.e, { c: c, a: a, b: b });
    }
    return c;
  }
  function binary(sub, ops) {
    var a = sub();
    for (;;) {
      var t = peek(), op = t.t === "op" && ops[t.v] ? ops[t.v] : t.t === "id" && ops[t.v] ? ops[t.v] : null;
      if (!op) return a;
      next();
      deeper(t);
      skipNl();
      var b = sub();
      depth--;
      a = node("bin", a.p, b.e, { op: op, a: a, b: b, at: t.p });
    }
  }
  function or() { return binary(and, { or: "or", "||": "or" }); }
  function and() { return binary(not, { and: "and", "&&": "and" }); }
  function not() {
    var t = peek();
    if (isWord(t, "not") || isOp(t, "!")) {
      next(); deeper(t); skipNl();
      var a = not();
      depth--;
      return node("un", t.p, a.e, { op: "not", a: a });
    }
    return cmp();
  }
  function cmp() { return binary(add, { "<": "<", "<=": "<=", ">": ">", ">=": ">=", "==": "==", "!=": "!=" }); }
  function add() { return binary(mul, { "+": "+", "-": "-" }); }
  function mul() { return binary(unary, { "*": "*", "/": "/", "%": "%" }); }
  function unary() {
    var t = peek();
    if (isOp(t, "-") || isOp(t, "+")) {
      next(); deeper(t); skipNl();
      var a = unary();
      depth--;
      return t.v === "-" ? node("un", t.p, a.e, { op: "-", a: a }) : a;
    }
    return pow();
  }
  function pow() {
    var a = postfix(), t = peek();
    if (isOp(t, "^")) {
      next(); deeper(t); skipNl();
      var b = unary();
      depth--;
      return node("bin", a.p, b.e, { op: "^", a: a, b: b, at: t.p });
    }
    return a;
  }
  function postfix() {
    var a = primary();
    for (;;) {
      var t = peek();
      if (isOp(t, "(")) {
        if (a.k !== "id") throw ecfErr("feExtra", t.p, t.e, { text: "(" });
        next(); deeper(t);
        var args = [];
        if (!isOp(peek(), ")")) {
          for (;;) {
            args.push(expr());
            if (isOp(peek(), ",")) { next(); continue; }
            break;
          }
        }
        var cl = expect(")", t);
        depth--;
        a = node("call", a.p, cl.e, { name: a.v, args: args, np: a.p, ne: a.e });
        continue;
      }
      if (isOp(t, "[")) {
        next(); deeper(t);
        var k = expr(), cb = expect("]", t);
        depth--;
        a = node("idx", a.p, cb.e, { x: a, back: k });
        continue;
      }
      return a;
    }
  }
  function primary() {
    var t = peek();
    if (t.t === "num") { next(); return node("num", t.p, t.e, { v: t.v }); }
    if (t.t === "str") { next(); return node("str", t.p, t.e, { v: t.v }); }
    if (t.t === "id" && !ecfOwn(ECF_WORDOPS, t.v)) { next(); return node("id", t.p, t.e, { v: t.v }); }
    if (isOp(t, "(")) {
      next(); deeper(t); skipNl();
      var x = expr();
      skipNl();
      var cl = expect(")", t);
      depth--;
      x.p = t.p; x.e = cl.e;
      return x;
    }
    if (t.t === "eof" || t.t === "nl" || t.t === "op") throw ecfErr("feValue", t.p, t.e);
    throw ecfErr("feExtra", t.p, t.e, { text: src.slice(t.p, t.e) });
  }
  var stmts = [];
  for (;;) {
    while (peek().t === "nl" || isOp(peek(), ";")) at++;
    if (peek().t === "eof") break;
    var t0 = peek(), t1 = T[at + 1];
    if (t0.t === "id" && t1 && isOp(t1, "=")) {
      next(); next(); skipNl();
      var x = expr();
      stmts.push({ k: "let", name: t0.v, p: t0.p, ne: t0.e, e: x.e, x: x });
    } else {
      var y = expr();
      if (isOp(peek(), "=")) throw ecfErr("feTarget", y.p, peek().e);
      stmts.push({ k: "do", p: y.p, e: y.e, x: y });
    }
    var end = peek();
    if (isOp(end, "=")) throw ecfErr(stmts[stmts.length - 1].k === "let" ? "feEq" : "feTarget", end.p, end.e);
    if (!(end.t === "nl" || end.t === "eof" || isOp(end, ";"))) throw ecfErr("feExtra", end.p, end.e, { text: src.slice(end.p, end.e) });
  }
  return stmts;
}

// ---- checking ----
// A name close to the one typed: the same in other capitals, a name people use for ours, or one or two letters off.
function ecfHint(name, known) {
  var low = name.toLowerCase(), best = null, bd = 3, k;
  if (ecfOwn(ECF_ALIAS, low)) return ecfOwn(ECF_ALIAS, low);
  for (k = 0; k < known.length; k++) if (known[k].toLowerCase() === low) return known[k];
  if (name.length < 3) return null;
  for (k = 0; k < known.length; k++) {
    var d = ecfDist(low, known[k].toLowerCase(), bd);
    if (d < bd) { bd = d; best = known[k]; }
  }
  return bd <= (name.length > 5 ? 2 : 1) ? best : null;
}
function ecfDist(a, b, cap) {
  if (Math.abs(a.length - b.length) >= cap) return cap;
  var prev = [], cur = [], i, j;
  for (j = 0; j <= b.length; j++) prev[j] = j;
  for (i = 1; i <= a.length; i++) {
    cur = [i];
    for (j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
// The value of a part that is the same on every bar (a number, a name for one, sums of them), or undefined.
function ecfConst(x) {
  if (!x) return undefined;
  if (x.k === "num") return x.v;
  if (x.k === "var") return x.def.cv;
  if (x.k === "un" && x.op === "-") { var a = ecfConst(x.a); return a === undefined ? undefined : -a; }
  if (x.k === "bin") {
    var l = ecfConst(x.a), r = ecfConst(x.b);
    if (l === undefined || r === undefined) return undefined;
    var v = x.op === "+" ? l + r : x.op === "-" ? l - r : x.op === "*" ? l * r : x.op === "/" ? l / r : x.op === "%" ? l % r : x.op === "^" ? Math.pow(l, r) : undefined;
    return v === undefined ? undefined : ecfFin(v);
  }
  if (x.k === "call" && x.s) {
    var vs = [];
    for (var i = 0; i < x.s.length; i++) { var c = ecfConst(x.s[i]); if (c === undefined) return undefined; vs.push(c); }
    var f = x.fn;
    if (f === "abs") return Math.abs(vs[0]);
    if (f === "round") return Math.round(vs[0]);
    if (f === "floor") return Math.floor(vs[0]);
    if (f === "ceil") return Math.ceil(vs[0]);
    if (f === "sqrt") return ecfFin(Math.sqrt(vs[0]));
    if (f === "pow") return ecfFin(Math.pow(vs[0], vs[1]));
    if (f === "min") return Math.min.apply(Math, vs);
    if (f === "max") return Math.max.apply(Math, vs);
  }
  return undefined;
}

// The names a part of the formula uses, added to out.
function ecfNames(x, out) {
  if (!x || typeof x !== "object") return;
  if (x.k === "id") out[x.v] = 1;
  for (var q in x) if (Object.prototype.hasOwnProperty.call(x, q) && x[q] && typeof x[q] === "object") ecfNames(x[q], out);
}
// The program that works a value out on longer bars, for higher(): the lines of the names it needs, and the value as its
// only plot(). Names are gathered until no line adds one, a name of a later line too (it may be read a bar back).
function ecfInner(x, stmts, src) {
  var need = {}, use = [], k, more = true;
  ecfNames(x, need);
  while (more) {
    more = false;
    for (k = 0; k < stmts.length; k++) if (stmts[k].k === "let" && !use[k] && Object.prototype.hasOwnProperty.call(need, stmts[k].name)) { use[k] = more = true; ecfNames(stmts[k].x, need); }
  }
  var st = [];
  for (k = 0; k < stmts.length; k++) if (use[k]) st.push(stmts[k]);
  st.push({ k: "do", p: x.p, e: x.e, x: { k: "call", name: "plot", args: [x], p: x.p, e: x.e, np: x.p, ne: x.e } });
  return ecfCheck(st, src, true);
}
// Checks the statements and turns them into the program (inner: one of ecfInner's): { st: [{ k: "let" | "plot" | "band" | "hist" | "sig", ... }],
// defs, own, cost, outputs }. Names are looked up, lengths fixed, the built-in sums that are made of others written out
// (hma, vwma, trix, mom), and the work a bar costs added up.
function ecfCheck(stmts, src, inner) {
  var defs = {}, order = [], ins = [], k, j;
  function asked(q) { for (var z = 0; z < ins.length; z++) if (ins[z].p === q.p) return; ins.push(q); }
  for (k = 0; k < stmts.length; k++) {
    var s = stmts[k];
    if (s.k !== "let") continue;
    if (!ecfOwn(ECF_SOFT, s.name) && (ecfOwn(ECF_FIELDS, s.name) || Object.prototype.hasOwnProperty.call(ECF_CONST, s.name) || ecfOwn(ECF_FN, s.name) || ecfOwn(ECF_WORDOPS, s.name) || s.name in ECF_PLAIN)) throw ecfErr("feReserved", s.p, s.ne, { name: s.name });
    if (Object.prototype.hasOwnProperty.call(defs, s.name)) throw ecfErr("feTwice", s.p, s.ne, { name: s.name });
    if (order.length >= ECF_LIM.names) throw ecfErr("feVars", s.p, s.ne, { max: ECF_LIM.names });
    defs[s.name] = { name: s.name, at: k, buf: null, cv: undefined };
    order.push(s.name);
  }
  var known = [], q;
  for (q in ECF_FIELDS) known.push(q);
  for (q in ECF_STATE) known.push(q);
  for (q in ECF_CONST) known.push(q);
  for (q in ECF_FN) known.push(q);
  known = known.concat(order);
  var self = null, here = 0;
  // An id, a bar back or more (back > 0) or now.
  function name(x, back) {
    var v = x.v, mine = Object.prototype.hasOwnProperty.call(defs, v);
    // A value of the running test, unless the formula has a name of its own spelt the same.
    if (!mine && inner && ecfOwn(ECF_STATE, v)) throw ecfErr("feHigherIn", x.p, x.e, { name: v });
    if (!mine && ecfOwn(ECF_STATE, v)) return back ? { k: "ref", f: ecfOwn(ECF_STATE, v), back: back } : { k: "f", f: ecfOwn(ECF_STATE, v) };
    if (ecfOwn(ECF_FIELDS, v)) return back ? { k: "ref", f: ecfOwn(ECF_FIELDS, v), back: back } : { k: "f", f: ecfOwn(ECF_FIELDS, v) };
    if (Object.prototype.hasOwnProperty.call(ECF_CONST, v)) return { k: "num", v: ECF_CONST[v] };
    if (Object.prototype.hasOwnProperty.call(defs, v)) {
      var d = ecfOwn(defs, v);
      if (back) return { k: "ref", def: d, back: back };
      if (v === self) throw ecfErr("feSelf", x.p, x.e, { name: v });
      if (d.at > here) throw ecfErr("feLater", x.p, x.e, { name: v });
      return { k: "var", def: d };
    }
    if (ecfOwn(ECF_FN, v)) throw ecfErr("feFnBare", x.p, x.e, { name: v });
    var h = ecfHint(v, known);
    throw h ? ecfErr("feHint", x.p, x.e, { name: v, hint: h }) : ecfErr("feName", x.p, x.e, { name: v });
  }
  // A length (a fixed whole number from 1 to ECF_LIM.look) or a fixed number; at: the value as written, for the error.
  function len(x, fn, at) {
    var v = ecfConst(x);
    if (v === undefined || !(v >= 1 && v <= ECF_LIM.look && Math.floor(v) === v)) throw ecfErr("feLen", at.p, at.e, { name: fn, min: 1, max: ECF_LIM.look });
    return v;
  }
  function num(x, fn, at) {
    var v = ecfConst(x);
    if (v === undefined || !(v - v === 0)) throw ecfErr("feNum", at.p, at.e, { name: fn });
    return v;
  }
  function call(fn, s, c, p, e) { return { k: "call", fn: fn, s: s, c: c || [], p: p, e: e }; }
  function memo(x) { return x.k === "num" || x.k === "f" || x.k === "var" || x.k === "ref" || x.k === "memo" ? x : { k: "memo", x: x }; }
  function lit(v) { return { k: "num", v: v }; }
  function bin(op, a, b) { return { k: "bin", op: op, a: a, b: b }; }
  // A part of the formula, checked: the same shape with names looked up (num, str, f, var, ref, histE, memo, un, bin,
  // cond, call { fn, s: series values, c: fixed values }).
  function chk(x, top) {
    var a, b;
    if (x.k === "num") return { k: "num", v: x.v };
    if (x.k === "str") throw ecfErr("feText", x.p, x.e);
    if (x.k === "id") return name(x, 0);
    if (x.k === "un") { a = chk(x.a); return x.op === "-" ? { k: "un", op: "-", a: a } : { k: "un", op: "not", a: a }; }
    if (x.k === "bin") { a = chk(x.a); b = chk(x.b); return { k: "bin", op: x.op, a: a, b: b }; }
    if (x.k === "cond") return { k: "cond", c: chk(x.c), a: chk(x.a), b: chk(x.b) };
    if (x.k === "idx") {
      var bk = ecfConst(chk(x.back));
      if (bk === undefined || !(bk >= 0 && bk <= ECF_LIM.look && Math.floor(bk) === bk)) throw ecfErr("feBack", x.back.p, x.back.e, { max: ECF_LIM.look });
      if (x.x.k === "id") return bk ? name(x.x, bk) : name(x.x, 0);
      a = chk(x.x);
      if (!bk) return a;
      if (a.k === "num") return a;
      if (a.k === "ref") return { k: "ref", f: a.f, def: a.def, back: a.back + bk };
      if (a.k === "f" || a.k === "var") return { k: "ref", f: a.f, def: a.def, back: bk };
      return { k: "histE", x: a, back: bk };
    }
    if (x.k === "call") return fnCall(x, top);
    throw ecfErr("feExtra", x.p, x.e, { text: src.slice(x.p, x.e) });
  }
  function fnCall(x, top) {
    var fn = x.name, F = ecfOwn(ECF_FN, fn);
    // One of the strategy's functions that the formula has made a name of its own.
    if (F && ecfOwn(ECF_SOFT, fn) && Object.prototype.hasOwnProperty.call(defs, fn)) throw ecfErr("feShadow", x.np, x.ne, { name: fn });
    if (!F) {
      if (ecfOwn(ECF_FIELDS, fn) || Object.prototype.hasOwnProperty.call(defs, fn) || Object.prototype.hasOwnProperty.call(ECF_CONST, fn)) throw ecfErr("feNotFn", x.np, x.ne, { name: fn });
      var h = ecfHint(fn, known);
      throw h ? ecfErr("feFnHint", x.np, x.ne, { name: fn, hint: h }) : ecfErr("feFn", x.np, x.ne, { name: fn });
    }
    if (F.out && !top) throw ecfErr("feOut", x.np, x.ne, { name: fn });
    var kinds = F.a, max = F.more ? 8 : kinds.length, min = F.min != null ? F.min : kinds.length, n = x.args.length;
    if (n < min || n > max) {
      if (min === max) throw ecfErr(min === 0 ? "feArgs0" : min === 1 ? "feArgs1" : "feArgsN", x.p, x.e, { name: fn, n: min });
      throw ecfErr("feArgsR", x.p, x.e, { name: fn, min: min, max: max });
    }
    // input(14, "Length", 1, 200, 1): the number, which has to stand there as one, so that it can be replaced.
    if (fn === "input") {
      var a0 = x.args[0], v0 = a0.k === "num" ? a0.v : a0.k === "un" && a0.op === "-" && a0.a.k === "num" ? -a0.a.v : undefined, r0 = [null, null, null], z;
      if (v0 === undefined) throw ecfErr("feNum", a0.p, a0.e, { name: fn });
      if (x.args[1] && x.args[1].k !== "str") throw ecfErr("feTextWant", x.args[1].p, x.args[1].e, { name: fn });
      for (z = 2; z < n; z++) r0[z - 2] = num(chk(x.args[z]), fn, x.args[z]);
      var whole = Math.floor(v0) === v0 && !/[.eE]/.test(src.slice(a0.p, a0.e)), dec = /\.(\d+)/.exec(src.slice(a0.p, a0.e));
      if (r0[0] === null && whole && v0 >= 1) r0[0] = 1;
      if (r0[0] !== null && v0 < r0[0]) v0 = r0[0];
      if (r0[1] !== null && v0 > r0[1]) v0 = r0[1];
      if (ins.length >= ECF_LIM.inputs) throw ecfErr("feMany", x.np, x.ne, { name: fn, max: ECF_LIM.inputs });
      asked({ name: x.args[1] ? ecfText(x.args[1].v) : "", as: self || "", v: v0, min: r0[0], max: r0[1], step: r0[2] > 0 ? r0[2] : whole ? 1 : dec ? Math.pow(10, -Math.min(6, dec[1].length)) : 0.1, p: a0.p, e: a0.e });
      return lit(v0);
    }
    if (fn === "higher") {
      if (inner) throw ecfErr("feHigherIn", x.np, x.ne, { name: fn });
      var pa = x.args[0], pt = pa.k === "str" ? pa.v.replace(/\s+/g, "") : "", R = pt ? eciRes(ecfOwn(ECF_PER, pt.toLowerCase()) || pt) : null;
      if (!R) throw ecfErr("feHigher", pa.p, pa.e, { text: pa.k === "str" ? ecfText(pa.v) : src.slice(pa.p, pa.e) });
      var pg = ecfInner(x.args[1], stmts, src);
      for (z = 0; z < pg.ins.length; z++) asked(pg.ins[z]);
      return { k: "hi", R: R, per: ecfText(pa.v), prog: pg };
    }
    // highest(n) and lowest(n): of the highs and lows.
    if ((fn === "highest" || fn === "lowest") && n === 1) {
      if (x.args[0].k === "str") throw ecfErr("feText", x.args[0].p, x.args[0].e);
      return call(fn, [{ k: "f", f: fn === "highest" ? "h" : "l" }], [len(chk(x.args[0]), fn, x.args[0])]);
    }
    // s: the series values; c: the others, in order (a missing one takes its default).
    var s = [], c = [], i;
    for (i = 0; i < Math.max(n, kinds.length); i++) {
      var kd = kinds.charAt(Math.min(i, kinds.length - 1)), ax = x.args[i], df = F.def && F.def[i] !== undefined ? F.def[i] : null;
      if (!ax) { if (kd === "s") s.push(lit(df === null ? NaN : df)); else c.push(df); continue; }
      if (kd === "k") {
        var kinds2 = ecfOwn(ECF_KINDS, fn), kv = ax.k === "str" ? ecfOwn(kinds2, ax.v.replace(/\s+/g, "").toLowerCase()) : undefined;
        if (!kv) throw ecfErr("feKind", ax.p, ax.e, { name: fn, list: fn === "size" ? "\"percent\", \"units\", \"cash\"" : fn === "trail" ? "\"percent\", \"atr\", \"points\"" : "\"percent\", \"price\", \"atr\", \"points\"" });
        c.push(kv);
        continue;
      }
      if (kd === "t" || kd === "c" || kd === "d") {
        if (ax.k !== "str") throw ecfErr("feTextWant", ax.p, ax.e, { name: fn });
        if (kd === "t") c.push(ecfText(ax.v));
        else if (kd === "c") {
          var col = ax.v.replace(/\s+/g, "").toLowerCase();
          if (ecfOwn(ECF_COLORS, col)) col = ecfOwn(ECF_COLORS, col);
          else if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/.test(col)) throw ecfErr("feColor", ax.p, ax.e, { text: ecfText(ax.v) });
          c.push(col);
        } else {
          var sd = ax.v.toLowerCase();
          sd = sd === "up" || sd === "buy" || sd === "below" ? "up" : sd === "down" || sd === "sell" || sd === "above" ? "down" : "";
          if (!sd) throw ecfErr("feSide", ax.p, ax.e);
          c.push(sd);
        }
        continue;
      }
      if (ax.k === "str") throw ecfErr("feText", ax.p, ax.e);
      var cx = chk(ax);
      if (kd === "s") s.push(cx);
      else if (kd === "n") c.push(len(cx, fn, ax));
      else c.push(num(cx, fn, ax));
    }
    // The defaults that depend on another value.
    if (fn === "adx" && n === 1) c[1] = c[0];
    // Written out as the functions they are made of.
    if (fn === "mom") return call("change", s, [c[0]]);
    if (fn === "hma") {
      var hn = c[0];
      if (hn < 2) throw ecfErr("feLen", x.args[1].p, x.args[1].e, { name: fn, min: 2, max: ECF_LIM.look });
      var src0 = memo(s[0]);
      return call("wma", [bin("-", bin("*", lit(2), call("wma", [src0], [Math.floor(hn / 2)])), call("wma", [src0], [hn]))], [Math.max(1, Math.floor(Math.sqrt(hn)))]);
    }
    if (fn === "vwma") return bin("/", call("sum", [bin("*", s[0], { k: "f", f: "v" })], [c[0]]), call("sum", [{ k: "f", f: "v" }], [c[0]]));
    if (fn === "trix") {
      var e3 = call("ema", [call("ema", [call("ema", [call("log", [s[0]])], [c[0]])], [c[0]])], [c[0]]);
      return bin("*", lit(10000), call("change", [e3], [1]));
    }
    if (fn === "if") return { k: "cond", c: s[0], a: s[1], b: s[2] };
    return call(fn, s, c);
  }
  // The work of one bar: a step for each part, and a window function's length times its weight.
  function cost(x) {
    if (!x) return 0;
    var t = 1, i;
    if (x.k === "un") t += cost(x.a);
    else if (x.k === "bin") t += cost(x.a) + cost(x.b);
    else if (x.k === "cond") t += cost(x.c) + cost(x.a) + cost(x.b);
    else if (x.k === "histE" || x.k === "memo") t += cost(x.x);
    else if (x.k === "hi") t += x.prog.cost + 2;
    else if (x.k === "call") {
      for (i = 0; i < x.s.length; i++) t += cost(x.s[i]);
      var F = ecfOwn(ECF_FN, x.fn);
      if (F && F.w) t += F.w * (x.c[F.wi || 0] || 1);
      if (F && F.x) t += F.x;
    }
    return t;
  }
  var st = [], own = false, nPlot = 0, nBand = 0, nHist = 0, nSig = 0, levels = [], total = 0, x2, nAct = {}, nStrat = 0, entry = false, lvlAt = null;
  function many(kind, have, cap, s0) { if (have >= cap) throw ecfErr("feMany", s0.x.np, s0.x.ne, { name: kind, max: cap }); }
  for (k = 0; k < stmts.length; k++) {
    var s1 = stmts[k];
    here = k;
    if (s1.k === "let") {
      self = s1.name;
      x2 = chk(s1.x);
      self = null;
      var d1 = ecfOwn(defs, s1.name);
      d1.cv = ecfConst(x2);
      st.push({ k: "let", def: d1, x: x2 });
      total += cost(x2) + 1;
      continue;
    }
    var xx = s1.x;
    if (xx.k !== "call" || !ecfOwn(ECF_FN, xx.name) || !ecfOwn(ECF_FN, xx.name).out) {
      if (xx.k === "call" && !ecfOwn(ECF_FN, xx.name)) chk(xx, true);
      throw ecfErr("feUnused", s1.p, s1.e);
    }
    var o1 = fnCall(xx, true), fnm = xx.name;
    if (fnm === "pane") { own = true; continue; }
    if (fnm === "level") {
      for (j = 0; j < o1.c.length; j++) if (o1.c[j] !== null && o1.c[j] !== undefined) {
        many("level", levels.length, ECF_LIM.levels, s1);
        levels.push(o1.c[j]);
      }
      own = true;
      continue;
    }
    if (fnm === "plot") { many("plot", nPlot++, ECF_LIM.plots, s1); st.push({ k: "plot", x: o1.s[0], name: o1.c[0] || "", color: o1.c[1] || "" }); total += cost(o1.s[0]) + 1; }
    else if (fnm === "band") { many("band", nBand++, ECF_LIM.bands, s1); st.push({ k: "band", a: o1.s[0], b: o1.s[1], color: o1.c[0] || "" }); total += cost(o1.s[0]) + cost(o1.s[1]) + 1; }
    else if (fnm === "hist") { many("hist", nHist++, ECF_LIM.hists, s1); own = true; st.push({ k: "hist", x: o1.s[0], name: o1.c[0] || "" }); total += cost(o1.s[0]) + 1; }
    else if (fnm === "signal") { many("signal", nSig++, ECF_LIM.signals, s1); st.push({ k: "sig", x: o1.s[0], label: o1.c[0] || "", side: o1.c[1] || "up" }); total += cost(o1.s[0]) + 1; }
    else if (fnm === "buy" || fnm === "sell" || fnm === "short" || fnm === "cover") {
      // Several of one kind are joined by "or".
      many(fnm, nAct[fnm] || 0, ECF_LIM.acts, s1);
      nAct[fnm] = (nAct[fnm] || 0) + 1; nStrat++;
      if (fnm === "buy" || fnm === "short") entry = true;
      st.push({ k: "act", act: fnm, x: o1.s[0] });
      total += cost(o1.s[0]) + 1;
    } else if (fnm === "stop" || fnm === "target" || fnm === "trail" || fnm === "size") {
      many(fnm, nAct[fnm] || 0, 1, s1);
      nAct[fnm] = 1; nStrat++;
      if (!lvlAt) lvlAt = { p: xx.np, e: xx.ne, name: fnm };
      var lx = o1.s[0], lk = o1.c[0] || "percent";
      // "atr": so many times the 14-bar average true range, which makes it a distance in price.
      if (lk === "atr") { lx = bin("*", lx, call("atr", [], [14])); lk = "points"; }
      st.push({ k: "lvl", lvl: fnm, x: lx, kind: lk });
      total += cost(lx) + 1;
    }
  }
  if (lvlAt && !entry) throw ecfErr("feNoEntry", lvlAt.p, lvlAt.e, { name: lvlAt.name });
  if (!nPlot && !nBand && !nHist && !nSig && !nStrat) throw ecfErr("feNoOut", -1, -1);
  if (total > ECF_LIM.perBar) throw ecfErr("feWork", -1, -1, { count: total, max: ECF_LIM.perBar });
  levels.sort(function (a, b) { return a - b; });
  return { st: st, defs: defs, own: own, cost: total, levels: levels, plots: nPlot, bands: nBand, hists: nHist, signals: nSig, strat: nStrat > 0, entry: entry, ins: ins };
}

var ECF_CACHE = {}, ECF_CACHE_N = 0;
// Reads and checks a formula. The answer is kept (by its text) for the next time.
function ecFormulaCompile(src) {
  if (typeof src !== "string") src = "";
  var ck = "s:" + src;
  if (Object.prototype.hasOwnProperty.call(ECF_CACHE, ck)) return ECF_CACHE[ck];
  var out;
  if (src.length > ECF_LIM.len) out = { ok: false, err: ecfErr("feLong", ECF_LIM.len, src.length, { max: ECF_LIM.len }) };
  else {
    try { out = { ok: true, prog: ecfCheck(ecfParse(src), src) }; }
    catch (e) {
      if (!e || !e.ecf) throw e;
      out = { ok: false, err: { code: e.code, args: e.args, pos: e.pos, end: e.end } };
    }
  }
  if (++ECF_CACHE_N > 64) { ECF_CACHE = {}; ECF_CACHE_N = 1; }
  ECF_CACHE[ck] = out;
  return out;
}

// ---- working it out ----
// The bars as arrays of numbers with NaN for a missing value, as the engine holds them (plain lists with nulls, as
// the rest of the site writes them, are taken too).
function ecfArr(a, n) {
  if (a && a.BYTES_PER_ELEMENT === 8) return a;
  var out = new Float64Array(n);
  for (var i = 0; i < n; i++) { var v = a ? a[i] : NaN; out[i] = v === null || v === undefined ? NaN : ecfFin(+v); }
  return out;
}
function ecfList(a) { var n = a.length, out = new Array(n); for (var i = 0; i < n; i++) out[i] = a[i] === a[i] ? a[i] : null; return out; }
function ecfF64(a) { var n = a.length, out = new Float64Array(n); for (var i = 0; i < n; i++) out[i] = a[i] === null || a[i] === undefined ? NaN : a[i]; return out; }

// Works a formula out over bars B. See the head of the file for what it hands back.
function ecFormulaRun(src, B, hook) {
  var C = typeof src === "string" || !src ? ecFormulaCompile(src || "") : src;
  if (!C.ok) return C;
  var P = C.prog, n = B && B.n >= 0 ? B.n : B && B.c ? B.c.length : 0, i, k;
  if (P.cost * n > ECF_LIM.total) return { ok: false, err: { code: "feTotal", args: { bars: n }, pos: -1, end: -1 } };
  var F = { o: ecfArr(B.o || B.c, n), h: ecfArr(B.h || B.c, n), l: ecfArr(B.l || B.c, n), c: ecfArr(B.c, n), v: ecfArr(B.v, n) };
  var late = null; // what higher() could not do on these bars
  var ohlc = B.hasOHLC !== undefined ? !!B.hasOHLC : !!(B.o && B.h && B.l), lists = null, barCache = {};
  // A price the formula names, made once. The values of a running test are the test's to fill (hook.bar); with no
  // test they are na on every bar.
  function field(f) {
    if (F[f]) return F[f];
    var a = new Float64Array(n), O = F.o, H = F.h, L = F.l, Cc = F.c;
    if (f === "pos" || f === "ep" || f === "bit" || f === "opl") { for (i = 0; i < n; i++) a[i] = NaN; return (F[f] = a); }
    for (i = 0; i < n; i++) {
      if (f === "hl2") a[i] = (H[i] + L[i]) / 2;
      else if (f === "hlc3") a[i] = (H[i] + L[i] + Cc[i]) / 3;
      else if (f === "ohlc4") a[i] = (O[i] + H[i] + L[i] + Cc[i]) / 4;
      // The true range, as src/series-view.js's hsTR: the first bar's high less its low; with closes only, the move.
      else if (f === "tr") a[i] = ohlc ? (i ? Math.max(H[i] - L[i], Math.abs(H[i] - Cc[i - 1]), Math.abs(L[i] - Cc[i - 1])) : H[i] - L[i]) : i ? Math.abs(Cc[i] - Cc[i - 1]) : NaN;
    }
    return (F[f] = a);
  }
  // A function of the bars, by the site's own hs* function (once per set of values).
  function barFn(fn, c) {
    var key = fn + ":" + c.join(":");
    if (barCache[key]) return barCache[key];
    if (!lists) lists = { n: n, ohlc: ohlc, c: ecfList(F.c), h: ecfList(F.h), l: ecfList(F.l), v: ecfList(F.v) };
    var S = lists, r;
    if (fn === "atr") r = hsATR(S, c[0]);
    else if (fn === "cci") r = hsCCI(S, c[0]);
    else if (fn === "willr") r = hsWillR(S, c[0]);
    else if (fn === "mfi") r = hsMFI(S, c[0]);
    else if (fn === "cmf") r = hsCMF(S, c[0]);
    else if (fn === "obv") r = hsOBV(S);
    else if (fn === "ao") r = hsAO(S, 5, 34);
    else if (fn === "adx") r = hsADX(S, c[0], c[1]).adx;
    else if (fn === "plusdi") r = hsADX(S, c[0], c[0]).plus;
    else if (fn === "minusdi") r = hsADX(S, c[0], c[0]).minus;
    else if (fn === "stoch") r = hsStoch(S, c[0], c[1], 1).k;
    else if (fn === "sar") r = hsSAR(S, c[0], c[1], c[2]).sar;
    else if (fn === "supertrend") r = hsSupertrend(S, c[0], c[1]).st;
    return (barCache[key] = ecfF64(r || []));
  }
  // higher(): the chart's bars made into longer ones, the inner program worked out on them, and for each bar of the chart
  // the value of the longer bar that ended before the one it stands in.
  function longer(x) {
    var T = B.t, out = new Float64Array(n), at = new Int32Array(n), H = { n: 0, t: [], o: [], h: [], l: [], c: [], v: [], hasOHLC: ohlc }, m = -1, was = NaN, j, gap = [];
    for (j = 0; j < n; j++) out[j] = NaN;
    if (!T || n < 2) return out;
    for (j = Math.max(1, n - 500); j < n; j++) gap.push(T[j] - T[j - 1]);
    gap.sort(function (a, b) { return a - b; });
    if (gap[gap.length >> 1] > x.R.ms * 1.1) { late = { code: "feHigherBars", args: { text: x.per }, pos: -1, end: -1 }; return out; }
    var key = typeof B.clock === "function" ? B.clock(x.R, B) : eciClock(x.R, function () { return 0; }, -1).key;
    for (j = 0; j < n; j++) {
      if (F.c[j] === F.c[j]) {
        var q = key(+T[j]);
        if (q !== was) { was = q; m++; H.t.push(+T[j]); H.o.push(F.o[j]); H.h.push(F.h[j]); H.l.push(F.l[j]); H.c.push(F.c[j]); H.v.push(F.v[j]); }
        else {
          if (!(H.h[m] >= F.h[j])) H.h[m] = F.h[j];
          if (!(H.l[m] <= F.l[j])) H.l[m] = F.l[j];
          H.c[m] = F.c[j];
          if (F.v[j] === F.v[j]) H.v[m] = H.v[m] === H.v[m] ? H.v[m] + F.v[j] : F.v[j];
        }
      }
      at[j] = m;
    }
    H.n = m + 1;
    var r = ecFormulaRun({ ok: true, prog: x.prog }, H);
    if (!r.ok) { late = r.err; return out; }
    for (j = 0; j < n; j++) if (at[j] > 0) out[j] = r.plots[0].a[at[j] - 1];
    return out;
  }
  // The arrays of the formula's own names are this run's: the compiled program is kept for the next time (ECF_CACHE), and must not keep them with it.
  var d;
  for (d in P.defs) P.defs[d].buf = new Float64Array(n);
  function end(r) { for (var q in P.defs) P.defs[q].buf = null; return r; }
  // A series value of a window function: the array it is read from, and the function that fills it bar by bar (none
  // when it is a price or a name, whose arrays are already filled).
  function srcOf(x) {
    if (x.k === "f" && x.f !== "bi") return { arr: field(x.f), f: null };
    if (x.k === "var") return { arr: x.def.buf, f: null };
    return { arr: new Float64Array(n), f: make(x) };
  }
  // The average of src/series-view.js's hsSmooth, step for step: started from the mean of the first n values in a row.
  function smoother(len, alpha) {
    var run = 0, sum = 0, prev = NaN, started = false;
    return function (v) {
      if (!(v === v)) { if (!started) { run = 0; sum = 0; } return NaN; }
      if (!started) {
        run++; sum += v;
        if (run === len) { prev = sum / len; started = true; return prev; }
        return NaN;
      }
      prev = alpha * v + (1 - alpha) * prev;
      return prev;
    };
  }
  function make(x) {
    var f, g, h, A, v0, back, buf;
    switch (x.k) {
      case "num": v0 = x.v; return function () { return v0; };
      case "f":
        if (x.f === "bi") return function (j) { return j; };
        A = field(x.f);
        return function (j) { return A[j]; };
      case "var": A = x.def.buf; return function (j) { return A[j]; };
      case "ref":
        A = x.def ? x.def.buf : x.f === "bi" ? null : field(x.f);
        back = x.back;
        if (!A) return function (j) { return j >= back ? j - back : NaN; };
        return function (j) { return j >= back ? A[j - back] : NaN; };
      case "histE":
        f = make(x.x); buf = new Float64Array(n); back = x.back;
        return function (j) { buf[j] = f(j); return j >= back ? buf[j - back] : NaN; };
      case "memo":
        f = make(x.x);
        var last = -1, val = NaN;
        return function (j) { if (j !== last) { last = j; val = f(j); } return val; };
      case "hi": A = longer(x); return function (j) { return A[j]; };
      case "un":
        f = make(x.a);
        if (x.op === "-") return function (j) { return -f(j); };
        return function (j) { return ecfTrue(f(j)) ? 0 : 1; };
      case "cond":
        f = make(x.c); g = make(x.a); h = make(x.b);
        return function (j) { var c0 = f(j), a0 = g(j), b0 = h(j); return ecfTrue(c0) ? a0 : b0; };
      case "bin": return makeBin(x.op, make(x.a), make(x.b));
      case "call": return makeCall(x);
    }
    return function () { return NaN; };
  }
  function makeBin(op, f, g) {
    switch (op) {
      case "+": return function (j) { return ecfFin(f(j) + g(j)); };
      case "-": return function (j) { return ecfFin(f(j) - g(j)); };
      case "*": return function (j) { return ecfFin(f(j) * g(j)); };
      case "/": return function (j) { return ecfFin(f(j) / g(j)); };
      case "%": return function (j) { return ecfFin(f(j) % g(j)); };
      case "^": return function (j) { return ecfFin(Math.pow(f(j), g(j))); };
      case "<": return function (j) { return f(j) < g(j) ? 1 : 0; };
      case "<=": return function (j) { return f(j) <= g(j) ? 1 : 0; };
      case ">": return function (j) { return f(j) > g(j) ? 1 : 0; };
      case ">=": return function (j) { return f(j) >= g(j) ? 1 : 0; };
      case "==": return function (j) { return f(j) === g(j) ? 1 : 0; };
      case "!=": return function (j) { var a = f(j), b = g(j); return a === a && b === b && a !== b ? 1 : 0; };
      case "and": return function (j) { var a = ecfTrue(f(j)), b = ecfTrue(g(j)); return a && b ? 1 : 0; };
      case "or": return function (j) { var a = ecfTrue(f(j)), b = ecfTrue(g(j)); return a || b ? 1 : 0; };
    }
    return function () { return NaN; };
  }
  function makeCall(x) {
    var fn = x.fn, c = x.c, L0 = c[0], S0, S1, f, g, sm, sm2, A;
    if (ecfOwn(ECF_FN, fn) && ecfOwn(ECF_FN, fn).bar) { A = barFn(fn, c); return function (j) { return A[j]; }; }
    switch (fn) {
      case "sma":
        S0 = srcOf(x.s[0]);
        return function (j) {
          var a = S0.arr;
          if (S0.f) a[j] = S0.f(j);
          if (j < L0 - 1) return NaN;
          var s = 0;
          for (var q = j - L0 + 1; q <= j; q++) { var v = a[q]; if (!(v === v)) return NaN; s += v; }
          return s / L0;
        };
      case "ema": case "rma":
        f = make(x.s[0]); sm = smoother(L0, fn === "ema" ? 2 / (L0 + 1) : 1 / L0);
        return function (j) { return sm(f(j)); };
      case "wma":
        S0 = srcOf(x.s[0]);
        var den = L0 * (L0 + 1) / 2;
        return function (j) {
          var a = S0.arr;
          if (S0.f) a[j] = S0.f(j);
          if (j < L0 - 1) return NaN;
          var s = 0;
          for (var q = 0; q < L0; q++) { var v = a[j - q]; if (!(v === v)) return NaN; s += v * (L0 - q); }
          return s / den;
        };
      case "stdev":
        S0 = srcOf(x.s[0]);
        return function (j) {
          var a = S0.arr, q, v;
          if (S0.f) a[j] = S0.f(j);
          if (j < L0 - 1) return NaN;
          var s = 0;
          for (q = j - L0 + 1; q <= j; q++) { v = a[q]; if (!(v === v)) return NaN; s += v; }
          var mean = s / L0, ss = 0;
          for (q = j - L0 + 1; q <= j; q++) ss += (a[q] - mean) * (a[q] - mean);
          return Math.sqrt(ss / L0);
        };
      case "highest": case "lowest":
        S0 = srcOf(x.s[0]);
        var hi = fn === "highest";
        return function (j) {
          var a = S0.arr;
          if (S0.f) a[j] = S0.f(j);
          if (j < L0 - 1) return NaN;
          var m = hi ? -Infinity : Infinity;
          for (var q = j - L0 + 1; q <= j; q++) { var v = a[q]; if (hi ? v > m : v < m) m = v; }
          return m - m === 0 ? m : NaN;
        };
      case "sum":
        // src/series-view.js's hsSumN: a running sum over a run of values, nothing where one is missing.
        S0 = srcOf(x.s[0]);
        var run = 0, tot = 0;
        return function (j) {
          var a = S0.arr, v;
          if (S0.f) a[j] = S0.f(j);
          v = a[j];
          if (!(v === v)) { run = 0; tot = 0; return NaN; }
          run++; tot += v;
          if (run > L0) tot -= a[j - L0];
          return run >= L0 ? tot : NaN;
        };
      case "change": case "roc":
        S0 = srcOf(x.s[0]);
        var pct = fn === "roc";
        return function (j) {
          var a = S0.arr;
          if (S0.f) a[j] = S0.f(j);
          if (j < L0) return NaN;
          var v = a[j], p0 = a[j - L0];
          if (pct) return v === v && p0 === p0 && p0 !== 0 ? ecfFin((v / p0 - 1) * 100) : NaN;
          return ecfFin(v - p0);
        };
      case "rsi":
        // src/series-view.js's hsRSI: Wilder's averages (hsRMA) of the rises and falls from one bar to the next.
        f = make(x.s[0]); sm = smoother(L0, 1 / L0); sm2 = smoother(L0, 1 / L0);
        var prevX = NaN;
        return function (j) {
          var v = f(j), ch = j > 0 && v === v && prevX === prevX ? v - prevX : NaN;
          prevX = v;
          var u = sm(ch === ch ? Math.max(ch, 0) : NaN), dn = sm2(ch === ch ? Math.max(-ch, 0) : NaN);
          if (!(u === u) || !(dn === dn)) return NaN;
          return dn === 0 ? 100 : 100 - 100 / (1 + u / dn);
        };
      case "linreg":
        // The least-squares line through the last n values, at the newest bar (TradingView's ta.linreg, offset 0).
        S0 = srcOf(x.s[0]);
        return function (j) {
          var a = S0.arr;
          if (S0.f) a[j] = S0.f(j);
          if (j < L0 - 1) return NaN;
          if (L0 === 1) return a[j];
          var sx = 0, sy = 0, sxx = 0, sxy = 0;
          for (var q = 0; q < L0; q++) { var y = a[j - L0 + 1 + q]; if (!(y === y)) return NaN; sx += q; sy += y; sxx += q * q; sxy += q * y; }
          var slope = (L0 * sxy - sx * sy) / (L0 * sxx - sx * sx), icp = (sy - slope * sx) / L0;
          return ecfFin(icp + slope * (L0 - 1));
        };
      case "cum":
        f = make(x.s[0]);
        var total = 0, seen = false;
        return function (j) { var v = f(j); if (v === v) { total += v; seen = true; } return seen ? ecfFin(total) : NaN; };
      case "crossover": case "crossunder": case "cross":
        f = make(x.s[0]); g = make(x.s[1]);
        var pa = NaN, pb = NaN, way = fn === "crossover" ? 1 : fn === "crossunder" ? -1 : 0;
        return function (j) {
          var a = f(j), b = g(j), r = 0;
          if (a === a && b === b && pa === pa && pb === pb) {
            if (way >= 0 && a > b && pa <= pb) r = 1;
            if (way <= 0 && a < b && pa >= pb) r = 1;
          }
          pa = a; pb = b;
          return r;
        };
      case "abs": f = make(x.s[0]); return function (j) { return Math.abs(f(j)); };
      case "sqrt": f = make(x.s[0]); return function (j) { return ecfFin(Math.sqrt(f(j))); };
      case "log": f = make(x.s[0]); return function (j) { var v = f(j); return v > 0 ? Math.log(v) : NaN; };
      case "log10": f = make(x.s[0]); return function (j) { var v = f(j); return v > 0 ? Math.log(v) / Math.LN10 : NaN; };
      case "exp": f = make(x.s[0]); return function (j) { return ecfFin(Math.exp(f(j))); };
      case "round": f = make(x.s[0]); return function (j) { return Math.round(f(j)); };
      case "floor": f = make(x.s[0]); return function (j) { return Math.floor(f(j)); };
      case "ceil": f = make(x.s[0]); return function (j) { return Math.ceil(f(j)); };
      case "sign": f = make(x.s[0]); return function (j) { var v = f(j); return v > 0 ? 1 : v < 0 ? -1 : v === 0 ? 0 : NaN; };
      case "pow": f = make(x.s[0]); g = make(x.s[1]); return function (j) { return ecfFin(Math.pow(f(j), g(j))); };
      case "nz":
        f = make(x.s[0]); g = make(x.s[1]);
        return function (j) { var v = f(j), w = g(j); return v === v ? v : w; };
      case "na": f = make(x.s[0]); return function (j) { var v = f(j); return v === v ? 0 : 1; };
      case "min": case "max":
        var fs = [], q0;
        for (q0 = 0; q0 < x.s.length; q0++) fs.push(make(x.s[q0]));
        var lo = fn === "min";
        return function (j) {
          var m = lo ? Infinity : -Infinity, bad = false;
          for (var q = 0; q < fs.length; q++) { var v = fs[q](j); if (!(v === v)) bad = true; else if (lo ? v < m : v > m) m = v; }
          return bad ? NaN : m;
        };
    }
    return function () { return NaN; };
  }
  // The statements as functions of the bar, and what they show.
  var run = [], plots = [], bands = [], hist = null, sigs = [], acts = {}, lv = {};
  for (k = 0; k < P.st.length; k++) (function (s) {
    var f, g, A, B2;
    if (s.k === "let") { f = make(s.x); A = s.def.buf; run.push(function (j) { A[j] = f(j); }); }
    else if (s.k === "plot") { f = make(s.x); A = new Float64Array(n); plots.push({ a: A, name: s.name, color: s.color }); run.push(function (j) { A[j] = f(j); }); }
    else if (s.k === "band") { f = make(s.a); g = make(s.b); A = new Float64Array(n); B2 = new Float64Array(n); bands.push({ a: A, b: B2, color: s.color }); run.push(function (j) { A[j] = f(j); B2[j] = g(j); }); }
    else if (s.k === "hist") { f = make(s.x); A = new Float64Array(n); hist = { a: A, name: s.name }; run.push(function (j) { A[j] = f(j); }); }
    else if (s.k === "sig") { f = make(s.x); var at = []; sigs.push({ at: at, label: s.label, side: s.side }); run.push(function (j) { if (ecfTrue(f(j))) at.push(j); }); }
    else if (s.k === "act") { f = make(s.x); A = acts[s.act] || (acts[s.act] = new Uint8Array(n)); run.push(function (j) { if (ecfTrue(f(j))) A[j] = 1; }); }
    else if (s.k === "lvl") { f = make(s.x); A = new Float64Array(n); lv[s.lvl] = { a: A, kind: s.kind }; run.push(function (j) { A[j] = f(j); }); }
  })(P.st[k]);
  if (late) return end({ ok: false, err: late });
  var strat = P.strat ? { buy: acts.buy || null, sell: acts.sell || null, "short": acts["short"] || null, cover: acts.cover || null, stop: lv.stop || null, target: lv.target || null, trail: lv.trail || null, size: lv.size || null } : null;
  var onBar = hook && typeof hook.bar === "function" ? hook.bar : null;
  if (hook && typeof hook.start === "function") {
    var hs = { state: { pos: field("pos"), ep: field("ep"), bit: field("bit"), opl: field("opl") } };
    for (d in strat) hs[d] = strat[d];
    hook.start(hs);
  }
  var t0 = Date.now(), nr = run.length;
  for (i = 0; i < n; i++) {
    if (onBar) onBar(i);
    for (k = 0; k < nr; k++) run[k](i);
    if ((i & 1023) === 1023 && Date.now() - t0 > ECF_LIM.ms) return end({ ok: false, err: { code: "feTotal", args: { bars: n }, pos: -1, end: -1 } });
  }
  return end({ ok: true, plots: plots, bands: bands, hist: hist, signals: sigs, levels: P.levels.slice(), own: P.own, cost: P.cost, n: n, strat: strat });
}

// The line and column (from 1) of a place in the text.
function ecfWhere(src, pos) {
  var line = 1, col = 1;
  for (var i = 0; i < pos && i < src.length; i++) { if (src.charAt(i) === "\n") { line++; col = 1; } else col++; }
  return { line: line, col: col };
}
function ecfFill(tpl, vals) { return String(tpl == null ? "" : tpl).replace(/\{(\w+)\}/g, function (m, k) { return vals && vals[k] != null ? String(vals[k]) : ""; }); }
// An error in words: W the engine's words (ecWords); numbers written by num (the chart's own), or as they are.
function ecFormulaMessage(err, src, W, num) {
  if (!err) return "";
  var a = {}, k;
  for (k in err.args) if (Object.prototype.hasOwnProperty.call(err.args, k)) a[k] = typeof err.args[k] === "number" && num ? num(err.args[k]) : err.args[k];
  var msg = ecfFill(W && W[err.code] ? W[err.code] : err.code, a);
  if (err.pos < 0 || !W || !W.feAt) return msg;
  var at = ecfWhere(String(src || ""), err.pos);
  return ecfFill(W.feAt, { line: num ? num(at.line) : at.line, col: num ? num(at.col) : at.col, msg: msg });
}

// ---- for the chart ----
// An indicator { type: "formula", src, name?, pane?, color?, id? } as the chart holds it: null when there is no text or
// too much. own: in a pane of its own (asked for, or by pane(), hist() or level() in the text); fmt: how the legend
// writes its values (as prices over the prices); key: the figures are cached by it (the whole text, so two texts never
// share figures).
function ecFormulaSpec(s) {
  if (!s || typeof s !== "object" || typeof s.src !== "string" || !s.src || s.src.length > ECF_LIM.len) return null;
  var src = s.inputs && typeof s.inputs === "object" ? ecFormulaSet(s.src, s.inputs) : s.src;
  if (src.length > ECF_LIM.len) return null;
  var C = ecFormulaCompile(src), h = ecfHash(src), own = s.pane === true || (C.ok && C.prog.own);
  return {
    type: "formula", src: src, name: ecfText(s.name), pane: s.pane === true, own: own,
    color: typeof s.color === "string" && s.color.length < 64 ? s.color : "", fmt: own ? "" : "price",
    key: "formula:" + (own ? 1 : 0) + ":" + src, id: typeof s.id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(s.id) ? s.id : "fx" + h
  };
}
// A formula as a kept layout holds it.
function ecFormulaKeep(s) {
  var x = { type: "formula", id: s.id, name: s.name, src: s.src, pane: s.pane === true };
  if (s.color && s.color.length < 64) x.color = s.color;
  return x;
}
function ecFormulaLimits() { var o = {}; for (var k in ECF_LIM) o[k] = ECF_LIM[k]; return o; }

// The editor's six examples, their names and labels in the page's words (W, from the engine). The labels go into the
// text in quotes, so a quote or backslash in a translation is left out.
function ecFormulaExamples(W) {
  W = W || {};
  function q(k, d) { return "\"" + String(W[k] || d).replace(/["\\\n]/g, "") + "\""; }
  function head(k, d) { return "// " + String(W[k] || d).replace(/\n/g, " ") + "\n"; }
  return [
    { key: "macd", name: W.fxExMacd || "MACD from two moving averages", pane: true, src: head("fxExMacd", "MACD from two moving averages") +
      "fast = ema(close, 12)\nslow = ema(close, 26)\nmacd = fast - slow\nsig = ema(macd, 9)\nplot(macd, \"MACD\")\nplot(sig, \"Signal\")\nhist(macd - sig)\n" +
      "signal(crossover(macd, sig), " + q("buy", "Buy") + ", \"up\")\nsignal(crossunder(macd, sig), " + q("sell", "Sell") + ", \"down\")\n" },
    { key: "pctb", name: W.fxExPctB || "Bollinger %B", pane: true, src: head("fxExPctB", "Bollinger %B") +
      "len = 20\nbasis = sma(close, len)\ndev = 2 * stdev(close, len)\npctB = (close - (basis - dev)) / (2 * dev)\nplot(pctB, \"%B\")\nlevel(0, 1)\n" },
    { key: "cross", name: W.fxExCross || "Golden cross and death cross", pane: false, src: head("fxExCross", "Golden cross and death cross") +
      "fast = sma(close, 50)\nslow = sma(close, 200)\nplot(fast, \"SMA 50\")\nplot(slow, \"SMA 200\")\n" +
      "signal(crossover(fast, slow), " + q("fxLblGolden", "Golden cross") + ", \"up\")\nsignal(crossunder(fast, slow), " + q("fxLblDeath", "Death cross") + ", \"down\")\n" },
    { key: "trail", name: W.fxExTrail || "ATR trailing stop", pane: false, src: head("fxExTrail", "ATR trailing stop") +
      "loss = 3 * atr(14)\nprev = nz(stop[1], close - loss)\n" +
      "stop = close > prev and close[1] > prev ? max(prev, close - loss) : close < prev and close[1] < prev ? min(prev, close + loss) : close > prev ? close - loss : close + loss\n" +
      "plot(stop, \"Stop\")\nsignal(crossover(close, stop), " + q("buy", "Buy") + ", \"up\")\nsignal(crossunder(close, stop), " + q("sell", "Sell") + ", \"down\")\n" },
    { key: "volspike", name: W.fxExVol || "Volume spike", pane: false, src: head("fxExVol", "Volume spike") +
      "avgVol = sma(volume, 20)\nspike = volume > 2 * avgVol\nsignal(spike and close >= open, " + q("fxLblSpike", "Spike") + ", \"up\")\nsignal(spike and close < open, " + q("fxLblSpike", "Spike") + ", \"down\")\n" },
    { key: "rsidiv", name: W.fxExDiv || "RSI divergence (simple)", pane: true, src: head("fxExDiv", "RSI divergence (simple)") +
      "r = rsi(close, 14)\nplot(r, \"RSI\")\nlevel(30, 70)\n" +
      "bull = close < lowest(close, 20)[1] and r > lowest(r, 20)[1]\nbear = close > highest(close, 20)[1] and r < highest(r, 20)[1]\n" +
      "signal(bull, " + q("fxLblBull", "Bullish") + ", \"up\")\nsignal(bear, " + q("fxLblBear", "Bearish") + ", \"down\")\n" }
  ];
}

// ---- the editor ----
// Built into ctx.box by the engine's Indicators menu. ctx: { doc, W, mk(tag, cls, parent), on(el, type, fn), attr(el,
// k, v), num(v) (a whole number in the chart's locale), box, spec (the formula being changed, or null for a new one),
// lib() (this browser's own formulas: [{ name, src, pane }]), forget(name), preview(x) (x: { src, name, pane }, or null
// to take the preview off; answers { err, full, lines, bands, signals, last }), save(x), remove(), cancel(),
// announce(text) }. Returns { text, name, pane, check() } for the tests.
function ecFormulaEditor(ctx) {
  var W = ctx.W, mk = ctx.mk, on = ctx.on, attr = ctx.attr, doc = ctx.doc, box = ctx.box, sp = ctx.spec;
  var uid = "ecfx" + (++ECF_SEQ), tmr = 0, lastErr = null, done = false;
  var wrap = mk("div", "ec-fx", box);
  attr(wrap, "role", "group");
  attr(wrap, "aria-labelledby", uid + "-t");
  var top = mk("div", "ec-fx-top", wrap), back = mk("button", "ec-mi ec-fx-back", top);
  back.type = "button";
  back.textContent = "\u2039 " + W.fxBack;
  attr(back, "data-ec-item", "1");
  var title = mk("div", "ec-fx-title", top);
  title.id = uid + "-t";
  title.textContent = W.fxTitle;
  // Keys typed in a box stay in it: the menu's arrow keys and the chart's shortcuts leave them alone. Escape still
  // closes the menu.
  function own(el) { on(el, "keydown", function (e) { if (e.key !== "Escape" && e.stopPropagation) e.stopPropagation(); }); }
  function field(cls, label, tag) {
    var lab = mk("label", "ec-fx-f " + cls, wrap), t = mk("span", "ec-fx-l", lab);
    t.textContent = label;
    var el = mk(tag, "", lab);
    own(el);
    return el;
  }
  var nameIn = field("ec-fx-name", W.fxName, "input");
  nameIn.type = "text";
  nameIn.maxLength = ECF_LIM.text;
  nameIn.value = sp ? sp.name || "" : ecFormulaExamples(W)[0].name;
  attr(nameIn, "autocomplete", "off");
  var pick = field("ec-fx-pick", W.fxExamples, "select");
  function opt(parent, value, text) { var o = doc.createElement("option"); o.value = value; o.textContent = text; parent.appendChild(o); return o; }
  var EX = ecFormulaExamples(W), libList = [];
  function fillPick() {
    while (pick.firstChild) pick.removeChild(pick.firstChild);
    opt(pick, "", "\u2014");
    for (var k = 0; k < EX.length; k++) opt(pick, "ex:" + k, EX[k].name);
    libList = ctx.lib ? ctx.lib() : [];
    if (libList.length) {
      var g = doc.createElement("optgroup");
      attr(g, "label", W.fxMine);
      pick.appendChild(g);
      for (k = 0; k < libList.length; k++) opt(g, "lib:" + k, libList[k].name || W.fxShort);
    }
    pick.value = "";
  }
  fillPick();
  var forget = mk("button", "ec-fx-mini ec-fx-forget", wrap);
  forget.type = "button";
  forget.textContent = W.fxForget;
  forget.hidden = true;
  var code = field("ec-fx-code", W.fxCode, "textarea");
  code.rows = 9;
  code.value = sp ? sp.src : EX[0].src;
  attr(code, "spellcheck", "false");
  attr(code, "autocapitalize", "off");
  attr(code, "autocomplete", "off");
  attr(code, "autocorrect", "off");
  attr(code, "wrap", "off");
  attr(code, "aria-describedby", uid + "-m");
  // The answer: the error (a button that puts the cursor on its place) or what the formula shows.
  var msg = mk("div", "ec-fx-msg", wrap);
  msg.id = uid + "-m";
  attr(msg, "role", "status");
  attr(msg, "aria-live", "polite");
  var paneLab = mk("label", "ec-fx-chk", wrap), paneCb = mk("input", "", paneLab);
  paneCb.type = "checkbox";
  var userPane = sp ? sp.pane === true : false;
  paneCb.checked = sp ? sp.pane === true || sp.own === true : EX[0].pane;
  mk("span", "", paneLab).textContent = W.fxPane;
  var helpBtn = mk("button", "ec-fx-mini ec-fx-helpb", wrap), help = mk("div", "ec-fx-help", wrap);
  helpBtn.type = "button";
  helpBtn.textContent = W.fxHelp;
  help.id = uid + "-h";
  help.hidden = true;
  attr(helpBtn, "aria-expanded", "false");
  attr(helpBtn, "aria-controls", help.id);
  var hk = ["fxHelpPrices", "fxHelpMaths", "fxHelpPast", "fxHelpFns", "fxHelpHigher", "fxHelpInput", "fxHelpOut", "fxHelpPane"];
  for (var h0 = 0; h0 < hk.length; h0++) mk("p", "", help).textContent = W[hk[h0]];
  var acts = mk("div", "ec-fx-acts", wrap), save = mk("button", "ec-fx-btn ec-fx-save", acts), cancel = mk("button", "ec-fx-btn", acts), rm = null;
  save.type = "button"; save.textContent = W.fxSave;
  cancel.type = "button"; cancel.textContent = W.fxCancel;
  if (sp) { rm = mk("button", "ec-fx-btn ec-fx-rm", acts); rm.type = "button"; rm.textContent = W.fxRemove; }
  mk("p", "ec-fx-free", wrap).textContent = W.fxFree;

  function values() { return { src: String(code.value || ""), name: ecfText(nameIn.value) || W.fxNameDef, pane: userPane }; }
  function showErr(text, err) {
    msg.textContent = "";
    msg.className = "ec-fx-msg ec-fx-bad";
    if (err && err.pos >= 0) {
      var b = mk("button", "ec-fx-goto", msg);
      b.type = "button";
      b.textContent = text;
      on(b, "click", function () {
        if (code.focus) code.focus();
        if (code.setSelectionRange) try { code.setSelectionRange(err.pos, Math.max(err.pos + 1, err.end)); } catch (e) { /* not shown */ }
      });
    } else msg.textContent = text;
  }
  // Checks the text, puts it on the chart as a preview when it is good, and says what it shows or what is wrong.
  function check() {
    clearTimeout(tmr);
    var x = values(), C = ecFormulaCompile(x.src);
    // A text with pane(), hist() or level() needs a pane of its own: the box is ticked and fixed; otherwise it is the
    // reader's own choice again.
    var forced = C.ok && C.prog.own;
    paneCb.disabled = forced;
    paneCb.checked = forced || userPane;
    if (!C.ok) { lastErr = C.err; showErr(ecFormulaMessage(C.err, x.src, W, ctx.num), C.err); return false; }
    var r = ctx.preview(x);
    if (r && r.full) { lastErr = { code: "paneMax" }; showErr(r.full); return false; }
    if (r && r.err) { lastErr = r.err; showErr(ecFormulaMessage(r.err, x.src, W, ctx.num), r.err); return false; }
    lastErr = null;
    msg.textContent = "";
    msg.className = "ec-fx-msg ec-fx-ok";
    var said = ecfFill(W.fxOk, { lines: ctx.num(r ? r.lines : 0), bands: ctx.num(r ? r.bands : 0), signals: ctx.num(r ? r.signals : 0) });
    if (r && r.signals && r.last) said += " " + ecfFill(W.fxLast, { date: r.last });
    msg.textContent = said;
    return true;
  }
  function later() { clearTimeout(tmr); tmr = setTimeout(check, 300); }
  on(code, "input", later);
  on(code, "change", check);
  on(nameIn, "change", check);
  on(paneCb, "change", function () { userPane = !!paneCb.checked; check(); });
  on(pick, "change", function () {
    var v = String(pick.value || ""), it = null;
    if (v.indexOf("ex:") === 0) it = EX[+v.slice(3)];
    else if (v.indexOf("lib:") === 0) it = libList[+v.slice(4)];
    forget.hidden = v.indexOf("lib:") !== 0;
    if (!it) return;
    code.value = it.src;
    nameIn.value = it.name;
    userPane = !!it.pane;
    paneCb.checked = userPane;
    check();
  });
  on(forget, "click", function () {
    var v = String(pick.value || "");
    if (v.indexOf("lib:") !== 0 || !ctx.forget) return;
    ctx.forget(libList[+v.slice(4)].name);
    fillPick();
    forget.hidden = true;
  });
  on(helpBtn, "click", function () {
    help.hidden = !help.hidden;
    attr(helpBtn, "aria-expanded", help.hidden ? "false" : "true");
  });
  function finish(fn) { if (done) return; done = true; clearTimeout(tmr); fn(); }
  on(save, "click", function () {
    if (!check()) { if (code.focus) code.focus(); return; }
    var x = values();
    finish(function () { ctx.save(x); });
  });
  on(cancel, "click", function () { finish(ctx.cancel); });
  on(back, "click", function () { finish(ctx.cancel); });
  if (rm) on(rm, "click", function () { finish(ctx.remove); });
  check();
  if (code.focus) code.focus();
  // When the menu closes some other way (Escape, a click outside), the preview comes off.
  box.ecOnClose = function () { finish(ctx.cancel); };
  return { code: code, name: nameIn, pane: paneCb, pick: pick, msg: msg, save: save, cancel: cancel, remove: rm, help: helpBtn, check: check, error: function () { return lastErr; } };
}
var ECF_SEQ = 0;


// ---- for the strategy test (round 5) ----
// The numbers written in a formula, in order, for the sweep of the strategy test (src/chart-lab.js): { p, e (where it
// is in the text), v, line (from 1) }. None from a text that cannot be read.
function ecFormulaNumbers(src) {
  var out = [], T, k;
  src = String(src == null ? "" : src);
  if (src.length > ECF_LIM.len) return out;
  try { T = ecfLex(src); } catch (e) { return out; }
  // Of an input(14, "Length", 1, 200) only the number itself, not its range.
  for (k = 0; k < T.length; k++) if (T[k].t === "id" && T[k].v === "input" && T[k + 1] && T[k + 1].v === "(") {
    var deep = 0, had = false, q;
    for (q = k + 1; q < T.length && T[q].t !== "eof"; q++) {
      if (T[q].t === "op" && T[q].v === "(") deep++;
      if (T[q].t === "op" && T[q].v === ")" && --deep === 0) break;
      if (T[q].t === "num") { if (had) T[q].skip = true; had = true; }
    }
  }
  for (k = 0; k < T.length; k++) if (T[k].t === "num" && !T[k].skip) out.push({ p: T[k].p, e: T[k].e, v: T[k].v, line: ecfWhere(src, T[k].p).line });
  return out;
}

// The input()s of a formula and the formula with other numbers in them (see the head of the file).
function ecFormulaInputs(src) {
  var C = ecFormulaCompile(typeof src === "string" ? src : ""), out = [], seen = {}, k;
  if (!C.ok) return out;
  var a = C.prog.ins.slice().sort(function (x, y) { return x.p - y.p; });
  for (k = 0; k < a.length; k++) {
    var q = a[k], base = q.name || q.as || "input", name = base, n = 2;
    while (Object.prototype.hasOwnProperty.call(seen, name)) name = base + " " + n++;
    seen[name] = 1;
    out.push({ name: name, v: q.v, min: q.min, max: q.max, step: q.step, p: q.p, e: q.e });
  }
  return out;
}
function ecFormulaSet(src, values) {
  var a = ecFormulaInputs(src), k;
  for (k = a.length - 1; k >= 0; k--) if (values && Object.prototype.hasOwnProperty.call(values, a[k].name)) {
    var v = values[a[k].name];
    if (typeof v !== "number" || v - v !== 0) continue;
    if (a[k].min !== null) v = Math.max(a[k].min, v);
    if (a[k].max !== null) v = Math.min(a[k].max, v);
    if (v === a[k].v) continue;
    var s = String(Number(v.toPrecision(12)));
    if (/e/i.test(s)) s = v.toFixed(8).replace(/\.?0+$/, "");
    src = src.slice(0, a[k].p) + s + src.slice(a[k].e);
  }
  return src;
}

// The door to the strategy test: an add-on of the engine (section 18 there) that every chart has. The test itself is a
// file of its own (src/chart-lab.js, public/chartlab.js), fetched only when a reader first asks for it, so the button
// that asks has to live with the engine; it lives here because this file is the one in the engine's script that the
// strategy test's author owns. A page hands in options.lab = function (done) { ... done(addon or null) }; the button
// (and the phone's menu entry and the palette's command) calls it, puts the add-on on the chart with handle.use() and
// opens its panel (handle.lab.open()). Where the add-on is already on the chart (the developers' library carries it),
// that add-on shows its own button and this one shows none.
var ECF_DOOR_WORDS = [
  ["lab", "Strategy test", "toolbar button of a price chart: opens a free tool that tests a trading strategy on the chart's past prices (a backtest)"],
  ["labTip", "Test a trading strategy on this chart's history, free", "tooltip of the Strategy test button"],
  ["labLoading", "Loading the strategy test.", "said while the strategy test's file is being fetched"],
  ["labFail", "The strategy test could not be loaded. Check the connection and try again.", "shown when the strategy test's file could not be fetched"],
  ["feKind", "The second value of {name}() must be one of {list}.", "formula mistake; {name}: stop, target, trail or size; {list}: the allowed words in quotes, which are code"],
  ["feShadow", "{name} is a name this formula gives a value, so {name}() cannot be used. Rename your own {name}.", "formula mistake; {name}: buy, sell, stop or another strategy function that the reader also used as a name"],
  ["feNoEntry", "{name}() needs a trade to act on: add buy() or short().", "formula mistake; {name}: stop, target, trail or size; buy() and short() are code"],
  ["feHigher", "{text} is not an interval. Use 'day', 'week', 'month', or minutes such as '60'.", "formula mistake in higher('day', close); {text}: what was written; day, week, month and 60 in quotes are code"],
  ["feHigherIn", "{name} cannot be used inside higher().", "formula mistake; {name}: a function or a value of the strategy test; higher() is code"],
  ["feHigherBars", "higher('{text}') needs a chart with shorter bars. Choose a shorter interval.", "why a formula shows nothing on this chart; {text}: an interval, as day; higher() is code"],
  ["fxHelpInput", "Settings: len = input(14, 'Length', 1, 200) is a number that can be changed in the indicator's settings without editing the formula: its value, name, lowest and highest.", "syntax guide; len = input(14, 'Length', 1, 200) is code; the word Length may be translated"],
  ["fxHelpHigher", "Longer intervals: higher('day', sma(close, 20)) reads the last finished day on a chart with shorter bars, never a day that is not over. Also 'week', 'month' or minutes such as '60'.", "syntax guide; higher('day', sma(close, 20)), 'week', 'month' and '60' are code"],
  ["fxSettings", "Change the formula", "button in the settings of a custom formula that opens its text"]
];
var ecFormulaLabDoor = {
  name: "labdoor",
  setup: function (h) { for (var k = 0; k < ECF_DOOR_WORDS.length; k++) h.words.push(ECF_DOOR_WORDS[k]); },
  make: function (ctx, handle) {
    var busy = false, btn = null;
    function wanted() { return typeof ctx.o().lab === "function" && !handle.lab; }
    function open() {
      if (handle.lab) { handle.lab.open(); return; }
      if (busy || !wanted()) return;
      busy = true;
      if (btn) ctx.attr(btn, "aria-busy", "true");
      ctx.announce(ctx.W().labLoading);
      var answered = false;
      function done(addon) {
        if (answered) return;
        answered = true;
        busy = false;
        if (addon && typeof addon.make === "function") handle.use(addon);
        if (handle.lab) handle.lab.open();
        else { if (btn) ctx.attr(btn, "aria-busy", null); ctx.flash(ctx.W().labFail); ctx.announce(ctx.W().labFail); }
      }
      try { ctx.o().lab(done); } catch (e) { done(null); }
    }
    return {
      toolbar: function (group, list) {
        btn = null;
        if (!wanted()) return;
        btn = ctx.btn(group, "ec-lab-btn", ctx.W().lab, ctx.W().labTip, open);
        if (busy) ctx.attr(btn, "aria-busy", "true");
        list.push(btn);
      },
      more: function (box, sub, act) { if (wanted() && (!btn || btn.hidden)) act(ctx.W().lab, null, open); },
      commands: function (add) { if (wanted()) add("lab:open", ctx.W().lab, ctx.W().labTip, open, { kw: "backtest|strategy" }); }
    };
  }
};

export { ecFormulaCompile, ecFormulaRun, ecFormulaMessage, ecFormulaSpec, ecFormulaKeep, ecFormulaExamples, ecFormulaEditor, ecFormulaLimits, ecFormulaNumbers, ecFormulaInputs, ecFormulaSet, ecFormulaLabDoor };
