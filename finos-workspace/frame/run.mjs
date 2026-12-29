// Tries the built package in Chrome, inside the frame that FINOS Workspace makes for a plugin: its own shell, sandbox and content policy.
//
//   git clone https://github.com/finos-labs/finos-workspace <folder>
//   npm run build && FINOS_WORKSPACE=<folder> npm run frame
//   CHROME=<path>     another Chromium than the installed Chrome
//   npm run frame -- removal      only the sections with that word in their name
//   PICTURES=1        only takes the pictures of the README again
//
// It ends with status 1 when anything is wrong.

import { AsyncLocalStorage } from "node:async_hooks";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { daily, grid, minutes, quotes } from "../example-backend/backend.mjs";
import { root, stage } from "./stage.mjs";

const NOW = Date.UTC(2026, 11, 28, 15, 30, 20);
const prices = (symbol = "ACME", days = 0) => daily(symbol, NOW + days * 86400000);

const { address, browser, contract, manifest, close } = await stage();
const context = await browser.newContext({ viewport: { width: 1300, height: 760 }, deviceScaleFactor: process.env.PICTURES ? 2 : 1 });
context.setDefaultTimeout(8000);

// Counts, in the frame, what listens to its window and document and what observes, so that a removal can be checked.
await context.addInitScript(() => {
  if (window === window.top) return;
  const held = (window.held = new Map());
  const add = (key, by) => held.set(key, (held.get(key) ?? 0) + by);
  const { addEventListener, removeEventListener } = EventTarget.prototype;
  const lists = new Map();
  const nameOf = (target) => (target === window ? "window" : target === document ? "document" : target instanceof MediaQueryList ? "media" : null);
  const keyOf = (type, options) => `${type} ${Boolean(typeof options === "object" ? options?.capture : options)}`;
  EventTarget.prototype.addEventListener = function (type, fn, options) {
    const name = nameOf(this ?? window);
    if (name && fn) {
      const key = `${name} ${keyOf(type, options)}`;
      if (!lists.has(key)) lists.set(key, new Set());
      if (!lists.get(key).has(fn)) add(key, 1);
      lists.get(key).add(fn);
    }
    return addEventListener.call(this ?? window, type, fn, options);
  };
  EventTarget.prototype.removeEventListener = function (type, fn, options) {
    const key = `${nameOf(this ?? window)} ${keyOf(type, options)}`;
    if (lists.get(key)?.delete(fn)) add(key, -1);
    return removeEventListener.call(this ?? window, type, fn, options);
  };
  for (const name of ["ResizeObserver", "MutationObserver", "IntersectionObserver"]) {
    const { observe, disconnect } = window[name].prototype;
    const on = new Set();
    window[name].prototype.observe = function (...args) {
      if (!on.has(this)) add(name, 1);
      on.add(this);
      return observe.apply(this, args);
    };
    window[name].prototype.disconnect = function () {
      if (on.delete(this)) add(name, -1);
      return disconnect.call(this);
    };
  }
  window.sounds = [];
  const Sound = window.AudioContext;
  window.AudioContext = class extends Sound {
    constructor(...args) {
      super(...args);
      window.sounds.push(this);
    }
  };
  const { requestAnimationFrame } = window;
  window.frames_asked = 0;
  window.requestAnimationFrame = (fn) => {
    window.frames_asked++;
    return requestAnimationFrame.call(window, fn);
  };
});

// The sections do not depend on each other and run side by side, each with its own lines.
let failed = 0, tried = 0;
const sections = [], lines = new AsyncLocalStorage();
const section = (title, run) => sections.push({ title, run });
function check(what, good, more = "") {
  tried++;
  if (good) return lines.getStore().push(`  ok    ${what}`);
  failed++;
  lines.getStore().push(`  WRONG ${what}${more === "" ? "" : `: ${typeof more === "string" ? more : JSON.stringify(more)}`}`);
}

// What the shell tries on purpose when it starts, to see that its policy holds, is on the console too. Nothing else may be.
const OWN_CHECK = /ws-canary\.invalid|Executing inline script violates.*sha256-TUjZ9xIPGXFDeacIeCA2Gj2cBx3QBrYCOHRMaKefBeM=/s;

async function open(options, run) {
  const page = await context.newPage();
  const said = [], asked = [];
  page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !OWN_CHECK.test(m.text())) said.push(`${m.type()}: ${m.text().slice(0, 300)}`); });
  page.on("pageerror", (error) => said.push(error.message));
  page.on("request", (r) => { if (!r.url().startsWith(address) && !/^(blob|data|about):|ws-canary\.invalid/.test(r.url())) asked.push(r.url().slice(0, 200)); });
  await page.goto(address);
  await page.evaluate((o) => mount(o), { manifest, ...options });
  await page.waitForFunction(() => ["running", "failed"].includes(window.desk?.log.status), null, { timeout: 20000 });
  const frame = page.frames()[1];
  const kit = {
    page,
    frame,
    log: () => page.evaluate(() => desk.log),
    desk: (name, ...args) => page.evaluate(([n, a]) => desk[n](...a), [name, args]),
    rest: (ms = 350) => page.waitForTimeout(ms),
    sentence: () => frame.locator(".xc-message").evaluate((e) => (e.hidden ? "" : e.textContent)),
    remark: () => frame.locator(".xc-remark").evaluate((e) => (e.hidden ? "" : e.textContent)),
    // What the widget would save now: a key that does nothing counts as a sign of the reader.
    async state() {
      await frame.locator(".xc-chart").evaluate((e) => e.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", bubbles: true })));
      await page.waitForTimeout(1000);
      return (await page.evaluate(() => desk.log.writes)).at(-1);
    },
    button: (name) => frame.locator(`button:visible`, { hasText: name }).first(),
  };
  try {
    await kit.rest();
    await run(kit);
  } catch (error) {
    check("the steps could be done", false, error.message.slice(0, 500));
  }
  const log = await kit.log();
  check("nothing on the console, nothing blocked, nothing asked of the network, no complaint of the host", !said.length && !log.blocked.length && !asked.length && !log.problems.length && !log.logs.length, { said, blocked: log.blocked, asked, problems: log.problems, logs: log.logs });
  await page.close();
}
const near = (a, b, by) => Math.abs(a - b) <= by;
const shown = (names) => names.filter((n) => n.visible).map((n) => n.text);
const controls = (frame) => frame.locator("button, [role=option], [role=menuitem]").evaluateAll((all) => all.map((e) => ({ text: `${e.getAttribute("aria-label") ?? ""} ${e.textContent}`.trim(), visible: e.offsetWidth > 0 })));
const CANVAS = ".xc-chart canvas";
const isPng = (start) => start.slice(0, 4).join() === "137,80,78,71";

async function wheel({ page }, x, y, notches) {
  await page.mouse.move(x, y);
  await page.keyboard.down("Control");
  for (let i = 0; i < Math.abs(notches); i++) await page.mouse.wheel(0, notches > 0 ? -120 : 120);
  await page.keyboard.up("Control");
  await page.waitForTimeout(300);
}

for (const mode of ["dark", "light"]) {
  section(`Price chart, ${mode}`, async () => {
  await open({ widget: "price", data: prices(), mode, width: 900, height: 520 }, async (k) => {
    const { frame, page } = k;
    const log = await k.log();
    check("it runs, and offers its exports", log.status === "running" && log.exports.length === 2, log);
    check("the frame's own checks passed, all ten", log.canary?.length === 10, log.canary);
    check("the name with (made up) is on the chart", (await frame.locator("body").innerText()).includes("Acme (made up)"));
    const mark = frame.locator('a[href="https://exchanges.com/"]:visible');
    check("the mark is on the chart", (await mark.count()) === 1);
    check(`the card is ${mode}`, (await frame.locator(".xc").evaluate((e) => getComputedStyle(e).backgroundColor)) === (mode === "dark" ? "rgb(11, 36, 50)" : "rgb(255, 255, 255)"));
    await mark.click();
    await k.rest();
    check("a press on the mark asks the host to open its address", (await k.log()).links.join() === "https://exchanges.com/", (await k.log()).links);

    check("no Share and no Full screen in the row", !shown(await controls(frame)).some((t) => /full screen|share/i.test(t)));
    await k.desk("size", 560, 520);
    await k.rest();
    await frame.locator('button[aria-label="More chart tools"]:visible').click();
    await k.rest();
    const menu = shown(await controls(frame));
    check("none in the menu either", !menu.some((t) => /full screen|share/i.test(t)), menu);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+k");
    await k.rest();
    const palette = shown(await controls(frame));
    check("none in the list of commands", palette.length > 40 && !palette.some((t) => /full screen|share/i.test(t)), palette.filter((t) => /full screen|share/i.test(t)));
    await page.keyboard.type("Save picture");
    await k.rest();
    await page.keyboard.press("Enter");
    await k.rest(600);
    const { files } = await k.log();
    check("Save picture hands the host a PNG", files.length === 1 && isPng(files[0].start) && /\.png$/.test(files[0].name), files);

    await page.keyboard.press("Control+k");
    await page.keyboard.type("Listen");
    await k.rest();
    await page.keyboard.press("Enter");
    await k.rest(600);
    check("Listen to the chart plays in the frame", (await frame.evaluate(() => window.sounds.map((s) => s.state))).join() === "running", await frame.evaluate(() => window.sounds.map((s) => s.state)));

    const out = await k.desk("exports");
    check("the exports: a PNG, and every price as CSV", isPng(out[0].start) && out[1].text.split("\r\n").length === prices().bars.length + 1 && out[1].text.startsWith("time,open,high,low,close,volume\r\n"), out.map((f) => [f.id, f.bytes]));
  });
  });
}

section("Price chart: what the reader sets up stays", async () => {
let kept;
await open({ widget: "price", data: prices(), width: 900, height: 520 }, async (k) => {
  const { frame, page } = k;
  await k.rest(1200);
  check("nothing is written before the reader does something", (await k.log()).writes.length === 0);
  await k.desk("data", prices("ACME", 1));
  await k.rest(1200);
  check("nor when new prices come", (await k.log()).writes.length === 0);

  await wheel(k, 500, 250, 6);
  await k.button("Indicators").click();
  await page.keyboard.type("RSI");
  await k.rest();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await k.button("Type").click();
  await frame.locator("[role=menuitemradio]:visible, [role=menuitem]:visible, button:visible", { hasText: /^Area/ }).first().click();
  await page.keyboard.press("Escape");
  await k.button("Draw").click();
  await k.rest();
  await frame.locator("button:visible", { hasText: /^Trend line/ }).first().click();
  await page.mouse.click(300, 200);
  await page.mouse.click(520, 260);
  await k.rest();
  kept = await k.state();
  const chart = kept?.chart ?? {};
  const types = (s) => s.indicators.map((i) => i.type).join();
  check("indicator, chart type, drawing and view are saved", /rsi/.test(types(chart)) && chart.type === "area" && chart.drawings?.length === 1 && Boolean(chart.span), kept);

  await k.desk("data", prices("ACME", 2));
  await k.rest();
  const whole = await k.state(), after = whole.chart;
  const DAY = 86400000;
  check("new prices leave them as they were", types(after) === types(chart) && after.type === "area" && JSON.stringify(after.drawings) === JSON.stringify(chart.drawings));
  check("and the view too", after.span && whole.last > kept.last && near(after.span.from, chart.span.from, 4 * DAY) && near(after.span.to, chart.span.to, 4 * DAY), [chart.span, after.span]);

  const changed = prices("ACME", 2);
  changed.bars[5].close += 1;
  await k.desk("data", { ...changed, bars: changed.bars.slice(3) });
  await k.rest();
  await k.desk("data", changed); // so that there is something to save
  const corrected = (await k.state()).chart;
  check("nor does a corrected history move it", corrected.span && near(corrected.span.from, chart.span.from, 4 * DAY) && corrected.drawings.length === 1, corrected);

  await k.desk("mode", "light");
  await k.rest();
  check("the card turned light", (await frame.locator(".xc").evaluate((e) => getComputedStyle(e).backgroundColor)) === "rgb(255, 255, 255)");
  await k.desk("data", prices("ACME", 3));
  const lit = (await k.state()).chart;
  check("a switch to light leaves everything as it was", types(lit) === types(chart) && lit.type === "area" && JSON.stringify(lit.drawings) === JSON.stringify(chart.drawings) && lit.span && near(lit.span.from, chart.span.from, 5 * DAY), lit);

  await k.desk("data", { nonsense: true });
  await k.rest();
  check("a wrong answer covers the chart with a sentence", /did not return prices/.test(await k.sentence()) && !(await frame.locator(CANVAS).first().isVisible()));
  check("and leaves nothing to export", (await k.desk("exports")).length === 0);
  await k.desk("data", prices("ACME", 4));
  const back = (await k.state()).chart;
  check("the next good one brings the chart back as it was", (await k.sentence()) === "" && types(back) === types(chart) && back.drawings.length === 1);

  await k.desk("data", prices("GLOBEX", 4));
  const other = await k.state();
  check("another market has no drawings of the first, and keeps the indicators", other.symbol === "GLOBEX" && other.chart.drawings.length === 0 && types(other.chart) === types(chart), other);
  await k.desk("data", prices("ACME", 4));
  check("the first market has its drawing again", (await k.state()).chart.drawings.length === 1);
});
await open({ widget: "price", data: prices("ACME", 2), state: kept, mode: "light", width: 900, height: 520 }, async (k) => {
  const text = await k.frame.locator("body").innerText();
  check("a dashboard opened again shows the saved indicator", /RSI/.test(text));
  await k.desk("data", prices("ACME", 3));
  const again = (await k.state()).chart;
  check("and the saved chart type and drawing", again.type === "area" && again.drawings.length === 1, again);
  await k.desk("preset", { v: 1, symbol: "ACME", chart: { v: 1, type: "bars", indicators: [], drawings: [] } });
  await k.rest(2200);
  await k.desk("data", prices("ACME", 4));
  const preset = (await k.state()).chart;
  check("a preset is put on the chart", preset.type === "bars" && preset.drawings.length === 0 && preset.indicators.length === 0, preset);
});
});

section("The example backend", async () => {
  const port = 7899;
  const backend = spawn(process.execPath, [join(root, "example-backend/backend.mjs")], { env: { ...process.env, PORT: port }, stdio: ["ignore", "pipe", "inherit"] });
  try {
    await new Promise((ready) => backend.stdout.once("data", ready));
    const get = async (path) => (await fetch(`http://127.0.0.1:${port}${path}`)).json();
    const widgets = await get("/widgets.json");
    const rules = contract.WidgetBaseContract.extend(contract.PLUGIN_TYPE_RULES.properties);
    for (const [id, given] of Object.entries(widgets)) {
      const { type, ...rest } = given; // they add the type for each plugin
      const read = rules.safeParse(rest);
      check(`${given.name}: FINOS Workspace's rules for widgets.json take it`, read.success && contract.VIZ_TYPE_PATTERN.test(type), read.error?.message);
      const { widget } = { "exchanges-price": { widget: "price" }, "exchanges-surface": { widget: "surface" } }[given.type];
      const query = new URLSearchParams([...(given.params ?? []).map((p) => [p.paramName, String(p.value)]), ["theme", "dark"]]);
      const data = await get(`${given.endpoint}?${query}`);
      await open({ widget, data }, async (k) => check(`${id}: drawn from what the backend sends`, (await k.sentence()) === "" && (await k.remark()) === "" && (await k.frame.locator("body").innerText()).includes(data.name), await k.sentence()));
    }
  } finally {
    backend.kill();
  }
});

section("Price chart: prices that move", async () => {
await open({ widget: "price", data: minutes(NOW), width: 900, height: 520 }, async (k) => {
  await wheel(k, 300, 250, 8);
  const { chart } = await k.state();
  await k.button("Indicators").click();
  await k.rest();
  const open_ = () => k.frame.locator("input[type=search]:visible, input[type=text]:visible").count();
  const before = await open_();
  for (let i = 1; i <= 30; i++) await k.desk("data", minutes(NOW + i * 5000));
  await k.rest();
  check("30 answers, one after another, leave an open menu open", before === 1 && (await open_()) === 1, before);
  await k.page.keyboard.press("Escape");
  const later = await k.state();
  check("and the view where it was", Boolean(chart.span) && JSON.stringify(later.chart.span) === JSON.stringify(chart.span), [chart.span, later.chart.span]);
  const rows = (await k.desk("exports"))[1].text.split("\r\n");
  check("the new minutes are there, and the last price is the newest", rows.length === minutes(NOW + 150000).bars.length + 1 && Number(rows.at(-1).split(",")[4]) === minutes(NOW + 150000).bars.at(-1).close, rows.at(-1));
});
});

section("Price chart: what the host refuses", async () => {
await open({ widget: "price", data: prices(), shared: true }, async (k) => {
  await k.button("Type").click();
  await k.frame.locator("button:visible", { hasText: /^Area/ }).first().click();
  await k.page.keyboard.press("Escape");
  await k.rest(1300);
  const log = await k.log();
  check("a shared dashboard refuses the write", log.refused >= 1 && !log.writes.length, log);
  await k.button("Type").click();
  await k.rest();
  const area = await k.frame.locator("button:visible", { hasText: /^Area/ }).first().evaluate((e) => e.getAttribute("aria-checked") ?? e.getAttribute("aria-pressed") ?? e.className);
  check("and the reader's choice stays on the chart", /true|on|sel/.test(area), area);
});
await open({ widget: "price", data: prices(), without: ["core:state:write", "core:download:save", "core:ui:open-link", "core:export:provide"] }, async (k) => {
  await k.frame.locator('a[href="https://exchanges.com/"]:visible').click();
  await k.rest();
  check("without the permission for links, the address is said", /https:\/\/exchanges\.com\//.test(await k.remark()), await k.remark());
  await wheel(k, 300, 200, 2);
  await k.page.keyboard.press("Control+k");
  await k.page.keyboard.type("Save picture");
  await k.rest();
  await k.page.keyboard.press("Enter");
  await k.rest(1300);
  check("without the one for files, that is said", /does not let the chart save files/.test(await k.remark()), await k.remark());
  const log = await k.log();
  check("and nothing was asked of the host", !log.links.length && !log.files.length && !log.writes.length && !log.refused, log);
});
});

section("Price chart: answers of every kind", async () => {
await open({ widget: "price", data: null }, async (k) => {
  check("before the first answer: waiting", /Waiting/.test(await k.sentence()));
  const cases = [
    ["an empty list", [], /returned no prices/], ["no bars", { name: "x", bars: [] }, /returned no prices/], ["empty columns", { t: [], c: [] }, /returned no prices/],
    ["a text", "hello", /did not return prices/], ["a number", 5, /did not return prices/], ["true", true, /did not return prices/], ["an error", { detail: "no such market" }, /did not return prices/],
    ["rows of something else", [{ a: 1 }, { b: 2 }], /did not return prices/], ["bars that are a text", { bars: "x" }, /did not return prices/], ["a list of null", [null, null], /did not return prices/], ["columns that are no lists", { t: 5, c: 6 }, /did not return prices/],
  ];
  for (const [name, data, sentence] of cases) {
    await k.desk("data", data);
    await k.rest(60);
    check(name, sentence.test(await k.sentence()), await k.sentence());
  }
  const good = [["plain rows", prices().bars], ["short names", prices().bars.map((b) => ({ t: b.time, o: b.open, h: b.high, l: b.low, c: b.close, v: b.volume }))], ["lists", prices().bars.map((b) => [Date.parse(b.time), b.open, b.high, b.low, b.close])], ["figures as text, the newest first", prices().bars.map((b) => ({ date: b.time, open: `${b.open}`, high: `${b.high}`, low: `${b.low}`, close: `${b.close}` })).reverse()], ["one bar alone", prices().bars.slice(0, 1)], ["minutes", minutes(NOW)]];
  for (const [name, data] of good) {
    await k.desk("data", data);
    await k.rest(200);
    check(`${name}: drawn`, (await k.sentence()) === "" && (await k.frame.locator(CANVAS).first().isVisible()), await k.sentence());
  }
  await k.desk("data", { name: '<img src=x onerror="document.title=1"><b>Bold</b>', source: { text: "<i>x</i>", href: "javascript:alert(1)" }, bars: [...prices().bars, { time: "2026-02-30", close: 5 }, null] });
  await k.rest();
  const raw = await k.frame.evaluate(() => ({ made: document.querySelectorAll(".xc img, .xc b, .xc i").length, text: document.body.innerText, bad: document.querySelectorAll('a[href^="javascript"]').length }));
  check("a name with markup in it is shown as text", raw.made === 0 && raw.text.includes("<b>Bold</b>") && raw.bad === 0, raw);
  check("rows that cannot be read are counted for the reader", /2 rows could not be read/.test(await k.remark()), await k.remark());
});
});

section("Price chart: sizes", async () => {
await open({ widget: "price", data: prices(), width: 0, height: 0 }, async (k) => {
  check("a card without a size yet draws nothing", (await k.frame.locator(CANVAS).count()) === 0);
  for (const [w, h] of [[300, 240], [420, 640], [1280, 420]]) {
    await k.desk("size", w, h);
    await k.rest(600);
    const box = await k.frame.evaluate(() => {
      const at = document.querySelector('a[href="https://exchanges.com/"]').getBoundingClientRect(), chart = document.querySelector(".xc-chart").getBoundingClientRect();
      return { wide: document.querySelector(".xc").scrollWidth - innerWidth, high: document.querySelector(".xc").scrollHeight - innerHeight, mark: at.width > 0 && at.right <= innerWidth && at.bottom <= innerHeight, chart: [chart.width, chart.height] };
    });
    check(`${w} by ${h}: nothing sticks out, and the mark is in sight`, box.wide <= 0 && box.high <= 0 && box.mark, box);
    await k.page.screenshot({ path: join(root, `frame/out/price-${w}.png`) }).catch(() => {});
  }
});
});

section("Removal", async () => {
for (const [widget, data] of [["price", prices()], ["surface", quotes(true)]])
  await open({ widget, data }, async (k) => {
    await k.page.mouse.move(300, 200);
    await wheel(k, 300, 200, 2);
    if (widget === "price") {
      await k.button("3D").click();
      await k.rest(500);
      check("the price chart turns to 3D", (await k.button("2D").count()) === 1);
    } else await k.button("Auto-rotate").click();
    await k.rest();
    await k.desk("dispose");
    await k.rest(500);
    const left = await k.frame.evaluate(() => ({ inside: document.querySelector("#root").childElementCount, held: [...held].filter(([, n]) => n > 0), asked: window.frames_asked }));
    // The shell itself listens for blocked requests, errors and rejections.
    const own = ["document securitypolicyviolation false", "window error false", "window unhandledrejection false"];
    const others = left.held.filter(([name, n]) => !(own.includes(name) && n === 1));
    check(`${widget}: the frame is empty, and nothing listens or observes`, left.inside === 0 && !others.length, others);
    await k.rest(500);
    check(`${widget}: nothing goes on drawing`, (await k.frame.evaluate(() => window.frames_asked)) === left.asked);
  });
});

for (const mode of ["dark", "light"]) {
  section(`3D surface, ${mode}`, async () => {
  await open({ widget: "surface", data: quotes(false), mode, width: 900, height: 520 }, async (k) => {
    const { frame, page } = k;
    check("it runs, with its name and the mark", /Implied volatility \(made up\)/.test(await frame.locator("body").innerText()) && (await frame.locator('a[href="https://exchanges.com/"]:visible').count()) === 1);
    check("no Share button", !shown(await controls(frame)).some((t) => /share/i.test(t)));
    await k.button("Save picture").click();
    await k.rest(600);
    const { files } = await k.log();
    check("Save picture hands the host a PNG", files.length === 1 && isPng(files[0].start), files);
    const { view } = await k.state();
    await page.mouse.move(450, 280);
    await page.mouse.down();
    await page.mouse.move(600, 250, { steps: 8 });
    await page.mouse.up();
    const turned = (await k.state()).view;
    check("a turned view is saved", !near(turned.yaw, view.yaw, 0.05), [view, turned]);
    await k.button("Bars").click();
    const bars = await k.state();
    check("and so is the choice of bars", bars.mode === "bars", bars);
    await k.desk("data", quotes(true));
    await k.desk("mode", mode === "dark" ? "light" : "dark");
    await k.rest();
    await page.mouse.move(450, 280);
    await wheel(k, 450, 280, 1);
    const after = await k.state();
    check("new quotes and a switch of the mode leave both", near(after.view.yaw, turned.yaw, 1e-6) && near(after.view.pitch, turned.pitch, 1e-6) && after.mode === "bars", [turned, after]);
    const out = await k.desk("exports");
    const rows = out[1].text.split("\r\n");
    check("the figures as CSV, with nothing where there is no quote", isPng(out[0].start) && rows.length === 8 && rows[0].startsWith("Expiry / Strike,") && /,,/.test(rows[1]), rows.slice(0, 2));
    await k.button("Data table").click();
    await k.rest();
    const table = await frame.locator("table").first().innerText();
    check("the data table has the expiries and the gaps", /7 days/.test(table) && /365 days/.test(table), table.slice(0, 200));
  });
  });
}

section("3D surface: answers of every kind", async () => {
await open({ widget: "surface", data: null }, async (k) => {
  check("before the first answer: waiting", /Waiting/.test(await k.sentence()));
  const wide = Array.from({ length: 201 }, (_, i) => ({ strike: i, days: 7, iv: 0.2 }));
  for (const [name, data, sentence] of [
    ["an empty list", [], /no figures/], ["no quotes", { quotes: [] }, /no figures/], ["an empty grid", { z: [] }, /no figures/], ["gaps alone", { z: [[null, null], [null, null]] }, /no figures/],
    ["a text", "hello", /did not return figures/], ["an error", { detail: "x" }, /did not return figures/], ["prices", prices().bars, /did not return figures/], ["a grid of texts", { z: ["a", "b"] }, /did not return figures/],
    ["names that do not match", { z: [[1, 2], [3, 4]], rows: ["a"], cols: ["b", "c"] }, /names do not match/], ["too many strikes", wide, /at most 200/],
  ]) {
    await k.desk("data", data);
    await k.rest(60);
    check(name, sentence.test(await k.sentence()), await k.sentence());
  }
  for (const [name, data] of [["a plain list of quotes", quotes(true).quotes], ["dates as expiries", [["2027-03-19", 90, 0.3], ["2027-01-15", 90, 0.4], ["2027-01-15", 100, 0.3], ["2027-03-19", 100, 0.2]].map(([expiry, strike, iv]) => ({ expiry, strike, iv }))], ["one expiry alone", quotes(false).quotes.filter((q) => q.days === 30)], ["one quote alone", [{ days: 7, strike: 100, iv: 0.2 }]], ["a grid", grid()], ["bare rows of figures", [[1, 2, 3], [2, null, 4]]]]) {
    await k.desk("data", data);
    await k.rest(200);
    check(`${name}: drawn`, (await k.sentence()) === "" && (await k.frame.locator(CANVAS).first().isVisible()), await k.sentence());
  }
  await k.desk("data", { name: "<b>x</b>", quotes: [{ expiry: "<img src=x>", strike: 90, iv: 0.3 }, { expiry: "<i>b</i>", strike: 100, iv: 0.2 }, { strike: "x" }] });
  await k.rest();
  await k.button("Data table").click();
  await k.rest();
  const raw = await k.frame.evaluate(() => ({ made: document.querySelectorAll(".xc img, .xc b, .xc i").length, text: document.body.innerText }));
  check("names with markup in them are shown as text", raw.made === 0 && raw.text.includes("<img src=x>"), raw);
  check("a quote that cannot be read is counted for the reader", /1 quote could not be read/.test(await k.remark()), await k.remark());
});
await open({ widget: "surface", data: quotes(true), width: 0, height: 0 }, async (k) => {
  for (const [w, h] of [[300, 260], [420, 640], [1280, 420]]) {
    await k.desk("size", w, h);
    await k.rest(600);
    const box = await k.frame.evaluate(() => {
      const at = document.querySelector('a[href="https://exchanges.com/"]').getBoundingClientRect();
      return { wide: document.querySelector(".xc").scrollWidth - innerWidth, high: document.querySelector(".xc").scrollHeight - innerHeight, mark: at.width > 0 && at.right <= innerWidth && at.bottom <= innerHeight };
    });
    check(`${w} by ${h}: nothing sticks out, and the mark is in sight`, box.wide <= 0 && box.high <= 0 && box.mark, box);
    await k.page.screenshot({ path: join(root, `frame/out/surface-${w}.png`) });
  }
});
});

if (process.env.PICTURES) section("Pictures", async () => {
  mkdirSync(join(root, "pictures"), { recursive: true });
  for (const mode of ["light", "dark"])
    for (const [widget, data] of [["price", { ...prices(), indicators: [{ type: "sma", n: 50 }, "rsi"] }], ["surface", quotes(true)]])
      await open({ widget, data, mode, width: 900, height: 520 }, async (k) => {
        if (widget === "price") await k.button("6M").click();
        await k.page.mouse.move(1200, 700);
        await k.rest(600);
        await k.page.locator("iframe").screenshot({ path: join(root, `pictures/${widget}-${mode}.png`) });
      });
});

// Four at a time.
const queue = process.env.PICTURES ? sections.filter(({ title }) => title === "Pictures") : sections.filter(({ title }) => title.toLowerCase().includes((process.argv[2] ?? "").toLowerCase()));
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let one; (one = queue.shift()); ) {
    const said = [];
    await lines.run(said, one.run);
    console.log([one.title, ...said].join("\n"));
  }
}));
await close();
console.log(failed ? `${failed} of ${tried} checks went wrong` : `all ${tried} checks passed`);
process.exit(failed ? 1 : 0);
