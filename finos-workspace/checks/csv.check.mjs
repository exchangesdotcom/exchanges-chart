import assert from "node:assert/strict";
import { test } from "node:test";
import { pricesCsv, surfaceCsv } from "../src/csv.js";

test("prices: times as ISO texts, and nothing where a bar has no figure", () => {
  assert.equal(pricesCsv([{ time: 0, open: 1, high: 2, low: 0.5, close: -1.5, volume: null }]), "time,open,high,low,close,volume\r\n1970-01-01T00:00:00.000Z,1,2,0.5,-1.5,");
});

test("a grid: names round it, gaps empty", () => {
  assert.equal(surfaceCsv({ z: [[1, null], [3, 4]], rows: ["7 days", "30 days"], cols: [90, 100], rowName: "Expiry", colName: "Strike" }), "Expiry / Strike,90,100\r\n7 days,1,\r\n30 days,3,4");
  assert.equal(surfaceCsv({ z: [[1, 2]] }), "row / column,1,2\r\n1,1,2");
});

test("a name that a spreadsheet would run is made a plain text, and quotes and commas are kept", () => {
  assert.equal(surfaceCsv({ z: [[1], [2], [3]], rows: ["=1+1", '@a,"b"', "-5"], cols: ["+x"], rowName: "r", colName: "c" }), "r / c,'+x\r\n'=1+1,1\r\n\"'@a,\"\"b\"\"\",2\r\n-5,3");
});
