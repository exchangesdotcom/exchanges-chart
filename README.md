# ExchangesChart

Interactive price charts for any website: candles and 15 other chart types, 149 indicators, drawing tools, live prices,
trading from the chart, strategy tests, and 3D charts without WebGL. No dependencies, no key, no account. Open source, under the Apache License 2.0.

[chart.info](https://chart.info) · [Documentation](https://chart.info/docs) · [Examples](https://chart.info/examples) · [Changelog](https://chart.info/changelog) · [npm](https://www.npmjs.com/package/exchanges-chart)

```sh
npm install exchanges-chart
```

The toolbar of every chart has a Share button: readers save or copy a picture, or send a link to your page. `share: false` takes it away. [How it works](https://chart.info/docs/save-and-share)

## What is here

| | |
|---|---|
| [`src/`](src) | The library's source: every file that version 1.19.0 is made from |
| [`build/`](build) | The script that makes the library's files from that source |
| [`starters/`](starters) | A small project each for React, Vue, Svelte, Next.js and Angular |
| [`examples/`](examples) | 36 complete pages, each a single file that you can open in a browser |
| [`finos-workspace/`](finos-workspace) | A plugin for [FINOS Workspace](https://github.com/finos-labs/finos-workspace) with two widgets: a price chart and a 3D surface |
| [`types/`](types) | The library's TypeScript types |
| [`CHANGELOG.md`](CHANGELOG.md) | What each version brought |
| [`LICENSE.txt`](LICENSE.txt), [`NOTICE.txt`](NOTICE.txt) | The Apache License 2.0, and the notice of whose work the library is |

The files a page loads come from [npm](https://www.npmjs.com/package/exchanges-chart) or from `https://chart.info/lib/1.19.0/`. They are made
from the files in [`src/`](src); [`src/README.md`](src/README.md) says which file is what and how they are joined.

## Build it yourself

```sh
git clone https://github.com/exchangesdotcom/exchanges-chart
cd exchanges-chart
npm install
node build/build.mjs --check
```

That makes every file of version 1.19.0 in `dist/` from the source, and compares each with the released one: they come out the same, byte
for byte. It needs Node.js 18 or newer; `npm install` fetches esbuild, the one tool of the build. Change a file in `src/`, run
`node build/build.mjs`, and `dist/` holds your own version. If you hand it on, give it a name of its own ([Licence](#licence)).

GitHub runs this check itself at every change to this repository:
[![Build check](https://github.com/exchangesdotcom/exchanges-chart/actions/workflows/build.yml/badge.svg?branch=main)](https://github.com/exchangesdotcom/exchanges-chart/actions/workflows/build.yml)

## Open a starter in your browser

[React](https://stackblitz.com/github/exchangesdotcom/exchanges-chart/tree/main/starters/react) · [Vue](https://stackblitz.com/github/exchangesdotcom/exchanges-chart/tree/main/starters/vue) · [Svelte](https://stackblitz.com/github/exchangesdotcom/exchanges-chart/tree/main/starters/svelte) · [Next.js](https://stackblitz.com/github/exchangesdotcom/exchanges-chart/tree/main/starters/nextjs) · [Angular](https://stackblitz.com/github/exchangesdotcom/exchanges-chart/tree/main/starters/angular)

Each opens in StackBlitz, a service of another company, and runs there. To run one on your own computer:

```sh
npx degit exchangesdotcom/exchanges-chart/starters/react my-chart
cd my-chart
npm install
npm run dev
```

## Something wrong, or missing?

[Open an issue](https://github.com/exchangesdotcom/exchanges-chart/issues/new/choose). A page of a few lines that shows the fault is the quickest way to a correction. Leave out
prices you may not share, passwords and keys: everybody can read what you write here. For anything private, write to
[hello@chart.info](mailto:hello@chart.info).

This repository is written by a program from ExchangesChart's own, so changes proposed here cannot be taken over as they are. An issue is the
better way.

## Licence

Open source under the [Apache License 2.0](LICENSE.txt): free for any use, commercial ones included, and yours to change.

Every chart carries the mark "Charts by Exchanges.com", with its link. It is the library's credit, and [`NOTICE.txt`](NOTICE.txt) asks you to keep
it; the library leaves it in place by itself. The names ExchangesChart and Exchanges.com stay ours: a changed version that you hand on needs a
name of its own. The same [in plain words](https://chart.info/licence).

Versions before 1.13.0 keep the terms they came with.
