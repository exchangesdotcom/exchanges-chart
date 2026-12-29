// Builds dist/<plugin id>/<version>/, the folder that goes into a deployment's plugins folder. The same source gives the same bytes.
//
// entry.js is two released files of the library, byte for byte as they are in the npm package, and after them this package's own code, not
// shortened, so that a reviewer can compare the first part and read the second.

import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = dirname(fileURLToPath(import.meta.url));
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const { version, dependencies } = json(join(root, "package.json"));
const manifest = json(join(root, "src/plugin.json"));

const library = dirname(createRequire(import.meta.url).resolve("exchanges-chart/package.json"));
const found = json(join(library, "package.json")).version;
if (found !== dependencies["exchanges-chart"])
  throw new Error(`exchanges-chart is ${found} and should be ${dependencies["exchanges-chart"]}: run npm ci`);

const own = await build({
  entryPoints: [join(root, "src/entry.js")],
  absWorkingDir: root,
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
  charset: "utf8",
});

const out = join(root, "dist", manifest.id, version);
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "assets"), { recursive: true });
const parts = ["exchanges-chart.min.js", "exchanges-chart.3d.min.js"].map((name) => readFileSync(join(library, name), "utf8"));
writeFileSync(join(out, "entry.js"), [...parts, own.outputFiles[0].text].join("\n"));
cpSync(join(root, "src/entry.css"), join(out, "entry.css"));
cpSync(join(root, "src/assets/icon.svg"), join(out, "assets/icon.svg"));
for (const name of ["LICENSE.txt", "NOTICE.txt"]) cpSync(join(root, name), join(out, name));

// The checksum as the host works it out: the hash of a listing with a line for each file, in the order of their names.
const hash = (bytes, form) => createHash("sha256").update(bytes).digest(form);
const names = () =>
  readdirSync(out, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(out.length + 1).replaceAll("\\", "/"))
    .sort();
const listing = () => `sha256-${hash(names().map((name) => `${name}\0${hash(readFileSync(join(out, name)), "hex")}\n`).join(""), "base64url")}`;

const checksum = listing();
writeFileSync(join(out, "plugin.json"), `${JSON.stringify({ ...manifest, version, checksum }, null, 2)}\n`);
console.log(`built     dist/${manifest.id}/${version}`);
console.log(`checksum  ${checksum}`);
console.log(`digest    ${listing()}`);
