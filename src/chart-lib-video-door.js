// How the free library comes to its videos (31 December 2026; docs/areas/charts/video.md, "The library"). An add-on's helper that
// scripts/lib-build.mjs puts into the whole library (WHOLE) and into the video file, after src/chart-video-door.js, whose button it serves. Plain
// ES5; nothing here touches window or document when the file is loaded.
//
//   the video file     exchanges-chart.video.min.js (src/chart-lib-video.js): the window, what a video shows, the writer of the file. The whole
//                      library fetches it at the first press on "Save video", from where its 3D file comes from (eldAddon.load() in
//                      src/chart-lib-open3d.js) and with that one, which draws the videos in 3D. Without the 3D file there are the flat videos.
//   no button          where nothing can be fetched and the page has not loaded the file itself, on the core build without the file, and with
//                      options.video: false
//   surface()          evpAddon.film(v, x): the same for a 3D chart of its own, v (src/chart-lib-3d.js). x: { labels, locale, picture(button) }

import { ecAddon, ecWords } from "./chart-engine.js";

(function () {
  var door = ecAddon.of("videodoor");
  if (door.way) return; // the video file, loaded into the whole library
  function part() { return ecAddon.of("libvideo"); }
  function loader() { var L = ecAddon.of("in3d"); return L && L.can() ? L : null; }
  door.ready = function () { return !!(part() || loader()); };
  door.way = function (x, W, done) {
    var n = 1, L = loader();
    function end() {
      if (--n) return;
      var P = part(), w = null;
      try { w = P ? P.open(x) : null; } catch (e) { if (window.console) window.console.error("ExchangesChart: ", e); }
      done(w ? "" : W.vdFail, w);
    }
    function want(name, have) { if (have || !L) return; n++; L.load(name, end); }
    want("video", part());
    want("3d", ecAddon.of("lib3d") || (x.ctx && x.ctx.o().view3d === false));
    end();
  };
  door.film = function (v, x) {
    var W = ecWords(x.labels), win = v._parts.root.ownerDocument.defaultView, busy = false;
    if (!door.ready() || !ecAddon.of("share") || !(win.VideoEncoder || (win.MediaRecorder && win.HTMLCanvasElement && win.HTMLCanvasElement.prototype.captureStream))) return null;
    return {
      text: W.vdTab, save: W.vdSave, label: W.vdWhat,
      open: function (back, done) {
        if (busy) return;
        busy = true;
        v._parts.announce(W.vdLoading);
        door.way({ solid: v, labels: x.labels, locale: x.locale, back: back, picture: function () { x.picture(back); } }, W, function (err, w) {
          busy = false;
          if (err) v._parts.announce(err);
          if (done) done(err, w);
        });
      }
    };
  };
})();
