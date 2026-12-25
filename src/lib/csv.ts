// Turns rows into a CSV file that Excel opens correctly.

export type Cell = string | number | null;

/** Excel runs text that starts like a formula, so such text gets a ' in front and stays plain text. */
function cellText(cell: Cell): string {
  if (cell === null) return "";
  if (typeof cell === "number") return String(cell);
  const text = /^\s*[=+\-@]|^[\t\r\n]/.test(cell) ? `'${cell}` : cell;
  return /[",;\r\n\t]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** The mark at the start tells Excel that the file holds letters from every language. */
export function toCsv(rows: readonly (readonly Cell[])[]): string {
  return "\uFEFF" + rows.map((row) => row.map(cellText).join(",") + "\r\n").join("");
}
