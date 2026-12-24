// Types of exchanges-chart/vue.
import type { DefineComponent } from "vue";
import ExchangesChart from "./index.mjs";

export interface ChartProps extends Pick<ExchangesChart.Options, "data" | "datafeed" | "symbol" | "resolution" | "theme" | "colors"> {
  /** Every other option of create(). */
  options?: ExchangesChart.Options;
  /** Pixels (420), or "fill" for the height your own CSS gives the element. */
  height?: number | "fill";
}
type Named = "load" | "error" | "bar" | "crosshair" | "range" | "click" | "scale" | "symbol" | "resolution" | "drawing" | "options";
export type ChartEmits = { ready: (chart: ExchangesChart.Chart) => void } & { [K in Named]: (data: ExchangesChart.Events[K]) => void };
/** A template ref has chart(), which returns the chart, or null before it is made. */
export const Chart: DefineComponent<ChartProps, { chart(): ExchangesChart.Chart | null }, {}, {}, {}, {}, {}, ChartEmits>;
export { ExchangesChart };
export default Chart;
