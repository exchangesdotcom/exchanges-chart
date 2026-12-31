// A video file made in the reader's own browser from pictures drawn one after another (31 December 2026; docs/areas/charts/video.md).
// src/chart-video.js draws the pictures; this file knows nothing of charts. No outside code: the MP4 file is written here (evfMp4), the
// pictures are packed by the browser. Nothing is sent anywhere. Plain ES5; nothing touches window or document when the file is loaded.
//
// Three ways, the first that the browser has (evfWays):
//   "h264"    VideoEncoder packs each picture as H.264 and evfMp4() writes the file. Each picture has its place in time however long it
//             took to draw, so a slow phone makes the same smooth video, only later. Chrome, Edge, Safari from 16.4, Firefox on computers.
//   "mp4"     MediaRecorder films the canvas while it plays, in real time, as MP4 with H.264: older Safari, some Chromes.
//   "webm"    the same as WebM, where there is no H.264 at all. Some apps do not take WebM; the window says so.
// A browser may say yes to a codec and fail with it, so evfMake() goes on to the next way when one fails, and says so only when none is left.

// The profiles asked for, the best first, all with the level that 1080 x 1920 at 30 pictures a second needs (4.0) or a higher one:
// High, Main, then Baseline, which some browsers name differently.
var EVF_CODECS = ["avc1.640028", "avc1.64002a", "avc1.640032", "avc1.4d0028", "avc1.4d0032", "avc1.42e028", "avc1.420028", "avc1.42e032"];
var EVF_FILMS = [["mp4", "video/mp4;codecs=avc1.640028"], ["mp4", "video/mp4;codecs=avc1.42E01E"], ["mp4", "video/mp4;codecs=avc1"], ["webm", "video/webm;codecs=vp9"], ["webm", "video/webm;codecs=vp8"], ["webm", "video/webm"]];
var EVF_CLOCK = 90000; // the file's units in a second

// ---- the MP4 file ----
function evfBytes(n, size) { var out = [], k; for (k = size - 1; k >= 0; k--) out.push(Math.floor(n / Math.pow(256, k)) % 256); return out; }
// A box: its length, its four letters, its parts (numbers' lists and Uint8Arrays), as one Uint8Array.
function evfBox(name, parts) {
  var n = 8, k, at = 8, out;
  for (k = 0; k < parts.length; k++) n += parts[k].length;
  out = new Uint8Array(n);
  out.set(evfBytes(n, 4), 0);
  for (k = 0; k < 4; k++) out[4 + k] = name.charCodeAt(k);
  for (k = 0; k < parts.length; k++) { out.set(parts[k], at); at += parts[k].length; }
  return out;
}
function evfList(list, size) { var out = new Uint8Array(list.length * size), k; for (k = 0; k < list.length; k++) out.set(evfBytes(list[k], size), k * size); return out; }
var EVF_MATRIX = [1, 0, 0, 0, 1, 0, 0, 0, 16384].reduce(function (a, x) { return a.concat(evfBytes(x === 1 ? 65536 : x === 16384 ? 1073741824 : 0, 4)); }, []);
// How the colours are to be read, by the numbers of ISO/IEC 23091-2 (H.273); what the browser does not say is video's usual one.
var EVF_COLOUR = { bt709: 1, bt470bg: 5, smpte170m: 6, "iec61966-2-1": 13, rgb: 0 };
// v: { w, h, fps, avcC (Uint8Array), colour (the encoder's colorSpace), list: [{ data: Uint8Array, key, at (microseconds) }] in the
// order the encoder gave them }. The file as a list of parts for a Blob, its index first, so that it plays while it still loads.
function evfMp4(v) {
  var L = v.list, n = L.length, step = Math.round(EVF_CLOCK / v.fps), all = n * step, k, sizes = [], keys = [], cts = [], shift = 0, late = false, head, mdat = 0, q = v.colour || {};
  function num(x, fb) { return EVF_COLOUR[x] === undefined ? fb : EVF_COLOUR[x]; }
  for (k = 0; k < n; k++) {
    sizes.push(L[k].data.length); mdat += L[k].data.length;
    if (L[k].key) keys.push(k + 1);
    cts.push(Math.round(L[k].at * EVF_CLOCK / 1e6) - k * step);
    if (cts[k]) late = true;
    shift = Math.max(shift, -cts[k]);
  }
  function moov(at) {
    // Pictures given out of order (an encoder that looks ahead) say how much later than their turn they are shown.
    var order = [];
    if (late) for (k = 0; k < n; k++) order.push(1, cts[k] + shift);
    var avc1 = evfBox("avc1", [[0, 0, 0, 0, 0, 0, 0, 1], evfBytes(0, 8), evfBytes(0, 8), evfBytes(v.w, 2), evfBytes(v.h, 2), [0, 72, 0, 0, 0, 72, 0, 0], evfBytes(0, 4), [0, 1], new Uint8Array(32), [0, 24, 255, 255],
      evfBox("avcC", [v.avcC]), evfBox("colr", [[110, 99, 108, 120], evfBytes(num(q.primaries, 1), 2), evfBytes(num(q.transfer, 1), 2), evfBytes(num(q.matrix, 1), 2), [q.fullRange ? 128 : 0]])]);
    var stbl = [evfBox("stsd", [evfBytes(0, 4), evfBytes(1, 4), avc1]), evfBox("stts", [evfBytes(0, 4), evfBytes(1, 4), evfBytes(n, 4), evfBytes(step, 4)])];
    if (late) stbl.push(evfBox("ctts", [evfBytes(0, 4), evfBytes(n, 4), evfList(order, 4)]));
    stbl.push(evfBox("stss", [evfBytes(0, 4), evfBytes(keys.length, 4), evfList(keys, 4)]), evfBox("stsc", [evfBytes(0, 4), evfBytes(1, 4), evfBytes(1, 4), evfBytes(n, 4), evfBytes(1, 4)]),
      evfBox("stsz", [evfBytes(0, 4), evfBytes(0, 4), evfBytes(n, 4), evfList(sizes, 4)]), evfBox("stco", [evfBytes(0, 4), evfBytes(1, 4), evfBytes(at, 4)]));
    var minf = evfBox("minf", [evfBox("vmhd", [[0, 0, 0, 1], evfBytes(0, 8)]), evfBox("dinf", [evfBox("dref", [evfBytes(0, 4), evfBytes(1, 4), evfBox("url ", [[0, 0, 0, 1]])])]), evfBox("stbl", stbl)]);
    var mdia = evfBox("mdia", [evfBox("mdhd", [evfBytes(0, 4), evfBytes(0, 8), evfBytes(EVF_CLOCK, 4), evfBytes(all, 4), [85, 196, 0, 0]]),
      evfBox("hdlr", [evfBytes(0, 8), [118, 105, 100, 101], evfBytes(0, 12), [0]]), minf]);
    var trak = [evfBox("tkhd", [[0, 0, 0, 3], evfBytes(0, 8), evfBytes(1, 4), evfBytes(0, 4), evfBytes(all, 4), evfBytes(0, 8), evfBytes(0, 8), EVF_MATRIX, evfBytes(v.w * 65536, 4), evfBytes(v.h * 65536, 4)])];
    if (late) trak.push(evfBox("edts", [evfBox("elst", [evfBytes(0, 4), evfBytes(1, 4), evfBytes(all, 4), evfBytes(shift, 4), [0, 1, 0, 0]])]));
    trak.push(mdia);
    return evfBox("moov", [evfBox("mvhd", [evfBytes(0, 4), evfBytes(0, 8), evfBytes(EVF_CLOCK, 4), evfBytes(all, 4), [0, 1, 0, 0, 1, 0], evfBytes(0, 10), EVF_MATRIX, new Uint8Array(24), evfBytes(2, 4)]), evfBox("trak", trak)]);
  }
  head = evfBox("ftyp", [[105, 115, 111, 109], evfBytes(512, 4), [105, 115, 111, 109, 105, 115, 111, 50, 97, 118, 99, 49, 109, 112, 52, 49]]);
  var m = moov(0), out;
  m = moov(head.length + m.length + 8); // as long as before: only the number of one place is another
  out = [head, m, evfBytes(mdat + 8, 4), [109, 100, 97, 116]];
  out[2] = new Uint8Array(out[2].concat(out[3])); out.length = 3;
  for (k = 0; k < n; k++) out.push(L[k].data);
  return out;
}

// ---- which way ----
function evfFilms(win) {
  var M = win.MediaRecorder, C = win.HTMLCanvasElement, out = [], k;
  if (!M || !M.isTypeSupported || !C || !C.prototype.captureStream) return out;
  for (k = 0; k < EVF_FILMS.length; k++) try { if (M.isTypeSupported(EVF_FILMS[k][1]) && !out.some(function (x) { return x.kind === EVF_FILMS[k][0]; })) out.push({ kind: EVF_FILMS[k][0], type: EVF_FILMS[k][1] }); } catch (e) { /* the next */ }
  return out;
}
// The megabits: enough for thin lines and small figures, and a file of at most some 15 MB, which every app takes.
function evfRate(w, h, sec) { return Math.round(Math.min(w * h * 2.4 + 5e5, 15e6 * 8 / Math.max(1, sec))); }
function evfSetup(codec, w, h, fps, sec, soft) {
  var c = { codec: codec, width: w, height: h, bitrate: evfRate(w, h, sec), framerate: fps, latencyMode: "quality", avc: { format: "avc" } };
  if (soft) c.hardwareAcceleration = "prefer-software";
  return c;
}
// done(the ways this browser has for a video of that size, the best first; an empty list where there is none).
function evfWays(win, w, h, fps, sec, done) {
  var E = win.VideoEncoder, films = evfFilms(win), out = [], k = 0, soft = false;
  function end() { done(out.concat(films)); }
  if (!E || !E.isConfigSupported || !win.VideoFrame) { end(); return; }
  (function next() {
    if (k >= EVF_CODECS.length || out.length > 1) { end(); return; }
    var c = evfSetup(EVF_CODECS[k], w, h, fps, sec, soft), p;
    // With the first codec found, the same in software comes next: a phone's own chip can say yes and fail.
    function on(x) { if (x && x.supported) { out.push({ kind: "h264", setup: c }); if (soft) k = 99; else soft = true; } else if (soft) k = 99; else k++; next(); }
    try { p = E.isConfigSupported(c); } catch (e) { on(null); return; }
    p.then(on, function () { on(null); });
  })();
}

// ---- making ----
// job: { win, w, h, fps, frames, canvas, draw(i) (paints picture i on the canvas), ways, on(share done, 0 to 1, a way that films: true),
// done({ blob, ext, type }), fail(error) }. Returns { cancel() }: after it nothing more is called.
function evfMake(job) {
  var win = job.win, doc = job.canvas.ownerDocument, over = false, stop = null, at = 0, n = job.frames, last;
  function free() { if (stop) { var s = stop; stop = null; try { s(); } catch (e) { /* gone */ } } }
  // The browser's turn between pictures. A timer waits a second in a tab out of sight, a message does not.
  function turn(fn) {
    var c;
    if (doc.hidden && win.MessageChannel) { c = new win.MessageChannel(); c.port1.onmessage = function () { c.port1.close(); fn(); }; c.port2.postMessage(0); } else win.setTimeout(fn, 0);
  }
  function next(err) {
    free();
    if (over) return;
    if (err) last = err;
    if (at >= job.ways.length) { over = true; job.fail(last || new Error("no way to make a video")); return; }
    var way = job.ways[at++];
    if (way.kind === "h264") pack(way); else film(way);
  }
  function finish(parts, type, ext) { free(); if (over) return; over = true; job.done({ blob: new win.Blob(parts, { type: type }), type: type, ext: ext }); }

  function pack(way) {
    var list = [], info = null, i = 0, enc, gone = false, us = 1e6 / job.fps, busySince = 0;
    function bad(e) { if (!gone) { gone = true; next(e); } }
    try {
      enc = new win.VideoEncoder({
        output: function (c, meta) {
          if (gone) return;
          var d = new Uint8Array(c.byteLength);
          c.copyTo(d);
          list.push({ data: d, key: c.type === "key", at: c.timestamp });
          if (meta && meta.decoderConfig && meta.decoderConfig.description) info = meta.decoderConfig;
        }, error: bad
      });
      enc.configure(way.setup);
    } catch (e) { bad(e); return; }
    stop = function () { gone = true; if (enc.state !== "closed") enc.close(); list = null; };
    (function step() {
      if (gone || over) return;
      // No more than a few pictures wait in the encoder: each is 8 MB. One that takes nothing for half a minute has died without a word.
      if (enc.encodeQueueSize > 3) { busySince = busySince || Date.now(); if (Date.now() - busySince > 30000 && !doc.hidden) bad(new Error("the encoder stands still")); else win.setTimeout(step, 8); return; }
      busySince = 0;
      if (i < n) {
        var f = null;
        try {
          job.draw(i);
          f = new win.VideoFrame(job.canvas, { timestamp: Math.round(i * us), duration: Math.round(us) });
          enc.encode(f, { keyFrame: i % (job.fps * 2) === 0 });
        } catch (e) { if (f) f.close(); bad(e); return; }
        f.close();
        i++;
        job.on(i / n * 0.98, false);
        turn(step);
        return;
      }
      enc.flush().then(function () {
        var d, a;
        if (gone || over) return;
        if (!info || list.length !== n) { bad(new Error("pictures are missing: " + list.length + " of " + n)); return; }
        d = info.description;
        a = d.buffer ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d);
        var parts = evfMp4({ w: job.w, h: job.h, fps: job.fps, avcC: a, colour: info.colorSpace, list: list });
        gone = true;
        finish(parts, "video/mp4", "mp4");
      }, bad);
    })();
  }

  // In real time: the picture that belongs to the moment is drawn, as often as the browser can.
  function film(way) {
    var parts = [], rec, stream, gone = false, timer = 0, t0, failed = null;
    function bad(e) { if (!gone) { gone = true; next(e); } }
    try {
      job.draw(0);
      stream = job.canvas.captureStream(job.fps);
      rec = new win.MediaRecorder(stream, { mimeType: way.type, videoBitsPerSecond: evfRate(job.w, job.h, n / job.fps) });
    } catch (e) { bad(e); return; }
    stop = function () {
      gone = true;
      win.clearTimeout(timer);
      doc.removeEventListener("visibilitychange", hid);
      if (rec.state !== "inactive") rec.stop();
      stream.getTracks().forEach(function (t) { t.stop(); });
    };
    // What is filmed stands still while the page is out of sight: such a video would be spoilt.
    function hid() { if (doc.hidden) { at = job.ways.length; bad(new Error("the page was left while it was filmed")); } }
    doc.addEventListener("visibilitychange", hid);
    rec.ondataavailable = function (e) { if (e.data && e.data.size) parts.push(e.data); };
    rec.onerror = function (e) { failed = e.error || new Error("recorder"); bad(failed); };
    rec.onstop = function () { if (gone) return; gone = true; if (!parts.length) { gone = false; bad(new Error("nothing was filmed")); return; } finish(parts, way.type.split(";")[0], way.kind); };
    rec.start(1000);
    t0 = Date.now();
    (function step() {
      if (gone || over) return;
      var i = Math.floor((Date.now() - t0) / 1000 * job.fps);
      try { job.draw(Math.min(n - 1, i)); } catch (e) { bad(e); return; }
      job.on(Math.min(1, i / n) * 0.98, true);
      if (i >= n) { win.setTimeout(function () { if (!gone && rec.state !== "inactive") rec.stop(); }, 120); return; }
      timer = win.setTimeout(step, 1000 / job.fps / 2);
    })();
  }
  turn(function () { if (!over) next(); });
  return { cancel: function () { over = true; free(); } };
}

export { evfMp4, evfWays, evfMake, evfFilms, evfRate, EVF_CODECS };
