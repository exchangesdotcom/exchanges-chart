// The free chart library's own build: every file of a release from the library's source, and nothing of the site. scripts/build.mjs
// (step 2b9; the comment there lists the files) calls makeLibrary() with the site's files, and build/build.mjs of the public
// repository (scripts/lib-standalone.mjs here) with the same source laid out by itself, so that anybody can make the released
// files again: docs/areas/charts/open-source.md. This file and scripts/lib-pack.mjs go out with every release, inside
// exchanges-chart.source.json: they are public, like every file of the library. Nothing here reads a file or the network:
// what it needs is handed in (io, at makeLibrary).
import { integrityJson, sri } from "./lib-pack.mjs";

// The engines' word lists carry a note for translators beside each English text ([key, "text", "note"], one to a line);
// the browser has no use for them, so the minified copies leave them out (ecLabels() there gives the texts alone).
// Only inside the lists named ..._WORDS: other tables of three texts are the scripts' own.
export const noNotes = (text) => text.replace(/^var \w+_WORDS = [\s\S]*?^(?:\];|\}\)\(\);)/gm, (list) => list.replace(/(\["\w+", "(?:[^"\\\n]|\\.)*"), "(?:[^"\\\n]|\\.)*"\]/g, "$1]"));

// What the full build has that the core build leaves out, each as an add-on file of the core. Three kinds:
//   plugin: a file that registers itself with the engine (ENGINE_PLUGINS above, or one that calls ecAddon). In the full
//           build it sits inside the engine's module; alone, as an add-on file, the engine's functions it imports are
//           taken from the core (ExchangesChart.hooks.mod, which this build fills in).
//   module: a module the library imports. The core gets `slot` in its place, a few lines that export the same names
//           and do nothing until the add-on file arrives; the add-on file holds the module itself and ends with
//           `join`, which hands its exports to the slot (SLOT is the slot's exports). `css`: its stylesheet in public/;
//           `part`: its rules in public/chart.css, between "lib-addon <part>:" and "lib-addon end", which the core leaves out.
//   extra:  a file that neither build holds, for either of them (the whole library fetches the 3D file itself: WHOLE below). `with`: other files it brings along that no build
//           holds, in the order they need one another. Its stylesheet goes in the page with it, and in exchanges-chart.css.
// A new engine plugin is listed here to keep the core small: { file, name, kind: "plugin" }.
export const LIB_ADDONS = [
  { file: "chart-drawings2.js", name: "drawings", kind: "plugin", part: "drawings" },
  { file: "chart-types.js", name: "types", kind: "plugin" },
  { file: "chart-studies.js", name: "studies", kind: "plugin" },
  { file: "chart-share.js", name: "share", kind: "plugin" },
  { file: "chart-formula.js", name: "formulas", kind: "module",
    // The formula functions the other files use, each passing to the real one once it is there. Without it a formula is
    // no indicator (ecFormulaSpec answers null) and the Indicators menu has no formula group (ecFormulaLimits().len is
    // 0). The door of the strategy test is no add-on until the join registers the real one.
    slot: "var ecFormulaImpl = null, ecFormulaLabDoor = {};\n" +
      "function ecFormulaSpec(s) { return ecFormulaImpl ? ecFormulaImpl.ecFormulaSpec(s) : null; }\n" +
      "function ecFormulaRun(a, b, c) { return ecFormulaImpl ? ecFormulaImpl.ecFormulaRun(a, b, c) : { ok: false, err: \"\" }; }\n" +
      "function ecFormulaKeep(s) { return ecFormulaImpl ? ecFormulaImpl.ecFormulaKeep(s) : s; }\n" +
      "function ecFormulaEditor(o) { return ecFormulaImpl ? ecFormulaImpl.ecFormulaEditor(o) : null; }\n" +
      "function ecFormulaLimits() { return ecFormulaImpl ? ecFormulaImpl.ecFormulaLimits() : { len: 0 }; }\n" +
      "function ecFormulaCompile(s) { return ecFormulaImpl ? ecFormulaImpl.ecFormulaCompile(s) : { ok: false, err: \"\" }; }\n" +
      "function ecFormulaMessage(a, b, c) { return ecFormulaImpl ? ecFormulaImpl.ecFormulaMessage(a, b, c) : \"\"; }\n" +
      "function ecFormulaNumbers(s) { return ecFormulaImpl ? ecFormulaImpl.ecFormulaNumbers(s) : []; }\n" +
      "function ecFormulaInputs(s) { return ecFormulaImpl ? ecFormulaImpl.ecFormulaInputs(s) : []; }\n" +
      "function ecFormulaSet(s, v) { return ecFormulaImpl ? ecFormulaImpl.ecFormulaSet(s, v) : s; }\n" +
      "function ecFormulaUse(x) { ecFormulaImpl = x; }\n" +
      "export { ecFormulaSpec, ecFormulaRun, ecFormulaKeep, ecFormulaEditor, ecFormulaLimits, ecFormulaCompile, ecFormulaMessage, ecFormulaNumbers, ecFormulaInputs, ecFormulaSet, ecFormulaLabDoor, ecFormulaUse };\n",
    join: "SLOT.ecFormulaUse({ ecFormulaSpec: ecFormulaSpec, ecFormulaRun: ecFormulaRun, ecFormulaKeep: ecFormulaKeep, ecFormulaEditor: ecFormulaEditor, ecFormulaLimits: ecFormulaLimits, ecFormulaCompile: ecFormulaCompile, ecFormulaMessage: ecFormulaMessage, ecFormulaNumbers: ecFormulaNumbers, ecFormulaInputs: ecFormulaInputs, ecFormulaSet: ecFormulaSet });\n" +
      "EC.hooks.mod[\"chart-engine.js\"].ecAddon(ecFormulaLabDoor);" },
  { file: "chart-trade.js", name: "trading", kind: "module",
    // chart.trading() and ExchangesChart.tradingSimulator() say which file is missing until it is there.
    slot: "var ecrAddon = {}, ecrImpl = null;\n" +
      "function ecrSimulator(o) { if (!ecrImpl) throw new Error(\"ExchangesChart: load exchanges-chart.trading for this\"); return ecrImpl(o); }\n" +
      "function ecrUse(addon, sim) { for (var k in addon) ecrAddon[k] = addon[k]; ecrImpl = sim; }\n" +
      "export { ecrAddon, ecrSimulator, ecrUse };\n",
    join: "SLOT.ecrUse(ecrAddon, ecrSimulator);", css: "charttrade.css" },
  { file: "chart-feeds.js", name: "feeds", kind: "module",
    slot: "var ecuFeeds = {};\nexport { ecuFeeds };\n",
    join: "for (var ecuKey in ecuFeeds) SLOT.ecuFeeds[ecuKey] = ecuFeeds[ecuKey];" },
  // The free strategy test: in no build, so that nobody pays for it who does not use it. Loaded after either build (the
  // core needs formulas first), it puts "Strategy test" on every chart made from then on. Its .mjs joins the full build.
  { file: "chart-lab.js", name: "strategy", kind: "extra", of: "exchanges-chart.mjs", join: "EC.hooks.mod[\"chart-engine.js\"].ecAddon(ecbAddon);" },
  // A chart in 3D: the button, the 3D view and the 3D chart it is drawn with (src/chart-lib-3d.js).
  { file: "chart-lib-3d.js", name: "3d", kind: "extra", of: "exchanges-chart.mjs", with: ["chart-3d.js", "chart-draw3d.js", "chart-ind3d.js", "chart-view3d.js", "chart-view3d-door.js", "chart-fits3d.js", "chart-open3d.js", "chart-lib-open3d.js"], css: "chart3d.css", part: "toggle" },
  // The window that makes videos of a chart, fetched by the whole library at the first press (src/chart-lib-video.js).
  { file: "chart-lib-video.js", name: "video", kind: "extra", of: "exchanges-chart.mjs", with: ["video-file.js", "chart-video.js", "chart-video-words.js", "chart-video-door.js", "chart-lib-video-door.js"], css: "chartvideo.css" },
  // R6-events: earnings, dividends and splits on the time axis, for a feed with getEvents() or the option events; in no build either.
  { file: "chart-events.js", name: "events", kind: "extra", of: "exchanges-chart.mjs", join: "EC.hooks.mod[\"chart-engine.js\"].ecAddon(evtAddon);" },
];

// Engine plugins of the whole library alone, beside those of LIB_ADDONS: its charts open in 3D and fetch the 3D file themselves, so it has the
// 3D / 2D button and the add-on that does that. The core has neither: there a page loads the 3D file, which brings both. The same for videos:
// the button "Save video" and what fetches the video file.
const WHOLE = ["chart-view3d-door.js", "chart-lib-open3d.js", "chart-video-door.js", "chart-lib-video-door.js"];

// The site's own imports that no other site has, and what stands in their place: its translation function gives the English back.
const STUBS = { "i18n-core.js": { _t: "function (s) { return String(s == null ? \"\" : s); }" } };
const modVar = (f) => "__" + f.replace(/\.js$/, "").replace(/[^A-Za-z0-9]/g, "_");
const IMPORT = /^import \{([^}]*)\} from "\.\/([\w.-]+\.js)";[ \t]*\r?\n/gm;
const list = (s) => s.split(",").map((n) => n.trim()).filter(Boolean).map((n) => { const p = n.split(/\s+as\s+/); return [p[0], p[1] || p[0]]; });
const strip = (text) => text.replace(/^import [^\n]*\n/gm, "").replace(/^export \{[^}]*\};?\s*$/gm, "");
const exportsOf = (text) => { const out = []; text.replace(/^export \{([^}]*)\};?\s*$/gm, (m, l) => { out.push(...list(l).map(([, b2]) => b2)); return ""; }); return out; };
const cssMin = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ").replace(/\s*([{};,])\s*/g, "$1").replace(/;}/g, "}").trim();
const NAMED = ["version", "create", "surface", "sync", "parseTime", "toColumns", "resolution", "words", "randomWalkFeed", "packState", "readState", "tradingSimulator", "feeds", "registerIndicator", "indicators"];
// The stylesheets: chart.css, the engine's; chart-lib.css, the library's own; charttrade.css, chart3d.css and chartvideo.css, of trading, of 3D and of videos.
const SHEETS = ["chart.css", "chart-lib.css", "charttrade.css", "chart3d.css", "chartvideo.css"];

// Every file of the library for one version string, name -> bytes. io:
//   version          the version the files name ("1.14.0", or "1.14.1-dev.3fa9c2d1" for a build that is no release)
//   read(f)          the text of the module src/<f> as the build takes it: its version set, and what the site alone uses left out
//   sheet(f)         the text of a stylesheet (SHEETS)
//   wrapper(w)       the text of src/chart-lib-<w>.mjs, for "react", "vue" and "element"
//   types, licence, notice, changelog   the bytes of the type file, LICENSE.txt, NOTICE.txt and CHANGELOG.md
//   translated(english)   a Promise of the word files of the other languages, name -> bytes, given the English ones as JSON
//   esbuild          the esbuild module, which makes the small files; esbuildVersion: the version to write down, when that is not its own
//   enginePlugins    the engine's plugins of the full build that are no add-on's, in order
//   leftOut          { file: [names of its functions that the build has emptied] }: a module that imports one stops the build
//   own              the build's own files for the source file, { "build/build.mjs": text, ... }
export async function makeLibrary(io) {
  const version = io.version, ENGINE_PLUGINS = io.enginePlugins, leftOut = io.leftOut || {}, ESBUILD = io.esbuildVersion || io.esbuild.version, seen = {};
  // Every module the build reads is remembered, for the source file.
  const read = (f) => (seen["src/" + f] = io.read(f));
  // The library's modules in one function body that returns ExchangesChart; plugins: the engine plugins put inside
  // the engine's module, after it, as they are in public/chart.js (they use its own names; their exports are not the
  // library's).
  const factoryOf = (plugins, css, slots) => {
    const order = [], wanted = {};
    const visit = (f, stack) => {
      if (order.some((o) => o.f === f)) return;
      if (stack.includes(f)) throw new Error("lib: circular import " + stack.concat(f).join(" > "));
      const text = slots[f] || read(f), imports = [];
      for (const m of text.matchAll(IMPORT)) imports.push([list(m[1]), m[2]]);
      if (/^import\b/m.test(text.replace(IMPORT, ""))) throw new Error("lib: src/" + f + " has an import the library's build cannot read");
      if (f === "chart-engine.js") for (const p of plugins) for (const m of read(p).matchAll(IMPORT)) if (m[2] !== f) imports.push([list(m[1]).filter(([, b2]) => !imports.some(([l]) => l.some(([, b3]) => b3 === b2))), m[2]]);
      for (const [ns, dep] of imports) { (wanted[dep] = wanted[dep] || []).push(...ns.map(([a]) => a)); if (!STUBS[dep]) visit(dep, stack.concat(f)); }
      for (const [ns, dep] of imports) for (const name of leftOut[dep] || []) if (ns.some(([a]) => a === name)) throw new Error("lib: src/" + f + " uses " + name + "(), which the library's build leaves out (LIB_LEAN in scripts/build.mjs)");
      order.push({ f, text, imports });
    };
    visit("chart-lib.js", []);
    // A slot must export every name the other modules take from the module it stands for.
    for (const f of Object.keys(slots)) {
      const has = [];
      slots[f].replace(/^export \{([^}]*)\};?\s*$/gm, (m, l) => { has.push(...list(l).map(([, b2]) => b2)); return ""; });
      for (const n of wanted[f] || []) if (!has.includes(n)) throw new Error("lib: the core build's stand-in for src/" + f + " lacks " + n + " (LIB_ADDONS in scripts/build.mjs)");
    }
    const mods = order.map(({ f, text, imports }) => {
      const names = [];
      const pre = imports.filter(([ns]) => ns.length).map(([ns, dep]) => "var " + ns.map(([a, b]) => {
        if (STUBS[dep] && !STUBS[dep][a]) throw new Error("lib: no stand-in for " + a + " of " + dep);
        return b + " = " + (STUBS[dep] ? STUBS[dep][a] : modVar(dep) + "." + a);
      }).join(", ") + ";\n").join("");
      const plug = f === "chart-engine.js" ? plugins.map((p) => "\n" + strip(read(p))).join("") : "";
      const body = text.replace(IMPORT, "").replace(/^export \{([^}]*)\};?\s*$/gm, (m, l) => { names.push(...list(l)); return ""; }) + plug;
      if (/^export\b/m.test(body)) throw new Error("lib: src/" + f + " has an export the library's build cannot read");
      return "// ---- src/" + f + " ----\nvar " + modVar(f) + " = (function () {\n" + pre + body + "\nreturn { " + names.map(([a, b]) => b + ": " + a).join(", ") + " };\n})();\n";
    }).join("");
    // For the add-on files: every module's exports, and which of the add-ons this build already holds.
    const inside = LIB_ADDONS.filter((a) => a.kind !== "extra" && (a.kind === "plugin" ? plugins.includes(a.file) : !slots[a.file])).map((a) => a.file);
    const hooks = "lib.ExchangesChart.hooks = { mod: { " + order.map((o) => JSON.stringify(o.f) + ": " + modVar(o.f)).join(", ") + " }, has: " + JSON.stringify(inside) + " };\n";
    return { text: "function () {\n" + mods + "var lib = " + modVar("chart-lib.js") + ";\nlib.eclUseCss(" + JSON.stringify(css) + ");\n" + hooks + "return lib.ExchangesChart;\n}", files: order.map((o) => o.f), exportsOf: (f) => exportsOf(slots[f] || read(f)) };
  };
  const cssOf = (f) => cssMin(io.sheet(f));
  const cssChart = io.sheet("chart.css"), PART = /\/\* lib-addon (\w+):[\s\S]*?\/\* lib-addon end \*\//g, cssParts = {};
  for (const m of cssChart.matchAll(PART)) cssParts[m[1]] = cssMin(m[0]);
  for (const a of LIB_ADDONS) if (a.part && !cssParts[a.part]) throw new Error("public/chart.css has no part \"lib-addon " + a.part + ":\"");
  const cssAddon = (a) => (a.part ? cssParts[a.part] : "") + (a.css ? cssOf(a.css) : "");
  const cssLib = cssMin(io.sheet("chart-lib.css")), cssCore = cssMin(cssChart.replace(PART, "")) + cssLib, css = cssOf("chart.css") + cssLib + LIB_ADDONS.map((a) => (a.css && a.kind !== "extra" ? cssOf(a.css) : "")).join("");
  // The stylesheet for pages that link it themselves has the extra files' rules too.
  const cssAll = css + LIB_ADDONS.map((a) => (a.css && a.kind === "extra" ? cssOf(a.css) : "")).join("");
  const minify = async (code) => (await io.esbuild.transform(noNotes(code), { minify: true, target: "es5", legalComments: "inline", charset: "utf8" })).code;
  // The words of the full build, from the build itself, and those of the extra files, from their lists.
  const wordsJson = (factory) => {
    const all = new Function("return (" + factory + ")()")().words();
    for (const [f, name, pre] of [["chart-lab.js", "ECB_WORDS", ""], ["chart-events.js", "EVT_WORDS", ""], ["chart-view3d-door.js", "EVD_WORDS", ""], ["chart-view3d.js", "EV_WORDS", ""], ["chart-3d.js", "E3_WORDS", "e3_"], ["chart-video-words.js", "EVW_WORDS", ""]])
      for (const [k, text, note] of new Function("return " + new RegExp("^var " + name + " = (\\[[\\s\\S]*?^\\]);", "m").exec(read(f))[1])()) all[pre + k] = { text, note };
    return JSON.stringify(all, null, 1) + "\n";
  };
  const out = new Map(), set = (name, text) => out.set(name, Buffer.from(text));
  // Open source since 1.13.0 (the owner's decision of 29 December 2026): the Apache License 2.0, with the mark as the notice of whose work it is.
  const notice = (what) => "/*! Exchanges.com free chart library " + version + what + ": your own prices on the Exchanges.com chart. Open source, " +
    "Apache License 2.0 (SPDX-License-Identifier: Apache-2.0): LICENSE.txt and NOTICE.txt beside this file. Copyright 2026 Exchanges.com. " +
    "The mark \"Charts by Exchanges.com\" on each chart, and its link, is the notice of whose work it is: please keep it. Docs: https://chart.info/docs */\n";
  const OPEN3D = "ExchangesChart.hooks.mod[\"chart-engine.js\"].ecAddon.of(\"in3d\")";
  const umdOf = (factory, head) => head + "(function (root, factory) {\n  if (typeof define === \"function\" && define.amd) define([], factory);\n" +
    "  else if (typeof module === \"object\" && module.exports) module.exports = factory();\n  else root.ExchangesChart = factory();\n" +
    "})(typeof self !== \"undefined\" ? self : this, " + factory + ");\n";
  const esmOf = (factory, head, more) => head + "var ExchangesChart = (" + factory + ")();\n" + (more || "") + "export default ExchangesChart;\n" + NAMED.map((n) => "export var " + n + " = ExchangesChart." + n + ";\n").join("");
  const pluginAddons = LIB_ADDONS.filter((a) => a.kind === "plugin").map((a) => a.file), corePlugins = ENGINE_PLUGINS.filter((p) => !pluginAddons.includes(p));
  const slots = Object.fromEntries(LIB_ADDONS.filter((a) => a.kind === "module").map((a) => [a.file, a.slot]));
  const allPlugins = ENGINE_PLUGINS.concat(pluginAddons.filter((p) => !ENGINE_PLUGINS.includes(p)), WHOLE), full = factoryOf(allPlugins, css, {}), core = factoryOf(corePlugins, cssCore, slots);
  const from = (fl, plugins) => "// Written by scripts/build.mjs from src/" + fl.files.concat(plugins).join(", src/") + ", and their stylesheets. Do not edit.\n";
  const headFull = notice("") + from(full, ENGINE_PLUGINS), headCore = notice(" (core)") + from(core, corePlugins);
  // The module says in so many words which files it fetches, for 3D and for videos, so that a bundler finds them.
  set("exchanges-chart.mjs", esmOf(full.text, headFull, OPEN3D + ".fetch = function (name) { return name === \"video\" ? import(\"./exchanges-chart.video.mjs\") : import(\"./exchanges-chart.3d.mjs\"); };\n"));
  set("exchanges-chart.core.js", umdOf(core.text, headCore));
  set("exchanges-chart.core.mjs", esmOf(core.text, headCore));
  set("exchanges-chart.core.min.js", await minify(umdOf(core.text, headCore)));
  // The add-ons of the core: each file alone, the names it imports taken from the core's modules. Loaded into a
  // build that already holds it (the full one), an add-on file does nothing.
  for (const A of LIB_ADDONS) {
    const text = read(A.file), brought = [];
    // The names a file of the add-on imports, from the core's modules or from a file the add-on brings along before it.
    const bindsOf = (f, t) => {
      const binds = [];
      for (const m of t.matchAll(IMPORT)) {
        const own = brought.includes(m[2]);
        if (!own && !core.files.includes(m[2])) throw new Error("lib: the add-on src/" + f + " imports from src/" + m[2] + ", which is not part of the core build");
        const has = own ? exportsOf(read(m[2])) : core.exportsOf(m[2]);
        for (const [a2, b2] of list(m[1])) { if (!has.includes(a2)) throw new Error("lib: the add-on src/" + f + " needs " + a2 + " of src/" + m[2] + ", which " + (own ? "it" : "the core build") + " does not have"); binds.push(b2 + " = " + (own ? modVar(m[2]) : "EC.hooks.mod[" + JSON.stringify(m[2]) + "]") + "." + a2); }
      }
      if (/^import\b/m.test(t.replace(IMPORT, ""))) throw new Error("lib: src/" + f + " has an import the library's build cannot read");
      return binds;
    };
    const along = (A.with || []).map((f) => {
      const t = read(f), b = bindsOf(f, t), names = [];
      t.replace(/^export \{([^}]*)\};?\s*$/gm, (m, l) => { names.push(...list(l)); return ""; });
      brought.push(f);
      return "var " + modVar(f) + " = (function () {\n" + (b.length ? "var " + b.join(", ") + ";\n" : "") + strip(t) + "\nreturn { " + names.map(([a2, b2]) => b2 + ": " + a2).join(", ") + " };\n})();\n";
    }).join("");
    const binds = bindsOf(A.file, text);
    const inner = "  if (!EC || !EC.hooks) throw new Error(\"exchanges-chart." + A.name + ": load exchanges-chart.core first\");\n" +
      "  if (EC.hooks.has.indexOf(" + JSON.stringify(A.file) + ") >= 0) return;\n  EC.hooks.has.push(" + JSON.stringify(A.file) + ");\n" +
      along + (binds.length ? "  var " + binds.join(", ") + ";\n" : "") + (A.kind === "module" ? "  var SLOT = EC.hooks.mod[" + JSON.stringify(A.file) + "];\n" : "") + strip(text) + (A.join ? "\n" + A.join + "\n" : "") + (A.css || A.part ? "\nEC.hooks.mod[\"chart-lib.js\"].eclAddCss(" + JSON.stringify(cssAddon(A)) + ");\n" : "");
    const headAdd = notice(" (" + A.name + (A.kind === "extra" ? ", an add-on)" : ", an add-on of the core build)")) + "// Written by scripts/build.mjs from src/" + (A.with || []).concat(A.file).join(", src/") + ". Do not edit.\n";
    set("exchanges-chart." + A.name + ".min.js", await minify(headAdd + "(function (EC) {\n" + inner + "\n})(typeof self !== \"undefined\" ? self.ExchangesChart : this.ExchangesChart);\n"));
    set("exchanges-chart." + A.name + ".mjs", headAdd + "import ExchangesChart from \"./" + (A.of || "exchanges-chart.core.mjs") + "\";\n(function (EC) {\n" + inner + "\n})(ExchangesChart);\nexport default ExchangesChart;\n");
  }
  // The scripts know the fingerprints of the files that they fetch, for pages that give the library's own (src/chart-lib-open3d.js).
  const whole = umdOf(full.text.replace(/return lib\.ExchangesChart;\n\}$/, () => "lib." + OPEN3D + ".sri = " + JSON.stringify({ "3d": sri(out.get("exchanges-chart.3d.min.js")), video: sri(out.get("exchanges-chart.video.min.js")) }) + ";\nreturn lib.ExchangesChart;\n}"), headFull);
  set("exchanges-chart.js", whole);
  set("exchanges-chart.min.js", await minify(whole));
  for (const w of ["react", "vue", "element"]) set("exchanges-chart-" + w + ".mjs", notice(" (" + w + ")") + io.wrapper(w));
  set("exchanges-chart.css", "/* Exchanges.com free chart library " + version + ". Apache License 2.0 (SPDX-License-Identifier: Apache-2.0), copyright 2026 Exchanges.com. Written by scripts/build.mjs from public/chart.css, src/chart-lib.css, public/charttrade.css, public/chart3d.css and public/chartvideo.css. */\n" + cssAll + "\n");
  out.set("exchanges-chart.d.ts", Buffer.from(io.types));
  set("exchanges-chart.words.json", wordsJson(full.text));
  for (const [name, buf] of await io.translated(out.get("exchanges-chart.words.json").toString("utf8"))) out.set(name, Buffer.from(buf));
  out.set("LICENSE.txt", Buffer.from(io.licence));
  out.set("NOTICE.txt", Buffer.from(io.notice));
  out.set("CHANGELOG.md", Buffer.from(io.changelog));
  // The source, for the public repository (chart.info's scripts/public.mjs lays these files out there by their names): the modules as
  // read() gave them to this very build, so that nothing is in it that the readable files beside it do not hold already, what the
  // build reads as it is, and the build itself (io.own, build/facts.json, package.json), so that node build/build.mjs makes every
  // file again from them, byte for byte. In the site's own repository the stylesheets but chart-lib.css stand in public/, the
  // types and the wrappers in src/, and the three scripts in scripts/ (build/build.mjs is scripts/lib-standalone.mjs there).
  const source = { ...seen }, facts = { esbuild: ESBUILD, enginePlugins: ENGINE_PLUGINS, leftOut };
  for (const w of ["react", "vue", "element"]) source["src/chart-lib-" + w + ".mjs"] = io.wrapper(w);
  for (const f of SHEETS) source["src/" + f] = io.sheet(f);
  source["src/chart-lib.d.ts"] = Buffer.from(io.types).toString("utf8");
  for (const f of Object.keys(io.own)) source[f] = io.own[f];
  source["build/facts.json"] = JSON.stringify(facts, null, 1) + "\n";
  source["package.json"] = JSON.stringify({
    name: "exchanges-chart-source", version, private: true, license: "Apache-2.0", type: "module",
    description: "The source of the Exchanges.com free chart library and the script that builds it. The package to install is exchanges-chart.",
    scripts: { build: "node build/build.mjs", check: "node build/build.mjs --check" },
    devDependencies: { esbuild: ESBUILD },
  }, null, 2) + "\n";
  set("exchanges-chart.source.json", JSON.stringify({
    note: "The source of the Exchanges.com free chart library " + version + ", under the Apache License 2.0 (LICENSE.txt and NOTICE.txt beside this file), with the script that builds it. " +
      "Written by the library's build: each file as the build read it. https://github.com/exchangesdotcom/exchanges-chart holds the same files, one by one, " +
      "and there `npm install` and `node build/build.mjs --check` make every released file again from them.",
    version, licence: "Apache-2.0",
    // How the files are joined. full and core: the modules in order, each in a function of its own, and the engine's plugins inside the engine's;
    // addons: a file each, loaded after the core; leftOut: functions of a shared file that the library does not use and the build empties;
    // standIns: imports that are the site's own, and what stands in their place.
    build: {
      full: { modules: full.files, plugins: allPlugins },
      core: { modules: core.files, plugins: corePlugins },
      addons: LIB_ADDONS.map((a) => ({ name: a.name, file: a.file, kind: a.kind, with: a.with || [], css: a.css || "", part: a.part || "", of: a.of || "exchanges-chart.core.mjs" })),
      leftOut,
      standIns: Object.fromEntries(Object.entries(STUBS).map(([f, o]) => [f, Object.keys(o)])),
      stylesheets: SHEETS.map((f) => "src/" + f),
      esbuild: ESBUILD,
    },
    files: Object.fromEntries(Object.keys(source).sort().map((f) => [f, source[f]])),
  }, null, 1) + "\n");
  set("integrity.json", integrityJson(version, out));
  return out;
}
