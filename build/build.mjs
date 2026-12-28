// Builds the Exchanges.com free chart library from its source, by itself. In the public repository,
// https://github.com/exchangesdotcom/exchanges-chart, this file is build/build.mjs:
//
//   npm install                     installs esbuild, the one tool the build needs, in the version the released files were made with
//   node build/build.mjs            makes every file of the library in dist/
//   node build/build.mjs --check    makes them, and compares each with the released file's fingerprint in integrity.json
//   node build/build.mjs --out <folder>   another folder than dist/
//
// It reads src/ (the modules, the stylesheets, the types and the wrappers), words/ (the chart's words in the other languages, which
// come from the translations of exchanges.com and are no source of this repository's: they are passed on as they are), LICENSE.txt,
// NOTICE.txt and CHANGELOG.md, and build/facts.json (the engine's plugins, what the build has emptied, and the version of esbuild).
// lib-build.mjs beside it does the work, and is the very file that the site of exchanges.com builds the library with.
//
// In the repository of exchanges.com this file is scripts/lib-standalone.mjs and cannot run where it stands: the files are laid out
// otherwise there. test/chart-lib.mjs lays the source out as the public repository has it and runs it there, at every test, so
// what it makes is the released files byte for byte, or the test fails.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { makeLibrary } from "./lib-build.mjs";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, ".."), at = (...p) => path.join(root, ...p);
const bytes = (...p) => fs.readFileSync(at(...p)), text = (...p) => bytes(...p).toString("utf8");
const args = process.argv.slice(2), check = args.includes("--check"), o = args.indexOf("--out"), dist = o >= 0 && args[o + 1] ? path.resolve(args[o + 1]) : at("dist");

let esbuild;
try { esbuild = await import("esbuild"); } catch (e) { console.error("esbuild is not installed here. Run `npm install` first: it is the one tool this build needs."); process.exit(1); }
const facts = JSON.parse(text("build", "facts.json"));
const version = (/var ECL_VERSION = "([^"]+)";/.exec(text("src", "chart-lib.js")) || [])[1];
if (!version) { console.error("src/chart-lib.js names no version (var ECL_VERSION)."); process.exit(1); }
if (esbuild.version !== facts.esbuild) console.warn("This is esbuild " + esbuild.version + ". The released files were made with " + facts.esbuild + ", so the small files (.min.js) may differ from them: `npm install` installs that one.");

const files = await makeLibrary({
  version, esbuild, esbuildVersion: facts.esbuild, enginePlugins: facts.enginePlugins, leftOut: facts.leftOut,
  read: (f) => text("src", f), sheet: (f) => text("src", f), wrapper: (w) => text("src", "chart-lib-" + w + ".mjs"),
  types: bytes("src", "chart-lib.d.ts"), licence: bytes("LICENSE.txt"), notice: bytes("NOTICE.txt"), changelog: bytes("CHANGELOG.md"),
  // The words in the other languages are no work of this build's: the files of words/ as they are.
  translated: async () => new Map((fs.existsSync(at("words")) ? fs.readdirSync(at("words")) : []).filter((f) => /^exchanges-chart\.words\.[\w-]+\.json$/.test(f)).sort().map((f) => [f, bytes("words", f)])),
  own: { "build/build.mjs": fs.readFileSync(fileURLToPath(import.meta.url), "utf8"), "build/lib-build.mjs": fs.readFileSync(path.join(here, "lib-build.mjs"), "utf8"), "build/lib-pack.mjs": fs.readFileSync(path.join(here, "lib-pack.mjs"), "utf8") },
});

fs.mkdirSync(dist, { recursive: true });
for (const f of fs.readdirSync(dist)) if (!files.has(f)) fs.rmSync(path.join(dist, f), { recursive: true });
let sum = 0;
for (const [name, buf] of files) { fs.writeFileSync(path.join(dist, name), buf); sum += buf.length; }
console.log("ExchangesChart " + version + ": " + files.size + " files, " + (sum / 1e6).toFixed(1) + " MB, in " + path.relative(process.cwd(), dist));

if (check) {
  // integrity.json of the repository is the released one: the sha384 of every file as chart.info and npm serve it.
  const sri = (buf) => "sha384-" + crypto.createHash("sha384").update(buf).digest("base64");
  const released = JSON.parse(text("integrity.json")), want = released.files, differ = [], missing = [], extra = [];
  for (const [name, buf] of files) {
    if (name === "integrity.json") { if (!buf.equals(bytes("integrity.json"))) differ.push(name); }
    else if (!want[name]) extra.push(name);
    else if (sri(buf) !== want[name].integrity) differ.push(name);
  }
  for (const name of Object.keys(want)) if (!files.has(name)) missing.push(name);
  if (released.version !== version) console.log("integrity.json is of version " + released.version + ", the source of " + version + ".");
  if (differ.length || missing.length || extra.length || released.version !== version) {
    if (differ.length) console.log("Not the released bytes: " + differ.join(", "));
    if (missing.length) console.log("Released, and not made here: " + missing.join(", "));
    if (extra.length) console.log("Made here, and not released: " + extra.join(", "));
    process.exit(1);
  }
  console.log("Every one of the " + Object.keys(want).length + " released files of " + version + " was made again from this source, byte for byte.");
}
