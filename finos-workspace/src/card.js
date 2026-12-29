// What both widgets share: the element, the sentence shown in place of a chart, the line for a short remark, the colours of
// the dashboard, and the three things that a sandboxed frame cannot do by itself: save a file, open a link, fill the screen.

const REMARK_MS = 8000;

const element = (name, className, parent) => {
  const made = document.createElement(name);
  made.className = className;
  parent.append(made);
  return made;
};

export function card({ model, el, signal, experimental, leaveOut }) {
  const root = element("div", "xc", el);
  const box = element("div", "xc-chart", root);
  const message = element("p", "xc-message", root);
  const remark = element("p", "xc-remark", root);
  message.setAttribute("role", "status");
  remark.setAttribute("role", "status");
  message.hidden = remark.hidden = true;

  const may = (permission) => (model.get("capabilities") ?? []).includes(permission);

  let timer = 0;
  function say(text) {
    remark.textContent = text;
    remark.hidden = !text;
    clearTimeout(timer);
    if (text) timer = setTimeout(() => say(""), REMARK_MS);
  }

  // In place of the chart, which stays as it is underneath: what the reader set up is there again with the next good answer.
  function instead(text) {
    message.textContent = text;
    message.hidden = !text;
    box.inert = Boolean(text);
    box.classList.toggle("xc-covered", Boolean(text));
  }

  // The library saves a picture by pressing a link with "download". The sandbox stops that, so the file goes to the host.
  async function save(link) {
    if (!may("core:download:save")) return say("This dashboard does not let the chart save files.");
    try {
      const [head, body] = link.href.split(",");
      const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
      const mime = /^data:([^;,]+)/.exec(head)?.[1] ?? "application/octet-stream";
      await experimental.invoke("core:download:save", { filename: link.download, mime }, { buffers: [bytes], signal });
    } catch {
      if (!signal.aborted) say("The file could not be saved.");
    }
  }

  // The frame may not open a page. The host can, after asking the reader.
  async function open(link) {
    if (!may("core:ui:open-link")) return say(`This dashboard does not let the chart open links. The address is ${link.href}`);
    try {
      await experimental.invoke("core:ui:open-link", { url: link.href }, { signal });
    } catch {
      if (!signal.aborted) say(`The link could not be opened. The address is ${link.href}`);
    }
  }

  function pressed(event) {
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!link || (event.type === "auxclick" && event.button !== 1)) return;
    if (link.hasAttribute("download")) {
      event.preventDefault();
      save(link);
    } else if (/^https?:/.test(link.protocol)) {
      event.preventDefault();
      open(link);
    }
  }
  root.addEventListener("click", pressed, true);
  root.addEventListener("auxclick", pressed, true);

  // Full screen: the frame may not have it, and the library then fills the frame, which the chart fills already. The library
  // has no option that leaves the button out, so it is found by its words and hidden, in the row, the menus and the palette.
  const unwanted = new Set(leaveOut);
  function hide(node) {
    if (!(node instanceof Element)) return;
    const controls = node.matches(CONTROLS) ? [node] : [];
    for (const control of [...controls, ...node.querySelectorAll(CONTROLS)]) {
      // A row of the palette holds its group and then its name.
      const names = [control.getAttribute("aria-label"), control.textContent, control.lastElementChild?.textContent];
      if (names.some((name) => unwanted.has(name?.trim()))) control.classList.add("xc-gone");
    }
  }
  const watcher = new MutationObserver((records) => {
    for (const record of records) for (const node of record.addedNodes) hide(node);
  });
  watcher.observe(box, { childList: true, subtree: true });

  signal.addEventListener("abort", () => {
    clearTimeout(timer);
    watcher.disconnect();
    root.removeEventListener("click", pressed, true);
    root.removeEventListener("auxclick", pressed, true);
    root.remove();
  });

  return { root, box, may, say, instead };
}

const CONTROLS = "button, [role=option], [role=menuitem]";

// The dashboard's own colours. Only plain hex colours are taken: anything else is left to the library's light or dark look.
export function themeOf(trait) {
  const mode = trait?.mode === "light" ? "light" : "dark";
  const tokens = trait?.tokens ?? {};
  const theme = { base: mode };
  for (const [ours, theirs] of [["background", "background"], ["text", "foreground"], ["grid", "border"], ["accent", "brand-main"]])
    if (/^#[0-9a-f]{6}$/i.test(tokens[theirs] ?? "")) theme[ours] = tokens[theirs];
  if (typeof tokens["font-family"] === "string" && tokens["font-family"]) theme.font = tokens["font-family"];
  return theme;
}

export function paint(root, theme) {
  root.dataset.mode = theme.base;
  for (const [name, value] of [["--xc-background", theme.background], ["--xc-text", theme.text], ["--xc-line", theme.grid], ["--xc-font", theme.font]])
    if (value) root.style.setProperty(name, value);
    else root.style.removeProperty(name);
}

export function bytesOf(dataAddress) {
  const at = dataAddress.indexOf(",");
  return at < 0 ? null : Uint8Array.from(atob(dataAddress.slice(at + 1)), (c) => c.charCodeAt(0));
}

export const remarkOnRows = (count, what) =>
  count === 1 ? `1 ${what} could not be read and is left out.` : `${count} ${what}s could not be read and are left out.`;
