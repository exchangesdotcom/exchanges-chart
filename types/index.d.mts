// Types of exchanges-chart 1.19.0. Written by scripts/npm.mjs from the library's own type file. Docs: https://chart.info/docs

declare namespace ExchangesChart {
  /**
   * A time: Unix seconds or Unix milliseconds (numbers under 1e11 in size are seconds; since 1.12.3 those from 1e14 are
   * read as microseconds and those from 1e17 as nanoseconds, as some feeds write them), an ISO 8601 text
   * ("2026-12-16" is midnight UTC; "2026-12-16T09:30" is UTC unless it ends in Z or an offset such as +09:00),
   * a Date, or a business day { year, month: 1-12, day }. Since 1.12.4 a date that the calendar does not have
   * ("2026-02-30"), or a text or a business day beyond what a Date holds (the year 300000), cannot be read: its bar is
   * skipped and said in the console.
   */
  type Time = number | string | Date | BusinessDay;
  interface BusinessDay { year: number; month: number; day: number }

  /** One bar. Only time and close are needed; a bar with close only draws as a line. */
  interface Bar {
    time: Time;
    open?: number | null;
    high?: number | null;
    low?: number | null;
    close: number;
    volume?: number | null;
  }
  /** The same bar with short names. value or price stand for close. */
  interface ShortBar { t: Time; o?: number | null; h?: number | null; l?: number | null; c: number; v?: number | null }
  interface ValueBar { time: Time; value: number }
  /** [time, open, high, low, close, volume?] (the usual OHLCV tuple), or [time, close]. */
  type BarTuple = [Time, number, number, number, number, (number | null)?] | [Time, number];
  /** The engine's own columns: parallel arrays. */
  interface Columns {
    t: Time[];
    o?: Array<number | null>;
    h?: Array<number | null>;
    l?: Array<number | null>;
    c: Array<number | null>;
    v?: Array<number | null>;
  }
  interface LongColumns {
    time: Time[];
    open?: Array<number | null>;
    high?: Array<number | null>;
    low?: Array<number | null>;
    close: Array<number | null>;
    volume?: Array<number | null>;
  }
  type BarInput = Bar | ShortBar | ValueBar | BarTuple;
  type BarsInput = BarInput[] | Columns | LongColumns;

  /** A bar as the chart gives it back: time in Unix milliseconds; open, high and low equal close on a line. */
  interface BarOut { time: number; open: number; high: number; low: number; close: number; volume?: number }

  /**
   * How long each bar is: "1", "5", "15", "60", "240" (minutes), "1D", "1W", "1M" (the canonical codes), or
   * "1m", "15m", "1h", "4h", "1d", "1w", "1mo". Lower-case m is minutes, capital M months.
   */
  type Resolution = string;
  interface ResolutionInfo { code: string; unit: "min" | "D" | "W" | "M"; n: number; ms: number }

  interface GetBarsParams {
    symbol: string;
    /** The canonical code: "1", "60", "1D", "1W", "1M" ... */
    resolution: string;
    /** The span wanted, Unix milliseconds. */
    from: number;
    to: number;
    /** The same span in Unix seconds. */
    fromSeconds: number;
    toSeconds: number;
    /** How many bars, ending at to, the chart would like (options.countBack, 300). */
    countBack: number;
    /** True for the first load of a symbol and resolution; false when older bars are wanted. */
    firstRequest: boolean;
  }
  interface SubscribeParams { symbol: string; resolution: string }
  /** What getBars may answer: bars, or bars and noData: true when there is nothing older. */
  type GetBarsResult = BarsInput | { bars: BarsInput; noData?: boolean };
  /** What subscribe's callback takes: a bar (same time replaces the last, newer appends), a trade, or a bare price. */
  type LiveInput = BarInput | { time?: Time; price: number; volume?: number } | number;

  interface Datafeed {
    /**
     * The bars of a symbol and resolution between params.from and params.to: a promise, the bars themselves, or
     * through the callbacks. An empty list (or noData: true) means there is nothing older.
     */
    getBars(params: GetBarsParams, onResult?: (result: GetBarsResult) => void, onError?: (error: unknown) => void): Promise<GetBarsResult> | GetBarsResult | void;
    /**
     * Live bars after the history: call onBar for each. Returns a function (or { unsubscribe() }) that stops them.
     * control.reload() loads the history again (after a correction); control.error(e) reports a failed stream.
     */
    subscribe?(onBar: (bar: LiveInput) => void, params: SubscribeParams, control?: { reload(): void; error(error: unknown): void }): (() => void) | { unsubscribe(): void } | void;
    /** The resolutions the interval menu offers. */
    resolutions?: Resolution[] | null;
    /** Asked once before the first bars, for a feed that has to ask its server what it offers. */
    ready?(): Promise<unknown> | unknown;
    /** A symbol's details: the chart takes its name, price format and intervals from them. */
    resolveSymbol?(symbol: string): Promise<SymbolInfo> | SymbolInfo;
    /** Symbols that match what the reader typed: the chart then has a symbol search in its toolbar. */
    searchSymbols?(query: string, more?: { exchange?: string; type?: string; limit?: number }): Promise<SymbolItem[]> | SymbolItem[];
    /** Events the feed knows of for the bars loaded (earnings, splits, news): shown as markers. */
    getMarks?(params: GetBarsParams): Promise<FeedMark[]> | FeedMark[];
    /** A company's earnings, dividends and share splits, with their figures: marks on the time axis with a card each. Needs the add-on exchanges-chart.events; asked once a symbol. */
    getEvents?(params: { symbol: string }): Promise<CompanyEvents | null> | CompanyEvents | null;
  }
  /** What the add-on exchanges-chart.events marks. A date is "2026-10-29", 20261029 or Unix ms (its day in UTC). */
  interface CompanyEvents {
    /** date: the day the results came out, not the end of the quarter. reported missing or null: not out yet. */
    earnings?: Array<{ date: string | number; time?: "before" | "after" | ""; expected?: number | null; reported?: number | null }>;
    /** date: the ex-dividend date. amount: for one share, counted as your prices count shares. */
    dividends?: Array<{ date: string | number; amount: number }>;
    /** to new shares for every from old ones: 4 for 1 is { to: 4, from: 1 }. */
    splits?: Array<{ date: string | number; to: number; from: number }>;
    /** The currency of the dividends (ISO 4217). */
    currency?: string;
    /** How to write an amount of money; else by currency, in the chart's locale. */
    money?: ((value: number) => string) | null;
    /** "unknown": the card of earnings before a later split then says that they may count the shares as they were. */
    basis?: "unknown" | "";
  }
  /** A symbol as a datafeed describes it. */
  interface SymbolInfo {
    /** What the feed is asked for. */
    symbol: string;
    name?: string;
    /** Shown as the chart's name unless options.name is given. */
    description?: string;
    /** How many decimals prices are written with (unless options.price is given); -1 when unknown. */
    decimals?: number;
    /** An IANA time zone, used with options.timeZone "exchange". */
    timezone?: string;
    session?: string;
    /** The symbol's own intervals, when it does not have all of the feed's. */
    resolutions?: Resolution[] | null;
    /** false: no bars shorter than a day. */
    intraday?: boolean | null;
    type?: string;
    exchange?: string;
    [more: string]: unknown;
  }
  /** One search result. A bare text is a symbol. */
  type SymbolItem = string | { symbol: string; name?: string; description?: string; exchange?: string; type?: string };
  interface FeedMark { id?: string | number; time: number; text?: string; label?: string; color?: string; kind?: "bar" | "time" }

  // ---- ready-made datafeeds (ExchangesChart.feeds) ----
  /** A datafeed made by one of the adapters: everything a Datafeed may have, as promises. */
  interface AdapterFeed extends Datafeed {
    getBars(params: GetBarsParams): Promise<GetBarsResult>;
    readonly kind?: "udf" | "jsapi" | "socket";
    /** What the server said it offers, once ready() has answered. */
    config?: Record<string, unknown> | null;
    getQuotes?(symbols: string[] | string): Promise<Quote[]>;
    /** The server's clock, Unix ms. */
    getServerTime?(): Promise<number>;
  }
  interface Quote { symbol: string; ok: boolean; last: number; change: number; changePercent: number; bid: number; ask: number; open: number; high: number; low: number; prevClose: number; volume: number; name: string; description: string; exchange: string }
  interface UdfOptions {
    /** How often new bars are asked for, in ms (10000; at least 1000). 0: never. */
    pollMs?: number;
    /** Your own fetch, for a token or a proxy. */
    fetch?: (url: string, init: Record<string, unknown>) => Promise<{ ok?: boolean; status?: number; text(): Promise<string> }>;
    headers?: Record<string, string>;
    /** "include" sends cookies. */
    credentials?: string;
    /** 15000. */
    timeoutMs?: number;
    /** 30. */
    searchLimit?: number;
    /** false leaves the server's marks out. */
    marks?: boolean;
    /** true polls in a hidden tab too. */
    whileHidden?: boolean;
    onError?(error: unknown): void;
  }
  /** Callback-style client code, used unchanged. Each method is called as written there. */
  interface CallbackDatafeed {
    onReady?(callback: (configuration: Record<string, unknown>) => void): void;
    resolveSymbol(symbolName: string, onResolve: (symbolInfo: Record<string, unknown>) => void, onError: (reason?: unknown) => void, extension?: unknown): void;
    getBars(symbolInfo: Record<string, unknown>, resolution: string, periodParams: { from: number; to: number; countBack: number; firstDataRequest: boolean },
      onResult: (bars: Array<{ time: number; open?: number; high?: number; low?: number; close: number; volume?: number }>, meta?: { noData?: boolean; nextTime?: number }) => void, onError: (reason?: unknown) => void): void;
    subscribeBars?(symbolInfo: Record<string, unknown>, resolution: string, onTick: (bar: { time: number; open?: number; high?: number; low?: number; close: number; volume?: number }) => void, listenerGuid: string, onResetCacheNeededCallback: () => void): void;
    unsubscribeBars?(listenerGuid: string): void;
    searchSymbols?(userInput: string, exchange: string, symbolType: string, onResult: (items: Array<Record<string, unknown>>) => void): void;
    getMarks?(symbolInfo: Record<string, unknown>, from: number, to: number, onData: (marks: Array<Record<string, unknown>>) => void, resolution: string): void;
    getTimescaleMarks?(symbolInfo: Record<string, unknown>, from: number, to: number, onData: (marks: Array<Record<string, unknown>>) => void, resolution: string): void;
    getServerTime?(callback: (unixSeconds: number) => void): void;
  }
  interface SocketOptions {
    /** wss://..., or a function that answers it (for a fresh token each time). */
    url: string | (() => string);
    protocols?: string | string[];
    /** What to send to hear a symbol and interval: an object (sent as JSON), a text, or a list of either. */
    subscribe?(params: SubscribeParams): unknown;
    unsubscribe?(params: SubscribeParams): unknown;
    /** A message as the chart takes it: a bar, a trade, a list of either, or nothing when it is not for these params. */
    parse(data: unknown, params: SubscribeParams): LiveInput | LiveInput[] | null | undefined | false;
    /** The history; also fills the gap after a reconnect. */
    getBars?(params: GetBarsParams & { refill?: boolean }): Promise<GetBarsResult> | GetBarsResult;
    /** false: none. everyMs 15000; timeoutMs twice that plus 5000. */
    heartbeat?: false | { message?: unknown; everyMs?: number; timeoutMs?: number };
    /** minMs 500, maxMs 30000, factor 2, jitter 0.3. */
    backoff?: { minMs?: number; maxMs?: number; factor?: number; jitter?: number };
    onStatus?(state: "connecting" | "open" | "closed" | "waiting" | "refilled", info: Record<string, unknown>): void;
    resolutions?: Resolution[];
    searchSymbols?: Datafeed["searchSymbols"];
    resolveSymbol?: Datafeed["resolveSymbol"];
    WebSocket?: unknown;
  }
  interface SocketFeed extends AdapterFeed { status(): "idle" | "connecting" | "open" | "waiting"; close(): void }
  interface PollOptions {
    /** 5000; at least 250. */
    everyMs?: number;
    /** A cheaper way to get the newest bar or bars, asked in place of getBars. */
    latest?(params: GetBarsParams & { poll?: boolean }): Promise<GetBarsResult> | GetBarsResult;
    resolutions?: Resolution[];
    whileHidden?: boolean;
    onError?(error: unknown): void;
    searchSymbols?: Datafeed["searchSymbols"];
    resolveSymbol?: Datafeed["resolveSymbol"];
  }
  interface Feeds {
    /** A server that speaks the widely used public HTTP format for chart data (/config, /symbols, /search, /history, /marks, /timescale_marks, /time, /quotes). New bars are polled. */
    udf(baseUrl: string, options?: UdfOptions): AdapterFeed;
    /** An object with the callback-style methods onReady, searchSymbols, resolveSymbol, getBars, subscribeBars and unsubscribeBars. */
    fromJsApi(datafeed: CallbackDatafeed, options?: { timeoutMs?: number }): AdapterFeed;
    /** A WebSocket stream with heartbeat, reconnect (waiting longer each time) and gap refill. */
    socket(options: SocketOptions): SocketFeed;
    /** Any function that loads bars, asked again every few seconds for the newest. */
    poll(getBars: (params: GetBarsParams & { poll?: boolean }) => Promise<GetBarsResult> | GetBarsResult, options?: PollOptions): AdapterFeed;
  }

  // ---- more series, panes and primitives (1.1) ----
  type SeriesType = "line" | "area" | "histogram" | "candles" | "bars" | "baseline" | "step" | "markers" | "band" | "custom";
  type MarkerShape = "circle" | "square" | "diamond" | "arrowUp" | "arrowDown";
  /** A point of a series: a value, a candle, a band's edges or a marker, at a time. Lists work too: [time, value] or [time, open, high, low, close]. */
  interface SeriesPoint {
    time: Time;
    value?: number | null;
    open?: number | null; high?: number | null; low?: number | null; close?: number | null;
    upper?: number | null; lower?: number | null;
    /** A histogram bar's or a marker's own colour. */
    color?: string;
    /** Markers: where it sits ("at" its value, "above" or "below" its bar, at the pane's "top" or "bottom"), its shape, a letter or two on it, and the text shown when it is pointed at. */
    position?: "at" | "above" | "below" | "top" | "bottom";
    shape?: MarkerShape;
    label?: string;
    text?: string;
    size?: number;
    [more: string]: unknown;
  }
  type SeriesData = Array<SeriesPoint | [Time, number | null] | [Time, number, number, number, number]> | { t?: Time[]; time?: Time[]; c?: Array<number | null>; value?: Array<number | null>; close?: Array<number | null>; o?: Array<number | null>; h?: Array<number | null>; l?: Array<number | null>; upper?: Array<number | null>; lower?: Array<number | null> };
  /** How a series' values are written: as the prices, with two decimals, in short form (1.2M), with n decimals, or by your own function. */
  type SeriesFormat = "price" | "2" | "big" | number | ((value: number) => string);
  interface SeriesOptions {
    type?: SeriesType;
    /** Letters, digits, - and _; "series1", "series2" ... when left out. The series' key in the crosshair event. */
    id?: string;
    /** "price" (the default), a pane's id or handle, or "new" for a pane of its own. */
    pane?: string | Pane;
    /** "right": the pane's own scale. "left": a second scale, labelled at the pane's left edge. "none": only its shape, fitted to the pane. */
    scale?: "right" | "left" | "none";
    data?: SeriesData;
    name?: string;
    color?: string;
    /** Line width in pixels. */
    width?: number;
    format?: SeriesFormat;
    visible?: boolean;
    /** false keeps it out of the legend, the readout and the scale (the default for markers). */
    legend?: boolean;
    /** "break" (the default): the line breaks at a bar with no point. "carry": the last value stands until the next point. */
    gaps?: "break" | "carry";
    upColor?: string; downColor?: string; fillColor?: string; lineColor?: string;
    /** A histogram's or a baseline's base value (0; a baseline's default is the first value in view). */
    base?: number;
    /** Markers: the default shape and size (8). */
    shape?: MarkerShape;
    size?: number;
    /** false: no shading (area, baseline, band). */
    fill?: boolean;
    /** false: no tag with the last value on the price axis. */
    tag?: boolean;
    /** A custom series draws itself, in CSS pixels. */
    draw?(context: CanvasRenderingContext2D, coords: Coords, info: { series: Series; pane: PaneBox; from: number; to: number; values: Float64Array | null; points: unknown[]; barOf: Int32Array; color: string; y(value: number): number }): void;
  }
  interface Series {
    readonly id: string;
    setData(data: SeriesData): Series;
    /** A live point: the same time as the last point replaces it, a newer one is added, an older one is ignored. */
    update(point: SeriesPoint | [Time, number | null] | [Time, number, number, number, number]): Series;
    setOptions(options: SeriesOptions): Series;
    /** Reads or sets whether it shows. */
    visible(): boolean;
    visible(on: boolean): Series;
    getData(): Array<{ time: number; value?: number; open?: number; high?: number; low?: number; close?: number; upper?: number; lower?: number }>;
    options(): { id: string; type: SeriesType; pane: string; scale: "right" | "left" | "none"; name: string; color: string; width: number; visible: boolean };
    remove(): void;
  }
  interface PaneOptions {
    id?: string;
    /** Shown in the pane's legend (its series' names when left out). */
    title?: string;
    /** Pixels. */
    height?: number;
    /** A fixed scale, such as [0, 100]. */
    range?: [number, number] | null;
  }
  interface Pane {
    readonly id: string;
    /** Its place among the panes under the prices: 0 is the first. */
    move(to: number): Pane;
    index(): number;
    resize(pixels: number): Pane;
    height(): number;
    /** Folds the pane to a strip (false opens it again). */
    collapse(on?: boolean): Pane;
    collapsed(): boolean;
    setOptions(options: PaneOptions): Pane;
    series(): Series[];
    /** Removes the pane and its series. */
    remove(): void;
  }
  interface PaneBox { id: string; top: number; left: number; width: number; height: number }
  /** Coordinates in CSS pixels of the chart's drawing area, both ways. */
  interface Coords {
    timeToX(time: Time): number;
    xToTime(x: number): number;
    indexToX(index: number): number;
    xToIndex(x: number): number;
    /** The index of the bar a time falls in, or -1. */
    barIndex(time: Time): number;
    priceToY(price: number, pane?: string): number;
    yToPrice(y: number, pane?: string): number;
    bar(index: number): { index: number; time: number; open: number; high: number; low: number; close: number; volume: number } | null;
    bars(): number;
    visible(): { from: number; to: number; fromIndex: number; toIndex: number; barWidth: number };
    pane(id?: string): PaneBox | null;
    size(): { width: number; height: number; plotWidth: number; plotHeight: number };
    pixelRatio(): number;
    colors(): { background: string; text: string; muted: string; grid: string; up: string; down: string; accent: string; dark: boolean };
    redraw(): void;
  }
  /** Your own drawing on the chart. The context is scaled by the pixel ratio: draw in CSS pixels. */
  interface Primitive {
    /** "price" (the default) or a pane's id. */
    pane?: string;
    /** Drawn with the bars, inside the pane. */
    draw?(context: CanvasRenderingContext2D, coords: Coords): void;
    /** Drawn over everything, with the crosshair. */
    drawOver?(context: CanvasRenderingContext2D, coords: Coords): void;
    /** What is under a point, or nothing: it becomes the click event's hit.detail and the argument of onClick and onHover. */
    hitTest?(x: number, y: number): unknown;
    onClick?(hit: unknown, event: ClickEvent): void;
    onHover?(hit: unknown | null, coords: Coords): void;
    /** [low, high] the price scale must also hold for the bars from to to (the price pane). */
    autoscale?(from: number, to: number): [number, number] | { min: number; max: number } | null;
    /** Labels on the price axis. */
    axisLabels?(coords: Coords): Array<{ price: number; text?: string; color?: string }>;
  }
  interface PrimitiveHandle { redraw(): PrimitiveHandle; detach(): void }
  /** In 3D the price is that of the plane through the middle of the candles, and what is hit is a drawing, a marker of setMarkers(), a candle or nothing. */
  interface ClickEvent {
    x: number; y: number;
    /** How it was made: a mouse, a finger, the Enter key at the keyboard's crosshair, or clickAt() in code. */
    by: "mouse" | "touch" | "key" | "code";
    /** "plot", "axis" (the price axis) or "time" (the time axis). */
    area: string;
    pane: string | null;
    index: number;
    /** Unix ms. */
    time: number | null;
    price: number | null;
    hit: { kind: "none" } | { kind: "bar"; index: number; time: number; open: number; high: number; low: number; close: number }
      | { kind: "series"; series: string; value: number | null } | { kind: "marker"; series: string | null; point?: unknown; index?: number; time: number }
      | { kind: "drawing"; id: string; type: string } | { kind: "primitive"; primitive: PrimitiveHandle; detail: unknown };
  }
  interface PriceRange { pane: string; min: number; max: number; auto: boolean }
  /** The whole chart as plain JSON, without its prices. */
  /** The bars your indicator's compute() is given: copies, NaN where there is no value. */
  interface IndicatorBars { length: number; time: Float64Array; open: Float64Array; high: Float64Array; low: Float64Array; close: Float64Array; volume: Float64Array }
  type IndicatorValues = ArrayLike<number | null | undefined>;
  type IndicatorResult = IndicatorValues | Record<string, IndicatorValues> | {
    lines?: Array<{ name?: string; values: IndicatorValues; color?: string; width?: number; style?: "line" | "dots" }>;
    histogram?: IndicatorValues | { values: IndicatorValues };
    bands?: Array<{ upper: IndicatorValues; lower: IndicatorValues; color?: string }>;
    /** Dashed levels, such as [30, 70]. */
    levels?: number[];
    /** A fixed scale, such as [0, 100]. */
    range?: [number, number];
    zero?: boolean;
  };
  interface IndicatorDefinition {
    /** Letters and digits: its type in options.indicators and in a saved layout. A name the library gives an indicator in a later version stays yours. */
    id: string;
    name?: string;
    /** Its name in the legend. */
    short?: string;
    /** Its settings: { length: 14 } or { length: { value: 14, min: 2, max: 500, step: 1, label: "Length" } }. */
    params?: Record<string, number | { value: number; min?: number; max?: number; step?: number; label?: string }>;
    /** The columns it reads; with "volume" it is not offered for prices without volume. */
    inputs?: Array<"open" | "high" | "low" | "close" | "volume">;
    /** "own" (the default: a pane under the chart) or "price". */
    pane?: "own" | "price";
    compute(bars: IndicatorBars, params: Record<string, number>): IndicatorResult;
    /** How many earlier bars one bar's values depend on, when that is fixed: a live price then works out only the last bars. */
    back?: number;
    format?: "price" | "2" | "big" | ((value: number) => string);
    /** The menu group: "gMa", "gBand", "gTrend", "gMom", "gVol", or its own group. */
    group?: string;
  }

  /** Brand colours (any CSS colour) and font. Missing ones take the base theme's. */
  interface ThemeTokens {
    background?: string;
    text?: string;
    muted?: string;
    grid?: string;
    up?: string;
    down?: string;
    accent?: string;
    font?: string;
  }
  type ThemeName = "light" | "dark" | "auto";
  interface ThemeObject extends ThemeTokens { base?: ThemeName }

  type ChartType = "candles" | "hollow" | "bars" | "heikin" | "line" | "area" | "baseline" | "step"
    | "volcandle" | "hilo" | "columns" | "renko" | "linebreak" | "kagi" | "pnf" | "range";
  /** Settings of the price-only types: the box or reversal in ATR, percent or a fixed price step. */
  interface TypeSettings {
    renko?: { mode?: "atr" | "fixed"; n?: number; box?: number };
    linebreak?: { lines?: number };
    kagi?: { mode?: "atr" | "pct" | "fixed"; n?: number; pct?: number; box?: number };
    pnf?: { mode?: "atr" | "fixed"; n?: number; box?: number; rev?: number; src?: "close" | "hl" };
    range?: { mode?: "atr" | "fixed"; n?: number; box?: number };
  }
  /** One entry of the command palette. */
  interface Command { id: string; group: string; label: string; on: boolean; disabled: boolean }
  /** Every indicator of the whole library. Those after "cmf" need exchanges-chart.studies.min.js where a page loads the core. */
  type IndicatorType = "sma" | "ema" | "wma" | "hma" | "vwma" | "boll" | "keltner" | "donchian" | "linreg" | "atr" | "ichimoku" | "supertrend" |
    "psar" | "adx" | "rsi" | "stoch" | "stochrsi" | "macd" | "cci" | "willr" | "mom" | "roc" | "ao" | "trix" | "volume" | "obv" | "mfi" | "cmf" |
    "smma" | "dema" | "tema" | "kama" | "alma" | "mcginley" | "ribbon" | "pctb" | "bbw" | "stdev" | "hv" | "chandelier" |
    "aroon" | "aroonosc" | "vortex" | "chop" | "dpo" | "zigzag" | "fractals" | "pivots" | "hilo52" |
    "ppo" | "tsi" | "uo" | "crsi" | "fisher" | "coppock" | "kst" | "elder" |
    "vwap" | "avwap" | "vpvr" | "vpfr" | "relvol" | "ad" | "chaikin" | "klinger" | "pvt" | "force" | "eom" | "patterns" |
    "svp" | "tpo" | "volosc" | "bop" | "alligator" | "guppy" | "envelope" | "atrband" | "cksp" | "impulse" | "lsma" | "lrslope" |
    "cmo" | "kdj" | "rvgi" | "rvi" | "smii" | "ac" | "corr" | "massi" |
    "mapair" | "matrio" | "macross" | "machan" | "mtfma" | "avgprice" | "medprice" | "typprice" | "wclose" | "adr" |
    "vstop" | "chopzone" | "demark" | "fvg" | "oblocks" | "rsidiv" | "binwave" | "advdecl" | "voldelta" | "netvol" |
    "volchg" | "spread" | "corrlog" | "beta" | "hamma" | "tsf" | "seb" | "stderr" | "chvol" | "gkvol" | "zvol" | "ulcer" |
    "truerange" | "atrstop" | "vhf" | "rwi" | "rsq" | "trendstr" | "asi" | "stc" | "rmi" | "smi" | "dispar" | "cfo" |
    "rci" | "qstick" | "pgo" | "apo" | "sroc" | "sonar" | "zscore" | "psy" | "npsy" | "abratio" | "vroc" | "wad" | "nvi" |
    "pvi" | "volratio" | "turnover";
  /** An indicator: its type, or the type with its settings (n: length; k, mult, fast, slow, sig and the rest as the menu shows). */
  /** A formula: src is its text; inputs sets its input() numbers by their names, as { Length: 20 }. */
  interface FormulaIndicator { type: "formula"; id?: string; name?: string; src: string; inputs?: Record<string, number>; pane?: boolean }
  type Indicator = IndicatorType | (string & {}) | FormulaIndicator | { type: IndicatorType | (string & {}); id?: string; color?: string; [setting: string]: unknown };
  type Period = "1D" | "5D" | "1M" | "3M" | "6M" | "YTD" | "1Y" | "3Y" | "5Y" | "All";

  interface Options {
    /** Bars to show at once (same as setData). */
    data?: BarsInput;
    /** Loads the history and streams through your own code. */
    datafeed?: Datafeed;
    /** The symbol handed to the datafeed; also the chart's name when name is not given. */
    symbol?: string;
    /**
     * The resolution: with a datafeed, the one loaded first. Without one, bars finer than it are made into bars of it
     * (1-minute bars as "60" or "1D"; the first open, highest high, lowest low, last close and summed volume), and tick()
     * starts its bars on it when the data is not finer.
     */
    resolution?: Resolution;
    /**
     * The interval menu's choices (the datafeed's, or 1 minute to 1 month); false for no menu. Without a datafeed the longer
     * ones are made from the bars you hand in, and those your bars cannot give are greyed out.
     */
    resolutions?: Resolution[] | false;
    /** Bars asked of the datafeed per load (300; 10 to 20000). */
    countBack?: number;
    /** "light" (the default), "dark", "auto" (follows the reader's device) or brand tokens. */
    theme?: ThemeName | ThemeObject;
    /** Brand tokens over the theme. */
    colors?: ThemeTokens;
    /** The chart's name, in its legend, summary and picture. */
    name?: string;
    /** The last bar's change in the legend, when your figure is not the last close against the one before (see setChange()). */
    change?: Change | false | null;
    /** A line under the chart naming your data's source, with an optional link. */
    source?: { text: string; href?: string; rel?: string };
    type?: ChartType;
    /** Box and reversal sizes of Renko, line break, Kagi, point & figure and range bars. */
    typeSettings?: TypeSettings;
    indicators?: Indicator[];
    scale?: "normal" | "log" | "percent";
    /** The first period shown ("All" by default). */
    period?: Period;
    /** Pixels, without the row of buttons; "fill" takes the element's height. Default: the element's height when it has one, else 380 (300 when narrow). In an element with a fixed height the whole chart stays inside it. */
    height?: number | "fill";
    /** How dates and numbers are written (a BCP 47 tag; the page's lang, else the browser's). */
    locale?: string;
    /** An IANA time zone for dates and for where bars start ("UTC" by default), "local", or "exchange" (the zone the datafeed gives for the symbol). */
    timeZone?: string;
    /** Your own price format (wins over the symbol's decimals from the datafeed). */
    price?: ((value: number) => string) | null;
    /** The symbol search in the toolbar: your own function, or false for none. By default the datafeed's searchSymbols, when it has one. */
    symbolSearch?: false | ((query: string) => Promise<SymbolItem[]> | SymbolItem[]);
    /** false: the datafeed's marks are not shown. */
    marks?: boolean;
    /** With the add-on exchanges-chart.events: the events themselves, or a function that is handed done and calls it with them; null for none. By default the datafeed's getEvents. */
    events?: CompanyEvents | ((done: (events: CompanyEvents | null) => void) => void) | null;
    /** Whether the data is shorter than a day a bar (by default: read from the resolution, or the bars' spacing). */
    intraday?: boolean | null;
    /** Where a trading day starts, in timeZone: "0930-1600", "18:00-17:00". Hours are counted from it. */
    session?: string;
    /** The spacing of the bars you hand in, for a market so thinly traded that the gaps between them do not tell. */
    dataInterval?: Resolution;
    /** A dashed line where each trading day starts, on bars shorter than a day. */
    separators?: boolean;
    /** The time left in the present bar, under the last price. */
    countdown?: boolean;
    /** The present time in Unix ms for the countdown, when your data keeps a clock of its own (Date.now by default). */
    now?: () => number;
    /** The chart's toolbar; false hides it (and the interval menu). */
    toolbar?: boolean;
    /** The period buttons. */
    ranges?: boolean;
    grid?: boolean;
    /** Volume under the prices when the bars have it. */
    volume?: boolean | null;
    drawTools?: boolean;
    /** A tool stays chosen after a drawing is placed. The reader's own choice when left out. */
    drawStay?: boolean;
    /** No drawing can be moved or removed by the reader. The reader's own choice when left out. */
    drawLock?: boolean;
    replay?: boolean;
    /** The Alert button: clicking the chart at a price sends the "alert" event. */
    alerts?: boolean;
    /**
     * The Share button and window (with the whole library, or the core and exchanges-chart.share). Left out: the button, with
     * pictures and a plain link to the page the chart stands on (its address without the part after "#" and without what only
     * says where a visitor came from, as utm_source; pictures alone in a frame). false: no button. true: pictures alone.
     * { url, title, credit }: your own link; without url, pictures alone.
     */
    share?: boolean | ShareOptions;
    /**
     * "Save video" and the choice of a video in the Share window: a short film of the chart, made in the reader's own browser, with your brand,
     * your share.credit and the mark on every picture. Left out: they are there wherever the Share button is. false: neither.
     * The whole library fetches its video file (exchanges-chart.video) by itself at the first press, from the folder it came from; with the core
     * build a page loads that file, and exchanges-chart.share, before it makes the chart. No button where the file cannot be had, in a
     * browser that cannot make videos, and with share: false.
     */
    video?: boolean;
    /** Empty bars kept on the right (4). */
    rightOffset?: number;
    /** "zoom" (the default) or "ctrl" (zoom only with Ctrl or ⌘ held, so the page scrolls). */
    wheel?: string;
    /** The look the chart starts with (the reader's own choices go over it); false leaves the Appearance dialog out. */
    appearance?: Appearance | false;
    /** false: no "Listen to the chart". */
    listen?: boolean;
    /** Where the reader's look and formulas are kept (window.localStorage); without it nothing is kept. */
    storage?: { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void };
    /**
     * How the chart opens. Left out: in 3D, with the 2D / 3D toggle at its foot. "flat": flat, with the toggle. false: flat, without it.
     * The whole library fetches its 3D file (exchanges-chart.3d) by itself, from the folder it came from, once the chart has its prices and is
     * near the screen; with the core build a page loads that file before it makes the chart. Where it cannot be had the chart stays flat.
     * A chart opens flat all the same when 3D would leave out what it shows: another type than candles, hollow or bars, a log or percent scale,
     * a replay, a strategy test, a broker (trading), attach(), a series of the type "custom", setRanges(), a price scale set by setPriceRange(), and events.
     * chart.view3d() turns a chart from code and wins over this. The reader's choice is not kept: the event "view3d" tells it.
     */
    view3d?: boolean | "flat";
    /** The step a price line moves by with the arrow keys (by default one unit of the last decimal shown). */
    tickSize?: number;
    /** Offered to the reader as the exchange's time zone, for bars shorter than a day. */
    exchangeTimeZone?: string;
    /** The chart's words in your language: { key: text } (see ExchangesChart.words()). */
    labels?: Record<string, string>;
    /** A sentence for screen readers about the chart. */
    summary?: string;
    /** false: the library puts no stylesheet in the page (link /lib/v1/exchanges-chart.css yourself). */
    css?: boolean;
    /** The nonce of your Content Security Policy for the stylesheet the library puts in the page. */
    nonce?: string;
    /** Not needed any more: until 1.13.0 brand showed only with a key. Still accepted, so that a page written for it goes on working. */
    licenceKey?: string;
    /** Your own name in the chart's corner, above "Charts by Exchanges.com", which always stays. Up to 60 characters of plain text; href an http(s) address or a path of your site. Free for everybody since 1.14.0. */
    brand?: { text: string; href?: string };
    /** Another name for brand. */
    credit?: { text: string; href?: string };
    /** Any other option of the chart engine. */
    [option: string]: unknown;
  }

  /** How a chart looks; every key may be left out (as usual then). 0 for a key says "as usual" over the page's own look. */
  interface Appearance {
    /** Ready colours for rising and falling prices; "blue" (up, orange down) is safe for colour blindness, "mono" has none. */
    pair?: "green" | "red" | "blue" | "mono" | 0;
    /** The reader's own colours, #rrggbb. */
    up?: string; down?: string; borderUp?: string; borderDown?: string; wickUp?: string; wickDown?: string;
    /** Rising candles are only outlined. */
    body?: "hollow" | 0;
    border?: boolean | 0; noWick?: boolean | 0;
    theme?: "light" | "dark" | 0;
    /** Thicker lines and darker words. */
    strong?: boolean | 0;
    grid?: "h" | "v" | "none" | 0;
    cross?: "solid" | "dot" | "v" | 0;
    text?: 1.25 | 1.5 | 2 | 0;
    /** Labels left off the price axis, and the highest and lowest price in view added to it. */
    noLast?: boolean | 0; noInd?: boolean | 0; noLines?: boolean | 0; hilo?: boolean | 0;
    zone?: "utc" | "own" | "exchange" | 0;
  }
  interface Marker { t: Time; side?: "buy" | "sell" | "note"; price?: number; text?: string; id?: string }
  interface PriceLine { price: number; label?: string; kind?: "stop" | "target" | "entry" | "alert" | "plain"; dash?: number[]; color?: string; id?: string; drag?: boolean;
    /** The time (ms) from which the line holds: a replay of an earlier day does not show it yet. */
    t?: number }
  /** A full colour is made faint by the chart; one that is see-through already ("#2563eb40", "rgba(...)") is drawn as it is. */
  interface Range { from: number; to: number; label?: string; color?: string }
  /** The picture a chart shows in 3D; "" while it is flat. */
  type View3d = "price" | "compare" | "volume" | "";
  interface View { from: number; to: number; i0: number; i1: number }
  interface Span { from: number; to: number }
  /** Every drawing tool. */
  type DrawingType = "trend" | "ray" | "xline" | "hline" | "hray" | "vline" | "arrow" | "infoline" | "cross" | "channel" | "regch" |
    "pitchfork" | "schiff" | "mschiff" | "xabcd" | "abcd" | "hns" | "elliott" | "elliottabc" | "fib" | "fibext" |
    "fibtime" | "fibfan" | "fibarc" | "fibchan" | "fibcirc" | "fibttime" | "gannfan" | "gannbox" | "long" |
    "short" | "measure" | "daterange" | "dprange" | "dvwap" | "dprofile" | "rect" | "text" | "callout" | "plabel" |
    "arrowup" | "arrowdn" | "brush" | "marker" | "tri" | "circle" | "ellipse" | "polyline" | "path" | "curve";
  interface Drawing {
    id?: string;
    type: DrawingType | (string & {});
    points: Array<{ t: number; price: number }>;
    color?: string;
    /** The line's width, 1 to 4 pixels, and its style. */
    width?: 1 | 2 | 3 | 4;
    dash?: "dash" | "dot";
    text?: string;
    /** It cannot be moved or removed by the reader until unlocked. */
    locked?: boolean;
    /** Kept, and not shown. */
    hidden?: boolean;
    /** Shown only on bars of these lengths; on all of them when left out. */
    show?: Array<"min" | "hour" | "day" | "week" | "month">;
  }

  interface CrosshairBar {
    index: number;
    /** Unix ms. */
    time: number;
    open: number | null;
    high: number | null;
    low: number | null;
    close: number | null;
    volume: number | null;
    /** From the bar before: in price, and in percent. */
    change: number | null;
    percent: number | null;
    /** Each indicator's values at the bar, by its id. */
    indicators: Record<string, number | Record<string, number>>;
    markers: Marker[];
  }

  interface Events {
    /** The datafeed's bars arrived: the first load, or older bars (older: true; count is how many were added). */
    load: { symbol: string; resolution: string; count: number; older: boolean };
    /** The datafeed failed (stage "getBars" or "subscribe"). The chart shows "Try again" after a failed first load. */
    error: { stage: "getBars" | "subscribe"; error: unknown; symbol: string; resolution: string; older?: boolean };
    /** The last bar after live bars were drawn (once a frame at most). */
    bar: BarOut;
    resolution: { resolution: string };
    /** The undo and redo steps changed. */
    history: { undo: number; redo: number };
    symbol: { symbol: string };
    /** What the datafeed told about the symbol in view. */
    symbolInfo: { symbol: string; info: SymbolInfo };
    /** A click (or a tap, or Enter at the keyboard's crosshair) and what was hit. */
    click: ClickEvent;
    /** A pane's price scale changed (auto: false once a person or setPriceRange holds it). */
    scale: PriceRange;
    /** One drawing was made, changed, removed, selected or deselected. */
    drawing: { action: "create" | "change" | "remove" | "select" | "deselect"; id: string | null; drawing: Drawing | null };
    /** The reader chose a symbol in the search. */
    symbolPick: SymbolItem;
    /** The bar under the pointer, or null when the pointer leaves. In 3D the candle under it: where a long period joins bars in one candle, its own open, high, low, close and volume, at the time of its last bar. */
    crosshair: CrosshairBar | null;
    /** The first and last bars in view, Unix ms. */
    range: { from: number; to: number; sync?: boolean };
    /** What the reader changed in the toolbar (type, indicators, scale). */
    options: unknown;
    drawings: Drawing[];
    replay: { on: boolean; t?: number };
    alert: { price: number; last: number };
    line: { id: string; price: number };
    compare: string[];
    /** The chart was turned to 3D, to another of its 3D pictures, or back to 2D (""). */
    view3d: { view: View3d };
    /** The reader's look changed. */
    appearance: Appearance;
    /** Something that getState() keeps changed. */
    state: unknown;
    /** The marker under the pointer, null when it leaves it; and a click on one. */
    marker: MarkerHit | null;
    markerclick: MarkerHit;
  }

  /** A change for the legend: percent (1.17 for 1.17%), the same in money, and the words after it, such as "24 hours". */
  interface Change { pct?: number; value?: number; label?: string }

  /** The rules of a strategy test, in the formula language, and how it is run. */
  interface StrategySetup {
    /** The rules: lines with buy(), sell(), short(), cover(), stop(), target(), trail() and size(). */
    src?: string;
    name?: string;
    settings?: StrategySettings;
    /** The trades marked on the chart, and the rules' own lines drawn on it, while the panel is open. */
    marks?: boolean;
    lines?: boolean;
  }
  interface StrategySettings {
    /** The money at the start (10000). */
    cap?: number;
    /** Commission and slippage for each fill, in percent (0.1 and 0.05). */
    fee?: number;
    slip?: number;
    /** "long" (the usual one), "short" or "both". */
    side?: "long" | "short" | "both";
    /** What a trade takes when the rules have no size(): a percent of the money, a number of units, or an amount. */
    sizeKind?: "percent" | "units" | "cash";
    sizeVal?: number;
    /** A part of the bars, in Unix milliseconds; 0 for the ends. */
    from?: number;
    to?: number;
  }
  interface StrategyTrade {
    /** 1 for a long trade, -1 for a short one. */
    side: 1 | -1;
    /** The bars it was opened and closed on, and their times in Unix milliseconds. */
    ei: number; xi: number; et: number; xt: number;
    /** The prices it was filled at. */
    ep: number; xp: number;
    units: number; bars: number;
    /** The result as a share of what the trade took (0.05 is 5%), and in money, commission taken off. */
    ret: number; profit: number; fees: number;
    why: "signal" | "stop" | "target" | "trail" | "wiped" | "end";
    /** The money after the trade. */
    eq: number;
  }
  /** The figures of a test. Shares, not percent: 0.42 is 42%. null where a figure has no meaning. */
  interface StrategyFigures {
    cap: number; end: number; net: number; ret: number;
    /** Buying and holding instead, and how much better or worse the rules did. */
    bh: number; out: number;
    /** The deepest fall on the way, 0 or less. */
    dd: number;
    from: number; to: number; bars: number; days: number;
    /** Trades, those that gained and those that lost. */
    n: number; wins: number; losses: number; winRate: number | null;
    /** Profit factor, average profit and return of a trade, and the average gain over the average loss. */
    pf: number | null; avg: number | null; avgRet: number | null; avgWin: number | null; avgLoss: number | null; payoff: number | null;
    /** The share of the bars on which a position was held. */
    exposure: number;
    fees: number; cagr: number | null;
    sharpe: number | null; sortino: number | null; sharpeY: number | null; sortinoY: number | null;
  }
  type StrategyResult = {
    ok: true;
    /** The first and last bar tested. */
    i0: number; i1: number;
    st: StrategyFigures;
    trades: StrategyTrade[];
    /** The money after each bar, buying and holding instead, and the fall from the last high. */
    eq: Float64Array; bh: Float64Array; dd: Float64Array;
    /** True where the bars have closing prices only: fills, stops and targets are then tested at closes. */
    closes: boolean;
  } | { ok: false; err: { code: string; args?: { [name: string]: unknown }; pos?: number; end?: number } };
  interface Strategy {
    set(set: StrategySetup): Strategy;
    get(): { src: string; name: string; settings: Required<StrategySettings>; marks: boolean; lines: boolean };
    /** Runs the test on the bars the chart holds. */
    run(): StrategyResult;
    /** What the last run() made, or null. */
    result(): StrategyResult | null;
    /** Shows and hides the panel. */
    open(): Strategy;
    close(): Strategy;
    isOpen(): boolean;
  }

  interface Chart {
    /** The library's version. */
    readonly version: string;
    /** The element the chart is in. */
    readonly element: HTMLElement;
    /** The chart engine's own handle, for what the library does not wrap. */
    readonly engine: unknown;
    /** Replaces every bar. */
    setData(bars: BarsInput): Chart;
    /** A live bar: same time as the last replaces it, newer appends, older is ignored; with no time it changes the last bar. Drawn at the next frame. */
    update(bar: BarInput): Chart;
    /** A trade: added to the bar of the resolution that holds its time (now when not given), or a new bar. */
    tick(price: number, time?: Time, volume?: number): Chart;
    tick(trade: { price: number; time?: Time; volume?: number }): Chart;
    /** Every bar, oldest first. */
    getData(): BarOut[];
    /** Changes options (any of create()'s). */
    setOptions(options: Options): Chart;
    /** A new look: "light", "dark", "auto" or brand tokens, and colors over it (none when left out). */
    setTheme(theme: ThemeName | ThemeObject, colors?: ThemeTokens): Chart;
    setResolution(resolution: Resolution): Chart;
    getResolution(): string | null;
    setSymbol(symbol: string, name?: string): Chart;
    getSymbol(): string;
    /** A new datafeed (null for none): its bars load. */
    setDatafeed(datafeed: Datafeed | null): Chart;
    /** Loads the datafeed's bars again. */
    reload(): Chart;
    getDatafeed(): Datafeed | null;
    /** What the datafeed told about the symbol in view, or null. */
    getSymbolInfo(): SymbolInfo | null;
    /** Opens the symbol search (when the chart has one). */
    openSymbolSearch(): Chart;
    /** Another series on the chart: on the prices, in a pane of its own, on the right or left scale. */
    addSeries(options: SeriesOptions): Series;
    getSeries(id: string): Series | null;
    series(): Series[];
    /** Another pane under the prices, for series. */
    addPane(options?: PaneOptions): Pane;
    getPane(id: string): Pane | null;
    panes(): Pane[];
    /** Your own drawing on the chart. */
    attach(primitive: Primitive): PrimitiveHandle;
    /** Coordinates both ways, for code outside a primitive. */
    readonly coords: Coords;
    /** A pane's price scale ("price" when left out). */
    getPriceRange(pane?: string): PriceRange | null;
    /** Fixes a pane's price scale; null fits it to the bars again. */
    setPriceRange(range: { min: number; max: number } | { auto: true } | null, pane?: string): boolean;
    setMarkers(markers: Marker[]): Chart;
    /**
     * The change shown with the last bar, as your own page gives it: over 24 hours, or since the previous close. false shows
     * none, null goes back to the last close against the one before.
     */
    setChange(change: Change | false | null): Chart;
    setLines(lines: PriceLine[]): Chart;
    setRanges(ranges: Range[]): Chart;
    /** Other series as lines in percent: { name, t: [ms], c: [] }. */
    setCompare(series: Array<{ name: string; t: number[]; c: number[] }>): Chart;
    getCompare(): string[];
    /** Shows the bars between two times (Unix ms). */
    setVisible(from: number, to: number): Chart;
    fit(): Chart;
    reset(): Chart;
    getView(): View;
    getSpan(): Span | null;
    setSpan(from: number, to: number): Chart;
    setCrosshair(time: number | null): Chart;
    getDrawings(): Drawing[];
    setDrawings(drawings: Drawing[]): Chart;
    getLayout(): unknown;
    resetLayout(): Chart;
    /** Replays from the bar at or before time (ms); null ends it. */
    replay(time: number | null): Chart;
    stopReplay(): Chart;
    getReplay(): { on: boolean; t?: number; playing?: boolean; speed?: number };
    /** The reader's own look; what setAppearance() is given goes over it ("" , false or 1 for a key: as usual again). */
    getAppearance(): Appearance;
    setAppearance(look: { [key: string]: unknown } | null): Chart;
    resetAppearance(): Chart;
    /** Plays the closes in view as notes; call it from a click or a key press. speed: 0 slow, 1, 2 fast. */
    listen(options?: { speed?: 0 | 1 | 2 }): boolean;
    stopListening(): Chart;
    /**
     * The chart in 3D: "price", "compare" (the series of setCompare() side by side), "volume", or true for the picture
     * shown last; false goes back to 2D. The drawings and the indicators are in "price", and work there. What is asked here wins over the way the chart opens
     * (options.view3d), also when it is asked before the 3D file has come: the picture then opens with it, and the event "view3d" says so.
     * With the core build load exchanges-chart.3d first; the whole library fetches it by itself.
     * The reader's drawings stand in the picture of the price, and the drawing tools work there; it is the same list as in 2D.
     */
    view3d(view: "price" | "compare" | "volume" | boolean | null): Chart;
    /** The 3D picture shown now, "" while the chart is flat. */
    view3d(): View3d;
    /**
     * The strategy test of this chart: chart.strategy({ src: "buy(crossover(sma(close, 20), sma(close, 50)))" }).run().
     * What is given is set first. Needs exchanges-chart.strategy.min.js, which also puts a Strategy test button on every chart.
     */
    strategy(set?: StrategySetup): Strategy;
    /** The chart as a PNG data: address, with the mark "Charts by Exchanges.com": in 3D the 3D picture, unless flat is true. */
    toPNG(options?: { flat?: boolean }): string;
    /** Everything the reader set up (symbol, interval, type, scale, indicators, formulas, drawings, view, pane heights, and 2D or a 3D picture where one was chosen) as one small JSON object, without prices. */
    getState(): State;
    /** Puts a state (or its JSON text) back; false when it is not one. Every part is checked, so it may come from a link or a stranger; parts left out stay as they are. */
    setState(state: State | string): boolean;
    /** A picture laid out for a post, with the name, the days shown and the credit: "wide" 1200 x 630, "square" 1080 x 1080, or the size on screen.
     * In 3D it is the 3D picture as the reader sees it, in the middle of that size; flat: true gives the flat chart, which theme and drawings are for. */
    picture(options?: { size?: "shown" | "wide" | "square"; theme?: "light" | "dark"; drawings?: boolean; flat?: boolean }): string;
    /** The link the Share window gives for the chart as it is: options.share.url's, or the page's address ("" without one). */
    shareLink(options?: { drawings?: boolean }): string;
    /** Opens the Share window, also with toolbar: false; nothing with share: false. In 3D it has the 3D picture, unless flat is true. */
    share(options?: { flat?: boolean }): Chart;
    /** Opens the window that makes a video of the chart, also with toolbar: false; nothing with share: false or video: false, and without prices. */
    video(): Chart;
    resize(): Chart;
    /** Draws now what is waiting for the next frame. */
    flush(): Chart;
    /** Listens to an event; returns a function that stops listening. */
    on<K extends keyof Events>(event: K, fn: (data: Events[K]) => void): () => void;
    on(event: string, fn: (data: unknown) => void): () => void;
    /** Takes back the reader's last change (drawings, indicators, type, scale); Ctrl+Z or Cmd+Z does the same. */
    undo(): Chart;
    /** Puts back what undo() took back. */
    redo(): Chart;
    /** How many steps undo() and redo() can take now. */
    history(): { undo: number; redo: number };
    /** The command palette's entries, filtered by a search the way the palette filters them. */
    commands(query?: string): Command[];
    /** Runs one entry of commands() by its id; false when there is no such entry or it is disabled. */
    runCommand(id: string): boolean;
    /** Opens the command palette (Ctrl+K, Cmd+K or /). */
    openCommands(): Chart;
    /** Closes the command palette. */
    closeCommands(): Chart;
    /** Removes the chart and stops its datafeed. */
    destroy(): void;
  }

  /** A chart's state, version 1. Unknown names are ignored, so states of later versions still work. */
  interface State {
    v: 1;
    /** The symbol shown; a chart with a datafeed loads it when the state is put back. */
    symbol?: string;
    /** The symbol in a text of packState(); your own name for the market when you give one. */
    market?: string;
    type?: string | null;
    typeSettings?: Record<string, unknown>;
    scale?: "normal" | "log" | "percent";
    interval?: string;
    indicators?: unknown[];
    drawings?: Drawing[];
    compare?: string[];
    magnet?: boolean;
    hideDrawings?: boolean;
    /** The view: a period button, or a span of time (Unix ms). */
    period?: string;
    span?: { from: number; to: number };
    /** Each pane's key and its share of the height. */
    panes?: Array<[string, number]>;
    /** A price scale set by hand: its lowest and highest price. */
    range?: [number, number];
    /** The add-ons' own states, by their names. */
    extra?: Record<string, unknown>;
  }

  /** The Share button's link and words (see ChartOptions.share). */
  interface ShareOptions {
    /** Makes the link for a state: your page's address with ExchangesChart.packState(state) after "#". "page": the plain link to the page, as when share is left out. */
    url?: "page" | ((state: State) => string);
    /** The words of a post: the chart's name, else the page's title, when left out. */
    title?: string | (() => string);
    /** The credit of your prices' source, written in every picture. */
    credit?: string | string[] | (() => string | string[]);
  }

  interface RandomWalkOptions {
    /** The price at the present (100). */
    start?: number;
    /** About how much it moves a day, as a fraction (0.02). */
    volatility?: number;
    seed?: number;
    /** Milliseconds between live prices (1000). */
    tickMs?: number;
    resolutions?: Resolution[];
  }

  // ---- a 3D chart of any grid (1.5) ----
  /** Rows of figures, each a list of numbers; null where there is none. At most 200 rows and 200 columns. */
  type SurfaceRows = ArrayLike<ArrayLike<number | null>>;
  interface SurfaceData {
    z: SurfaceRows;
    /** The names of the rows (row 0 stands at the back) and of the columns; numbered from 1 when left out. */
    rows?: Array<string | number>;
    cols?: Array<string | number>;
    /** Fuller names, for the readout and the data table. */
    rowsLong?: Array<string | number>;
    colsLong?: Array<string | number>;
    /** What a row and a column are: "Expiry", "Strike". */
    rowName?: string;
    colName?: string;
  }
  interface SurfaceOptions {
    data: SurfaceData | SurfaceRows;
    /** "surface" (the default) or "bars"; the reader's buttons switch between them. */
    mode?: "surface" | "bars";
    title?: string;
    /** How a figure is written: "number" (the default), "percent" (the figures are percentages: "+4.2%"), a number of decimals, or your own function. */
    format?: "number" | "percent" | number | ((value: number) => string);
    /** The figure the picture stands on and is coloured from: up colour above it, down colour below it (0). "min": a round figure at or under the lowest one. */
    base?: number | "min";
    /** "updown", or "accent" for one colour (the default with base "min"). */
    tone?: "updown" | "accent";
    theme?: ThemeName | ThemeObject;
    colors?: ThemeTokens;
    /** The first view, in radians, which Reset view goes back to. A pitch below 0 looks at the chart from underneath. */
    view?: Partial<SurfaceView>;
    /** Pixels, or "fill" for the element's height (the default when the element has one). In an element with a fixed height the whole chart stays inside it. */
    height?: number | "fill";
    /** Turns slowly until the reader touches it; never for a reader who asked for less motion. */
    autoRotate?: boolean;
    /** false hides the row of buttons. */
    toolbar?: boolean;
    /** "zoom" (the default), "ctrl" (zoom only with Ctrl or the Mac command key held) or "off". */
    wheel?: "zoom" | "ctrl" | "off";
    /** Lines along the surface's cells ("auto"). */
    mesh?: boolean | "auto";
    /** The shape of a bar: "box" (the default), or "tube" for round bars. */
    barShape?: "box" | "tube";
    /**
     * A colour for each row of bars, row 0 first: one colour, which the chart shades by the figure, or a list of colours from the smallest
     * figure to the largest; null for a row in the usual colours. The colour key then has a scale for each row (up to 8 rows). Bars only.
     */
    rowColors?: Array<string | string[] | null> | null;
    /** How far a colour runs with the figures: "soft" (the default), or "strong", from pale to dark, so that figures are easier to tell apart. */
    shades?: "soft" | "strong";
    /** A line under the chart naming your data's source. */
    source?: { text: string; href?: string };
    /** The Share button and window, as ChartOptions.share, with the picture as shown (needs the whole library, or exchanges-chart.share). */
    share?: boolean | ShareOptions;
    /** "Save video" and the choice of a video in the Share window, as ChartOptions.video: the chart turning. false: neither. */
    video?: boolean;
    locale?: string;
    /** The chart's words in your language, as for create(): those of the 3D chart begin e3_. */
    labels?: Record<string, string>;
    css?: boolean;
    nonce?: string;
  }
  interface SurfaceView {
    /** The turn, in radians. */
    yaw: number;
    /** The tilt, in radians: above 0 the chart is seen from above, below 0 from underneath. Held between -1.45 and 1.45 (83 degrees). */
    pitch: number;
    zoom: number;
  }
  interface SurfaceCell { row: number; col: number; rowLabel: string; colLabel: string; value: number | null; source: string }
  interface Surface {
    readonly element: HTMLElement;
    readonly version: string;
    setData(data: SurfaceData | SurfaceRows): Surface;
    setOptions(options: Partial<SurfaceOptions>): Surface;
    setTheme(theme: ThemeName | ThemeObject, colors?: ThemeTokens): Surface;
    getView(): SurfaceView;
    setView(view: Partial<SurfaceView>): Surface;
    /** "hover": the cell under the pointer or the arrow keys, null when it leaves. "options": the reader switched the style or the slow turn. Returns a function that stops listening. */
    on(event: "hover", fn: (cell: SurfaceCell | null) => void): () => void;
    on(event: "options", fn: (change: { mode?: "surface" | "bars"; autoRotate?: boolean }) => void): () => void;
    /** Opens the Share window; nothing with share: false. */
    share(): Surface;
    /** Opens the window that makes a video of the chart; nothing with share: false or video: false. */
    video(): Surface;
    /** The picture as a PNG data: address, with the mark "Charts by Exchanges.com". */
    toPNG(): string;
    resize(): Surface;
    /** Draws now what is waiting for the next frame. */
    flush(): Surface;
    destroy(): void;
  }

  interface Library {
    readonly version: string;
    /** Makes a chart in an element (or the first element a CSS selector finds). */
    create(element: HTMLElement | string, options?: Options): Chart;
    /**
     * Any grid of figures as a 3D chart the reader can turn: a shaded surface or bars. Needs exchanges-chart.3d.min.js.
     * Drawn on a plain canvas, without WebGL. Throws when the element or the data cannot be used, saying why.
     */
    surface(element: HTMLElement | string, options: SurfaceOptions): Surface;
    /** Charts that zoom, scroll and point together (range or crosshair false leaves that part out); returns a function that unjoins them. */
    sync(charts: Chart[], options?: { range?: boolean; crosshair?: boolean }): (() => void) & { destroy(): void };
    /** A state (or { charts: [states], layout }) as a short text for a link; "" when it is too large. */
    packState(state: State | { charts: State[]; layout?: string }): string;
    /** Such a text read back, every part checked. */
    readState(text: string): { charts: State[]; layout: string; active: number; left: number } | { err: "cut" | "version" | "bad" };
    /** A time as Unix milliseconds (NaN when it cannot be read). */
    parseTime(time: Time): number;
    /** Bars in any form as the engine's columns (times in ms). */
    toColumns(bars: BarsInput): { t: number[]; o: number[]; h: number[]; l: number[]; c: number[]; v: number[] };
    /** A resolution read, or null. */
    resolution(resolution: Resolution): ResolutionInfo | null;
    /** The chart's words in English, each with a note for translators: pass translations as options.labels. */
    words(): Record<string, { text: string; note: string }>;
    /** A datafeed of made-up prices (a random walk) for trying the library. Never real prices. */
    randomWalkFeed(options?: RandomWalkOptions): Required<Pick<Datafeed, "getBars" | "subscribe">> & { resolutions: Resolution[] };
    /** Ready-made datafeeds for servers and client code you already have. */
    feeds: Feeds;
    /** Your own indicator in every chart's Indicators menu; returns a function that takes it out again. */
    registerIndicator(definition: IndicatorDefinition): () => void;
    /** The ids of the indicators registered so. */
    indicators(): string[];
    /** For the library's own add-on files (loaded after the core build); not for pages. */
    hooks: unknown;
  }

  // ==== R5-trade: trading from the chart (src/chart-trade.js) ==========================================================
  // chart.trading(options) draws your customer's orders, positions and fills on the chart and hands you what they ask
  // for. It has no broker, account or money of its own: your functions decide and execute.

  type OrderSide = "buy" | "sell";
  type OrderType = "market" | "limit" | "stop" | "stopLimit" | "trailingStop";
  type OrderStatus = "working" | "pending" | "partlyFilled" | "filled" | "cancelled" | "rejected";

  /** The rules of what is traded. */
  interface TradingInstrument {
    /** Orders, positions and fills of another symbol are listed in the account panel but not drawn on the chart. */
    symbol?: string;
    /** The smallest step of a price (0.01). Every price sent to you is on it. */
    tickSize?: number;
    /** The smallest step of a quantity (1). */
    lotStep?: number;
    minQuantity?: number;
    maxQuantity?: number;
    /** The profit's currency: a three-letter code, or any text ("USDT"). */
    currency?: string;
    /** Money for one whole point of price and one unit (1; a futures contract's 50). */
    multiplier?: number;
    /** Written after quantities ("BTC"). */
    unit?: string;
    /** Decimals, or a function that writes a price or a quantity. */
    priceFormat?: number | ((price: number) => string);
    quantityFormat?: number | ((quantity: number) => string);
    /** Prices may be zero or negative (spreads, some commodities). */
    negativePrices?: boolean;
  }

  /**
   * An order as you hand it in. Needs id, side, type, quantity, and the prices of its type. One whose side or type is
   * missing or none of these is left out, with a warning on the console. For an order on the chart that has ended, id
   * and status are enough.
   */
  interface TradingOrder {
    id: string | number;
    symbol?: string;
    side: OrderSide;
    type: OrderType;
    quantity: number;
    filled?: number;
    /** The limit price (limit, stopLimit). */
    price?: number;
    /** The price that sets a stop off (stop, stopLimit); for a trailing stop, where it stands now. */
    stopPrice?: number;
    /** A trailing stop's distance, in price or percent. */
    trail?: number;
    trailUnit?: "price" | "percent";
    /** Prices that travel with the order and start when it fills. */
    takeProfit?: number;
    stopLoss?: number;
    status?: OrderStatus;
    /** Why it was rejected, in your own words: shown to the customer. */
    reason?: string;
    /** An order that closes a position: drawn as its take profit or stop loss. */
    role?: "takeProfit" | "stopLoss";
    positionId?: string | number;
    parentId?: string | number;
    /** Two orders with the same ocoId cancel each other (you do the cancelling; the chart shows the link). */
    ocoId?: string | number;
    [field: string]: unknown;
  }
  /** A new order, as placeOrder gets it. */
  interface NewOrder {
    /** Different for every order: let your server refuse one it has seen. */
    clientId: string;
    symbol: string;
    side: OrderSide;
    type: OrderType;
    quantity: number;
    price?: number;
    stopPrice?: number;
    trail?: number;
    trailUnit?: "price" | "percent";
    takeProfit?: number;
    stopLoss?: number;
    timeInForce?: string;
  }
  /** What a customer changed: only the fields that differ; null takes a take profit or stop loss away. */
  interface OrderChanges { price?: number; stopPrice?: number; trail?: number; quantity?: number; takeProfit?: number | null; stopLoss?: number | null }
  interface PositionChanges { takeProfit?: number | null; stopLoss?: number | null }
  interface TradingPosition {
    id?: string | number;
    symbol?: string;
    /** Left out, a negative quantity is a short. */
    side?: "long" | "short";
    quantity: number;
    avgPrice: number;
    takeProfit?: number;
    stopLoss?: number;
    /** Your own figure for the open profit; left out, it is worked out from the quote (a long at the bid, a short at the ask). */
    profit?: number;
    [field: string]: unknown;
  }
  /** A fill. */
  interface TradingExecution { id?: string | number; symbol?: string; side: OrderSide; quantity: number; price: number; time: Time; profit?: number; fee?: number; [field: string]: unknown }
  interface TradingQuote { bid?: number; ask?: number; last?: number }
  type DepthLevel = [price: number, size: number] | { price: number; size: number };
  interface TradingDepth { bids: DepthLevel[]; asks: DepthLevel[] }
  interface TradingBalance { balance?: number; equity?: number; available?: number; profit?: number }

  /**
   * Your side. Each function returns a promise: resolve it when you took the request (with the order as it now is, or
   * nothing), reject it with an Error whose message the customer may read. A refused change goes back to where it was.
   */
  interface TradingBroker {
    placeOrder(order: NewOrder): Promise<TradingOrder | void> | TradingOrder | void;
    modifyOrder(order: TradingOrder, changes: OrderChanges): Promise<TradingOrder | void> | TradingOrder | void;
    cancelOrder(order: TradingOrder): Promise<TradingOrder | void> | TradingOrder | void;
    closePosition(position: TradingPosition, options: { quantity: number }): Promise<void> | void;
    /** Left out, there is no Reverse button. */
    reversePosition?(position: TradingPosition): Promise<void> | void;
    /** Left out, a position takes no take profit or stop loss from the chart. */
    modifyPosition?(position: TradingPosition, changes: PositionChanges): Promise<TradingPosition | void> | TradingPosition | void;
  }

  interface TradingOptions {
    broker?: TradingBroker;
    account?: { name?: string; currency?: string };
    instrument?: TradingInstrument;
    /**
     * What asks before it is sent. true: everything; false: nothing; by default placing, moving and closing ask and
     * cancelling does not. A price past the market and an old quote always ask.
     */
    confirm?: boolean | { place?: boolean; modify?: boolean; cancel?: boolean; close?: boolean };
    /** The order types offered (all five). */
    orderTypes?: OrderType[];
    /** Choices of time in force in the ticket; none by default. */
    timeInForce?: Array<string | { value: string; label: string }>;
    defaultQuantity?: number;
    /** Take profit and stop loss in the ticket; sizing from a risk. */
    brackets?: boolean;
    risk?: boolean;
    /** Parts to leave out: the bar above the chart, the plus beside the axis, the right-click menu, the ladder, depth, fills. */
    bar?: boolean;
    plus?: boolean;
    menu?: boolean;
    ladder?: boolean;
    depth?: boolean;
    fills?: boolean;
    /** false: no account panel; "open": shown from the start. */
    accountPanel?: boolean | "open";
    /** Thin lines at the bid and the ask. */
    quoteLines?: boolean;
    /** Keep every order in the scale, rather than as labels at the edge. */
    fitLines?: boolean;
    /** Milliseconds after which a quote is called old (10000; 0: never), and an answer late (20000; 0: never). */
    staleAfter?: number;
    answerAfter?: number;
    /** Milliseconds in which a button that sends ignores a second press (300). */
    guard?: number;
    connected?: boolean;
  }

  interface TradingEvents {
    /** Something was sent to your broker functions, and what came of it. */
    request: { kind: "place" | "modify" | "cancel" | "close" | "reverse"; order?: TradingOrder | NewOrder; position?: TradingPosition; changes?: OrderChanges | PositionChanges; quantity?: number };
    result: { kind: "place" | "modify" | "cancel" | "close" | "reverse"; ok: boolean; reason?: string; error?: unknown; order?: TradingOrder | NewOrder; position?: TradingPosition };
  }

  interface Trading {
    /** Every working order; replaces the ones shown. */
    setOrders(orders: TradingOrder[]): Trading;
    /** One order as it now is (by id): new, changed, partly filled, filled, cancelled or rejected. */
    updateOrder(order: TradingOrder): Trading;
    setPositions(positions: TradingPosition[]): Trading;
    /** One position as it now is; quantity 0 takes it away. */
    updatePosition(position: TradingPosition): Trading;
    setExecutions(executions: TradingExecution[]): Trading;
    /** A new fill: drawn, listed and told to the customer. */
    addExecution(execution: TradingExecution): Trading;
    /** As often as it changes; drawn once a frame. */
    setQuote(quote: TradingQuote): Trading;
    /** The whole visible book each time. */
    setDepth(depth: TradingDepth): Trading;
    setBalance(balance: TradingBalance | number): Trading;
    /** false while your link is down: nothing can be sent, and the customer is told. */
    setConnected(connected: boolean): Trading;
    setInstrument(instrument: TradingInstrument): Trading;
    setOptions(options: TradingOptions): Trading;
    /** Opens the order ticket, filled in. */
    openTicket(order?: { side?: OrderSide; type?: OrderType; quantity?: number; price?: number; stopPrice?: number; takeProfit?: number; stopLoss?: number }): Trading;
    openLadder(): Trading;
    closePanel(): Trading;
    showAccount(tab?: "positions" | "orders" | "fills" | false): Trading;
    getOrders(): TradingOrder[];
    getPositions(): Array<TradingPosition & { profit: number; profitPercent: number }>;
    on<K extends keyof TradingEvents>(event: K, fn: (data: TradingEvents[K]) => void): () => void;
    /** Draws now what is waiting for the next frame. */
    flush(): Trading;
    destroy(): void;
  }

  interface TradingSimulatorOptions {
    instrument?: TradingInstrument;
    account?: { name?: string; currency?: string };
    /** The money it starts with (100000). */
    balance?: number;
    currency?: string;
    /** The gap between bid and ask, in price (two ticks). */
    spread?: number;
    /** Ticks a market order or a stop fills worse by (0). */
    slippage?: number;
    /** A fraction of each fill's value (0). */
    commission?: number;
    /** Refuse an order that would leave a position worth more than the equity times this (0: no check). */
    leverage?: number;
    /** The most of a limit order that fills at each price step (0: all of it). */
    fillSize?: number;
    /** Milliseconds before each answer (0). */
    latency?: number;
    /** The reasons it refuses with, in your language. */
    messages?: { funds?: string; gone?: string; none?: string; price?: string; rules?: string };
    /** Made-up prices to go with it: a seeded random walk, the same for the same seed. */
    walk?: { seed?: number; start?: number; volatility?: number; bars?: number; barMs?: number; end?: number; ticks?: number };
  }
  /** A paper broker with made-up money, for demonstrations and your tests: the same prices and orders give the same fills. */
  interface TradingSimulator {
    readonly broker: Required<TradingBroker>;
    readonly account: { name: string; currency: string };
    readonly instrument: TradingInstrument;
    /** Keeps a chart's trading (and, with walk, its bars) up to date. */
    connect(trading: Trading, chart?: Chart): TradingSimulator;
    /** The price jumps to last: what it reaches fills at the new quote. */
    tick(last: number | { last: number }, time?: Time): TradingSimulator;
    /** Walks a bar: open, then low and high (the low first when it closes up), then close. */
    bar(bar: { time: Time; open?: number; high?: number; low?: number; close: number }): TradingSimulator;
    quote(): { bid: number; ask: number; last: number };
    depth(levels?: number): { bids: Array<[number, number]>; asks: Array<[number, number]> };
    state(): { orders: TradingOrder[]; positions: TradingPosition[]; executions: TradingExecution[]; balance: TradingBalance };
    /** The next request is refused with this reason. */
    refuseNext(reason?: string): TradingSimulator;
    /** The same simulator answering at once, whatever its latency: to walk through past bars before the chart is shown. */
    instant(): Pick<TradingSimulator, "broker" | "bar" | "tick">;
    history(): BarOut[];
    next(): TradingSimulator;
    start(ms?: number): TradingSimulator;
    stop(): TradingSimulator;
  }
  interface Chart {
    /**
     * Trading from the chart: the first call puts it on, a later one changes its options, null takes it off. Called with
     * nothing it returns what is there.
     */
    trading(options?: TradingOptions): Trading;
    trading(options: null): null;
  }
  interface Marker {
    /** Shown in the box beside the marker under the pointer: pairs of a label and a value, at most eight. */
    detail?: Array<[string, string]>;
  }
  interface MarkerHit { id?: string; t: number; side: "buy" | "sell" | "note"; price: number | null; text: string; index: number }
  interface Library {
    tradingSimulator(options?: TradingSimulatorOptions): TradingSimulator;
  }
  // ==== end R5-trade ====================================================================================================
}

declare const ExchangesChart: ExchangesChart.Library;
export default ExchangesChart;
export const version: string;
export const create: ExchangesChart.Library["create"];
export const surface: ExchangesChart.Library["surface"];
export const sync: ExchangesChart.Library["sync"];
export const parseTime: ExchangesChart.Library["parseTime"];
export const toColumns: ExchangesChart.Library["toColumns"];
export const resolution: ExchangesChart.Library["resolution"];
export const words: ExchangesChart.Library["words"];
export const randomWalkFeed: ExchangesChart.Library["randomWalkFeed"];
export const tradingSimulator: ExchangesChart.Library["tradingSimulator"];
export const feeds: ExchangesChart.Library["feeds"];
export const registerIndicator: ExchangesChart.Library["registerIndicator"];
export const indicators: ExchangesChart.Library["indicators"];
export import Time = ExchangesChart.Time;
export import BusinessDay = ExchangesChart.BusinessDay;
export import Bar = ExchangesChart.Bar;
export import ShortBar = ExchangesChart.ShortBar;
export import ValueBar = ExchangesChart.ValueBar;
export import BarTuple = ExchangesChart.BarTuple;
export import Columns = ExchangesChart.Columns;
export import LongColumns = ExchangesChart.LongColumns;
export import BarInput = ExchangesChart.BarInput;
export import BarsInput = ExchangesChart.BarsInput;
export import BarOut = ExchangesChart.BarOut;
export import Resolution = ExchangesChart.Resolution;
export import ResolutionInfo = ExchangesChart.ResolutionInfo;
export import GetBarsParams = ExchangesChart.GetBarsParams;
export import SubscribeParams = ExchangesChart.SubscribeParams;
export import GetBarsResult = ExchangesChart.GetBarsResult;
export import LiveInput = ExchangesChart.LiveInput;
export import Datafeed = ExchangesChart.Datafeed;
export import CompanyEvents = ExchangesChart.CompanyEvents;
export import SymbolInfo = ExchangesChart.SymbolInfo;
export import SymbolItem = ExchangesChart.SymbolItem;
export import FeedMark = ExchangesChart.FeedMark;
export import AdapterFeed = ExchangesChart.AdapterFeed;
export import Quote = ExchangesChart.Quote;
export import UdfOptions = ExchangesChart.UdfOptions;
export import CallbackDatafeed = ExchangesChart.CallbackDatafeed;
export import SocketOptions = ExchangesChart.SocketOptions;
export import SocketFeed = ExchangesChart.SocketFeed;
export import PollOptions = ExchangesChart.PollOptions;
export import Feeds = ExchangesChart.Feeds;
export import SeriesType = ExchangesChart.SeriesType;
export import MarkerShape = ExchangesChart.MarkerShape;
export import SeriesPoint = ExchangesChart.SeriesPoint;
export import SeriesData = ExchangesChart.SeriesData;
export import SeriesFormat = ExchangesChart.SeriesFormat;
export import SeriesOptions = ExchangesChart.SeriesOptions;
export import Series = ExchangesChart.Series;
export import PaneOptions = ExchangesChart.PaneOptions;
export import Pane = ExchangesChart.Pane;
export import PaneBox = ExchangesChart.PaneBox;
export import Coords = ExchangesChart.Coords;
export import Primitive = ExchangesChart.Primitive;
export import PrimitiveHandle = ExchangesChart.PrimitiveHandle;
export import ClickEvent = ExchangesChart.ClickEvent;
export import PriceRange = ExchangesChart.PriceRange;
export import IndicatorBars = ExchangesChart.IndicatorBars;
export import IndicatorValues = ExchangesChart.IndicatorValues;
export import IndicatorResult = ExchangesChart.IndicatorResult;
export import IndicatorDefinition = ExchangesChart.IndicatorDefinition;
export import ThemeTokens = ExchangesChart.ThemeTokens;
export import ThemeName = ExchangesChart.ThemeName;
export import ThemeObject = ExchangesChart.ThemeObject;
export import ChartType = ExchangesChart.ChartType;
export import TypeSettings = ExchangesChart.TypeSettings;
export import Command = ExchangesChart.Command;
export import IndicatorType = ExchangesChart.IndicatorType;
export import FormulaIndicator = ExchangesChart.FormulaIndicator;
export import Indicator = ExchangesChart.Indicator;
export import Period = ExchangesChart.Period;
export import Options = ExchangesChart.Options;
export import Appearance = ExchangesChart.Appearance;
export import Marker = ExchangesChart.Marker;
export import PriceLine = ExchangesChart.PriceLine;
export import Range = ExchangesChart.Range;
export import View3d = ExchangesChart.View3d;
export import View = ExchangesChart.View;
export import Span = ExchangesChart.Span;
export import DrawingType = ExchangesChart.DrawingType;
export import Drawing = ExchangesChart.Drawing;
export import CrosshairBar = ExchangesChart.CrosshairBar;
export import Events = ExchangesChart.Events;
export import Change = ExchangesChart.Change;
export import StrategySetup = ExchangesChart.StrategySetup;
export import StrategySettings = ExchangesChart.StrategySettings;
export import StrategyTrade = ExchangesChart.StrategyTrade;
export import StrategyFigures = ExchangesChart.StrategyFigures;
export import StrategyResult = ExchangesChart.StrategyResult;
export import Strategy = ExchangesChart.Strategy;
export import Chart = ExchangesChart.Chart;
export import State = ExchangesChart.State;
export import ShareOptions = ExchangesChart.ShareOptions;
export import RandomWalkOptions = ExchangesChart.RandomWalkOptions;
export import SurfaceRows = ExchangesChart.SurfaceRows;
export import SurfaceData = ExchangesChart.SurfaceData;
export import SurfaceOptions = ExchangesChart.SurfaceOptions;
export import SurfaceView = ExchangesChart.SurfaceView;
export import SurfaceCell = ExchangesChart.SurfaceCell;
export import Surface = ExchangesChart.Surface;
export import Library = ExchangesChart.Library;
export import OrderSide = ExchangesChart.OrderSide;
export import OrderType = ExchangesChart.OrderType;
export import OrderStatus = ExchangesChart.OrderStatus;
export import TradingInstrument = ExchangesChart.TradingInstrument;
export import TradingOrder = ExchangesChart.TradingOrder;
export import NewOrder = ExchangesChart.NewOrder;
export import OrderChanges = ExchangesChart.OrderChanges;
export import PositionChanges = ExchangesChart.PositionChanges;
export import TradingPosition = ExchangesChart.TradingPosition;
export import TradingExecution = ExchangesChart.TradingExecution;
export import TradingQuote = ExchangesChart.TradingQuote;
export import DepthLevel = ExchangesChart.DepthLevel;
export import TradingDepth = ExchangesChart.TradingDepth;
export import TradingBalance = ExchangesChart.TradingBalance;
export import TradingBroker = ExchangesChart.TradingBroker;
export import TradingOptions = ExchangesChart.TradingOptions;
export import TradingEvents = ExchangesChart.TradingEvents;
export import Trading = ExchangesChart.Trading;
export import TradingSimulatorOptions = ExchangesChart.TradingSimulatorOptions;
export import TradingSimulator = ExchangesChart.TradingSimulator;
export import MarkerHit = ExchangesChart.MarkerHit;
