// The free chart library as a React component (served as /lib/v1/exchanges-chart-react.mjs). React is taken from the
// page's own bundle (a peer import), so the page has one React; the library is the file beside this one.
//
//   import { Chart } from "https://exchanges.com/lib/v1/exchanges-chart-react.mjs";
//   <Chart symbol="ACME" datafeed={feed} theme="dark" height={420} on={{ click: (e) => console.log(e.hit) }} ref={ref} />
//   ref.current.chart is the library's chart (addSeries, setState ...).
//
// Props: data, datafeed, symbol, resolution, theme, colors, view3d (left out: the chart opens in 3D; "flat": it opens flat
// and has the 3D button; false: flat without the button), options (every other option of create()), height (pixels, or "fill" for the
// height your own CSS gives the element), className, on ({ event: fn }), onReady(chart).
// A change of a prop reaches the chart through its own setter; nothing is made again. Rendering on a server draws an
// empty element (the chart is made in an effect, in the browser); no style attribute is written, so a strict Content
// Security Policy holds.
import { createElement, forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import ExchangesChart from "./exchanges-chart.mjs";

export const Chart = forwardRef(function Chart(props, ref) {
  const box = useRef(null), chart = useRef(null), first = useRef(true);
  const { data, datafeed, symbol, resolution, theme, colors, view3d, options, height, on, onReady } = props;

  useEffect(() => {
    const el = box.current;
    if (height !== "fill") el.style.height = (typeof height === "number" ? height : 420) + "px";
    const opt = Object.assign({}, options);
    if (symbol !== undefined) opt.symbol = symbol;
    if (resolution !== undefined) opt.resolution = resolution;
    if (theme !== undefined) opt.theme = theme;
    if (colors !== undefined) opt.colors = colors;
    if (view3d !== undefined) opt.view3d = view3d;
    if (data !== undefined) opt.data = data;
    if (datafeed !== undefined) opt.datafeed = datafeed;
    const c = ExchangesChart.create(el, opt);
    chart.current = c;
    first.current = true;
    if (onReady) onReady(c);
    return () => { chart.current = null; c.destroy(); };
  }, []);
  // After the first render each prop goes to the chart when it changes.
  useEffect(() => { if (!first.current && chart.current && data !== undefined) chart.current.setData(data); }, [data]);
  useEffect(() => { if (!first.current && chart.current) chart.current.setDatafeed(datafeed || null); }, [datafeed]);
  useEffect(() => { if (!first.current && chart.current && symbol !== undefined) chart.current.setSymbol(symbol); }, [symbol]);
  useEffect(() => { if (!first.current && chart.current && resolution) chart.current.setResolution(resolution); }, [resolution]);
  useEffect(() => { if (!first.current && chart.current) chart.current.setTheme(theme || "light", colors); }, [theme, colors]);
  useEffect(() => { if (!first.current && chart.current) chart.current.setOptions({ view3d: view3d === undefined ? null : view3d }); }, [view3d]);
  useEffect(() => { if (!first.current && chart.current && options) chart.current.setOptions(options); }, [options]);
  useEffect(() => {
    if (!first.current && box.current && height !== "fill") { box.current.style.height = (typeof height === "number" ? height : 420) + "px"; if (chart.current) chart.current.resize(); }
  }, [height]);
  useEffect(() => {
    const c = chart.current, offs = [];
    if (c && on) for (const name of Object.keys(on)) if (typeof on[name] === "function") offs.push(c.on(name, on[name]));
    return () => { for (const off of offs) off(); };
  }, [on]);
  // Last, so that the effects above skip the render the chart was made in.
  useEffect(() => { first.current = false; }, []);
  useImperativeHandle(ref, () => ({ get chart() { return chart.current; } }), []);
  return createElement("div", { ref: box, className: props.className || "exchanges-chart" });
});

export { ExchangesChart };
export default Chart;
