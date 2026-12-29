// Serves the stand-in page and the built package, and opens a browser. FINOS Workspace's own files come from a copy of its repository.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright-core";

export const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export async function stage() {
  const theirs = process.env.FINOS_WORKSPACE && resolve(process.env.FINOS_WORKSPACE, "frontend");
  if (!theirs || !existsSync(join(theirs, "src/plugins/shell/shell.js")))
    throw new Error("Say where a copy of https://github.com/finos-labs/finos-workspace is: FINOS_WORKSPACE=<folder> npm run frame");
  const dist = join(root, "dist/exchanges-chart");
  if (!existsSync(dist)) throw new Error("Build the package first: npm run build");
  const folder = join(dist, readdirSync(dist)[0]);

  const page = await build({
    entryPoints: [join(root, "frame/host.js")],
    bundle: true,
    write: false,
    format: "iife",
    nodePaths: [join(root, "node_modules")], // their files find zod here
    alias: { workspace: join(theirs, "src"), "~": join(theirs, "src") },
    plugins: [{
      name: "raw",
      setup(b) {
        b.onResolve({ filter: /\?raw$/ }, (a) => ({ path: join(a.resolveDir, a.path.slice(0, -4)), namespace: "raw" }));
        b.onLoad({ filter: /.*/, namespace: "raw" }, (a) => ({ contents: readFileSync(a.path, "utf8"), loader: "text" }));
      },
    }],
  });

  // Their rules for widgets.json, for the example backend.
  const rules = await build({ entryPoints: [join(theirs, "src/lib/types/widgetsContract.ts")], bundle: true, write: false, format: "esm", nodePaths: [join(root, "node_modules")] });
  const contract = await import(`data:text/javascript;base64,${Buffer.from(rules.outputFiles[0].contents).toString("base64")}`);

  // The page's own policy, which the frame inherits, as their web server sends it.
  const { default: app } = await import(pathToFileURL(join(theirs, "app-config.js")).href);
  const policy = app.policy({ BACKEND_URL: "http://localhost:8000", AI_API_URL: "http://localhost:7777/v1" });
  const server = createServer((request, response) => {
    const path = request.url.split("?")[0];
    const send = (type, body) => response.writeHead(200, { "content-type": type, "content-security-policy": policy }).end(body);
    if (path === "/") send("text/html", "<!doctype html><meta charset=utf-8><link rel=icon href=data:,><style>body{margin:0;background:#8a96a0}</style><script src=/host.js></script>");
    else if (path === "/host.js") send("text/javascript", page.outputFiles[0].text);
    else if (/^\/package\/[\w./-]+$/.test(path) && !path.includes("..")) send("application/octet-stream", readFileSync(join(folder, path.slice(9))));
    else response.writeHead(404).end();
  });
  await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
  const address = `http://127.0.0.1:${server.address().port}/`;
  // For pictures twice as sharp the frame stays in the page's process: in a process of its own, Chrome lays it out at half its size then.
  const args = process.env.PICTURES ? ["--disable-features=IsolateSandboxedIframes"] : [];
  const browser = await chromium.launch({ args, ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: "chrome" }) });
  return {
    address,
    browser,
    contract,
    manifest: JSON.parse(readFileSync(join(folder, "plugin.json"), "utf8")),
    async close() {
      await browser.close();
      server.close();
    },
  };
}
