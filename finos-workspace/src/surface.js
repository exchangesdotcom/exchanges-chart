// The 3D surface. See widget.js for what each part is for.

import { bytesOf } from "./card.js";
import { readSurface, writer } from "./answers.js";
import { surfaceCsv } from "./csv.js";

const TURNS = ["pointerup", "keyup", "wheel", "click"];

export const surfaceDrawer = (library) => ({
  row: "quote",
  read: (answer) => readSurface(answer, library),

  make(box, first, look, saved, changed) {
    let now = first;
    let mode, autoRotate = false; // what the reader chose
    const chosen = (from) => {
      mode = ["surface", "bars"].includes(from?.mode) ? from.mode : undefined;
      autoRotate = from?.autoRotate === true;
    };
    chosen(saved);

    const options = (answer) => ({
      title: answer.name || "Surface",
      base: answer.base,
      format: writer(answer.format),
      mode: mode ?? answer.mode ?? "surface",
      source: answer.source ?? null,
    });
    const chart = library.surface(box, {
      ...options(first),
      data: first.data,
      theme: look,
      autoRotate,
      shades: "strong", // little shadow, so that a face has the colour that its figure has in the key
      wheel: "ctrl",
      share: false,
    });
    const turn = (view) => {
      const good = Object.entries(view ?? {}).filter(([key, value]) => ["yaw", "pitch", "zoom"].includes(key) && Number.isFinite(value));
      if (good.length) chart.setView(Object.fromEntries(good));
    };
    turn(saved?.view);

    const stop = chart.on("options", (change) => {
      if (change.mode) mode = change.mode;
      if ("autoRotate" in change) autoRotate = change.autoRotate === true;
      changed();
    });
    // The library says nothing when the view is turned, so the hands that turn it are watched.
    for (const sign of TURNS) box.addEventListener(sign, changed, { passive: true });

    return {
      update(answer) {
        const [was, is] = [options(now), options(answer)];
        const differs = Object.keys(is).filter((key) =>
          key === "format" ? now.format !== answer.format : JSON.stringify(was[key]) !== JSON.stringify(is[key]),
        );
        now = answer;
        chart.setOptions({ ...Object.fromEntries(differs.map((key) => [key, is[key]])), data: answer.data });
      },
      theme: (next) => chart.setTheme(next),
      state() {
        const { yaw, pitch, zoom } = chart.getView();
        // While it turns by itself the angle says nothing about what the reader wants.
        return { v: 1, ...(mode ? { mode } : {}), ...(autoRotate ? { autoRotate } : { view: { yaw, pitch, zoom } }) };
      },
      restore(from) {
        chosen(from);
        chart.setOptions({ mode: mode ?? now.mode ?? "surface", autoRotate });
        turn(from?.view);
      },
      exports: () => [
        { id: "picture", label: "Picture (PNG)", extension: "png", mime: "image/png" },
        { id: "rows", label: "Figures (CSV)", extension: "csv", mime: "text/csv" },
      ],
      export(id) {
        if (id === "picture") return bytesOf(chart.toPNG());
        return id === "rows" ? surfaceCsv(now.data) : null;
      },
      destroy() {
        stop();
        for (const sign of TURNS) box.removeEventListener(sign, changed);
        chart.destroy();
      },
    };
  },
});
