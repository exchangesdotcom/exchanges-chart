import { useState } from "react";
import { Chart } from "exchanges-chart/react";
import { bars } from "./bars.js";

// Made once, outside the component: a new object at every render would be read again every time.
const options = { name: "Simulated market", indicators: ["sma", "rsi"] };

export default function App() {
  const [theme, setTheme] = useState("light");
  return (
    <main>
      <h1>A price chart in React</h1>
      <p><button onClick={() => setTheme(theme === "light" ? "dark" : "light")}>Light or dark</button></p>
      <Chart data={bars} theme={theme} options={options} height={520} />
    </main>
  );
}
