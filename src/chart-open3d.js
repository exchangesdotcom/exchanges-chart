// The site's price charts open in 3D (29 December 2026, the owner's wish; docs/areas/charts/opens-3d.md). What the pages of
// exchanges.com add to a price chart's 3D view (src/chart-view3d.js, which knows nothing of this): a chart that turns to 3D by
// itself and quietly, the reader's choice of 2D or 3D, and what a button does that works on the flat chart alone.
// scripts/build.mjs puts this file into public/chartview3d.js; public/chartdoors.js (open3d()) and public/embedchart.js, for the widgets,
// fetch that and call eoStart(). The developers' library has it in its 3D file, and src/chart-lib-open3d.js decides there when a chart turns.
//
//   eoAddon          the 3D view as an add-on, in place of evAddon. eoAddon.keep(on) is told what a press of the 2D / 3D button
//                    chose; without an argument it answers whether the reader has charts in 3D. eoAddon.lib: true in the library
//                    and the widgets (eoFits(); the volume under the candles is the site's alone). eoAddon.sharer: a function that gives the share add-on (src/chart-share.js) or null; with it toPNG(), picture()
//                    and the Share window give the picture that is seen, and { flat: true } asks for the flat one. The library and the widgets have it.
//   eoStart(c, x)    turns chart c to 3D as soon as nobody is using it. x: { now: true for at once and without the fade (a chart
//                    made anew that was in 3D), view: the picture }.
//   c.flat3          true once the reader has left the 3D view of this chart in any way, false while it is shown: a page that
//                    makes the chart anew leaves it as it was.
//
// Plain ES5 like the engine; nothing here touches window or document when the file is loaded.

import { evAddon } from "./chart-view3d.js";
import { eoFits } from "./chart-fits3d.js";

var eoAddon = {
  name: "view3d",
  keep: null, lib: false, sharer: null, start: eoStart,
  setup: function (h) { evAddon.setup(h); },
  make: function (ctx, handle) {
    var a = evAddon.make(ctx, handle), V = handle.view3d, refresh = a.refresh, close = a.close, event = a.event, open = V.open, rest = [], gone = false, type, scale;
    // V.auto: it opened by itself and nobody has asked for it since, so it goes when the chart comes to hold what opens flat.
    V.auto = false;
    V._foot = !eoAddon.lib;
    // handle.flat3 also when it is told to stay flat before it has opened: what the page's code asks for wins over eoStart().
    V.open = function (x, auto) { V.auto = auto === true; open(x); };
    var shut = V.close;
    V.close = function () { handle.flat3 = true; shut(); };
    if (eoAddon.sharer) eoPictures(ctx, handle, V);
    function flat() { if (V.isOpen()) V.close(); }
    // The button is the reader's choice for the whole site; Escape and a resting button concern this chart alone.
    V.toggle = function () {
      if (eoAddon.keep) eoAddon.keep(!V.isOpen());
      if (V.isOpen()) V.close(); else V.open();
    };
    handle.on("view3d", function (x) { if (!gone) handle.flat3 = !x.view; type = ctx.o().type; scale = ctx.ownScale(); });
    // The buttons that rest in 3D stay in use: a press leads to the flat chart and does there what it says. Save alone keeps to
    // the picture that is seen.
    a.refresh = function () {
      var L = ctx.TB().items, on = [], k;
      for (k = 0; k < L.length; k++) if (!L[k].disabled) on.push(L[k]);
      for (k = 0; ctx.TB().ax && k < ctx.TB().ax.length; k++) if (/\becp-sym\b/.test(ctx.TB().ax[k].className)) ctx.TB().ax[k].ec3d = true; // the search for a symbol works in 3D
      refresh();
      rest = [];
      for (k = 0; k < on.length; k++) if (on[k].disabled) { on[k].disabled = false; rest.push(on[k]); }
    };
    function pressed(b, e) {
      if (b === ctx.TB().save) {
        var P = V.chart()._parts, l = P.root.getElementsByTagName("button"), k;
        for (k = 0; k < l.length; k++) if (l[k].textContent === P.W().save) { e.stopPropagation(); e.preventDefault(); ctx.closeMenu(true); l[k].click(); return; }
      }
      flat();
    }
    function up(n, is) { for (; n && n !== ctx.root; n = n.parentNode) if (is(n)) return n; return null; }
    ctx.on(ctx.root, "click", function (e) {
      if (!V.isOpen()) return;
      var b = up(e.target, function (n) { return rest.indexOf(n) >= 0; }), m = ctx.openMenu(), TB = ctx.TB(), W = ctx.W(), k, text, X;
      if (b) { pressed(b, e); return; }
      // The same by way of the "more" menu, which names them in words of its own.
      b = m && m.btn === TB.more && up(e.target, function (n) { return n.getAttribute && n.getAttribute("data-ec-item"); });
      if (!b) return;
      text = b.firstChild ? b.firstChild.textContent : "";
      X = [["type", "typeTip"], ["ind", "indicators"], ["replay", "rfReplay"], ["log", "logTip"], ["pct", "pctTip"], ["auto", "autoTip"], ["reset", "rfReset"], ["save", "save"]];
      for (k = 0; k < X.length; k++) if (rest.indexOf(TB[X[k][0]]) >= 0 && W[X[k][1]] === text) { pressed(TB[X[k][0]], e); return; }
      for (k = 0; k < rest.length; k++) if (rest[k].textContent === text || rest[k].title === text) { pressed(rest[k], e); return; }
    }, true);
    // Another type or scale by way of the list of actions, undo or a sentence.
    a.event = function (name, x, y) {
      if (event) event(name, x, y);
      if (name === "options" && V.isOpen() && (ctx.o().type !== type || ctx.ownScale() !== scale)) { type = ctx.o().type; scale = ctx.ownScale(); if (!eoFits(ctx, handle, eoAddon.lib)) ctx.later(flat, 0); }
    };
    // The flat chart goes on underneath: whenever it is drawn anew, a chart that turned by itself is asked again whether 3D shows all of it.
    a.under = function () {
      if (!V.auto) return;
      if (!eoFits(ctx, handle, eoAddon.lib)) ctx.later(function () { if (V.auto) flat(); }, 0);
      else if (V.view() === "price" && ctx.compares().length) ctx.later(function () { if (V.auto) open("compare"); }, 0);
    };
    a.close = function () { gone = true; close(); };
    return a;
  }
};

// The pictures that a page asks for, and the Share window, while the chart is in 3D: what the reader sees.
function eoPictures(ctx, handle, V) {
  var png = handle.toPNG, pic = handle.picture, share = handle.share;
  function seen(x) { return V.isOpen() && !(x && x.flat); }
  handle.toPNG = function (x) { return seen(x) ? V.chart().toPNG() : png(); };
  // The whole 3D picture in the middle of a post's size, as large as it goes. Its colours and its drawings are those on the screen.
  if (pic) handle.picture = function (x) {
    var S = x && { wide: { w: 1200, h: 630 }, square: { w: 1080, h: 1080 } }[x.size], cv, out, c, k; // as ECH_SIZES in src/chart-share.js
    if (!seen(x) || (x && x.all)) return pic(x);
    cv = V.chart().canvas();
    if (!cv || !S) return cv && cv.toDataURL ? cv.toDataURL("image/png") : "";
    out = ctx.doc.createElement("canvas"); out.width = S.w; out.height = S.h;
    c = out.getContext("2d"); k = Math.min(S.w / cv.width, S.h / cv.height);
    c.fillStyle = V.chart()._state().pal.bg; c.fillRect(0, 0, S.w, S.h);
    c.imageSmoothingQuality = "high";
    c.drawImage(cv, (S.w - cv.width * k) / 2, (S.h - cv.height * k) / 2, cv.width * k, cv.height * k);
    return out.toDataURL("image/png");
  };
  function open(btn) {
    var A = eoAddon.sharer(), S = ctx.o().share, T = {}, k;
    if (!A || !S) return false;
    for (k in S) T[k] = S[k];
    if (typeof S.url === "function") T.url = function () { return S.url(handle.getState()); };
    T.video = ctx.ask("video")[0] || null;
    T.root = ctx.root;
    ctx.closeMenu(false);
    A.share3(V.chart(), T, ctx.W(), btn);
    return true;
  }
  if (share) handle.share = function (x) { if (!seen(x) || (x && x.all) || !open(null)) share(x); return handle; };
  ctx.on(ctx.root, "click", function (e) {
    for (var n = e.target; n && n !== ctx.root; n = n.parentNode) if (/\bec-shr-open\b/.test(n.className || "") && seen() && open(n)) { e.stopPropagation(); e.preventDefault(); return; }
  }, true);
}

function eoStart(c, x) {
  if (c.view3d && c.view3d.isOpen()) return;
  c.use({ name: "open3d", quiet: true, make: function (ctx, handle) {
    var done = false, down = false, doc = ctx.doc, win = ctx.win;
    // Somebody uses the chart: the focus is in it, a finger or the mouse is down, a menu is open or a point is being chosen.
    function used() { return down || !!ctx.openMenu() || ctx.busy() || (doc.activeElement && ctx.root.contains(doc.activeElement)); }
    function look() { if (!done) ctx.later(go, 80); }
    function go() {
      if (done) return;
      if (handle.view3d && handle.view3d.isOpen()) { done = true; return; }
      if (used()) return;
      done = true;
      if (!ctx.D().n || (eoAddon.keep && !eoAddon.keep()) || handle.flat3 || !eoFits(ctx, handle, eoAddon.lib)) return;
      var pen = doc.createElement("canvas");
      if (!pen.getContext || !pen.getContext("2d")) return;
      handle.use(eoAddon);
      // Without its styles (a policy that refuses them, a page's own copy without them) the 3D view would lie about: flat then.
      if (eoAddon.lib) {
        var d = ctx.mk("div", "ec-v3", ctx.root), cs = win.getComputedStyle ? win.getComputedStyle(d) : null, lost = cs && cs.position && cs.position !== "absolute";
        ctx.root.removeChild(d);
        if (lost) return;
      }
      // The two pictures pass into one another; the flat chart is there until the 3D one is painted over it.
      if (!x.now) { ctx.root.classList.add("ec-3d-in"); ctx.later(function () { ctx.root.classList.remove("ec-3d-in"); }, 260); }
      handle.view3d.open(x.view || (ctx.compares().length || (handle.getCompare && (handle.getCompare() || []).length) ? "compare" : "price"), !x.now);
      handle.view3d.chart().flush();
    }
    ctx.on(win, "pointerdown", function (e) { down = ctx.root.contains(e.target); }, true);
    ctx.on(win, "pointerup", function () { down = false; look(); }, true);
    ctx.on(win, "pointercancel", function () { down = false; look(); }, true);
    ctx.on(ctx.root, "focusout", look);
    ctx.later(go, 0);
    if (x.now) go();
    return {};
  } });
}

export { eoAddon, eoStart, eoFits };
