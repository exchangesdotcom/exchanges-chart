# Exchanges.com free chart library: changes

Versions follow semantic versioning: a fix raises the third number, an addition the second, and a change that would
break a page's code the first. `/lib/v1/` always holds the newest 1.x; `/lib/<version>/` holds one version and never
changes, so a page may pin it with an `integrity` attribute (the values are in `integrity.json` beside the files).

## 1.19.0 (December 2026)

**A reader can save a chart as a short video.**

- **"Save video"** stands beside "Save picture", and the Share window has the choice of a picture or a video. The 3D chart turns once all the way round or sways from side to side; the period, the last session,
  a trade or what came after a point the reader picks plays bar by bar; compared markets run a race. Only what the chart can show is offered. An MP4 file of 6 to 30 seconds, tall, square or wide, light or dark.
- **It is made in the reader's own browser.** Nothing is sent anywhere, and no server of yours or ours works for it. Your `brand`, your `share.credit` and the mark are on every picture; your theme's colours too.
- **New file**: `exchanges-chart.video.min.js` (and `.video.mjs`), 18 KB as sent. The whole library fetches it by itself at the first press, from the folder it came from, as it does with the 3D file; a chart nobody
  makes a video of loads nothing of it. **If you host the library yourself, copy this file too**; a bundler that takes `exchanges-chart.mjs` needs `exchanges-chart.video.mjs` beside it. With the core build, load it after `exchanges-chart.share`.
- **`video: false`** leaves the button and the choice out, for a price chart and for `surface()`. So does `share: false`. **`chart.video()`** and `surface.video()` open the window from a button of your own.
- **A page that loads `/lib/v1/` gets the button by itself.** A page that names a version, such as `/lib/1.18.0/`, stays as it is.
- Mended: in 3D the 2D / 3D toggle no longer shows through the Share window.

## 1.18.2 (December 2026)

**Nothing looks or works differently.** The library shares its code for pictures and for 3D with the charts of exchanges.com, which can now save a chart as a video.
The library and the widgets offer no video.

## 1.18.1 (December 2026)

**Nothing looks or works differently.** The 3D file shares its code with the charts of exchanges.com, which now show the volume under the candles in 3D by themselves.
In the library that strip stays off, as before: add the indicator `volume` to have it.

## 1.18.0 (December 2026)

**The 2D / 3D button is a small sliding toggle at the foot of the chart.**

- **It stands at the bottom right**, in the row of the dates under the price scale, at the same spot in 2D and in 3D, and is no longer in the toolbar. The chart is as high as before; dates and price tags keep clear of the toggle.
- **Its colour is the theme's accent**; `--ec-toggle` in your CSS gives it one of its own.
- `view3d: false` and `toolbar: false` leave it out. It is not in saved or shared pictures, nor in print.
- For a screen reader it is one switch that is on in 3D. Tab reaches it, Space and Enter turn the chart, and the focus stays on it.

## 1.17.1 (December 2026)

**Two faults on small charts, mended.**

- **An open menu stays open when the page puts in its prices**: `setOptions()` with nothing but `intervals`, `fetched`, `type`, `timeZone`, `ranges` or `period` no longer closes it. On a phone the first tap on "More chart tools"
  opened the menu and it went by itself when the page then fetched its prices. An add-on that joins with `use()` leaves it open too. Any other setting closes an open menu, as before.
- **In 3D the names of the indicators no longer lie on the price axis** of a low chart: the box makes room for them.

## 1.17.0 (December 2026)

**Charts open in 3D, and the indicators work there.**

- **A price chart opens in 3D**, with the button that leads back to 2D. The flat chart is drawn first, as soon as before, and the 3D chart fades in over it; nothing on the page moves.
  `view3d: "flat"` opens a chart flat and keeps the button; `view3d: false` is flat without the button. `chart.view3d()` in your code wins over both.
  **A page that loads `/lib/v1/` changes with this version by itself.** A page that names a version, such as `/lib/1.16.0/`, stays as it is.
- **The whole library fetches its 3D file by itself**, once for all charts, from the folder it came from, when a chart is near the screen: about 66 KB more as sent. With the core build load
  `exchanges-chart.3d.min.js` before you make the chart. Where the file cannot be had the chart stays flat. Who bundles a copy of `exchanges-chart.mjs` needs `exchanges-chart.3d.mjs` beside it.
- **A chart that shows what 3D leaves out opens flat**: chart types other than candles, hollow candles and bars, a log or percent scale, a replay, a strategy test, trading with a broker, drawing code of your own
  (`attach()`, a series of the type `custom`), shaded ranges, a price scale you set, company events, and a drawing under 260 by 220 pixels.
- **All indicators stand in the 3D chart** and turn with it: averages, bands and clouds among the candles; volume, RSI, MACD and the others in storeys under them, on the same columns. The menu Indicators, their settings and
  their names with their menus work in 3D, with undo. Your own indicators, formulas and series are there without a change. A candle's readout and the saved picture name them.
- **In 3D the events `crosshair` and `click` come** as on the flat chart; `toPNG()`, `picture()` and the Share window give the picture that is seen, and `{ flat: true }` the flat one; the Symbol button works; Type, Replay,
  Log and the other buttons that were grey lead to the flat chart and do there what they say.
- `getState()` keeps 2D or 3D where somebody chose it; states of earlier versions work as before. React, Vue and `<exchanges-chart>` take `view3d` and send the event of that name.
- A chart in 3D no longer draws itself again each second for the countdown of its last bar. Escape with the Share window open closes that window alone.

## 1.16.0 (December 2026)

**The drawing tools work in 3D.**

- **What the reader has drawn stands in the 3D chart** and turns with it, in the picture of the price: all 50 tools. Lines are sheets through the row of candles, so one sees which
  candles touch them or break through; ranges and positions are glass blocks; notes and labels stay upright to the reader. Drawings are in the saved 3D picture too.
- **The tools work there**, with a mouse, a finger and the keyboard: place, select, move, restyle, lock, copy, undo and remove. In 3D a click selects a drawing and a drag moves the selected one; every
  other drag turns the chart. It is one list of drawings with the flat chart: `getDrawings()`, `setDrawings()`, the event `drawings` and saved layouts are as they were. `drawTools: false` leaves the tools out in 3D as well.
- **A price for an alert can be chosen in 3D**, and the list of actions (Ctrl+K) works there.
- **Escape** lets go of one thing at a time: the drawing begun, the tool, the selected drawing, and only then the 3D view.
- It needs the drawing tools and `exchanges-chart.3d.min.js`, which is larger for it by about 13 KB as sent. A page without the 3D file loads what it did, but for half a KB. Flat charts and `surface()` draw as in 1.15.1.

## 1.15.1 (December 2026)

**3D charts turn at a calmer pace**, in `surface()` and in a price chart's 3D view.

- **A turn by hand has a top speed.** A drag, a finger let go and an arrow key held down with Shift turn the chart no faster than about 150 degrees a
  second, and tilt it no faster than about 110. What is faster is dropped, not stored up: the chart rests when the hand rests, and turns back when the hand does.
- **A dot of movement turns the chart by a third of a degree**; it was half a degree. A finger let go carries on for about a second at the most.
- Nothing else changes: `setView()`, the first view, Reset view, `autoRotate`, the zoom, one press of a key and every picture are as in 1.15.0.

## 1.15.0 (December 2026)

**3D charts can be looked at from underneath.**

- **The tilt goes on past level**, down to 83 degrees below, by mouse, finger and keys, in `surface()` and in a price chart's 3D view. What has fallen below
  zero then stands in front, lit from below, with the dates and names along the lowest edge and the readout beside what it is about. The chart still never goes
  over the top, and Reset view leads back.
- **`setView()` and `view` of `ExchangesChart.surface()` take a `pitch` below 0**, down to -1.45. Until now such a value gave the lowest look from above. A
  first view outside the limits is held to them.
- Nothing changes in a look from above: the first view, the way a drag turns the chart and every picture are as in 1.14.1.

## 1.14.1 (December 2026)

- **The mark opens its page.** A mouse's click on "Charts by Exchanges.com" opened nothing, on price charts and in 3D: the chart took the press for the
  start of a drag. A click now opens the link, and so does one on the name you set with `brand`. A drag that starts there still moves the chart. A
  tap and the Enter key worked before, and do so still.
- Nothing else changes: every chart, option and file works as in 1.14.0.

## 1.14.0 (December 2026)

**Your own name on the chart, free for everybody, and a build that anybody can run.**

- **`brand` needs no key.** `brand: { text: "Your Brand", href: "https://www.example.com/" }` puts your name in the chart's corner, above the mark
  "Charts by Exchanges.com", and in the pictures the chart saves. Until 1.13.0 it showed only with a business licence's key, and no key was ever
  issued. `licenceKey` is still accepted, so that a page written for it goes on working; it is needed for nothing. The mark stays, as before.
- **The build is public.** The repository <https://github.com/exchangesdotcom/exchanges-chart> now holds the script that makes the library's files
  from its source: `npm install`, then `node build/build.mjs`. With `--check` it compares each file it made with the released one, and every file
  of this version comes out the same, byte for byte. `exchanges-chart.source.json` holds the build's own scripts too, and names the stylesheets
  as that repository has them.
- Nothing else changes: every chart, option and file works as in 1.13.0.

## 1.13.0 (December 2026)

**The library is open source.** From this version on it comes under the Apache License 2.0, and its source is public:
<https://github.com/exchangesdotcom/exchanges-chart>. Nothing in the library itself changes: every chart, option and file works as in 1.12.4.

- **The licence** is the Apache License 2.0, word for word in `LICENSE.txt`. You may use, copy, change and hand on the library, in commercial
  products too, as before; what is new is that you may change it and hand the changed version on.
- **The mark stays the credit.** `NOTICE.txt`, new beside the files, says whose work the library is. The mark "Charts by Exchanges.com" on each
  chart, with its link, is how a chart says so: please keep it. The library leaves it in place by itself, as it always did.
- **The names stay ours.** The licence gives no right to the names ExchangesChart and Exchanges.com: a changed version that is handed on needs
  a name of its own.
- **The source** is in the repository, file by file, and beside the released files as `exchanges-chart.source.json`, which names each file and
  says how they are joined into the files a page loads.
- Versions before this one keep the terms they came with.

## 1.12.4 (December 2026)

The small faults a reading of the whole code found. One picture of a chart that was working changes: a replay begun with All pressed.

- **Clocks that change.** A bar at the moment a zone's clocks change stands in the right hour: the change was found only to within a minute, so an
  hour of minute bars there fell apart into 1 and 59, and where clocks change at midnight the day made from hours was wrong too. The hour that comes
  twice when clocks go back is two bars, not one of 120 minutes. An interval of whole days or weeks written in minutes or hours ("48h", "10080") is
  days and weeks; other counts longer than a day ("36h") are not offered, and used to give one bar a day under that name.
- **Dates that do not exist are refused**: "2026-02-30" was read as 2 March, "T25:00" as the next day, month 14 as February of the year after. Such a
  bar is skipped and said on the console; "T24:00" stays the end of the day. A time as a text or an object beyond what a date can hold (the year 300000)
  is refused the same way; it stopped every picture after it with "Invalid time value".
- Columns of closes and volumes whose first volume is no amount (negative, infinite) drew no volume at all.
- Two charts given the same columns: after the first live price one of them could draw a low or a high it does not hold.
- With the period All pressed, each new live bar moved the oldest bar out of the picture. Only the right edge moves now. So a replay begun with
  All pressed shows its bars from the first one, without three empty places on their left, and each step widens the picture; the oldest bars left
  it step by step.
- A 3D surface made with `data: null` threw in `setOptions()`.
- **The mark stays on every picture.** `ctx.canvas()` of an add-on always draws "Charts by Exchanges.com"; the picture without it is handed only
  to the library's own share file, which sets the mark on the card it makes. A page's own add-on had the bare picture one call away.
- The share file's `strict` reading of a link also takes a drawing's colour only when it is a colour, and a drawing's colour is written into the
  page as a colour and nothing else.
- A compiled formula, which is kept, no longer keeps the arrays of its last run.

Trading from the chart (the trading file):

- A line dragged while the broker pushed a part fill goes on from what was pushed; the request carried the order as it was when the drag began.
- The ticket sends only what the reader changed, on the tick and the lot: a broker's price between two ticks, dust in a quantity or a look at the
  stop in percent went out as changes.
- "Save changes" asks about a price past the market and about an old quote, as a drag of the same line does.
- A new order that the broker's answer refuses is said to be refused; the reader got "Sent".
- An order, position or fill whose side or type is unknown is left out and named on the console. It was drawn as a Buy or as a market order.
- "Size from risk" turns stops given in money into prices; the stop and the size were worked out from each other.
- A dragged trailing stop lands where it was dropped. Its distance was counted from the middle price, half a spread away.
- Escape closes a question wherever the focus is, and a question about a position ("Close Long 2?") ends when that position is gone or has
  turned: Confirm closed the short that had taken its place.
- Large quantities no longer leave a trade of 2.3e-11 that paired with the next fill.
- The simulator: `leverage` caps the position an order would leave, not one order's value; a spread of an odd number of ticks is that wide;
  `bar()` takes prices written as text, as `tick()` does; a fill has a time when the prices came without one; an order filled in parts gets its
  next part at the next price; a stop limit already set off can be changed.

The strategy test (the strategy file):

- A position open when the last bar has no price is closed at the last close; a long whose equity a price under nought has used up is closed, as
  a short is; buy and hold no longer buys at an open of 0, which gave an endless return.
- The lines of the examples ("20-bar high", "10-bar low", "Middle") are named in the chart's language: new words `ecbExHigh`, `ecbExLow`, `ecbExMid`.

## 1.12.3 (December 2026)

The rest of what a test that set out to break the chart found: nothing here changes a chart that was working.

- **A long text no longer holds the page.** 300,000 spaces pasted into the command box, the symbol search, the box that moves a line or the indicator
  search held the page for 16 seconds, and Firefox gave up. The boxes take 300, 80, 40 and 60 letters now, and a text is trimmed at once whatever its
  length. A chart name, a credit or a 3D title of thousands of letters made the picture to share, "Save picture" and the Share window take seconds or all
  of the page's memory: a text in a picture is read to its 2,000th letter, a long word is cut at the width at once, and a credit takes no more than four
  tenths of the picture, ending in "…".
- **Heavy loads have an end.** A frame draws the later 2,000 of the markers in view and of the shaded ranges in view (200,000 markers took four
  seconds a frame), and a chart keeps the first 2,000 lines of `setLines()`. Live bars that piled up while no frame came (a tab in the background) go
  on the chart over the frames it takes, some 12 ms in each, and the page answers meanwhile: 400,000 of them held it for 20 seconds. `flush()`,
  `getData()` and `setData()` still take them all at once. 500 "VWAP from a point" drawings on 200,000 bars kept two gigabytes of memory, and keep a
  few megabytes now, with the same figures to the last digit.
- **A chart whose element is taken out of the page without `destroy()` gives its memory back.** It held on to the document, and 100 such charts kept 131 MB.
  While its element is out of the document a chart now holds nothing of the page, and has everything again when the element is put back. Still call
  `destroy()`: a datafeed you subscribed goes on calling the chart until you do, and Safari keeps a chart that was made and taken out before it was ever shown.
- **A datafeed's own `reload()`** is answered at once the first time and then once in 5 seconds: a feed that asked at every price sent 70 requests a
  second to its own server. `chart.reload()` from your code is yours to decide.
- **Times in microseconds and nanoseconds are read as what they are** (numbers from 1e14 and from 1e17). One such stamp in `update()` used to be taken
  as a day in the year 58,000, after which every real bar was dropped as older; a nanosecond stamp stopped the chart with "Invalid time value". A number
  from 1e20 on is no time. A marker, a line or a range at a time no date can hold is left out.
- A chart inside a shadow root (a web component) gets its stylesheet in that root; it was put in the page, where it does not reach.
- An element wider or taller than a canvas can be (32,767 px, or 260 million pixels in all) is drawn with fewer pixels a point. Firefox threw
  "Canvas exceeds max size" and other browsers showed nothing.
- On a page that adds a property to `Object.prototype`, `create()` says so in plain words; it used to fail with "setAttribute is not a function". The
  chart cannot work on such a page: take the property off, or define it with `enumerable: false`.
- `setOptions(5)`, `setOptions({ indicators: 5 })` and `create()` with `indicators` that is no list are taken as nothing given; `listen({ speed })` with
  a speed there is not keeps the speed it had. Each ended in an error from inside the library.
- Point and figure, and the baseline type, with prices at the very edge of what a number holds (1e308) draw and return; the first never came back.
- Firefox: sound that the browser refuses, and a picture for the Share window that is no longer wanted, leave no "Uncaught (in promise)" on the console.

## 1.12.2 (December 2026)

Faults found in a review of the code, each mended with a test.

- **Days, weeks and months written at 00:00 UTC keep their own date in every time zone.** With `timeZone` set to a zone west of UTC, the bar of 20
  December was written as 19 December. And `tick()` looked for a trade's bar by the zone's midnight: with such bars the trade was dropped in zones east
  of UTC and began a second bar for the same day in zones west of it. Bars written at 00:00 UTC are now taken as UTC days, as the chart already took them
  when it made weeks of them. Bars you write at your own zone's midnight, and days made of trades alone, are that zone's days as before.
- **Company events stand on the exchange's days.** On minute and hour bars a reader who chose another time zone in Appearance saw the marks move: in
  Tokyo or Sydney the ex-dividend mark stood in the session before. They are placed by the chart's own `timeZone` now, and a date in a card is the
  event's calendar day for a reader anywhere.
- **A price typed to move a line keeps its decimal point in every language.** "70250.5" typed in German, Spanish, Italian or nine other languages was
  read as 702505. A point or a comma is the sign between thousands only where it can be one; otherwise it is the decimal sign. "1.250" in German is
  still 1250.
- `destroy()` tells the feed of `fetched.load()` to stop, by calling the function it returned. It did not, and a feed that asks again on a timer went on asking.
- Trading: the ticket refuses a stop loss or a take profit on the wrong side of the market, as dragging it does, and an empty price box. One that waits
  for an order not yet filled is judged by that order's price.
- Trading: an error in a page's own `request` or `result` listener no longer locks the order; it is reported on the console.
- Trading simulator: closing or reversing a position is no longer refused because it is larger than the largest order, or smaller than the smallest. The
  ticket can change the stop of such a position.
- Trading: `chart.trading(null)` takes all its listeners away; a right click was still answered before.
- Trading simulator: a stop limit order set off inside a bar fills there when the price is within its limit.
- Trading: money in a coin shows its digits (`0.00042 BTC`, not `BTC 0.00`), and currencies with three decimals keep small amounts.
- Strategy test: with "Long and short", a long closed by `short()` now becomes a short at that open. Before, it was bought again at the same price when
  `buy()` was true too, and the costs were paid twice.
- Strategy test: the Sharpe and Sortino ratios count whole months only, and are not given for under eleven of them. A test over a few days could show
  a ratio in the hundreds.
- Strategy test: a new price no longer clears the split, the sweep, the chosen trade and the opened list, and steady ticks no longer keep the test from
  being worked out again.
- The files no longer carry the credits of Exchanges.com's own data sources, which only its own pages show.

## 1.12.1 (December 2026)

- **A price scale can no longer run off the end of the numbers.** On a log scale, some 47 notches of the wheel over the price axis took the top of the
  scale past the largest number there is, and the page stood still in every browser until the tab was closed. A few drags of the axis, Shift+Down held
  down or a finger's drags did the same; so did one price of 1e290 or more on a log chart, and `setPriceRange()` called before the chart was first drawn or
  straight after `setOptions({ scale })`. Every pane's scale now stops at firm limits, however it is moved, and `setPriceRange()` reads its prices by the
  scale the chart has now. A label of a value past every price is written short (1E300).
- **A formula's functions of the bars count the work they take.** `cci()`, `stoch()`, `atr()`, `adx()` and the others each counted two steps, whatever
  their length. A formula of some 200 long `cci()` passed the check and held the page for seconds, again with every new bar, and a share link could carry
  such formulas. They are refused now ("Too much work for each bar"). A formula a person writes is not touched: all thirteen of these functions in one
  formula still run on 100,000 bars. One made of very many of them may be told that a very long history is too much work.

## 1.12.0 (December 2026)

- **3D bars can be round, and each row can have a colour of its own.** Three new options of `ExchangesChart.surface()`; a chart that sets none of them
  is drawn as before.
  - `barShape: "tube"` draws round bars. Where there are many columns and few rows, boxes stand as walls that hide what is behind them, and tubes do not.
  - `rowColors: ["#e2620f", "#1f6fd6"]` gives each row its colour, or a list of colours from the smallest figure to the largest; `null` leaves a row
    as it was. The colour key then has a scale for each row, on the page and in a saved or shared picture (up to 8 rows).
  - `shades: "strong"` runs each colour from pale to dark, on a dark background from deep to light, so that figures are easier to tell apart by colour.
    It works on the surface too.
- 3D: figures in one colour (`tone: "accent"`) that are all nought, such as a month without rain, stand on an axis from 0, no longer in the middle of one
  from below nought.

## 1.11.1 (December 2026)

- Vortex and Mass index need each bar's high and low. On prices that have closes alone they drew a flat line at 1 and at 25; now the menu greys them there and
  says why, and a chart that was given one leaves it out.

## 1.11.0 (December 2026)

- **Sixty more indicators, 149 in all.**
  - Averages: two and three moving averages, the cross of two with its marks, a channel of the highs' and the lows' average, the average of a
    longer interval (its last finished bar, so the line never changes afterwards), Hamming, time series forecast; average, median, typical price and weighted close.
  - Trend and stops: ATR trailing stop, Wilder's volatility stop, DeMark's projected range, chop zone, vertical horizontal filter, random walk index,
    R-squared, trend strength index, accumulative swing index, standard error and its bands.
  - Momentum: RSI with its divergences drawn, absolute price oscillator, relative and stochastic momentum index, Schaff trend cycle, Chande forecast oscillator, rank
    correlation index, smoothed rate of change, Sonar, disparity index, pretty good oscillator, Qstick, z-score, two psychological lines, AB ratio, advance/decline of the bars, binary wave.
  - Volatility: true range, average day range, Chaikin, Garman-Klass and zero-trend volatility, ulcer index.
  - Volume: volume delta (estimated from the bars), net volume, volume by more or less than the bar before, its rate of change, volume ratio, negative and positive volume index,
    Williams accumulation/distribution, trade value.
  - Price patterns: fair value gaps and order blocks, as boxes that end where the price filled or broke them.
  - Two markets, with one of the Compare menu: spread or ratio, correlation of the logarithms, beta.
- The search box of the Indicators menu finds an indicator by the other names it goes by: "golden cross", "price channel", "cumulative volume delta".
- An indicator of your own (`registerIndicator`) keeps its name when the library has one of that name: yours is used. Only the first ones, such as
  `sma` and `rsi`, are refused as before. So a new indicator of ours, `spread` or `beta` for one, breaks no page that had the name first.
- A finger held on the chart shows the crosshair every time in Firefox: about one hold in fifteen was missed there.

## 1.10.1 (December 2026)

Fixes for the Share button of 1.10.0. Pages that load `/lib/v1/` have them already.

- 3D: a picture shared or saved from a narrow chart, as on a phone, has its whole title, in as many lines as it needs; the figures under the
  colour key no longer lie over one another, and the mark no longer meets the numbers of the axes.
- In a low chart or frame, what the Share window says ("The picture was saved.") no longer covers the button that was pressed.
- A page's own styles reach less far into the chart: `* { min-width: 0 }` pushed the Share button off a phone's row, and rules such as
  `.dark a { color: #fff }` hid the names in the Share window and the link of the source.
- In a frame whose page does not allow downloads (`sandbox` without `allow-downloads`), and in one where the chart cannot know, the window no longer says
  that the picture was saved, but that the browser was asked to save it.

## 1.10.0 (December 2026)

- **Every chart now has a Share button**, also on a page that changes nothing: readers save or copy a picture, or send a plain link to the
  page the chart stands on. `share: false` takes it away. In a frame, and on a page that is not on the web, there are pictures alone. It needs the whole library, or the
  core with `exchanges-chart.share`; the core alone has no button.
- The plain link is the page's address without the part after `#` and without what only says where a visitor came from (`utm_source`
  and the like). It carries no drawings or settings, and the window says so. For links that do, give `share: { url }` as before; `url: "page"` is
  the plain link with a `title` or `credit` of your own. `share: true` and `share: {}` stay pictures alone.
- **3D charts have it too**: `ExchangesChart.surface()` takes the same `share`, and its handle `share()`; the picture is the one shown. The 3D file needs the share part for it.
- The button is in sight at every width, never in the "…" menu, with its word where there is room. In a narrower toolbar Undo and Redo
  go into that menu a little earlier than they did.
- The window has WhatsApp, email, X, LinkedIn, Facebook, Telegram, Teams and Reddit, each with its mark; they are ordinary links, and nothing of theirs is
  loaded. On a phone or tablet the device's own apps come first; where the browser refuses them, the button is left out or the window says so.
- The words of a post are your chart's name, else your page's title. They no longer say "on Exchanges.com" on your site.
- Shared pictures have your own series, panes and primitives (`addSeries()`, `addPane()`, `attach()`), which were missing. Orders and positions
  of the trading add-on stay out of them, as alerts do.

## 1.9.0 (December 2026)

- Replay keeps the future to itself: drawings, markers, orders and alerts of later days stay out of sight until the replay reaches
  them. A line given to `setLines()` may carry `t`, the time it holds from. A replay goes on at the same moment when the
  reader changes to an interval the page fetches; before, it ended.
- A drawing's label is written only while the drawing is in view. Labels of drawings further off gathered at the chart's edge.
- By touch, a drag that starts on a drawing scrolls the chart; a tap selects the drawing, and then it moves. A locked drawing
  never stands in the way.
- Ctrl or Cmd with C and V copy a selected drawing and paste it, on another chart of the page too.
- Escape closes every menu and window of the chart wherever the focus is in it, and the focus goes back to what opened it.

## 1.8.2 (December 2026)

A fix for every page with a 3D chart: please update. Pages that load `/lib/v1/` have it already.

- 3D: a chart with long names for its rows, on a narrow screen or zoomed in, could stop the whole page at some angles while it was turned.
  All versions since 1.3.0 have this fault.
- 3D: after a touch whose end the phone never reported, the next finger zoomed the chart instead of turning it.
- 3D: `setOptions()` no longer makes the buttons above the chart anew each time, so a button keeps the keyboard's focus.
- 3D: a chart let go while turning stops when it is off the screen, and draws no picture twice.

## 1.8.1 (December 2026)

- For people who speak to their computer or listen to it: the names of the buttons TP and SL on an order, and of the rows in the
  Indicators menu, begin with or hold the letters seen on them.
- The key 0 and "Reset the view" say the bars in view once the view is back. They said the ones before it, and a zoom key pressed at once afterwards was lost.
- The small words "Buy" and "Sell" on the price buttons, and "Free" on the strategy test, stand out more from their background.

## 1.8.0 (December 2026)

- Twenty more drawing tools, 50 in all: XABCD and ABCD patterns, head and shoulders, Elliott waves (1 to 5 and A to C); Fibonacci
  channel, circles and time extension, Gann fan and Gann box; triangle, circle, ellipse, polyline, path with arrow, curve and
  highlighter; a price label, VWAP from a point and the volume profile of a range.
- Drawing at ease: favourites at the top of the Draw menu, a tool that stays chosen (`drawStay`), all drawings locked at once
  (`drawLock`), and a list of the drawings to select, hide, lock or remove each. A drawing's style can become the usual one for its
  tool. A drawing may be `hidden`, or shown only on bars of some lengths: `show: ["hour", "day"]`.
- Twenty more indicators, 89 in all: session volume profile, market profile, volume oscillator, balance of power, Williams
  Alligator, Guppy multiple moving averages, envelopes, ATR bands, Chande Kroll stop, Elder impulse, least squares moving average,
  linear regression slope, Chande momentum oscillator, KDJ, relative vigor index, relative volatility index, SMI ergodic oscillator,
  accelerator oscillator, mass index, and the correlation with a compared market.
- Formulas: `input(14, "Length", 1, 200)` is a number the reader changes in the indicator's settings without touching the text. From
  code: `{ type: "formula", src, inputs: { Length: 20 } }`. `higher("day", sma(close, 20))` reads a longer interval on a chart
  with shorter bars, always its last finished bar, so that no formula sees the future.
- The strategy test: a button tries 49 settings at once, choosing on the first 70% of the bars and testing the best on the 30% held
  back; a formula's `input()` numbers have boxes of their own.
- The order ticket reads an amount typed the other way round, such as `1.234,56` on an English page, as it is meant.
- Drawings, layouts and links kept by earlier versions open as before. A formula of your visitors that already has a name `input`
  or `higher` of its own keeps its meaning.

## 1.7.0 (December 2026)

- `chart.strategy()`: the strategy test from code, with types. `chart.strategy({ src, settings }).run()` tests the rules on the
  chart's bars and returns the trades, the figures and the money after each bar. `chart.engine.lab` works as before.
- `chart.setChange({ pct, value, label })`, and the option `change`: the change shown beside the price, when your own figure is
  not the last close against the one before, such as a change over 24 hours. The label says which it is.
- The types name all the indicators, so that an editor suggests every one of them; until now they named 28.

## 1.6.2 (December 2026)

- `setRanges()` draws a see-through colour, such as `"#2563eb40"` or `"rgba(37, 99, 235, 0.25)"`, as it is given. Until now it
  was made faint once more and could hardly be seen. A full colour is still made faint by the chart, and looks as before.
- The option `height` in an element that has a fixed height of its own: the chart, its buttons and its panels now stay inside the
  element, and no longer run over what stands below it. The same goes for `ExchangesChart.surface()`. An element without a
  height, with a least height, or one that scrolls gives the chart the height asked for, as before.

## 1.6.1 (December 2026)

- A misspelled name is no longer passed over in silence. An indicator, a setting of an indicator or a chart type that the chart
  does not know is still left out, and now the browser's console says which, once, with the name that was probably meant:
  `there is no indicator "bollinger". Did you mean "boll"?`
- The documentation has moved to https://chart.info/docs.

## 1.6.0 (December 2026)

- Long histories open at once: the prices are drawn first, and from 5,000 bars on the indicators follow in short steps between
  frames, each as it is ready, so that the page stays free. A chart of 100,000 bars with twenty indicators shows its first
  picture more than thirty times sooner than before; nothing in the figures or the picture has changed.
- Adding an indicator, a live price, zooming, dragging and Renko, line break, Kagi, point and figure and range charts are
  faster too, and a live price is drawn in the very next frame. Bars handed over as `Float64Array` columns are read once.
- Older bars that a datafeed brings when the reader scrolls back join the chart without the rest being read again.
- Company events: load the new file `exchanges-chart.events.min.js` after the library and give the datafeed `getEvents()`, or
  the chart `events`. Earnings, dividends and share splits stand on the time axis, each with a card that opens by mouse,
  touch or keyboard.
- One enormous bar of volume no longer flattens all the others: it is drawn cut, with a mark, and a switch shows it whole.
- A period button and Remove all are one step of undo each; volume indicators say why they are not offered where a market has
  no volume; a finger held on the price axis stretches the scale; on a small chart menus open at their button.

## 1.5.1 (December 2026)

- A chart that starts with `appearance: { pair: "blue" }`, or another pair or colours, shows them from its first picture. Until
  now they showed only where `colors` was given too. The same goes for a reader's own choice kept from an earlier visit.
- With the 3D Compare picture open, `setCompare()` changes its ribbons at once, on a chart without a toolbar too.
- The price ladder fills the room it has: opened in the same step as the chart is made it had only seven rows, and it kept its
  number of rows when the chart grew or shrank.

## 1.5.0 (December 2026)

- Any grid of figures as a 3D chart: `ExchangesChart.surface(element, { data: { z, rows, cols } })`, with
  `exchanges-chart.3d.min.js` loaded. It draws a shaded surface or 3D bars (`mode`) that the reader turns, tilts and
  zooms by mouse, touch or keyboard, with a readout, a colour key, a data table and a saved picture. `base` is the figure
  it stands on and is coloured from (`"min"` for levels such as a volatility), `format` writes the figures, and themes
  and brand colours are those of the price chart. It draws on a plain canvas: no WebGL, so a page may hold dozens.
- The chart's words in 30 languages, ready to hand over as `labels`: `exchanges-chart.words.de.json` and the like, one
  small file a language.
- The terms in writing, `LICENSE.txt`: free for any use, commercial ones included, while the mark stays.
- On a phone the tags of orders and positions no longer cover the market's name.

## 1.4.0 (December 2026)

- The 3D price picture has what stands on the chart at a price: the markers and lines of `setMarkers()` and `setLines()`,
  and with `chart.trading()` the orders, the positions with their take profits and stops, and the fills with a dotted line
  from each entry to its exit. Orders can be placed while the chart is in 3D; their lines are dragged on the flat chart.
- The 3D view keeps its place when trading's ticket or ladder is open beside the chart.
- Between 560 and 720 pixels wide the 3D view's buttons show icons alone, so that they stay on one row.

## 1.3.0 (December 2026)

- A chart in 3D. Load the new file `exchanges-chart.3d.min.js` after the library (the whole one or the core) and every
  chart has a 3D button, which reads 2D while the chart is turned. It shows the prices as candles the reader can turn,
  the series of `setCompare()` side by side as change since the first bar in view, or the volume by price and date.
  Nobody who does not load the file downloads anything more.
- From your code: `chart.view3d("price" | "compare" | "volume")`, `chart.view3d(false)` for the flat chart and
  `chart.view3d()` for what is shown; the event `view3d`; the option `view3d: false` for a chart without the button.
- Its words are in `exchanges-chart.words.json` with the others and are translated the same way, through `labels`.

## 1.2.0 (December 2026)

- Every chart, and every picture it saves or shares, carries the mark "Charts by Exchanges.com" in its corner: a small
  graphic in place of the text "Free chart by Exchanges.com", the same in every language, linking to
  https://exchanges.com/ (with `rel="nofollow"`, so that the link has no bearing on your site in search engines).
- A business licence (`licenceKey`) now adds your own name (`brand`) above the mark; it does not take the mark away.
- The label `libCredit` is gone; a page that still passes it is unharmed.

## 1.1.1 (December 2026)

- With `session` set, the 1D and 5D buttons show the last one and the last five trading days instead of 24 and 120 hours.
- Anything that starts again with the day, the week or the month (VWAP, the lines between days) goes by the chart's own
  time zone when a reader chooses to see the times in another.
- Charts kept in step with `sync()` stay right when one of them changes to an interval the page fetches.

## 1.1.0 (December 2026)

Added, with nothing taken away: code written for 1.0.0 runs unchanged.

- More series on a chart: `chart.addSeries({ type, pane, scale, data, ... })` with the types line, area, histogram,
  candles, bars, baseline, step, markers, band and custom. Each is aligned on the main bars' times and is in the
  legend, the crosshair's readout, the data table, the saved picture and the scale. `scale: "left"` gives a pane a
  second price scale; `scale: "none"` keeps only a series' shape.
- More panes: `chart.addPane({ height, title })`, with `move`, `resize`, `collapse` and `remove`.
- Your own indicators: `ExchangesChart.registerIndicator({ id, name, params, inputs, pane, compute, back })`. They are
  in the Indicators menu and the command palette and are kept in a saved layout like the built-in ones.
- Primitives: `chart.attach({ draw, drawOver, hitTest, onClick, onHover, autoscale, axisLabels })`, with
  `chart.coords` (time and x, price and y, bar index) and the pixel ratio handled.
- Events: `click` (with what was hit), `scale`, `drawing` (create, change, remove, select), `symbolInfo`, `symbolPick`.
- The mouse wheel over the price axis zooms that pane's price scale; `chart.getPriceRange()`, `chart.setPriceRange()`.
- The whole chart as JSON: `chart.getState()` and `chart.setState()`, and as a short text for a link:
  `ExchangesChart.packState()` and `readState()`. `options.share` puts a Share button on the chart, `chart.picture()`
  makes pictures in the sizes posts use.
- Trading from the chart: `chart.trading({ broker, account, instrument })` with orders and positions as lines to drag,
  brackets, an order ticket, a price ladder, market depth and an account panel; `ExchangesChart.tradingSimulator()` is
  a paper broker for demonstrations and tests.
- 41 more indicators (69 in all), any of them on the chart as often as the reader likes, each with its own settings,
  colours and lines; anchored VWAP, volume profiles, pivot points and candlestick patterns among them.
- Undo and the command palette from your code: `chart.undo()`, `redo()`, `history()`, `commands()`, `runCommand()`,
  `openCommands()`, `closeCommands()` (with the types add-on on the core build).
- Intervals made from the bars of `setData()`, trading sessions, separators between days and a countdown to the next bar.
- A reader can move every line, drawing, pane and scale with the keyboard or with single clicks, listen to the prices
  as notes (`chart.listen()`), and choose colours and shapes in an Appearance dialog (`chart.setAppearance()`).
- A live price costs the same however long the history is: about 2 ms with 100,000 bars and six indicators.
- Datafeed adapters, `ExchangesChart.feeds`: `udf(baseUrl)` for a server that speaks the public HTTP format,
  `fromJsApi(datafeed)` for callback-style client code, `socket({ url, subscribe, parse })` with heartbeat, reconnect
  and gap refill, and `poll(getBars)`. A datafeed may now have `ready`, `resolveSymbol`, `searchSymbols` and
  `getMarks`: the chart takes the symbol's name, price format and intervals from it, shows its marks as markers and
  has a symbol search in its toolbar.
- Files: a smaller core build (`exchanges-chart.core.min.js`) with the drawing tools, chart types, indicators, formulas,
  sharing, trading and datafeeds as add-on files; a strategy test (`exchanges-chart.strategy.min.js`) for either; `exchanges-chart-react.mjs`, `exchanges-chart-vue.mjs` and `exchanges-chart-element.mjs` (the
  `<exchanges-chart>` element); `integrity.json`; this file.

## 1.0.0 (18 December 2026)

The first version: bars in every usual form, live updates and ticks, intervals, the datafeed adapter, themes and
brand tokens, the made-up random-walk feed, UMD and ES module files and TypeScript types.
