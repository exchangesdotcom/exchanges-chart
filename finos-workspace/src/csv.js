// Tables as CSV. A text from a backend that a spreadsheet would run as a formula gets an apostrophe before it.

function cell(value) {
  if (value === null || value === undefined) return "";
  let text = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text) && !Number.isFinite(Number(text))) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

const table = (rows) => rows.map((row) => row.map(cell).join(",")).join("\r\n");

// Bars as the library gives them back, times in Unix milliseconds.
export function pricesCsv(bars) {
  return table([
    ["time", "open", "high", "low", "close", "volume"],
    ...bars.map((bar) => [new Date(bar.time).toISOString(), bar.open, bar.high, bar.low, bar.close, bar.volume]),
  ]);
}

export function surfaceCsv({ z, rows, cols, rowName, colName }) {
  const corner = [rowName || "row", colName || "column"].join(" / ");
  return table([
    [corner, ...(cols ?? z[0].map((_, i) => i + 1))],
    ...z.map((row, i) => [rows ? rows[i] : i + 1, ...row]),
  ]);
}
