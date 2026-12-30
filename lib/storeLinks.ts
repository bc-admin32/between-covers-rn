import { Linking, Platform } from 'react-native';

export type StoreName = 'apple' | 'google' | 'amazon';

// Matches app.json's android.package / the DEEP_LINK_SCHEME constant used
// elsewhere (e.g. modules/adm-push's AdmNotificationDisplay.kt) — update
// here too if that ever changes.
const ANDROID_PACKAGE = 'com.betweencovers.app';

// The store app first, then its web page if the store app can't handle it.
// amzn:// is keyed by package name — see
// https://developer.amazon.com/docs/reports-promo/deeplink-to-the-amazon-client.html
const LINKS: Record<StoreName, string[]> = {
  apple: ['https://apps.apple.com/app/id6757622557'],
  google: [
    `market://details?id=${ANDROID_PACKAGE}`,
    `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}`,
  ],
  amazon: [
    `amzn://apps/android?p=${ANDROID_PACKAGE}`,
    `https://www.amazon.com/gp/mas/dl/android?p=${ANDROID_PACKAGE}`,
  ],
};

export const STORE_LABEL: Record<StoreName, string> = {
  apple: 'App Store', google: 'Google Play Store', amazon: 'Amazon Appstore',
};

// The store this build came from, or null if it can't be told. On Android it's
// compiled into each build (see detectPlatform in lib/pushNotifications.ts);
// lazy require because adm-push isn't linked on iOS.
export function getStore(): StoreName | null {
  if (Platform.OS === 'ios') return 'apple';
  if (Platform.OS !== 'android') return null;
  try {
    const { isAdmSupported } = require('../modules/adm-push');
    return isAdmSupported() ? 'amazon' : 'google';
  } catch {
    return null;
  }
}

// Opens BC's page in that store. False if nothing could open it.
export async function openStoreListing(store: StoreName): Promise<boolean> {
  for (const url of LINKS[store]) {
    try {
      await Linking.openURL(url);
      return true;
    } catch {
      // Try the next one.
    }
  }
  return false;
}
