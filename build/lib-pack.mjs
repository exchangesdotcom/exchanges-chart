// Released versions of the free chart library (README "The free chart library for developers", "Releases"): the
// helpers scripts/build.mjs and scripts/lib-release.mjs share, and test/chart-lib.mjs tests. Nothing here writes
// outside the folder it is given.
//
// A release is a folder lib-releases/<version>/ holding the library's files exactly as they were built that day, and a
// line in lib-releases/releases.json with the sha384 of each. The site serves the folder as /lib/<version>/, to be
// kept by browsers for a year ("immutable"), and pages pin it with an integrity attribute, so its bytes may never
// change: the build copies them from the folder (it does not build them again from today's source), checks every file
// against releases.json first, and stops when one differs, is missing or was added.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";

const VERSION = /^\d+\.\d+\.\d+$/;
// The integrity value of a file, as a page writes it in <script integrity="...">.
export const sri = (buf) => "sha384-" + crypto.createHash("sha384").update(buf).digest("base64");
export const gzipSize = (buf) => zlib.gzipSync(buf, { level: 9 }).length;

// lib-releases/releases.json as { version: { date, files: { name: "sha384-..." } } }; none when the file is not there.
export function readReleases(dir) {
  const file = path.join(dir, "releases.json");
  if (!fs.existsSync(file)) return {};
  const all = JSON.parse(fs.readFileSync(file, "utf8")).releases || {};
  for (const v of Object.keys(all)) if (!VERSION.test(v)) throw new Error("lib: releases.json names a version that is not x.y.z: " + v);
  return all;
}
// The files of a released version, name -> bytes, each checked against releases.json. Throws when the folder and the
// record disagree in any way: that is a released version's bytes being changed.
export function verifyRelease(dir, version, releases) {
  const rec = (releases || readReleases(dir))[version];
  if (!rec) throw new Error("lib: " + version + " is not a released version");
  const folder = path.join(dir, version), out = new Map();
  if (!fs.existsSync(folder)) throw new Error("lib: the folder of the released version " + version + " is missing (" + folder + ")");
  const there = fs.readdirSync(folder).sort(), want = Object.keys(rec.files).sort();
  for (const f of there) if (!want.includes(f)) throw new Error("lib: " + version + "/" + f + " is not part of the release: a released version may not gain a file");
  for (const f of want) {
    if (!there.includes(f)) throw new Error("lib: " + version + "/" + f + " is missing: a released version may not lose a file");
    const buf = fs.readFileSync(path.join(folder, f));
    if (sri(buf) !== rec.files[f]) throw new Error("lib: " + version + "/" + f + " is not the file that was released (its sha384 differs from releases.json): a released version's bytes may never change. Restore it from git, and release a new version instead");
    out.set(f, buf);
  }
  return out;
}
// Whether two sets of files (name -> bytes) are the same, byte for byte.
export function sameFiles(a, b) {
  if (a.size !== b.size) return false;
  for (const [name, buf] of a) if (!b.has(name) || !b.get(name).equals(buf)) return false;
  return true;
}
// Records a release: writes the files into <dir>/<version>/ and the version into releases.json. A version that is
// already released is refused, unless the files are the very same (then nothing is written).
export function writeRelease(dir, version, files, date) {
  if (!VERSION.test(version)) throw new Error("lib: a release's version is x.y.z, not " + version);
  const all = readReleases(dir);
  if (all[version]) {
    if (sameFiles(verifyRelease(dir, version, all), files)) return false;
    throw new Error("lib: " + version + " is released already and today's build differs from it. Raise ECL_VERSION in src/chart-lib.js, add the change to src/chart-lib-changelog.md and release that");
  }
  const folder = path.join(dir, version);
  if (fs.existsSync(folder) && fs.readdirSync(folder).length) throw new Error("lib: " + folder + " exists but releases.json does not list " + version);
  fs.mkdirSync(folder, { recursive: true });
  const rec = { date, files: {} };
  for (const name of [...files.keys()].sort()) { fs.writeFileSync(path.join(folder, name), files.get(name)); rec.files[name] = sri(files.get(name)); }
  all[version] = rec;
  const sorted = Object.fromEntries(Object.keys(all).sort((a, b) => cmp(a, b)).map((v) => [v, all[v]]));
  fs.writeFileSync(path.join(dir, "releases.json"), JSON.stringify({ note: "Written by scripts/lib-release.mjs. Each released version of the chart library and the sha384 of each of its files; scripts/build.mjs refuses to build when lib-releases/<version>/ differs.", releases: sorted }, null, 2) + "\n");
  return true;
}
// Versions in order.
export function cmp(a, b) { const x = a.split(".").map(Number), y = b.split(".").map(Number); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; }
// The version of a build that is newer than the release of the same number: the next fix's number, marked as not
// released, with the first letters of the build's own hash ("1.1.1-dev.3fa9c2d1").
export function devVersion(version, files) {
  const p = version.split(".").map(Number), h = crypto.createHash("sha256");
  for (const name of [...files.keys()].sort()) h.update(name).update(files.get(name));
  return p[0] + "." + p[1] + "." + (p[2] + 1) + "-dev." + h.digest("hex").slice(0, 8);
}
// integrity.json: each file's integrity value, size and size as a server sends it (gzip).
export function integrityJson(version, files) {
  const out = { version, files: {} };
  for (const name of [...files.keys()].sort()) out.files[name] = { integrity: sri(files.get(name)), bytes: files.get(name).length, gzip: gzipSize(files.get(name)) };
  return JSON.stringify(out, null, 2) + "\n";
}
