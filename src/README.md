# The source of ExchangesChart 1.13.0

Every file that the released files of version 1.13.0 are made from, each as the build read it. They are plain ES5 scripts with `import` and
`export` lines, four stylesheets and three small wrappers. There are no dependencies. Licence: the Apache License 2.0
([`LICENSE.txt`](../LICENSE.txt), [`NOTICE.txt`](../NOTICE.txt)).

## The files

| File | Goes into |
|---|---|
| [`chart.css`](chart.css) | `exchanges-chart.css`, and the page itself |
| [`chart3d.css`](chart3d.css) | `exchanges-chart.css`, and the page itself |
| [`charttrade.css`](charttrade.css) | `exchanges-chart.css`, and the page itself |
| [`chart-3d.js`](chart-3d.js) | the file `exchanges-chart.3d`, which no build holds |
| [`chart-access.js`](chart-access.js) | the whole library and the core |
| [`chart-drawings2.js`](chart-drawings2.js) | the whole library; the file `exchanges-chart.drawings` |
| [`chart-engine.js`](chart-engine.js) | the whole library and the core |
| [`chart-events.js`](chart-events.js) | the file `exchanges-chart.events`, which no build holds |
| [`chart-ext.js`](chart-ext.js) | the whole library and the core |
| [`chart-fast.js`](chart-fast.js) | the whole library and the core |
| [`chart-feeds.js`](chart-feeds.js) | the whole library; the file `exchanges-chart.feeds` |
| [`chart-formula.js`](chart-formula.js) | the whole library; the file `exchanges-chart.formulas` |
| [`chart-lab.js`](chart-lab.js) | the file `exchanges-chart.strategy`, which no build holds |
| [`chart-lib-3d.js`](chart-lib-3d.js) | the file `exchanges-chart.3d`, which no build holds |
| [`chart-lib-element.mjs`](chart-lib-element.mjs) | `exchanges-chart-element.mjs`, as it is |
| [`chart-lib-react.mjs`](chart-lib-react.mjs) | `exchanges-chart-react.mjs`, as it is |
| [`chart-lib-vue.mjs`](chart-lib-vue.mjs) | `exchanges-chart-vue.mjs`, as it is |
| [`chart-lib.css`](chart-lib.css) | `exchanges-chart.css`, and the page itself |
| [`chart-lib.js`](chart-lib.js) | the whole library and the core |
| [`chart-licence.js`](chart-licence.js) | the whole library and the core |
| [`chart-mark.js`](chart-mark.js) | the whole library and the core |
| [`chart-share.js`](chart-share.js) | the whole library; the file `exchanges-chart.share` |
| [`chart-studies.js`](chart-studies.js) | the whole library; the file `exchanges-chart.studies` |
| [`chart-time.js`](chart-time.js) | the whole library and the core |
| [`chart-trade.js`](chart-trade.js) | the whole library; the file `exchanges-chart.trading` |
| [`chart-types.js`](chart-types.js) | the whole library; the file `exchanges-chart.types` |
| [`chart-view3d-door.js`](chart-view3d-door.js) | the file `exchanges-chart.3d`, which no build holds |
| [`chart-view3d.js`](chart-view3d.js) | the file `exchanges-chart.3d`, which no build holds |
| [`series-view.js`](series-view.js) | the whole library and the core |

The head of each file says what it does. `chart-lib.js` is the library a page calls; `chart-engine.js` is the chart itself.

## How they are joined

- **One file.** Each module becomes a function of its own inside `exchanges-chart.js`: its `import` lines are bound to what the modules
  before it give back, and its `export` line is what the function gives back. Nothing but `ExchangesChart` reaches the page. The modules, in
  order: `series-view.js`, `chart-mark.js`, `chart-licence.js`, `chart-time.js`, `chart-formula.js`, `chart-engine.js`, `chart-trade.js`, `chart-ext.js`, `chart-feeds.js`, `chart-lib.js`.
- **Plugins of the engine** are put inside the engine's own function, after it: `chart-drawings2.js`, `chart-types.js`, `chart-studies.js`, `chart-access.js`, `chart-share.js`, `chart-fast.js`.
- **The core** (`exchanges-chart.core`) holds `series-view.js`, `chart-mark.js`, `chart-licence.js`, `chart-time.js`, `chart-engine.js`, `chart-ext.js`, `chart-lib.js`, with the plugins
  `chart-access.js`, `chart-fast.js`. What it leaves out is a file each, loaded after it:
  `drawings`, `types`, `studies`, `share`, `formulas`, `trading`, `feeds`. For `chart-formula.js`, `chart-trade.js`, `chart-feeds.js` the core holds a stand-in of a few lines, written by
  the build, which the file fills when it arrives. 3 more files are in no build:
  `strategy`, `3d`, `events`.
- **One import is not here:** `_t` of `i18n-core.js`, the translation function of exchanges.com. The build puts a function in its place that gives the
  English text back; a page hands in other languages as `labels`.
- `series-view.js` is shared with the pages of exchanges.com. The build empties 16 of its functions, which the library does not use, and they are empty here too: `hsCredit`, `hsAsset`, `hsSeries`, `hsSplit`, `hsOther`, `hsJoin`, `hsCut`, `hsAlign`, `hsPair`, `hsReturns`, `hsLogReturns`, `hsVol`, `hsMaxDrawdown`, `hsCorr`, `hsResample`, `hsRebase`.
- **The small files** (`.min.js`) are the same code made smaller with esbuild, for ES5.

The second line of each readable released file (`exchanges-chart.js`, the `.mjs` files) names the files it was made from, and
`exchanges-chart.source.json` beside them holds the same source with this description of the build as data.

## What is not here yet

The script that does the joining. The library is written in the repository of exchanges.com, which holds the whole site and is not public,
and its build is part of the site's. Comments here name files of that repository (`scripts/build.mjs`, `docs/areas/...`, `public/...`,
`test/...`); they are not in this one. To use a changed file today, make the change in the readable released file that holds it.

This folder is written by a program at each release, so a change proposed here cannot be taken over as it is.
[An issue](https://github.com/exchangesdotcom/exchanges-chart/issues/new/choose) is the better way.
