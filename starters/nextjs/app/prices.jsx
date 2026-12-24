"use client";
import { useState } from "react";
import { Chart } from "exchanges-chart/react";
import { bars } from "./bars";

const options = { name: "Simulated market", indicators: ["sma", "rsi"] };

export default function Prices() {
  const [theme, setTheme] = useState("light");
  return (
    <>
      <p><button onClick={() => setTheme(theme === "light" ? "dark" : "light")}>Light or dark</button></p>
      <Chart data={bars} theme={theme} options={options} height={520} />
    </>
  );
}
