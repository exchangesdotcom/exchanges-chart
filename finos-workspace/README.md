# ExchangesChart for FINOS Workspace

A widget plugin for [FINOS Workspace](https://github.com/finos-labs/finos-workspace). It adds two widgets to a dashboard, both drawn with the open-source library
[ExchangesChart](https://chart.info):

| Widget | Type in `widgets.json` | What it draws |
|---|---|---|
| **Price chart** | `exchanges-price` | Candlesticks from the rows that a backend returns, with the library's indicators, drawing tools, chart types, replay and 3D view |
| **3D surface** | `exchanges-surface` | A grid of figures that the reader can turn, such as implied volatility by strike and expiry, with gaps where there is no quote |

It is made by Exchanges.com. It is not part of FINOS Workspace, and FINOS has not reviewed it.

| Light | Dark |
|---|---|
| ![A price chart in light mode, with made-up prices](pictures/price-light.png) | ![The same chart in dark mode](pictures/price-dark.png) |
| ![A volatility surface in light mode, from made-up quotes](pictures/surface-light.png) | ![The same surface in dark mode](pictures/surface-dark.png) |

All prices and quotes in the pictures and in the example backend are made up.

## What a reviewer will want to know

- **It asks for no address outside the frame.** The manifest has no `csp`, no proxies, no server code and no secrets. All the code is in `entry.js`.
- **`entry.js` begins with two released files of the library, byte for byte as they are in the npm package `exchanges-chart` 1.14.1**
  (`exchanges-chart.min.js` and `exchanges-chart.3d.min.js`). This package's own code follows them and is not shortened, so it can be read there.
- **The build gives the same bytes every time**, so you can build the package yourself and compare the digest.
- **Names from a backend are shown as text**, never as markup.

It asks for five permissions. When an administrator takes one away, the rest goes on working:

| Permission | What for | Without it |
|---|---|---|
| `core:data:read` | The prices or figures to draw | Nothing can be drawn |
| `core:state:write` | Keeps the reader's indicators, drawings, chart type and view with the dashboard | They are gone when the dashboard is opened again |
| `core:export:provide` | The card's **Export** entry: a PNG picture, and the figures as CSV | No **Export** entry |
| `core:download:save` | The chart's own **Save picture** button | The button says that the dashboard does not allow it |
| `core:ui:open-link` | Opens the link of the mark "Charts by Exchanges.com" and of your data's source, after the host has asked the reader | The chart shows the address instead |

## Build it

You need Node 20.12 or later.

```bash
npm ci
npm run build
npm test
```

The build writes `dist/exchanges-chart/1.0.0/` and prints its checksum and digest.

## Put it on a deployment

1. Copy `dist/exchanges-chart/1.0.0/` into the plugins folder of the deployment (`WIDGET_PLUGINS_DIR`), as `exchanges-chart/1.0.0/`.
2. Check it with FINOS Workspace's own validator, from its folder `backend-api/backend`:

   ```bash
   python -m scripts.plugin_check <plugins folder>/exchanges-chart/1.0.0
   ```

3. In **Admin Portal**, **Widgets**, **Deployment**: select **Rescan**, review what the version asks for, and approve it.
4. Turn it on for your organisation, and give it to a role under **Roles and Access**. Nobody can use a plugin without a role that has it.

Where versions must be pinned, add the digest that the build printed to `WIDGET_PLUGINS_PINS`. FINOS Workspace's own documentation describes these steps in full under "Deploy a widget
plugin" and "Review and enable a widget plugin".

## Try it with made-up prices

```bash
npm run backend
```

This starts a small backend at `http://localhost:7801` with four widgets: daily prices of two made-up markets, minute prices that move every five seconds, a volatility
surface, and a grid of monthly returns. Add that address under **Connections**. When FINOS Workspace runs in Docker on Linux, start it with
`HOST=0.0.0.0 npm run backend`, so that the containers reach it. `PORT` changes the port. It is for trying things on your own computer, not for a server.

## What your backend returns

### Price chart

The plainest answer is a list of rows:

```json
[
  { "time": "2026-12-14", "open": 101.2, "high": 104.9, "low": 100.8, "close": 104.1, "volume": 18200 },
  { "time": "2026-12-15", "open": 104.1, "high": 105.3, "low": 102.6, "close": 103.0, "volume": 15100 }
]
```

- `time` is a date, a time in ISO 8601, or Unix seconds or milliseconds. It is the start of the bar. A time without a zone is UTC.
- Only `time` and `close` are needed. Without open, high and low the chart draws a line.
- Rows may also be lists, `[time, open, high, low, close, volume]`, or have short names, `{ t, o, h, l, c, v }`. One list for each column works too: `{ "t": [...], "c": [...] }`.
- The order does not matter. Of two rows with the same time the last one stands.
- A row that cannot be read is left out, and the card says how many were.

To say more, put the rows in `bars` and add what you need. All of it may be left out:

```json
{
  "symbol": "ACME",
  "name": "Acme (made up)",
  "bars": [],
  "timeZone": "America/New_York",
  "session": "0930-1600",
  "decimals": 2,
  "source": { "text": "Example Data Ltd", "href": "https://www.example.com/" },
  "chartType": "candles",
  "indicators": [{ "type": "sma", "n": 50 }, "rsi"]
}
```

| Field | What it does |
|---|---|
| `symbol` | Tells one market from another. **Send it when a parameter of your widget changes the market**: the drawings are then kept for each market, and those of one are not drawn over the prices of another |
| `name` | The name on the chart. Without it, `symbol` |
| `timeZone`, `session` | How times are written, and when a trading day starts. UTC when left out |
| `decimals` | The decimals of a price, 0 to 10. Without it the chart finds them |
| `source` | A line under the chart that names your data. A link must begin with `https://` |
| `chartType`, `indicators` | What a new card starts with. What the reader changes goes before it. The names are in the library's lists of [chart types](https://chart.info/docs/chart-types) and [indicators](https://chart.info/docs/indicators) |

Declare the widget in `widgets.json`. With `refetchInterval`, in milliseconds, the prices move:

```json
{
  "daily": {
    "name": "Daily prices",
    "description": "Daily prices of one market",
    "category": "Markets",
    "type": "exchanges-price",
    "endpoint": "/daily",
    "refetchInterval": 60000
  }
}
```

An answer that goes on from the last one adds only the new bars. Bars that your backend no longer sends at the start stay on the chart until the card is loaded again.

### 3D surface

Either a list of quotes, bare or as `quotes`, and the plugin makes the grid:

```json
{
  "name": "Implied volatility (made up)",
  "format": "share",
  "quotes": [
    { "days": 7, "strike": 95, "iv": 0.24 },
    { "days": 7, "strike": 100, "iv": 0.21 },
    { "expiry": "2027-03-19", "strike": 100, "iv": 0.2 }
  ]
}
```

- `days` is the time left. `expiry` (or `expiration`) is a date, a number of days or any other name, such as `"3M"`. Use one way for all quotes: dates and days cannot be put in order together.
- Where nobody quoted there is a hole. So is there for an `iv` of `null` or 0. The plugin does not fill gaps.
- Of two quotes for the same strike and expiry the last one stands. If you send calls and puts, choose which one you want for each strike.

Or a grid that is ready. Row 0 stands at the back:

```json
{
  "name": "Monthly returns (made up)",
  "format": "percent",
  "base": 0,
  "mode": "bars",
  "rowName": "Year",
  "colName": "Month",
  "rows": ["2024", "2025"],
  "cols": ["Jan", "Feb", "Mar"],
  "z": [[1.2, -0.4, null], [0.3, 2.1, -1.8]]
}
```

| Field | What it does |
|---|---|
| `format` | `"share"`: 0.24 is written 24.0%. `"percent"`: 24 is written 24.0%. `"number"`: as it is. Quotes are shares and grids are numbers when it is left out |
| `base` | The figure that the picture stands on, or `"min"` for the lowest, which is what it does when this is left out |
| `mode` | `"surface"` or `"bars"`. The reader can switch |
| `source` | As for the price chart |

At most 200 rows and 200 columns. Rows and columns stand at equal distances, whatever their names say.

### Light and dark

You need to do nothing. Both widgets take the dashboard's colours and follow it when the reader switches. FINOS Workspace adds `theme=dark` or `theme=light` to each request; your backend may
ignore it.

## What it cannot do

- **No full screen button in the chart.** The frame may not fill the screen. Use the card's own full view.
- **No Share button, and no copying of a picture.** The frame may not do either. **Export** and **Save picture** give the file.
- **No alerts and no trading.** The library has both, and this plugin does not turn them on.
- **It does not ask your backend for older prices** when the reader scrolls back, or for finer ones. The chart joins the bars you send into longer ones, such as days into weeks.
- **No WebSocket.** Prices move as often as `refetchInterval` says.
- **The buttons are in English.** Dates and numbers follow the browser's language.
- **On a shared dashboard** a reader can change the chart, and nothing is kept. That is FINOS Workspace's rule.
- **The host keeps 64 KiB for each card.** Someone with more drawings than that is told that the last ones are not kept. Of 20 other markets the drawings are kept.
- **Widget rows (`raw`)** were not tried.
- **A mouse wheel scrolls the dashboard.** Hold Ctrl, or ⌘ on a Mac, to zoom the chart.

## How it was tested

- `npm test` reads backend answers of many kinds, right and wrong, and compares the built package with the library's released files.
- `npm run frame` opens the built package in Chrome inside **the frame that FINOS Workspace makes**. It takes the frame's shell, sandbox, content policy, message
  rules and permission rules from a copy of their repository; a small page stands in for the rest of the app. It presses buttons, draws, zooms, switches
  between light and dark, sends new, wrong and empty answers, and removes the widget.

  ```bash
  git clone https://github.com/finos-labs/finos-workspace <folder>
  FINOS_WORKSPACE=<folder> npm run frame
  ```

  It uses the Chrome that is installed. `CHROME=<path>` names another one. It was last run with their commit 981b71f of 23 December 2026.

**Not tried yet:** a complete FINOS Workspace with its server and database, Firefox, Safari, and a phone.

## Licence

The Apache License 2.0 (`LICENSE.txt`), with the notice in `NOTICE.txt`. Every chart carries the mark "Charts by Exchanges.com". It is the library's credit: please keep it.

Questions and faults: <https://github.com/exchangesdotcom/exchanges-chart/issues> or hello@chart.info.
