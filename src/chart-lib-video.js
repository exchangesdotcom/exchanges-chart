// The free library's video file (31 December 2026): exchanges-chart.video.min.js, an add-on for either build (LIB_ADDONS in scripts/lib-build.mjs), so
// that a page loads nothing of it before a reader presses "Save video". It holds the window that makes videos of a chart (src/chart-video.js), the
// writer of the file (src/video-file.js), its words (src/chart-video-words.js) and styles (public/chartvideo.css), and for the core build
// the button too (src/chart-video-door.js, src/chart-lib-video-door.js). The whole library fetches it by itself. Everything is made in the
// reader's browser: nothing is sent anywhere. Plain ES5.
//
// The words of the window join the chart's own, so that options.labels and exchanges-chart.words.json hold every word.

import { ecAddon, ecWords } from "./chart-engine.js";
import { evoOpen } from "./chart-video.js";
import { EVW_WORDS, evwWords } from "./chart-video-words.js";

ecAddon({
  name: "libvideo", quiet: true,
  setup: function (h) { for (var k = 0; k < EVW_WORDS.length; k++) h.words.push(EVW_WORDS[k]); },
  make: function () { return {}; },
  // x: evoOpen()'s, from src/chart-video-door.js for a price chart, from evpAddon.film() for a surface, with labels and locale.
  open: function (x) {
    var S = ecAddon.of("lib3d"), o = x.ctx ? x.ctx.o() : x;
    x.ec = ecWords(o.labels);
    x.words = evwWords(x.ec, o.locale);
    x.frame = ecAddon.of("share");
    x.lib = { foot: false };
    if (S && o.view3d !== false) {
      x.lib.make3 = S.make3; x.lib.view = S.view;
      // As a chart that opens by itself (src/chart-fits3d.js), but for its size: a video has its own.
      x.lib.fits = function (ctx, handle) { return S.fits(ctx, handle, false) && !(ctx.ask("only2d").length || ctx.page().ranges.length || ctx.o().events); };
    }
    return evoOpen(x);
  }
});
