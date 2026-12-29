// The free chart library as a Vue 3 component (served as /lib/v1/exchanges-chart-vue.mjs). Vue is taken from the
// page's own bundle (a peer import); the library is the file beside this one.
//
//   import { Chart } from "https://exchanges.com/lib/v1/exchanges-chart-vue.mjs";
//   <Chart symbol="ACME" :datafeed="feed" theme="dark" :height="420" @click="onClick" @ready="(chart) => ..." />
//
// Props: data, datafeed, symbol, resolution, theme, colors, view3d (left out: the chart opens in 3D; "flat": it opens flat and
// has the 3D button; false: flat without the button), options (every other option of create()), height (pixels, or "fill"). Events: ready (the library's chart) and the chart's own: load, error, bar, crosshair, range, click,
// scale, symbol, resolution, drawing, options, view3d. The component exposes chart(). Rendering on a server draws an empty
// element; no style attribute is written.
import { defineComponent, h, onBeforeUnmount, onMounted, ref, watch } from "vue";
import ExchangesChart from "./exchanges-chart.mjs";

const EVENTS = ["load", "error", "bar", "crosshair", "range", "click", "scale", "symbol", "resolution", "drawing", "options", "view3d"];

export const Chart = defineComponent({
  name: "ExchangesChart",
  props: { data: [Array, Object], datafeed: Object, symbol: String, resolution: String, theme: [String, Object], colors: Object, view3d: { type: [String, Boolean], default: undefined }, options: Object, height: { type: [Number, String], default: 420 } },
  emits: ["ready"].concat(EVENTS),
  setup(props, { emit, expose }) {
    const box = ref(null);
    let chart = null;
    const size = () => { if (box.value && props.height !== "fill") box.value.style.height = (typeof props.height === "number" ? props.height : 420) + "px"; };
    onMounted(() => {
      size();
      const opt = Object.assign({}, props.options);
      for (const k of ["symbol", "resolution", "theme", "colors", "view3d", "data", "datafeed"]) if (props[k] !== undefined) opt[k] = props[k];
      chart = ExchangesChart.create(box.value, opt);
      for (const name of EVENTS) chart.on(name, (e) => emit(name, e));
      emit("ready", chart);
    });
    watch(() => props.data, (v) => { if (chart && v !== undefined) chart.setData(v); });
    watch(() => props.datafeed, (v) => { if (chart) chart.setDatafeed(v || null); });
    watch(() => props.symbol, (v) => { if (chart && v !== undefined) chart.setSymbol(v); });
    watch(() => props.resolution, (v) => { if (chart && v) chart.setResolution(v); });
    watch(() => [props.theme, props.colors], ([t, c]) => { if (chart) chart.setTheme(t || "light", c); });
    watch(() => props.view3d, (v) => { if (chart) chart.setOptions({ view3d: v === undefined ? null : v }); });
    watch(() => props.options, (v) => { if (chart && v) chart.setOptions(v); });
    watch(() => props.height, () => { size(); if (chart) chart.resize(); });
    onBeforeUnmount(() => { if (chart) chart.destroy(); chart = null; });
    expose({ chart: () => chart });
    return () => h("div", { ref: box, class: "exchanges-chart" });
  },
});

export { ExchangesChart };
export default Chart;
