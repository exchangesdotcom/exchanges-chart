// Datafeed adapters for the free chart library (src/chart-lib.js; round 5, Dec 2026): ready-made datafeeds for the data
// servers and client code that firms already have, so that moving a chart to this library is one line. Plain ES5 like
// the engine (var, function; no arrow functions, classes or template strings). Nothing here touches window, document
// or the network when the file is loaded, so node imports it for the tests (test/chart-feeds.mjs, against a stand-in
// server). Every name starts ecu (ECU_ for constants).
//
// A datafeed, as the library takes it (src/chart-lib.js, part 4 of its head comment), is an object with
//   getBars(params) -> a promise of bars or of { bars, noData }      params: { symbol, resolution, from, to (Unix ms),
//                                                                    fromSeconds, toSeconds, countBack, firstRequest }
//   subscribe(onBar, params, control) -> a function that unsubscribes  control.reload() loads the history again
// and, optionally (each adapter here has them where its source does):
//   ready() -> a promise of { resolutions, ... }           asked once, before the first bars
//   resolveSymbol(symbol) -> a promise of { symbol, name, description, decimals, timezone, session, resolutions,
//                                           intraday, type, exchange }
//   searchSymbols(query, more) -> a promise of [{ symbol, description, exchange, type }]   for the chart's search box
//   getMarks(params) -> a promise of [{ time (Unix ms), text, label, color, kind: "bar" | "time" }]   shown as markers
//   getQuotes(symbols) -> a promise of [{ symbol, last, change, changePercent, bid, ask, ... }]
//
// The adapters:
//   ecuUdf(baseUrl, options)       a server that speaks the widely used public HTTP format for chart data: GET /config,
//                                  /symbols, /search, /history, /marks, /timescale_marks, /time and /quotes, with JSON
//                                  answers (the format is written out at ecuUdf below). It has no streaming, so new
//                                  bars are polled.
//   ecuFromJsApi(datafeed)         an object with the callback-style methods many firms already wrote for their
//                                  charts: onReady, searchSymbols, resolveSymbol, getBars, subscribeBars and
//                                  unsubscribeBars (and, if it has them, getMarks, getTimescaleMarks, getServerTime).
//                                  It is used unchanged.
//   ecuSocket({ url, subscribe, parse })   a WebSocket stream: connects when a chart subscribes, sends the page's own
//                                  subscribe message, hands each message to the page's parse(), keeps the connection
//                                  alive (heartbeat), connects again when it drops (waiting longer each time, with
//                                  some randomness so that a thousand readers do not return at once) and then loads
//                                  the bars missed meanwhile.
//   ecuPoll(getBars, options)      any function that loads bars, asked again every few seconds for the newest.
// None of them holds an address: every address is the page's own.

var ECU_RES_DEFAULT = ["1", "5", "15", "30", "60", "1D", "1W", "1M"];

function ecuOk(x) { return typeof x === "number" && isFinite(x); }
function ecuIsArr(x) { return Object.prototype.toString.call(x) === "[object Array]"; }
function ecuNum(x) { if (x === null || x === undefined || x === "" || typeof x === "boolean") return NaN; x = +x; return isFinite(x) ? x : NaN; }
function ecuHas(o, k) { return o != null && Object.prototype.hasOwnProperty.call(o, k) && o[k] !== undefined && o[k] !== null; }
function ecuP() { if (typeof Promise === "undefined") throw new Error("ExchangesChart.feeds needs Promise"); return Promise; }
function ecuNow() { return Date.now(); }
function ecuErr(message, more) { var e = new Error(message); if (more) for (var k in more) e[k] = more[k]; return e; }
// An interval's usual length in ms from its code ("5", "60", "1D", "D", "1W", "3M"); a day when it cannot be read.
function ecuResMs(code) {
  var m = /^(\d*)([DWMdw]?)$/.exec(String(code == null ? "" : code)), n = m && m[1] !== "" ? +m[1] : 1;
  if (!m || !(n >= 1)) return 864e5;
  var u = m[2].toUpperCase();
  return u === "D" ? n * 864e5 : u === "W" ? n * 6048e5 : u === "M" ? n * 2629746e3 : n * 6e4;
}
// The interval's code as a server writes it: the library's own code ("1D") when the server lists it or lists none, else
// the server's way of writing the same interval ("D" for one day, "W", "M").
function ecuResFor(code, listed) {
  code = String(code);
  if (!listed || !listed.length || listed.indexOf(code) >= 0) return code;
  var m = /^1([DWM])$/.exec(code);
  if (m && listed.indexOf(m[1]) >= 0) return m[1];
  if (/^[DWM]$/.test(code) && listed.indexOf("1" + code) >= 0) return "1" + code;
  return code;
}
// The codes a server lists, as the library writes them ("D" becomes "1D").
function ecuResList(listed) {
  var out = [], seen = {};
  for (var k = 0; listed && k < listed.length; k++) {
    var c = String(listed[k]);
    if (/^[DWM]$/.test(c)) c = "1" + c;
    if (/^\d+[DWM]?$/.test(c) && !seen[c]) { seen[c] = 1; out.push(c); }
  }
  return out;
}
// How many decimals a price is written with, from a symbol's price scale (100 means two decimals: 1 / 100 is the
// smallest step); -1 when it says nothing usable. A fractional price (in 32nds) is written with decimals too.
function ecuDecimals(pricescale) {
  var p = ecuNum(pricescale);
  if (!(p >= 1)) return -1;
  var d = Math.round(Math.log(p) / Math.LN10);
  return Math.abs(Math.pow(10, d) - p) < 1e-6 * p ? Math.max(0, Math.min(12, d)) : Math.max(0, Math.min(12, Math.ceil(Math.log(p) / Math.LN10)));
}
// A table as the HTTP format sends them: an object whose properties are columns. A column that is a list has one value
// a row; any other value is the same for every row. The rows, as objects.
function ecuTable(x) {
  var out = [], n = 0, k, i;
  if (!x || typeof x !== "object" || ecuIsArr(x)) return ecuIsArr(x) ? x : out;
  for (k in x) if (ecuHas(x, k) && ecuIsArr(x[k]) && x[k].length > n) n = x[k].length;
  for (i = 0; i < n; i++) {
    var row = {};
    for (k in x) if (ecuHas(x, k) && k !== "s" && k !== "errmsg") row[k] = ecuIsArr(x[k]) ? x[k][i] : x[k];
    out.push(row);
  }
  return out;
}
// A symbol's details in one form, from what either source gives (the HTTP format's /symbols answer and the client
// API's resolveSymbol answer use the same field names).
function ecuSymbolInfo(raw, asked) {
  raw = raw && typeof raw === "object" ? raw : {};
  var dec = ecuDecimals(raw.pricescale), res = ecuIsArr(raw.supported_resolutions) ? ecuResList(raw.supported_resolutions) : null;
  return {
    symbol: String(raw.ticker || raw.name || raw.symbol || asked || ""), name: String(raw.name || raw.symbol || raw.ticker || asked || ""), description: String(raw.description || ""),
    type: String(raw.type || ""), exchange: String(raw.exchange || raw["exchange-listed"] || raw.listed_exchange || ""), timezone: typeof raw.timezone === "string" && raw.timezone ? raw.timezone : "",
    session: typeof raw.session === "string" ? raw.session : "", decimals: dec, minMove: ecuOk(ecuNum(raw.minmov)) && dec >= 0 ? ecuNum(raw.minmov) / ecuNum(raw.pricescale) : NaN,
    resolutions: res, intraday: raw.has_intraday === undefined ? null : !!raw.has_intraday, volumeDecimals: ecuOk(ecuNum(raw.volume_precision)) ? ecuNum(raw.volume_precision) : -1, raw: raw
  };
}
// Search results in one form: { symbol (what to ask the feed for), name, description, exchange, type }.
function ecuSearchItems(list, limit) {
  var out = [];
  for (var k = 0; ecuIsArr(list) && k < list.length && out.length < (limit || 50); k++) {
    var it = list[k];
    if (typeof it === "string") { out.push({ symbol: it, name: it, description: "", exchange: "", type: "" }); continue; }
    if (!it || typeof it !== "object") continue;
    var sym = it.ticker || it.symbol || it.full_name || it.name;
    if (!sym) continue;
    out.push({ symbol: String(sym), name: String(it.symbol || it.name || sym), description: String(it.description || ""), exchange: String(it.exchange || ""), type: String(it.type || "") });
  }
  return out;
}

// ======================================================================================================================
// 1. Polling: new bars from a source that only answers when asked
// ======================================================================================================================
// Asks load(params) for the bars from the last one known onwards every everyMs and hands each to onBar, oldest first
// (the same time as the last replaces it in the chart, a newer one is added). After an error the wait doubles, up to
// a minute, and goes back to everyMs with the next answer. While the page is hidden nothing is asked. Returns a
// function that stops it.
function ecuPollLoop(load, onBar, params, everyMs, opt) {
  opt = opt || {};
  var stopped = false, timer = 0, wait = everyMs, last = ecuOk(opt.since) ? opt.since : NaN, busy = false;
  var setT = opt.setTimeout || setTimeout, clearT = opt.clearTimeout || clearTimeout, now = opt.now || ecuNow, R = ecuResMs(params && params.resolution);
  function hidden() { return opt.whileHidden !== true && typeof document !== "undefined" && document.hidden === true; }
  function again() { if (!stopped) timer = setT(tick, wait); }
  function tick() {
    timer = 0;
    if (stopped) return;
    if (busy || hidden()) { again(); return; }
    busy = true;
    var to = now(), from = ecuOk(last) ? last : to - 2 * R, p = {}, k;
    for (k in params) p[k] = params[k];
    p.from = from; p.to = to; p.fromSeconds = Math.floor(from / 1000); p.toSeconds = Math.floor(to / 1000);
    p.countBack = Math.max(2, Math.min(5000, Math.ceil((to - from) / R) + 2)); p.firstRequest = false; p.poll = true;
    var done = function (out) {
      busy = false;
      if (stopped) return;
      wait = everyMs;
      var bars = out && !ecuIsArr(out) && out.bars ? out.bars : out;
      for (var i = 0; ecuIsArr(bars) && i < bars.length; i++) {
        var b = bars[i], t = b ? ecuBarTime(b) : NaN;
        if (!ecuOk(t) || (ecuOk(last) && t < last)) continue;
        last = t;
        try { onBar(b); } catch (e) { /* the chart's own listener failed: go on polling */ }
      }
      again();
    };
    var fail = function (e) {
      busy = false;
      if (stopped) return;
      wait = Math.min(60000, Math.max(everyMs, wait * 2));
      if (opt.onError) try { opt.onError(e); } catch (x) { /* the page's listener failed */ }
      again();
    };
    var r;
    try { r = load(p); } catch (e) { fail(e); return; }
    if (r && typeof r.then === "function") r.then(done, fail); else done(r);
  }
  again();
  return function () { stopped = true; if (timer) clearT(timer); timer = 0; };
}
// The time of a bar in Unix ms, in any of the forms an adapter here hands on (a number under 1e11 is seconds).
function ecuBarTime(b) {
  var t = ecuIsArr(b) ? b[0] : ecuHas(b, "time") ? b.time : ecuHas(b, "t") ? b.t : NaN;
  if (t && typeof t.getTime === "function") return t.getTime();
  if (typeof t === "string" && !/^-?\d+(\.\d+)?$/.test(t)) { var p = Date.parse(t); return isFinite(p) ? p : NaN; }
  t = ecuNum(t);
  return ecuOk(t) ? (Math.abs(t) < 1e11 ? t * 1000 : t) : NaN;
}
// ecuPoll(getBars, { everyMs, resolutions, latest }): a datafeed from any function that loads bars. getBars(params)
// answers as a datafeed's does. New bars are asked for every everyMs (5 seconds; at least 250 ms) with the same
// function, or with latest(params) when the source has a cheaper way to give the newest bar or bars.
function ecuPoll(getBars, opt) {
  if (getBars && typeof getBars === "object" && typeof getBars.getBars === "function") { opt = getBars; getBars = opt.getBars; }
  if (typeof getBars !== "function") throw new Error("feeds.poll: a function that loads bars is needed");
  opt = opt || {};
  var every = ecuOk(+opt.everyMs) ? Math.max(250, +opt.everyMs) : 5000, lastOf = {};
  var feed = {
    getBars: function (p) {
      var r = getBars(p);
      if (r && typeof r.then === "function") return r.then(function (out) { ecuNote(lastOf, p, out); return out; });
      ecuNote(lastOf, p, r);
      return r;
    },
    subscribe: function (onBar, p) {
      return ecuPollLoop(typeof opt.latest === "function" ? opt.latest : getBars, onBar, p, every, { since: lastOf[p.symbol + "|" + p.resolution], onError: opt.onError, whileHidden: opt.whileHidden, setTimeout: opt.setTimeout, clearTimeout: opt.clearTimeout, now: opt.now });
    }
  };
  if (opt.resolutions) feed.resolutions = ecuResList(opt.resolutions);
  if (typeof opt.searchSymbols === "function") feed.searchSymbols = opt.searchSymbols;
  if (typeof opt.resolveSymbol === "function") feed.resolveSymbol = opt.resolveSymbol;
  return feed;
}
// Remembers the newest bar's time of a first load, so that polling starts from it.
function ecuNote(lastOf, p, out) {
  if (!p || p.firstRequest === false) return;
  var bars = out && !ecuIsArr(out) && out.bars ? out.bars : out, t = NaN;
  for (var i = 0; ecuIsArr(bars) && i < bars.length; i++) { var x = ecuBarTime(bars[i]); if (ecuOk(x) && !(x < t)) t = x; }
  if (ecuOk(t)) lastOf[p.symbol + "|" + p.resolution] = t;
}

// ======================================================================================================================
// 2. A server that speaks the public HTTP format
// ======================================================================================================================
// The format, as this adapter reads it (every answer is JSON; times are Unix seconds unless said):
//   GET /config            { supported_resolutions: ["1", "5", "60", "1D", ...], supports_search, supports_group_request,
//                            supports_marks, supports_timescale_marks, supports_time, exchanges, symbols_types }
//                          A server without it, or without a field, gets the defaults ECU_CONFIG below.
//   GET /symbols?symbol=   one symbol's details: name, ticker, description, type, exchange, timezone, session,
//                          minmov, pricescale (100 for two decimals), supported_resolutions, has_intraday,
//                          volume_precision
//   GET /symbol_info?group=   for servers that list their symbols in groups instead (supports_group_request): a table
//                          of every symbol of the group
//   GET /search?query=&type=&exchange=&limit=   a list of { symbol, full_name, description, exchange, ticker, type }
//   GET /history?symbol=&resolution=&from=&to=&countback=
//                          { s: "ok", t: [...], c: [...], o, h, l, v } (columns; c is needed, the others may be missing,
//                          and one that is a single value stands for every bar), { s: "no_data", nextTime } when the
//                          span holds no bar (nextTime: the time of the nearest earlier bar, if there is one), or
//                          { s: "error", errmsg }. to is exclusive; countback, when sent, wins over from.
//   GET /marks?symbol=&from=&to=&resolution=            a table { id, time, color, text, label, labelFontColor, minSize }
//   GET /timescale_marks?symbol=&from=&to=&resolution=  a list of { id, time, color, label, tooltip }
//   GET /time              the server's clock, a bare number
//   GET /quotes?symbols=A,B   { s: "ok", d: [{ s: "ok", n: "A", v: { lp, ch, chp, bid, ask, open_price, high_price,
//                          low_price, prev_close_price, volume, short_name, exchange, description } }] }
// options: { pollMs (how often new bars are asked for: 10 seconds; 0 never), fetch (the page's own fetch, for a token
// or a proxy), headers, credentials ("include" to send cookies), timeoutMs (15 seconds), searchLimit (30), marks
// (false leaves the marks out), whileHidden (true polls in a hidden tab too) }.
var ECU_CONFIG = { supported_resolutions: ECU_RES_DEFAULT, supports_search: false, supports_group_request: true, supports_marks: false, supports_timescale_marks: false, supports_time: false };

function ecuUdf(baseUrl, opt) {
  opt = opt || {};
  var base = String(baseUrl == null ? "" : baseUrl).replace(/\/+$/, "");
  if (!/^(https?:\/\/|\/|\.{1,2}\/)/i.test(base + "/")) throw new Error("feeds.udf: the server's address must start with https://, http:// or /");
  var P = ecuP(), pollMs = opt.pollMs === 0 || opt.pollMs === false ? 0 : ecuOk(+opt.pollMs) ? Math.max(1000, +opt.pollMs) : 10000;
  var timeoutMs = ecuOk(+opt.timeoutMs) ? Math.max(1000, +opt.timeoutMs) : 15000, searchLimit = ecuOk(+opt.searchLimit) ? Math.max(1, Math.min(200, Math.round(+opt.searchLimit))) : 30;
  var config = null, configP = null, symbols = {}, groups = null, lastOf = {}, clock = { off: 0, known: false };

  // One GET: the answer as JSON (a bare number or text when it is not JSON, for /time).
  function get(path, query) {
    var f = opt.fetch || (typeof fetch === "function" ? fetch : null), qs = [], k;
    if (!f) return P.reject(ecuErr("feeds.udf: no fetch in this browser; pass options.fetch"));
    for (k in query) if (ecuHas(query, k) && query[k] !== "") qs.push(encodeURIComponent(k) + "=" + encodeURIComponent(String(query[k])));
    var url = base + path + (qs.length ? "?" + qs.join("&") : ""), init = { method: "GET", headers: { Accept: "application/json" } }, timer = 0;
    if (opt.headers) for (k in opt.headers) if (ecuHas(opt.headers, k)) init.headers[k] = String(opt.headers[k]);
    if (opt.credentials) init.credentials = opt.credentials;
    if (typeof AbortController !== "undefined") { var ac = new AbortController(); init.signal = ac.signal; timer = setTimeout(function () { ac.abort(); }, timeoutMs); }
    return P.resolve(f(url, init)).then(function (res) {
      if (!res || res.ok === false) throw ecuErr("feeds.udf: " + path + " answered " + (res ? res.status : "nothing"), { status: res ? res.status : 0, url: url });
      return res.text();
    }).then(function (text) {
      if (timer) clearTimeout(timer);
      try { return JSON.parse(text); } catch (e) { return text; }
    }, function (e) { if (timer) clearTimeout(timer); throw e; });
  }
  function ready() {
    if (configP) return configP;
    configP = get("/config", {}).then(function (c) { return c && typeof c === "object" ? c : {}; }, function () { return {}; }).then(function (c) {
      config = {};
      for (var k in ECU_CONFIG) config[k] = ecuHas(c, k) ? c[k] : ECU_CONFIG[k];
      for (k in c) if (ecuHas(c, k) && !(k in config)) config[k] = c[k];
      feed.resolutions = ecuResList(config.supported_resolutions);
      if (!feed.resolutions.length) feed.resolutions = ECU_RES_DEFAULT.slice();
      feed.config = config;
      // A server that searches for itself, or one whose symbols come in groups to search through here.
      if (!config.supports_search && !config.supports_group_request) delete feed.searchSymbols;
      // The server's clock, so that "now" in a request is its now, whatever this device's clock says.
      if (config.supports_time) return get("/time", {}).then(function (t) { var s = ecuNum(t); if (ecuOk(s) && s > 0) { clock.off = s * 1000 - ecuNow(); clock.known = true; } }, function () {}).then(function () { return info(); });
      return info();
    });
    return configP;
  }
  function info() { return { resolutions: feed.resolutions.slice(), search: !!feed.searchSymbols, marks: !!(config.supports_marks || config.supports_timescale_marks), config: config }; }
  // Every symbol of a server that lists them in groups (asked once): one group for each exchange it names, or one
  // request with no group when it names none.
  function loadGroups() {
    if (groups) return groups;
    var names = [], ex = ecuIsArr(config.exchanges) ? config.exchanges : [], k;
    for (k = 0; k < ex.length; k++) { var v = ex[k] && typeof ex[k] === "object" ? ex[k].value : ex[k]; if (typeof v === "string" && v && names.indexOf(v) < 0) names.push(v); }
    if (!names.length) names.push("");
    groups = P.all(names.slice(0, 20).map(function (g) { return get("/symbol_info", { group: g }).then(ecuTable, function () { return []; }); })).then(function (lists) {
      var all = [];
      for (var i = 0; i < lists.length; i++) for (var j = 0; j < lists[i].length; j++) {
        var r = lists[i][j], row = {};
        // The table's own names for a symbol's fields, as /symbols names them.
        for (var key in r) row[key.replace(/-/g, "_")] = r[key];
        row.name = row.symbol; row.exchange = row.exchange_listed || row.exchange_traded || ""; row.minmov = row.minmovement; row.session = row.session_regular;
        if (row.symbol) all.push(row);
      }
      return all;
    });
    return groups;
  }
  function resolveSymbol(symbol) {
    symbol = String(symbol == null ? "" : symbol);
    if (symbols[symbol]) return symbols[symbol];
    var p = ready().then(function () {
      return get("/symbols", { symbol: symbol }).then(function (raw) {
        if (!raw || typeof raw !== "object" || raw.s === "error") throw ecuErr("feeds.udf: unknown symbol " + symbol);
        return ecuSymbolInfo(raw, symbol);
      }, function (e) {
        if (!config.supports_group_request) throw e;
        return loadGroups().then(function (all) {
          for (var k = 0; k < all.length; k++) if (all[k].symbol === symbol || all[k].ticker === symbol || all[k].exchange + ":" + all[k].symbol === symbol) return ecuSymbolInfo(all[k], symbol);
          throw e;
        });
      });
    });
    symbols[symbol] = p;
    // A symbol that could not be read is asked for again next time.
    p.then(null, function () { if (symbols[symbol] === p) delete symbols[symbol]; });
    return p;
  }
  // The symbol and interval as the server writes them.
  function forServer(p) {
    return ready().then(function () {
      return resolveSymbol(p.symbol).then(function (s) { return s; }, function () { return null; }).then(function (s) {
        return { symbol: s ? s.symbol : p.symbol, resolution: ecuResFor(p.resolution, (s && s.raw && ecuIsArr(s.raw.supported_resolutions) && s.raw.supported_resolutions) || config.supported_resolutions) };
      });
    });
  }
  // /history's answer as the library's columns (times in ms). A column that is one value stands for every bar.
  function columns(h) {
    var t = ecuIsArr(h.t) ? h.t : [], n = t.length, out = { t: new Array(n), c: new Array(n) }, keys = ["o", "h", "l", "v"], k, i;
    function col(x, i2) { return ecuIsArr(x) ? x[i2] : x; }
    for (i = 0; i < n; i++) { out.t[i] = ecuNum(t[i]) * 1000; out.c[i] = ecuNum(col(h.c, i)); }
    for (k = 0; k < keys.length; k++) if (ecuHas(h, keys[k])) { var a = out[keys[k]] = new Array(n); for (i = 0; i < n; i++) a[i] = ecuNum(col(h[keys[k]], i)); }
    return out;
  }
  // One /history request; with no_data and a nextTime, the span that ends at that earlier bar is asked for (at most
  // three times), so the reader's scroll back crosses a gap in the data without a second pull.
  function history(sym, res, fromS, toS, countBack, hops) {
    var q = { symbol: sym, resolution: res, from: fromS, to: toS };
    if (countBack > 0) q.countback = countBack;
    return get("/history", q).then(function (h) {
      if (!h || typeof h !== "object") throw ecuErr("feeds.udf: /history did not answer with JSON");
      if (h.s === "error") throw ecuErr("feeds.udf: " + String(h.errmsg || "the server reported an error").slice(0, 200));
      if (h.s === "no_data" || !ecuIsArr(h.t) || !h.t.length) {
        var next = ecuNum(h.nextTime);
        if (ecuOk(next) && next > 0 && next < toS && hops < 3) return history(sym, res, next - Math.max(60, toS - fromS), next + 1, countBack, hops + 1);
        return { bars: [], noData: true };
      }
      return { bars: columns(h), noData: false };
    });
  }
  function getBars(p) {
    return forServer(p).then(function (s) {
      var toMs = ecuOk(p.to) ? p.to : ecuNow() + clock.off, R = ecuResMs(p.resolution), fromMs = ecuOk(p.from) ? p.from : toMs - (p.countBack || 300) * R;
      // to is exclusive in the format; the library's is the last moment wanted.
      return history(s.symbol, s.resolution, Math.floor(fromMs / 1000), Math.floor(toMs / 1000) + 1, p.poll ? 0 : p.countBack || 0, 0).then(function (out) {
        if (!p.poll && p.firstRequest !== false) ecuNote(lastOf, p, out.bars && out.bars.t ? ecuRowsOf(out.bars) : []);
        return out;
      });
    });
  }
  function subscribe(onBar, p) {
    if (!pollMs) return function () {};
    var load = function (q) { return getBars(q).then(function (out) { return ecuRowsOf(out.bars); }); };
    return ecuPollLoop(load, onBar, p, pollMs, { since: lastOf[p.symbol + "|" + p.resolution], onError: opt.onError, whileHidden: opt.whileHidden, setTimeout: opt.setTimeout, clearTimeout: opt.clearTimeout, now: function () { return ecuNow() + clock.off; } });
  }
  function searchSymbols(query, more) {
    more = more || {};
    return ready().then(function () {
      if (config.supports_search) return get("/search", { query: String(query == null ? "" : query), type: more.type || "", exchange: more.exchange || "", limit: more.limit || searchLimit }).then(function (list) { return ecuSearchItems(list, more.limit || searchLimit); });
      if (!config.supports_group_request) return [];
      return loadGroups().then(function (all) {
        var q = String(query == null ? "" : query).toLowerCase(), hits = [];
        for (var k = 0; k < all.length && hits.length < (more.limit || searchLimit); k++) {
          var r = all[k];
          if (!q || String(r.symbol).toLowerCase().indexOf(q) >= 0 || String(r.description || "").toLowerCase().indexOf(q) >= 0) hits.push(r);
        }
        return ecuSearchItems(hits, more.limit || searchLimit);
      });
    });
  }
  function getMarks(p) {
    return forServer(p).then(function (s) {
      var q = { symbol: s.symbol, from: Math.floor(p.from / 1000), to: Math.floor(p.to / 1000) + 1, resolution: s.resolution }, jobs = [];
      if (opt.marks === false) return [];
      if (config.supports_marks) jobs.push(get("/marks", q).then(function (x) { return ecuMarks(ecuTable(x), "bar"); }, function () { return []; }));
      if (config.supports_timescale_marks) jobs.push(get("/timescale_marks", q).then(function (x) { return ecuMarks(ecuTable(x), "time"); }, function () { return []; }));
      return P.all(jobs).then(function (lists) { var out = []; for (var k = 0; k < lists.length; k++) out = out.concat(lists[k]); out.sort(function (a, b) { return a.time - b.time; }); return out; });
    });
  }
  function getQuotes(list) {
    var names = ecuIsArr(list) ? list : [list];
    return get("/quotes", { symbols: names.join(",") }).then(function (x) {
      if (!x || typeof x !== "object" || x.s === "error") throw ecuErr("feeds.udf: " + String((x && x.errmsg) || "/quotes failed").slice(0, 200));
      var out = [], d = ecuIsArr(x.d) ? x.d : [];
      for (var k = 0; k < d.length; k++) {
        var it = d[k] || {}, v = it.v || {};
        out.push({ symbol: String(it.n || ""), ok: it.s === "ok", last: ecuNum(v.lp), change: ecuNum(v.ch), changePercent: ecuNum(v.chp), bid: ecuNum(v.bid), ask: ecuNum(v.ask), open: ecuNum(v.open_price), high: ecuNum(v.high_price),
          low: ecuNum(v.low_price), prevClose: ecuNum(v.prev_close_price), volume: ecuNum(v.volume), name: String(v.short_name || ""), description: String(v.description || ""), exchange: String(v.exchange || "") });
      }
      return out;
    });
  }
  var feed = {
    resolutions: null, config: null, kind: "udf",
    ready: ready, resolveSymbol: resolveSymbol, getBars: getBars, subscribe: subscribe, searchSymbols: searchSymbols, getMarks: getMarks, getQuotes: getQuotes,
    // The server's clock in Unix ms (this device's when the server has none).
    getServerTime: function () { return ready().then(function () { return ecuNow() + clock.off; }); }
  };
  return feed;
}
// Columns { t, o, h, l, c, v } as rows (for the polling, which hands bars on one at a time).
function ecuRowsOf(cols) {
  var out = [];
  if (!cols || !cols.t) return ecuIsArr(cols) ? cols : out;
  for (var i = 0; i < cols.t.length; i++) {
    var r = { time: cols.t[i], close: cols.c[i] };
    if (cols.o) r.open = cols.o[i];
    if (cols.h) r.high = cols.h[i];
    if (cols.l) r.low = cols.l[i];
    if (cols.v) r.volume = cols.v[i];
    out.push(r);
  }
  return out;
}
// Marks in one form: { id, time (Unix ms), text, label (a letter or two on the mark), color, kind ("bar": on the bar
// of its time; "time": at the foot of the chart, on the time axis) }.
function ecuMarks(rows, kind) {
  var out = [];
  for (var k = 0; ecuIsArr(rows) && k < rows.length && out.length < 2000; k++) {
    var r = rows[k] || {}, t = ecuNum(r.time);
    if (!ecuOk(t)) continue;
    var text = r.text != null ? r.text : r.tooltip, col = r.color && typeof r.color === "object" ? r.color.background || r.color.border : r.color;
    if (ecuIsArr(text)) text = text.join(" ");
    out.push({ id: r.id == null ? kind + k : r.id, time: Math.abs(t) < 1e11 ? t * 1000 : t, text: String(text == null ? "" : text).slice(0, 300), label: String(r.label == null ? "" : r.label).slice(0, 2), color: ecuMarkColor(col), kind: kind });
  }
  return out;
}
// A mark's colour: the format's names (red, green, blue, yellow) or a CSS colour; nothing else.
function ecuMarkColor(c) {
  var named = { red: "#d1293d", green: "#08875d", blue: "#1768d1", yellow: "#b45309" };
  if (typeof c !== "string") return "";
  if (named[c]) return named[c];
  return /^#[0-9a-fA-F]{3,8}$/.test(c) || /^(rgb|hsl)a?\([\d\s.,%/]+\)$/.test(c) ? c : "";
}

// ======================================================================================================================
// 3. The callback-style client API
// ======================================================================================================================
// ecuFromJsApi(datafeed): the object is used as it is. What it is expected to have (each called as written there):
//   onReady(callback)                                         callback(configuration: { supported_resolutions, ... })
//   resolveSymbol(symbolName, onResolve, onError, extension)  onResolve(symbolInfo)
//   getBars(symbolInfo, resolution, periodParams, onResult, onError)
//        periodParams: { from, to (Unix seconds; to is exclusive), countBack, firstDataRequest }
//        onResult(bars: [{ time (Unix ms), open, high, low, close, volume }], { noData, nextTime })
//   subscribeBars(symbolInfo, resolution, onTick, listenerGuid, onResetCacheNeededCallback)   onTick(bar)
//   unsubscribeBars(listenerGuid)
//   searchSymbols(userInput, exchange, symbolType, onResult)  onResult([{ symbol, description, exchange, ticker, type }])
// and, when present: getMarks and getTimescaleMarks(symbolInfo, from, to, onData, resolution), getServerTime(callback).
// A method that answers twice is heard once; one that never answers leaves its promise waiting (the chart shows that
// it is loading), except onReady and resolveSymbol, which are given up after options.timeoutMs (20 seconds).
var ecuGuid = 0;
function ecuFromJsApi(df, opt) {
  if (!df || typeof df.getBars !== "function" || typeof df.resolveSymbol !== "function") throw new Error("feeds.fromJsApi: an object with resolveSymbol and getBars is needed");
  opt = opt || {};
  var P = ecuP(), config = null, configP = null, symbols = {}, timeoutMs = ecuOk(+opt.timeoutMs) ? +opt.timeoutMs : 20000;
  // A promise settled by the first of the callbacks cb(ok, bad) hands out; given up after ms when ms is given.
  function once(run, ms, what) {
    return new P(function (resolve, reject) {
      var done = false, timer = ms ? setTimeout(function () { if (!done) { done = true; reject(ecuErr("feeds.fromJsApi: " + what + " did not answer")); } }, ms) : 0;
      function ok(v) { if (done) return; done = true; if (timer) clearTimeout(timer); resolve(v); }
      function bad(e) { if (done) return; done = true; if (timer) clearTimeout(timer); reject(e instanceof Error ? e : ecuErr("feeds.fromJsApi: " + what + " failed: " + String(e == null ? "" : e).slice(0, 200))); }
      try { run(ok, bad); } catch (e) { bad(e); }
    });
  }
  function ready() {
    if (configP) return configP;
    configP = (typeof df.onReady === "function" ? once(function (ok) { df.onReady(ok); }, timeoutMs, "onReady") : P.resolve({})).then(function (c) { return c; }, function () { return {}; }).then(function (c) {
      config = c && typeof c === "object" ? c : {};
      feed.resolutions = ecuResList(config.supported_resolutions);
      if (!feed.resolutions.length) feed.resolutions = ECU_RES_DEFAULT.slice();
      feed.config = config;
      if (typeof df.searchSymbols !== "function" || config.supports_search === false) delete feed.searchSymbols;
      return { resolutions: feed.resolutions.slice(), search: !!feed.searchSymbols, marks: !!(config.supports_marks || config.supports_timescale_marks), config: config };
    });
    return configP;
  }
  function resolveSymbol(symbol) {
    symbol = String(symbol == null ? "" : symbol);
    if (symbols[symbol]) return symbols[symbol];
    var p = ready().then(function () { return once(function (ok, bad) { df.resolveSymbol(symbol, ok, bad, {}); }, timeoutMs, "resolveSymbol"); }).then(function (raw) {
      if (!raw || typeof raw !== "object") throw ecuErr("feeds.fromJsApi: unknown symbol " + symbol);
      return ecuSymbolInfo(raw, symbol);
    });
    symbols[symbol] = p;
    p.then(null, function () { if (symbols[symbol] === p) delete symbols[symbol]; });
    return p;
  }
  function resOf(p, s) { return ecuResFor(p.resolution, (s.raw && ecuIsArr(s.raw.supported_resolutions) && s.raw.supported_resolutions) || (config && config.supported_resolutions)); }
  function bars(s, res, fromS, toS, countBack, first, hops) {
    return once(function (ok, bad) {
      df.getBars(s.raw, res, { from: fromS, to: toS, countBack: countBack, firstDataRequest: first }, function (list, meta) { ok({ list: list, meta: meta || {} }); }, bad);
    }, 0, "getBars").then(function (r) {
      var list = ecuIsArr(r.list) ? r.list : [];
      if (!list.length) {
        // nextTime: the time of the nearest earlier bar (in ms, as bars' times are; a small number is seconds).
        var next = ecuNum(r.meta.nextTime);
        if (ecuOk(next) && next > 0) next = Math.abs(next) < 1e11 ? next : next / 1000;
        if (ecuOk(next) && next > 0 && next < toS && hops < 3) return bars(s, res, Math.floor(next - Math.max(60, toS - fromS)), Math.floor(next) + 1, countBack, false, hops + 1);
        return { bars: [], noData: true };
      }
      return { bars: list, noData: r.meta.noData === true };
    });
  }
  function getBars(p) {
    return resolveSymbol(p.symbol).then(function (s) {
      var toMs = ecuOk(p.to) ? p.to : ecuNow(), R = ecuResMs(p.resolution), fromMs = ecuOk(p.from) ? p.from : toMs - (p.countBack || 300) * R;
      return bars(s, resOf(p, s), Math.floor(fromMs / 1000), Math.floor(toMs / 1000) + 1, p.countBack || 0, p.firstRequest !== false, 0);
    });
  }
  function subscribe(onBar, p, control) {
    if (typeof df.subscribeBars !== "function") return function () {};
    var guid = String(p.symbol) + "_#_" + String(p.resolution) + "_#_" + (++ecuGuid), off = false, on = false;
    resolveSymbol(p.symbol).then(function (s) {
      if (off) return;
      on = true;
      try {
        df.subscribeBars(s.raw, resOf(p, s), function (bar) { if (!off && bar) onBar(bar); }, guid, function () { if (!off && control && typeof control.reload === "function") control.reload(); });
      } catch (e) { if (control && typeof control.error === "function") control.error(e); }
    }, function () {});
    return function () {
      if (off) return;
      off = true;
      if (on && typeof df.unsubscribeBars === "function") try { df.unsubscribeBars(guid); } catch (e) { /* the page's own code */ }
    };
  }
  function searchSymbols(query, more) {
    more = more || {};
    return ready().then(function () {
      if (!feed.searchSymbols) return [];
      return once(function (ok) { df.searchSymbols(String(query == null ? "" : query), more.exchange || "", more.type || "", ok); }, timeoutMs, "searchSymbols").then(function (list) { return ecuSearchItems(list, more.limit || 50); });
    });
  }
  function getMarks(p) {
    return resolveSymbol(p.symbol).then(function (s) {
      var jobs = [], from = Math.floor(p.from / 1000), to = Math.floor(p.to / 1000) + 1, res = resOf(p, s);
      if (config.supports_marks && typeof df.getMarks === "function") jobs.push(once(function (ok) { df.getMarks(s.raw, from, to, ok, res); }, timeoutMs, "getMarks").then(function (x) { return ecuMarks(x, "bar"); }, function () { return []; }));
      if (config.supports_timescale_marks && typeof df.getTimescaleMarks === "function") jobs.push(once(function (ok) { df.getTimescaleMarks(s.raw, from, to, ok, res); }, timeoutMs, "getTimescaleMarks").then(function (x) { return ecuMarks(x, "time"); }, function () { return []; }));
      return P.all(jobs).then(function (lists) { var out = []; for (var k = 0; k < lists.length; k++) out = out.concat(lists[k]); out.sort(function (a, b) { return a.time - b.time; }); return out; });
    });
  }
  var feed = { resolutions: null, config: null, kind: "jsapi", ready: ready, resolveSymbol: resolveSymbol, getBars: getBars, subscribe: subscribe, searchSymbols: searchSymbols, getMarks: getMarks };
  if (typeof df.getServerTime === "function") feed.getServerTime = function () { return once(function (ok) { df.getServerTime(ok); }, timeoutMs, "getServerTime").then(function (s) { s = ecuNum(s); return Math.abs(s) < 1e11 ? s * 1000 : s; }); };
  return feed;
}

// ======================================================================================================================
// 4. A WebSocket stream
// ======================================================================================================================
// ecuSocket(options): a datafeed whose live prices come from one WebSocket, shared by every chart that uses the feed.
//   url          the stream's address (wss://...), or a function that answers it (for a fresh token each time)
//   protocols    the WebSocket's subprotocols, if any
//   subscribe(params)    what to send to hear a symbol and interval: an object (sent as JSON), a text, or a list of
//                        either; nothing when the address itself says what to stream
//   unsubscribe(params)  the same for no longer hearing it
//   parse(data, params)  the message as the chart takes it: a bar ({ time, open, high, low, close, volume }), a trade
//                        ({ price, time, volume }), a list of either, or nothing for a message that is not for these
//                        params. data is the message parsed as JSON when it is JSON, else as it came.
//   getBars(params)      the history (any function a datafeed's getBars may be). It also fills the gap after a
//                        reconnect: the bars from the last one heard to now are loaded and handed on before the stream
//                        carries on.
//   heartbeat    { message, everyMs (15 seconds), timeoutMs (twice everyMs plus 5 seconds) }: message is sent every
//                everyMs; a connection that has said nothing for timeoutMs is closed and made again. false: none.
//   backoff      { minMs (500), maxMs (30 seconds), factor (2), jitter (0.3) }: the wait before connecting again is
//                minMs * factor ^ (failures so far), at most maxMs, moved up or down by up to jitter of itself at
//                random. A connection that stayed open for 5 seconds counts as a fresh start.
//   onStatus(state, info)   "connecting", "open", "closed", "waiting" ({ ms, attempt }), "refilled" ({ symbol, bars })
//   WebSocket    the constructor to use (the browser's own when not given)
// The feed also has status() ("idle", "connecting", "open", "waiting") and close(), which drops every subscription.
function ecuSocket(opt) {
  opt = opt || {};
  if (!opt.url) throw new Error("feeds.socket: url is needed");
  if (typeof opt.parse !== "function") throw new Error("feeds.socket: parse(data, params) is needed");
  var hb = opt.heartbeat === false ? null : opt.heartbeat || {}, bo = opt.backoff || {};
  var hbEvery = hb ? (ecuOk(+hb.everyMs) ? Math.max(200, +hb.everyMs) : 15000) : 0, hbTimeout = hb ? (ecuOk(+hb.timeoutMs) ? Math.max(hbEvery, +hb.timeoutMs) : hbEvery * 2 + 5000) : 0;
  var minMs = ecuOk(+bo.minMs) ? Math.max(10, +bo.minMs) : 500, maxMs = ecuOk(+bo.maxMs) ? Math.max(minMs, +bo.maxMs) : 30000, factor = ecuOk(+bo.factor) && +bo.factor >= 1 ? +bo.factor : 2, jitter = ecuOk(+bo.jitter) ? Math.max(0, Math.min(1, +bo.jitter)) : 0.3;
  var rnd = opt.random || Math.random, setT = opt.setTimeout || setTimeout, clearT = opt.clearTimeout || clearTimeout;
  var subs = [], ws = null, state = "idle", fails = 0, timer = 0, beat = 0, lastHeard = 0, openedAt = 0, everOpen = false, closedByUs = false;

  function say(s, info) { state = s === "closed" ? state : s === "refilled" ? state : s; if (typeof opt.onStatus === "function") try { opt.onStatus(s, info || {}); } catch (e) { /* the page's listener */ } }
  function send(x) {
    if (!ws || ws.readyState !== 1 || x === undefined || x === null || x === false) return;
    var list = ecuIsArr(x) ? x : [x];
    for (var k = 0; k < list.length; k++) { try { ws.send(typeof list[k] === "string" ? list[k] : JSON.stringify(list[k])); } catch (e) { /* closing */ } }
  }
  // The wait before try number n (0 for the first after a drop): minMs * factor ^ n, capped, with jitter.
  function waitFor(n) {
    var base = Math.min(maxMs, minMs * Math.pow(factor, n));
    return Math.max(0, Math.round(base * (1 + jitter * (rnd() * 2 - 1))));
  }
  function connect() {
    if (ws || !subs.length) return;
    var WS = opt.WebSocket || (typeof WebSocket !== "undefined" ? WebSocket : null), url, sock;
    if (!WS) { say("closed", { error: ecuErr("feeds.socket: no WebSocket in this browser") }); return; }
    say("connecting", { attempt: fails });
    try { url = typeof opt.url === "function" ? opt.url() : opt.url; sock = opt.protocols ? new WS(url, opt.protocols) : new WS(url); }
    catch (e) { fails++; retry(); return; }
    ws = sock;
    closedByUs = false;
    sock.onopen = function () {
      if (ws !== sock) return;
      var again = everOpen, k;
      everOpen = true; openedAt = ecuNow(); lastHeard = openedAt;
      say("open", { again: again });
      for (k = 0; k < subs.length; k++) { send(typeof opt.subscribe === "function" ? opt.subscribe(subs[k].p) : null); if (again) refill(subs[k]); }
      if (hbEvery) beat = setT(pulse, hbEvery);
    };
    sock.onmessage = function (ev) {
      if (ws !== sock) return;
      lastHeard = ecuNow();
      var data = ev ? ev.data : null;
      if (typeof data === "string") { try { data = JSON.parse(data); } catch (e) { /* not JSON: as it came */ } }
      for (var k = 0; k < subs.length; k++) hear(subs[k], data);
    };
    sock.onerror = function () { /* onclose follows */ };
    sock.onclose = function (ev) {
      if (ws !== sock) return;
      ws = null;
      if (beat) { clearT(beat); beat = 0; }
      // A connection that lasted counts as a fresh start; one that dropped at once makes the wait longer.
      if (openedAt && ecuNow() - openedAt >= 5000) fails = 0; else fails++;
      openedAt = 0;
      say("closed", { code: ev ? ev.code : 0, byUs: closedByUs });
      if (!closedByUs && subs.length) retry();
      else state = "idle";
    };
  }
  function retry() {
    if (timer || !subs.length) return;
    var ms = waitFor(Math.max(0, fails - 1));
    say("waiting", { ms: ms, attempt: fails });
    timer = setT(function () { timer = 0; connect(); }, ms);
  }
  function pulse() {
    beat = 0;
    if (!ws) return;
    if (ecuNow() - lastHeard > hbTimeout) { drop(); return; }
    if (hb && hb.message !== undefined) send(typeof hb.message === "function" ? hb.message() : hb.message);
    beat = setT(pulse, hbEvery);
  }
  // Closes a connection that went quiet: the close handler connects again.
  function drop() {
    var s = ws;
    if (!s) return;
    try { s.close(4000, "no heartbeat"); } catch (e) { /* gone */ }
    // A socket that is already dead may never say that it closed.
    setT(function () { if (ws === s && s.onclose) s.onclose({ code: 4000 }); }, 1000);
  }
  // One message for one subscription: what parse() makes of it goes to the chart, or waits while a gap is being filled.
  function hear(S, data) {
    var out;
    try { out = opt.parse(data, S.p); } catch (e) { return; }
    if (out === undefined || out === null || out === false) return;
    var list = ecuIsArr(out) && !(out.length && typeof out[0] === "number") ? out : [out];
    for (var k = 0; k < list.length; k++) {
      if (S.filling) { if (S.held.length < 5000) S.held.push(list[k]); continue; }
      give(S, list[k]);
    }
  }
  function give(S, b) {
    var t = typeof b === "number" ? NaN : ecuBarTime(b);
    if (ecuOk(t)) { if (ecuOk(S.last) && t < S.last && !ecuHas(b, "price")) return; if (!(t < S.last)) S.last = t; }
    else if (typeof b !== "number" && !ecuHas(b, "price")) return;
    try { S.onBar(b); } catch (e) { /* the chart's listener */ }
  }
  // After a reconnect: the bars from the last one heard to now, then what arrived meanwhile.
  function refill(S) {
    if (typeof opt.getBars !== "function" || !ecuOk(S.last) || S.filling) return;
    S.filling = true; S.held = [];
    var to = ecuNow(), R = ecuResMs(S.p.resolution), p = {}, k;
    for (k in S.p) p[k] = S.p[k];
    p.from = S.last; p.to = to; p.fromSeconds = Math.floor(S.last / 1000); p.toSeconds = Math.floor(to / 1000); p.countBack = Math.max(2, Math.min(5000, Math.ceil((to - S.last) / R) + 2)); p.firstRequest = false; p.refill = true;
    var done = function (out) {
      if (S.off) return;
      var bars = out && !ecuIsArr(out) && out.bars ? out.bars : out, rows = bars && bars.t && !ecuIsArr(bars) ? ecuRowsOf(bars) : ecuIsArr(bars) ? bars.slice() : [], n = 0;
      rows.sort(function (a, b) { return ecuBarTime(a) - ecuBarTime(b); });
      for (var i = 0; i < rows.length; i++) { var t = ecuBarTime(rows[i]); if (ecuOk(t) && t >= S.last) { give(S, rows[i]); n++; } }
      var held = S.held;
      S.filling = false; S.held = [];
      for (i = 0; i < held.length; i++) give(S, held[i]);
      say("refilled", { symbol: S.p.symbol, resolution: S.p.resolution, bars: n });
    };
    var fail = function () { if (S.off) return; var held = S.held; S.filling = false; S.held = []; for (var i = 0; i < held.length; i++) give(S, held[i]); };
    var r;
    try { r = opt.getBars(p); } catch (e) { fail(); return; }
    if (r && typeof r.then === "function") r.then(done, fail); else done(r);
  }
  var lastOf = {};
  var feed = {
    kind: "socket",
    getBars: function (p) {
      if (typeof opt.getBars !== "function") return ecuP().resolve({ bars: [], noData: true });
      var r = opt.getBars(p);
      if (r && typeof r.then === "function") return r.then(function (out) { ecuNote(lastOf, p, out && out.bars && out.bars.t ? ecuRowsOf(out.bars) : out); return out; });
      ecuNote(lastOf, p, r);
      return r;
    },
    subscribe: function (onBar, p) {
      var S = { onBar: onBar, p: p, last: lastOf[p.symbol + "|" + p.resolution], filling: false, held: [], off: false };
      subs.push(S);
      if (ws && ws.readyState === 1) send(typeof opt.subscribe === "function" ? opt.subscribe(p) : null);
      else connect();
      return function () {
        if (S.off) return;
        S.off = true;
        var i = subs.indexOf(S);
        if (i >= 0) subs.splice(i, 1);
        if (ws && ws.readyState === 1 && typeof opt.unsubscribe === "function") send(opt.unsubscribe(p));
        if (!subs.length) shut();
      };
    },
    status: function () { return state; },
    close: function () { for (var k = 0; k < subs.length; k++) subs[k].off = true; subs = []; shut(); }
  };
  // No chart listens any more: the connection is closed and nothing waits to connect.
  function shut() {
    if (timer) { clearT(timer); timer = 0; }
    if (beat) { clearT(beat); beat = 0; }
    fails = 0; everOpen = false;
    if (ws) { closedByUs = true; var s = ws; try { s.close(1000); } catch (e) { /* gone */ } }
    else state = "idle";
  }
  if (opt.resolutions) feed.resolutions = ecuResList(opt.resolutions);
  if (typeof opt.searchSymbols === "function") feed.searchSymbols = opt.searchSymbols;
  if (typeof opt.resolveSymbol === "function") feed.resolveSymbol = opt.resolveSymbol;
  return feed;
}

// What the library hands out as ExchangesChart.feeds.
var ecuFeeds = { udf: ecuUdf, fromJsApi: ecuFromJsApi, socket: ecuSocket, poll: ecuPoll };

export { ecuFeeds, ecuUdf, ecuFromJsApi, ecuSocket, ecuPoll, ecuPollLoop, ecuTable, ecuDecimals, ecuResMs, ecuResFor, ecuResList, ecuSymbolInfo, ecuSearchItems, ecuMarks, ecuBarTime, ecuRowsOf, ECU_RES_DEFAULT, ECU_CONFIG };
