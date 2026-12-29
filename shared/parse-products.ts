/**
 * Splits typed or pasted text into product names, one per line. A null character or half an emoji, which
 * the database cannot store, is cleaned here so one bad line does not block a whole paste.
 */
export function parseProducts(text: string): string[] {
  return text
    .replaceAll("\0", "")
    .toWellFormed()
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");
}
