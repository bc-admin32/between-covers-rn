// For card previews: a post's text without its bold markers. Other asterisks
// ("5 * 3", "*sigh*") are left as typed.
export function withoutBold(text: string): string {
  return text.replace(/\*{2,}/g, '');
}
