// Whether a price chart that opens by itself opens in 3D or flat (29 December 2026; docs/areas/charts/opens-3d.md, "What opens flat").
// The one place where this is decided, for the site's charts and the widgets (src/chart-open3d.js) and for the developers' library, which
// asks before it fetches its 3D file (src/chart-lib-open3d.js). Plain ES5; nothing here touches window or document when the file is loaded.
//
// Flat: a chart set to something that the 3D view does not show. That is another type than candles, hollow candles or bars (for closes
// alone: than those, a line or an area), a scale of logarithms or percent, a replay, a strategy test; and a chart with which one trades (the
// trading add-on with a broker): an order is dragged, and the menu of the right click opens, on the flat chart alone. The one line on
// trades is all there is of that rule; a chart that only shows orders is not meant.
// lib: true in the library, where a page's developer put these there to be seen: code that draws (attach(), a series of the type
// "custom"), shaded spans of time (setRanges()), a price scale set from code or by hand, company events; and in the library and the widgets a
// chart whose drawing is under 260 by 220 px: the 3D view's own row of buttons and its least height leave no room there for the dates and the
// mark (public/embedchart.js has the two figures again, so that a small frame fetches nothing).
function eoFits(ctx, handle, lib) {
  var o = ctx.o(), t = o.type, S = ctx.src(), p = ctx.panes()[0], w = ctx.stage.clientWidth, h = ctx.stage.clientHeight;
  if (t && ["candles", "hollow", "bars"].indexOf(t) < 0 && (S.hasOHLC || (t !== "line" && t !== "area"))) return false;
  if (ctx.ask("trades").length) return false;
  if (ctx.ownScale() !== "normal" || ctx.replayOn() || (handle.lab && handle.lab.isOpen())) return false;
  if (lib && ((w && w < 260) || (h && h < 220))) return false;
  return !lib || !(ctx.ask("only2d").length || ctx.page().ranges.length || (p && p.auto === false) || o.events);
}

export { eoFits };
