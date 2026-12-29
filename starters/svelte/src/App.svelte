<script>
  import ExchangesChart from "exchanges-chart";
  import "exchanges-chart/3d";   // the chart opens in 3D; with view3d: false in its options it needs no 3D file
  import { bars } from "./bars.js";

  let theme = $state("light"), chart;

  // Runs when the element is there; what it returns runs when the element goes.
  function draw(element) {
    chart = ExchangesChart.create(element, { name: "Simulated market", data: bars, indicators: ["sma", "rsi"] });
    return () => chart.destroy();
  }
  function turn() {
    theme = theme === "light" ? "dark" : "light";
    chart.setTheme(theme);
  }
</script>

<main>
  <h1>A price chart in Svelte</h1>
  <p><button onclick={turn}>Light or dark</button></p>
  <div style="height: 520px" {@attach draw}></div>
</main>
