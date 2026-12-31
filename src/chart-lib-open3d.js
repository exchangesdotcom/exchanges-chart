// How a chart of the free library opens: in 3D, wherever the 3D view can be had (29 December 2026, the owner's wish;
// docs/areas/charts/opens-3d.md, "The free library"). An add-on that every chart of the whole library has, and every chart made after the 3D file on
// the core build: scripts/lib-build.mjs puts this file into the whole library (WHOLE) and into the 3D file. Plain ES5; at load it reads
// document.currentScript, where there is a document, and nothing else.
//
//   options.view3d     left out: the chart opens in 3D and has its button; "flat": it opens flat and has the button; false: flat, no button
//   chart.view3d(x)    what the page's code asks for wins, before and after the 3D file has come: until then this file stands in for the
//                      view (handle.view3d) and keeps what was asked
//   the 3D file        the whole library fetches it, once for all charts, from the folder that the library itself came from: a script beside
//                      exchanges-chart(.min).js, or in the module an import() of the .mjs (eldAddon.fetch, which the build writes).
//                      Where the folder is not known (a copy in a bundle, another name, a script without an address) nothing is asked for,
//                      and the chart is flat without a button, as the whole library was until 1.16.
//                      A page's nonce goes along; so does the file's sha384 (eldAddon.sri, from the build) where the library's own
//                      tag has an integrity attribute.
//                      The video file comes the same way (eldAddon.load("video", done), for src/chart-lib-video-door.js), at the first press.
//   when               once the chart has its prices and is within 200 px of the screen, and only if eoFits() says that 3D shows it.
//                      Nothing is said when it does not come; a press on the button says it.
//   states             chart.getState() keeps what was chosen, by a press or from code: "flat" or the picture, as extra.in3d. A chart that
//                      only opened by itself keeps nothing, and a state without it changes nothing. Nothing is kept in the browser.

import { ecAddon } from "./chart-engine.js";
import { eoFits } from "./chart-fits3d.js";

// The library's own tag, while it runs.
var eldTag = typeof document !== "undefined" && document.currentScript || null, eldFrom = eldTag && /^([^?#]*\/)exchanges-chart(?:\.min)?\.js(?:[?#]|$)/.exec(eldTag.src || "");
var eldWait = {};
function eldHas() { return ecAddon.of("view3d"); }
// Whether the 3D file can be fetched: a script finds the library as window.ExchangesChart, so it has to be this one.
function eldCan() {
  if (eldAddon.fetch) return true;
  try { return !!eldFrom && self.ExchangesChart.hooks.mod["chart-engine.js"].ecAddon === ecAddon; } catch (e) { return false; }
}
// name: "3d" or "video"; done(): the file has run, or did not come. One request for all charts; one that failed is made again only for another press.
function eldLoad(name, done) {
  if (eldWait[name]) { eldWait[name].push(done); return; }
  eldWait[name] = [done];
  function end() { var l = eldWait[name], k; eldWait[name] = null; for (k = 0; k < l.length; k++) l[k](); }
  if (eldAddon.fetch) { eldAddon.fetch(name).then(end, end); return; }
  var s = document.createElement("script"), nonce;
  s.charset = "utf-8"; // on a page that names no character set
  s.onload = end;
  s.onerror = function () { if (s.parentNode) s.parentNode.removeChild(s); end(); };
  try {
    // The nonce of the library's tag, or of the page's option nonce, which its stylesheet carries (eclPageCss()).
    nonce = eldTag.nonce || (document.getElementById("exchanges-chart-css") || {}).nonce;
    if (nonce) s.setAttribute("nonce", nonce);
    if (eldTag.integrity && eldAddon.sri) { s.integrity = eldAddon.sri[name]; s.crossOrigin = eldTag.crossOrigin || "anonymous"; } else if (eldTag.crossOrigin) s.crossOrigin = eldTag.crossOrigin;
    s.src = eldFrom[1] + "exchanges-chart." + name + ".min.js";
    document.head.appendChild(s);
  } catch (e) { end(); }
}

var eldTried = false; // it did not come: only a press or the page's code asks again
var eldAddon = {
  name: "in3d", fetch: null, sri: null, can: eldCan, load: eldLoad,
  make: function (ctx, handle) {
    // want: "" to open by itself, "flat", or the picture asked for; chosen: by a press or from code.
    var was = ctx.o().view3d === false || ctx.o().view3d === "flat" ? ctx.o().view3d : null, want = was === false || was === "flat" ? "flat" : "", chosen = false, begun = false, busy = false, pressed = false, gone = false, io = null, timer = 0;
    function V() { return handle.view3d !== mine && handle.view3d; }
    // The view on this chart, with its words, once the file has run.
    function take() { if (!V() && eldHas()) { handle.use(ecAddon.of("lib3d")).use(eldHas()); ctx.refreshToolbar(); } return V(); }
    function mark(on) { var b = ctx.stage.querySelector && ctx.stage.querySelector(".ec-v3-btn"); if (b) ctx.attr(b, "aria-busy", on ? "true" : null); }
    // Opens what is wanted as soon as the file is there; press: a person waits for it, and is told.
    function fetch(press) {
      if (press && !pressed) { pressed = true; ctx.announce(ctx.W().v3Loading); mark(true); }
      if (busy) return;
      busy = true;
      eldLoad("3d", function () {
        var p = pressed;
        busy = pressed = false;
        if (gone) return;
        mark(false);
        if (take()) { go(); return; }
        eldTried = true;
        if (p) { want = "flat"; chosen = false; ctx.flash(ctx.W().v3Fail); ctx.announce(ctx.W().v3Fail); } else if (want && want !== "flat" && ctx.win.console) ctx.win.console.warn("ExchangesChart: exchanges-chart.3d could not be loaded, so the chart stays flat");
      });
    }
    // By itself: when there are prices, the chart is near the screen and 3D shows what it holds.
    function go() {
      if (want === "flat" || gone) return;
      if (want) { V().open(want); return; }
      if (V().isOpen() || !ctx.D().n || !eoFits(ctx, handle, true)) return;
      if (eldHas().start) eldHas().start(handle, {});
    }
    function look() {
      timer = 0;
      if (gone || begun || want || !ctx.D().n || !(eldHas() || (eldCan() && !eldTried))) return;
      begun = true; // (one that opens flat for what it holds is not turned later either)
      if (!eoFits(ctx, handle, true)) return;
      function near() { if (gone || want || !eoFits(ctx, handle, true)) return; if (take()) go(); else fetch(false); }
      var IO = ctx.win.IntersectionObserver;
      if (!IO) { near(); return; }
      io = new IO(function (l) { for (var k = 0; k < l.length; k++) if (l[k].isIntersecting) { io.disconnect(); near(); return; } }, { rootMargin: "200px 0px" });
      io.observe(ctx.root);
    }
    // After what the page's code is doing now: what it still asks for or puts on the chart counts.
    function soon() { if (!begun && !want && !timer) timer = ctx.later(look, 0); }
    // The view until the real one is there.
    var mine = {
      open: function (x, press) { want = x === "compare" || x === "volume" ? x : "price"; chosen = true; if (take()) go(); else fetch(press); },
      close: function () { want = "flat"; chosen = true; }, toggle: function () { mine.open("", true); }, isOpen: function () { return false; }, view: function () { return "price"; }, chart: function () { return null; }
    };
    if (!eldHas() && eldCan()) handle.view3d = mine;
    function show(x) { var v = handle.view3d; if (v) { if (x === "flat") v.close(); else v.open(x); } }
    return {
      data: soon,
      // Another answer from the page: it counts at once. The same one again changes nothing, whatever the reader did since.
      options: function (p) {
        var v = p.view3d === false || p.view3d === "flat" ? p.view3d : null;
        if (!("view3d" in p) || v === was) return;
        was = v;
        if (was === false || was === "flat") show("flat"); else if (V()) { if (!V().isOpen() && ctx.D().n && eoFits(ctx, handle, true)) V().open(); } else { want = ""; chosen = begun = false; soon(); }
      },
      state: function () { var v = V(); return v && v.isOpen() ? (v.auto ? null : v.view()) : v && handle.flat3 ? "flat" : !v && chosen ? want : null; },
      setState: function (x) { if (was !== false && (x === "flat" || x === "price" || x === "compare" || x === "volume")) show(x); },
      // What getState() gives has changed: a page that keeps a chart's state is told so (src/chart-share.js).
      event: function (name) { if (name === "view3d" && handle.getState && !(V() && V().auto)) ctx.later(function () { if (!gone) ctx.emit("state"); }, 250); },
      close: function () { gone = true; if (io) io.disconnect(); }
    };
  }
};
ecAddon(eldAddon);

export { eldAddon };
