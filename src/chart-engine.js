// The exchanges.com price chart: an interactive chart of one market's bars, drawn on canvas with no outside code, for
// every page that shows a price history and for the embeds other sites put on their pages. Plain ES5 (var, function,
// no arrow functions, classes or template strings) like src/series-view.js. Its only import is the indicator maths of
// src/series-view.js, so that a figure on the chart is the figure everywhere else on the site; scripts/build.mjs drops
// that line and wraps this file as public/chart.js, which sets window.EXCH (the names bound to window.EXS). Nothing
// here touches window or document when the file is loaded, so node can import it for the tests. Every exported name
// starts ec.
//
// var c = EXCH.ecCreate(el, options) fills an empty element with the chart and returns its handle:
//   c.setData({ t: [ms], o, h, l, c, v })   o, h, l and v may be missing or hold nulls; c is required. Float64Array
//                                           columns of one length are read fastest and, where they are already in the
//                                           chart's form, kept without a copy (ecBarsCols): do not change them afterwards
//   c.prepend(bars)                         older bars put before the ones held (a reader scrolled back): the same chart
//                                           as setData() with all of them; what is in view stays in view
//   c.pending() / c.ready()                 with 5,000 bars or more the prices are drawn first and the indicators worked
//                                           out between the next frames (section 8, computeInds): how many still wait
//                                           (the event "settled" when none does), and all of them done now, live readiness
//                                           too; flush() and toPNG() also wait for none. options.lazy: false: as before
//   c.update(bar)                           appends a bar, or replaces the last one when its time is the same; costs the
//                                           same however long the history is (src/chart-time.js); a list of bars too
//   c.getInterval() / c.getIntervals()      the length of a bar as shown, of options.intervals (section 19)
//   c.setOptions(partial)                   any option (see EC_DEFAULTS); redraws
//   c.setMarkers([{ t, side: "buy"|"sell"|"note", price?, text?, id?, detail?: [["Quantity", "0.5"], ...] }])
//                                           the marker under the pointer shows these in a box; events "marker", "markerclick"
//   c.setLines([{ price, label?, kind?: "stop"|"target"|"entry"|"plain", dash?, color?, t? }])  t: from when it holds, for replay
//   c.setRanges([{ from, to, label? }])     shaded spans of time
//   c.setCompare([{ name, t: [ms], c: [] }]) other markets as % change lines; turns the % scale on
//   c.setDrawings(list) / c.getDrawings()   lines, shapes, notes, price ranges and Fibonacci tools (section 14; more
//                                           from src/chart-drawings2.js, which registers through ecDrawPlugin)
//   c.getLayout() / c.resetLayout()         with options.remember: the reader's choices kept in this browser for it
//   c.getSpan() / c.setSpan(a, b) / c.setCrosshair(t)   for charts side by side; see ecSync(charts) (section 15)
//     (setSpan moves only that chart: its "range" event says sync: true and ecSync passes it on to no other; to move
//     joined charts together, use setVisible, or let the reader pan)
//   c.setVisible(fromMs, toMs) / c.fit() / c.reset()
//   c.on(event, fn) returns a function that stops listening. Events: "crosshair" (bar index or -1, values),
//     "range" ({ from, to } ms of the first and last bar in view), "drawings" (the list), "options" (what a person
//     changed in the toolbar: type, indicators, scale)
//   c.getState() / c.setState(state)        everything a person set up on the chart as one small object, and back; with
//                                           options.share also c.share(), the Share dialog (src/chart-share.js, R5-share)
//   c.toPNG()  a data: address of the chart as drawn, with the credit in a corner
//   c.resize() / c.flush() / c.destroy()
//   With src/chart-types.js loaded (it is in public/chart.js): c.undo() / c.redo() / c.history(), c.commands(query),
//     c.runCommand(id), c.openCommands(); the types renko, linebreak, kagi, pnf, range, volcandle, hilo and columns,
//     with options.typeSettings; the event "history" ({ undo, redo }). See section 17.
//   With src/chart-studies.js loaded (it is in public/chart.js too; R5-studies): c.studies.add(type, settings?) gives
//     the new indicator's id, .patch(id, part), .remove(id), .hide(id), .move(id, -1 | 1), .alone(id), .settings(id);
//     forty more indicators; an entry of options.indicators may carry id, src, colors, widths, dashes and hidden (see
//     ecIndSpec), so a chart can hold EMA 9, 21, 50 and 200 at once.
//
// How it is organised (each part has a heading below):
//   1  small helpers              7  the instance: page parts and state
//   2  words                      8  data, indicators, markers and the rest
//   3  numbers and dates          9  layout and scales
//   4  ticks and time labels      10 drawing the base layer
//   5  series maths               11 the overlay, legend and words for screen readers
//   6  colours                    12 pointer, touch, wheel and keyboard
//                                 13 toolbar, menus, data table, picture, full screen, themes
//                                 14 drawings and kept layouts
//                                 15 drawings and layouts checked, charts side by side (ecSync)
//                                 18 add-ons: trading, tests and other files that join a chart (ecAddon)
//                                 17 the chart types, undo and command palette plugin (src/chart-types.js)
//                                 19 intervals: longer bars made from the ones handed in (src/chart-time.js)
//
// The view is held in bar indexes, not times: bar i is centred on index i and takes [i - 0.5, i + 0.5], so days without
// trading leave no gaps (as TradingView draws). view.from and view.to are the indexes at the left and right edges of the
// plot. Prices go through the pane's scale (normal, log or percent) to a "scale value" u, and u to a pixel row.

import { hsSMA, hsEMA, hsRSI, hsMACD, hsBoll, hsDonchian, hsATR, hsROC, hsWMA, hsHMA, hsVWMA, hsKeltner, hsSAR, hsIchimoku, hsSupertrend, hsLinReg, hsStoch, hsStochRSI, hsCCI, hsWillR, hsADX, hsOBV, hsMom, hsMFI, hsCMF, hsAO, hsTRIX, hsRMA, hsStdev, hsSource, hsMA, hsDEMA, hsTEMA, hsKAMA, hsALMA, hsMcGinley, hsPctB, hsBBW, hsHistVol, hsAroon, hsVortex, hsChop, hsDPO, hsPPO, hsTSI, hsUO, hsConnorsRSI, hsFisher, hsCoppock, hsKST, hsElderRay, hsForce, hsEOM, hsADL, hsChaikinOsc, hsKlinger, hsPVT, hsRelVol, hsVWAP, hsVolProfile, hsPivots, hsHiLoSpan, hsFractals, hsZigZag, hsChandelier, hsCandles, HS_PATTERNS } from "./series-view.js";
// The mark "Charts by Exchanges.com" on every chart (22 December 2026); in the same wrapper, like the licence below.
import { ecmDraw, ecmGuard, ecmLinkAt, ecmPress, ecmPut } from "./chart-mark.js";
// The licence key (round 4; src/chart-licence.js): since 1.14.0 a page's own name above the mark needs none, and a key is
// only checked and reported. scripts/build.mjs puts the file into the same wrapper, so this line is dropped there like the one above.
import { ecLicenceCheck } from "./chart-licence.js";

// r4-formula: the custom formula language (round 4)
import { ecFormulaSpec, ecFormulaRun, ecFormulaKeep, ecFormulaEditor, ecFormulaLimits, ecFormulaInputs, ecFormulaSet, ecFormulaMessage, ecFormulaCompile, ecFormulaLabDoor } from "./chart-formula.js";

// R5-data: live bars that cost the same however long the history is, and other intervals (round 5)
import { eciUse, eciSet, eciBlock, eciBlockOf, eciWrite, eciFit, eciPut, eciLive, eciLivePut, eciWait, eciRes, eciResOf, eciCan, eciName, eciSession, eciClockFor, eciUtcDays, eciAggregate, eciAggPut, eciLeft } from "./chart-time.js";

// ======================================================================================================================
// 1. Small helpers
// ======================================================================================================================

function ecOk(x) { return typeof x === "number" && isFinite(x); }
// The most markers, and the most shaded ranges, that a frame draws (of more in view: the later ones), and the most price
// lines a chart keeps (the first given): a frame's work has an end whatever a page hands in. 200,000 markers took four
// seconds a frame.
var EC_MOST = 2000;
function ecClamp(x, a, b) { return x < a ? a : x > b ? b : x; }
function ecNum(x) { if (x === null || x === undefined || x === "") return NaN; x = +x; return isFinite(x) ? x : NaN; }
// A time that a Date can hold (ms; 8.64e15 is its limit): a stamp in nanoseconds went in as a bar and then stopped every picture ("Invalid time value").
function ecTimeOk(x) { return x >= -8.64e15 && x <= 8.64e15; }
// The option "indicators" as a list of its own. Anything that is no list is none (a text was read letter by letter, a
// number stopped the chart): the library says the same of it since 1.12.3.
function ecIndList(x) { return Object.prototype.toString.call(x) === "[object Array]" ? x.slice() : []; }
function ecLog10(x) { return Math.log(x) / Math.LN10; }
// The power of ten of a positive number, exactly (Math.log can land a hair under a whole number: log10(1000) = 2.9999...).
function ecExp10(a) {
  var e = Math.floor(ecLog10(a));
  if (Math.pow(10, e + 1) <= a) e++;
  else if (Math.pow(10, e) > a) e--;
  return e;
}
function ecCopy(dst, src) { if (src) for (var k in src) if (Object.prototype.hasOwnProperty.call(src, k)) dst[k] = src[k]; return dst; }
// "{name} closed at {c}" with the values given; a missing value leaves nothing.
function ecFill(tpl, vals) {
  return String(tpl == null ? "" : tpl).replace(/\{(\w+)\}/g, function (m, k) { return vals && vals[k] != null ? String(vals[k]) : ""; });
}
// The first index whose time is at or after t in a sorted array (n when none).
function ecAtOrAfter(t, n, x) { var lo = 0, hi = n; while (lo < hi) { var m = (lo + hi) >> 1; if (t[m] < x) lo = m + 1; else hi = m; } return lo; }
// The last index whose time is at or before x (-1 when none).
function ecAtOrBefore(t, n, x) { var lo = 0, hi = n; while (lo < hi) { var m = (lo + hi) >> 1; if (t[m] <= x) lo = m + 1; else hi = m; } return lo - 1; }
var ecSeq = 0;
var EC_DASH = "\u2013";

// ======================================================================================================================
// 2. Words
// ======================================================================================================================
// Every word the chart shows, in English, with a note for translators. The site passes its translations as
// options.labels ({ key: text }); ecLabels() hands it this list so it can make them _t() calls. Templates hold
// {placeholders}; numbers and dates in them are already written in the chart's locale.

var EC_WORDS = [
  ["toolbar", "Chart tools", "accessible name of the row of buttons above a price chart"],
  ["periods", "Period", "accessible name of the group of period buttons (1M, 1Y, All)"],
  ["type", "Type", "button that opens the menu of chart types (candles, line ...); keep short"],
  ["typeTip", "Chart type", "tooltip of the Type button"],
  ["indicators", "Indicators", "button that opens the menu of indicators (moving averages, RSI ...)"],
  ["log", "Log", "toggle button for a logarithmic price scale; keep very short"],
  ["logTip", "Logarithmic price scale", "tooltip of the Log button"],
  ["pct", "%", "toggle button for a percentage scale; keep very short"],
  ["pctTip", "Percentage scale: change from the first bar in view", "tooltip of the % button"],
  ["auto", "Auto", "toggle button: fit the price scale to the bars in view; keep short"],
  ["autoTip", "Fit the price scale to the bars in view", "tooltip of the Auto button"],
  ["reset", "Reset", "button that resets the chart's zoom and scale"],
  ["resetTip", "Reset the view (or double-click the chart)", "tooltip of the Reset button"],
  ["full", "Full screen", "button that shows the chart on the whole screen"],
  ["fullExit", "Exit full screen", "the same button while the chart fills the screen"],
  ["save", "Save picture", "button that downloads the chart as a PNG picture"],
  ["saveName", "chart", "file name of the saved picture, before the market's name and the date; letters only"],
  ["table", "Data table", "button that shows the bars in view as a table"],
  ["tableHide", "Hide data table", "the same button while the table is shown"],
  ["candles", "Candles", "chart type: candlesticks"],
  ["hollow", "Hollow candles", "chart type: hollow candlesticks"],
  ["bars", "Bars", "chart type: OHLC bars"],
  ["heikin", "Heikin Ashi", "chart type: Heikin Ashi candles (a proper name, usually not translated)"],
  ["line", "Line", "chart type: a line through the closing prices"],
  ["area", "Area", "chart type: a line with the area under it shaded"],
  ["baseline", "Baseline", "chart type: a line coloured above and below the first price in view"],
  ["step", "Step line", "chart type: a line in steps"],
  ["sma", "Simple moving average", "indicator name in the menu"],
  ["ema", "Exponential moving average", "indicator name in the menu"],
  ["boll", "Bollinger Bands", "indicator name in the menu"],
  ["donchian", "Donchian channel", "indicator name in the menu"],
  ["rsi", "Relative strength index", "indicator name in the menu"],
  ["macd", "MACD", "indicator name in the menu (moving average convergence divergence)"],
  ["atr", "Average true range", "indicator name in the menu"],
  ["volume", "Volume in its own pane", "menu item: show trading volume in a pane under the chart"],
  ["smaS", "SMA", "short name of the simple moving average in the chart's legend"],
  ["emaS", "EMA", "short name of the exponential moving average in the legend"],
  ["bollS", "BB", "short name of Bollinger Bands in the legend"],
  ["donchianS", "DC", "short name of the Donchian channel in the legend"],
  ["rsiS", "RSI", "short name of the relative strength index in the legend"],
  ["macdS", "MACD", "short name of MACD in the legend"],
  ["atrS", "ATR", "short name of the average true range in the legend"],
  ["volS", "Vol", "short word for trading volume in the legend"],
  ["n", "Length", "an indicator's setting: the number of bars it averages"],
  ["k", "Deviations", "Bollinger Bands' setting: how many standard deviations wide"],
  ["fast", "Fast", "MACD's setting: the length of the fast average"],
  ["slow", "Slow", "MACD's setting: the length of the slow average"],
  ["sig", "Signal", "MACD's setting: the length of the signal line"],
  // indicators added Dec 18
  ["wma", "Weighted moving average", "indicator name in the menu"],
  ["hma", "Hull moving average", "indicator name in the menu (Hull: a proper name)"],
  ["vwma", "Volume-weighted moving average", "indicator name in the menu"],
  ["keltner", "Keltner Channels", "indicator name in the menu (Keltner: a proper name)"],
  ["psar", "Parabolic SAR", "indicator name in the menu (SAR: stop and reverse)"],
  ["ichimoku", "Ichimoku Cloud", "indicator name in the menu (Ichimoku: a proper name, usually not translated)"],
  ["supertrend", "Supertrend", "indicator name in the menu (a proper name, usually not translated)"],
  ["linreg", "Linear regression channel", "indicator name in the menu: a straight line fitted through the last prices, with a band on each side"],
  ["stoch", "Stochastic oscillator", "indicator name in the menu"],
  ["stochrsi", "Stochastic RSI", "indicator name in the menu (RSI: relative strength index)"],
  ["cci", "Commodity channel index", "indicator name in the menu"],
  ["willr", "Williams %R", "indicator name in the menu (Williams: a proper name)"],
  ["adx", "Average directional index (DMI)", "indicator name in the menu (DMI: directional movement index)"],
  ["obv", "On-balance volume", "indicator name in the menu"],
  ["mom", "Momentum", "indicator name in the menu: the change in price over a number of bars"],
  ["roc", "Rate of change", "indicator name in the menu: the change in price over a number of bars, in percent"],
  ["mfi", "Money flow index", "indicator name in the menu"],
  ["cmf", "Chaikin money flow", "indicator name in the menu (Chaikin: a proper name)"],
  ["ao", "Awesome Oscillator", "indicator name in the menu (a proper name, usually not translated)"],
  ["trix", "TRIX", "indicator name in the menu (triple exponential average; usually not translated)"],
  ["wmaS", "WMA", "short name of the weighted moving average in the chart's legend"],
  ["hmaS", "HMA", "short name of the Hull moving average in the legend"],
  ["vwmaS", "VWMA", "short name of the volume-weighted moving average in the legend"],
  ["keltnerS", "KC", "short name of the Keltner Channels in the legend"],
  ["psarS", "SAR", "short name of the parabolic SAR in the legend"],
  ["ichimokuS", "Ichimoku", "short name of the Ichimoku Cloud in the legend"],
  ["supertrendS", "Supertrend", "short name of the Supertrend in the legend"],
  ["linregS", "LinReg", "short name of the linear regression channel in the legend"],
  ["stochS", "Stoch", "short name of the stochastic oscillator in the legend"],
  ["stochrsiS", "Stoch RSI", "short name of the stochastic RSI in the legend"],
  ["cciS", "CCI", "short name of the commodity channel index in the legend"],
  ["willrS", "%R", "short name of Williams %R in the legend"],
  ["adxS", "ADX", "short name of the average directional index in the legend; its values are the ADX, +DI and -DI"],
  ["obvS", "OBV", "short name of on-balance volume in the legend"],
  ["momS", "Mom", "short name of momentum in the legend"],
  ["rocS", "ROC", "short name of the rate of change in the legend"],
  ["mfiS", "MFI", "short name of the money flow index in the legend"],
  ["cmfS", "CMF", "short name of Chaikin money flow in the legend"],
  ["aoS", "AO", "short name of the Awesome Oscillator in the legend"],
  ["trixS", "TRIX", "short name of TRIX in the legend"],
  ["mult", "ATR multiple", "an indicator's setting (Keltner Channels, Supertrend): how many average true ranges wide"],
  ["an", "ATR length", "Keltner Channels' setting: the number of bars of the average true range"],
  ["af0", "Start", "parabolic SAR's setting: the acceleration factor it starts with"],
  ["afInc", "Increment", "parabolic SAR's setting: how much the acceleration factor grows at each new high or low"],
  ["afMax", "Maximum", "parabolic SAR's setting: the largest acceleration factor"],
  ["conv", "Conversion", "Ichimoku's setting: the length of the conversion line (tenkan-sen)"],
  ["base", "Base", "Ichimoku's setting: the length of the base line (kijun-sen)"],
  ["spanB", "Span B", "Ichimoku's setting: the length of leading span B (senkou span B)"],
  ["disp", "Displacement", "Ichimoku's setting: how many bars the cloud is drawn ahead and the lagging span behind"],
  ["sk", "%K smoothing", "a stochastic's setting: the length of the average that smooths the %K line"],
  ["sd", "%D smoothing", "a stochastic's setting: the length of the average that makes the %D line"],
  ["rn", "RSI length", "the stochastic RSI's setting: the length of the RSI it is worked out from"],
  ["sm", "ADX smoothing", "the average directional index's setting: the length of the average that makes the ADX line"],
  ["gMa", "Moving averages", "heading of a group in the menu of indicators"],
  ["gBand", "Bands and volatility", "heading of a group in the menu of indicators"],
  ["gTrend", "Trend indicators", "heading of a group in the menu of indicators"],
  ["gMom", "Momentum oscillators", "heading of a group in the menu of indicators"],
  ["gVol", "Volume indicators", "heading of a group in the menu of indicators"],
  ["paneMax", "At most {count} indicators below the chart. Turn one off to add another.", "note in the menu of indicators when no more panes fit under the chart; {count}: a number"],
  // r4-formula: the custom formula editor and its messages (round 4, Dec 18). The formula language itself is in
  // src/chart-formula.js; its names (close, sma, plot ...) are code and stay in English in every language.
  ["fxGroup", "Custom formulas", "heading of a group in the menu of indicators: indicators and signals the reader writes as a formula"],
  ["fxNew", "New custom formula", "button in the menu of indicators that opens the formula editor"],
  ["fxEdit", "Edit", "small button beside a custom formula in the menu of indicators"],
  ["fxEditTip", "Edit {name}", "label for screen readers of the Edit button; {name}: the formula's name"],
  ["fxRemove", "Remove", "button that takes a custom formula off the chart"],
  ["fxRemoveTip", "Remove {name}", "label for screen readers of the Remove button; {name}: the formula's name"],
  ["fxBroken", "error", "after a custom formula's name in the chart's legend when its text has a mistake, so nothing is drawn"],
  ["fxShort", "Formula", "a custom formula's name in the legend when the reader gave it none"],
  ["fxTitle", "Custom formula", "title of the formula editor"],
  ["fxBack", "Back to indicators", "button at the top of the formula editor that goes back to the list of indicators"],
  ["fxName", "Name", "label of the box for a custom formula's name"],
  ["fxNameDef", "My formula", "name given to a custom formula when the box is left empty"],
  ["fxCode", "Formula", "label of the box where the reader writes the formula"],
  ["fxExamples", "Start from an example", "label of a list of ready formulas to start from"],
  ["fxMine", "My formulas", "heading in the list of examples: formulas the reader saved before, kept in this browser"],
  ["fxForget", "Delete from My formulas", "button that deletes the picked formula from the reader's saved list"],
  ["fxPane", "Show in its own pane", "check box: draw the formula under the chart instead of over the prices"],
  ["fxSave", "Save", "button that puts the custom formula on the chart and keeps it"],
  ["fxCancel", "Cancel", "button that closes the formula editor without changes"],
  ["fxHelp", "Syntax help", "button that shows or hides a short guide to writing formulas"],
  ["fxHelpPrices", "Prices: open, high, low, close, volume (or o, h, l, c, v), hl2, hlc3, ohlc4. A line like fast = ema(close, 12) gives a value a name to use on the lines below.", "syntax guide; the words open, high, low, close, volume, hl2, hlc3, ohlc4, ema, close and fast are code: keep them in English"],
  ["fxHelpMaths", "Maths: + - * / ^ and brackets; compare with < <= > >= == !=; join with and, or, not; choose with a ? b : c or if(a, b, c).", "syntax guide; and, or, not, if are code: keep them in English"],
  ["fxHelpPast", "Past bars: close[1] is the bar before, close[5] five bars back; this works on any name too, up to 1000 bars back.", "syntax guide; close[1] and close[5] are code"],
  ["fxHelpFns", "Functions: sma, ema, wma, rma, hma, vwma, rsi, atr, stdev, highest, lowest, sum, change, roc, cum, crossover, crossunder, abs, min, max, sqrt, log, pow, round, nz, cci, mfi, adx, stoch, sar, supertrend. A length is a whole number, as in sma(close, 20).", "syntax guide; the function names are code: keep them in English"],
  ["fxHelpOut", "Show it: plot(value, 'name', 'red') draws a line; band(a, b) shades between two; hist(value) draws bars; signal(condition, 'label', 'up') marks the bars where it is true.", "syntax guide; plot, band, hist, signal, 'up' and 'red' are code; the words name and label in quotes may be translated"],
  ["fxHelpPane", "Over the prices or below: pane() or the box below puts it in a pane of its own; level(30, 70) adds dashed lines there.", "syntax guide; pane() and level(30, 70) are code"],
  ["fxOk", "Lines: {lines}. Bands: {bands}. Signals: {signals}.", "the formula editor when the formula works: what it draws; {lines}, {bands}, {signals}: numbers"],
  ["fxLast", "Last signal: {date}.", "the formula editor: the date of the last bar a signal marks; {date}: a date"],
  ["fxFree", "Free, with no account: your formulas run only in this browser.", "note at the foot of the formula editor"],
  ["fxSaved", "{name} saved.", "said to screen readers when a custom formula is saved; {name}: its name"],
  ["fxRemoved", "{name} removed.", "said to screen readers when a custom formula is taken off; {name}: its name"],
  ["fxExMacd", "MACD from two moving averages", "name of a ready example formula"],
  ["fxExPctB", "Bollinger %B", "name of a ready example formula: where the price is within the Bollinger Bands"],
  ["fxExCross", "Golden cross and death cross", "name of a ready example formula: the 50-day average crossing the 200-day one"],
  ["fxExTrail", "ATR trailing stop", "name of a ready example formula: a stop that follows the price by a multiple of the average true range"],
  ["fxExVol", "Volume spike", "name of a ready example formula: bars with more than twice the usual volume"],
  ["fxExDiv", "RSI divergence (simple)", "name of a ready example formula: the price makes a new low or high but the RSI does not"],
  ["fxLblGolden", "Golden cross", "label of a signal on the chart: the 50-day average crosses above the 200-day one"],
  ["fxLblDeath", "Death cross", "label of a signal on the chart: the 50-day average crosses below the 200-day one"],
  ["fxLblSpike", "Spike", "label of a signal on the chart: unusually high volume"],
  ["fxLblBull", "Bullish", "label of a signal on the chart: a sign the price may turn up"],
  ["fxLblBear", "Bearish", "label of a signal on the chart: a sign the price may turn down"],
  ["feAt", "Line {line}, column {col}: {msg}", "where a mistake in a formula is; {line}, {col}: numbers; {msg}: one of the messages below"],
  ["feChar", "{ch} cannot be used in a formula.", "formula mistake; {ch}: the character"],
  ["feNumber", "{text} is not a number.", "formula mistake; {text}: what was written"],
  ["feQuote", "Text in quotes needs a closing quote.", "formula mistake"],
  ["feTextLong", "Text in quotes can be at most {max} characters.", "formula mistake; {max}: a number"],
  ["feClose", "A {ch} is missing here.", "formula mistake; {ch}: a closing bracket"],
  ["feEq", "Use == to compare. A single = can only give a name to a value, at the start of a line.", "formula mistake; == and = are code"],
  ["feExtra", "{text} is not expected here. Put each statement on its own line.", "formula mistake; {text}: what was written"],
  ["feValue", "A value is missing here.", "formula mistake: for example a + with nothing after it"],
  ["feTarget", "Only a name can go before =.", "formula mistake; = is code"],
  ["feDeep", "Too many brackets inside one another.", "formula mistake"],
  ["feBig", "The formula is too long. Split it into fewer, shorter lines.", "formula mistake: the formula has too many parts"],
  ["feName", "{name} is not known. Give it a value first, as in {name} = close.", "formula mistake; {name}: a word the reader wrote; close is code"],
  ["feHint", "{name} is not known. Did you mean {hint}?", "formula mistake; {name}: what was written; {hint}: the closest known name"],
  ["feFn", "There is no function called {name}.", "formula mistake; {name}: what was written"],
  ["feFnHint", "There is no function called {name}. Did you mean {hint}?", "formula mistake; {name}: what was written; {hint}: the closest function"],
  ["feNotFn", "{name} is a value, not a function.", "formula mistake: brackets after a name that is not a function"],
  ["feFnBare", "{name} is a function: add brackets, as in {name}(close, 14).", "formula mistake; {name}: a function's name; close is code"],
  ["feArgs0", "{name}() takes no values.", "formula mistake; {name}: a function"],
  ["feArgs1", "{name}() takes one value.", "formula mistake; {name}: a function"],
  ["feArgsN", "{name}() takes {n} values.", "formula mistake; {name}: a function; {n}: a number"],
  ["feArgsR", "{name}() takes {min} to {max} values.", "formula mistake; {name}: a function; {min}, {max}: numbers"],
  ["feLen", "The length in {name}() must be a whole number from {min} to {max}.", "formula mistake; {name}: a function; {min}, {max}: numbers"],
  ["feNum", "{name}() needs a fixed number here.", "formula mistake; {name}: a function"],
  ["feBack", "[ ] needs a whole number from 0 to {max}: how many bars back.", "formula mistake; [ ] is code; {max}: a number"],
  ["feSelf", "{name} cannot use itself. To use its value on the bar before, write {name}[1].", "formula mistake; {name}: a name the reader gave"],
  ["feLater", "{name} gets its value on a later line. Move that line up, or write {name}[1] for the bar before.", "formula mistake; {name}: a name the reader gave"],
  ["feTwice", "{name} already has a value. Use a new name.", "formula mistake; {name}: a name the reader gave"],
  ["feReserved", "{name} is already a price or a function. Use another name.", "formula mistake; {name}: a name the reader gave"],
  ["feVars", "At most {max} names in one formula.", "formula mistake; {max}: a number"],
  ["feOut", "{name}() must be on a line of its own.", "formula mistake; {name}: plot, band, hist, signal, level or pane"],
  ["feText", "Text in quotes cannot be worked with here.", "formula mistake: text where a number is needed"],
  ["feTextWant", "{name}() needs text in quotes here.", "formula mistake; {name}: a function"],
  ["feColor", "{text} is not a colour. Use a name such as red or blue, or #rrggbb.", "formula mistake; {text}: what was written; red, blue and #rrggbb are code"],
  ["feSide", "A signal's side must be 'up' or 'down'.", "formula mistake; 'up' and 'down' are code"],
  ["feMany", "At most {max} {name}() in one formula.", "formula mistake; {max}: a number; {name}: plot, band, hist, signal or level"],
  ["feUnused", "This line works out a value but shows nothing. Give it a name, or put it in plot().", "formula mistake; plot() is code"],
  ["feNoOut", "Nothing to show yet: add plot(), band(), hist() or signal().", "formula mistake; the names are code"],
  ["feLong", "A formula can be at most {max} characters.", "formula mistake; {max}: a number"],
  ["feWork", "Too much work for each bar ({count} steps, at most {max}). Use shorter lengths or fewer functions.", "formula mistake; {count}, {max}: numbers"],
  ["feTotal", "Too much work for {bars} bars. Use shorter lengths or fewer functions.", "formula mistake; {bars}: a number"],
  ["o", "O", "legend: first letter of Open"],
  ["h", "H", "legend: first letter of High"],
  ["l", "L", "legend: first letter of Low"],
  ["c", "C", "legend: first letter of Close"],
  ["open", "Open", "a bar's opening price (table heading)"],
  ["high", "High", "a bar's highest price (table heading)"],
  ["low", "Low", "a bar's lowest price (table heading)"],
  ["close", "Close", "a bar's closing price (table heading)"],
  ["volumeW", "Volume", "trading volume (table heading)"],
  ["change", "Change", "change from the previous close"],
  ["date", "Date", "table heading: the bar's date"],
  ["p1D", "1D", "period button: one day; keep very short"],
  ["p5D", "5D", "period button: five days"],
  ["p1M", "1M", "period button: one month"],
  ["p3M", "3M", "period button: three months"],
  ["p6M", "6M", "period button: six months"],
  ["pYTD", "YTD", "period button: since the start of the year"],
  ["p1Y", "1Y", "period button: one year"],
  ["p3Y", "3Y", "period button: three years"],
  ["p5Y", "5Y", "period button: five years"],
  ["pAll", "All", "period button: the whole history"],
  ["p1DTip", "1 day", "accessible name of the 1D button"],
  ["p5DTip", "5 days", "accessible name of the 5D button"],
  ["p1MTip", "1 month", "accessible name of the 1M button"],
  ["p3MTip", "3 months", "accessible name of the 3M button"],
  ["p6MTip", "6 months", "accessible name of the 6M button"],
  ["pYTDTip", "Year to date", "accessible name of the YTD button"],
  ["p1YTip", "1 year", "accessible name of the 1Y button"],
  ["p3YTip", "3 years", "accessible name of the 3Y button"],
  ["p5YTip", "5 years", "accessible name of the 5Y button"],
  ["pAllTip", "All data", "accessible name of the All button"],
  ["buy", "Buy", "a buy marker on the chart"],
  ["sell", "Sell", "a sell marker on the chart"],
  ["note", "Note", "a note marker on the chart"],
  ["stop", "Stop", "a stop-loss line on the chart"],
  ["target", "Target", "a profit target line on the chart"],
  ["entry", "Entry", "an entry price line on the chart"],
  ["noData", "No data", "shown in place of the chart when there are no prices"],
  ["figure", "{name}: {kind} chart", "accessible name of the chart; {name}: the market, as 'Bitcoin'; {kind}: the chart type, as 'Candles'"],
  ["chart", "Price chart", "the market's name when none was given"],
  ["role", "interactive chart", "what a screen reader calls the chart area"],
  ["keys", "Arrow keys move between bars, with Shift ten at a time. Home and End go to the first and last bar, plus and minus zoom, Page Up and Page Down scroll, Escape resets.", "help read by screen readers when the chart has focus"],
  ["summary", "{name} from {from} to {to}: first {first}, last {last}, change {change} ({pct}). High {high} on {highDate}, low {low} on {lowDate}.", "description of what the chart shows; {from}, {to}, {highDate}, {lowDate}: dates; the rest prices or a percentage"],
  ["summaryEmpty", "{name}: no data.", "description of an empty chart"],
  ["sayBar", "{date}: open {o}, high {h}, low {l}, close {c}.", "read aloud for the bar under the keyboard cursor; {date}: its date"],
  ["sayLine", "{date}: {c}.", "read aloud for the point under the keyboard cursor; {c}: the price"],
  ["sayVol", "Volume {v}.", "read aloud after a bar's prices"],
  ["sayChange", "Change {change} ({pct}).", "read aloud after a bar's prices: the change from the previous close"],
  ["sayMark", "{side}: {text}.", "read aloud for a marker on the bar; {side}: Buy, Sell or Note"],
  ["sayZoom", "{count} bars in view, {from} to {to}.", "read aloud after zooming or scrolling with the keyboard; {from}, {to}: dates"],
  ["tableCaption", "{name}: bars from {from} to {to}, newest first", "caption of the data table; {from}, {to}: dates"],
  ["tableCut", "The table shows the newest {shown} of the {total} bars in view. Zoom in to see the others.", "note under a cut data table"],
  ["resize", "Resize the pane", "accessible name of the line between two panes, which can be dragged"],
  ["wheelHint", "Hold {key} and scroll to zoom", "a hint shown when a person scrolls over the chart; {key}: Ctrl or the Mac command key"],
  ["draw", "Draw", "button that opens the menu of drawing tools"],
  ["trend", "Trend line", "drawing tool: a straight line between two points"],
  ["hline", "Horizontal line", "drawing tool: a line at one price"],
  ["fib", "Fibonacci retracement", "drawing tool: Fibonacci retracement levels between two points"],
  // drawing tools added Dec 18
  ["ray", "Ray", "drawing tool: a line from a point through a second point, going on to the edge of the chart"],
  ["xline", "Extended line", "drawing tool: a line through two points, going on to both edges of the chart"],
  ["hray", "Horizontal ray", "drawing tool: a line at one price from a point to the right edge of the chart"],
  ["vline", "Vertical line", "drawing tool: a line at one date (or time), from the top of the chart to the bottom"],
  ["arrow", "Arrow", "drawing tool: an arrow from one point to another"],
  ["rect", "Rectangle", "drawing tool: a box between two corners"],
  ["channel", "Parallel channel", "drawing tool: a trend line and a second line parallel to it, with the space between shaded"],
  ["measure", "Price range", "drawing tool: measures the change in price (as an amount and in percent) and the number of bars between two points"],
  ["text", "Text note", "drawing tool: a short note the reader types, placed on the chart"],
  ["fibext", "Fibonacci extension", "drawing tool: Fibonacci extension levels from three points"],
  ["drawLines", "Lines", "heading in the menu of drawing tools, over the tools that draw lines"],
  ["drawShapes", "Shapes and notes", "heading in the menu of drawing tools, over Rectangle, Parallel channel, Price range and Text note"],
  ["drawFibs", "Fibonacci", "heading in the menu of drawing tools, over the two Fibonacci tools (a proper name)"],
  ["magnet", "Magnet: snap to open, high, low and close", "a switch in the menu of drawing tools: a point placed near a bar's open, high, low or close price takes that price"],
  ["drawThree", "Click three points on the chart. Select a drawing and press Delete to remove it.", "hint while a tool with three points (Parallel channel, Fibonacci extension) is chosen"],
  ["drawThird", "Now the third point: move with the arrow keys and press Enter.", "said to screen readers after the second point of a three-point drawing is placed"],
  ["noteLabel", "Text of the note", "accessible name of the box where the reader types a text note on the chart"],
  ["noteHint", "Type the note and press Enter. Escape cancels.", "hint over the chart while the reader types a text note"],
  ["measureText", "{change} ({pct}), {bars} bars", "label of the Price range tool on the chart; {change}: the change in price with its sign, as '+1,250.00'; {pct}: as '+5.20%'; {bars}: a number of bars"],
  ["resetChart", "Reset chart", "menu item: forget the chart type, scale, indicators and drawings this browser kept for this chart, and show it as it first was"],
  ["resetDone", "Chart reset.", "said to screen readers after Reset chart"],
  ["clearDraw", "Remove all drawings", "menu item that deletes every drawing"],
  ["drawHint", "Click two points on the chart. Select a drawing and press Delete to remove it.", "hint while a drawing tool is chosen"],
  ["drawOne", "Click a point on the chart.", "hint while the horizontal line tool is chosen"],
  ["drawStart", "{kind}: click the chart, or move with the arrow keys and press Enter, at the first point.", "said to screen readers when a drawing tool is chosen; {kind}: the tool, as 'Trend line'"],
  ["drawNext", "Now the second point: move with the arrow keys and press Enter.", "said to screen readers after the first point of a drawing is placed"],
  ["drawAdded", "{kind} added. Press Delete to remove it.", "said to screen readers when a drawing is placed; {kind}: as 'Trend line'"],
  ["drawRemoved", "{kind} removed.", "said to screen readers when a drawing is deleted"],
  ["drawMeasure", "{pct} in {bars} bars", "shown beside a trend line while it is drawn: its rise or fall and how many bars it spans; {pct}: as '+12.5%'"],
  // ---- round 4: the free chart library for developers (src/chart-lib.js), added Dec 18 ----
  ["interval", "Interval", "accessible name and tooltip of the menu above a price chart that picks how much time each bar covers (1 minute, 1 hour, 1 day ...)"],
  ["rs1min", "1 minute", "a choice in the Interval menu: each bar covers one minute"],
  ["rsMin", "{n} minutes", "a choice in the Interval menu: each bar covers {n} minutes; {n}: a number from 2 up"],
  ["rs1hour", "1 hour", "a choice in the Interval menu: each bar covers one hour"],
  ["rsHour", "{n} hours", "a choice in the Interval menu: each bar covers {n} hours; {n}: a number from 2 up"],
  ["rs1day", "1 day", "a choice in the Interval menu: each bar covers one day"],
  ["rsDay", "{n} days", "a choice in the Interval menu: each bar covers {n} days; {n}: a number from 2 up"],
  ["rs1week", "1 week", "a choice in the Interval menu: each bar covers one week"],
  ["rsWeek", "{n} weeks", "a choice in the Interval menu: each bar covers {n} weeks; {n}: a number from 2 up"],
  ["rs1month", "1 month", "a choice in the Interval menu: each bar covers one month"],
  ["rsMonth", "{n} months", "a choice in the Interval menu: each bar covers {n} months; {n}: a number from 2 up"],
  // R5-data: other intervals (round 5, Dec 22)
  ["ivSum", "Each bar covers {name}.", "said to screen readers after the reader picks an interval, and in the chart's description; {name}: the interval as in the Interval menu: '1 week', '3 months'"],
  ["ivDaily", "made from daily closes", "in the chart's legend after '1 week': weekly candles of a market that has only one closing price a day, so that each candle's open, high and low are those of its daily closing prices"],
  ["ivCloses", "made from closes", "the same where the prices are not daily: each candle's open, high and low are those of the closing prices it covers"],
  ["ivDays", "Lines between days", "a switch in the Interval menu: draw a line on the chart where each trading day starts"],
  ["ivLeft", "Time left in this bar", "a switch in the Interval menu: show beside the last price how long it is until the present bar ends, as 04:32"],
  ["ivLoad", "Loading the prices: {name}.", "shown over a price chart while the prices of an interval the reader picked are fetched; {name}: the interval as in the Interval menu: '5 minutes', '1 hour'"],
  ["ivFail", "These prices could not be loaded just now. Please try again in a minute.", "shown over a price chart when the prices of the interval picked could not be fetched"],
  ["ivCmp", "Markets that have only daily prices are greyed out at this interval.", "added to the Compare menu's note while the chart shows minutes or hours"],
  ["libLoading", "Loading prices…", "shown over a price chart while its prices load"],
  ["libError", "The prices could not be loaded.", "shown over a price chart when its prices could not be loaded"],
  ["libRetry", "Try again", "button under the words 'The prices could not be loaded.': load them again"],
  // ---- end of the library's words ----
  // phone pass added Dec 18
  ["more", "More chart tools", "accessible name and tooltip of the button (three dots) that opens the chart's other tools on a narrow screen: chart type, indicators, scales, reset, picture, data table"],
  ["touchHint", "Touch and hold to see prices", "a short hint shown when a person taps a price chart on a touch screen: holding a finger on the chart shows the prices of the day under it"],
  // replay, alerts and compare added Dec 18
  ["replay", "Replay", "toolbar button: replay the chart bar by bar from a day the reader picks, as if it were that day; keep short"],
  ["replayTip", "Replay the chart bar by bar from a day you pick", "tooltip of the Replay button"],
  ["replayPick", "Click the bar to start the replay from.", "hint over the chart after the Replay button is pressed"],
  ["replayPlay", "Play", "button in the replay controls: show the next bars one after another"],
  ["replayPause", "Pause", "the same button while the replay is playing"],
  ["replayStep", "Next bar", "button in the replay controls: show one more bar"],
  ["replayBack", "Previous bar", "button in the replay controls: hide the last bar shown"],
  ["replaySpeed", "Bars per second: {n}", "tooltip of the replay speed button; {n}: 1, 3 or 10"],
  ["replayExit", "Exit replay", "button that ends the replay and shows all the bars again"],
  ["replayEnd", "End of the data", "shown in the replay controls when the replay has reached the last bar"],
  ["replayAt", "Replay to {date}", "shown in the replay controls: the date of the last bar shown; {date}: a date, as '12 Mar 2024'"],
  ["replayOff", "Replay ended. All bars shown.", "said to screen readers when the replay ends"],
  ["alert", "Alert", "toolbar button: set a price alert by clicking the chart at a price; keep short"],
  ["alertTip", "Set a free price alert: click the chart at the price", "tooltip of the Alert button"],
  ["alertHint", "Click the chart at the price for your alert.", "hint over the chart after the Alert button is pressed"],
  ["compare", "Compare", "toolbar button that opens a menu of other markets to draw on the same chart; keep short"],
  ["compareTip", "Compare with other markets", "tooltip of the Compare button and name of its menu"],
  ["compareNote", "Each line shows the change in percent from the first bar in view.", "note at the top of the Compare menu"],
  ["compareMax", "Up to 4 markets at once.", "note in the Compare menu when 4 markets are already picked"],
  ["compareFail", "That market could not be loaded. Try again later.", "hint when a market picked in the Compare menu could not be loaded"],
  ["compareClear", "Remove all", "item in the Compare menu that removes every market from the chart"]
];

// The English words and a note for each: { key: { text, note } }.
// R6-faults: the words of round 6's small repairs.
EC_WORDS.push(
  ["rfCut", "{v} (bar cut short)", "in the chart's legend, after 'Vol': the volume of a bar drawn shorter than its figure asks for, because it is far above all the others; {v}: '64.2M'"],
  ["rfCutSet", "Cut volume bars that are far above the rest", "a switch in the Appearance dialog: one enormous volume bar would press all the others flat, so it is drawn cut short, with two gaps near its top, unless this is switched off"],
  ["rfAlert", "Free price alert", "item in the chart's menu on a phone: set a price alert by tapping the chart at a price"],
  ["rfReplay", "Replay bar by bar", "item in the chart's menu on a phone: show the chart's past day by day from a day the reader picks"],
  ["rfTap1", "Tap a point on the chart.", "hint on a phone while the horizontal line tool is chosen"],
  ["rfTap2", "Tap two points on the chart. Tap a drawing to change or remove it.", "hint on a phone while a drawing tool such as Trend line is chosen"],
  ["rfTap3", "Tap three points on the chart. Tap a drawing to change or remove it.", "hint on a phone while a tool with three points (Parallel channel, Fibonacci extension) is chosen"],
  ["rfTapBar", "Tap the bar to start the replay from.", "hint over the chart on a phone after the Replay button is pressed"],
  ["rfTapAlert", "Tap the chart at the price for your alert.", "hint over the chart on a phone after the Alert button is pressed"],
  ["rfTapStart", "Tap the bar it should start from.", "hint over the chart on a phone while the reader chooses where an anchored VWAP starts"],
  ["rfTapFrom", "Tap the first bar of the range.", "hint over the chart on a phone while the reader chooses where a volume profile starts"],
  ["rfAxis", "Move your finger up or down to stretch the price scale", "a hint shown while a finger is held on a price chart's axis on a phone"],
  ["rfNoVol", "Needs trading volume, which the prices on this chart do not have.", "in the menu of indicators, over the ones that cannot be added to this chart, such as VWAP"],
  ["rfReset", "Reset the view", "item in the chart's menu on a phone: show the period and price range again as they were at first, without touching the reader's drawings and indicators"],
  ["rfHitT1", "Target reached in one bar", "said on a Long or Short position tool when the very next bar reached its profit target first"],
  ["rfHitS1", "Stop reached in one bar", "said on a Long or Short position tool when the very next bar reached its stop loss first"],
  ["rfNoOhlc", "Needs each bar's open, high and low; this chart has closing prices only.", "in the menu of indicators, over the ones that cannot be added to this chart, such as candlestick patterns"]
);
function ecLabels() {
  var out = {};
  for (var i = 0; i < EC_WORDS.length; i++) out[EC_WORDS[i][0]] = { text: EC_WORDS[i][1], note: EC_WORDS[i][2] };
  return out;
}
// The words in use: the English ones, each replaced by the caller's where it gave a text.
function ecWords(over) {
  var out = {};
  for (var i = 0; i < EC_WORDS.length; i++) {
    var k = EC_WORDS[i][0];
    out[k] = over && !EC_WORDS[i][3] && typeof over[k] === "string" && over[k] ? over[k] : EC_WORDS[i][1]; // [3]: a page's own (src/chart-ext.js)
  }
  return out;
}

// ======================================================================================================================
// 3. Numbers and dates
// ======================================================================================================================
// Only through Intl, in the chart's locale. Formatters are made once and kept, since making one costs far more than
// using it. A locale Intl does not know falls back to English rather than breaking the chart.

var ecFmts = {};
function ecNF(locale, opts, key) {
  var k = locale + "|" + key, f = ecFmts[k];
  if (f !== undefined) return f;
  try { f = new Intl.NumberFormat(locale, opts); } catch (e) { try { f = new Intl.NumberFormat("en", opts); } catch (e2) { f = null; } }
  ecFmts[k] = f;
  return f;
}
// The decimals that write x exactly (0.25: 2, 2.5: 1, 1e-7: 7), at most 15.
function ecDecimalsOf(x) {
  x = Math.abs(x);
  if (!ecOk(x) || x === 0) return 0;
  for (var d = 0; d < 15; d++) if (Math.abs(Number(x.toFixed(d)) - x) <= x * 1e-9) return d;
  return 15;
}
// The decimals the prices of a series are quoted with: the most any of a sample of up to 200 of them needs, at most 10.
// A value read back from a 32-bit float (182.33999633789062 for 182.34) counts as the figure it stands for. Data that
// is not rounded at all (computed prices: every figure needs seven or more significant digits even allowing for float
// noise) gives -1: there is no quoting to follow, so prices go by their size.
// keep (R5-data): an object on which what all but the last figure came to is kept (dpq), so that a live bar that only
// changes the last one looks at one figure and not at 200.
function ecDataDecimals(a, keep) {
  var n = a ? a.length : 0, step = Math.max(1, Math.floor(n / 200)), q = keep && keep.dpq && keep.dpq[0] === n ? keep.dpq : null, i;
  if (!q) {
    q = [n, 0, 0, 0];
    for (i = n - 1 - step; i >= 0; i -= step) ecDecimalsSeen(q, a[i]);
    if (keep) keep.dpq = q;
  }
  q = q.slice();
  if (n) ecDecimalsSeen(q, a[n - 1]);
  if (q[1] <= q[2]) return Math.min(10, q[1]);
  return q[3] >= 7 ? -1 : q[2];
}
// One figure taken into q: [, the most decimals as written, the most allowing for float noise, the most significant digits].
function ecDecimalsSeen(q, x) {
  if (!ecOk(x) || x === 0) return;
  var d = ecQuoteDecimals(x);
  q[1] = Math.max(q[1], ecDecimalsOf(x));
  q[2] = Math.max(q[2], d);
  q[3] = Math.max(q[3], d + ecExp10(Math.abs(x)) + 1);
}
// The decimals of a quoted figure, allowing for 32-bit float noise (a relative error under 1.2e-7).
function ecQuoteDecimals(x) {
  x = Math.abs(x);
  for (var d = 0; d < 13; d++) if (Math.abs(Number(x.toFixed(d)) - x) <= x * 1.2e-7) return d;
  return 15;
}
// The decimals to write a price with. By its size: four significant digits under 1 (0.00001234, 0.5000), two from 1
// (98,765.40), none from a million (1,000,000,000). More where the data itself is quoted finer (a currency at 1.2345),
// up to six significant digits. dataDp: the data's own decimals (ecDataDecimals); the price's own when not given; -1
// for data that is not rounded: five significant digits from 1 (240.84, 1.0832), the size rule otherwise.
function ecPriceDecimals(v, dataDp) {
  var a = Math.abs(v);
  if (!ecOk(a) || a === 0) return 2;
  var e = ecExp10(a), md = a >= 1e6 ? 0 : a >= 1 ? 2 : Math.min(12, 3 - e);
  if (dataDp === -1) return a >= 1 && a < 1e6 ? Math.max(md, 4 - e) : md;
  var dd = dataDp == null ? ecDecimalsOf(v) : dataDp, cap = Math.max(md, 5 - e);
  return Math.min(12, Math.max(md, Math.min(dd, cap)));
}
// A number with exactly d decimals.
function ecFmtNum(v, d, locale) {
  if (!ecOk(v)) return EC_DASH;
  d = ecClamp(d | 0, 0, 20);
  var f = ecNF(locale, { minimumFractionDigits: d, maximumFractionDigits: d }, "n" + d);
  return f ? f.format(v) : v.toFixed(d);
}
// The same with a sign always shown (+1.20, -0.35; nothing on 0).
function ecFmtSigned(v, d, locale) {
  if (!ecOk(v)) return EC_DASH;
  d = ecClamp(d | 0, 0, 20);
  var f = ecNF(locale, { minimumFractionDigits: d, maximumFractionDigits: d, signDisplay: "exceptZero" }, "s" + d);
  var s = f ? f.format(v) : v.toFixed(d);
  // An engine without signDisplay writes no plus sign.
  if (v > 0 && Number(v.toFixed(d)) !== 0 && !/[+\u002b]/.test(s)) s = "+" + s;
  return s;
}
// A minus sign written as the true minus (\u2212), as the site's own figures are.
function ecMinus(s) { return String(s).replace(/-/g, "\u2212"); }
// A percentage, v in percent (2.5 for 2.5%), written the locale's way ("2,5 %", "%2.5").
function ecFmtPct(v, d, locale, signed) {
  if (!ecOk(v)) return EC_DASH;
  d = ecClamp(d | 0, 0, 20);
  var o = { style: "percent", minimumFractionDigits: d, maximumFractionDigits: d };
  if (signed) o.signDisplay = "exceptZero";
  var f = ecNF(locale, o, (signed ? "ps" : "p") + d), s = f ? f.format(v / 100) : v.toFixed(d) + "%";
  if (signed && v > 0 && Number(v.toFixed(d)) !== 0 && !/[+\u002b]/.test(s)) s = "+" + s;
  return ecMinus(s); // R6-faults: one minus everywhere, the percent scale and Compare too
}
// A large amount in short form (1.23M, 12.5K) the locale's way; volumes.
function ecFmtCompact(v, locale) {
  if (!ecOk(v)) return EC_DASH;
  var f = ecNF(locale, { notation: "compact", maximumFractionDigits: 2 }, "c");
  if (f && f.resolvedOptions && f.resolvedOptions().notation === "compact") return f.format(v);
  var a = Math.abs(v), u = a >= 1e12 ? [1e12, "T"] : a >= 1e9 ? [1e9, "B"] : a >= 1e6 ? [1e6, "M"] : a >= 1e3 ? [1e3, "K"] : [1, ""];
  return ecFmtNum(v / u[0], u[0] === 1 ? 0 : 2, locale) + u[1];
}
// A value past every price, in the short scientific form (1E300, 2.5E-18); "" for any other. Written out it has up to
// 308 digits: on a price axis they left the chart a strip 40 pixels wide.
function ecFmtFar(v, locale) {
  var a = Math.abs(v);
  if (!ecOk(v) || (a < 1e15 && !(a > 0 && a < 1e-15))) return "";
  var f = ecNF(locale, { notation: "scientific", maximumSignificantDigits: 3 }, "far");
  return ecMinus(f && f.resolvedOptions && f.resolvedOptions().notation === "scientific" ? f.format(v) : v.toExponential(2).replace(/\.?0+e/, "e").replace("e+", "E").replace("e", "E"));
}
// A price with a currency sign ("$64,250.00", "64.250,00 $").
function ecFmtMoney(v, d, locale, cur) {
  if (!ecOk(v)) return EC_DASH;
  var f = ecNF(locale, { style: "currency", currency: cur, minimumFractionDigits: d, maximumFractionDigits: d }, "m" + cur + d);
  return f ? f.format(v) : ecFmtNum(v, d, locale) + " " + cur;
}

// ---- time zones ----
// An instant's local time in the chart's time zone, found without asking Intl for every bar: a zone's offset changes at
// most once in 30 days, so the offset is found at the two ends of each 30-day block, and where they differ the moment
// it changes is searched for to the minute. A zone Intl does not know is read as UTC.
function ecZone(tz) {
  return { tz: tz || "UTC", utc: !tz || /^(utc|gmt|z|etc\/utc|etc\/gmt)$/i.test(tz), blocks: {}, f: null };
}
function ecRawOffset(Z, t) {
  if (!Z.f) {
    try { Z.f = new Intl.DateTimeFormat("en-US", { timeZone: Z.tz, hourCycle: "h23", hour12: false, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }); }
    catch (e) { Z.utc = true; return 0; }
  }
  var p = Z.f.formatToParts(new Date(t)), o = {};
  for (var i = 0; i < p.length; i++) o[p[i].type] = +p[i].value;
  var asUtc = Date.UTC(o.year, o.month - 1, o.day, o.hour % 24, o.minute, o.second);
  return asUtc - Math.floor(t / 1000) * 1000;
}
function ecOffset(Z, t) {
  if (Z.utc) return 0;
  var k = Math.floor(t / 2592e6), b = Z.blocks[k];
  if (!b) {
    var s = k * 2592e6, e = s + 2592e6 - 1, a = ecRawOffset(Z, s), z = ecRawOffset(Z, e), sw = Infinity;
    if (a !== z) {
      var lo = s, hi = e;
      while (hi - lo > 60000) { var m = Math.floor((lo + hi) / 2); if (ecRawOffset(Z, m) === a) lo = m; else hi = m; }
      // Clocks change on a whole minute, and the search ends up to a minute after it: with `sw = hi` the old offset held for up to 60 seconds
      // more, so the bar written at the change itself went into the hour before, and an hour of minutes fell apart into 1 and 59.
      sw = Math.floor(hi / 60000) * 60000;
      if (sw <= lo) sw = hi;
    }
    b = Z.blocks[k] = { a: a, z: z, sw: sw };
  }
  return t < b.sw ? b.a : b.z;
}
// The local calendar fields of every bar: year, month (0-11), day of month, hour, minute and the local day number
// (days since 1 January 1970), worked out once per data or time zone.
function ecParts(t, n, Z) {
  return ecPartsAll(ecPartsLate(t, n, Z));
}
// R6-frames: the same worked out on demand, 4,096 bars at a time (P.did: the blocks done): the time axis asks for some
// hundreds of a million. A reader of P's columns asks for its bar first (ecPartsAt) or for all of them (ecPartsAll).
function ecPartsLate(t, n, Z) {
  return { y: new Int32Array(n), mo: new Uint8Array(n), d: new Uint8Array(n), hh: new Uint8Array(n), mi: new Uint8Array(n), day: new Int32Array(n), did: new Uint8Array(Math.ceil(n / 4096)), t: t, n: n, Z: Z };
}
function ecPartsAt(P, i) {
  var b = i >> 12;
  if (P.did && !P.did[b]) { P.did[b] = 1; ecPartsOf(P, P.t, b * 4096, Math.min(P.n, b * 4096 + 4096), P.Z); }
}
function ecPartsAll(P) { for (var i = 0; i < P.n; i += 4096) ecPartsAt(P, i); return P; }
// The bar i that a live chart changed or added (i = P.n): t is the column of times from now on.
function ecPartsAdd(P, t, i) {
  for (var k in P) if (P[k].BYTES_PER_ELEMENT && k !== "t" && k !== "did") P[k] = eciFit(P[k], i);
  P.did = eciFit(P.did, i >> 12);
  if (i % 4096 === 0) P.did[i >> 12] = 1;
  P.t = t; P.n = i + 1;
  ecPartsOf(P, t, i, i + 1, P.Z);
}
// The same for bars a to b - 1 alone, written into P.
// R6-engine: the calendar is worked out by arithmetic (days since 1970 to year, month and day, as in Howard Hinnant's
// "civil_from_days"), once for each day the bars cross, and a time zone's offset is asked for once per 30-day block, not
// once per bar: a million one-minute bars then take a hundredth of a second, where asking a Date object for each took a
// sixth of one. A moment a Date cannot hold goes the old way.
function ecPartsOf(P, t, a, b, Z) {
  var dt = null, day0 = NaN, y = 0, mo = 0, d = 0, utc = Z.utc, blk = NaN, bz = null, off = 0, PY = P.y, PM = P.mo, PD = P.d, PH = P.hh, PI = P.mi, PDAY = P.day;
  for (var i = a; i < b; i++) {
    var ti = t[i];
    if (!utc) {
      var kb = Math.floor(ti / 2592e6);
      if (kb !== blk) { ecOffset(Z, ti); bz = Z.blocks[kb]; blk = kb; }
      off = bz ? (ti < bz.sw ? bz.a : bz.z) : ecOffset(Z, ti);
    }
    var lt = ti + off, day = Math.floor(lt / 864e5);
    if (!(lt >= -8.64e15 && lt <= 8.64e15) || Math.floor(lt) !== lt) {
      if (!dt) dt = new Date(0);
      dt.setTime(lt);
      PY[i] = dt.getUTCFullYear(); PM[i] = dt.getUTCMonth(); PD[i] = dt.getUTCDate();
      PH[i] = dt.getUTCHours(); PI[i] = dt.getUTCMinutes(); PDAY[i] = day;
      continue;
    }
    if (day !== day0) {
      day0 = day;
      var z = day + 719468, era = Math.floor(z / 146097), doe = z - era * 146097;
      var yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
      var doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100)), mp = Math.floor((5 * doy + 2) / 153);
      d = doy - Math.floor((153 * mp + 2) / 5) + 1;
      mo = mp < 10 ? mp + 2 : mp - 10;
      y = yoe + era * 400 + (mo <= 1 ? 1 : 0);
    }
    var mins = Math.floor((lt - day * 864e5) / 6e4);
    PY[i] = y; PM[i] = mo; PD[i] = d; PH[i] = Math.floor(mins / 60); PI[i] = mins % 60; PDAY[i] = day;
  }
}
// A date formatter for the chart's locale and zone; kind: "y" year, "mo" short month, "d" day of month, "hm" time,
// "day" a full day ("Tue, 16 Dec 2026"), "dayT" the same with the time, "short" (16 Dec 2026), "shortT".
var EC_DATE_KINDS = {
  y: { year: "numeric" },
  mo: { month: "short" },
  d: { day: "numeric" },
  hm: { hour: "2-digit", minute: "2-digit" },
  day: { weekday: "short", day: "numeric", month: "short", year: "numeric" },
  dayT: { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" },
  short: { day: "numeric", month: "short", year: "numeric" },
  shortT: { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }
};
function ecDF(locale, tz, kind) {
  var k = "d|" + locale + "|" + tz + "|" + kind, f = ecFmts[k];
  if (f !== undefined) return f;
  var o = ecCopy({}, EC_DATE_KINDS[kind] || EC_DATE_KINDS.short);
  o.timeZone = tz || "UTC";
  try { f = new Intl.DateTimeFormat(locale, o); } catch (e) {
    o.timeZone = "UTC";
    try { f = new Intl.DateTimeFormat(locale, o); } catch (e2) { try { f = new Intl.DateTimeFormat("en", o); } catch (e3) { f = null; } }
  }
  // Hours: on a 24-hour clock always two digits (09:30, as German and Japanese readers expect); on a 12-hour clock
  // without the leading zero (9:30 AM), which is how those readers write it.
  if (f && o.hour) {
    var hc = f.resolvedOptions().hourCycle || (f.resolvedOptions().hour12 ? "h12" : "h23");
    var want = hc === "h23" || hc === "h24" ? "2-digit" : "numeric";
    if (want !== o.hour) { o.hour = want; try { f = new Intl.DateTimeFormat(locale, o); } catch (e4) { /* keep the first */ } }
  }
  ecFmts[k] = f;
  return f;
}
function ecFmtDate(t, kind, locale, tz) {
  if (!ecOk(t) || Math.abs(t) > 8.64e15) return EC_DASH; // (no number, or a moment that a date cannot hold)
  var f = ecDF(locale, tz, kind);
  return f ? f.format(new Date(t)) : new Date(t).toISOString().slice(0, kind === "y" ? 4 : 10);
}

// ======================================================================================================================
// 4. Ticks and time labels
// ======================================================================================================================

// A round step (1, 2, 2.5 or 5 times a power of ten) that cuts span into about count parts, never fewer.
function ecNiceStep(span, count) {
  if (!(span > 0) || !(count > 0)) return 1;
  var raw = span / count, e = ecExp10(raw), p = Math.pow(10, e), m = raw / p;
  var s = m <= 1 + 1e-9 ? 1 : m <= 2 + 1e-9 ? 2 : m <= 2.5 + 1e-9 ? 2.5 : m <= 5 + 1e-9 ? 5 : 10;
  return s * p;
}
// Round values from min to max: { step, ticks }. Each tick is k * step written with the step's decimals, so that
// 0.1 + 0.2 never shows as 0.30000000000000004.
function ecNiceTicks(min, max, count) {
  var out = [];
  if (!ecOk(min) || !ecOk(max) || max < min) return { step: 1, ticks: out };
  if (max === min) { var pad = Math.abs(min) * 0.01 || 1; min -= pad; max += pad; }
  var step = ecNiceStep(max - min, Math.max(1, count)), d = Math.min(15, ecDecimalsOf(step) + 1);
  var k0 = Math.ceil(min / step - 1e-9), k1 = Math.floor(max / step + 1e-9);
  for (var k = k0; k <= k1 && out.length < 1000; k++) out.push(Number((k * step).toFixed(d)));
  return { step: step, ticks: out };
}
// Ticks for a log scale between two positive values. Within one decade, round values as on a normal scale; over more,
// 1, 2 and 5 (or fewer) times each power of ten, the densest set that keeps to about count ticks.
function ecLogTicks(lo, hi, count) {
  // A top past the largest number (10 to a power over 308) has no ticks: counting the powers of ten up to it never ends.
  if (!(lo > 0) || !(hi > lo) || !ecOk(hi)) return ecNiceTicks(lo, hi, count);
  var decades = ecLog10(hi / lo);
  if (decades < 0.9) {
    // Ticks even in value, so the gaps narrow upwards a little; drawing drops any that crowd (ecPlaceLabels).
    var nt = ecNiceTicks(lo, hi, count);
    nt.ticks = nt.ticks.filter(function (v) { return v > 0; });
    return nt;
  }
  var sets = [[1, 1.5, 2, 3, 4, 5, 7], [1, 2, 3, 5], [1, 2, 5], [1, 3], [1]], e0 = ecExp10(lo), e1 = ecExp10(hi), s, j, e, best = null;
  for (s = 0; s < sets.length; s++) {
    var out = [];
    for (e = e0; e <= e1; e++) for (j = 0; j < sets[s].length; j++) {
      var v = Number((sets[s][j] * Math.pow(10, e)).toPrecision(12));
      if (v >= lo && v <= hi) out.push(v);
    }
    best = { step: 0, ticks: out };
    if (out.length <= count) return best;
  }
  // Very many decades: every second, fifth ... power of ten.
  var every = Math.ceil((e1 - e0 + 1) / Math.max(1, count)), ticks = [];
  for (e = Math.ceil(e0 / every) * every; e <= e1; e += every) { var p = Math.pow(10, e); if (p >= lo && p <= hi) ticks.push(p); }
  return { step: 0, ticks: ticks };
}
// Keeps the labels that do not overlap: items [{ pos, size, pri }] (centre and length along the axis, priority); the
// higher priority wins, then the earlier one. min and max bound the axis; gap is the space kept between two labels.
// Returns the kept items in their axis order. Used for both axes, so no two labels ever collide.
function ecPlaceLabels(items, min, max, gap) {
  var order = items.slice().sort(function (a, b) { return b.pri - a.pri || a.pos - b.pos; }), kept = [], i, j;
  for (i = 0; i < order.length; i++) {
    var it = order[i], a = it.pos - it.size / 2, b = it.pos + it.size / 2, ok = a >= min && b <= max;
    for (j = 0; ok && j < kept.length; j++) {
      var k = kept[j];
      if (a < k.pos + k.size / 2 + gap && b > k.pos - k.size / 2 - gap) ok = false;
    }
    if (ok) kept.push(it);
  }
  return kept.sort(function (a, b) { return a.pos - b.pos; });
}

// Moves tags ({ y }) apart so no two are closer than gap, keeping each as near its own row as it can and all within
// min..max: sorted by row, pushed down where they crowd, then back up from the bottom. Each keeps its true row as y0
// (where its line is). When there is no room for them all, the ones marked keep (the last price) win and the rest
// are dropped; returns the list kept, sorted by row, and leaves it in place in the array given.
function ecSpread(tags, min, max, gap) {
  var i, n;
  for (i = 0; i < tags.length; i++) if (tags[i].y0 === undefined) tags[i].y0 = tags[i].y;
  tags.sort(function (a, b) { return a.y0 - b.y0; });
  while (tags.length > 1 && (tags.length - 1) * gap > max - min) {
    var drop = -1;
    for (i = tags.length - 1; i >= 0; i--) if (!tags[i].last) { drop = i; break; }
    tags.splice(drop < 0 ? tags.length - 1 : drop, 1);
  }
  n = tags.length;
  for (i = 0; i < n; i++) tags[i].y = ecClamp(tags[i].y0, min, max);
  for (i = 1; i < n; i++) if (tags[i].y < tags[i - 1].y + gap) tags[i].y = tags[i - 1].y + gap;
  if (n && tags[n - 1].y > max) tags[n - 1].y = max;
  for (i = n - 2; i >= 0; i--) if (tags[i].y > tags[i + 1].y - gap) tags[i].y = tags[i + 1].y - gap;
  return tags;
}

// Levels of the time axis, finest first: [unit, step, about how long in ms]. Units: 1 minute, 2 hour, 3 day, 4 month,
// 5 year. Days go in steps within their month (1, 6, 11 ... for a step of 5); a new month always starts a new step.
var EC_LEVELS = [[1, 1, 6e4], [1, 5, 3e5], [1, 15, 9e5], [1, 30, 18e5], [2, 1, 36e5], [2, 3, 108e5], [2, 6, 216e5], [2, 12, 432e5],
  [3, 1, 864e5], [3, 2, 1728e5], [3, 5, 432e6], [3, 10, 864e6], [3, 15, 1296e6], [4, 1, 2629746e3], [4, 3, 7889238e3], [4, 6, 15778476e3],
  [5, 1, 31556952e3], [5, 2, 63113904e3], [5, 5, 157784760e3], [5, 10, 315569520e3], [5, 25, 788923800e3], [5, 50, 1577847600e3], [5, 100, 3155695200e3]];
// The group bar i falls in at a level; a label goes where the group changes.
function ecLevelKey(P, i, L) {
  ecPartsAt(P, i);
  var u = L[0], s = L[1];
  if (u === 1) return Math.floor((P.day[i] * 1440 + P.hh[i] * 60 + P.mi[i]) / s);
  if (u === 2) return P.day[i] * 24 + Math.floor(P.hh[i] / s);
  if (u === 3) return (P.y[i] * 12 + P.mo[i]) * 32 + Math.floor((P.d[i] - 1) / s);
  if (u === 4) return P.y[i] * 12 + Math.floor(P.mo[i] / s);
  return Math.floor(P.y[i] / s);
}
// The largest unit that changes from bar i - 1 to bar i: 5 a new year, 4 month, 3 day, 2 hour, 1 minute.
function ecUnitAt(P, i) {
  ecPartsAt(P, i); ecPartsAt(P, i - 1);
  if (P.y[i] !== P.y[i - 1]) return 5;
  if (P.mo[i] !== P.mo[i - 1]) return 4;
  if (P.day[i] !== P.day[i - 1]) return 3;
  if (P.hh[i] !== P.hh[i - 1]) return 2;
  return 1;
}
// Whether the first bar of the data itself starts a group at a level (it has no bar before it to compare with).
function ecStartsAt(P, i, u) {
  ecPartsAt(P, i);
  return u === 5 ? P.mo[i] === 0 && P.d[i] === 1 : u === 4 ? P.d[i] === 1 : u === 3 ? P.hh[i] === 0 && P.mi[i] === 0 : u === 2 ? P.mi[i] === 0 : true;
}
// The labels of the time axis for bars i0 to i1. x(i) gives a bar's position; msPerPx how much time a pixel stands for;
// est the width of a typical label. text(i, unit) writes a label and measure(text, strong) its width. Picks the finest
// level whose labels are at least est apart, puts a label where each group starts (a new year shown as the year, a new
// month as the month, and so on: a label of a larger unit than the level's is strong), then drops any that would
// overlap, smaller units first. Returns [{ i, x, text, w, unit, strong }] in order.
function ecTimeMarks(P, i0, i1, x, width, msPerPx, intraday, est, text, measure) {
  var out = [], L = EC_LEVELS[EC_LEVELS.length - 1], k, i;
  if (!P || i1 < i0) return out;
  for (k = 0; k < EC_LEVELS.length; k++) {
    if (!intraday && EC_LEVELS[k][0] < 3) continue;
    if (EC_LEVELS[k][2] / msPerPx >= est) { L = EC_LEVELS[k]; break; }
  }
  // Group by group rather than bar by bar: the next group's first bar is found by halving (keys only grow with time),
  // so 100,000 bars cost no more than a few hundred.
  var items = [], prev = i0 > 0 ? ecLevelKey(P, i0 - 1, L) : null;
  i = i0;
  while (i <= i1) {
    var key = ecLevelKey(P, i, L), u = 0;
    if (i === 0) { if (ecStartsAt(P, 0, L[0])) u = L[0]; }
    else if (key !== prev) u = Math.max(L[0], ecUnitAt(P, i));
    prev = key;
    if (u) {
      var px = x(i);
      if (px >= 0 && px <= width) items.push({ i: i, pos: px, unit: u, pri: u });
      if (items.length > 4000) break;
    }
    var lo = i + 1, hi = i1 + 1;
    while (lo < hi) { var mid = (lo + hi) >> 1; if (ecLevelKey(P, mid, L) === key) lo = mid + 1; else hi = mid; }
    i = lo;
  }
  for (k = 0; k < items.length; k++) {
    var it = items[k];
    it.strong = it.unit > L[0] || (L[0] >= 4 && it.unit === 5);
    it.text = text(it.i, it.unit);
    it.size = it.w = measure(it.text, it.strong);
  }
  var kept = ecPlaceLabels(items, 0, width, 10);
  for (k = 0; k < kept.length; k++) out.push({ i: kept[k].i, x: kept[k].pos, text: kept[k].text, w: kept[k].w, unit: kept[k].unit, strong: kept[k].strong });
  return out;
}

// ======================================================================================================================
// 5. Series maths
// ======================================================================================================================

// Bars as given (parallel arrays, nulls allowed) to the chart's own form: times in order, one bar a time (the later of
// two kept), prices in Float64Arrays with NaN where there is none. A bar without a close has no prices at all. A missing
// open is the close; a high and low are widened to hold the open and close.
function ecBars(b) {
  var cols = ecBarsCols(b); // R6-engine
  if (cols) return cols;
  var t0 = b && b.t ? b.t : [], idx = [], i, j, sorted = true;
  for (i = 0; i < t0.length; i++) if (ecTimeOk(ecNum(t0[i]))) idx.push(i);
  for (i = 1; i < idx.length; i++) if (+t0[idx[i]] < +t0[idx[i - 1]]) { sorted = false; break; }
  if (!sorted) idx.sort(function (a, c) { return +t0[a] - +t0[c] || a - c; });
  var keep = [];
  for (i = 0; i < idx.length; i++) {
    if (i + 1 < idx.length && +t0[idx[i + 1]] === +t0[idx[i]]) continue;
    keep.push(idx[i]);
  }
  var n = keep.length, D = { n: n, t: new Float64Array(n), o: new Float64Array(n), h: new Float64Array(n), l: new Float64Array(n), c: new Float64Array(n), v: new Float64Array(n), hasOHLC: false, hasVol: false };
  var O = b && b.o, H = b && b.h, L = b && b.l, C = (b && b.c) || [], V = b && b.v;
  for (i = 0; i < n; i++) {
    j = keep[i];
    D.t[i] = +t0[j];
    var c = ecNum(C[j]), o = O ? ecNum(O[j]) : NaN, h = H ? ecNum(H[j]) : NaN, l = L ? ecNum(L[j]) : NaN, v = V ? ecNum(V[j]) : NaN;
    if (c !== c) { D.o[i] = D.h[i] = D.l[i] = D.c[i] = NaN; D.v[i] = v >= 0 ? v : NaN; continue; }
    if (o === o || h === h || l === l) D.hasOHLC = true;
    if (o !== o) o = c;
    h = h === h ? Math.max(h, o, c) : Math.max(o, c);
    l = l === l ? Math.min(l, o, c) : Math.min(o, c);
    D.o[i] = o; D.h[i] = h; D.l[i] = l; D.c[i] = c;
    D.v[i] = v >= 0 ? v : NaN;
    if (v > 0) D.hasVol = true;
  }
  // The usual time between bars (the median of the last 200 gaps): to place things past the last bar and to tell
  // daily bars from shorter ones.
  var gaps = [];
  for (i = Math.max(1, n - 200); i < n; i++) gaps.push(D.t[i] - D.t[i - 1]);
  gaps.sort(function (a, c) { return a - c; });
  D.step = gaps.length ? gaps[gaps.length >> 1] : 864e5;
  D.dp = ecDataDecimals(D.c);
  return D;
}
// R6-engine: bars handed in as columns, { t, o, h, l, c, v } each a Float64Array of one length (o, h, l and v may be
// left out), for long histories: checked in one pass, with no list made on the way, and where a column is already as
// the chart keeps it (times in order and no two the same, NaN for a missing figure, each high and low holding its open
// and close, no negative volume) it is used as it is, without a copy. The chart never writes to a column it was handed
// (src/chart-time.js copies one the first time a live bar changes it); the page must not change one afterwards either,
// but hand in new bars. Null for anything else (ecBars then reads it the general way), and the result is the same bars
// as that way gives.
function ecBarsCols(b) {
  var F = typeof Float64Array !== "undefined" ? Float64Array : null, T = b && b.t, C = b && b.c;
  if (!F || !(T instanceof F) || !(C instanceof F) || C.length !== T.length) return null;
  var n = T.length, O = b.o, H = b.h, L = b.l, V = b.v, i, c, o, h, l, v, p = -Infinity, x;
  if ((O != null && !(O instanceof F && O.length === n)) || (H != null && !(H instanceof F && H.length === n)) || (L != null && !(L instanceof F && L.length === n)) || (V != null && !(V instanceof F && V.length === n))) return null;
  // A column that a chart writes to (one it grew for live bars, src/chart-time.js) is never shared: copied the general way.
  // R6-frames: unless b.own says that they were made for this one chart (src/chart-lib.js, with room behind for live bars).
  if (!b.own && (T.ecOwn || C.ecOwn || (O && O.ecOwn) || (H && H.ecOwn) || (L && L.ecOwn) || (V && V.ecOwn))) return null;
  // Times: every one a number, each later than the one before.
  for (i = 0; i < n; i++) { x = T[i]; if (!(x > p) || !ecTimeOk(x)) return null; p = x; }
  var D = { n: n, t: T, o: O, h: H, l: L, c: C, v: V, hasOHLC: false, hasVol: false }, hasO = false, hasV = false, same = true;
  // Whether the columns are already in the chart's form, and what they hold.
  if (O && H && L && V) {
    for (i = 0; i < n; i++) {
      c = C[i]; o = O[i]; h = H[i]; l = L[i]; v = V[i];
      if (c - c !== 0) { if (c === c || o === o || h === h || l === l || !(v >= 0 || v !== v) || v === Infinity) { same = false; break; } continue; }
      if (!(o - o === 0 && h >= o && h >= c && l <= o && l <= c && h - h === 0 && l - l === 0) || h === 0 || l === 0 || !(v >= 0 || v !== v) || v === Infinity) { same = false; break; }
      if (v > 0) hasV = true;
    }
    hasO = n > 0;
    if (same && hasO) { hasO = false; for (i = 0; i < n; i++) if (C[i] === C[i]) { hasO = true; break; } }
  } else same = false;
  // R6-frames: closes alone: open, high and low are the close, one column for the four.
  if (!same && !O && !H && !L && n) {
    for (i = 0; i < n; i++) { c = C[i]; if (c - c !== 0 && c === c) break; }
    if (i === n) {
      same = true; D.o = D.h = D.l = C.ecOwn ? C.subarray(0, n) : C; // (a live bar copies them: src/chart-time.js writes only to what has ecOwn)
      if (!V) { D.v = new F(n); for (i = 0; i < n; i++) D.v[i] = NaN; }
      else {
        for (i = 0; i < n; i++) { v = V[i]; if (!(v >= 0 || v !== v) || v === Infinity) break; if (v > 0) hasV = true; }
        // (hasV again: the loop above stopped at the first volume that is none, and the ones after it count)
        if (i < n) { D.v = new F(n); for (i = 0; i < n; i++) { v = V[i]; D.v[i] = v >= 0 && v !== Infinity ? v : NaN; if (D.v[i] > 0) hasV = true; } }
      }
    }
  }
  if (!same) {
    // Made in the chart's form, by ecBars' own rules.
    hasO = false; hasV = false;
    var o2 = new F(n), h2 = new F(n), l2 = new F(n), c2 = new F(n), v2 = new F(n);
    for (i = 0; i < n; i++) {
      c = C[i]; o = O ? O[i] : NaN; h = H ? H[i] : NaN; l = L ? L[i] : NaN; v = V ? V[i] : NaN;
      if (c - c !== 0) c = NaN;
      if (o - o !== 0) o = NaN;
      if (h - h !== 0) h = NaN;
      if (l - l !== 0) l = NaN;
      if (v - v !== 0) v = NaN;
      if (c !== c) { o2[i] = h2[i] = l2[i] = c2[i] = NaN; v2[i] = v >= 0 ? v : NaN; continue; }
      if (o === o || h === h || l === l) hasO = true;
      if (o !== o) o = c;
      h = h === h ? Math.max(h, o, c) : Math.max(o, c);
      l = l === l ? Math.min(l, o, c) : Math.min(o, c);
      o2[i] = o; h2[i] = h; l2[i] = l; c2[i] = c;
      v2[i] = v >= 0 ? v : NaN;
      if (v > 0) hasV = true;
    }
    D.o = o2; D.h = h2; D.l = l2; D.c = c2; D.v = v2;
  }
  D.hasOHLC = hasO; D.hasVol = hasV;
  var gaps = [];
  for (i = Math.max(1, n - 200); i < n; i++) gaps.push(T[i] - T[i - 1]);
  gaps.sort(function (a, z) { return a - z; });
  D.step = gaps.length ? gaps[gaps.length >> 1] : 864e5;
  D.dp = ecDataDecimals(D.c);
  return D;
}
// An EXS series ({ n, d: [YYYYMMDD], o, h, l, c, v, ohlc }, src/series-view.js) as bars for setData: each day at 00:00 UTC.
function ecFromSeries(S) {
  var n = S && S.n ? S.n : 0, t = [], i;
  for (i = 0; i < n; i++) { var d = S.d[i]; t.push(Date.UTC(Math.floor(d / 10000), Math.floor(d / 100) % 100 - 1, d % 100)); }
  var out = { t: t, c: S && S.c ? S.c.slice(0, n) : [] };
  if (S && S.ohlc && S.o) { out.o = S.o.slice(0, n); out.h = S.h.slice(0, n); out.l = S.l.slice(0, n); out.v = S.v ? S.v.slice(0, n) : null; }
  return out;
}
// Heikin Ashi candles: close = (O + H + L + C) / 4; open = the average of the previous candle's open and close (the
// first: (O + C) / 2); high and low widened to hold them. A bar without prices is skipped and the next continues from
// the last candle there was.
function ecHeikin(o, h, l, c) {
  var n = c.length, R = { o: new Float64Array(n), h: new Float64Array(n), l: new Float64Array(n), c: new Float64Array(n) }, po = NaN, pc = NaN;
  for (var i = 0; i < n; i++) {
    if (c[i] !== c[i]) { R.o[i] = R.h[i] = R.l[i] = R.c[i] = NaN; continue; }
    var hc = (o[i] + h[i] + l[i] + c[i]) / 4, ho = po === po ? (po + pc) / 2 : (o[i] + c[i]) / 2;
    R.o[i] = ho; R.c[i] = hc; R.h[i] = Math.max(h[i], ho, hc); R.l[i] = Math.min(l[i], ho, hc);
    po = ho; pc = hc;
  }
  return R;
}
// The smallest and largest value of each block of 64, so the lowest and highest of any range of bars is found by
// reading whole blocks and only the ends bar by bar: cheap at any zoom. NaN is left out (it compares false).
var EC_BLOCK = 64;
function ecBlocks(a, coarse, held) {
  // R6-engine: one pass makes these and the summaries of 8 the zoomed-out drawing reads (ecPyramid, kept on the array),
  // whose blocks of 64 are the same figures. coarse: these alone, for a new array that may never be drawn zoomed out.
  // held: those the array has already will do (R6-frames: the bars' own columns, whose summaries load() took off).
  if (a && a.BYTES_PER_ELEMENT === 8 && !coarse) { var P = ecPyramid(a, !held); return { mn: P.mn64, mx: P.mx64 }; }
  var n = a.length, nb = Math.ceil(n / EC_BLOCK), mn = new Float64Array(nb), mx = new Float64Array(nb);
  for (var b = 0; b < nb; b++) {
    var lo = Infinity, hi = -Infinity, e = Math.min(n, (b + 1) * EC_BLOCK);
    for (var i = b * EC_BLOCK; i < e; i++) { var v = a[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    mn[b] = lo; mx[b] = hi;
  }
  return { mn: mn, mx: mx };
}
// [lowest, highest] of a[i0..i1] (both included); [Infinity, -Infinity] when there is no value.
function ecRangeMinMax(a, B, i0, i1, out) {
  out = out || [0, 0];
  var lo = Infinity, hi = -Infinity, i, v;
  i0 = Math.max(0, i0); i1 = Math.min(a.length - 1, i1);
  var b0 = Math.ceil(i0 / EC_BLOCK), b1 = Math.floor((i1 + 1) / EC_BLOCK);
  if (!B || b0 >= b1) {
    for (i = i0; i <= i1; i++) { v = a[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
  } else {
    for (i = i0; i < b0 * EC_BLOCK; i++) { v = a[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    for (i = b0; i < b1; i++) { if (B.mn[i] < lo) lo = B.mn[i]; if (B.mx[i] > hi) hi = B.mx[i]; }
    for (i = b1 * EC_BLOCK; i <= i1; i++) { v = a[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
  }
  out[0] = lo; out[1] = hi;
  return out;
}
// Bars i0..i1 merged into the pixel columns they fall in, when more than one bar shares a column: each column's first
// open, highest high, lowest low and last close (for a line, pass the same array four times: its first, lowest,
// highest and last value). x of bar i is (i - from) * spd; the column is its whole part. Bars without a close are left
// out (they must have no high or low either: NaN, as ecBars makes them), and a column with none is not listed. M holds the result and is reused between frames:
// { n, x, o, h, l, c, i (the column's last bar) }.
// Zoomed far out, each column holds dozens or thousands of bars, so rather than visit every bar the columns' bar ranges
// are worked out directly and each range's highest and lowest read from block summaries (ecPyramid) of h and l: a
// frame of 100,000 bars then costs about as much as one of a few thousand.
function ecMergeColumns(o, h, l, c, i0, i1, from, spd, M) {
  var cap = Math.max(16, Math.ceil((i1 - i0 + 1) * Math.min(1, spd)) + 4), i;
  if (!M || M.x.length < cap) M = { n: 0, x: new Float64Array(cap), o: new Float64Array(cap), h: new Float64Array(cap), l: new Float64Array(cap), c: new Float64Array(cap), i: new Int32Array(cap) };
  var k = -1, cur = -Infinity;
  if (spd < 0.25 && i1 - i0 > 256) {
    var PH = ecPyramid(h), PL = l === h ? PH : ecPyramid(l), mm = [0, 0], G = ecColumns(i0, i1, from, spd), gs = G.s, ge = G.e;
    for (var g = 0; g < G.n; g++) {
      var a = gs[g], e = ge[g], z = e;
      while (a <= e && c[a] !== c[a]) a++;
      if (a > e) continue;
      while (c[z] !== c[z]) z--;
      k++;
      if (k >= M.x.length) break;
      M.x[k] = G.x[g]; M.o[k] = o[a]; M.c[k] = c[z]; M.i[k] = z;
      ecPyramidRange(h, PH, a, z, mm); M.h[k] = mm[1];
      if (l !== h) ecPyramidRange(l, PL, a, z, mm);
      M.l[k] = mm[0];
    }
    M.n = k + 1;
    return M;
  }
  for (i = i0; i <= i1; i++) {
    var cv = c[i];
    if (cv !== cv) continue;
    var cc = Math.floor((i - from) * spd);
    if (cc !== cur) {
      k++; cur = cc;
      if (k >= M.x.length) break;
      M.x[k] = cc; M.o[k] = o[i]; M.h[k] = h[i]; M.l[k] = l[i]; M.c[k] = cv; M.i[k] = i;
    } else {
      if (h[i] > M.h[k]) M.h[k] = h[i];
      if (l[i] < M.l[k]) M.l[k] = l[i];
      M.c[k] = cv; M.i[k] = i;
    }
  }
  M.n = k + 1;
  return M;
}
// The pixel columns of bars i0..i1 and the bars each holds ({ n, x, s, e }: column x holds bars s..e), for the
// zoomed-out case of ecMergeColumns. The price, volume and every indicator line of a frame share the same columns, so
// the last few layouts are kept and reused.
var EC_COLS = [], EC_COLS_NEXT = 0;
function ecColumns(i0, i1, from, spd) {
  var k, G;
  for (k = 0; k < EC_COLS.length; k++) {
    G = EC_COLS[k];
    if (G.i0 === i0 && G.i1 === i1 && G.from === from && G.spd === spd) return G;
  }
  var col = Math.floor((i0 - from) * spd), last = Math.floor((i1 - from) * spd), cap = last - col + 2;
  G = EC_COLS[EC_COLS_NEXT];
  if (!G || G.x.length < cap) G = { x: new Int32Array(cap), s: new Int32Array(cap), e: new Int32Array(cap) };
  G.i0 = i0; G.i1 = i1; G.from = from; G.spd = spd;
  var n = 0, s = i0;
  for (; col <= last && s <= i1; col++) {
    // Bars s..e fall in this column: (i - from) * spd >= col and < col + 1. Rounding is settled bar by bar at the edge.
    var e = Math.min(i1, Math.ceil(from + (col + 1) / spd) - 1);
    if (e < s - 1) e = s - 1;
    while (e < i1 && Math.floor((e + 1 - from) * spd) <= col) e++;
    while (e >= s && Math.floor((e - from) * spd) > col) e--;
    if (e < s) continue;
    // Thirty-two bars or more to a pixel: a column ends where a block of 8 does (ecPyramid), at most an eighth of a pixel
    // from its true edge, so that its lowest and highest are read from whole blocks.
    if (spd <= 0.03125 && e < i1) e = Math.min(i1, ((e + 5) & -8) - 1);
    G.x[n] = col; G.s[n] = s; G.e[n] = e; n++;
    s = e + 1;
  }
  G.n = n;
  EC_COLS[EC_COLS_NEXT] = G; EC_COLS_NEXT = (EC_COLS_NEXT + 1) % 4;
  return G;
}
// Block summaries of an array at two sizes, 8 and 64 bars: { a: { mn, mx } of each 8, b: of each 64 }. Made once per
// array and kept on it (the chart's arrays are replaced, never changed, when the data changes; a live bar changes the end
// of one through eciSet in src/chart-time.js, which brings its summaries up to date with it).
function ecPyramid(a, fresh) {
  if (!fresh && a.ecP && a.ecP.n === a.length) return a.ecP;
  var n = a.length, n8 = Math.ceil(n / 8), n64 = Math.ceil(n / 64), P = { n: n, mn8: new Float64Array(n8), mx8: new Float64Array(n8), mn64: new Float64Array(n64), mx64: new Float64Array(n64) }, b, i;
  var M8 = P.mn8, X8 = P.mx8, full = n >> 3, lo, hi, v;
  // R6-engine: whole blocks of 8 without an inner loop (fresh: made again, for an array whose figures may have changed).
  for (b = 0, i = 0; b < full; b++, i += 8) {
    lo = Infinity; hi = -Infinity;
    v = a[i]; if (v < lo) lo = v; if (v > hi) hi = v;
    v = a[i + 1]; if (v < lo) lo = v; if (v > hi) hi = v;
    v = a[i + 2]; if (v < lo) lo = v; if (v > hi) hi = v;
    v = a[i + 3]; if (v < lo) lo = v; if (v > hi) hi = v;
    v = a[i + 4]; if (v < lo) lo = v; if (v > hi) hi = v;
    v = a[i + 5]; if (v < lo) lo = v; if (v > hi) hi = v;
    v = a[i + 6]; if (v < lo) lo = v; if (v > hi) hi = v;
    v = a[i + 7]; if (v < lo) lo = v; if (v > hi) hi = v;
    M8[b] = lo; X8[b] = hi;
  }
  for (b = full; b < n8; b++) {
    lo = Infinity; hi = -Infinity;
    var e = Math.min(n, b * 8 + 8);
    for (i = b * 8; i < e; i++) { v = a[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    P.mn8[b] = lo; P.mx8[b] = hi;
  }
  for (b = 0; b < n64; b++) {
    var lo2 = Infinity, hi2 = -Infinity, e2 = Math.min(n8, b * 8 + 8);
    for (i = b * 8; i < e2; i++) { if (P.mn8[i] < lo2) lo2 = P.mn8[i]; if (P.mx8[i] > hi2) hi2 = P.mx8[i]; }
    P.mn64[b] = lo2; P.mx64[b] = hi2;
  }
  try { a.ecP = P; } catch (err) { /* a frozen array: summaries are made again next time */ }
  return P;
}
// [lowest, highest] of a[s..e] (both included) from its block summaries; NaN left out, [Infinity, -Infinity] if none.
function ecPyramidRange(a, P, s, e, out) {
  var lo = Infinity, hi = -Infinity, i = s, v, end = e + 1;
  while (i < end && (i & 7)) { v = a[i++]; if (v < lo) lo = v; if (v > hi) hi = v; }
  while (i + 8 <= end && (i & 63)) { v = i >> 3; if (P.mn8[v] < lo) lo = P.mn8[v]; if (P.mx8[v] > hi) hi = P.mx8[v]; i += 8; }
  while (i + 64 <= end) { v = i >> 6; if (P.mn64[v] < lo) lo = P.mn64[v]; if (P.mx64[v] > hi) hi = P.mx64[v]; i += 64; }
  while (i + 8 <= end) { v = i >> 3; if (P.mn8[v] < lo) lo = P.mn8[v]; if (P.mx8[v] > hi) hi = P.mx8[v]; i += 8; }
  while (i < end) { v = a[i++]; if (v < lo) lo = v; if (v > hi) hi = v; }
  out[0] = lo; out[1] = hi;
  return out;
}
// The view, held in bar indexes, kept inside the data: at least minBars wide and at most all bars plus room (rightOffset
// empty bars on the right, leftRoom on the left); never past those edges. Returns [from, to].
// R6-faults: the volume that the full height of a chart's volume bars stands for: the largest of the n values from a[i0] on
// (nought and gaps left out), unless a few of them (one in fifty, at least one) tower so far over the rest that the others
// would be pressed flat: the largest is 3 times the first one after those few, or more. The height is then a tenth over
// the largest that is not more than twice that one, and the bars above it are drawn cut. Under 20 bars nothing is cut.
var ecVolT = new Float64Array(42);
function ecVolTop(a, i0, n) {
  var T = ecVolT, i, j, v, cnt = 0, sum = 0, max = 0, m, len = 0;
  for (i = 0; i < n; i++) { v = a[i0 + i]; if (v > 0) { cnt++; sum += v; if (v > max) max = v; } }
  if (cnt < 20 || max < 3 * sum / cnt) return max;
  m = Math.min(40, Math.max(1, Math.floor(cnt / 50)));
  // The m + 1 largest, the largest first.
  for (i = 0; i < n; i++) {
    v = a[i0 + i];
    if (!(v > 0) || (len > m && v <= T[m])) continue;
    for (j = len > m ? m : len++; j > 0 && T[j - 1] < v; j--) T[j] = T[j - 1];
    T[j] = v;
  }
  if (max < 3 * T[m]) return max;
  for (j = 0; T[j] > 2 * T[m]; j++) { /* the ones to cut */ }
  return T[j] * 1.1;
}

function ecClampView(from, to, n, o) {
  var ro = o && o.rightOffset != null ? Math.max(0, o.rightOffset) : 4, left = o && o.leftRoom != null ? o.leftRoom : 3;
  var minW = Math.max(2, o && o.minBars != null ? o.minBars : 10), lo = -0.5 - left, hi = Math.max(0, n) - 0.5 + ro;
  var maxW = Math.max(minW, hi - lo), w = to - from;
  if (!(w > 0) || !ecOk(w)) { w = maxW; from = lo; to = hi; }
  if (w < minW || w > maxW) { var mid = (from + to) / 2; w = ecClamp(w, minW, maxW); from = mid - w / 2; to = mid + w / 2; }
  if (to > hi) { to = hi; from = to - w; }
  if (from < lo) { from = lo; to = from + w; }
  if (to > hi) { to = hi; from = to - w; }
  return [from, to];
}
// A pane's price scale: value to scale value (u) and back. normal: u = v; log: u = log10(v) (nothing at or below 0);
// percent: u = the change in % from base.
function ecScaleFns(mode, base) {
  if (mode === "log") return { f: function (v) { return v > 0 ? ecLog10(v) : NaN; }, g: function (u) { return Math.pow(10, u); } };
  if (mode === "percent" && base) return { f: function (v) { return (v / base - 1) * 100; }, g: function (u) { return base * (1 + u / 100); } };
  return { f: function (v) { return v; }, g: function (u) { return u; } };
}
// How far a pane's scale may go, whoever sets it (the wheel over the price axis, a drag of it, the keys, a finger, a
// number from outside, or bars with an absurd price): log, the powers of ten whose values are still numbers (10 to
// the power 309 is infinity, and the ticks up to it never ended: the page stood still); lin, the largest value on a
// normal scale (twice it is still a number); pct, the largest per cent on a per cent scale (the price it stands for
// is still a number); the least span, in powers of ten on a log scale and as a share of the larger end on the others,
// under which the two ends would be one number.
var EC_RANGE = { log: [-320, 308], lin: 8e307, pct: 1e280, fineLog: 1e-10, fine: 1e-12 };
// The scale values min and max of a pane held to those: [min, max]. null when they are no numbers or stand on their
// head: nothing to hold to, so the pane is fitted to its bars again.
function ecRangeFit(mode, min, max) {
  if (!(min <= max)) return null;
  var log = mode === "log", far = mode === "percent" ? EC_RANGE.pct : EC_RANGE.lin, lo = log ? EC_RANGE.log[0] : -far, hi = log ? EC_RANGE.log[1] : far;
  min = ecClamp(min, lo, hi); max = ecClamp(max, lo, hi);
  var least = log ? EC_RANGE.fineLog : Math.max(Math.abs(min), Math.abs(max)) * EC_RANGE.fine || EC_RANGE.fine;
  if (max - min < least) {
    var mid = ecClamp(min / 2 + max / 2, lo + least / 2, hi - least / 2);
    min = mid - least / 2; max = mid + least / 2;
  }
  return [min, max];
}
// A whole scale, for tests and for whoever wants to place things over the chart: value to pixel row and back, for a pane
// whose plot runs from top to top + h and shows scale values min (bottom) to max (top).
function ecScale(mode, base, min, max, top, h) {
  var F = ecScaleFns(mode, base);
  return {
    toY: function (v) { return top + (max - F.f(v)) / (max - min) * h; },
    fromY: function (y) { return F.g(max - (y - top) / h * (max - min)); }
  };
}

// ======================================================================================================================
// 6. Colours
// ======================================================================================================================
// The chart reads its colours from chart.css's --ec-* properties, which take the site's own (--ink, --rise ...) where the
// page has them, so the chart follows the site's five palettes, light and dark, and the languages whose rise and fall
// colours differ. These are the fallbacks when nothing can be read (the tests, or a page without chart.css). Text
// colours keep 4.5:1 on their background.
var EC_LIGHT = { bg: "#ffffff", ink: "#131722", muted: "#5b6475", line: "#e3e7ee", rise: "#08875d", fall: "#d1293d", accent: "#1768d1", font: "system-ui,-apple-system,\"Segoe UI\",Roboto,sans-serif" };
var EC_DARK = { bg: "#0f141c", ink: "#e6ebf2", muted: "#98a2b3", line: "#222a36", rise: "#2fcf8f", fall: "#ff5d6c", accent: "#4a90f5", font: EC_LIGHT.font };
// Indicator lines: hues apart from the rise and fall colours and from each other, at least 4.5:1 on light and dark
// backgrounds (the legend writes values in them).
var EC_IND_LIGHT = ["#b45309", "#7c3aed", "#0e7490", "#be185d", "#4d7c0f", "#475569", "#1d4ed8"];
var EC_IND_DARK = ["#f59e0b", "#a78bfa", "#22d3ee", "#f472b6", "#a3e635", "#94a3b8", "#60a5fa"];
// Compare lines: the same idea in another order, magenta first: the main line of a line or area chart is the accent
// blue, and the first indicators are amber and violet.
var EC_CMP_LIGHT = ["#be185d", "#0e7490", "#4d7c0f", "#b45309", "#7c3aed", "#475569"];
var EC_CMP_DARK = ["#f472b6", "#22d3ee", "#a3e635", "#f59e0b", "#a78bfa", "#94a3b8"];

// [r, g, b, a] of a colour written as #rgb, #rrggbb, #rrggbbaa, rgb() or rgba() (what a canvas hands back); null
// otherwise.
function ecRgb(s) {
  s = String(s || "").trim();
  var m;
  if ((m = /^#([0-9a-f]{3,8})$/i.exec(s))) {
    var h = m[1];
    if (h.length === 3 || h.length === 4) h = h.replace(/(.)/g, "$1$1");
    if (h.length !== 6 && h.length !== 8) return null;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
  }
  if ((m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i.exec(s))) {
    var a = m[4] == null ? 1 : /%$/.test(m[4]) ? parseFloat(m[4]) / 100 : +m[4];
    return [+m[1], +m[2], +m[3], a];
  }
  return null;
}
function ecRgba(c, a) { return "rgba(" + Math.round(c[0]) + "," + Math.round(c[1]) + "," + Math.round(c[2]) + "," + (+(a * c[3]).toFixed(3)) + ")"; }
// The room inside an element: its height without its padding.
function ecInside(el, win) {
  var cs = null;
  try { cs = win.getComputedStyle ? win.getComputedStyle(el) : null; } catch (e) { cs = null; }
  return (el.clientHeight || 0) - (cs ? (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0) : 0);
}
function ecLum(c) {
  var f = function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
}
function ecContrast(a, b) { var x = ecLum(a), y = ecLum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
// White or near-black text on a coloured label, whichever reads better.
function ecTextOn(c) { return ecContrast(c, [255, 255, 255, 1]) >= ecContrast(c, [10, 12, 16, 1]) ? "#ffffff" : "#0a0c10"; }

// ======================================================================================================================
// 7. The instance: page parts and state
// ======================================================================================================================

var EC_DEFAULTS = {
  type: null, name: "", title: "", locale: "en", timeZone: "UTC", intraday: null, price: null, currency: "",
  volume: null, indicators: [], scale: "normal", toolbar: true, ranges: true, theme: "site", labels: null,
  credit: null, source: null, height: null, wheel: "zoom", rightOffset: 4, minBars: 10, summary: "",
  period: "All", grid: true, drawTools: true, replay: true, alerts: false, compare: null,
  intervals: null, interval: null, session: "", separators: false, countdown: false, now: null, // R5-data
  change: null // the last bar's change, as the page gives it (chgAt)
};
var EC_TYPES = ["candles", "hollow", "bars", "heikin", "line", "area", "baseline", "step"];
var EC_CANDLE = { candles: 1, hollow: 1, bars: 1, heikin: 1 };
// Each indicator's settings and their defaults (TradingView's), and whether it has a pane of its own. vol: needs trading
// volume (not offered without it); fmt: how its values are written ("price" as the prices, "2" two decimals, "big" in
// short form as volumes; otherwise four significant digits of its largest value).
var EC_IND = {
  sma: { p: { n: 20 }, own: false, fmt: "price" }, ema: { p: { n: 50 }, own: false, fmt: "price" }, boll: { p: { n: 20, k: 2 }, own: false, fmt: "price" },
  donchian: { p: { n: 20 }, own: false, fmt: "price" }, rsi: { p: { n: 14 }, own: true, fmt: "2" }, macd: { p: { fast: 12, slow: 26, sig: 9 }, own: true },
  atr: { p: { n: 14 }, own: true }, volume: { p: {}, own: true, vol: true },
  wma: { p: { n: 20 }, own: false, fmt: "price" }, hma: { p: { n: 9 }, own: false, fmt: "price" }, vwma: { p: { n: 20 }, own: false, fmt: "price", vol: true },
  keltner: { p: { n: 20, mult: 2, an: 10 }, own: false, fmt: "price" }, psar: { p: { af0: 0.02, afInc: 0.02, afMax: 0.2 }, own: false, fmt: "price" },
  ichimoku: { p: { conv: 9, base: 26, spanB: 52, disp: 26 }, own: false, fmt: "price" }, supertrend: { p: { n: 10, mult: 3 }, own: false, fmt: "price" },
  linreg: { p: { n: 100, k: 2 }, own: false, fmt: "price" },
  stoch: { p: { n: 14, sk: 1, sd: 3 }, own: true, fmt: "2" }, stochrsi: { p: { rn: 14, n: 14, sk: 3, sd: 3 }, own: true, fmt: "2" },
  cci: { p: { n: 20 }, own: true, fmt: "2" }, willr: { p: { n: 14 }, own: true, fmt: "2" }, adx: { p: { n: 14, sm: 14 }, own: true, fmt: "2" },
  obv: { p: {}, own: true, vol: true, fmt: "big" }, mom: { p: { n: 10 }, own: true }, roc: { p: { n: 9 }, own: true, fmt: "2" },
  mfi: { p: { n: 14 }, own: true, vol: true, fmt: "2" }, cmf: { p: { n: 20 }, own: true, vol: true }, ao: { p: {}, own: true }, trix: { p: { n: 18 }, own: true }
};
// The menu's groups, each a heading (a word's key) and its indicators in order.
var EC_IND_GROUPS = [
  ["gMa", ["sma", "ema", "wma", "hma", "vwma"]],
  ["gBand", ["boll", "keltner", "donchian", "linreg", "atr"]],
  ["gTrend", ["ichimoku", "supertrend", "psar", "adx"]],
  ["gMom", ["rsi", "stoch", "stochrsi", "macd", "cci", "willr", "mom", "roc", "ao", "trix"]],
  ["gVol", ["volume", "obv", "mfi", "cmf"]]
];
// Settings that take fractions: [least, most, step of the menu's box]. Every other setting is a whole number of bars
// from 1 to 1000.
var EC_PAR = { k: [0.1, 10, 0.1], mult: [0.1, 20, 0.1], af0: [0.001, 1, 0.001], afInc: [0.001, 1, 0.001], afMax: [0.01, 1, 0.01] };
// The most indicators in panes of their own (volume included) shown at once on a chart of ordinary height, so the price
// pane keeps its room; a taller chart takes more (paneCap, R5-studies).
var EC_MAX_PANES = 4;
// R6-engine: from this many bars on the indicators may be worked out after the prices are drawn (computeInds), and for
// how many ms they are worked out before the rest waits: for bars new to the chart, for bars it already showed, and in
// each slice between two frames.
var EC_LAZY_N = 5000, EC_LAZY_MS = [5, 40, 10];
var EC_IND_ORDER = (function () { var out = []; for (var g = 0; g < EC_IND_GROUPS.length; g++) out = out.concat(EC_IND_GROUPS[g][1]); return out; })();
// The period buttons: [key, months back (or a fixed span in ms for the intraday ones)].
var EC_PERIODS = [["1D", 0, 864e5], ["5D", 0, 432e6], ["1M", 1], ["3M", 3], ["6M", 6], ["YTD", -1], ["1Y", 12], ["3Y", 36], ["5Y", 60], ["All", -2]];
var EC_FLAGS = { layout: 1, base: 2, over: 4, legend: 8, range: 16 };
var EC_TIME_H = 28; // the time axis's height, px
var EC_MIN_PANE = 48; // the least height a pane is dragged down to, px

// An indicator as the caller wrote it, checked and filled in: { type, id, key, color and its settings (n, k, fast ...,
// EC_IND) }; null when its type is unknown. Settings out of range are brought inside it (EC_PAR for fractions, else a
// whole number from 1 to 1000); a missing or unreadable one takes its default. key: the type and the settings in order
// ("sma:20", "macd:12:26:9"), which the chart caches the figures by.
// R5-studies: an indicator's entry in EC_IND may also give par ({ setting: [least, most, step] }, its own ranges), e
// (settings that are one of a list of names; the default is ed's, else the first), f (settings that are yes or no), tm (settings that
// are a time in ms; NaN until one is picked) and src (the prices it works on by default, for those that take a source:
// EC_SRC). Each joins the key after the numbers, a source only when it is not the default, so that the keys of round 4
// ("sma:20") stay as they were. The look is kept too, and is no part of the key: colors, widths and dashes (a list with
// an entry a line: a colour, 1 to 4 px, "" solid, "dash" or "dot"; an empty entry is the chart's own choice) and hidden
// (kept on the chart's list but not drawn). id: as given, else the key; two entries with one id are one indicator, so
// a second EMA 21 needs an id of its own (the menu gives it "ema:21#2").
var EC_SRC = ["close", "open", "high", "low", "hl2", "hlc3", "ohlc4"];
var EC_DASHES = ["", "dash", "dot"];
function ecIndSpec(s) {
  if (typeof s === "string") s = { type: s };
  if (s && s.type === "formula") { var fs = ecFormulaSpec(s); if (fs && s.hidden === true) fs.hidden = true; return fs; } // r4-formula; R5-studies: hidden
  if (!s || !Object.prototype.hasOwnProperty.call(EC_IND, s.type)) return null;
  var def = EC_IND[s.type], d = def.p, out = { type: s.type, color: typeof s.color === "string" ? s.color : "" }, key = s.type, k, j;
  for (k in d) {
    var v = ecNum(s[k]), r = (def.par && def.par[k]) || EC_PAR[k];
    if (r) out[k] = ecOk(v) ? ecClamp(r[2] >= 1 ? Math.round(v) : v, r[0], r[1]) : d[k];
    else out[k] = ecOk(v) ? ecClamp(Math.round(v), 1, 1000) : d[k];
  }
  if (out.type === "macd" && out.fast >= out.slow) { out.fast = d.fast; out.slow = d.slow; }
  if (out.type === "psar" && out.af0 > out.afMax) { out.af0 = d.af0; out.afMax = d.afMax; }
  if (out.type === "hma" && out.n < 2) out.n = 2;
  if (out.type === "linreg" && out.n < 2) out.n = 2;
  if (def.fix) def.fix(out, d);
  for (k in d) key += ":" + out[k];
  if (def.e) for (k in def.e) { out[k] = def.e[k].indexOf(s[k]) >= 0 ? s[k] : (def.ed && def.ed[k]) || def.e[k][0]; key += ":" + out[k]; }
  if (def.f) for (k in def.f) { out[k] = typeof s[k] === "boolean" ? s[k] : def.f[k]; key += ":" + (out[k] ? 1 : 0); }
  if (def.tm) for (j = 0; j < def.tm.length; j++) { var tv = ecNum(s[def.tm[j]]); out[def.tm[j]] = ecOk(tv) ? tv : NaN; key += ":" + (ecOk(tv) ? tv : ""); }
  if (def.src) { out.src = EC_SRC.indexOf(s.src) >= 0 ? s.src : def.src; if (out.src !== def.src) key += ":" + out.src; }
  out.key = key;
  out.id = typeof s.id === "string" && s.id ? s.id.slice(0, 80) : out.key;
  // The look.
  var cl = s.colors, wd = s.widths, ds = s.dashes;
  if (cl && typeof cl === "object" && typeof cl.length === "number") {
    out.colors = [];
    for (j = 0; j < cl.length && j < 16; j++) out.colors.push(typeof cl[j] === "string" && cl[j].length < 64 ? cl[j] : "");
    if (!out.color && out.colors[0]) out.color = out.colors[0];
  }
  if (wd && typeof wd === "object" && typeof wd.length === "number") {
    out.widths = [];
    for (j = 0; j < wd.length && j < 16; j++) { var wv = ecNum(wd[j]); out.widths.push(ecOk(wv) && wv >= 1 ? Math.min(4, Math.round(wv)) : 0); }
  }
  if (ds && typeof ds === "object" && typeof ds.length === "number") {
    out.dashes = [];
    for (j = 0; j < ds.length && j < 16; j++) out.dashes.push(EC_DASHES.indexOf(ds[j]) > 0 ? ds[j] : "");
  }
  if (s.hidden === true) out.hidden = true;
  return out;
}
// R5-studies: an indicator as an entry of options.indicators and of a kept layout: its type, its settings, its id when
// it is not the key, and its look where the reader chose one. spec: from ecIndSpec.
function ecIndEntry(s) {
  var def = EC_IND[s.type], x = { type: s.type }, k, j;
  for (k in def.p) if (ecHas.call(def.p, k)) x[k] = s[k];
  if (def.e) for (k in def.e) x[k] = s[k];
  if (def.f) for (k in def.f) x[k] = s[k];
  if (def.tm) for (j = 0; j < def.tm.length; j++) if (ecOk(s[def.tm[j]])) x[def.tm[j]] = s[def.tm[j]];
  if (def.src && s.src !== def.src) x.src = s.src;
  if (s.id !== s.key) x.id = s.id;
  function trim(a, none) { var n = a ? a.length : 0; while (n && a[n - 1] === none) n--; return n ? a.slice(0, n) : null; }
  var cl = trim(s.colors, ""), wd = trim(s.widths, 0), ds = trim(s.dashes, "");
  if (cl) x.colors = cl; else if (s.color && s.color.length < 64) x.color = s.color;
  if (wd) x.widths = wd;
  if (ds) x.dashes = ds;
  if (s.hidden) x.hidden = true;
  return x;
}
// A list of hs* output (nulls) as a Float64Array (NaN), the form the chart draws from.
function ecF64(a) { var n = a.length, out = new Float64Array(n); for (var i = 0; i < n; i++) out[i] = a[i] === null || a[i] === undefined ? NaN : a[i]; return out; }
// A Float64Array as a plain list with nulls, the form the hs* functions are given everywhere else on the site.
function ecList(a, n) { var out = new Array(n); for (var i = 0; i < n; i++) out[i] = a[i] === a[i] ? a[i] : null; return out; }
// The values of a where pick(i) holds, NaN elsewhere (the parabolic SAR's and the Supertrend's two sides).
function ecWhere(a, pick) { var n = a.length, out = new Float64Array(n); for (var i = 0; i < n; i++) out[i] = a[i] !== null && pick(i) ? a[i] : NaN; return out; }
// The figures an indicator draws, worked out by the site's own hs* functions (src/series-view.js) from bars D (ecBars):
//   lines   [{ a, name, ci, role, dots, hide, nolg, w }]: a is drawn in the indicator's colour number ci (its place in
//           the line's list when not given) or in the rise or fall colour (role "rise", "fall"); dots: drawn as dots;
//           hide: not drawn (only read in the legend); nolg: drawn only, not in the legend or the axis; w: width in px.
//           A line may run past the last bar (Ichimoku's leading spans): future says how many bars.
//   ncol    how many of the palette's colours the indicator takes (1 when not given)
//   band    [i, j]: the area between lines i and j shaded in line i's colour; cloud [i, j]: the same in the rise colour
//           where line i is above line j and in the fall colour where it is below
//   hist, histDiff   a histogram (coloured by its sign; by whether it rose from the bar before with histDiff; by histCol, a
//                    number a bar: 0 rise, 2 fall, 4 neither)
//   levels, fixed, zero, big, vol   dashed levels (the band between two shaded), a fixed scale [lo, hi], a line at 0,
//           values written in short form, trading volume bars
// R5-studies: env ({ P: the bars' calendar fields in the chart's time zone, ecParts }) is for the indicators that
// start again each day, week or month; without it they go by UTC. An indicator that takes a source (EC_IND[t].src) is
// worked out on spec.src's prices. A type registered with its own calc (src/chart-studies.js) is worked out by it:
// calc(spec, S, D, env, line, R), with S the bars as the hs* functions take them and line(a, name, more) adding a line.
// More of a line: noscale (the price scale does not stretch to hold it), alpha (drawn that much fainter), as (the
// number of the line whose colour, width and dashes it takes: a line drawn in pieces).
function ecIndCompute(spec, D, env, plain) {
  if (spec.type === "formula") return ecFormulaInd(spec, D); // r4-formula
  if (EC_IND[spec.type].compute) return EC_IND[spec.type].compute(spec, D); // R5-ext: a developer's own indicator (src/chart-ext.js)
  // R6-engine: the fast maths of src/chart-fast.js first (the same figures, worked out on the columns); plain: without it,
  // for the tests that compare the two.
  if (EC_FASTP && !plain) { var fast = EC_FASTP.compute(spec, D, env); if (fast) return fast; }
  var n = D.n, S = ecIndLists(D, plain), c = S.c, R = { lines: [], hist: null, levels: null, fixed: null }, t = spec.type, x, i;
  function line(a, name, more) { var ln = { a: a.BYTES_PER_ELEMENT ? a : ecF64(a), name: name || "" }; ecCopy(ln, more); ln.at = R.lines.length; R.lines.push(ln); return ln; }
  if (EC_IND[t].src && spec.src && spec.src !== "close") c = hsSource(S, spec.src);
  if (EC_IND[t].calc) EC_IND[t].calc(spec, S, D, env || { P: ecParts(D.t, n, ecZone("UTC")) }, line, R, c);
  else if (t === "sma") line(hsSMA(c, spec.n));
  else if (t === "ema") line(hsEMA(c, spec.n));
  else if (t === "boll") { var b = hsBoll(c, spec.n, spec.k); R.lines.push({ a: ecF64(b.mid), name: "mid" }, { a: ecF64(b.up), name: "up" }, { a: ecF64(b.lo), name: "lo" }); R.band = [1, 2]; }
  else if (t === "donchian") { var dc = hsDonchian(S, spec.n); R.lines.push({ a: ecF64(dc.hi), name: "hi" }, { a: ecF64(dc.lo), name: "lo" }); R.band = [0, 1]; }
  else if (t === "rsi") { R.lines.push({ a: ecF64(hsRSI(c, spec.n)), name: "" }); R.levels = [30, 70]; R.fixed = [0, 100]; }
  else if (t === "macd") { var m = hsMACD(c, spec.fast, spec.slow, spec.sig); R.lines.push({ a: ecF64(m.macd), name: "macd" }, { a: ecF64(m.signal), name: "signal" }); R.hist = ecF64(m.hist); R.zero = true; R.ncol = 2; }
  else if (t === "atr") R.lines.push({ a: ecF64(hsATR(S, spec.n)), name: "" });
  else if (t === "volume") R.vol = true;
  else if (t === "wma") line(hsWMA(c, spec.n));
  else if (t === "hma") line(hsHMA(c, spec.n));
  else if (t === "vwma") line(hsVWMA(S, spec.n));
  else if (t === "keltner") { x = hsKeltner(S, spec.n, spec.mult, spec.an); line(x.mid, "mid"); line(x.up, "up", { w: 1 }); line(x.lo, "lo", { w: 1 }); R.band = [1, 2]; }
  else if (t === "linreg") { x = hsLinReg(c, spec.n, spec.k); line(x.mid, "mid"); line(x.up, "up", { w: 1 }); line(x.lo, "lo", { w: 1 }); R.band = [1, 2]; }
  else if (t === "psar") {
    x = hsSAR(S, spec.af0, spec.afInc, spec.afMax);
    var sar = x.sar, upS = x.up;
    line(sar, "", { hide: true });
    line(ecWhere(sar, function (j) { return upS[j] === true; }), "up", { role: "rise", dots: true, nolg: true });
    line(ecWhere(sar, function (j) { return upS[j] === false; }), "down", { role: "fall", dots: true, nolg: true });
  } else if (t === "supertrend") {
    x = hsSupertrend(S, spec.mult, spec.n);
    var st = x.st, dir = x.dir;
    line(st, "", { hide: true });
    line(ecWhere(st, function (j) { return dir[j] === -1; }), "up", { role: "rise", nolg: true });
    line(ecWhere(st, function (j) { return dir[j] === 1; }), "down", { role: "fall", nolg: true });
  } else if (t === "ichimoku") {
    x = hsIchimoku(S, spec.conv, spec.base, spec.spanB, spec.disp);
    line(x.conv, "conversion", { ci: 0 }); line(x.base, "base", { ci: 1 });
    line(x.a, "spanA", { role: "rise", w: 1 }); line(x.b, "spanB", { role: "fall", w: 1 });
    line(x.lag, "lagging", { ci: 2 });
    R.cloud = [2, 3]; R.ncol = 3; R.future = x.shift;
  } else if (t === "stoch" || t === "stochrsi") {
    x = t === "stoch" ? hsStoch(S, spec.n, spec.sk, spec.sd) : hsStochRSI(c, spec.rn, spec.n, spec.sk, spec.sd);
    line(x.k, "k"); line(x.d, "d");
    R.ncol = 2; R.levels = [20, 80]; R.fixed = [0, 100];
  } else if (t === "cci") { line(hsCCI(S, spec.n)); R.levels = [-100, 100]; }
  else if (t === "willr") { line(hsWillR(S, spec.n)); R.levels = [-80, -20]; R.fixed = [-100, 0]; }
  else if (t === "adx") {
    x = hsADX(S, spec.n, spec.sm);
    line(x.adx, "adx"); line(x.plus, "plusDI", { role: "rise", w: 1 }); line(x.minus, "minusDI", { role: "fall", w: 1 });
    R.levels = [25];
  } else if (t === "obv") { line(hsOBV(S)); R.big = true; }
  else if (t === "mom") { line(hsMom(c, spec.n)); R.zero = true; }
  else if (t === "roc") { var rc = hsROC(c, spec.n); for (i = 0; i < n; i++) if (rc[i] !== null) rc[i] *= 100; line(rc); R.zero = true; }
  else if (t === "mfi") { line(hsMFI(S, spec.n)); R.levels = [20, 80]; R.fixed = [0, 100]; }
  else if (t === "cmf") { line(hsCMF(S, spec.n)); R.zero = true; }
  else if (t === "ao") { R.hist = ecF64(hsAO(S, 5, 34)); R.histDiff = true; R.zero = true; }
  else if (t === "trix") { line(hsTRIX(c, spec.n)); R.zero = true; }
  for (i = 0; i < R.lines.length; i++) R.lines[i].B = ecBlocks(R.lines[i].a);
  if (R.hist) R.histB = ecBlocks(R.hist);
  return R;
}
// R6-engine: the bars as the hs* functions take them (lists with nulls), made once for the bars D and kept on them: twenty
// indicators of src/chart-studies.js then share five lists instead of making a hundred. The hs* functions never write to
// what they are given. Bars changed by a live price are a new object (eciRow), so the lists are made again for them.
function ecIndLists(D, plain) {
  var n = D.n, K = D.ecS;
  if (K && K.n === n && K.c0 === D.c && !plain) return K.S;
  var S = { n: n, ohlc: D.hasOHLC, c: ecList(D.c, n), o: ecList(D.o, n), h: ecList(D.h, n), l: ecList(D.l, n), v: ecList(D.v, n) };
  if (!plain) { try { D.ecS = { n: n, c0: D.c, S: S }; } catch (e) { /* frozen bars: made again next time */ } }
  return S;
}
// ---- r4-formula: custom formulas as indicators (round 4) ----------------------------------------------------------
// A formula (src/chart-formula.js) is an indicator of type "formula": its spec comes from ecFormulaSpec, its figures from
// ecFormulaInd below. It has no settings of the usual kind (p) and its pane depends on its text (spec.own).
EC_IND.formula = { p: {}, own: false };
// R5-studies: the indicators of rounds 1 to 3 that take a source (close unless another is asked for).
(function () { var a = ["sma", "ema", "wma", "hma", "boll", "linreg", "rsi", "macd", "mom", "roc", "trix", "stochrsi"]; for (var k = 0; k < a.length; k++) EC_IND[a[k]].src = "close"; })();
// Whether an indicator has a pane of its own.
function ecIndOwn(s) { return s.type === "formula" ? !!s.own : !!EC_IND[s.type].own; }
// What a pane count counts an indicator as: its type, or each formula alone.
function ecIndSeen(s) { return s.type === "formula" ? "fx:" + s.id : s.type; }
// A formula's figures in ecIndCompute's form: its plot() lines (in their own colours when the text gives one), its
// band() edges as hidden lines (R.fx.bands names them; the chart shades between), its hist() and level() lines, and its
// signal() marks (R.fx.sig: [{ at: [bar ...], label, side }]). A formula that fails on these bars draws nothing and
// keeps its error (R.err, for the editor and the legend).
function ecFormulaInd(spec, D) {
  var r = ecFormulaRun(spec.src, D), R = { lines: [], hist: null, levels: null, fixed: null, fx: { bands: [], sig: [] } }, k;
  if (!r.ok) { R.err = r.err; return R; }
  for (k = 0; k < r.plots.length; k++) R.lines.push({ a: r.plots[k].a, name: r.plots[k].name || "", color: r.plots[k].color || "", ci: k });
  R.ncol = Math.max(1, r.plots.length);
  for (k = 0; k < r.bands.length; k++) {
    R.fx.bands.push({ i: R.lines.length, j: R.lines.length + 1, color: r.bands[k].color || "" });
    R.lines.push({ a: r.bands[k].a, name: "band" + (k + 1) + "a", hide: true, nolg: true, ci: 0 }, { a: r.bands[k].b, name: "band" + (k + 1) + "b", hide: true, nolg: true, ci: 0 });
  }
  if (r.hist) { R.hist = r.hist.a; R.zero = true; }
  if (r.levels.length) R.levels = r.levels;
  R.fx.sig = r.signals;
  for (k = 0; k < R.lines.length; k++) R.lines[k].B = ecBlocks(R.lines[k].a);
  if (R.hist) R.histB = ecBlocks(R.hist);
  return R;
}
// ---- end r4-formula ------------------------------------------------------------------------------------------------

// ---- gesture maths for part 12 (the phone pass) ----
// The touch timings and distances, in ms and CSS px: a drag decides its direction after slop; a finger held this long
// without moving past slop is a long press; a tap is shorter and moves less; a second tap that soon and that near is a
// double tap.
var EC_TOUCH = { slop: 8, longMs: 350, tapMs: 300, tapMove: 10, dblMs: 320, dblMove: 30 };
// The direction of a one-finger drag: "" until it has moved slop px either way, then "h" when it is more sideways than
// upright (the chart's: it scrolls the chart) and "v" otherwise (the page's: it scrolls the page). The page's own
// scrolling (touch-action: pan-y) decides the same way, so the two never fight over a drag.
function ecGestureAxis(dx, dy, slop) {
  var ax = Math.abs(dx), ay = Math.abs(dy);
  if (Math.max(ax, ay) <= (slop == null ? EC_TOUCH.slop : slop)) return "";
  return ax > ay ? "h" : "v";
}
// The view during a pinch: v0 the view ({ from, to } in bar indexes) when the second finger came down, a0 and b0 the
// two fingers then, a1 and b1 now ({ x, y } in px from the plot's left edge), plotW the plot's width, minW and maxW
// the narrowest and widest views allowed (in bars). The bar under the midpoint of the fingers at the start stays under
// their midpoint now (so moving both fingers also scrolls), and the view narrows as the fingers spread, in proportion.
// Returns [from, to].
function ecPinchView(v0, a0, b0, a1, b1, plotW, minW, maxW) {
  function dist(p, q) { var dx = p.x - q.x, dy = p.y - q.y; return Math.max(20, Math.sqrt(dx * dx + dy * dy)); }
  var w0 = v0.to - v0.from, d0 = dist(a0, b0), d1 = dist(a1, b1), m0 = (a0.x + b0.x) / 2, m1 = (a1.x + b1.x) / 2;
  var w = ecClamp(w0 * d0 / d1, minW, Math.max(minW, maxW)), at = v0.from + m0 * w0 / plotW, from = at - m1 * w / plotW;
  return [from, from + w];
}
// Whether a tap at cur ({ t, x, y }) is the second of a double tap after prev (null when there was none).
function ecIsDoubleTap(prev, cur) {
  if (!prev || !cur) return false;
  var dx = cur.x - prev.x, dy = cur.y - prev.y;
  return cur.t - prev.t >= 0 && cur.t - prev.t <= EC_TOUCH.dblMs && dx * dx + dy * dy <= EC_TOUCH.dblMove * EC_TOUCH.dblMove;
}
// A copy of the timings, for tests and pages.
function ecTouchConf() { return ecCopy({}, EC_TOUCH); }

function ecCreate(el, options) {
  var doc = el.ownerDocument || (typeof document !== "undefined" ? document : null);
  var win = (doc && doc.defaultView) || (typeof window !== "undefined" ? window : {});
  var uid = "ec" + (++ecSeq);
  var o = ecCopy(ecCopy({}, EC_DEFAULTS), options || {});
  o.indicators = ecIndList(o.indicators);
  var W = ecWords(o.labels);
  var raf = win.requestAnimationFrame ? function (f) { return win.requestAnimationFrame(f); } : function (f) { return setTimeout(function () { f(ecNow()); }, 16); };
  var unraf = win.cancelAnimationFrame ? function (k) { win.cancelAnimationFrame(k); } : function (k) { clearTimeout(k); };
  function ecNow() { return win.performance && win.performance.now ? win.performance.now() : Date.now(); }

  // ---- state ----
  var D = ecBars(null), Z = ecZone(o.timeZone), P = ecParts(D.t, 0, Z), XP = P, BK = null, HA = null, HAB = null;
  var inds = [], indCache = {}, futureRoom = 0, panes = [], cmp = [], marks = [], markAt = {}, lines = [], allLines = [], ranges = [], drawings = [];
  var view = { from: -0.5, to: 10 }, pressed = o.period || "All", dataVer = 0;
  var cross = { on: false, i: -1, x: 0, y: 0, pane: null, src: "" };
  var L = { tx: 1, timeH: 28, W: 0, H: 0, plotW: 0, axisW: 56, dpr: 1, timeTop: 0, sp: 1, i0: 0, i1: -1 };
  var pal = null, marksX = [], dirty = 0, rafId = 0, dead = false, anim = null, ev = {}, lastCross = -2;
  var volFull = 0; // R6-faults: the volume the bars' full height stood for when they were last drawn
  var paneMaxKey = ""; // R5-studies: the key of the pane shown alone ("" for none)
  var pdpMM = [0, 0], markBoxes = [], merge = {}, lineBuf = {}, bandX = new Float64Array(0), bandA = bandX, bandB = bandX, histX = new Float64Array(0), histV = new Float64Array(0), segT = [], segB, segX, measureCache = {}, measureN = 0, sumTimer = 0, hintTimer = 0, forcedPct = false;
  var obs = [], docListeners = [];
  // R5-access: how the reader wants the chart to look (src/chart-access.js, "Appearance"): {} as it always looked. Keys:
  // text (1 to 2: the size of the words), lw (line widths times this), candles(p, S, g) (draws the candles its way),
  // dim (volume: up bars pale, down bars strong), grid ("h", "v" or "none"), cross ("solid", "dot" or "v"), noLast,
  // noInd, noLines (tags left off the price axis), noCut (R6-faults: no volume bar cut short), zone (a time zone in place of options.timeZone's, for bars shorter than a day).
  var LK = {};

  // ---- page parts ----
  function mk(tag, cls, parent) {
    var e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (parent) parent.appendChild(e);
    return e;
  }
  function attr(e, k, v) { if (v === null || v === undefined) e.removeAttribute(k); else e.setAttribute(k, String(v)); }
  function on(target, type, fn, opt) {
    if (!target || !target.addEventListener) return;
    target.addEventListener(type, fn, opt || false);
    // (target.media: a media query, which the window holds as it holds the document)
    if (target === doc || target === win || target === doc.documentElement || target.media) docListeners.push([target, type, fn, opt || false]);
  }
  while (el.firstChild) el.removeChild(el.firstChild);
  var root = mk("div", "ec", el);
  attr(root, "role", "figure");
  attr(root, "aria-describedby", uid + "-sum");
  var bar = mk("div", "ec-toolbar", root);
  attr(bar, "role", "toolbar");
  var stage = mk("div", "ec-stage", root);
  stage.tabIndex = 0;
  attr(stage, "role", "application");
  attr(stage, "dir", "ltr");
  attr(stage, "aria-describedby", uid + "-keys " + uid + "-sum");
  var cvB = mk("canvas", "ec-cv", stage), cvO = mk("canvas", "ec-cv ec-cv-o", stage);
  attr(cvB, "aria-hidden", "true"); attr(cvO, "aria-hidden", "true");
  var bctx = cvB.getContext ? cvB.getContext("2d") : null, octx = cvO.getContext ? cvO.getContext("2d") : null;
  var lgWrap = mk("div", "ec-legends", stage);
  attr(lgWrap, "aria-hidden", "true");
  var tip = mk("div", "ec-tip", stage);
  tip.hidden = true;
  attr(tip, "aria-hidden", "true");
  var hint = mk("div", "ec-hint", stage);
  attr(hint, "aria-hidden", "true");
  var empty = mk("div", "ec-empty", stage);
  empty.hidden = true;
  var credit = mk("a", "ec-credit", stage); // the mark (src/chart-mark.js)
  var seps = mk("div", "ec-seps", stage);
  var source = mk("p", "ec-source", root);
  source.hidden = true;
  var sumEl = mk("p", "ec-vh", root);
  sumEl.id = uid + "-sum";
  var keysEl = mk("p", "ec-vh", root);
  keysEl.id = uid + "-keys";
  var live = mk("div", "ec-vh", root);
  attr(live, "aria-live", "polite");
  attr(live, "aria-atomic", "true");
  var tblBox = mk("div", "ec-table", root);
  tblBox.id = uid + "-tbl";
  tblBox.tabIndex = 0; attr(tblBox, "role", "region"); // R5-access: it scrolls, so the keyboard must reach it
  tblBox.hidden = true;

  // ======================================================================================================================
  // 8. Data, indicators, markers and the rest
  // ======================================================================================================================

  // The chart type in use: the one asked for, or a line when the data has no opens, highs and lows to draw candles from.
  function type() {
    var t = EC_TYPES.indexOf(o.type) >= 0 ? o.type : null;
    if (!t) t = D.hasOHLC ? "candles" : "line";
    if (EC_CANDLE[t] && !D.hasOHLC && !(D.oc && o.type)) t = "line"; // R5-data: D.oc
    return t;
  }
  // R5-access: the zone in use: the reader's own choice where the bars are shorter than a day (a day's bar is a date, the
  // same in every zone), else the page's.
  var zoneIn = o.timeZone;
  // The page's zone: that of the bars it fetches (o.fetched) while they are shown.
  function exZone() { return fd && fd.f.timeZone ? fd.f.timeZone : o.timeZone; }
  // The bars' calendar parts: P in the zone shown, XP in the page's own (the exchange's), which a day's VWAP, the lines
  // between days and the periods 1D and 5D go by whatever zone a reader likes to see the times in.
  function setParts() {
    P = ecPartsLate(D.t, D.n, Z);
    XP = LK.zone && intraday() && LK.zone !== exZone() ? ecPartsLate(D.t, D.n, ecZone(exZone())) : P;
  }
  // Bars of a day or longer that are written at 00:00 UTC are UTC days (eciUtcDays, src/chart-time.js): their dates are read in UTC
  // whatever zone the page chose. Until 27 December 2026 a zone west of UTC wrote each of them as the day before (the bar of 20 December
  // as "Sat, Dec 19" in New York), and put a month's first day at the end of the month before.
  var zoneQ = null;
  function axUtcDays(z) {
    if (intraday() || !D.n || /^(utc|gmt|z|etc\/utc|etc\/gmt)$/i.test(z || "UTC")) return false;
    if (!zoneQ || zoneQ.tz !== z) zoneQ = ecZone(z);
    return eciUtcDays(D, function (t) { return ecOffset(zoneQ, t); }, true);
  }
  function axZone(force) {
    var z = LK.zone && intraday() ? LK.zone : exZone();
    if (axUtcDays(z)) z = "UTC";
    if (z === zoneIn && !force) return false;
    zoneIn = z;
    Z = ecZone(z);
    return true;
  }
  // R5-data: candles made from closes (a longer interval of a series of closes; never without being asked for): the
  // open, high and low of each are those of its closes, and the legend and the words say so.
  function fromCloses() { return !D.hasOHLC && !!D.oc && !!EC_CANDLE[type()]; }
  function intraday() { if (ivNow) return ivNow.unit === "min"; return o.intraday === true || (o.intraday !== false && D.n > 1 && D.step < 864e5 * 0.9); }
  function volOverlay() {
    if (!D.hasVol || o.volume === false) return false;
    for (var i = 0; i < inds.length; i++) if (inds[i].spec.type === "volume" && !inds[i].off) return false; // R5-studies: a hidden volume pane gives the bars back
    return true;
  }
  // R6-frames: the block summaries of a column of the bars (k: "l", "h", "c", "v"), made when first needed: for a view of
  // more than 4,000 bars, or in a slice between frames after the bars came (lzReady).
  function bk(k, must) { return BK[k] || (must || L.i1 - L.i0 > 4000 ? (BK[k] = ecBlocks(D[k], false, true)) : null); }
  // The series a candle type draws: Heikin Ashi's own, or the bars.
  function ohlc() {
    if (type() === "heikin") {
      if (!HA) { HA = ecHeikin(D.o, D.h, D.l, D.c); HAB = { lo: ecBlocks(HA.l, true), hi: ecBlocks(HA.h, true) }; } // R6-engine: coarse
      return { o: HA.o, h: HA.h, l: HA.l, c: HA.c, BL: HAB.lo, BH: HAB.hi };
    }
    return { o: D.o, h: D.h, l: D.l, c: D.c, BL: bk("l"), BH: bk("h") };
  }

  // Takes new bars. keep: hold the view where it is (a bar added at the end moves it along if the end was in view).
  // R5-data: RAW is the bars as handed in, SRC the same at the interval shown (section 19), D what is drawn.
  function load(bars, keep) {
    RAW = typeof bars.n === "number" && bars.t instanceof Float64Array ? bars : ecBars(bars);
    for (var k = 0; k < 6; k++) { var col = RAW["ohlcvt".charAt(k)]; if (col && col.ecP) col.ecP = null; } // R6-frames: see bk()
    ivNow = ivPick(RAW);
    SRC = ivNow ? eciAggregate(RAW, ivNow, Z, { start: ivSes() }) : RAW;
    redraw(keep);
  }
  // The bars drawn made from SRC, and all that hangs on them.
  function redraw(keep) {
    var prevN = D.n, atEnd = view.to >= prevN - 1.5;
    lvStop(); // R5-data
    D = TY.bars(SRC); // TY
    dataVer++;
    axZone(); // R5-access
    setParts();
    BK = {};
    HA = HAB = null;
    indCache = {};
    indJobs = {};
    // R6-engine: new bars are drawn before their indicators are worked out; of a very long history, before any of them.
    lzBudget = keep && keep !== "older" ? EC_LAZY_MS[1] : D.n >= EC_LAZY_N * 8 ? -1 : EC_LAZY_MS[0];
    computeInds();
    lzBudget = EC_LAZY_MS[1];
    resolveMarks(); resolveRanges(); alignCompare();
    buildPanes();
    if (keep && prevN) {
      var d = atEnd ? D.n - prevN : 0;
      setView(view.from + (pressed === "All" && keep !== "older" ? 0 : d), view.to + d, "keep");
    } else homeView(false);
    if (cross.i >= D.n) cross.on = false;
    empty.hidden = D.n > 0;
    empty.textContent = W.noData;
    updateLabels();
    axAll("data", keep && keep !== "older" ? "add" : "set"); // AX
    afterChange();
  }
  // R6-engine: older bars put before the ones held (handle.prepend): the columns are joined without reading the bars
  // held again, the bars in view stay in view, and the chart is what setData() with all the bars at once would make it.
  // Bars not older than the first one held are left out.
  function older(bars) {
    var B = ecBars(bars || {}), N;
    if (!RAW.n) { if (B.n) load(B, false); return; }
    N = olderJoin(B, RAW); // R8-history
    if (N) olderHold(function () { load(N, "older"); });
  }
  // R8-history: the bars B before the bars S as one set, null when none of them is older.
  function olderJoin(B, S) {
    var m = S.n ? ecAtOrAfter(B.t, B.n, S.t[0]) : B.n, ks = ["t", "o", "h", "l", "c", "v"], k, i;
    if (!m) return null;
    var N = { n: m + S.n, hasOHLC: B.hasOHLC || S.hasOHLC, hasVol: S.hasVol };
    if (m < B.n || B.hasOHLC !== S.hasOHLC) {
      // Some of them are left out, or one side has only closes: read as a whole, by ecBars' own rules.
      var all = { t: [], c: [], v: [] }, any = B.hasOHLC || S.hasOHLC;
      if (any) { all.o = []; all.h = []; all.l = []; }
      for (k = 0; k < 2; k++) {
        var X = k ? S : B, e = k ? S.n : m;
        for (i = 0; i < e; i++) {
          all.t.push(X.t[i]); all.c.push(X.c[i]); all.v.push(X.v[i]);
          if (any) { all.o.push(X.hasOHLC ? X.o[i] : NaN); all.h.push(X.hasOHLC ? X.h[i] : NaN); all.l.push(X.hasOHLC ? X.l[i] : NaN); }
        }
      }
      N = ecBars(all);
    } else {
      for (k = 0; k < 6; k++) { var col = new Float64Array(m + S.n); col.set(B[ks[k]].subarray(0, m)); col.set(S[ks[k]].subarray(0, S.n), m); N[ks[k]] = col; }
      for (i = 0; i < m && !N.hasVol; i++) if (N.v[i] > 0) N.hasVol = true;
      var gaps = [];
      for (i = Math.max(1, N.n - 200); i < N.n; i++) gaps.push(N.t[i] - N.t[i - 1]);
      gaps.sort(function (a, c) { return a - c; });
      N.step = gaps.length ? gaps[gaps.length >> 1] : 864e5;
      N.dp = ecDataDecimals(N.c);
    }
    return N;
  }
  // R8-history: fn puts older bars on the chart; the bars in view stay in view, the crosshair stays on its bar, and a drag, a
  // pinch or a movement under way goes on from there: they hold the view they began with in bar indexes, which have changed.
  function olderHold(fn) {
    // The first bar in view, not a time in the room before it: that room may be the hours a market was shut.
    var end = view.to >= D.n - 1.5, w = view.to - view.from, over = view.to - D.n, f0 = view.from, i0 = Math.max(0, f0), a = timeAt(i0), at = cross.on ? D.t[cross.i] : NaN, g;
    fn();
    if (cross.on && at === at) cross.i = Math.max(0, ecAtOrBefore(D.t, D.n, at));
    if (end) setView(D.n + over - w, D.n + over, "keep"); else { a = indexAtTime(a) - i0 + f0; setView(a, a + w, "keep"); }
    var add = view.from - f0, now = { from: view.from, to: view.to };
    if (pd) { if (pd.k === "plot" && pd.S.length) pd.x0 = pd.S[pd.S.length - 1][1]; pd.v0 = pd.k === "plot" ? now : { from: pd.v0.from + add, to: pd.v0.to + add }; }
    if (tp) { if (tp.mode !== "time") tp.x0 = tp.x; tp.v0 = tp.mode !== "time" ? now : { from: tp.v0.from + add, to: tp.v0.to + add }; }
    if (pinch) { g = pinch; g.a0 = touches[g.ia] || g.a0; g.b0 = touches[g.ib] || g.b0; g.v0 = now; }
    if (anim && anim.k === "to") { anim.f0 += add; anim.t0 += add; anim.f1 += add; anim.t1 += add; }
  }

  // ---- live bars (R5-data) ----
  // update() with a bar changes the end of every column in place (src/chart-time.js) instead of working the chart out
  // again: the blocks, the time parts, the Heikin Ashi candle, the markers, ranges and compare lines of the last bar, and
  // the last value of each indicator where that is exact (eciLive). What cannot be done so, a formula, an indicator that
  // file does not know, a price-only type's bricks, is worked out again as a whole: at once while that takes under half
  // a millisecond, otherwise before the next frame drawn and then at most an eighth of the time, so that a fast feed never
  // blocks the page; until then its last value is the one before. Once the feed rests, and after flush() and before a
  // picture, every figure is the one a chart made anew from the same bars would show.
  var lvLate = null, lvTake = 0, lvNext = 0, lvTimer = 0, lvSum = 0;
  function lvStop() {
    lvLate = null;
    if (lvTimer) { clearTimeout(lvTimer); lvTimer = 0; }
  }
  // The figures on the chart, each once however many indicators share them: fn(R, spec).
  function lvEach(fn) {
    // Not an add-on's own series (R5-ext), which follow the bars by themselves.
    for (var k = 0, done = []; k < inds.length; k++) if (!inds[k].ext && !inds[k].wait && done.indexOf(inds[k].R) < 0) { done.push(inds[k].R); fn(inds[k].R, inds[k].spec); } // R6-engine: not one that waits
  }
  // Puts bar b ({ t, o?, h?, l?, c, v? }) on the chart.
  function lvPut(b) {
    if (!RAW.n) { load(eciPut(RAW, b).D, true); return; }
    // How each indicator is kept up to date is settled while its figures and the bars still agree.
    var brick = D !== SRC;
    // An indicator that has to be worked out as a whole is looked at again when there are twice as many bars.
    if (!brick && !lvLate) lvEach(function (R, spec) {
      if (R.lv || D.n < (R.tryAt || 300)) return;
      R.lv = eciLive(spec, R, D);
      R.tryAt = R.lv === 0 ? D.n + 20 : D.n * 2;
    });
    var r = eciPut(RAW, b), add = r.add;
    // The first bars, and a gap that tells the bars' own interval better than those before it, can change the interval shown.
    if (r.turn || RAW.n < 3 || (add && RAW.n < 200 && o.interval && (ivPick(r.D) || {}).code !== (ivNow || {}).code)) { load(r.D, true); return; }
    RAW = r.D;
    if (ivNow) {
      r = eciAggPut(SRC, RAW, add);
      if (!r || r.turn) { load(RAW, true); return; }
      add = r.add;
    }
    SRC = r.D;
    dataVer++;
    if (brick) lvLater("bricks");
    else lvBar(add);
    axAll("data", add ? "add" : "tick"); // AX
    want(EC_FLAGS.base | EC_FLAGS.legend | EC_FLAGS.range);
    if (!lvSum) lvSum = later(lvWords, L.i1 - L.i0 > 50000 ? 5000 : 1000);
  }
  // The words for screen readers and the data table follow the last price, a second behind.
  function lvWords() {
    lvSum = 0;
    if (dead) return;
    sumEl.textContent = summaryText();
    if (tblOn) renderTable();
  }
  // SRC, whose last bar changed or (add) is new, is what is drawn: everything of that bar.
  function lvBar(add) {
    var prevN = D.n, atEnd = view.to >= prevN - 1.5, i, k, C;
    D = SRC;
    i = D.n - 1;
    if (add) {
      ecPartsAdd(P, D.t, i);
      if (XP !== P) ecPartsAdd(XP, D.t, i);
      // Markers later than the bar that was the last may belong to the new one.
      for (k = marks.length - 1; k >= 0 && marks[k].t >= D.t[i - 1]; k--);
      if (k < marks.length - 1) resolveMarks();
      resolveRanges();
      for (k = 0; k < cmp.length; k++) { C = cmp[k]; cmpFollow(C, i); eciWrite(C, "a", "B", i, C.j >= 0 ? C.src.c[C.j] : NaN); }
    } else if (D.te) for (k = 0; k < cmp.length; k++) { C = cmp[k]; cmpFollow(C, i); eciWrite(C, "a", "B", i, C.j >= 0 ? C.src.c[C.j] : NaN); }
    for (k in BK) eciBlockOf(BK[k], D[k], i);
    if (HA) {
      for (k = i - 1; k >= 0 && HA.c[k] !== HA.c[k]; k--);
      var hc = (D.o[i] + D.h[i] + D.l[i] + D.c[i]) / 4, ho = k >= 0 ? (HA.o[k] + HA.c[k]) / 2 : (D.o[i] + D.c[i]) / 2;
      HA.o = eciSet(HA.o, i, ho); HA.c = eciSet(HA.c, i, hc);
      HA.h = eciSet(HA.h, i, Math.max(D.h[i], ho, hc)); HA.l = eciSet(HA.l, i, Math.min(D.l[i], ho, hc));
      eciBlock(HAB.lo, HA.l, i); eciBlock(HAB.hi, HA.h, i);
    }
    // The cache keeps only the figures on the chart: the others have not followed.
    var slow = false;
    indCache = {};
    lvEach(function (R, spec) {
      if (R.lv && !(lvLate && R.late)) { eciLivePut(R.lv, spec, R, D, add); indCache[spec.key] = R; }
      else { if (add) eciWait(R); R.late = true; slow = true; }
    });
    for (k = 0; k < inds.length; k++) inds[k].dpOf = null;
    if (slow) lvLater("inds");
    // With the period "All" pressed only the right edge moves: slid along, the oldest bars left the picture while "All" stayed pressed.
    if (add) setView(view.from + (atEnd && pressed !== "All" ? 1 : 0), view.to + (atEnd ? 1 : 0), "keep");
  }
  function lvLater(what) {
    lvLate = what;
    if (lvTake < 0.5) lvSettle();
  }
  // Works out what is late. frame() asks with ask set: it is then left for later while its time has not come.
  function lvSettle(ask) {
    if (!lvLate) return;
    var t0 = ecNow(), k, what = lvLate;
    if (ask && t0 < lvNext) {
      if (!lvTimer) lvTimer = setTimeout(function () { lvTimer = 0; if (!dead) want(EC_FLAGS.base | EC_FLAGS.legend); }, lvNext - t0);
      return;
    }
    lvStop();
    // R6-engine: the bricks are made on from where the last bar began (TY.bars, live), and nothing is drawn again when
    // the price made no new one.
    if (what === "bricks") { if (TY.bars(SRC, true) !== D) redraw(true); }
    else {
      var got = {}, legend = false;
      for (k = 0; k < inds.length; k++) if (inds[k].R.late) {
        var key = inds[k].spec.key, was = inds[k].R, R = got[key] || (got[key] = indCache[key] = ecIndCompute(inds[k].spec, D, indEnv));
        R.tryAt = was.tryAt;
        if (R.lines.length !== was.lines.length || !R.err !== !was.err || !R.hist !== !was.hist) legend = true;
        inds[k].R = R;
        inds[k].dpOf = null;
      }
      if (legend) buildLegends();
    }
    lvTake = ecNow() - t0;
    lvNext = ecNow() + Math.min(2000, lvTake * 8);
  }
  // Indicators: worked out once per data and settings (cached by their settings), never per frame.
  // R5-studies: an entry marked hidden stays on the list and in the legend but is not worked out or drawn (item.off).
  // Panes of their own stop at paneCap(), which goes by the chart's height; those past it are left out and counted
  // (indLeft), so the menu can say so. Figures no longer on the chart leave the cache once it holds more than 48.
  // R6-engine: with a long history (EC_LAZY_N bars or more) the indicators are worked out for as long as the budget
  // lasts (lzBudget, ms: a few for bars that are new to the chart, so that the prices are drawn first; more when the
  // chart already showed them) and the rest wait (item.wait, lzWait of them): they keep their place in the legend and
  // their pane, empty, and are worked out between frames, a slice at a time (lzStep), in the list's order. Every one
  // after the first that waits waits too, so that each takes its colours as it would have. flush() and a picture
  // (toPNG) work out all that waits first. options.lazy: false works everything out at once, as before round 6; a
  // number is the budget in ms in place of EC_LAZY_MS's (the tests give -1: none before the first picture, then one a
  // slice). lzMin: how many are worked out whatever the time (one in a slice, so that each slice gets somewhere).
  // Once all are drawn, each is made ready for live prices (eciLive, which goes through every bar once) in further
  // slices (lzReady), so that the first live price finds that done; one that comes sooner does the rest itself.
  var indLeft = 0, indEnv = null, indEnvP = null, lzWait = 0, lzTimer = 0, lzBudget = EC_LAZY_MS[1], lzPrep = false, lzMin = 0, indJobs = {}, lzDrawAt = 0, lzDrawMs = 0, lzDrawn = false;
  function computeInds() {
    var list = o.indicators || [], seen = {}, out = [], ci = 0, own = 0, i, cap = paneCap(), used = {}, nc = 0;
    var lazy = lzBudget !== 0 && D.n >= EC_LAZY_N && o.lazy !== false, lzT = lazy ? ecNow() : 0, wait = 0, roomWas = futureRoom, did = 0, lzMs = typeof o.lazy === "number" ? o.lazy : lzBudget, jobs = {}; // R6-engine
    futureRoom = 0; indLeft = 0;
    if (indEnvP !== XP) { indEnvP = XP; indEnv = {}; Object.defineProperty(indEnv, "P", { get: function () { return ecPartsAll(XP); } }); indEnv.cmp = function () { return cmp; }; } // R6-frames: P on demand
    D.clock = fxClock;
    for (i = 0; i < list.length; i++) {
      var s = ecIndSpec(list[i]);
      if (!s || seen[s.id]) continue;
      seen[s.id] = 1;
      // Those that need trading volume are left out without it, and those that need opens, highs and lows without them.
      if (EC_IND[s.type].vol && !D.hasVol) continue;
      if (EC_IND[s.type].ohlc && !D.hasOHLC) continue;
      if (s.hidden) { out.push({ spec: s, R: { lines: [], hist: null }, own: false, off: true, colors: [s.color || ci++] }); continue; }
      if (ecIndOwn(s) && ++own > cap) { indLeft++; continue; } // r4-formula: ecIndOwn
      // R6-engine: out of time: this one and those after it wait.
      if (lazy && (wait || (!indCache[s.key] && did >= lzMin && ecNow() - lzT > lzMs))) {
        wait++;
        out.push({ spec: s, R: { lines: [], hist: null }, own: ecIndOwn(s), wait: true, colors: [s.color || ci] });
        continue;
      }
      if (!indCache[s.key]) did++;
      // R6-engine: one whose time is all in long windows (a 200-bar average of a million bars) is worked out a piece at
      // a time (the fast file's job), over as many slices as it takes; a live price in between makes it start again,
      // the second time in one go, so that it always ends.
      if (!indCache[s.key] && D.n && EC_FASTP && EC_FASTP.job) {
        var job = indJobs[s.key];
        if (job && job !== 1 && job.ver !== dataVer) job = indJobs[s.key] = 1;
        if (!job && lazy) { job = EC_FASTP.job(s, D); if (job) job.ver = dataVer; }
        if (job && job !== 1) {
          var jr = job.run(lazy ? lzMs - (ecNow() - lzT) : Infinity);
          jobs[s.key] = 1;
          if (!jr) {
            indJobs[s.key] = job;
            wait++;
            out.push({ spec: s, R: { lines: [], hist: null }, own: ecIndOwn(s), wait: true, colors: [s.color || ci] });
            continue;
          }
          indCache[s.key] = jr;
        }
      }
      var R = indCache[s.key] || (indCache[s.key] = D.n ? ecIndCompute(s, D, indEnv) : { lines: [], hist: null });
      used[s.key] = 1;
      var item = { spec: s, R: R, own: ecIndOwn(s), colors: [] }; // r4-formula: ecIndOwn
      // Bollinger's and Donchian's lines share one colour; MACD's line and signal take two (R.ncol).
      for (var j = 0; j < (R.ncol || 1); j++) item.colors.push(j === 0 && s.color ? s.color : ci++);
      if (R.future > futureRoom) futureRoom = R.future;
      out.push(item);
    }
    for (i in indCache) nc++;
    if (nc > 48) for (i in indCache) if (!used[i]) delete indCache[i];
    // R6-engine: while some wait, the room kept past the last bar (Ichimoku's cloud) stays what it was.
    lzWait = wait;
    for (i in indJobs) if (indJobs[i] === 1 ? used[i] : !jobs[i]) delete indJobs[i];
    lzPrep = D.n >= EC_LAZY_N && o.lazy !== false;
    if (wait && roomWas > futureRoom) futureRoom = roomWas;
    inds = out;
    axAll("inds", inds); // R5-ext: an add-on's own series join the indicators (legend, readout, scale, panes)
  }
  // R6-engine: works out the indicators that wait: one slice of them (all: every one), and draws.
  function lzStep(all) {
    if (lzTimer) { unlater(lzTimer); lzTimer = 0; }
    if (dead) return;
    // What the last frame took, the browser's own painting after it included: from its start to this slice, the first after it.
    if (lzDrawn) { lzDrawn = false; lzDrawMs = ecNow() - lzDrawAt; lzDrawAt = ecNow(); }
    if (!lzWait) { if (!all) lzReady(); return; }
    var room = roomRight();
    lzBudget = all ? 0 : EC_LAZY_MS[2];
    lzMin = 1;
    computeInds();
    lzBudget = EC_LAZY_MS[1];
    lzMin = 0;
    buildPanes();
    // Ichimoku's cloud runs past the last bar: a period view takes in the room it needs (as setIndicator does).
    if (roomRight() !== room && pressed) homeView(false); else setView(view.from, view.to, "keep");
    // While more wait, the chart is drawn again only now and then (at least 100 ms, and twice a frame's own time, after
    // the last frame): where a frame is slow, drawing after every slice would take longer than the working out.
    if (!lzWait || all || ecNow() - lzDrawAt >= Math.max(100, lzDrawMs * 2)) afterChange();
    if (!lzWait) {
      emit("settled");
      if (!all && lzPrep && !lzTimer) lzTimer = later(function () { lzTimer = 0; lzStep(false); }, 0); // R6-frames: on to lzReady, whether or not a frame comes first
    }
    // The next slice follows at once, whether or not the browser has painted in between: a browser that paints slowly
    // must not hold the figures back (it paints when it can, and each frame shows what is worked out by then).
    else if (!all && !lzTimer) lzTimer = later(function () { lzTimer = 0; lzStep(false); }, 0);
  }
  // R6-engine: a slice of making the indicators ready for live prices, as lvPut does at the first of them.
  function lzReady(all) {
    var t0 = ecNow(), left = false;
    if (lzTimer) { unlater(lzTimer); lzTimer = 0; }
    // R6-frames: the summaries the zoomed-out drawing reads, one column a slice.
    for (var ks = "lhcv", k = 0; lzPrep && !left && k < 4; k++) if (!BK[ks.charAt(k)]) { bk(ks.charAt(k), true); left = true; }
    if (left && !all) { lzTimer = later(function () { lzTimer = 0; lzStep(false); }, 0); return; }
    left = false;
    if (!lzPrep || lvLate || D !== SRC || rp) { lzPrep = false; return; }
    lvEach(function (R, spec) {
      if (R.lv || D.n < (R.tryAt || 300)) return;
      if (!all && ecNow() - t0 > EC_LAZY_MS[2]) { left = true; return; }
      R.lv = eciLive(spec, R, D);
      R.tryAt = R.lv === 0 ? D.n + 20 : D.n * 2;
    });
    lzPrep = left;
    if (left) lzTimer = later(function () { lzTimer = 0; lzStep(false); }, 0);
  }
  // The most panes under the price pane: four as ever, and more where the chart is tall enough to give each 72 px and
  // keep 180 px for the prices (five at 600 px, nine on a full screen of 900).
  function paneCap() { return Math.max(EC_MAX_PANES, Math.floor(((L.timeTop || 0) - 180) / 72)); }
  // An indicator line's colour string: the rise or fall colour for a line with that role, else the indicator's colour
  // number ci of the line (a number is a place in the palette's indicator colours).
  function indColor(item, j) {
    var ln = item.R.lines[j], sc = item.spec.colors;
    // R5-studies: the reader's own colour for this line (a line drawn in pieces takes the look of the line it is a
    // piece of: ln.as)
    if (sc && ln && sc[ln.as != null ? ln.as : j]) return sc[ln.as != null ? ln.as : j];
    if (ln && ln.color) return ln.color; // r4-formula: a formula line's own colour
    if (ln && ln.role) return ln.role === "fall" ? (pal ? pal.fall : EC_LIGHT.fall) : (pal ? pal.rise : EC_LIGHT.rise);
    var c = item.colors[Math.min(ln && ln.ci != null ? ln.ci : j, item.colors.length - 1)];
    if (typeof c === "string") return c;
    var set = pal ? pal.ind : EC_IND_LIGHT;
    return set[(c || 0) % set.length];
  }
  // R5-studies: a line's width in CSS px (the reader's, else the line's own, else dflt) and its dash pattern in device
  // px (null for a solid line); indStroke draws it with both.
  function indWidth(item, j, dflt) { var w = item.spec.widths, ln = item.R.lines[j]; return (w && w[ln.as != null ? ln.as : j]) || ln.w || dflt; }
  function indStroke(item, j, pts, dflt) {
    var c = bctx, d = L.dpr, w = indWidth(item, j, dflt), ds = item.spec.dashes, ln = item.R.lines[j], k = ds && ds[ln.as != null ? ln.as : j], col = indColor(item, j);
    if (ln.alpha != null && ln.alpha < 1) { var rgb = ecRgb(col); if (rgb) col = ecRgba(rgb, ln.alpha); }
    if (k && c.setLineDash) c.setLineDash(k === "dot" ? [0.01, 2.5 * w * d] : [5 * w * d, 3.5 * w * d]);
    strokeSegs(pts, col, w * d);
    if (k && c.setLineDash) c.setLineDash([]);
  }
  // Empty bars kept on the right of the view: the caller's, or more where an indicator draws past the last bar.
  function roomRight() { return Math.max(ecOk(ecNum(o.rightOffset)) ? Math.max(0, +o.rightOffset) : 4, futureRoom ? futureRoom + 1 : 0); }
  // Markers: each placed on the bar whose time it falls in (the last bar at or before it), grouped by bar.
  function resolveMarks() {
    markAt = {};
    for (var k = 0; k < marks.length; k++) {
      var m = marks[k], i = ecAtOrBefore(D.t, D.n, m.t);
      if (i < 0 || (i === D.n - 1 && m.t > D.t[i] + D.step * 1.5) || (rp && m.t >= rpNextT())) { m.i = -1; continue; } // R8-faults: rp
      m.i = i;
      (markAt[i] = markAt[i] || []).push(m);
    }
  }
  function resolveRanges() {
    for (var k = 0; k < ranges.length; k++) {
      var r = ranges[k];
      r.i0 = ecAtOrAfter(D.t, D.n, r.from);
      r.i1 = ecAtOrBefore(D.t, D.n, r.to);
    }
  }
  // Compare series, each put on the chart's own bars: its last value at or before each bar's time.
  function alignCompare() {
    for (var k = 0; k < cmp.length; k++) {
      var C = cmp[k], src = ecBars({ t: C.raw.t, c: C.raw.c }), a = new Float64Array(D.n);
      C.src = src; C.j = -1; // R5-data: kept for the bars to come
      for (var i = 0; i < D.n; i++) { cmpFollow(C, i); a[i] = C.j >= 0 ? src.c[C.j] : NaN; }
      C.a = a;
      C.B = ecBlocks(a);
    }
    // The indicators that read them (EC_IND's cmp) again.
    for (k = 0; k < inds.length; k++) { var s = inds[k].spec; if (!inds[k].off && (EC_IND[s.type] || 0).cmp) inds[k].R = indCache[s.key] = ecIndCompute(s, D, indEnv); }
  }
  // R5-data: moves C.j to the compare series' last value at or before bar i; for a bar of a longer interval, at or before
  // the last of the bars it covers (te), so that a week's change is set against the same week's.
  function cmpFollow(C, i) { var t = D.te ? D.te[i] : D.t[i]; while (C.j + 1 < C.src.n && C.src.t[C.j + 1] <= t) C.j++; }
  // Panes: the price pane, then one for each indicator with a pane of its own. A pane that was there before keeps its
  // height and its scale.
  function buildPanes() {
    var old = {}, i;
    for (i = 0; i < panes.length; i++) old[panes[i].key] = panes[i];
    var out = [mkPane("price", null, 3, old)];
    for (i = 0; i < inds.length; i++) if (inds[i].own) out.push(mkPane(inds[i].spec.id, inds[i], 1, old));
    panes = out;
    // R5-studies: a pane shown alone that is no longer there gives the others their room back.
    if (paneMaxKey) { var still = false; for (i = 0; i < panes.length; i++) if (panes[i].key === paneMaxKey) still = true; if (!still) paneMaxKey = ""; }
    for (i = 0; i < panes.length; i++) panes[i].off = false;
    buildSeps();
    buildLegends();
  }
  function mkPane(key, ind, weight, old) {
    var p = old[key] || { key: key, weight: weight, auto: true, min: 0, max: 1, top: 0, h: 0, ticks: [] };
    p.ind = ind;
    p.price = key === "price";
    p.mode = p.price ? scaleMode() : "normal";
    return p;
  }
  function scaleMode() { return o.scale === "log" || o.scale === "percent" ? o.scale : "normal"; }

  // ---- the view ----
  // Sets the view (in bar indexes), kept inside the data. how: "period" (a period button), "keep", "anim" (a step of a
  // movement already under way); anything else is a person zooming or scrolling, which clears the period button.
  function setView(from, to, how) {
    var v = ecClampView(from, to, D.n, { rightOffset: roomRight(), minBars: o.minBars, leftRoom: 3 });
    if (how !== "period" && how !== "keep" && how !== "anim" && how !== "home") { if (pressed) { pressed = ""; refreshToolbar(); } if (fd && how !== "sync") fd.moved = true; }
    if (how !== "sync") rangeBy = "";
    if (v[0] === view.from && v[1] === view.to) return false;
    view.from = v[0]; view.to = v[1];
    want(EC_FLAGS.base | EC_FLAGS.range);
    return true;
  }
  // The view a period button stands for, as [from, to].
  function periodView(key) {
    var n = D.n, last = D.t[n - 1], ro = roomRight(), i, f;
    if (!n || key === "All") return [-0.5, n - 0.5 + ro];
    for (var k = 0; k < EC_PERIODS.length; k++) if (EC_PERIODS[k][0] === key) break;
    var pr = EC_PERIODS[k];
    if (!pr) return [-0.5, n - 0.5 + ro];
    if (pr[1] === 0) {
      // With an exchange's hours (o.session) a day is a trading day: 1D is the last one, 5D the last five.
      if (intraday() && ivSes() >= 0) {
        var days = pr[2] / 864e5, dn = NaN;
        for (i = n - 1; i >= 0; i--) { var dd = ivDay(i); if (dd !== dn) { if (days-- <= 0) break; dn = dd; } }
        return [i + 0.5, n - 0.5 + ro];
      }
      f = last - pr[2] + 1;
    }
    else if (pr[1] === -1) { var lt = last + ecOffset(Z, last), y = new Date(lt).getUTCFullYear(); f = Date.UTC(y, 0, 1) - ecOffset(Z, Date.UTC(y, 0, 1)); }
    else {
      var dt = new Date(last + ecOffset(Z, last)), m = dt.getUTCMonth() - pr[1];
      f = Date.UTC(dt.getUTCFullYear(), m, dt.getUTCDate(), dt.getUTCHours(), dt.getUTCMinutes()) - ecOffset(Z, last) + 1;
    }
    i = ecAtOrAfter(D.t, n, f);
    return [Math.min(i, n - 1) - 0.5, n - 0.5 + ro];
  }
  // The periods that fit the data: shorter than its span (1D and 5D for intraday data only); All always.
  function periodsFit() { return fdPeriods(periodsOwn()); }
  function periodsOwn() {
    var out = [], span = D.n > 1 ? D.t[D.n - 1] - D.t[0] : 0;
    for (var k = 0; k < EC_PERIODS.length; k++) {
      var pr = EC_PERIODS[k], key = pr[0];
      if (key === "All") { out.push(key); continue; }
      if (pr[1] === 0) { if (intraday() && span > pr[2] * 1.05) out.push(key); continue; }
      if (pr[1] === -1) { var pv = periodView(key); if (pv[0] > 0.5) out.push(key); continue; }
      if (span > pr[1] * 30.44 * 864e5 * 1.02) out.push(key);
    }
    return out;
  }
  // The view the chart opens with and returns to: the period option's (All unless set).
  function homeView(animate) {
    var own = periodsOwn();
    if (fd) {
      if (!pressed || !fd.f.periods || !fd.f.periods[pressed] || own.indexOf(pressed) < 0) { fdView(null, animate); return; }
      own = [pressed];
    }
    var key = pressed && own.indexOf(pressed) >= 0 ? pressed : (o.period && own.indexOf(o.period) >= 0 ? o.period : "All");
    // The chart is made empty and only All fits no data, so the period asked for is kept until bars come; otherwise
    // the first setData would open on the whole history whatever the period option said.
    if (D.n) pressed = key;
    var v = periodView(key);
    if (animate) animateTo(v[0], v[1]); else setView(v[0], v[1], "home");
    refreshToolbar();
  }
  function visible() {
    // R6-faults: a bar that only touches the plot's edge is not in view (a period button's view starts exactly there): the
    // summary in words, the scale and the % scale's base then start on the period's own first bar, as the page's caption.
    L.i0 = Math.max(0, Math.floor(view.from - 0.5 + 1e-6) + 1);
    L.i1 = Math.min(D.n - 1, Math.ceil(view.to + 0.5 - 1e-6) - 1);
    // The last index in view for a line that runs past the last bar (Ichimoku's leading spans).
    L.i1x = Math.floor(view.to + 0.5);
    // Prices in view share one number of decimals, that of the lowest close in view (smaller prices need more), so
    // the legend's figures do not change width as the crosshair crosses 999.9 to 1,000.1.
    var lo = D.n && L.i1 >= L.i0 ? ecRangeMinMax(D.c, bk("c"), L.i0, L.i1, pdpMM)[0] : NaN;
    L.pdp = lo > 0 ? ecPriceDecimals(lo, D.dp) : -1;
  }
  function xOf(i) { return (i - view.from) * L.sp; }
  function idxAt(x) { return ecClamp(Math.round(view.from + x / L.sp), 0, Math.max(0, D.n - 1)); }
  // The time at a (fractional) bar index, past the ends at the usual step: for drawings and the crosshair past the end.
  function timeAt(i) {
    var n = D.n;
    if (!n) return NaN;
    if (i <= 0) return D.t[0] + i * D.step;
    if (i >= n - 1) return D.t[n - 1] + (i - n + 1) * D.step;
    var a = Math.floor(i), f = i - a;
    return D.t[a] + f * (D.t[a + 1] - D.t[a]);
  }
  function indexAtTime(t) {
    var n = D.n;
    if (!n) return 0;
    if (t <= D.t[0]) return (t - D.t[0]) / D.step;
    if (t >= D.t[n - 1]) return n - 1 + (t - D.t[n - 1]) / D.step;
    var a = ecAtOrBefore(D.t, n, t);
    return a + (t - D.t[a]) / Math.max(1, D.t[a + 1] - D.t[a]);
  }

  // ---- movements: kinetic scrolling and smooth moves to a view ----
  function reduced() { try { return !!(win.matchMedia && win.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; } }
  function animateTo(f, t) {
    var v = ecClampView(f, t, D.n, { rightOffset: roomRight(), minBars: o.minBars, leftRoom: 3 });
    if (reduced() || !D.n) { setView(v[0], v[1], "period"); return; }
    anim = { k: "to", f0: view.from, t0: view.to, f1: v[0], t1: v[1], s: ecNow(), dur: 280 };
    want(EC_FLAGS.base);
  }
  function fling(v) {
    if (reduced() || Math.abs(v) < 0.25) return;
    anim = { k: "kin", v: ecClamp(v, -8, 8), last: ecNow() };
    want(EC_FLAGS.base);
  }
  function stopAnim() { anim = null; }
  function stepAnim() {
    var a = anim, t = ecNow();
    if (a.k === "to") {
      var q = Math.min(1, (t - a.s) / a.dur), e = 1 - Math.pow(1 - q, 3);
      setView(a.f0 + (a.f1 - a.f0) * e, a.t0 + (a.t1 - a.t0) * e, "anim");
      if (q >= 1) anim = null; else want(EC_FLAGS.base);
      return;
    }
    var dt = Math.min(64, t - a.last);
    a.last = t;
    var moved = setView(view.from - a.v * dt / L.sp, view.to - a.v * dt / L.sp, "anim");
    a.v *= Math.exp(-dt / 325);
    if (!moved || Math.abs(a.v) < 0.02) anim = null; else want(EC_FLAGS.base);
  }

  // ---- painting is always done in one animation frame ----
  // R6-frames: soon(fn) runs fn at the start of the next frame and paints what it changed in that same frame: a live
  // price that waited for a frame (the developers' library keeps the last of many) is on the screen one frame sooner.
  var early = [];
  function soon(fn) {
    if (early.indexOf(fn) < 0) early.push(fn);
    want(0);
  }
  function want(f) {
    dirty |= f;
    if (!rafId && !dead) rafId = raf(frame);
  }
  function frame() {
    if (early.length) {
      var es = early, ei;
      early = [];
      rafId = -1; // what these ask for is painted below, not in a frame of its own
      try { for (ei = 0; ei < es.length; ei++) es[ei](); } finally { rafId = 0; if (early.length || ei < es.length) want(0); }
    }
    rafId = 0;
    if (dead) return;
    awayNow(root.isConnected === false);
    var lzT0 = lzWait ? ecNow() : 0; // R6-engine
    if (anim) stepAnim();
    if (lvLate) lvSettle(true); // R5-data
    var f = dirty;
    dirty = 0;
    if (f & EC_FLAGS.layout) measure();
    if (f & (EC_FLAGS.layout | EC_FLAGS.base)) { scales(); drawBase(); f |= EC_FLAGS.over | EC_FLAGS.legend; }
    if (f & EC_FLAGS.over) drawOverlay();
    if (f & EC_FLAGS.legend) updateLegend();
    // R6-faults: the legend's first words may take a second row in a small chart: measured again, so that no line runs under it.
    if (f & EC_FLAGS.layout && L.narrow && LG.length && !cross.on) { var lh = LG[0].h; legendHeights(); if (LG[0].h > lh + 2) want(EC_FLAGS.base); }
    if (f & EC_FLAGS.range) rangeChanged();
    if (lzWait) { lzDrawAt = lzT0; lzDrawn = true; }
    if ((lzWait || lzPrep) && !lzTimer) lzTimer = later(function () { lzTimer = 0; lzStep(false); }, 0); // R6-engine: the next slice, after this frame is on the screen
  }
  function flush() {
    if (lzWait) lzStep(true); // R6-engine
    if (lvLate) lvSettle(); // R5-data
    if (rafId) { unraf(rafId); rafId = 0; }
    if (dirty || anim || early.length) frame(); // R6-frames: early
    // R6-engine: a frame's own layout can bring indicators in (a taller chart has room for more panes): those too.
    if (lzWait) { lzStep(true); if (rafId) { unraf(rafId); rafId = 0; } if (dirty) frame(); }
  }
  function afterChange() {
    want(EC_FLAGS.layout | EC_FLAGS.base | EC_FLAGS.legend | EC_FLAGS.range);
  }
  function emit(name, a, b) {
    if (glQ) { glQ.push([name, a, b]); return; } // what is told while the drawings are at work in 3D: afterwards, on the chart as it is
    if (name === "options" || name === "drawings") layTouched(name, a);
    if (name === "options" || name === "drawings") TY.emitted(name, a); // TY
    axAll("event", name, a, b); // AX
    var list = ev[name];
    if (!list) return;
    list = list.slice();
    for (var i = 0; i < list.length; i++) list[i](a, b);
  }

  // ======================================================================================================================
  // 9. Layout and scales
  // ======================================================================================================================

  var fullOn = false;
  // A phone or a small widget: the chart is narrow, or a touch screen is held sideways and is short. The toolbar then
  // becomes one row (the periods and a "more" button, part 13), and on a touch screen the canvas's words grow a little.
  var EC_NARROW = 520;
  function media(q) { try { return !!(win.matchMedia && win.matchMedia(q).matches); } catch (e) { return false; } }
  // Sizes the canvases to the stage (in device pixels, so lines are crisp on any screen) and stacks the panes.
  function measure() {
    L.dpr = ecClamp(+o.pixelRatio || +win.devicePixelRatio || 1, 1, 4); // R5-share: o.pixelRatio, for a picture's own size
    var w = Math.max(120, stage.clientWidth || el.clientWidth || 600), h, vh = +win.innerHeight || 0;
    var fill = o.height === "fill" || fullOn, coarse = media("(pointer: coarse)");
    var narrow = w < EC_NARROW || (coarse && vh > 0 && vh < 500), fs = narrow && coarse ? 12 / 11 : 1;
    if (narrow !== !!L.narrow) { L.narrow = narrow; root.classList[narrow ? "add" : "remove"]("ec-narrow"); applyNarrow(); if (LG.length) buildLegends(); }
    L.sheet = narrow && (coarse || !(+win.innerWidth >= 760)); // R6-faults: a small chart on a wide screen, as in the workspace, opens its menus at the button
    L.tx = LK.text || 1; L.timeH = Math.round(EC_TIME_H * L.tx); fs *= L.tx; // R5-access
    root.classList[!narrow && w < 1100 ? "add" : "remove"]("ec-snug"); // R5-data: the full toolbar's buttons sit closer
    if (fs !== L.fs) { L.fs = fs; measureCache = {}; }
    L.W = w; fitToolbar();
    root.classList[o.height === "fill" ? "add" : "remove"]("ec-fill");
    if (fill) { stage.style.height = ""; h = stage.clientHeight || (ecOk(+o.height) ? +o.height : 380); }
    else {
      h = ecOk(+o.height) && +o.height >= 120 ? Math.round(+o.height) : w < 560 ? 300 : 380;
      // A phone held sideways: the chart and its toolbar fit on the screen.
      if (coarse && vh > 0 && !o.pixelRatio) h = Math.min(h, Math.max(200, Math.round(vh * 0.8) - 44));
      // o.within (the library, 1.6.2): the element's own height is fixed, so the toolbar, the panels and the stage together
      // stay inside it, and the chart does not run over what stands below.
      if (o.within) h = Math.min(h, Math.max(120, ecInside(el, win) - ((root.offsetHeight || 0) - (stage.offsetHeight || 0))));
      stage.style.height = h + "px";
    }
    h = Math.max(120, h);
    L.W = w; L.H = h;
    // No browser makes a canvas of more than 32,767 pixels a side, or of some 260 million in all (Firefox says so with an
    // error, the others draw nothing): a chart larger than that is drawn with fewer pixels, over all of its element.
    L.dpr = Math.min(L.dpr, 32767 / Math.max(w, h), Math.sqrt(2.6e8 / (w * h)));
    var dw = Math.round(w * L.dpr), dh = Math.round(h * L.dpr);
    ovFit(cvB, dw, dh); // R6-frames: the overlay's canvas is sized when something is drawn on it (drawOverlay)
    L.timeTop = h - L.timeH; // R5-access
    // R5-studies: a taller or shorter chart has room for more or fewer panes: the indicators are fitted again when
    // some were left out, or when there are now too many.
    var cap = paneCap();
    if (cap !== L.cap) {
      L.cap = cap;
      if (indLeft > 0 || panes.length - 1 > cap) { computeInds(); buildPanes(); axAll("event", "panes", cap); }
    }
    stackPanes();
  }
  // Each pane's top and height from the weights; none under EC_MIN_PANE while there is room.
  // R5-studies: with one pane shown alone (paneMaxKey) it takes all the room; the others are marked off, placed far
  // above the canvas with a height of one pixel so that nothing of theirs is drawn or hit, and not painted.
  function stackPanes() {
    var avail = L.timeTop, tot = 0, i, y = 0;
    seps.hidden = !!paneMaxKey;
    if (paneMaxKey) {
      for (i = 0; i < panes.length; i++) {
        var pm = panes[i];
        pm.off = pm.key !== paneMaxKey;
        if (pm.off) { pm.top = -100000; pm.h = 1; } else { pm.top = 0; pm.h = Math.max(10, avail); }
      }
      placeSeps();
      placeLegends();
      return;
    }
    for (i = 0; i < panes.length; i++) tot += panes[i].weight;
    for (i = 0; i < panes.length; i++) {
      var p = panes[i], hh = i === panes.length - 1 ? avail - y : Math.round(avail * p.weight / tot);
      p.top = y; p.h = Math.max(10, hh); y += hh;
    }
    placeSeps();
    placeLegends();
  }
  function Y(p, u) { return p.top + (p.max - u) / (p.max - p.min) * p.h; }
  function U(p, y) { return p.max - (y - p.top) / p.h * (p.max - p.min); }

  // The scales of every pane over the bars in view, their ticks and labels, and from those the width of the price axis.
  function scales() {
    if (!pal) readPalette();
    visible();
    L.sp = Math.max(1e-9, (L.plotW || L.W - L.axisW) / (view.to - view.from));
    var i, need = 0;
    for (i = 0; i < panes.length; i++) {
      var p = panes[i];
      if (p.price) { p.mode = scaleMode(); p.F = priceFns(p); } else p.F = ecScaleFns("normal");
      if (p.auto) autoscale(p);
      fitRange(p);
      paneLabels(p);
      for (var j = 0; j < p.labels.length; j++) need = Math.max(need, textW(p.labels[j].text, 11));
      for (j = 0; j < p.tags.length; j++) need = Math.max(need, textW(p.tags[j].text, 11));
    }
    need = Math.ceil(need + 16);
    if (need > L.axisW || need < L.axisW - 20) L.axisW = Math.max(48, need);
    L.plotW = Math.max(40, L.W - L.axisW);
    L.sp = L.plotW / (view.to - view.from);
    timeMarks();
  }
  // The price pane's scale functions. The percent scale's base is the first close in view.
  function priceFns(p) {
    p.base = NaN;
    if (p.mode === "percent") for (var i = L.i0; i <= L.i1; i++) if (D.c[i] === D.c[i] && D.c[i] !== 0) { p.base = D.c[i]; break; }
    if (p.mode === "percent" && !(p.base === p.base)) p.base = D.n ? D.c[D.n - 1] || 1 : 1;
    return ecScaleFns(p.mode, p.base);
  }
  // A pane's scale held to what can be shown (ecRangeFit), in every frame and at once where a hand moves it, so that
  // the next step starts from a scale that exists.
  function fitRange(p) {
    var mode = p.price ? p.mode : "normal", r = ecRangeFit(mode, p.min, p.max);
    if (!r) { p.auto = true; if (p.F) autoscale(p); r = ecRangeFit(mode, p.min, p.max) || [0, 1]; }
    p.min = r[0]; p.max = r[1];
  }
  // Fits a pane's scale to what is in view, leaving room above and below (more under candles when the volume sits there,
  // and room for markers).
  function autoscale(p) {
    var i0 = L.i0, i1 = L.i1, lo = Infinity, hi = -Infinity, mm = [0, 0], k, j;
    function take(a, B) { ecRangeMinMax(a, B, i0, i1, mm); if (mm[0] < lo) lo = mm[0]; if (mm[1] > hi) hi = mm[1]; }
    if (i1 < i0) { p.min = 0; p.max = 1; return; }
    var mt = 8, mb = 8;
    if (p.price) {
      if (EC_CANDLE[type()]) { var S = ohlc(); ecRangeMinMax(S.l, S.BL, i0, i1, mm); lo = mm[0]; ecRangeMinMax(S.h, S.BH, i0, i1, mm); hi = mm[1]; }
      else take(D.c, bk("c"));
      for (k = 0; k < inds.length; k++) if (!inds[k].own) for (j = 0; j < inds[k].R.lines.length; j++) {
        var ln = inds[k].R.lines[j];
        if (ln.noscale) continue; // R5-studies
        if (ln.ns) continue; // R5-ext: a series on a scale of its own
        if (ln.a.length > D.n) { ecRangeMinMax(ln.a, ln.B, i0, L.i1x, mm); if (mm[0] < lo) lo = mm[0]; if (mm[1] > hi) hi = mm[1]; }
        else take(ln.a, ln.B);
      }
      for (k = 0; k < lines.length; k++) if (lines[k].scale !== false && ecOk(lines[k].price)) { lo = Math.min(lo, lines[k].price); hi = Math.max(hi, lines[k].price); }
      for (k = 0; k < AX.length; k++) if (AX[k].range) { var xr = AX[k].range(p, i0, i1); if (xr && ecOk(xr[0]) && ecOk(xr[1])) { lo = Math.min(lo, xr[0]); hi = Math.max(hi, xr[1]); } } // AX
      var anyMark = false;
      for (k = 0; k < marks.length; k++) if (marks[k].i >= i0 && marks[k].i <= i1) { anyMark = true; if (ecOk(marks[k].price)) { lo = Math.min(lo, marks[k].price); hi = Math.max(hi, marks[k].price); } }
      if (p.mode === "log" && !(lo > 0)) lo = hi > 0 ? hi / 1000 : 1;
      var ulo = p.F.f(lo), uhi = p.F.f(hi);
      if (p.mode === "percent") for (k = 0; k < cmp.length; k++) {
        var C = cmp[k];
        C.base = NaN;
        for (j = i0; j <= i1; j++) if (C.a[j] === C.a[j] && C.a[j] !== 0) { C.base = C.a[j]; break; }
        if (!(C.base === C.base)) continue;
        ecRangeMinMax(C.a, C.B, i0, i1, mm);
        ulo = Math.min(ulo, (mm[0] / C.base - 1) * 100); uhi = Math.max(uhi, (mm[1] / C.base - 1) * 100);
      }
      lo = ulo; hi = uhi;
      // Room above for the legend (at most a third of the pane; nearly half on a phone, where its rows wrap), below for
      // the volume bars, and for markers both ways.
      mt = Math.max(p.h * 0.08, anyMark ? 30 : 8, Math.min(p.h * (L.narrow ? 0.45 : 0.34), legendH(p) + 6));
      mb = Math.max(p.h * (volOverlay() ? 0.2 : 0.08), anyMark ? 30 : 8);
    } else {
      var R = p.ind.R;
      if (R.vol) { lo = 0; hi = volTop(); mt = 6; mb = 0; } // R6-faults: volTop
      else if (R.fixed) { lo = R.fixed[0]; hi = R.fixed[1]; mt = mb = 6; }
      else {
        for (j = 0; j < R.lines.length; j++) if (!R.lines[j].noscale && !R.lines[j].ns) take(R.lines[j].a, R.lines[j].B); // R5-studies: noscale; R5-ext: ns
        if (R.hist) take(R.hist, R.histB);
        if (R.zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
        if (R.levels && lo <= hi) for (j = 0; j < R.levels.length; j++) { lo = Math.min(lo, R.levels[j]); hi = Math.max(hi, R.levels[j]); }
        mt = mb = Math.max(6, p.h * 0.08);
        mt = Math.max(mt, Math.min(p.h * 0.34, legendH(p) + 2));
      }
    }
    if (!(hi >= lo) || !ecOk(lo) || !ecOk(hi)) { lo = 0; hi = 1; }
    if (p.price) p.pos = p.mode === "normal" && lo > 0; // R5-data
    if (hi === lo) { var pad = Math.abs(hi) * 0.01 || 1; lo -= pad; hi += pad; }
    var inner = Math.max(8, p.h - mt - mb), upp = (hi - lo) / inner;
    p.min = lo - mb * upp; p.max = hi + mt * upp;
    if (!p.price && p.ind.R.vol) p.min = 0;
  }
  // A pane's ticks (p.ticks: { u, y }), the labels kept on its axis (p.labels: { y, text }) and its coloured tags (the last
  // price, lines, an indicator's last value: p.tags: { y, text, bg, fg }), with no two overlapping.
  function paneLabels(p) {
    var count = ecClamp(Math.floor(p.h / ((L.narrow ? 40 : 34) * L.tx)), 2, 14), T, i, list = [];
    if (p.price && p.mode === "log") {
      T = ecLogTicks(p.F.g(p.min), p.F.g(p.max), count);
      for (i = 0; i < T.ticks.length; i++) list.push({ u: p.F.f(T.ticks[i]), v: T.ticks[i] });
    } else if (!p.price && p.ind.R.fixed) {
      // The levels and the middle between them (30, 50, 70 for the RSI), else the scale's ends and middle.
      var lv = p.ind.R.levels && p.ind.R.levels.length === 2 ? p.ind.R.levels : p.ind.R.fixed;
      T = { step: 10, ticks: [lv[0], (lv[0] + lv[1]) / 2, lv[1]] };
      for (i = 0; i < 3; i++) list.push({ u: T.ticks[i], v: T.ticks[i] });
    } else {
      T = ecNiceTicks(p.min, p.max, count);
      for (i = 0; i < T.ticks.length; i++) list.push({ u: T.ticks[i], v: T.ticks[i] });
    }
    p.ticks = [];
    for (i = 0; i < list.length; i++) {
      var y = Y(p, list[i].u);
      if (y < p.top + 3 || y > p.top + p.h - 3) continue;
      if (p.price && p.pos && p.mode === "normal" && list[i].v <= 0) continue; // R5-data: no price under nought where every price is over it
      p.ticks.push({ u: list[i].u, y: y, text: axisText(p, list[i].v, list[i].u, T.step) });
    }
    p.tags = tagsOf(p);
    axAll("tags", p, p.tags); // AX
    var LH = 18 * L.tx, items = []; // R5-access: tx
    ecSpread(p.tags, p.top + LH / 2, p.top + p.h - LH / 2, LH);
    for (i = 0; i < p.ticks.length; i++) {
      var t = p.ticks[i], hit = false;
      for (var j = 0; j < p.tags.length; j++) if (Math.abs(p.tags[j].y - t.y) < LH) hit = true;
      if (!hit) items.push({ pos: t.y, size: 13 * L.tx, pri: 1, text: t.text });
    }
    var kept = ecPlaceLabels(items, p.top, p.top + p.h, 4);
    p.labels = [];
    for (i = 0; i < kept.length; i++) p.labels.push({ y: kept[i].pos, text: kept[i].text });
  }
  // The label of a tick: v its value, u its scale value, step the gap between ticks.
  function axisText(p, v, u, step) {
    var loc = o.locale, pct = p.price && p.mode === "percent", far = ecFmtFar(pct ? u : v, loc);
    // A scale drawn out to its limits (EC_RANGE), or bars with an absurd price: the short form, whoever writes the prices.
    if (far) return pct ? far + "%" : far;
    if (p.price) {
      if (p.mode === "percent") return ecFmtPct(u, Math.min(6, ecDecimalsOf(step)), loc);
      if (typeof o.price === "function") return String(o.price(v, { axis: true, step: step }));
      var dp = p.mode === "log" ? Math.min(ecDecimalsOf(v), ecPriceDecimals(v, D.dp)) : Math.min(12, ecDecimalsOf(step));
      return ecFmtNum(v, dp, loc);
    }
    if (p.ind.R.vol || p.ind.R.big) return ecMinus(ecFmtCompact(v, loc));
    return ecFmtNum(v, Math.min(12, ecDecimalsOf(step)), loc);
  }
  // The coloured tags on a pane's axis.
  function tagsOf(p) {
    var out = [], li = lastIndex(), k;
    if (li < 0) return out;
    if (p.price) {
      for (k = 0; k < lines.length; k++) {
        var ln = lines[k], u = p.F.f(ln.price);
        if (!ecOk(u) || !ecOk(ln.price) || (LK.noLines && !ln.moving)) continue; // R5-access: noLines
        var col = lineColor(ln);
        out.push({ y: Y(p, u), text: p.mode === "percent" ? ecFmtPct(u, 2, o.locale, true) : priceText(ln.price), bg: col, fg: ecTextOn(ecRgb(col) || [0, 0, 0, 1]) });
      }
      var v = D.c[li], up = li > 0 && D.c[li - 1] === D.c[li - 1] ? v >= D.c[li - 1] : true, cc = up ? pal.rise : pal.fall, uu = p.F.f(v);
      if (ecOk(uu) && !LK.noLast) out.push({ y: Y(p, uu), text: p.mode === "percent" ? ecFmtPct(uu, 2, o.locale, true) : priceText(v), bg: cc, fg: ecTextOn(ecRgb(cc)), last: true });
      var left = o.countdown === true && ecOk(uu) && !LK.noLast && !axFirst("noLeft") ? ivLeftText() : ""; // R5-data: under the last price; noLeft: an add-on knows it would be wrong now
      if (left) out.push({ y: Y(p, uu) + 18, text: left, bg: cc, fg: ecTextOn(ecRgb(cc)) });
    } else if (!p.ind.R.vol && !LK.noInd) { // R5-access: noInd
      var R = p.ind.R;
      for (k = 0; k < R.lines.length; k++) {
        var a = R.lines[k].a[li];
        if (a !== a || R.lines[k].nolg || R.lines[k].ns) continue; // R5-ext: ns
        var c2 = indColor(p.ind, k);
        out.push({ y: Y(p, a), text: indText(p.ind, a), bg: c2, fg: ecTextOn(ecRgb(c2) || [0, 0, 0, 1]) });
      }
    }
    return out;
  }
  function lastIndex() { for (var i = D.n - 1; i >= 0; i--) if (D.c[i] === D.c[i]) return i; return -1; }
  function lineColor(ln) {
    if (typeof ln.color === "string" && ln.color) return ln.color;
    return ln.kind === "stop" ? pal.fall : ln.kind === "target" ? pal.rise : ln.kind === "entry" || ln.kind === "alert" ? pal.accent : pal.muted;
  }
  // Prices as the chart writes them: the caller's formatter, or Intl with decimals by size (ecPriceDecimals).
  function priceText(v) {
    if (!ecOk(v)) return EC_DASH;
    if (typeof o.price === "function") return String(o.price(v));
    return ecFmtNum(v, priceDp(v), o.locale);
  }
  // A change in price with its sign: the caller's formatter where there is one (+$870.00, −15p), else Intl; the
  // minus sign as a true minus (−), as the site writes it.
  // like: the price it is a change of, by which a page's formatter may choose the decimals ("−$0.27" on a price of $340).
  function chgText(dv, dp, like) {
    if (!ecOk(dv)) return EC_DASH;
    var s = typeof o.price === "function" && dv !== 0 ? (dv > 0 ? "+" : "-") + String(o.price(Math.abs(dv), { like: like })) : ecFmtSigned(dv, dp, o.locale);
    return ecMinus(s);
  }
  function pctText(v) { return ecMinus(ecFmtPct(v, 2, o.locale, true)); }
  function priceDp(v) {
    var dp = ecPriceDecimals(v, D.dp);
    return L.pdp > dp ? Math.min(L.pdp, dp + 4) : dp;
  }
  // With the currency sign, where a currency was given: sentences and the table.
  function moneyText(v) {
    if (!ecOk(v) || typeof o.price === "function" || !/^[A-Z]{3}$/.test(o.currency || "")) return priceText(v);
    return ecFmtMoney(v, ecPriceDecimals(v, D.dp), o.locale, o.currency);
  }
  function indTextOf(item) { return item.txf || (item.txf = function (v) { return indText(item, v); }); } // R5-studies: for a legend's words
  function indText(item, v) {
    if (!ecOk(v)) return EC_DASH;
    var f = item.spec.fmt != null ? item.spec.fmt : EC_IND[item.spec.type].fmt; // r4-formula: spec.fmt
    if (typeof f === "function") return String(f(v)); // R5-ext: a developer's own format
    if (f === "0" || f === "2") return ecFmtNum(v, +f, o.locale);
    if (f === "price") return priceText(v);
    if (f === "big") return ecMinus(ecFmtCompact(v, o.locale));
    return ecFmtNum(v, indDp(item), o.locale);
  }
  // Decimals for an oscillator's values (MACD, ATR): four significant digits of its largest value, so every reading of
  // one indicator has the same decimals and the column of figures lines up.
  function indDp(item) {
    if (item.dpOf === item.R) return item.dp;
    var R = item.R, big = 0, k, i, a;
    // R5-data: from the block summaries, since a live bar asks again.
    for (k = 0; k < (R.lines.length || (R.hist ? 1 : 0)); k++) {
      var B = R.lines.length ? R.lines[k].B : R.histB;
      a = R.lines.length ? R.lines[k].a : R.hist;
      for (i = 0; i < Math.ceil(a.length / EC_BLOCK); i++) { if (-B.mn[i] > big) big = -B.mn[i]; if (B.mx[i] > big) big = B.mx[i]; }
    }
    item.dpOf = R;
    item.dp = big > 0 ? ecClamp(3 - Math.floor(ecLog10(big) + 1e-9), 0, 8) : 2;
    return item.dp;
  }
  function dateText(t, kind) { return ecFmtDate(t, kind, o.locale, Z.utc ? "UTC" : Z.tz); }
  function barDate(i, long) { return dateText(D.t[i], intraday() ? (long ? "shortT" : "dayT") : long ? "short" : "day"); }

  // Text widths, measured once each.
  function font(size, weight) { return (weight ? weight + " " : "") + Math.round(size * (L.fs || 1) * L.dpr) + "px " + (pal ? pal.font : EC_LIGHT.font); }
  function textW(s, size, weight) {
    var k = size + "|" + (weight || "") + "|" + L.dpr + "|" + s, w = measureCache[k];
    if (w !== undefined) return w;
    if (!bctx || !bctx.measureText) w = s.length * size * 0.6;
    else { bctx.font = font(size, weight); w = bctx.measureText(s).width / L.dpr; }
    if (++measureN > 4000) { measureCache = {}; measureN = 0; }
    measureCache[k] = w;
    return w;
  }
  // The time axis's labels for the bars in view.
  function timeMarks() {
    var i0 = L.i0, i1 = L.i1;
    if (i1 < i0) { marksX = []; return; }
    var span = i1 > i0 ? (D.t[i1] - D.t[i0]) / ((i1 - i0) * L.sp) : D.step / L.sp;
    var tz = Z.utc ? "UTC" : Z.tz, sample = Date.UTC(2026, 8, 28, 23, 59);
    var est = Math.max(textW(ecFmtDate(sample, "mo", o.locale, "UTC"), 11, 600), textW(ecFmtDate(sample, "y", o.locale, "UTC"), 11, 600),
      textW(ecFmtDate(sample, "d", o.locale, "UTC"), 11), intraday() ? textW(ecFmtDate(sample, "hm", o.locale, "UTC"), 11) : 0) + (L.narrow ? 12 : 18); // R6-faults: closer on a phone, where a year in Arabic had one month's name
    marksX = ecTimeMarks(P, i0, i1, xOf, L.plotW, Math.max(1, span), intraday(), est, function (i, unit) {
      return ecFmtDate(D.t[i], unit === 5 ? "y" : unit === 4 ? "mo" : unit === 3 ? "d" : "hm", o.locale, tz);
    }, function (s, strong) { return textW(s, 11, strong ? 600 : 0); });
  }

  // ======================================================================================================================
  // 10. Drawing the base layer
  // ======================================================================================================================
  // Everything but the crosshair. All in device pixels with the transform left at identity: solid lines are filled
  // rectangles on whole pixels, so they are crisp at any devicePixelRatio.

  function R(v) { return Math.round(v * L.dpr); }
  function yd(p, u) { return (p.top + (p.max - u) / (p.max - p.min) * p.h) * L.dpr; }
  function lw1() { return Math.max(1, Math.floor(L.dpr)); }

  function drawBase() {
    volFull = 0; // R6-faults
    var c = bctx;
    if (!c) return;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cvB.width, cvB.height);
    if (!D.n) return;
    for (var k = 0; k < panes.length; k++) if (!panes[k].off) drawPane(panes[k]); // R5-studies: off
    var w = lw1(), pw = R(L.plotW);
    c.fillStyle = pal.lineS;
    for (k = 1; k < panes.length; k++) if (!paneMaxKey) c.fillRect(0, R(panes[k].top), cvB.width, w);
    c.fillRect(pw, 0, w, R(L.timeTop));
    c.fillRect(0, R(L.timeTop), cvB.width, w);
    drawTimeAxis();
  }
  function drawPane(p) {
    var c = bctx, top = R(p.top), h = R(p.h), pw = R(L.plotW), k, w = lw1();
    c.save();
    c.beginPath();
    c.rect(0, top, pw, h);
    c.clip();
    if (o.grid !== false) {
      c.fillStyle = pal.grid;
      if (LK.grid !== "v" && LK.grid !== "none") for (k = 0; k < p.ticks.length; k++) c.fillRect(0, R(p.ticks[k].y), pw, w); // R5-access: LK.grid
      if (LK.grid !== "h" && LK.grid !== "none") for (k = 0; k < marksX.length; k++) c.fillRect(R(marksX[k].x), top, w, h);
    }
    if (o.separators === true) ivDrawDays(top, h); // R5-data
    fxDraw(p, false); // r4-formula: bands
    if (p.price) {
      drawRanges(p);
      axAll("under", p, c); // AX
      if (volOverlay()) drawVolume(p, p.top + p.h * 0.8, p.h * 0.2);
      drawMain(p);
      drawOverlays(p);
      drawCompare(p);
      drawLines(p);
      drawMarkers(p);
      drawLast(p);
    } else drawIndicator(p);
    axAll("paint", p, c); // AX
    fxDraw(p, true); // r4-formula: signals
    c.restore();
    drawAxis(p);
  }
  // A line's points in device pixels, as runs broken where values are missing: [[x, y, x, y ...], ...]. Where several
  // bars share a pixel column they are merged: the line runs to the column's first value, its lowest and highest, and
  // its last, so a spike is never lost and 100,000 bars cost no more than the screen is wide.
  // A line's points in device pixels, as runs broken where it has no value: { n runs, p: [x, y, x, y, ...], e: where
  // each run ends in p }. The buffers are kept per line (key) and reused, so a frame makes no garbage here.
  function linePts(a, tf, p, key) {
    var d = L.dpr, spd = L.sp * d, a0 = Math.max(0, L.i0 - 1), a1 = Math.min(a.length - 1, (a.length > D.n ? L.i1x : L.i1) + 1), i, u, M = null;
    if (spd < 1.5) M = merge[key] = ecMergeColumns(a, a, a, a, a0, a1, view.from, spd, merge[key]);
    var cap = M ? M.n * 8 + 8 : (a1 - a0 + 1) * 2 + 8, S = lineBuf[key];
    if (!S || S.p.length < cap) S = lineBuf[key] = { n: 0, p: new Float64Array(cap + (cap >> 2)), e: new Int32Array((cap >> 1) + 8) };
    var P = S.p, E = S.e, k = 0, runs = 0, from = 0, many = spd < 0.125;
    S.dense = !!M;
    var tall = 0; // R6-rivals
    if (M) {
      for (i = 0; i < M.n; i++) {
        // The column drawn as an upright stroke through its first, highest, lowest and last value: down then up when
        // it closes higher, up then down when lower. Points less than half a device pixel apart are left out.
        var x = M.x[i] + 0.5, y0 = yd(p, tf(M.o[i])), y1 = yd(p, tf(M.h[i])), y2 = yd(p, tf(M.l[i])), y3 = yd(p, tf(M.c[i]));
        if (!(y0 === y0 && y1 === y1 && y2 === y2 && y3 === y3)) { if (k > from) { E[runs++] = k; from = k; } continue; }
        if (y3 < y0) { var sw = y1; y1 = y2; y2 = sw; }
        if (many && k > from) {
          tall += Math.abs(y2 - y1); // R6-rivals
          // Many bars to a pixel: the first value is all but the last one of the column before, and the last all but the
          // first of the next, so the stroke through the highest and lowest shows the same.
          if (Math.abs(y1 - P[k - 1]) > Math.abs(y2 - P[k - 1])) { sw = y1; y1 = y2; y2 = sw; }
          P[k++] = x; P[k++] = y1;
          if (Math.abs(y2 - y1) >= 0.5) { P[k++] = x; P[k++] = y2; }
          continue;
        }
        P[k++] = x; P[k++] = y0;
        if (Math.abs(y1 - y0) >= 0.5) { P[k++] = x; P[k++] = y1; }
        if (Math.abs(y2 - y1) >= 0.5) { P[k++] = x; P[k++] = y2; }
        if (Math.abs(y3 - y2) >= 0.5) { P[k++] = x; P[k++] = y3; }
      }
    } else {
      for (i = a0; i <= a1; i++) {
        var v = a[i];
        u = v === v ? tf(v) : NaN;
        if (u !== u) { if (k > from) { E[runs++] = k; from = k; } continue; }
        P[k++] = (i - view.from) * spd; P[k++] = yd(p, u);
      }
    }
    if (k > from) E[runs++] = k;
    S.n = runs;
    // A calm line keeps its smooth stroke: on whole pixels its slopes would show as steps.
    S.tall = many && !!M && tall > M.n * 2.5; // R6-rivals
    return S;
  }
  // R6-rivals: where many bars share a pixel and the line jumps up and down between them (S.tall) it is upright strokes side by side, and as many rectangles on whole pixels cost a
  // sixth of one stroked path (measured in WebKit). Each column from its highest to its lowest value, and (R6-frames) on
  // to half way to where the line leaves the column before and enters the next, as the stroke's slopes did, so that there are
  // no gaps. The soft sides of a stroke of 1.5 would double the time: they are drawn in the narrow notches alone,
  // where without them the background shone through as white lines.
  function rectSegs(S, color, width) {
    var c = bctx, P = S.p, hw = width / 2, w = Math.max(1, Math.floor(width)), b = 0, n = 0, k, top, off, a;
    off = 0.5 + ((w - 1) >> 1);
    c.fillStyle = color;
    if (segT.length < P.length) { segT = new Int32Array(P.length); segB = new Int32Array(P.length); segX = new Float64Array(P.length); }
    for (var s = 0; s < S.n; s++) {
      var e = S.e[s], x = P[b], lo = P[b + 1], hi = lo, y = lo;
      for (var j = b + 2; j <= e; j += 2) {
        var on = j < e && P[j] === x, m = j >= e ? y : on ? P[j + 1] : (y + P[j + 1]) / 2;
        if (m < lo) lo = m;
        if (m > hi) hi = m;
        if (!on) {
          segX[n] = x; segT[n] = top = Math.round(lo - hw); segB[n] = Math.max(top + w, Math.round(hi + hw));
          c.fillRect(x - off, top, w, segB[n] - top); n++;
          if (j >= e) break;
          x = P[j]; y = P[j + 1];
          lo = Math.min(m, y); hi = Math.max(m, y);
        }
        y = P[j + 1];
      }
      b = e;
    }
    // The soft sides, between two columns that both reach past the one between them.
    a = (width - w) / 2;
    if (a > 0) {
      c.fillStyle = ecRgba(ecRgb(color), 1 - (1 - Math.min(1, a)) * (1 - Math.min(1, a)));
      for (k = 1; k < n - 1; k++) if (segX[k + 1] - segX[k - 1] === 2) {
        top = Math.max(segT[k - 1], segT[k + 1]); if (top < segT[k] - 1) c.fillRect(segX[k] - off, top, w, segT[k] - top);
        top = Math.min(segB[k - 1], segB[k + 1]); if (top > segB[k] + 1) c.fillRect(segX[k] - off, segB[k], w, top - segB[k]);
      }
    }
    return true; // (false from the site's first script: a stroke until the second is there)
  }
  function strokeSegs(S, color, width, step) {
    // Not for dashes, nor for a colour seen through, which would show where the rectangles overlap.
    if (S.tall && !step && !(bctx.getLineDash && bctx.getLineDash().length) && (ecRgb(color) || [0, 0, 0, 0])[3] === 1 && rectSegs(S, color, width * (LK.lw || 1))) return;
    var c = bctx, P = S.p, b = 0;
    c.beginPath();
    for (var s = 0; s < S.n; s++) {
      var e = S.e[s];
      c.moveTo(P[b], P[b + 1]);
      if (e - b === 2) c.lineTo(P[b] + 0.01, P[b + 1]);
      for (var j = b + 2; j < e; j += 2) {
        if (step) c.lineTo(P[j], P[j - 1]);
        c.lineTo(P[j], P[j + 1]);
      }
      b = e;
    }
    c.strokeStyle = color;
    c.lineWidth = width * (LK.lw || 1); // R5-access: lw
    c.lineJoin = S.dense ? "bevel" : "round"; // upright strokes side by side: a round corner on each costs time and is not seen
    c.lineCap = "round";
    c.stroke();
  }
  function fillSegs(S, yb, style, step) {
    var c = bctx, P = S.p, b = 0;
    c.beginPath();
    for (var s = 0; s < S.n; s++) {
      var e = S.e[s];
      c.moveTo(P[b], yb);
      c.lineTo(P[b], P[b + 1]);
      for (var j = b + 2; j < e; j += 2) {
        if (step) c.lineTo(P[j], P[j - 1]);
        c.lineTo(P[j], P[j + 1]);
      }
      c.lineTo(P[e - 2], yb);
      c.closePath();
      b = e;
    }
    c.fillStyle = style;
    c.fill();
  }
  // The geometry of a bar's body and wick at the current zoom: widths in device pixels, of the same parity so the wick
  // sits exactly in the middle.
  function bodyW() {
    var spd = L.sp * L.dpr, wick = lw1(), body = Math.floor(spd * 0.72);
    if (spd - body < 1.5) body = Math.floor(spd) - 1;
    // Close bars: a body as wide as the bar where three pixels fit, a stick below that.
    if (body < wick + 2) body = spd >= wick * 3 ? wick + 2 : wick;
    if ((body - wick) % 2) body--;
    return { wick: wick, body: Math.max(wick, body) };
  }
  function drawMain(p) {
    if (TY.draw(p)) return; // TY
    var c = bctx, t = type(), F = p.F, spd = L.sp * L.dpr, i0 = L.i0, i1 = L.i1, i, k, pass;
    if (EC_CANDLE[t]) {
      var S = ohlc();
      if (spd < 2) {
        var M = merge.main = ecMergeColumns(S.o, S.h, S.l, S.c, i0, i1, view.from, spd, merge.main), w = lw1();
        for (pass = 0; pass < 2; pass++) {
          c.fillStyle = pass ? pal.fall : pal.rise;
          for (k = 0; k < M.n; k++) {
            if ((M.c[k] >= M.o[k]) === !!pass) continue;
            var yh = Math.floor(yd(p, F.f(M.h[k]))), yl = Math.ceil(yd(p, F.f(M.l[k])));
            if (yh === yh && yl === yl) c.fillRect(M.x[k], yh, w, Math.max(w, yl - yh));
          }
        }
        return;
      }
      var g = bodyW(), half = g.body >> 1, wh = g.wick >> 1;
      if (LK.candles && t !== "bars" && LK.candles(p, S, g, t)) return; // R5-access
      for (pass = 0; pass < 2; pass++) {
        var col = pass ? pal.fall : pal.rise;
        c.fillStyle = col;
        for (i = i0; i <= i1; i++) {
          var cv = S.c[i];
          if (cv !== cv) continue;
          var ov = S.o[i], up = t === "hollow" ? (i > 0 && S.c[i - 1] === S.c[i - 1] ? cv >= S.c[i - 1] : cv >= ov) : cv >= ov;
          if (up === !!pass) continue;
          var xc = Math.round((i - view.from) * spd), y1 = Math.round(yd(p, F.f(S.h[i]))), y2 = Math.round(yd(p, F.f(S.l[i])));
          var yo = Math.round(yd(p, F.f(ov))), yc = Math.round(yd(p, F.f(cv))), bt = Math.min(yo, yc), bb = Math.max(yo, yc);
          if (!(y1 === y1 && y2 === y2 && bt === bt)) continue;
          if (t === "bars") {
            var tw = Math.max(g.wick, half);
            c.fillRect(xc - wh, y1, g.wick, Math.max(g.wick, y2 - y1));
            c.fillRect(xc - wh - tw, yo - wh, tw, g.wick);
            c.fillRect(xc - wh + g.wick, yc - wh, tw, g.wick);
            continue;
          }
          if (bb - bt < g.wick) { bt = Math.round((bt + bb) / 2) - wh; bb = bt + g.wick; }
          var hollow = t === "hollow" && cv >= ov && g.body > g.wick * 2;
          if (hollow) {
            if (bt > y1) c.fillRect(xc - wh, y1, g.wick, bt - y1);
            if (y2 > bb) c.fillRect(xc - wh, bb, g.wick, y2 - bb);
            c.fillRect(xc - half, bt, g.body, g.wick);
            c.fillRect(xc - half, bb - g.wick, g.body, g.wick);
            c.fillRect(xc - half, bt, g.wick, bb - bt);
            c.fillRect(xc - half + g.body - g.wick, bt, g.wick, bb - bt);
          } else {
            c.fillRect(xc - wh, y1, g.wick, Math.max(g.wick, y2 - y1));
            if (g.body > g.wick) c.fillRect(xc - half, bt, g.body, bb - bt);
          }
        }
      }
      return;
    }
    var segs = linePts(D.c, F.f, p, "main"), d = L.dpr, top = p.top * d, bot = (p.top + p.h) * d, grad;
    if (t === "area") {
      grad = c.createLinearGradient(0, top, 0, bot);
      grad.addColorStop(0, ecRgba(pal.accentC, pal.dark ? 0.4 : 0.28));
      grad.addColorStop(1, ecRgba(pal.accentC, 0.02));
      fillSegs(segs, bot, grad);
    }
    if (t === "baseline") {
      var bu = NaN;
      for (i = i0; i <= i1; i++) if (D.c[i] === D.c[i]) { bu = F.f(D.c[i]); break; }
      var yb = yd(p, bu), pw = R(L.plotW);
      if (yb - yb !== 0) yb = (top + bot) / 2; // (no first price, or one that the scale has no place for)
      for (pass = 0; pass < 2; pass++) {
        var cc = pass ? pal.fallC : pal.riseC;
        c.save();
        c.beginPath();
        if (pass) c.rect(0, yb, pw, bot - yb); else c.rect(0, top, pw, yb - top);
        c.clip();
        grad = c.createLinearGradient(0, pass ? bot : top, 0, yb);
        grad.addColorStop(0, ecRgba(cc, 0.28));
        grad.addColorStop(1, ecRgba(cc, 0.04));
        fillSegs(segs, yb, grad);
        strokeSegs(segs, pass ? pal.fall : pal.rise, 2 * d);
        c.restore();
      }
      dashH(0, R(L.plotW), yb, [2 * d, 3 * d], ecRgba(pal.mutedC, 0.7));
      return;
    }
    strokeSegs(segs, pal.accent, 2 * d, t === "step");
  }
  // A dashed or dotted horizontal line in device pixels.
  function dashH(x0, x1, y, dash, color, width) {
    var c = bctx, w = width || lw1();
    c.save();
    c.beginPath();
    var yy = Math.round(y) + (w % 2 ? 0.5 : 0);
    c.moveTo(x0, yy);
    c.lineTo(x1, yy);
    if (c.setLineDash) c.setLineDash(dash || []);
    c.strokeStyle = color;
    c.lineWidth = w;
    c.lineCap = "butt";
    c.stroke();
    c.restore();
  }
  // R6-faults: the volume the bars' full height stands for (ecVolTop): from the bars in view, or, far out, from the pixel
  // columns they are drawn in (which are then ready for drawVolume).
  function volTop() {
    if (L.sp * L.dpr < 2) {
      var M = merge.vol = ecMergeColumns(D.hasOHLC ? D.o : D.c, D.v, D.v, D.c, Math.max(0, L.i0 - 1), L.i1, view.from, L.sp * L.dpr, merge.vol);
      if (!LK.noCut) return ecVolTop(M.h, 0, M.n);
    } else if (!LK.noCut) return ecVolTop(D.v, L.i0, L.i1 - L.i0 + 1);
    return ecRangeMinMax(D.v, bk("v"), L.i0, L.i1, [0, 0])[1];
  }
  // Whether bar i is drawn cut now (for the legend).
  function volIsCut(i) { return volFull > 0 && D.v[i] > volFull && i >= L.i0 && i <= L.i1; }
  // Trading volume in the bottom fifth of the price pane, on its own scale, or in its own pane on that pane's, coloured by
  // the bar's direction. A bar above the full height (vmax) has two gaps near its top.
  function drawVolume(p, top, h) {
    var c = bctx, d = L.dpr, i0 = L.i0, i1 = L.i1, own = !p.price, vmax = own ? p.max : volTop();
    volFull = vmax;
    if (!(vmax > 0)) return;
    var spd = L.sp * d, yb = Math.round((top + h) * d), hh = h * d, al = LK.lw > 1 ? 0.85 : 0.32, pass, i; // R5-access: stronger with stronger lines (3:1 on the background)
    var up = ecRgba(pal.riseC, LK.dim && !(LK.lw > 1) ? 0.22 : al), dn = ecRgba(pal.fallC, LK.dim && !(LK.lw > 1) ? 0.62 : al); // R5-access: dim
    var g3 = Math.max(2, Math.round(2 * d)), g5 = g3 + Math.max(1, Math.round(1.5 * d));
    function dir(i) { return D.hasOHLC ? D.c[i] >= D.o[i] : i === 0 || !(D.c[i - 1] === D.c[i - 1]) || D.c[i] >= D.c[i - 1]; }
    function rect(x, v, w) {
      if (v <= vmax || hh < g5 * 4) { var y = v > vmax ? yb - Math.round(hh) : Math.round(yb - v / vmax * hh); c.fillRect(x, y, w, Math.max(1, yb - y)); return; }
      var y0 = yb - Math.round(hh);
      c.fillRect(x, y0, w, g3); c.fillRect(x, y0 + g5, w, g3); c.fillRect(x, y0 + 2 * g5, w, yb - y0 - 2 * g5);
    }
    if (spd < 2) {
      // One bar for each pixel column: the column's largest volume, coloured by the column's own move (its last close
      // against its first open, or against the column before when there are no opens).
      if (own) volTop();
      var M = merge.vol, w = lw1();
      for (pass = 0; pass < 2; pass++) {
        c.fillStyle = pass ? dn : up;
        for (var k = 0; k < M.n; k++) {
          if (!(M.h[k] > 0)) continue;
          var ref = D.hasOHLC ? M.o[k] : k > 0 ? M.c[k - 1] : M.o[k];
          if ((M.c[k] >= ref) === !!pass) continue;
          rect(M.x[k], M.h[k], w);
        }
      }
      return;
    }
    var g = bodyW(), half = g.body >> 1;
    for (pass = 0; pass < 2; pass++) {
      c.fillStyle = pass ? dn : up;
      for (i = i0; i <= i1; i++) {
        var vv = D.v[i];
        if (!(vv > 0) || dir(i) === !!pass) continue;
        rect(Math.round((i - view.from) * spd) - half, vv, g.body);
      }
    }
  }
  // Moving averages, Bollinger Bands and the Donchian channel over the prices.
  function drawOverlays(p) {
    var d = L.dpr;
    for (var k = 0; k < inds.length; k++) {
      var it = inds[k];
      if (it.own) continue;
      var RR = it.R;
      if (RR.band) fillBand(p, RR.lines[RR.band[0]].a, RR.lines[RR.band[1]].a, ecRgba(ecRgb(indColor(it, 0)) || pal.accentC, 0.07));
      if (RR.cloud) fillCloud(p, RR.lines[RR.cloud[0]].a, RR.lines[RR.cloud[1]].a, ecRgba(pal.riseC, pal.dark ? 0.16 : 0.12), ecRgba(pal.fallC, pal.dark ? 0.16 : 0.12));
      for (var j = 0; j < RR.lines.length; j++) {
        var ln = RR.lines[j];
        if (ln.hide) continue;
        var pts = linePts(ln.a, p.F.f, p, "i" + k + "_" + j);
        if (ln.dots) drawDots(pts, indColor(it, j), Math.max(1.25, Math.min(2.5, L.sp * 0.22)) * d);
        else indStroke(it, j, pts, RR.band && j !== 0 && it.spec.type === "boll" ? 1 : 1.5); // R5-studies: the reader's width and dashes
      }
    }
  }
  // A line's points as dots of radius r (device pixels): the parabolic SAR.
  function drawDots(S, color, r) {
    var c = bctx, P = S.p, e = S.n ? S.e[S.n - 1] : 0;
    c.beginPath();
    for (var j = 0; j < e; j += 2) { c.moveTo(P[j] + r, P[j + 1]); c.arc(P[j], P[j + 1], r, 0, 2 * Math.PI); }
    c.fillStyle = color;
    c.fill();
  }
  // Ichimoku's cloud: the area between lines a and b in up where a is above b and in down where it is below, split
  // where they cross (sampled at no finer than a pixel; a and b may run past the last bar).
  function fillCloud(p, a, b, up, down) {
    var c = bctx, spd = L.sp * L.dpr, step = Math.max(1, Math.floor(1 / spd)), i, pass;
    var a0 = Math.max(0, L.i0 - step), a1 = Math.min(a.length - 1, b.length - 1, L.i1x + step);
    for (pass = 0; pass < 2; pass++) {
      var px = NaN, pa = NaN, pb = NaN;
      c.beginPath();
      for (i = a0; i <= a1; i += step) {
        var ua = a[i] === a[i] ? p.F.f(a[i]) : NaN, ub = b[i] === b[i] ? p.F.f(b[i]) : NaN;
        if (!(ua === ua && ub === ub)) { px = NaN; continue; }
        var x = (i - view.from) * spd, ya = yd(p, ua), yb = yd(p, ub);
        if (px === px) {
          var s0 = pa <= pb, s1 = ya <= yb;
          if (s0 === s1) {
            if (s0 === !pass) { c.moveTo(px, pa); c.lineTo(x, ya); c.lineTo(x, yb); c.lineTo(px, pb); c.closePath(); }
          } else {
            // Where they cross: the left part takes the first side's colour, the right part the second's.
            var d0 = pa - pb, d1 = ya - yb, f = d0 / (d0 - d1), xc = px + f * (x - px), yc = pa + f * (ya - pa);
            if (s0 === !pass) { c.moveTo(px, pa); c.lineTo(xc, yc); c.lineTo(px, pb); c.closePath(); }
            else { c.moveTo(xc, yc); c.lineTo(x, ya); c.lineTo(x, yb); c.closePath(); }
          }
        }
        px = x; pa = ya; pb = yb;
      }
      c.fillStyle = pass ? down : up;
      c.fill();
    }
  }
  // The area between two lines, in runs where both have a value (sampled at no finer than a pixel).
  function fillBand(p, a, b, style) {
    var c = bctx, spd = L.sp * L.dpr, step = Math.max(1, Math.floor(1 / spd)), i, n = 0;
    var a0 = Math.max(0, L.i0 - 1), a1 = Math.min(D.n - 1, L.i1 + 1), cap = Math.ceil((a1 - a0 + 1) / step) + 2;
    if (bandX.length < cap) { bandX = new Float64Array(cap); bandA = new Float64Array(cap); bandB = new Float64Array(cap); }
    c.beginPath();
    // A run of points with both edges: along the top edge, back along the bottom one.
    function close() {
      if (n >= 2) {
        c.moveTo(bandX[0], bandA[0]);
        for (var j = 1; j < n; j++) c.lineTo(bandX[j], bandA[j]);
        for (j = n - 1; j >= 0; j--) c.lineTo(bandX[j], bandB[j]);
        c.closePath();
      }
      n = 0;
    }
    for (i = a0; i <= a1; i += step) {
      if (a[i] === a[i] && b[i] === b[i]) {
        var ua = p.F.f(a[i]), ub = p.F.f(b[i]);
        if (ua === ua && ub === ub) { bandX[n] = (i - view.from) * spd; bandA[n] = yd(p, ua); bandB[n] = yd(p, ub); n++; continue; }
      }
      close();
    }
    close();
    c.fillStyle = style;
    c.fill();
  }
  // Other markets, as % change from their own first value in view (percent scale only).
  function drawCompare(p) {
    if (p.mode !== "percent") return;
    for (var k = 0; k < cmp.length; k++) {
      var C = cmp[k];
      if (!(C.base === C.base)) continue;
      strokeSegs(linePts(C.a, function (v) { return (v / C.base - 1) * 100; }, p, "c" + k), cmpColor(k), 1.75 * L.dpr);
    }
  }
  function cmpColor(k) { return cmp[k].color || (pal ? pal.cmp : EC_CMP_LIGHT)[k % EC_CMP_LIGHT.length]; }
  function drawRanges(p) {
    var c = bctx, d = L.dpr, k, r, skip = -EC_MOST; // (of more than EC_MOST in view, the later ones are drawn)
    for (k = 0; k < ranges.length; k++) { r = ranges[k]; if (!(r.i1 < r.i0 || r.i1 < L.i0 - 1 || r.i0 > L.i1 + 1)) skip++; }
    for (k = 0; k < ranges.length; k++) {
      r = ranges[k];
      if (r.i1 < r.i0 || r.i1 < L.i0 - 1 || r.i0 > L.i1 + 1 || skip-- > 0) continue;
      var x0 = Math.round(((r.i0 - 0.5) - view.from) * L.sp * d), x1 = Math.round(((r.i1 + 0.5) - view.from) * L.sp * d);
      // A full colour is made faint here; one that is see-through already is drawn as it was given.
      var rc = (r.color && ecRgb(r.color)) || pal.accentC;
      c.fillStyle = ecRgba(rc, rc[3] < 1 ? 1 : pal.dark ? 0.12 : 0.08);
      c.fillRect(x0, R(p.top), Math.max(1, x1 - x0), R(p.h));
      // The label sits at the foot of the band (above the volume bars, if any), where the legend never is, and only
      // when it fits inside the part of the band in view.
      if (r.label) {
        var text = String(r.label).slice(0, 40), lx = Math.max(x0, 0) + 5 * d, foot = p.top + p.h * (p.price && volOverlay() ? 0.8 : 1) - 5;
        c.font = font(11, 600);
        if (lx + textW(text, 11, 600) * d <= Math.min(x1, R(L.plotW)) - 4 * d) {
          c.textBaseline = "bottom";
          c.textAlign = "left";
          halo(text, lx, Math.round(foot * d), r.color && ecRgb(r.color) ? ecRgba([rc[0], rc[1], rc[2], 1], 1) : pal.muted);
        }
      }
    }
  }
  function drawLines(p) {
    var c = bctx, d = L.dpr, pw = R(L.plotW);
    for (var k = 0; k < lines.length; k++) {
      var ln = lines[k], u = p.F.f(ln.price);
      if (!ecOk(u)) continue;
      var y = yd(p, u), col = lineColor(ln), dash = ln.dash === false || ln.kind === "entry" ? [] : ln.dash === "dot" ? [d, 3 * d] : [6 * d, 4 * d];
      dashH(0, pw, y, dash, col, ln.kind === "entry" ? lw1() : lw1());
      // A line being dragged shows the price it is at.
      var label = ln.moving ? priceText(ln.price) : ln.label != null ? String(ln.label) : ln.kind && W[ln.kind] ? W[ln.kind] : "";
      if (label) {
        c.font = font(11, 600);
        c.textAlign = "right";
        c.textBaseline = "bottom";
        halo(label.slice(0, 40), pw - 6 * d, Math.round(y) - 3 * d, col);
      }
    }
  }
  // Text with a ring of the background colour round it, so it reads over candles and grid.
  function halo(s, x, y, color) {
    var c = bctx;
    if (c.strokeText) {
      c.lineWidth = 3 * L.dpr;
      c.lineJoin = "round";
      c.strokeStyle = ecRgba(pal.bgC, 0.85);
      c.strokeText(s, x, y);
    }
    c.fillStyle = color;
    c.fillText(s, x, y);
  }
  // Buy markers: an upward triangle under the bar's low; sell: a downward triangle over its high; notes: a circle over
  // it. Several on one bar stack outwards. A marker with a price also gets a ring at that price. Its text goes beside
  // the shape when there is room for it without overlapping another's.
  function drawMarkers(p) {
    markBoxes = [];
    if (!marks.length) return;
    var c = bctx, d = L.dpr, s = ecClamp(L.sp * 0.9, 7, 11), placed = [], F = p.F, candle = EC_CANDLE[type()], S = candle ? ohlc() : null;
    c.font = font(11, 600);
    c.textAlign = "center";
    var i, skip = -EC_MOST; // (of more than EC_MOST in view, the later ones are drawn)
    for (i in markAt) if (+i >= L.i0 && +i <= L.i1) skip += markAt[i].length;
    for (i in markAt) {
      i = +i;
      if (i < L.i0 || i > L.i1) continue;
      var list = markAt[i], x = xOf(i), below = 0, above = 0;
      var lo = candle ? S.l[i] : D.c[i], hi = candle ? S.h[i] : D.c[i];
      if (!(lo === lo)) continue;
      var ylo = Y(p, F.f(lo)), yhi = Y(p, F.f(hi));
      for (var k = 0; k < list.length; k++) {
        if (skip-- > 0) continue;
        var m = list[k], buy = m.side === "buy", sell = m.side === "sell", col = buy ? pal.rise : sell ? pal.fall : pal.accent;
        var txt = m.text ? String(m.text) : "", tH = txt ? 14 : 0, y0, ty;
        if (txt.length > 24) txt = txt.slice(0, 23) + "\u2026";
        if (buy) { y0 = ylo + 6 + below; below += s + 4 + tH; ty = y0 + s + 2; markBoxes.push({ i: i, y0: y0, y1: y0 + s + 2 + tH, m: m }); }
        else { y0 = yhi - 6 - above - s - tH; above += s + 4 + tH; ty = y0 + s + 2; markBoxes.push({ i: i, y0: y0, y1: y0 + s + 2 + tH, m: m }); }
        c.beginPath();
        if (buy) { c.moveTo(x * d, y0 * d); c.lineTo((x + s * 0.6) * d, (y0 + s) * d); c.lineTo((x - s * 0.6) * d, (y0 + s) * d); }
        else if (sell) { c.moveTo(x * d, (y0 + s) * d); c.lineTo((x + s * 0.6) * d, y0 * d); c.lineTo((x - s * 0.6) * d, y0 * d); }
        else c.arc(x * d, (y0 + s / 2) * d, s / 2 * d, 0, Math.PI * 2);
        c.closePath();
        c.fillStyle = col;
        c.fill();
        if (ecOk(m.price)) {
          var py = yd(p, F.f(m.price));
          if (py === py) {
            c.beginPath();
            c.arc(x * d, py, 3.5 * d, 0, Math.PI * 2);
            c.fillStyle = pal.bg;
            c.fill();
            c.lineWidth = 2 * d;
            c.strokeStyle = col;
            c.stroke();
          }
        }
        if (txt) {
          var tw = textW(txt, 11, 600), r = [x - tw / 2 - 2, ty, x + tw / 2 + 2, ty + 12], ok = r[0] >= 0 && r[2] <= L.plotW;
          for (var q = 0; ok && q < placed.length; q++) if (r[0] < placed[q][2] && r[2] > placed[q][0] && r[1] < placed[q][3] && r[3] > placed[q][1]) ok = false;
          if (ok) {
            placed.push(r);
            c.textBaseline = "top";
            halo(txt, x * d, ty * d, col);
          }
        }
      }
    }
  }
  // The last price: a dotted line across in the colour of its move (its tag is on the axis).
  function drawLast(p) {
    var li = lastIndex();
    if (li < 0 || LK.noLast) return; // R5-access: noLast
    var u = p.F.f(D.c[li]);
    if (!ecOk(u)) return;
    var up = li > 0 && D.c[li - 1] === D.c[li - 1] ? D.c[li] >= D.c[li - 1] : true;
    dashH(0, R(L.plotW), yd(p, u), [L.dpr, 2 * L.dpr], ecRgba(up ? pal.riseC : pal.fallC, 0.85));
  }
  // An indicator's own pane: RSI with its 30 and 70 lines and the band between shaded; MACD's histogram and two lines;
  // ATR's line; volume bars.
  function drawIndicator(p) {
    var c = bctx, d = L.dpr, it = p.ind, RR = it.R, pw = R(L.plotW), j;
    if (RR.vol) { drawVolume(p, p.top, p.h); return; }
    if (RR.levels) {
      // Two levels (30 and 70 for the RSI): the band between them shaded. One (25 for the ADX): the line alone.
      if (RR.levels.length === 2) {
        var y70 = Math.round(yd(p, RR.levels[1])), y30 = Math.round(yd(p, RR.levels[0]));
        c.fillStyle = ecRgba(pal.accentC, pal.dark ? 0.1 : 0.06);
        c.fillRect(0, Math.min(y70, y30), pw, Math.abs(y30 - y70));
      }
      for (j = 0; j < RR.levels.length; j++) dashH(0, pw, yd(p, RR.levels[j]), [4 * d, 4 * d], ecRgba(pal.mutedC, 0.8));
    }
    if (RR.zero) dashH(0, pw, yd(p, 0), [], ecRgba(pal.mutedC, 0.5));
    if (RR.hist) drawHist(p, RR.hist, RR.histDiff, RR.histCol);
    if (RR.band) fillBand(p, RR.lines[RR.band[0]].a, RR.lines[RR.band[1]].a, ecRgba(ecRgb(indColor(it, RR.band[0])) || pal.accentC, 0.07)); // R5-studies
    for (j = 0; j < RR.lines.length; j++) if (!RR.lines[j].hide) indStroke(it, j, linePts(RR.lines[j].a, function (v) { return v; }, p, "p" + p.key + "_" + j), 1.5); // R5-studies: indStroke
  }
  // MACD's histogram: rise or fall colour by sign, paler while the bars shrink back towards zero. diff (the Awesome
  // Oscillator): rise colour where the bar is above the one before, fall colour where below.
  // hc: each bar's own colour instead (0 rise, 2 fall, 4 neither).
  function drawHist(p, a, diff, hc) {
    var c = bctx, d = L.dpr, spd = L.sp * d, y0 = Math.round(yd(p, 0)), i, g = bodyW(), half = g.body >> 1, w = lw1();
    var cols = [ecRgba(pal.riseC, 0.75), ecRgba(pal.riseC, 0.4), ecRgba(pal.fallC, 0.75), ecRgba(pal.fallC, 0.4), ecRgba(pal.mutedC, 0.6)];
    // Each bar's value and x; zoomed out, each pixel column's largest swing (the column's highest or lowest value,
    // whichever is further from zero). Light where the swing shrinks from the bar or column before.
    var n = 0, X = histX, V = histV, merged = spd < 2;
    if (merged) {
      var M = merge.hist = ecMergeColumns(a, a, a, a, Math.max(0, L.i0 - 1), L.i1, view.from, spd, merge.hist);
      if (X.length < M.n) X = histX = new Float64Array(M.n * 2), V = histV = new Float64Array(M.n * 2);
      for (i = 0; i < M.n; i++) { X[i] = M.x[i]; V[i] = Math.abs(M.h[i]) >= Math.abs(M.l[i]) ? M.h[i] : M.l[i]; }
      n = M.n;
    } else {
      var a0 = Math.max(0, L.i0 - 1), need = L.i1 - a0 + 1;
      if (X.length < need) X = histX = new Float64Array(need * 2), V = histV = new Float64Array(need * 2);
      for (i = a0; i <= L.i1; i++) { if (a[i] !== a[i]) continue; X[n] = Math.round((i - view.from) * spd); V[n] = a[i]; n++; }
    }
    for (var pass = 0; pass < 5; pass++) {
      c.fillStyle = cols[pass];
      for (i = 0; i < n; i++) {
        var v = V[i], pv = i > 0 ? V[i - 1] : NaN, kind = hc ? hc[Math.round(X[i] / spd + view.from)] : diff ? (pv === pv && v < pv ? 2 : 0) : (v >= 0 ? 0 : 2) + (pv === pv && Math.abs(v) < Math.abs(pv) ? 1 : 0);
        if (kind !== pass || X[i] < -g.body || X[i] > L.plotW * d + g.body) continue;
        var y = Math.round(yd(p, v));
        if (merged) c.fillRect(X[i], Math.min(y, y0), w, Math.max(1, Math.abs(y - y0)));
        else c.fillRect(X[i] - half, Math.min(y, y0), g.body, Math.max(1, Math.abs(y - y0)));
      }
    }
  }
  // A pane's axis: its tick labels, then its coloured tags over them.
  function drawAxis(p) {
    var c = bctx, d = L.dpr, x0 = R(L.plotW) + lw1(), k;
    c.font = font(11);
    c.textBaseline = "middle";
    c.textAlign = "left";
    c.fillStyle = pal.muted;
    for (k = 0; k < p.labels.length; k++) c.fillText(p.labels[k].text, x0 + 7 * d, Math.round(p.labels[k].y * d));
    for (k = 0; k < p.tags.length; k++) tag(c, p.tags[k].text, p.tags[k].y, p.tags[k].bg, p.tags[k].fg);
  }
  // A coloured label on the price axis at row y (CSS pixels).
  function tag(c, text, y, bg, fg) {
    var d = L.dpr, x0 = R(L.plotW) + lw1(), h = 18 * L.tx * d, top = Math.round(y * d - h / 2), wd = cvB.width - x0;
    // A tag over the base layer's axis (the crosshair's, a drawn line's) hides whole the scale labels it would cut.
    if (c !== bctx) {
      for (var k = 0; k < panes.length; k++) {
        var lb = panes[k].labels || [];
        for (var j = 0; j < lb.length; j++) if (Math.abs(lb[j].y - y) < 16 * L.tx) { c.fillStyle = pal.bg; c.fillRect(x0, Math.round((lb[j].y - 8 * L.tx) * d), wd, 16 * L.tx * d); }
      }
    }
    c.fillStyle = bg;
    c.fillRect(x0, top, wd, h);
    c.font = font(11, 600);
    c.textBaseline = "middle";
    c.textAlign = "left";
    c.fillStyle = fg;
    c.fillText(text, x0 + 7 * d, top + h / 2);
  }
  function drawTimeAxis() {
    var c = bctx, d = L.dpr, y = Math.round((L.timeTop + L.timeH / 2) * d);
    c.textBaseline = "middle";
    c.textAlign = "center";
    // R6-frames: the plain ones, then the strong ones: a font is set twice, not for every label.
    for (var s = 0; s < 2; s++) for (var k = 0, set = false; k < marksX.length; k++) {
      var m = marksX[k];
      if (!m.strong === !!s) continue;
      if (!set) { set = true; c.font = font(11, s ? 600 : 0); c.fillStyle = s ? pal.ink : pal.muted; }
      c.fillText(m.text, Math.round(m.x * d), y);
    }
  }

  // ======================================================================================================================
  // 11. The overlay, legend and words for screen readers
  // ======================================================================================================================
  // The overlay holds what moves with the pointer, so a pointer move repaints only it, never the base layer.

  // R6-frames. A canvas laid over the chart costs the browser something in every frame, and its memory, also when nothing
  // is on it: it has no size and is not shown until something is drawn, and what was drawn is wiped alone (ovMark: the
  // crosshair's own places; null: anywhere). Whether an add-on or a developer's own code drew is seen by the context's
  // drawing functions, which are watched (ovInk).
  var ovInk = false, ovOn = true, ovMark = null, ovDirty = false;
  (function () {
    var names = ["fill", "stroke", "fillRect", "strokeRect", "fillText", "strokeText", "drawImage", "putImageData"];
    for (var k = 0; octx && k < names.length; k++) (function (n) {
      var f = octx[n];
      if (f) octx[n] = function () { ovInk = true; return f.apply(octx, arguments); };
    })(names[k]);
  })();
  function ovFit(cv, w, h) {
    if (cv.width !== w) cv.width = w;
    if (cv.height !== h) cv.height = h;
    cv.style.width = L.W + "px"; cv.style.height = L.H + "px";
  }
  // The overlay ready to be drawn on: as large as the chart, and empty.
  function ovReady() {
    if (cvO.width !== cvB.width || cvO.height !== cvB.height) { ovFit(cvO, cvB.width, cvB.height); ovDirty = false; }
  }
  function ovWipe() {
    var c = octx, k, m = ovMark;
    c.setTransform(1, 0, 0, 1, 0, 0);
    if (ovDirty && !m) c.clearRect(0, 0, cvO.width, cvO.height);
    else if (ovDirty) for (k = 0; k < m.length; k += 4) c.clearRect(m[k], m[k + 1], m[k + 2], m[k + 3]);
    ovDirty = false; ovMark = null;
  }
  function drawOverlay() {
    var c = octx, on1 = D.n && cross.on && cross.i >= 0 && cross.i < D.n && pal, sized = cvO.width === cvB.width && cvO.height === cvB.height, showTip = false;
    if (!c) return;
    if (!sized) { cvO.width = cvO.height = 0; ovDirty = false; if (on1 || drawings.length || draft) ovReady(); }
    ovWipe();
    ovInk = false;
    drawDrawings(c, false);
    axAll("over", c, false); // AX
    if (ovInk && !cvO.width) { ovReady(); drawDrawings(c, false); axAll("over", c, false); } // drawn on nothing: once more
    if (GL) GL.bar(); else DX.bar(); // DX
    var all = ovInk;
    ovInk = false;
    if (on1) {
      ovMark = [];
      ovCross(c, ovMark);
      ovInk = false;
      showTip = markTip(cross.i);
      if (ovInk) all = true;
    }
    if (all) ovMark = null;
    ovDirty = !!(all || on1);
    if (ovDirty !== ovOn) { ovOn = ovDirty; cvO.style.display = ovOn ? "" : "none"; }
    if (!showTip) tip.hidden = true;
  }
  // The crosshair, its tags and its dot; M takes the places drawn on (x, y, width, height of each), to be wiped.
  function ovCross(c, M) {
    var d = L.dpr, i = cross.i, w = lw1(), pw = R(L.plotW), x = Math.round(xOf(i) * d), bottom = R(L.timeTop), col = pal.cross;
    var on1 = LK.cross === "solid" ? 6 * d : LK.cross === "dot" ? w : 3 * d, gap = LK.cross === "dot" ? 3 * d : 6 * d, dash = [on1, gap - on1]; // R5-access: cross
    // Each line one dashed stroke on whole pixels: the same pixels as a rectangle for every dash, in half the time.
    function line(x0, y0, x1, y1) {
      if (gap > on1 && c.setLineDash) c.setLineDash(dash);
      c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1);
      c.lineCap = "butt"; c.lineWidth = w; c.strokeStyle = col;
      c.stroke();
      if (gap > on1 && c.setLineDash) c.setLineDash([]);
    }
    if (x >= 0 && x <= pw) {
      line(x - (w >> 1) + w / 2, 0, x - (w >> 1) + w / 2, bottom);
      M.push(x - w - 1, 0, 2 * w + 2, bottom);
    }
    // The row: at the pointer, or at the bar's close when the keyboard moves the crosshair.
    var p = cross.pane, y = cross.y;
    if (cross.src === "key" || !p) {
      p = panes[0];
      y = p && D.c[i] === D.c[i] ? Y(p, p.F.f(D.c[i])) : NaN;
    }
    if (p && y === y && y >= p.top && y <= p.top + p.h) {
      var yd0 = Math.round(y * d), th = 26 * L.tx * d;
      if (LK.cross !== "v") { line(0, yd0 - (w >> 1) + w / 2, pw, yd0 - (w >> 1) + w / 2); M.push(0, yd0 - w - 1, pw, 2 * w + 2); }
      tag(c, crossValue(p, U(p, y)), y, pal.ink, pal.bg);
      M.push(pw, Math.floor(yd0 - th), cvB.width - pw, Math.ceil(2 * th));
    }
    // A dot on the line at the bar's close.
    if (!EC_CANDLE[type()] && panes[0] && D.c[i] === D.c[i]) {
      var py = Y(panes[0], panes[0].F.f(D.c[i]));
      if (py === py && x >= 0 && x <= pw) {
        c.beginPath();
        c.arc(x, py * d, 4 * d, 0, Math.PI * 2);
        c.fillStyle = pal.accent;
        c.fill();
        c.lineWidth = 2 * d;
        c.strokeStyle = pal.bg;
        c.stroke();
        M.push(Math.floor(x - 7 * d), Math.floor((py - 7) * d), Math.ceil(14 * d), Math.ceil(14 * d) + 1);
      }
    }
    // The bar's date on the time axis, kept inside the plot.
    var tx = barDate(i), tw = (textW(tx, 11, 600) + 14) * d, bx = ecClamp(x - tw / 2, 0, Math.max(0, pw - tw));
    c.fillStyle = pal.ink;
    c.fillRect(Math.round(bx), bottom + w, Math.round(tw), L.timeH * d - w);
    c.font = font(11, 600);
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = pal.bg;
    c.fillText(tx, Math.round(bx + tw / 2), Math.round((L.timeTop + L.timeH / 2) * d));
    M.push(Math.floor(bx) - 1, bottom, Math.ceil(tw) + 3, cvB.height - bottom);
  }
  // The scale value at the crosshair, written as that pane's axis writes values (with more decimals).
  function crossValue(p, u) {
    if (p.price) return p.mode === "percent" ? ecFmtPct(u, 2, o.locale, true) : priceText(p.F.g(u));
    if (p.ind.R.vol) return ecFmtCompact(Math.max(0, u), o.locale);
    var dp = ecClamp(3 - ecExp10(Math.max(1e-12, p.max - p.min)), 0, 8);
    return ecFmtNum(u, dp, o.locale);
  }
  // The texts of the markers on bar i, in a box beside them; false when the bar has none.
  function markTip(i) {
    if (markHot) i = markHot.i; // R5-trade
    var list = markAt[i];
    if (!list || !list.length) return false;
    if (markHot) return markTipOne(markHot); // R5-trade
    var lines2 = [], k;
    for (k = 0; k < list.length; k++) if (list[k].text || list[k].price != null) {
      lines2.push((W[list[k].side] || W.note) + (ecOk(list[k].price) ? " " + priceText(list[k].price) : "") + (list[k].text ? ": " + String(list[k].text) : ""));
    }
    if (!lines2.length) return false;
    while (tip.firstChild) tip.removeChild(tip.firstChild);
    for (k = 0; k < lines2.length && k < 8; k++) mk("div", "ec-tip-row", tip).textContent = lines2[k];
    var x = xOf(i), p = panes[0], hi = D.c[i] === D.c[i] ? Y(p, p.F.f(EC_CANDLE[type()] ? ohlc().h[i] : D.c[i])) : p.top + 20;
    tip.hidden = false;
    var right = x > L.plotW * 0.6;
    tip.style.left = right ? "" : Math.round(x + 12) + "px";
    tip.style.right = right ? Math.round(L.W - x + 12) + "px" : "";
    tip.style.top = Math.round(ecClamp(hi - 40, 4, L.timeTop - 60)) + "px";
    return true;
  }

  // R5-trade: the marker under the pointer, alone and in full: its side and price, its text, its details (rows of two
  // words, as "Quantity" and "0.5") and its bar's date, beside it; and a ring round it.
  var markHot = null;
  function markTipOne(b) {
    var m = b.m, k, x = xOf(b.i), d = L.dpr, c = octx, right = x > L.plotW * 0.6;
    if (markBoxes.indexOf(b) < 0) { markHot = null; return false; }
    while (tip.firstChild) tip.removeChild(tip.firstChild);
    mk("div", "ec-tip-row ec-tip-h", tip).textContent = (W[m.side] || W.note) + (ecOk(m.price) ? " " + priceText(m.price) : "");
    if (m.text) mk("div", "ec-tip-row", tip).textContent = m.text;
    for (k = 0; k < m.detail.length; k++) { var r = mk("div", "ec-tip-row ec-tip-kv", tip); span("", r, m.detail[k][0]); span("ec-tip-v", r, m.detail[k][1]); }
    mk("div", "ec-tip-row ec-tip-d", tip).textContent = barDate(b.i, true);
    tip.hidden = false;
    tip.style.left = right ? "" : Math.round(x + 14) + "px";
    tip.style.right = right ? Math.round(L.W - x + 14) + "px" : "";
    tip.style.top = Math.round(ecClamp((b.y0 + b.y1) / 2 - 24, 4, Math.max(4, L.timeTop - (tip.offsetHeight || 60) - 4))) + "px";
    c.beginPath();
    c.arc(x * d, (m.side === "buy" ? b.y0 + 6 : b.y0 + 5) * d, 10 * d, 0, Math.PI * 2);
    c.lineWidth = 1.5 * d; c.strokeStyle = pal.ink; c.stroke();
    return true;
  }
  function markOut(b) { return b ? { id: b.m.id, t: b.m.t, side: b.m.side, price: ecOk(b.m.price) ? b.m.price : null, text: b.m.text, index: b.i } : null; }
  // Takes note of the marker under a mouse pointer (null: none) and tells the page ("marker").
  function markHover(pt, z) {
    var b = null, bd = 9;
    if (pt && z && z.k === "plot" && z.p.price && !tool && !pick) for (var k = 0; k < markBoxes.length; k++) {
      var q = markBoxes[k], dx = Math.abs(xOf(q.i) - pt.x);
      if (dx <= bd && pt.y >= q.y0 - 3 && pt.y <= q.y1 + 3) { bd = dx; b = q; }
    }
    if ((b ? b.m : null) === (markHot ? markHot.m : null)) { if (b) markHot = b; return !!b; }
    markHot = b;
    want(EC_FLAGS.over);
    emit("marker", markOut(b));
    return !!b;
  }

  // ---- legend ----
  // One box at the top left of each pane: the market, the bar's date and prices, the change and volume; then each
  // indicator in its colour. It shows the bar under the crosshair, or the last bar.
  var LG = [], lgOpen = null;
  function span(cls, parent, text) { var s = mk("span", cls, parent); if (text != null) s.textContent = text; return s; }
  function indName(it) {
    var s = it.spec, ps = [];
    if (s.label != null) return String(s.label); // R5-ext: an add-on's series or a developer's indicator names itself
    if (s.type === "formula") return (s.name || W.fxShort) + (it.R && it.R.err ? " " + EC_DASH + " " + W.fxBroken : ""); // r4-formula
    var named = axFirst("indName", it); // R5-studies: the source and the named settings are an add-on's to word
    if (named) return named;
    for (var p in EC_IND[s.type].p) ps.push(s[p]);
    for (var k = 0; k < ps.length; k++) ps[k] = ecFmtNum(ps[k], ecDecimalsOf(ps[k]), o.locale);
    return W[s.type + "S"] + (ps.length ? " " + ps.join(" ") : "");
  }
  function buildLegends() {
    // R5-studies: the legend is drawn again whenever the indicators or the data change (a live bar too), so a name in
    // it that had the keyboard's focus gets it back (lgFocus: the indicator's id, which an add-on puts on its button).
    var lgAct = doc.activeElement, lgFocus = lgAct && lgAct.getAttribute && lgWrap.contains && lgWrap.contains(lgAct) ? lgAct.getAttribute("data-ec-lg") : null;
    while (lgWrap.firstChild) lgWrap.removeChild(lgWrap.firstChild);
    LG = [];
    var lgLive = false; // R5-studies
    for (var ax = 0; AX && ax < AX.length; ax++) if (AX[ax].legendItem) lgLive = true;
    attr(lgWrap, "aria-hidden", lgLive ? null : "true");
    for (var k = 0; k < panes.length; k++) {
      var p = panes[k], box = mk("div", "ec-legend", lgWrap), g = { p: p, box: box, vals: [] }, row = mk("div", "ec-lg-row" + (p.price ? " ec-lg-main" : ""), box), j;
      if (p.price) {
        g.name = span("ec-lg-name", row, o.legendName === false ? "" : o.name || W.chart); // R5-share: a shared picture has the name over it
        g.date = span("ec-lg-date", row);
        if (ivShown()) span("ec-lg-ty", row, eciName(ivShown(), W) + (fromCloses() ? " \u00b7 " + ivClosesText() : "")); // R5-data
        TY.legend(row); // TY
        if (EC_CANDLE[type()]) {
          g.ohlc = [];
          var ks = ["o", "h", "l", "c"];
          for (j = 0; j < 4; j++) { var it2 = mk("span", "ec-lg-it", row); span("ec-lg-k", it2, W[ks[j]]); g.ohlc.push(span("ec-lg-v", it2)); }
        } else g.val = span("ec-lg-v ec-lg-big", row);
        g.chg = span("ec-lg-v ec-lg-chg", row);
        g.since = span("ec-lg-k ec-lg-since", row); // over what time the change is, where the page says (o.change)
        if (D.hasVol && o.volume !== false) { var iv = mk("span", "ec-lg-it ec-lg-vol", row); span("ec-lg-k", iv, W.volS); g.vol = span("ec-lg-v", iv); }
        g.box = box;
        // The overlays and the compare lines share a second row, which wraps when narrow: the legend stays short.
        // R5-studies: the hidden indicators follow them, by name alone; an add-on may give each a row of buttons
        // (its legendItem hook), and the whole legend is then no longer kept from screen readers, only its figures.
        var r2 = null;
        if (lgLive) attr(row, "aria-hidden", "true");
        for (j = 0; j < inds.length; j++) if (!inds[j].own) {
          var it = inds[j], vs = [], gi = mk("span", "ec-lg-it" + (it.off ? " ec-lg-off" : ""), r2 || (r2 = mk("div", "ec-lg-row", box)));
          span("ec-lg-k", gi, indName(it));
          var at = [];
          for (var q = 0; q < it.R.lines.length; q++) if (!it.R.lines[q].nolg) { var sv = span("ec-lg-v", gi); sv.style.color = indColor(it, q); vs.push(sv); at.push(q); }
          if (it.R.hist) vs.push(span("ec-lg-v", gi));
          var tx = it.R.text ? span("ec-lg-v ec-lg-tx", gi) : null;
          g.vals.push({ it: it, spans: vs, at: at, tx: tx });
          axAll("legendItem", gi, it, p);
        }
        // Many of them would cover the prices: they are then put away behind a button that says how many there are (on a
        // phone from three on, elsewhere from nine), until the reader opens them; what they chose stays.
        if (lgLive && r2 && g.vals.length > 2) {
          var put1 = lgOpen === null ? g.vals.length > (L.narrow ? 2 : 8) : !lgOpen;
          if (lgOpen !== null || put1 || L.narrow) {
            var lgB1 = mk("button", "ec-lg-more");
            lgB1.type = "button";
            lgB1.textContent = W.indicators + " " + ecFmtNum(g.vals.length, 0, o.locale);
            icon("caret", lgB1);
            attr(lgB1, "aria-expanded", put1 ? "false" : "true");
            attr(lgB1, "data-ec-lg", "#all");
            on(lgB1, "pointerdown", function (e) { if (e.stopPropagation) e.stopPropagation(); });
            on(lgB1, "click", function () { lgOpen = put1; buildLegends(); afterChange(); });
            r2.insertBefore(lgB1, r2.firstChild);
            r2.className += put1 ? " ec-lg-put" : "";
          }
        }
        g.cmp = [];
        if (scaleMode() === "percent") for (j = 0; j < cmp.length; j++) {
          var gc = mk("span", "ec-lg-it ec-lg-cmp", r2 || (r2 = mk("div", "ec-lg-row", box))), nm = span("ec-lg-k", gc, cmp[j].name), cv = span("ec-lg-v", gc);
          nm.style.color = cmpColor(j);
          if (lgLive) attr(gc, "aria-hidden", "true");
          g.cmp.push(cv);
        }
      } else {
        var gp = mk("span", "ec-lg-it", row);
        span("ec-lg-k", gp, p.ind.R.vol ? W.volS : indName(p.ind));
        var ss = [], at2 = [];
        if (p.ind.R.vol) ss.push(span("ec-lg-v", gp));
        for (j = 0; j < p.ind.R.lines.length; j++) if (!p.ind.R.lines[j].nolg) { var s2 = span("ec-lg-v", gp); s2.style.color = indColor(p.ind, j); ss.push(s2); at2.push(j); }
        if (p.ind.R.hist) ss.push(span("ec-lg-v", gp));
        g.vals.push({ it: p.ind, spans: ss, at: at2, tx: p.ind.R.text ? span("ec-lg-v ec-lg-tx", gp) : null });
        axAll("legendItem", gp, p.ind, p);
      }
      LG.push(g);
    }
    if (lgFocus && lgWrap.querySelectorAll) {
      var lgB = lgWrap.querySelectorAll("[data-ec-lg]");
      for (k = 0; k < lgB.length; k++) if (lgB[k].getAttribute("data-ec-lg") === lgFocus && lgB[k].focus) { lgB[k].focus(); break; }
    }
    placeLegends();
  }
  function placeLegends() {
    for (var k = 0; k < LG.length; k++) {
      LG[k].box.hidden = !!LG[k].p.off; // R5-studies
      LG[k].box.style.top = Math.round(LG[k].p.top + (LG[k].p.price ? 6 : 4)) + "px";
      LG[k].box.style.maxWidth = Math.max(80, Math.round((L.plotW || L.W - L.axisW) - 16)) + "px";
    }
    legendHeights();
  }
  // How tall each pane's legend is, so its scale keeps the data out from under it: measured where the page lays it
  // out, else counted in rows.
  function legendHeights() {
    for (var k = 0; k < LG.length; k++) {
      var b = LG[k].box, rows = b.childNodes.length, est = rows * 17 + (rows > 1 ? 2 : 0);
      var h = b.getBoundingClientRect && doc.body && doc.body.contains && doc.body.contains(b) ? b.getBoundingClientRect().height : 0;
      if (o.legendName === false) h = Math.max(h, est); // R5-share: a picture is drawn at once, before its rows have their words
      LG[k].h = (k ? 4 : 6) + (h > 0 && h < 400 && !lgWrap.hidden ? h : est);
    }
  }
  function legendH(p) { for (var k = 0; k < LG.length; k++) if (LG[k].p === p) return LG[k].h || 0; return 0; }
  function setDir(s, up) {
    if (s.ecDir === up) return;
    s.ecDir = up;
    s.className = s.className.replace(/ ?ec-(up|down)/g, "") + (up === null ? "" : up ? " ec-up" : " ec-down");
  }
  // Writes only what changed: the page is not laid out again for figures that stay, and a live tick changes few.
  function put(e, t) { t = String(t); if (e.ecT !== t) { e.ecT = t; e.textContent = t; } }
  function volText(i) { var v = D.v[i] === D.v[i] ? ecFmtCompact(D.v[i], o.locale) : EC_DASH; return volIsCut(i) ? ecFill(W.rfCut, { v: v }) : v; } // R6-faults
  function updateLegend() {
    if (!LG.length) return;
    var i = cross.on && cross.i >= 0 && cross.i < D.n ? cross.i : lastIndex(), g = LG[0], k, j;
    lgWrap.hidden = i < 0;
    if (i < 0) return;
    if (g.box && g.at !== cross.on) { g.at = cross.on; g.box.classList[cross.on ? "add" : "remove"]("ec-lg-at"); }
    var S = EC_CANDLE[type()] ? ohlc() : null, c = D.c[i], pc = i > 0 ? D.c[i - 1] : NaN, up = S ? S.c[i] >= S.o[i] : pc === pc ? c >= pc : null;
    if (g.date) put(g.date, barDate(i));
    if (g.ohlc) {
      var vals = [S.o[i], S.h[i], S.l[i], S.c[i]];
      for (k = 0; k < 4; k++) { put(g.ohlc[k], priceText(vals[k])); setDir(g.ohlc[k], up); }
    }
    if (g.val) { put(g.val, priceText(c)); setDir(g.val, null); }
    if (g.chg) {
      var CG = chgAt(i);
      put(g.chg, CG ? chgText(CG.v, priceDp(c), c) + " (" + pctText(CG.p) + ")" : "");
      if (CG) setDir(g.chg, CG.v >= 0);
      put(g.since, CG ? CG.l : "");
    }
    if (g.vol) put(g.vol, volText(i));
    if (g.cmp) for (k = 0; k < g.cmp.length; k++) {
      var C = cmp[k], v = C.a ? C.a[i] : NaN;
      put(g.cmp[k], v === v && C.base === C.base ? ecFmtPct((v / C.base - 1) * 100, 2, o.locale, true) : EC_DASH);
    }
    for (k = 0; k < LG.length; k++) {
      var gg = LG[k];
      for (j = 0; j < gg.vals.length; j++) {
        var it = gg.vals[j].it, sp = gg.vals[j].spans, at = gg.vals[j].at, RR = it.R, q = 0;
        if (RR.vol) { put(sp[q++], volText(i)); continue; }
        for (var m = 0; m < at.length; m++) put(sp[q++], indText(it, RR.lines[at[m]].a[i]));
        if (gg.vals[j].tx) put(gg.vals[j].tx, RR.text(i, it, W, indTextOf(it)) || ""); // R5-studies: words in place of figures
        if (RR.hist) { put(sp[q], indText(it, RR.hist[i])); setDir(sp[q], RR.hist[i] === RR.hist[i] ? RR.hist[i] >= 0 : null); }
      }
    }
  }
  // The change shown at bar i: { v in price, p in per cent, l over what time, in words ("" from bar to bar) }, or null.
  // The last bar's is the page's own where it gives one (o.change: { pct, value?, label? }), so that a chart says what the
  // page beside it says; false where the last bar and the one before come from two sources, whose difference means nothing.
  function chgAt(i) {
    var c = D.c[i], pc = i > 0 ? D.c[i - 1] : NaN, x = o.change;
    if (c !== c || i < 0) return null;
    if (x != null && !rp && i === lastIndex()) {
      if (!x || typeof x.pct !== "number" || x.pct !== x.pct || x.pct <= -100) return null;
      return { v: typeof x.value === "number" && x.value === x.value ? x.value : c - c / (1 + x.pct / 100), p: x.pct, l: x.label ? String(x.label) : "" };
    }
    return pc === pc && pc !== 0 ? { v: c - pc, p: (c - pc) / pc * 100, l: "" } : null;
  }
  // The figures at bar i, for the "crosshair" event and the announcement.
  function valuesAt(i) {
    if (i < 0 || i >= D.n) return null;
    var out = { i: i, t: D.t[i], o: D.o[i], h: D.h[i], l: D.l[i], c: D.c[i], v: D.v[i], ind: {}, markers: markAt[i] || [] }, k, j;
    var CG = chgAt(i);
    out.change = CG ? CG.v : NaN;
    out.pct = CG ? CG.p : NaN;
    for (k = 0; k < inds.length; k++) {
      var RR = inds[k].R, v = {};
      for (j = 0; j < RR.lines.length; j++) v[RR.lines[j].name || "value"] = RR.lines[j].a[i];
      if (RR.hist) v.hist = RR.hist[i];
      out.ind[inds[k].spec.id] = RR.lines.length === 1 && !RR.hist ? RR.lines[0].a[i] : v;
    }
    return out;
  }

  // ---- for screen readers ----
  function chartName() { return o.name || W.chart; }
  function updateLabels() {
    var label = o.title || ecFill(W.figure, { name: chartName(), kind: W[type()] });
    attr(root, "aria-label", label);
    attr(stage, "aria-label", label);
    attr(stage, "aria-roledescription", W.role);
    keysEl.textContent = W.keys;
    TY.labels(); // TY
  }
  // What the chart shows, in words: the period in view, its first and last price, the change, the high and the low.
  function summaryText() {
    if (o.summary) return String(o.summary);
    if (!D.n) return ecFill(W.summaryEmpty, { name: chartName() });
    var a = L.i1 >= L.i0 ? L.i0 : 0, b = L.i1 >= L.i0 ? L.i1 : D.n - 1, i, f = -1, z = -1, hi = -1, lo = -1, H = D.hasOHLC || fromCloses() ? D.h : D.c, Lw = D.hasOHLC || fromCloses() ? D.l : D.c;
    for (i = a; i <= b; i++) {
      if (D.c[i] !== D.c[i]) continue;
      if (f < 0) f = i;
      z = i;
      if (hi < 0 || H[i] > H[hi]) hi = i;
      if (lo < 0 || Lw[i] < Lw[lo]) lo = i;
    }
    if (f < 0) return ecFill(W.summaryEmpty, { name: chartName() });
    var dv = D.c[z] - D.c[f];
    // R5-data: how much time a bar covers, and candles that are made from closes.
    return (ivShown() ? ivSumText() + " " : "") + ecFill(W.summary, {
      name: chartName(), from: barDate(f, true), to: barDate(z, true), first: moneyText(D.c[f]), last: moneyText(D.c[z]),
      change: chgText(dv, priceDp(D.c[z]), D.c[z]), pct: pctText(D.c[f] ? dv / D.c[f] * 100 : NaN),
      high: moneyText(H[hi]), highDate: barDate(hi, true), low: moneyText(Lw[lo]), lowDate: barDate(lo, true)
    });
  }
  // Says the bar under the keyboard's crosshair through the polite live region.
  function announce(text) {
    if (text === live.textContent) text += "\u00a0";
    live.textContent = text;
  }
  function sayBar(i) {
    if (i < 0 || i >= D.n) return;
    var s, k, date = barDate(i, true);
    if (D.c[i] !== D.c[i]) s = date + ": " + EC_DASH;
    else if (D.hasOHLC || fromCloses()) s = ecFill(W.sayBar, { date: date, o: moneyText(D.o[i]), h: moneyText(D.h[i]), l: moneyText(D.l[i]), c: moneyText(D.c[i]) });
    else s = ecFill(W.sayLine, { date: date, c: moneyText(D.c[i]) });
    var CG = chgAt(i);
    if (CG) s += " " + ecFill(W.sayChange, { change: chgText(CG.v, priceDp(D.c[i]), D.c[i]), pct: pctText(CG.p) + (CG.l ? ", " + CG.l : "") });
    if (D.hasVol && D.v[i] === D.v[i]) s += " " + ecFill(W.sayVol, { v: ecFmtCompact(D.v[i], o.locale) });
    for (k = 0; k < inds.length; k++) {
      var RR = inds[k].R;
      // R5-studies: an indicator that speaks in words (a candlestick pattern's name) is read in words.
      if (RR.text) { var tx = RR.vp ? "" : RR.text(i, inds[k], W, indTextOf(inds[k])); if (tx) s += " " + indName(inds[k]) + ": " + tx + "."; if (!RR.both) continue; }
      if (!RR.lines.length) continue;
      var v = RR.lines[0].a[i];
      if (v === v) s += " " + indName(inds[k]) + ": " + indText(inds[k], v) + ".";
    }
    var ms = markAt[i] || [];
    for (k = 0; k < ms.length; k++) s += " " + ecFill(W.sayMark, { side: W[ms[k].side] || W.note, text: (ecOk(ms[k].price) ? moneyText(ms[k].price) + " " : "") + (ms[k].text || "") });
    var more = []; axAll("say", i, more); if (more.length) s += " " + more.join(" "); // R5-trade: an add-on's own words about the bar
    announce(s);
  }
  var lastRange = "";
  function rangeChanged() {
    if (!D.n || L.i1 < L.i0) return;
    var key = D.t[L.i0] + ":" + D.t[L.i1];
    if (key === lastRange) return;
    lastRange = key;
    var rg = { from: D.t[L.i0], to: D.t[L.i1] };
    // A span another chart set through ecSync says so, so that it goes no further.
    if (rangeBy === "sync") rg.sync = true;
    rangeBy = "";
    emit("range", rg);
    clearTimeout(sumTimer);
    sumTimer = setTimeout(function () { if (dead) return; sumEl.textContent = summaryText(); if (tblOn) renderTable(); }, 250);
  }

  // ======================================================================================================================
  // 12. Pointer, touch, wheel and keyboard
  // ======================================================================================================================
  // Mouse: drag the plot to scroll (and up and down when the scale is set by hand), the price axis to stretch the scale,
  // the time axis to zoom; the wheel zooms round the pointer; a sideways wheel scrolls; double-click resets.
  // Touch: the page keeps vertical scrolling (touch-action: pan-y, and a drag that starts upright is left to the page);
  // a sideways drag scrolls the chart; two fingers pinch and scroll; a long press shows the crosshair, a drag then moves
  // it, and a tap hides it; a double tap resets (see "touch" below).

  var pd = null, touches = {}, tp = null, pinch = null, longT = 0, tblOn = false;
  function local(e) {
    var r = stage.getBoundingClientRect ? stage.getBoundingClientRect() : { left: 0, top: 0 };
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function paneAt(y) { for (var k = 0; k < panes.length; k++) if (y >= panes[k].top && y < panes[k].top + panes[k].h) return panes[k]; return null; }
  function zoneAt(pt) {
    if (pt.x < 0 || pt.y < 0 || pt.x > L.W || pt.y > L.H) return null;
    if (pt.y >= L.timeTop) return { k: "time", p: null };
    var p = paneAt(pt.y);
    return p ? { k: pt.x >= L.plotW ? "axis" : "plot", p: p } : null;
  }
  function setCross(i, y, p, src) {
    if (!D.n) return;
    i = ecClamp(i, 0, D.n - 1);
    cross.on = true; cross.i = i; cross.y = y; cross.pane = p; cross.src = src;
    want(EC_FLAGS.over | EC_FLAGS.legend);
    if (i !== lastCross) { lastCross = i; emit("crosshair", i, valuesAt(i)); }
  }
  function hideCross() {
    if (!cross.on) return;
    cross.on = false;
    markHover(null); // R5-trade
    tip.hidden = true;
    want(EC_FLAGS.over | EC_FLAGS.legend);
    if (lastCross !== -1) { lastCross = -1; emit("crosshair", -1, null); }
  }
  function crossAt(pt, src) {
    var z = zoneAt(pt);
    if (!z || z.k !== "plot") { if (src !== "touch") hideCross(); return; }
    setCross(idxAt(pt.x), pt.y, z.p, src);
  }
  function capture(e) { try { if (stage.setPointerCapture) stage.setPointerCapture(e.pointerId); } catch (x) { /* the pointer is gone */ } }
  var press = ecmPress(on, stage, capture); // a press on the mark or another link on the chart
  function cursor(k) {
    stage.classList.remove("ec-grab", "ec-grabbing", "ec-ns", "ec-ew", "ec-cross", "ec-move", "ec-evt-on");
    if (k) stage.classList.add(k);
  }
  function samplesPush(S, x) { var t = ecNow(); S.push([t, x]); while (S.length > 2 && t - S[0][0] > 100) S.shift(); }
  function velocity(S) {
    if (S.length < 2) return 0;
    var a = S[0], b = S[S.length - 1], dt = b[0] - a[0];
    if (ecNow() - b[0] > 80 || dt <= 0) return 0;
    return (b[1] - a[1]) / dt;
  }
  // Scrolls the view by dx pixels from the view it had at the start of a drag.
  function panFrom(v0, dx) { var sp = L.plotW / (v0.to - v0.from); setView(v0.from - dx / sp, v0.to - dx / sp); }
  // Zooms by factor (above 1 shows more bars) keeping the bar at pixel x where it is.
  function zoomAt(factor, x) {
    var w = view.to - view.from, a = view.from + ecClamp(x, 0, L.plotW) / L.sp, nw = w * factor;
    var minW = Math.max(2, o.minBars), maxW = D.n + roomRight() + 3;
    nw = ecClamp(nw, minW, Math.max(minW, maxW));
    var f = nw / w;
    setView(a - (a - view.from) * f, a + (view.to - a) * f);
  }
  function stretch(p, p0min, p0max, dy) {
    var f = Math.exp(dy * 0.006), mid = (p0min + p0max) / 2, half = (p0max - p0min) / 2 * f;
    p.auto = false;
    p.min = mid - half; p.max = mid + half;
    fitRange(p);
    want(EC_FLAGS.base);
    refreshToolbar();
  }

  // R6-faults: the mouse events that some browsers make up after a tap (WebKit on a Linux tablet) are not a mouse: without
  // this they brought back the crosshair that the tap had hidden, and put a drawing's second point on its first.
  // They come at the very point of the tap.
  function ghost(e) { return e.pointerType === "mouse" && ecNow() - touchAt < 700 && !pd && Math.abs(e.clientX - touchX) < 2 && Math.abs(e.clientY - touchY) < 2; }
  function onDown(e) {
    if (ghost(e)) return;
    if (!D.n || dead) return;
    stopAnim();
    var pt = local(e), z = zoneAt(pt);
    if (e.pointerType === "touch") { touchDown(e, pt, z); return; }
    if (e.button !== 0) return;
    closeMenu(false);
    if (axDown(pt, z, e, false)) return; // AX
    // What lies under a link is not taken up by a click on the link, unless a tool is at work.
    if ((tool || pick || noteEd || !ecmLinkAt(stage, e)) && drawDown(pt, z, e)) return;
    if (!z) return;
    press(1, e);
    pd = { id: e.pointerId, k: z.k, p: z.p, x0: pt.x, y0: pt.y, v0: { from: view.from, to: view.to }, min: z.p ? z.p.min : 0, max: z.p ? z.p.max : 0, moved: false, S: [] };
    samplesPush(pd.S, pt.x);
    if (z.k === "plot") cursor("ec-grabbing");
  }
  function onMove(e) {
    if (dead) return;
    var pt = local(e);
    if (e.pointerType === "touch") { touchMove(e, pt); return; }
    if (ghost(e)) return;
    if (axMove(pt, e)) return; // AX
    if (drawMove(pt)) return;
    if (pd && pd.id === e.pointerId) { dragTo(pd, pt); if (pd.moved) press(2, e); return; }
    if (overTip(pt)) return; // R5-access
    var z = zoneAt(pt);
    var axc = pd || tool ? "" : axFirst("hover", pt, z); // AX
    if (markHover(pt, z) && !axc) axc = "ec-cross"; // R5-trade
    cursor(axc ? axc : !z ? "" : z.k === "axis" ? "ec-ns" : z.k === "time" ? "ec-ew" : drawHover(pt) ? "ec-move" : z.k === "plot" && !tool && !pick && lineAt(pt, false) ? "ec-ns" : "ec-cross");
    crossAt(pt, "mouse");
  }
  // R5-access: a marker's note stays while the pointer is on it, or on its way there from the marker (WCAG 1.4.13).
  function overTip(pt) {
    if (tip.hidden || !tip.offsetWidth) return false;
    var x = tip.offsetLeft, y = tip.offsetTop, w = tip.offsetWidth, h = tip.offsetHeight;
    return pt.x >= x - 14 && pt.x <= x + w + 14 && pt.y >= y && pt.y <= y + h;
  }
  function dragTo(g, pt) {
    var dx = pt.x - g.x0, dy = pt.y - g.y0;
    if (Math.abs(dx) + Math.abs(dy) > 2) g.moved = true;
    if (g.k === "plot") {
      samplesPush(g.S, pt.x);
      panFrom(g.v0, dx);
      if (!g.p.auto) { var du = dy / g.p.h * (g.max - g.min); g.p.min = g.min + du; g.p.max = g.max + du; fitRange(g.p); want(EC_FLAGS.base); }
      if (g.src !== "touch") crossAt(pt, "mouse");
    } else if (g.k === "axis") stretch(g.p, g.min, g.max, dy);
    else if (g.k === "time") {
      var w0 = g.v0.to - g.v0.from, w = w0 * Math.exp(-dx * 0.005);
      setView(g.v0.to - w, g.v0.to);
    }
  }
  function onUp(e) {
    if (dead) return;
    if (e.pointerType === "touch") { touchUp(e, false); return; }
    if (axUp(local(e), e, false)) return; // AX
    if (drawUp(local(e))) return;
    if (!pd || pd.id !== e.pointerId) return;
    var g = pd;
    pd = null;
    cursor("ec-cross");
    if (press(0)) return; // a click on a link is the link's
    if (!g.moved) axAll("tap", local(e), zoneAt(local(e)), false); // R5-access: a click that dragged nothing
    if (g.k === "plot" && g.moved) fling(velocity(g.S));
    if (g.k === "axis" && g.moved) emit("panes"); // R5-share
    if (g.k === "plot" && !g.moved && markHot) emit("markerclick", markOut(markHot)); // R5-trade
  }
  function onCancel(e) {
    if (e.pointerType === "touch") { touchUp(e, true); return; }
    axUp(local(e), e, true); // AX
    pd = null;
    press(0);
  }
  function onLeave(e) {
    if (e.pointerType !== "touch" && press(0)) pd = null;
    if (e.pointerType === "touch" || pd) return;
    hideCross();
  }
  function onDbl(e) {
    // A double tap was already handled by the touch code (some phones send a double click as well).
    if (!D.n || ecNow() - dblTouchAt < 700) return;
    var lp = local(e); dblIn(zoneAt(lp), lp);
  }
  function dblIn(z, pt) {
    if (!z || !D.n) return;
    if (z.k === "axis") { z.p.auto = true; want(EC_FLAGS.base); refreshToolbar(); }
    else if (z.k === "time") homeView(true);
    else if (pt && drawDbl(pt)) return;
    else if (!drawSel) reset();
  }

  // ---- touch ----
  // One finger: a drag more sideways than upright scrolls the chart, and carries on for a moment when it is let go
  // (not when the reader asks for less motion); an upright one is the page's, so the page never gets stuck under the
  // chart. A finger held still for EC_TOUCH.longMs shows the crosshair, which then follows it every way (the page does
  // not scroll meanwhile) and stays when it is lifted, until a tap. With the crosshair shown, a sideways drag moves it
  // and an upright one scrolls the page. A tap on a marker shows its note; any other tap only says, now and then, how
  // to see the prices. A double tap resets the view (as a double click does). Two fingers: pinch to zoom round their
  // midpoint, moving them together scrolls; when one is lifted the other carries on as a drag.
  var lastTap = null, tapHintT = 0, tapHints = 0, dblTouchAt = -1e9, touchAt = -1e9, touchX = 0, touchY = 0;
  function later(f, ms) { return win.setTimeout ? win.setTimeout(f, ms) : setTimeout(f, ms); }
  function unlater(k) { if (win.clearTimeout) win.clearTimeout(k); else clearTimeout(k); }
  function touchCount() { var n = 0; for (var k in touches) n++; return n; }
  function newTp(id, pt, z, mode) {
    var p = z && z.p ? z.p : panes[0] || null;
    return { id: id, x0: pt.x, y0: pt.y, x: pt.x, y: pt.y, t0: ecNow(), mode: mode, v0: { from: view.from, to: view.to }, S: [], z: z, p: p, min: p ? p.min : 0, max: p ? p.max : 0, src: "touch" };
  }
  function touchDown(e, pt, z) {
    touches[e.pointerId] = pt;
    touchAt = ecNow();
    if (markHot) { markHot = null; want(EC_FLAGS.over); emit("marker", null); } // R6-faults
    var n = touchCount();
    unlater(longT);
    if (n === 2) {
      var ids = [], k;
      for (k in touches) ids.push(k);
      if (dragD) dragBack(); // R8-faults
      pinch = { ia: ids[0], ib: ids[1], a0: touches[ids[0]], b0: touches[ids[1]], v0: { from: view.from, to: view.to } };
      tp = null;
      lastTap = null;
      unlater(tapHintT);
      capture(e);
      return;
    }
    if (n > 2) return;
    if (axDown(pt, z, e, true)) { tp = null; return; } // AX
    if (drawDown(pt, z, e)) { tp = null; return; }
    tp = newTp(e.pointerId, pt, z, null);
    tp.cx = e.clientX; tp.cy = e.clientY; // R6-faults
    samplesPush(tp.S, pt.x);
    var mine = tp;
    // The timer is the measure: Firefox lets one in fifteen go off a millisecond early by its own clock, and a hold held to the clock was then lost.
    if (z && (z.k === "plot" || z.k === "axis")) longT = later(function () {
      if (dead || !tp || tp !== mine || tp.mode) return;
      // R6-faults: held on the price axis, the finger stretches the scale; without the hold it scrolls the page, as anywhere.
      if (tp.z.k === "axis") { tp.mode = "axis"; tp.min = tp.p.min; tp.max = tp.p.max; tp.y0 = tp.y; lastTap = null; flashHint(W.rfAxis); return; }
      tp.mode = "cross";
      lastTap = null;
      unlater(tapHintT);
      setCross(idxAt(tp.x), tp.y, tp.p, "touch");
    }, EC_TOUCH.longMs);
  }
  function touchMove(e, pt) {
    if (!(e.pointerId in touches)) return;
    touches[e.pointerId] = pt;
    if (axMove(pt, e)) return; // AX
    if (drawMove(pt)) return;
    if (pinch) {
      var A = touches[pinch.ia], B = touches[pinch.ib];
      if (!A || !B) return;
      var v = ecPinchView(pinch.v0, pinch.a0, pinch.b0, A, B, L.plotW, Math.max(2, o.minBars), D.n + roomRight() + 3);
      setView(v[0], v[1]);
      return;
    }
    if (!tp || tp.id !== e.pointerId) return;
    tp.x = pt.x; tp.y = pt.y;
    var dx = pt.x - tp.x0, dy = pt.y - tp.y0;
    if (!tp.mode) {
      // R6-faults: on the screen, not on the chart: once the page scrolls the chart moves with the finger, and an upright
      // scroll looked like a sideways drag of a few pixels.
      var z = tp.z, ax = ecGestureAxis(tp.cx === undefined ? dx : e.clientX - tp.cx, tp.cy === undefined ? dy : e.clientY - tp.cy);
      if (ax) {
        if (cross.on && cross.src === "touch" && z && z.k === "plot") tp.mode = ax === "h" ? "cross" : "scroll";
        else if (ax === "h") tp.mode = z && z.k === "time" ? "time" : "pan";
        else tp.mode = "scroll";
        if (tp.mode === "scroll" && drawSel) dSelect(null); // R8-faults: while a drawing is selected the chart keeps every touch; the next one scrolls the page
        unlater(longT);
        if (tp.mode !== "scroll") capture(e);
      }
    }
    if (tp.mode === "cross") crossAt(pt, "touch");
    else if (tp.mode === "pan") dragTo({ k: "plot", p: tp.p, x0: tp.x0, y0: tp.y0, v0: tp.v0, min: tp.min, max: tp.max, S: tp.S, src: "touch" }, { x: pt.x, y: tp.y0 });
    else if (tp.mode === "axis") dragTo({ k: "axis", p: tp.p, x0: tp.x0, y0: tp.y0, min: tp.min, max: tp.max }, pt);
    else if (tp.mode === "time") dragTo({ k: "time", p: null, x0: tp.x0, y0: tp.y0, v0: tp.v0, min: 0, max: 0, S: [] }, pt);
  }
  function touchUp(e, cancelled) {
    delete touches[e.pointerId];
    touchAt = ecNow(); touchX = e.clientX; touchY = e.clientY; // R6-faults
    unlater(longT);
    if (axUp(local(e), e, cancelled)) return; // AX
    var held = dragD && !dragD.moved && !cancelled; // R8-faults
    if (drawUp(local(e))) { if (held) { held = local(e); tapAt(held, { z: zoneAt(held) }, ecNow()); } return; }
    if (pinch) {
      if (touchCount() < 2) {
        pinch = null;
        tp = null;
        // The finger still down carries on as a sideways drag from where it is now.
        for (var k in touches) if (!cancelled) { tp = newTp(+k, touches[k], zoneAt(touches[k]), "pan"); samplesPush(tp.S, touches[k].x); }
      }
      return;
    }
    if (!tp || tp.id !== e.pointerId) return;
    var g = tp, pt = local(e), t = ecNow();
    tp = null;
    if (cancelled) return;
    if (!g.mode && t - g.t0 < EC_TOUCH.tapMs && Math.abs(pt.x - g.x0) < EC_TOUCH.tapMove && Math.abs(pt.y - g.y0) < EC_TOUCH.tapMove) tapAt(pt, g, t);
    else if (g.mode === "pan") fling(velocity(g.S));
    else if (g.mode === "axis") emit("panes");
  }
  function tapAt(pt, g, t) {
    var cur = { t: t, x: pt.x, y: pt.y };
    unlater(tapHintT);
    if (ecIsDoubleTap(lastTap, cur)) {
      lastTap = null;
      dblTouchAt = t;
      hideCross();
      dblIn(zoneAt(pt), pt);
      return;
    }
    lastTap = cur;
    if (drawings.length && g.z && g.z.k === "plot" && !pick && tapTake(pt)) { if (cross.src === "touch") hideCross(); return; } // R8-faults
    if (cross.on && cross.src === "touch") { hideCross(); return; }
    var z = g.z;
    if (z) axAll("tap", pt, z, true); // R5-access
    if (!z || z.k !== "plot") return;
    var mi = markHit(pt);
    if (mi >= 0) {
      // R6-faults: the whole note, as under a mouse, and the events a page listens for.
      setCross(mi, pt.y, z.p, "touch");
      for (var q = 0; q < markBoxes.length; q++) if (markBoxes[q].i === mi && (!markHot || Math.abs(markBoxes[q].y0 - pt.y) < Math.abs(markHot.y0 - pt.y))) markHot = markBoxes[q];
      if (markHot) { emit("marker", markOut(markHot)); emit("markerclick", markOut(markHot)); }
      return;
    }
    if (tapHints < 2) tapHintT = later(function () { if (dead || cross.on) return; tapHints++; flashHint(W.touchHint); }, EC_TOUCH.dblMs + 20);
  }
  // The bar of the marker under a finger at pt, or -1 (generously: a finger is wider than a pointer; the nearest wins).
  function markHit(pt) {
    var best = -1, bd = Infinity;
    for (var k = 0; k < markBoxes.length; k++) {
      var b = markBoxes[k], dx = Math.abs(xOf(b.i) - pt.x);
      if (dx <= Math.max(14, L.sp / 2) && pt.y >= b.y0 - 10 && pt.y <= b.y1 + 10 && dx < bd) { bd = dx; best = b.i; }
    }
    return best;
  }
  // R6-faults: a drawing, its end or a price line taken hold of too: an upright drag of one scrolled the page under it.
  // A touch on the chart that turns into a drag the chart keeps (a pinch, a scroll, the long press's crosshair) holds
  // the page still; any other is left to the page. The page's scrolling only starts after a touch event no one held.
  on(stage, "touchmove", function (e) {
    if (axDrag || pinch || dragD || lineDrag || draft || (tp && (tp.mode === "cross" || tp.mode === "pan" || tp.mode === "time" || tp.mode === "axis"))) { if (e.cancelable !== false) e.preventDefault(); }
  }, { passive: false });
  // A long press on a phone would open the browser's own menu for the page.
  on(stage, "contextmenu", function (e) { if (ecNow() - touchAt < 1500) e.preventDefault(); });

  // ---- wheel ----
  function onWheel(e) {
    if (!D.n || dead || o.wheel === "off") return;
    // R6-faults: a finger's scroll of the page comes as a wheel too in WebKit on Linux, and so does the page running on after it.
    if (touchCount() || ecNow() - touchAt < 250) { touchAt = Math.max(touchAt, ecNow() - 100); return; }
    var unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? L.H : 1, dx = (e.deltaX || 0) * unit, dy = (e.deltaY || 0) * unit;
    var zoomKey = e.ctrlKey || e.metaKey;
    if (e.shiftKey && !dx) { dx = dy; dy = 0; }
    var sideways = Math.abs(dx) > Math.abs(dy);
    if (o.wheel === "ctrl" && !zoomKey && !sideways) { wheelHint(); return; }
    e.preventDefault();
    stopAnim();
    var pt = local(e);
    // R5-ext: the wheel over the price axis zooms that pane's scale about the price under the pointer (double-click the
    // axis, or Auto, fits it again).
    var wz = sideways ? null : zoneAt(pt);
    if (wz && wz.k === "axis" && wz.p) {
      var wu = U(wz.p, pt.y), wf = Math.exp(ecClamp(dy, -300, 300) * 0.0015);
      wz.p.auto = false;
      wz.p.min = wu - (wu - wz.p.min) * wf; wz.p.max = wu + (wz.p.max - wu) * wf;
      fitRange(wz.p);
      want(EC_FLAGS.base);
      refreshToolbar();
      return;
    }
    if (sideways) { setView(view.from + dx / L.sp, view.to + dx / L.sp); return; }
    // Pinching a trackpad sends small steps with Ctrl held: zoom faster per pixel then.
    zoomAt(Math.exp(dy * (e.ctrlKey ? 0.01 : 0.0018)), pt.x >= L.plotW ? L.plotW : pt.x);
  }
  function wheelHint() {
    var mac = /Mac|iPhone|iPad/.test((win.navigator && win.navigator.platform) || "");
    flashHint(ecFill(W.wheelHint, { key: mac ? "\u2318" : "Ctrl" }));
  }
  function flashHint(text) {
    hint.textContent = text;
    hint.style.top = "";
    hint.classList.add("ec-show");
    clearTimeout(hintTimer);
    hintTimer = setTimeout(function () { hint.classList.remove("ec-show"); }, 1400);
  }

  // ---- keyboard ----
  function onKey(e) {
    if (!D.n || e.altKey || e.target !== stage) return;
    var k = e.key, i = cross.on ? cross.i : -1, w = view.to - view.from, step = e.shiftKey ? 10 : 1;
    if (axFirst("key", e)) { e.preventDefault(); return; } // AX
    if (drawKey(e)) { e.preventDefault(); return; }
    if (k === "ArrowLeft" || k === "ArrowRight") {
      if (e.ctrlKey || e.metaKey) return;
      i = i < 0 ? (k === "ArrowLeft" ? Math.min(D.n - 1, L.i1) : Math.max(0, L.i0)) : ecClamp(i + (k === "ArrowLeft" ? -step : step), 0, D.n - 1);
      keyCross(i);
    } else if (k === "Home" || k === "End") keyCross(k === "Home" ? 0 : D.n - 1);
    else if (k === "+" || k === "=" || k === "-" || k === "_") {
      stopAnim();
      zoomAt(k === "+" || k === "=" ? 0.8 : 1.25, cross.on ? xOf(cross.i) : L.plotW);
      sayView();
    } else if (k === "PageUp" || k === "PageDown") {
      stopAnim();
      var dd = (k === "PageUp" ? -1 : 1) * w * 0.9;
      setView(view.from + dd, view.to + dd);
      sayView();
    } else if (k === "0") { reset(); sayView(); }
    else if (k === "Escape") { if (cross.on) hideCross(); else { reset(); sayView(); } }
    else if ((k === "i" || k === "I") && !e.ctrlKey && !e.metaKey && TB.iv && ivChoices().length > 1) toggleMenu(TB.iv.hidden ? TB.more : TB.iv, ivMenu); // R5-data
    else return;
    e.preventDefault();
  }
  // Moves the keyboard's crosshair to bar i, scrolling it into view, and says the bar.
  function keyCross(i) {
    var w = view.to - view.from;
    if (i < view.from + 0.5) setView(i - 0.5 - w * 0.1, i - 0.5 + w * 0.9);
    else if (i > view.to - 0.5) setView(i + 0.5 - w * 0.9, i + 0.5 + w * 0.1);
    setCross(i, NaN, panes[0], "key");
    sayBar(i);
    axAll("keyed"); // R8-history
  }
  function sayView() {
    var g = anim && anim.k === "to" ? anim : { f1: view.from, t1: view.to }; // a view on its way: the one it goes to
    var a = Math.max(0, Math.ceil(g.f1 - 0.5)), b = Math.min(D.n - 1, Math.floor(g.t1 + 0.5));
    if (b >= a) announce(ecFill(W.sayZoom, { count: ecFmtNum(b - a + 1, 0, o.locale), from: barDate(a, true), to: barDate(b, true) }));
  }

  // ---- the lines between panes ----
  function buildSeps() {
    while (seps.firstChild) seps.removeChild(seps.firstChild);
    for (var k = 1; k < panes.length; k++) sepAdd(k);
  }
  // The line between pane k and the one above it. A second pane is an indicator's, so this comes with the site's second script.
  function sepAdd(k) {
    var s = mk("div", "ec-sep", seps);
    s.tabIndex = 0;
    attr(s, "role", "separator");
    attr(s, "aria-orientation", "horizontal");
    attr(s, "aria-label", W.resize + ": " + (panes[k].ind.R.vol ? W.volumeW : indName(panes[k].ind))); // R5-access: which pane
    attr(s, "aria-valuemin", 0); attr(s, "aria-valuemax", 100);
    var g = null;
    function moveBy(dy) {
      var a = panes[k - 1], b = panes[k];
      if (!a || !b) return;
      var tot = a.h + b.h, na = ecClamp(a.h + dy, Math.min(EC_MIN_PANE, tot / 2), tot - Math.min(EC_MIN_PANE, tot / 2)), wt = a.weight + b.weight;
      a.weight = wt * na / tot; b.weight = wt - a.weight;
      stackPanes();
      want(EC_FLAGS.base);
    }
    on(s, "pointerdown", function (e) { e.stopPropagation(); e.preventDefault(); g = { y: e.clientY, y0: e.clientY }; try { s.setPointerCapture(e.pointerId); } catch (x) { /* gone */ } });
    on(s, "pointermove", function (e) { if (!g) return; e.stopPropagation(); moveBy(e.clientY - g.y); g.y = e.clientY; });
    on(s, "pointerup", function (e) { if (g && Math.abs(e.clientY - g.y0) < 3) axAll("sep", k, moveBy); else if (g) emit("panes"); g = null; e.stopPropagation(); }); // R5-access: a click; R5-share: "panes"
    on(s, "pointercancel", function () { g = null; });
    on(s, "keydown", function (e) {
      var dy = e.key === "ArrowUp" ? -10 : e.key === "ArrowDown" ? 10 : e.key === "PageUp" ? -40 : e.key === "PageDown" ? 40 : 0;
      if (!dy) return;
      e.preventDefault();
      moveBy(e.shiftKey ? dy * 4 : dy);
      emit("panes"); // R5-share
    });
    s._k = k;
  }
  function placeSeps() {
    var list = seps.childNodes;
    for (var j = 0; j < list.length; j++) {
      var s = list[j], a = panes[s._k - 1], b = panes[s._k];
      if (!a || !b) continue;
      s.style.top = Math.round(b.top - 4) + "px";
      s.style.width = Math.round(L.plotW || L.W - L.axisW) + "px";
      attr(s, "aria-valuenow", Math.round(a.h / (a.h + b.h) * 100));
    }
  }

  on(stage, "pointerdown", onDown);
  on(stage, "pointermove", onMove);
  on(stage, "pointerup", onUp);
  on(stage, "pointercancel", onCancel);
  // R5-access: a note's box opens on the press, and the browser's own answer to that press (the focus goes to the chart)
  // closed it again before a letter was typed. While the box is open a press on the chart leaves the focus in it.
  on(stage, "mousedown", function (e) { if (noteEd && noteEd.inp !== e.target) e.preventDefault(); });
  on(stage, "pointerleave", onLeave);
  on(stage, "dblclick", onDbl);
  on(stage, "wheel", onWheel, { passive: false });
  on(stage, "keydown", onKey);
  on(stage, "blur", function () { if (cross.src === "key") hideCross(); });
  // R5-access: Escape puts away the crosshair and a marker's note that the pointer shows, wherever the focus is.
  on(doc, "keydown", function (e) { if (e.key === "Escape" && cross.on && cross.src === "mouse" && !(root.contains && root.contains(e.target))) hideCross(); });
  // Escape closes what is open over the chart also when the focus is not in it: Safari gives a clicked button no focus, and
  // a click on a dialog's plain text takes it away. Taken on its way down, so that the chart's own Escape (which resets
  // the view) does not come first; what has the focus inside it closes itself.
  on(doc, "keydown", function (e) {
    var t = e.target;
    if (e.key !== "Escape" || e.defaultPrevented || !(t === doc.body || t === doc.documentElement || (root.contains && root.contains(t)))) return;
    if (TY.escape(t) || axFirst("escape", t)) { /* closed */ }
    else if (openMenu && !(openMenu.box.contains && openMenu.box.contains(t))) closeMenu(true);
    else return;
    e.preventDefault();
    if (e.stopPropagation) e.stopPropagation();
  }, true);
  // A touch outside the chart hides its crosshair; a click outside an open menu closes it.
  on(doc, "pointerdown", function (e) {
    if (root.contains && !root.contains(e.target)) { if (cross.on && cross.src === "touch") hideCross(); closeMenu(false); TY.close(); } // R8-faults: the list of actions and of keys too
    else if (openMenu && !openMenu.box.contains(e.target) && !openMenu.btn.contains(e.target) && e.target !== openMenu.scrim) closeMenu(false);
  });

  // ======================================================================================================================
  // 13. Toolbar, menus, data table, picture, full screen, themes
  // ======================================================================================================================

  var TB = { items: [], per: {} }, TB0 = {}, openMenu = null;
  var SVG = "http://www.w3.org/2000/svg";
  // Small line icons, drawn with paths in a 16-pixel box.
  var ICONS = {
    reset: "M3 8a5 5 0 1 0 1.5-3.5M3 2.5V5h2.5",
    full: "M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10",
    save: "M8 2.5v7.5M4.8 7l3.2 3.2L11.2 7M3 12.5v1h10v-1",
    table: "M2.5 3h11v10h-11zM2.5 6.3h11M2.5 9.6h11M6.5 3v10",
    caret: "M4.5 6.5 8 10l3.5-3.5",
    share: "M8 9.8V2.3M5.2 5 8 2.2 10.8 5M5.2 7.3H3.3v6.2h9.4V7.3h-1.9", // R5-share
    more: "M2.75 8a1.1 1.1 0 1 0 2.2 0a1.1 1.1 0 1 0-2.2 0M6.9 8a1.1 1.1 0 1 0 2.2 0a1.1 1.1 0 1 0-2.2 0M11.05 8a1.1 1.1 0 1 0 2.2 0a1.1 1.1 0 1 0-2.2 0",
    prev: "M11.5 3.5 6 8l5.5 4.5zM4.5 3.5v9",
    next: "M4.5 3.5 10 8l-5.5 4.5zM11.5 3.5v9",
    play: "M5 3.2 12.5 8 5 12.8z",
    pause: "M5.5 3.5v9M10.5 3.5v9",
    bell: "M4.5 11V7.5a3.5 3.5 0 0 1 7 0V11l1 1.2h-9zM6.8 13.6a1.3 1.3 0 0 0 2.4 0"
  };
  function icon(name, parent) {
    if (!doc.createElementNS) return null;
    var s = doc.createElementNS(SVG, "svg"), p = doc.createElementNS(SVG, "path");
    s.setAttribute("viewBox", "0 0 16 16");
    s.setAttribute("width", "16"); s.setAttribute("height", "16");
    s.setAttribute("aria-hidden", "true");
    s.setAttribute("focusable", "false");
    s.setAttribute("class", "ec-ico");
    p.setAttribute("d", ICONS[name] || ecDrawIcon(name));
    p.setAttribute("fill", "none");
    p.setAttribute("stroke", "currentColor");
    p.setAttribute("stroke-width", "1.5");
    p.setAttribute("stroke-linecap", "round");
    p.setAttribute("stroke-linejoin", "round");
    s.appendChild(p);
    parent.appendChild(s);
    return s;
  }
  function btn(parent, cls, text, tipText, fn) {
    var b = mk("button", "ec-btn" + (cls ? " " + cls : ""), parent);
    b.type = "button";
    if (text) span("ec-btn-t", b, text);
    if (tipText) { b.title = tipText; if (!text || text.length < 3) attr(b, "aria-label", text ? text + ", " + tipText : tipText); } // R5-access: the name holds the words shown (2.5.3)
    b.tabIndex = -1;
    on(b, "click", fn);
    TB.items.push(b);
    return b;
  }
  function iconBtn(parent, name, label, fn) {
    var b = btn(parent, "ec-ico-btn", "", label, fn);
    icon(name, b);
    attr(b, "aria-label", label);
    return b;
  }
  // A button that opens a menu.
  function pops(b, what, bare) {
    if (!bare) icon("caret", b);
    attr(b, "aria-haspopup", what || "menu");
    attr(b, "aria-expanded", "false");
  }
  // part: the options that changed, if that is why.
  function buildToolbar(part) {
    if (openMenu) return menuBack(part);
    while (bar.firstChild) bar.removeChild(bar.firstChild);
    TB = { items: [], per: {} };
    bar.hidden = o.toolbar === false;
    attr(bar, "aria-label", W.toolbar);
    if (o.toolbar === false) return;
    if (o.ranges !== false) {
      var g = TB.perG = mk("div", "ec-tb-group ec-tb-per", bar);
      attr(g, "role", "group");
      attr(g, "aria-label", W.periods);
      for (var k = 0; k < EC_PERIODS.length; k++) (function (key) {
        var b = btn(g, "ec-per", W["p" + key], W["p" + key + "Tip"], function () { choosePeriod(key); });
        // The spoken name starts with the words shown, so voice control ("click 1Y") finds the button.
        attr(b, "aria-label", W["p" + key] + ", " + W["p" + key + "Tip"]);
        TB.per[key] = b;
      })(EC_PERIODS[k][0]);
    }
    // R5-data: the interval after the periods; shown while there is more than one to choose from (refreshToolbar).
    var g0 = null;
    if (ivListed() || fdFeed()) {
      g0 = TB.ivG = mk("div", "ec-tb-group", bar);
      TB.iv = btn(g0, "ec-menu-btn", "", "", function () { toggleMenu(TB.iv, ivMenu); });
      TB.ivT = span("ec-btn-t", TB.iv, "");
      TB.iv.title = W.interval;
      pops(TB.iv);
    }
    var g2 = mk("div", "ec-tb-group", bar);
    function menuBtn(text, tip, build, what) {
      var b = btn(g2, "ec-menu-btn", text, tip, function () { toggleMenu(b, build); });
      pops(b, what);
      return b;
    }
    TB.type = menuBtn(W.type, W.typeTip, typeMenu);
    TB.ind = menuBtn(W.indicators, W.indicators, indMenu, "dialog");
    if (o.drawTools !== false) {
      TB.draw = menuBtn(W.draw, W.draw, drawMenu);
    }
    if (cmpItems().length) {
      TB.cmp = menuBtn(W.compare, W.compareTip, cmpMenu);
    }
    var g2b = mk("div", "ec-tb-group", bar);
    if (o.alerts === true) TB.alert = btn(g2b, "", W.alert, W.alertTip, function (e) { alertPress(e); });
    if (o.replay !== false) TB.replay = btn(g2b, "", W.replay, W.replayTip, function (e) { replayPress(e); });
    TB.ax = []; axAll("toolbar", g2b, TB.ax); // AX
    var g3 = mk("div", "ec-tb-group", bar);
    TB.log = btn(g3, "", W.log, W.logTip, function () { setScale(o.scale === "log" ? "normal" : "log"); });
    TB.pct = btn(g3, "", W.pct, W.pctTip, function () { setScale(o.scale === "percent" ? "normal" : "percent"); });
    TB.auto = btn(g3, "", W.auto, W.autoTip, function () {
      var p = panes[0];
      if (!p) return;
      p.auto = !p.auto;
      want(EC_FLAGS.base);
      refreshToolbar();
    });
    var g4 = mk("div", "ec-tb-group ec-tb-end", bar);
    TY.toolbar(g4); // TY
    axAll("toolbarEnd", g4, TB.ax); // R5-access
    axAll("tail", g4, TB.ax); // AX
    TB.save = iconBtn(g4, "save", W.save, function () { savePNG(); });
    TB.table = iconBtn(g4, "table", W.table, function () { toggleTable(); });
    attr(TB.table, "aria-controls", tblBox.id);
    TB.reset = iconBtn(g4, "reset", W.resetTip, function () { reset(); });
    TB.full = iconBtn(g4, "full", W.full, function () { toggleFull(); });
    // On a phone (L.narrow, part 9) the buttons after the periods go into one menu, so the toolbar stays one row; on a
    // wider chart those that do not fit do (fitToolbar).
    var g5 = mk("div", "ec-tb-group ec-tb-more", bar);
    TB.more = iconBtn(g5, "more", W.more, function () { toggleMenu(TB.more, moreMenu); });
    pops(TB.more, "", 1);
    axAll("last", g5); // the Share button: at the end of the row, never put away
    // The groups and buttons as they stand in the page (an add-on may have put one first), so that the arrow keys go along
    // them in that order.
    // The page's own font may come after the chart, and its letters are wider or narrower.
    if (!TB0.fonts && doc.fonts && doc.fonts.ready && doc.fonts.ready.then) { TB0.fonts = true; doc.fonts.ready.then(function () { if (!dead) { TB.fitKey = ""; fitToolbar(); } }); }
    TB.groups = []; TB.tools = g2b;
    var all = [], gs = bar.childNodes, x, y;
    for (x = 0; x < gs.length; x++) { TB.groups.push(gs[x]); for (y = 0; y < gs[x].childNodes.length; y++) if (TB.items.indexOf(gs[x].childNodes[y]) >= 0) all.push(gs[x].childNodes[y]); }
    TB.items = all;
    if (TB.items.length) TB.items[0].tabIndex = 0;
    applyNarrow();
  }
  // What the toolbar of a chart that is not narrow gives up, first to last, until the rest fits in one row. The buttons
  // given up are in the "more" menu at its end.
  function fitToolbar() {
    if (L.narrow) fitNarrow(); // R6-faults
    if (!TB.items.length || !TB.more || L.narrow) return;
    var k, j, ax = TB.ax || [], tools = [], ends = [], key = L.W + "|" + L.tx + "|" + (fullOn ? 1 : 0), w = 0;
    for (k = 0; k < TB.items.length; k++) if (TB.items[k] === TB.iv || TB.per[EC_PERIODS[0][0]] === TB.items[k] || ax.indexOf(TB.items[k]) >= 0) key += "|" + TB.items[k].textContent;
    for (k in TB.per) key += TB.per[k].hidden ? "0" : "1";
    if (TB.iv) key += TB.ivG.hidden ? "0" : "1";
    // R8-screen: TB.lead, a group that an add-on put at the head of the row with something of the page's own in it (the
    // /charts workspace's menu of markets): no button of the toolbar, but it takes room of the row.
    var ext = TB.lead ? (TB.lead.offsetWidth || 0) + 13 : 0;
    key += "|" + ext;
    if (key === TB.fitKey) return;
    var had = doc.activeElement; // R8-faults
    var others = []; // R8-screen: an add-on's buttons in a group of its own (the favourite intervals, which a reader chose to have there) give way late
    for (k = 0; k < ax.length; k++) if (ax[k].parentNode === TB.tools) tools.push(ax[k]); else if (ax[k].parentNode && ax[k].parentNode === TB.table.parentNode) ends.push(ax[k]); else if (ax[k].parentNode) others.push(ax[k]);
    var order = [[TB.table], [TB.save], [TB.reset], [TB.log, TB.pct, TB.auto], [TB.cmdk], [TB.undo, TB.redo], [TB.shareT], tools, [TB.replay], [TB.alert], [TB.cmp], ends, [TB.draw], [TB.ind], [TB.type]];
    for (k = 0, j = order.length - 3; k < others.length; k++) order.splice(j, 0, [others[k]]); // one at a time, the last of them first, before Draw (the third from the end)
    for (k = 0; k < order.length; k++) for (j = 0; j < order[k].length; j++) if (order[k][j]) order[k][j].hidden = false;
    TB.more.hidden = true;
    showGroups();
    var room = bar.clientWidth || 0, full = 0, gapG = 13, gapB = 2;
    function wide(b) { return b && !b.hidden && !b.parentNode.hidden ? b.offsetWidth || 0 : 0; }
    for (k = 0; k < TB.items.length; k++) { w = wide(TB.items[k]); if (w) full += w + gapB; }
    if (!full || !room) return; // not laid out yet
    full += ext; // R8-screen
    TB.fitKey = key;
    for (k = 0; k < TB.groups.length; k++) if (!TB.groups[k].hidden) full += gapG - gapB;
    full -= gapG - gapB;
    if (full > room) {
      full += (wide(TB.save) || 28) + gapG;
      w = wide(TB.shareT);
      for (k = 0; k < order.length && full > room; k++) for (j = 0; j < order[k].length; j++) if (order[k][j] && !order[k][j].hidden) { full -= wide(order[k][j]) + gapB; order[k][j].hidden = true; }
      if (w && full + w + 4 <= room) TB.shareT.hidden = false; // what went after it left room for the word
      TB.more.hidden = false;
      showGroups();
    }
    if (openMenu && openMenu.btn.hidden) closeMenu(false);
    tbFocus(had);
  }
  // R8-faults: the button that had the focus is put away: another gets it, or the chart's keys would stop.
  function tbFocus(b) {
    if (b && b.hidden && TB.items.indexOf(b) >= 0) (TB.more.hidden ? TB.full : TB.more).focus();
  }
  // R6-faults: on a phone whose page has the periods in its own words, Type, Indicators and Draw stand in the row, as many
  // as fit there; the rest is in the "more" menu.
  function fitNarrow() {
    var l = [TB.type, TB.ind, TB.draw], k = 3, key = L.W + "|" + L.tx;
    if (!TB.items.length || TB.perG || key === TB.fitKey) return;
    while (k--) if (l[k]) l[k].hidden = false;
    showGroups();
    if (!bar.clientWidth) return; // not laid out yet
    TB.fitKey = key;
    for (k = 2; k >= 0 && bar.scrollWidth > bar.clientWidth + 1; k--) if (l[k]) { l[k].hidden = true; showGroups(); }
  }
  function showGroups() {
    for (var k = 0; k < TB.groups.length; k++) {
      var g = TB.groups[k], ch = g.childNodes, any = false;
      if (g === TB.ivG || g === TB.perG) continue; // refreshToolbar and ivShow see to these
      for (var j = 0; j < ch.length; j++) if (!ch[j].hidden) any = true;
      g.hidden = !any;
    }
  }
  // Shows the narrow toolbar or the full one. The buttons put away are hidden (so the arrow keys skip them too) and the
  // "more" menu holds them.
  function applyNarrow() {
    if (!TB.items.length || !TB.more) return;
    // Compare, Alert and Replay always go into the "more" menu on a phone. shareT: the word on the Share button; its icon stays.
    var nar = !!L.narrow, k, had = doc.activeElement, list = [TB.log, TB.pct, TB.auto, TB.reset, TB.full, TB.save, TB.table, TB.cmp, TB.alert, TB.replay, TB.undo, TB.redo, TB.cmdk, TB.shareT]
      .concat(TB.ax || [], TB.perG ? [TB.type, TB.ind, TB.draw] : []);
    for (k = 0; k < list.length; k++) if (list[k]) list[k].hidden = nar;
    TB.more.hidden = !nar;
    showGroups();
    if (openMenu && openMenu.btn.hidden) closeMenu(false);
    TB.shownPer = ""; TB.fitKey = "";
    if (nar) fitNarrow(); // R6-faults
    ivShow(); // R5-data
    refreshToolbar();
    tbFocus(had);
  }
  // The narrow toolbar's periods scroll sideways: the pressed one is brought into view when it changes.
  function showPressed() {
    var g = TB.perG, b = pressed && TB.per[pressed];
    if (!L.narrow || !g || !b || b.hidden || TB.shownPer === pressed || !g.getBoundingClientRect || !b.getBoundingClientRect) return;
    TB.shownPer = pressed;
    var rg = g.getBoundingClientRect(), rb = b.getBoundingClientRect();
    if (rb.left < rg.left || rb.right > rg.right) g.scrollLeft += (rb.left + rb.width / 2) - (rg.left + rg.width / 2);
  }
  // The "more" menu: what the narrow toolbar put away, as menu items (the menus open in its place).
  function moreMenu() {
    var box = mk("div", "");
    attr(box, "role", "menu");
    attr(box, "aria-label", W.more);
    function sub(text, note, build) {
      var b = menuItem(box, text, null, function () { closeMenu(false); toggleMenu(TB.more, build); }, "menuitem");
      attr(b, "aria-haspopup", "true");
      if (note) span("ec-mi-note", b, note);
      icon("caret", b);
    }
    // A line between the groups, as in the toolbar.
    function line() { if (box.lastChild && box.lastChild.className !== "ec-msep") attr(mk("div", "ec-msep", box), "role", "separator"); }
    function act(text, checked, fn) {
      menuItem(box, text, checked, function () { closeMenu(true); fn(); }, checked === null ? "menuitem" : "menuitemcheckbox");
    }
    if (TB.iv && (TB.iv.hidden || TB.ivG.hidden) && ivChoices().length > 1) sub(W.interval, eciName(ivCur(), W), ivMenu); // R5-data
    if (TB.type && TB.type.hidden) sub(W.typeTip, W[type()], typeMenu);
    if (TB.ind && TB.ind.hidden) sub(W.indicators, "", indMenu);
    if (TB.draw && TB.draw.hidden) sub(W.draw, "", drawMenu);
    if (TB.cmp && TB.cmp.hidden) sub(W.compareTip, cmpPick.length ? ecFmtNum(cmpPick.length, 0, o.locale) : "", cmpMenu);
    line();
    if (TB.alert && TB.alert.hidden) act(W.rfAlert, null, function () { pickMode(pick === "alert" ? "" : "alert"); });
    if (TB.replay && TB.replay.hidden) act(rp ? W.replayExit : W.rfReplay, null, function () { if (rp) rpExit(); else pickMode(pick === "replay" ? "" : "replay"); });
    axAll("more", box, sub, act); // AX
    line();
    if (TB.log.hidden) act(W.logTip, o.scale === "log", function () { setScale(o.scale === "log" ? "normal" : "log"); });
    if (TB.pct.hidden) act(W.pctTip, o.scale === "percent", function () { setScale(o.scale === "percent" ? "normal" : "percent"); });
    if (TB.auto.hidden) act(W.autoTip, !!(panes[0] && panes[0].auto), function () { var p = panes[0]; if (!p) return; p.auto = !p.auto; want(EC_FLAGS.base); refreshToolbar(); });
    if (TB.reset.hidden) act(W.rfReset, null, function () { reset(); });
    line();
    TY.more(box); // TY
    line();
    if (TB.full.hidden) act(fullOn ? W.fullExit : W.full, null, function () { toggleFull(); });
    if (TB.save.hidden) act(W.save, null, function () { savePNG(); });
    if (TB.table.hidden) act(tblOn ? W.tableHide : W.table, null, function () { toggleTable(); });
    if (box.lastChild && box.lastChild.className === "ec-msep") box.removeChild(box.lastChild);
    return box;
  }
  function setScale(s) {
    forcedPct = null;
    o.scale = s;
    if (panes[0]) panes[0].auto = true;
    buildLegends();
    afterChange();
    refreshToolbar();
    emit("options", { scale: s });
  }
  function choosePeriod(key) {
    // R6-faults: one step of undo, told to TY alone (the page hears no event of it, as before)
    if (key !== pressed) { TY.leaving(); pdNo = ++pdSeq; }
    if (!fdChoose(key)) {
      pressed = key;
      if (panes[0]) panes[0].auto = true;
      var v = periodView(key);
      animateTo(v[0], v[1]);
      refreshToolbar();
    }
    TY.emitted("options", { period: key });
  }
  // R6-faults: the view as undo keeps it, and that view again: the period pressed, or the very bars, or their dates when
  // the bars are others now.
  var pdNo = 0, pdSeq = 0;
  function viewNow() { var a = anim && anim.k === "to" ? anim : null; return D.n ? { k: pressed, f: a ? a.f1 : view.from, t: a ? a.t1 : view.to, n: D.n, a: timeAt(view.from), b: timeAt(view.to), end: view.to >= D.n - 0.5 } : null; }
  function viewBack(w) {
    if (!w || !D.n) return;
    stopAnim();
    if (panes[0]) panes[0].auto = true;
    if (fq) { fq.period = w.k; return; } // its bars are still to come
    pressed = w.k;
    if (w.k) { var v = periodView(w.k); animateTo(v[0], v[1]); }
    else if (w.n === D.n) animateTo(w.f, w.t);
    else setView(indexAtTime(w.a), w.end ? Math.max(indexAtTime(w.b), D.n - 0.5) : indexAtTime(w.b), "keep");
    refreshToolbar();
  }
  // Pressed states, the periods that fit, the labels of buttons that change.
  function refreshToolbar() {
    if (!TB.items.length) return;
    var fit = periodsFit(), k;
    ivShow(); // R5-data
    for (k in TB.per) {
      TB.per[k].hidden = fit.indexOf(k) < 0;
      attr(TB.per[k], "aria-pressed", pressed === k ? "true" : "false");
    }
    attr(TB.log, "aria-pressed", o.scale === "log" ? "true" : "false");
    attr(TB.pct, "aria-pressed", o.scale === "percent" ? "true" : "false");
    attr(TB.auto, "aria-pressed", panes[0] && panes[0].auto ? "true" : "false");
    attr(TB.full, "aria-label", fullOn ? W.fullExit : W.full);
    TB.full.title = fullOn ? W.fullExit : W.full;
    attr(TB.full, "aria-pressed", fullOn ? "true" : "false");
    attr(TB.table, "aria-label", tblOn ? W.tableHide : W.table);
    TB.table.title = tblOn ? W.tableHide : W.table;
    attr(TB.table, "aria-expanded", tblOn ? "true" : "false");
    for (k = 0; k < TB.items.length; k++) TB.items[k].disabled = !D.n && TB.items[k] !== TB.full && TB.items[k] !== TB.more;
    TY.refresh(); // TY
    axAll("refresh"); // AX
    if (TB.replay) { attr(TB.replay, "aria-pressed", rp || pick === "replay" ? "true" : "false"); if (!rp && D.n < 3) TB.replay.disabled = true; }
    if (TB.alert) attr(TB.alert, "aria-pressed", pick === "alert" ? "true" : "false");
    // The one button that Tab reaches stays a usable one.
    // (R5-access: the first one, until the arrow keys have moved along the toolbar. Before the prices came only Full
    // screen worked, and Tab went on starting there.)
    var cur = null;
    for (k = 0; k < TB.items.length; k++) if (TB.items[k].tabIndex === 0) cur = TB.items[k];
    if (!TB.roved) cur = null;
    if (!cur || cur.hidden || cur.disabled) {
      for (k = 0; k < TB.items.length; k++) TB.items[k].tabIndex = -1;
      for (k = 0; k < TB.items.length; k++) if (!TB.items[k].hidden && !TB.items[k].disabled) { TB.items[k].tabIndex = 0; break; }
    }
    fitToolbar();
    showPressed();
  }
  // The toolbar is one stop for Tab; the arrow keys move along it (the ARIA toolbar pattern).
  on(bar, "keydown", function (e) {
    var list = [], k, at;
    for (k = 0; k < TB.items.length; k++) if (!TB.items[k].hidden && !TB.items[k].disabled) list.push(TB.items[k]);
    at = list.indexOf(e.target);
    if (at < 0) return;
    var rtl = win.getComputedStyle ? win.getComputedStyle(bar).direction === "rtl" : false, next = -1;
    if (e.key === "ArrowRight") next = at + (rtl ? -1 : 1);
    else if (e.key === "ArrowLeft") next = at + (rtl ? 1 : -1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = list.length - 1;
    else if (e.key === "ArrowDown" && e.target.getAttribute("aria-haspopup")) { e.preventDefault(); e.target.click(); return; }
    else return;
    e.preventDefault();
    next = (next + list.length) % list.length;
    for (k = 0; k < TB.items.length; k++) TB.items[k].tabIndex = -1;
    list[next].tabIndex = 0;
    TB.roved = true; // R5-access
    list[next].focus();
  });

  // ---- menus ----
  function toggleMenu(b, build) {
    if (openMenu && openMenu.btn === b) { closeMenu(true); return; }
    closeMenu(false);
    var box = build(), scrim = null;
    box.className += " ec-menu";
    if (L.sheet) {
      // On a phone a menu is a sheet along the bottom of the screen, over a dimmed page: never off the screen, and
      // big enough for a thumb. A tap on the dimmed page closes it (on the click, so the tap goes nowhere else).
      box.className += " ec-sheet";
      scrim = mk("div", "ec-scrim", root);
      attr(scrim, "aria-hidden", "true");
      on(scrim, "click", function () { closeMenu(true); });
      root.appendChild(box);
    } else {
      root.appendChild(box);
      var left = b.offsetLeft || 0, top = (b.offsetTop || 0) + (b.offsetHeight || 28) + 4, rw = root.clientWidth || L.W;
      if (L.narrow) { // R6-faults: wider than its small chart, but inside the window, its end at the button's when it does not fit
        box.className += " ec-pop";
        var rx = root.getBoundingClientRect().left, ww = box.offsetWidth;
        if (left + ww > rw - 4) left += b.offsetWidth - ww;
        left = Math.max(8 - rx, Math.min(left, win.innerWidth - ww - 8 - rx));
      } else if (box.offsetWidth && left + box.offsetWidth > rw - 4) left = Math.max(4, rw - box.offsetWidth - 4);
      box.style.left = left + "px";
      box.style.top = top + "px";
    }
    attr(b, "aria-expanded", "true");
    openMenu = { box: box, btn: b, scrim: scrim };
    on(box, "keydown", function (e) {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeMenu(true); return; }
      if (e.key === "Tab" && box.getAttribute("role") === "menu") { closeMenu(true); return; } // R5-access: true, so Tab goes on from its button
      if (e.key === "Tab" && axTabWrap(box, e)) return; // R5-access
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Home" && e.key !== "End") return;
      if (e.target && e.target.type === "number") return;
      var items = box.querySelectorAll ? box.querySelectorAll("[data-ec-item]") : [], arr = [], k;
      for (k = 0; k < items.length; k++) arr.push(items[k]);
      var at = arr.indexOf(e.target);
      if (!arr.length) return;
      e.preventDefault();
      var n = e.key === "Home" ? 0 : e.key === "End" ? arr.length - 1 : (at + (e.key === "ArrowDown" ? 1 : -1) + arr.length) % arr.length;
      arr[n].focus();
    });
    var first = box.querySelector ? box.querySelector("[aria-checked=true],[data-ec-item]") : null;
    if (first && first.focus) first.focus();
  }
  // R5-access: Tab inside a dialog goes round it, as the dialog stays open over the page (Escape closes it). true when the
  // focus was moved here.
  function axTabWrap(box, e) {
    var all = box.querySelectorAll ? box.querySelectorAll("button,input,select,textarea,a[href],[tabindex]") : [], list = [], k;
    for (k = 0; k < all.length; k++) if (!all[k].disabled && all[k].tabIndex >= 0 && (all[k].offsetWidth || all[k].offsetHeight)) list.push(all[k]);
    if (!list.length) return false;
    var last = list.length - 1, at = list.indexOf(e.target);
    if (e.shiftKey ? at > 0 : at >= 0 && at < last) return false;
    e.preventDefault();
    list[e.shiftKey ? last : 0].focus();
    return true;
  }
  // The toolbar anew while a menu is open: an add-on has come or has a button now, or the page's prices with their options ("part"). None of it disturbs the reader: the menu
  // stays and belongs to the new button of the same name, or to the "more" button where that one was put away. It goes with any other option, and when there is no such button.
  function menuBack(part) {
    var m = openMenu, was = TB, b, k;
    for (k in part) if (!/^(intervals|fetched|type|timeZone|ranges|period)$/.test(k)) was = 0;
    openMenu = null;
    buildToolbar();
    for (k in was) if (was[k] === m.btn) b = TB[k];
    openMenu = m;
    if (b && b.hidden) b = TB.more;
    if (b && !b.hidden) attr(m.btn = b, "aria-expanded", "true"); else closeMenu();
  }
  // Takes an element out of the page, if it is there.
  function out(n) { if (n && n.parentNode) n.parentNode.removeChild(n); }
  function closeMenu(focusBtn) {
    if (!openMenu) return;
    var m = openMenu;
    openMenu = null;
    out(m.box);
    out(m.scrim);
    attr(m.btn, "aria-expanded", "false");
    if (m.box.ecOnClose) m.box.ecOnClose(); // r4-formula: the editor's preview comes off
    if (focusBtn && m.btn.focus) m.btn.focus();
  }
  function menuItem(box, text, checked, fn, role) {
    var b = mk("button", "ec-mi", box);
    b.type = "button";
    attr(b, "role", role || "menuitemradio");
    if (checked !== null) attr(b, "aria-checked", checked ? "true" : "false");
    attr(b, "data-ec-item", "1");
    b.tabIndex = -1;
    b.textContent = text;
    on(b, "click", fn);
    return b;
  }
  function typeMenu() {
    var tm = TY.menu(); if (tm) return tm; // TY
    var box = mk("div", "");
    attr(box, "role", "menu");
    attr(box, "aria-label", W.typeTip);
    var cur = type();
    for (var k = 0; k < EC_TYPES.length; k++) (function (t) {
      var b = menuItem(box, W[t], t === cur, function () {
        o.type = t;
        HA = HAB = null;
        buildLegends();
        updateLabels();
        afterChange();
        closeMenu(true);
        emit("options", { type: t });
      });
      if (EC_CANDLE[t] && !D.hasOHLC && !D.oc) b.disabled = true;
    })(EC_TYPES[k]);
    return box;
  }
  // The managed copy of each indicator type in options.indicators: the first of its type.
  function indOf(t) {
    var list = o.indicators || [];
    for (var k = 0; k < list.length; k++) { var s = ecIndSpec(list[k]); if (s && s.type === t) return { at: k, spec: s }; }
    return null;
  }
  function setIndicator(t, onOff, params) {
    var list = (o.indicators || []).slice(), cur = indOf(t);
    if (!onOff) { if (cur) list.splice(cur.at, 1); }
    else {
      var s = cur ? (typeof list[cur.at] === "string" ? { type: t } : ecCopy({}, list[cur.at])) : { type: t };
      ecCopy(s, params || {});
      delete s.id;
      if (cur) list[cur.at] = s; else list.push(s);
    }
    o.indicators = list;
    var room = roomRight();
    computeInds();
    buildPanes();
    // Ichimoku's cloud runs past the last bar: a period view takes in the room it needs, or gives it back.
    if (roomRight() !== room && pressed) homeView(false);
    afterChange();
    emit("options", { indicators: list.slice() });
  }
  function indMenu() {
    var mb = axFirst("indMenu"); // R5-studies: the add-on's menu (search, many of each, set-ups), the formulas at its foot
    if (mb) { fxMenu(mb); axAll("indTop", mb); return mb; } // R6-words: indTop, the "Describe it" button
    var box = mk("div", "ec-ind");
    attr(box, "role", "dialog");
    attr(box, "aria-label", W.indicators);
    // Shown when no more panes fit: the boxes of the indicators with a pane of their own that are off are then
    // turned off until one is.
    var note = mk("p", "ec-ind-note", box), rows = [];
    attr(note, "role", "status");
    function ownCount() {
      var list = o.indicators || [], seen = {}, nOwn = 0;
      for (var q = 0; q < list.length; q++) {
        var sp = ecIndSpec(list[q]);
        if (!sp || seen[ecIndSeen(sp)] || !ecIndOwn(sp) || (EC_IND[sp.type].vol && !D.hasVol)) continue; // r4-formula
        seen[ecIndSeen(sp)] = 1;
        nOwn++;
      }
      return nOwn;
    }
    function refresh() {
      var full = ownCount() >= paneCap(); // R5-studies: as many as the height has room for
      note.hidden = !full;
      note.textContent = full ? ecFill(W.paneMax, { count: ecFmtNum(paneCap(), 0, o.locale) }) : "";
      for (var q = 0; q < rows.length; q++) {
        var r = rows[q];
        r.cb.disabled = full && EC_IND[r.t].own && !r.cb.checked;
        r.pars.hidden = !r.cb.checked;
      }
    }
    for (var g = 0; g < EC_IND_GROUPS.length; g++) {
      var grp = mk("div", "ec-ind-grp", box), head = mk("div", "ec-ind-head", grp), any = false;
      head.id = uid + "-ig" + g;
      head.textContent = W[EC_IND_GROUPS[g][0]];
      attr(grp, "role", "group");
      attr(grp, "aria-labelledby", head.id);
      for (var k = 0; k < EC_IND_GROUPS[g][1].length; k++) (function (t) {
        if (EC_IND[t].vol && !D.hasVol) return;
        any = true;
        var row = mk("div", "ec-ind-row", grp), lab = mk("label", "ec-ind-name", row), cb = mk("input", "", lab), cur = indOf(t);
        cb.type = "checkbox";
        cb.checked = !!cur;
        attr(cb, "data-ec-item", "1");
        span("", lab, W[t]);
        // The settings show while the indicator is on.
        var pars = mk("span", "ec-pars", row), inputs = {};
        rows.push({ t: t, cb: cb, pars: pars });
        for (var p in EC_IND[t].p) (function (p) {
          var pl = mk("label", "ec-par", pars), inp = mk("input", "", null), r = EC_PAR[p];
          span("ec-par-t", pl, W[p]);
          pl.appendChild(inp);
          inp.type = "number";
          inp.min = String(r ? r[0] : 1);
          inp.max = String(r ? r[1] : 1000);
          inp.step = String(r ? r[2] : 1);
          inp.value = String(cur ? cur.spec[p] : EC_IND[t].p[p]);
          inp.inputMode = r ? "decimal" : "numeric";
          inputs[p] = inp;
          var tmr = 0;
          function apply() {
            var v = ecNum(inp.value);
            if (!ecOk(v)) return;
            var par = {};
            for (var q in inputs) par[q] = ecNum(inputs[q].value);
            cb.checked = true;
            setIndicator(t, true, par);
            refresh();
          }
          on(inp, "input", function () { clearTimeout(tmr); tmr = setTimeout(apply, 350); });
          on(inp, "change", function () { clearTimeout(tmr); apply(); });
        })(p);
        on(cb, "change", function () {
          var par = {};
          for (var q in inputs) par[q] = ecNum(inputs[q].value);
          setIndicator(t, cb.checked, par);
          refresh();
        });
      })(EC_IND_GROUPS[g][1][k]);
      if (!any) box.removeChild(grp);
    }
    fxMenu(box); // r4-formula
    refresh();
    axAll("indTop", box); // R6-words
    return box;
  }

  // ---- the data table ----
  function toggleTable() {
    tblOn = !tblOn;
    tblBox.hidden = !tblOn;
    attr(tblBox, "aria-label", W.table); // R5-access
    if (tblOn) { visible(); renderTable(); }
    refreshToolbar();
  }
  // The bars in view, newest first, at most 500, with a note when cut.
  function renderTable() {
    while (tblBox.firstChild) tblBox.removeChild(tblBox.firstChild);
    if (!D.n) { mk("p", "ec-note", tblBox).textContent = W.noData; return; }
    var a = L.i1 >= L.i0 ? L.i0 : 0, b = L.i1 >= L.i0 ? L.i1 : D.n - 1, stop = Math.max(a, b - 499), i, k;
    var t = mk("table", "ec-tbl", tblBox), cap = mk("caption", "", t);
    cap.textContent = ecFill(W.tableCaption, { name: chartName(), from: barDate(a, true), to: barDate(b, true) });
    if (ivShown()) cap.textContent += " " + ivSumText(); // R5-data
    var ohlcT = D.hasOHLC || fromCloses(), cols = ohlcT ? [W.open, W.high, W.low, W.close] : [W.close];
    if (D.hasVol) cols.push(W.volumeW);
    var hr = mk("tr", "", mk("thead", "", t)), th = mk("th", "", hr);
    th.scope = "col"; attr(th, "scope", "col");
    th.textContent = W.date;
    for (k = 0; k < cols.length; k++) { var h = mk("th", "ec-num", hr); attr(h, "scope", "col"); h.textContent = cols[k]; }
    var tb = mk("tbody", "", t);
    for (i = b; i >= stop; i--) {
      var tr = mk("tr", "", tb), rh = mk("th", "", tr);
      attr(rh, "scope", "row");
      rh.textContent = barDate(i, true);
      var vals = ohlcT ? [D.o[i], D.h[i], D.l[i], D.c[i]] : [D.c[i]];
      for (k = 0; k < vals.length; k++) mk("td", "ec-num", tr).textContent = priceText(vals[k]);
      if (D.hasVol) mk("td", "ec-num", tr).textContent = D.v[i] === D.v[i] ? ecFmtNum(D.v[i], ecDecimalsOf(D.v[i]) > 4 ? 4 : ecDecimalsOf(D.v[i]), o.locale) : EC_DASH;
    }
    axAll("table", t, b, stop); // R5-ext: an add-on's columns, for the rows of bars b down to stop
    if (stop > a) mk("p", "ec-note", tblBox).textContent = ecFill(W.tableCut, { shown: ecFmtNum(b - stop + 1, 0, o.locale), total: ecFmtNum(b - a + 1, 0, o.locale) });
  }

  // ---- the picture ----
  // The chart as drawn, on its background, with the legends and the mark drawn in: a data: address of a PNG.
  function toPNG() { var cv = toCanvas(false); return cv && cv.toDataURL ? cv.toDataURL("image/png") : ""; }
  // The same as a canvas (null where there is none). bare: without the credit, which a shared picture writes under the
  // chart (R5-share).
  function toCanvas(bare) {
    flush();
    var cv = doc.createElement("canvas");
    cv.width = cvB.width; cv.height = cvB.height;
    var c = cv.getContext ? cv.getContext("2d") : null, d = L.dpr;
    if (!c || !pal) return null;
    c.fillStyle = pal.bg;
    c.fillRect(0, 0, cv.width, cv.height);
    if (c.drawImage) c.drawImage(cvB, 0, 0);
    drawDrawings(c, true);
    axAll("over", c, true); // AX
    c.textBaseline = "top";
    c.textAlign = "left";
    for (var k = 0; k < LG.length; k++) {
      var rows = LG[k].box.childNodes, y = (LG[k].p.top + (k ? 4 : 6)) * d;
      for (var r = 0; r < rows.length; r++) {
        var x = 8 * d, parts = [];
        flat(rows[r], parts);
        for (var q = 0; q < parts.length; q++) {
          var s = parts[q], txt = s.textContent;
          if (!txt) continue;
          var bold = /ec-lg-name/.test(s.className), col = s.style && s.style.color ? s.style.color : /ec-up/.test(s.className) ? pal.rise : /ec-down/.test(s.className) ? pal.fall : /ec-lg-k|ec-lg-date/.test(s.className) ? pal.muted : pal.ink;
          c.font = font(bold ? 13 : 12, bold ? 600 : 0);
          // Past the plot's edge the legend goes on in another line, as it does on the page (R5-share).
          var tw = c.measureText ? c.measureText(txt).width : txt.length * 7 * d;
          // (a figure's name goes with its figure)
          var tw2 = tw + (/ec-lg-k/.test(s.className) && parts[q + 1] && c.measureText ? c.measureText(parts[q + 1].textContent).width + 6 * d : 0);
          if (x > 8 * d && x + tw2 > (L.plotW - 4) * d) { x = 8 * d; y += 17 * d; }
          if (c.strokeText) { c.lineWidth = 3 * d; c.strokeStyle = ecRgba(pal.bgC, 0.85); c.strokeText(txt, x, y); }
          c.fillStyle = col;
          c.fillText(txt, x, y);
          x += tw + 6 * d;
        }
        y += (r ? 17 : 19) * L.tx * d; // R5-access: tx
      }
    }
    // No prices: the empty state's words, as the page shows them.
    if (!D.n) {
      c.font = font(13, 0);
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillStyle = pal.muted;
      c.fillText(W.noData, cv.width / 2, (L.timeTop / 2) * d);
      c.textAlign = "left";
    }
    if (bare) return cv;
    // The mark, and beside it (above it where there is no room) a licensed business's name and the prices' source.
    c.font = font(11, 600);
    var my = (L.timeTop - 24) * d, mw = ecmDraw(win, c, 10 * d, my, 16 * d, pal.ink, pal.muted, ecRgba(pal.bgC, 0.8));
    var cr = [licBrand(), picSource()].filter(Boolean).join(" \u00b7 ");
    if (!cr) return cv;
    var cx = 10 * d + mw + 10 * d, cy = (L.timeTop - 16) * d;
    if (c.measureText && cx + c.measureText(cr).width > (L.plotW - 4) * d) { cx = 10 * d; cy = my - 10 * d; }
    c.textAlign = "left"; c.textBaseline = "middle";
    if (c.strokeText) { c.lineWidth = 3 * d; c.strokeStyle = ecRgba(pal.bgC, 0.85); c.strokeText(cr, cx, cy); }
    c.fillStyle = pal.muted;
    c.fillText(cr, cx, cy);
    return cv;
  }
  // R5-share: the credits of the prices' sources, as a list: options.source, else
  // options.share.credit (a text or a list of texts, or a function that gives one), for the pages that write the credit
  // under the chart themselves.
  function picSource() { return picSources().join(" "); }
  function picSources() {
    var c = o.share && typeof o.share === "object" ? o.share.credit : "";
    if (o.source && o.source.text) return [String(o.source.text)];
    try { if (typeof c === "function") c = c(); } catch (e) { c = ""; }
    return c ? [].concat(c).map(String) : [];
  }
  function flat(node, out) {
    var ch = node.childNodes || [];
    for (var k = 0; k < ch.length; k++) { if (/ec-lg-it/.test(ch[k].className || "")) flat(ch[k], out); else if (ch[k].nodeType !== 3) out.push(ch[k]); }
  }
  function savePNG() {
    var url = toPNG();
    if (!url) return;
    var a = mk("a", "", root), last = D.n ? D.t[D.n - 1] : Date.now();
    var slug = String(o.name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    a.href = url;
    a.download = (W.saveName || "chart") + (slug ? "-" + slug : "") + "-" + new Date(last).toISOString().slice(0, 10) + ".png";
    a.hidden = true;
    a.click();
    root.removeChild(a);
  }

  // ---- full screen ----
  function fsElement() { return doc.fullscreenElement || doc.webkitFullscreenElement || null; }
  function toggleFull() {
    if (fullOn) {
      if (fsElement() === root) { var ex = doc.exitFullscreen || doc.webkitExitFullscreen; if (ex) ex.call(doc); }
      else setFull(false, false);
      return;
    }
    var req = root.requestFullscreen || root.webkitRequestFullscreen;
    if (!req) { setFull(true, true); return; }
    try {
      var pr = req.call(root);
      if (pr && pr.then) pr.then(null, function () { setFull(true, true); });
    } catch (e) { setFull(true, true); }
  }
  // fallback: the browser refused full screen, so the chart fills the window instead.
  function setFull(onOff, fallback) {
    fullOn = onOff;
    root.classList.remove("ec-full", "ec-max");
    if (onOff) root.classList.add(fallback ? "ec-max" : "ec-full");
    refreshToolbar();
    want(EC_FLAGS.layout | EC_FLAGS.base);
  }
  on(doc, "fullscreenchange", function () { var f = fsElement() === root; if (f !== fullOn || f) setFull(f, false); });
  on(doc, "webkitfullscreenchange", function () { var f = fsElement() === root; if (f !== fullOn) setFull(f, false); });
  on(root, "keydown", function (e) { if (e.key === "Escape" && root.classList.contains("ec-max") && !openMenu) { setFull(false, false); } });

  // ---- themes ----
  var mqDark = null;
  try { mqDark = win.matchMedia ? win.matchMedia("(prefers-color-scheme: dark)") : null; } catch (e) { mqDark = null; }
  function applyTheme() {
    var t = LK.theme || o.theme, dark = t === "dark" || (t === "auto" && !!(mqDark && mqDark.matches));
    root.classList.remove("ec-dark", "ec-light");
    if (t === "dark" || t === "light" || t === "auto") root.classList.add(dark ? "ec-dark" : "ec-light");
    readPalette();
    want(EC_FLAGS.base | EC_FLAGS.over);
  }
  // A colour the canvas understands, as [r, g, b, a]; null when it does not (the canvas keeps its old colour then).
  function canvasColor(v) {
    if (!bctx) return ecRgb(v);
    if (/^[A-Z][A-Za-z]+$/.test(v)) return axSysColor(v); // R5-access
    var probe = "#010203";
    bctx.fillStyle = probe;
    bctx.fillStyle = v;
    var r = String(bctx.fillStyle);
    if (r.toLowerCase() === probe && v.toLowerCase() !== probe) return null;
    return ecRgb(r) || ecRgb(v);
  }
  // R5-access: a system colour (Canvas, CanvasText ...: chart.css names them when the reader's system forces its own colours,
  // as Windows' contrast themes do) as the page shows it, read from an element that has it.
  function axSysColor(v) {
    if (!win.getComputedStyle) return null;
    var e = mk("span", "ec-vh", root), c = null;
    e.style.color = v;
    try { c = ecRgb(win.getComputedStyle(e).color); } catch (x) { c = null; }
    root.removeChild(e);
    return c;
  }
  // The colours: chart.css's --ec-* properties as the page has them, else the light or dark fallbacks.
  function readPalette() {
    var cs = null;
    try { cs = win.getComputedStyle ? win.getComputedStyle(root) : null; } catch (e) { cs = null; }
    function raw(name) { return cs && cs.getPropertyValue ? String(cs.getPropertyValue(name) || "").trim() : ""; }
    function get(name, fb) { var v = raw(name), c = v ? canvasColor(v) : null; return c || ecRgb(fb); }
    var forced = root.classList.contains("ec-dark") ? EC_DARK : root.classList.contains("ec-light") ? EC_LIGHT : null;
    var bgC = get("--ec-bg", (forced || EC_LIGHT).bg), dark = ecLum(bgC) < 0.2, fb = forced || (dark ? EC_DARK : EC_LIGHT);
    axAll("colors", dark); // R5-access: the reader's own rise and fall colours, as --ec-look-rise and --ec-look-fall
    var P2 = { bgC: bgC, inkC: get("--ec-ink", fb.ink), mutedC: get("--ec-muted", fb.muted), lineC: get("--ec-line", fb.line), riseC: get(raw("--ec-look-rise") ? "--ec-look-rise" : "--ec-rise", fb.rise), fallC: get(raw("--ec-look-fall") ? "--ec-look-fall" : "--ec-fall", fb.fall), accentC: get("--ec-accent", fb.accent) };
    pal = { dark: dark, font: raw("--ec-font") || fb.font, ind: dark ? EC_IND_DARK : EC_IND_LIGHT, cmp: dark ? EC_CMP_DARK : EC_CMP_LIGHT };
    for (var k in P2) { pal[k] = P2[k]; pal[k.slice(0, -1)] = ecRgba(P2[k], 1); }
    pal.lineS = pal.line;
    pal.grid = ecRgba(pal.lineC, dark ? 0.6 : 0.75);
    pal.cross = ecRgba(pal.mutedC, 0.9);
    measureCache = {};
    if (LG.length) for (var j = 0; j < LG.length; j++) for (var q = 0; q < LG[j].vals.length; q++) {
      var it = LG[j].vals[q].it, sp = LG[j].vals[q].spans, at = LG[j].vals[q].at || [];
      for (var m = 0; m < at.length && m + (it.R.vol ? 1 : 0) < sp.length; m++) sp[m + (it.R.vol ? 1 : 0)].style.color = indColor(it, at[m]);
    }
  }
  var pageMo = null, away = false;
  function themeNow() { readPalette(); want(EC_FLAGS.base | EC_FLAGS.over | EC_FLAGS.legend); }
  function pageWatch() { pageMo.observe(doc.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-palette", "data-moves", "class"] }); }
  // A chart whose element the page took out of the document without destroy() holds nothing of the page while it is out:
  // its listeners on the document and on media queries, and the theme's watch, kept its bars in memory for good (131 MB for
  // 100 charts of 5,000 bars). Put back, it has them again, and the theme of that moment. Each frame looks (frame()), and
  // the size's watch on the chart's own element asks for one when the element goes and when it is back, so only a
  // browser that has that watch lets go. An add-on that holds charts in a list of its own has the hook rest(yes).
  // (Safari itself keeps an element that was watched and went before it was ever shown: a chart made and taken out in
  // one breath stays in memory there.)
  function awayNow(yes) {
    if (yes === away || dead || !win.ResizeObserver) return;
    away = yes;
    for (var k = 0; k < docListeners.length; k++) { var l = docListeners[k]; l[0][yes ? "removeEventListener" : "addEventListener"](l[1], l[2], l[3]); }
    if (pageMo) { if (yes) pageMo.disconnect(); else pageWatch(); }
    axAll("rest", yes);
    if (!yes) { if (o.theme === "auto" || o.theme === "site") applyTheme(); themeNow(); }
  }
  function themeWatch() {
    if (win.MutationObserver && doc.documentElement) {
      pageMo = new win.MutationObserver(themeNow);
      pageWatch();
      obs.push(pageMo);
    }
    if (mqDark) {
      var f = function () { if (o.theme === "auto" || o.theme === "site") applyTheme(); };
      if (mqDark.addEventListener) on(mqDark, "change", f);
      else if (mqDark.addListener) { mqDark.addListener(f); obs.push({ disconnect: function () { mqDark.removeListener(f); } }); }
    }
    if (win.ResizeObserver) {
      var ro = new win.ResizeObserver(function () { want(EC_FLAGS.layout | EC_FLAGS.base); });
      ro.observe(root);
      if (o.within) ro.observe(el);
      obs.push(ro);
    } else on(win, "resize", function () { want(EC_FLAGS.layout | EC_FLAGS.base); });
  }
  // The mark, a link everywhere but on exchanges.com (there only where the page asks: options.credit.href), and the
  // data's source line.
  function markPut() { ecmPut(doc, win, credit, o.credit ? safeHref(o.credit.href) : ""); }
  var markGuard = ecmGuard(win, stage, credit, markPut);
  function safeHref(h) { h = String(h || ""); return /^(https?:\/\/|\/(?!\/))/i.test(h) ? h : ""; }
  function updateMeta() {
    markPut();
    markGuard.now();
    var s = o.source;
    while (source.firstChild) source.removeChild(source.firstChild);
    source.hidden = !(s && s.text);
    if (s && s.text) {
      var hh = safeHref(s.href);
      if (hh) { var a = mk("a", "", source); a.href = hh; a.textContent = String(s.text); if (s.rel) attr(a, "rel", s.rel); }
      else source.textContent = String(s.text);
    }
    // The business licence's hook (the block "Business licence" before the start of ecCreate).
    licApply();
  }

  // ======================================================================================================================
  // 14. Drawings
  // ======================================================================================================================
  // Lines, shapes, a note and two Fibonacci tools on the overlay of the price pane. Each is kept in time and price, not
  // in pixels, so it stays on its bars through zooming, scrolling, new data and a change of scale:
  //   { id, type, points: [{ t, price }, ...], color?, text? }
  // The types and their points (EC_DRAW): two for trend, ray (on past its second point to the edge), xline (on past
  // both), arrow, rect (two corners), measure (the price range: change, % and bars between two points) and fib
  // (retracement); one for hline (its price; t only places its handle), hray (from the point to the right edge), vline
  // (its time) and text (a note the reader types, in text); three for channel (a trend line and its parallel through the
  // third point) and fibext (extension: the move from the first point to the second, laid off from the third).
  // Placing: choose a tool in the Draw menu, then click each point (or press, drag and let go for the first two). With
  // the keyboard: choose the tool, move the crosshair with the arrow keys, Enter at each point. A text note then opens a
  // box to type in: Enter keeps it, Escape drops it. With the magnet on (o.magnet, a switch in the menu) a point placed
  // within a few pixels of a bar's open, high, low or close takes that price.
  // Editing: click a drawing to select it, drag a handle to move that point or the drawing to move it all; Delete or
  // Backspace removes the selected one, Escape lets go, Enter or a double-click edits a selected note. Every change is
  // reported through on("drawings", list).
  drawings = [];
  var tool = null, draft = null, drawSel = null, drawHot = null, dragD = null, swallowUp = false, drawSeq = 0, dTouch = false, noteEd = null, rangeBy = "";
  var EC_FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
  var DRAW_TYPES = EC_DRAW;
  // ---- round 4: the drawing plugin's side of this chart (src/chart-drawings2.js, registered by ecDrawPlugin) ----
  // DX is the plugin's helper for this chart, or EC_DX_OFF (which does nothing) when no plugin is loaded. The one-line
  // hooks marked "DX" in this section hand it its own types, the style every drawing may have (width, dash, locked),
  // the Draw menu's Hide switch, copy and paste, and the bar of buttons over a selected drawing.
  var DX = EC_DXP ? EC_DXP.make({
    st: function () { return { o: o, W: W, D: D, pal: pal, L: L, view: view, sel: drawSel, hot: drawHot, tool: tool, draft: draft, drag: dragD, note: noteEd }; },
    pane: dPane, xy: dXY, Y: Y, U: U, xOf: xOf, timeAt: timeAt, iAt: indexAtTime, far: dFar, shape: dShape,
    R: R, font: font, textW: textW, priceText: priceText, chgText: chgText, pctText: pctText, priceDp: priceDp, dateText: dateText, intraday: intraday,
    halo: haloOn, line: dLine, fill: dFill, head: dHead, handle: dHandle, color: dColor,
    mk: mk, attr: attr, on: on, stage: stage, doc: doc, hint: dHint, finger: finger, announce: announce, emit: emit, over: function () { want(EC_FLAGS.over); },
    find: dFind, all: function () { return rp ? drawings.filter(function (dr) { return !rpLate(dr); }) : drawings; }, // R8-faults: rp
    setView: setView, select: dSelect, changed: drawChanged, remove: dRemove, add: dAdd, copy: dCopy,
    load: function (x) { return ecDrawings([x])[0] || null; },
    barMore: function (row, b, s) { axAll("drawBar", row, b, s); }, // R6-alerts: add-ons put a button into the selected drawing's bar
    put: function (dr) { dr.id = dNewId(); drawings.push(dr); dSelect(dr.id); drawChanged(); }
  }) : EC_DX_OFF;
  function dFull(dr) { return dr.type === "vline" || DX.full(dr); }

  function dPane() { return panes[0] || null; }
  function dColor(dr) { return dr.color && canvasColor(dr.color) ? dr.color : pal.accent; }
  function dOk(a) { return a && a.x === a.x && a.y === a.y; }
  // A point { t, price } on the screen (CSS pixels); NaN where it cannot be shown (a price at or below 0 on a log scale).
  function dXY(pt) {
    var p = dPane();
    return { x: ecOk(pt.t) ? xOf(indexAtTime(pt.t)) : NaN, y: p && ecOk(pt.price) ? Y(p, p.F.f(pt.price)) : NaN };
  }
  // The point under the pointer: the time of the nearest bar (or a bar's place past either end), the price at the row;
  // with the magnet on, the open, high, low or close of that bar when one is within a few pixels of the row.
  function dAt(pt, touch) {
    var p = dPane(), i = Math.round(view.from + pt.x / L.sp);
    var at = { t: timeAt(i), price: p ? p.F.g(U(p, ecClamp(pt.y, p.top, p.top + p.h))) : NaN };
    if (p && o.magnet === true && i >= 0 && i < D.n) {
      var cand = D.hasOHLC || fromCloses() ? [D.o[i], D.h[i], D.l[i], D.c[i]] : [D.c[i]], best = touch ? 24 : 12;
      for (var k = 0; k < cand.length; k++) {
        if (!ecOk(cand[k])) continue;
        var dd = Math.abs(Y(p, p.F.f(cand[k])) - pt.y);
        if (dd <= best) { best = dd; at.price = cand[k]; }
      }
    }
    return at;
  }
  function dNear(a, b, r) { return Math.abs(a.x - b.x) <= r && Math.abs(a.y - b.y) <= r; }
  function dSeg(pt, a, b) {
    var dx = b.x - a.x, dy = b.y - a.y, q = dx * dx + dy * dy, f = q ? ecClamp(((pt.x - a.x) * dx + (pt.y - a.y) * dy) / q, 0, 1) : 0;
    var x = a.x + f * dx - pt.x, y = a.y + f * dy - pt.y;
    return Math.sqrt(x * x + y * y);
  }
  // The point past b on the line from a through b, far enough to leave the plot (the overlay's clip cuts it).
  function dFar(a, b) {
    var dx = b.x - a.x, dy = b.y - a.y, len = Math.sqrt(dx * dx + dy * dy);
    if (!len) return { x: b.x, y: b.y };
    var f = (L.W + L.H) * 2 / len;
    return { x: b.x + dx * f, y: b.y + dy * f };
  }
  // A channel's parallel: how far (in scale units) its third point lies from the line through the first two, at the
  // third point's time; the parallel's two ends follow from it.
  function dChanOff(dr) {
    var p = dPane(), A = dr.points[0], B = dr.points[1], C = dr.points[2];
    if (!p || !C) return 0;
    var ia = indexAtTime(A.t), ib = indexAtTime(B.t), ic = indexAtTime(C.t), ua = p.F.f(A.price), ub = p.F.f(B.price), uc = p.F.f(C.price);
    return ib === ia ? uc - ua : uc - (ua + (ub - ua) * (ic - ia) / (ib - ia));
  }
  // The third point put back on the parallel at the first point's time, the form a finished channel is kept in.
  function dChanSet(dr, off) {
    var p = dPane(), A = dr.points[0], pr = p ? p.F.g(p.F.f(A.price) + off) : NaN;
    if (ecOk(pr)) dr.points[2] = { t: A.t, price: pr };
  }
  // The shape of a drawing on the screen: the segments that select it, its handles ({ x, y, k }: k a point's place or
  // the name of a corner or end that is not one of its points) and, for a box, the box that selects it.
  function dShape(dr) {
    var P = [], out = { segs: [], handles: [], box: null, ok: false, P: P };
    if (rp && rpLate(dr)) return out; // R8-faults
    if (DX.has(dr.type) || DX.off(dr)) return DX.shape(dr); // DX
    var p = dPane(), k;
    for (k = 0; k < dr.points.length; k++) P.push(dXY(dr.points[k]));
    var A = P[0], B = P[1], T = dr.type, top = p ? p.top : 0, bot = p ? p.top + p.h : 0;
    if (T === "hline") {
      if (!(A.y === A.y)) return out;
      out.segs.push([{ x: -1e5, y: A.y }, { x: 1e5, y: A.y }]);
      if (A.x === A.x) out.handles.push({ x: A.x, y: A.y, k: 0 });
    } else if (T === "vline") {
      if (!(A.x === A.x)) return out;
      out.segs.push([{ x: A.x, y: top - 1e4 }, { x: A.x, y: bot + 1e4 }]);
      out.handles.push({ x: A.x, y: A.y === A.y ? A.y : top + (bot - top) / 2, k: 0 });
    } else if (T === "hray") {
      if (!dOk(A)) return out;
      out.segs.push([A, { x: Math.max(A.x, L.plotW) + 1e4, y: A.y }]);
      out.handles.push({ x: A.x, y: A.y, k: 0 });
    } else if (T === "text") {
      if (!dOk(A)) return out;
      out.handles.push({ x: A.x, y: A.y, k: 0 });
      out.segs.push([A, A]);
      var bx = dr._bx || { x0: A.x, y0: A.y - 24, x1: A.x + 60, y1: A.y };
      out.box = { x0: bx.x0, y0: bx.y0, x1: bx.x1, y1: bx.y1 };
    } else {
      if (!dOk(A) || !dOk(B)) return out;
      if (T === "ray") out.segs.push([A, dFar(A, B)]);
      else if (T === "xline") out.segs.push([dFar(B, A), dFar(A, B)]);
      else if (T === "rect" || T === "measure") {
        var c01 = { x: A.x, y: B.y }, c10 = { x: B.x, y: A.y };
        out.segs.push([A, c10], [c10, B], [B, c01], [c01, A]);
        out.box = { x0: Math.min(A.x, B.x), y0: Math.min(A.y, B.y), x1: Math.max(A.x, B.x), y1: Math.max(A.y, B.y) };
        if (T === "rect") out.handles.push({ x: c01.x, y: c01.y, k: "c01" }, { x: c10.x, y: c10.y, k: "c10" });
      } else if (T === "channel") {
        out.segs.push([A, B]);
        if (dr.points.length > 2 && p) {
          var off = dChanOff(dr), uA = p.F.f(dr.points[0].price), uB = p.F.f(dr.points[1].price);
          var A2 = { x: A.x, y: Y(p, uA + off) }, B2 = { x: B.x, y: Y(p, uB + off) };
          if (dOk(A2) && dOk(B2)) {
            out.segs.push([A2, B2]);
            out.handles.push({ x: A2.x, y: A2.y, k: "p0" }, { x: B2.x, y: B2.y, k: "p1" });
            out.par = [A2, B2];
          }
        }
      } else if (T === "fibext") {
        out.segs.push([A, B]);
        if (P[2] && dOk(P[2])) { out.segs.push([B, P[2]]); out.handles.push({ x: P[2].x, y: P[2].y, k: 2 }); }
      } else out.segs.push([A, B]);
      out.handles.unshift({ x: A.x, y: A.y, k: 0 }, { x: B.x, y: B.y, k: 1 });
    }
    out.ok = true;
    return out;
  }
  // The levels of a Fibonacci tool as [{ lv, u }] in scale units, with the span they are drawn over in pixels.
  function dLevels(dr, sh) {
    var p = dPane(), P = sh.P, out = { lv: [], x0: 0, x1: 0 };
    if (!p) return out;
    var f = function (k) { return p.F.f(dr.points[k].price); }, k;
    if (dr.type === "fib") {
      out.x0 = Math.min(P[0].x, P[1].x); out.x1 = Math.max(P[0].x, P[1].x);
      for (k = 0; k < EC_FIB.length; k++) out.lv.push({ lv: EC_FIB[k], u: f(1) + (f(0) - f(1)) * EC_FIB[k] });
    } else if (dr.points.length > 2 && dOk(P[2])) {
      out.x0 = P[2].x; out.x1 = P[2].x + Math.max(60, Math.abs(P[1].x - P[0].x));
      for (k = 0; k < EC_FIBX.length; k++) out.lv.push({ lv: EC_FIBX[k], u: f(2) + (f(1) - f(0)) * EC_FIBX[k] });
    }
    return out;
  }
  // The drawings at work in 3D (src/chart-draw3d.js). GL is the 3D view's side of it while its picture of the price is open: glass(), which
  // gives the bars, the view, the layout, the pane and the crosshair of a flat chart that is as large as the 3D chart's box and has its
  // prices from edge to edge; over() and bar(), called in place of painting the drawings and of placing their buttons; hit(touch), what
  // the reader sees under the pointer. inGlass(fn) runs fn, one of the functions of this section, on that chart in place of this one,
  // so that placing, moving, the magnet and the keys need no second version; what they report is told when this chart is back.
  var GL = null, glQ = null;
  function inGlass(fn) {
    var g = GL && !glQ && panes[0] ? GL.glass(panes[0]) : null, was = [D, view, L, cross, panes[0]], q, k;
    if (!g) return glQ ? fn() : undefined;
    q = glQ = [];
    D = SRC; view = g.view; L = g.L; cross = g.cross; panes[0] = g.pane;
    try { return fn(); } finally {
      D = was[0]; view = was[1]; L = was[2]; cross = was[3]; panes[0] = was[4];
      glQ = null;
      for (k = 0; k < q.length; k++) emit(q[k][0], q[k][1], q[k][2]);
    }
  }
  // The functions of this section for that view, as ctx.glass().
  function glassOf() {
    return {
      set: function (x) { GL = x; want(EC_FLAGS.over); }, run: inGlass, each: dEach, paint: dPaint, shape: dShape, down: drawDown, move: drawMove, up: drawUp, hover: drawHover,
      tap: tapTake, dbl: drawDbl, key: drawKey, tool: setTool, back: dBack, drop: dDrop, bar: DX.bar,
      st: function () { return { tool: tool, need: DRAW_TYPES[tool] || 0, draft: draft, sel: drawSel, drag: dragD, pick: pick, note: noteEd }; },
      // For the indicators there (src/chart-ind3d.js): ink(c, l, f) runs f with c as the base canvas and l as the chart's indicators.
      ink: function (c, l, f) { var b = bctx, q = inds; bctx = c; inds = l; try { f(); } finally { bctx = b; inds = q; } },
      on: drawOverlays, own: drawIndicator, fx: fxDraw, fit: autoscale, cut: ecVolTop, say: updateLegend, calc: ecIndCompute
    };
  }
  // Every drawing that is to be seen now, and last the one being placed: f(dr, isDraft, hot).
  function dEach(f) {
    if (DX.hidden() && !draft) return;
    if (draft && draft.kbd && cross.on) draft.pts[draft.phase] = { t: D.t[cross.i], price: D.c[cross.i] };
    for (var k = 0; k < drawings.length; k++) f(drawings[k], false, drawings[k].id === drawHot);
    if (draft) f({ type: draft.type, points: draft.pts.slice(0, draft.phase + 1) }, true, false);
  }
  // What was begun with this press, taken back: a second finger came, or the pointer was lost.
  function dBack() {
    if (dragD) dragBack(); else if (draft && draft.press) dDrop();
  }
  function dDrop() { draft = null; hint.classList.remove("ec-show"); want(EC_FLAGS.over); }
  // What of which drawing is under pt: { dr, part: a handle's k, or "body" }, the topmost first; null when none. A
  // drawing's handles are found while it is selected, and those of two-point lines always (as before).
  function dHit(pt, touch) {
    var r = touch ? 16 : 7, p = dPane(), k, j;
    if (DX.hidden()) return null; // DX
    if (GL) return GL.hit(touch);
    if (!p || pt.x < 0 || pt.x > L.plotW || pt.y < p.top || pt.y > p.top + p.h) return null;
    for (k = drawings.length - 1; k >= 0; k--) {
      var dr = drawings[k], sh = dShape(dr), sel = dr.id === drawSel;
      if (!sh.ok) continue;
      if (sel || DRAW_TYPES[dr.type] > 1) for (j = 0; j < sh.handles.length; j++) if (dNear(pt, sh.handles[j], r + 2)) return { dr: dr, part: sh.handles[j].k };
      for (j = 0; j < sh.segs.length; j++) if (dSeg(pt, sh.segs[j][0], sh.segs[j][1]) <= r) return { dr: dr, part: "body" };
      var b = sh.box;
      if (b && pt.x >= b.x0 - 2 && pt.x <= b.x1 + 2 && pt.y >= b.y0 - 2 && pt.y <= b.y1 + 2) return { dr: dr, part: "body" };
      if (dr.type === "fib" || dr.type === "fibext") {
        var lv = dLevels(dr, sh);
        for (j = 0; j < lv.lv.length; j++) {
          var yy = Y(p, lv.lv[j].u);
          if (pt.x >= lv.x0 - r && pt.x <= lv.x1 + r && Math.abs(pt.y - yy) <= r) return { dr: dr, part: "body" };
        }
      }
    }
    return null;
  }
  function dFind(id) { for (var k = 0; k < drawings.length; k++) if (drawings[k].id === id) return drawings[k]; return null; }
  function dNewId() { var id; do id = "d" + (++drawSeq); while (dFind(id)); return id; }
  function dCopy(dr) {
    var pts = [];
    for (var k = 0; k < dr.points.length; k++) pts.push(dr.type === "hline" ? { price: dr.points[k].price, t: dr.points[k].t } : { t: dr.points[k].t, price: dr.points[k].price });
    var out = { id: dr.id, type: dr.type, points: pts };
    if (dr.color) out.color = dr.color;
    if (dr.type === "text") out.text = dr.text || "";
    DX.copyOut(dr, out); // DX
    return out;
  }
  function drawList() { var out = []; for (var k = 0; k < drawings.length; k++) out.push(dCopy(drawings[k])); return out; }
  function drawChanged() { if (rp && drawSel) rp.own[drawSel] = true; want(EC_FLAGS.over); emit("drawings", drawList()); } // R8-faults: rp
  function dMode() {
    // While a tool is chosen or a drawing is selected, a touch on the chart is the drawing's, not the page's scroll.
    stage.classList[tool || drawSel || pick ? "add" : "remove"]("ec-drawing");
  }
  function dSelect(id) { var was = drawSel; drawSel = id; dMode(); want(EC_FLAGS.over); if (was !== id) emit("drawSelect", id || null); } // R5-ext: the event
  // R6-faults: a finger, not a mouse: the hints then say "tap".
  function finger() { return media("(pointer: coarse)"); }
  function dHint(text, ms) {
    hint.textContent = text;
    // R6-faults: under the legend, not in the middle, where the reader is about to click.
    hint.style.top = Math.round(Math.min(L.H * 0.4, (panes[0] ? panes[0].top + legendH(panes[0]) : 0) + 34)) + "px";
    hint.classList.add("ec-show");
    clearTimeout(hintTimer);
    hintTimer = setTimeout(function () { hint.classList.remove("ec-show"); }, ms || 2600);
  }
  function setTool(t) {
    noteDone(false);
    tool = DRAW_TYPES[t] ? t : null;
    if (tool && pick) { pick = ""; refreshToolbar(); }
    draft = null;
    if (tool) {
      drawSel = null;
      DX.show(); // DX
      var fg = finger(); // R6-faults
      dHint(DX.hintFor(tool) || (DRAW_TYPES[tool] === 1 ? fg ? W.rfTap1 : W.drawOne : DRAW_TYPES[tool] === 3 ? fg ? W.rfTap3 : W.drawThree : fg ? W.rfTap2 : W.drawHint));
      announce(ecFill(W.drawStart, { kind: W[tool] }));
    }
    dMode();
    want(EC_FLAGS.over);
  }
  function dAdd(type, pts) {
    var dr = { id: dNewId(), type: type, points: pts };
    if (rp) rp.own[dr.id] = true; // R8-faults
    if (type === "channel") dChanSet(dr, dChanOff(dr));
    DX.init(dr); // DX
    tool = DX.stay(type) ? type : null; draft = null;
    hint.classList.remove("ec-show");
    if (type === "text" || DX.isText(type)) { dr.text = ""; drawings.push(dr); dSelect(dr.id); noteEdit(dr, true); return dr; }
    drawings.push(dr);
    if (tool) want(EC_FLAGS.over); else dSelect(dr.id);
    announce(ecFill(W.drawAdded, { kind: W[type] }));
    drawChanged();
    return dr;
  }
  function dRemove(id, quiet) {
    for (var k = 0; k < drawings.length; k++) if (drawings[k].id === id) {
      var t = drawings[k].type;
      drawings.splice(k, 1);
      if (drawSel === id) drawSel = null;
      if (drawHot === id) drawHot = null;
      dMode();
      if (!quiet) { announce(ecFill(W.drawRemoved, { kind: W[t] })); drawChanged(); } else want(EC_FLAGS.over);
      return true;
    }
    return false;
  }
  // One more point of the drawing being placed: the draft is done when it has all its points.
  function dPlace(at) {
    var need = DRAW_TYPES[draft.type];
    draft.pts[draft.phase] = at;
    draft.phase++;
    if (draft.phase >= need && !DX.goesOn(draft)) { dAdd(draft.type, draft.pts.slice(0, draft.phase)); return true; } // DX
    draft.pts[draft.phase] = { t: at.t, price: at.price };
    if (draft.kbd) announce(DX.hintFor(draft.type, draft.phase) || W.drawThird);
    want(EC_FLAGS.over);
    return false;
  }

  // ---- the note's box: a text input over the chart (the text is drawn on the canvas, never written into the page) ----
  function noteEdit(dr, isNew) {
    noteDone(false);
    var p = dPane(), A = dXY(DX.textPt(dr)); // DX
    if (!p || !dOk(A)) return;
    var inp = mk("input", "ec-note-in", stage);
    inp.type = "text";
    inp.maxLength = 140;
    inp.value = dr.text || "";
    attr(inp, "aria-label", W.noteLabel);
    attr(inp, "autocomplete", "off");
    inp.style.left = Math.round(ecClamp(A.x, 0, Math.max(0, L.plotW - 160))) + "px";
    inp.style.top = Math.round(ecClamp(A.y - 34, p.top, p.top + p.h - 30)) + "px";
    noteEd = { inp: inp, dr: dr, isNew: isNew };
    dHint(W.noteHint, 4000);
    on(inp, "keydown", function (e) {
      e.stopPropagation();
      if (e.key === "Enter") { e.preventDefault(); noteDone(true); if (stage.focus) stage.focus(); }
      else if (e.key === "Escape") { e.preventDefault(); noteDone(false); if (stage.focus) stage.focus(); }
    });
    on(inp, "pointerdown", function (e) { e.stopPropagation(); });
    on(inp, "blur", function () { if (noteEd && noteEd.inp === inp) noteDone(true); });
    if (inp.focus) inp.focus();
  }
  // Closes the note's box: keep (what was typed, cleaned; an empty note is removed) or drop (a new note is removed, an
  // old one keeps its text).
  function noteDone(keep) {
    if (!noteEd) return;
    var g = noteEd, txt = keep ? ecDrawText(g.inp.value) : "";
    noteEd = null;
    out(g.inp);
    hint.classList.remove("ec-show");
    if (!dFind(g.dr.id)) return;
    if (keep && txt) {
      var was = g.dr.text;
      g.dr.text = txt;
      g.dr._bx = null;
      if (g.isNew) announce(ecFill(W.drawAdded, { kind: W[g.dr.type] || W.text }));
      if (g.isNew || was !== txt) drawChanged(); else want(EC_FLAGS.over);
    } else if (g.isNew || (keep && !txt)) dRemove(g.dr.id, g.isNew);
    else want(EC_FLAGS.over);
  }

  // ---- the pointer (called first by the chart's own pointer and touch handlers; true when the drawing took it) ----
  function drawDown(pt, z, e) {
    swallowUp = false;
    if (!D.n || !pal) return false;
    if (noteEd) noteDone(true);
    var p = dPane(), inPlot = z && z.k === "plot" && z.p === p;
    dTouch = !!(e && e.pointerType === "touch");
    if (pick) {
      if (!inPlot) { pickMode(""); return false; }
      capture(e);
      swallowUp = true;
      if (pick === "replay") rpStart(idxAt(pt.x));
      else { var ap = dAt(pt, dTouch).price; pickMode(""); emitAlert(ap); }
      return true;
    }
    if (!tool && inPlot && !GL) { // in 3D the lines are to look at
      var lk = lineAt(pt, dTouch);
      if (lk) { lineDrag = { ln: lk, y0: pt.y, moved: false }; capture(e); return true; }
    }
    if (tool) {
      if (!inPlot) { setTool(null); return false; }
      capture(e);
      var at = dAt(pt, dTouch);
      if (DRAW_TYPES[tool] === 1) { dAdd(tool, [at]); swallowUp = true; return true; }
      if (draft && draft.phase >= 1) { dPlace(at); swallowUp = true; return true; }
      draft = { type: tool, pts: [at, { t: at.t, price: at.price }], phase: 1, x0: pt.x, y0: pt.y, press: true };
      want(EC_FLAGS.over);
      return true;
    }
    var h = inPlot ? dHit(pt, dTouch) : null;
    // R8-faults: a finger moves only the drawing that is selected (a tap selects one: tapTake), and a locked one is moved by
    // nothing: any other drag that starts on a drawing scrolls the chart, as beside it.
    if (dTouch && !(h && h.dr.id === drawSel && !DX.why(h.dr))) return false;
    if (h) {
      dSelect(h.dr.id);
      if (DX.why(h.dr)) return false;
      var q = [];
      for (var k = 0; k < h.dr.points.length; k++) q.push({ i: ecOk(h.dr.points[k].t) ? indexAtTime(h.dr.points[k].t) : NaN, u: p.F.f(h.dr.points[k].price) });
      dragD = { dr: h.dr, part: h.part, x0: pt.x, y0: pt.y, q: q, moved: false, off: h.dr.type === "channel" ? dChanOff(h.dr) : 0, was: dCopy(h.dr).points };
      capture(e);
      return true;
    }
    if (drawSel) { drawSel = null; dMode(); want(EC_FLAGS.over); }
    return false;
  }
  // R8-faults: a tap selects the drawing under it, or lets go of the one selected; true when there is one.
  function tapTake(pt) {
    var h = dHit(pt, true);
    dSelect(h ? h.dr.id : null);
    return !!h;
  }
  // A second finger while one moves a drawing: that was the start of a pinch, and the drawing is put back.
  function dragBack() {
    var g = dragD;
    dragD = null;
    g.dr.points = g.was;
    g.dr._bx = null;
    DX.after(g.dr);
    want(EC_FLAGS.over);
  }
  function drawMove(pt) {
    var p = dPane();
    if (lineDrag) {
      if (!p) return true;
      var lg = lineDrag, pr = p.F.g(U(p, ecClamp(pt.y, p.top, p.top + p.h)));
      if (Math.abs(pt.y - lg.y0) > 2) lg.moved = true;
      if (lg.moved && ecOk(pr) && pr > 0) {
        lg.ln.price = +pr.toFixed(Math.min(12, Math.max(0, priceDp(pr) + 1)));
        lg.ln.moving = true;
        want(EC_FLAGS.base);
      }
      return true;
    }
    if (draft && p) {
      if (DX.draftMove(pt)) return true; // DX
      draft.pts[draft.phase] = dAt(pt, dTouch);
      if (!GL) crossAt(pt, "mouse");
      want(EC_FLAGS.over);
      return true;
    }
    if (dragD && p) {
      var g = dragD, dr = g.dr, dx = pt.x - g.x0, dy = pt.y - g.y0, T = dr.type, k;
      if (Math.abs(dx) + Math.abs(dy) > 2) g.moved = true;
      if (!g.moved) return true;
      if (rp) rp.own[dr.id] = true; // R8-faults
      if (g.part === "body") {
        var di = Math.round(dx / L.sp), du = -dy / p.h * (p.max - p.min);
        if (DX.move(g, di, du)) { want(EC_FLAGS.over); return true; } // DX
        for (k = 0; k < dr.points.length; k++) {
          var P0 = g.q[k], np = dr.points[k];
          if (P0.i === P0.i && T !== "hline") np.t = timeAt(Math.round(P0.i) + di);
          if (T === "vline" && !ecOk(np.price)) continue;
          var pr = p.F.g(P0.u + du);
          if (ecOk(pr)) np.price = pr;
        }
      } else {
        var at = dAt(pt, dTouch), A = dr.points[0], B = dr.points[1];
        if (DX.drag(g, at)) { dr._bx = null; want(EC_FLAGS.over); return true; } // DX
        if (g.part === "c01") { A.t = at.t; B.price = at.price; }
        else if (g.part === "c10") { B.t = at.t; A.price = at.price; }
        else if (g.part === "p0" || g.part === "p1") {
          var ia = indexAtTime(A.t), ib = indexAtTime(B.t), ua = p.F.f(A.price), ub = p.F.f(B.price), ip = indexAtTime(at.t);
          dChanSet(dr, p.F.f(at.price) - (ib === ia ? ua : ua + (ub - ua) * (ip - ia) / (ib - ia)));
        } else if (typeof g.part === "number" && dr.points[g.part]) {
          var pk = dr.points[g.part];
          if (T !== "hline") pk.t = at.t;
          if (T !== "vline" || ecOk(pk.price)) pk.price = at.price;
          if (T === "channel" && g.part < 2) dChanSet(dr, g.off);
        }
      }
      dr._bx = null;
      DX.after(dr); // DX
      want(EC_FLAGS.over);
      return true;
    }
    return false;
  }
  function drawUp(pt) {
    if (lineDrag) {
      var lg = lineDrag;
      lineDrag = null;
      lg.ln.moving = false;
      want(EC_FLAGS.base);
      if (lg.moved) emit("line", { id: lg.ln.id, price: lg.ln.price });
      else axAll("line", lg.ln); // R5-access: a line clicked, not dragged
      return true;
    }
    if (swallowUp) { swallowUp = false; return true; }
    if (draft && DX.draftUp(pt)) return true; // DX
    if (draft && draft.press) {
      // Pressed, dragged and let go: the first two points are placed. Pressed and let go in place: wait for a click.
      draft.press = false;
      if (Math.abs(pt.x - draft.x0) + Math.abs(pt.y - draft.y0) > 6) dPlace(dAt(pt, dTouch));
      return true;
    }
    if (draft) return true;
    if (dragD) {
      var g = dragD;
      dragD = null;
      if (g.moved) drawChanged();
      return true;
    }
    return false;
  }
  function drawHover(pt) {
    if (tool) return false;
    var h = dHit(pt, false), id = h ? h.dr.id : null;
    if (id !== drawHot) { drawHot = id; want(EC_FLAGS.over); }
    return !!h && !DX.why(h.dr); // R8-faults: a locked one is not moved
  }
  // A double-click on a note edits it; true when it did.
  function drawDbl(pt) {
    var h = dHit(pt, false);
    if (h && (h.dr.type === "text" || DX.isText(h.dr.type))) { dSelect(h.dr.id); noteEdit(h.dr, false); return true; }
    return !!h;
  }
  function drawKey(e) {
    var k = e.key;
    if (pick) {
      if (k === "Escape") { pickMode(""); return true; }
      if (k === "Enter" || k === " ") {
        // The keyboard's point: the bar under its crosshair (else, for a replay, the middle of the view; for an alert,
        // the last price).
        if (pick === "replay") rpStart(cross.on ? cross.i : (L.i0 + L.i1) / 2);
        else { var pz = cross.on ? D.c[cross.i] : NaN; pickMode(""); emitAlert(pz); }
        return true;
      }
    }
    if (DX.key(e)) return true; // DX
    if (k === "Escape") {
      if (draft || tool) { setTool(null); return true; }
      if (drawSel) { dSelect(null); dMode(); return true; }
      return false;
    }
    if ((k === "Delete" || k === "Backspace") && drawSel && !tool) return dRemove(drawSel);
    if (k === "Enter" && drawSel && !tool) {
      var s = dFind(drawSel);
      if (s && (s.type === "text" || DX.isText(s.type))) { noteEdit(s, false); return true; }
      return false;
    }
    if (tool && (k === "Enter" || k === " ")) {
      // The keyboard's point: the bar under its crosshair (the last bar when it is off), at that bar's close.
      var i = cross.on ? cross.i : lastIndex();
      if (i < 0) return true;
      var at = { t: D.t[i], price: D.c[i] };
      if (DRAW_TYPES[tool] === 1) dAdd(tool, [at]);
      else if (draft) dPlace(at);
      else { draft = { type: tool, pts: [at, { t: at.t, price: at.price }], phase: 1, kbd: true }; announce(ecFill(W.drawNext, { kind: W[tool] })); want(EC_FLAGS.over); }
      return true;
    }
    return false;
  }

  // ---- painting ----
  // Onto c (the overlay, or the picture toPNG makes: pic true leaves out the handles and the hover).
  function drawDrawings(c, pic) {
    var p = dPane();
    if (GL && !pic) { GL.over(); return; }
    if (!p || !pal || !D.n || (!drawings.length && !draft)) return;
    if (DX.hidden() && !draft) return; // DX
    if (draft && draft.kbd && cross.on) draft.pts[draft.phase] = { t: D.t[cross.i], price: D.c[cross.i] };
    c.save();
    c.beginPath();
    c.rect(0, R(p.top), R(L.plotW), R(p.h));
    c.clip();
    var tags = [], times = [], k;
    for (k = 0; k < drawings.length; k++) if (!dFull(drawings[k])) dPaint(c, drawings[k], !pic && drawings[k].id === drawSel, !pic && drawings[k].id === drawHot, tags);
    if (draft && !pic) dPaint(c, { type: draft.type, points: draft.pts.slice(0, draft.phase + 1) }, true, false, tags, true);
    c.restore();
    // Vertical lines cross every pane, down to the time axis.
    c.save();
    c.beginPath();
    c.rect(0, 0, R(L.plotW), R(L.timeTop));
    c.clip();
    for (k = 0; k < drawings.length; k++) if (dFull(drawings[k])) dPaint(c, drawings[k], !pic && drawings[k].id === drawSel, !pic && drawings[k].id === drawHot, tags, false, times);
    c.restore();
    // A horizontal line's price on the axis, as the chart's own lines have; a selected vertical line's date on the time axis.
    for (k = 0; k < tags.length; k++) tag(c, tags[k].text, tags[k].y, tags[k].col, ecTextOn(ecRgb(tags[k].col) || [0, 0, 0, 1]));
    for (k = 0; k < times.length; k++) {
      var d = L.dpr, tw = (textW(times[k].text, 11, 600) + 14) * d, pw = R(L.plotW), bx = ecClamp(times[k].x * d - tw / 2, 0, Math.max(0, pw - tw));
      c.fillStyle = times[k].col;
      c.fillRect(Math.round(bx), R(L.timeTop) + lw1(), Math.round(tw), L.timeH * d - lw1());
      c.font = font(11, 600);
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillStyle = ecTextOn(ecRgb(times[k].col) || [0, 0, 0, 1]);
      c.fillText(times[k].text, Math.round(bx + tw / 2), Math.round((L.timeTop + L.timeH / 2) * d));
    }
  }
  function dLine(c, a, b) { var d = L.dpr; c.beginPath(); c.moveTo(a.x * d, a.y * d); c.lineTo(b.x * d, b.y * d); c.stroke(); }
  function dFill(c, col, a) { c.fillStyle = ecRgba(ecRgb(col) || pal.accentC, a); }
  function dPaint(c, dr, sel, hot, tags, isDraft, times) {
    var d = L.dpr, col = dColor(dr), sh = dShape(dr), T = dr.type, P = sh.P, A, B, k, p = dPane();
    if (!sh.ok) return;
    A = P[0]; B = P[1];
    c.strokeStyle = col;
    c.lineWidth = (hot || sel ? 2 : 1.5) * d;
    c.lineCap = "round";
    if (c.setLineDash) c.setLineDash([]);
    DX.style(c, dr, sel, hot); // DX
    if (DX.has(T)) { DX.paint(c, dr, sh, sel, hot, tags, isDraft, times); return; } // DX
    if (T === "hline" || T === "hray") {
      var y = Math.round(A.y * d) + 0.5;
      c.beginPath(); c.moveTo(T === "hray" ? A.x * d : 0, y); c.lineTo(R(L.plotW), y); c.stroke();
      if (A.y >= p.top && A.y <= p.top + p.h && !(T === "hray" && A.x > L.plotW)) tags.push({ text: priceText(dr.points[0].price), y: A.y, col: col }); // R8-faults: hray
    } else if (T === "vline") {
      var x = Math.round(A.x * d) + 0.5;
      c.beginPath(); c.moveTo(x, 0); c.lineTo(x, R(L.timeTop)); c.stroke();
      if ((sel || hot) && times && A.x >= 0 && A.x <= L.plotW) times.push({ x: A.x, text: dateText(dr.points[0].t, intraday() ? "dayT" : "day"), col: col });
    } else if (T === "text") {
      dNote(c, dr, A, col, sel || hot);
    } else if (T === "fib" || T === "fibext") {
      dFib(c, dr, sh, col);
    } else if (T === "rect") {
      var bx = sh.box;
      dFill(c, col, pal.dark ? 0.12 : 0.09);
      c.fillRect(Math.round(bx.x0 * d), Math.round(bx.y0 * d), Math.max(1, Math.round((bx.x1 - bx.x0) * d)), Math.max(1, Math.round((bx.y1 - bx.y0) * d)));
      for (k = 0; k < sh.segs.length; k++) dLine(c, sh.segs[k][0], sh.segs[k][1]);
    } else if (T === "measure") {
      dMeasure(c, dr, sh);
    } else if (T === "channel") {
      if (sh.par) {
        var a2 = sh.par[0], b2 = sh.par[1];
        dFill(c, col, pal.dark ? 0.1 : 0.07);
        c.beginPath(); c.moveTo(A.x * d, A.y * d); c.lineTo(B.x * d, B.y * d); c.lineTo(b2.x * d, b2.y * d); c.lineTo(a2.x * d, a2.y * d); c.closePath(); c.fill();
        dLine(c, a2, b2);
        // The middle line, dashed.
        if (c.setLineDash) c.setLineDash([4 * d, 4 * d]);
        c.lineWidth = d;
        c.globalAlpha = 0.7;
        dLine(c, { x: (A.x + a2.x) / 2, y: (A.y + a2.y) / 2 }, { x: (B.x + b2.x) / 2, y: (B.y + b2.y) / 2 });
        c.globalAlpha = 1;
        if (c.setLineDash) c.setLineDash([]);
        c.lineWidth = (hot || sel ? 2 : 1.5) * d;
        DX.style(c, dr, sel, hot); // DX
      }
      dLine(c, A, B);
    } else {
      for (k = 0; k < sh.segs.length; k++) dLine(c, sh.segs[k][0], sh.segs[k][1]);
      if (T === "arrow") dHead(c, A, B, col);
    }
    if (sel) for (k = 0; k < sh.handles.length; k++) dHandle(c, sh.handles[k].x * d, sh.handles[k].y * d, col);
    c.strokeStyle = col;
    // While a line is being drawn or moved: its rise or fall in % and how many bars it spans.
    if ((isDraft || (dragD && dragD.dr === dr && dragD.moved)) && (T === "trend" || T === "ray" || T === "xline" || T === "arrow") && B) {
      var ia = indexAtTime(dr.points[0].t), ib = indexAtTime(dr.points[1].t), pa = dr.points[0].price, pb = dr.points[1].price;
      if (pa > 0 && ecOk(pb) && (ia !== ib || pa !== pb)) { // R6-faults: nothing to say after the first tap
        var txt = ecFill(W.drawMeasure, { pct: ecFmtPct((pb / pa - 1) * 100, 2, o.locale, true), bars: ecFmtNum(Math.round(Math.abs(ib - ia)), 0, o.locale) });
        c.font = font(11, 600);
        c.textAlign = B.x >= A.x ? "left" : "right";
        c.textBaseline = B.y <= A.y ? "bottom" : "top";
        haloOn(c, txt, (B.x + (B.x >= A.x ? 8 : -8)) * d, (B.y + (B.y <= A.y ? -6 : 6)) * d, col);
      }
    }
  }
  // An arrowhead at b, pointing away from a.
  function dHead(c, a, b, col) {
    var d = L.dpr, ang = Math.atan2(b.y - a.y, b.x - a.x), s = 11;
    if (!(ang === ang) || (a.x === b.x && a.y === b.y)) return;
    c.beginPath();
    c.moveTo(b.x * d, b.y * d);
    c.lineTo((b.x - s * Math.cos(ang - 0.42)) * d, (b.y - s * Math.sin(ang - 0.42)) * d);
    c.lineTo((b.x - s * Math.cos(ang + 0.42)) * d, (b.y - s * Math.sin(ang + 0.42)) * d);
    c.closePath();
    c.fillStyle = col;
    c.fill();
  }
  function dFib(c, dr, sh, col) {
    var d = L.dpr, p = dPane(), P = sh.P, lv = dLevels(dr, sh), k;
    if (!lv.lv.length) {
      // A Fibonacci extension with two of its points placed: the move it measures, dashed.
      if (c.setLineDash) c.setLineDash([4 * d, 4 * d]);
      c.lineWidth = d;
      dLine(c, P[0], P[1]);
      if (c.setLineDash) c.setLineDash([]);
      return;
    }
    var x0 = Math.round(lv.x0 * d), x1 = Math.round(lv.x1 * d), ys = [];
    for (k = 0; k < lv.lv.length; k++) ys.push(Y(p, lv.lv[k].u));
    var yTop = Math.min.apply(null, ys), yBot = Math.max.apply(null, ys);
    // Faint fill across the levels, a little stronger between 38.2% and 61.8% of a retracement, where prices most often
    // turn (and between 1 and 1.618 of an extension).
    dFill(c, col, pal.dark ? 0.07 : 0.05);
    c.fillRect(x0, Math.round(yTop * d), Math.max(1, x1 - x0), Math.round((yBot - yTop) * d));
    // (Levels 2 and 4: 0.382 and 0.618 of a retracement, 1 and 1.618 of an extension.)
    var g1 = 2, g2 = 4;
    if (lv.lv[g1] && lv.lv[g2]) {
      var ya = Y(p, lv.lv[g1].u), yb = Y(p, lv.lv[g2].u);
      dFill(c, col, pal.dark ? 0.09 : 0.07);
      c.fillRect(x0, Math.round(Math.min(ya, yb) * d), Math.max(1, x1 - x0), Math.round(Math.abs(ya - yb) * d));
    }
    c.font = font(10.5, 600);
    c.textAlign = "left";
    c.textBaseline = "bottom";
    var lastY = Infinity, ends = [0, 1], plotR = (L.plotW || L.W - L.axisW) * d;
    for (k = 0; k < lv.lv.length; k++) {
      var L0 = lv.lv[k].lv, yy = ys[k], yr = Math.round(yy * d) + 0.5, edge = ends.indexOf(L0) >= 0;
      c.globalAlpha = edge ? 1 : 0.75;
      c.strokeStyle = col;
      c.lineWidth = (edge ? 1.5 : 1) * d;
      c.beginPath(); c.moveTo(x0, yr); c.lineTo(x1, yr); c.stroke();
      c.globalAlpha = 1;
      // The level's label, unless the one before is too close to read (narrow levels).
      var price = p.F.g(lv.lv[k].u);
      if (Math.abs(yy - lastY) >= 14 && x1 - x0 > 40 * d && x1 > 0 && x0 < plotR) { // R8-faults: while the levels are in view
        // Kept clear of the price axis: a label that would run under it moves left, to end at the plot's edge.
        var lab = ecFmtNum(L0, ecDecimalsOf(L0), o.locale) + " (" + priceText(price) + ")";
        var lw = c.measureText ? c.measureText(lab).width : lab.length * 6 * d;
        haloOn(c, lab, Math.max(4 * d, Math.min(x0 + 4 * d, plotR - 4 * d - lw)), yr - 2 * d, col);
        lastY = yy;
      }
    }
    // The points that were placed, joined by a dashed line.
    if (c.setLineDash) c.setLineDash([4 * d, 4 * d]);
    c.strokeStyle = col;
    c.lineWidth = d;
    c.globalAlpha = 0.6;
    for (k = 0; k < sh.segs.length; k++) dLine(c, sh.segs[k][0], sh.segs[k][1]);
    c.globalAlpha = 1;
    if (c.setLineDash) c.setLineDash([]);
  }
  // The price range: a box between the two points in the colour of the move, arrows across it, and its change in
  // price, in percent and in bars.
  function dMeasure(c, dr, sh) {
    var d = L.dpr, A = sh.P[0], B = sh.P[1], bx = sh.box, pa = dr.points[0].price, pb = dr.points[1].price, up = pb >= pa;
    var col = up ? pal.rise : pal.fall, mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
    dFill(c, col, pal.dark ? 0.16 : 0.12);
    c.fillRect(Math.round(bx.x0 * d), Math.round(bx.y0 * d), Math.max(1, Math.round((bx.x1 - bx.x0) * d)), Math.max(1, Math.round((bx.y1 - bx.y0) * d)));
    c.strokeStyle = col;
    c.lineWidth = 1.5 * d;
    dLine(c, { x: mx, y: A.y }, { x: mx, y: B.y });
    dHead(c, { x: mx, y: A.y }, { x: mx, y: B.y }, col);
    dLine(c, { x: A.x, y: my }, { x: B.x, y: my });
    dHead(c, { x: A.x, y: my }, { x: B.x, y: my }, col);
    var ia = indexAtTime(dr.points[0].t), ib = indexAtTime(dr.points[1].t);
    var txt = ecFill(W.measureText, { change: chgText(pb - pa, priceDp(Math.abs(pa) || Math.abs(pb)), Math.abs(pa) || Math.abs(pb)), pct: pa > 0 ? pctText((pb / pa - 1) * 100) : EC_DASH, bars: ecFmtNum(Math.round(Math.abs(ib - ia)), 0, o.locale) });
    var tw = textW(txt, 11.5, 600) + 14, th = 22, p = dPane();
    if (bx.x1 < 0 || bx.x0 > L.plotW || bx.y1 < p.top || bx.y0 > p.top + p.h) return; // R8-faults: no label of a range out of view
    var lx = ecClamp(mx - tw / 2, 2, Math.max(2, L.plotW - tw - 2)), ly = up ? bx.y0 - th - 6 : bx.y1 + 6;
    ly = ecClamp(ly, p.top + 2, p.top + p.h - th - 2);
    c.fillStyle = col;
    c.fillRect(Math.round(lx * d), Math.round(ly * d), Math.round(tw * d), Math.round(th * d));
    c.font = font(11.5, 600);
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = ecTextOn(ecRgb(col) || [0, 0, 0, 1]);
    c.fillText(txt, Math.round((lx + tw / 2) * d), Math.round((ly + th / 2) * d));
  }
  // A note: a dot at its point and its text in a box above and to the right, the box kept for hit-testing.
  function dNote(c, dr, A, col, strong) {
    var d = L.dpr, txt = dr.text || "", p = dPane();
    c.beginPath(); c.arc(A.x * d, A.y * d, 3 * d, 0, Math.PI * 2); c.fillStyle = col; c.fill();
    if (!txt) return;
    var tw = Math.min(textW(txt, 12.5, 600), 320) + 16, th = 24, x0 = A.x + 2, y0 = A.y - th - 6;
    if (y0 < p.top + 2 && A.y >= p.top) y0 = A.y + 6; // R8-faults: a point over the pane keeps its words there
    dr._bx = { x0: x0, y0: y0, x1: x0 + tw, y1: y0 + th };
    c.fillStyle = ecRgba(pal.bgC, 0.94);
    c.fillRect(Math.round(x0 * d), Math.round(y0 * d), Math.round(tw * d), Math.round(th * d));
    c.lineWidth = (strong ? 2 : 1.25) * d;
    c.strokeStyle = col;
    if (c.strokeRect) c.strokeRect(Math.round(x0 * d) + 0.5, Math.round(y0 * d) + 0.5, Math.round(tw * d) - 1, Math.round(th * d) - 1);
    c.save();
    c.beginPath();
    c.rect(Math.round(x0 * d), Math.round(y0 * d), Math.round(tw * d), Math.round(th * d));
    c.clip();
    c.font = font(12.5, 600);
    c.textAlign = "left";
    c.textBaseline = "middle";
    c.fillStyle = pal.ink;
    c.fillText(txt, Math.round((x0 + 8) * d), Math.round((y0 + th / 2) * d));
    c.restore();
  }
  function dHandle(c, x, y, col) {
    var d = L.dpr;
    c.beginPath();
    c.arc(x, y, 4.5 * d, 0, Math.PI * 2);
    c.fillStyle = pal.bg;
    c.fill();
    c.lineWidth = 2 * d;
    c.strokeStyle = col;
    c.stroke();
  }
  function haloOn(c, s, x, y, color) {
    if (c.strokeText) { c.lineWidth = 3 * L.dpr; c.lineJoin = "round"; c.strokeStyle = ecRgba(pal.bgC, 0.85); c.strokeText(s, x, y); }
    c.fillStyle = color;
    c.fillText(s, x, y);
  }

  // ---- the menu ----
  // The tools in three groups under their headings, then the magnet, Remove all drawings and, where the chart's
  // settings are kept in the browser, Reset chart.
  function drawMenu() {
    var box = mk("div", "ec-draw-menu");
    attr(box, "role", "menu");
    attr(box, "aria-label", W.draw);
    for (var g = 0; g < EC_DRAW_GROUPS.length; g++) {
      var grp = mk("div", "ec-mg", box), hd = mk("div", "ec-mh", grp);
      hd.id = uid + "-mg" + g;
      hd.textContent = W[EC_DRAW_GROUPS[g][0]];
      attr(grp, "role", "group");
      attr(grp, "aria-labelledby", hd.id);
      for (var j = 0; j < EC_DRAW_GROUPS[g][1].length; j++) (function (t) {
        var b = menuItem(grp, W[t], tool === t, function () { closeMenu(false); setTool(t); if (stage.focus) stage.focus(); }), ic = icon(t, b); // R6-faults: each tool with its picture
        if (ic) b.insertBefore(ic, b.firstChild);
      })(EC_DRAW_GROUPS[g][1][j]);
    }
    mk("div", "ec-msep", box);
    menuItem(box, W.magnet, o.magnet === true, function () {
      o.magnet = o.magnet !== true;
      closeMenu(true);
      emit("options", { magnet: o.magnet });
    }, "menuitemcheckbox");
    DX.menu(box, menuItem, function () { closeMenu(true); }); // DX
    var clr = menuItem(box, W.clearDraw, null, function () {
      closeMenu(true);
      if (!drawings.length) return;
      noteDone(false);
      drawings = []; drawSel = drawHot = null; dragD = null; dMode();
      drawChanged();
    }, "menuitem");
    if (!drawings.length || DX.why()) clr.disabled = true;
    if (layKey()) menuItem(box, W.resetChart, null, function () { closeMenu(true); resetLayout(); }, "menuitem");
    return box;
  }
  // Drawings handed in (saved earlier from on("drawings")): those that make sense are kept, the rest left out.
  function setDrawings(list) {
    var clean = ecDrawings(list), out = [];
    drawings = [];
    for (var k = 0; k < clean.length; k++) {
      var dr = clean[k];
      if (!dr.id || dFind(dr.id)) dr.id = dNewId();
      drawings.push(dr);
      out.push(dr);
    }
    noteDone(false);
    drawSel = drawHot = null; dragD = null; draft = null;
    dMode();
    want(EC_FLAGS.over);
  }

  // ---- saved layouts ----
  // With o.remember set to a name for the market (the page opts in; the embeds never do), the reader's own choices for
  // it are kept in the storage the page hands in (o.storage: this browser's local storage) only, under "exc.ch." and that name, and brought back on the next visit:
  // the chart type, the scale, the indicators, the drawings and the magnet. Only what the reader changed is kept, so a
  // page's later choices still apply to the rest. A page's own setOptions() calls win over a kept choice from then on.
  // "Reset chart" in the Draw menu forgets them and puts back what the page asked for. A list under "exc.ch" keeps the
  // newest EC_LAYOUT_MAX markets; older ones are dropped.
  var layOwn = {}, layBase = null, layQuiet = false;
  function layKey() { var r = o.remember; return typeof r === "string" && r ? "exc.ch." + r.slice(0, 160) : ""; }
  // The page hands its storage in (o.storage, e.g. the window's local storage), so the engine itself never names it and the
  // embeds, which pass none, cannot keep anything.
  function layStore() { var s = o.storage; return s && typeof s.getItem === "function" ? s : null; }
  function layGet(k) { var s = layStore(); if (!s) return null; try { return s.getItem(k); } catch (e) { return null; } }
  function laySet(k, v) { var s = layStore(); if (!s) return; try { if (v === null) s.removeItem(k); else s.setItem(k, v); } catch (e) { /* full or refused */ } }
  // The list of kept markets, newest last: the one named moves to the end (or leaves when gone); the oldest go past the
  // limit.
  function layIndex(k, gone) {
    var idx = [], raw = layGet("exc.ch"), j;
    try { idx = JSON.parse(raw || "[]"); } catch (e) { idx = []; }
    if (!idx || typeof idx.length !== "number") idx = [];
    var keep = [];
    for (j = 0; j < idx.length; j++) if (typeof idx[j] === "string" && idx[j] !== k && idx[j].indexOf("exc.ch.") === 0) keep.push(idx[j]);
    if (!gone) keep.push(k);
    while (keep.length > EC_LAYOUT_MAX) laySet(keep.shift(), null);
    laySet("exc.ch", keep.length ? JSON.stringify(keep) : null);
  }
  function layRead() { var k = layKey(); return k ? ecLayoutParse(layGet(k)) : null; }
  function layWrite() {
    var k = layKey();
    if (!k) return;
    var x = {}, any = false;
    if (layOwn.type && EC_TYPES.indexOf(o.type) >= 0) { x.type = o.type; any = true; }
    if (layOwn.scale && forcedPct === null) { x.scale = scaleMode(); any = true; }
    if (layOwn.ind) { x.ind = ecLayoutInd(o.indicators); any = true; }
    if (layOwn.dr) { x.dr = drawList(); any = true; }
    if (layOwn.mag) { x.mag = o.magnet === true; any = true; }
    if (layOwn.ts && o.typeSettings) { x.ts = o.typeSettings; any = true; } // TY
    if (ivLayOut(x)) any = true; // R5-data
    if (!any) { laySet(k, null); layIndex(k, true); return; }
    laySet(k, ecLayoutText(x));
    layIndex(k, false);
  }
  // What the reader changed, from the chart's own "options" and "drawings" reports.
  function layTouched(name, a) {
    if (layQuiet || !layKey()) return;
    if (name === "drawings") layOwn.dr = 1;
    else if (a) {
      if ("type" in a) layOwn.type = 1;
      if ("scale" in a) layOwn.scale = 1;
      if ("indicators" in a) layOwn.ind = 1;
      if ("magnet" in a) layOwn.mag = 1;
      if ("typeSettings" in a) layOwn.ts = 1; // TY
      if ("interval" in a) layOwn.iv = 1; // R5-data
      if ("separators" in a) layOwn.sep = 1;
      if ("countdown" in a) layOwn.cd = 1;
    }
    layWrite();
  }
  // Puts a kept layout on the chart (before setData or between data; the caller redraws).
  function layApply(x) {
    layOwn = {};
    if (!x) return;
    if (x.type) { o.type = x.type; HA = HAB = null; layOwn.type = 1; }
    if (x.scale) { o.scale = x.scale; forcedPct = null; if (panes[0]) panes[0].auto = true; layOwn.scale = 1; }
    if (x.ind) { o.indicators = x.ind; layOwn.ind = 1; }
    if (typeof x.mag === "boolean") { o.magnet = x.mag; layOwn.mag = 1; }
    if (x.ts) { o.typeSettings = x.ts; layOwn.ts = 1; } // TY
    if (x.iv) { o.interval = x.iv; layOwn.iv = 1; } // R5-data
    if (typeof x.sep === "boolean") { o.separators = x.sep; layOwn.sep = 1; }
    if (typeof x.cd === "boolean") { o.countdown = x.cd; layOwn.cd = 1; }
    if (x.dr) { setDrawings(x.dr); layOwn.dr = 1; }
  }
  function layBaseOf(part) {
    if (!layBase) layBase = {};
    if ("type" in part) layBase.type = part.type;
    if ("scale" in part) layBase.scale = part.scale;
    if ("indicators" in part) layBase.indicators = ecIndList(part.indicators);
    if ("magnet" in part) layBase.magnet = part.magnet;
    if ("typeSettings" in part) layBase.typeSettings = part.typeSettings; // TY
    if ("interval" in part) layBase.interval = part.interval; // R5-data
    if ("separators" in part) layBase.separators = part.separators;
    if ("countdown" in part) layBase.countdown = part.countdown;
  }
  // The page's settings again, with no drawings.
  function layPlain() {
    var b = layBase || {};
    o.type = b.type === undefined ? null : b.type;
    o.scale = b.scale || "normal";
    o.indicators = (b.indicators || []).slice();
    o.magnet = b.magnet === true;
    o.typeSettings = b.typeSettings || null; // TY
    o.interval = b.interval || null; // R5-data
    o.separators = b.separators === true;
    o.countdown = b.countdown === true;
    forcedPct = null;
    HA = HAB = null;
    if (panes[0]) panes[0].auto = true;
    setDrawings([]);
  }
  // Another market's name in o.remember (the page moved to another market in the same chart).
  function layRemember() {
    layPlain();
    layApply(layRead());
  }
  // Reset chart: the kept layout is forgotten and the page's settings come back; the page hears of it as a change of
  // options with reset: true.
  function resetLayout() {
    var k = layKey();
    if (k) { laySet(k, null); layIndex(k, true); }
    layOwn = {};
    layQuiet = true;
    try {
      if (cmpPick.length) { cmpPick = []; cmpApply(); emit("compare", []); }
      layPlain();
      fdSync();
      if (ivNeed()) ivReload(); // R5-data
      else if (TY.need()) tyReload(); // TY
      computeInds();
      buildPanes();
      buildLegends();
      refreshToolbar();
      updateLabels();
      afterChange();
      emit("options", { reset: true, type: o.type, scale: o.scale, indicators: (o.indicators || []).slice(), magnet: o.magnet === true, interval: o.interval });
      emit("drawings", []);
    } finally { layQuiet = false; }
    announce(W.resetDone);
  }
  function getLayout() {
    var x = {}, any = false;
    if (layOwn.type) { x.type = o.type; any = true; }
    if (layOwn.scale) { x.scale = scaleMode(); any = true; }
    if (layOwn.ind) { x.ind = ecLayoutInd(o.indicators); any = true; }
    if (layOwn.dr) { x.dr = drawList(); any = true; }
    if (layOwn.mag) { x.mag = o.magnet === true; any = true; }
    if (layOwn.ts && o.typeSettings) { x.ts = o.typeSettings; any = true; } // TY
    if (ivLayOut(x)) any = true; // R5-data
    return any ? x : null;
  }

  // ---- for charts side by side (ecSync) ----
  // The view as two times, past the ends at the usual step, so a chart with other bars can show the same span.
  function getSpan() { return D.n ? { from: timeAt(view.from), to: timeAt(view.to) } : null; }
  function setSpan(a, b) {
    if (!D.n || !ecOk(+a) || !ecOk(+b) || +b <= +a) return;
    stopAnim();
    setView(indexAtTime(+a), indexAtTime(+b), "sync");
    rangeBy = "sync";
  }
  // The bars from one moment to another in view (handle.setVisible).
  function show(from, to) {
    if (lvLate === "bricks") lvSettle(); // R6-engine: the bricks of a live price first, so that the times are those of the bars now
    if (!D.n) return;
    var a = ecAtOrAfter(D.t, D.n, from), b = ecAtOrBefore(D.t, D.n, to);
    if (b < a) b = a;
    pressed = "";
    setView(a - 0.5, b + 0.5, "period");
    refreshToolbar();
  }
  // The crosshair at the bar at or before time t (another chart's), shown without its row; null hides it.
  function setCrosshair(t) {
    if (!D.n) return;
    if (t === null || t === undefined || !ecOk(+t)) { if (cross.on && cross.src === "sync") hideCross(); return; }
    var i = ecAtOrBefore(D.t, D.n, +t);
    if (i < 0 || (i === D.n - 1 && +t > D.t[i] + D.step * 1.5)) { if (cross.on && cross.src === "sync") hideCross(); return; }
    if (cross.on && cross.src !== "sync") return;
    setCross(i, NaN, panes[0], "sync");
  }

  // ======================================================================================================================
  // 16. Replay, price alerts from the chart, the Compare menu (added Dec 18)
  // ======================================================================================================================
  // Replay: the Replay button, then a click on a bar, hides every bar after it. The row under the toolbar steps one bar
  // on or back, or plays them at 1, 3 or 10 bars a second, and Exit shows them all again. Indicators, compare lines and
  // markers are worked out from the bars shown only, so nothing ahead of the replay's day shows. Bars handed in
  // meanwhile (setData, update) go into the full series. on("replay", { on, t }) reports when it starts and ends.
  // Alerts (o.alerts true): the Alert button, then a click on the chart, reports the price there through
  // on("alert", { price, last }) (last: the latest close). A line handed in with drag true (an alert's) can be dragged
  // up or down; on("line", { id, price }) reports where it was let go.
  // Compare (o.compare: { items: [{ id, name, group }], load: function (id, done), picked: [ids] }): a menu of the
  // page's markets, at most EC_CMP_MAX at once, each fetched through load (which calls done({ t, c }) or done(null))
  // and drawn as a line in percent; on("compare", ids) reports the picks.
  var pick = "", rp = null, rpEl = null, rpB = {}, lineDrag = null, cmpPick = [], cmpData = {}, cmpWait = {};
  var EC_CMP_MAX = 4, EC_RP_SPEEDS = [1, 3, 10];

  function pickMode(k) {
    if (k && tool) setTool(null);
    pick = k || "";
    if (pick) {
      dHint(finger() ? pick === "replay" ? W.rfTapBar : W.rfTapAlert : pick === "replay" ? W.replayPick : W.alertHint, 5000); // R6-faults
      announce(pick === "replay" ? W.replayPick : W.alertHint);
    } else hint.classList.remove("ec-show");
    dMode();
    refreshToolbar();
  }
  function replayPress(e) {
    if (rp) { rpExit(); return; }
    if (pick === "replay") { pickMode(""); return; }
    // From the keyboard (a click with no mouse behind it) the replay starts at once: from the bar under the crosshair,
    // else from the middle of the view, and the focus goes to Play.
    if (e && e.detail === 0) { rpStart(cross.on ? cross.i : (L.i0 + L.i1) / 2); if (rp && rpB.play && rpB.play.focus) rpB.play.focus(); return; }
    pickMode("replay");
  }
  function alertPress(e) {
    if (pick === "alert") { pickMode(""); return; }
    // From the keyboard: at the latest price (the page's form then takes the price typed).
    if (e && e.detail === 0) { emitAlert(NaN); return; }
    pickMode("alert");
  }
  function lastClose(S) { for (var i = S.n - 1; i >= 0; i--) if (S.c[i] === S.c[i]) return S.c[i]; return NaN; }
  function emitAlert(price) {
    var last = lastClose(rp ? rp.F : SRC); // TY
    emit("alert", { price: ecOk(price) && price > 0 ? price : last, last: last });
  }
  // The draggable line within a few pixels of the pointer's row, if any.
  function lineAt(pt, touch) {
    var p = dPane();
    if (!p || !pal || !lines.length) return null;
    var best = null, bd = touch ? 14 : 6;
    for (var k = 0; k < lines.length; k++) {
      var ln = lines[k];
      if (!ln.drag) continue;
      var u = p.F.f(ln.price);
      if (!ecOk(u)) continue;
      var dd = Math.abs(Y(p, u) - pt.y);
      if (dd <= bd) { bd = dd; best = ln; }
    }
    return best;
  }

  // ---- replay ----
  // R5-data: rp.F is the full series as handed in (its own interval) and rp.n how many of its bars are shown, so that a
  // change of interval in the middle of a replay shows nothing ahead of its day: a week is then as far as it had got.
  // A step is one bar of the interval shown (rpNext).
  function rpSlice(n) {
    var F = rp.F, S = { n: n, step: F.step, dp: F.dp, hasOHLC: F.hasOHLC, hasVol: F.hasVol }, keys = ["t", "o", "h", "l", "c", "v"];
    for (var k = 0; k < keys.length; k++) S[keys[k]] = F[keys[k]].subarray(0, n);
    return S;
  }
  // How many bars of the full series make up to the end of the bar shown that holds bar i of it.
  function rpEnd(i) {
    var F = rp ? rp.F : RAW;
    if (!ivNow) return i + 1;
    var C = eciClockFor(F, ivNow, Z, ivSes()), k = C.key(F.t[i]), n = i + 1;
    while (n < F.n && C.key(F.t[n]) === k) n++;
    return n;
  }
  // R8-faults: nothing of a later day during a replay. rpNextT(): the time of the first bar out of sight; what is dated
  // before it belongs to the bars shown. rpLate(dr): whether a drawing is not to be shown yet. The rule: a drawing appears once the
  // replay has reached the last of the points it was put on, then whole, with its lines that run on; a long or short
  // position appears at its entry (its right end is a plan, not a price that was seen), and so does a point put in the
  // empty space after the last bar. A line through a later low would give that low away, and so would a level, a label or a
  // slope. What the reader draws, moves or changes during the replay (rp.own) is always shown.
  function rpNextT() { return rp && rp.n < rp.F.n ? rp.F.t[rp.n] : Infinity; }
  function rpLate(dr) {
    var T = rpNextT(), q = dr.points, n = dr.type === "long" || dr.type === "short" ? 1 : q.length, k, late = 0;
    if (T === Infinity || !dr.id || rp.own[dr.id]) return false; // (no id: the one being drawn)
    for (k = 0; k < n; k++) if (q[k].t >= T) { if (q[k].t <= rp.end) return true; late++; }
    return late === n;
  }
  // The page's price lines: during a replay without the alerts and the lines to drag, which are of today, and without
  // those the page says (t) are of a later day.
  function rpLines() {
    lines = rp ? allLines.filter(function (l) { return !(l.drag || l.kind === "alert" || l.t >= rpNextT()); }) : allLines;
  }
  // The replay is at another bar.
  function rpAt() {
    var dr = rp && dFind(drawSel);
    rpLines();
    if (dr && rpLate(dr)) dSelect(null);
  }
  // A replay goes on when an interval brings other bars (fdShow, fdHome): at the last bar that was over by then. Bars that do
  // not reach that day end it.
  function rpHold() { if (rp) rp.at = rpNextT(); return rp; }
  function rpBack(h) {
    if (!h) return;
    var i = ecAtOrBefore(RAW.t, RAW.n, h.at - 1);
    if (RAW.t[i + 1] > h.at) i--;
    // R8-review: nor is the last bar of all over when that moment lies in it (a replay of today's minutes, then days: it ended and
    // showed the whole day).
    else if (i === RAW.n - 1 && h.at - RAW.t[i] < (RAW.step || 0)) i--;
    if (i > 0 && i < RAW.n - 1) {
      rpStart(i, true);
      rp.own = h.own; rp.speed = h.speed;
      rpShow();
    }
  }
  // The bars shown one step on (1) or back (-1).
  function rpNext(by) {
    var F = rp.F, n = rp.n;
    if (by > 0) return n >= F.n ? n : ivNow && rpEnd(n - 1) > n ? rpEnd(n - 1) : rpEnd(n);
    if (!ivNow) return n - 1;
    var C = eciClockFor(F, ivNow, Z, ivSes()), k = C.key(F.t[n - 1]);
    while (n > 0 && C.key(F.t[n - 1]) === k) n--;
    return n;
  }
  function rpStart(i, isRaw) { // TY: isRaw, i is the index of a bar handed in (else of a bar drawn, a brick's)
    if (pick) pickMode("");
    if (rp || RAW.n < 3) return; // TY
    if (!isRaw) {
      i = ecClamp(Math.round(tySrcAt(i)), 0, SRC.n - 1); // TY
      if (ivNow) i = i + 1 < SRC.n ? ecAtOrAfter(RAW.t, RAW.n, SRC.t[i + 1]) - 1 : RAW.n - 1;
    }
    i = ecClamp(Math.round(i), 0, RAW.n - 2);
    setTool(null);
    rp = { F: RAW, n: i + 1, play: false, speed: 1, tmr: 0, end: RAW.t[RAW.n - 1], own: {} }; // TY; R8-faults: end, own
    rpAt(); // R8-faults
    rpBuild();
    load(rpSlice(rp.n), true);
    rpShow();
    refreshToolbar();
    announce(ecFill(W.replayAt, { date: barDate(D.n - 1, true) }));
    emit("replay", { on: true, t: D.t[D.n - 1] });
  }
  // Shows the first n bars of the full series (at least one, at most all). A few bars more go on as live bars do.
  function rpGo(n, say) {
    if (!rp) return;
    n = ecClamp(n, 1, rp.F.n);
    if (n !== rp.n) {
      var from = rp.n, F = rp.F;
      rp.n = n;
      rpAt(); // R8-faults
      if (n > from && n - from <= 64) {
        for (var i = from; i < n; i++) if (F.c[i] === F.c[i]) lvPut(F.hasOHLC ? { t: F.t[i], o: F.o[i], h: F.h[i], l: F.l[i], c: F.c[i], v: F.v[i] } : { t: F.t[i], c: F.c[i], v: F.v[i] });
        // A bar with no price is only a gap, and prices are written as for the whole series.
        else { load(rpSlice(n), true); break; }
        RAW.step = F.step; RAW.dp = F.dp;
        if (SRC === RAW) D.step = F.step;
      } else load(rpSlice(n), true);
    }
    if (rp.n >= rp.F.n) { if (rp.play) rpPlay(false); if (say) announce(W.replayEnd); }
    else if (say) sayBar(D.n - 1);
    rpShow();
  }
  function rpPlay(onOff) {
    if (!rp) return;
    unlater(rp.tmr);
    rp.tmr = 0;
    rp.play = !!onOff && rp.n < rp.F.n;
    if (rp.play) rpTick();
    rpShow();
  }
  function rpTick() {
    rp.tmr = later(function () {
      if (dead || !rp || !rp.play) return;
      rpGo(rpNext(1), false);
      if (rp && rp.play) rpTick();
    }, Math.round(1000 / rp.speed));
  }
  function rpExit() {
    if (pick === "replay") pickMode("");
    if (!rp) return;
    var F = rp.F;
    unlater(rp.tmr);
    rp = null;
    rpAt(); // R8-faults
    out(rpEl);
    rpEl = null;
    rpB = {};
    load(F, true);
    if (pressed) homeView(false); // R6-faults: "All" is all of it again, not as many bars as the replay had
    refreshToolbar();
    announce(W.replayOff);
    emit("replay", { on: false });
  }
  // New bars for the full series during a replay: the bars shown still end at the replay's day.
  function rpSetFull(bars) {
    var F = typeof bars.n === "number" && bars.t instanceof Float64Array ? bars : ecBars(bars), tEnd = RAW.n ? RAW.t[RAW.n - 1] : -Infinity; // TY
    if (F.n < 3) { rp.F = F; rpExit(); return; }
    rp.F = F;
    rp.n = Math.max(1, ecAtOrBefore(F.t, F.n, tEnd) + 1);
    rpAt(); // R8-faults
    load(rpSlice(rp.n), true);
    rpShow();
  }
  // R5-data: a live bar during a replay goes into the full series, out of sight; when the replay had reached the last bar,
  // a change of that bar shows.
  function rpPut(b) {
    var end = rp.n === rp.F.n, r = eciPut(rp.F, b);
    rp.F = r.D;
    if (r.turn || (end && !r.add)) load(rpSlice(rp.n), true);
    rpShow();
  }
  // The replay's row: back, play or pause, on, the speed, the day shown last, Exit.
  function rpBuild() {
    rpEl = mk("div", "ec-replay");
    attr(rpEl, "role", "group");
    attr(rpEl, "aria-label", W.replay);
    root.insertBefore(rpEl, stage);
    function ib(name, label, fn) {
      var b = mk("button", "ec-btn ec-ico-btn", rpEl);
      b.type = "button";
      b.title = label;
      attr(b, "aria-label", label);
      icon(name, b);
      on(b, "click", fn);
      return b;
    }
    rpB.back = ib("prev", W.replayBack, function () { rpPlay(false); rpGo(rpNext(-1), true); });
    rpB.play = ib("play", W.replayPlay, function () { rpPlay(!rp.play); });
    rpB.next = ib("next", W.replayStep, function () { rpPlay(false); rpGo(rpNext(1), true); });
    rpB.speed = mk("button", "ec-btn ec-rp-speed", rpEl);
    rpB.speed.type = "button";
    on(rpB.speed, "click", function () {
      var k = EC_RP_SPEEDS.indexOf(rp.speed);
      rp.speed = EC_RP_SPEEDS[(k + 1) % EC_RP_SPEEDS.length];
      if (rp.play) { unlater(rp.tmr); rpTick(); }
      rpShow();
    });
    rpB.at = mk("span", "ec-rp-at", rpEl);
    attr(rpB.at, "aria-live", "off");
    rpB.exit = mk("button", "ec-btn ec-rp-exit", rpEl);
    rpB.exit.type = "button";
    rpB.exit.textContent = W.replayExit;
    on(rpB.exit, "click", function () { rpExit(); if (TB.replay && !TB.replay.hidden && TB.replay.focus) TB.replay.focus(); else if (stage.focus) stage.focus(); });
  }
  function rpShow() {
    if (!rp || !rpEl) return;
    var end = rp.n >= rp.F.n, pl = rpB.play;
    rpB.back.disabled = rpNext(-1) < 1; // R5-data
    rpB.next.disabled = end;
    pl.disabled = end;
    var want0 = rp.play ? "pause" : "play";
    if (pl.getAttribute("data-ic") !== want0) {
      while (pl.firstChild) pl.removeChild(pl.firstChild);
      icon(want0, pl);
      attr(pl, "data-ic", want0);
    }
    var lb = rp.play ? W.replayPause : W.replayPlay;
    pl.title = lb;
    attr(pl, "aria-label", lb);
    attr(pl, "aria-pressed", rp.play ? "true" : "false");
    rpB.speed.textContent = ecFmtNum(rp.speed, 0, o.locale) + "\u00d7";
    var sp = ecFill(W.replaySpeed, { n: ecFmtNum(rp.speed, 0, o.locale) });
    rpB.speed.title = sp;
    attr(rpB.speed, "aria-label", rpB.speed.textContent + ", " + sp); // R5-access: the name holds the words shown
    rpB.at.textContent = D.n ? ecFill(W.replayAt, { date: barDate(D.n - 1, true) }) + (end ? " \u00b7 " + W.replayEnd : "") : "";
  }

  // ---- compare ----
  function cmpItems() { var c = o.compare; return c && c.items && typeof c.items.length === "number" ? c.items : []; }
  function cmpItem(id) {
    var list = cmpItems();
    for (var k = 0; k < list.length; k++) if (list[k] && String(list[k].id) === String(id)) return list[k];
    return null;
  }
  function setCmp(list) {
    cmp = copyList(list, function (s) {
      if (!s || !s.t || !s.c) return null;
      return { name: String(s.name || ""), raw: { t: s.t, c: s.c }, color: typeof s.color === "string" ? s.color : "" };
    });
    alignCompare();
    if (cmp.length && o.scale !== "percent") { forcedPct = o.scale || "normal"; o.scale = "percent"; if (panes[0]) panes[0].auto = true; }
    else if (!cmp.length && forcedPct !== null) { o.scale = forcedPct; forcedPct = null; if (panes[0]) panes[0].auto = true; }
    buildLegends();
    refreshToolbar();
    axAll("rescene"); // the 3D view has the markets side by side, on a chart without a toolbar too
    afterChange();
  }
  function cmpApply() {
    var list = [];
    for (var k = 0; k < cmpPick.length; k++) {
      var id = cmpPick[k], s = cmpData[id], it = cmpItem(id);
      if (s && it) list.push({ name: it.name, t: s.t, c: s.c });
    }
    setCmp(list);
  }
  function cmpFetch(id) {
    var c = o.compare;
    if (cmpData[id] || cmpWait[id] || !c || typeof c.load !== "function") return;
    cmpWait[id] = 1;
    var at0 = fd;
    function done(s) {
      if (!cmpWait[id] || at0 !== fd) return; // fetched for an interval no longer shown
      delete cmpWait[id];
      if (dead) return;
      if (s && s.t && s.c && s.t.length > 1) cmpData[id] = { t: s.t, c: s.c };
      // false: the page has none at this interval. The pick stays for the others.
      else if (s !== false) {
        var at = cmpPick.indexOf(id);
        if (at >= 0) { cmpPick.splice(at, 1); emit("compare", cmpPick.slice()); }
        dHint(W.compareFail, 3500);
        announce(W.compareFail);
      }
      cmpApply();
    }
    try { c.load(id, done, fd ? fd.code : "", fd && fd.grown ? D.t[0] : undefined); } catch (e) { done(null); }
  }
  function cmpToggle(id) {
    var at = cmpPick.indexOf(id);
    if (at >= 0) cmpPick.splice(at, 1);
    else {
      if (cmpPick.length >= EC_CMP_MAX) { dHint(W.compareMax, 3000); announce(W.compareMax); return; }
      cmpPick.push(id);
      cmpFetch(id);
    }
    cmpApply();
    emit("compare", cmpPick.slice());
  }
  // The page's picks (o.compare.picked): those it offers, at most EC_CMP_MAX.
  function cmpInit() {
    var c = o.compare, want0 = c && c.picked && typeof c.picked.length === "number" ? c.picked : [];
    cmpPick = [];
    for (var k = 0; k < want0.length; k++) {
      var id = String(want0[k]);
      if (cmpItem(id) && cmpPick.indexOf(id) < 0 && cmpPick.length < EC_CMP_MAX) { cmpPick.push(id); cmpFetch(id); }
    }
    if (cmpItems().length) cmpApply();
  }
  function cmpMenu() {
    var box = mk("div", "ec-cmp-menu");
    attr(box, "role", "menu");
    attr(box, "aria-label", W.compareTip);
    var full = cmpPick.length >= EC_CMP_MAX, note = mk("p", "ec-ind-note", box), list = cmpItems(), groups = [], byG = {}, k;
    note.textContent = full ? W.compareMax : W.compareNote + (fd ? " " + W.ivCmp : "");
    for (k = 0; k < list.length; k++) {
      var it = list[k];
      if (!it || it.id == null) continue;
      var g = it.group ? String(it.group) : "";
      if (!byG[g]) { byG[g] = []; groups.push(g); }
      byG[g].push(it);
    }
    for (var q = 0; q < groups.length; q++) {
      var grp = mk("div", "ec-mg", box);
      attr(grp, "role", "group");
      if (groups[q]) {
        var hd = mk("div", "ec-mh", grp);
        hd.id = uid + "-cg" + q;
        hd.textContent = groups[q];
        attr(grp, "aria-labelledby", hd.id);
      }
      for (k = 0; k < byG[groups[q]].length; k++) (function (it) {
        var id = String(it.id), on0 = cmpPick.indexOf(id) >= 0;
        var b = menuItem(grp, String(it.name || id), on0, function () { again(id); }, "menuitemcheckbox");
        if (!on0 && (full || (fd && it.fetched !== true))) b.disabled = true;
      })(byG[groups[q]][k]);
    }
    mk("div", "ec-msep", box);
    var clr = menuItem(box, W.compareClear, null, function () {
      closeMenu(true);
      if (!cmpPick.length) return;
      cmpPick = [];
      cmpApply();
      emit("compare", []);
    }, "menuitem");
    if (!cmpPick.length) clr.disabled = true;
    axAll("cmpMenu", box, again); // R8-find: src/chart-cmp-find.js puts a search in it
    return box;
    function again(id) {
      var from = openMenu ? openMenu.btn : TB.cmp;
      cmpToggle(id);
      // The menu stays open for the next pick, drawn again with the new ticks.
      closeMenu(false);
      if (from && !from.hidden) toggleMenu(from, cmpMenu);
    }
  }

  // ======================================================================================================================
  // 17. The chart types, undo and redo, and the command palette (src/chart-types.js, round 4, Dec 2026)
  // ===============================================================================================================
  // src/chart-types.js hands its plugin in through ecTypesPlugin (below ecCreate); each chart then gets its helper TY,
  // and the one-line hooks marked "TY" in the parts above call it: load() (TY.bars: the bars drawn, which for a
  // price-only type such as Renko are its bricks; SRC keeps the bars handed in), drawMain() (TY.draw paints the new
  // types), typeMenu() (TY.menu, the grouped Type menu with each type's settings), buildLegends() (TY.legend, the box
  // size after the date), emit() (TY.emitted: undo keeps a step for each "options" or "drawings" report), the toolbar
  // (TY.toolbar, refresh, more: the Undo, Redo and Find buttons), updateLabels() (TY.labels), setOptions(),
  // setDrawings() and the start (TY.rebase: the page's own changes start the history again), the kept layouts (the
  // types' settings as "ts"), the replay and update() (which work on SRC), and destroy(). Without the plugin TY is
  // EC_TY_OFF, which leaves everything as it was.
  var SRC = D, RAW = D; // R5-data: RAW, the bars before the interval
  // The source bar a bar drawn began in (a brick's), for the replay.
  function tySrcAt(i) { return D === SRC || !D.src || !D.n ? i : D.src[ecClamp(Math.round(i), 0, D.n - 1)]; }
  // The bars drawn made again from SRC for the type and settings asked for now: the view keeps its span of time,
  // unless a period button is pressed (that period is shown again).
  function tyReload() {
    var span = !pressed && D.n ? [timeAt(view.from), timeAt(view.to)] : null;
    load(RAW, false);
    if (span && D.n) { pressed = ""; setView(indexAtTime(span[0]), indexAtTime(span[1]), "keep"); refreshToolbar(); }
  }
  // The Type menu's choice, and a type's settings from its box, as the reader's change.
  function tySetType(t) {
    o.type = t;
    HA = HAB = null;
    if (TY.need()) tyReload();
    buildLegends(); updateLabels(); afterChange(); refreshToolbar();
    emit("options", { type: t });
  }
  function tySetSettings(t, s) {
    var ts = ecCopy({}, o.typeSettings || {});
    ts[t] = s;
    o.typeSettings = ts;
    if (TY.need()) tyReload();
    buildLegends(); updateLabels(); afterChange();
    emit("options", { typeSettings: ecCopy({}, ts) });
  }
  // Undo and redo: a snapshot { dr, type, ts, scale, ind } back on the chart, reported as the reader's change (with
  // history: true) so the page and the kept layout follow.
  function tyApply(x) {
    if (tool || draft) setTool(null);
    if (pick) pickMode("");
    var sc = x.scale === "log" || x.scale === "percent" ? x.scale : "normal";
    if (sc !== scaleMode()) { forcedPct = null; if (panes[0]) panes[0].auto = true; }
    o.type = x.type; o.typeSettings = x.ts; o.scale = sc; o.indicators = x.ind || [];
    HA = HAB = null;
    setDrawings(x.dr || []);
    if (x.iv !== undefined) o.interval = x.iv; // R5-data
    fdSync();
    if (ivNeed()) ivReload(); else if (TY.need()) tyReload(); else { computeInds(); buildPanes(); }
    if (x.pd !== undefined && x.pd !== pdNo) { pdNo = x.pd; viewBack(x.vw); } // R6-faults
    buildLegends(); refreshToolbar(); updateLabels(); afterChange();
    emit("options", { type: o.type, typeSettings: o.typeSettings, scale: o.scale, indicators: o.indicators.slice(), interval: o.interval, history: true });
    emit("drawings", drawList());
  }
  var TY = EC_TYP ? EC_TYP.make({
    doc: doc, win: win, uid: uid, root: root, stage: stage,
    W: function () { return W; }, o: function () { return o; }, D: function () { return D; }, src: function () { return SRC; },
    type: type, yd: yd, priceText: priceText, mk: mk, attr: attr, on: on, later: later, emit: emit, announce: announce,
    flash: flashHint, drawList: drawList, apply: tyApply, periodNo: function () { return pdNo; }, viewNow: viewNow, setType: tySetType, setTypeSettings: tySetSettings,
    base: function () { return { c: bctx, L: L, pal: pal, w: lw1(), g: bodyW(), view: view }; },
    TB: function () { return TB; }, btn: btn, menuItem: menuItem, toggleMenu: toggleMenu, closeMenu: closeMenu,
    openBtn: function () { return openMenu ? openMenu.btn : TB.type && !TB.type.hidden ? TB.type : TB.more; },
    openMenu: function (k) {
      var b = k === "cmp" ? TB.cmp : TB.ind;
      if (!b) return;
      toggleMenu(b.hidden ? TB.more : b, k === "cmp" ? cmpMenu : indMenu);
    },
    cancel: function () { if (tool || draft) setTool(null); if (pick) pickMode(""); },
    focusStage: function () { if (stage.focus) stage.focus(); },
    indOn: function (t) { return !!indOf(t); }, setIndicator: setIndicator,
    indByAddon: function () { for (var k = 0; k < AX.length; k++) if (AX[k].indMenu) return true; return false; }, // R5-studies
    more: function (add) { ivCommands(add); axAll("commands", add); }, // AX; R5-data
    typed: function (q) { return axFirst("sayCmd", q) || null; }, // R6-words: the palette's row for a sentence typed there
    keys: function (rows) { axAll("keys", rows); }, // R5-access
    periods: periodsFit, pressed: function () { return pressed; }, choosePeriod: choosePeriod,
    setScale: setScale, autoOn: function () { return !!(panes[0] && panes[0].auto); },
    toggleAuto: function () { var p = panes[0]; if (!p) return; p.auto = !p.auto; want(EC_FLAGS.base); refreshToolbar(); },
    zoom: function (f) { stopAnim(); zoomAt(f, cross.on ? xOf(cross.i) : L.plotW); sayView(); },
    reset: function () { reset(); },
    fullOn: function () { return fullOn; }, full: function () { toggleFull(); }, save: function () { savePNG(); },
    tableOn: function () { return tblOn; }, table: function () { toggleTable(); },
    replayOn: function () { return !!rp; }, replay: function () { replayPress({ detail: 0 }); }, alert: function () { alertPress({ detail: 0 }); },
    setTool: setTool, only: function () { return GL && GL.only; },
    magnet: function () { o.magnet = o.magnet !== true; emit("options", { magnet: o.magnet }); },
    clearDrawings: function () {
      if (!drawings.length) return;
      noteDone(false);
      drawings = []; drawSel = drawHot = null; dragD = null; dMode();
      drawChanged();
    },
    layKey: layKey, resetLayout: resetLayout
  }) : EC_TY_OFF;

  // ======================================================================================================================
  // 18. Add-ons (round 5, Dec 2026)
  // ======================================================================================================================
  // An add-on is a file of its own that gives charts more, without this file knowing what: on-chart trading, a strategy
  // test, a developer's own series. ecAddon({ name, setup(h)?, make(ctx, handle) }) registers it once for every chart made
  // from then on; handle.use(addon) puts one on a chart that is already there (a file fetched when it is first wanted).
  // make(ctx, handle) returns the chart's helper, an object with any of these (each optional; "AX" marks where they are
  // called above). p is a pane ({ price, key, top, h, F, min, max, ... }), c a 2D context in device pixels:
  //   data(how)                new bars are in: "set" (setData), "add" (a bar more), "tick" (the last bar changed)
  //   range(p, i0, i1)         [low, high] in prices the price pane's scale must also hold, for the bars i0 to i1 in view
  //   tags(p, list)            push { y, text, bg, fg } onto the axis's coloured tags
  //   under(p, c), paint(p, c) draw on the base layer, inside the pane: under the bars (price pane only), over them
  //   over(c, pic)             draw on the overlay, over everything (pic: true while a picture is being saved)
  //   down(pt, z, e, touch)    a press at pt (CSS px): true takes it, and move(pt, e) and up(pt, e, cancelled) follow
  //   hover(pt, z)             a cursor class ("ec-ns", "ec-move", ...) where the pointer can take hold of something
  //   key(e)                   a key on the chart: true when used
  //   toolbar(group, list)     add buttons to the toolbar group and push each onto list (put away on a phone)
  //   tail(group, list)        the same for the last group, the icons at the end of the toolbar (R5-share)
  //   last(group)              the same at the very end of the row, for the one button that is never put away (Share); its word
  //                            is ctx.TB().shareT, which gives way where room is short
  //   copyTo(handle2)          a second chart was made for a shared picture (src/chart-share.js): put on it what the add-on draws,
  //                            before its bars come; what is private to the reader stays out
  //   state(), setState(x)     what a person set up in the add-on, as a small plain object (null for nothing), and that put
  //                            back: it travels in chart.getState(), kept layouts and share links, so x may have been
  //                            written by a stranger: check every part of it, and never throw (R5-share)
  //   busy()                   true while the add-on waits for a point on the chart, so that other add-ons leave the keys
  //   escape(target)           Escape was pressed with the focus outside the add-on's open window: true when it closed one
  //   more(box, sub, act)      the same for the phone's "more" menu; refresh(): the toolbar's states
  //   commands(add)            add(id, group, label, run, more) for the command palette
  //   settings()               { text, on, fn }: a switch in the settings menu of src/chart-access.js (R6-events)
  //   say(i, list)             push sentences about bar i, read out after its prices when the keyboard's crosshair is on it
  //   options(part), event(name, a, b), close()
  //   R8-screen added: ivMenu(box, rows) the Interval menu as it was just made, rows [[its button, its interval]] (a star
  //   for a favourite, src/chart-quick.js). A group that an add-on's toolbar() puts at the head of the row with something
  //   of the page's own in it is named as ctx.TB().lead, so that its width is counted when the buttons are fitted.
  //   R5-access added: tap(pt, z, touch) a click or tap that nothing else took and that dragged nothing; line(ln) a draggable
  //   line clicked; lines() setLines() brought other lines; sep(k, moveBy) the line over pane k clicked; toolbarEnd(group, list)
  //   as toolbar, for the icons at the end; colors(dark) the colours are about to be read; keys(rows) add [[keys], text] to
  //   the shortcut list; movables() lines of the add-on's own that the keyboard may move (see src/chart-access.js).
  //   scene() what the add-on shows at a price ({ marks, links, levels }, see src/chart-view3d.js), for the 3D view to draw too;
  //   rescene() the chart's markers or lines, or an add-on's scene, changed (an add-on says so with ctx.ask("rescene")).
  // ctx: the chart's own parts, functions unless said otherwise (see axCtx). Drawing: X(i), Y(p, scaleValue), py(price)
  // in CSS pixels, L() the layout, pal() the colours. Nothing an add-on throws may stop the chart: it is reported once on
  // the console and that add-on's hook goes quiet.
  var AX = [], axDrag = null;
  function axBroke(a, hook, e) { a[hook] = null; if (win.console && win.console.error) win.console.error("chart add-on " + a.name + "." + hook + ": ", e); }
  function axAll(hook, x, y, z) {
    if (!AX) return; // called while the parts above are set up
    for (var k = 0; k < AX.length; k++) if (AX[k][hook]) try { AX[k][hook](x, y, z); } catch (e) { axBroke(AX[k], hook, e); }
  }
  function axFirst(hook, x, y) {
    for (var k = AX.length - 1; k >= 0; k--) if (AX[k][hook]) try { var r = AX[k][hook](x, y); if (r) return r; } catch (e) { axBroke(AX[k], hook, e); }
    return "";
  }
  function axDown(pt, z, e, touch) {
    if (!z || tool || pick) return false;
    for (var k = AX.length - 1; k >= 0; k--) if (AX[k].down) try { if (AX[k].down(pt, z, e, touch)) { axDrag = AX[k]; capture(e); want(EC_FLAGS.over); return true; } } catch (x) { axBroke(AX[k], "down", x); }
    return false;
  }
  function axMove(pt, e) {
    if (!axDrag) return false;
    if (axDrag.move) try { axDrag.move(pt, e); } catch (x) { axBroke(axDrag, "move", x); }
    return true;
  }
  function axUp(pt, e, cancelled) {
    if (!axDrag) return false;
    var a = axDrag;
    axDrag = null;
    if (a.up) try { a.up(pt, e, !!cancelled); } catch (x) { axBroke(a, "up", x); }
    return true;
  }
  var axCtx = {
    doc: doc, win: win, uid: uid, root: root, stage: stage, bar: bar,
    W: function () { return W; }, o: function () { return o; }, D: function () { return D; }, src: function () { return SRC; }, L: function () { return L; },
    pal: function () { if (!pal) readPalette(); return pal; }, panes: function () { return panes; }, inds: function () { return inds; }, view: function () { return view; },
    TB: function () { return TB; }, type: type, intraday: intraday, ohlc: ohlc, cross: function () { return cross; },
    X: xOf, idxAt: idxAt, Y: Y, U: U, timeAt: timeAt, indexAtTime: indexAtTime,
    py: function (price) { var p = panes[0]; return p && p.F ? Y(p, p.F.f(price)) : NaN; },
    priceAt: function (y) { var p = panes[0]; return p && p.F ? p.F.g(U(p, y)) : NaN; },
    paneAt: paneAt, zoneAt: zoneAt, local: local,
    // want(true): the base layer again; want(): the overlay only.
    base: function () { return bctx; }, flush: flush, // R5-access
    want: function (base) { want(base ? EC_FLAGS.base : EC_FLAGS.over); }, relayout: afterChange,
    mk: mk, attr: attr, on: on, btn: btn, iconBtn: iconBtn, icon: icon, menuItem: menuItem, toggleMenu: toggleMenu, closeMenu: closeMenu,
    refreshToolbar: refreshToolbar, rebuildToolbar: buildToolbar, later: later, unlater: unlater, emit: emit, announce: announce, flash: flashHint,
    focusStage: function () { if (stage.focus) stage.focus(); },
    font: font, textW: textW, halo: haloOn, dashH: dashH, linePts: linePts, strokeSegs: strokeSegs, tag: tag, lw1: lw1, R: R, yd: yd,
    priceText: priceText, moneyText: moneyText, pctText: pctText, chgText: chgText, dateText: dateText, barDate: barDate,
    lastClose: function () { return lastClose(SRC); }, lineAt: lineAt, setMarkers: function (l) { api.setMarkers(l); },
    indicators: function () { return (o.indicators || []).slice(); }, replayOn: function () { return !!rp; }, replayNext: function () { return rp ? rpNextT() : Infinity; }, // R8-faults: replayNext
    store: { get: layGet, set: laySet, has: function () { return !!layStore(); } }, // R5-studies: has
    // R5-studies: for src/chart-studies.js. setIndicators(list, tell) puts a whole list on the chart (reported, and so
    // kept and undone, when tell is true); paneKey(old, id) lets a pane keep its height when its indicator's id changes;
    // paneMax(key) shows one pane alone ("" for all again); paneCap() is how many panes fit; indLeft() how many were
    // left out; openInd() opens the Indicators menu; editFormula(id) the formula's editor in it.
    setIndicators: function (list, tell) { fxSetList(list, tell !== false); },
    indSpec: ecIndSpec, indEntry: ecIndEntry, indColor: indColor, indText: indText, indOwn: ecIndOwn,
    paneKey: function (a, b) { for (var k = 0; k < panes.length; k++) if (panes[k].key === a) panes[k].key = b; if (paneMaxKey === a) paneMaxKey = b; },
    paneMax: function (key) { paneMaxKey = key || ""; for (var k = 0; k < panes.length; k++) panes[k].off = false; buildPanes(); afterChange(); },
    paneMaxed: function () { return paneMaxKey; }, paneCap: paneCap, indLeft: function () { return indLeft; },
    openInd: function () { var b = TB.ind; if (!b) return false; if (openMenu && openMenu.btn === (b.hidden ? TB.more : b)) closeMenu(false); toggleMenu(b.hidden ? TB.more : b, indMenu); return true; },
    openMenuBox: function () { return openMenu ? openMenu.box : null; },
    editFormula: function (id) {
      var list = fxList(), f = null, k;
      for (k = 0; k < list.length; k++) if (list[k].spec.id === id) f = list[k];
      if (!f || !TB.ind) return false;
      closeMenu(false);
      toggleMenu(TB.ind.hidden ? TB.more : TB.ind, indMenu);
      if (openMenu) fxEdit(openMenu.box, f);
      return true;
    },
    fillBand: fillBand, bodyW: bodyW, span: span,
    // R8-history: for src/chart-older.js.
    fetched: function () { return fd; }, older: fdJoin, periods: periodsFit, compared: function (id, s) { if (cmpData[id]) { cmpData[id] = { t: s.t, c: s.c }; cmpApply(); } },
    legends: buildLegends, hasVol: function () { return D.hasVol; }, dataVer: function () { return dataVer; },
    P: function () { return ecPartsAll(P); },
    // The same in the page's own zone (the exchange's): what a day of the market is, whatever zone a reader likes to see the times in.
    XP: function () { return ecPartsAll(XP); },
    // R5-access: what src/chart-access.js needs besides: the look (LK), the lines and drawings with their moves, the view.
    look: function (x) { LK = x || {}; }, retheme: applyTheme, rezone: function () { if (axZone()) { setParts(); indCache = {}; computeInds(); buildLegends(); afterChange(); } },
    icons: ICONS, media: media, chartName: chartName, reduced: reduced, indName: indName, marksAt: function (i) { return markAt[i] || []; }, hint: dHint, lastIndex: lastIndex, priceDp: priceDp,
    lines: function () { return lines; }, lineText: function (ln) { return ln.label != null && String(ln.label) ? String(ln.label) : ln.kind && W[ln.kind] ? W[ln.kind] : ""; },
    drawings: function () { return DX.hidden() ? [] : drawings; }, drawSel: function () { return drawSel; }, drawSelect: dSelect, drawChanged: drawChanged,
    drawShape: function (dr) { return dShape(dr); }, drawCopy: dCopy, drawWhy: function (dr) { return DX.why(dr); },
    // Moves part ("body" or a handle's name) of a drawing from pt a to pt b (CSS px), just as a drag of it would, without the magnet.
    drawDrag: function (dr, part, a, b) {
      var p = dPane(), q = [], keep = dragD, mag = o.magnet, k;
      if (!p) return;
      for (k = 0; k < dr.points.length; k++) q.push({ i: ecOk(dr.points[k].t) ? indexAtTime(dr.points[k].t) : NaN, u: p.F.f(dr.points[k].price) });
      o.magnet = false;
      dragD = { dr: dr, part: part, x0: a.x, y0: a.y, q: q, moved: true, off: dr.type === "channel" ? dChanOff(dr) : 0 };
      try { drawMove(b); } finally { dragD = keep; o.magnet = mag; }
    },
    // What each add-on's hook answers, in a list (nothing left out but empty answers).
    ask: function (hook, x) { var out = []; for (var k = 0; k < AX.length; k++) if (AX[k][hook]) try { var r = AX[k][hook](x); if (r) out.push(r); } catch (e) { axBroke(AX[k], hook, e); } return out; },
    busy: function () { return !!(tool || pick || draft || noteEd || axFirst("busy")); }, // a point is being chosen or a note typed: the letters and Enter are then for that
    setCross: setCross, hideCross: hideCross, setView: function (a, b) { stopAnim(); setView(a, b); }, zoomAt: function (f) { stopAnim(); zoomAt(f, cross.on ? xOf(cross.i) : L.plotW); }, sayView: sayView,
    stretch: function (p, dy) { stretch(p, p.min, p.max, dy); },
    // A pane's scale as the next frame will read it (a log scale chosen since the last frame counts already), and the
    // pane's scale held to its limits after an add-on set it.
    scaleOf: function (p) { if (p.price) { p.mode = scaleMode(); p.F = priceFns(p); } else p.F = ecScaleFns("normal"); return p.F; }, fitRange: fitRange,
    openMenu: function () { return openMenu; },
    table: function () { if (tblOn) { visible(); renderTable(); } }, // R6-events: the open data table once more
    glass: glassOf, // for the drawings in 3D (src/chart-draw3d.js), in section 14
    // R5-share: what a person set up, for getState() and setState(), and the parts of a shared picture.
    pressed: function () { return pressed; }, drawList: drawList, getSpan: getSpan, canvas: function () { return toCanvas(); }, // with the mark: see ecBareFor

    ownScale: function () { return typeof forcedPct === "string" ? forcedPct : scaleMode(); }, // the scale under a Compare line's %
    compares: function () { return cmp; }, page: function () { return { markers: rp ? marks.filter(function (m) { return m.t < rpNextT(); }) : marks, lines: lines, ranges: ranges }; }, // R8-faults: rp
    credits: function () { return [licBrand(), picSources()]; }, // the page's own name, the sources; the mark is always drawn
    states: function () {
      var out = {}, any = false;
      for (var k = 0; k < AX.length; k++) if (AX[k].state) try { var v = AX[k].state(); if (v !== null && v !== undefined) { out[AX[k].name] = v; any = true; } } catch (e) { axBroke(AX[k], "state", e); }
      return any ? out : null;
    },
    setStates: function (x) {
      for (var k = 0; k < AX.length; k++) if (AX[k].setState && ecHas.call(x, AX[k].name)) try { AX[k].setState(x[AX[k].name]); } catch (e) { axBroke(AX[k], "setState", e); }
    },
    // R5-ext: the indicators worked out again (after an add-on's series came or went), the drawing
    // under a point, the marks under one, the legends' height and the bar's own values.
    reindicate: function () { computeInds(); buildPanes(); afterChange(); },
    valuesAt: valuesAt, drawHit: function (pt) { return dHit(pt); }, markHit: markHit, legendH: legendH
  };
  function axUse(plugin) {
    if (!plugin || typeof plugin.make !== "function") return null;
    for (var k = 0; k < AX.length; k++) if (AX[k].name === plugin.name) return AX[k];
    ecAddonSetup(plugin);
    W = ecWords(o.labels); // the add-on's words
    var a = plugin.make(axCtx, api, EC_BARE_FOR.indexOf(plugin) >= 0 ? function () { return toCanvas(true); } : null) || {};
    a.name = plugin.name;
    AX.push(a);
    return a;
  }

  // ======================================================================================================================
  // 19. Intervals, the lines between days and the time left (R5-data, round 5, Dec 2026)
  // ======================================================================================================================
  // o.intervals (["1D", "1W", "1M", "3M"], or minutes: ["1", "5", "60", "240", "1D"]) puts an Interval menu at the start of the
  // toolbar; o.interval is the one shown. Longer bars are made here from the ones handed in (eciAggregate), never fetched,
  // so only those that the data can give exactly are offered; o.dataInterval says what the data's own is where the gaps
  // between its bars do not tell (a thinly traded market). A change keeps the span of time in view, the drawings (they are
  // held in time and price), the indicators, the compare lines and a replay's day; it is reported as an "options" event
  // ({ interval }), one step for undo and kept in the layout ("iv"). The reader's kept interval counts only while the page
  // offers it: a page that draws five-minute bars in the same chart, and so offers no weeks, shows its own bars.
  // Weekly and longer bars of a series of closes are drawn as a line unless candles are asked for; the legend and the
  // words then say that they are made from closes.
  // o.session ("0930-1600"): where the exchange's day starts, in the chart's time zone: hours count from it (eciClock).
  // o.separators: a line between trading days, on bars shorter than a day. o.countdown: the time left in the last bar, under
  // the last price, while that bar is the present one; o.now, a function that gives the present time in ms, is for pages
  // whose data comes from a clock of its own. Both are switches at the foot of the Interval menu too.
  var ivNow, ivBase, ivKept = null, ivTimer = 0, fd = null, fq = null;
  function ivListed() { var l = o.intervals; return l && typeof l === "object" && l.length ? l : null; }
  // The interval that bars B are to be made into for the options now, or null for the bars as they are; sets ivBase.
  function ivPick(B) {
    var l = ivListed(), R = eciRes(fq ? fq.from : o.interval), ok = !l && !layOwn.iv, k;
    ivBase = fd ? eciRes(fd.code) : B.n > 1 ? eciRes(o.dataInterval) || eciResOf(B.step) : null;
    if (!R || !ivBase || R.code === ivBase.code) return null;
    for (k = 0; l && k < l.length; k++) if ((eciRes(l[k]) || {}).code === R.code) ok = true;
    return ok && eciCan(ivBase, R) ? R : null;
  }
  function ivNeed() { return (ivPick(rp ? rp.F : RAW) || {}).code !== (ivNow || {}).code; }
  // The intervals to choose from: those of the page's list that the bars can give, and always the one in use.
  function ivChoices() {
    var l = ivListed() || [], out = [], seen = {}, k, cur = ivCur(), f = fdFeed(), B = fd ? eciRes(o.dataInterval) || eciResOf(fd.home.step) : ivBase, R;
    if ((!l.length && !f) || !B || !cur) return [];
    if (f) for (k = 0; k < f.intervals.length; k++) { R = eciRes(f.intervals[k]); if (R && !seen[R.code]) { seen[R.code] = 1; out.push(R); } }
    for (k = 0; k < l.length; k++) { R = eciRes(l[k]); if (R && !seen[R.code] && eciCan(B, R)) { seen[R.code] = 1; out.push(R); } }
    if (!seen[cur.code]) out.push(cur);
    out.sort(function (a, b) { return a.ms - b.ms; });
    return out;
  }
  // An interval other than the page's own bars, which the legend and the words name.
  function ivShown() { return ivNow || (fd ? eciRes(fd.code) : null); }
  // The interval shown, or the one being fetched.
  function ivCur() { return fq ? eciRes(fq.code) : ivNow || ivBase; }
  // An interval made here as long as the whole history would leave a bar or two.
  function ivShort(R) { var S = fd ? fd.home : RAW; return !fdHas(R.code) && !(S.n && S.t[S.n - 1] - S.t[0] >= R.ms * 2); }
  // The bars made again for the interval asked for, with the same span of time in view (a period button's own again). Going
  // back without having moved the chart gives the very view there was before.
  function ivReload() {
    var keep = null;
    if (!pressed && D.n) keep = ivKept && ivKept.a === view.from && ivKept.b === view.to ? ivKept.span : [timeAt(view.from), timeAt(view.to), view.to >= D.n - 0.5];
    cross.on = false;
    load(RAW, false);
    ivKept = null;
    if (keep && D.n) {
      pressed = "";
      var to = indexAtTime(keep[1]);
      // The last bar stays whole in view, though it is written at its first day.
      setView(indexAtTime(keep[0]), keep[2] ? Math.max(to, D.n - 0.5) : to, "keep");
      ivKept = { span: keep, a: view.from, b: view.to };
    }
    if (rp) rpShow();
    refreshToolbar();
  }
  // The reader's choice.
  function ivSet(R) {
    if (ivCur().code === R.code) return;
    o.interval = R.code;
    if (!fdSync() && ivNeed()) ivReload();
    if (fq) { fq.asked = true; fq.period = ""; }
    refreshToolbar();
    emit("options", { interval: R.code });
    if (!fq) announce(ecFill(W.ivSum, { name: eciName(R, W) }));
  }
  function ivFlag(k) {
    o[k] = o[k] !== true;
    want(EC_FLAGS.base);
    var part = {};
    part[k] = o[k];
    emit("options", part);
  }
  function ivMenu() {
    var box = mk("div", ""), cur = ivCur().code, l = ivChoices();
    attr(box, "role", "menu");
    attr(box, "aria-label", W.interval);
    var grp = mk("div", "ec-mg", box);
    attr(grp, "role", "group");
    attr(grp, "aria-label", W.interval);
    var rows = []; // R8-screen
    for (var k = 0; k < l.length; k++) (function (R) {
      var b = menuItem(grp, eciName(R, W), R.code === cur, function () { closeMenu(true); ivSet(R); });
      if (R.code !== cur && ivShort(R)) b.disabled = true;
      rows.push([b, R]);
    })(l[k]);
    axAll("ivMenu", box, rows); // R8-screen: the add-ons' own in the menu (a star for a favourite, src/chart-quick.js)
    if (ivBase.unit === "min") {
      mk("div", "ec-msep", box);
      menuItem(box, W.ivDays, o.separators === true, function () { closeMenu(true); ivFlag("separators"); }, "menuitemcheckbox");
      menuItem(box, W.ivLeft, o.countdown === true, function () { closeMenu(true); ivFlag("countdown"); }, "menuitemcheckbox");
    }
    return box;
  }
  function ivCommands(add) {
    var l = ivChoices(), cur = (ivCur() || {}).code;
    if (l.length > 1) for (var k = 0; k < l.length; k++) (function (R) {
      add("interval:" + R.code, W.interval, eciName(R, W), function () { ivSet(R); }, { on: R.code === cur, off: R.code !== cur && ivShort(R), kw: R.code });
    })(l[k]);
    if (l.length && ivBase.unit === "min") {
      add("interval:days", W.interval, W.ivDays, function () { ivFlag("separators"); }, { on: o.separators === true });
      add("interval:left", W.interval, W.ivLeft, function () { ivFlag("countdown"); }, { on: o.countdown === true });
    }
  }
  // The button: the interval in use as its text; put away when there is nothing to choose.
  function ivShow() {
    if (!TB.iv) return;
    var R = ivCur(), hide = ivChoices().length < 2; // R8-screen: a small chart and a phone keep it too, one press from the list
    TB.iv.hidden = TB.ivG.hidden = hide;
    if (!R) return;
    var t = eciName(R, W);
    if (TB.ivT.textContent !== t) { TB.ivT.textContent = t; attr(TB.iv, "aria-label", t + ", " + W.interval); }
  }
  // ---- intervals the page fetches (added Dec 22) ----
  // o.fetched: { intervals: ["1", "5", "15", "60"], load: function (code, push) { ... return stop; }, timeZone, session,
  // periods: { "1D": "5", "5D": "15" } }: intervals finer than the bars handed in, which the page gets when a reader first
  // asks for one. They stand in the Interval menu with those made here. push(bars) hands them over (setData's form), and
  // again whenever the page has them afresh; push.bar(b) is a live bar; push(null) says that they could not be had, and
  // the chart stays on the interval it shows. push.more: older bars as the reader scrolls back (src/chart-older.js). stop() is called when they are no longer wanted. While they are shown the
  // chart runs in their time zone and session, and setData() and update() go to the bars handed in, which come back with
  // the first interval made from them. periods: the period buttons that lead to a fetched interval; a period longer than
  // the bars fetched leads back. The interval is reported, kept and undone as the others are. o.compare.load is asked for
  // the same interval (its third argument); done(false) means that the market has no such bars and leaves its line out.
  // fd: what is on the chart; fq: what is being fetched, while the chart shows what it did (fq.from).
  function fdFeed() { var f = o.fetched; return f && typeof f.load === "function" && f.intervals && f.intervals.length ? f : null; }
  function fdHas(code) { var f = fdFeed(); for (var k = 0; f && k < f.intervals.length; k++) if ((eciRes(f.intervals[k]) || {}).code === code) return true; return false; }
  function ivSes() { return eciSession(fd ? fd.f.session : o.session); }
  function fdEnd(x) { if (x && typeof x.stop === "function") { try { x.stop(); } catch (e) { /* the page's own */ } } if (x) x.stop = null; }
  function fdCompare() { cmpData = {}; cmpWait = {}; for (var k = 0; k < cmpPick.length; k++) cmpFetch(cmpPick[k]); if (cmpPick.length) cmpApply(); }
  // The chart brought to what o.interval and o.fetched ask for: true when it drew other bars at once.
  function fdSync() {
    var f = fdFeed(), R = f && (RAW.n || fd) ? eciRes(o.interval) : null, code = R && fdHas(R.code) ? R.code : "", drew = false, me;
    if (fd && fd.f !== f) { fdHome(); drew = true; }
    if (fq && (fq.f !== f || fq.code !== code)) { fdEnd(fq); fq = null; hint.classList.remove("ec-show"); /* R6-review: its "Loading" goes with it */ }
    if (!code) { if (fd) { fdHome(); drew = true; } return drew; }
    if (fq || (fd && fd.code === code)) return drew;
    me = fq = { code: code, f: f, from: fd ? fd.code : (ivNow || {}).code || null, stop: null, push: push, period: f.periods && o.period && f.periods[o.period] && eciRes(f.periods[o.period]).code === code ? o.period : "" };
    function push(bars) {
      if (dead || (me !== fq && me !== fd)) return;
      var B = bars && bars.t && bars.t.length ? ecBars(bars) : null;
      if (B && B.n > 1) { if (me === fq) fdShow(me, B); else fdFill(B); }
      else if (me === fq) {
        fdEnd(me);
        fq = null;
        o.interval = me.from;
        dHint(W.ivFail, 5000);
        announce(W.ivFail);
        if (me.asked) emit("options", { interval: me.from });
        refreshToolbar();
      }
    }
    push.bar = function (b) {
      if (dead || me !== fd || !b || !ecOk(+b.t) || !ecOk(ecNum(b.c))) return;
      var S = rp ? rp.F : RAW;
      if (S.n && +b.t < S.t[S.n - 1]) return;
      if (rp) rpPut(b); else lvPut(b);
    };
    var say = ecFill(W.ivLoad, { name: eciName(R, W) });
    // R6-review: the words stay until the bars or the refusal come (the page tries for up to 18 seconds, public/minutes.js);
    // they went after 8, and for ten seconds the button named an interval the chart did not show, with nothing said.
    dHint(say, 60000);
    announce(say);
    try { me.stop = f.load(code, push); } catch (e) { push(null); }
    if (me !== fq && me !== fd) fdEnd(me);
    return drew || me === fd;
  }
  // R8-history: a span of time whose bars may be further back than those fetched (src/chart-older.js): fn puts it in view, now
  // for a set that is still on its way.
  function fdWant(a, fn) { if (fq) fq.far = [a, fn]; else if (fd && a < D.t[0]) axFirst("far", a, fn); }
  // Older bars, in a replay too, whose day stays.
  function fdJoin(bars) {
    if (!rp) { older(bars); return; }
    var N = olderJoin(ecBars(bars), rp.F);
    if (N) olderHold(function () { rpSetFull(N); });
  }
  // The first bars of what was being fetched.
  function fdShow(me, B) {
    var rh = rpHold(); // R8-faults
    if (rp) rpExit();
    var at = D.n ? [timeAt(view.from), timeAt(view.to), view.to >= D.n - 1.5, pressed] : null, key = me.period;
    me.home = fd ? fd.home : RAW;
    me.back = fd ? fd.back : at;
    fdEnd(fd);
    fd = me;
    fq = null;
    stopAnim();
    cross.on = false;
    hint.classList.remove("ec-show");
    pressed = "";
    load(B, false);
    if (key) { pressed = key; var v = periodView(key); setView(v[0], v[1], "home"); } else fdView(at);
    fdCompare();
    refreshToolbar();
    announce(ecFill(W.ivSum, { name: eciName(eciRes(me.code), W) }));
    if (me.far) { me.far[1](); fdWant(me.far[0], me.far[1]); } // R8-history: a kept or shared chart's view, put before they came
    rpBack(rh);
  }
  // The same bars afresh: the view stays where it is in time, and at the end when it was there.
  function fdFill(B) {
    if (rp) { rpSetFull(B); return; }
    var end = view.to >= D.n - 1.5, w = view.to - view.from, over = view.to - D.n, a = timeAt(view.from);
    load(B, true);
    if (end) setView(D.n + over - w, D.n + over, "keep"); else { a = indexAtTime(a); setView(a, a + w, "keep"); }
  }
  // The bars handed in again, with the view there was before.
  function fdHome() {
    var x = fd, b = x.back, rh = rpHold(); // R8-faults
    if (rp) rpExit();
    fdEnd(x);
    fd = null;
    stopAnim();
    cross.on = false;
    pressed = b && b[3] ? b[3] : "";
    load(x.home, false);
    if (b && !b[3] && D.n) { pressed = ""; setView(indexAtTime(b[0]), b[2] ? Math.max(indexAtTime(b[1]), D.n - 0.5) : indexAtTime(b[1]), "keep"); }
    fdCompare();
    refreshToolbar();
    rpBack(rh);
  }
  // Where a fetched interval opens: as many bars as can be read well, up to the time that was at the right, or the last.
  function fdView(at, animate) {
    var n = D.n, w = ecClamp((L.plotW || 800) / 7, 40, 260), e = n - 0.5;
    pressed = "";
    if (at && !at[2] && at[1] > D.t[0] && at[1] < D.t[n - 1]) e = Math.max(indexAtTime(at[1]), w);
    if (e >= n - 1) { e = n - 0.5 + roomRight(); w += roomRight(); }
    if (animate) animateTo(e - w, e); else setView(e - w, e, "home");
    refreshToolbar();
  }
  // The period buttons with o.fetched: those of the bars shown (own), and those that lead to other bars.
  function fdPeriods(own) {
    var f = fdFeed(), S = fd ? fd.home : null, k, out = [];
    if (!f || rp) return own;
    for (k = 0; k < EC_PERIODS.length; k++) {
      var pr = EC_PERIODS[k], key = pr[0], y0 = S && S.n && pr[1] === -1 ? new Date(S.t[S.n - 1]).getUTCFullYear() : 0;
      if (own.indexOf(key) >= 0 || (f.periods && f.periods[key] && D.n) ||
        (S && S.n > 1 && (y0 ? S.t[0] < Date.UTC(y0, 0, 1) : pr[1] > 0 && S.t[S.n - 1] - S.t[0] > pr[1] * 30.44 * 864e5 * 1.02))) out.push(key);
    }
    return out;
  }
  // Whether a period can be read well in the bars shown: neither a handful nor more than there is room for.
  function fdSuits(key) { var v = periodView(key), n = v[1] - v[0]; return (n >= 20 || eciRes(fd.code).n < 60) && n <= (L.plotW || 800) / 1.5; }
  // A period button that needs other bars: true when it was seen to.
  function fdChoose(key) {
    var f = fdFeed(), to = f && f.periods ? f.periods[key] : "", was = o.interval;
    if (!f || rp || (fd && key !== "All" && periodsOwn().indexOf(key) >= 0 && fdSuits(key))) return false;
    if (fd && !to) { o.interval = null; fdSync(); }
    else if (to) { o.interval = eciRes(to).code; fdSync(); if (fq) { fq.period = key; fq.asked = true; } else if (fd) { pressed = key; homeView(true); } }
    else return false;
    if (o.interval !== was) emit("options", { interval: o.interval });
    if (!to) { pressed = key; var v = periodView(key); setView(v[0], v[1], "home"); }
    refreshToolbar();
    return true;
  }
  function ivLayOut(x) {
    var any = false;
    if (layOwn.iv && o.interval) { x.iv = eciRes(o.interval).code; any = true; }
    if (layOwn.sep) { x.sep = o.separators === true; any = true; }
    if (layOwn.cd) { x.cd = o.countdown === true; any = true; }
    return any;
  }
  function ivSumText() { return ecFill(W.ivSum, { name: eciName(ivShown(), W) + (fromCloses() ? " (" + ivClosesText() + ")" : "") }); }
  function ivClosesText() { return ivBase && ivBase.code === "1D" ? W.ivDaily : W.ivCloses; }
  // The trading day of bar i as a whole number: the zone's day, or with a session that starts at noon or later the day it
  // ends in.
  function ivDay(i) { var a = ivSes(); ecPartsAt(XP, i); return Math.floor((XP.day[i] * 1440 + XP.hh[i] * 60 + XP.mi[i] + (a >= 720 ? 1440 - a : 0)) / 1440); }
  // A dashed line where each trading day in view starts, while the days are at least 24 px wide. Each next day's first bar
  // is found by halving, so the cost goes by the days in view and not by the bars.
  function ivDrawDays(top, h) {
    if (!intraday() || L.i1 <= L.i0) return;
    var i = Math.max(1, L.i0), last = ivDay(L.i1), prev = ivDay(i - 1), n = last - prev, d = L.dpr, w = lw1();
    if (n < 1 || (L.i1 - L.i0 + 1) * L.sp / n < 24) return;
    bctx.fillStyle = ecRgba(pal.mutedC, 0.55);
    while (i <= L.i1) {
      var lo = i, hi = L.i1 + 1;
      while (lo < hi) { var m = (lo + hi) >> 1; if (ivDay(m) <= prev) lo = m + 1; else hi = m; }
      if (lo > L.i1) break;
      var x = Math.round((xOf(lo) - L.sp / 2) * d);
      for (var y = top; y < top + h; y += 6 * d) bctx.fillRect(x, y, w, 3 * d);
      prev = ivDay(lo);
      i = lo + 1;
    }
  }
  function ivStop() { if (ivTimer) { clearTimeout(ivTimer); ivTimer = 0; } }
  // The time left in the last bar, "" when the present is not in it (the market is shut, the data is old, a replay); asks
  // for the next frame when the second is over, but not while the chart is out of sight under its 3D view.
  function ivLeftText() {
    var R = ivNow || ivBase, t = typeof o.now === "function" ? +o.now() : Date.now();
    ivStop();
    if (!R || rp || !D.n || D !== SRC) return "";
    var end = eciClockFor(RAW, R, Z, ivSes()).end(D.t[D.n - 1]);
    if (!(t >= D.t[D.n - 1] && t < end)) return "";
    ivTimer = setTimeout(function () { ivTimer = 0; if (!dead && !stage.style.visibility) want(EC_FLAGS.base); }, ((end - t) % 1000 || 1000) + 5);
    return eciLeft(end - t, function (x, pad) { var f = ecNF(o.locale, { minimumIntegerDigits: pad ? 2 : 1, useGrouping: false }, pad ? "i2" : "i1"); return f ? f.format(x) : String(x); },
      function (x) { var f = ecNF(o.locale, { style: "unit", unit: "day", unitDisplay: "narrow" }, "ud"); return f ? f.format(x) : x + "d"; });
  }

  // ---- r4-formula: custom formulas (round 4) ----------------------------------------------------------------------
  // The reader's own indicators and signals, written in the small formula language of src/chart-formula.js. They are
  // ordinary entries of options.indicators ({ type: "formula", id, name, src, pane, color? }), so they are worked out,
  // drawn, cached, listed in the legend and kept in a saved layout like the others; what is theirs alone is here: the
  // "Custom formulas" group of the Indicators menu with its editor, the shaded bands and signal marks they draw, and
  // "My formulas", the reader's own list kept in this browser (o.storage, under "exc.chf"; the embeds pass no storage
  // and keep nothing). The editor's preview changes options.indicators without reporting it (no "options" event, so
  // nothing is kept) until Save; Cancel, Back and closing the menu put back what was there.
  var FX_LIB = "exc.chf", FX_LIB_MAX = 20, fxEditing = null;
  // Which longer bar a moment is in, for a formula's higher(): by the market's own zone and hours, not the reader's.
  function fxClock(R, B) { return eciClockFor(B, R, ecZone(exZone()), ivSes()).key; }
  // The formulas on the chart, as specs (ecFormulaSpec), in their order.
  function fxList() {
    var list = o.indicators || [], out = [], seen = {};
    for (var k = 0; k < list.length; k++) {
      var s = list[k] && typeof list[k] === "object" && list[k].type === "formula" ? ecIndSpec(list[k]) : null;
      if (s && !seen[s.id]) { seen[s.id] = 1; out.push({ at: k, spec: s }); }
    }
    return out;
  }
  // options.indicators with the formula of this id replaced by entry (left out when entry is null; added at the end, or
  // at its old place, when it was not there).
  function fxPut(id, entry, at) {
    var list = (o.indicators || []).slice(), k, done = false;
    for (k = 0; k < list.length; k++) {
      var s = list[k] && typeof list[k] === "object" && list[k].type === "formula" ? ecIndSpec(list[k]) : null;
      if (!s || s.id !== id) continue;
      if (entry && !done) { list[k] = entry; done = true; } else { list.splice(k, 1); k--; }
    }
    if (entry && !done) { if (at >= 0 && at <= list.length) list.splice(at, 0, entry); else list.push(entry); }
    return list;
  }
  // Puts a list of indicators on the chart, as setIndicator does; reported (and so kept) only when tell is true.
  function fxSetList(list, tell) {
    o.indicators = list;
    var room = roomRight(), k, used = {};
    computeInds();
    // The figures of texts no longer on the chart go: a preview per pause in typing would otherwise pile up.
    for (k = 0; k < inds.length; k++) used[inds[k].spec.key] = 1;
    for (k in indCache) if (k.indexOf("formula:") === 0 && !used[k]) delete indCache[k];
    buildPanes();
    if (roomRight() !== room && pressed) homeView(false);
    afterChange();
    if (tell) emit("options", { indicators: list.slice() });
  }
  function fxEntry(id, x, old) {
    var e = { type: "formula", id: id, name: x.name, src: x.src, pane: x.pane === true };
    if (old && typeof old.color === "string" && old.color) e.color = old.color;
    return e;
  }
  // A new formula's id: fx1, fx2 ... the first not in use.
  function fxNewId() {
    var used = {}, list = o.indicators || [], k, n = 1;
    for (k = 0; k < list.length; k++) { var s = ecIndSpec(list[k]); if (s) used[s.id] = 1; }
    while (used["fx" + n]) n++;
    return "fx" + n;
  }
  // "My formulas": [{ name, src, pane }], newest first, at most FX_LIB_MAX, one per name.
  function fxLib() {
    var raw = layGet(FX_LIB), x, out = [];
    try { x = JSON.parse(raw || "[]"); } catch (e) { x = []; }
    if (!x || typeof x.length !== "number") return out;
    for (var k = 0; k < x.length && out.length < FX_LIB_MAX; k++) {
      var it = x[k];
      if (!it || typeof it.src !== "string" || !it.src || it.src.length > ecFormulaLimits().len) continue;
      out.push({ name: typeof it.name === "string" ? it.name.slice(0, 40) : "", src: it.src, pane: it.pane === true });
    }
    return out;
  }
  function fxLibPut(item, gone) {
    var list = fxLib(), out = [];
    if (!gone) out.push({ name: item.name, src: item.src, pane: item.pane === true });
    for (var k = 0; k < list.length && out.length < FX_LIB_MAX; k++) if (list[k].name !== item.name) out.push(list[k]);
    laySet(FX_LIB, out.length ? JSON.stringify(out) : null);
  }
  // What a formula on the chart shows, for the editor: { err } when it failed on these bars, { full } when no pane is
  // left for it, else its counts and the date of its last signal.
  function fxSummary(id, own) {
    var it = null, k;
    for (k = 0; k < inds.length; k++) if (inds[k].spec.id === id) it = inds[k];
    if (!it) return own ? { full: ecFill(W.paneMax, { count: ecFmtNum(paneCap(), 0, o.locale) }) } : { lines: 0, bands: 0, signals: 0 };
    var R = it.R, out = { lines: 0, bands: 0, signals: 0, last: "" }, last = -1;
    if (R.err) return { err: R.err };
    for (k = 0; k < R.lines.length; k++) if (!R.lines[k].nolg) out.lines++;
    if (R.fx) {
      out.bands = R.fx.bands.length;
      for (k = 0; k < R.fx.sig.length; k++) {
        var at = R.fx.sig[k].at;
        out.signals += at.length;
        if (at.length && at[at.length - 1] > last) last = at[at.length - 1];
      }
    }
    if (last >= 0) out.last = barDate(last, true);
    return out;
  }
  // Back to the list of indicators, in a new menu from the same button (only while this menu is still the open one).
  function fxBackTo(box) {
    if (!openMenu || openMenu.box !== box) return;
    var b = openMenu.btn;
    box.ecOnClose = null;
    closeMenu(false);
    toggleMenu(b, indMenu);
  }
  // The editor, in place of the list in the menu box: for the formula f ({ at, spec }) or a new one (null).
  function fxEdit(box, f) {
    var id = f ? f.spec.id : fxNewId(), list = o.indicators || [], orig = f ? list[f.at] : null, at = f ? f.at : -1;
    fxEditing = { id: id, box: box };
    while (box.firstChild) box.removeChild(box.firstChild);
    box.className += " ec-fx-on";
    attr(box, "aria-label", W.fxTitle);
    var num = function (v) { return ecFmtNum(v, 0, o.locale); };
    function end() { if (fxEditing && fxEditing.box === box) fxEditing = null; }
    var ed = ecFormulaEditor({
      doc: doc, W: W, mk: mk, on: on, attr: attr, num: num, box: box, spec: f ? f.spec : null,
      lib: fxLib, forget: function (name) { fxLibPut({ name: name }, true); },
      preview: function (x) {
        var e = fxEntry(id, x, orig);
        fxSetList(fxPut(id, e, at), false);
        return fxSummary(id, !!(ecFormulaSpec(e) || {}).own);
      },
      save: function (x) {
        var e = fxEntry(id, x, orig);
        fxSetList(fxPut(id, e, at), true);
        fxLibPut(e, false);
        end();
        announce(ecFill(W.fxSaved, { name: e.name }));
        fxBackTo(box);
      },
      remove: function () {
        fxSetList(fxPut(id, null, at), true);
        end();
        announce(ecFill(W.fxRemoved, { name: f ? f.spec.name || W.fxShort : "" }));
        fxBackTo(box);
      },
      cancel: function () {
        fxSetList(fxPut(id, orig || null, at), false);
        end();
        fxBackTo(box);
      },
      announce: announce
    });
    // R6-faults: on a phone from its top, with the keyboard away until a box is tapped.
    if (L.sheet && box.querySelector) { var fb = box.querySelector("button"); if (fb && fb.focus) fb.focus(); box.scrollTop = 0; }
    axAll("fxEditor", ed, box); // R6-alerts: add-ons put a button into the formula window
    axAll("fxTop", box, ed); // R6-words: "Describe it" in the formula editor
    // Wider than the list: kept on screen (a sheet on a phone is already full width).
    if (!L.narrow && openMenu && openMenu.box === box && box.offsetWidth) {
      var rw = root.clientWidth || L.W, left = parseFloat(box.style.left) || 0;
      if (left + box.offsetWidth > rw - 4) box.style.left = Math.max(4, rw - box.offsetWidth - 4) + "px";
    }
    return ed;
  }
  // The "Custom formulas" group at the foot of the Indicators menu: each formula on the chart with Edit and Remove, and
  // a button for a new one.
  function fxMenu(box) {
    if (!ecFormulaLimits().len) return; // R5-ext: a build without the formula language (the library's core file)
    var grp = mk("div", "ec-ind-grp ec-fx-grp", box), head = mk("div", "ec-ind-head", grp), list = fxList();
    head.id = uid + "-igfx";
    head.textContent = W.fxGroup;
    attr(grp, "role", "group");
    attr(grp, "aria-labelledby", head.id);
    for (var k = 0; k < list.length; k++) (function (f) {
      var row = mk("div", "ec-ind-row ec-fx-row", grp), name = f.spec.name || W.fxShort, R = indCache[f.spec.key];
      span("ec-ind-name ec-fx-n", row, name + (R && R.err ? " " + EC_DASH + " " + W.fxBroken : ""));
      var ed = mk("button", "ec-fx-mini", row), rm = mk("button", "ec-fx-mini", row);
      ed.type = rm.type = "button";
      ed.textContent = W.fxEdit;
      rm.textContent = W.fxRemove;
      attr(ed, "aria-label", ecFill(W.fxEditTip, { name: name }));
      attr(rm, "aria-label", ecFill(W.fxRemoveTip, { name: name }));
      attr(ed, "data-ec-item", "1");
      attr(rm, "data-ec-item", "1");
      on(ed, "click", function () { fxEdit(box, f); });
      on(rm, "click", function () {
        fxSetList(fxPut(f.spec.id, null, -1), true);
        announce(ecFill(W.fxRemoved, { name: name }));
        fxBackTo(box);
      });
    })(list[k]);
    var nb = mk("button", "ec-mi ec-fx-new", grp);
    nb.type = "button";
    nb.textContent = "+ " + W.fxNew;
    attr(nb, "data-ec-item", "1");
    on(nb, "click", function () { fxEdit(box, null); });
    return grp;
  }
  // Bands under the lines (after false) and signal marks over everything (after true), for the formulas drawn in pane p.
  function fxDraw(p, after) {
    for (var k = 0; k < inds.length; k++) {
      var it = inds[k], RR = it.R;
      if (!RR.fx || (it.own ? p.price || p.ind !== it : !p.price)) continue;
      if (!after) {
        for (var b = 0; b < RR.fx.bands.length; b++) {
          var B = RR.fx.bands[b];
          fillBand(p, RR.lines[B.i].a, RR.lines[B.j].a, ecRgba(ecRgb(B.color || indColor(it, 0)) || pal.accentC, pal.dark ? 0.14 : 0.1));
        }
      } else if (RR.fx.sig.length) fxSignals(p, it);
    }
  }
  // Signal marks: an upward triangle under the bar (at the foot of a pane of its own), a downward one over it (at the
  // top), in the rise and fall colours; their labels beside them where they fit without overlapping.
  function fxSignals(p, it) {
    var c = bctx, d = L.dpr, s = ecClamp(L.sp * 0.8, 6, 10), F = p.F, candle = EC_CANDLE[type()], S = candle ? ohlc() : null;
    var stack = {}, placed = [], shown = 0, i0 = Math.max(0, L.i0), i1 = Math.min(D.n - 1, L.i1), k, q;
    for (k = 0; k < it.R.fx.sig.length; k++) {
      var g = it.R.fx.sig[k], at = g.at;
      for (q = 0; q < at.length; q++) if (at[q] >= i0 && at[q] <= i1) shown++;
    }
    var words = shown <= 60;
    c.font = font(11, 600);
    c.textAlign = "center";
    c.textBaseline = "top";
    for (k = 0; k < it.R.fx.sig.length; k++) {
      var sg = it.R.fx.sig[k], up = sg.side !== "down", col = up ? pal.rise : pal.fall, A = sg.at;
      // The first mark in view (the list is in bar order).
      var lo = 0, hi = A.length;
      while (lo < hi) { var mid = (lo + hi) >> 1; if (A[mid] < i0) lo = mid + 1; else hi = mid; }
      for (q = lo; q < A.length && A[q] <= i1; q++) {
        var i = A[q], x = xOf(i), key = (up ? "u" : "d") + i, off = stack[key] || 0, y0, ty;
        if (p.price) {
          var v = up ? (candle ? S.l[i] : D.c[i]) : (candle ? S.h[i] : D.c[i]);
          if (!(v === v)) continue;
          var yy = Y(p, F.f(v));
          if (!(yy === yy)) continue;
          y0 = up ? yy + 6 + off : yy - 6 - off - s;
        } else y0 = up ? p.top + p.h - 4 - s - off : p.top + 4 + off;
        stack[key] = off + s + 3;
        c.beginPath();
        if (up) { c.moveTo(x * d, y0 * d); c.lineTo((x + s * 0.6) * d, (y0 + s) * d); c.lineTo((x - s * 0.6) * d, (y0 + s) * d); }
        else { c.moveTo(x * d, (y0 + s) * d); c.lineTo((x + s * 0.6) * d, y0 * d); c.lineTo((x - s * 0.6) * d, y0 * d); }
        c.closePath();
        c.fillStyle = col;
        c.fill();
        if (!words || !sg.label) continue;
        ty = up ? y0 + s + 2 : y0 - 14;
        if (!p.price) ty = up ? y0 - 14 : y0 + s + 2;
        var tw = textW(sg.label, 11, 600), r = [x - tw / 2 - 2, ty, x + tw / 2 + 2, ty + 12], ok = r[0] >= 0 && r[2] <= L.plotW && r[1] >= p.top && r[3] <= p.top + p.h;
        for (var z = 0; ok && z < placed.length; z++) if (r[0] < placed[z][2] && r[2] > placed[z][0] && r[1] < placed[z][3] && r[3] > placed[z][1]) ok = false;
        if (!ok) continue;
        placed.push(r);
        stack[key] += 14;
        halo(sg.label, x * d, ty * d, col);
      }
    }
  }
  // ---- end r4-formula ------------------------------------------------------------------------------------------------

  // ======================================================================================================================
  // The handle
  // ======================================================================================================================

  function reset() {
    stopAnim();
    for (var k = 0; k < panes.length; k++) panes[k].auto = true;
    pressed = o.period || "All";
    homeView(true);
    want(EC_FLAGS.base);
  }
  // R5-trade: a marker's details, as [["Quantity", "0.5"], ...]: pairs of texts, at most eight.
  function markDetail(list) { return copyList(list, function (r) { return r && r.length >= 2 ? [String(r[0]).slice(0, 60), String(r[1]).slice(0, 120)] : null; }).slice(0, 8); }
  function copyList(list, fn) { var out = []; for (var k = 0; list && k < list.length; k++) { var x = fn(list[k]); if (x) out.push(x); } return out; }

  var api = {
    setData: function (bars) {
      // During a replay the new bars are the full series; the bars shown still end at the replay's day.
      if (fd) { fd.home = ecBars(bars || {}); if (fd.home.n) return api; o.interval = null; fdSync(); return api; } // o.fetched is shown: for later
      if (rp) { rpSetFull(bars || {}); return api; }
      load(bars || {}, false);
      if (fdSync()) refreshToolbar();
      return api;
    },
    // R6-engine: older bars (setData's form) put before the ones held, as when a reader scrolls back to the start: the
    // same chart as setData() with all the bars, without reading again the ones held; what is in view stays in view.
    prepend: function (bars) {
      if (fd || rp) {
        // Another interval or a replay is shown: the bars handed in go to where setData() keeps them.
        var H = fd ? fd.home : rp.F, P0 = ecBars(bars || {}), J = { t: [], o: [], h: [], l: [], c: [], v: [] }, q, i2, m2 = H.n ? ecAtOrAfter(P0.t, P0.n, H.t[0]) : P0.n;
        for (q = 0; q < 2; q++) { var X2 = q ? H : P0, e2 = q ? H.n : m2; for (i2 = 0; i2 < e2; i2++) { J.t.push(X2.t[i2]); J.c.push(X2.c[i2]); J.v.push(X2.v[i2]); J.o.push(X2.hasOHLC ? X2.o[i2] : NaN); J.h.push(X2.hasOHLC ? X2.h[i2] : NaN); J.l.push(X2.hasOHLC ? X2.l[i2] : NaN); } }
        if (m2) api.setData(J);
        return api;
      }
      older(bars);
      return api;
    },
    // R6-frames: fn at the start of the next frame, painted in that frame (once, however often it is asked for).
    soon: function (fn) { soon(fn); },
    // Appends a bar, or replaces the last one when its time is the same; one older than the last is ignored.
    update: function (b) {
      if (!b || !ecOk(+b.t) || !ecOk(ecNum(b.c))) return api;
      if (fd) { if (!fd.home.n || +b.t >= fd.home.t[fd.home.n - 1]) fd.home = eciPut(fd.home, b).D; return api; } // o.fetched is shown: for later
      // During a replay the bar goes into the full series, out of sight until the replay reaches it.
      var S = rp ? rp.F : RAW; // R5-data: the bars handed in; put on the chart by lvPut (section 8)
      if (S.n && +b.t < S.t[S.n - 1]) return api;
      if (rp) rpPut(b); else lvPut(b);
      return api;
    },
    setOptions: function (part) {
      part = part || {};
      var prevTz = o.timeZone, prevMemo = o.remember;
      o = ecCopy(o, part);
      if ("indicators" in part) o.indicators = ecIndList(part.indicators);
      // The page's own settings win over the reader's kept ones from now on; another market's name brings its own.
      layBaseOf(part);
      if ("type" in part) delete layOwn.type;
      if ("scale" in part) delete layOwn.scale;
      if ("indicators" in part) delete layOwn.ind;
      if ("magnet" in part) delete layOwn.mag;
      if ("remember" in part && o.remember !== prevMemo) { layRemember(); computeInds(); }
      if ("labels" in part) W = ecWords(o.labels);
      if ("timeZone" in part && o.timeZone !== prevTz) { axZone(true); setParts(); indCache = {}; computeInds(); } // R5-access: axZone. R5-studies: the days and weeks moved
      if ("indicators" in part) computeInds();
      if ("compare" in part) cmpInit();
      if ("scale" in part) { forcedPct = null; if (panes[0]) panes[0].auto = true; }
      if ("type" in part) { HA = HAB = null; }
      if ("typeSettings" in part) delete layOwn.ts; // TY
      if ("interval" in part) delete layOwn.iv; // R5-data
      if ("separators" in part) delete layOwn.sep;
      if ("countdown" in part) delete layOwn.cd;
      fdSync();
      if (ivNeed() || (ivNow && (("timeZone" in part && o.timeZone !== prevTz) || "session" in part))) ivReload();
      else if (TY.need()) tyReload(); // TY
      if ("theme" in part) applyTheme(); else readPalette();
      buildPanes();
      buildToolbar(part);
      updateMeta();
      updateLabels();
      if ("period" in part) { pressed = o.period; homeView(false); }
      else setView(view.from, view.to, "keep");
      measureCache = {};
      axAll("options", part); // AX
      afterChange();
      TY.rebase(part); // TY
      return api;
    },
    // The change the last bar shows ({ pct, value?, label? }, false for none, null for the one from bar to bar).
    setChange: function (x) { if (dead) return; o.change = x === false || (x && typeof x === "object") ? x : null; updateLegend(); },
    setMarkers: function (list) {
      marks = copyList(list, function (m) {
        var t = m ? +m.t : NaN;
        if (!ecOk(t)) return null;
        return { t: t, side: m.side === "buy" || m.side === "sell" ? m.side : "note", price: ecNum(m.price), text: m.text == null ? "" : String(m.text), id: m.id, detail: markDetail(m.detail) }; // R5-trade: detail
      });
      marks.sort(function (a, b) { return a.t - b.t; });
      resolveMarks();
      axAll("rescene"); // the 3D view (src/chart-view3d.js) has them too
      want(EC_FLAGS.base | EC_FLAGS.over);
      return api;
    },
    setLines: function (list) {
      allLines = copyList(list, function (l) {
        var p = l ? ecNum(l.price) : NaN;
        if (!ecOk(p)) return null;
        return {
          price: p, label: l.label, kind: l.kind === "stop" || l.kind === "target" || l.kind === "entry" || l.kind === "alert" ? l.kind : "plain",
          dash: l.dash, color: l.color, scale: l.scale, id: l.id == null ? "" : String(l.id), drag: l.drag === true, t: ecNum(l.t) // R8-faults: t
        };
      }).slice(0, EC_MOST);
      rpLines(); // R8-faults
      axAll("lines"); // R5-access: other lines are in
      axAll("rescene");
      want(EC_FLAGS.base);
      return api;
    },
    setRanges: function (list) {
      ranges = copyList(list, function (r) {
        var f = r ? +r.from : NaN, t = r ? +r.to : NaN;
        if (!ecOk(f) || !ecOk(t)) return null;
        return { from: Math.min(f, t), to: Math.max(f, t), label: r.label == null ? "" : String(r.label), color: r.color };
      });
      resolveRanges();
      want(EC_FLAGS.base);
      return api;
    },
    setCompare: function (list) { setCmp(list); return api; },
    // Replay from the bar at or before time t (ms); replay(null) or stopReplay() ends it.
    replay: function (t) {
      if (t === null || t === undefined) { rpExit(); return api; }
      var F = rp ? rp.F : RAW, i = ecAtOrBefore(F.t, F.n, +t); // TY
      if (rp) { rpGo(i + 1, false); return api; }
      if (i >= 0) rpStart(i, true); // TY
      return api;
    },
    stopReplay: function () { rpExit(); return api; },
    // The replay's state: { on, t (the last bar shown), playing, speed }.
    getReplay: function () { return rp ? { on: true, t: SRC.t[SRC.n - 1], playing: rp.play, speed: rp.speed } : { on: false }; }, // TY
    // The interval of o.fetched on the chart, as its code ("5"), or "".
    getFetched: function () { return fd ? fd.code : ""; },
    // The name of the time zone in use.
    getZone: function () { return zoneIn || ""; },
    // The picks of the Compare menu (o.compare), as ids.
    getCompare: function () { return cmpPick.slice(); },
    setVisible: function (fromMs, toMs) {
      function go() { show(+fromMs, +toMs); }
      go();
      if (+toMs > +fromMs) fdWant(+fromMs, go); // R8-history
      return api;
    },
    fit: function () { pressed = "All"; setView(-0.5, D.n - 0.5 + roomRight(), "period"); refreshToolbar(); return api; },
    reset: function () { reset(); return api; },
    on: function (name, fn) {
      (ev[name] = ev[name] || []).push(fn);
      return function () { var l = ev[name] || [], k = l.indexOf(fn); if (k >= 0) l.splice(k, 1); };
    },
    toPNG: toPNG,
    resize: function () { want(EC_FLAGS.layout | EC_FLAGS.base); return api; },
    flush: function () { flush(); return api; },
    // R6-review: the frame that is waiting, drawn now and not at the browser's next one, without working out what flush()
    // would (the indicators of a long history stay in their slices). For a page that takes a first picture away and puts
    // the chart in its place in one step: the browser then never paints the box empty and 196 px lower in between.
    _paint: function () { if (rafId === -1 || dead) return api; if (rafId) { unraf(rafId); rafId = 0; } if (dirty || early.length) frame(); return api; },
    // The view as times: { from, to } of the first and last bar in view; and as bar indexes.
    getView: function () { visible(); return { from: D.n ? D.t[L.i0] : NaN, to: D.n ? D.t[L.i1] : NaN, i0: view.from, i1: view.to }; },
    getDrawings: function () { return drawList(); },
    setDrawings: function (list) { setDrawings(list); TY.rebase(null); return api; }, // TY
    // The reader's kept choices for this market (o.remember): { type?, scale?, ind?, dr?, mag? }, or null.
    getLayout: function () { return getLayout(); },
    resetLayout: function () { resetLayout(); return api; },
    // For charts side by side (ecSync): the view as times, past the ends at the usual step; the crosshair at a time.
    getSpan: function () { return getSpan(); },
    // far (R8-history): older bars are fetched for it where the interval shown has them; ecSync leaves it out.
    setSpan: function (a, b, far) { setSpan(a, b); if (far && +b > +a) fdWant(+a, function () { setSpan(a, b); }); return api; },
    setCrosshair: function (t) { setCrosshair(t); return api; },
    // R5-data: the interval of the bars shown ("1W"), "" while there are no bars, and those that can be chosen now.
    getInterval: function () { var R = ivNow || ivBase; return R ? R.code : ""; },
    getIntervals: function () { return ivChoices().map(function (R) { return { code: R.code, name: eciName(R, W), on: R.code === (ivNow || ivBase).code }; }); },
    // R6-engine: how many indicators are still to be worked out (a long history: see computeInds); the event "settled"
    // says when none is. flush() works them out at once.
    pending: function () { return lzWait; },
    // Everything that waits done now, the readying for live prices too (flush() leaves that to the slices).
    ready: function () { flush(); lzReady(true); return api; },
    // For tests and pages that place things over the chart: the layout, the panes' scales and the time marks.
    _state: function () { return { L: L, panes: panes, view: view, marks: marksX, markBoxes: markBoxes, pal: pal, cross: cross, D: D, raw: rp ? rp.F : RAW, inds: inds, cmp: cmp, type: type() }; }, // R5-data: raw, the bars handed in
    destroy: function () {
      markGuard.stop();
      if (dead) return;
      dead = true;
      if (rafId) unraf(rafId);
      clearTimeout(sumTimer); clearTimeout(hintTimer); unlater(longT); unlater(tapHintT);
      lvStop(); unlater(lvSum); ivStop(); // R5-data
      // The page's feed is told that its bars are no longer wanted, those shown and those on their way. Until 27 December 2026 it was not,
      // and a feed that asks again on a timer (public/minutes.js) went on asking for a chart that was gone.
      fdEnd(fq); fdEnd(fd); fq = null;
      if (lzTimer) unlater(lzTimer); // R6-engine
      if (rp) unlater(rp.tmr);
      noteDone(false);
      for (var k = 0; k < obs.length; k++) try { obs[k].disconnect(); } catch (e) { /* gone */ }
      for (k = 0; k < docListeners.length; k++) docListeners[k][0].removeEventListener(docListeners[k][1], docListeners[k][2], docListeners[k][3]);
      closeMenu(false);
      TY.close(); // TY
      axAll("close"); // AX
      out(root);
      ev = {};
    }
  };

  // ======================================================================================================================
  // Business licence: the page's own name over the mark (round 4), free for everybody since 1.14.0; the key (src/chart-licence.js)
  // ======================================================================================================================
  // options.brand: { text, href } the page's own name (or a short logo text, up to 60 characters, drawn as plain text)
  // in the chart's corner, above the mark, and in its saved pictures. It needs no key (the owner's decision of 29 December
  // 2026, when the library became open source: until 1.13.0 it showed only with a key that allowed "brand", and no key
  // was ever issued). href, like the credit's, may only be an http(s) address or a path of the page's own site. Nothing
  // takes the mark "Charts by Exchanges.com" away (the owner's rule since 22 December 2026), nor the data's own credit.
  // options.licence: a key (ECL1...), kept so that a page written for it goes on working. It is still checked against the
  // page's own host (window.location.hostname) with WebCrypto, which answers later, and reported; it changes nothing on
  // the chart. Another chart on the page with the same key gets the answer at once (ecLicenceCheck keeps it).
  // Hooks: licApply() at the end of updateMeta(); licBrand() in toPNG(). handle.licence() tells a page
  // where the check stands, and the "licence" event carries the result when it comes.
  var brandEl = mk("a", "ec-brand", stage), lic = { key: "", host: "", res: null };
  brandEl.hidden = true;
  function licKey() { return typeof o.licence === "string" ? o.licence.trim() : ""; }
  function licHost() { try { return win.location && win.location.hostname ? String(win.location.hostname) : ""; } catch (e) { return ""; } }
  function licBrand() { var b = o.brand; return b && typeof b === "object" ? ecDrawText(b.text).slice(0, 60) : ""; }
  function licApply() {
    var k = licKey();
    if (k !== lic.key) {
      lic.key = k; lic.res = null; lic.host = licHost();
      if (k) lic.res = ecLicenceCheck(k, lic.host, function (r) {
        if (dead || lic.key !== k) return;
        var was = lic.res;
        lic.res = r;
        licShow();
        if (was !== r) emit("licence", api.licence());
      });
    }
    licShow();
  }
  function licShow() {
    var t = licBrand();
    brandEl.hidden = !t;
    if (!t) return;
    brandEl.textContent = t;
    var h = safeHref(o.brand.href);
    if (h) { brandEl.href = h; attr(brandEl, "rel", "noopener"); } else { brandEl.removeAttribute("href"); brandEl.removeAttribute("rel"); }
  }
  // { state: "none" | "checking" | "ok" | "refused", reason, licensee, features, expires }: "ok" when the key was
  // accepted here; reason as src/chart-licence.js gives it.
  api.licence = function () {
    var r = lic.res;
    if (!lic.key) return { state: "none", reason: "", licensee: "", features: [], expires: 0 };
    if (!r) return { state: "checking", reason: "", licensee: "", features: [], expires: 0 };
    return { state: r.ok ? "ok" : "refused", reason: r.reason, licensee: r.licensee, features: r.features.slice(), expires: r.expires };
  };

  // ---- start ----
  // The page's settings, and over them the reader's kept ones for this market (o.remember).
  layBaseOf(o);
  if (layKey()) layApply(layRead());
  applyTheme();
  buildToolbar();
  updateMeta();
  updateLabels();
  themeWatch();
  setMarkersInit();
  load({}, false);
  cmpInit();
  TY.api(api); TY.rebase(null); // TY
  // The add-ons registered for every chart, and those this chart alone asks for.
  api.use = function (plugin) { var a = axUse(plugin); if (a && plugin.quiet !== true) { buildToolbar(); afterChange(); } return api; }; // AX; R6-words: quiet, an add-on with nothing on the toolbar, leaves an open menu open
  for (var axk = 0; axk < EC_ADDONS.length; axk++) axUse(EC_ADDONS[axk]);
  if (AX.length) { buildToolbar(); afterChange(); }
  function setMarkersInit() { /* markers, lines and the rest start empty */ }
  return api;
}

// ======================================================================================================================
// 18. Add-ons, outside ecCreate (what one is: section 18 inside it)
// ======================================================================================================================
var EC_ADDONS = [];
eciUse({ zone: ecZone, offset: ecOffset, bars: ecBars, dp: ecDataDecimals, compute: ecIndCompute, ind: EC_IND }); // R5-data
// Lets an add-on's setup() run once: its words go into EC_WORDS (as the plugins' do), with the engine's helpers to hand.
function ecAddonSetup(plugin) {
  if (plugin.ecReady) return;
  plugin.ecReady = true;
  if (plugin.setup) plugin.setup({
    words: EC_WORDS, ind: EC_IND, indGroups: EC_IND_GROUPS, indOrder: EC_IND_ORDER, types: EC_TYPES, ok: ecOk, num: ecNum, clamp: ecClamp, copy: ecCopy, fill: ecFill, text: ecDrawText,
    fmtNum: ecFmtNum, fmtPct: ecFmtPct, compact: ecFmtCompact, minus: ecMinus, rgb: ecRgb, rgba: ecRgba, textOn: ecTextOn,
    atOrAfter: ecAtOrAfter, atOrBefore: ecAtOrBefore, blocks: ecBlocks, rangeMinMax: ecRangeMinMax, spread: ecSpread, merge: ecMergeColumns,
    par: EC_PAR, niceTicks: ecNiceTicks, sources: EC_SRC, dashes: EC_DASHES, f64: ecF64, list: ecList, where: ecWhere, decimalsOf: ecDecimalsOf, indSpec: ecIndSpec, indEntry: ecIndEntry, // R5-studies, R5-ext
    fx: { inputs: ecFormulaInputs, set: ecFormulaSet, compile: ecFormulaCompile, message: ecFormulaMessage }
  });
}
// The chart's picture without the mark is for this library's own share add-on, which puts the mark on its card. The file that makes that
// add-on names it here, and its make() is handed the picture as a third argument. It is not on the add-on door (ctx.canvas() draws the
// mark): there a page's own add-on, taken through handle.use(), had a clean and complete picture one call away.
var EC_BARE_FOR = [];
function ecBareFor(plugin) { if (EC_BARE_FOR.indexOf(plugin) < 0) EC_BARE_FOR.push(plugin); }
// Registers an add-on for every chart made from now on. Charts already on the page take one through handle.use().
function ecAddon(plugin) {
  if (!plugin || typeof plugin.make !== "function" || typeof plugin.name !== "string") return;
  for (var k = 0; k < EC_ADDONS.length; k++) if (EC_ADDONS[k].name === plugin.name) return;
  EC_ADDONS.push(plugin);
  ecAddonSetup(plugin);
}
// R5-lab: the button that fetches the strategy test when a page hands in a loader (options.lab); see the end of
// src/chart-formula.js.
ecAddon(ecFormulaLabDoor);
// A registered add-on by its name, or null: what it offers without a chart (ecAddon.of("share").pack, R5-share).
ecAddon.of = function (name) { for (var k = 0; k < EC_ADDONS.length; k++) if (EC_ADDONS[k].name === name) return EC_ADDONS[k]; return null; };

// ======================================================================================================================
// 17. The chart types, undo and command palette plugin (src/chart-types.js), outside ecCreate
// ======================================================================================================================
// src/chart-types.js calls ecTypesPlugin(plugin) once when it is loaded. setup(h) gets the engine's tables (its new
// types go into EC_TYPES and EC_CANDLE, its words into EC_WORDS) and helpers; make(ctx) gives each chart its helper
// (section 17 inside ecCreate lists the hooks); ts(x) checks the types' settings of a kept layout. Without a plugin
// every hook is one of EC_TY_OFF's, which change nothing.
var EC_TYP = null;
function ecTyNone() {}
var EC_TY_OFF = {
  bars: function (d) { return d; }, need: function () { return false; }, draw: function () { return false; }, menu: function () { return null; },
  legend: ecTyNone, escape: ecTyNone, labels: ecTyNone, emitted: ecTyNone, leaving: ecTyNone, rebase: ecTyNone, toolbar: ecTyNone, refresh: ecTyNone, more: ecTyNone, api: ecTyNone, close: ecTyNone
};
// R6-engine: src/chart-fast.js calls ecFastPlugin(plugin) once when it is loaded: plugin.compute(spec, D, env) gives an
// indicator's figures in ecIndCompute's form, or null for one it does not work out.
var EC_FASTP = null;
function ecFastPlugin(plugin) {
  if (!plugin || typeof plugin.compute !== "function") return;
  EC_FASTP = plugin;
  if (plugin.setup) plugin.setup({ ind: EC_IND, blocks: ecBlocks, now: function () { return typeof performance !== "undefined" && performance.now ? performance.now() : Date.now(); } });
}
function ecTypesPlugin(plugin) {
  if (!plugin || typeof plugin.make !== "function") return;
  EC_TYP = plugin;
  if (plugin.setup) plugin.setup({
    types: EC_TYPES, candle: EC_CANDLE, words: EC_WORDS, fill: ecFill, rgba: ecRgba, fmtNum: ecFmtNum, decimalsOf: ecDecimalsOf,
    merge: ecMergeColumns, ind: EC_IND, indOrder: EC_IND_ORDER, drawGroups: EC_DRAW_GROUPS
  });
}

// 15. Drawings and kept layouts, checked; charts side by side
// ======================================================================================================================
// Outside ecCreate so that the tests and pages can use them alone.

// Each drawing tool and the points it takes (see section 14), and the Draw menu's groups of them.
var EC_DRAW = { trend: 2, ray: 2, xline: 2, arrow: 2, hline: 1, hray: 1, vline: 1, rect: 2, channel: 3, measure: 2, text: 1, fib: 2, fibext: 3 };
// R6-faults: a picture for each drawing tool in the menu, 16 by 16 like the toolbar's; "o3 13" is a small ring at 3, 13 (an
// end that is dragged).
var EC_DRAW_ICO = {
  trend: "o3 13M4 12L12 4o13 3", ray: "o3 13M4 12l3.5-3.5o8.5 7.5M9.5 6.5L14 2", xline: "M2 14l2.5-2.5o5.5 10.5M6.5 9.5l3-3o10.5 5.5M11.5 4.5L14 2", hline: "M1.5 8h5o8 8M9.5 8h5", hray: "o3.5 8M5 8h9.5", vline: "M8 1.5v5o8 8M8 9.5v5", arrow: "M3 13L13 3M7.5 3H13v5.5", channel: "M2 9l9-6.5M5 13.5L14 7", fib: "M2 3h12M2 7h12M2 9.8h12M2 13h12", fibext: "M2 13l3.5-7L8 10M8.5 3H14M10 6.5h4M10 10h4M10 13h4", measure: "M3 2h10M3 14h10M8 5v6M6.2 6.3L8 4.5l1.8 1.8M6.2 9.7L8 11.5l1.8-1.8", rect: "M2 4h12v8H2z", text: "M3 5V3h10v2M8 3v10M6 13h4"
};
function ecDrawIcon(t) { return (EC_DRAW_ICO[t] || "").replace(/o([\d.]+) ([\d.]+)/g, function (m, x, y) { return "M" + (x - 1.4) + " " + y + "a1.4 1.4 0 1 0 2.8 0a1.4 1.4 0 1 0-2.8 0"; }); }
var EC_DRAW_GROUPS = [["drawLines", ["trend", "ray", "xline", "hline", "hray", "vline", "arrow"]], ["drawShapes", ["rect", "channel", "measure", "text"]], ["drawFibs", ["fib", "fibext"]]];
// ---- round 4: the drawing plugin (src/chart-drawings2.js) ----
// A file of more drawing tools calls ecDrawPlugin(plugin) once when it is loaded (in public/chart.js it comes after
// this file). plugin.setup(h) adds its types to EC_DRAW, the Draw menu's groups and the words; plugin.has(type),
// plugin.check(saved) and plugin.style(saved, dr) check saved drawings in ecDrawings; plugin.make(api) gives each chart
// its helper (section 14). Without a plugin, EC_DX_OFF stands in and every hook does nothing.
var EC_DXP = null;
function ecNo() { return false; }
var EC_DX_OFF = {
  has: ecNo, off: ecNo, why: ecNo, stay: ecNo, goesOn: ecNo, hidden: ecNo, full: ecNo,
  isText: ecNo, textPt: function (dr) { return dr.points[0]; }, hintFor: function () { return ""; },
  key: ecNo, move: ecNo, drag: ecNo, draftMove: ecNo, draftUp: ecNo, style: ecNo, show: ecNo, init: ecNo, after: ecNo, copyOut: ecNo, menu: ecNo, bar: ecNo
};
function ecDrawPlugin(plugin) {
  if (!plugin || typeof plugin.make !== "function") return;
  EC_DXP = plugin;
  if (plugin.setup) plugin.setup({ draw: EC_DRAW, groups: EC_DRAW_GROUPS, words: EC_WORDS, num: ecNum, ok: ecOk, text: ecDrawText, fill: ecFill, ico: EC_DRAW_ICO, icon: ecDrawIcon,
    fmtNum: ecFmtNum, compact: ecFmtCompact, minus: ecMinus, rgb: ecRgb, rgba: ecRgba, textOn: ecTextOn });
}
// A Fibonacci extension's levels, as multiples of the move from the first point to the second.
var EC_FIBX = [0, 0.618, 1, 1.272, 1.618, 2, 2.618];
// The most markets whose layouts one browser keeps (the oldest go first).
var EC_LAYOUT_MAX = 50;
var ecHas = Object.prototype.hasOwnProperty;

// A note's text as the reader typed it, made safe to keep and draw: control characters, line breaks and the marks that
// turn the direction of text are taken out, spaces run together, at most 140 characters. It is only ever drawn on the
// canvas as text, never put into the page as markup.
function ecDrawText(s) {
  if (s === null || s === undefined) return "";
  s = String(s).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]/g, " ").replace(/\s+/g, " ").replace(/^ | $/g, "");
  if (s.length > 140) {
    var c = s.charCodeAt(139);
    s = s.slice(0, c >= 0xd800 && c <= 0xdbff ? 139 : 140);
  }
  return s;
}
// Drawings as handed in or kept (on("drawings"), getDrawings(), a kept layout), checked: those that make sense, each
// { id (as given, or ""), type, points, color?, text? }, at most 500; the rest left out. A horizontal line needs its
// price (t may be missing), a vertical line its time, every other point both.
function ecDrawings(list) {
  var out = [];
  if (!list || typeof list !== "object" || typeof list.length !== "number") return out;
  for (var k = 0; k < list.length && out.length < 500; k++) {
    var a = list[k];
    if (!a || typeof a !== "object" || typeof a.type !== "string" || !ecHas.call(EC_DRAW, a.type) || !a.points || typeof a.points.length !== "number") continue;
    if (EC_DXP && EC_DXP.has(a.type)) { // DX
      var xd = EC_DXP.check(a);
      if (xd) { xd.id = a.id !== null && a.id !== undefined && a.id !== "" ? String(a.id).slice(0, 64) : ""; if (typeof a.color === "string" && a.color.length < 64) xd.color = a.color; EC_DXP.style(a, xd); out.push(xd); }
      continue;
    }
    var need = EC_DRAW[a.type], pts = [], ok = true;
    for (var j = 0; j < need; j++) {
      var q = a.points[j] && typeof a.points[j] === "object" ? a.points[j] : {}, price = ecNum(q.price), t = ecNum(q.t);
      if (a.type === "hline") { if (!ecOk(price)) { ok = false; break; } pts.push({ price: price, t: ecOk(t) ? t : NaN }); }
      else if (a.type === "vline") { if (!ecOk(t)) { ok = false; break; } pts.push({ t: t, price: ecOk(price) ? price : NaN }); }
      else { if (!ecOk(price) || !ecOk(t)) { ok = false; break; } pts.push({ t: t, price: price }); }
    }
    if (!ok) continue;
    var dr = { id: a.id !== null && a.id !== undefined && a.id !== "" ? String(a.id).slice(0, 64) : "", type: a.type, points: pts };
    if (typeof a.color === "string" && a.color.length < 64) dr.color = a.color;
    if (a.type === "text") { dr.text = ecDrawText(a.text); if (!dr.text) continue; }
    if (EC_DXP) EC_DXP.style(a, dr); // DX
    out.push(dr);
  }
  return out;
}
// Indicators as a kept layout holds them: { type, its settings, color? }, each checked (ecIndSpec), at most 40.
// R5-studies: one of each id (it was one of each set of settings, which is the same thing for a layout kept before ids
// were), with its id, source and look where it has them (ecIndEntry); 40 where it was 16, since there may be many of
// one indicator now.
function ecLayoutInd(list) {
  var out = [], seen = {};
  if (!list || typeof list !== "object" || typeof list.length !== "number") return out;
  for (var k = 0; k < list.length && out.length < 40; k++) {
    var it = list[k], ty = typeof it === "string" ? it : it && typeof it === "object" ? it.type : null;
    if (typeof ty !== "string" || !ecHas.call(EC_IND, ty)) continue;
    var s = ecIndSpec(it);
    if (s && s.type === "formula") { if (!seen[ecIndSeen(s)]) { seen[ecIndSeen(s)] = 1; var kf = ecFormulaKeep(s); if (s.hidden) kf.hidden = true; out.push(kf); } continue; } // r4-formula
    if (!s || seen[s.id]) continue;
    seen[s.id] = 1;
    out.push(ecIndEntry(s));
  }
  return out;
}
// A kept layout read back from its stored text: { type?, scale?, ind?, dr?, mag? } with only what checks out; null for
// nothing, text that is not JSON, or another version.
function ecLayoutParse(text) {
  if (typeof text !== "string" || !text || text.length > 2000000) return null;
  var x;
  try { x = JSON.parse(text); } catch (e) { return null; }
  if (!x || typeof x !== "object" || x.v !== 1) return null;
  var out = {}, any = false;
  if (typeof x.type === "string" && EC_TYPES.indexOf(x.type) >= 0) { out.type = x.type; any = true; }
  if (x.scale === "normal" || x.scale === "log" || x.scale === "percent") { out.scale = x.scale; any = true; }
  if (x.ind && typeof x.ind === "object" && typeof x.ind.length === "number") { out.ind = ecLayoutInd(x.ind); any = true; }
  if (x.dr && typeof x.dr === "object" && typeof x.dr.length === "number") { out.dr = ecDrawings(x.dr); any = true; }
  if (typeof x.mag === "boolean") { out.mag = x.mag; any = true; }
  if (x.ts && EC_TYP && EC_TYP.ts) { var ts = EC_TYP.ts(x.ts); if (ts) { out.ts = ts; any = true; } } // TY
  if (typeof x.iv === "string" && x.iv.length < 9 && eciRes(x.iv)) { out.iv = eciRes(x.iv).code; any = true; } // R5-data
  if (typeof x.sep === "boolean") { out.sep = x.sep; any = true; }
  if (typeof x.cd === "boolean") { out.cd = x.cd; any = true; }
  return any ? out : null;
}
// The text a layout is stored as (version 1).
function ecLayoutText(x) {
  var o = { v: 1 };
  if (x) for (var k in x) if (ecHas.call(x, k) && (k === "type" || k === "scale" || k === "ind" || k === "dr" || k === "mag" || k === "ts" || k === "iv" || k === "sep" || k === "cd")) o[k] = x[k]; // TY: ts; R5-data: iv, sep, cd
  return JSON.stringify(o);
}

// Charts side by side: zooming or scrolling one moves the others to the same span of time, and the crosshair over one
// shows the same day on the others (as a line through it, without the price row). charts: handles from ecCreate;
// opt.range false or opt.crosshair false leaves that part out. The others start from the first chart's span. Returns
// { destroy() }, which stops it.
function ecSync(charts, opt) {
  opt = opt || {};
  var list = [], offs = [], busy = false, k;
  for (k = 0; charts && k < charts.length; k++) if (charts[k] && charts[k].on && charts[k].setSpan && list.indexOf(charts[k]) < 0) list.push(charts[k]);
  function others(src, fn) {
    if (busy) return;
    busy = true;
    try { for (var j = 0; j < list.length; j++) if (list[j] !== src) fn(list[j]); } finally { busy = false; }
  }
  for (k = 0; k < list.length; k++) (function (c) {
    // A span set by the sync itself is reported with sync: true and goes no further.
    if (opt.range !== false) offs.push(c.on("range", function (r) {
      if (r && r.sync) return;
      var s = c.getSpan();
      // A chart on a fetched interval (o.fetched), a day or so in view, and one on daily bars go each their own way.
      if (s) others(c, function (x) { if (!x.getFetched || !x.getFetched() === !c.getFetched()) x.setSpan(s.from, s.to); });
    }));
    if (opt.crosshair !== false) offs.push(c.on("crosshair", function (i, v) {
      others(c, function (x) { x.setCrosshair(v ? v.t : null); });
    }));
  })(list[k]);
  if (opt.range !== false && list.length > 1) {
    var s0 = list[0].getSpan();
    if (s0) others(list[0], function (x) { x.setSpan(s0.from, s0.to); });
  }
  return { destroy: function () { for (var j = 0; j < offs.length; j++) offs[j](); offs = []; list = []; } };
}

export { ecAddon, ecBareFor, ecCreate, ecFromSeries, ecLabels, ecWords, ecBars, ecNiceStep, ecNiceTicks, ecLogTicks, ecPlaceLabels, ecSpread, ecTimeMarks, ecParts, ecZone, ecOffset, ecTimeOk, ecIndList, ecPriceDecimals, ecDecimalsOf, ecDataDecimals, ecFmtNum, ecFmtSigned, ecFmtPct, ecFmtCompact, ecFmtFar, ecFmtMoney, ecFmtDate, ecHeikin, ecBlocks, ecRangeMinMax, ecMergeColumns, ecClampView, ecScaleFns, ecScale, ecRangeFit, ecIndSpec, ecIndEntry, ecIndCompute, ecRgb, ecContrast, ecTextOn, ecFill, ecDrawText, ecDrawings, ecLayoutParse, ecLayoutText, ecLayoutInd, ecSync, ecTouchConf, ecGestureAxis, ecPinchView, ecIsDoubleTap, ecDrawPlugin, ecTypesPlugin, ecFastPlugin, ecVolTop };
