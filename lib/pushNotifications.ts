import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { apiPost } from './api';

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const content = notification.request.content;
    const data = content.data as Record<string, unknown> | undefined;
    // Silent badge-clear: either an explicit cross-platform flag (Android/Amazon
    // FCM data message), or an iOS content-available push with no visible alert.
    const isSilentBadgeClear =
      data?.clearBadge === 'true' ||
      (Platform.OS === 'ios' && !content.title && !content.body);
    if (isSilentBadgeClear) {
      Notifications.setBadgeCountAsync(0).catch(() => {});
      return {
        shouldShowBanner: false,
        shouldShowList: false,
        shouldPlaySound: false,
        shouldSetBadge: false,
      };
    }
    return {
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    };
  },
});

function detectPlatform(): 'ios' | 'android' | 'amazon' {
  if (Platform.OS === 'ios') return 'ios';
  // Platform.OS is 'android' for both Google Play and Fire OS builds, and a
  // device-property heuristic (e.g. checking manufacturer strings) isn't
  // reliable across devices/OS versions. isAdmSupported() is compiled per
  // Gradle product flavor (see modules/adm-push/android/build.gradle) — true
  // only on the real amazon flavor, false on googlePlay's no-op stub — so
  // it's a build-time-accurate signal, not a runtime guess. Lazy require,
  // same reason as getAmazonAdmToken() below: adm-push isn't linked on iOS.
  const { isAdmSupported } = require('../modules/adm-push');
  return isAdmSupported() ? 'amazon' : 'android';
}

async function getAmazonAdmToken(): Promise<string | null> {
  // Lazy require, not a static import: modules/adm-push declares
  // platforms: ["android"] in its expo-module.config.json, so it isn't
  // linked into the iOS build at all. A top-level import would throw at
  // bundle-eval time on iOS; requiring it only inside this amazon-only
  // branch means the module is never touched there.
  const { isAdmSupported, registerAdmAsync } = require('../modules/adm-push');
  if (!isAdmSupported()) {
    // Expected on the googlePlay flavor (links the no-op AdmPushBridge) —
    // not an error, just means this build can't register ADM.
    return null;
  }
  return registerAdmAsync();
}

// The app's own Android channel. Without it, pushes that arrive while the app
// is closed land in Firebase's fallback channel at Default importance (no
// pop-up). The server sends this ID with every Android push, and app.json's
// expo-notifications defaultChannel names it for pushes that don't (that
// part needs a native build). A new ID, not the old fallbacks, because
// Android won't raise an existing channel's importance.
export const ANDROID_CHANNEL_ID = 'bc_default';

export async function registerForPushNotifications(): Promise<void> {
  try {
    const platform = detectPlatform();

    // Before the permission request: Android 13+ expects a channel to exist.
    // Creating one that already exists is a no-op for importance (Android keeps
    // the member's own settings) and only updates the name. Not on Fire OS:
    // ADM pushes use their own channel (modules/adm-push). A failure here
    // mustn't stop token registration.
    if (platform === 'android') {
      try {
        await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
          name: 'Between Covers',
          importance: Notifications.AndroidImportance.HIGH,
          sound: 'default',
          vibrationPattern: [0, 250, 250, 250],
          showBadge: true,
        });
      } catch (err) {
        console.warn('Notification channel setup failed:', err);
      }
    }

    const existing = await Notifications.getPermissionsAsync();
    let finalStatus = existing.status;

    if (existing.status !== 'granted') {
      const requested = await Notifications.requestPermissionsAsync();
      finalStatus = requested.status;
    }

    if (finalStatus !== 'granted') {
      console.log('Push notification permission not granted');
      return;
    }

    // Fire OS has no Google Play Services, so getDevicePushTokenAsync() (FCM)
    // always throws there — route to the ADM native module instead. That
    // module (modules/adm-push) links a no-op on the googlePlay flavor and
    // the real ADM.startRegister() flow on the amazon flavor; see its README
    // for the SDK jar/credential it still needs to build.
    const token = platform === 'amazon'
      ? await getAmazonAdmToken()
      : (await Notifications.getDevicePushTokenAsync()).data;

    if (!token) {
      console.warn('No push token returned from device');
      return;
    }

    await apiPost('/push/register', { token, platform });

    console.log(`Push registered: platform=${platform}`);
  } catch (err) {
    console.warn('Push registration failed:', err);
  }
}
