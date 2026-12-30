// The 2D / 3D toggle of the price charts (22 December 2026; since 30 December 2026 a sliding one at the foot of the chart). An add-on of the
// engine (ecAddon; "Add-ons" in src/chart-engine.js, section 18) that every chart of the site has: scripts/build.mjs puts it in public/chart.js. The
// 3D view itself is a file of its own (src/chart-view3d.js, public/chartview3d.js, on top of public/chart3d.js), fetched
// only when it is wanted (a press here, or a page of the site whose charts open in 3D: src/chart-open3d.js), so that a page whose charts stay 2D loads no more.
// A page hands in options.view3d = function (done) { ... done(addon or null) }. Without it a chart shows the toggle only
// when it has the 3D view already, as in the developers' library: its 3D file holds both (src/chart-lib-3d.js), and in the whole library
// src/chart-lib-open3d.js stands in for the view until that file has come. view3d: false leaves the toggle out there, and so does toolbar: false.
// The toggle stands in the row of the dates, under the price scale: EVD_WIDE px wide (.ec-v3-btn in public/chart.css), which the engine keeps free
// of dates (L.end). The 3D view lies over the chart and leaves the same place, so it never moves. It is one element for the life of the chart,
// so that the focus stays on it and its knob slides.
// Plain ES5 like the engine; nothing here touches window or document when the file is loaded.

import { ecAddon } from "./chart-engine.js";

var EVD_WORDS = [
  ["v3On", "3D", "right end of the toggle at the foot of a price chart: the chart in three dimensions. Two or three characters, as people write it in your language"],
  ["v3OnTip", "See this chart in 3D", "name and tooltip of the 2D / 3D toggle at the foot of a price chart, a switch that is on in 3D"],
  ["v3Off", "2D", "left end of the same toggle: the usual flat chart. Two or three characters"],
  ["v3OffTip", "Back to the 2D chart", "tooltip of the same toggle while the chart is shown in 3D"],
  ["v3Loading", "Loading the 3D view.", "said while the 3D view's file is being fetched"],
  ["v3Fail", "The 3D view could not be loaded. Check the connection and try again.", "shown when the 3D view's file could not be fetched"]
];
var EVD_WIDE = 100;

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
    // One switch for a screen reader: its name stays, its state says which view is on. Both words are in the name, for who presses by voice.
    function say() {
      if (!btn) return;
      var W = ctx.W(), on = isOn();
      btn.childNodes[0].textContent = W.v3Off;
      btn.childNodes[2].textContent = W.v3On;
      btn.title = on ? W.v3OffTip : W.v3OnTip;
      btn.disabled = !ctx.D().n;
      ctx.attr(btn, "aria-label", W.v3Off + " " + W.v3On + ", " + W.v3OnTip);
      ctx.attr(btn, "aria-checked", on);
    }
    // What the pointer does on the toggle is not the chart's, which lies under it.
    function own(e) { e.stopPropagation(); ctx.hideCross(); }
    function put() {
      var yes = wanted() && ctx.o().toolbar !== false;
      if (yes && !btn) {
        btn = ctx.mk("button", "ec-v3-btn", ctx.stage);
        btn.type = "button";
        ctx.attr(btn, "role", "switch");
        ctx.mk("span", "", btn); ctx.mk("i", "", btn); ctx.mk("span", "", btn);
        ctx.on(btn, "click", press);
        ["pointerdown", "pointermove", "dblclick", "wheel"].forEach(function (n) { ctx.on(btn, n, own); });
      } else if (!yes && btn) { ctx.stage.removeChild(btn); btn = null; }
      ctx.L().end = btn ? EVD_WIDE : 0;
      say();
    }
    return {
      toolbar: put, options: put, refresh: say,
      commands: function (add) { if (wanted()) add("view3d", isOn() ? ctx.W().v3OffTip : ctx.W().v3OnTip, "", press, { kw: "3d|2d" }); }
    };
  }
});

export { EVD_WORDS };
