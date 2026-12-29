// "Charts by Exchanges.com": the mark on every chart the site draws and on every chart it gives to others (the owner's
// rule, 22 December 2026; README "The mark on every chart"). Plain ES5 like src/chart-engine.js and src/chart-3d.js, which
// import it; scripts/build.mjs puts this file into the same wrapper as each of them, and makes public/charts-by.svg and
// public/charts-by-dark.svg from it for the site's simpler charts (public/app.css). Nothing here touches window or
// document when the file is loaded. Every name starts ecm or ECM_.
//
// One graphic, the same everywhere: the blue tile with the white corner, "Charts by" and "Exchanges.com" as drawn
// outlines (IBM Plex Sans 500 and 700, SIL Open Font License), so that it needs no font and looks the same on any site,
// in any language and in a saved picture. It is a mark, not a text of the page: it is never translated (no _t()).
//
// On exchanges.com itself it is not a link, unless the page asks for one (options.credit.href: the embeds, which stand
// on other people's pages). Anywhere else it is always a link to https://exchanges.com/, whatever the page's options or
// a business licence say, and ecmGuard() puts it back when a script takes it away. rel="nofollow": Google counts links
// that a widget's terms oblige other sites to carry as link spam unless they are marked so.
var ECM_TEXT = "Charts by Exchanges.com", ECM_HOME = "https://exchanges.com/", ECM_REL = "nofollow noopener";
// The drawing, in a box ECM_W by ECM_H: the tile, its corner, and the two words' outlines.
var ECM_W = 160.8, ECM_H = 16, ECM_BLUE = "#006fbf";
var ECM_TILE = "M3.5 0h9a3.5 3.5 0 0 1 3.5 3.5v9a3.5 3.5 0 0 1-3.5 3.5h-9a3.5 3.5 0 0 1-3.5-3.5v-9a3.5 3.5 0 0 1 3.5-3.5z", ECM_CORNER = "M3.5 12.5v-9h9z";
var ECM_BY = "M25.5 12.2Q24.5 12.2 23.7 11.7Q22.9 11.2 22.5 10.3Q22.1 9.4 22.1 8Q22.1 6.7 22.5 5.7Q22.9 4.8 23.7 4.3Q24.5 3.8 25.5 3.8Q26.6 3.8 27.3 4.3Q28 4.7 28.4 5.6L27.3 6.3Q27.1 5.7 26.7 5.3Q26.2 5 25.5 5Q24.6 5 24.1 5.6Q23.5 6.3 23.5 7.4V8.7Q23.5 9.8 24.1 10.4Q24.6 11 25.5 11Q26.3 11 26.7 10.6Q27.2 10.3 27.4 9.7L28.5 10.3Q28.1 11.2 27.3 11.7Q26.6 12.2 25.5 12.2ZM29.8 12.1V3.5H31V7H31.1Q31.3 6.5 31.7 6.2Q32.1 5.9 32.8 5.9Q33.7 5.9 34.2 6.5Q34.7 7.1 34.7 8.2V12.1H33.5V8.4Q33.5 7.7 33.2 7.3Q32.9 7 32.3 7Q32 7 31.7 7.1Q31.4 7.2 31.2 7.4Q31 7.6 31 8V12.1ZM41.6 12.1H40.9Q40.6 12.1 40.3 11.9Q40.1 11.7 39.9 11.4Q39.8 11.2 39.8 10.8V10.7L40.2 11H39.8Q39.6 11.6 39.1 11.9Q38.7 12.2 38 12.2Q37.1 12.2 36.6 11.7Q36 11.2 36 10.4Q36 9.8 36.3 9.4Q36.6 9 37.2 8.8Q37.8 8.6 38.6 8.6H39.7V8.1Q39.7 7.5 39.4 7.2Q39.1 6.9 38.5 6.9Q37.9 6.9 37.6 7.1Q37.3 7.4 37 7.7L36.3 7.1Q36.6 6.5 37.1 6.2Q37.7 5.9 38.6 5.9Q39.7 5.9 40.3 6.4Q41 7 41 8V11H41.6ZM39.7 9.4H38.6Q38 9.4 37.7 9.6Q37.3 9.8 37.3 10.2V10.4Q37.3 10.8 37.6 11Q37.9 11.2 38.4 11.2Q38.7 11.2 39.1 11.1Q39.4 11 39.5 10.8Q39.7 10.6 39.7 10.3ZM44.1 12.1H42.9V6H44.1V7.2H44.2Q44.3 6.9 44.5 6.6Q44.7 6.4 45 6.2Q45.3 6 45.8 6H46.2V7.2H45.7Q45.2 7.2 44.8 7.4Q44.5 7.5 44.3 7.7Q44.1 7.9 44.1 8.2ZM50.1 12.1H49Q48.3 12.1 48 11.7Q47.6 11.3 47.6 10.7V7.1H46.7V6H47.2Q47.5 6 47.6 5.9Q47.8 5.7 47.8 5.4V4.4H48.9V6H50.2V7.1H48.9V11H50.1ZM53.4 12.2Q52.6 12.2 52 11.9Q51.4 11.6 51 11.1L51.8 10.3Q52.1 10.7 52.6 10.9Q53 11.2 53.5 11.2Q54.1 11.2 54.3 11Q54.6 10.7 54.6 10.4Q54.6 10.1 54.4 9.9Q54.2 9.7 53.8 9.6L53.2 9.5Q52.6 9.4 52.1 9.2Q51.7 9 51.5 8.7Q51.2 8.3 51.2 7.7Q51.2 6.9 51.8 6.4Q52.5 5.9 53.5 5.9Q54 5.9 54.4 6Q54.8 6.1 55.1 6.3Q55.4 6.5 55.7 6.8L54.9 7.6Q54.7 7.3 54.3 7.1Q53.9 6.9 53.5 6.9Q52.9 6.9 52.7 7.1Q52.4 7.3 52.4 7.7Q52.4 8 52.7 8.2Q52.9 8.3 53.4 8.4L53.9 8.5Q54.9 8.7 55.4 9.1Q55.8 9.5 55.8 10.3Q55.8 10.8 55.5 11.3Q55.2 11.7 54.7 11.9Q54.2 12.2 53.4 12.2ZM60 12.1V3.5H61.3V7H61.3Q61.5 6.5 62 6.2Q62.4 5.9 63 5.9Q63.8 5.9 64.3 6.3Q64.8 6.6 65.1 7.3Q65.4 8 65.4 9Q65.4 10 65.1 10.7Q64.8 11.4 64.3 11.8Q63.8 12.2 63 12.2Q62.4 12.2 62 11.9Q61.5 11.6 61.3 11.1H61.3V12.1ZM62.6 11.1Q63.3 11.1 63.7 10.7Q64.1 10.3 64.1 9.6V8.5Q64.1 7.8 63.7 7.4Q63.3 7 62.6 7Q62.3 7 61.9 7.1Q61.6 7.2 61.5 7.4Q61.3 7.7 61.3 8V10Q61.3 10.4 61.5 10.6Q61.6 10.9 61.9 11Q62.3 11.1 62.6 11.1ZM69.4 9.6 70.6 6H71.8L69.2 13.2Q69.1 13.7 68.9 13.9Q68.7 14.1 68.4 14.3Q68.1 14.4 67.7 14.4H66.9V13.3H67.9L68.3 12.3L66.1 6H67.4L68.6 9.6L68.9 10.9H69Z";
var ECM_NAME = "M81.4 12.1H75.9V4H81.4V5.5H77.7V7.2H80.9V8.7H77.7V10.5H81.4ZM82.3 12.1 84.3 9 82.3 6H84.2L85.4 7.9H85.4L86.5 6H88.3L86.3 9L88.4 12.1H86.4L85.2 10.1H85.2L84.1 12.1ZM91.8 12.2Q90.5 12.2 89.7 11.3Q89 10.5 89 9Q89 7.5 89.7 6.7Q90.5 5.8 91.8 5.8Q92.8 5.8 93.4 6.2Q94 6.7 94.3 7.4L92.9 8Q92.8 7.7 92.5 7.4Q92.3 7.2 91.8 7.2Q91.3 7.2 91 7.5Q90.8 7.9 90.8 8.4V9.6Q90.8 10.1 91 10.5Q91.3 10.8 91.8 10.8Q92.3 10.8 92.6 10.6Q92.8 10.3 93 9.9L94.3 10.5Q94 11.4 93.4 11.8Q92.7 12.2 91.8 12.2ZM95.4 12.1V3.5H97.1V7H97.1Q97.3 6.5 97.7 6.2Q98.1 5.8 98.8 5.8Q99.8 5.8 100.3 6.5Q100.7 7.1 100.7 8.2V12.1H99V8.4Q99 7.8 98.8 7.5Q98.7 7.2 98.2 7.2Q97.9 7.2 97.7 7.3Q97.4 7.4 97.2 7.6Q97.1 7.8 97.1 8.1V12.1ZM107.7 12.1H106.8Q106.5 12.1 106.2 11.9Q105.9 11.7 105.8 11.4Q105.6 11.1 105.6 10.7V10.5L106 11H105.5Q105.4 11.6 104.9 11.9Q104.5 12.2 103.8 12.2Q102.8 12.2 102.4 11.7Q101.9 11.2 101.9 10.4Q101.9 9.8 102.2 9.3Q102.5 8.9 103.1 8.7Q103.7 8.5 104.5 8.5H105.4V8.1Q105.4 7.7 105.2 7.4Q105 7.2 104.4 7.2Q103.9 7.2 103.6 7.4Q103.3 7.6 103.1 7.9L102.1 7Q102.5 6.4 103 6.1Q103.6 5.8 104.6 5.8Q105.8 5.8 106.5 6.4Q107.2 7 107.2 8V10.7H107.7ZM105.4 9.5H104.6Q104.1 9.5 103.9 9.7Q103.6 9.8 103.6 10.2V10.3Q103.6 10.7 103.8 10.8Q104 11 104.4 11Q104.7 11 104.9 10.9Q105.2 10.8 105.3 10.7Q105.4 10.5 105.4 10.2ZM110.6 12.1H108.9V6H110.6V7H110.7Q110.8 6.5 111.2 6.2Q111.6 5.8 112.4 5.8Q113.3 5.8 113.8 6.5Q114.3 7.1 114.3 8.2V12.1H112.5V8.4Q112.5 7.8 112.4 7.5Q112.2 7.2 111.7 7.2Q111.4 7.2 111.2 7.3Q110.9 7.4 110.8 7.6Q110.6 7.8 110.6 8.1ZM121.4 12.5Q121.4 13.1 121.1 13.6Q120.8 14 120.1 14.3Q119.4 14.5 118.1 14.5Q117.1 14.5 116.4 14.3Q115.8 14.2 115.5 13.9Q115.2 13.5 115.2 13.1Q115.2 12.6 115.5 12.3Q115.8 12 116.4 11.9V11.8Q115.9 11.7 115.7 11.4Q115.5 11.1 115.5 10.7Q115.5 10.3 115.9 10Q116.2 9.7 116.6 9.7V9.6Q116.1 9.4 115.8 8.9Q115.5 8.5 115.5 7.9Q115.5 7.3 115.8 6.8Q116.1 6.3 116.7 6.1Q117.3 5.8 118.2 5.8Q118.4 5.8 118.7 5.8Q119 5.9 119.2 5.9V5.7Q119.2 5.2 119.4 5Q119.7 4.8 120.1 4.8H121.1V6.1H119.7V6.1Q120.3 6.4 120.5 6.8Q120.8 7.3 120.8 7.9Q120.8 8.5 120.5 8.9Q120.2 9.4 119.6 9.6Q119 9.9 118.2 9.9Q117.9 9.9 117.6 9.9Q117.3 9.8 117.1 9.8Q117 9.8 116.9 10Q116.8 10.1 116.8 10.3Q116.8 10.5 117 10.6Q117.1 10.7 117.5 10.7H119.3Q120.4 10.7 120.9 11.2Q121.4 11.6 121.4 12.5ZM119.8 12.7Q119.8 12.5 119.6 12.3Q119.4 12.2 118.9 12.2H116.8Q116.7 12.3 116.6 12.4Q116.6 12.6 116.6 12.7Q116.6 13 116.9 13.2Q117.1 13.4 117.8 13.4H118.5Q119.2 13.4 119.5 13.2Q119.8 13 119.8 12.7ZM118.2 8.8Q118.7 8.8 118.9 8.5Q119.2 8.3 119.2 7.9V7.8Q119.2 7.4 118.9 7.2Q118.7 7 118.2 7Q117.7 7 117.4 7.2Q117.1 7.4 117.1 7.8V7.9Q117.1 8.3 117.4 8.5Q117.7 8.8 118.2 8.8ZM124.7 12.2Q123.8 12.2 123.1 11.8Q122.5 11.4 122.2 10.7Q121.8 10 121.8 9Q121.8 8 122.1 7.3Q122.5 6.6 123.1 6.2Q123.7 5.8 124.7 5.8Q125.7 5.8 126.3 6.3Q126.9 6.7 127.2 7.4Q127.5 8.1 127.5 8.9V9.4H123.6V9.5Q123.6 10.1 123.9 10.5Q124.2 10.8 124.9 10.8Q125.5 10.8 125.8 10.6Q126.1 10.4 126.4 10.1L127.3 11.2Q126.9 11.6 126.2 11.9Q125.6 12.2 124.7 12.2ZM124.7 7.1Q124.3 7.1 124.1 7.2Q123.8 7.4 123.7 7.7Q123.6 8 123.6 8.3V8.4H125.7V8.3Q125.7 8 125.6 7.7Q125.5 7.4 125.3 7.2Q125 7.1 124.7 7.1ZM130.8 12.2Q129.9 12.2 129.3 11.9Q128.7 11.6 128.2 11.1L129.2 10.1Q129.5 10.4 129.9 10.6Q130.3 10.9 130.8 10.9Q131.3 10.9 131.5 10.7Q131.7 10.5 131.7 10.3Q131.7 10 131.6 9.9Q131.4 9.8 131.1 9.8L130.5 9.7Q129.8 9.6 129.3 9.4Q128.9 9.1 128.6 8.7Q128.4 8.3 128.4 7.8Q128.4 6.9 129 6.4Q129.7 5.8 130.8 5.8Q131.4 5.8 131.9 5.9Q132.3 6 132.6 6.3Q133 6.5 133.3 6.8L132.3 7.8Q132 7.5 131.6 7.3Q131.3 7.2 130.9 7.2Q130.4 7.2 130.2 7.3Q130.1 7.4 130.1 7.7Q130.1 7.9 130.2 8Q130.3 8.2 130.7 8.2L131.4 8.3Q132.4 8.5 132.9 8.9Q133.4 9.4 133.4 10.2Q133.4 10.7 133.1 11.2Q132.7 11.7 132.1 11.9Q131.6 12.2 130.8 12.2ZM135.6 12.2Q135 12.2 134.8 11.9Q134.5 11.6 134.5 11.2V11Q134.5 10.6 134.8 10.4Q135 10.1 135.6 10.1Q136.1 10.1 136.3 10.4Q136.6 10.6 136.6 11V11.2Q136.6 11.6 136.3 11.9Q136.1 12.2 135.6 12.2ZM140.6 12.2Q139.2 12.2 138.5 11.3Q137.8 10.5 137.8 9Q137.8 7.5 138.5 6.7Q139.2 5.8 140.6 5.8Q141.5 5.8 142.2 6.2Q142.8 6.7 143 7.4L141.7 8Q141.6 7.7 141.3 7.4Q141.1 7.2 140.6 7.2Q140.1 7.2 139.8 7.5Q139.6 7.9 139.6 8.4V9.6Q139.6 10.1 139.8 10.5Q140.1 10.8 140.6 10.8Q141.1 10.8 141.4 10.6Q141.6 10.3 141.7 9.9L143.1 10.5Q142.8 11.4 142.1 11.8Q141.5 12.2 140.6 12.2ZM146.6 12.2Q145.7 12.2 145.1 11.8Q144.5 11.4 144.1 10.7Q143.8 10 143.8 9Q143.8 8 144.1 7.3Q144.5 6.6 145.1 6.2Q145.7 5.8 146.6 5.8Q147.5 5.8 148.2 6.2Q148.8 6.6 149.1 7.3Q149.5 8 149.5 9Q149.5 10 149.1 10.7Q148.8 11.4 148.2 11.8Q147.5 12.2 146.6 12.2ZM146.6 10.8Q147.1 10.8 147.4 10.5Q147.7 10.2 147.7 9.6V8.4Q147.7 7.8 147.4 7.5Q147.1 7.2 146.6 7.2Q146.1 7.2 145.8 7.5Q145.6 7.8 145.6 8.4V9.6Q145.6 10.2 145.8 10.5Q146.1 10.8 146.6 10.8ZM152.4 12.1H150.7V6H152.4V7H152.5Q152.6 6.5 153 6.2Q153.4 5.8 154.1 5.8Q154.7 5.8 155.2 6.1Q155.6 6.4 155.8 7.1H155.9Q156 6.5 156.5 6.2Q157 5.8 157.7 5.8Q158.6 5.8 159.1 6.5Q159.5 7.1 159.5 8.2V12.1H157.8V8.4Q157.8 7.8 157.6 7.5Q157.4 7.2 157 7.2Q156.7 7.2 156.5 7.3Q156.3 7.4 156.1 7.6Q156 7.8 156 8.1V12.1H154.3V8.4Q154.3 7.8 154 7.5Q153.8 7.2 153.4 7.2Q153.2 7.2 152.9 7.3Q152.7 7.4 152.6 7.6Q152.4 7.8 152.4 8.1Z";

// Whether a host is the site itself (exchanges.com, www, staging). An empty or unknown host is not.
function ecmOurs(host) { return /(^|\.)exchanges\.com$/i.test(String(host || "")); }
function ecmHost(win) { try { return win && win.location && win.location.hostname ? String(win.location.hostname) : ""; } catch (e) { return ""; } }
// The mark as an SVG text: ink for the name, soft for "Charts by".
function ecmSvg(ink, soft) {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + ECM_W + " " + ECM_H + '" width="' + ECM_W + '" height="' + ECM_H + '"><title>' + ECM_TEXT + '</title><path fill="' + ECM_BLUE + '" d="' + ECM_TILE + '"/><path fill="#fff" d="' + ECM_CORNER +
    '"/><path fill="' + soft + '" d="' + ECM_BY + '"/><path fill="' + ink + '" d="' + ECM_NAME + '"/></svg>';
}
// Puts the mark in el (an <a>) and makes it a link or not: href is the page's own wish, heard on exchanges.com alone.
// Only what differs is written, so that the observer of ecmGuard() is not called for nothing.
function ecmPut(doc, win, el, href) {
  var home = ecmOurs(ecmHost(win)) ? href || "" : ECM_HOME;
  if (el.textContent !== ECM_TEXT) {
    el.textContent = "";
    if (doc.createElementNS) {
      var NS = "http://www.w3.org/2000/svg", s = doc.createElementNS(NS, "svg"), t = doc.createElementNS(NS, "title");
      var part = function (d, fill, cls) { var p = doc.createElementNS(NS, "path"); p.setAttribute("d", d); p.setAttribute("fill", fill); if (cls) p.setAttribute("class", cls); s.appendChild(p); };
      s.setAttribute("viewBox", "0 0 " + ECM_W + " " + ECM_H);
      s.setAttribute("width", ECM_W); s.setAttribute("height", ECM_H);
      s.setAttribute("role", "img");
      s.setAttribute("focusable", "false");
      t.textContent = ECM_TEXT;
      s.appendChild(t);
      part(ECM_TILE, ECM_BLUE); part(ECM_CORNER, "#fff"); part(ECM_BY, "currentColor", "ecm-by"); part(ECM_NAME, "currentColor", "ecm-name");
      el.appendChild(s);
    } else el.textContent = ECM_TEXT;
  }
  if (el.hidden) el.hidden = false;
  var a = { href: home, target: home ? "_blank" : "", rel: home ? ECM_REL : "" };
  for (var k in a) if ((el.getAttribute(k) || "") !== a[k]) { if (a[k]) el.setAttribute(k, a[k]); else el.removeAttribute(k); }
}
// On another site: the mark is put back when a script removes, hides or rewrites it. (A page can still hide anything
// with its own styles; the terms ask it not to.) put() is the chart's own call of ecmPut(). Returns { now, stop }.
function ecmGuard(win, stage, el, put) {
  var cls = el.className, mo = null, off = ecmOurs(ecmHost(win));
  function now() {
    if (off) return;
    if (el.parentNode !== stage) stage.appendChild(el);
    if (el.className !== cls) el.className = cls;
    if (el.style && (el.style.display === "none" || el.style.visibility === "hidden" || el.style.opacity === "0")) { el.style.display = ""; el.style.visibility = ""; el.style.opacity = ""; }
    put();
  }
  if (!off && win && win.MutationObserver) {
    mo = new win.MutationObserver(now);
    mo.observe(stage, { childList: true });
    mo.observe(el, { attributes: true, childList: true, characterData: true, subtree: true });
  }
  return { now: now, stop: function () { off = true; if (mo) mo.disconnect(); mo = null; } };
}
// Whether an event stands on a link inside the chart: the mark, a page's own name above it (options.brand).
function ecmLinkAt(stage, e) {
  for (var n = e && e.target; n && n !== stage; n = n.parentNode) if (/^a$/i.test(n.tagName || "") && n.getAttribute && n.getAttribute("href")) return true;
  return false;
}
// The mouse on such a link. A press on the chart takes the pointer (capture) for the drag it may become, and the browser
// then gives the click to the chart and not to the link, which never opened (to 1.14.0). So a press on a link takes the
// pointer only once it moves: a click opens the link, and a drag that starts there still moves the chart and opens nothing.
// Returns press(step, e): 1 the mouse went down, 2 it dragged, 0 it is over; true when it was on a link and had not moved.
function ecmPress(on, stage, capture) {
  var at = 0; // 1: held on a link; 2: dragged from one, so that the click to come is none
  on(stage, "dragstart", function (e) { if (ecmLinkAt(stage, e)) e.preventDefault(); });
  on(stage, "click", function (e) { if (at > 1 && e.detail && ecmLinkAt(stage, e)) e.preventDefault(); at = 0; }, true);
  return function (step, e) {
    var held = at === 1;
    if (step === 1) at = ecmLinkAt(stage, e) ? 1 : 0;
    else if (held) at = step;
    if (step === 1 ? !at : held && step) capture(e);
    return held;
  };
}
// Draws the mark on a canvas, its top left corner at x, y and h high (the canvas's own pixels), on a pale plate of the
// chart's background where one is given; returns its width. Without Path2D the words are written in the canvas's font.
function ecmDraw(win, c, x, y, h, ink, soft, plate) {
  var k = h / ECM_H, P = win && win.Path2D;
  if (!P || !c.scale || !c.translate) {
    c.textAlign = "left"; c.textBaseline = "top"; c.fillStyle = ink;
    c.fillText(ECM_TEXT, x, y);
    return c.measureText ? c.measureText(ECM_TEXT).width : ECM_W * k;
  }
  c.save();
  c.translate(x, y);
  c.scale(k, k);
  if (plate) { c.fillStyle = plate; c.fillRect(-4, -3, ECM_W + 8, ECM_H + 6); }
  var L = [[ECM_TILE, ECM_BLUE], [ECM_CORNER, "#fff"], [ECM_BY, soft], [ECM_NAME, ink]];
  for (var i = 0; i < L.length; i++) { c.fillStyle = L[i][1]; c.fill(new P(L[i][0])); }
  c.restore();
  return ECM_W * k;
}

export { ECM_TEXT, ECM_HOME, ECM_W, ECM_H, ecmOurs, ecmSvg, ecmPut, ecmGuard, ecmLinkAt, ecmPress, ecmDraw };
