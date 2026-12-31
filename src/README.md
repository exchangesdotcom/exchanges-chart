# The source of ExchangesChart 1.19.0

Every file that the released files of version 1.19.0 are made from, each as the build read it. They are plain ES5 scripts with `import` and
`export` lines, five stylesheets, the TypeScript types and three small wrappers. The library has no dependencies. Licence: the Apache License 2.0
([`LICENSE.txt`](../LICENSE.txt), [`NOTICE.txt`](../NOTICE.txt)).

## Building it

The script that joins the files is in [`build/`](../build). It needs Node.js 18 or newer and one tool, esbuild, which makes the small files. In
the repository's top folder:

```sh
npm install
node build/build.mjs --check
```

That makes every file of the library in `dist/` and compares each with the released one, whose fingerprints are in
[`integrity.json`](../integrity.json). From these files as they are, every file comes out the same, byte for byte. Without `--check` it only
makes them: after a change of yours they differ from the released ones, as they should.

- [`build/build.mjs`](../build/build.mjs) reads the files here and writes `dist/`. [`build/lib-build.mjs`](../build/lib-build.mjs) does the
  joining, and is the very file that exchanges.com builds the library with. [`build/lib-pack.mjs`](../build/lib-pack.mjs) writes
  `integrity.json`, and [`build/facts.json`](../build/facts.json) holds what the build must be told.
- [`package.json`](../package.json) names esbuild in version 0.28.2, the one the released files were made with. Another version may write the
  small files otherwise.
- [`words/`](../words) holds the chart's words in the other languages. They come from the translations of exchanges.com and are no source of
  this repository's: the build passes them on as they are.

## The files

| File | Goes into |
|---|---|
| [`chart-3d.js`](chart-3d.js) | the file `exchanges-chart.3d`, which no build holds |
| [`chart-access.js`](chart-access.js) | the whole library and the core |
| [`chart-draw3d.js`](chart-draw3d.js) | the file `exchanges-chart.3d`, which no build holds |
| [`chart-drawings2.js`](chart-drawings2.js) | the whole library; the file `exchanges-chart.drawings` |
| [`chart-engine.js`](chart-engine.js) | the whole library and the core |
| [`chart-events.js`](chart-events.js) | the file `exchanges-chart.events`, which no build holds |
| [`chart-ext.js`](chart-ext.js) | the whole library and the core |
| [`chart-fast.js`](chart-fast.js) | the whole library and the core |
| [`chart-feeds.js`](chart-feeds.js) | the whole library; the file `exchanges-chart.feeds` |
| [`chart-fits3d.js`](chart-fits3d.js) | the whole library; the file `exchanges-chart.3d`, which no build holds |
| [`chart-formula.js`](chart-formula.js) | the whole library; the file `exchanges-chart.formulas` |
| [`chart-ind3d.js`](chart-ind3d.js) | the file `exchanges-chart.3d`, which no build holds |
| [`chart-lab.js`](chart-lab.js) | the file `exchanges-chart.strategy`, which no build holds |
| [`chart-lib-3d.js`](chart-lib-3d.js) | the file `exchanges-chart.3d`, which no build holds |
| [`chart-lib-element.mjs`](chart-lib-element.mjs) | `exchanges-chart-element.mjs`, as it is |
| [`chart-lib-open3d.js`](chart-lib-open3d.js) | the whole library; the file `exchanges-chart.3d`, which no build holds |
| [`chart-lib-react.mjs`](chart-lib-react.mjs) | `exchanges-chart-react.mjs`, as it is |
| [`chart-lib-video-door.js`](chart-lib-video-door.js) | the whole library; the file `exchanges-chart.video`, which no build holds |
| [`chart-lib-video.js`](chart-lib-video.js) | the file `exchanges-chart.video`, which no build holds |
| [`chart-lib-vue.mjs`](chart-lib-vue.mjs) | `exchanges-chart-vue.mjs`, as it is |
| [`chart-lib.css`](chart-lib.css) | `exchanges-chart.css`, and the page itself |
| [`chart-lib.d.ts`](chart-lib.d.ts) | `exchanges-chart.d.ts`, as it is |
| [`chart-lib.js`](chart-lib.js) | the whole library and the core |
| [`chart-licence.js`](chart-licence.js) | the whole library and the core |
| [`chart-mark.js`](chart-mark.js) | the whole library and the core |
| [`chart-open3d.js`](chart-open3d.js) | the file `exchanges-chart.3d`, which no build holds |
| [`chart-share.js`](chart-share.js) | the whole library; the file `exchanges-chart.share` |
| [`chart-studies.js`](chart-studies.js) | the whole library; the file `exchanges-chart.studies` |
| [`chart-time.js`](chart-time.js) | the whole library and the core |
| [`chart-trade.js`](chart-trade.js) | the whole library; the file `exchanges-chart.trading` |
| [`chart-types.js`](chart-types.js) | the whole library; the file `exchanges-chart.types` |
| [`chart-video-door.js`](chart-video-door.js) | the whole library; the file `exchanges-chart.video`, which no build holds |
| [`chart-video-words.js`](chart-video-words.js) | the file `exchanges-chart.video`, which no build holds |
| [`chart-video.js`](chart-video.js) | the file `exchanges-chart.video`, which no build holds |
| [`chart-view3d-door.js`](chart-view3d-door.js) | the whole library; the file `exchanges-chart.3d`, which no build holds |
| [`chart-view3d.js`](chart-view3d.js) | the file `exchanges-chart.3d`, which no build holds |
| [`chart.css`](chart.css) | `exchanges-chart.css`, and the page itself |
| [`chart3d.css`](chart3d.css) | `exchanges-chart.css`, and the page itself |
| [`charttrade.css`](charttrade.css) | `exchanges-chart.css`, and the page itself |
| [`chartvideo.css`](chartvideo.css) | `exchanges-chart.css`, and the page itself |
| [`series-view.js`](series-view.js) | the whole library and the core |
| [`video-file.js`](video-file.js) | the file `exchanges-chart.video`, which no build holds |

The head of each file says what it does. `chart-lib.js` is the library a page calls; `chart-engine.js` is the chart itself.

## How they are joined

- **One file.** Each module becomes a function of its own inside `exchanges-chart.js`: its `import` lines are bound to what the modules
  before it give back, and its `export` line is what the function gives back. Nothing but `ExchangesChart` reaches the page. The modules, in
  order: `series-view.js`, `chart-mark.js`, `chart-licence.js`, `chart-time.js`, `chart-formula.js`, `chart-fits3d.js`, `chart-engine.js`, `chart-trade.js`, `chart-ext.js`, `chart-feeds.js`, `chart-lib.js`.
- **Plugins of the engine** are put inside the engine's own function, after it: `chart-drawings2.js`, `chart-types.js`, `chart-studies.js`, `chart-access.js`, `chart-share.js`, `chart-fast.js`, `chart-view3d-door.js`, `chart-lib-open3d.js`, `chart-video-door.js`, `chart-lib-video-door.js`.
- **The core** (`exchanges-chart.core`) holds `series-view.js`, `chart-mark.js`, `chart-licence.js`, `chart-time.js`, `chart-engine.js`, `chart-ext.js`, `chart-lib.js`, with the plugins
  `chart-access.js`, `chart-fast.js`. What it leaves out is a file each, loaded after it:
  `drawings`, `types`, `studies`, `share`, `formulas`, `trading`, `feeds`. For `chart-formula.js`, `chart-trade.js`, `chart-feeds.js` the core holds a stand-in of a few lines, written by
  the build, which the file fills when it arrives. 4 more files are in no build:
  `strategy`, `3d`, `video`, `events`.
- **One import is not here:** `_t` of `i18n-core.js`, the translation function of exchanges.com. The build puts a function in its place that gives the
  English text back; a page hands in other languages as `labels`.
- `series-view.js` is shared with the pages of exchanges.com. The build empties 16 of its functions, which the library does not use, and they are empty here too: `hsCredit`, `hsAsset`, `hsSeries`, `hsSplit`, `hsOther`, `hsJoin`, `hsCut`, `hsAlign`, `hsPair`, `hsReturns`, `hsLogReturns`, `hsVol`, `hsMaxDrawdown`, `hsCorr`, `hsResample`, `hsRebase`.
- **The small files** (`.min.js`) are the same code made smaller with esbuild, for ES5.

The second line of each readable released file (`exchanges-chart.js`, the `.mjs` files) names the files it was made from, and
`exchanges-chart.source.json` beside them holds the same source with this description of the build as data.

## Where it is written

The library is written in the repository of exchanges.com, which holds the whole site and is not public. Comments here name files of that
repository (`scripts/build.mjs`, `docs/areas/...`, `public/...`, `test/...`). Of those only the build's own are in this one:
`scripts/lib-standalone.mjs` there is `build/build.mjs` here, and `scripts/lib-build.mjs` and `scripts/lib-pack.mjs` are in `build/` by their names.

These folders are written by a program at each release, so a change proposed here cannot be taken over as it is.
[An issue](https://github.com/exchangesdotcom/exchanges-chart/issues/new/choose) is the better way.
