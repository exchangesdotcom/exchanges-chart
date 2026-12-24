// Types of exchanges-chart/react.
import type { ForwardRefExoticComponent, RefAttributes } from "react";
import ExchangesChart from "./index.mjs";

export interface ChartProps extends Pick<ExchangesChart.Options, "data" | "datafeed" | "symbol" | "resolution" | "theme" | "colors"> {
  /** Every other option of create(). Keep the object the same between renders. */
  options?: ExchangesChart.Options;
  /** Pixels (420), or "fill" for the height your own CSS gives the element. */
  height?: number | "fill";
  className?: string;
  /** Listeners by the event's name. Keep the object the same between renders. */
  on?: { [K in keyof ExchangesChart.Events]?: (data: ExchangesChart.Events[K]) => void };
  /** Called with the chart once it is made. */
  onReady?: (chart: ExchangesChart.Chart) => void;
}
export interface ChartHandle { readonly chart: ExchangesChart.Chart | null }
export const Chart: ForwardRefExoticComponent<ChartProps & RefAttributes<ChartHandle>>;
export { ExchangesChart };
export default Chart;
