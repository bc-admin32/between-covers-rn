import { StyleSheet } from 'react-native';
import { useActiveCozyLayout } from './cozyLayout';

// The tile pages' look in PlayRoom months (Between the Sheets, Watch Me,
// Self Care, Beyond the Cover, Keep Me Guessing, Newbies): Pillow Talk's
// light-card colors on a linen page. Each page lays these over its own styles
// only when usePlayroom() is true, so Classic months look as before.
export const PR = {
  pageBg: '#F0EDE4',
  card: '#FBF8F2', // cards and notes on the linen page: warm white, not blue-white
  coverBg: '#E4DCCD', // empty covers and image placeholders
  heading: '#1A1A2E', // 14.6:1 on the page
  body: '#6A5550', // 5.9:1 on the page, 6.9:1 on white cards
  eyebrow: '#B83255', // labels, counts, section titles: 4.95:1 on the page
  rose: '#B83255', // buttons; white text on it is 5.8:1
  onRose: '#FFFFFF',
  cardBorder: '#DDD5C4',
  // Beyond the Covers only: Pillow Talk's light pink card border and its
  // blush (the Iris card). Heading 13.3:1, body 5.4:1, raspberry 4.5:1 on blush.
  pinkBorder: '#E8B4C3',
  blush: '#F5DDE3',
  white: '#FFFFFF', // Beyond the Covers' book cards
  // Beyond the Covers' body text: a little darker than `body` (7.3:1 on the
  // page, 8.5:1 on white, 6.6:1 on blush), set in the regular weight.
  bodyStrong: '#5C4844',
  softButton: 'rgba(26,26,46,0.06)', // round back/filter buttons
  overlay: 'rgba(26,26,46,0.55)', // behind bottom sheets
} as const;

// True in PlayRoom months: the live month's layout switch.
export function usePlayroom(): boolean {
  return useActiveCozyLayout() === 'playroom';
}

// Color overrides laid over a page's own styles, e.g.
// `[styles.headerTitle, playroom && prStyles.heading]`.
export const prStyles = StyleSheet.create({
  page: { backgroundColor: PR.pageBg },
  card: { backgroundColor: PR.card, borderColor: PR.cardBorder },
  coverBg: { backgroundColor: PR.coverBg },
  softButton: { backgroundColor: PR.softButton },
  heading: { color: PR.heading },
  body: { color: PR.body },
  eyebrow: { color: PR.eyebrow },
  cardBorder: { borderColor: PR.cardBorder },
  roseOutline: { borderColor: PR.rose },
  roseFill: { backgroundColor: PR.rose },
  onRose: { color: PR.onRose },
  overlay: { backgroundColor: PR.overlay },
});
