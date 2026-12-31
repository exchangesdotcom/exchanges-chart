// The way to the window that makes videos of a chart (31 December 2026; docs/areas/charts/video.md; the window: src/chart-video.js). An
// add-on of the engine: the button "Save video" beside "Save picture", flat and in 3D, the choice of Picture or Video in the Share window, and
// handle.video(), which opens the window from code. options.video: false leaves all three out; so does a chart without the Share button.
// Plain ES5; nothing here touches window or document when the file is loaded.
//
// Who fetches the window and opens it, way(x, W, done(what went wrong, the window)):
//   the site's pages    evpWay(), by way of window.EXC and public/chartdoors.js. Their charts have this file in their second script (LATE_FILES in
//                       scripts/chart-late.mjs). scripts/build.mjs puts its words, evpWay() and evpSolid() into public/chartshare.js too, for the 3D
//                       charts of pages without /chart.js.
//   the widgets         window.EXVP, from public/embedchart.js
//   the library         evpAddon.way and evpAddon.ready(), from src/chart-lib-video.js
// Without any of them there is no button.
import { ecAddon } from "./chart-engine.js";

var EVP_WORDS = [
  ["vdTab", "Video", "one of two choices in the window that shares a chart: Picture or Video; keep short"],
  ["vdSave", "Save video", "button beside 'Save picture' on a chart: opens a window that makes a video of the chart"],
  ["vdWhat", "Picture or video", "accessible name of the pair of buttons Picture and Video in the window that shares a chart"],
  ["vdLoading", "Loading the video window.", "said to screen readers while the part that makes videos of a chart is being fetched"],
  ["vdFail", "The video window could not be loaded. Check the connection and try again.", "shown when the part that makes videos of a chart could not be fetched"]
];
// Fetches the window and opens it for x (evoOpen()): done("" or what went wrong).
function evpWay(x, W, done) {
  window.EXC.late("/chartdoors.js", "EXCD", function (D) {
    if (!D) { done(W.vdFail, null); return; }
    D.video(x, function (w) { done(w ? "" : W.vdFail, w); });
  });
}
// The Share window's choice for a 3D chart of its own, v (K.video in src/chart-share.js).
function evpSolid(v) {
  var W = window.EXCL ? window.EXCL.ec() : {};
  return { text: W.vdTab || "Video", label: W.vdWhat || "", open: function (back, done) { evpWay({ solid: v, back: back, picture: function () { if (window.EXC.chartShare) window.EXC.chartShare(v, back); } }, W, done); } };
}

var evpAddon = {
  name: "videodoor", way: null, ready: null,
  setup: function (h) { for (var k = 0; k < EVP_WORDS.length; k++) h.words.push(EVP_WORDS[k]); },
  make: function (ctx, handle) {
    var win = ctx.win, busy = false, open = null, btn = null, name = "", can = null, wide = null, gone = false;
    function W() { return ctx.W(); }
    function way() { return evpAddon.way ? (evpAddon.ready() ? evpAddon.way : null) : win.EXVP || (win.EXC && win.EXC.late ? evpWay : null); }
    function on() { return !!ctx.o().share && ctx.o().video !== false && !!ecAddon.of("share") && !!way(); }
    function wanted() {
      // Asked once: a browser that can make none is offered none.
      if (can === null) can = !!(win.VideoEncoder || (win.MediaRecorder && win.HTMLCanvasElement && win.HTMLCanvasElement.prototype.captureStream));
      // (A chart made of bricks has no bar for each time: nothing plays, and 3D does not show it.)
      return can && on() && ctx.D().n > 1 && (ctx.src().n === ctx.D().n || !!(handle.view3d && handle.view3d.isOpen()));
    }
    function go(back, done) {
      if (busy) return;
      busy = true;
      ctx.closeMenu(false);
      ctx.announce(W().vdLoading);
      if (back) ctx.attr(back, "aria-busy", "true");
      var A = ecAddon.of("share"), own = A.at(handle);
      way()({
        ctx: ctx, api: handle, own: { twin: own.twin, days: own.days, of: A.at }, frame: A,
        // The bars of minutes come from another source than the days, but for a coin's hours.
        credit: function (code) { var f = ctx.o().fetched || {}; return win.EXC && win.EXC.srcCredit && (f.session || +code < 60) ? win.EXC.srcCredit(f.session ? "minute" : "bars") : null; },
        back: back || btn, picture: function () { handle.share(); }, closed: function () { open = null; }
      }, W(), function (err, w) {
        busy = false;
        if (gone) { if (w) w.close(false); return; }
        if (back) ctx.attr(back, "aria-busy", null);
        open = w; name = ctx.chartName();
        if (err) { ctx.flash(err); ctx.announce(err); }
        if (done) done(err);
      });
    }
    handle.video = function () { if (wanted() && !open) go(null); return handle; };
    return {
      video: function () { return wanted() ? { text: W().vdTab, label: W().vdWhat, open: go } : null; },
      tail: function (g) {
        btn = null;
        if (!on()) return;
        ctx.icons.film = "M1.5 4.5h8.5v7H1.5zM10 7.2l4.5-2.4v6.4L10 8.8";
        btn = ctx.iconBtn(g, "film", W().vdSave, function () { go(btn); });
        btn.ec3d = true; // it works in 3D too
        ctx.attr(btn, "aria-haspopup", "dialog");
        ctx.TB().ax.push(btn);
      },
      more: function (box, sub, act) { if (btn && btn.hidden && wanted()) act(W().vdSave, null, function () { go(ctx.TB().more); }); },
      commands: function (add) { if (wanted()) add("video", W().cmdTools || W().cmdView, W().vdSave, function () { go(btn); }, { kw: "video|movie|film|mp4|reel" }); },
      // In 3D the button stands beside that chart's own "Save picture".
      refresh: function () {
        var V = handle.view3d && handle.view3d.isOpen() ? handle.view3d.chart() : null;
        if (btn) btn.disabled = !wanted();
        if (!V || V === wide || !wanted()) return;
        wide = V;
        V.setOptions({ video: { text: W().vdSave, fn: function (v, b) { go(b); } } });
      },
      // Another market in the same chart, by the page itself: what the window shows is no longer what lies under it.
      options: function (part) { if (open && "name" in part && ctx.chartName() !== name) open.close(false); },
      escape: function (t) { return !!open && !(open.box() && open.box().ov.contains(t)) && open.escape(); },
      close: function () { gone = true; if (open) open.close(false); }
    };
  }
};
ecAddon(evpAddon);

export { EVP_WORDS };
