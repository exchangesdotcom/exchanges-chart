// Keeps what the reader set up with the dashboard, through the host's trait "state". The host saves it, and gives it back
// when the dashboard opens.
//
// - It writes only after the reader did something, so a dashboard that merely shows new prices is never changed.
// - The host answers every write. A refused one (a shared dashboard, or more than the host takes) comes back as the value
//   from before, and that must not undo what the reader just did. A preset that the reader picks also arrives as a new
//   state, and that one is put on the chart. A refusal comes at once and carries the value the host had before.

export const MOST_BYTES = 60 * 1024; // the host takes 64 KiB
const WAIT_MS = 800;
const ANSWER_MS = 2000;

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export function keeper({ model, mayWrite, read, apply, tooLarge, now = Date.now }) {
  let known = model.get("state") ?? null; // what the host has, as far as is known here
  let before = known, wroteAt = -Infinity, timer = 0, moved = false, told = false;

  function write() {
    clearTimeout(timer);
    timer = 0;
    if (!moved || !mayWrite()) return;
    const state = read();
    if (!state || same(state, known)) return;
    moved = false;
    if (new TextEncoder().encode(JSON.stringify(state)).length > MOST_BYTES) {
      if (!told) tooLarge();
      told = true;
      return;
    }
    before = known;
    known = state;
    wroteAt = now();
    model.set("state", state);
    model.save_changes();
  }

  function changed() {
    const state = model.get("state") ?? null;
    if (same(state, known)) return;
    const refused = now() - wroteAt < ANSWER_MS && same(state, before);
    known = state;
    if (refused) return;
    clearTimeout(timer);
    timer = 0;
    moved = false;
    apply(state);
  }
  model.on("change:state", changed);

  return {
    first: known,
    // The reader touched the widget, and something that is kept may have changed.
    touched() {
      moved = true;
    },
    later() {
      if (!moved) return;
      clearTimeout(timer);
      timer = setTimeout(write, WAIT_MS);
    },
    now: write,
    stop() {
      clearTimeout(timer);
      model.off("change:state", changed);
    },
  };
}
