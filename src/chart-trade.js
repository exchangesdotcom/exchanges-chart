// Trading from the chart (round 5, Dec 2026): an add-on for src/chart-engine.js that lets a broker, an exchange or a
// fintech put its own customers' orders, positions and fills on the chart and take orders from it. There is no broker,
// no money and no account of ours in it: it draws what the business hands in and reports what its customer asks for;
// the business's own code decides and executes, and nothing leaves the page except through the functions it supplies.
//
//   var t = chart.trading({
//     broker: { placeOrder: fn(order), modifyOrder: fn(order, changes), cancelOrder: fn(order),
//               closePosition: fn(position, { quantity }), reversePosition?: fn(position),
//               modifyPosition?: fn(position, { takeProfit, stopLoss }) },      each returns a promise
//     account: { name, currency }, instrument: { symbol, tickSize, lotStep, minQuantity, maxQuantity, currency, multiplier }
//   });
//   t.setQuote({ bid, ask, last }); t.setOrders([...]); t.setPositions([...]); t.setExecutions([...]); t.setDepth({ bids, asks });
//
// Plain ES5 like the engine, and nothing here touches window or document when the file is loaded. scripts/build.mjs
// writes it as public/charttrade.js (window.EXCT, on top of window.EXCH) for the business page's demonstration and puts
// it into the developers' library (chart.trading()); the site's ordinary chart pages never load it. Its styles are
// public/charttrade.css. Every exported name starts ecr.
//
// How it is organised:
//   1  words                          5  one chart's trading: state, requests to the broker
//   2  numbers, instruments, money    6  the lines and their pills on the chart (drag, keyboard)
//   3  orders, positions, fills       7  placing: the bar, the menu at a price, the confirmation, the ticket
//   4  depth                          8  the price ladder     9  the account panel    10  the simulator
//
// Rules the code keeps (tested in test/chart-trade.mjs):
//   - Nothing is sent on a hover, and nothing on the release of a drag unless the business turned that confirmation off.
//     A price past the market, or a quote that is old, asks even then.
//   - One request at a time for each order or position, and one new order at a time; a second press does nothing. Every
//     new order carries clientId, a text of its own, so that a server can refuse a repeat.
//   - A listener of the page that throws changes nothing: the request goes to the broker and its answer is shown.
//   - What the broker says is what is shown: a refused change goes back to where it was, with the broker's reason.
//   - A target or a stop of a position is refused on the wrong side of the market, typed or dragged: one rule, ecrWrongSide().
//   - Profit is worked out at the price the position could be closed at: the bid for a long, the ask for a short.

import { ecDecimalsOf, ecFmtNum, ecFmtPct, ecSpread, ecFill, ecTextOn } from "./chart-engine.js";

// ======================================================================================================================
// 1. Words
// ======================================================================================================================
var ECR_WORDS = [
  ["tdBar", "Trading", "accessible name of the row of trading buttons above a price chart, and heading of the trading actions in the list of chart actions"],
  ["tdBuy", "Buy", "a button (verb) that buys at the market price"],
  ["tdSell", "Sell", "a button (verb) that sells at the market price"],
  ["tdSpreadTip", "Spread: the gap between the selling and the buying price", "tooltip of the figure between the Sell and Buy buttons"],
  ["tdQty", "Quantity", "label of a box: how many units, shares or coins an order is for"],
  ["tdLess", "Less", "name of the minus button beside a number box: make the number smaller"],
  ["tdMore", "More", "name of the plus button beside a number box: make the number larger"],
  ["tdTicket", "Order ticket", "button and title: the form in which a trader writes an order"],
  ["tdLadder", "Price ladder", "button and title: a column of prices with the amounts bid and offered at each, for placing orders (also called DOM)"],
  ["tdAccount", "Account", "button that shows or hides the panel of positions, orders and fills under the chart"],
  ["tdOn", "Connected", "state of the link to the broker"],
  ["tdOff", "Not connected", "state of the link to the broker"],
  ["tdOffSay", "Not connected to the broker: orders cannot be sent.", "message while the link to the broker is down"],
  ["tdOnSay", "Connected to the broker again.", "message when the link to the broker is back"],
  ["tdStale", "The last price is {n} seconds old. Check it before you trade.", "warning; {n}: a number of seconds"],
  ["tdNoQuote", "Waiting for a price", "shown on the Buy and Sell buttons until the first price arrives"],
  // order types, alone and with their side
  ["tdMarket", "Market", "order type: buy or sell at once at the best price there is"],
  ["tdLimit", "Limit", "order type: buy or sell at this price or a better one"],
  ["tdStop", "Stop", "order type: buy or sell at the market once this price is reached"],
  ["tdStopLimit", "Stop limit", "order type: once the stop price is reached, a limit order"],
  ["tdTrail", "Trailing stop", "order type: a stop that follows the price at a set distance"],
  ["tdBuyMarket", "Buy at market", "a kind of order, on the chart and in lists"],
  ["tdBuyLimit", "Buy limit", "a kind of order, on the chart and in lists; keep short"],
  ["tdBuyStop", "Buy stop", "a kind of order, on the chart and in lists; keep short"],
  ["tdBuyStopLimit", "Buy stop limit", "a kind of order, on the chart and in lists; keep short"],
  ["tdBuyTrail", "Buy trailing stop", "a kind of order, on the chart and in lists; keep short"],
  ["tdBuyNow", "Buy {quantity} at market", "a market order and its quantity, as 'Buy 0.5 BTC at market'"],
  ["tdSellNow", "Sell {quantity} at market", "a market order and its quantity, as 'Sell 0.5 BTC at market'"],
  ["tdSellMarket", "Sell at market", "a kind of order, on the chart and in lists"],
  ["tdSellLimit", "Sell limit", "a kind of order, on the chart and in lists; keep short"],
  ["tdSellStop", "Sell stop", "a kind of order, on the chart and in lists; keep short"],
  ["tdSellStopLimit", "Sell stop limit", "a kind of order, on the chart and in lists; keep short"],
  ["tdSellTrail", "Sell trailing stop", "a kind of order, on the chart and in lists; keep short"],
  ["tdLong", "Long", "a position that gains when the price rises"],
  ["tdShort", "Short", "a position that gains when the price falls"],
  ["tdTP", "Take profit", "the order that closes a position at a profit"],
  ["tdSL", "Stop loss", "the order that closes a position to limit a loss"],
  ["tdTPs", "TP", "very short form of Take profit, on the chart"],
  ["tdSLs", "SL", "very short form of Stop loss, on the chart"],
  ["tdLeg", "Limit part", "on the chart: the limit price of a stop limit order, which has two prices"],
  ["tdOco", "One cancels the other", "tooltip of an order linked to another: when one fills, the other is cancelled"],
  ["tdOcoS", "OCO", "short form of 'one cancels the other', a known trading term"],
  // states
  ["tdWorking", "Working", "state of an order the broker holds, waiting for its price"],
  ["tdPending", "Sending…", "state of an order or change that waits for the broker's answer"],
  ["tdRejected", "Rejected", "state of an order the broker refused"],
  ["tdFilledOf", "{filled} of {quantity} filled", "how much of an order has been bought or sold; both are numbers"],
  // what can be done
  ["tdAt", "{order} at {price}", "an order and its price, as 'Buy limit at 64,000.00'"],
  ["tdWith", "{order} {quantity} at {price}", "an order, its quantity and its price, as 'Buy limit 0.5 BTC at 64,000.00'"],
  ["tdHere", "Order ticket at this price", "menu item: open the order form with the price under the pointer"],
  ["tdPlus", "Trade at {price}", "accessible name of the plus button beside the price axis; {price}: the price under the pointer"],
  ["tdCancelOrder", "Cancel order", "button: take back an order"],
  ["tdCloseIt", "Close position", "button: sell what was bought, or buy back what was sold"],
  ["tdReverse", "Reverse position", "button: close the position and open the same size the other way"],
  ["tdDropTP", "Remove take profit", "button"],
  ["tdDropSL", "Remove stop loss", "button"],
  ["tdAddTP", "Add take profit", "button"],
  ["tdAddSL", "Add stop loss", "button"],
  ["tdEditOrder", "Change order", "button and title: change the price, quantity or stops of an order"],
  ["tdEditPos", "Change position", "button and title: set a take profit or a stop loss, or close a part"],
  ["tdDismiss", "Dismiss", "button that takes away a message or a rejected order"],
  ["tdConfirm", "Confirm", "button that sends what was just set up"],
  ["tdRevert", "Put back", "button that undoes a move that was not sent yet"],
  ["tdBack", "Go back", "button in a confirmation: do not send"],
  ["tdMoveAsk", "Move {order} from {from} to {to}?", "question before a change is sent; {order}: as 'Buy limit'; {from}, {to}: prices"],
  ["tdSetAsk", "Set {order} at {price}?", "question before a take profit or stop loss is sent; {order}: one of those two"],
  ["tdCancelAsk", "Cancel {order}?", "question before an order is cancelled"],
  ["tdDropAsk", "Remove the stop loss? The position will have no limit to its loss.", "question before a stop loss is removed"],
  ["tdCloseAsk", "Close {position}?", "question before a position is closed; {position}: as 'Long 0.5 BTC'"],
  ["tdRevAsk", "Reverse {position}?", "question before a position is reversed; {position}: as 'Long 0.5 BTC'"],
  ["tdMarketNote", "A market order fills at the best price when it arrives, which can differ from this one.", "note in the confirmation of a market order"],
  // on the chart
  ["tdList", "Orders and positions on the chart", "accessible name of the group of order and position labels"],
  ["tdGripHelp", "Up and down arrow keys move the price by one tick, with Shift by ten. Enter confirms or opens the order, Escape puts it back, Delete cancels it. Left and right arrow keys go to the next label.", "help for screen readers on an order's label on the chart"],
  ["tdPosHelp", "Enter opens the position's details. Up and down arrow keys start a take profit or a stop loss. Left and right arrow keys go to the next label.", "help for screen readers on a position's label on the chart"],
  ["tdDist", "{pct} from the market", "how far an order is from the market price; {pct}: a percentage with its sign"],
  ["tdRR", "Risk to reward 1:{n}", "the possible profit divided by the possible loss; {n}: a number"],
  ["tdSayPrice", "{price}. {note}", "read aloud while an order is moved; {note}: how far from the market it is"],
  ["tdSayBack", "Put back to {price}.", "read aloud after a move is undone"],
  ["tdOffN", "{count} more", "a small label at the edge of the chart: more orders outside the prices shown"],
  ["tdReveal", "Show {order} on the chart", "tooltip of a small label at the chart's edge: brings an order outside the prices shown into view"],
  // answers
  ["tdSent", "Sent: {order}", "message when the broker took an order"],
  ["tdMoved", "{order} moved to {price}.", "message when the broker took a change of price"],
  ["tdChanged", "{order} changed.", "message when the broker took a change"],
  ["tdGone", "{order} cancelled.", "message when the broker cancelled an order"],
  ["tdFillSay", "{side} {quantity} at {price}.", "message when an order fills; {side}: Bought or Sold"],
  ["tdBought", "Bought", "a fill: this much was bought"],
  ["tdSold", "Sold", "a fill: this much was sold"],
  ["tdRefused", "The broker refused: {reason}", "message; {reason}: the broker's own words"],
  ["tdRefusedNo", "The broker refused the request and gave no reason.", "message"],
  ["tdSlow", "No answer from the broker yet. Check your orders before you try again.", "message when a request takes very long"],
  ["tdLost", "This order is no longer working, so nothing was changed.", "message when an order filled or was cancelled while the trader was moving it"],
  // the ticket
  ["tdType", "Order type", "label of a list: market, limit, stop"],
  ["tdLimitPrice", "Limit price", "label of a price box"],
  ["tdStopPrice", "Stop price", "label of a price box"],
  ["tdTrailBy", "Trail by", "label of a box: the distance at which a trailing stop follows the price"],
  ["tdPrice", "Price", "a choice of unit and a table heading: a price"],
  ["tdTicks", "Ticks", "a choice of unit: the smallest steps a price moves by"],
  ["tdPercent", "Percent", "a choice of unit"],
  ["tdSetBy", "Stops set by", "label of a list: whether the take profit and stop loss are written as a price, in ticks, in percent or as money"],
  ["tdSize", "Size from risk", "a check box: work out the quantity from the money the trader is ready to lose"],
  ["tdRiskAmt", "Most to lose", "label of a box: the money the trader is ready to lose on this order"],
  ["tdOfBal", "% of balance", "a choice of unit: percent of the money in the account"],
  ["tdTif", "Time in force", "label of a list: how long an order stays (a day, until cancelled)"],
  ["tdValue", "Estimated value", "the quantity times the price"],
  ["tdEst", "Estimated price", "the price a market order is likely to fill at"],
  ["tdRisk", "Risk", "the loss if the stop loss is reached, in money"],
  ["tdRiskOf", "{pct} of the balance", "after the word Risk: the possible loss as a part of the money in the account; {pct}: a percentage"],
  ["tdReward", "Reward", "the profit if the take profit is reached, in money"],
  ["tdSave", "Save changes", "button in the form for changing an order"],
  ["tdCloseQty", "Quantity to close", "label of a box: how much of a position to close"],
  ["tdDo", "{order} {quantity}", "text of the button that places an order, as 'Buy 0.5 BTC'"],
  // what is wrong with an order
  ["teQty", "Enter a quantity.", "message under a box in the order form"],
  ["teMin", "The smallest quantity is {n}.", "message under a box in the order form; {n}: a number"],
  ["teMax", "The largest quantity is {n}.", "message under a box in the order form; {n}: a number"],
  ["teLot", "The quantity goes in steps of {n}.", "message under a box in the order form; {n}: a number"],
  ["tePrice", "Enter a price.", "message under a box in the order form"],
  ["teTick", "The price goes in steps of {n}.", "message under a box in the order form; {n}: a number"],
  ["teAbove", "{what} must be above {price}.", "message in the order form; {what}: Buy stop, Take profit or Stop loss"],
  ["teBelow", "{what} must be below {price}.", "message in the order form; {what}: Sell stop, Take profit or Stop loss"],
  ["teTrail", "Enter the distance to trail by.", "message under a box in the order form"],
  ["teRisk", "Enter the most you are ready to lose.", "message under a box in the order form"],
  ["teRiskStop", "Add a stop loss: the size is worked out from it.", "message in the order form"],
  ["teSmall", "That is too little for the smallest quantity, {n}.", "message in the order form when the money to risk is too small; {n}: a number"],
  ["teNoPrice", "There is no market price yet.", "message in the order form"],
  ["twCross", "This limit is at or past the market price, so it may fill at once.", "warning before an order is sent"],
  // the ladder
  ["tdBids", "Bids", "heading of a column: the amounts buyers want at each price"],
  ["tdAsks", "Asks", "heading of a column: the amounts sellers offer at each price"],
  ["tdOwn", "Yours", "heading of a narrow column: the trader's own orders at each price; very short"],
  ["tdCentre", "Centre on the market", "button: scroll the ladder to the market price"],
  ["tdStep", "Price per row", "label of a list: how much of the price each row of the price ladder covers, as 25.00"],
  ["tdLadHelp", "Click a bid to buy at that price, or an ask to sell. With the keyboard: arrow keys choose a price and a side, Enter places an order.", "help under the ladder"],
  ["tdLadRow", "{price}: bids {bid}, asks {ask}. {order}", "read aloud for a row of the ladder; {bid}, {ask}: amounts; {order}: the order Enter would place"],
  // the account panel
  ["tdPositions", "Positions", "tab: what the trader holds"],
  ["tdOrders", "Orders", "tab: orders waiting to fill"],
  ["tdFills", "Fills", "tab: what was bought and sold"],
  ["tdSymbol", "Symbol", "table heading: the market's short code"],
  ["tdSide", "Side", "table heading: buy or sell, long or short"],
  ["tdAvg", "Average price", "table heading: the average price paid"],
  ["tdNow", "Market price", "table heading: the price now"],
  ["tdProfit", "Profit", "table heading: profit or loss in money"],
  ["tdKind", "Order", "table heading: the kind of order, as 'Buy limit'"],
  ["tdStatus", "Status", "table heading: the state of an order"],
  ["tdTime", "Time", "table heading: when it was bought or sold"],
  ["tdActions", "Actions", "table heading, read by screen readers: the buttons of the row"],
  ["tdNoPos", "No open positions.", "shown in an empty table"],
  ["tdNoOrd", "No working orders.", "shown in an empty table"],
  ["tdNoFill", "No fills yet.", "shown in an empty table"],
  ["tdBal", "Balance", "the money in the account"],
  ["tdEquity", "Equity", "the balance with the open profit or loss added"],
  ["tdOpen", "Open profit", "profit or loss of the positions still open"],
  ["tdAvail", "Available", "money free for new orders"],
  ["tdSort", "Sort by", "label of a list, on a phone"],
  ["tdCancelAll", "Cancel all orders", "button"],
  ["tdCancelAllAsk", "Cancel all {count} working orders?", "question; {count}: a number, 2 or more"],
  ["tdOldFills", "Show older fills", "button under a table"],
  ["tdShow", "Show on the chart", "button in a row of the table of fills"]
];

// ======================================================================================================================
// 2. Numbers, instruments, money
// ======================================================================================================================

function ecrOk(x) { return typeof x === "number" && isFinite(x); }
function ecrNum(x) { if (x === null || x === undefined || x === "" || typeof x === "boolean") return NaN; x = +x; return isFinite(x) ? x : NaN; }
function ecrClamp(x, a, b) { return x < a ? a : x > b ? b : x; }
function ecrMinus(s) { return String(s).replace(/-/g, "\u2212"); }
// The last of n ascending times that is at or before x (-1 when none).
function ecrBarAt(t, n, x) { var lo = 0, hi = n; while (lo < hi) { var m = (lo + hi) >> 1; if (t[m] <= x) lo = m + 1; else hi = m; } return lo - 1; }
function ecrPick(x, d) { return ecrOk(x) ? x : d; }
function ecrCopy(a, b) { if (b) for (var k in b) if (Object.prototype.hasOwnProperty.call(b, k)) a[k] = b[k]; return a; }
function ecrIsList(x) { return Object.prototype.toString.call(x) === "[object Array]"; }

// The rules of what is traded, checked and filled in. tickSize: the smallest step of a price; lotStep: of a quantity;
// multiplier: money per whole point of price for one unit (a futures contract's 50, 1 for a share or a coin);
// currency: of the profit; unit: written after quantities ("BTC"); priceFormat, quantityFormat: a function, or a number
// of decimals (else the tick's and the lot's own).
function ecrInstrument(x) {
  x = x || {};
  var tick = ecrNum(x.tickSize), lot = ecrNum(x.lotStep), out = {
    symbol: x.symbol == null ? "" : String(x.symbol), tick: tick > 0 ? tick : 0.01, lot: lot > 0 ? lot : 1,
    min: ecrNum(x.minQuantity), max: ecrNum(x.maxQuantity), mult: ecrNum(x.multiplier) > 0 ? +x.multiplier : 1,
    currency: x.currency == null ? "" : String(x.currency), unit: x.unit == null ? "" : String(x.unit), negative: x.negativePrices === true,
    pf: typeof x.priceFormat === "function" ? x.priceFormat : null, qf: typeof x.quantityFormat === "function" ? x.quantityFormat : null
  };
  if (!(out.min > 0)) out.min = out.lot;
  if (!(out.max > 0)) out.max = Infinity;
  out.pdp = ecDecimalsOf(out.tick); out.qdp = ecDecimalsOf(out.lot);
  out.pshow = ecrOk(x.priceFormat) ? Math.max(0, x.priceFormat | 0) : out.pdp;
  out.qshow = ecrOk(x.quantityFormat) ? Math.max(0, x.quantityFormat | 0) : out.qdp;
  return out;
}
// x to the nearest multiple of step (how: -1 down, 1 up, else nearest), written with the step's decimals so that no
// 0.30000000000000004 reaches a broker. A value within a millionth of a step of a multiple counts as that multiple.
function ecrStep(x, step, dp, how) {
  if (!ecrOk(x)) return NaN;
  var q = x / step, r = Math.round(q);
  if (Math.abs(q - r) > 1e-6) r = how < 0 ? Math.floor(q) : how > 0 ? Math.ceil(q) : r;
  return Number((r * step).toFixed(dp));
}
function ecrOnStep(x, step) { var q = x / step; return Math.abs(q - Math.round(q)) <= 1e-6 * Math.max(1, Math.abs(q) * 1e-6); }
function ecrTick(x, I, how) { return ecrStep(x, I.tick, I.pdp, how); }
function ecrLot(x, I, how) { return ecrStep(x, I.lot, I.qdp, how); }

// The marks a locale writes numbers with, found once: { dec, zero } (the decimal mark; the code of its digit 0).
var ecrMarks = {};
function ecrMarksOf(locale) {
  var m = ecrMarks[locale];
  if (m) return m;
  var s = ecFmtNum(1.5, 1, locale), z = ecFmtNum(0, 0, locale);
  m = { dec: s.replace(/[^.,\u066b]/g, "").charAt(0) || ".", zero: z.length === 1 ? z.charCodeAt(0) : 48 };
  if (m.zero !== 48 && !(m.zero > 0x600)) m.zero = 48;
  return (ecrMarks[locale] = m);
}
// A number as a person types it in the locale: its own digits and decimal mark, grouping marks and spaces left out. A
// lone dot or comma that is not the locale's grouping of thousands is read as the decimal mark. NaN when unreadable.
function ecrParse(s, locale) {
  if (typeof s === "number") return ecrOk(s) ? s : NaN;
  var m = ecrMarksOf(locale), t = "", i, c, other = m.dec === "." ? "," : ".";
  s = String(s == null ? "" : s).replace(/[\s\u00a0\u202f'\u2019\u066c]/g, "").replace(/\u2212/g, "-").replace(/\u066b/g, m.dec);
  for (i = 0; i < s.length; i++) { c = s.charCodeAt(i); t += m.zero !== 48 && c >= m.zero && c <= m.zero + 9 ? String(c - m.zero) : s.charAt(i); }
  var parts = t.split(other);
  // "0,5" typed where the comma groups thousands: one mark not followed by exactly three digits is a decimal mark.
  if (t.indexOf(m.dec) < 0 && parts.length === 2 && (parts[1].length !== 3 || !/^-?[1-9]\d{0,2}$/.test(parts[0]))) t = parts[0] + "." + parts[1];
  // "1.234,56" on an English page, "1,234.56" on a German one: of the two marks the one written last is the decimal mark.
  else if (parts.length === 2 && t.lastIndexOf(m.dec) >= 0 && t.lastIndexOf(m.dec) < t.indexOf(other)) t = t.split(m.dec).join("").replace(other, ".");
  else t = parts.join("").replace(m.dec, ".");
  return /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? parseFloat(t) : NaN;
}
// A number for a box to type in: no grouping, the locale's decimal mark, at most dp decimals and no trailing zeros past
// keep of them.
function ecrType(v, dp, locale) {
  if (!ecrOk(v)) return "";
  return Number(v.toFixed(Math.min(12, dp))).toFixed(dp).replace(".", ecrMarksOf(locale).dec);
}

// Money. In a state's currency: the locale's own way, with that currency's decimals (JPY none, KWD three). In anything
// else (BTC, USDT, gold): the number and the code, with six significant digits, at least two decimals and at most ten, so
// that a small amount never reads as nought: 0.00042 BTC, 1,234.50 USDT, 0.000000004 BTC. What is under half of the last
// decimal is dust of the arithmetic, and nought without a sign. Without a code: two decimals.
var ecrMoneyF = {};
// Whether a code is a state's currency: Intl has a name for it, where it repeats a code it does not know. Metals have one
// too, but are weighed and not minted.
function ecrStateMoney(cur) {
  if (!/^[A-Z]{3}$/.test(cur) || /^X(A[GU]|P[DT])$/.test(cur)) return false;
  try { return new Intl.NumberFormat("en", { style: "currency", currency: cur, currencyDisplay: "name" }).format(1).indexOf(cur) < 0; } catch (e) { return false; }
}
function ecrCoinDp(v) {
  v = Math.abs(v);
  var d = v > 0 ? ecrClamp(5 - Math.floor(Math.log(v) / Math.LN10), 2, 10) : 2, s = v.toFixed(d);
  while (d > 2 && s.charAt(s.length - 1) === "0") { s = s.slice(0, -1); d--; }
  return d;
}
function ecrMoney(v, cur, locale, signed) {
  if (!ecrOk(v)) return "\u2013";
  var k = locale + "|" + cur + "|" + (signed ? 1 : 0), F = ecrMoneyF[k];
  if (!F) {
    F = ecrMoneyF[k] = { f: null, dp: cur ? 10 : 2 };
    // The short sign ($, not US$) where the browser knows it: the account's currency is no secret to its owner.
    if (ecrStateMoney(cur)) for (var j = 0; j < 2 && !F.f; j++) try { F.f = new Intl.NumberFormat(locale, ecrCopy(ecrCopy({ style: "currency", currency: cur }, signed ? { signDisplay: "exceptZero" } : null), j ? null : { currencyDisplay: "narrowSymbol" })); F.dp = F.f.resolvedOptions().maximumFractionDigits; } catch (e) { F.f = null; }
  }
  if (Math.abs(v) < 0.5 * Math.pow(10, -F.dp)) v = 0;
  return ecrMinus(F.f ? F.f.format(v) : (signed && v > 0 ? "+" : "") + ecFmtNum(v, cur ? ecrCoinDp(v) : 2, locale) + (cur ? "\u00a0" + cur : ""));
}

// ======================================================================================================================
// 3. Orders, positions, fills
// ======================================================================================================================

var ECR_TYPES = ["market", "limit", "stop", "stopLimit", "trailingStop"];
var ECR_STATES = { working: "working", open: "working", "new": "working", accepted: "working", pending: "pending", partlyfilled: "partlyFilled",
  partiallyfilled: "partlyFilled", partial: "partlyFilled", filled: "filled", cancelled: "cancelled", canceled: "cancelled", expired: "cancelled", rejected: "rejected" };
// 1 for "buy" or "long", -1 for "sell" or "short" (or those two numbers), whatever the capitals; 0 for anything else, which is
// nobody's to guess: "S" read as a buy would draw a sale as a purchase.
function ecrSide(x) { x = String(x == null ? "" : x).toLowerCase(); return x === "sell" || x === "short" || x === "-1" ? -1 : x === "buy" || x === "long" || x === "1" ? 1 : 0; }
// One of ECR_TYPES, however it is written (stop_limit, STOP LIMIT); "" for a type that the chart does not know.
function ecrKind(x) {
  var s = String(x == null ? "" : x).toLowerCase().replace(/[^a-z]/g, "");
  return s === "limit" ? "limit" : s === "stop" || s === "stopmarket" ? "stop" : s === "stoplimit" ? "stopLimit" : s === "trailingstop" || s === "trailing" ? "trailingStop" : s === "market" ? "market" : "";
}
function ecrState(x) { return ECR_STATES[String(x == null ? "working" : x).toLowerCase().replace(/[^a-z]/g, "")] || "working"; }

// An order as a business hands it in, checked: null without an id, and without a side and a type that the chart knows. dir is 1 for buy and -1 for sell. price is the limit
// price, stopPrice the price that sets a stop off (for a trailing stop: where it stands now); takeProfit and stopLoss
// are prices that travel with the order; role "takeProfit" or "stopLoss" marks an order that closes a position
// (positionId) or waits for another (parentId); two orders with one ocoId cancel each other. symbol: left out, it is the
// chart's own market.
function ecrOrder(x) {
  if (!x || typeof x !== "object" || x.id === null || x.id === undefined || x.id === "" || !ecrSide(x.side) || !ecrKind(x.type)) return null;
  var q = ecrNum(x.quantity), f = ecrNum(x.filled), st = ecrState(x.status);
  var o = { id: String(x.id), symbol: x.symbol == null ? "" : String(x.symbol), dir: ecrSide(x.side), type: ecrKind(x.type), quantity: ecrPick(Math.abs(q), 0), filled: ecrPick(f, 0),
    price: ecrNum(x.price), stopPrice: ecrNum(x.stopPrice), trail: ecrNum(x.trail), trailUnit: x.trailUnit === "percent" ? "percent" : "price",
    takeProfit: ecrNum(x.takeProfit), stopLoss: ecrNum(x.stopLoss), status: st, reason: x.reason == null ? "" : String(x.reason),
    role: x.role === "takeProfit" || x.role === "stopLoss" ? x.role : "", parentId: x.parentId == null ? "" : String(x.parentId),
    positionId: x.positionId == null ? "" : String(x.positionId), ocoId: x.ocoId == null ? "" : String(x.ocoId), raw: x };
  if (st === "working" && o.filled > 0 && o.filled < o.quantity) o.status = "partlyFilled";
  return o;
}
function ecrPosition(x) {
  if (!x || typeof x !== "object") return null;
  var q = ecrNum(x.quantity);
  if (!ecrOk(q) || q === 0 || !ecrOk(ecrNum(x.avgPrice))) return null;
  var side = x.side == null || x.side === "" ? (q < 0 ? -1 : 1) : ecrSide(x.side);
  if (!side) return null;
  return { id: x.id == null ? "position" : String(x.id), symbol: x.symbol == null ? "" : String(x.symbol), dir: side, quantity: Math.abs(q), avgPrice: +x.avgPrice,
    takeProfit: ecrNum(x.takeProfit), stopLoss: ecrNum(x.stopLoss), profit: ecrNum(x.profit), raw: x };
}
function ecrTimeOf(x) {
  if (typeof x === "number") return Math.abs(x) < 1e11 ? x * 1000 : x;
  if (x && typeof x.getTime === "function") return x.getTime();
  return x == null ? NaN : Date.parse(x);
}
function ecrExec(x, time) {
  if (!x || typeof x !== "object") return null;
  var t = time(x.time), p = ecrNum(x.price), q = ecrNum(x.quantity);
  if (!ecrOk(t) || !ecrOk(p) || !(Math.abs(q) > 0) || !ecrSide(x.side)) return null;
  return { id: x.id == null ? "" : String(x.id), symbol: x.symbol == null ? "" : String(x.symbol), dir: ecrSide(x.side), quantity: Math.abs(q), price: p, t: t, profit: ecrNum(x.profit), fee: ecrNum(x.fee), raw: x };
}
// The order as the broker's functions get it: a plain object with only what is set, sides as words.
function ecrPlain(o) {
  var out = ecrCopy({}, o.raw), k, keys = ["price", "stopPrice", "takeProfit", "stopLoss"];
  out.id = o.id; out.side = o.dir > 0 ? "buy" : "sell"; out.type = o.type; out.quantity = o.quantity; out.filled = o.filled; out.status = o.status;
  for (k = 0; k < keys.length; k++) if (ecrOk(o[keys[k]])) out[keys[k]] = o[keys[k]]; else delete out[keys[k]];
  return out;
}
function ecrPlainPos(p) {
  var out = ecrCopy({}, p.raw);
  out.id = p.id; out.side = p.dir > 0 ? "long" : "short"; out.quantity = p.quantity; out.avgPrice = p.avgPrice;
  if (ecrOk(p.takeProfit)) out.takeProfit = p.takeProfit; else delete out.takeProfit;
  if (ecrOk(p.stopLoss)) out.stopLoss = p.stopLoss; else delete out.stopLoss;
  return out;
}

// A position's profit at a price: { money, pct }. money = (price - average) * quantity * multiplier for a long, the
// negative for a short; pct = the same move as a percentage of the average price.
function ecrProfit(p, price, mult) {
  if (!ecrOk(price)) return { money: NaN, pct: NaN };
  var d = (price - p.avgPrice) * p.dir;
  return { money: d * p.quantity * mult, pct: p.avgPrice ? d / Math.abs(p.avgPrice) * 100 : NaN };
}
// The kind of order that waits at a price, by its side of the market: a buy at or under the ask is a limit and above it a
// stop; a sell at or over the bid is a limit and under it a stop.
function ecrTypeAt(dir, price, q) {
  if (dir > 0) return !ecrOk(q.ask) || price <= q.ask ? "limit" : "stop";
  return !ecrOk(q.bid) || price >= q.bid ? "limit" : "stop";
}
// The price an order's profit and risk are counted from: its limit, its stop, or the price a market order would get now.
function ecrEntry(o, q) {
  if (o.type === "limit" || o.type === "stopLimit") return o.price;
  if (o.type === "stop") return o.stopPrice;
  if (o.type === "trailingStop" && ecrOk(o.stopPrice)) return o.stopPrice;
  return o.dir > 0 ? q.ask : q.bid;
}
// Whether a target (kind "tp") or a stop loss ("sl") at v is on the wrong side of ref, for a position or an order of side
// dir: null when it is not, or when ref is unknown; else { k, v } for errText(). At ref itself it is wrong: it would go
// off at once. The one place of this rule: the ticket, a drag and ecrCheck() all ask here.
function ecrWrongSide(kind, v, dir, ref) {
  var over = (kind === "tp") === (dir > 0);
  if (!ecrOk(ref) || (over ? v > ref : v < ref)) return null;
  return { k: over ? "teAbove" : "teBelow", v: { what: kind, price: ref } };
}
// What is wrong with an order, against the instrument's rules and the market: [{ f: the field, k: the word's key, v }],
// warnings with warn: true. o: { dir, type, quantity, price, stopPrice, trail, takeProfit, stopLoss }, NaN or missing
// where not set; q: { bid, ask } (NaN where unknown).
function ecrCheck(o, I, q) {
  var out = [], e;
  function bad(f, k, v) { out.push({ f: f, k: k, v: v || {} }); }
  function price(f) {
    var p = o[f];
    if (!ecrOk(p) || (!I.negative && p <= 0)) { bad(f, "tePrice"); return false; }
    if (!ecrOnStep(p, I.tick)) { bad(f, "teTick", { n: "tick" }); return false; }
    return true;
  }
  if (!(o.quantity > 0)) bad("quantity", "teQty");
  else if (o.quantity < I.min - 1e-12) bad("quantity", "teMin", { n: "min" });
  else if (o.quantity > I.max + 1e-12) bad("quantity", "teMax", { n: "max" });
  else if (!ecrOnStep(o.quantity, I.lot)) bad("quantity", "teLot", { n: "lot" });
  if (o.type === "limit" || o.type === "stopLimit") {
    if (price("price") && o.type === "limit" && (o.dir > 0 ? o.price >= q.ask : o.price <= q.bid)) out.push({ f: "price", k: "twCross", v: {}, warn: true });
  }
  if ((o.type === "stop" || o.type === "stopLimit") && price("stopPrice")) {
    if (o.dir > 0 && o.stopPrice <= q.ask) bad("stopPrice", "teAbove", { what: "stop", price: q.ask });
    if (o.dir < 0 && o.stopPrice >= q.bid) bad("stopPrice", "teBelow", { what: "stop", price: q.bid });
  }
  if (o.type === "trailingStop" && !(o.trail > 0)) bad("trail", "teTrail");
  if (o.type === "market" && !ecrOk(ecrEntry(o, q))) bad("market", "teNoPrice");
  e = ecrEntry(o, q);
  function bracket(f, kind) {
    if (o[f] === undefined || o[f] === null || o[f] !== o[f]) return;
    var w = price(f) ? ecrWrongSide(kind, o[f], o.dir, e) : null;
    if (w) bad(f, w.k, w.v);
  }
  bracket("takeProfit", "tp"); bracket("stopLoss", "sl");
  return out;
}
// A take profit (kind "tp") or stop loss ("sl") written in a unit, as a price on the tick: v ticks, percent of the entry
// or money away from it. A stop loss given in money is rounded towards the entry, so that it never risks more.
function ecrBracket(kind, v, unit, entry, dir, qty, I) {
  if (!ecrOk(v)) return NaN;
  if (unit === "price") return v;
  if (!ecrOk(entry)) return NaN;
  var d = unit === "ticks" ? v * I.tick : unit === "percent" ? Math.abs(entry) * v / 100 : qty > 0 ? v / (qty * I.mult) : NaN, s = dir * (kind === "tp" ? 1 : -1);
  if (!ecrOk(d)) return NaN;
  return ecrTick(entry + s * d, I, kind === "sl" ? -s : 0);
}
// The other way: a price as the figure of a unit.
function ecrBracketOf(kind, price, unit, entry, dir, qty, I) {
  if (unit === "price" || !ecrOk(price)) return price;
  var d = (price - entry) * dir * (kind === "tp" ? 1 : -1);
  return unit === "ticks" ? Math.round(d / I.tick) : unit === "percent" ? d / Math.abs(entry) * 100 : d * qty * I.mult;
}
// The largest quantity, on the lot step and within the instrument's limits, whose loss from entry to stop is not above
// risk; 0 when even the smallest would lose more.
function ecrSize(risk, entry, stop, I) {
  var d = Math.abs(entry - stop) * I.mult;
  if (!(risk > 0) || !(d > 0)) return NaN;
  var q = ecrLot(Math.min(risk / d, I.max), I, -1);
  return q >= I.min - 1e-12 ? q : 0;
}
// An order's figures: { entry, value, risk, reward, rr } (NaN where it has no stop or target).
function ecrFigures(o, I, q) {
  var e = ecrEntry(o, q), u = o.quantity * I.mult, r = { entry: e, value: Math.abs(e) * u, risk: NaN, reward: NaN, rr: NaN };
  if (ecrOk(ecrNum(o.stopLoss))) r.risk = (e - o.stopLoss) * o.dir * u;
  if (ecrOk(ecrNum(o.takeProfit))) r.reward = (o.takeProfit - e) * o.dir * u;
  if (r.risk > 0 && r.reward > 0) r.rr = r.reward / r.risk;
  return r;
}
// Fills joined into trades, first in first out: each fill against the open side closes the oldest open quantity.
// execs sorted by time; returns [{ a, b, quantity, profit }] (a the entry fill, b the exit fill; profit in money, fees
// left out).
function ecrPairs(execs, mult) {
  // What is left of a fill counts as nothing up to dust: 1e-14 of the largest quantity it was taken from, and a rounding more
  // for each time. 1000000.1 less 1000000 less 0.1 leaves 2.3e-11, which would pair with the next fill.
  var open = [], out = [], i;
  for (i = 0; i < execs.length; i++) {
    var e = execs[i], left = e.quantity, dust = left * 1e-14;
    while (left > dust && open.length && open[0].e.dir !== e.dir) {
      var a = open[0], q = Math.min(a.left, left);
      out.push({ a: a.e, b: e, quantity: q, profit: (e.price - a.e.price) * a.e.dir * q * mult });
      dust = a.dust = Math.max(dust, a.dust) + 2.3e-16 * Math.max(e.quantity, a.e.quantity);
      a.left -= q; left -= q;
      if (a.left <= dust) open.shift();
    }
    if (left > dust) open.push({ e: e, left: left, dust: dust });
  }
  return out;
}

// ======================================================================================================================
// 4. Depth
// ======================================================================================================================
// The resting orders of the market: { bids, asks } as [price, size] pairs or { price, size }, in any order; returned as
// [[price, size], ...] with bids from the highest price down and asks from the lowest up, empty levels left out.
function ecrDepth(x) {
  function side(list, s) {
    var out = [];
    for (var i = 0; list && i < list.length; i++) {
      var l = list[i], p = l ? ecrNum(ecrIsList(l) ? l[0] : l.price) : NaN, z = l ? ecrNum(ecrIsList(l) ? l[1] : l.size) : NaN;
      if (ecrOk(p) && z > 0) out.push([p, z]);
    }
    return out.sort(function (a, b) { return s * (a[0] - b[0]); });
  }
  return { bids: side(x && x.bids, -1), asks: side(x && x.asks, 1) };
}
// Depth gathered into rows of step ticks: { bid: { row: size }, ask: { row: size }, max }. A row is a whole number; its
// price is row * step * tick. Bids go down to the row at or under them and asks up, so a row never shows a better price
// than the market gives.
function ecrRows(depth, I, step) {
  var u = I.tick * step, R = { bid: {}, ask: {}, max: 0 };
  function add(list, into, up) {
    for (var i = 0; i < list.length; i++) {
      var q = list[i][0] / u, r = Math.round(q);
      if (Math.abs(q - r) > 1e-6) r = up ? Math.ceil(q) : Math.floor(q);
      into[r] = (into[r] || 0) + list[i][1];
      if (into[r] > R.max) R.max = into[r];
    }
  }
  add(depth.bids, R.bid, false); add(depth.asks, R.ask, true);
  return R;
}

// ======================================================================================================================
// 5. One chart's trading: state, requests to the broker
// ======================================================================================================================
var ecrH = null, ecrSeq = 0;
// What needs drawing again: the lines and their pills, profit figures, the bar, the side panel, the account panel.
var ECR_F = { lines: 1, pl: 2, bar: 4, side: 8, acc: 16, all: 31 };
// How far apart two pills are kept, and their height, with a mouse and with a finger (CSS px).
var ECR_PILL = { fine: 22, coarse: 32, gutter: 34 };

// ctx: the engine's parts (axCtx); chart: its handle. Returns { api, hooks }: the handle chart.trading() gives, and what
// the add-on passes the engine's calls on to.
function ecrTrading(ctx, chart, first) {
  var doc = ctx.doc, win = ctx.win, mk = ctx.mk, attr = ctx.attr, on = ctx.on, root = ctx.root, stage = ctx.stage, dead = false;
  var opt = {}, I = ecrInstrument(null), broker = {}, conf = {}, time = ecrTimeOf, uid = ctx.uid + "-tr", ids = 0;
  var orders = {}, positions = {}, execs = [], execV = 0, pairs = [], depth = ecrDepth(null), bal = null, quote = { bid: NaN, ask: NaN, last: NaN, at: 0 }, conn = true, stale = 0;
  var ops = {}, vers = {}, pend = {}, ghost = null, placedAt = -1e9, staleT = 0, ev = {}, dirty = 0, raf = 0;
  var replays = false, qtyText = "", lines = [], byKey = {}, linesV = 0, pills = {}, E = null, hot = "", rov = "", geo = "", hotX = null, boxes = [];

  // Listeners on what outlives this trading, the stage and the page: destroy() takes them away. Not ctx.on(), which keeps
  // those on the page until the chart itself goes. What is put on elements of our own goes with them.
  var heard = [];
  function listen(target, type, fn) { target.addEventListener(type, fn, false); heard.push([target, type, fn]); }

  function W() { return ctx.W(); }
  function loc() { return ctx.o().locale; }
  function fill(t, v) { return ecFill(t, v); }
  function now() { return opt.now ? opt.now() : Date.now(); }
  function coarse() { try { return !!(win.matchMedia && win.matchMedia("(pointer: coarse)").matches); } catch (e) { return false; } }
  function narrow() { return !!ctx.L().narrow; }
  function each(o, fn) { for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) fn(o[k], k); }
  function mine(x) { return !x.symbol || !I.symbol || x.symbol === I.symbol; }

  // ---- figures as text ----
  function price(v) { return !ecrOk(v) ? "\u2013" : I.pf ? String(I.pf(v)) : ecrMinus(ecFmtNum(v, I.pshow, loc())); }
  function qnum(v) { return !ecrOk(v) ? "\u2013" : I.qf ? String(I.qf(v)) : ecFmtNum(v, Math.min(I.qshow, ecDecimalsOf(v)), loc()); }
  function qty(v) { return qnum(v) + (I.unit && !I.qf ? "\u00a0" + I.unit : ""); }
  function money(v, signed) { return ecrMoney(v, I.currency || (opt.account && opt.account.currency) || "", loc(), signed); }
  function pct(v, signed) { return ecrMinus(ecFmtPct(v, 2, loc(), signed)); }
  function sideName(dir) { return dir > 0 ? W().tdLong : W().tdShort; }
  var KIND = { market: "Market", limit: "Limit", stop: "Stop", stopLimit: "StopLimit", trailingStop: "Trail" };
  function kindName(dir, type) { return W()["td" + (dir > 0 ? "Buy" : "Sell") + KIND[type]]; }
  function orderName(o) { return o.role === "takeProfit" ? W().tdTP : o.role === "stopLoss" ? W().tdSL : kindName(o.dir, o.type); }
  function posName(p) { return sideName(p.dir) + " " + qty(p.quantity); }
  // An error or a warning of ecrCheck() as a sentence.
  function errText(e, dir) {
    var v = {}, k;
    for (k in e.v) v[k] = e.v[k];
    if (v.n === "min") v.n = qty(I.min); else if (v.n === "max") v.n = qty(I.max); else if (v.n === "lot") v.n = qnum(I.lot); else if (v.n === "tick") v.n = price(I.tick);
    if (v.what) v.what = v.what === "tp" ? W().tdTP : v.what === "sl" ? W().tdSL : kindName(dir, "stop");
    if (ecrOk(v.price)) v.price = price(v.price);
    return fill(W()[e.k], v);
  }

  // ---- the market ----
  // The quote as the rules use it: { bid, ask }, the last price standing for a side that is missing; NaN before any.
  function Q() { return { bid: ecrPick(quote.bid, quote.last), ask: ecrPick(quote.ask, quote.last), last: ecrPick(quote.last, (quote.bid + quote.ask) / 2) }; }
  // A price to measure distances from: the quote's middle, or the chart's last close before any quote.
  function mark() { var q = Q(), m = (q.bid + q.ask) / 2; return ecrOk(m) ? m : ctx.lastClose ? ctx.lastClose() : NaN; }
  // The price a position could be closed at.
  function exitPrice(p) { var q = Q(), x = p.dir > 0 ? q.bid : q.ask; return ecrOk(x) ? x : mark(); }
  function profitOf(p) {
    if (!mine(p)) return { money: p.profit, pct: NaN };
    var r = ecrProfit(p, exitPrice(p), I.mult);
    // The broker's own figure, when it gives one, is the one shown.
    if (ecrOk(p.profit)) { r.money = p.profit; r.pct = p.avgPrice && p.quantity ? p.profit / (Math.abs(p.avgPrice) * p.quantity * I.mult) * 100 : NaN; }
    return r;
  }
  function openProfit() { var s = 0, any = false; each(positions, function (p) { var r = profitOf(p).money; if (ecrOk(r)) { s += r; any = true; } }); return any ? s : bal && ecrOk(bal.profit) ? bal.profit : 0; }
  function balance() { return bal && ecrOk(bal.balance) ? bal.balance : NaN; }
  function staleFor() { return opt.staleAfter > 0 && quote.at ? Math.floor((now() - quote.at) / 1000) : 0; }
  function isStale() { return opt.staleAfter > 0 && quote.at > 0 && now() - quote.at > opt.staleAfter; }
  function watchStale() {
    ctx.unlater(staleT);
    if (dead || !(opt.staleAfter > 0)) return;
    staleT = ctx.later(function () { var s = isStale() ? staleFor() : 0; if (s !== stale) { stale = s; want(ECR_F.bar | ECR_F.side); } watchStale(); }, 1000);
  }

  // ---- drawing again, at most once a frame ----
  function want(f) {
    dirty |= f;
    if (raf || dead) return;
    raf = win.requestAnimationFrame ? win.requestAnimationFrame(function () { raf = 0; render(); }) : ctx.later(function () { raf = 0; render(); }, 16);
  }
  function render() {
    if (dead) return;
    var f = dirty;
    dirty = 0;
    if (f & ECR_F.lines) { buildLines(); ctx.want(true); ctx.ask("rescene"); }
    else if (f & ECR_F.pl) paintPL();
    if (f & ECR_F.bar) paintBar();
    if (f & ECR_F.side) paintSide();
    if (f & ECR_F.acc) paintAcc();
    if (f & ECR_F.pl && box && box.live) box.live();
  }
  // Tells the page's listeners. One that throws stops neither the others nor the request it was told of: it is reported
  // on the console, as the engine reports an add-on (axBroke()), and hears of the next one as before.
  function emit(name, x) {
    var l = (ev[name] || []).slice();
    for (var k = 0; k < l.length; k++) try { l[k](x); } catch (e) { if (win.console && win.console.error) win.console.error("chart trading, listener of \"" + name + "\": ", e); }
  }

  // ---- requests ----
  // Sends one request to the broker: kind for the "request" and "result" events, key what it is about ("o:<id>",
  // "p:<id>", "new"), of which only one may be under way; call() makes it; ok(answer) and bad() what follows. A broker's
  // answer that comes after opt.answerAfter still counts, but the reader is told and may act again.
  function send(kind, key, about, call, ok, bad) {
    if (dead || ops[key]) return false;
    if (!conn) { toast(W().tdOffSay, true); return false; }
    var op = ops[key] = { kind: kind }, done = false, slow = 0, r;
    function end() { done = true; ctx.unlater(slow); if (ops[key] === op) delete ops[key]; want(ECR_F.all); }
    function yes(v) { if (done || dead) return; end(); ok(v); emit("result", ecrCopy({ kind: kind, ok: true }, about)); }
    function no(e) {
      if (done || dead) return;
      end();
      var why = reasonOf(e);
      if (bad) bad(why);
      toast(why ? fill(W().tdRefused, { reason: why }) : W().tdRefusedNo, true);
      emit("result", ecrCopy({ kind: kind, ok: false, reason: why, error: e }, about));
    }
    emit("request", ecrCopy({ kind: kind }, about));
    try { r = call(); } catch (e) { no(e); return true; }
    if (r && typeof r.then === "function") r.then(yes, no); else yes(r);
    if (!done) {
      want(ECR_F.all);
      if (opt.answerAfter > 0) slow = ctx.later(function () { if (done || dead) return; if (ops[key] === op) delete ops[key]; toast(W().tdSlow, true); want(ECR_F.all); }, opt.answerAfter);
    }
    return true;
  }
  function reasonOf(e) { var s = e == null ? "" : typeof e === "string" ? e : e.reason || e.message || ""; return String(s).replace(/\s+/g, " ").slice(0, 240); }
  // What the broker answered with, put in place: an order object, or nothing (then the change asked for is taken as made,
  // unless the broker pushed the order again meanwhile).
  // An answer that names no side or no type (an id alone) is no order: nothing is shown until the broker pushes the order.
  // One that says "rejected" is a refusal all the same, and the reader is told.
  function took(v) {
    if (!v || typeof v !== "object" || v.id == null) return false;
    if (orderIn(v, v.side == null || v.type == null)) { putOrder(v); return true; }
    if (refusedIn(v)) saidNo(v);
    return false;
  }
  function refusedIn(v) { return !!v && typeof v === "object" && v.status != null && ecrState(v.status) === "rejected"; }
  function saidNo(x) { var why = reasonOf(x); toast(why ? fill(W().tdRefused, { reason: why }) : W().tdRefusedNo, true); }
  function bump(key) { vers[key] = (vers[key] || 0) + 1; }
  // Both send the order or the position as it is now, whichever the caller held: a move that began before the broker's last push
  // would send what that push replaced, and show it again after an empty answer.
  function changeOrder(o, ch, said) {
    o = orders[o.id] || o;
    var key = "o:" + o.id, v0 = vers[key];
    return send("modify", key, { order: ecrPlain(o), changes: ecrCopy({}, ch) }, function () { return broker.modifyOrder(ecrPlain(o), ecrCopy({}, ch)); }, function (v) {
      dropPend(key);
      // What the broker pushed meanwhile is newer than its answer.
      if (vers[key] === v0 && !took(v) && orders[o.id]) { var r = ecrCopy(ecrCopy({}, o.raw), ch); if (r.status === "pending") r.status = "working"; putOrder(r); }
      toast(said, false);
    }, function () { dropPend(key); });
  }
  function dropPend(about) { for (var k in pend) if (k === about || k.indexOf(about + ":") === 0) delete pend[k]; }
  function changePos(p, ch, said) {
    p = positions[p.id] || p;
    var key = "p:" + p.id, v0 = vers[key];
    if (typeof broker.modifyPosition !== "function") return false;
    return send("modify", key, { position: ecrPlainPos(p), changes: ecrCopy({}, ch) }, function () { return broker.modifyPosition(ecrPlainPos(p), ecrCopy({}, ch)); }, function (v) {
      dropPend(key);
      if (vers[key] !== v0) { /* pushed meanwhile: newer than the answer */ }
      else if (v && typeof v === "object" && ecrPosition(v)) putPos(v);
      else if (positions[p.id] && !kids(p).length) putPos(ecrCopy(ecrCopy({}, p.raw), ch));
      toast(said, false);
    }, function () { dropPend(key); });
  }
  function doCancel(o) {
    var key = "o:" + o.id, name = orderName(o), v0 = vers[key];
    return send("cancel", key, { order: ecrPlain(o) }, function () { return broker.cancelOrder(ecrPlain(o)); }, function (v) {
      if (vers[key] === v0 && !took(v) && orders[o.id]) { delete orders[o.id]; bump(key); }
      toast(fill(W().tdGone, { order: name }), false);
    });
  }
  function cancel(o) {
    if (o.status === "rejected") { delete orders[o.id]; want(ECR_F.all); return; }
    var sl = o.role === "stopLoss";
    if (conf.cancel || sl && conf.modify) ask({ title: sl ? W().tdDropAsk : fill(W().tdCancelAsk, { order: fill(W().tdWith, { order: orderName(o), quantity: qty(o.quantity), price: price(mainPrice(o)) }) }), yes: sl ? W().tdDropSL : W().tdCancelOrder, run: function () { var c = orders[o.id]; if (c) doCancel(c); else toast(W().tdLost, true); } });
    else doCancel(o);
  }
  function doClose(p, q) {
    return send("close", "p:" + p.id, { position: ecrPlainPos(p), quantity: q }, function () { return broker.closePosition(ecrPlainPos(p), { quantity: q }); }, function (v) { took(v); toast(fill(W().tdSent, { order: W().tdCloseIt }), false); });
  }
  function close(p, q) {
    q = ecrOk(q) ? q : p.quantity;
    if (!conf.close && !isStale()) { doClose(p, q); return; }
    // The question follows the position: what it says is what Confirm closes. One that is gone or has turned ends it.
    function c() { return positions[p.id] || p; }
    function n() { return Math.min(q, c().quantity); }
    ask({
      title: function () { return fill(W().tdCloseAsk, { position: sideName(p.dir) + " " + qty(n()) }); }, yes: W().tdCloseIt, cls: p.dir > 0 ? "ecr-sell" : "ecr-buy", note: W().tdMarketNote, over: turned(p),
      rows: function () { var x = c(), r = ecrProfit({ dir: x.dir, avgPrice: x.avgPrice, quantity: n() }, exitPrice(x), I.mult); return [[W().tdEst, price(exitPrice(x))], [W().tdProfit, money(r.money, true) + " (" + pct(r.pct, true) + ")", r.money]]; },
      run: function () { doClose(c(), n()); }
    });
  }
  // Whether p, as a question was asked about it, is no longer there: closed, or turned to the other side.
  function turned(p) { return function () { var c = positions[p.id]; return !c || c.dir !== p.dir; }; }
  function reverse(p) {
    function c() { return positions[p.id] || p; }
    function go() { var x = positions[p.id]; if (!x) return; send("reverse", "p:" + x.id, { position: ecrPlainPos(x) }, function () { return broker.reversePosition(ecrPlainPos(x)); }, function (v) { took(v); toast(fill(W().tdSent, { order: W().tdReverse }), false); }); }
    if (!conf.close && !isStale()) { go(); return; }
    ask({ title: function () { return fill(W().tdRevAsk, { position: posName(c()) }); }, yes: W().tdReverse, cls: p.dir > 0 ? "ecr-sell" : "ecr-buy", note: W().tdMarketNote, over: turned(p),
      rows: function () { return [[p.dir > 0 ? W().tdSellMarket : W().tdBuyMarket, qty(c().quantity * 2)], [W().tdEst, price(exitPrice(p))]]; }, run: go });
  }

  // ---- what the business hands in ----
  // An order handed in, as ecrOrder() gives it, or null. The end of an order that is shown needs its id and its status alone.
  // One whose side or type the chart does not know is left out, and the console says so (quiet: not).
  function orderIn(x, quiet) {
    var held = x && x.id != null ? orders[String(x.id)] : null, st = x ? ecrState(x.status) : "", over = st === "filled" || st === "cancelled" || st === "rejected";
    if (held && over) {
      x = ecrCopy(ecrCopy({}, held.raw), x);
      if (!ecrSide(x.side)) x.side = held.dir > 0 ? "buy" : "sell";
      if (!ecrKind(x.type)) x.type = held.type;
    }
    var o = ecrOrder(x);
    if (!o && x && x.id != null && !quiet && st !== "filled" && st !== "cancelled") odd("order", x, ecrSide(x.side) ? "type" : "side");
    return o;
  }
  // Tells the page, on the console, what was left out for a side or a type the chart does not know: each such word once.
  var odds = {};
  function odd(what, x, field) {
    var v = x[field], key = what + "|" + field + "|" + v;
    if (odds[key]) return;
    odds[key] = 1;
    if (win.console && win.console.warn) win.console.warn("chart trading: " + what + (x.id == null ? "" : " " + x.id) + " was left out: its " + field + " is " + (v == null ? "missing" : "\"" + v + "\"") + ", not " + (field === "type" ? "one of " + ECR_TYPES.join(", ") : what === "position" ? "long or short" : "buy or sell"));
  }
  function posIn(x) { if (strange(x)) odd("position", x, "side"); return ecrPosition(x); }
  // A position still open whose side is a word the chart does not know.
  function strange(x) { return !!x && !!ecrNum(x.quantity) && x.side != null && x.side !== "" && !ecrSide(x.side); }
  function execIn(x) { var e = ecrExec(x, time); if (!e && x && !ecrSide(x.side)) odd("fill", x, "side"); return e; }
  function putOrder(x) {
    var o = orderIn(x);
    if (!o) { if (refusedIn(x)) saidNo(x); return; }
    var was = orders[o.id];
    bump("o:" + o.id);
    if (o.status === "filled" || o.status === "cancelled") delete orders[o.id]; else orders[o.id] = o;
    if (o.status === "rejected" && (!was || was.status !== "rejected")) toast(o.reason ? fill(W().tdRefused, { reason: o.reason }) : W().tdRefusedNo, true);
    lostEdit();
    want(ECR_F.all);
  }
  function putPos(x) {
    if (x && x.id == null && ecrNum(x.quantity) === 0) positions = {};
    var p = posIn(x), id = x && x.id != null ? String(x.id) : "position";
    if (strange(x)) return;
    bump("p:" + id);
    if (p) positions[p.id] = p; else delete positions[id];
    lostEdit();
    want(ECR_F.all);
  }
  // A move under way whose order or position is gone (it filled, or was cancelled) ends, and the reader is told. One whose
  // order was pushed again goes on from there: from the price it has now, and with the question's words put right.
  function lostEdit() {
    if (!E || E.l.k === "draft") return;
    var l = E.l, o = l.o ? orders[l.o.id] : null, p = l.p ? positions[l.p.id] : null, from;
    if (l.o ? !o : l.p ? !p : false) { E = null; showInfo(); toast(W().tdLost, true); return; }
    if (o) { l.o = o; if (E.src.o) E.src.o = o; }
    if (p) { l.p = p; if (E.src.p) E.src.p = p; }
    from = l.field === "trail" ? o.stopPrice : l.field ? (o || p)[l.field] : E.from;
    if (from === E.from || !ecrOk(from) && !ecrOk(E.from)) return;
    E.from = from;
    if (l.fresh && ecrOk(from)) l.fresh = false;
    if (E.ask && info.firstChild) info.firstChild.textContent = moveAsk();
  }
  function kids(p) { var out = []; each(orders, function (o) { if (o.role && mine(o) && (o.positionId ? o.positionId === p.id : !o.parentId)) out.push(o); }); return out; }
  function setExecs(list) {
    execs = [];
    for (var k = 0; list && k < list.length; k++) { var e = execIn(list[k]); if (e) execs.push(e); }
    execs.sort(function (a, b) { return a.t - b.t; });
    fillsChanged();
  }
  function fillsChanged() { var own = []; for (var k = 0; k < execs.length; k++) if (mine(execs[k])) own.push(execs[k]); execV++; pairs = ecrPairs(own, I.mult); ctx.want(true); ctx.ask("rescene"); want(ECR_F.acc); }

  // ======================================================================================================================
  // 6. The lines and their pills on the chart
  // ======================================================================================================================
  // Each order, stop, target and position is a line across the plot (drawn on the overlay canvas) and a pill beside the
  // price axis: a real element, so it takes Tab, is read by screen readers and has real buttons. A line:
  //   { key, k: "order" | "leg" | "tp" | "sl" | "pos" | "draft", o or p, field (what a move changes), dir, price, qty,
  //     move (can be moved), basis: { entry, dir, qty } for money and risk to reward, state }
  // Lines outside the prices shown become small labels at the pane's edge.

  var layer = mk("div", "ecr-layer", stage), info = mk("div", "ecr-info", layer), moreUp = mk("button", "ecr-more", layer), moreDn = mk("button", "ecr-more", layer), xtip = mk("div", "ec-tip ecr-xtip", stage);
  info.hidden = moreUp.hidden = moreDn.hidden = xtip.hidden = true;
  attr(layer, "role", "group"); attr(xtip, "aria-hidden", "true");
  moreUp.type = moreDn.type = "button";
  var helpO = mk("span", "ec-vh", layer), helpP = mk("span", "ec-vh", layer);
  helpO.id = uid + "-ho"; helpP.id = uid + "-hp";
  function toOrders() { acc.on = true; acc.tab = "orders"; buildAcc(); want(ECR_F.bar | ECR_F.acc); }
  on(moreUp, "click", toOrders); on(moreDn, "click", toOrders);
  on(moreUp, "pointerdown", stop); on(moreDn, "pointerdown", stop); on(info, "pointerdown", stop); on(info, "pointermove", stop);
  function stop(e) { e.stopPropagation(); }

  function mainField(o) { return o.type === "limit" ? "price" : o.type === "trailingStop" ? "trail" : o.type === "market" ? "" : "stopPrice"; }
  function mainPrice(o) { return o.type === "limit" ? o.price : o.stopPrice; }
  function basisOf(o) {
    var p = o.positionId ? positions[o.positionId] : null, a = o.parentId ? orders[o.parentId] : null;
    if (!p && !a && o.role) each(positions, function (x) { if (mine(x)) p = p || x; });
    if (p) return { entry: p.avgPrice, dir: p.dir, qty: Math.min(p.quantity, o.quantity || p.quantity) };
    if (a) return { entry: ecrEntry(a, Q()), dir: a.dir, qty: a.quantity };
    return null;
  }
  function buildLines() {
    var L = [], q = Q();
    function add(key, k, x) {
      if (ecrOk(pend[key])) { x.price = pend[key]; x.state = "pending"; }
      if (!ecrOk(x.price)) return;
      x.key = key; x.k = k;
      x.busy = !!(x.o && ops["o:" + x.o.id] || x.p && ops["p:" + x.p.id]);
      L.push(x);
    }
    var canPos = typeof broker.modifyPosition === "function", past = replays = ctx.replayOn(); // R8-faults: a replay is of another day than what is open now
    each(positions, function (p) {
      if (past || !mine(p)) return;
      add("p:" + p.id, "pos", { p: p, dir: p.dir, price: p.avgPrice, qty: p.quantity, move: canPos || kids(p).length > 0, basis: { entry: p.avgPrice, dir: p.dir, qty: p.quantity } });
      var b = { entry: p.avgPrice, dir: p.dir, qty: p.quantity };
      add("p:" + p.id + ":tp", "tp", { p: p, field: "takeProfit", dir: -p.dir, price: p.takeProfit, qty: p.quantity, move: canPos, basis: b });
      add("p:" + p.id + ":sl", "sl", { p: p, field: "stopLoss", dir: -p.dir, price: p.stopLoss, qty: p.quantity, move: canPos, basis: b });
    });
    each(orders, function (o) {
      if (past || !mine(o)) return;
      var f = mainField(o), key = "o:" + o.id, ok = o.status !== "pending" && o.status !== "rejected", b = { entry: ecrEntry(o, q), dir: o.dir, qty: o.quantity };
      if (f) add(key, o.role === "takeProfit" ? "tp" : o.role === "stopLoss" ? "sl" : "order", { o: o, field: f, dir: o.dir, price: mainPrice(o), qty: o.quantity, move: ok, state: o.status, basis: o.role ? basisOf(o) : b });
      if (o.type === "stopLimit") add(key + ":leg", "leg", { o: o, field: "price", dir: o.dir, price: o.price, qty: o.quantity, move: ok });
      add(key + ":tp", "tp", { o: o, field: "takeProfit", dir: -o.dir, price: o.takeProfit, qty: o.quantity, move: ok, basis: b, wait: true });
      add(key + ":sl", "sl", { o: o, field: "stopLoss", dir: -o.dir, price: o.stopLoss, qty: o.quantity, move: ok, basis: b, wait: true });
    });
    if (ghost && mainField(ghost)) add("new", "order", { o: null, dir: ghost.dir, price: mainPrice(ghost), qty: ghost.quantity, type: ghost.type, state: "pending", busy: true });
    draftLines(add);
    lines = L; byKey = {}; linesV++;
    for (var k = 0; k < L.length; k++) byKey[L[k].key] = L[k];
    syncPills();
  }
  // The name of a line: "Buy limit", "Take profit", "Long".
  function nameOf(l) {
    if (l.k === "tp") return W().tdTP;
    if (l.k === "sl") return W().tdSL;
    if (l.k === "pos") return sideName(l.dir);
    if (l.k === "leg") return W().tdLeg;
    return l.k === "draft" ? l.name : kindName(l.dir, l.o ? l.o.type : l.type);
  }
  function gainAt(l, p) { return l.basis && (l.k === "tp" || l.k === "sl" || l.draftOf) ? ecrProfit({ dir: l.basis.dir, avgPrice: l.basis.entry, quantity: l.basis.qty }, p, I.mult) : null; }

  function syncPills() {
    var k, seen = {};
    for (k = 0; k < lines.length; k++) {
      var l = lines[k], P = pills[l.key];
      seen[l.key] = 1;
      if (P && P.k !== l.k) { layer.removeChild(P.el); P = null; }
      if (!P) P = pills[l.key] = makePill(l);
      P.l = l;
      paintPill(P);
    }
    for (var key in pills) if (!seen[key] && !(E && E.key === key)) { if (pills[key].el.contains(doc.activeElement)) ctx.focusStage(); layer.removeChild(pills[key].el); delete pills[key]; if (hot === key) hot = ""; }
    if (!pills[rov]) rov = lines.length ? lines[0].key : "";
    for (key in pills) tabs(pills[key]);
    attr(layer, "aria-label", W().tdList);
    if (helpO.textContent !== W().tdGripHelp) { helpO.textContent = W().tdGripHelp; helpP.textContent = W().tdPosHelp; }
    geo = "";
  }
  function tabs(P) { var v = P.l.key === rov ? 0 : -1; P.grip.tabIndex = v; for (var k in P.b) P.b[k].tabIndex = v; }
  function small(P, id, glyph, fn) {
    var b = mk("button", "ecr-b ecr-b-" + id, P.el);
    b.type = "button";
    b.textContent = glyph;
    on(b, "click", function (e) { e.stopPropagation(); fn(P.l); });
    P.b[id] = b;
  }
  function makePill(l) {
    var el = mk("div", "ecr-pill ecr-k-" + l.k, layer), P = { el: el, k: l.k, l: l, b: {}, txt: "", w: 0 };
    P.grip = mk("div", "ecr-grip", el);
    P.name = mk("span", "ecr-n", P.grip); P.qty = mk("span", "ecr-q", P.grip); P.at = mk("span", "ecr-at", P.grip); P.pl = mk("span", "ecr-pl", P.grip); P.st = mk("span", "ecr-st", P.grip);
    if (l.k === "pos" || l.k === "order") { small(P, "tp", W().tdTPs, function (x) { startAdd(x, "tp"); }); small(P, "sl", W().tdSLs, function (x) { startAdd(x, "sl"); }); }
    if (l.k === "pos") small(P, "rev", "\u21c5", function (x) { reverse(x.p); });
    if (l.k !== "leg") small(P, "x", "\u00d7", remove);
    P.part = mk("span", "ecr-part", el);
    P.part.hidden = true;
    if (l.k === "pos") { attr(P.grip, "role", "button"); attr(P.grip, "aria-haspopup", "dialog"); } else { attr(P.grip, "role", "slider"); attr(P.grip, "aria-orientation", "vertical"); }
    attr(P.grip, "aria-describedby", l.k === "pos" ? helpP.id : helpO.id);
    // A press on the pill: a move drags it, a plain press opens it.
    var g = null;
    on(P.grip, "pointerdown", function (e) {
      e.stopPropagation();
      if (e.button) return;
      ctx.closeMenu(false);
      if (e.preventDefault && e.pointerType !== "touch") e.preventDefault();
      if (P.grip.focus) P.grip.focus({ preventScroll: true });
      g = { id: e.pointerId, y: e.clientY, y0: ctx.py(P.l.price), touch: e.pointerType === "touch", off: P.el.classList.contains("ecr-out") };
      try { P.grip.setPointerCapture(e.pointerId); } catch (x) { /* the pointer is gone */ }
    });
    on(P.grip, "pointermove", function (e) {
      e.stopPropagation();
      if (!g || g.id !== e.pointerId || g.off) return;
      var dy = e.clientY - g.y;
      if (!g.on) { if (Math.abs(dy) < (g.touch ? 8 : 4)) return; g.on = startE(P.l, "drag"); if (!g.on) { g.off = true; return; } }
      if (E) moveTo(g.y0 + dy);
    });
    on(P.grip, "pointerup", function (e) {
      e.stopPropagation();
      if (!g || g.id !== e.pointerId) return;
      var was = g;
      g = null;
      if (was.on) { if (E) finishE(); }
      else if (P.el.classList.contains("ecr-out")) reveal(P.l.price);
      else if (!was.off) openLine(P.l);
    });
    on(P.grip, "pointercancel", function () { if (g && g.on && E) stopE(true); g = null; });
    on(P.grip, "keydown", function (e) { gripKey(P, e); });
    on(el, "pointerenter", function () { heat(P.l.key); hidePlus(); });
    on(el, "pointerleave", function () { if (hot === P.l.key) heat(""); });
    on(el, "focusin", function () { if (rov !== P.l.key) { rov = P.l.key; for (var k in pills) tabs(pills[k]); } heat(P.l.key); geo = ""; });
    on(el, "focusout", function (e) {
      if (hot === P.l.key) heat("");
      if (E && E.how === "key" && !E.ask && !(e.relatedTarget && (el.contains(e.relatedTarget) || info.contains(e.relatedTarget)))) stopE(true);
    });
    on(el, "contextmenu", stop);
    return P;
  }
  function heat(key) { if (hot === key) return; hot = key; ctx.want(); }
  function put(node, s) { if (node.textContent !== s) node.textContent = s; }
  function paintPill(P) {
    var l = P.l, o = l.o, cls = "ecr-pill ecr-k-" + l.k + (l.dir > 0 ? " ecr-buy" : " ecr-sell"), st = l.state || "", v = E && E.key === l.key ? E.price : l.price;
    if (l.k === "draft") cls += " ecr-d-" + l.of;
    if (l.wait) cls += " ecr-wait";
    if (st === "rejected") cls += " ecr-rej";
    if (l.busy || st === "pending") cls += " ecr-busy";
    if (E && E.key === l.key) cls += " ecr-edit" + (E.err ? " ecr-bad" : "");
    if (P.el.classList.contains("ecr-out")) cls += " ecr-out";
    if (P.el.classList.contains("ec-vh")) cls += " ec-vh";
    if (P.el.className !== cls) P.el.className = cls;
    var short = l.k === "tp" ? W().tdTPs : l.k === "sl" ? W().tdSLs : l.draftOf ? l.name : (l.dir > 0 ? "\u25b2 " : "\u25bc ") + nameOf(l);
    put(P.name, short);
    put(P.qty, l.k === "leg" || l.k === "draft" && l.of !== "price" ? "" : qnum(l.qty));
    put(P.at, price(v));
    put(P.st, st === "rejected" ? W().tdRejected + (o && o.reason ? ": " + o.reason : "") : l.busy || st === "pending" ? W().tdPending : "");
    if (o && o.ocoId && !P.oco) { P.oco = mk("span", "ecr-oco", null); P.grip.insertBefore(P.oco, P.pl); put(P.oco, W().tdOcoS); P.oco.title = W().tdOco; }
    var part = o && l.key === "o:" + o.id && o.filled > 0 && o.quantity > 0;
    P.part.hidden = !part;
    if (part) { P.part.style.width = Math.min(100, o.filled / o.quantity * 100) + "%"; put(P.qty, qnum(o.filled) + "/" + qnum(o.quantity)); }
    plOf(P);
    var full = l.k === "pos" ? posName(l.p) : nameOf(l) + (l.k === "leg" ? "" : " " + qty(l.qty));
    if (P.b.x) { var x = st === "rejected" ? W().tdDismiss : l.k === "pos" ? W().tdCloseIt : l.k === "tp" ? W().tdDropTP : l.k === "sl" ? W().tdDropSL : l.k === "draft" ? W().tdBack : W().tdCancelOrder; label(P.b.x, x, full); P.b.x.disabled = !!l.busy || !conn && st !== "rejected" && l.k !== "draft" || l.k !== "draft" && !o && !l.p; }
    if (P.b.tp) {
      var add = l.move && !l.busy && st !== "rejected";
      P.b.tp.hidden = !add || !!lineFor(l, "tp"); P.b.sl.hidden = !add || !!lineFor(l, "sl");
      label(P.b.tp, W().tdAddTP, full, W().tdTPs); label(P.b.sl, W().tdAddSL, full, W().tdSLs);
      P.b.tp.disabled = P.b.sl.disabled = !conn;
    }
    if (P.b.rev) { P.b.rev.hidden = typeof broker.reversePosition !== "function"; label(P.b.rev, W().tdReverse, full); P.b.rev.disabled = !!l.busy || !conn; }
    P.el.title = P.el.classList.contains("ecr-out") ? fill(W().tdReveal, { order: full }) : st === "rejected" && o ? o.reason : "";
    var g = P.grip;
    if (l.k === "pos") attr(g, "aria-label", sayLine(l, v));
    else {
      attr(g, "aria-label", full + (o && o.filled > 0 && l.key === "o:" + o.id ? ", " + fill(W().tdFilledOf, { filled: qnum(o.filled), quantity: qnum(o.quantity) }) : ""));
      attr(g, "aria-valuenow", v); attr(g, "aria-valuemin", I.negative ? -Math.abs(v) * 10 : 0); attr(g, "aria-valuemax", Math.abs(v) * 10);
      attr(g, "aria-valuetext", sayPrice(l, v));
      attr(g, "aria-disabled", l.move ? null : "true");
    }
    var sig = P.el.className + P.grip.textContent + (P.b.tp ? P.b.tp.hidden + "|" + P.b.sl.hidden : "");
    if (sig.replace(/\d/g, "0") !== P.txt) { P.txt = sig.replace(/\d/g, "0"); P.w = 0; geo = ""; }
  }
  // sign: the letters on the button, said first, so that who speaks to the computer can name what they see (WCAG 2.5.3).
  function label(b, act, about, sign) { attr(b, "aria-label", (sign ? sign + ", " : "") + act + ": " + about); if (b.title !== act) b.title = act; }
  function lineFor(l, k) {
    if (l.p) return byKey["p:" + l.p.id + ":" + k] || kidLine(l.p, k);
    return l.o ? byKey["o:" + l.o.id + ":" + k] || null : null;
  }
  function kidLine(p, k) { var list = kids(p); for (var i = 0; i < list.length; i++) if ((list[i].role === "takeProfit") === (k === "tp")) return byKey["o:" + list[i].id] || null; return null; }
  // The money of a pill: a position's running profit, a target's or a stop's result.
  function plOf(P) {
    var l = P.l, r = l.k === "pos" ? profitOf(l.p) : gainAt(l, E && E.key === l.key ? E.price : l.price), s = "";
    if (r && ecrOk(r.money)) s = money(r.money, true) + (l.k === "pos" && ecrOk(r.pct) ? " (" + pct(r.pct, true) + ")" : "");
    put(P.pl, s);
    var c = "ecr-pl" + (r && r.money > 0 ? " ecr-up" : r && r.money < 0 ? " ecr-down" : "");
    if (P.pl.className !== c) P.pl.className = c;
    return s;
  }
  function paintPL() {
    for (var k in pills) if (pills[k].k === "pos") {
      var P = pills[k], n = P.pl.textContent.length;
      plOf(P);
      attr(P.grip, "aria-label", sayLine(P.l, P.l.price));
      if (P.pl.textContent.length !== n) { P.w = 0; geo = ""; }
    }
    if (depth.bids.length || depth.asks.length || geo === "") ctx.want();
  }
  function distText(v) { var m = mark(); return ecrOk(m) && m ? fill(W().tdDist, { pct: pct((v / m - 1) * 100 * (m < 0 ? -1 : 1), true) }) : ""; }
  function sayPrice(l, v) { var g = gainAt(l, v); return fill(W().tdSayPrice, { price: price(v), note: (g && ecrOk(g.money) ? money(g.money, true) + ". " : "") + distText(v) }); }
  function sayLine(l, v) { var r = profitOf(l.p); return fill(W().tdAt, { order: posName(l.p), price: price(v) }) + (ecrOk(r.money) ? ", " + W().tdProfit + " " + money(r.money, true) + " (" + pct(r.pct, true) + ")" : ""); }

  // Puts the pills in their places: only when the scale, the plot or the lines changed.
  function placePills() {
    var p = ctx.panes()[0], L = ctx.L();
    if (!p || !p.F) return;
    var sig = p.min + "|" + p.max + "|" + p.top + "|" + p.h + "|" + p.mode + "|" + p.base + "|" + L.plotW + "|" + L.W + "|" + linesV + "|" + (E ? E.key + E.price + E.ask : "") + "|" + rov;
    // On a narrow chart the tags are nearly as wide as the prices, so they start under the legend, never on it.
    var lead = L.narrow && ctx.legendH ? Math.min(p.h * 0.3, ctx.legendH(p)) : 0;
    sig += "|" + lead;
    if (sig === geo) return;
    geo = sig;
    var ph = coarse() ? ECR_PILL.coarse : ECR_PILL.fine, gap = ph + 2, on1 = [], up = [], dn = [], k, P, focus = doc.activeElement, max = L.narrow ? 1 : 2;
    for (k in pills) {
      P = pills[k];
      var v = E && E.key === k ? E.price : P.l.price, y = ctx.py(v);
      P.y0 = y; P.y = NaN;
      if (!ecrOk(y) || !ctx.D().n) continue;
      if (y < p.top) up.push(P); else if (y > p.top + p.h) dn.push(P); else on1.push({ y: y, P: P, last: P.k === "pos" || k === hot || !!E && E.key === k });
    }
    var near = function (a, b) { return (b.grip === focus) - (a.grip === focus) || Math.abs(a.l.price - mark()) - Math.abs(b.l.price - mark()); };
    up.sort(near); dn.sort(near);
    // The edge labels, nearest first; the rest in one "+3 more".
    var right = L.W - L.plotW + ECR_PILL.gutter;
    function edge(list, btn, top) {
      for (var j = 0; j < list.length; j++) {
        var q = list[j], show = j < max;
        q.el.classList.add("ecr-out"); q.el.classList[show ? "remove" : "add"]("ec-vh");
        attr(q.el, "data-edge", top ? "up" : "down");
        q.el.style.right = show ? right + "px" : "";
        q.el.style.transform = show ? "translateY(" + Math.round(top ? p.top + 3 + lead + j * gap : p.top + p.h - 3 - ph - j * gap) + "px)" : "";
      }
      btn.hidden = list.length <= max;
      if (list.length > max) { put(btn, (top ? "\u2191 " : "\u2193 ") + fill(W().tdOffN, { count: ecFmtNum(list.length - max, 0, loc()) })); btn.style.right = right + "px"; btn.style.transform = "translateY(" + Math.round(top ? p.top + 3 + lead + max * gap : p.top + p.h - 3 - ph - max * gap) + "px)"; }
      return list.length ? (Math.min(list.length, max) + (list.length > max ? 1 : 0)) * gap + 3 : 0;
    }
    var a = edge(up, moreUp, true), b = edge(dn, moreDn, false), all = on1.slice();
    ecSpread(on1, p.top + lead + a + ph / 2 + 1, p.top + p.h - b - ph / 2 - 1, gap);
    for (k = 0; k < all.length; k++) {
      P = all[k].P;
      var shown = on1.indexOf(all[k]) >= 0;
      P.el.classList.remove("ecr-out"); P.el.classList[shown ? "remove" : "add"]("ec-vh");
      if (!shown) { P.el.style.transform = P.el.style.right = ""; continue; }
      P.y = all[k].y;
      P.el.style.right = right + "px";
      P.el.style.transform = "translateY(" + Math.round(P.y - ph / 2) + "px)";
    }
    if (E) placeInfo(p, ph, right);
  }
  function widthOf(P) { if (!P.w) P.w = P.el.offsetWidth || 150; return P.w; }
  // Brings a price outside the view into the scale, by hand: the Auto button puts the scale back.
  function reveal(v) {
    var p = ctx.panes()[0], u = p && p.F ? p.F.f(v) : NaN;
    if (!ecrOk(u)) return;
    var pad = (Math.max(p.max, u) - Math.min(p.min, u)) * 0.08;
    p.auto = false;
    if (u > p.max) p.max = u + pad; else if (u < p.min) p.min = u - pad;
    ctx.refreshToolbar();
    ctx.want(true);
  }

  // ---- moving a line ----
  function canMove(l) { return l.move && !l.busy && l.state !== "pending" && (l.k === "draft" || conn) && !ctx.replayOn(); }
  function startE(l, how) {
    if (E) stopE(true);
    if (!canMove(l)) { if (!conn && l.k !== "draft") toast(W().tdOffSay, true); return false; }
    E = { key: l.key, l: l, src: l, from: l.price, price: l.price, how: how, ask: false, err: null, warn: null };
    return true;
  }
  // The stop or target a move from a position is for: over the market a target for a long and a stop for a short.
  function bracketLine(src, k) {
    var ex = lineFor(src, k);
    if (ex) return ex;
    var b = src.basis, base = src.p ? { p: src.p } : { o: src.o };
    return ecrCopy(base, { key: src.key + ":" + k, k: k, field: k === "tp" ? "takeProfit" : "stopLoss", dir: -src.dir, price: NaN, qty: src.qty, move: true, basis: b, fresh: true });
  }
  function moveTo(y) {
    var p = ctx.panes()[0];
    setE(ctx.priceAt(ecrClamp(y, p.top + 1, p.top + p.h - 1)));
  }
  function setE(v) {
    if (!E) return;
    v = ecrTick(v, I);
    if (!ecrOk(v) || !I.negative && v <= 0) return;
    if (E.src.k === "pos" || E.src.adding) {
      var m = E.src.adding ? 0 : mark(), k = E.src.adding || ((v - m) * E.src.dir > 0 ? "tp" : "sl"), l = bracketLine(E.src, k);
      if (l.key !== E.l.key) { E.l = l; E.key = l.key; E.from = l.price; if (!pills[l.key]) { pills[l.key] = makePill(l); } }
      // The pill made for a bracket that was not there goes when the move turns to the other one.
      for (var key in pills) if (!byKey[key] && key !== E.key) { layer.removeChild(pills[key].el); delete pills[key]; }
      l.price = l.fresh ? v : l.price;
      if (l.busy) return;
    }
    E.price = v;
    E.moved = true;
    E.err = E.warn = null;
    judge();
    if (E.l.k === "draft") E.l.set(v);
    var P = pills[E.key];
    if (P) { P.l = E.l; paintPill(P); }
    showInfo();
    geo = "";
    ctx.want();
  }
  // The price that a target or a stop of a position of side dir is judged against: what the position could be closed at
  // now. o: its order, when it is one; while that waits for a parent order that has not filled there is no position yet,
  // and the parent's own price counts.
  function closeRef(dir, o) {
    var q = Q(), a = o && o.parentId && !positions[o.positionId] ? orders[o.parentId] : null;
    return a && !(a.filled > 0) ? ecrEntry(a, q) : dir > 0 ? q.bid : q.ask;
  }
  // Whether the price a line is moved to can be: E.err (it cannot) or E.warn (it needs a yes).
  function judge() {
    var l = E.l, v = E.price, q = Q(), list, k, c;
    if (l.k === "draft") return;
    if (l.k === "tp" || l.k === "sl") {
      // A target or a stop on a position must be on its own side of the market; one that waits with its order, of the entry.
      E.err = ecrWrongSide(l.k, v, -l.dir, l.wait || l.o && !l.o.role ? l.basis.entry : closeRef(-l.dir, l.o));
      return;
    }
    if (l.field === "trail") { var m = mark(); if (l.dir > 0 ? v <= q.ask : v >= q.bid) E.err = { f: "", k: l.dir > 0 ? "teAbove" : "teBelow", v: { what: "stop", price: l.dir > 0 ? q.ask : q.bid } }; return; }
    c = ecrCopy({}, l.o); c[l.field] = v;
    list = ecrCheck(c, I, q);
    for (k = 0; k < list.length; k++) if (list[k].f !== "quantity" && !(l.field === "price" && list[k].f === "stopPrice")) { if (list[k].warn) E.warn = list[k]; else if (!E.err) E.err = list[k]; }
  }
  function infoLines() {
    var l = E.l, v = E.price, out = [distText(v)], g = gainAt(l, v);
    if (g && ecrOk(g.money)) out.unshift(money(g.money, true) + " (" + pct(g.pct, true) + ")");
    // Risk to reward, with the line's other half.
    if (l.basis && (l.k === "tp" || l.k === "sl")) {
      var other = lineFor(l.p || !l.o || !l.o.role ? l : posLineOf(l), l.k === "tp" ? "sl" : "tp"), op = other ? other.price : NaN, tp = l.k === "tp" ? v : op, sl = l.k === "sl" ? v : op;
      var rw = (tp - l.basis.entry) * l.basis.dir, rk = (l.basis.entry - sl) * l.basis.dir;
      if (rw > 0 && rk > 0) out.push(fill(W().tdRR, { n: ecFmtNum(rw / rk, 2, loc()) }));
    }
    return out;
  }
  function posLineOf(l) { var p = l.o && (l.o.positionId ? positions[l.o.positionId] : null), r = l; if (!p) each(positions, function (x) { if (mine(x)) p = p || x; }); if (p && byKey["p:" + p.id]) r = byKey["p:" + p.id]; return r; }
  function moveAsk() { return ecrOk(E.from) && !E.l.fresh ? fill(W().tdMoveAsk, { order: nameOf(E.l), from: price(E.from), to: price(E.price) }) : fill(W().tdSetAsk, { order: nameOf(E.l), price: price(E.price) }); }
  // The box beside a line on the move: how far from the market, the money, and when it asks, Confirm and Put back.
  function showInfo() {
    while (info.firstChild) info.removeChild(info.firstChild);
    info.hidden = !E || E.l.k === "draft";
    if (info.hidden) return;
    info.className = "ecr-info" + (E.err ? " ecr-bad" : "") + (E.ask ? " ecr-asks" : "");
    var list = infoLines(), k;
    if (E.ask) mk("p", "ecr-info-q", info).textContent = moveAsk();
    var row = mk("p", "ecr-info-r", info);
    for (k = 0; k < list.length; k++) if (list[k]) mk("span", "", row).textContent = list[k];
    if (E.err || E.warn) mk("p", "ecr-info-w", info).textContent = errText(E.err || E.warn, E.l.dir);
    if (E.ask && isStale()) mk("p", "ecr-info-w", info).textContent = fill(W().tdStale, { n: staleFor() });
    if (E.ask || E.how === "key") {
      var acts = mk("div", "ecr-info-b", info), yes = mk("button", "ecr-do ecr-main", acts), no = mk("button", "ecr-do", acts), shown = now();
      yes.type = no.type = "button";
      yes.textContent = W().tdConfirm; no.textContent = W().tdRevert;
      yes.disabled = !!E.err || !conn;
      on(yes, "click", function () { if (E && now() - shown >= opt.guard) enterE(true); });
      on(no, "click", function () { var key = E && E.src.key; stopE(true); focusPill(key); });
      E.yes = yes;
    }
  }
  function placeInfo(p, ph, right) {
    if (!E || info.hidden) return;
    var P = pills[E.key], y = P && ecrOk(P.y) ? P.y : ctx.py(E.price), h = info.offsetHeight || 40, top = y + ph / 2 + 5;
    if (top + h > p.top + p.h - 2) top = y - ph / 2 - 5 - h;
    info.style.right = right + "px";
    info.style.transform = "translateY(" + Math.round(Math.max(2, top)) + "px)";
  }
  // A drag was let go: back where it was when the price cannot be, else asked for or sent.
  function finishE() {
    if (!E) return;
    if (!E.moved) { stopE(false); return; }
    if (E.l.k === "draft") { E = null; want(ECR_F.lines | ECR_F.side); return; }
    if (!E.l.fresh && E.price === E.from) { stopE(false); return; }
    if (E.err) { toast(errText(E.err, E.l.dir), true); stopE(true); return; }
    if (conf.modify || E.warn || isStale()) {
      E.ask = true;
      showInfo();
      geo = "";
      ctx.want();
      ctx.announce(info.childNodes[0].textContent);
      if (E.yes.focus) E.yes.focus({ preventScroll: true });
      return;
    }
    commitE();
  }
  // Enter during a move by keyboard, or the Confirm button.
  function enterE(sure) {
    if (!E) return;
    if (E.err) { ctx.announce(errText(E.err, E.l.dir)); return; }
    if (E.l.k === "draft") { E = null; want(ECR_F.lines | ECR_F.side); return; }
    if (!sure && !E.ask && (E.warn || isStale())) { E.ask = true; showInfo(); geo = ""; ctx.want(); ctx.announce(E.warn ? errText(E.warn, E.l.dir) : fill(W().tdStale, { n: staleFor() })); if (E.yes.focus) E.yes.focus({ preventScroll: true }); return; }
    if (!E.l.fresh && E.price === E.from) { stopE(false); return; }
    commitE();
  }
  function commitE() {
    var e = E, l = e.l, ch = {}, said = l.fresh ? fill(W().tdSent, { order: nameOf(l) }) : fill(W().tdMoved, { order: nameOf(l), price: price(e.price) }), sent;
    E = null;
    showInfo();
    // A trailing stop follows the price it is set off by: the bid for a sale, the ask for a purchase (judge() and the simulator too).
    if (l.field === "trail") { var q = Q(), d = Math.abs(ecrPick(l.dir > 0 ? q.ask : q.bid, mark()) - e.price); ch.trail = l.o.trailUnit === "percent" ? Number((d / Math.abs(mark()) * 100).toFixed(3)) : Math.max(I.tick, ecrTick(d, I)); }
    else ch[l.field] = e.price;
    pend[l.key] = e.price;
    sent = l.o ? changeOrder(l.o, ch, said) : changePos(l.p, ch, said);
    if (!sent) delete pend[l.key];
    want(ECR_F.all);
    focusPill(l.fresh ? e.src.key : l.key);
  }
  function stopE(say) {
    if (!E) return;
    var e = E;
    E = null;
    showInfo();
    if (e.l.k === "draft" && ecrOk(e.from)) e.l.set(e.from);
    if (say && e.moved && ecrOk(e.from)) ctx.announce(fill(W().tdSayBack, { price: price(e.from) }));
    want(ECR_F.lines);
  }
  function focusPill(key) { var P = pills[key]; if (P && P.grip.focus && doc.activeElement !== P.grip && (!doc.activeElement || doc.activeElement === doc.body || info.contains(doc.activeElement) || layer.contains(doc.activeElement))) P.grip.focus({ preventScroll: true }); }
  // The TP and SL buttons: a target or stop is set up at 1% from the market (at least ten ticks), ready to be moved.
  function startAdd(l, k) {
    var src = ecrCopy({}, l), up = (k === "tp") === (l.dir > 0), base = l.k === "pos" ? mark() : l.price;
    src.adding = k;
    if (!startE(src, "key")) return;
    setE(base + (up ? 1 : -1) * Math.max(I.tick * 10, Math.abs(base) * 0.01));
    if (!E) return;
    E.ask = true;
    showInfo(); geo = ""; ctx.want();
    ctx.announce(nameOf(E.l) + ". " + sayPrice(E.l, E.price));
    var P = pills[E.key];
    if (P) { rov = E.key; for (var j in pills) tabs(pills[j]); if (P.grip.focus) P.grip.focus({ preventScroll: true }); }
  }
  function gripKey(P, e) {
    var l = P.l, k = e.key, mv = k === "ArrowUp" ? 1 : k === "ArrowDown" ? -1 : 0;
    if (e.target !== P.grip || e.altKey || e.ctrlKey || e.metaKey) return;
    if (mv) {
      e.preventDefault(); e.stopPropagation();
      if (!E) {
        if (l.k === "pos") { if (l.move) startAdd(l, (mv > 0) === (l.dir > 0) ? "tp" : "sl"); return; }
        if (!startE(l, "key")) return;
      }
      setE(E.price + mv * I.tick * (e.shiftKey ? 10 : 1));
      if (E) ctx.announce(sayPrice(E.l, E.price) + (E.err ? " " + errText(E.err, E.l.dir) : ""));
      return;
    }
    if (k === "ArrowLeft" || k === "ArrowRight") {
      var list = lines.slice().sort(function (a, b) { return b.price - a.price; }), at = list.indexOf(byKey[l.key]);
      if (E) return;
      e.preventDefault(); e.stopPropagation();
      if (at < 0 || list.length < 2) return;
      var n = pills[list[(at + (k === "ArrowRight" ? 1 : -1) + list.length) % list.length].key];
      if (n) n.grip.focus({ preventScroll: true });
      return;
    }
    if (k === "Enter" || k === " ") { e.preventDefault(); e.stopPropagation(); if (E) enterE(false); else openLine(l); return; }
    if (k === "Escape") { if (E) { var key = E.src.key; e.preventDefault(); e.stopPropagation(); stopE(true); focusPill(key); } return; }
    if (k === "Delete" || k === "Backspace") { e.preventDefault(); e.stopPropagation(); if (!E && P.b.x && !P.b.x.disabled) remove(l); return; }
    // A digit opens the order with that digit in its price box.
    if (/^[0-9]$/.test(k) && !E) { e.preventDefault(); e.stopPropagation(); openLine(l, k); }
  }
  // The cross on a pill.
  function remove(l) {
    if (l.busy) return;
    if (l.k === "draft") { l.drop(); return; }
    if (l.k === "pos") { close(l.p); return; }
    if (l.o && l.key === "o:" + l.o.id) { cancel(l.o); return; }
    // A target or a stop that is a price on an order or a position.
    var ch = {}, name = nameOf(l);
    ch[l.field] = null;
    function go() { if (l.o) changeOrder(orders[l.o.id] || l.o, ch, fill(W().tdGone, { order: name })); else changePos(positions[l.p.id] || l.p, ch, fill(W().tdGone, { order: name })); }
    if (conf.modify && l.k === "sl" && !l.wait) ask({ title: W().tdDropAsk, yes: W().tdDropSL, run: go }); else go();
  }
  function openLine(l, digit) {
    if (l.k === "draft" || l.state === "rejected" || l.busy) return;
    if (l.k === "pos" || l.p) openEdit("position", l.p, l.k, digit); else if (l.o) openEdit("order", l.o, l.field, digit);
  }

  // ---- drawing ----
  function sideC(l) { var pal = ctx.pal(); return l.k === "tp" || l.of === "tp" ? pal.riseC : l.k === "sl" || l.of === "sl" ? pal.fallC : l.dir > 0 ? pal.riseC : pal.fallC; }
  function rgba(c, a) { return ecrH.rgba(c, a); }
  function dash(c, x0, x1, y, pat, color, w) {
    c.save(); c.beginPath();
    var yy = Math.round(y) + (w % 2 ? 0.5 : 0);
    c.moveTo(x0, yy); c.lineTo(x1, yy);
    if (c.setLineDash) c.setLineDash(pat);
    c.strokeStyle = color; c.lineWidth = w; c.stroke(); c.restore();
  }
  function over(c, pic) {
    var p = ctx.panes()[0], L = ctx.L(), pal = ctx.pal(), d = L.dpr, k;
    if (!p || !p.F || !ctx.D().n) return;
    if (!pic) placePills();
    c.save(); c.beginPath(); c.rect(0, Math.round(p.top * d), Math.round(L.plotW * d), Math.round(p.h * d)); c.clip();
    if (opt.depth !== false) drawDepth(c, p, L, pal, d);
    zones(c, p, L, pal, d);
    var w = ctx.lw1(), pw = Math.round(L.plotW * d);
    if (opt.quoteLines && ecrOk(quote.bid) && ecrOk(quote.ask)) { dash(c, 0, pw, ctx.py(quote.bid) * d, [d, 3 * d], pal.fall, w); dash(c, 0, pw, ctx.py(quote.ask) * d, [d, 3 * d], pal.rise, w); }
    for (k = 0; k < lines.length; k++) {
      var l = lines[k], y = ctx.py(l.price), moving = E && E.key === l.key;
      if (ecrOk(y)) line(c, l, y * d, pw, d, pal, moving ? 0.35 : l.state === "rejected" ? 0.5 : 1, hot === l.key && !moving);
    }
    if (E && ecrOk(ctx.py(E.price))) line(c, E.l, ctx.py(E.price) * d, pw, d, pal, 1, true);
    // A pill moved away from its line is joined to it.
    if (!pic) for (k in pills) {
      var P = pills[k];
      if (!ecrOk(P.y) || Math.abs(P.y - P.y0) < 2) continue;
      var x1 = (L.plotW - ECR_PILL.gutter - widthOf(P)) * d;
      c.beginPath(); c.moveTo(x1 - 14 * d, P.y0 * d); c.lineTo(x1 - 5 * d, P.y * d); c.lineTo(x1, P.y * d);
      c.strokeStyle = rgba(sideC(P.l), 0.9); c.lineWidth = w; c.stroke();
    }
    if (hotX && !pic) { c.beginPath(); c.arc(hotX.x * d, hotX.y * d, 9 * d, 0, Math.PI * 2); c.strokeStyle = pal.ink; c.lineWidth = 1.5 * d; c.stroke(); }
    c.restore();
    if (E && ecrOk(ctx.py(E.price))) { var ey = ctx.py(E.price), col = sideC(E.l); if (ey >= p.top && ey <= p.top + p.h) ctx.tag(c, price(E.price), ey, E.err ? pal.muted : rgba(col, 1), ecTextOn(E.err ? pal.mutedC : col)); }
    if (pic) picture(c, p, L, d); else plusAt();
  }
  function line(c, l, y, pw, d, pal, a, strong) {
    var C = sideC(l), pat = l.k === "pos" ? [] : l.k === "draft" ? [2 * d, 3 * d] : l.k === "tp" || l.k === "sl" || l.k === "leg" ? [3 * d, 3 * d] : [7 * d, 4 * d];
    dash(c, 0, pw, y, pat, rgba(l.state === "rejected" ? pal.mutedC : C, (l.wait ? 0.7 : 1) * a), Math.max(1, Math.round((strong ? 2 : 1) * Math.max(1, Math.floor(d)))));
  }
  // The money at stake shaded: from the entry to the target and to the stop of the line under the pointer, on the move or
  // in the ticket.
  function zones(c, p, L, pal, d) {
    var l = E ? E.l : byKey[hot], b = l && l.basis, tp = NaN, sl = NaN, dl = byKey["d:tp"] || byKey["d:sl"];
    if (!b && dl) { l = dl; b = dl.basis; }
    if (!b || !ecrOk(b.entry)) return;
    if (l.k === "draft") { tp = byKey["d:tp"] ? byKey["d:tp"].price : NaN; sl = byKey["d:sl"] ? byKey["d:sl"].price : NaN; if (E && l.of === "tp") tp = E.price; if (E && l.of === "sl") sl = E.price; }
    else {
      var o = l.o && l.o.role ? posLineOf(l) : l, t = lineFor(o, "tp"), s = lineFor(o, "sl");
      tp = l.k === "tp" ? (E ? E.price : l.price) : t ? t.price : NaN; sl = l.k === "sl" ? (E ? E.price : l.price) : s ? s.price : NaN;
    }
    var y0 = ctx.py(b.entry) * d, w = Math.round(L.plotW * d);
    function zone(v, C) { var y = ctx.py(v) * d; if (!ecrOk(y) || !ecrOk(y0)) return; c.fillStyle = rgba(C, pal.dark ? 0.13 : 0.09); c.fillRect(0, Math.min(y, y0), w, Math.abs(y - y0)); }
    zone(tp, pal.riseC); zone(sl, pal.fallC);
  }
  // Resting volume beside the price axis: bids and asks as bars growing from the axis, each as high as its price step,
  // or gathered into rows of two pixels where the steps are finer.
  var dBid = new Float64Array(0), dAsk = dBid;
  function drawDepth(c, p, L, pal, d) {
    if (!depth.bids.length && !depth.asks.length) return;
    var gap = Math.abs(ctx.py(mark()) - ctx.py(mark() + I.tick)), rh = Math.max(2, ecrOk(gap) ? gap : 2), n = Math.ceil(p.h / rh) + 1, k, max = 0, wide = Math.min(110, L.plotW * 0.16);
    if (dBid.length < n) { dBid = new Float64Array(n * 2); dAsk = new Float64Array(n * 2); } else { dBid.fill(0, 0, n); dAsk.fill(0, 0, n); }
    function gather(list, into) {
      for (var i = 0; i < list.length; i++) {
        var y = ctx.py(list[i][0]);
        if (!(y >= p.top && y < p.top + p.h)) continue;
        var r = Math.floor((y - p.top) / rh + 0.5);
        if (r >= n) r = n - 1;
        into[r] += list[i][1];
        if (into[r] > max) max = into[r];
      }
    }
    gather(depth.bids, dBid); gather(depth.asks, dAsk);
    if (!(max > 0)) return;
    var a = pal.dark ? 0.34 : 0.26, x1 = Math.round(L.plotW * d), h = Math.max(1, Math.round(rh * d) - (rh >= 3 ? Math.max(1, Math.round(d)) : 0));
    for (var s = 0; s < 2; s++) {
      var A = s ? dAsk : dBid;
      c.fillStyle = rgba(s ? pal.fallC : pal.riseC, a);
      for (k = 0; k < n; k++) if (A[k] > 0) { var bw = Math.max(d, Math.round(A[k] / max * wide * d)); c.fillRect(x1 - bw, Math.round((p.top + k * rh) * d - h / 2), bw, h); }
    }
  }
  // The labels drawn into a saved picture, where the page's elements cannot be.
  function picture(c, p, L, d) {
    for (var k in pills) {
      var P = pills[k];
      if (!ecrOk(P.y) || P.k === "draft") continue;
      var parts = [P.name.textContent, P.qty.textContent, P.pl.textContent].filter(function (s) { return s; }), s = parts.join("  "), w = ctx.textW(s, 11, 600) + 14, x = L.plotW - ECR_PILL.gutter - w, C = sideC(P.l), solid = P.k === "pos";
      c.fillStyle = solid ? rgba(C, 1) : ctx.pal().bg; c.fillRect(x * d, (P.y - 10) * d, w * d, 20 * d);
      c.strokeStyle = rgba(C, 1); c.lineWidth = ctx.lw1(); c.strokeRect(Math.round(x * d) + 0.5, Math.round((P.y - 10) * d) + 0.5, Math.round(w * d), Math.round(20 * d));
      c.font = ctx.font(11, 600); c.textAlign = "left"; c.textBaseline = "middle"; c.fillStyle = solid ? ecTextOn(C) : rgba(C, 1);
      c.fillText(s, (x + 7) * d, P.y * d);
    }
  }
  function tagList(p, list) {
    if (!p.price) return;
    for (var k = 0; k < lines.length; k++) {
      var l = lines[k], y = ctx.py(l.price), C = l.state === "rejected" ? ctx.pal().mutedC : sideC(l);
      if (l.k === "draft" || !ecrOk(y) || y < p.top || y > p.top + p.h) continue;
      list.push({ y: y, text: price(l.price), bg: rgba(C, 1), fg: ecTextOn(C) });
    }
  }

  // ---- fills on the chart ----
  // Each fill is a small triangle whose tip is at its price: under it pointing up for a buy, over it pointing down for a
  // sell; fills that would lie on one another share one with their number. A dotted line joins an entry to its exit, in
  // the colour of the result.
  var xAt = [], xSig = "";
  function indexFills() {
    var D = ctx.D(), sig = execV + "|" + D.n + "|" + (D.n ? D.t[D.n - 1] : 0);
    if (sig === xSig && xAt.D === D) return;
    xSig = sig; xAt = []; xAt.D = D;
    for (var k = 0; k < execs.length; k++) {
      var i = mine(execs[k]) ? ecrBarAt(D.t, D.n, execs[k].t) : -1;
      if (i === D.n - 1 && execs[k].t > D.t[i] + D.step * 1.5) i = -1;
      if (execs[k].t >= ctx.replayNext()) i = -1; // R8-faults
      execs[k].i = i; xAt.push(i);
    }
  }
  function paintFills(p, c) {
    boxes = [];
    if (!p.price || !execs.length || opt.fills === false) return;
    indexFills();
    var L = ctx.L(), pal = ctx.pal(), d = L.dpr, k, s = 6;
    c.save();
    for (k = 0; k < pairs.length; k++) {
      var a = pairs[k].a, b = pairs[k].b;
      if (a.i < 0 || b.i < 0 || b.i < L.i0 || a.i > L.i1) continue;
      c.beginPath(); c.moveTo(ctx.X(a.i) * d, ctx.py(a.price) * d); c.lineTo(ctx.X(b.i) * d, ctx.py(b.price) * d);
      if (c.setLineDash) c.setLineDash([2 * d, 3 * d]);
      c.strokeStyle = rgba(pairs[k].profit >= 0 ? pal.riseC : pal.fallC, 0.95); c.lineWidth = 1.5 * d; c.stroke();
    }
    if (c.setLineDash) c.setLineDash([]);
    var last = {};
    for (k = 0; k < execs.length; k++) {
      var e = execs[k];
      if (e.i < L.i0 || e.i > L.i1 || e.i < 0) continue;
      var x = ctx.X(e.i), y = ctx.py(e.price), was = last[e.dir];
      if (!ecrOk(y)) continue;
      if (was && Math.abs(was.x - x) < 7 && Math.abs(was.y - y) < 7) { was.list.push(e); continue; }
      boxes.push(last[e.dir] = { x: x, y: y, dir: e.dir, list: [e] });
    }
    for (k = 0; k < boxes.length; k++) {
      var B = boxes[k], C = B.dir > 0 ? pal.riseC : pal.fallC, y1 = B.y + B.dir * 10;
      c.beginPath(); c.moveTo(B.x * d, B.y * d); c.lineTo((B.x + s) * d, y1 * d); c.lineTo((B.x - s) * d, y1 * d); c.closePath();
      c.lineWidth = 3 * d; c.lineJoin = "round"; c.strokeStyle = pal.bg; c.stroke();
      c.fillStyle = rgba(C, 1); c.fill();
      B.cy = B.y + B.dir * 6;
      if (B.list.length > 1) { c.font = ctx.font(10, 700); c.textAlign = "center"; c.textBaseline = B.dir > 0 ? "top" : "bottom"; ctx.halo(c, ecFmtNum(B.list.length, 0, loc()), B.x * d, (y1 + B.dir * 2) * d, rgba(C, 1)); }
    }
    c.restore();
  }
  function fillAt(pt, r) { var best = null, bd = r * r; for (var k = 0; k < boxes.length; k++) { var dx = boxes[k].x - pt.x, dy = boxes[k].cy - pt.y, q = dx * dx + dy * dy; if (q <= bd) { bd = q; best = boxes[k]; } } return best; }
  function fillText(e) { return fill(W().tdFillSay, { side: e.dir > 0 ? W().tdBought : W().tdSold, quantity: qty(e.quantity), price: price(e.price) }); }
  function when(t) { return ctx.dateText(t, ctx.intraday() ? "shortT" : "short"); }
  function profitFill(e) { if (ecrOk(e.profit)) return e.profit; var s = 0, any = false; for (var k = 0; k < pairs.length; k++) if (pairs[k].b === e) { s += pairs[k].profit; any = true; } return any ? s : NaN; }
  function showFill(B) {
    if (B === hotX) return;
    hotX = B;
    ctx.want();
    xtip.hidden = !B;
    if (!B) return;
    while (xtip.firstChild) xtip.removeChild(xtip.firstChild);
    for (var k = 0; k < B.list.length && k < 5; k++) {
      var e = B.list[k], pr = profitFill(e);
      mk("div", "ecr-x1 " + (e.dir > 0 ? "ecr-up" : "ecr-down"), xtip).textContent = (e.dir > 0 ? "\u25b2 " : "\u25bc ") + (e.dir > 0 ? W().tdBought : W().tdSold) + " " + qty(e.quantity);
      row(W().tdPrice, price(e.price));
      row(W().tdTime, when(e.t));
      if (ecrOk(pr)) row(W().tdProfit, money(pr, true), pr);
    }
    if (B.list.length > 5) mk("div", "ecr-x2", xtip).textContent = fill(W().tdOffN, { count: ecFmtNum(B.list.length - 5, 0, loc()) });
    function row(a, b, v) { var r = mk("div", "ecr-x2", xtip); mk("span", "", r).textContent = a; mk("b", v > 0 ? "ecr-up" : v < 0 ? "ecr-down" : "", r).textContent = b; }
    var L = ctx.L(), w = xtip.offsetWidth || 160, h = xtip.offsetHeight || 80, x = B.x + 14;
    if (x + w > L.plotW - 4) x = B.x - 14 - w;
    xtip.style.left = Math.round(Math.max(4, x)) + "px";
    xtip.style.top = Math.round(ecrClamp(B.cy - h / 2, 4, Math.max(4, L.timeTop - h - 4))) + "px";
  }
  // The line under a mouse pointer that can be taken hold of, away from its pill.
  function lineNear(pt, z) {
    if (!z || z.k !== "plot" || !z.p.price) return null;
    var best = null, bd = 5;
    for (var k = 0; k < lines.length; k++) { var q = Math.abs(ctx.py(lines[k].price) - pt.y); if (q <= bd && canMove(lines[k])) { bd = q; best = lines[k]; } }
    return best;
  }

  // ======================================================================================================================
  // 7. Placing orders: messages, the confirmation, the bar, the menu at a price, the ticket
  // ======================================================================================================================

  // ---- messages over the chart ----
  // Good news goes by itself after a few seconds; bad news stays until it is dismissed, and is read out at once.
  var toasts = mk("div", "ecr-toasts", stage);
  on(toasts, "pointerdown", stop);
  function toast(text, bad) {
    if (dead || !text) return;
    var same = toasts.lastChild;
    if (same && same.ecrText === text && toasts.childNodes.length) toasts.removeChild(same);
    while (toasts.childNodes.length > 2) toasts.removeChild(toasts.firstChild);
    var t = mk("div", "ecr-toast" + (bad ? " ecr-bad" : ""), null);
    t.ecrText = text;
    if (bad) attr(t, "role", "alert"); else ctx.announce(text);
    mk("span", "ecr-toast-i", t).textContent = bad ? "!" : "\u2713";
    mk("span", "ecr-toast-t", t).textContent = text;
    function off() { if (t.parentNode) t.parentNode.removeChild(t); }
    if (bad) { var x = mk("button", "ecr-b ecr-b-x", t); x.type = "button"; x.textContent = "\u00d7"; attr(x, "aria-label", W().tdDismiss); on(x, "click", off); }
    else ctx.later(off, 3500);
    toasts.appendChild(t);
  }

  // ---- the confirmation ----
  // spec: { title (or a function that gives it), yes (the button's words), cls, rows() -> [[label, text, sign?]], note,
  // warn() -> [text], bad() -> text, over() -> whether what it asks about is gone, run() }. The button waits opt.guard ms, so that the second press of a double click does not land on it, and works
  // once. The figures follow the market while it is open.
  var box = null;
  function ask(spec) {
    unask(false);
    if (spec.over && spec.over()) { toast(W().tdLost, true); return; }
    var back = mk("div", "ecr-back", root), dlg = mk("div", "ecr-ask" + (spec.cls ? " " + spec.cls : ""), back), from = doc.activeElement, shown = now();
    attr(dlg, "role", "alertdialog"); attr(dlg, "aria-modal", "true");
    var h = mk("p", "ecr-ask-t", dlg), body = mk("div", "ecr-ask-b", dlg), acts = mk("div", "ecr-ask-a", dlg), no = mk("button", "ecr-do", acts), yes = mk("button", "ecr-do ecr-main", acts);
    h.id = uid + "-at"; body.id = uid + "-ab";
    attr(dlg, "aria-labelledby", h.id); attr(dlg, "aria-describedby", body.id);
    yes.type = no.type = "button";
    yes.textContent = spec.yes; no.textContent = W().tdBack;
    var sig = "";
    function live() {
      if (spec.over && spec.over()) { unask(true); toast(W().tdLost, true); return; }
      put(h, typeof spec.title === "function" ? spec.title() : spec.title);
      var rows = spec.rows ? spec.rows() : [], warn = spec.warn ? spec.warn() : [], bad = spec.bad ? spec.bad() : "", k;
      if (isStale()) warn = warn.concat(fill(W().tdStale, { n: staleFor() }));
      if (!conn) bad = W().tdOffSay;
      var s = JSON.stringify([rows, warn, bad]);
      if (s === sig) return;
      sig = s;
      while (body.firstChild) body.removeChild(body.firstChild);
      if (rows.length) { var dl = mk("dl", "ecr-dl", body); for (k = 0; k < rows.length; k++) { mk("dt", "", dl).textContent = rows[k][0]; mk("dd", rows[k][2] > 0 ? "ecr-up" : rows[k][2] < 0 ? "ecr-down" : "", dl).textContent = rows[k][1]; } }
      for (k = 0; k < warn.length; k++) mk("p", "ecr-warn", body).textContent = warn[k];
      if (bad) mk("p", "ecr-err", body).textContent = bad;
      if (spec.note) mk("p", "ecr-note", body).textContent = spec.note;
      yes.disabled = !!bad;
    }
    live();
    on(yes, "click", function () { if (now() - shown < opt.guard || yes.disabled) return; if (spec.over && spec.over()) { live(); return; } yes.disabled = true; unask(true); spec.run(); });
    on(no, "click", function () { unask(true); });
    on(back, "click", function (e) { if (e.target === back) unask(true); });
    on(back, "keydown", function (e) {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); unask(true); return; }
      if (e.key !== "Tab") return;
      e.preventDefault();
      (doc.activeElement === yes || yes.disabled ? no : yes).focus();
    });
    box = { el: back, live: live, from: from };
    (yes.disabled ? no : yes).focus();
  }
  function unask(giveBack) {
    if (!box) return;
    var b = box;
    box = null;
    if (b.el.parentNode) b.el.parentNode.removeChild(b.el);
    if (giveBack) { if (b.from && b.from.focus && root.contains(b.from) && !b.from.disabled && b.from !== doc.body) b.from.focus({ preventScroll: true }); else ctx.focusStage(); }
  }

  // ---- a new order ----
  // d: { dir, type, quantity, price, stopPrice, trail, trailUnit, takeProfit, stopLoss, tif }. Checked, asked for (unless
  // the business turned that off and nothing is odd about it), then handed to the broker, once.
  function submit(d) {
    var bad = firstBad(d);
    if (bad) { toast(bad, true); return false; }
    if (ops["new"] || now() - placedAt < opt.guard * 2) return false;
    if (!conn) { toast(W().tdOffSay, true); return false; }
    if (!conf.place && !isStale() && !warnings(d).length) { place(d); return true; }
    ask({
      title: orderSay(d), cls: d.dir > 0 ? "ecr-buy" : "ecr-sell", yes: fill(W().tdDo, { order: d.dir > 0 ? W().tdBuy : W().tdSell, quantity: qty(d.quantity) }),
      rows: function () { return orderRows(d); }, warn: function () { return warnings(d); }, bad: function () { return firstBad(d); }, note: d.type === "market" ? W().tdMarketNote : "",
      run: function () { place(d); }
    });
    return true;
  }
  function firstBad(d) { var l = ecrCheck(d, I, Q()); for (var k = 0; k < l.length; k++) if (!l[k].warn) return errText(l[k], d.dir); return ""; }
  function warnings(d) { var l = ecrCheck(d, I, Q()), out = []; for (var k = 0; k < l.length; k++) if (l[k].warn) out.push(errText(l[k], d.dir)); return out; }
  function orderSay(d) {
    var k = kindName(d.dir, d.type), q = d.quantity > 0 ? qty(d.quantity) : "", p = d.type === "limit" ? d.price : d.stopPrice;
    if (d.type === "market") return fill(d.dir > 0 ? W().tdBuyNow : W().tdSellNow, { quantity: q }).replace(/\s+/g, " ");
    return ecrOk(p) ? fill(W().tdWith, { order: k, quantity: q, price: price(p) }) : fill(W().tdDo, { order: k, quantity: q });
  }
  function orderRows(d) {
    var f = ecrFigures(d, I, Q()), out = [], b = balance();
    if (d.type === "market") out.push([W().tdEst, price(f.entry)]);
    if (d.type === "stopLimit") out.push([W().tdLimitPrice, price(d.price)]);
    if (d.type === "trailingStop") out.push([W().tdTrailBy, d.trailUnit === "percent" ? pct(d.trail) : price(d.trail)]);
    if (ecrOk(f.value)) out.push([W().tdValue, money(f.value)]);
    if (ecrOk(ecrNum(d.takeProfit))) out.push([W().tdTP, price(d.takeProfit) + " (" + money(f.reward, true) + ")", 1]);
    if (ecrOk(ecrNum(d.stopLoss))) out.push([W().tdSL, price(d.stopLoss) + " (" + money(-f.risk, true) + ")", -1]);
    if (ecrOk(f.rr)) out.push([W().tdRisk + " / " + W().tdReward, "1:" + ecFmtNum(f.rr, 2, loc())]);
    if (f.risk > 0 && b > 0) out.push([W().tdRisk, fill(W().tdRiskOf, { pct: pct(f.risk / b * 100) })]);
    return out;
  }
  function plainNew(d) {
    var o = { clientId: uid + "-" + now().toString(36) + "-" + (++ecrSeq).toString(36) + Math.floor(Math.random() * 1679616).toString(36), symbol: I.symbol, side: d.dir > 0 ? "buy" : "sell", type: d.type, quantity: d.quantity };
    if (d.type === "limit" || d.type === "stopLimit") o.price = d.price;
    if (d.type === "stop" || d.type === "stopLimit") o.stopPrice = d.stopPrice;
    if (d.type === "trailingStop") { o.trail = d.trail; o.trailUnit = d.trailUnit === "percent" ? "percent" : "price"; }
    if (ecrOk(ecrNum(d.takeProfit))) o.takeProfit = d.takeProfit;
    if (ecrOk(ecrNum(d.stopLoss))) o.stopLoss = d.stopLoss;
    if (d.tif) o.timeInForce = d.tif;
    return o;
  }
  function place(d) {
    var o = plainNew(d), said = orderSay(d);
    placedAt = now();
    ghost = ecrOrder(ecrCopy(ecrCopy({}, o), { id: "new", status: "pending" }));
    var sent = send("place", "new", { order: ecrCopy({}, o) }, function () { return broker.placeOrder(o); }, function (v) { ghost = null; K.tried = false; if (!(v && v.id != null && vers["o:" + v.id])) took(v); if (!refusedIn(v)) toast(fill(W().tdSent, { order: said }), false); if (side === "ticket" && K.mode === "new" && sheet()) openSide(""); }, function (why) { ghost = null; K.refused = why || W().tdRefusedNo; });
    if (!sent) ghost = null;
    want(ECR_F.all);
  }

  // ---- number boxes ----
  // A box with minus and plus buttons; the arrow keys step too, with Shift by ten. set(text) from the program, get() the
  // text; onText(text) as the reader types.
  function stepper(parent, name, id, onText, step) {
    var el = mk("span", "ecr-num", parent), a = mk("button", "ecr-b", el), i = mk("input", "ecr-in", el), b = mk("button", "ecr-b", el);
    a.type = b.type = "button"; i.type = "text";
    attr(i, "inputmode", "decimal"); attr(i, "autocomplete", "off"); attr(i, "spellcheck", "false");
    if (id) i.id = id; else attr(i, "aria-label", name);
    a.textContent = "\u2212"; b.textContent = "+";
    attr(a, "aria-label", W().tdLess + ": " + name); attr(b, "aria-label", W().tdMore + ": " + name);
    a.tabIndex = b.tabIndex = -1;
    function by(n) { var v = step(i.value, n); if (v !== null) { i.value = v; onText(v); } }
    on(a, "click", function () { by(-1); }); on(b, "click", function () { by(1); });
    on(i, "input", function () { onText(i.value); });
    on(i, "keydown", function (e) { var n = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0; if (!n) return; e.preventDefault(); by(n * (e.shiftKey ? 10 : 1)); });
    return { el: el, input: i, less: a, more: b, set: function (s) { if (i.value !== s) i.value = s; } };
  }
  function stepQty(text, n) { var v = ecrParse(text, loc()); if (!ecrOk(v)) v = I.min - (n > 0 ? I.lot * n : 0); v = ecrLot(v + n * I.lot, I); return ecrType(ecrClamp(v, I.min, I.max), I.qdp, loc()); }
  function stepPrice(text, n) { var v = ecrParse(text, loc()); if (!ecrOk(v)) v = mark(); if (!ecrOk(v)) return null; v = ecrTick(v + n * I.tick, I); return !I.negative && v <= 0 ? null : ecrType(v, I.pdp, loc()); }
  // What was typed, as a price or a quantity: one that lies on the tick or the lot but for dust (95.5000001) is that step; any
  // other stays as typed, for the checks to refuse.
  function typedP(s) { var v = ecrParse(s, loc()); return ecrOk(v) && ecrOnStep(v, I.tick) ? ecrTick(v, I) : v; }
  function typedQ(s) { var v = ecrParse(s, loc()); return ecrOk(v) && ecrOnStep(v, I.lot) ? ecrLot(v, I) : v; }
  function newQty() { return typedQ(qtyText); }
  // The quantity of the next order is one figure, shown in the bar, the ticket and the ladder.
  var qtyBoxes = [];
  function setQty(s, by) { qtyText = s; for (var k = 0; k < qtyBoxes.length; k++) if (qtyBoxes[k] !== by) qtyBoxes[k].set(s); want(ECR_F.side | ECR_F.lines); }
  function qtyBox(parent, id) { var b = stepper(parent, W().tdQty, id, function (s) { setQty(s, b); }, stepQty); b.set(qtyText); qtyBoxes.push(b); return b; }

  // ---- the bar above the chart ----
  var row = null, bar = null, B = {};
  function buildBar() {
    if (bar && bar.parentNode) bar.parentNode.removeChild(bar);
    bar = null; B = {}; qtyBoxes = [];
    if (opt.bar === false) return;
    bar = mk("div", "ecr-bar", null);
    root.insertBefore(bar, row);
    attr(bar, "role", "group"); attr(bar, "aria-label", W().tdBar);
    B.acc = mk("span", "ecr-who", bar);
    B.dot = mk("span", "ecr-dot", B.acc); attr(B.dot, "aria-hidden", "true");
    B.name = mk("span", "ecr-who-n", B.acc); B.conn = mk("span", "ecr-who-s", B.acc);
    var t = mk("span", "ecr-trade", bar);
    B.sell = bs("ecr-sell", -1); B.spread = mk("span", "ecr-spread", t); B.spread.title = W().tdSpreadTip; B.buy = bs("ecr-buy", 1);
    function bs(cls, dir) {
      var b = mk("button", "ecr-bs " + cls, t);
      b.type = "button";
      b.w = mk("span", "ecr-bs-w", b); b.p = mk("span", "ecr-bs-p", b);
      put(b.w, dir > 0 ? W().tdBuy : W().tdSell);
      on(b, "click", function () { submit({ dir: dir, type: "market", quantity: newQty() }); });
      return b;
    }
    B.qty = qtyBox(bar, "");
    var g = mk("span", "ecr-open", bar);
    B.ticket = tgl(W().tdTicket, "M3 2.5h10v11H3zM5.5 6h5M5.5 8.5h5M5.5 11h3", function () { side === "ticket" ? openSide("") : openNew({}); });
    B.ladder = opt.ladder === false ? null : tgl(W().tdLadder, "M2.5 3.5h4M2.5 6.5h5.5M9 9.5h4.5M10 12.5h3.5M8 2v12", function () { openSide(side === "ladder" ? "" : "ladder"); });
    B.panel = opt.accountPanel === false ? null : tgl(W().tdAccount, "M2.5 3h11v10h-11zM2.5 9h11M5 11h2", function () { acc.on = !acc.on; buildAcc(); want(ECR_F.bar | ECR_F.acc); });
    function tgl(name, d, fn) { var b = mk("button", "ecr-tgl", g); b.type = "button"; glyph(b, d); mk("span", "ecr-tgl-t", b).textContent = name; attr(b, "aria-label", name); b.title = name; on(b, "click", fn); return b; }
    B.warn = mk("span", "ecr-bar-w", bar);
    attr(B.warn, "role", "status");
  }
  function glyph(parent, d) {
    if (!doc.createElementNS) return;
    var ns = "http://www.w3.org/2000/svg", s = doc.createElementNS(ns, "svg"), p = doc.createElementNS(ns, "path");
    s.setAttribute("viewBox", "0 0 16 16"); s.setAttribute("width", "16"); s.setAttribute("height", "16"); s.setAttribute("aria-hidden", "true"); s.setAttribute("focusable", "false"); s.setAttribute("class", "ec-ico");
    p.setAttribute("d", d); s.appendChild(p); parent.appendChild(s);
  }
  function paintBar() {
    if (!bar) return;
    var q = Q(), a = opt.account || {}, busy = !!ops["new"], old = isStale();
    put(B.name, a.name ? String(a.name) : ""); put(B.conn, conn ? W().tdOn : W().tdOff);
    B.acc.classList[conn ? "remove" : "add"]("ecr-off");
    put(B.sell.p, ecrOk(q.bid) ? price(q.bid) : "\u2013"); put(B.buy.p, ecrOk(q.ask) ? price(q.ask) : "\u2013");
    B.sell.disabled = !conn || busy || !ecrOk(q.bid); B.buy.disabled = !conn || busy || !ecrOk(q.ask);
    B.sell.title = B.buy.title = ecrOk(q.bid) ? "" : W().tdNoQuote;
    var sp = quote.ask - quote.bid;
    put(B.spread, ecrOk(sp) && sp > 0 ? price(ecrTick(sp, I)) : "");
    bar.classList[old ? "add" : "remove"]("ecr-old");
    put(B.warn, !conn ? W().tdOffSay : old ? fill(W().tdStale, { n: staleFor() }) : "");
    attr(B.ticket, "aria-expanded", side === "ticket" ? "true" : "false");
    if (B.ladder) attr(B.ladder, "aria-expanded", side === "ladder" ? "true" : "false");
    if (B.panel) attr(B.panel, "aria-expanded", acc.on ? "true" : "false");
  }

  // ---- the plus button and the menu at a price ----
  // The plus stands beside the price axis on the crosshair's row, under a mouse pointer and, after a long press, under a
  // finger; the chart's own menu (a right click, or the menu key) has the same choices.
  var plus = mk("button", "ecr-plus", stage), menuPrice = NaN;
  plus.type = "button"; plus.textContent = "+"; plus.hidden = true; plus.tabIndex = -1;
  attr(plus, "aria-haspopup", "menu");
  on(plus, "pointerdown", stop);
  on(plus, "click", function (e) { e.stopPropagation(); var L = ctx.L(); menuAt(ecrTick(ctx.priceAt(plus.ecrY), I), L.plotW - 8, plus.ecrY); });
  function hidePlus() { if (!plus.hidden) plus.hidden = true; }
  function plusAt() {
    var c = ctx.cross(), p = ctx.panes()[0], show = opt.plus !== false && c.on && c.src !== "key" && c.pane && c.pane === p && ecrOk(c.y) && !E && !ctx.replayOn() && conn;
    if (!show) { hidePlus(); return; }
    plus.ecrY = c.y;
    plus.hidden = false;
    plus.style.right = ctx.L().W - ctx.L().plotW + 4 + "px";
    plus.style.transform = "translateY(" + Math.round(c.y) + "px) translateY(-50%)";
    var name = fill(W().tdPlus, { price: price(ecrTick(ctx.priceAt(c.y), I)) });
    if (plus.title !== name) { plus.title = name; attr(plus, "aria-label", name); }
  }
  function menuAt(v, x, y) {
    if (!ecrOk(v) || !I.negative && v <= 0 || !conn || ctx.replayOn()) return;
    menuPrice = v;
    var made = null;
    ctx.closeMenu(false);
    ctx.toggleMenu(plus, function () {
      made = mk("div", "ecr-menu", null);
      attr(made, "role", "menu"); attr(made, "aria-label", fill(W().tdPlus, { price: price(v) }));
      var q = Q(), n = newQty();
      one(1); one(-1);
      function one(dir) {
        var t = ecrTypeAt(dir, v, q), b = ctx.menuItem(made, "", null, function () { ctx.closeMenu(false); var d = { dir: dir, type: t, quantity: n }; d[t === "limit" ? "price" : "stopPrice"] = v; if (!submit(d) && !ops["new"]) openNew(d); }, "menuitem");
        b.className += dir > 0 ? " ecr-buy" : " ecr-sell";
        mk("span", "ecr-ar", b).textContent = dir > 0 ? "\u25b2" : "\u25bc";
        mk("span", "", b).textContent = ecrOk(n) ? fill(W().tdWith, { order: kindName(dir, t), quantity: qty(n), price: price(v) }) : fill(W().tdAt, { order: kindName(dir, t), price: price(v) });
      }
      ctx.menuItem(made, W().tdHere, null, function () { ctx.closeMenu(false); openNew({ dir: 1, type: ecrTypeAt(1, v, q), price: v, stopPrice: v }); }, "menuitem");
      return made;
    });
    if (!made || narrow()) return;
    // Where the pointer is, kept inside the chart.
    var a = root.getBoundingClientRect(), b = stage.getBoundingClientRect(), w = made.offsetWidth || 220, h = made.offsetHeight || 110;
    made.style.left = Math.round(ecrClamp(b.left - a.left + x - (x > ctx.L().plotW - w ? w : 0), 4, Math.max(4, a.width - w - 4))) + "px";
    made.style.top = Math.round(Math.max(4, b.top - a.top + (y + h + 6 > ctx.L().H ? y - h - 6 : y + 6))) + "px";
  }
  listen(stage, "contextmenu", function (e) {
    var c = ctx.cross(), D = ctx.D();
    if (opt.menu === false || !D.n || e.defaultPrevented || c.on && c.src === "touch" || e.pointerType === "touch") return;
    var byKey2 = e.button !== 2 && !(e.clientX || e.clientY) || c.on && c.src === "key", pt = ctx.local(e), z = ctx.zoneAt(pt);
    if (byKey2) { var v = c.on && c.i >= 0 ? D.c[c.i] : ctx.lastClose(); pt = { x: ctx.L().plotW / 2, y: ctx.py(v) }; }
    else if (!z || !z.p || !z.p.price) return;
    e.preventDefault();
    menuAt(ecrTick(ctx.priceAt(pt.y), I), pt.x, pt.y);
  });

  // ---- the side panel: beside the chart where there is room, a sheet along the bottom of the screen on a phone ----
  var aside = null, side = "", scrim = null, sideFrom = null, S = {};
  function sheet() { var w = root.clientWidth || ctx.L().W; return w > 0 && w < 760; }
  function openSide(what, keep) {
    var was = side, had = aside && aside.contains(doc.activeElement);
    if (was === "" && what) sideFrom = doc.activeElement;
    dropSide();
    side = what;
    if (what) {
      var sh = sheet();
      if (sh) { scrim = mk("div", "ec-scrim", root); on(scrim, "click", function () { openSide(""); }); }
      aside = mk("div", "ecr-side" + (sh ? " ecr-sheet" : ""), sh ? root : row);
      var inner = S.inner = mk("div", "ecr-side-i", aside), head = mk("div", "ecr-side-h", inner), ti = mk("div", "ecr-side-t", head), x = mk("button", "ecr-b ecr-b-x", head);
      ti.id = uid + "-st"; attr(ti, "role", "heading"); attr(ti, "aria-level", "3"); attr(aside, "role", "region"); attr(aside, "aria-labelledby", ti.id);
      x.type = "button"; if (ctx.icons && ctx.icons.close) ctx.icon("close", x); else x.textContent = "\u00d7"; attr(x, "aria-label", W().tdDismiss);
      on(x, "click", function () { openSide(""); });
      on(aside, "keydown", function (e) { if (e.key === "Escape" && !box) { e.preventDefault(); e.stopPropagation(); openSide(""); } });
      S.title = ti;
      S.body = mk("div", "ecr-side-b", inner);
      S.foot = mk("div", "ecr-side-f", inner);
      if (what === "ticket") buildTicket(); else buildLadder();
      if (!keep) focusFirst();
    } else if ((had || was) && sideFrom && sideFrom.focus && root.contains(sideFrom)) sideFrom.focus({ preventScroll: true });
    else if (had) ctx.focusStage();
    if ((was === "") !== (what === "")) ctx.relayout();
    want(ECR_F.lines | ECR_F.bar | ECR_F.side);
  }
  function dropSide() {
    if (aside && aside.parentNode) aside.parentNode.removeChild(aside);
    if (scrim && scrim.parentNode) scrim.parentNode.removeChild(scrim);
    qtyBoxes = B.qty ? [B.qty] : [];
    if (S.ro) S.ro.disconnect();
    aside = scrim = null; S = {};
  }
  function focusFirst() { var f = S.first || (side === "ladder" ? S.grid : null); if (f && f.focus) { f.focus({ preventScroll: true }); if (f.select) f.select(); } }
  function paintSide() { if (side === "ticket") paintTicket(); else if (side === "ladder") paintLadder(); }

  // ---- the ticket ----
  // K: what the reader has written. mode "new" (a new order), "order" (a working order changed) or "position" (its target
  // and stop, or a part closed). txt holds the boxes' texts, on the check boxes, held the prices that a target's and a stop's
  // text stands for after a change of unit or a drag.
  var K = { mode: "new", id: "", dir: 1, type: "limit", txt: {}, on: { tp: false, sl: false, risk: false }, unit: "price", trailUnit: "price", riskUnit: "money", tif: "", held: {}, tried: false, refused: "" };
  function openNew(d) {
    var had = K.mode === "new", old = K;
    K = { mode: "new", id: "", dir: old.dir, type: old.type, txt: had ? old.txt : {}, on: had ? old.on : { tp: false, sl: false, risk: false }, unit: old.unit, trailUnit: old.trailUnit, riskUnit: old.riskUnit, tif: old.tif, held: had ? old.held : {}, tried: false, refused: "" };
    if (types().indexOf(K.type) < 0) K.type = types()[0];
    if (d.dir) K.dir = ecrSide(d.dir) < 0 || d.dir < 0 ? -1 : 1;
    if (d.type && types().indexOf(ecrKind(d.type)) >= 0) K.type = ecrKind(d.type);
    if (ecrOk(d.price)) K.txt.price = ptxt(d.price);
    if (ecrOk(d.stopPrice)) K.txt.stop = ptxt(d.stopPrice);
    if (d.quantity > 0) setQty(ecrType(ecrLot(d.quantity, I), I.qdp, loc()));
    if (ecrOk(d.takeProfit)) { K.on.tp = true; K.unit = "price"; K.txt.tp = ptxt(d.takeProfit); }
    if (ecrOk(d.stopLoss)) { K.on.sl = true; K.unit = "price"; K.txt.sl = ptxt(d.stopLoss); }
    startPrices();
    openSide("ticket");
  }
  function ptxt(v) { return ecrType(ecrTick(v, I), I.pdp, loc()); }
  function types() { return opt.orderTypes && opt.orderTypes.length ? opt.orderTypes : ECR_TYPES; }
  // Boxes still empty start at the market: a limit at the side's own price, a stop 0.5% past it.
  function startPrices() {
    var q = Q(), m = mark(), side1 = K.dir > 0 ? q.bid : q.ask;
    if (!ecrOk(m)) return;
    if (!K.txt.price) K.txt.price = ptxt(ecrPick(side1, m));
    if (!K.txt.stop) K.txt.stop = ptxt(m + K.dir * Math.max(I.tick * 10, Math.abs(m) * 0.005));
    if (!K.txt.trail) K.txt.trail = K.trailUnit === "percent" ? ecrType(1, 1, loc()) : ptxt(Math.max(I.tick * 10, Math.abs(m) * 0.01));
  }
  function openEdit(mode, x, field, digit) {
    var o = mode === "order" ? x : null, p = mode === "position" ? x : null, tp = p ? lineFor({ p: p }, "tp") : null, sl = p ? lineFor({ p: p }, "sl") : null;
    K = { mode: mode, id: x.id, dir: x.dir, type: o ? o.type : "market", txt: {}, on: { tp: false, sl: false, risk: false }, unit: "price", trailUnit: o ? o.trailUnit : "price", riskUnit: K.riskUnit, tif: K.tif, held: {}, tried: false, refused: "" };
    var a = o ? o.takeProfit : tp ? tp.price : NaN, b = o ? o.stopLoss : sl ? sl.price : NaN;
    if (o) { K.txt.price = ptxt(o.price); K.txt.stop = ptxt(o.stopPrice); K.txt.trail = ecrType(o.trail, o.trailUnit === "percent" ? 2 : I.pdp, loc()); K.txt.qty = ecrType(o.quantity, I.qdp, loc()); }
    else K.txt.qty = ecrType(p.quantity, I.qdp, loc());
    if (ecrOk(a)) { K.on.tp = true; K.txt.tp = ptxt(a); }
    if (ecrOk(b)) { K.on.sl = true; K.txt.sl = ptxt(b); }
    openSide("ticket", true);
    var f = S.f[field === "takeProfit" || field === "tp" ? "tp" : field === "stopLoss" || field === "sl" ? "sl" : field === "price" ? "price" : field === "stopPrice" ? "stop" : field === "trail" ? "trail" : o ? "price" : "tp"] || S.first;
    if (f && f.input) f = f.input;
    if (f && f.disabled) f = S.first;
    if (f && f.focus) { f.focus({ preventScroll: true }); if (digit && f.type === "text") { f.value = digit; for (var k in S.f) if (S.f[k].input === f) K.txt[k] = digit; want(ECR_F.side); } else if (f.select) f.select(); }
  }
  // What the ticket says now: { d: the order, errs: { box: text }, warns, fig }.
  function read() {
    var L = loc(), q = Q(), T = K.txt, r = { errs: {}, warns: [], fig: null }, p = K.mode === "position" ? positions[K.id] : null, o = K.mode === "order" ? orders[K.id] : null, k;
    var d = r.d = { dir: K.dir, type: K.type, quantity: K.mode === "new" ? newQty() : typedQ(T.qty), price: NaN, stopPrice: NaN, trail: NaN, trailUnit: K.trailUnit, tif: K.tif };
    if (K.type === "limit" || K.type === "stopLimit") d.price = typedP(T.price);
    if (K.type === "stop" || K.type === "stopLimit") d.stopPrice = typedP(T.stop);
    if (K.type === "trailingStop") d.trail = K.trailUnit === "percent" ? ecrParse(T.trail, L) : typedP(T.trail);
    var entry = p ? p.avgPrice : ecrEntry(d, q), n = d.quantity, unit = K.unit;
    // A target or a stop whose box was only written anew in another unit is still the price it was: "15.79" percent is not quite it.
    function level(f) { var h = K.held[f], m = p ? p.quantity : n; return h && h.txt === T[f] && h.unit === unit && h.entry === entry && (h.qty === m || unit !== "money") ? h.price : ecrBracket(f, unit === "price" ? typedP(T[f]) : ecrParse(T[f], L), unit, entry, K.dir, m, I); }
    if (K.on.sl) d.stopLoss = level("sl");
    if (K.on.risk && K.mode === "new") {
      var risk = ecrParse(T.risk, L), b = balance();
      if (K.riskUnit === "pct") risk = risk * b / 100;
      if (!K.on.sl) r.errs.sl = W().teRiskStop;
      else if (!(risk > 0)) r.errs.risk = W().teRisk;
      else if (ecrOk(d.stopLoss) && ecrOk(entry) && (entry - d.stopLoss) * K.dir > 0) {
        n = d.quantity = ecrSize(risk, entry, d.stopLoss, I);
        if (n === 0) r.errs.risk = fill(W().teSmall, { n: qty(I.min) });
        else { r.sized = ecrType(n, I.qdp, L); }
      } else d.quantity = NaN;
    }
    if (K.on.tp) d.takeProfit = level("tp");
    if (p) {
      // A position's target and stop are checked against the market: they would fill at once on the wrong side of it.
      two("tp", d.takeProfit); two("sl", d.stopLoss);
      if (!(n > 0)) r.errs.qty = W().teQty; else if (n > p.quantity + 1e-12) r.errs.qty = fill(W().teMax, { n: qty(p.quantity) }); else if (!ecrOnStep(n, I.lot)) r.errs.qty = fill(W().teLot, { n: qnum(I.lot) });
      r.fig = ecrFigures({ dir: p.dir, type: "limit", price: p.avgPrice, quantity: p.quantity, takeProfit: d.takeProfit, stopLoss: d.stopLoss }, I, q);
      return r;
    }
    function two(f, v) {
      if (!K.on[f]) return;
      var w = ecrOk(v) ? ecrWrongSide(f, v, p.dir, closeRef(p.dir)) : null;
      if (!ecrOk(v) || !I.negative && v <= 0) r.errs[f] = W().tePrice; else if (!ecrOnStep(v, I.tick)) r.errs[f] = fill(W().teTick, { n: price(I.tick) }); else if (w) r.errs[f] = errText(w);
    }
    var c = ecrCheck(d, I, q), F = { quantity: "qty", price: "price", stopPrice: "stop", trail: "trail", takeProfit: "tp", stopLoss: "sl", market: "market" };
    if (K.on.tp && !ecrOk(d.takeProfit)) r.errs.tp = W().tePrice;
    if (K.on.sl && !ecrOk(d.stopLoss) && !r.errs.sl) r.errs.sl = W().tePrice;
    for (k = 0; k < c.length; k++) {
      if (c[k].warn) r.warns.push(errText(c[k], K.dir));
      else if (!r.errs[F[c[k].f]] && !(F[c[k].f] === "qty" && K.on.risk)) r.errs[F[c[k].f]] = errText(c[k], K.dir);
    }
    // A stop that is left where it is can be past the market: a stop limit that was set off and waits for its limit.
    if (o && !o.role && o.type === "stopLimit" && ecrOk(o.stopPrice) && d.stopPrice === asPrice(o.stopPrice)) for (k = 0; k < c.length; k++) if (c[k].f === "stopPrice" && c[k].v.what) delete r.errs.stop;
    // A distance to trail by is a price too. One that the broker set between two ticks stays as it is until it is changed.
    if (K.type === "trailingStop" && K.trailUnit !== "percent" && d.trail > 0 && !ecrOnStep(d.trail, I.tick) && !(o && ecrOk(o.trail) && d.trail === asTrail(o.trail))) r.errs.trail = fill(W().teTick, { n: price(I.tick) });
    // An order that closes a position is judged as a drag of its line judges it (judge()), not as an entry: its price is a
    // price on the tick, and on its own side of the market.
    if (o && o.role) {
      var kind = o.role === "takeProfit" ? "tp" : "sl", at = mainField(o), box1 = F[at], w = at === "price" || at === "stopPrice" ? ecrWrongSide(kind, d[at], -o.dir, closeRef(-o.dir, o)) : null;
      r.warns = [];
      // Nor do the smallest and the largest order count, up to the size it has or its position has.
      var most = Math.max(o.quantity, positions[o.positionId] ? positions[o.positionId].quantity : 0);
      for (k = 0; k < c.length; k++) {
        if (c[k].f === "stopPrice" && c[k].v.what) delete r.errs.stop;
        if ((c[k].k === "teMin" || c[k].k === "teMax") && n <= most + 1e-12 && ecrOnStep(n, I.lot)) delete r.errs.qty;
      }
      if (w && !r.errs[box1]) r.errs[box1] = errText(w);
    }
    r.fig = ecrFigures(d, I, q);
    return r;
  }
  // The ticket's own lines on the chart: its price, target and stop, dotted, which can be dragged to fill the boxes.
  function draftLines(add) {
    if (side !== "ticket" || K.mode !== "new" || sheet()) return;
    var r = read(), d = r.d, b = { entry: r.fig.entry, dir: d.dir, qty: d.quantity }, T = K.txt;
    function set(f) { return function (v) { if (f === "tp" || f === "sl") { var x = read().d; hold(f, v, ecrEntry(x, Q()), x.quantity); } else T[f] = ptxt(v); want(ECR_F.side | ECR_F.lines); }; }
    var nm = kindName(d.dir, d.type);
    if (d.type === "limit" || d.type === "stopLimit") add("d:price", "draft", { of: "price", name: d.type === "limit" ? nm : W().tdLeg, dir: d.dir, price: d.price, qty: d.quantity, move: true, basis: b, set: set("price"), drop: shut });
    if (d.type === "stop" || d.type === "stopLimit") add("d:stop", "draft", { of: "price", name: nm, dir: d.dir, price: d.stopPrice, qty: d.quantity, move: true, basis: b, set: set("stop"), drop: shut });
    if (K.on.tp) add("d:tp", "draft", { of: "tp", draftOf: 1, name: W().tdTPs, dir: -d.dir, price: d.takeProfit, qty: d.quantity, move: true, basis: b, set: set("tp"), drop: drop("tp") });
    if (K.on.sl) add("d:sl", "draft", { of: "sl", draftOf: 1, name: W().tdSLs, dir: -d.dir, price: d.stopLoss, qty: d.quantity, move: true, basis: b, set: set("sl"), drop: drop("sl") });
    function shut() { openSide(""); }
    function drop(f) { return function () { K.on[f] = false; buildTicket(); want(ECR_F.lines | ECR_F.side); }; }
  }
  function unitText(v) { return K.unit === "price" ? ptxt(v) : ecrOk(v) ? K.unit === "ticks" ? String(Math.round(v)) : ecrType(Number(v.toFixed(2)), ecDecimalsOf(Number(v.toFixed(2))), loc()) : ""; }

  function buildTicket() {
    var body = S.body, had = doc.activeElement && S.f ? keyOf(doc.activeElement) : "", k;
    if (!body) return;
    while (body.firstChild) body.removeChild(body.firstChild);
    while (S.foot.firstChild) S.foot.removeChild(S.foot.firstChild);
    qtyBoxes = B.qty ? [B.qty] : [];
    S.f = {}; S.first = null;
    S.title.textContent = K.mode === "new" ? W().tdTicket : K.mode === "order" ? W().tdEditOrder : W().tdEditPos;
    var x = K.mode === "order" ? orders[K.id] : K.mode === "position" ? positions[K.id] : null;
    if (K.mode !== "new" && !x) { openSide(""); return; }
    if (K.mode === "new") {
      var sd = mk("div", "ecr-sides", body);
      S.sell = sideBtn(-1); S.buy = sideBtn(1);
      if (types().length > 1) pickBox("type", W().tdType, types().map(function (t) { return [t, W()["td" + KIND[t]]]; }), K.type, function (v) { K.type = v; startPrices(); buildTicket(); want(ECR_F.lines | ECR_F.side); });
    } else S.about = mk("p", "ecr-about", body);
    function sideBtn(dir) {
      var b = mk("button", "ecr-side-b1 " + (dir > 0 ? "ecr-buy" : "ecr-sell"), sd);
      b.type = "button"; b.w = mk("span", "", b); b.p = mk("b", "", b);
      put(b.w, dir > 0 ? W().tdBuy : W().tdSell);
      on(b, "click", function () { if (K.dir === dir) return; flip(dir); });
      return b;
    }
    if (K.mode !== "position") {
      if (K.type === "stop" || K.type === "stopLimit") numBox("stop", W().tdStopPrice, stepPrice);
      if (K.type === "limit" || K.type === "stopLimit") numBox("price", W().tdLimitPrice, stepPrice);
      if (K.type === "trailingStop") { numBox("trail", W().tdTrailBy, function (t, n) { var v = ecrParse(t, loc()), u = K.trailUnit === "percent"; v = (ecrOk(v) ? v : 0) + n * (u ? 0.1 : I.tick); return v > 0 ? u ? ecrType(Number(v.toFixed(2)), 1, loc()) : ptxt(v) : null; }); if (K.mode === "new") unitPick("trail", [["price", W().tdPrice], ["percent", W().tdPercent]], K.trailUnit, function (v) { K.trailUnit = v; K.txt.trail = ""; startPrices(); }); }
      if (K.mode === "new") {
        S.f.qty = field(W().tdQty, "qty"); S.f.qty.num = qtyBox(S.f.qty.box, S.f.qty.id); S.f.qty.input = S.f.qty.num.input;
        if (opt.risk !== false) {
          check("risk", W().tdSize, fromRisk);
          if (K.on.risk) { numBox("risk", W().tdRiskAmt, function (t, n) { var v = ecrParse(t, loc()), s = K.riskUnit === "pct" ? 0.25 : 10; v = Math.max(s, (ecrOk(v) ? v : 0) + n * s); return ecrType(Number(v.toFixed(2)), ecDecimalsOf(Number(v.toFixed(2))), loc()); }); if (balance() > 0) unitPick("risk", [["money", I.currency || W().tdPrice], ["pct", W().tdOfBal]], K.riskUnit, function (v) { K.riskUnit = v; K.txt.risk = v === "pct" ? "1" : ""; }); }
        }
      } else numBox("qty", W().tdQty, stepQty);
    }
    var x2 = K.mode === "order" ? x : null, brackets = opt.brackets !== false && K.type !== "trailingStop" && !(x2 && x2.role) && (K.mode !== "position" || typeof broker.modifyPosition === "function");
    if (brackets) {
      var g = mk("div", "ecr-br", body);
      stopBox("tp", W().tdTP, g); stopBox("sl", W().tdSL, g);
      if (K.on.tp || K.on.sl) {
        var units = [["price", W().tdPrice], ["ticks", W().tdTicks], ["percent", W().tdPercent]];
        // Money needs the quantity, which the risk works out from the stop: not both at once.
        if (!K.on.risk) units.push(["money", I.currency || W().tdRisk]);
        pickBox("unit", W().tdSetBy, units, K.unit, function (v) { setUnit(v); buildTicket(); want(ECR_F.lines | ECR_F.side); });
      }
    }
    if (K.mode === "new" && opt.timeInForce && opt.timeInForce.length) { if (!K.tif) K.tif = tifs()[0][0]; pickBox("tif", W().tdTif, tifs(), K.tif, function (v) { K.tif = v; }); }
    S.dl = mk("dl", "ecr-dl", body);
    // The warnings and the button that sends stay in view under the boxes, however low the panel is.
    S.warn = mk("div", "ecr-warns", S.foot); attr(S.warn, "role", "status");
    S.go = mk("button", "ecr-do ecr-main ecr-go", S.foot); S.go.type = "button";
    on(S.go, "click", pressGo);
    if (K.mode === "order") { S.kill = mk("button", "ecr-do", S.foot); S.kill.type = "button"; S.kill.textContent = x.role === "stopLoss" ? W().tdDropSL : x.role === "takeProfit" ? W().tdDropTP : W().tdCancelOrder; on(S.kill, "click", function () { var c = orders[K.id]; openSide(""); if (c) cancel(c); }); }
    if (K.mode === "position") {
      mk("hr", "ecr-hr", body);
      numBox("qty", W().tdCloseQty, stepQty);
      S.kill = mk("button", "ecr-do ecr-main " + (x.dir > 0 ? "ecr-sell" : "ecr-buy"), body); S.kill.type = "button"; S.kill.textContent = W().tdCloseIt;
      on(S.kill, "click", function () { var r = read(), c = positions[K.id]; K.tried = true; if (r.errs.qty || !c) { want(ECR_F.side); return; } openSide(""); close(c, r.d.quantity); });
      if (typeof broker.reversePosition === "function") { S.rev = mk("button", "ecr-do", body); S.rev.type = "button"; S.rev.textContent = W().tdReverse; on(S.rev, "click", function () { var c = positions[K.id]; openSide(""); if (c) reverse(c); }); }
    }
    if (!brackets && K.mode === "position") S.go.hidden = true;
    paintTicket();
    if (had && S.f[had]) { var f = S.f[had].input; if (f && f.focus) f.focus({ preventScroll: true }); }

    function field(text, id, parent) {
      var w = mk("div", "ecr-f", parent || body), l = mk("label", "", w), b = mk("div", "ecr-f-b", w), e = mk("p", "ecr-err", w), key = uid + "-f" + (++ids);
      l.textContent = text; attr(l, "for", key); e.id = key + "e"; e.hidden = true;
      return { el: w, box: b, err: e, id: key, label: l };
    }
    function numBox(id, text, step, parent) {
      var f = field(text, id, parent);
      f.num = stepper(f.box, text, f.id, function (s) { K.txt[id] = s; K.refused = ""; want(ECR_F.side | ECR_F.lines); }, step);
      f.input = f.num.input;
      f.num.set(K.txt[id] || "");
      S.f[id] = f;
      if (!S.first) S.first = f.input;
      return f;
    }
    function pickBox(id, text, list, v, fn) {
      var f = field(text, id), s = mk("select", "ecr-sel", f.box);
      s.id = f.id;
      for (var j = 0; j < list.length; j++) { var op = mk("option", "", s); op.value = list[j][0]; op.textContent = list[j][1]; }
      s.value = v;
      on(s, "change", function () { fn(s.value); });
      f.input = s; S.f[id] = f;
      return f;
    }
    function unitPick(id, list, v, fn) {
      var s = mk("select", "ecr-sel ecr-unit", S.f[id].box);
      attr(s, "aria-label", S.f[id].label.textContent);
      for (var j = 0; j < list.length; j++) { var op = mk("option", "", s); op.value = list[j][0]; op.textContent = list[j][1]; }
      s.value = v;
      on(s, "change", function () { fn(s.value); buildTicket(); want(ECR_F.lines | ECR_F.side); });
    }
    function check(id, text, fn, parent) {
      var l = mk("label", "ecr-chk", parent || body), i = mk("input", "", l);
      i.type = "checkbox"; i.checked = !!K.on[id];
      mk("span", "", l).textContent = text;
      on(i, "change", function () { K.on[id] = i.checked; if (fn) fn(); buildTicket(); want(ECR_F.lines | ECR_F.side); });
      S.f["c" + id] = { input: i };
      return l;
    }
    function stopBox(id, text, parent) {
      var w = mk("div", "ecr-br-1", parent);
      check(id, text, function () { if (K.on[id]) turn(id, true); }, w);
      if (!K.on[id]) return;
      var f = numBox(id, text, function (t, n) { return K.unit === "price" ? stepPrice(t, n) : stepUnit(t, n); }, w);
      f.label.className = "ec-vh";
      f.hint = mk("span", "ecr-hint", f.el);
    }
  }
  function stepUnit(t, n) { var v = ecrParse(t, loc()), s = K.unit === "ticks" ? 1 : K.unit === "percent" ? 0.1 : 10; v = Math.max(s, (ecrOk(v) ? v : 0) + n * s); return ecrType(Number(v.toFixed(2)), K.unit === "percent" ? 1 : 0, loc()); }
  function tifs() { return (opt.timeInForce || []).map(function (t) { return typeof t === "string" ? [t, t] : [String(t.value), String(t.label || t.value)]; }); }
  function keyOf(node) { for (var k in S.f) if (S.f[k].input === node) return k; return ""; }
  // Turning a target or a stop on fills its box: the stop 1% from the entry, the target 2%.
  function turn(id) {
    K.on[id] = true;
    var r = read(), p = K.mode === "position" ? positions[K.id] : null, e = p ? p.avgPrice : r.fig.entry, far, v;
    if (K.txt[id] || !ecrOk(e)) return;
    far = Math.max(I.tick * 10, Math.abs(e) * (id === "tp" ? 0.02 : 0.01));
    v = e + (id === "tp" ? 1 : -1) * K.dir * far;
    if (p && ecrOk(mark())) v = mark() + (id === "tp" ? 1 : -1) * K.dir * far;
    hold(id, ecrTick(v, I), e, p ? p.quantity : r.d.quantity);
  }
  // The other side: its target and stop change sides of the price with it.
  function flip(dir) {
    var r = read(), e = r.fig.entry, d = r.d, T = K.txt;
    K.dir = dir;
    if (K.unit === "price" && ecrOk(e)) { if (ecrOk(d.takeProfit)) T.tp = ptxt(2 * e - d.takeProfit); if (ecrOk(d.stopLoss)) T.sl = ptxt(2 * e - d.stopLoss); }
    if (K.type === "stop" || K.type === "stopLimit") { var m = mark(); if (ecrOk(d.stopPrice) && ecrOk(m)) { T.stop = ptxt(2 * m - d.stopPrice); if (K.type === "stopLimit" && ecrOk(d.price)) T.price = ptxt(2 * m - d.price); if (K.unit === "price") { if (ecrOk(d.takeProfit)) T.tp = ptxt(2 * m - d.takeProfit); if (ecrOk(d.stopLoss)) T.sl = ptxt(2 * m - d.stopLoss); } } }
    want(ECR_F.side | ECR_F.lines);
  }
  function setUnit(u) {
    var r = read(), p = K.mode === "position" ? positions[K.id] : null, e = p ? p.avgPrice : r.fig.entry, n = p ? p.quantity : r.d.quantity;
    K.unit = u;
    if (ecrOk(r.d.takeProfit)) hold("tp", r.d.takeProfit, e, n);
    if (ecrOk(r.d.stopLoss)) hold("sl", r.d.stopLoss, e, n);
  }
  // "Size from risk" was ticked. Money cannot set the stops then (buildTicket()): stops in money become the prices they stood for
  // at the quantity there was; one that stood for none is left empty.
  function fromRisk() {
    if (!K.on.risk) return;
    if (K.unit === "money") {
      K.on.risk = false;
      var d = read().d;
      setUnit("price");
      if (!ecrOk(d.takeProfit)) K.txt.tp = "";
      if (!ecrOk(d.stopLoss)) K.txt.sl = "";
      K.on.risk = true;
    }
    if (!K.on.sl) turn("sl");
  }
  // Writes a target or a stop at a price into its box, in the box's unit, and keeps the price that the text stands for.
  function hold(f, v, e, n) { K.txt[f] = unitText(ecrBracketOf(f, v, K.unit, e, K.dir, n, I)); K.held[f] = { txt: K.txt[f], unit: K.unit, entry: e, qty: n, price: v }; }
  function anyErr(r, but) { for (var k in r.errs) if (k !== but) return true; return false; }
  function paintTicket() {
    if (!S.f || !S.go) return;
    var x = K.mode === "order" ? orders[K.id] : K.mode === "position" ? positions[K.id] : null;
    if (K.mode !== "new" && !x) { openSide(""); return; }
    var r = read(), q = Q(), k, foc = doc.activeElement, busy = K.mode === "new" ? !!ops["new"] : !!ops[(K.mode === "order" ? "o:" : "p:") + K.id];
    if (S.buy) {
      put(S.sell.p, ecrOk(q.bid) ? price(q.bid) : "\u2013"); put(S.buy.p, ecrOk(q.ask) ? price(q.ask) : "\u2013");
      attr(S.sell, "aria-pressed", K.dir < 0 ? "true" : "false"); attr(S.buy, "aria-pressed", K.dir > 0 ? "true" : "false");
    }
    if (S.about) put(S.about, K.mode === "order" ? fill(W().tdWith, { order: orderName(x), quantity: qty(x.quantity), price: price(mainPrice(x)) }) : sayLine({ p: x }, x.avgPrice));
    for (k in S.f) {
      var f = S.f[k];
      if (!f.num) continue;
      if (k === "qty" && K.mode === "new") { f.input.disabled = f.num.less.disabled = f.num.more.disabled = !!K.on.risk; if (K.on.risk) f.num.set(r.sized || ""); else if (f.input !== foc) f.num.set(qtyText); }
      else if (f.input !== foc) f.num.set(K.txt[k] || "");
      var bad = r.errs[k] || "", show = bad && (K.tried || (f.input.value !== "" && f.input !== foc) || k === "sl" && K.on.risk);
      put(f.err, show ? bad : ""); f.err.hidden = !show;
      attr(f.input, "aria-invalid", show ? "true" : null); attr(f.input, "aria-describedby", show ? f.err.id : null);
      if (f.hint) { var v = k === "tp" ? r.d.takeProfit : r.d.stopLoss, gain = k === "tp" ? r.fig.reward : -r.fig.risk; put(f.hint, bad || !ecrOk(v) ? "" : (K.unit === "price" ? "" : price(v) + "  ") + (ecrOk(gain) && r.d.quantity > 0 ? money(gain, true) : "")); f.hint.className = "ecr-hint" + (gain > 0 ? " ecr-up" : gain < 0 ? " ecr-down" : ""); }
    }
    // The figures.
    while (S.dl.firstChild) S.dl.removeChild(S.dl.firstChild);
    function fig(a, b, c) { mk("dt", "", S.dl).textContent = a; mk("dd", c > 0 ? "ecr-up" : c < 0 ? "ecr-down" : "", S.dl).textContent = b; }
    if (K.mode !== "position") {
      if (K.type === "market") fig(W().tdEst, price(r.fig.entry));
      fig(W().tdValue, ecrOk(r.fig.value) ? money(r.fig.value) : "\u2013");
      if (K.on.sl) fig(W().tdRisk, r.fig.risk > 0 ? money(r.fig.risk) + (balance() > 0 ? " (" + pct(r.fig.risk / balance() * 100) + ")" : "") : "\u2013");
    }
    if (K.on.tp && K.on.sl) fig(W().tdRisk + " / " + W().tdReward, ecrOk(r.fig.rr) ? "1:" + ecFmtNum(r.fig.rr, 2, loc()) : "\u2013");
    S.dl.hidden = !S.dl.firstChild;
    // Warnings, and what the broker said last.
    var w = r.warns.slice(), old = S.warn.textContent, t;
    if (r.errs.market) w.push(r.errs.market);
    if (isStale()) w.push(fill(W().tdStale, { n: staleFor() }));
    if (!conn) w.push(W().tdOffSay);
    if (K.refused) w.push(fill(W().tdRefused, { reason: K.refused }));
    t = w.join("");
    if (t !== old) { while (S.warn.firstChild) S.warn.removeChild(S.warn.firstChild); for (k = 0; k < w.length; k++) mk("p", "ecr-warn", S.warn).textContent = w[k]; }
    S.go.className = "ecr-do ecr-main ecr-go" + (K.mode === "new" ? K.dir > 0 ? " ecr-buy" : " ecr-sell" : "");
    put(S.go, busy ? W().tdPending : K.mode === "new" ? orderSay({ dir: K.dir, type: K.type, quantity: r.d.quantity }).trim() : W().tdSave);
    S.go.disabled = !conn || busy;
    if (S.kill) S.kill.disabled = !conn || busy;
    if (S.rev) S.rev.disabled = !conn || busy;
  }
  function pressGo() {
    var r = read(), k;
    K.tried = true; K.refused = "";
    if (K.mode === "position") delete r.errs.qty;
    if (anyErr(r)) {
      paintTicket();
      for (k in S.f) if (r.errs[k] && S.f[k].input && !S.f[k].input.disabled) { S.f[k].input.focus(); ctx.announce(r.errs[k]); return; }
      return;
    }
    if (K.mode === "new") { submit(r.d); return; }
    if (K.mode === "order") saveOrder(r); else savePos(r);
  }
  // What the reader changed: ch[f] = a, the box's figure now, where it is not b, the broker's, as the box showed it when it opened
  // (as: a price on the tick, a quantity on the lot); null where it was taken away. A figure of the broker's that is off its step
  // is not a change of the reader's.
  function differ(ch, f, a, b, as) { a = ecrNum(a); b = ecrOk(b) ? as(b) : NaN; if (ecrOk(a) ? a !== b : ecrOk(b)) ch[f] = ecrOk(a) ? a : null; }
  function asPrice(v) { return ecrTick(v, I); }
  function asQty(v) { return ecrLot(v, I); }
  function asTrail(v) { return Number(v.toFixed(K.trailUnit === "percent" ? 2 : I.pdp)); }
  function saveOrder(r) {
    var o = orders[K.id], ch = {}, d = r.d;
    if (!o) return;
    if (o.type === "limit" || o.type === "stopLimit") differ(ch, "price", d.price, o.price, asPrice);
    if (o.type === "stop" || o.type === "stopLimit") differ(ch, "stopPrice", d.stopPrice, o.stopPrice, asPrice);
    if (o.type === "trailingStop") differ(ch, "trail", d.trail, o.trail, asTrail);
    differ(ch, "quantity", d.quantity, o.quantity, asQty);
    if (!o.role && o.type !== "trailingStop" && opt.brackets !== false) { differ(ch, "takeProfit", d.takeProfit, o.takeProfit, asPrice); differ(ch, "stopLoss", d.stopLoss, o.stopLoss, asPrice); }
    save(r, ch, o, function () { var c = orders[o.id]; return !!c && (changeOrder(c, ch, fill(W().tdChanged, { order: orderName(c) })), true); });
  }
  function savePos(r) {
    var p = positions[K.id], tp = p ? lineFor({ p: p }, "tp") : null, sl = p ? lineFor({ p: p }, "sl") : null, ch = {};
    if (!p) return;
    differ(ch, "takeProfit", r.d.takeProfit, tp && tp.price, asPrice); differ(ch, "stopLoss", r.d.stopLoss, sl && sl.price, asPrice);
    save(r, ch, p, function () { var c = positions[p.id]; return !!c && (changePos(c, ch, fill(W().tdChanged, { order: posName(c) })), true); });
  }
  // Sends what the ticket changed on x, an order or a position, with go() (false: it is gone), and closes the ticket. A price past
  // the market and an old quote ask first, as when a line is dragged; the ticket stays as it is under the question.
  function save(r, ch, x, go) {
    var k0 = K, keys = Object.keys(ch), pos = K.mode === "position", f = keys[0], now1;
    function shut() { if (K === k0 && side === "ticket") openSide(""); }
    if (!keys.length) { shut(); return; }
    if (!r.warns.length && !isStale()) { shut(); go(); return; }
    var NAME = { price: W().tdLimitPrice, stopPrice: W().tdStopPrice, trail: W().tdTrailBy, quantity: W().tdQty, takeProfit: W().tdTP, stopLoss: W().tdSL };
    // One price moved: the question of a drag. Else the form's name, and what will change under it.
    var one = keys.length === 1 && f !== "quantity" && f !== "trail" && ch[f] !== null, name = f === "price" && x.type === "stopLimit" ? W().tdLeg : f === "takeProfit" || f === "stopLoss" ? NAME[f] : pos ? "" : orderName(x);
    if (one) now1 = pos ? (lineFor({ p: x }, f === "takeProfit" ? "tp" : "sl") || {}).price : x[f];
    ask({
      title: !one ? pos ? W().tdEditPos : W().tdEditOrder : ecrOk(now1) ? fill(W().tdMoveAsk, { order: name, from: price(now1), to: price(ch[f]) }) : fill(W().tdSetAsk, { order: name, price: price(ch[f]) }), yes: W().tdSave,
      rows: function () {
        if (one) return [];
        return [[pos ? sideName(x.dir) : W().tdKind, pos ? qty(x.quantity) : fill(W().tdWith, { order: orderName(x), quantity: qty(x.quantity), price: price(mainPrice(x)) })]].concat(keys.map(function (k) { return [NAME[k], k === "quantity" ? qty(ch[k]) : k === "trail" && x.trailUnit === "percent" ? pct(ch[k]) : price(ch[k])]; }));
      },
      warn: function () { return K === k0 ? read().warns : []; },
      bad: function () { if (K !== k0) return ""; var e = read().errs, k; if (pos) delete e.qty; for (k in e) return e[k]; return ""; },
      run: function () { shut(); if (!go()) toast(W().tdLost, true); }
    });
  }

  // ======================================================================================================================
  // 8. The price ladder
  // ======================================================================================================================
  // A fixed number of rows, whatever the range of prices: scrolling changes what they say. The rows hold still while the
  // pointer or the focus is in the ladder, so that a click never lands on a price that has just moved under it; otherwise
  // they follow the market when it nears an edge.
  var G = { step: 0, top: 0, sel: 0, col: 1, hold: false, free: false, n: 0, map: null, mapStep: 0 };
  var ECR_STEPS = [1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 5000, 10000];
  function rowH() { return coarse() ? 36 : 24; }
  // The step at which the levels handed in take about one row each: the smallest usual one that is not finer than the
  // middle gap between them.
  function autoStep() {
    var a = depth.asks.length > 2 ? depth.asks : depth.bids, gaps = [], k, g;
    for (k = 1; k < a.length; k++) gaps.push(Math.abs(a[k][0] - a[k - 1][0]) / I.tick);
    gaps.sort(function (x, y) { return x - y; });
    g = gaps.length ? gaps[gaps.length >> 1] : 1;
    for (k = 0; k < ECR_STEPS.length; k++) if (ECR_STEPS[k] >= g - 1e-6) return ECR_STEPS[k];
    return ECR_STEPS[ECR_STEPS.length - 1];
  }
  function midRow() { var m = mark(); return ecrOk(m) ? Math.round(m / (I.tick * G.step)) : 0; }
  function rowPrice(r) { return ecrStep(r * G.step * I.tick, I.tick, I.pdp); }
  function buildLadder() {
    var body = S.body, k;
    S.title.textContent = W().tdLadder;
    if (!G.step) G.step = autoStep();
    var tools = mk("div", "ecr-lad-t", body), s = mk("select", "ecr-sel", tools);
    attr(s, "aria-label", W().tdStep); s.title = W().tdStep;
    for (k = 0; k < ECR_STEPS.length; k++) { var op = mk("option", "", s); op.value = String(ECR_STEPS[k]); op.textContent = price(ECR_STEPS[k] * I.tick); }
    if (ECR_STEPS.indexOf(G.step) < 0) { op = mk("option", "", s); op.value = String(G.step); op.textContent = price(G.step * I.tick); }
    s.value = String(G.step);
    on(s, "change", function () { G.step = +s.value; G.map = null; centre(); paintLadder(); });
    var c = mk("button", "ecr-do", tools); c.type = "button"; c.textContent = W().tdCentre;
    on(c, "click", function () { G.free = false; centre(); paintLadder(); });
    var q = mk("div", "ecr-lad-q", body), l = mk("label", "", q);
    l.textContent = W().tdQty;
    var qb = qtyBox(q, uid + "-lq"); attr(l, "for", qb.input.id);
    var g = S.grid = mk("div", "ecr-lad", body), hd = mk("div", "ecr-lad-h", g), names = [W().tdOwn, W().tdBids, W().tdPrice, W().tdAsks];
    attr(g, "role", "grid"); attr(g, "aria-label", W().tdLadder); attr(g, "aria-rowcount", "-1"); g.tabIndex = 0;
    attr(hd, "role", "row");
    for (k = 0; k < 4; k++) { var h = mk("span", "", hd); attr(h, "role", "columnheader"); h.textContent = names[k]; }
    S.rowsEl = mk("div", "ecr-lad-r", g); attr(S.rowsEl, "role", "rowgroup");
    var note = mk("p", "ecr-note", body); note.textContent = W().tdLadHelp; note.id = uid + "-lh"; attr(g, "aria-describedby", note.id);
    S.rows = [];
    fitRows();
    centre();
    G.sel = midRow();
    // The room for the rows changes with the chart: a ladder opened in the same step as the chart is made has little yet.
    // The rows fill the room and never make it, so this does not go round; in the sheet of a phone their number is fixed.
    if (win.ResizeObserver && !sheet()) {
      S.ro = new win.ResizeObserver(function () { if (dead || !S.rowsEl) return; var n = S.rows.length; fitRows(); if (S.rows.length === n) return; if (!G.free) centre(); paintLadder(); });
      S.ro.observe(S.rowsEl);
    }
    on(g, "pointerenter", function () { G.hold = true; });
    on(g, "pointerleave", function () { G.hold = g.contains(doc.activeElement) && G.keys; });
    on(g, "focusout", function () { G.hold = false; G.keys = false; });
    on(g, "wheel", function (e) { e.preventDefault(); G.free = true; G.top -= (e.deltaY > 0 ? 1 : -1) * Math.max(1, Math.min(5, Math.round(Math.abs(e.deltaY) / 40))); paintLadder(); }, { passive: false });
    on(g, "keydown", ladderKey);
    // A finger scrolls the rows, one for each row's height it moves.
    var tch = null;
    on(g, "pointerdown", function (e) { if (e.pointerType === "touch") tch = { y: e.clientY, top: G.top, id: e.pointerId }; });
    on(g, "pointermove", function (e) { if (!tch || tch.id !== e.pointerId) return; var n = Math.round((e.clientY - tch.y) / rowH()); if (n) tch.moved = true; if (tch.moved && G.top !== tch.top + n) { G.free = true; G.top = tch.top + n; paintLadder(); } });
    on(g, "click", function (e) {
      if (tch && tch.moved) { tch = null; return; }
      var r = e.target;
      while (r && r !== g && r.ecrCell === undefined) r = r.parentNode;
      if (!r || r === g) return;
      if (r.ecrCell === "own") { ownPress(S.rows[r.ecrRow].r); return; }
      if (r.ecrCell === 2) return;
      G.sel = S.rows[r.ecrRow].r; G.col = r.ecrCell;
      ladderPlace();
    });
  }
  function fitRows() {
    var h = S.rowsEl.clientHeight, n = ecrClamp(Math.floor((h > 60 ? h : rowH() * (sheet() ? 11 : 15)) / rowH()), 7, 60);
    if (sheet()) n = Math.min(n, 11);
    if (n === S.rows.length) return;
    while (S.rows.length > n) S.rowsEl.removeChild(S.rows.pop().el);
    while (S.rows.length < n) S.rows.push(ladRow(S.rows.length));
    G.n = n;
  }
  function ladRow(i) {
    var el = mk("div", "ecr-lad-1", S.rowsEl), R = { el: el, r: 0, c: [], t: [] };
    attr(el, "role", "row");
    for (var k = 0; k < 4; k++) {
      var c = mk("span", "ecr-c" + k, el);
      attr(c, "role", "gridcell");
      c.id = uid + "-l" + i + "-" + k;
      c.ecrCell = k ? k : "own"; c.ecrRow = i;
      if (k === 1 || k === 3) R["b" + k] = mk("span", "ecr-lad-b", c);
      R.t.push(mk("span", "ecr-lad-x", c));
      R.c.push(c);
    }
    return R;
  }
  function centre() { G.top = midRow() + (G.n >> 1); }
  function paintLadder() {
    if (!S.grid) return;
    if (!G.map || G.mapStep !== G.step) { G.map = ecrRows(depth, I, G.step); G.mapStep = G.step; }
    var mid = midRow(), k, own = {}, q = Q(), u = I.tick * G.step;
    if (!G.hold && !G.free && ecrOk(mark())) { var at = G.top - mid; if (at < G.n * 0.25 || at > G.n * 0.75) centre(); }
    each(orders, function (o) { var p = mainPrice(o); if (!mine(o) || !ecrOk(p) || o.status === "rejected") return; var r = Math.round(p / u); (own[r] = own[r] || []).push(o); });
    G.own = own;
    var keys = doc.activeElement === S.grid;
    for (k = 0; k < S.rows.length; k++) {
      var R = S.rows[k], r = G.top - k, p = rowPrice(r), b = G.map.bid[r] || 0, a = G.map.ask[r] || 0, mineO = own[r], cls = "ecr-lad-1";
      R.r = r;
      if (ecrOk(q.bid) && r === Math.floor(q.bid / u + 1e-6)) cls += " ecr-best-b";
      if (ecrOk(q.ask) && r === Math.ceil(q.ask / u - 1e-6)) cls += " ecr-best-a";
      if (ecrOk(quote.last) && r === Math.round(quote.last / u)) cls += " ecr-last";
      if (keys && r === G.sel) cls += " ecr-sel1 ecr-sel-" + G.col;
      if (mineO) cls += mineO[0].dir > 0 ? " ecr-own-b" : " ecr-own-s";
      if (R.el.className !== cls) R.el.className = cls;
      put(R.t[2], !I.negative && p <= 0 ? "" : price(p));
      put(R.t[1], b ? size(b) : ""); put(R.t[3], a ? size(a) : "");
      R.b1.style.width = b ? Math.max(2, b / G.map.max * 100) + "%" : "0"; R.b3.style.width = a ? Math.max(2, a / G.map.max * 100) + "%" : "0";
      var s = "", t = 0, j;
      if (mineO) { for (j = 0; j < mineO.length; j++) t += mineO[j].quantity - mineO[j].filled; s = (mineO[0].dir > 0 ? "\u25b2" : "\u25bc") + qnum(ecrLot(t, I)); }
      put(R.t[0], s);
      var tt = mineO ? mineO.map(orderName).join(", ") : "";
      if (R.c[0].title !== tt) R.c[0].title = tt;
      if (r === G.sel) attr(S.grid, "aria-activedescendant", keys ? R.c[G.col].id : null);
    }
    S.grid.classList[conn ? "remove" : "add"]("ecr-dim");
  }
  function size(v) { return v >= 1e5 ? ecrH.compact(v, loc()) : ecFmtNum(v, Math.min(I.qshow, ecDecimalsOf(v), v >= 1000 ? 0 : v >= 100 ? 1 : v >= 10 ? 2 : 3), loc()); }
  function ladderOrder() {
    var p = rowPrice(G.sel), dir = G.col === 1 ? 1 : -1, t = ecrTypeAt(dir, p, Q()), d = { dir: dir, type: t, quantity: newQty() };
    d[t === "limit" ? "price" : "stopPrice"] = p;
    return d;
  }
  function ladderPlace() { if (!conn) { toast(W().tdOffSay, true); return; } submit(ladderOrder()); }
  function ownPress(r) { var l = G.own && G.own[r]; if (l && l.length) openEdit("order", l[0], mainField(l[0])); }
  function ladderKey(e) {
    var k = e.key, d = k === "ArrowUp" ? 1 : k === "ArrowDown" ? -1 : k === "PageUp" ? G.n - 2 : k === "PageDown" ? 2 - G.n : 0;
    if (e.target !== S.grid) return;
    G.hold = G.keys = true;
    if (d) { G.sel += d * (e.shiftKey && Math.abs(d) === 1 ? 10 : 1); G.free = true; if (G.sel > G.top) G.top = G.sel; else if (G.sel <= G.top - G.n) G.top = G.sel + G.n - 1; }
    else if (k === "ArrowLeft") G.col = 1;
    else if (k === "ArrowRight") G.col = 3;
    else if (k === "Home") { G.free = false; centre(); G.sel = midRow(); }
    else if (k === "Enter" || k === " ") { e.preventDefault(); ladderPlace(); return; }
    else if (k === "Delete" || k === "Backspace") { e.preventDefault(); var l = G.own && G.own[G.sel]; if (l && l.length) cancel(l[0]); return; }
    else return;
    e.preventDefault();
    paintLadder();
    var o = ladderOrder();
    ctx.announce(fill(W().tdLadRow, { price: price(rowPrice(G.sel)), bid: size(G.map.bid[G.sel] || 0), ask: size(G.map.ask[G.sel] || 0), order: kindName(o.dir, o.type) }));
  }

  // ======================================================================================================================
  // 9. The account panel
  // ======================================================================================================================
  // Under the chart: the account's figures, and tables of positions, orders and fills that sort by any column. Rows keep
  // their places while prices move (a table sorted by profit is sorted again only when it is asked to be, or when a
  // position comes or goes), so that a button never moves away from under the pointer. On a phone each row is a card.
  var acc = { on: false, tab: "positions", sort: {}, more: 50 }, A = null;
  function cols(tab) {
    var other = false, w = W(), sym;
    each(positions, function (p) { if (!mine(p)) other = true; }); each(orders, function (o) { if (!mine(o)) other = true; });
    sym = { id: "sym", t: w.tdSymbol, v: function (x) { return x.symbol || I.symbol; }, s: function (x) { return x.symbol || I.symbol; } };
    var c;
    if (tab === "positions") c = [
      { id: "side", t: w.tdSide, v: function (p) { return p.dir; }, s: function (p) { return (p.dir > 0 ? "\u25b2 " : "\u25bc ") + sideName(p.dir); }, k: function (p) { return p.dir; }, head: true },
      { id: "qty", t: w.tdQty, num: true, v: function (p) { return p.quantity; }, s: function (p) { return mine(p) ? qty(p.quantity) : ecFmtNum(p.quantity, ecDecimalsOf(p.quantity), loc()); } },
      { id: "avg", t: w.tdAvg, num: true, v: function (p) { return p.avgPrice; }, s: function (p) { return mine(p) ? price(p.avgPrice) : ecFmtNum(p.avgPrice, Math.max(2, ecDecimalsOf(p.avgPrice)), loc()); } },
      { id: "now", t: w.tdNow, num: true, v: function (p) { return mine(p) ? exitPrice(p) : NaN; }, s: function (p) { return mine(p) ? price(exitPrice(p)) : "\u2013"; } },
      { id: "sl", t: w.tdSL, num: true, v: function (p) { var l = mine(p) && lineFor({ p: p }, "sl"); return l ? l.price : NaN; }, s: function (p) { var l = mine(p) && lineFor({ p: p }, "sl"); return l ? price(l.price) : "\u2013"; } },
      { id: "tp", t: w.tdTP, num: true, v: function (p) { var l = mine(p) && lineFor({ p: p }, "tp"); return l ? l.price : NaN; }, s: function (p) { var l = mine(p) && lineFor({ p: p }, "tp"); return l ? price(l.price) : "\u2013"; } },
      { id: "pl", t: w.tdProfit, num: true, v: function (p) { return profitOf(p).money; }, s: function (p) { var r = profitOf(p); return money(r.money, true) + (ecrOk(r.pct) ? " (" + pct(r.pct, true) + ")" : ""); }, k: function (p) { return profitOf(p).money; } }];
    else if (tab === "orders") c = [
      { id: "kind", t: w.tdKind, v: function (o) { return orderName(o); }, s: function (o) { return (o.role ? "" : o.dir > 0 ? "\u25b2 " : "\u25bc ") + orderName(o); }, k: function (o) { return o.role ? o.role === "takeProfit" ? 1 : -1 : o.dir; }, head: true },
      { id: "qty", t: w.tdQty, num: true, v: function (o) { return o.quantity; }, s: function (o) { return qnum(o.quantity); } },
      { id: "price", t: w.tdPrice, num: true, v: mainPrice, s: function (o) { return ecrOk(mainPrice(o)) ? price(mainPrice(o)) + (o.type === "stopLimit" ? " / " + price(o.price) : "") : w.tdMarket; } },
      { id: "sl", t: w.tdSL, num: true, v: function (o) { return o.stopLoss; }, s: function (o) { return price(o.stopLoss); } },
      { id: "tp", t: w.tdTP, num: true, v: function (o) { return o.takeProfit; }, s: function (o) { return price(o.takeProfit); } },
      { id: "st", t: w.tdStatus, v: function (o) { return o.status; }, s: function (o) { return ops["o:" + o.id] || o.status === "pending" ? w.tdPending : o.status === "rejected" ? w.tdRejected + (o.reason ? ": " + o.reason : "") : o.status === "partlyFilled" ? fill(w.tdFilledOf, { filled: qnum(o.filled), quantity: qnum(o.quantity) }) : w.tdWorking + (o.ocoId ? " \u00b7 " + w.tdOcoS : ""); } }];
    else c = [
      { id: "t", t: w.tdTime, v: function (e) { return e.t; }, s: function (e) { return when(e.t); }, head: true },
      { id: "side", t: w.tdSide, v: function (e) { return e.dir; }, s: function (e) { return (e.dir > 0 ? "\u25b2 " : "\u25bc ") + (e.dir > 0 ? w.tdBought : w.tdSold); }, k: function (e) { return e.dir; } },
      { id: "qty", t: w.tdQty, num: true, v: function (e) { return e.quantity; }, s: function (e) { return mine(e) ? qty(e.quantity) : String(e.quantity); } },
      { id: "price", t: w.tdPrice, num: true, v: function (e) { return e.price; }, s: function (e) { return price(e.price); } },
      { id: "pl", t: w.tdProfit, num: true, v: profitFill, s: function (e) { var v = profitFill(e); return ecrOk(v) ? money(v, true) : "\u2013"; }, k: profitFill }];
    if (other) c.splice(1, 0, sym);
    return c;
  }
  function data(tab) {
    var out = [];
    if (tab === "positions") each(positions, function (p) { out.push(p); });
    else if (tab === "orders") each(orders, function (o) { out.push(o); });
    else out = execs.slice().reverse();
    return out;
  }
  function buildAcc() {
    var had = A && A.el.contains(doc.activeElement), was = !!A;
    if (A && A.el.parentNode) A.el.parentNode.removeChild(A.el);
    A = null;
    if (acc.on && opt.accountPanel !== false) {
      A = { el: mk("div", "ecr-acc", null), tabs: {}, rows: {}, fig: {} };
      root.insertBefore(A.el, row.nextSibling);
      attr(A.el, "role", "region"); attr(A.el, "aria-label", W().tdAccount);
      var top = mk("div", "ecr-acc-h", A.el), tl = mk("div", "ecr-tabs", top);
      attr(tl, "role", "tablist"); attr(tl, "aria-label", W().tdAccount);
      ["positions", "orders", "fills"].forEach(function (t, i, all) {
        var b = A.tabs[t] = mk("button", "ecr-tab", tl);
        b.type = "button"; b.id = uid + "-t-" + t;
        attr(b, "role", "tab"); attr(b, "aria-controls", uid + "-tp");
        b.w = mk("span", "", b); b.c = mk("span", "ecr-cnt", b);
        put(b.w, t === "positions" ? W().tdPositions : t === "orders" ? W().tdOrders : W().tdFills);
        on(b, "click", function () { acc.tab = t; A.sig = ""; want(ECR_F.acc); });
        on(b, "keydown", function (e) { var d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (!d) return; e.preventDefault(); if (win.getComputedStyle && win.getComputedStyle(tl).direction === "rtl") d = -d; var n = all[(i + d + all.length) % all.length]; acc.tab = n; A.sig = ""; paintAcc(); A.tabs[n].focus(); });
      });
      A.dl = mk("dl", "ecr-acc-f", top);
      A.body = mk("div", "ecr-acc-b", A.el); A.body.id = uid + "-tp";
      attr(A.body, "role", "tabpanel"); A.body.tabIndex = 0;
      A.sig = "";
      paintAcc();
      if (had) A.tabs[acc.tab].focus();
    }
    if (was !== !!A) ctx.relayout();
  }
  function figs() {
    var w = W(), op = openProfit(), b = balance(), out = [];
    if (ecrOk(b)) out.push(["b", w.tdBal, money(b), 0]);
    out.push(["o", w.tdOpen, money(op, true), op]);
    if (ecrOk(b) || bal && ecrOk(bal.equity)) out.push(["e", w.tdEquity, money(bal && ecrOk(bal.equity) ? bal.equity : b + op), 0]);
    if (bal && ecrOk(bal.available)) out.push(["a", w.tdAvail, money(bal.available), 0]);
    return out;
  }
  function paintAcc() {
    if (!A) return;
    var w = W(), C = cols(acc.tab), list = data(acc.tab), k, j, st = acc.sort[acc.tab], F = figs(), total = list.length, cards = sheet();
    put(A.tabs.positions.c, String(data("positions").length)); put(A.tabs.orders.c, String(data("orders").length)); put(A.tabs.fills.c, ecFmtNum(execs.length, 0, loc()));
    for (k in A.tabs) { attr(A.tabs[k], "aria-selected", k === acc.tab ? "true" : "false"); A.tabs[k].tabIndex = k === acc.tab ? 0 : -1; }
    attr(A.body, "aria-labelledby", uid + "-t-" + acc.tab);
    if (F.length !== A.nf) { A.nf = F.length; while (A.dl.firstChild) A.dl.removeChild(A.dl.firstChild); A.fig = {}; for (k = 0; k < F.length; k++) { var dv = mk("div", "", A.dl); mk("dt", "", dv).textContent = F[k][1]; A.fig[F[k][0]] = mk("dd", "", dv); } }
    for (k = 0; k < F.length; k++) { var dd = A.fig[F[k][0]]; put(dd, F[k][2]); var dc = F[k][3] > 0 ? "ecr-up" : F[k][3] < 0 ? "ecr-down" : ""; if (dd.className !== dc) dd.className = dc; }
    // The rows' order changes with the rows, the column sorted by or its direction; prices alone change only the texts.
    var key = acc.tab === "fills" ? String(execV) : list.map(function (x) { return x.id; }).join(","), sig = acc.tab + "|" + key + "|" + (st ? st.id + st.dir : "") + "|" + C.length + "|" + acc.more + "|" + cards;
    if (sig !== A.sig) {
      A.sig = sig;
      if (st) for (k = 0; k < C.length; k++) if (C[k].id === st.id) { var get = C[k].v; list = list.map(function (x, i) { return { x: x, v: get(x), i: i }; }).sort(function (a, b) { var an = a.v !== a.v, bn = b.v !== b.v; if (an || bn) return an && bn ? a.i - b.i : an ? 1 : -1; return (a.v < b.v ? -1 : a.v > b.v ? 1 : 0) * st.dir || a.i - b.i; }).map(function (r) { return r.x; }); break; }
      if (acc.tab === "fills") list = list.slice(0, acc.more);
      buildTable(C, list, st, total, cards);
    }
    for (k = 0; k < A.list.length; k++) {
      var R = A.list[k], x = acc.tab === "positions" ? positions[R.x.id] : acc.tab === "orders" ? orders[R.x.id] : R.x;
      if (!x) continue;
      R.x = x;
      for (j = 0; j < C.length; j++) {
        var txt = C[j].s(x);
        put(R.c[j], txt);
        // On a card a figure that is not there takes no room.
        if (cards && !C[j].head) R.c[j].parentNode.hidden = txt === "\u2013";
        if (C[j].k) { var s = C[j].k(x), cl = s > 0 ? "ecr-up" : s < 0 ? "ecr-down" : ""; if (R.c[j].className !== cl) R.c[j].className = cl; }
      }
      if (R.act) R.act(x);
    }
    if (A.all) A.all.disabled = !conn;
  }
  function buildTable(C, list, st, total, cards) {
    var body = A.body, w = W(), k, j, foc = doc.activeElement && body.contains(doc.activeElement) ? doc.activeElement.ecrId : "";
    while (body.firstChild) body.removeChild(body.firstChild);
    A.list = []; A.all = null;
    if (!list.length) { mk("p", "ecr-none", body).textContent = acc.tab === "positions" ? w.tdNoPos : acc.tab === "orders" ? w.tdNoOrd : w.tdNoFill; return; }
    if (cards && list.length > 1) {
      var sw = mk("div", "ecr-sortby", body), sl = mk("label", "", sw), se = mk("select", "ecr-sel", sw);
      sl.textContent = w.tdSort; se.id = uid + "-sort"; attr(sl, "for", se.id);
      for (k = 0; k < C.length; k++) { var op = mk("option", "", se); op.value = C[k].id; op.textContent = C[k].t; }
      se.value = st ? st.id : C[0].id;
      se.ecrId = "sort";
      on(se, "change", function () { sortBy(se.value); });
    }
    var tb = mk("table", "ecr-tbl" + (cards ? " ecr-cards" : ""), body), cap = mk("caption", "ec-vh", tb), th = mk("thead", "", tb), tr = mk("tr", "", th), tbd = mk("tbody", "", tb);
    cap.textContent = acc.tab === "positions" ? w.tdPositions : acc.tab === "orders" ? w.tdOrders : w.tdFills;
    // Cards change how the table is laid out, which makes some browsers drop its roles: they are written out.
    if (cards) { attr(tb, "role", "table"); attr(th, "role", "rowgroup"); attr(tbd, "role", "rowgroup"); attr(tr, "role", "row"); }
    for (k = 0; k < C.length; k++) (function (c) {
      var h = mk("th", c.num ? "ecr-r" : "", tr), b = mk("button", "ecr-th", h);
      attr(h, "scope", "col"); if (cards) attr(h, "role", "columnheader");
      b.type = "button"; b.ecrId = "h" + c.id;
      mk("span", "", b).textContent = c.t;
      if (st && st.id === c.id) { attr(h, "aria-sort", st.dir > 0 ? "ascending" : "descending"); mk("span", "ecr-dirn", b).textContent = st.dir > 0 ? "\u2191" : "\u2193"; }
      on(b, "click", function () { sortBy(c.id); });
    })(C[k]);
    var ha = mk("th", "", tr); attr(ha, "scope", "col"); if (cards) attr(ha, "role", "columnheader"); mk("span", "ec-vh", ha).textContent = w.tdActions;
    for (k = 0; k < list.length; k++) (function (x, tab) {
      var r = mk("tr", "", tbd), R = { x: x, c: [] };
      if (cards) attr(r, "role", "row");
      for (j = 0; j < C.length; j++) {
        var td = mk(C[j].head ? "th" : "td", C[j].num ? "ecr-r" : "", r);
        if (C[j].head) attr(td, "scope", "row");
        if (cards) { attr(td, "role", C[j].head ? "rowheader" : "cell"); var lb = mk("span", "ecr-lb", td); lb.textContent = C[j].t; attr(lb, "aria-hidden", "true"); }
        R.c.push(mk("span", "", td));
      }
      var ac = mk("td", "ecr-acts", r), btns = [], nm = tab === "positions" ? posName(x) : tab === "orders" ? orderName(x) + " " + qnum(x.quantity) : fillText(x);
      if (cards) attr(ac, "role", "cell");
      function act(id, text, fn) { var b = mk("button", "ecr-do ecr-sm", ac); b.type = "button"; b.textContent = text; attr(b, "aria-label", text + ": " + nm); b.ecrId = id + ":" + x.id; on(b, "click", function () { fn(R.x); }); btns.push([id, b]); return b; }
      if (tab === "positions") { act("edit", w.tdEditPos, function (p) { openEdit("position", p, "tp"); }).hidden = !mine(x); if (typeof broker.reversePosition === "function") act("rev", w.tdReverse, reverse); act("x", w.tdCloseIt, function (p) { close(p); }); }
      else if (tab === "orders") { act("edit", w.tdEditOrder, function (o) { openEdit("order", o, mainField(o)); }).hidden = !mine(x); act("x", w.tdCancelOrder, cancel); }
      else if (mine(x)) { var sh = act("show", w.tdShow, function (e) { goFill(e); }); sh.ecrId = "show" + k; on(sh, "blur", function () { showFill(null); }); }
      R.act = tab === "fills" ? null : function (y) { for (var q = 0; q < btns.length; q++) { var o = tab === "orders", rj = o && y.status === "rejected"; btns[q][1].disabled = !!ops[(o ? "o:" : "p:") + y.id] || !conn && !rj || o && y.status === "pending"; if (o && btns[q][0] === "x") put(btns[q][1], rj ? w.tdDismiss : w.tdCancelOrder); if (o && btns[q][0] === "edit") btns[q][1].hidden = rj || !mine(y); } };
      A.list.push(R);
    })(list[k], acc.tab);
    var foot = null;
    function under(text, id, fn) { foot = foot || mk("div", "ecr-under", body); var b = mk("button", "ecr-do ecr-sm", foot); b.type = "button"; b.textContent = text; b.ecrId = id; on(b, "click", fn); return b; }
    if (acc.tab === "fills" && total > list.length) under(w.tdOldFills, "older", function () { acc.more += 100; want(ECR_F.acc); });
    if (acc.tab === "orders" && list.length > 1) A.all = under(w.tdCancelAll, "all", cancelAll);
    if (foc) { var all = body.getElementsByTagName ? body.getElementsByTagName("button") : []; for (k = 0; k < all.length; k++) if (all[k].ecrId === foc) { all[k].focus({ preventScroll: true }); break; } }
  }
  function sortBy(id) { var s = acc.sort[acc.tab]; acc.sort[acc.tab] = { id: id, dir: s && s.id === id ? -s.dir : 1 }; want(ECR_F.acc); }
  function cancelAll() {
    var l = data("orders").filter(function (o) { return o.status !== "rejected"; });
    ask({ title: fill(W().tdCancelAllAsk, { count: ecFmtNum(l.length, 0, loc()) }), yes: W().tdCancelAll, run: function () { data("orders").forEach(function (o) { if (o.status === "rejected") { delete orders[o.id]; } else if (!ops["o:" + o.id]) doCancel(o); }); want(ECR_F.all); } });
  }
  // Scrolls the chart to a fill and shows its note.
  function goFill(e) {
    indexFills();
    if (!(e.i >= 0)) return;
    var v = ctx.view(), w = Math.max(20, Math.round((v.to - v.from) / 2)), D = ctx.D();
    chart.setVisible(D.t[Math.max(0, e.i - w)], D.t[Math.min(D.n - 1, e.i + w)]);
    chart.flush();
    for (var k = 0; k < boxes.length; k++) if (boxes[k].list.indexOf(e) >= 0) showFill(boxes[k]);
    ctx.announce(fillText(e));
  }

  // ======================================================================================================================
  // The handle, and the engine's hooks
  // ======================================================================================================================
  function setConf(c) {
    var d = { place: true, modify: true, cancel: false, close: true };
    if (c === false) d = { place: false, modify: false, cancel: false, close: false };
    else if (c === true) d.cancel = true;
    else if (c && typeof c === "object") for (var k in d) if (typeof c[k] === "boolean") d[k] = c[k];
    conf = d;
  }
  function applyOptions(o) {
    ecrCopy(opt, o);
    if (o.broker !== undefined) broker = o.broker || {};
    if ("confirm" in o) setConf(o.confirm);
    if (o.instrument !== undefined) I = ecrInstrument(o.instrument);
    if (typeof o.parseTime === "function") time = o.parseTime;
    if (o.connected !== undefined) conn = o.connected !== false;
    if (o.accountPanel === "open") acc.on = true;
    if (o.defaultQuantity > 0 || !qtyText || o.instrument !== undefined) qtyText = ecrType(ecrOk(+opt.defaultQuantity) && opt.defaultQuantity > 0 ? ecrLot(+opt.defaultQuantity, I) : I.min, I.qdp, loc());
    if (o.instrument !== undefined) { G.step = 0; G.map = null; K.txt = {}; }
  }
  function rebuild() {
    for (var k in pills) { layer.removeChild(pills[k].el); delete pills[k]; }
    var s = side;
    buildBar();
    if (s) openSide(s, true);
    buildAcc();
    want(ECR_F.all);
  }
  var api = {
    setOrders: function (list) { each(orders, function (o) { bump("o:" + o.id); }); orders = {}; for (var k = 0; list && k < list.length; k++) { var o = orderIn(list[k]); if (o) { bump("o:" + o.id); if (o.status !== "filled" && o.status !== "cancelled") orders[o.id] = o; } } lostEdit(); want(ECR_F.all); return api; },
    updateOrder: function (o) { putOrder(o); return api; },
    setPositions: function (list) { each(positions, function (p) { bump("p:" + p.id); }); positions = {}; for (var k = 0; list && k < list.length; k++) { var p = posIn(list[k]); if (p) { bump("p:" + p.id); positions[p.id] = p; } } lostEdit(); want(ECR_F.all); return api; },
    updatePosition: function (p) { putPos(p); return api; },
    setExecutions: function (l) { setExecs(l); return api; },
    addExecution: function (x) { var e = execIn(x); if (e) { execs.push(e); if (execs.length > 1 && execs[execs.length - 2].t > e.t) execs.sort(function (a, b) { return a.t - b.t; }); fillsChanged(); toast(fillText(e), false); } return api; },
    setQuote: function (q) { quote = { bid: ecrNum(q && q.bid), ask: ecrNum(q && q.ask), last: ecrNum(q && q.last), at: now() }; stale = 0; want(ECR_F.pl | ECR_F.bar | (side ? ECR_F.side : 0) | (acc.on ? ECR_F.acc : 0)); return api; },
    setDepth: function (d) { depth = ecrDepth(d); G.map = null; if (side === "ladder") want(ECR_F.side); ctx.want(); return api; },
    setBalance: function (b) { bal = typeof b === "number" ? { balance: b } : b ? { balance: ecrNum(b.balance), equity: ecrNum(b.equity), available: ecrNum(b.available), profit: ecrNum(b.profit) } : null; want(ECR_F.acc | ECR_F.side); return api; },
    setConnected: function (v) { v = v !== false; if (v === conn) return api; conn = v; if (!v && E && E.l.k !== "draft") stopE(true); toast(v ? W().tdOnSay : W().tdOffSay, !v); if (box) box.live(); want(ECR_F.all); return api; },
    setInstrument: function (x) { stopE(false); unask(false); applyOptions({ instrument: x }); fillsChanged(); rebuild(); return api; },
    setOptions: function (o) { applyOptions(o || {}); if (acc.on && !A && row) buildAcc(); rebuild(); watchStale(); return api; },
    openTicket: function (o) { o = o || {}; openNew({ dir: o.side ? ecrSide(o.side) : 0, type: o.type, price: ecrNum(o.price), stopPrice: ecrNum(o.stopPrice), quantity: ecrNum(o.quantity), takeProfit: ecrNum(o.takeProfit), stopLoss: ecrNum(o.stopLoss) }); return api; },
    openLadder: function () { openSide("ladder"); return api; },
    closePanel: function () { openSide(""); return api; },
    showAccount: function (tab) { acc.on = tab !== false; if (tab === "positions" || tab === "orders" || tab === "fills") acc.tab = tab; buildAcc(); want(ECR_F.bar | ECR_F.acc); return api; },
    getOrders: function () { var out = []; each(orders, function (o) { out.push(ecrPlain(o)); }); return out; },
    getPositions: function () { var out = []; each(positions, function (p) { var r = profitOf(p), x = ecrPlainPos(p); x.profit = r.money; x.profitPercent = r.pct; out.push(x); }); return out; },
    on: function (name, fn) { (ev[name] = ev[name] || []).push(fn); return function () { var l = ev[name] || [], k = l.indexOf(fn); if (k >= 0) l.splice(k, 1); }; },
    flush: function () { if (raf) { if (win.cancelAnimationFrame) win.cancelAnimationFrame(raf); raf = 0; } if (dirty) render(); chart.flush(); if (dirty) render(); return api; },
    destroy: destroy,
    // For the tests: what is on the chart now.
    _state: function () { return { lines: lines, pills: pills, edit: E, orders: orders, positions: positions, execs: execs, pairs: pairs, boxes: boxes, ops: ops, ticket: K, read: read, ladder: G, S: S, A: A, B: B, box: box, quote: quote, conf: conf, instrument: I, plus: plus, side: side, toasts: toasts, info: info, xtip: xtip }; }
  };
  function destroy() {
    if (dead) return;
    openSide("");
    dead = true;
    if (raf && win.cancelAnimationFrame) win.cancelAnimationFrame(raf);
    ctx.unlater(staleT);
    unask(false);
    ctx.closeMenu(false);
    [layer, xtip, toasts, plus].forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
    if (bar && bar.parentNode) root.removeChild(bar);
    if (A && A.el.parentNode) root.removeChild(A.el);
    if (row && row.parentNode) { root.insertBefore(stage, row); root.removeChild(row); }
    heard.forEach(function (h) { h[0].removeEventListener(h[1], h[2], false); });
    ev = {};
    hooks = {};
    ctx.relayout();
  }
  var hooks = {
    data: function () { want(replays === ctx.replayOn() ? ECR_F.pl : ECR_F.lines | ECR_F.pl); },
    over: over, tags: tagList, paint: function (p, c) { paintFills(p, c); if (hotX) { var h = hotX.list[0]; hotX = null; for (var k = 0; k < boxes.length; k++) if (boxes[k].list.indexOf(h) >= 0) hotX = boxes[k]; if (!hotX) xtip.hidden = true; } },
    range: function (p) { if (!opt.fitLines) return null; var lo = Infinity, hi = -Infinity; for (var k = 0; k < lines.length; k++) if (lines[k].k !== "draft") { lo = Math.min(lo, lines[k].price); hi = Math.max(hi, lines[k].price); } return hi >= lo ? [lo, hi] : null; },
    down: function (pt, z, e, touch) {
      var f = z && z.k === "plot" && z.p.price ? fillAt(pt, touch ? 18 : 10) : null;
      if (touch) { showFill(f); return false; }
      if (E && E.ask) stopE(true);
      var l = lineNear(pt, z);
      if (!l || f || !startE(l, "drag")) return false;
      E.off = ctx.py(l.price) - pt.y; E.y = pt.y;
      return true;
    },
    move: function (pt) { if (E && (E.moved || Math.abs(pt.y - E.y) > 3)) moveTo(pt.y + E.off); },
    up: function (pt, e, cancelled) { if (!E) return; if (cancelled) { stopE(true); return; } var l = E.src, m = E.moved; finishE(); if (!m) openLine(l); },
    hover: function (pt, z) {
      var f = z && z.k === "plot" && z.p.price ? fillAt(pt, 10) : null, l;
      showFill(f);
      if (f) { heat(""); return "ec-cross"; }
      l = lineNear(pt, z);
      heat(l ? l.key : "");
      return l ? "ec-ns" : "";
    },
    key: function (e) { if (e.key === "Escape" && E) { stopE(true); return true; } return false; },
    escape: function (t) { if (!box || (box.el.contains && box.el.contains(t))) return false; unask(true); return true; },
    say: function (i, list) { indexFills(); for (var k = 0; k < execs.length; k++) if (execs[k].i === i) list.push(fillText(execs[k])); },
    commands: function (add) {
      var g = W().tdBar;
      add("trade:buy", g, W().tdBuyMarket, function () { submit({ dir: 1, type: "market", quantity: newQty() }); }, { off: !conn || !ecrOk(Q().ask) });
      add("trade:sell", g, W().tdSellMarket, function () { submit({ dir: -1, type: "market", quantity: newQty() }); }, { off: !conn || !ecrOk(Q().bid) });
      add("trade:ticket", g, W().tdTicket, function () { openNew({}); });
      if (opt.ladder !== false) add("trade:ladder", g, W().tdLadder, function () { openSide("ladder"); });
      if (opt.accountPanel !== false) add("trade:account", g, W().tdAccount, function () { acc.on = !acc.on; buildAcc(); want(ECR_F.bar | ECR_F.acc); }, { on: acc.on });
    },
    // For the 3D view (src/chart-view3d.js): the fills, the line from each entry to its exit, and the lines.
    scene: function () {
      var out = { marks: [], links: [], levels: [] }, k;
      if (opt.fills !== false) {
        var T = ctx.replayNext(); // R8-faults
        for (k = 0; k < execs.length; k++) if (mine(execs[k]) && execs[k].t < T) out.marks.push({ t: execs[k].t, price: execs[k].price, dir: execs[k].dir, text: qty(execs[k].quantity) + " \u00d7 " + price(execs[k].price) });
        for (k = 0; k < pairs.length; k++) if (mine(pairs[k].a) && pairs[k].b.t < T) out.links.push({ t: pairs[k].a.t, price: pairs[k].a.price, t2: pairs[k].b.t, price2: pairs[k].b.price, up: pairs[k].profit >= 0 });
      }
      for (k = 0; k < lines.length; k++) { var l = lines[k]; if (l.k !== "draft") out.levels.push({ price: l.price, text: nameOf(l), tag: price(l.price), color: rgba(l.state === "rejected" ? ctx.pal().mutedC : sideC(l), 1), solid: l.k === "pos" }); }
      return out;
    },
    options: function (part) { if ("labels" in part || "locale" in part) rebuild(); else want(ECR_F.lines); },
    close: destroy
  };
  // Escape puts a dragged line back wherever the focus is, and a pointer that leaves the chart takes a fill's note away.
  listen(doc, "keydown", function (e) { if (E && E.how === "drag" && e.key === "Escape") stopE(true); });
  listen(stage, "pointerleave", function (e) { if (e.pointerType === "touch") return; showFill(null); heat(""); });

  // ---- start ----
  // The stage goes into a row of its own, so that the side panel can stand beside it.
  row = mk("div", "ecr-row", null);
  root.insertBefore(row, stage);
  row.appendChild(stage);
  opt = { staleAfter: 10000, answerAfter: 20000, guard: 300 };
  setConf(undefined);
  applyOptions(first || {});
  buildBar();
  buildAcc();
  watchStale();
  ctx.relayout();
  want(ECR_F.all);
  // trades(): a broker takes orders from this chart, so that it opens flat (src/chart-open3d.js): not a chart that only shows orders.
  return { api: api, hooks: function () { return hooks; }, trades: function () { for (var k in broker) if (typeof broker[k] === "function") return true; return false; } };
}

// ======================================================================================================================
// The add-on
// ======================================================================================================================
// ecAddon(ecrAddon) (or chart.use(ecrAddon)) gives a chart handle.trading(options); nothing is drawn or listened to until
// it is called. trading(null) takes it off again; called again with options it changes them.
var ecrAddon = {
  name: "trading",
  setup: function (h) { ecrH = h; for (var k = 0; k < ECR_WORDS.length; k++) h.words.push(ECR_WORDS[k]); },
  make: function (ctx, handle) {
    var T = null, out = {}, names = ["data", "range", "tags", "paint", "over", "down", "move", "up", "hover", "key", "say", "commands", "options", "scene", "escape"];
    handle.trading = function (o) {
      if (o === null) { if (T) T.api.destroy(); T = null; return null; }
      if (!T) T = ecrTrading(ctx, handle, o || {}); else if (o) T.api.setOptions(o);
      ctx.ask("rescene"); // a chart that turned to 3D by itself goes back when a broker comes
      return T.api;
    };
    names.forEach(function (n) { out[n] = function (a, b, c, d) { var f = T ? T.hooks()[n] : null; return f ? f(a, b, c, d) : n === "range" ? null : n === "hover" ? "" : false; }; });
    out.trades = function () { return !!T && T.trades(); };
    out.close = function () { if (T) T.api.destroy(); T = null; };
    return out;
  }
};

// ======================================================================================================================
// 10. The simulator
// ======================================================================================================================
// A paper broker for demonstrations and for developers' tests: a simulation with made-up prices or the bars a developer
// gives it. It holds no money, talks to nobody and is no model of any market's real fills. The same bars, ticks and
// orders always give the same fills:
//   - The bid and the ask lie half the spread under and over the last price; of an odd number of ticks the ask has one more.
//   - tick(last) is a jump: whatever the new quote reaches fills at once, a limit at the quote when that is better than
//     its own price, a stop at the quote even when that is worse.
//   - bar({ time, open, high, low, close }) walks the price: a jump to the open, then in a straight line to the low and
//     the high (the low first when the bar closes at or over its open, else the high first), then to the close. Orders
//     met on a line fill in the order they are met, each at its own price.
//   - A stop limit becomes a limit order the moment its stop is met. When its limit is at or past the market there, it
//     fills at once, at the market's price; else it waits for the price to come to its limit, in the same bar or later.
//   - A market order fills at once at the ask (buy) or the bid (sell), moved against it by slippage ticks.
//   - One position a symbol: fills on the same side average its price, on the other side they reduce, close or turn it.
//     A position has at most one target and one stop, for its whole size, and they cancel each other.
//   - Closing a position, a part of it or by its target or stop, and reversing it are never refused for their size: they
//     fill at once and whole, however large. minQuantity and maxQuantity are for new orders.
//   - commission: a fraction of each fill's value (0.001 for 0.1%), taken from the balance. leverage: an order is refused
//     when the position it would leave, at the order's price, is worth more than the equity times this (0: no check), and so
//     is a change that makes it so. One that leaves the position smaller, or as large the other way, never is. Other orders
//     that wait are not counted. fillSize: the most that fills of one limit order at each tick or line (0: all of it),
//     which shows part fills.
// options: { instrument, balance (100000), currency, account, spread (in price; two ticks), slippage (ticks), commission,
//   leverage, fillSize, latency (ms before each answer), messages, walk: { seed, start, volatility,
//   bars, barMs, end, ticks } }
// Returns { broker, account, instrument } to hand to chart.trading(), connect(trading, chart), tick(), bar(), quote(),
// depth(levels), state(), refuseNext(reason), instant(), and with walk the made-up prices: history(), next(), start(ms), stop().
var ECR_SAYS = { funds: "Not enough buying power for this order.", gone: "That order is no longer working.", none: "There is no open position.", price: "There is no price yet.", rules: "The order is outside the rules of this market." };
function ecrSimulator(opt) {
  opt = opt || {};
  var raw = ecrCopy({ symbol: "DEMO", tickSize: 0.01, lotStep: 1, currency: opt.currency || "USD" }, opt.instrument), I = ecrInstrument(raw), says = ecrCopy(ecrCopy({}, ECR_SAYS), opt.messages);
  var gap = Math.round((ecrOk(+opt.spread) && opt.spread >= 0 ? +opt.spread : 2 * I.tick) / I.tick), under = ecrTick(Math.floor(gap / 2) * I.tick, I), over = ecrTick(Math.ceil(gap / 2) * I.tick, I), slip = (ecrNum(opt.slippage) > 0 ? +opt.slippage : 0) * I.tick, fee = ecrNum(opt.commission) > 0 ? +opt.commission : 0, lev = ecrNum(opt.leverage) > 0 ? +opt.leverage : 0, part = ecrNum(opt.fillSize) > 0 ? +opt.fillSize : 0, late = ecrNum(opt.latency) > 0 ? +opt.latency : 0;
  var last = NaN, at = 0, cash = ecrOk(+opt.balance) && opt.balance != null ? +opt.balance : 100000, orders = [], pos = null, fills = [], sent = 0, seq = 0, pseq = 0, links = [], refuse = null, step = 0, timed = false, touched = false, timer = 0;
  function bid() { return last - under; }
  function ask() { return last + over; }
  function quote() { return { bid: ecrTick(bid(), I), ask: ecrTick(ask(), I), last: ecrTick(last, I) }; }
  function open() { return pos ? (pos.dir > 0 ? bid() - pos.avgPrice : pos.avgPrice - ask()) * pos.quantity * I.mult : 0; }
  function out(o) { var x = ecrCopy({}, o); x.side = o.dir > 0 ? "buy" : "sell"; delete x.dir; delete x._n; delete x._on; for (var k in x) if (x[k] !== x[k]) delete x[k]; return x; }
  function outPos() { return pos ? { id: pos.id, symbol: raw.symbol, side: pos.dir > 0 ? "long" : "short", quantity: pos.quantity, avgPrice: pos.avgPrice } : null; }

  // ---- fills ----
  function fill(o, price, q) {
    var dir = o.dir, x = { id: "F" + (fills.length + 1), symbol: raw.symbol, side: dir > 0 ? "buy" : "sell", quantity: q, price: price, time: at, orderId: o.id }, left = q;
    touched = true;
    if (pos && pos.dir !== dir) {
      var c = Math.min(pos.quantity, q), won = (price - pos.avgPrice) * pos.dir * c * I.mult;
      x.profit = won; cash += won;
      pos.quantity = ecrLot(pos.quantity - c, I); left = ecrLot(q - c, I);
      if (!(pos.quantity > 0)) { drop(function (k) { return k.positionId === pos.id; }); pos = null; }
    }
    if (left > 0) {
      if (pos) { pos.avgPrice = (pos.avgPrice * pos.quantity + price * left) / (pos.quantity + left); pos.quantity = ecrLot(pos.quantity + left, I); }
      else pos = { id: "P" + (++pseq), dir: dir, quantity: left, avgPrice: price };
      if (ecrOk(o.takeProfit) || ecrOk(o.stopLoss)) brackets(ecrOk(o.takeProfit) ? o.takeProfit : undefined, ecrOk(o.stopLoss) ? o.stopLoss : undefined);
    }
    if (pos) orders.forEach(function (k) { if (k.positionId === pos.id) k.quantity = pos.quantity; });
    if (fee) { x.fee = Math.abs(price) * q * I.mult * fee; cash -= x.fee; }
    o.filled = ecrLot((o.filled || 0) + q, I);
    if (o.filled >= o.quantity - 1e-12) { o.status = "filled"; drop(function (k) { return k === o || (o.ocoId && k.ocoId === o.ocoId); }); } else o.status = "partlyFilled";
    fills.push(x);
    return x;
  }
  function drop(test) { orders = orders.filter(function (k) { return !test(k); }); touched = true; }
  // The position's target and stop: a price sets one, null takes it away, undefined leaves it.
  function brackets(tp, sl) {
    function one(role, v) {
      if (v === undefined) return;
      var ex = null;
      orders.forEach(function (k) { if (k.positionId === pos.id && k.role === role) ex = k; });
      if (v === null) { if (ex) drop(function (k) { return k === ex; }); return; }
      if (!ex) orders.push(ex = { id: "S" + (++seq), symbol: raw.symbol, dir: -pos.dir, type: role === "takeProfit" ? "limit" : "stop", quantity: pos.quantity, filled: 0, status: "working", role: role, positionId: pos.id, ocoId: "X" + pos.id });
      ex[role === "takeProfit" ? "price" : "stopPrice"] = v;
      touched = true;
    }
    one("takeProfit", tp); one("stopLoss", sl);
  }
  // The last price at which an order goes off, and which way the price must come to it: 1 rising, -1 falling.
  function mark(o) {
    var lim = o.type === "limit" || o._on, v = lim ? o.price : o.stopPrice, up = lim ? o.dir < 0 : o.dir > 0;
    return { v: o.dir > 0 ? v - over : v + under, up: up ? 1 : -1, lim: lim };
  }
  function trail(o) {
    if (o.type !== "trailingStop") return;
    var d = o.trailUnit === "percent" ? Math.abs(last) * o.trail / 100 : o.trail, v = o.dir > 0 ? ask() + d : bid() - d;
    if (!ecrOk(o.stopPrice) || (o.dir > 0 ? v < o.stopPrice : v > o.stopPrice)) { o.stopPrice = ecrTick(v, I); touched = true; }
  }
  // One order goes off at a price the market is at now (jump) or passes (its own price).
  function go(o, m, jump) {
    // A stop limit is set off and is a limit order from here on: one that the market already meets fills in the same moment.
    if (o.type === "stopLimit" && !o._on) { o._on = true; touched = true; m = mark(o); if (!met(m.v, last, m.up)) return; }
    var q = ecrLot(o.quantity - (o.filled || 0), I), p = m.lim ? o.price : o.stopPrice, now = o.dir > 0 ? ask() : bid();
    if (jump || o._on) p = m.lim ? (o.dir > 0 ? Math.min(p, now) : Math.max(p, now)) : now;
    if (!m.lim) p += o.dir * slip;
    if (m.lim && part && !o.role) q = Math.min(q, part);
    o._n = step;
    fill(o, ecrTick(p, I), q);
  }
  function met(o, v, up) { return up > 0 ? v >= o - 1e-9 : v <= o + 1e-9; }
  // still: the price has not moved, an order is new or was changed. It alone is tried, and what its fill brings: an order that
  // waits for its next part gets that at the next price.
  function jump(v, still) {
    last = v; if (!still) step++;
    for (var guard = 0; guard < 1000; guard++) {
      var hit = null, m;
      for (var k = 0; k < orders.length && !hit; k++) { trail(orders[k]); m = mark(orders[k]); if ((still ? orders[k]._n === undefined : orders[k]._n !== step) && met(m.v, last, m.up)) hit = orders[k]; }
      if (!hit) return;
      go(hit, m, true);
    }
  }
  function walkTo(v) {
    var up = v > last ? 1 : -1;
    step++;
    for (var guard = 0; guard < 1000 && v !== last; guard++) {
      var best = null, bm = null, bd = Infinity;
      for (var k = 0; k < orders.length; k++) {
        var o = orders[k], m = mark(o);
        if (o._n === step || m.up !== up || !met(m.v, v, up)) continue;
        var d = Math.max(0, (m.v - last) * up);
        if (d < bd - 1e-12) { bd = d; best = o; bm = m; }
      }
      if (!best) break;
      last += bd * up;
      go(best, bm, false);
    }
    last = v;
    orders.forEach(trail);
  }

  // ---- the broker's side ----
  function answer(work) {
    var P = typeof Promise !== "undefined" ? Promise : null;
    function run(yes, no) {
      var why = refuse, v;
      refuse = null;
      if (why === null) { try { v = work(); } catch (e) { why = e.message; } }
      push();
      if (why !== null) no(new Error(why)); else yes(v);
    }
    if (!P) { var r; run(function (v) { r = v; }, function (e) { throw e; }); return r; }
    return new P(function (yes, no) { if (late) setTimeout(function () { run(yes, no); }, late); else run(yes, no); });
  }
  function no(k) { throw new Error(says[k]); }
  function find(o) { for (var k = 0; k < orders.length; k++) if (orders[k].id === String(o && o.id !== undefined ? o.id : o)) return orders[k]; return no("gone"); }
  // What the position would be worth after order o fills, at the order's price; 0 when that is no larger than it is now.
  function worth(o) {
    var had = pos ? pos.dir * pos.quantity : 0, then = Math.abs(ecrLot(had + o.dir * (o.quantity - (o.filled || 0)), I));
    return then <= Math.abs(had) ? 0 : Math.abs(ecrPick(ecrEntry(o, quote()), last)) * then * I.mult;
  }
  function tooLarge(o) { return lev > 0 && worth(o) > (cash + open()) * lev * (1 + 1e-12); }
  function take(x) {
    if (!ecrOk(last)) no("price");
    var o = { id: "O" + (++seq), clientId: x.clientId, symbol: raw.symbol, dir: ecrSide(x.side), type: ecrKind(x.type), quantity: ecrNum(x.quantity), filled: 0, price: ecrNum(x.price), stopPrice: ecrNum(x.stopPrice), trail: ecrNum(x.trail), trailUnit: x.trailUnit, takeProfit: ecrNum(x.takeProfit), stopLoss: ecrNum(x.stopLoss), timeInForce: x.timeInForce, status: "working" };
    if (o.type === "trailingStop") o.stopPrice = NaN;
    if (!o.dir || !o.type) no("rules");
    var bad = ecrCheck(o, I, quote()).filter(function (e) { return !e.warn; });
    if (bad.length) no("rules");
    if (tooLarge(o)) no("funds");
    if (o.type === "market") { atMarket(o); return out(o); }
    orders.push(o); touched = true;
    jump(last, true);
    return out(o);
  }
  function atMarket(o) { fill(o, ecrTick(o.dir > 0 ? ask() + slip : bid() - slip, I), o.quantity); }
  // Closes q of the position, or (q twice its size) turns it: at once and in one fill. The smallest and the largest order
  // are for new orders and do not count here, since a position may have been built from several, or be what is left of one.
  function leave(q) { atMarket({ id: "O" + (++seq), dir: -pos.dir, type: "market", quantity: q, filled: 0 }); }
  var broker = {
    placeOrder: function (x) { return answer(function () { return take(x); }); },
    modifyOrder: function (x, ch) {
      return answer(function () {
        var o = find(x), c = ecrCopy({}, o), k, keys = ["price", "stopPrice", "quantity", "trail", "takeProfit", "stopLoss"];
        for (k = 0; k < keys.length; k++) if (ch && keys[k] in ch) c[keys[k]] = ch[keys[k]] === null ? NaN : +ch[keys[k]];
        // A stop limit that was set off is a limit order: its stop has done its work, and cannot be set anew.
        if (o._on && c.stopPrice !== o.stopPrice) no("rules");
        if (!o.role && ecrCheck(o._on ? ecrCopy(ecrCopy({}, c), { type: "limit" }) : c, I, quote()).some(function (e) { return !e.warn; }) || c.quantity <= (o.filled || 0)) no("rules");
        if (!o.role && worth(c) > worth(o) && tooLarge(c)) no("funds");
        ecrCopy(o, c);
        if (o.type === "trailingStop" && ch && "trail" in ch) o.stopPrice = NaN;
        // At another price it is a new order to the market.
        if (["price", "stopPrice", "trail"].some(function (k) { return ch && k in ch; })) delete o._n;
        touched = true;
        jump(last, true);
        return out(o);
      });
    },
    cancelOrder: function (x) { return answer(function () { var o = find(x); drop(function (k) { return k === o; }); o.status = "cancelled"; return out(o); }); },
    closePosition: function (p, x) { return answer(function () { if (!pos) no("none"); var q = x && x.quantity > 0 ? Math.min(+x.quantity, pos.quantity) : pos.quantity; if (!ecrOnStep(q, I.lot)) no("rules"); leave(q); }); },
    reversePosition: function () { return answer(function () { if (!pos) no("none"); leave(ecrLot(pos.quantity * 2, I)); }); },
    modifyPosition: function (p, ch) { return answer(function () { if (!pos) no("none"); brackets(ch && "takeProfit" in ch ? ch.takeProfit : undefined, ch && "stopLoss" in ch ? ch.stopLoss : undefined); jump(last, true); }); }
  };

  // ---- what the chart is told ----
  function state() { return { orders: orders.map(out), positions: pos ? [outPos()] : [], executions: fills.map(function (f) { return ecrCopy({}, f); }), balance: { balance: cash, equity: cash + open(), available: lev && pos ? cash + open() - pos.quantity * Math.abs(last) * I.mult / lev : cash + open() } }; }
  function push() {
    if (!links.length) return;
    var s = state();
    links.forEach(function (L) {
      if (ecrOk(last)) L.t.setQuote(quote());
      if (opt.depth !== false && ecrOk(last)) L.t.setDepth(depth(24));
      if (touched || !L.n) {
        L.t.setPositions(s.positions).setOrders(s.orders);
        if (L.n) for (var k = sent; k < fills.length; k++) L.t.addExecution(ecrCopy({}, fills[k])); else L.t.setExecutions(s.executions);
      }
      L.t.setBalance(s.balance);
      L.n = 1;
    });
    sent = fills.length;
    touched = false;
  }
  // Made-up resting volume round the quote: the size at a price depends on that price alone, with a little noise a step.
  function depth(n) {
    var b = Math.round(ecrTick(bid(), I) / I.tick), a = Math.round(ecrTick(ask(), I) / I.tick), gap = Math.max(1, Math.round(Math.abs(last) * 0.0002 / I.tick)), out2 = { bids: [], asks: [] }, u = Math.max(I.lot, I.min) * 40;
    gap = [1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 5000, 10000].filter(function (g) { return g >= gap; })[0] || gap;
    function size(i, d) { var h = Math.imul(i ^ 0x5bd1e995, 2654435761) >>> 0; h = (h ^ (h >>> 13)) >>> 0; return ecrLot(u * (0.25 + (h % 1000) / 700) * (1 + d * 0.12) * ((h >>> 10) % 9 === 0 ? 3 : 1), I); }
    for (var k = 0; k < (n || 20); k++) { var x = Math.floor(b / gap) * gap - k * gap, y = Math.ceil(a / gap) * gap + k * gap; out2.bids.push([ecrStep(x * I.tick, I.tick, I.pdp), size(x, k)]); out2.asks.push([ecrStep(y * I.tick, I.tick, I.pdp), size(y, k)]); }
    return out2;
  }

  // ---- made-up prices ----
  var walk = opt.walk ? ecrWalk(ecrCopy({ tick: I.tick }, opt.walk)) : null;
  function toChart(b) {
    links.forEach(function (L) {
      if (!L.c) return;
      if (L.c.engine) L.c.update({ time: b.time, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume });
      else L.c.update({ t: b.time, o: b.open, h: b.high, l: b.low, c: b.close, v: b.volume });
    });
  }
  // The time that fills carry: the last one given; the computer's own while none has been.
  function clock(t) { t = ecrTimeOf(t); if (ecrOk(t)) { at = t; timed = true; } else if (!timed) at = Date.now(); }
  var sim = {
    broker: broker, instrument: raw, account: ecrCopy({ name: "Demo", currency: I.currency }, opt.account),
    connect: function (t, chart) { links.push({ t: t, c: chart, n: 0 }); push(); return sim; },
    tick: function (v, time) { clock(time); jump(typeof v === "object" ? +v.last : +v); push(); return sim; },
    bar: function (b) {
      var c = ecrNum(b.close), o = ecrPick(ecrNum(b.open), c), h = ecrPick(ecrNum(b.high), Math.max(o, c)), l = ecrPick(ecrNum(b.low), Math.min(o, c));
      clock(b.time);
      jump(o);
      if (c >= o) { walkTo(l); walkTo(h); } else { walkTo(h); walkTo(l); }
      walkTo(c);
      push();
      return sim;
    },
    quote: quote, depth: depth, state: state,
    // The same simulator answering at once and in the same step, whatever its latency: for walking through bars that are
    // already past before the chart is shown.
    instant: function () {
      var b = {}, wait = late;
      for (var k in broker) (function (k) { b[k] = function () { late = 0; try { return broker[k].apply(null, arguments); } finally { late = wait; } }; })(k);
      return { broker: b, bar: sim.bar, tick: sim.tick };
    },
    // The next request is refused with this reason, to see how a refusal looks.
    refuseNext: function (why) { refuse = why == null ? says.rules : String(why); return sim; },
    history: function () { return walk ? walk.bars.map(function (b) { return ecrCopy({}, b); }) : []; },
    // One made-up price: it moves the last bar (or starts the next) on the charts connected, and the orders with it.
    next: function () { if (!walk) return sim; var b = walk.next(); at = b.time; toChart(b); jump(b.close); push(); return sim; },
    start: function (ms) { sim.stop(); if (walk) timer = setInterval(sim.next, ms > 20 ? ms : 500); return sim; },
    stop: function () { if (timer) clearInterval(timer); timer = 0; return sim; }
  };
  if (walk) { timed = true; last = walk.bars[walk.bars.length - 1].close; at = walk.bars[walk.bars.length - 1].time; }
  return sim;
}
// Made-up prices: a seeded random walk, the same for the same options. bars of barMs each ending at end, about
// volatility (a fraction) a bar, each made of ticks steps so that its high and low are prices it passed; next() moves on
// by one step.
function ecrWalk(o) {
  var s = (ecrOk(+o.seed) && o.seed != null ? +o.seed : 20261222) >>> 0, p = o.start > 0 ? +o.start : 100, vol = o.volatility > 0 ? +o.volatility : 0.002, n = o.bars > 1 ? Math.min(20000, o.bars | 0) : 300, ms = o.barMs > 0 ? +o.barMs : 3e5, k = o.ticks > 1 ? o.ticks | 0 : 24, tick = o.tick > 0 ? +o.tick : 0.01, dp = ecDecimalsOf(tick);
  var end = ecrOk(+o.end) && o.end != null ? +o.end : Date.now(), t = Math.floor(end / ms) * ms - (n - 1) * ms, bars = [], cur = null, i = 0, lean = 0;
  function rnd() { s = (s + 0x6D2B79F5) >>> 0; var x = s; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }
  function gauss() { return Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd()); }
  function next() {
    if (!cur || i >= k) { if (cur) t += ms; lean = lean * 0.9 + gauss() * 0.12; cur = { time: t, open: p, high: p, low: p, close: p, volume: 0 }; bars.push(cur); i = 0; }
    p = Math.max(tick, ecrStep(p * Math.exp(vol / Math.sqrt(k) * (gauss() + lean / Math.sqrt(k) * 2)), tick, dp));
    i++;
    cur.close = p; if (p > cur.high) cur.high = p; if (p < cur.low) cur.low = p;
    cur.volume += Math.round(20 + rnd() * 120);
    return ecrCopy({}, cur);
  }
  while (bars.length < n || i < k) next();
  return { bars: bars, next: next };
}

export { ecrAddon, ecrSimulator, ecrWalk, ECR_WORDS, ecrInstrument, ecrStep, ecrTick, ecrLot, ecrParse, ecrType, ecrMoney, ecrOrder, ecrPosition, ecrProfit, ecrTypeAt, ecrCheck, ecrBracket, ecrBracketOf, ecrSize, ecrFigures, ecrPairs, ecrDepth, ecrRows };
