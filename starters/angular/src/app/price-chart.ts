import { Component, DestroyRef, ElementRef, afterNextRender, effect, inject, input, viewChild } from "@angular/core";
import ExchangesChart, { type Chart } from "exchanges-chart";
import "exchanges-chart/3d";   // the chart opens in 3D; with view3d: false in its options it needs no 3D file
import { bars } from "./bars";

@Component({ selector: "price-chart", template: '<div #box style="height: 520px"></div>' })
export class PriceChart {
  theme = input<"light" | "dark">("light");
  private box = viewChild.required<ElementRef<HTMLDivElement>>("box");
  private chart?: Chart;

  constructor() {
    afterNextRender(() => {
      this.chart = ExchangesChart.create(this.box().nativeElement, {
        name: "Simulated market", data: bars, theme: this.theme(), indicators: ["sma", "rsi"]
      });
    });
    effect(() => {
      const theme = this.theme();   // read first, so that Angular sees it even before there is a chart
      this.chart?.setTheme(theme);
    });
    inject(DestroyRef).onDestroy(() => this.chart?.destroy());
  }
}
