// A stand-in for the page of FINOS Workspace, for frame/run.mjs. What decides about a widget is FINOS Workspace's own code, taken from a copy of its
// repository when this is bundled: the shell and the document of the frame, its sandbox and its content policy, the form and the
// size of every message, the bindings, the limits of a write, the commands' permissions, and the checks of an export. Only
// what the page itself does with them is made up here: it keeps lists of what happened, where the real one shows windows.

import { checkStateWrite, commandPermission, exportFile, RateLimiter, readExportOptions, safeFilename, safeLink, traitBindings } from "workspace/plugins/authority";
import { compose } from "workspace/plugins/csp";
import { buildSrcdoc, FRAME_SANDBOX } from "workspace/plugins/frame";
import { EXPORT_TIMEOUTS_MS, GUEST_MESSAGE_RATE, LOAD_TIMEOUTS_MS } from "workspace/plugins/limits";
import { AFM_VERSION, approximateSize, CommandError, GuestMessageSchema, MAX_EXPORT_BYTES, MAX_GUEST_MESSAGE_BYTES, RUNTIME_VERSION, SHELL_PORT, SHELL_READY } from "workspace/plugins/protocol";

// The colours that their stylesheet has for each mode.
const DARK = { background: "#0b2432", foreground: "#e7f2f8", border: "#355867", "brand-main": "#0086bf" };
const LIGHT = { ...DARK, background: "#ffffff", foreground: "#1a3248", border: "#b7cdd8" };
const theme = (mode) => ({ mode, tokens: { ...(mode === "light" ? LIGHT : DARK), "font-family": "Inter, sans-serif" }, locale: "en-US", decimals: 2 });

window.mount = async ({ manifest, widget: id, data = null, mode = "dark", state = null, without = [], shared = false, width = 720, height = 440 }) => {
  const widget = manifest.contributes.widgets.find((w) => w.id === id);
  const permissions = new Set(["core:default", ...widget.permissions].filter((p) => !without.includes(p)));
  const bindings = traitBindings(widget, permissions);
  const traits = { data, definition: null, params: {}, config: {}, adminSettings: {}, state, theme: theme(mode), capabilities: [...permissions].sort(), meta: { pluginId: manifest.id, version: manifest.version, widgetId: id, instanceId: "one" } };
  const log = { status: "booting", problems: [], logs: [], blocked: [], writes: [], refused: 0, links: [], files: [] };
  const limiter = new RateLimiter(GUEST_MESSAGE_RATE.perSecond, GUEST_MESSAGE_RATE.burst);
  const waiting = new Map();
  let port = null, next = 1, loads = 0;

  const slot = document.createElement("div");
  slot.style.cssText = `width:${width}px;height:${height}px`;
  document.body.replaceChildren(slot);
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", FRAME_SANDBOX);
  frame.referrerPolicy = "no-referrer";
  frame.style.cssText = "display:block;width:100%;height:100%;border:0";
  frame.srcdoc = await buildSrcdoc(compose(manifest.csp ?? {}), mode);
  frame.onload = () => {
    if (++loads > 1) log.problems.push("the frame navigated away");
  };

  function command(name, message, buffers) {
    commandPermission(name, permissions);
    if (name === "core:ui:open-link") log.links.push(safeLink(message.url));
    else if (name === "core:download:save") log.files.push({ name: safeFilename(message.filename), mime: message.mime, start: [...new Uint8Array(buffers[0]).slice(0, 8)], bytes: buffers[0].byteLength });
    else throw new CommandError("unavailable", `${name} is not made up here`);
    return {};
  }

  async function hear(message) {
    switch (message.t) {
      case "hello": {
        for (const check of message.canary) if (!check.ok) log.problems.push(`the frame's own check failed: ${check.name}`);
        if (frame.contentDocument !== null) log.problems.push("the page can read the frame");
        if (message.runtime !== RUNTIME_VERSION || message.afm !== AFM_VERSION) log.problems.push("another runtime");
        log.canary = message.canary.map((check) => check.name);
        const entry = await (await fetch(`/package/${manifest.entry.module}`)).arrayBuffer();
        const styles = await Promise.all(manifest.entry.styles.map(async (path) => (await fetch(`/package/${path}`)).text()));
        const start = Object.fromEntries(bindings.map((b) => [b.trait, traits[b.trait]]));
        port.postMessage({ t: "load", entry, styles, state: start, writable: bindings.filter((b) => b.writable).map((b) => b.trait), permissions: [...permissions], timeouts: { ...LOAD_TIMEOUTS_MS } }, [entry]);
        return;
      }
      case "loaded":
        log.status = "running";
        log.exports = message.exports;
        return;
      case "error":
        log.status = "failed";
        log.problems.push(`${message.phase}: ${message.message}`);
        return;
      case "write": {
        const accepted = {};
        for (const [trait, value] of Object.entries(message.traits)) {
          accepted[trait] = traits[trait];
          if (!bindings.find((b) => b.trait === trait)?.writable) continue;
          try {
            if (trait !== "state") throw new CommandError("unavailable", "only state is made up here");
            checkStateWrite(value);
            if (shared) throw new CommandError("unavailable", "a shared dashboard is read-only");
            accepted[trait] = traits[trait] = value;
            log.writes.push(value);
          } catch (error) {
            if (!(error instanceof CommandError)) throw error;
            log.refused++;
          }
        }
        port.postMessage({ t: "echo", traits: accepted });
        return;
      }
      case "invoke":
        try {
          port.postMessage({ t: "result", id: message.id, ok: true, ...command(message.name, message.msg ?? {}, message.buffers ?? []) });
        } catch (error) {
          port.postMessage({ t: "result", id: message.id, ok: false, error: { name: error.code ?? "unavailable", message: error.message } });
        }
        return;
      case "export-result":
        waiting.get(message.id)?.(message);
        waiting.delete(message.id);
        return;
      case "csp":
        log.blocked.push(`${message.directive} ${message.origin}`);
        return;
      case "log":
        log.logs.push(`${message.level}: ${message.text}`);
        return;
      case "disposed":
        log.status = "disposed";
    }
  }

  window.addEventListener("message", (event) => {
    if (event.source !== frame.contentWindow || event.data?.type !== SHELL_READY || port) return;
    const channel = new MessageChannel();
    port = channel.port1;
    port.onmessage = ({ data: message }) => {
      if (!limiter.take()) log.problems.push("too many messages");
      const limit = message?.t === "export-result" ? MAX_EXPORT_BYTES : MAX_GUEST_MESSAGE_BYTES;
      if (approximateSize(message, limit) > limit) log.problems.push(`a message of ${message?.t} is too large`);
      const read = GuestMessageSchema.safeParse(message);
      if (!read.success) log.problems.push("a message was not understood");
      else hear(read.data).catch((error) => log.problems.push(String(error)));
    };
    frame.contentWindow.postMessage({ type: SHELL_PORT }, "*", [channel.port2]);
    port.postMessage({ t: "scheme", mode });
  });
  slot.append(frame);

  const push = (changed) => {
    Object.assign(traits, changed);
    port.postMessage({ t: "push", traits: changed });
  };
  const call = (member, args) =>
    new Promise((done, failed) => {
      const id = next++;
      waiting.set(id, (answer) => (answer.ok ? done(answer.value) : failed(new Error(answer.error.message))));
      port.postMessage({ t: "call-export", id, member, args, timeout: EXPORT_TIMEOUTS_MS[member] });
    });

  window.desk = {
    log,
    data: (value) => push({ data: value }),
    // As the page does it: the frame's own colour scheme, and the trait.
    mode(value) {
      port.postMessage({ t: "scheme", mode: value });
      push({ theme: theme(value) });
    },
    preset: (value) => push({ state: value }),
    event: (content) => port.postMessage({ t: "event", content: { kind: "workspace-event", ...content } }),
    size(w, h) {
      slot.style.width = `${w}px`;
      slot.style.height = `${h}px`;
    },
    async exports() {
      const files = [];
      for (const option of readExportOptions(await call("exportOptions", []))) {
        const file = exportFile(await call("exportData", [option.id, { title: "A title" }]), option);
        const bytes = new Uint8Array(await file.arrayBuffer());
        files.push({ id: option.id, bytes: bytes.length, start: [...bytes.slice(0, 8)], text: option.mime === "text/csv" ? await file.text() : "" });
      }
      return files;
    },
    dispose: () => port.postMessage({ t: "dispose" }),
  };
};
