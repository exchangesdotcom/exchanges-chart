import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { WIDGETS } from "../example-backend/backend.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(root, path));
const { version, dependencies } = JSON.parse(read("package.json"));
const make = () => execFileSync(process.execPath, [join(root, "build.mjs")], { encoding: "utf8" });
const first = make(), folder = `dist/exchanges-chart/${version}`;
const manifest = JSON.parse(read(`${folder}/plugin.json`));

test("the build gives the same bytes twice", () => {
  assert.match(first, /digest {4}sha256-[\w-]{43}/);
  assert.equal(make(), first);
});

test("the package holds these files and no others", () => {
  const files = readdirSync(join(root, folder), { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => f.name).sort();
  assert.deepEqual(files, ["LICENSE.txt", "NOTICE.txt", "entry.css", "entry.js", "icon.svg", "plugin.json"]);
});

test("entry.js begins with the library's released files, unchanged, and the licence and its notice are the library's own", () => {
  assert.match(dependencies["exchanges-chart"], /^\d+\.\d+\.\d+$/);
  const library = ["exchanges-chart.min.js", "exchanges-chart.3d.min.js"].map((name) => read(`node_modules/exchanges-chart/${name}`).toString()).join("\n");
  assert.ok(read(`${folder}/entry.js`).toString().startsWith(library));
  for (const name of ["LICENSE.txt", "NOTICE.txt"]) for (const place of [folder, "."]) assert.ok(read(`${place}/${name}`).equals(read(`node_modules/exchanges-chart/${name}`)), `${place}/${name}`);
});

test("the manifest asks for no source beyond the frame's own, no server, no secret", () => {
  for (const key of ["csp", "cspNotes", "server", "secrets", "adminSettings"]) assert.equal(key in manifest, false, key);
  assert.deepEqual(manifest.publisher, { name: "Exchanges.com", url: "https://chart.info" });
  for (const widget of manifest.contributes.widgets) assert.deepEqual(widget.permissions, ["core:data:read", "core:state:write", "core:export:provide", "core:download:save", "core:ui:open-link"]);
});

test("the example backend names only types that the package draws", () => {
  const types = manifest.contributes.widgets.flatMap((widget) => widget.handles.map((handle) => handle.type));
  assert.deepEqual([...new Set(Object.values(WIDGETS).map((widget) => widget.type))].sort(), types.sort());
  for (const widget of Object.values(WIDGETS)) assert.match(widget.name, /\(made up\)/);
});
