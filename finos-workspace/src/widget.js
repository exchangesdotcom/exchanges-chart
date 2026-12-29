// The life of a widget, the same for both: draw once the card has a size, follow the data, the theme and the saved state, and
// leave nothing behind. A "drawer" is what differs (price.js, surface.js):
//
//   read(answer)            { ok, ... } or { ok: false, text }
//   make(box, answer, theme, saved, changed)   makes the chart and returns
//     { update(answer), theme(theme), state(), restore(saved), exports(), export(id), destroy() }

import { card, paint, remarkOnRows, themeOf } from "./card.js";
import { keeper } from "./keeper.js";

export function widget({ library, model, el, signal, experimental, drawer }) {
  const words = library.words();
  const ui = card({ model, el, signal, experimental, leaveOut: [words.full.text, words.fullExit.text] });
  let chart = null, answer = null, theme = themeOf(model.get("theme"));
  paint(ui.root, theme);

  const keep = keeper({
    model,
    mayWrite: () => ui.may("core:state:write"),
    read: () => chart?.state() ?? null,
    apply: (saved) => chart?.restore(saved),
    tooLarge: () => ui.say("There are too many drawings to keep. The chart stays as it was last saved."),
  });
  let saved = keep.first;

  function draw() {
    if (!el.clientWidth || !el.clientHeight) return; // a card may get its size after its frame has started
    answer = drawer.read(model.get("data"));
    if (!answer.ok) return ui.instead(answer.text);
    try {
      if (chart) chart.update(answer);
      else chart = drawer.make(ui.box, answer, theme, saved, keep.later);
      saved = null;
      ui.instead("");
      ui.say(answer.leftOut ? remarkOnRows(answer.leftOut, drawer.row) : "");
    } catch (error) {
      answer = null;
      ui.instead("The chart could not be drawn.");
      console.error(error);
    }
  }

  function follow() {
    theme = themeOf(model.get("theme"));
    paint(ui.root, theme);
    chart?.theme(theme);
  }

  function told(content) {
    if (content?.kind === "workspace-event" && content.name === "visibility" && !content.visible) keep.now();
  }

  // Only these say that a person did something. New prices never do.
  const signs = ["pointerdown", "pointerup", "keydown", "wheel", "input", "change"];
  const touched = () => {
    keep.touched();
    keep.later();
  };
  for (const sign of signs) ui.box.addEventListener(sign, touched, { capture: true, passive: true });
  model.on("change:data", draw);
  model.on("change:theme", follow);
  model.on("msg:custom", told);
  const size = new ResizeObserver(() => {
    if (!answer) draw();
  });
  size.observe(el);
  draw();

  signal.addEventListener("abort", () => {
    size.disconnect();
    for (const sign of signs) ui.box.removeEventListener(sign, touched, { capture: true });
    model.off("change:data", draw);
    model.off("change:theme", follow);
    model.off("msg:custom", told);
    keep.stop();
    chart?.destroy();
    chart = null;
  });

  // For the host's Export entry: what is on the card now, and nothing while a sentence stands in its place.
  return { shown: () => (answer?.ok ? chart : null) };
}
