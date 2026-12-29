import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { keeper, MOST_BYTES } from "../src/keeper.js";

// The host's model as its shell has it: a copy goes in and out, and a value that is the same raises no event.
function desk(state = null) {
  const heard = new Set(), written = [];
  let mine = state;
  const model = {
    get: () => structuredClone(mine),
    set(_, value) {
      mine = structuredClone(value);
      for (const fn of heard) fn();
    },
    save_changes: () => written.push(mine),
    on: (_, fn) => heard.add(fn),
    off: (_, fn) => heard.delete(fn),
  };
  const host = (value) => {
    if (JSON.stringify(value) === JSON.stringify(mine)) return;
    mine = value;
    for (const fn of heard) fn();
  };
  return { model, written, host, heard };
}

function start(state) {
  const d = desk(state);
  const it = { ...d, shown: { v: 1, n: 0 }, applied: [], tooLarge: 0, may: true, clock: 0 };
  it.keep = keeper({ model: d.model, mayWrite: () => it.may, read: () => it.shown, apply: (s) => it.applied.push(s), tooLarge: () => it.tooLarge++, now: () => it.clock });
  it.pass = (ms) => {
    it.clock += ms;
    mock.timers.tick(ms);
  };
  it.act = (n) => {
    it.shown = { v: 1, n };
    it.keep.touched();
    it.keep.later();
  };
  return it;
}

test("it writes once after the reader stops, and never without the reader", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const it = start();
  it.shown = { v: 1, n: 5 };
  it.keep.later();
  it.pass(5000);
  assert.equal(it.written.length, 0);
  it.act(1);
  it.pass(500);
  it.act(2);
  it.pass(500);
  assert.equal(it.written.length, 0);
  it.pass(500);
  assert.deepEqual(it.written, [{ v: 1, n: 2 }]);
  it.shown = { v: 1, n: 3 }; // new prices moved something
  it.keep.later();
  it.pass(5000);
  assert.equal(it.written.length, 1);
  mock.timers.reset();
});

test("a refused write leaves the chart alone, and a preset goes on it, also one from before", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const old = { v: 1, n: 100 };
  const it = start(old);
  it.act(1);
  it.pass(1000);
  it.host(old); // refused: the value from before
  assert.equal(it.applied.length, 0);
  it.act(2);
  it.pass(1000); // taken: no event
  it.pass(3000);
  it.host(old); // the reader picks a preset that is what was there before
  assert.deepEqual(it.applied, [old]);
  mock.timers.reset();
});

test("a state larger than the host takes is not sent, and the reader hears it once", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const it = start();
  for (const n of [1, 2]) {
    it.act("é".repeat(MOST_BYTES / 2) + n);
    it.pass(1000);
  }
  assert.deepEqual([it.written.length, it.tooLarge], [0, 1]);
  mock.timers.reset();
});

test("without the permission nothing is written, and after the end nothing is heard", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const it = start();
  it.may = false;
  it.act(1);
  it.pass(1000);
  assert.equal(it.written.length, 0);
  it.may = true;
  it.act(2);
  it.keep.stop();
  it.pass(1000);
  assert.deepEqual([it.written.length, it.heard.size], [0, 0]);
  mock.timers.reset();
});
