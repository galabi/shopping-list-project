/** Splits typed or pasted text into product names, one per line. */
export function parseProducts(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");
}
