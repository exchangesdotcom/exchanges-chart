// The free chart library as a custom element (served as /lib/v1/exchanges-chart-element.mjs):
//
//   <script type="module" src="https://exchanges.com/lib/v1/exchanges-chart-element.mjs"></script>
//   <exchanges-chart symbol="ACME" theme="dark" height="420"></exchanges-chart>
//   document.querySelector("exchanges-chart").datafeed = ExchangesChart.feeds.udf("https://data.example.com");
//
// Attributes: symbol, resolution, theme (light, dark, auto), type, period, scale, view3d (left out: the chart opens in 3D;
// "flat": it opens flat and has the 3D button; "false": flat without the button), height (pixels; without it the element's own
// CSS height, or 420). Properties: data, datafeed, options (any option of create()), and chart (the
// library's chart, once the element is in the page). Every event of the chart is sent from the element as a
// CustomEvent of the same name with the chart's data as its detail ("crosshair", "click", "load" ...), and "ready"
// once the chart is made. The chart is drawn in the element itself (no shadow tree), so the library's stylesheet and
// the page's own --ec-* properties apply. Importing the file where there is no browser defines nothing.
import ExchangesChart from "./exchanges-chart.mjs";

const ATTRS = ["symbol", "resolution", "theme", "type", "period", "scale", "view3d", "height"];
const EVENTS = ["load", "error", "bar", "crosshair", "range", "click", "scale", "symbol", "resolution", "drawing", "options", "view3d"];
// An attribute's value as create() takes it.
const value = (k, v) => (k === "view3d" ? (v === "false" ? false : v === "flat" ? v : null) : v);

function define() {
  class ExchangesChartElement extends HTMLElement {
    static get observedAttributes() { return ATTRS; }
    constructor() { super(); this._chart = null; this._data = undefined; this._feed = undefined; this._options = undefined; }
    connectedCallback() {
      if (this._chart) return;
      if (!this.style.display) this.style.display = "block";
      const hgt = parseFloat(this.getAttribute("height"));
      if (hgt >= 120) this.style.height = hgt + "px"; else if (this.clientHeight < 120) this.style.height = "420px";
      const opt = Object.assign({}, this._options);
      for (const k of ATTRS) if (k !== "height" && this.hasAttribute(k)) opt[k] = value(k, this.getAttribute(k));
      if (this._data !== undefined) opt.data = this._data;
      if (this._feed !== undefined) opt.datafeed = this._feed;
      const c = this._chart = ExchangesChart.create(this, opt);
      for (const name of EVENTS) c.on(name, (detail) => this.dispatchEvent(new CustomEvent(name, { detail })));
      this.dispatchEvent(new CustomEvent("ready", { detail: c }));
    }
    disconnectedCallback() { if (this._chart) { this._chart.destroy(); this._chart = null; } }
    attributeChangedCallback(name, was, now) {
      const c = this._chart;
      if (!c || was === now) return;
      if (name === "symbol") c.setSymbol(now || "");
      else if (name === "resolution") { if (now) c.setResolution(now); }
      else if (name === "theme") c.setTheme(now || "light");
      else if (name === "height") { const hgt = parseFloat(now); if (hgt >= 120) { this.style.height = hgt + "px"; c.resize(); } }
      else c.setOptions({ [name]: value(name, now || null) });
    }
    get chart() { return this._chart; }
    get data() { return this._chart ? this._chart.getData() : this._data; }
    set data(v) { this._data = v; if (this._chart) this._chart.setData(v || []); }
    get datafeed() { return this._feed; }
    set datafeed(v) { this._feed = v; if (this._chart) this._chart.setDatafeed(v || null); }
    get options() { return this._options; }
    set options(v) { this._options = v; if (this._chart && v) this._chart.setOptions(v); }
  }
  customElements.define("exchanges-chart", ExchangesChartElement);
  return ExchangesChartElement;
}
// Only in a browser, and once.
export const ExchangesChartElement = typeof customElements !== "undefined" && typeof HTMLElement !== "undefined" ? customElements.get("exchanges-chart") || define() : null;
export { ExchangesChart };
export default ExchangesChart;
