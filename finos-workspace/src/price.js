// The price chart. See widget.js for what each part is for.

import { bytesOf } from "./card.js";
import { goesOn, intervalsFor, moved, readPrices } from "./answers.js";
import { pricesCsv } from "./csv.js";

const MOST_MARKETS = 20; // of this many markets the drawings are kept

export const priceDrawer = (library) => ({
  row: "row",
  read: (answer) => readPrices(answer, library),

  make(box, first, look, saved, changed) {
    let now = first;
    let last = lastOf(first);
    let drawings = {}; // of the markets that are not on the chart now, by symbol
    const shelf = new Map(); // what the library itself keeps for the reader: the look, formulas and set-ups

    const options = (answer) => ({
      name: answer.name || "Prices",
      source: answer.source ?? null,
      timeZone: answer.timeZone ?? "UTC",
      session: answer.session ?? "",
      price: answer.decimals === undefined ? null : (value) => value.toFixed(answer.decimals),
      resolutions: intervalsFor(answer.bars.t),
    });

    fill(saved);
    const chart = library.create(box, {
      ...options(first),
      data: first.bars,
      type: first.chartType,
      indicators: first.indicators,
      theme: look,
      wheel: "ctrl",
      share: false,
      storage: {
        getItem: (key) => shelf.get(key) ?? null,
        setItem: (key, value) => {
          shelf.set(key, String(value));
          changed();
        },
        removeItem: (key) => {
          shelf.delete(key);
          changed();
        },
      },
    });
    if (saved) put(saved);
    const stops = [chart.on("state", changed), chart.on("appearance", changed)];

    function fill(from) {
      shelf.clear();
      for (const [key, value] of Object.entries(from?.shelf ?? {})) if (typeof value === "string") shelf.set(key, value);
      drawings = { ...(from?.drawings ?? {}) };
    }

    function put(from) {
      if (!from?.chart || typeof from.chart !== "object") return;
      let state = from.chart;
      if (state.span && from.last) state = { ...state, span: moved(state.span, from.last, last) };
      // Drawings belong to a market: those of another one are put away, not drawn over these prices.
      if ((from.symbol ?? "") !== now.symbol) {
        away(from.symbol ?? "", state.drawings);
        const { range, ...rest } = state;
        state = { ...rest, drawings: back(now.symbol) };
      }
      chart.setState(state);
    }

    function away(symbol, list) {
      delete drawings[symbol];
      if (Array.isArray(list) && list.length) drawings[symbol] = list;
      for (const old of Object.keys(drawings).slice(0, -MOST_MARKETS)) delete drawings[old];
    }
    function back(symbol) {
      const list = Object.hasOwn(drawings, symbol) ? drawings[symbol] : [];
      delete drawings[symbol];
      return Array.isArray(list) ? list : [];
    }

    return {
      update(answer) {
        const other = answer.symbol !== now.symbol;
        const before = now, lastBefore = last;
        now = answer;
        last = lastOf(answer);
        // Setting an option builds the row of buttons again and closes an open menu, so only what differs is set.
        const [was, is] = [options(before), options(answer)];
        const differs = Object.keys(is).filter((key) =>
          key === "price" ? before.decimals !== answer.decimals : JSON.stringify(was[key]) !== JSON.stringify(is[key]),
        );
        if (differs.length) chart.setOptions(Object.fromEntries(differs.map((key) => [key, is[key]])));

        const more = other ? null : goesOn(before.bars, answer.bars);
        if (more) {
          for (const bar of more) chart.update(bar);
          return;
        }
        // Another history. setData() shows all of it, whatever part was in view: the reader's part is put back.
        const { span } = chart.getState();
        if (other) away(before.symbol, chart.getDrawings());
        chart.setData(answer.bars);
        if (other) {
          chart.setDrawings(back(answer.symbol));
          chart.setPriceRange(null);
        }
        if (!span) return;
        const view = moved(span, lastBefore, last);
        if (view.from < last && view.to > answer.bars.t.reduce((a, b) => Math.min(a, b))) chart.setSpan(view.from, view.to);
      },
      theme: (next) => chart.setTheme(next),
      state: () => ({
        v: 1,
        symbol: now.symbol,
        last,
        chart: chart.getState(),
        ...(Object.keys(drawings).length ? { drawings } : {}),
        ...(shelf.size ? { shelf: Object.fromEntries(shelf) } : {}),
      }),
      restore(from) {
        fill(from);
        put(from);
      },
      exports: () => [
        { id: "picture", label: "Picture (PNG)", extension: "png", mime: "image/png" },
        { id: "rows", label: "Prices (CSV)", extension: "csv", mime: "text/csv" },
      ],
      export(id) {
        if (id === "picture") return bytesOf(chart.toPNG());
        return id === "rows" ? pricesCsv(chart.getData()) : null;
      },
      destroy() {
        for (const stop of stops) stop();
        chart.destroy();
      },
    };
  },
});

const lastOf = (answer) => answer.bars.t.reduce((a, b) => Math.max(a, b), -Infinity);
