// The module that FINOS Workspace loads into a widget's frame. The library stands before this code in the built file (build.mjs) and is there as
// a global. One module serves both widgets; the trait "meta" says which one this frame is.

import { priceDrawer } from "./price.js";
import { surfaceDrawer } from "./surface.js";
import { widget } from "./widget.js";

const DRAWERS = { price: priceDrawer, surface: surfaceDrawer };
let made = null;

export default {
  initialize() {
    return {
      async exportOptions() {
        return made?.shown()?.exports() ?? [];
      },
      async exportData(id) {
        return made?.shown()?.export(id) ?? null;
      },
    };
  },

  render({ model, el, signal, experimental }) {
    const library = globalThis.ExchangesChart;
    const id = model.get("meta")?.widgetId;
    if (!Object.hasOwn(DRAWERS, id)) throw new Error("This package has no widget of that name.");
    made = widget({ library, model, el, signal, experimental, drawer: DRAWERS[id](library) });
    signal.addEventListener("abort", () => {
      made = null;
    });
  },
};
