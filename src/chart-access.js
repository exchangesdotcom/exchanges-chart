// The exchanges.com price chart for everyone: moving things without dragging, hearing the chart, and how it looks
// (round 5, Dec 2026). An add-on of src/chart-engine.js (section 18 there says what one is), in every build of the
// engine: scripts/build.mjs lists it in ENGINE_PLUGINS. Plain ES5 like the engine, no innerHTML, nothing at load but the
// registration. What was checked against WCAG 2.2, and how, is in docs/chart-accessibility.md.
//
// 1. Moving without a drag (WCAG 2.2, 2.5.7), by keys or by single clicks and taps.
//    Price lines (setLines with drag: true, a member's alert lines): L takes hold of the next one from the top, Shift+L of
//    the one before; or a click on the line. Up and Down move it by one tick (options.tickSize, else one unit of the last
//    decimal its price is written with), with Shift by ten, Page Up and Page Down by a fortieth of the scale's height
//    rounded to 1, 2 or 5; a digit opens the box to type a price; a click or tap on the chart puts it at that price.
//    Enter puts it there: the chart then sends the same "line" event ({ id, price }) as after a drag. Escape puts it back.
//    Nothing is sent before Enter (or the "Put it here" button), so an alert never moves by accident.
//    Drawings: D takes the next one, Shift+D the one before; the arrows move it by a bar or by a hundredth of the scale,
//    with Shift by ten; Space goes from the whole drawing to each of its points; Enter or D keeps it (one "drawings"
//    event, so one undo), Escape puts it back, Delete removes it.
//    The scales: Shift+Up and Shift+Down stretch and squeeze the price scale, and Up and Down move it once it is set by
//    hand; A fits it again. A click on an axis (or "Move the view with buttons") shows buttons for all of it, and a click on
//    the line between two panes shows buttons for their heights.
//    Another add-on's own lines join the L key through its movables() hook: a list of { id, label, price, set(price),
//    done(price), cancel() }: set() shows it at a price, done() takes the final one, cancel() puts it back.
// 2. "Listen to the chart" (P, the Settings menu, the palette, handle.listen()): the closes in view played from left to right,
//    higher notes for higher prices over two octaves (A3, 220 Hz, for the lowest close in view; A5, 880 Hz, for the
//    highest), spaced as the scale is (even steps of a log scale are even steps of pitch). At most ECA_NOTES notes: with more
//    bars in view each note is the last close of a few bars, and the start says so. A bar with a marker ticks (high for a
//    buy, low for a sell, between them for a note). The crosshair goes along, the start and the end are said, and it never
//    starts by itself. P or Pause holds it, Escape or Stop ends it.
// 3. "Appearance" (the Settings menu, the palette, handle.setAppearance()): the colours of rising and falling prices (ready
//    pairs, one safe for the common kinds of colour blindness, one with no colour at all, or the reader's own), the
//    candles' bodies, borders and wicks, a light or dark background, stronger lines and words, the grid, the crosshair,
//    the size of the words, the labels on the price axis and the time zone. Kept for all charts in options.storage under
//    "exc.look" (where a page passes none, for the page's charts until it is left). options.appearance: an object with the
//    same keys is the page's own starting look; false leaves the dialog out.
//
// ES: every name starts eca (or ECA_).

import { ecAddon } from "./chart-engine.js";

var ECA_H = null;
// The charts on the page that this add-on looks after, so that a new look reaches all of them at once; and the look for
// pages without storage.
var ECA_LIVE = [], ECA_KEEP = null;
var ECA_KEY = "exc.look";
var ECA_NOTES = 120;          // the most notes played for one view
var ECA_SPEEDS = [4, 10, 20]; // notes a second: slow, normal, fast
var ECA_LOW = 220, ECA_OCTAVES = 2;

var ECA_WORDS = [
  ["setTip", "Chart settings", "accessible name and tooltip of the button (three sliders) over a price chart; it opens a menu: Appearance, Listen to the chart and more"],
  ["lkTitle", "Appearance", "menu item and title of the dialog where a reader chooses how the price chart looks: its colours, grid, text size, time zone"],
  ["lkColors", "Rising and falling prices", "heading in the Appearance dialog of a price chart: the colours of candles that rise and fall"],
  ["lkPage", "The page's own colours", "a choice of colours for a price chart: those the website itself uses"],
  ["lkGreen", "Green up, red down", "a choice of colours for a price chart: rising prices green, falling prices red"],
  ["lkRed", "Red up, green down", "a choice of colours for a price chart: rising prices red, falling prices green, as is usual in East Asia"],
  ["lkBlue", "Blue up, orange down", "a choice of colours for a price chart, easy to tell apart for people who are colour-blind"],
  ["lkMono", "No colour: hollow up, solid down", "a choice for a price chart without colours: rising candles are drawn hollow, falling ones solid"],
  ["lkOwnUp", "Rising colour", "label of a colour picker in the Appearance dialog: the colour of rising prices"],
  ["lkOwnDown", "Falling colour", "label of a colour picker in the Appearance dialog: the colour of falling prices"],
  ["lkFaint", "One of these colours is hard to see on this background.", "a warning in the Appearance dialog under the colour pickers, when a picked colour has too little contrast"],
  ["lkCandles", "How candles are drawn", "heading in the Appearance dialog: the parts of a candlestick"],
  ["lkFill", "All filled", "a choice in the Appearance dialog: all candle bodies are filled with their colour"],
  ["lkHollow", "Hollow when rising", "a choice in the Appearance dialog: the bodies of rising candles are only outlined, so that up and down differ without colour"],
  ["lkBorder", "Candle border", "a switch in the Appearance dialog: draw a line round each candle's body"],
  ["lkWick", "Candle wick", "a switch in the Appearance dialog: draw the thin lines above and below a candle's body (its highest and lowest price)"],
  ["lkPartUp", "{part}: rising", "accessible name of a colour picker; {part}: Candle border or Candle wick; rising: for candles that rise"],
  ["lkPartDown", "{part}: falling", "accessible name of a colour picker; {part}: Candle border or Candle wick; falling: for candles that fall"],
  ["lkBack", "Chart background", "heading in the Appearance dialog: the colour behind the price chart"],
  ["lkAuto", "As the page", "a choice of the chart's background in the Appearance dialog: light or dark as the website is"],
  ["lkLight", "Always light", "a choice of the chart's background in the Appearance dialog, whatever the website is; keep short"],
  ["lkDark", "Always dark", "a choice of the chart's background in the Appearance dialog, whatever the website is; keep short"],
  ["lkStrong", "Stronger lines and text", "a switch in the Appearance dialog: thicker lines and darker words, for people who see poorly"],
  ["lkGrid", "Grid lines", "heading in the Appearance dialog: the thin lines behind a price chart"],
  ["lkGridAll", "Both ways", "a choice of grid lines on a price chart: level and upright ones"],
  ["lkGridH", "Level only", "a choice of grid lines on a price chart: only the horizontal ones; keep short"],
  ["lkGridV", "Upright only", "a choice of grid lines on a price chart: only the vertical ones; keep short"],
  ["lkGridNo", "No grid", "a choice of grid lines on a price chart: none; keep short"],
  ["lkCross", "Crosshair lines", "label of a menu in the Appearance dialog: how the two lines that follow the pointer over a price chart look"],
  ["lkDash", "Dashed lines", "a look of the crosshair on a price chart"],
  ["lkSolid", "Solid lines", "a look of the crosshair on a price chart"],
  ["lkDot", "Dotted lines", "a look of the crosshair on a price chart"],
  ["lkVert", "Upright line only", "a look of the crosshair on a price chart: only its vertical line"],
  ["lkText", "Text size", "heading in the Appearance dialog: how large the words and figures on a price chart are, as 100% or 150%"],
  ["lkLabels", "Labels on the price axis", "heading in the Appearance dialog: which coloured labels stand at the right edge of a price chart"],
  ["lkLast", "Latest price", "a switch in the Appearance dialog: the label of the latest price at the edge of a price chart"],
  ["lkInd", "Indicator values", "a switch in the Appearance dialog: labels with the latest value of each indicator at the edge of a price chart"],
  ["lkLines", "Price lines and alerts", "a switch in the Appearance dialog: the labels of price lines and price alerts at the edge of a price chart"],
  ["lkHiLo", "Highest and lowest in view", "a switch in the Appearance dialog: labels of the highest and the lowest price shown on a price chart"],
  ["lkZone", "Time zone", "label of a menu in the Appearance dialog of a price chart: the time zone its times are written in"],
  ["lkZonePage", "As the chart sets it", "a choice of time zone on a price chart: the one the website chose"],
  ["lkZoneUtc", "UTC (world time)", "a choice of time zone on a price chart: coordinated universal time; keep UTC"],
  ["lkZoneOwn", "Your own ({zone})", "a choice of time zone on a price chart: the one of the reader's device; {zone}: its name, as Europe/Paris"],
  ["lkZoneEx", "The exchange's ({zone})", "a choice of time zone on a price chart: that of the stock exchange; {zone}: its name, as America/New_York"],
  ["lkZoneDay", "These bars cover whole days, so their dates are the same in every time zone.", "a note under the time zone menu in the Appearance dialog of a price chart"],
  ["lkKept", "Kept in this browser, for every chart here.", "a note at the foot of the Appearance dialog: the choices are remembered by this browser only"],
  ["lkReset", "Back to the usual look", "button in the Appearance dialog of a price chart: forget every choice made there"],
  ["lkResetSay", "The chart has its usual look again.", "said to screen readers after 'Back to the usual look'"],
  ["lkDone", "Close appearance", "accessible name of the button that closes the Appearance dialog of a price chart"],
  ["ls", "Listen to the chart", "menu item: play the prices on the chart as notes, high notes for high prices; a free feature that runs in the browser"],
  ["lsStart", "Playing {name} from {from} to {to}: {count} notes, the lowest for {low}, the highest for {high}.", "said when the sound of the chart starts; {name}: the market; {from}, {to}: dates; {low}, {high}: prices"],
  ["lsMany", "Each note covers {n} bars.", "said after the sentence that starts with Playing, when several days share a note; {n}: a number from 2 up"],
  ["lsEnd", "End: {last}, {pct} since the start. Highest {high} on {highDate}, lowest {low} on {lowDate}.", "said when the sound of the chart has finished; {pct}: as +12.5%"],
  ["lsNo", "This browser cannot play the chart's sound.", "said when the browser has no way to make sounds"],
  ["lsPause", "Pause the sound", "button: hold the sound of the chart"],
  ["lsPlay", "Go on playing", "the same button while the sound of the chart is held"],
  ["lsStop", "Stop the sound", "button: end the sound of the chart"],
  ["lsStopped", "Sound stopped.", "said to screen readers when the sound of the chart was ended"],
  ["lsSpeed", "Speed of the sound", "label of a menu beside the sound's buttons: Slow, Normal, Fast"],
  ["lsSlow", "Slow speed", "a speed of the sound of the chart"],
  ["lsNormal", "Normal speed", "a speed of the sound of the chart"],
  ["lsFast", "Fast speed", "a speed of the sound of the chart"],
  ["mvLine", "Move a price line", "menu item and shortcut: take hold of a price line or price alert on the chart, to move it without dragging"],
  ["mvDraw", "Move a drawing", "menu item and shortcut: take hold of a drawing on the chart, to move it without dragging"],
  ["mvTitle", "Move: {name}", "over the buttons that move a line or a drawing on the chart; {name}: its label or kind, as 'Above $70,000' or 'Trend line'"],
  ["mvPrice", "New price", "label of the box where the reader types the price a line is moved to"],
  ["mvUp", "Up by {step}", "accessible name of a button that moves a price line up; {step}: an amount, as 500"],
  ["mvDown", "Down by {step}", "accessible name of a button that moves a price line down; {step}: an amount, as 500"],
  ["mvPut", "Put it here", "button: keep the line or drawing at its new place"],
  ["mvBack", "Put it back", "button: return the line or drawing to where it was"],
  ["mvTap", "Click or tap the chart where it should go, then press Put it here.", "a hint over the chart after a click on a price line; Put it here is the name of a button"],
  ["mvHeld", "{name}, {price}. Line {n} of {count}. Up and down arrows move it, with Shift ten steps; type a price; Enter puts it there; Escape puts it back.", "said to screen readers when a price line is taken hold of with the keyboard; {name}: its label; {n}, {count}: numbers"],
  ["mvAt", "{price}, {pct} from the last price.", "said while a price line is moved with the keyboard; {pct}: as -2.5%"],
  ["mvSet", "{name} put at {price}.", "said when a price line has been moved; {name}: its label"],
  ["mvNot", "{name} is back at {price}.", "said when moving a price line was cancelled; {name}: its label"],
  ["mvNone", "No line on this chart can be moved.", "said when the reader asks to move a price line and there is none"],
  ["mvBad", "That is not a price above zero.", "said when what was typed as a new price cannot be used"],
  ["mdNone", "There are no drawings on this chart.", "said when the reader asks to move a drawing and there is none"],
  ["mdHeld", "{kind}, drawing {n} of {count}. Arrow keys move it, with Shift ten steps; Space picks one of its points; Enter keeps it; Escape puts it back; Delete removes it.", "said to screen readers when a drawing is taken hold of with the keyboard; {kind}: as 'Trend line'"],
  ["mdAll", "Whole drawing", "a button beside a drawing being moved, and said: the arrows move all of it"],
  ["mdPoint", "Point {n}", "a button beside a drawing being moved, and said: the arrows move one of its points; {n}: 1, 2 or 3"],
  ["mdAt", "{part}: {date}, {price}.", "said while a drawing is moved with the keyboard; {part}: 'Whole drawing' or 'Point 1'; {date}: a date"],
  ["mdPart", "What to move", "accessible name of the button that goes from the whole drawing to each of its points"],
  ["mdLeft", "One bar earlier", "button that moves a drawing on the chart to the left by one day (or one bar)"],
  ["mdRight", "One bar later", "button that moves a drawing on the chart to the right by one day (or one bar)"],
  ["mdUp", "A little higher", "button that moves a drawing on the chart up"],
  ["mdDown", "A little lower", "button that moves a drawing on the chart down"],
  ["mdKept", "{kind} kept at its new place.", "said when a drawing has been moved; {kind}: as 'Trend line'"],
  ["pdView", "Move the view with buttons", "menu item and name of a row of buttons that scroll and zoom the chart, for people who cannot drag"],
  ["pdPane", "Pane heights", "name of two buttons that make a pane under the chart taller or shorter"],
  ["pdLeft", "Earlier prices", "button: scroll the chart to the left, back in time"],
  ["pdRight", "Later prices", "button: scroll the chart to the right, forward in time"],
  ["pdTaller", "Stretch the price scale", "button: make price moves on the chart look taller"],
  ["pdFlatter", "Squeeze the price scale", "button: make price moves on the chart look flatter"],
  ["pdUp", "Show higher prices", "button: move the price scale so that higher prices come into view"],
  ["pdDown", "Show lower prices", "button: move the price scale so that lower prices come into view"],
  ["pdPaneUp", "Move the line up: the lower pane gets taller", "button that changes the heights of two panes of the chart"],
  ["pdPaneDown", "Move the line down: the upper pane gets taller", "button that changes the heights of two panes of the chart"],
  ["pdClose", "Close these buttons", "button that puts away the row of buttons over the chart"],
  ["pdScale", "Prices from {from} to {to}.", "said after the price scale was stretched or moved; {from}, {to}: prices"],
  ["kLines", "Take hold of the next price line", "in the list of keyboard shortcuts of a price chart"],
  ["kDraws", "Take hold of the next drawing", "in the list of keyboard shortcuts of a price chart"],
  ["kListen", "Listen to the chart, or pause", "in the list of keyboard shortcuts of a price chart"],
  ["kStretch", "Stretch or squeeze the price scale", "in the list of keyboard shortcuts of a price chart"],
  ["kFit", "Fit the price scale again", "in the list of keyboard shortcuts of a price chart"],
  ["kMore", "L: price lines. D: drawings. P: listen to the chart. Question mark: the list of all keys.", "read by screen readers after the chart's other help on keys; the letters L, D and P are the keys themselves: keep them"]
];

// The colours of the ready pairs, [rising, falling], for light and dark backgrounds: each at least 4.5:1 on white and on
// the engine's dark background, the legend writes figures in them. Blue and orange stay apart for people with red-green
// (deuteranopia, protanopia) and blue-yellow (tritanopia) colour blindness. mono takes the colour of the text for both.
var ECA_PAIRS = {
  green: { light: ["#08875d", "#d1293d"], dark: ["#2fcf8f", "#ff5d6c"] },
  red: { light: ["#d1293d", "#08875d"], dark: ["#ff5d6c", "#2fcf8f"] },
  blue: { light: ["#0a4fa8", "#b4520a"], dark: ["#5aa9ff", "#ff9f40"] },
  mono: { light: ["var(--ec-ink)", "var(--ec-ink)"], dark: ["var(--ec-ink)", "var(--ec-ink)"] }
};
var ECA_PRE = [["", "lkPage"], ["green", "lkGreen"], ["red", "lkRed"], ["blue", "lkBlue"], ["mono", "lkMono"]];
var ECA_ENUM = { pair: { green: 1, red: 1, blue: 1, mono: 1 }, body: { hollow: 1 }, theme: { light: 1, dark: 1 }, grid: { h: 1, v: 1, none: 1 }, cross: { solid: 1, dot: 1, v: 1 }, zone: { utc: 1, own: 1, exchange: 1 } };
var ECA_COLOR = ["up", "down", "borderUp", "borderDown", "wickUp", "wickDown"];
var ECA_BOOL = ["border", "noWick", "strong", "noLast", "noInd", "noLines", "hilo", "noCut"]; // noCut: R6-faults
var ECA_TEXT = [1, 1.25, 1.5, 2];

// A look from outside (a kept one, a page's option), checked: only what differs from the usual one is kept.
function ecaLook(x) {
  var out = {}, k;
  if (!x || typeof x !== "object") return out;
  // 0: "as usual", kept only to say no to a page's own starting look.
  var all = ECA_COLOR.concat(ECA_BOOL, ["text", "pair", "body", "theme", "grid", "cross", "zone"]);
  for (k = 0; k < all.length; k++) if (x[all[k]] === 0) out[all[k]] = 0;
  for (k in ECA_ENUM) if (typeof x[k] === "string" && ECA_ENUM[k][x[k]] === 1) out[k] = x[k];
  for (k = 0; k < ECA_COLOR.length; k++) if (/^#[0-9a-f]{6}$/i.test(String(x[ECA_COLOR[k]] || ""))) out[ECA_COLOR[k]] = String(x[ECA_COLOR[k]]).toLowerCase();
  for (k = 0; k < ECA_BOOL.length; k++) if (x[ECA_BOOL[k]] === true) out[ECA_BOOL[k]] = true;
  if (ECA_TEXT.indexOf(+x.text) > 0) out.text = +x.text;
  return out;
}
// The contrast of two colours [r, g, b] as WCAG 2 defines it.
function ecaContrast(a, b) {
  function lum(c) { var o = 0, w = [0.2126, 0.7152, 0.0722]; for (var k = 0; k < 3; k++) { var v = c[k] / 255; o += w[k] * (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)); } return o; }
  var x = lum(a), y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
// The nearest of 1, 2, 5 times a power of ten at or under x (x above 0).
function ecaNice(x) {
  if (!(x > 0)) return 1;
  var e = Math.pow(10, Math.floor(Math.log(x) / Math.LN10 + 1e-9)), m = x / e;
  return +((m >= 5 ? 5 : m >= 2 ? 2 : 1) * e).toPrecision(12);
}
// A price as a person types it in the chart's locale: "70,250.5" in English, "70.250,5" in German, "70 250,5" in French,
// with Arabic or Persian digits too; a currency sign is passed over. NaN when it is no number.
// A point or a comma is read as the locale's sign between thousands only where it can be one (groups of three digits, of two as in
// India, the first not starting with 0). Where it cannot, it is the decimal sign, typed on a number pad or by habit: "70250.5" and
// "1.5" in German, "70250,5" in English. Until 27 December 2026 every point was dropped in the twelve languages of the site whose
// thousands sign is one, and "70250.5" was read as 702505. With both signs the last is the decimal sign: "1,234.5" in German.
// "1.250" in German stays 1250, as a German reader writes it.
function ecaParse(text, locale) {
  var s = String(text == null ? "" : text).slice(0, 80), dec = ".", grp = ",", f, neg = ""; // (no price is longer; a pasted page is not read through)
  s = s.replace(/[\u0660-\u0669]/g, function (c) { return String(c.charCodeAt(0) - 0x660); }).replace(/[\u06f0-\u06f9]/g, function (c) { return String(c.charCodeAt(0) - 0x6f0); });
  try {
    f = new Intl.NumberFormat(locale || "en", { minimumFractionDigits: 1, useGrouping: true }).format(1234567.5).replace(/[\u0660-\u0669\u06f0-\u06f9]/g, "1");
    var m = /\D(?=\d*$)/.exec(f), g = /\d(\D+)\d/.exec(f);
    if (m) dec = m[0];
    if (g) grp = g[1];
  } catch (e) { /* the English signs */ }
  s = s.replace(/[\s\u00a0\u202f'\u2019]/g, "");
  // The Arabic decimal sign and thousands sign are themselves in any locale, as the Arabic digits are.
  var arab = /[\u066b\u066c]/.test(s);
  if (arab) s = s.replace(/\u066c/g, "").replace(/\u066b/g, ".");
  if (!arab && ((dec === "." && grp === ",") || (dec === "," && grp === "."))) {
    s = s.replace(/^[^\d.,\-\u2212]+|[^\d.,]+$/g, "");
    if (/^[-\u2212]/.test(s)) { neg = "-"; s = s.slice(1); }
    s = ecaSigns(s, dec);
  } else {
    if (!arab) s = s.split(grp).join("");
    // Only one point and no decimal comma where the locale writes a comma: "70250.5" typed on a number pad.
    if (!arab && dec !== "." && (dec !== "," || s.indexOf(",") >= 0)) s = s.split(dec).join(".");
    s = s.replace(/^[^\d.\-\u2212]+|[^\d.]+$/g, "");
    if (/^[-\u2212]/.test(s)) { neg = "-"; s = s.slice(1); }
  }
  return /^(\d+\.?\d*|\.\d+)$/.test(s) ? +(neg + s) : NaN;
}
// Digits with points and commas as a number with a decimal point; "x" when they are no number. d: the locale's decimal sign, a point or a
// comma, the other being its sign between thousands. A locale with a decimal comma is read as English with the two signs changed over.
function ecaSigns(s, d) {
  if (d === ",") s = s.replace(/[.,]/g, function (c) { return c === "," ? "." : ","; });
  return /^(\d+|[1-9]\d{0,2}(,\d\d\d?)*,\d{3})?(\.\d*)?$/.test(s) ? s.replace(/,/g, "")
    : /^[1-9]\d{0,2}(\.\d\d\d?)*\.\d{3},\d*$/.test(s) ? s.replace(/\./g, "").replace(",", ".")
    : /^\d*,\d*$/.test(s) ? s.replace(",", ".") : "x";
}
// The notes for bars i0 to i1 of the closes c: at most max of them, each [the bar it stands at, its close]; each covers
// per bars and takes the last close among them, a gap (no close at all) stays as [bar, NaN].
function ecaNotes(c, i0, i1, max) {
  var n = i1 - i0 + 1, per = Math.max(1, Math.ceil(n / max)), out = [];
  for (var a = i0; a <= i1; a += per) {
    var v = NaN, at = Math.min(i1, a + per - 1);
    for (var i = at; i >= a; i--) if (c[i] === c[i]) { v = c[i]; at = i; break; }
    out.push([at, v]);
  }
  return { per: per, list: out };
}
// The pitch in hertz of a value u on a scale from lo to hi: ECA_LOW at the foot, ECA_OCTAVES octaves up at the top.
function ecaPitch(u, lo, hi) { return ECA_LOW * Math.pow(2, ECA_OCTAVES * (hi > lo ? (u - lo) / (hi - lo) : 0.5)); }

function ecaMake(ctx, handle) {
  var H = ECA_H, doc = ctx.doc, win = ctx.win, dead = false;
  function W() { return ctx.W(); }
  function o() { return ctx.o(); }
  function fill(t, v) { return H.fill(t, v); }
  function num(v, d) { return H.fmtNum(v, d, o().locale); }
  // A forced or stronger-contrast setting of the reader's system. (A stand-in page may answer yes to every question, so the
  // answer counts only when it repeats the question, as browsers' do.)
  function sys(q, word) { try { var m = win.matchMedia ? win.matchMedia(q) : null; return !!(m && m.matches && String(m.media || "").indexOf(word) >= 0); } catch (e) { return false; } }

  // ====================================================================================================================
  // How the chart looks
  // ====================================================================================================================
  var mine = {}, drawn = null;
  function readMine() {
    var raw = ctx.store.get(ECA_KEY), x = null;
    if (raw) try { x = JSON.parse(raw); } catch (e) { x = null; }
    mine = ecaLook(x || ECA_KEEP);
  }
  function hostLook() { return o().appearance && typeof o().appearance === "object" ? ecaLook(o().appearance) : {}; }
  // The page's starting look with the reader's choices over it (0: as usual, whatever the page asked for).
  function look() { var x = H.copy(hostLook(), mine), k; for (k in x) if (x[k] === 0) delete x[k]; return x; }
  function ownZone() { try { return win.Intl ? new win.Intl.DateTimeFormat().resolvedOptions().timeZone || "" : new Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { return ""; } }
  function exZone() { return typeof o().exchangeTimeZone === "string" ? o().exchangeTimeZone : ""; }
  function zoneOf(z) { return z === "utc" ? "UTC" : z === "own" ? ownZone() : z === "exchange" ? exZone() : ""; }
  function applyLook(first) {
    var m = drawn = look(), forced = sys("(forced-colors: active)", "forced"), strong = m.strong || sys("(prefers-contrast: more)", "contrast");
    var hollow = m.body === "hollow" || m.pair === "mono" || forced;
    m.hollowNow = hollow;
    if (first && !hollow && !strong && !hasAny(m)) return; // the usual look: nothing to do
    ctx.look({
      text: m.text || 1, lw: strong ? 1.5 : 1, candles: hollow || m.border || m.noWick || m.wickUp || m.wickDown ? candles : null, dim: hollow,
      grid: m.grid || "", cross: m.cross || "", noLast: !!m.noLast, noInd: !!m.noInd, noLines: !!m.noLines, noCut: !!m.noCut, theme: m.theme || "", zone: zoneOf(m.zone)
    });
    ctx.root.classList[strong ? "add" : "remove"]("ec-strong");
    ctx.root.classList.remove("ec-look-light", "ec-look-dark");
    if (m.theme) ctx.root.classList.add("ec-look-" + m.theme);
    setVar("--ec-text", m.text && m.text !== 1 ? String(m.text) : "");
    ctx.retheme();
    // At the start the engine does not know this add-on yet, so its reading of the colours has not asked colors() below:
    // they are set here, and read once more. (Without this a starting pair showed only on a chart with brand colours.)
    if (first) { colors(ctx.pal().dark); ctx.retheme(); }
    ctx.rezone();
    ctx.relayout();
  }
  function hasAny(m) { for (var k in m) if (k !== "hollowNow") return true; return false; }
  function setVar(name, v) {
    var s = ctx.root.style;
    if (!s.setProperty) return;
    if (v) s.setProperty(name, v); else s.removeProperty(name);
  }
  // Called by the engine just before it reads its colours: the pair for the background there is.
  function colors(dark) {
    var m = drawn || {}, p = m.pair ? ECA_PAIRS[m.pair][dark ? "dark" : "light"] : ["", ""];
    setVar("--ec-look-rise", m.up || p[0]);
    setVar("--ec-look-fall", m.down || p[1]);
  }
  // A new choice (null: forget them all), for this chart and every other on the page.
  function setMine(x) {
    mine = x ? ecaLook(x) : {};
    ECA_KEEP = x ? H.copy({}, mine) : null;
    var any = hasAny(mine);
    ctx.store.set(ECA_KEY, any ? JSON.stringify(mine) : null);
    for (var k = 0; k < ECA_LIVE.length; k++) ECA_LIVE[k].reread(mine);
    ctx.emit("appearance", H.copy({}, mine));
  }
  function change(part) {
    var x = H.copy({}, mine), h = hostLook();
    for (var k in part) if (part[k] === "" || part[k] === false || part[k] === 1 || part[k] === 0) { if (h[k]) x[k] = 0; else delete x[k]; } else x[k] = part[k];
    setMine(x);
  }

  // The candles with their own borders and wicks, or hollow when they rise: called by the engine's drawMain() in place of its
  // own loop, for the bars in view (S: their opens, highs, lows, closes; g: the body's and the wick's widths in device px).
  function candles(p, S, g, t) {
    var m = drawn, L = ctx.L(), v = ctx.view(), pal = ctx.pal(), c = ctx.base(), F = p.F, spd = L.sp * L.dpr, half = g.body >> 1, wh = g.wick >> 1, wide = g.body > g.wick * 2;
    var bw = Math.min(Math.max(g.wick, Math.round(1.4 * L.dpr)), Math.max(1, half >> 1));
    for (var pass = 0; pass < 2; pass++) {
      var col = pass ? pal.fall : pal.rise, wk = (pass ? m.wickDown : m.wickUp) || col, bd = (pass ? m.borderDown : m.borderUp) || col;
      // Three goes over the bars in view, so that the fill colour changes six times and not at every candle.
      for (var part = 0; part < 3; part++) {
        if (part === 0 && m.noWick) continue;
        if (part === 2 && !m.border) continue;
        c.fillStyle = part === 0 ? wk : part === 1 ? col : bd;
        for (var i = L.i0; i <= L.i1; i++) {
          var cv = S.c[i], ov = S.o[i];
          if (cv !== cv) continue;
          var up = t === "hollow" && i > 0 && S.c[i - 1] === S.c[i - 1] ? cv >= S.c[i - 1] : cv >= ov;
          if (up === !!pass) continue;
          var xc = Math.round((i - v.from) * spd), yo = Math.round(ctx.yd(p, F.f(ov))), yc = Math.round(ctx.yd(p, F.f(cv))), bt = Math.min(yo, yc), bb = Math.max(yo, yc);
          if (bt !== bt) continue;
          if (bb - bt < g.wick) { bt = Math.round((bt + bb) / 2) - wh; bb = bt + g.wick; }
          var hollow = cv >= ov && wide && (t === "hollow" || m.hollowNow);
          if (part === 0) {
            var y1 = Math.round(ctx.yd(p, F.f(S.h[i]))), y2 = Math.round(ctx.yd(p, F.f(S.l[i])));
            if (hollow) {
              if (bt > y1) c.fillRect(xc - wh, y1, g.wick, bt - y1);
              if (y2 > bb) c.fillRect(xc - wh, bb, g.wick, y2 - bb);
            } else c.fillRect(xc - wh, y1, g.wick, Math.max(g.wick, y2 - y1));
          } else if (part === 1 && !hollow) c.fillRect(xc - half, bt, g.body, bb - bt);
          else if (wide || part === 1) {
            // The outline: a hollow body in the candle's colour, or its border.
            var w = Math.min(bw, Math.max(1, bb - bt));
            c.fillRect(xc - half, bt, g.body, w);
            c.fillRect(xc - half, bb - w, g.body, w);
            c.fillRect(xc - half, bt, w, bb - bt);
            c.fillRect(xc - half + g.body - w, bt, w, bb - bt);
          }
        }
      }
    }
    return true;
  }
  // The highest and lowest price in view, as labels on the price axis.
  function tags(p, list) {
    if (!p.price || !drawn || !drawn.hilo) return;
    var L = ctx.L(), S = ctx.ohlc(), mm = [0, 0], pal = ctx.pal(), hi, lo;
    if (L.i1 < L.i0) return;
    H.rangeMinMax(S.h, S.BH, L.i0, L.i1, mm); hi = mm[1];
    H.rangeMinMax(S.l, S.BL, L.i0, L.i1, mm); lo = mm[0];
    if (!H.ok(hi) || !H.ok(lo)) return;
    list.push({ y: ctx.py(hi), text: W().h + " " + ctx.priceText(hi), bg: pal.muted, fg: pal.bg }, { y: ctx.py(lo), text: W().l + " " + ctx.priceText(lo), bg: pal.muted, fg: pal.bg });
  }

  // ---- the dialog ----
  function head(box, text) { var h = ctx.mk("div", "ec-lk-h", box); h.id = ctx.uid + "-lk" + (++lkN); h.textContent = text; return h.id; }
  var lkN = 0;
  function group(box, title) { var g = ctx.mk("div", "ec-lk-g", box); ctx.attr(g, "role", "group"); ctx.attr(g, "aria-labelledby", head(g, title)); return g; }
  // A row of buttons of which one is pressed: list [[value, text]], get() the value in use, set(value).
  function seg(box, list, get, set) {
    var r = ctx.mk("div", "ec-seg ec-lk-seg", box), all = [];
    for (var k = 0; k < list.length; k++) (function (v, text) {
      var b = ctx.mk("button", "", r);
      b.type = "button";
      b.textContent = text;
      ctx.on(b, "click", function () { set(v); });
      all.push([b, v]);
    })(list[k][0], list[k][1]);
    return function () { for (var j = 0; j < all.length; j++) ctx.attr(all[j][0], "aria-pressed", all[j][1] === get() ? "true" : "false"); };
  }
  function check(box, text, get, set) {
    var l = ctx.mk("label", "ec-fx-chk", box), i = ctx.mk("input", "", l);
    i.type = "checkbox";
    ctx.mk("span", "", l).textContent = text;
    ctx.on(i, "change", function () { set(i.checked); });
    return function () { i.checked = !!get(); };
  }
  function hex(c) { function h(v) { v = Math.round(v).toString(16); return v.length < 2 ? "0" + v : v; } return c ? "#" + h(c[0]) + h(c[1]) + h(c[2]) : "#000000"; }
  function picker(box, label, shown, get, set) {
    var l = ctx.mk("label", "ec-lk-col", box), i = ctx.mk("input", "", l);
    i.type = "color";
    ctx.mk("span", shown ? "" : "ec-vh", l).textContent = label;
    ctx.on(i, "input", function () { if (/^#[0-9a-f]{6}$/i.test(i.value)) set(i.value.toLowerCase()); });
    return function () { var v = get(); if (i.value !== v) i.value = v; };
  }
  function options(box, label, list, get, set) {
    var l = ctx.mk("label", "ec-lk-sel", box), s;
    ctx.mk("span", "ec-lk-h", l).textContent = label;
    s = ctx.mk("select", "", l);
    for (var k = 0; k < list.length; k++) { var op = ctx.mk("option", "", s); op.value = list[k][0]; op.textContent = list[k][1]; }
    ctx.on(s, "change", function () { set(s.value); });
    return { el: s, show: function () { s.value = get(); } };
  }
  var lookOpen = null;
  function lookBox() {
    var w = W(), box = ctx.mk("div", "ec-lk"), shows = [], k, g, row;
    function show() { for (var j = 0; j < shows.length; j++) shows[j](); }
    function set(part) { change(part); show(); }
    function cur() { return look(); }
    ctx.attr(box, "role", "dialog");
    var top = ctx.mk("div", "ec-lk-top", box), ti = ctx.mk("div", "ec-ty-title", top);
    ti.id = ctx.uid + "-lk";
    ti.textContent = w.lkTitle;
    ctx.attr(box, "aria-labelledby", ti.id);
    var x = ctx.mk("button", "ec-btn ec-ico-btn", top);
    x.type = "button"; x.title = w.lkDone;
    ctx.attr(x, "aria-label", w.lkDone);
    ctx.icon("close", x);
    ctx.on(x, "click", function () { ctx.closeMenu(true); });

    g = group(box, w.lkColors);
    var pres = ctx.mk("div", "ec-lk-pres", g);
    for (k = 0; k < ECA_PRE.length; k++) (function (id, key) {
      var b = ctx.mk("button", "ec-lk-pre", pres);
      b.type = "button";
      var gl = ctx.mk("span", "ec-lk-gl", b), a = ctx.mk("span", "ec-lk-c", gl), z = ctx.mk("span", "ec-lk-c ec-lk-c2", gl);
      ctx.attr(gl, "aria-hidden", "true");
      ctx.mk("span", "", b).textContent = w[key];
      ctx.on(b, "click", function () { set({ pair: id, up: "", down: "" }); });
      shows.push(function () {
        var c = cur(), pal = ctx.pal(), pr = id ? ECA_PAIRS[id][pal.dark ? "dark" : "light"] : ["var(--ec-rise)", "var(--ec-fall)"];
        a.style.color = pr[0]; z.style.color = pr[1];
        a.className = "ec-lk-c" + (id === "mono" ? " ec-lk-open" : "");
        ctx.attr(b, "aria-pressed", (c.pair || "") === id && !c.up && !c.down ? "true" : "false");
      });
    })(ECA_PRE[k][0], ECA_PRE[k][1]);
    row = ctx.mk("div", "ec-lk-row", g);
    shows.push(picker(row, w.lkOwnUp, true, function () { return hex(ctx.pal().riseC); }, function (v) { set({ up: v, down: cur().down || hex(ctx.pal().fallC) }); }));
    shows.push(picker(row, w.lkOwnDown, true, function () { return hex(ctx.pal().fallC); }, function (v) { set({ down: v, up: cur().up || hex(ctx.pal().riseC) }); }));
    var faint = ctx.mk("p", "ec-lk-note ec-lk-warn", g);
    ctx.attr(faint, "role", "status");
    shows.push(function () {
      var pal = ctx.pal(), bad = Math.min(ecaContrast(pal.riseC, pal.bgC), ecaContrast(pal.fallC, pal.bgC)) < 3;
      var text = bad ? w.lkFaint : "";
      if (faint.textContent !== text) faint.textContent = text;
    });

    g = group(box, w.lkCandles);
    shows.push(seg(g, [["", w.lkFill], ["hollow", w.lkHollow]], function () { return cur().body || (cur().pair === "mono" ? "hollow" : ""); }, function (v) { set({ body: v }); }));
    function part(name, onNow, onSet, a, b) {
      var r = ctx.mk("div", "ec-lk-row", g);
      shows.push(check(r, name, onNow, onSet));
      var cols = ctx.mk("span", "ec-lk-cols", r);
      shows.push(picker(cols, fill(w.lkPartUp, { part: name }), false, function () { return cur()[a] || hex(ctx.pal().riseC); }, function (v) { var q = {}; q[a] = v; set(q); }));
      shows.push(picker(cols, fill(w.lkPartDown, { part: name }), false, function () { return cur()[b] || hex(ctx.pal().fallC); }, function (v) { var q = {}; q[b] = v; set(q); }));
      shows.push(function () { cols.hidden = !onNow(); });
    }
    part(w.lkBorder, function () { return cur().border; }, function (v) { set({ border: v }); }, "borderUp", "borderDown");
    part(w.lkWick, function () { return !cur().noWick; }, function (v) { set({ noWick: !v }); }, "wickUp", "wickDown");

    g = group(box, w.lkBack);
    shows.push(seg(g, [["", w.lkAuto], ["light", w.lkLight], ["dark", w.lkDark]], function () { return cur().theme || ""; }, function (v) { set({ theme: v }); }));
    shows.push(check(g, w.lkStrong, function () { return cur().strong; }, function (v) { set({ strong: v }); }));
    g = group(box, w.lkGrid);
    shows.push(seg(g, [["", w.lkGridAll], ["h", w.lkGridH], ["v", w.lkGridV], ["none", w.lkGridNo]], function () { return cur().grid || ""; }, function (v) { set({ grid: v }); }));
    g = group(box, w.lkText);
    var sizes = [];
    for (k = 0; k < ECA_TEXT.length; k++) sizes.push([ECA_TEXT[k], H.fmtPct(ECA_TEXT[k] * 100, 0, o().locale)]);
    shows.push(seg(g, sizes, function () { return cur().text || 1; }, function (v) { set({ text: v }); }));
    g = group(box, w.lkLabels);
    shows.push(check(g, w.lkLast, function () { return !cur().noLast; }, function (v) { set({ noLast: !v }); }));
    shows.push(check(g, w.lkInd, function () { return !cur().noInd; }, function (v) { set({ noInd: !v }); }));
    shows.push(check(g, w.lkLines, function () { return !cur().noLines; }, function (v) { set({ noLines: !v }); }));
    shows.push(check(g, w.lkHiLo, function () { return cur().hilo; }, function (v) { set({ hilo: v }); }));
    // R6-faults: one enormous volume bar is drawn cut, or not.
    if (ctx.hasVol()) {
      g = group(box, w.volumeW);
      shows.push(check(g, w.rfCutSet, function () { return !cur().noCut; }, function (v) { set({ noCut: !v }); }));
    }
    g = ctx.mk("div", "ec-lk-g", box);
    var cr = options(g, w.lkCross, [["", w.lkDash], ["solid", w.lkSolid], ["dot", w.lkDot], ["v", w.lkVert]], function () { return cur().cross || ""; }, function (v) { set({ cross: v }); });
    shows.push(cr.show);
    var zl = [["", w.lkZonePage], ["utc", w.lkZoneUtc]];
    if (ownZone()) zl.push(["own", fill(w.lkZoneOwn, { zone: ownZone().replace(/_/g, " ") })]);
    if (exZone()) zl.push(["exchange", fill(w.lkZoneEx, { zone: exZone().replace(/_/g, " ") })]);
    var zn = options(g, w.lkZone, zl, function () { return cur().zone || ""; }, function (v) { set({ zone: v }); });
    shows.push(zn.show);
    if (!ctx.intraday()) { zn.el.disabled = true; var nt = ctx.mk("p", "ec-lk-note", g); nt.id = ctx.uid + "-lkz"; nt.textContent = w.lkZoneDay; ctx.attr(zn.el, "aria-describedby", nt.id); }
    ctx.mk("p", "ec-lk-note", box).textContent = w.lkKept;
    var foot = ctx.mk("div", "ec-lk-foot", box), rs = ctx.mk("button", "ec-fx-btn", foot);
    rs.type = "button";
    rs.textContent = w.lkReset;
    ctx.on(rs, "click", function () { setMine(null); show(); ctx.announce(W().lkResetSay); });
    shows.push(function () { rs.disabled = !hasAny(mine); });
    show();
    lookOpen = { box: box, show: show };
    box.ecOnClose = function () { lookOpen = null; };
    return box;
  }
  function gear() { var TB = ctx.TB(); return B.gear && !B.gear.hidden ? B.gear : TB.more && !TB.more.hidden ? TB.more : TB.type || null; }
  function openLook() {
    var b = gear();
    if (!b || o().appearance === false) return;
    ctx.closeMenu(false);
    ctx.toggleMenu(b, lookBox);
    if (lookOpen) { var f = lookOpen.box.querySelector ? lookOpen.box.querySelector("[aria-pressed=true]") : null; if (f && f.focus) f.focus(); }
  }

  // ====================================================================================================================
  // Moving without a drag
  // ====================================================================================================================
  var mv = null, pad = null, tapT = 0;
  // The lines the keyboard can move, highest price first: the engine's own draggable ones, then the other add-ons'.
  function movables() {
    var out = [], ls = ctx.lines(), k, j;
    for (k = 0; k < ls.length; k++) if (ls[k].drag) out.push(lineItem(ls[k]));
    var more = ctx.ask("movables");
    for (k = 0; k < more.length; k++) for (j = 0; j < more[k].length; j++) if (more[k][j] && H.ok(more[k][j].price)) out.push(more[k][j]);
    out.sort(function (a, b) { return b.price - a.price; });
    return out;
  }
  function lineItem(ln) {
    return {
      id: ln.id, ln: ln, label: ctx.lineText(ln) || W().mvLine, price: ln.price,
      set: function (v) { this.ln.price = v; this.ln.moving = true; ctx.want(true); },
      done: function (v) { this.ln.price = v; this.ln.moving = false; ctx.want(true); ctx.emit("line", { id: this.ln.id, price: v }); },
      cancel: function () { this.ln.price = this.price; this.ln.moving = false; ctx.want(true); }
    };
  }
  function tickOf(price) {
    var t = H.num(o().tickSize);
    if (t > 0) return t;
    return Math.pow(10, -ctx.priceDp(price));
  }
  // A price brought onto the ticks: 0.1 + 0.2 stays 0.3.
  function onTick(v, tick) { var d = 0; while (d < 12 && Math.abs(Math.round(tick * Math.pow(10, d)) - tick * Math.pow(10, d)) > 1e-9) d++; return +(Math.round(v / tick) * tick).toFixed(d); }
  function bigStep() { var p = ctx.panes()[0], F = p.F, hi = F.g(p.max), lo = F.g(p.min); return Math.max(ecaNice(Math.abs(hi - lo) / 40), tickOf(mv.at)); }
  function fromLast(v) { var l = ctx.lastClose(); return H.ok(l) && l ? ctx.pctText((v / l - 1) * 100) : ""; }

  // Takes hold of a line. kbd: from the keyboard, so say how to go on and leave the focus on the chart.
  function takeLine(it, kbd, n, count) {
    letGo(false);
    closePad();
    stopSound(false);
    mv = { kind: "line", it: it, from: it.price, at: it.price };
    showBar(!kbd);
    if (kbd) ctx.announce(fill(W().mvHeld, { name: it.label, price: ctx.moneyText(it.price), n: num(n, 0), count: num(count, 0) }));
    else ctx.hint(W().mvTap, 3500);
    ctx.stage.classList.add("ec-moving");
    ctx.want();
  }
  function stepLines(back) {
    var list = movables(), at = -1, k;
    if (!list.length) { ctx.announce(W().mvNone); ctx.flash(W().mvNone); return; }
    if (mv && mv.kind === "line") for (k = 0; k < list.length; k++) if (list[k].id === mv.it.id && (list[k].ln || null) === (mv.it.ln || null)) at = k;
    // The one held goes back first: only Enter puts a line anywhere.
    if (mv && mv.kind === "line" && mv.at !== mv.from) { mv.it.cancel(); list = movables(); }
    at = at < 0 ? (back ? list.length - 1 : 0) : (at + (back ? list.length - 1 : 1)) % list.length;
    mv = mv && mv.kind === "line" ? null : mv;
    takeLine(list[at], true, at + 1, list.length);
  }
  function lineTo(v, say) {
    if (!mv || !H.ok(v) || v <= 0) return false;
    var tick = tickOf(v);
    mv.at = Math.max(tick, onTick(v, tick));
    mv.it.set(mv.at);
    fillBar();
    if (say) ctx.announce(fill(W().mvAt, { price: ctx.moneyText(mv.at), pct: fromLast(mv.at) }));
    ctx.want(true);
    return true;
  }

  // ---- drawings ----
  function partsOf(dr) {
    var sh = ctx.drawShape(dr), out = ["body"], k;
    if (sh.ok && sh.handles) for (k = 0; k < sh.handles.length && out.length < 30; k++) if (typeof sh.handles[k].k === "number" && dr.points.length > 1 && !/^(brush|marker)$/.test(dr.type)) out.push(sh.handles[k].k);
    return out;
  }
  function handleXY(dr, part) {
    var sh = ctx.drawShape(dr), k, q = dr.points[0], x, y;
    for (k = 0; sh.handles && k < sh.handles.length; k++) if (part === "body" || sh.handles[k].k === part) return { x: sh.handles[k].x, y: sh.handles[k].y };
    if (part !== "body") return null;
    // A stroke (brush, highlighter) shows no handles: its first point then (or the corner, for a shape that has none on the chart).
    x = ctx.X(ctx.indexAtTime(q.t)); y = ctx.py(q.price);
    return { x: x === x ? x : 0, y: y === y ? y : 0 };
  }
  function takeDrawing(dr, kbd, n, count) {
    letGo(true);
    closePad();
    stopSound(false);
    // Bring it into view: its first point to the middle when it is off the screen.
    var i = ctx.indexAtTime(dr.points[0].t), v = ctx.view(), w = v.to - v.from;
    if (H.ok(i) && (i < v.from || i > v.to)) { ctx.setView(i - w / 2, i + w / 2); handle.flush(); }
    ctx.drawSelect(dr.id);
    mv = { kind: "draw", dr: dr, parts: partsOf(dr), pi: 0, keep: ctx.drawCopy(dr), moved: false };
    showBar(!kbd);
    ctx.stage.classList.add("ec-moving");
    if (kbd) ctx.announce(fill(W().mdHeld, { kind: W()[dr.type] || dr.type, n: num(n, 0), count: num(count, 0) }));
    ctx.want();
  }
  function stepDrawings(back) {
    var list = ctx.drawings().filter(function (d) { return !d.hidden && ((!d.show && !ctx.replayOn()) || ctx.drawShape(d).ok); }), cur = mv && mv.kind === "draw" ? mv.dr.id : ctx.drawSel(), at = -1, k;
    if (!list.length) { ctx.announce(W().mdNone); ctx.flash(W().mdNone); return; }
    for (k = 0; k < list.length; k++) if (list[k].id === cur) at = k;
    at = at < 0 ? (back ? list.length - 1 : 0) : mv ? (at + (back ? list.length - 1 : 1)) % list.length : at;
    takeDrawing(list[at], true, at + 1, list.length);
  }
  function partName() { var p = mv.parts[mv.pi]; return p === "body" ? W().mdAll : fill(W().mdPoint, { n: num(p + 1, 0) }); }
  function drawPlace() {
    var p = mv.parts[mv.pi], q = mv.dr.points[p === "body" ? 0 : p] || mv.dr.points[0];
    return fill(W().mdAt, { part: partName(), date: H.ok(q.t) ? ctx.dateText(q.t, ctx.intraday() ? "shortT" : "short") : "\u2013", price: H.ok(q.price) ? ctx.moneyText(q.price) : "\u2013" });
  }
  function nudge(bars, steps, say) {
    var dr = mv.dr, a = handleXY(dr, mv.parts[mv.pi]), p = ctx.panes()[0];
    var no = ctx.drawWhy(dr);
    if (no) { ctx.hint(no); ctx.announce(no); return; }
    if (!a || !p) return;
    ctx.drawDrag(dr, mv.parts[mv.pi], a, { x: a.x + bars * ctx.L().sp, y: a.y - steps * p.h / 100 });
    mv.moved = true;
    fillBar();
    if (say) ctx.announce(drawPlace());
  }
  function drawTo(pt) {
    var a = handleXY(mv.dr, mv.parts[mv.pi]);
    if (ctx.drawWhy(mv.dr)) { ctx.hint(ctx.drawWhy(mv.dr)); return; }
    if (!a) return;
    ctx.drawDrag(mv.dr, mv.parts[mv.pi], a, pt);
    mv.moved = true;
    fillBar();
  }

  // Ends the move. keep: at its new place (a line then sends its event), else back where it was.
  function letGo(keep, say) {
    if (!mv) return;
    var g = mv;
    mv = null;
    hideBar();
    ctx.stage.classList.remove("ec-moving");
    if (g.kind === "line") {
      if (keep && g.at !== g.from) { g.it.done(g.at); if (say) ctx.announce(fill(W().mvSet, { name: g.it.label, price: ctx.moneyText(g.at) })); }
      else { g.it.cancel(); if (say) ctx.announce(fill(W().mvNot, { name: g.it.label, price: ctx.moneyText(g.from) })); }
    } else if (g.moved) {
      if (keep) { ctx.drawChanged(); if (say) ctx.announce(fill(W().mdKept, { kind: W()[g.dr.type] || g.dr.type })); }
      else {
        var q = g.keep.points, k;
        for (k = 0; k < g.dr.points.length && k < q.length; k++) { if (H.ok(q[k].t)) g.dr.points[k].t = q[k].t; g.dr.points[k].price = q[k].price; }
        g.dr._bx = null;
      }
    }
    ctx.want(true);
  }
  // The buttons' "Put it here" and "Put it back".
  function finish(keep) { letGo(keep, true); ctx.focusStage(); }

  // ---- the bar of buttons ----
  var barEl = null, mvIn = null, mvUp = null, mvDn = null, mvPart = null;
  function holder(cls, label) {
    var e = ctx.mk("div", "ec-mv " + cls, ctx.stage), stop = function (ev) { if (ev && ev.stopPropagation) ev.stopPropagation(); };
    ctx.attr(e, "role", "group");
    ctx.attr(e, "aria-label", label);
    ctx.attr(e, "dir", win.getComputedStyle && win.getComputedStyle(ctx.root).direction === "rtl" ? "rtl" : "ltr");
    var ev = ["pointerdown", "pointerup", "pointermove", "dblclick", "wheel", "mousedown"];
    for (var k = 0; k < ev.length; k++) ctx.on(e, ev[k], stop);
    return e;
  }
  function ibtn(parent, icon, label, fn, cls) {
    var b = ctx.mk("button", "ec-btn ec-ico-btn" + (cls ? " " + cls : ""), parent);
    b.type = "button";
    b.title = label;
    ctx.attr(b, "aria-label", label);
    if (icon) ctx.icon(icon, b);
    ctx.on(b, "click", fn);
    return b;
  }
  function tbtn(parent, text, fn, cls) {
    var b = ctx.mk("button", "ec-fx-btn " + (cls || ""), parent);
    b.type = "button";
    b.textContent = text;
    ctx.on(b, "click", fn);
    return b;
  }
  function hideBar() { if (barEl && barEl.parentNode) barEl.parentNode.removeChild(barEl); barEl = mvIn = mvUp = mvDn = mvPart = null; }
  function showBar(focus) {
    hideBar();
    var w = W(), g = mv, name = g.kind === "line" ? g.it.label : w[g.dr.type] || g.dr.type;
    barEl = holder("ec-mv-move", fill(w.mvTitle, { name: name }));
    ctx.mk("span", "ec-mv-t", barEl).textContent = fill(w.mvTitle, { name: name });
    var r = ctx.mk("span", "ec-mv-r", barEl);
    if (g.kind === "line") {
      mvDn = ibtn(r, "down", "", function () { lineTo(mv.at - bigStep(), true); });
      var l = ctx.mk("label", "", r);
      ctx.mk("span", "ec-vh", l).textContent = w.mvPrice;
      mvIn = ctx.mk("input", "ec-mv-in", l);
      mvIn.type = "text";
      mvIn.inputMode = "decimal";
      mvIn.maxLength = 40;
      ctx.attr(mvIn, "autocomplete", "off");
      ctx.on(mvIn, "input", function () { var v = ecaParse(mvIn.value, o().locale); if (v > 0) { typing = true; lineTo(v, false); typing = false; } });
      ctx.on(mvIn, "keydown", function (e) {
        if (e.key === "Enter") {
          e.preventDefault(); if (e.stopPropagation) e.stopPropagation();
          var v = ecaParse(mvIn.value, o().locale);
          if (v > 0) { lineTo(v, false); finish(true); } else { ctx.announce(W().mvBad); ctx.flash(W().mvBad); }
        } else if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); lineTo(mv.at + (e.key === "ArrowUp" ? 1 : -1) * tickOf(mv.at) * (e.shiftKey ? 10 : 1), true); }
      });
      mvUp = ibtn(r, "up", "", function () { lineTo(mv.at + bigStep(), true); });
    } else {
      ctx.attr(r, "dir", "ltr"); // the chart runs left to right on every page, and so do the arrows
      if (g.parts.length > 1) { mvPart = tbtn(r, "", function () { nextPart(); }, "ec-mv-part"); }
      ibtn(r, "left", w.mdLeft, function () { nudge(-1, 0, true); });
      ibtn(r, "right", w.mdRight, function () { nudge(1, 0, true); });
      ibtn(r, "up", w.mdUp, function () { nudge(0, 1, true); });
      ibtn(r, "down", w.mdDown, function () { nudge(0, -1, true); });
    }
    var f = ctx.mk("span", "ec-mv-r", barEl);
    tbtn(f, w.mvPut, function () { finish(true); }, "ec-fx-save");
    tbtn(f, w.mvBack, function () { finish(false); });
    ctx.on(barEl, "keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); if (e.stopPropagation) e.stopPropagation(); finish(false); } });
    fillBar();
    if (focus) { var t = mvIn || barEl.querySelector && barEl.querySelector("button"); if (t && t.focus) t.focus(); }
  }
  var typing = false;
  // The bar stands at the foot of the chart, or at its head while what is moved is down there, so it never covers it.
  function placeBar() {
    var h = (barEl.offsetHeight || 44) + 24, foot = ctx.L().timeTop - h, q = mv.kind === "line" ? { y: ctx.py(mv.at) } : handleXY(mv.dr, mv.parts[mv.pi]);
    barEl.classList[q && q.y > foot ? "add" : "remove"]("ec-mv-top");
  }
  function fillBar() {
    if (!barEl || !mv) return;
    placeBar();
    var w = W();
    if (mv.kind === "line") {
      if (!typing) mvIn.value = num(mv.at, Math.max(0, Math.min(12, decimalsOf(mv.at))));
      var st = ctx.priceText(bigStep());
      mvUp.title = fill(w.mvUp, { step: st }); ctx.attr(mvUp, "aria-label", mvUp.title);
      mvDn.title = fill(w.mvDown, { step: st }); ctx.attr(mvDn, "aria-label", mvDn.title);
    } else if (mvPart) { mvPart.textContent = partName(); mvPart.title = w.mdPart; }
  }
  function decimalsOf(v) { var s = String(v), k = s.indexOf("."); return Math.max(ctx.priceDp(v), k < 0 ? 0 : s.length - k - 1); }
  function nextPart() { mv.pi = (mv.pi + 1) % mv.parts.length; fillBar(); ctx.announce(drawPlace()); ctx.want(); }

  // ---- buttons for the view and the panes ----
  function closePad(focus) {
    if (!pad) return;
    var had = pad.contains && pad.contains(doc.activeElement), b = pad.back; // R8-faults: back
    if (pad.parentNode) pad.parentNode.removeChild(pad);
    pad = null;
    if (focus || had) { if (b && b.parentNode && !b.hidden && b.focus) b.focus(); else ctx.focusStage(); }
  }
  function sayScale() {
    var p = ctx.panes()[0];
    if (!p) return;
    ctx.announce(p.mode === "percent" ? fill(W().pdScale, { from: H.fmtPct(p.min, 1, o().locale, true), to: H.fmtPct(p.max, 1, o().locale, true) }) : fill(W().pdScale, { from: ctx.moneyText(p.F.g(p.min)), to: ctx.moneyText(p.F.g(p.max)) }));
  }
  function scroll(by) { var v = ctx.view(), w = v.to - v.from; ctx.setView(v.from + by * w, v.to + by * w); ctx.sayView(); }
  function stretch(dy) { var p = ctx.panes()[0]; if (!p) return; ctx.stretch(p, dy); sayScale(); }
  function shift(by) { var p = ctx.panes()[0]; if (!p) return; var d = (p.max - p.min) * by; p.auto = false; p.min += d; p.max += d; ctx.fitRange(p); ctx.want(true); ctx.refreshToolbar(); sayScale(); }
  function fit() { var p = ctx.panes()[0]; if (!p) return; p.auto = true; ctx.want(true); ctx.refreshToolbar(); ctx.flush(); sayScale(); }
  function openPad(moveBy, focus) {
    var w = W();
    letGo(false);
    var from = focus && doc.activeElement !== doc.body ? doc.activeElement : null;
    closePad();
    pad = holder("ec-mv-pad", moveBy ? w.pdPane : w.pdView);
    pad.back = from;
    var r = ctx.mk("span", "ec-mv-r", pad);
    ctx.attr(r, "dir", "ltr");
    if (moveBy) {
      ctx.mk("span", "ec-mv-t", r).textContent = w.pdPane;
      ibtn(r, "up", w.pdPaneUp, function () { moveBy(-20); });
      ibtn(r, "down", w.pdPaneDown, function () { moveBy(20); });
    } else {
      ibtn(r, "left", w.pdLeft, function () { scroll(-0.5); });
      ibtn(r, "right", w.pdRight, function () { scroll(0.5); });
      ibtn(r, "plus", w.cmdZoomIn, function () { ctx.zoomAt(0.8); ctx.sayView(); });
      ibtn(r, "minus", w.cmdZoomOut, function () { ctx.zoomAt(1.25); ctx.sayView(); });
      ctx.mk("span", "ec-dbar-sep", r);
      ibtn(r, "taller", w.pdTaller, function () { stretch(-40); });
      ibtn(r, "flatter", w.pdFlatter, function () { stretch(40); });
      ibtn(r, "up", w.pdUp, function () { shift(0.15); });
      ibtn(r, "down", w.pdDown, function () { shift(-0.15); });
      tbtn(r, w.auto, fit, "ec-mv-part").title = w.autoTip;
    }
    ibtn(r, "close", w.pdClose, function () { closePad(true); });
    ctx.on(pad, "keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); if (e.stopPropagation) e.stopPropagation(); closePad(true); } });
    if (focus) { var b = pad.querySelector ? pad.querySelector("button") : null; if (b && b.focus) b.focus(); }
  }
  // A click or tap that did nothing else: on an axis it brings the buttons (a moment later, as a double click there means
  // "fit again"); on the chart it puts them away.
  function tap(pt, z) {
    if (!z) return;
    if (tapT) { ctx.unlater(tapT); tapT = 0; return; }
    if (z.k === "plot") { closePad(); return; }
    if (o().toolbar === false) return;
    tapT = ctx.later(function () { tapT = 0; if (!dead && !pad) openPad(null, false); }, 340);
  }

  // ---- keys ----
  function key(e) {
    var k = e.key, up = k === "ArrowUp", dn = k === "ArrowDown", lt = k === "ArrowLeft", rt = k === "ArrowRight", big = e.shiftKey ? 10 : 1, kl = typeof k === "string" && k.length === 1 ? k.toLowerCase() : k;
    if (e.ctrlKey || e.metaKey || e.altKey || ctx.busy()) return false;
    if (snd && k === "Escape") { stopSound(true); return true; }
    if (mv) {
      if (k === "Escape") { if (mv.kind === "draw" && !mv.moved) { letGo(false); ctx.drawSelect(null); } else letGo(false, true); return true; }
      if (k === "Enter") {
        if (mv.kind === "draw" && !mv.moved) { letGo(false); return false; } // Enter on a note edits it, as before
        letGo(true, true);
        return true;
      }
      if (mv.kind === "line") {
        if (up || dn) { lineTo(mv.at + (up ? 1 : -1) * big * tickOf(mv.at), true); return true; }
        if (k === "PageUp" || k === "PageDown") { lineTo(mv.at + (k === "PageUp" ? 1 : -1) * bigStep(), true); return true; }
        if (/^[0-9.,\u0660-\u0669\u06f0-\u06f9]$/.test(k)) { mvIn.value = k; mvIn.focus(); if (mvIn.setSelectionRange) mvIn.setSelectionRange(k.length, k.length); return true; }
      } else {
        if (up || dn || lt || rt) { nudge(lt ? -big : rt ? big : 0, up ? big : dn ? -big : 0, true); return true; }
        if (k === " ") { nextPart(); return true; }
        if (k === "Delete" || k === "Backspace") { letGo(false); return false; } // the engine removes it
      }
    }
    if (kl === "l") { stepLines(e.shiftKey); return true; }
    if (kl === "d") { stepDrawings(e.shiftKey); return true; }
    if (kl === "p" && o().listen !== false) { if (snd) pauseSound(); else listen(); return true; }
    if (kl === "a") { fit(); return true; }
    if ((up || dn) && e.shiftKey) { stretch(up ? -20 : 20); return true; }
    if ((up || dn) && ctx.panes()[0] && !ctx.panes()[0].auto) { shift(up ? 0.05 : -0.05); return true; }
    if (snd && (lt || rt || k === "Home" || k === "End")) stopSound(false); // the reader looks at a bar: the sound ends there
    return false;
  }

  // ---- what the pointer does while something is held: the press puts it there, and a drag goes on moving it ----
  function down(pt, z) {
    if (!mv || z.k !== "plot" || !z.p || !z.p.price) return false;
    if (mv.kind === "line") lineTo(ctx.priceAt(pt.y), false); else drawTo(pt);
    return true;
  }
  function moveTo(pt) { if (!mv) return; if (mv.kind === "line") lineTo(ctx.priceAt(pt.y), false); else drawTo(pt); }

  // The line or point in hand, marked: a stronger line with a grip at each end, a ring round the point.
  function over(c, pic) {
    if (!mv || pic) return;
    var L = ctx.L(), d = L.dpr, pal = ctx.pal(), y, x;
    c.save();
    c.beginPath();
    c.rect(0, 0, ctx.R(L.plotW), ctx.R(L.timeTop));
    c.clip();
    c.strokeStyle = c.fillStyle = pal.accent;
    c.lineWidth = 2 * d;
    if (mv.kind === "line") {
      y = Math.round(ctx.py(mv.at) * d);
      if (y === y) {
        c.beginPath(); c.moveTo(0, y); c.lineTo(ctx.R(L.plotW), y); c.stroke();
        for (x = 0; x < 2; x++) { c.beginPath(); c.arc(x ? ctx.R(L.plotW) - 9 * d : 9 * d, y, 5 * d, 0, Math.PI * 2); c.fillStyle = pal.bg; c.fill(); c.stroke(); }
      }
    } else if (mv.parts[mv.pi] !== "body") {
      var h = handleXY(mv.dr, mv.parts[mv.pi]);
      if (h && h.x === h.x && h.y === h.y) { c.beginPath(); c.arc(h.x * d, h.y * d, 9 * d, 0, Math.PI * 2); c.stroke(); }
    }
    c.restore();
  }
  // setLines() brought other lines while one is held (an alert came in from elsewhere): the held one is found again by its
  // id and keeps the place it was moved to; when it is gone the move ends.
  function linesNew() {
    if (!mv || mv.kind !== "line" || !mv.it.ln) return;
    var ls = ctx.lines(), k;
    for (k = 0; k < ls.length; k++) if (ls[k].drag && ls[k].id && ls[k].id === mv.it.id) {
      var at = mv.at, moved = mv.at !== mv.from;
      mv.it = lineItem(ls[k]); mv.from = ls[k].price;
      if (moved) mv.it.set(at); else { mv.at = mv.from; fillBar(); }
      return;
    }
    mv = null;
    hideBar();
    ctx.stage.classList.remove("ec-moving");
  }

  // ====================================================================================================================
  // Listen to the chart
  // ====================================================================================================================
  var snd = null, sBar = null, sP = null, sAt = null, speed = 1;
  function audio() { return win.AudioContext || win.webkitAudioContext || null; }
  // A sound stopped before it began (Firefox starts none until the reader has pressed something) is no error to report.
  function quiet(p) { if (p && p.catch) p.catch(function () {}); }
  function listen(opt) {
    var A = audio(), D = ctx.D(), L = ctx.L(), w = W();
    if (opt && ECA_SPEEDS[+opt.speed]) speed = +opt.speed; // ("length" is no speed)
    if (!A) { ctx.announce(w.lsNo); ctx.flash(w.lsNo); return false; }
    if (!D.n || L.i1 < L.i0) return false;
    letGo(false);
    closePad();
    stopSound(false);
    var p = ctx.panes()[0], N = ecaNotes(D.c, L.i0, L.i1, ECA_NOTES), lo = Infinity, hi = -Infinity, il = -1, ih = -1, first = -1, last = -1, k;
    for (k = 0; k < N.list.length; k++) {
      var v = N.list[k][1], u = v === v ? p.F.f(v) : NaN;
      if (u !== u) continue;
      if (first < 0) first = k;
      last = k;
      if (u < lo) { lo = u; il = k; }
      if (u > hi) { hi = u; ih = k; }
    }
    if (first < 0) return false;
    var ac;
    try { ac = new A(); } catch (e) { ctx.announce(w.lsNo); return false; }
    if (ac.resume) quiet(ac.resume());
    var osc = ac.createOscillator(), gain = ac.createGain(), pan = ac.createStereoPanner ? ac.createStereoPanner() : null;
    osc.type = "triangle";
    gain.gain.value = 0;
    osc.connect(gain);
    if (pan) { gain.connect(pan); pan.connect(ac.destination); } else gain.connect(ac.destination);
    osc.start();
    snd = { ac: ac, osc: osc, gain: gain, pan: pan, N: N.list, per: N.per, k: first, last: last, lo: lo, hi: hi, il: il, ih: ih, first: first, next: 0, seen: [], hold: false, tmr: 0, F: p.F, t0: 0 };
    buildSound();
    ctx.announce(fill(w.lsStart, { name: ctx.chartName(), from: ctx.barDate(N.list[first][0], true), to: ctx.barDate(N.list[last][0], true), count: num(last - first + 1, 0), low: ctx.moneyText(N.list[il][1]), high: ctx.moneyText(N.list[ih][1]) }) +
      (N.per > 1 ? " " + fill(w.lsMany, { n: num(N.per, 0) }) : ""));
    // A moment first, so that a screen reader has begun to say what is played.
    snd.next = ac.currentTime + 1;
    pump();
    return true;
  }
  // Every 40 ms: the notes of the next quarter of a second are handed to the audio clock, and the crosshair goes to the
  // note that sounds now.
  function pump() {
    if (!snd) return;
    var S = snd, now = S.ac.currentTime, gap = 1 / ECA_SPEEDS[speed];
    while (!S.hold && S.k <= S.last && S.next < now + 0.25) {
      var n = S.N[S.k], v = n[1], t = Math.max(S.next, now + 0.01);
      if (v === v) {
        var hz = ecaPitch(S.F.f(v), S.lo, S.hi);
        S.osc.frequency.setValueAtTime(hz, t);
        S.gain.gain.setValueAtTime(0.0001, t);
        S.gain.gain.linearRampToValueAtTime(0.16, t + Math.min(0.012, gap * 0.2));
        S.gain.gain.linearRampToValueAtTime(0.0001, t + gap * 0.92);
        if (S.pan) S.pan.pan.setValueAtTime(S.last > S.first ? -0.7 + 1.4 * (S.k - S.first) / (S.last - S.first) : 0, t);
        ticks(S, S.k ? S.N[S.k - 1][0] + 1 : n[0], n[0], t);
      }
      S.seen.push([t, n[0]]);
      S.next = t + gap;
      S.k++;
    }
    while (S.seen.length && S.seen[0][0] <= now) {
      var i = S.seen.shift()[1];
      ctx.setCross(i, NaN, ctx.panes()[0], "listen");
      if (sAt) sAt.textContent = ctx.barDate(i, true) + " \u00b7 " + ctx.priceText(ctx.D().c[i]);
    }
    if (!S.hold && S.k > S.last && !S.seen.length && now > S.next) { endSound(); return; }
    S.tmr = ctx.later(pump, 40);
  }
  // A short tick over the note for each marker on its bars: high for a buy, low for a sell, between for a note.
  function ticks(S, a, b, t) {
    for (var i = Math.max(0, a), n = 0; i <= b && n < 3; i++) {
      var ms = ctx.marksAt(i);
      for (var j = 0; j < ms.length && n < 3; j++, n++) {
        var q = S.ac.createOscillator(), g = S.ac.createGain();
        q.type = "square";
        q.frequency.value = ms[j].side === "buy" ? 1760 : ms[j].side === "sell" ? 110 : 1320;
        g.gain.setValueAtTime(0.09, t + n * 0.03);
        g.gain.linearRampToValueAtTime(0.0001, t + n * 0.03 + 0.045);
        q.connect(g); g.connect(S.ac.destination);
        q.start(t + n * 0.03); q.stop(t + n * 0.03 + 0.05);
      }
    }
  }
  function pauseSound() {
    if (!snd) return;
    snd.hold = !snd.hold;
    // Held: what is already with the audio clock (a quarter of a second) sounds to its end, and goes on from there.
    if (!snd.hold) snd.next = snd.ac.currentTime + 0.05;
    showSound();
  }
  function closeAudio() {
    var S = snd;
    snd = null;
    if (!S) return;
    ctx.unlater(S.tmr);
    try { S.osc.stop(); } catch (e) { /* ended */ }
    if (S.ac.close) try { quiet(S.ac.close()); } catch (e) { /* closed */ }
    var had = sBar && sBar.contains && sBar.contains(doc.activeElement);
    if (sBar && sBar.parentNode) sBar.parentNode.removeChild(sBar);
    sBar = sP = sAt = null;
    if (had) ctx.focusStage();
    ctx.relayout();
  }
  function endSound() {
    var S = snd, w = W(), a = S.N[S.first][1], z = S.N[S.last][1];
    closeAudio();
    ctx.hideCross();
    ctx.announce(fill(w.lsEnd, { last: ctx.moneyText(z), pct: a ? ctx.pctText((z / a - 1) * 100) : "\u2013", high: ctx.moneyText(S.N[S.ih][1]), highDate: ctx.barDate(S.N[S.ih][0], true), low: ctx.moneyText(S.N[S.il][1]), lowDate: ctx.barDate(S.N[S.il][0], true) }));
  }
  function stopSound(say) { if (!snd) return; closeAudio(); if (say) { ctx.hideCross(); ctx.announce(W().lsStopped); } }
  function buildSound() {
    var w = W();
    sBar = ctx.mk("div", "ec-replay ec-listen", ctx.root);
    ctx.attr(sBar, "role", "group");
    ctx.attr(sBar, "aria-label", w.ls);
    ctx.root.insertBefore(sBar, ctx.stage);
    sP = ibtn(sBar, "pause", w.lsPause, function () { pauseSound(); });
    ibtn(sBar, "stop", w.lsStop, function () { stopSound(true); });
    var l = ctx.mk("label", "ec-ls-sp", sBar);
    ctx.mk("span", "ec-vh", l).textContent = w.lsSpeed;
    var s = ctx.mk("select", "", l), names = [w.lsSlow, w.lsNormal, w.lsFast];
    for (var k = 0; k < 3; k++) { var op = ctx.mk("option", "", s); op.value = String(k); op.textContent = names[k]; }
    s.value = String(speed);
    ctx.on(s, "change", function () { speed = H.clamp(+s.value || 0, 0, 2); });
    sAt = ctx.mk("span", "ec-rp-at", sBar);
    ctx.on(sBar, "keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); if (e.stopPropagation) e.stopPropagation(); stopSound(true); } });
    ctx.relayout();
  }
  function showSound() {
    if (!sP) return;
    while (sP.firstChild) sP.removeChild(sP.firstChild);
    ctx.icon(snd.hold ? "play" : "pause", sP);
    var lb = snd.hold ? W().lsPlay : W().lsPause;
    sP.title = lb;
    ctx.attr(sP, "aria-label", lb);
  }
  // The page is out of sight (another tab, a locked phone): the sound stops, as nobody sees where it is.
  function onHide() { if (doc.hidden) stopSound(false); }

  // ====================================================================================================================
  // Menus, palette, keys, the handle
  // ====================================================================================================================
  var B = {};
  function openGear(b) {
    ctx.toggleMenu(b, function () {
      var box = ctx.mk("div", ""), w = W();
      ctx.attr(box, "role", "menu");
      ctx.attr(box, "aria-label", w.setTip);
      items(function (text, fn, on) { ctx.menuItem(box, text, on === undefined ? null : on, function () { ctx.closeMenu(true); fn(); }, on === undefined ? "menuitem" : "menuitemcheckbox"); });
      return box;
    });
  }
  function items(add) {
    var w = W();
    if (o().appearance !== false) add(w.lkTitle, openLook);
    if (o().listen !== false) add(snd ? w.lsStop : w.ls, function () { if (snd) stopSound(true); else { listen(); ctx.focusStage(); } });
    add(w.pdView, function () { openPad(null, true); });
    if (movables().length) add(w.mvLine, function () { ctx.focusStage(); stepLines(false); });
    if (ctx.drawings().length) add(w.mvDraw, function () { ctx.focusStage(); stepDrawings(false); });
    // R6-events: another add-on's switches, from its settings() hook: { text, on, fn }.
    var more = ctx.ask("settings"), k;
    for (k = 0; k < more.length; k++) add(more[k].text, more[k].fn, !!more[k].on);
  }
  function commands(add) {
    var w = W(), m = look(), k;
    if (o().appearance !== false) {
      add("look", w.cmdView, w.lkTitle + "\u2026", openLook, {});
      for (k = 0; k < ECA_PRE.length; k++) (function (id, text) { add("look:" + (id || "page"), w.lkTitle, text, function () { change({ pair: id, up: "", down: "" }); }, { on: (m.pair || "") === id && !m.up, kw: w.lkColors }); })(ECA_PRE[k][0], w[ECA_PRE[k][1]]);
    }
    if (o().listen !== false) add("listen", w.cmdTools, snd ? w.lsStop : w.ls, function () { if (snd) stopSound(true); else listen(); }, { key: "P" });
    add("pad", w.cmdView, w.pdView, function () { openPad(null, true); }, {});
    add("view:earlier", w.cmdView, w.pdLeft, function () { scroll(-0.5); }, {});
    add("view:later", w.cmdView, w.pdRight, function () { scroll(0.5); }, {});
    add("scale:taller", w.cmdScale, w.pdTaller, function () { stretch(-40); }, { key: w.kbShift + "+\u2191" });
    add("scale:flatter", w.cmdScale, w.pdFlatter, function () { stretch(40); }, { key: w.kbShift + "+\u2193" });
    add("scale:up", w.cmdScale, w.pdUp, function () { shift(0.15); }, {});
    add("scale:down", w.cmdScale, w.pdDown, function () { shift(-0.15); }, {});
    add("move:line", w.cmdTools, w.mvLine, function () { ctx.focusStage(); stepLines(false); }, { off: !movables().length, key: "L" });
    add("move:drawing", w.cmdTools, w.mvDraw, function () { ctx.focusStage(); stepDrawings(false); }, { off: !ctx.drawings().length, key: "D" });
  }

  ctx.icons.sliders = "M2.5 4h5.2M10.8 4h2.7M7.7 4a1.55 1.55 0 1 0 3.1 0a1.55 1.55 0 1 0-3.1 0M2.5 8h1.7M7.3 8h6.2M4.2 8a1.55 1.55 0 1 0 3.1 0a1.55 1.55 0 1 0-3.1 0M2.5 12h6.2M11.8 12h1.7M8.7 12a1.55 1.55 0 1 0 3.1 0a1.55 1.55 0 1 0-3.1 0";
  ctx.icons.close = "M4 4l8 8M12 4l-8 8";
  ctx.icons.up = "M8 12.5v-9M4 7l4-4 4 4";
  ctx.icons.down = "M8 3.5v9M4 9l4 4 4-4";
  ctx.icons.left = "M12.5 8h-9M7 4 3 8l4 4";
  ctx.icons.right = "M3.5 8h9M9 4l4 4-4 4";
  ctx.icons.plus = "M8 3.5v9M3.5 8h9";
  ctx.icons.minus = "M3.5 8h9";
  ctx.icons.taller = "M8 1.8v12.4M5.2 4.4 8 1.8l2.8 2.6M5.2 11.6 8 14.2l2.8-2.6";
  ctx.icons.flatter = "M8 1.5v4.8M5.6 4.2 8 6.4l2.4-2.2M8 14.5V9.7M5.6 11.8 8 9.6l2.4 2.2M3 8h10";
  ctx.icons.stop = "M4 4h8v8H4z";

  handle.getAppearance = function () { return H.copy({}, mine); };
  handle.setAppearance = function (part) { if (part === null) setMine(null); else change(part || {}); return handle; };
  handle.resetAppearance = function () { setMine(null); return handle; };
  handle.listen = function (opt) { return listen(opt); };
  handle.stopListening = function () { stopSound(true); return handle; };

  // The screen reader's help on the keys of this file, after the engine's.
  var help = ctx.mk("p", "ec-vh", ctx.root), desc = ctx.stage.getAttribute("aria-describedby") || "";
  help.id = ctx.uid + "-keys3";
  function helpText() { help.textContent = W().kMore; }
  helpText();
  ctx.attr(ctx.stage, "aria-describedby", desc.replace(ctx.uid + "-sum", help.id + " " + ctx.uid + "-sum"));
  // On the document and on media queries: the engine's on() keeps these, takes them away with the chart, and while the
  // chart's element is out of the document (awayNow()).
  ctx.on(doc, "visibilitychange", onHide);
  ["(forced-colors: active)", "(prefers-contrast: more)"].forEach(function (q) { try { ctx.on(win.matchMedia(q), "change", function () { applyLook(false); }); } catch (e) { /* no media queries */ } });

  var self = {
    reread: function (x) { mine = H.copy({}, x); applyLook(false); if (lookOpen) lookOpen.show(); },
    // Out of the document without destroy(), and back in it (the engine's awayNow()): out of the list of charts that hear of
    // a new look meanwhile, so that nothing here keeps the chart in memory, and back in it with the look of that moment.
    rest: function (yes) {
      var k = ECA_LIVE.indexOf(self);
      if (yes) { stopSound(false); if (k >= 0) ECA_LIVE.splice(k, 1); }
      else if (k < 0) { ECA_LIVE.push(self); readMine(); applyLook(false); }
    },
    colors: colors, tags: tags, over: over, key: key, down: down, move: function (pt) { moveTo(pt); }, tap: tap, lines: linesNew,
    line: function (ln) { if (!mv) takeLine(lineItem(ln), false, 1, 1); },
    sep: function (k, moveBy) { openPad(moveBy, false); },
    hover: function (pt, z) { return mv && z && z.k === "plot" ? (mv.kind === "line" ? "ec-ns" : "ec-move") : ""; },
    toolbarEnd: function (g, list) {
      B.gear = ctx.iconBtn(g, "sliders", W().setTip, function () { openGear(B.gear); });
      ctx.attr(B.gear, "aria-haspopup", "menu");
      ctx.attr(B.gear, "aria-expanded", "false");
      list.push(B.gear);
    },
    more: function (box, sub, act) {
      var w = W();
      if (B.gear && !B.gear.hidden) return;
      if (o().appearance !== false) sub(w.lkTitle, "", lookBox);
      items(function (text, fn, on) { if (text !== w.lkTitle) act(text, on === undefined ? null : on, fn); });
    },
    commands: commands,
    keys: function (rows) {
      var w = W(), sh = w.kbShift, at = rows.length - 1;
      rows.splice(at, 0, [["L"], w.kLines], [["D"], w.kDraws], [[sh + "+\u2191", sh + "+\u2193"], w.kStretch], [["A"], w.kFit]);
      if (o().listen !== false) rows.splice(at + 4, 0, [["P"], w.kListen]);
    },
    data: function (how) { if (how === "set") { stopSound(false); if (mv) letGo(false); closePad(); } },
    options: function (part) { if ("labels" in part) helpText(); if ("appearance" in part) applyLook(false); },
    // A drawing removed or replaced (undo, Delete, another page's list) while it is held: the move ends.
    event: function (name) {
      if (name !== "drawings" || !mv || mv.kind !== "draw") return;
      var l = ctx.drawings(), k;
      for (k = 0; k < l.length; k++) if (l[k] === mv.dr) return;
      mv = null; hideBar(); ctx.stage.classList.remove("ec-moving");
    },
    close: function () {
      dead = true;
      stopSound(false);
      if (tapT) ctx.unlater(tapT);
      var k = ECA_LIVE.indexOf(self);
      if (k >= 0) ECA_LIVE.splice(k, 1);
    },
    _test: { mv: function () { return mv; }, snd: function () { return snd; }, movables: movables, pad: function () { return pad; } }
  };
  ECA_LIVE.push(self);
  readMine();
  drawn = look();
  applyLook(true);
  return self;
}

ecAddon({
  name: "access",
  setup: function (h) {
    ECA_H = h;
    var have = {}, k;
    for (k = 0; k < h.words.length; k++) have[h.words[k][0]] = 1;
    for (k = 0; k < ECA_WORDS.length; k++) if (!have[ECA_WORDS[k][0]]) h.words.push(ECA_WORDS[k]);
  },
  make: ecaMake
});

export { ecaLook, ecaContrast, ecaNice, ecaParse, ecaNotes, ecaPitch, ECA_WORDS, ECA_PAIRS };
