// The 2D / 3D button of the price charts (22 December 2026). An add-on of the engine (ecAddon; "Add-ons" in
// src/chart-engine.js, section 18) that every chart of the site has: scripts/build.mjs puts it in public/chart.js. The
// 3D view itself is a file of its own (src/chart-view3d.js, public/chartview3d.js, on top of public/chart3d.js), fetched
// only when it is wanted (a press here, or a page of the site whose charts open in 3D: src/chart-open3d.js), so that a page whose charts stay 2D loads no more.
// A page hands in options.view3d = function (done) { ... done(addon or null) }. Without it a chart shows the button only
// when it has the 3D view already, as in the developers' library: its 3D file holds both (src/chart-lib-3d.js), and in the whole library
// src/chart-lib-open3d.js stands in for the view until that file has come. view3d: false leaves the button out there. The button stands in a group of its own that the toolbar never puts away, on a phone either: it is the one way there.
// Plain ES5 like the engine; nothing here touches window or document when the file is loaded.

import { ecAddon } from "./chart-engine.js";

var EVD_WORDS = [
  ["v3On", "3D", "button above a price chart: show the chart in three dimensions. Two or three characters, as people write it in your language"],
  ["v3OnTip", "See this chart in 3D", "tooltip of the 3D button above a price chart"],
  ["v3Off", "2D", "the same button while the chart is shown in 3D: back to the usual flat chart. Two or three characters"],
  ["v3OffTip", "Back to the 2D chart", "tooltip of the 2D button above a price chart"],
  ["v3Loading", "Loading the 3D view.", "said while the 3D view's file is being fetched"],
  ["v3Fail", "The 3D view could not be loaded. Check the connection and try again.", "shown when the 3D view's file could not be fetched"]
];

ecAddon({
  name: "view3ddoor",
  setup: function (h) { for (var k = 0; k < EVD_WORDS.length; k++) h.words.push(EVD_WORDS[k]); },
  make: function (ctx, handle) {
    var busy = false, btn = null;
    function wanted() { var v = ctx.o().view3d; return typeof v === "function" || (v !== false && !!handle.view3d); }
    function isOn() { return !!(handle.view3d && handle.view3d.isOpen()); }
    function press() {
      if (handle.view3d) { handle.view3d.toggle(); return; }
      if (busy || !wanted()) return;
      busy = true;
      if (btn) ctx.attr(btn, "aria-busy", "true");
      ctx.announce(ctx.W().v3Loading);
      var answered = false;
      function done(addon) {
        if (answered) return;
        answered = true;
        busy = false;
        if (btn) ctx.attr(btn, "aria-busy", null);
        if (addon && typeof addon.make === "function") handle.use(addon);
        if (handle.view3d) handle.view3d.open();
        else { ctx.flash(ctx.W().v3Fail); ctx.announce(ctx.W().v3Fail); }
      }
      try { ctx.o().view3d(done); } catch (e) { done(null); }
    }
    // The words say where the button leads: 3D from the flat chart, 2D from the 3D one.
    function say() {
      if (!btn) return;
      var W = ctx.W(), on = isOn(), text = on ? W.v3Off : W.v3On, tip = on ? W.v3OffTip : W.v3OnTip;
      if (btn.firstChild && btn.firstChild.textContent !== text) btn.firstChild.textContent = text;
      btn.title = tip;
      ctx.attr(btn, "aria-label", text + ", " + tip);
    }
    return {
      toolbar: function () {
        btn = null;
        if (!wanted()) return;
        var g = ctx.mk("div", "ec-tb-group ec-v3-g", null), type = ctx.TB().type;
        ctx.bar.insertBefore(g, type ? type.parentNode : null);
        btn = ctx.btn(g, "ec-v3-btn", ctx.W().v3On, ctx.W().v3OnTip, press);
        if (busy) ctx.attr(btn, "aria-busy", "true");
        say();
      },
      refresh: say,
      commands: function (add) { if (wanted()) add("view3d", isOn() ? ctx.W().v3OffTip : ctx.W().v3OnTip, "", press, { kw: "3d|2d" }); }
    };
  }
});

export { EVD_WORDS };
