// A share's events on its price chart (round 6, 22 December 2026): small marks over the time axis for earnings (a circle
// with E), dividends (a diamond with D) and share splits (a square with S), the coming ones too, with a card that says what
// happened. An add-on of src/chart-engine.js (its section 18 says what one is) in a file of its own, /chartevents.js
// (window.EXEV), which the site fetches when a share's chart comes into view (chartEvents() in public/app.js) and which the
// developers' library offers as exchanges-chart.events. Plain ES5 like the engine, no innerHTML, nothing at load.
//
// handle.use(EXEV.evtAddon), then
//   handle.setEvents(x)    what to mark: null, the data itself, or { load(done) } (or the function alone), asked the first
//                          time the marks are shown; done(data) may be called again when there is more
//   handle.showEvents(on)  the marks on or off, for every chart on the page, kept in options.storage under "exc.events"
//   handle.getEvents()     { on, next: { date, time, days } of the coming earnings or null, list }
// or options.events, which is the same x as setEvents()'s.
// The data: { earnings, dividends, splits, currency, money, basis }, every part optional:
//   earnings   [{ date, time: "before" | "after" | "", expected, reported }] or rows [YYYYMMDD, "b" | "a" | "", expected, reported]
//              date: the day the results came out (not the end of the quarter); reported null: not out yet
//   dividends  [{ date, amount }] or [YYYYMMDD, amount]: the ex-dividend date and the amount a share, in the chart's shares
//   splits     [{ date, to, from }] or [YYYYMMDD, to, from]: to new shares for every from old ones (4 for 1: to 4, from 1)
//   a date     "2026-10-29", 20261029 or ms (its day in UTC); currency: of the dividends; money(v): how to write one
//   basis      "unknown": it is not known whether old earnings a share are counted in today's shares; the card then says
//              so for earnings before a later split. The difference in percent is right either way.
//
// Where a mark stands: on the bar that holds its day, by the days of the page's own time zone, the exchange's (ctx.XP().day; the
// zone a reader chose for the times moves no mark: until 27 December 2026 it did, and a reader in Tokyo or Sydney saw the ex-dividend
// mark in the session before): a day's bar, the
// week, month or quarter it falls in, and on minute bars the day's first bar, or its last for earnings after the close.
// A day without trading goes to the next bar. A coming day stands as many places right of the last bar as there are
// trading days (weekdays on which the last bars traded), weeks or months to it, and shows when the view reaches that far.
// While a past day is replayed nothing later than the replay's last bar is shown. Chart types that are not made of time
// (Renko, point and figure) get the marks at the brick of that day, and no coming ones.
// Marks closer together than their own width become one, with how many it stands for. The groups are worked out when the
// data or the zoom changes, never from the bars, so scrolling costs a look through the groups in view.
//
// Every name starts evt (or EVT_).

var EVT_H = null, EVT_LIVE = [], EVT_KEEP = null, EVT_KEY = "exc.events", EVT_DAY = 864e5, EVT_MAX = 1500;
var EVT_SIZE = 16, EVT_ROWS = 5; // a mark's size in CSS px; the most events told in full in one card

var EVT_WORDS = [
  ["evtTitle", "Earnings, dividends and splits", "a switch in a share chart's settings menu: small marks on the time axis for the company's earnings reports, dividends and share splits"],
  ["evtE", "E", "the letter on a small mark on a share's chart: Earnings (the company published its results). One letter"],
  ["evtD", "D", "the letter on a small mark on a share's chart: Dividend. One letter, another than the one for Earnings"],
  ["evtS", "S", "the letter on a small mark on a share's chart: share Split. One letter, another than the two for Earnings and Dividend"],
  ["evtEarn", "Earnings report", "heading of a card on a share's chart: the day the company published its quarterly results"],
  ["evtEarnNext", "Next earnings report", "heading of a card on a share's chart: the day the company is expected to publish its next quarterly results"],
  ["evtDiv", "Dividend", "heading of a card on a share's chart: a cash dividend"],
  ["evtSplit", "Share split", "heading of a card on a share's chart: each old share became several new ones"],
  ["evtRev", "Reverse share split", "heading of a card on a share's chart: several old shares became one new one"],
  ["evtRep", "Reported, a share", "label in the card of an earnings report: the earnings per share the company reported"],
  ["evtExp", "Expected, a share", "label in the card of an earnings report: the earnings per share that analysts expected"],
  ["evtDiff", "Difference", "label in the card of an earnings report: reported minus expected, as '+0.46 (+22.01%)'"],
  ["evtWhen", "Published", "label in the card of an earnings report: whether it came before the market opened or after it closed"],
  ["evtWhenNext", "Expected time", "label in the card of a coming earnings report: whether it comes before the market opens or after it closes"],
  ["evtPre", "Before the market opened", "in the card of an earnings report, beside Published"],
  ["evtPost", "After the market closed", "in the card of an earnings report, beside Published"],
  ["evtPreNext", "Before the market opens", "in the card of a coming earnings report, beside Due"],
  ["evtPostNext", "After the market closes", "in the card of a coming earnings report, beside Due"],
  ["evtNone", "Not available", "in the card of an earnings report when the reported figure is not known"],
  ["evtAmount", "Amount a share", "label in the card of a dividend: the money paid for each share"],
  ["evtEx", "Ex-dividend date", "label in the card of a dividend: the first day a buyer of the share no longer gets it"],
  ["evtRatio", "{new} for {old}", "a share split: {new} new shares for every {old} old ones, as '4 for 1'"],
  ["evtRatioL", "New shares for old", "label in the card of a share split, beside '4 for 1'"],
  ["evtBasis", "The shares were later split {ratio}, on {date}. These figures may count the shares as they were before.", "note in the card of an old earnings report; {ratio}: '4 for 1'; {date}: the day of the split"],
  ["evtMore", "{n} more here. Zoom in to see each one.", "last line of the card of a mark that stands for many events; {n}: how many are not listed"],
  ["evtSayE", "Earnings report: reported {rep} a share, expected {exp}.", "said to screen readers and in the data table for a day with an earnings report; {rep}, {exp}: earnings per share"],
  ["evtSayE1", "Earnings report: reported {rep} a share.", "the same when the expected figure is not known"],
  ["evtSayE0", "Earnings report.", "the same when no figure is known"],
  ["evtSayN", "Earnings report expected.", "said to screen readers for a day in the future on which the company is expected to publish its results"],
  ["evtSayD", "Ex-dividend date: {amount} a share.", "said to screen readers and in the data table for a dividend; {amount}: money"],
  ["evtSayS", "Share split, {ratio}.", "said to screen readers and in the data table for a share split; {ratio}: '4 for 1'"],
  ["evtCol", "Company events", "heading of a column of the chart's data table: the earnings reports, dividends and share splits of each day"],
  ["evtComing", "Coming: {list}", "under the chart's data table: the events after its last day; {list}: '29 Jan 2027: Earnings report expected.'"],
  ["evtOn", "Earnings, dividends and splits are shown.", "said to screen readers when the marks are switched on"],
  ["evtOff", "Earnings, dividends and splits are hidden.", "said to screen readers when the marks are switched off"],
  ["evtNoMore", "No more events in that direction.", "said to screen readers when the E key finds no further mark"],
  ["evtNoAny", "No earnings, dividends or splits are listed for this chart.", "said to screen readers, and shown for a moment, when the E key is pressed on a chart without marks"],
  ["evtKeyNext", "Next event on the chart", "a command in the chart's list of commands: go to the next earnings report, dividend or split"],
  ["evtKeyPrev", "Previous event on the chart", "a command in the chart's list of commands: go to the earnings report, dividend or split before"],
  ["evtKeys", "Go through the earnings, dividends and splits (with Shift: the other way)", "in the list of keyboard shortcuts of a share's chart, beside the key E"]
];

function evtNum(v) { return v === null || v === undefined || v === "" || typeof v === "boolean" ? NaN : isFinite(+v) ? +v : NaN; }
// A date in any of the forms above as a count of days since 1 January 1970, or NaN.
function evtDay(v) {
  var m, y, mo, d, t;
  if (typeof v === "string" && (m = /^(\d{4})-(\d\d)-(\d\d)/.exec(v))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else if (typeof v === "number" && v >= 19000101 && v <= 21991231 && v % 1 === 0) { y = Math.floor(v / 10000); mo = Math.floor(v / 100) % 100; d = v % 100; }
  else if (typeof v === "number" && isFinite(v)) return Math.floor(v / EVT_DAY);
  else return NaN;
  t = Date.UTC(y, mo - 1, d);
  return new Date(t).getUTCDate() === d && new Date(t).getUTCMonth() === mo - 1 ? t / EVT_DAY : NaN;
}
// The data as one list of { k: "e" | "d" | "s", d: day, ... }, oldest first; parts that cannot be read are left out.
function evtRead(x) {
  var out = [], k, r, row, d;
  function each(list, fn) { for (k = 0; list && k < list.length && k < EVT_MAX; k++) { r = list[k]; if (!r) continue; row = Object.prototype.toString.call(r) === "[object Array]"; d = evtDay(row ? r[0] : r.date); if (d === d) fn(); } }
  x = x || {};
  each(x.earnings, function () {
    var w = String((row ? r[1] : r.time) || "");
    out.push({ k: "e", d: d, w: /^(a|post)/i.test(w) ? "a" : /^(b|pre)/i.test(w) ? "b" : "", x: evtNum(row ? r[2] : r.expected), r: evtNum(row ? r[3] : r.reported) });
  });
  each(x.dividends, function () { var a = evtNum(row ? r[1] : r.amount); if (a > 0) out.push({ k: "d", d: d, a: a }); });
  each(x.splits, function () { var a = evtNum(row ? r[1] : r.to), b = evtNum(row ? r[2] : r.from); if (a > 0 && b > 0 && a !== b) out.push({ k: "s", d: d, a: a, b: b }); });
  out.sort(function (p, q) { return p.d - q.d || (p.k < q.k ? 1 : p.k > q.k ? -1 : 0); });
  return out;
}
// The place of day d among n bars whose days are day[] (never falling), as a bar index: past n - 1 for a coming one, null
// where it cannot be said. late: earnings after the close. R: { unit: "min" | "day" | "week" | "month" | "", per: months a
// bar, coming: whether days after the last bar have a place }.
function evtPlace(day, n, d, late, R) {
  var lo = 0, hi = n, m, i, k, c;
  if (!n || !(d >= day[0])) return null;
  while (lo < hi) { m = (lo + hi) >> 1; if (day[m] <= d) lo = m + 1; else hi = m; }
  i = lo - 1; // the last bar that starts on d or before
  if (day[i] === d) {
    if (R.unit === "min" && !late) { lo = 0; hi = i; while (lo < hi) { m = (lo + hi) >> 1; if (day[m] < d) lo = m + 1; else hi = m; } return lo; }
    return i;
  }
  if (R.unit === "week") { c = Math.floor((d + 3) / 7) - Math.floor((day[n - 1] + 3) / 7); return i < n - 1 || c <= 0 ? i : R.coming ? n - 1 + c : null; }
  if (R.unit === "month") { c = Math.floor((evtMonth(d) - evtMonth(day[n - 1])) / R.per); return i < n - 1 || c <= 0 ? i : R.coming ? n - 1 + c : null; }
  if (R.unit === "") return i;
  if (i < n - 1) return i + 1; // a day without trading
  if (!R.coming) return null;
  // The weekdays that traded lately, and how many bars a day has.
  var on = {}, any = 0, per = 1;
  for (k = n - 1; k >= 0 && day[k] > day[n - 1] - 21; k--) { m = ((day[k] % 7) + 7) % 7; if (!on[m]) { on[m] = 1; any++; } }
  if (any < 4) on = { 0: 1, 1: 1, 4: 1, 5: 1, 6: 1 }; // day 0 was a Thursday: Monday to Friday
  if (R.unit === "min") { for (k = n - 1; k >= 0 && day[k] === day[n - 1]; k--); for (m = k; k >= 0 && day[k] === day[m]; k--); per = Math.max(1, m - k); }
  if (d - day[n - 1] > 800) return null;
  for (c = 0, k = day[n - 1] + 1; k < d; k++) if (on[k % 7]) c++;
  return n + c * per + (late && R.unit === "min" ? per - 1 : 0);
}
function evtMonth(d) { var t = new Date(d * EVT_DAY); return t.getUTCFullYear() * 12 + t.getUTCMonth(); }
// The marks put together: list is [{ i, ev }] by place, sp the px between bars, wide(evs) a mark's width. Neighbours that
// would touch become one, in the middle of the places it stands for.
function evtGroups(list, sp, wide) {
  var out = [], k, g, p;
  for (k = 0; k < list.length; k++) {
    g = { a: list[k].i, b: list[k].i, evs: [list[k].ev] };
    g.w = wide(g.evs);
    while (out.length) {
      p = out[out.length - 1];
      if (((g.a + g.b) / 2 - (p.a + p.b) / 2) * sp >= (g.w + p.w) / 2 + 2) break;
      out.pop();
      g = { a: p.a, b: g.b, evs: p.evs.concat(g.evs) };
      g.w = wide(g.evs);
    }
    out.push(g);
  }
  return out;
}

function evtMake(ctx, handle) {
  var h = EVT_H, src = null, data = null, evs = [], placed = [], coming = [], byBar = {}, groups = [], groupsAt = "", ver = 0, asked = null, stop = null, on = evtOn();
  var boxes = [], open = null, dead = false, sel = null, card = ctx.mk("div", "ec-tip ec-evt", ctx.stage);
  card.hidden = true;
  function W() { return ctx.W(); }
  function loc() { return ctx.o().locale; }

  // ---- kept settings ----
  function evtOn() {
    var s = ctx.o().storage, v = EVT_KEEP;
    try { if (s && s.getItem) v = s.getItem(EVT_KEY); } catch (e) { /* no storage */ }
    return v !== "0";
  }
  function show(x) {
    var s = ctx.o().storage, k;
    x = x !== false;
    EVT_KEEP = x ? "1" : "0";
    try { if (s && s.setItem) { if (x) s.removeItem(EVT_KEY); else s.setItem(EVT_KEY, "0"); } } catch (e) { /* full or shut */ }
    for (k = 0; k < EVT_LIVE.length; k++) EVT_LIVE[k].set(x);
  }
  function set(x) {
    if (on === x) return;
    on = x;
    shut();
    if (on) want();
    ctx.want(true);
    retable();
  }

  // ---- the data ----
  function setEvents(x) {
    x = x || null;
    if (x === src) return;
    if (stop) { try { stop(); } catch (e) { /* the page's */ } }
    src = x; data = null; evs = []; asked = null; stop = null; sel = null;
    shut();
    place();
    want();
  }
  function want() {
    if (!on || !src || asked === src) return;
    asked = src;
    var my = src, load = typeof src === "function" ? src : src.load;
    if (typeof load !== "function") { take(src); return; }
    var got = function (x) { if (!dead && my === src && x) take(x); };
    var r = load.call(src, got);
    if (typeof r === "function") stop = r;
    else if (r && typeof r.then === "function") r.then(got, function () {});
  }
  function take(x) { data = x; evs = evtRead(x); place(); retable(); }
  // The table under the chart, when it is open, with the events in it.
  function retable() { if (ctx.table) ctx.table(); }

  // ---- places ----
  function rule() {
    var D = ctx.D(), S = ctx.src(), step = D.step / EVT_DAY;
    if (S && S.n !== D.n) return { unit: "", per: 1, coming: false };
    var u = ctx.intraday() ? "min" : step < 1.7 ? "day" : step < 11 ? "week" : "month";
    return { unit: u, per: u === "month" ? Math.max(1, Math.round(step / 30.4)) : 1, coming: !ctx.replayOn() };
  }
  // The bars' calendar in the exchange's zone (an engine before 1.12.2 has the zone shown only).
  function cal() { return ctx.XP ? ctx.XP() : ctx.P(); }
  function place() {
    var D = ctx.D(), P = cal(), k, i, R, past = ctx.replayOn();
    ver++;
    placed = []; byBar = {}; coming = [];
    if (P && D.n && evs.length) {
      R = rule();
      var last = P.day[D.n - 1];
      for (k = 0; k < evs.length; k++) {
        if (past && (evs[k].d > last || (evs[k].d === last && evs[k].w === "a"))) continue;
        i = evtPlace(P.day, D.n, evs[k].d, evs[k].w === "a", R);
        if (!past && soon(evs[k])) coming.push(evs[k]);
        if (i === null) continue;
        evs[k].i = i;
        placed.push({ i: i, ev: evs[k] });
        if (i < D.n) (byBar[i] = byBar[i] || []).push(evs[k]);
      }
      placed.sort(function (a, b) { return a.i - b.i || a.ev.d - b.ev.d; });
    }
    ctx.want(true);
  }
  function today() { var o = ctx.o(), t = typeof o.now === "function" ? +o.now() : Date.now(); return Math.floor(t / EVT_DAY); }
  // Not happened yet: a later day, or a report due today without its figure.
  function soon(ev) { var t = today(); return ev.d > t || (ev.k === "e" && ev.d === t && ev.r !== ev.r); }
  function next() { for (var k = 0; k < coming.length; k++) if (coming[k].k === "e") return coming[k]; return null; }

  // ---- words ----
  // An event's day is a date of the exchange's calendar, the same for every reader: it is written in UTC, never in the zone shown (in a
  // zone twelve hours or more ahead, Auckland in its summer, the card named the day after).
  var dayFmt = null, dayLoc = null;
  function dateOf(d) {
    try {
      if (!dayFmt || dayLoc !== loc()) { dayLoc = loc(); dayFmt = new Intl.DateTimeFormat(dayLoc, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }); }
      return dayFmt.format(new Date(d * EVT_DAY));
    } catch (e) { return ctx.dateText(d * EVT_DAY + EVT_DAY / 2, "short"); }
  }
  function fig(v) { return v === v ? h.minus(h.fmtNum(v, Math.max(2, Math.min(4, h.decimalsOf(v))), loc())) : W().evtNone; }
  function money(v) {
    if (data && typeof data.money === "function") return String(data.money(v));
    var c = data && data.currency, dp = Math.max(2, Math.min(6, h.decimalsOf(v)));
    if (/^[A-Z]{3}$/.test(c || "")) try { return new Intl.NumberFormat(loc(), { style: "currency", currency: c, minimumFractionDigits: 2, maximumFractionDigits: dp }).format(v); } catch (e) { /* below */ }
    return h.fmtNum(v, dp, loc()) + (c ? " " + c : "");
  }
  function ratio(ev) { return h.fill(W().evtRatio, { "new": h.fmtNum(ev.a, h.decimalsOf(ev.a), loc()), old: h.fmtNum(ev.b, h.decimalsOf(ev.b), loc()) }); }
  function diff(ev) {
    var v = Math.round((ev.r - ev.x) * 1e6) / 1e6;
    if (v !== v) return "";
    return (v > 0 ? "+" : "") + fig(v) + (ev.x ? " (" + ctx.pctText(v / Math.abs(ev.x) * 100) + ")" : "");
  }
  // "in 38 days", in the chart's language; the plain date's part of the card where the browser cannot say it.
  function inDays(ev) {
    var n = ev.d - today();
    if (n < 0) return "";
    try { return new Intl.RelativeTimeFormat(loc(), { numeric: "auto" }).format(n, "day"); } catch (e) { return ""; }
  }
  function sentence(ev) {
    var w = W();
    if (ev.k === "d") return h.fill(w.evtSayD, { amount: money(ev.a) });
    if (ev.k === "s") return h.fill(w.evtSayS, { ratio: ratio(ev) });
    if (soon(ev)) return w.evtSayN + (ev.w ? " " + (ev.w === "b" ? w.evtPreNext : w.evtPostNext) + "." : "");
    return ev.r !== ev.r ? w.evtSayE0 : h.fill(ev.x === ev.x ? w.evtSayE : w.evtSayE1, { rep: fig(ev.r), exp: fig(ev.x) });
  }

  // The events of bar i in words, each with its own date where the bar is longer than a day or has another one.
  function ofBar(i) {
    var day = cal().day[i];
    return (byBar[i] || []).map(function (ev) { return (ev.d === day ? "" : dateOf(ev.d) + ": ") + sentence(ev); });
  }

  // ---- the marks ----
  function letter(k) { return k === "e" ? W().evtE : k === "d" ? W().evtD : W().evtS; }
  function kind(list) { for (var k = 1; k < list.length; k++) if (list[k].k !== list[0].k) return ""; return list[0].k; }
  function label(list) { var k = kind(list); return list.length === 1 ? letter(k) : (k ? letter(k) + "\u2009" : "") + h.fmtNum(list.length, 0, loc()); }
  function wide(list) { return list.length === 1 ? EVT_SIZE : Math.max(EVT_SIZE, Math.ceil(ctx.textW(label(list), 10, 700)) + 9); }
  function regroup() {
    var sp = ctx.L().sp, key = ver + "|" + sp.toPrecision(6) + "|" + (ctx.L().tx || 1);
    if (key !== groupsAt) { groupsAt = key; groups = evtGroups(placed, sp, wide); }
  }
  // The room the site's mark ("Charts by Exchanges.com", bottom left) takes, read once for each size of the chart: marks over
  // it stand above it, and on a chart so narrow that it takes a third of the width all of them do, in one row.
  var logo = null, logoAt = "";
  function under() {
    var L = ctx.L(), key = L.W + "|" + L.H + "|" + L.timeTop + "|" + (L.tx || 1), ch = ctx.stage.childNodes, k;
    if (key === logoAt) return logo;
    logo = null;
    for (k = 0; k < ch.length; k++) if (/(^| )ec-credit( |$)/.test(ch[k].className || "") && !ch[k].hidden && ch[k].offsetWidth) logo = { x: ch[k].offsetLeft + ch[k].offsetWidth + 4, y: ch[k].offsetTop };
    if (logo) logoAt = key;
    return logo;
  }
  function lastPane() { var P = ctx.panes(), k, l = null; for (k = 0; k < P.length; k++) if (!P[k].off) l = P[k]; return l; }
  function shape(c, k, x, y, w, s) {
    var r = s / 2, q;
    c.beginPath();
    if (k === "e" && w <= s) c.arc(x, y, r, 0, Math.PI * 2);
    else if (k === "d" && w <= s) { q = r * 1.22; c.moveTo(x, y - q); c.lineTo(x + q, y); c.lineTo(x, y + q); c.lineTo(x - q, y); }
    else if (k === "s" && w <= s) c.rect(x - r + s / 16, y - r + s / 16, s - s / 8, s - s / 8);
    else { // a pill
      c.moveTo(x - w / 2 + r, y - r); c.lineTo(x + w / 2 - r, y - r); c.arc(x + w / 2 - r, y, r, -Math.PI / 2, Math.PI / 2);
      c.lineTo(x - w / 2 + r, y + r); c.arc(x - w / 2 + r, y, r, Math.PI / 2, Math.PI * 1.5);
    }
    c.closePath();
  }
  // One mark: filled for what has happened, an outline for what is coming; a ring of the background keeps it off the bars.
  function draw(c, k, text, x, y, w, ahead) {
    var d = ctx.L().dpr, pal = ctx.pal(), col = k === "e" ? pal.accent : k === "s" ? pal.ink : pal.muted;
    x = Math.round(x * d); y = Math.round(y * d);
    shape(c, k, x, y, (w + 3) * d, (EVT_SIZE + 3) * d);
    c.fillStyle = pal.bg; c.fill();
    shape(c, k, x, y, (ahead ? w - 1.5 : w) * d, (ahead ? EVT_SIZE - 1.5 : EVT_SIZE) * d);
    if (ahead) { c.lineWidth = 1.5 * d; c.strokeStyle = col; c.stroke(); } else { c.fillStyle = col; c.fill(); }
    c.fillStyle = ahead ? col : h.textOn(h.rgb(col) || [0, 0, 0, 1]);
    c.font = ctx.font(10, 700);
    c.textAlign = "center"; c.textBaseline = "middle";
    c.fillText(text, x, y + 0.5 * d);
  }
  function paint(p, c) {
    if (p !== lastPane()) return;
    boxes = [];
    if (!on || !placed.length && !coming.length) { if (open) shut(); return; }
    regroup();
    var L = ctx.L(), n = ctx.D().n, y = p.top + p.h - EVT_SIZE / 2 - 5, k, g, x, a = 0, b = groups.length, m, N = next(), v = ctx.view(), ahead, right = 0, B = under(), up = 0;
    if (B && B.y > p.top && B.y < p.top + p.h) up = Math.max(0, y - (B.y - EVT_SIZE / 2 - 3));
    if (up && B.x > L.plotW * 0.35) { y -= up; up = 0; }
    while (a < b) { m = (a + b) >> 1; if (ctx.X((groups[m].a + groups[m].b) / 2) + groups[m].w < 0) a = m + 1; else b = m; }
    for (k = a; k < groups.length; k++) {
      g = groups[k]; x = ctx.X((g.a + g.b) / 2);
      if (x > L.plotW) break;
      if (x < 0) continue;
      x = Math.max(g.w / 2 + 2, Math.min(L.plotW - g.w / 2 - 3, x)); // whole at either edge
      ahead = true;
      for (m = 0; m < g.evs.length; m++) if (!soon(g.evs[m])) ahead = false;
      m = up && x - g.w / 2 < B.x ? y - up : y;
      draw(c, kind(g.evs), label(g.evs), x, m, g.w, ahead);
      boxes.push({ x: x, y: m, w: g.w, evs: g.evs, i: g.b });
      if (N && g.evs.indexOf(N) >= 0 && x + 4 < L.plotW) N = null; // in view
      right = Math.max(right, x + g.w / 2);
    }
    // The next earnings, when their day is past the right edge: a mark at the edge that says in how many days.
    var text = N && v.to > n - 1 ? inDays(N) : "";
    if (text && L.plotW > 200) {
      text = letter("e") + "\u2002" + text;
      var w = Math.ceil(ctx.textW(text, 10, 700)) + 14, cx = L.plotW - w / 2 - 4;
      if (right > cx - w / 2 - 3) y -= EVT_SIZE + 5;
      draw(c, "e", text, cx, y, w, true);
      boxes.push({ x: cx, y: y, w: w, evs: [N], i: n });
    }
    if (open) follow();
  }
  function hit(pt, far) {
    var best = null, bd = Infinity, k, q, dx;
    for (k = 0; k < boxes.length; k++) {
      q = boxes[k]; dx = Math.abs(q.x - pt.x);
      if (dx <= Math.max(q.w / 2 + 1, far ? 22 : 12) && Math.abs(q.y - pt.y) <= (far ? 22 : 12) && dx < bd) { best = q; bd = dx; }
    }
    return best;
  }

  // ---- the card ----
  function row(k, v) { var r = ctx.mk("div", "ec-tip-row ec-tip-kv", card); ctx.mk("span", "", r).textContent = k; ctx.mk("span", "ec-tip-v", r).textContent = v; }
  function tell(ev) {
    var w = W(), ahead = soon(ev), k, inn = ahead ? inDays(ev) : "", t = ctx.mk("div", "ec-tip-row ec-tip-h", card);
    ctx.mk("span", "ec-evt-k", t).textContent = letter(ev.k);
    ctx.mk("span", "", t).textContent = ev.k === "e" ? (ahead ? w.evtEarnNext : w.evtEarn) : ev.k === "d" ? w.evtDiv : ev.a > ev.b ? w.evtSplit : w.evtRev;
    if (ev.k !== "d") ctx.mk("div", "ec-tip-row ec-tip-d", card).textContent = dateOf(ev.d) + (inn ? " \u00b7 " + inn : "");
    if (ev.k === "e") {
      if (!ahead) row(w.evtRep, fig(ev.r));
      if (ev.x === ev.x || !ahead) row(w.evtExp, fig(ev.x));
      if (!ahead && diff(ev)) row(w.evtDiff, diff(ev));
      if (ev.w) row(ahead ? w.evtWhenNext : w.evtWhen, ahead ? (ev.w === "b" ? w.evtPreNext : w.evtPostNext) : ev.w === "b" ? w.evtPre : w.evtPost);
      if (data && data.basis === "unknown" && !ahead && (ev.r === ev.r || ev.x === ev.x)) for (k = 0; k < evs.length; k++) if (evs[k].k === "s" && evs[k].d > ev.d && !soon(evs[k])) { ctx.mk("div", "ec-tip-row ec-tip-d", card).textContent = h.fill(w.evtBasis, { ratio: ratio(evs[k]), date: dateOf(evs[k].d) }); break; }
    } else if (ev.k === "d") { row(w.evtAmount, money(ev.a)); row(w.evtEx, dateOf(ev.d)); if (inn) ctx.mk("div", "ec-tip-row ec-tip-d", card).textContent = inn; }
    else row(w.evtRatioL, ratio(ev));
  }
  // from: "mouse", "touch" or "key"; list: the events to tell, newest last.
  function show1(box, list, from) {
    if (open && open.from === from && open.list[0] === list[0] && open.list.length === list.length) { open.box = box; return; }
    open = { box: box, list: list, from: from, i: list[0].i };
    while (card.firstChild) card.removeChild(card.firstChild);
    var k, m = list.length, part;
    if (m <= 2) for (k = 0; k < m; k++) { if (k) ctx.mk("div", "ec-evt-line", card); tell(list[m - 1 - k]); }
    else {
      for (k = 0; k < m && k < (m > EVT_ROWS + 1 ? EVT_ROWS : m); k++) {
        part = ctx.mk("div", "ec-evt-item", card);
        ctx.mk("div", "ec-tip-d", part).textContent = dateOf(list[m - 1 - k].d);
        ctx.mk("div", "", part).textContent = sentence(list[m - 1 - k]);
      }
      if (k < m) ctx.mk("div", "ec-tip-row ec-tip-d", card).textContent = h.fill(W().evtMore, { n: h.fmtNum(m - k, 0, loc()) });
    }
    card.hidden = false;
    put();
    ctx.want();
  }
  function put() {
    var L = ctx.L(), b = open.box, w = card.offsetWidth || 200, hh = card.offsetHeight || 80;
    card.style.left = Math.round(Math.max(4, Math.min(L.plotW - w - 4, b.x - w / 2))) + "px";
    card.style.top = Math.round(Math.max(4, b.y - EVT_SIZE / 2 - 8 - hh)) + "px";
  }
  function shut() { if (!open) return; open = null; card.hidden = true; ctx.want(); }
  // The chart moved under the card: it goes with its mark, or shuts when the mark is out of sight.
  function follow() {
    for (var k = 0; k < boxes.length; k++) if (boxes[k].evs.indexOf(open.list[0]) >= 0) { open.box = boxes[k]; put(); return; }
    shut();
  }
  function over(c, pic) {
    if (!open || pic) return;
    var L = ctx.L(), d = L.dpr, b = open.box, x = Math.round(b.x * d), y, end = (b.y - EVT_SIZE / 2 - 3) * d, w = ctx.lw1();
    c.fillStyle = ctx.pal().cross || ctx.pal().muted;
    if (!ctx.cross().on) for (y = 0; y < end; y += 6 * d) c.fillRect(x - (w >> 1), y, w, Math.min(3 * d, end - y));
    shape(c, kind(b.evs), x, Math.round(b.y * d), (b.w + 6) * d, (EVT_SIZE + 6) * d);
    c.lineWidth = 1.5 * d; c.strokeStyle = ctx.pal().ink; c.stroke();
  }

  // ---- the keyboard: E and Shift+E go through the marks ----
  function step(back) {
    var l = placed, k, at = -1, D = ctx.D(), cr = ctx.cross(), W2 = W();
    if (!on) show(true);
    if (!l.length) { ctx.flash(W2.evtNoAny); ctx.announce(W2.evtNoAny); return; }
    if (sel) for (k = 0; k < l.length; k++) if (l[k].ev === sel) at = k;
    if (at >= 0 && cr.on && cr.i !== l[at].i) at = -1; // the arrows went on from it
    if (at < 0 && cr.on) { // from the bar under the crosshair
      for (k = 0; k < l.length; k++) if (back ? l[k].i < cr.i : l[k].i > cr.i) { at = k; if (!back) break; }
      if (at < 0) { ctx.announce(W2.evtNoMore); return; }
    } else if (at < 0) { for (k = 0; k < l.length; k++) if (!soon(l[k].ev)) at = k; if (at < 0) at = 0; } // the latest that has happened
    else {
      at += back ? -1 : 1;
      if (at < 0 || at >= l.length) { ctx.announce(W2.evtNoMore); return; }
    }
    go(l[at], D);
  }
  function go(p, D) {
    var v = ctx.view(), w = v.to - v.from;
    sel = p.ev;
    if (p.i < v.from + 0.5) ctx.setView(p.i - 0.5 - w * 0.1, p.i - 0.5 + w * 0.9);
    else if (p.i > v.to - 0.5) ctx.setView(p.i + 0.5 - w * 0.9, p.i + 0.5 + w * 0.1);
    if (p.i < D.n) ctx.setCross(p.i, NaN, ctx.panes()[0], "key"); else ctx.hideCross();
    ctx.flush();
    var b = null, k, L = ctx.L();
    for (k = 0; k < boxes.length; k++) if (boxes[k].evs.indexOf(p.ev) >= 0) b = boxes[k];
    // A coming day past the chart's last place: the card stands at the edge.
    show1(b || { x: L.plotW - 12, y: L.timeTop - EVT_SIZE / 2 - 5, w: EVT_SIZE, evs: [p.ev] }, [p.ev], "key");
    ctx.announce(dateOf(p.ev.d) + ". " + sentence(p.ev));
  }

  var self = {
    set: set,
    data: function (how) { if (how !== "tick") { if (how === "set") shut(); place(); } },
    paint: paint, over: over,
    hover: function (pt, z) {
      if (!on || !z || z.k !== "plot") { if (open && open.from === "mouse") shut(); return ""; }
      var b = hit(pt, false);
      if (b) { show1(b, b.evs, "mouse"); return "ec-evt-on"; }
      if (open && open.from === "mouse") {
        // The card stays while the pointer is on it or on its way there (WCAG 1.4.13).
        var x = card.offsetLeft, y = card.offsetTop;
        if (!(pt.x >= x - 8 && pt.x <= x + card.offsetWidth + 8 && pt.y >= y - 4 && pt.y <= open.box.y + 10)) shut();
      }
      return "";
    },
    tap: function (pt, z, touch) {
      if (!on || !z) return;
      var b = z.k === "plot" ? hit(pt, touch) : null;
      if (!b || (touch && open && open.box === b)) { if (open && (touch || open.from !== "mouse")) shut(); return; }
      show1(b, b.evs, touch ? "touch" : "mouse");
      ctx.announce(b.evs.length < 4 ? words(b.evs) : words(b.evs.slice(-3)));
    },
    key: function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      if (e.key === "Escape" && open) { shut(); sel = null; return true; }
      if ((e.key === "e" || e.key === "E") && src && !ctx.busy()) { step(e.shiftKey); return true; }
      return false;
    },
    event: function (name, i) {
      if (name !== "crosshair" || !open || open.from === "mouse") return;
      if (open.from === "key" ? i >= 0 && i !== open.i : i !== -1 && i !== open.i) shut();
      else if (open.from === "key" && i === -1 && open.i < ctx.D().n) shut();
    },
    say: function (i, list) { if (on) ofBar(i).forEach(function (s) { list.push(s); }); },
    table: function (t, b, end) {
      var head = t.childNodes[1] && t.childNodes[1].childNodes[0], body = t.childNodes[2], any = false, i, r, k, l;
      if (!on || !head || !body) return;
      for (k = 0; k < placed.length && !any; k++) if (placed[k].i <= b && placed[k].i >= end) any = true;
      if (any) {
        var th = ctx.mk("th", "", head);
        ctx.attr(th, "scope", "col");
        th.textContent = W().evtCol;
        for (i = b, r = 0; i >= end; i--, r++) {
          if (!body.childNodes[r]) break;
          ctx.mk("td", "ec-evt-td", body.childNodes[r]).textContent = ofBar(i).join(" ");
        }
      }
      if (b >= ctx.D().n - 1 && coming.length && t.parentNode) {
        for (k = 0, l = []; k < coming.length && k < 6; k++) l.push(dateOf(coming[k].d) + ": " + sentence(coming[k]));
        ctx.mk("p", "ec-note", t.parentNode).textContent = h.fill(W().evtComing, { list: l.join(" ") });
      }
    },
    settings: function () { return src ? { text: W().evtTitle, on: on, fn: toggle } : null; },
    commands: function (add) {
      if (!src) return;
      var w = W();
      add("events", w.evtTitle, w.evtTitle, toggle, { on: on, kw: "earnings|dividend|split" });
      if (placed.length) {
        add("events:next", w.evtTitle, w.evtKeyNext, function () { ctx.focusStage(); step(false); }, { key: "E" });
        add("events:prev", w.evtTitle, w.evtKeyPrev, function () { ctx.focusStage(); step(true); }, {});
      }
    },
    keys: function (rows) { if (src) rows.splice(rows.length - 1, 0, [["E"], W().evtKeys]); },
    options: function (part) { if ("events" in part) setEvents(part.events); if ("labels" in part) groupsAt = ""; },
    close: function () {
      dead = true;
      if (stop) { try { stop(); } catch (e) { /* the page's */ } }
      var k = EVT_LIVE.indexOf(self);
      if (k >= 0) EVT_LIVE.splice(k, 1);
    },
    // Out of the document without destroy(), and back in it (the engine's awayNow()): out of the list of charts that
    // hear of the reader's choice meanwhile, so that the list keeps no chart in memory, and back with the choice of then.
    rest: function (yes) {
      var k = EVT_LIVE.indexOf(self);
      if (yes) { if (k >= 0) EVT_LIVE.splice(k, 1); }
      else if (k < 0 && !dead) { EVT_LIVE.push(self); set(evtOn()); }
    },
    _test: { boxes: function () { return boxes; }, placed: function () { return placed; }, groups: function () { return groups; }, open: function () { return open; }, card: card, evs: function () { return evs; }, ofBar: ofBar }
  };
  function words(list) { return list.map(function (ev) { return dateOf(ev.d) + ". " + sentence(ev); }).join(" "); }
  function toggle() { show(!on); ctx.announce(on ? W().evtOn : W().evtOff); }
  ctx.on(ctx.stage, "pointerleave", function () { if (open && open.from === "mouse") shut(); });

  handle.setEvents = function (x) { setEvents(x); return handle; };
  handle.showEvents = function (x) { show(x); return handle; };
  handle.getEvents = function () {
    var N = next();
    return { on: on, next: N ? { date: new Date(N.d * EVT_DAY).toISOString().slice(0, 10), time: N.w === "b" ? "before" : N.w === "a" ? "after" : "", days: N.d - today() } : null, list: evs.slice() };
  };
  EVT_LIVE.push(self);
  if (ctx.o().events) setEvents(ctx.o().events);
  return self;
}

var evtAddon = {
  name: "events",
  setup: function (h) { EVT_H = h; for (var k = 0; k < EVT_WORDS.length; k++) h.words.push(EVT_WORDS[k]); },
  make: evtMake
};

export { evtAddon, evtRead, evtDay, evtPlace, evtGroups, EVT_WORDS };
