// Reads what a backend sent. A backend's answer is outside data: every part is checked here, and an answer that cannot be
// used becomes one plain sentence for the card. Nothing in this file touches the page, so the checks run it in Node.
//
// readPrices(answer, library) and readSurface(answer, library) return one of
//   { ok: true, ... }          what to draw
//   { ok: false, text }        what to say instead

const WAITING = "Waiting for the backend's answer.";
const NO_PRICES = "The backend returned no prices.";
const NOT_PRICES = "The backend did not return prices that this chart can read. It takes a list of rows, each with time, open, high, low, close and volume.";
const NO_FIGURES = "The backend returned no figures to draw.";
const NOT_FIGURES = "The backend did not return figures that this chart can read. It takes a list of quotes, each with strike, expiry and iv, or a grid with z, rows and cols.";
export const MOST = 200; // rows and columns: the library's own limit

const no = (text) => ({ ok: false, text });
const isObject = (x) => typeof x === "object" && x !== null && !Array.isArray(x);
const words = (x, most = 120) => (typeof x === "string" ? x.trim().slice(0, most) : "");
const oneOf = (x, list) => (list.includes(x) ? x : undefined);

// A figure, also when it was sent as text ("101.2"); null for anything else.
export function figure(x) {
  const n = typeof x === "number" ? x : typeof x === "string" && x.trim() !== "" ? Number(x) : NaN;
  return Number.isFinite(n) ? n : null;
}

// Where the figures come from: { text, href } or a text. Only an https address becomes a link.
function sourceOf(x) {
  const text = words(isObject(x) ? x.text : x);
  if (!text) return undefined;
  const href = isObject(x) ? words(x.href, 500) : "";
  return /^https:\/\//i.test(href) ? { text, href } : { text };
}

function zoneOf(x) {
  const zone = words(x, 60);
  if (!zone) return undefined;
  if (zone === "local") return zone;
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return zone;
  } catch {
    return undefined;
  }
}

const indicatorsOf = (x) =>
  Array.isArray(x) ? x.filter((i) => typeof i === "string" || (isObject(i) && typeof i.type === "string")).slice(0, 12) : [];

// ---- prices ---------------------------------------------------------------------------------------------------------

export function readPrices(answer, library) {
  if (answer === null || answer === undefined) return no(WAITING);
  const about = isObject(answer) ? answer : {};
  const given = Array.isArray(answer) ? answer : isObject(answer) ? (answer.bars ?? answer) : null;
  if (given === null || typeof given !== "object") return no(NOT_PRICES);
  if (Array.isArray(given) && !given.length) return no(NO_PRICES);

  let bars;
  try {
    bars = library.toColumns(given);
  } catch {
    return no(NOT_PRICES);
  }
  if (!bars.t.length) {
    const times = isObject(given) ? (given.t ?? given.time) : null;
    return no(Array.isArray(times) && !times.length ? NO_PRICES : NOT_PRICES);
  }
  const sent = Array.isArray(given) ? given.length : (given.t ?? given.time).length;
  const decimals = Number.isInteger(about.decimals) && about.decimals >= 0 && about.decimals <= 10 ? about.decimals : undefined;
  return {
    ok: true,
    bars,
    leftOut: Math.max(0, sent - bars.t.length),
    name: words(about.name) || words(about.symbol),
    symbol: words(about.symbol, 60),
    source: sourceOf(about.source),
    timeZone: zoneOf(about.timeZone),
    session: /^\d\d:?\d\d-\d\d:?\d\d$/.test(words(about.session)) ? words(about.session) : undefined,
    decimals,
    chartType: words(about.chartType, 40) || undefined,
    indicators: indicatorsOf(about.indicators),
  };
}

// When an answer only goes on from the bars on the chart, as with every answer of a widget that asks again and again: the bars that are new
// or changed, the last known one first. null when it is another history. The new answer may start later than the old one did.
const FIELDS = ["t", "o", "h", "l", "c", "v"];
const MOST_NEW = 500;

export function goesOn(old, next) {
  const n = old.t.length, m = next.t.length;
  const start = old.t.indexOf(next.t[0]);
  const known = n - start; // the bars that both have, if this is the same history
  if (start < 0 || known > m || m - known > MOST_NEW) return null;
  for (let i = 1; i < m; i++) if (next.t[i] <= next.t[i - 1]) return null;
  for (let i = 0; i < known; i++)
    for (const field of FIELDS)
      if (!Object.is(old[field][start + i], next[field][i]) && (field === "t" || i < known - 1)) return null;
  const list = [];
  for (let i = known - 1; i < m; i++) list.push({ time: next.t[i], open: next.o[i], high: next.h[i], low: next.l[i], close: next.c[i], volume: next.v[i] });
  return list;
}

// A view that showed the newest bar shows the newest bar again when there are newer ones. Another view stays where it was.
export function moved(span, was, is) {
  const on = span.to >= was && is > was ? is - was : 0;
  return { from: span.from + on, to: span.to + on };
}

// The intervals that the bars can be joined into: their own spacing and every longer one.
const INTERVALS = [["1", 1], ["5", 5], ["15", 15], ["30", 30], ["60", 60], ["240", 240], ["1D", 1440], ["1W", 10080], ["1M", 43200]];

export function intervalsFor(times) {
  if (times.length < 2) return [];
  const sorted = Float64Array.from(times).sort();
  const gaps = [];
  for (let i = 1; i < sorted.length; i++) if (sorted[i] > sorted[i - 1]) gaps.push(sorted[i] - sorted[i - 1]);
  if (!gaps.length) return [];
  const usual = gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)] / 60000;
  // Months have 28 to 31 days, so the middle gap of monthly bars is a little under or over 43,200 minutes.
  const own = usual >= 40000 && usual <= 44700 ? 43200 : usual;
  const list = INTERVALS.filter(([, minutes]) => minutes >= own).map(([name]) => name);
  return list.length > 1 && INTERVALS.some(([, minutes]) => minutes === own) ? list : [];
}

// ---- a surface --------------------------------------------------------------------------------------------------------

export function readSurface(answer, library) {
  if (answer === null || answer === undefined) return no(WAITING);
  const about = isObject(answer) ? answer : {};
  const list = Array.isArray(answer) ? answer : answer.quotes;
  const isGrid = Array.isArray(answer) ? answer.length > 0 && answer.every(Array.isArray) : isObject(answer) && !list && Array.isArray(answer.z);
  const made = isGrid ? readGrid(Array.isArray(answer) ? { z: answer } : answer) : readQuotes(list, library);
  if (!made.ok) return made;

  const { z, rows, cols } = made.data;
  const most = Math.max(...z.map((row) => row.length));
  if (!z.some((row) => row.some((v) => v !== null))) return no(NO_FIGURES);
  if (z.length > MOST || most > MOST)
    return no(`The backend returned ${z.length} rows by ${most} columns. This chart takes at most ${MOST} of each.`);
  if ((rows && rows.length !== z.length) || (cols && cols.length !== most))
    return no("The backend returned a grid whose names do not match its figures: rows needs one name for each row of z, and cols one for each column.");
  return {
    ok: true,
    ...made,
    name: words(about.name),
    source: sourceOf(about.source),
    format: oneOf(about.format, ["share", "percent", "number"]) ?? (isGrid ? "number" : "share"),
    base: about.base === "min" ? "min" : (figure(about.base) ?? "min"),
    mode: oneOf(about.mode, ["surface", "bars"]),
  };
}

const label = (x) => (typeof x === "number" && Number.isFinite(x) ? x : words(x, 60));

function readGrid(given) {
  if (!given.z.length) return no(NO_FIGURES);
  if (!given.z.every(Array.isArray)) return no(NOT_FIGURES);
  const wide = Math.max(...given.z.map((row) => row.length));
  const names = (x) => (Array.isArray(x) ? x.map(label) : undefined);
  return {
    ok: true,
    leftOut: 0,
    data: {
      z: given.z.map((row) => Array.from({ length: wide }, (_, i) => figure(row[i]))),
      rows: names(given.rows),
      cols: names(given.cols),
      rowName: words(given.rowName, 40) || undefined,
      colName: words(given.colName, 40) || undefined,
    },
  };
}

// The expiry of a quote as { key, order, name }: a number of days, a date, or any other name ("3M").
function expiryOf(quote, library) {
  const days = figure(quote.days);
  if (days !== null) return { key: `d${days}`, order: days, name: days === 1 ? "1 day" : `${days} days` };
  const given = quote.expiry ?? quote.expiration;
  const count = typeof given === "number" ? figure(given) : null;
  if (count !== null) return { key: `d${count}`, order: count, name: count === 1 ? "1 day" : `${count} days` };
  const text = words(given, 60);
  if (!text) return null;
  const time = /^\d{4}-\d{2}-\d{2}/.test(text) ? library.parseTime(text) : NaN;
  return { key: `t${text}`, order: time, name: text };
}

// A list of quotes, one for each strike and expiry, as rows and columns: a row for each expiry, the nearest first, a column
// for each strike, and null where nobody quoted. Of two quotes for one place the last stands.
function readQuotes(list, library) {
  if (!Array.isArray(list)) return no(NOT_FIGURES);
  if (!list.length) return no(NO_FIGURES);
  const expiries = new Map(), strikes = new Set(), found = new Map();
  let leftOut = 0;
  for (const quote of list) {
    const strike = isObject(quote) ? figure(quote.strike) : null;
    const expiry = isObject(quote) ? expiryOf(quote, library) : null;
    if (strike === null || !expiry || !("iv" in quote)) {
      leftOut++;
      continue;
    }
    if (!expiries.has(expiry.key)) expiries.set(expiry.key, expiry);
    strikes.add(strike);
    const iv = figure(quote.iv);
    found.set(`${expiry.key}/${strike}`, iv !== null && iv > 0 ? iv : null); // a volatility of 0 means that there is none
  }
  if (!expiries.size) return no(NOT_FIGURES);
  // Expiries without an order of their own ("1M", "3M") stay as they came.
  const rows = [...expiries.values()];
  if (rows.every((row) => Number.isFinite(row.order))) rows.sort((a, b) => a.order - b.order);
  const cols = [...strikes].sort((a, b) => a - b);
  return {
    ok: true,
    leftOut,
    data: {
      z: rows.map((row) => cols.map((strike) => found.get(`${row.key}/${strike}`) ?? null)),
      rows: rows.map((row) => row.name),
      cols,
      rowName: "Expiry",
      colName: "Strike",
    },
  };
}

// How a figure is written: share 0.24 as 24.0%, percent 24 as 24.0%, number by the library.
export function writer(format) {
  if (format === "share") return (value) => `${(value * 100).toFixed(1)}%`;
  if (format === "percent") return (value) => `${value.toFixed(1)}%`;
  return "number";
}
