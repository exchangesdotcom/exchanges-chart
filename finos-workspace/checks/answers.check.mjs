import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { goesOn, intervalsFor, moved, readPrices, readSurface, writer } from "../src/answers.js";
import { daily, grid, minutes, quotes } from "../example-backend/backend.mjs";

const library = createRequire(import.meta.url)("exchanges-chart");
const prices = (x) => readPrices(x, library), surface = (x) => readSurface(x, library);
const NOW = Date.UTC(2026, 11, 28, 15, 30, 20), DAY = 86400000;

test("prices: every form of a row, bare or with words beside them", () => {
  const row = { time: "2026-01-02", open: 1, high: 3, low: 1, close: 2, volume: 5 };
  for (const given of [[row], { bars: [row] }, [["2026-01-02", 1, 3, 1, 2, 5]], [{ t: 1767312000, o: "1", h: "3", l: "1", c: "2", v: "5" }], { t: ["2026-01-02"], o: [1], h: [3], l: [1], c: [2], v: [5] }]) {
    const read = prices(given);
    assert.equal(read.ok, true, JSON.stringify(given));
    assert.deepEqual([...read.bars.t], [Date.UTC(2026, 0, 2)]);
    assert.deepEqual([read.bars.o[0], read.bars.h[0], read.bars.l[0], read.bars.c[0], read.bars.v[0]], [1, 3, 1, 2, 5]);
  }
});

test("prices: what stands beside the bars is checked, and what is not understood is left out", () => {
  const bars = [{ time: "2026-01-02", close: 2 }];
  const good = prices({ bars, name: " Acme ", symbol: "ACME", timeZone: "Europe/London", session: "0930-1600", decimals: 3, chartType: "line", indicators: ["rsi", { type: "sma", n: 9 }, 5], source: { text: "Us", href: "https://example.com/" } });
  assert.deepEqual([good.name, good.symbol, good.timeZone, good.session, good.decimals, good.chartType, good.indicators.length], ["Acme", "ACME", "Europe/London", "0930-1600", 3, "line", 2]);
  assert.deepEqual(good.source, { text: "Us", href: "https://example.com/" });
  const bad = prices({ bars, name: { a: 1 }, timeZone: "Mars/Base", session: "all day", decimals: 99, indicators: "rsi", source: { text: "x", href: "javascript:alert(1)" } });
  assert.deepEqual([bad.name, bad.timeZone, bad.session, bad.decimals, bad.indicators], ["", undefined, undefined, undefined, []]);
  assert.deepEqual(bad.source, { text: "x" });
});

test("prices: rows that cannot be read are counted", () => {
  assert.equal(prices([{ time: "2026-01-02", close: 2 }, { time: "2026-02-30", close: 2 }, null, { time: "2026-01-03" }]).leftOut, 3);
});

test("nothing that a backend may send throws, and what cannot be drawn is said in a sentence", () => {
  const odd = [null, undefined, 0, "", "x", true, [], {}, [[]], [{}], [null], { bars: 5 }, { bars: null }, { bars: {} }, { t: "abc", c: "abc" }, { z: 5 }, { z: [5] }, { z: [[]] }, { z: [["a"]] }, { quotes: {} }, { quotes: [5] }, [[["x"]]], { z: [[1]], rows: [{}], cols: 5 }, { length: 3 }];
  for (const answer of odd)
    for (const read of [prices(answer), surface(answer)]) {
      assert.equal(typeof read.ok, "boolean", JSON.stringify(answer));
      if (!read.ok) assert.match(read.text, /^[A-Z].*\.$/s);
    }
});

test("quotes become a grid: the nearest expiry first, strikes in order, null where nobody quoted", () => {
  const { data, format } = surface([{ days: 30, strike: 100, iv: 0.2 }, { days: 7, strike: 110, iv: 0.3 }, { days: 7, strike: "90", iv: "0.4" }, { days: 7, strike: 100, iv: 0 }, { days: 30, strike: 90, iv: null }]);
  assert.deepEqual(data.rows, ["7 days", "30 days"]);
  assert.deepEqual(data.cols, [90, 100, 110]);
  assert.deepEqual(data.z, [[0.4, null, 0.3], [null, 0.2, null]]);
  assert.equal(format, "share");
});

test("quotes: dates go by the calendar, other names stay as they came, and the last of two quotes stands", () => {
  const rows = (list) => surface(list.map((expiry) => ({ expiry, strike: 1, iv: 0.1 }))).data.rows;
  assert.deepEqual(rows(["2027-03-19", "2026-12-18", "2027-01-15"]), ["2026-12-18", "2027-01-15", "2027-03-19"]);
  assert.deepEqual(rows(["3M", "1M"]), ["3M", "1M"]);
  assert.deepEqual(surface([{ days: 1, strike: 1, iv: 0.1 }, { days: 1, strike: 1, iv: 0.2 }]).data.z, [[0.2]]);
  assert.deepEqual(surface([{ days: 1, strike: 1, iv: 0.1 }]).data.rows, ["1 day"]);
});

test("a grid: figures as text are read, short rows are filled with gaps, and wrong names are said", () => {
  const { data, format } = surface({ z: [["1", 2], [3]], rows: ["a", "b"], cols: ["x", "y"] });
  assert.deepEqual(data.z, [[1, 2], [3, null]]);
  assert.equal(format, "number");
  assert.match(surface({ z: [[1, 2]], cols: ["x"] }).text, /names do not match/);
  assert.match(surface({ z: Array.from({ length: 201 }, () => [1]) }).text, /201 rows by 1 columns/);
});

test("how a figure is written", () => {
  assert.equal(writer("share")(0.2456), "24.6%");
  assert.equal(writer("percent")(24.56), "24.6%");
  assert.equal(writer("number"), "number");
});

test("the intervals offered are the bars' own and longer ones", () => {
  const every = (ms, n = 50) => Array.from({ length: n }, (_, i) => i * ms);
  assert.deepEqual(intervalsFor(every(DAY)), ["1D", "1W", "1M"]);
  assert.equal(intervalsFor(every(60000))[0], "1");
  assert.deepEqual(intervalsFor(every(7 * DAY)), ["1W", "1M"]);
  assert.deepEqual(intervalsFor(prices(daily("ACME", NOW)).bars.t), ["1D", "1W", "1M"]); // weekends are no gaps to go by
  assert.deepEqual(intervalsFor(Array.from({ length: 24 }, (_, i) => Date.UTC(2025, i, 1))), []);
  assert.deepEqual(intervalsFor(every(7 * 60000)), []); // 7 minutes: nothing in the list can be made of them exactly
  assert.deepEqual(intervalsFor([5]), []);
});

test("an answer that goes on from the last one gives only the bars that are new or changed", () => {
  const read = (x) => prices(x).bars;
  const old = read(minutes(NOW)), next = read(minutes(NOW + 125000));
  assert.equal(goesOn(old, next).length, 3); // the minute under way, and two more
  assert.equal(goesOn(old, old).length, 1);
  const cut = (b, from) => Object.fromEntries("tohlcv".split("").map((k) => [k, b[k].slice(from)]));
  assert.equal(goesOn(old, cut(next, 10)).length, 3); // a window that slides
  assert.equal(goesOn(next, old), null); // it ends earlier
  const other = cut(next, 0);
  other.c[4] += 1;
  assert.equal(goesOn(old, other), null); // a price of the past was corrected
  assert.equal(goesOn(old, read(daily("ACME", NOW))), null);
  const mixed = cut(next, 0);
  mixed.t[old.t.length + 1] = mixed.t[0];
  assert.equal(goesOn(old, mixed), null);
});

test("a view at the newest bar follows the newest bar, another stays", () => {
  assert.deepEqual(moved({ from: 5, to: 10 }, 10, 13), { from: 8, to: 13 });
  assert.deepEqual(moved({ from: 5, to: 9 }, 10, 13), { from: 5, to: 9 });
  assert.deepEqual(moved({ from: 5, to: 10 }, 10, 8), { from: 5, to: 10 });
});

test("the example backend's answers can be drawn, and all of them say that they are made up", () => {
  for (const read of [prices(daily("ACME", NOW)), prices(daily("GLOBEX", NOW)), prices(minutes(NOW)), surface(quotes(true)), surface(quotes(false)), surface(grid())]) {
    assert.equal(read.ok, true);
    assert.equal(read.leftOut, 0);
    assert.match(read.name, /\(made up\)/);
  }
  assert.deepEqual(daily("ACME", NOW), daily("ACME", NOW));
  for (const bar of [...daily("ACME", NOW).bars, ...minutes(NOW).bars]) assert.ok(bar.high >= Math.max(bar.open, bar.close) && bar.low <= Math.min(bar.open, bar.close) && bar.low > 0, JSON.stringify(bar));
});
