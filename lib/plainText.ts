// For card previews: a post's text without its bold markers. Other asterisks
// ("5 * 3", "*sigh*") are left as typed.
// The same text in pieces, for places that show the bold.
export function boldParts(text: string): { text: string; bold: boolean }[] {
  return text
    .split(/\*\*(\S(?:[\s\S]*?\S)?)\*\*/)
    .map((part, i) => ({ text: withoutBold(part), bold: i % 2 === 1 }))
    .filter((part) => part.text !== '');
}

export function withoutBold(text: string): string {
  return text.replace(/\*{2,}/g, '');
}
