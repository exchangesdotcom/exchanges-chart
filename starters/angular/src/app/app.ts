import { Component, signal } from "@angular/core";
import { PriceChart } from "./price-chart";

@Component({
  selector: "app-root",
  imports: [PriceChart],
  template: `
    <main>
      <h1>A price chart in Angular</h1>
      <p><button (click)="theme.set(theme() === 'light' ? 'dark' : 'light')">Light or dark</button></p>
      <!-- The chart comes in a file of its own, after the page. -->
      @defer {
        <price-chart [theme]="theme()" />
      }
    </main>
  `
})
export class App {
  theme = signal<"light" | "dark">("light");
}
