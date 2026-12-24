import Prices from "./prices";

// A server component: only the chart itself runs in the browser.
export default function Page() {
  return (
    <main>
      <h1>A price chart in Next.js</h1>
      <Prices />
    </main>
  );
}
