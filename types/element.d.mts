// Types of exchanges-chart/element.
import ExchangesChart from "./index.mjs";

export interface ExchangesChartElement extends HTMLElement {
  /** The chart itself, once the element is in the page. */
  readonly chart: ExchangesChart.Chart | null;
  data: ExchangesChart.Options["data"];
  datafeed: ExchangesChart.Options["datafeed"];
  options: ExchangesChart.Options | undefined;
}
/** The element's class, or null where there is no browser. */
export const ExchangesChartElement: { new (): ExchangesChartElement } | null;
declare global { interface HTMLElementTagNameMap { "exchanges-chart": ExchangesChartElement } }
export { ExchangesChart };
export default ExchangesChart;
