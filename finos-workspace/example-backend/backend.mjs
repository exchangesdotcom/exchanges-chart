// A small backend for both widgets, with made-up prices and quotes. It needs Node and nothing else:
//
//   node example-backend/backend.mjs            http://localhost:7801
//   PORT=9000 HOST=0.0.0.0 node example-backend/backend.mjs
//
// /widgets.json names the widgets, and each endpoint answers one of them.

import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

const DAY = 86400000, MINUTE = 60000;
const CATEGORY = "ExchangesChart example";
const cents = (x) => Math.round(x * 100) / 100;

const MARKETS = {
  ACME: { name: "Acme (made up)", seed: 7, start: 100 },
  GLOBEX: { name: "Globex (made up)", seed: 21, start: 42 },
};

const market = { paramName: "symbol", type: "text", label: "Market", description: "Which made-up market to show", value: "ACME", options: Object.entries(MARKETS).map(([value, { name }]) => ({ label: name, value })) };
const gaps = { paramName: "gaps", type: "boolean", label: "Leave quotes out", description: "Leaves out the quotes far from the price, as a real market does", value: true };

export const WIDGETS = {
  made_up_daily: { name: "Daily prices (made up)", description: "Made-up daily prices since January 2025", category: CATEGORY, type: "exchanges-price", endpoint: "/daily", params: [market], gridData: { w: 24, h: 16 } },
  made_up_minutes: { name: "Minute prices (made up)", description: "Made-up minute prices that move every five seconds", category: CATEGORY, type: "exchanges-price", endpoint: "/minutes", refetchInterval: 5000, gridData: { w: 24, h: 16 } },
  made_up_volatility: { name: "Implied volatility (made up)", description: "Made-up option quotes by strike and expiry, as a surface", category: CATEGORY, type: "exchanges-surface", endpoint: "/quotes", params: [gaps], gridData: { w: 20, h: 16 } },
  made_up_grid: { name: "Monthly returns (made up)", description: "A grid of made-up figures, as bars", category: CATEGORY, type: "exchanges-surface", endpoint: "/grid", gridData: { w: 20, h: 16 } },
};

// The same numbers for the same seed.
function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function walk({ seed, start, times, move, size }) {
  const next = random(seed);
  let close = start;
  return times.map((time) => {
    const open = close;
    close = cents(open * (1 + (next() - 0.485) * move));
    const reach = open * move * 0.35;
    return {
      time,
      open,
      high: cents(Math.max(open, close) + next() * reach),
      low: cents(Math.min(open, close) - next() * reach),
      close,
      volume: Math.round(size * (0.5 + next())),
    };
  });
}

export function daily(symbol, now = Date.now()) {
  const { name, seed, start } = MARKETS[symbol] ?? MARKETS.ACME;
  const today = Math.floor(now / DAY) * DAY;
  const times = [];
  for (let day = Date.UTC(2025, 0, 1); day <= today; day += DAY) if (new Date(day).getUTCDay() % 6) times.push(new Date(day).toISOString().slice(0, 10));
  return { symbol: MARKETS[symbol] ? symbol : "ACME", name, source: "Made-up prices", indicators: [{ type: "sma", n: 50 }], bars: walk({ seed, start, times, move: 0.034, size: 900000 }) };
}

export function minutes(now = Date.now()) {
  const first = Math.floor(now / DAY) * DAY - DAY;
  const times = [];
  for (let time = first; time <= now; time += MINUTE) times.push(time);
  const bars = walk({ seed: 3, start: 250, times, move: 0.0012, size: 4000 });
  // The minute under way: as much of its bar as has passed.
  const last = bars.at(-1), passed = (now % MINUTE) / MINUTE;
  last.close = cents(last.open + (last.close - last.open) * passed + Math.sin(now / 7000) * 0.05);
  last.high = Math.max(last.open, last.close);
  last.low = Math.min(last.open, last.close);
  last.volume = Math.round(last.volume * passed);
  return { symbol: "INITECH", name: "Initech, minutes (made up)", source: "Made-up prices", decimals: 2, bars };
}

// A smile that is steep for near expiries and flatter for far ones. iv is a share: 0.24 is 24%.
export function quotes(withGaps) {
  const list = [];
  for (const days of [7, 14, 30, 60, 90, 180, 365])
    for (let strike = 70; strike <= 130; strike += 2.5) {
      if (withGaps && Math.abs(strike - 100) > 12 + days / 7) continue;
      const m = Math.log(strike / 100) / Math.sqrt(days / 365 + 0.08);
      list.push({ days, strike, iv: Number((0.2 - 0.05 * m + 0.11 * m * m).toFixed(4)) });
    }
  return { name: "Implied volatility (made up)", format: "share", source: "Made-up quotes", quotes: list };
}

export function grid() {
  const next = random(11);
  const cols = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const rows = ["2022", "2023", "2024", "2025"];
  return { name: "Monthly returns (made up)", format: "percent", base: 0, mode: "bars", source: "Made-up figures", rowName: "Year", colName: "Month", rows, cols, z: rows.map(() => cols.map(() => cents((next() - 0.45) * 12))) };
}

export function answer(address) {
  const { pathname, searchParams } = new URL(address, "http://localhost");
  switch (pathname) {
    case "/widgets.json": return WIDGETS;
    case "/daily": return daily(searchParams.get("symbol") ?? "ACME");
    case "/minutes": return minutes();
    case "/quotes": return quotes(searchParams.get("gaps") !== "false");
    case "/grid": return grid();
    default: return null;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const port = Number(process.env.PORT ?? 7801), host = process.env.HOST ?? "127.0.0.1";
  createServer((request, response) => {
    const body = request.method === "GET" ? answer(request.url) : null;
    response.writeHead(body ? 200 : 404, { "content-type": "application/json" });
    response.end(JSON.stringify(body ?? { detail: "There is nothing at this address." }));
  }).listen(port, host, () => console.log(`Made-up prices and quotes at http://${host}:${port}`));
}
