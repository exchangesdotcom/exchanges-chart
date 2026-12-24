import type { Bar } from "exchanges-chart";

// Made-up daily prices, so that there is something to see. Put your own in their place:
// a list of { time, open, high, low, close, volume }, the time in Unix milliseconds.
function made(days: number): Bar[] {
  const day = 86400000, start = Math.floor(Date.now() / day) * day - days * day, list: Bar[] = [];
  let price = 100;
  for (let i = 0; i < days; i++) {
    const open = price, close = open * (1 + (Math.random() - 0.48) * 0.03);
    const high = Math.max(open, close) * (1 + Math.random() * 0.01), low = Math.min(open, close) * (1 - Math.random() * 0.01);
    list.push({ time: start + i * day, open, high, low, close, volume: Math.round(1e6 * (0.5 + Math.random())) });
    price = close;
  }
  return list;
}

export const bars = made(400);
