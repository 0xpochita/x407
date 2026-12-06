/** HBAR amounts for display. Two decimals at most, no trailing zeros; a negative amount gets a real minus sign (U+2212) and never a "+". */
export function formatHbar(n: number, sign = ""): string {
  const v = +n.toFixed(2);
  if (v < 0) return `−${Math.abs(v)} HBAR`;
  return `${v === 0 ? "" : sign}${v} HBAR`;
}
