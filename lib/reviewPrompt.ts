import * as StoreReview from 'expo-store-review';
import { getResolvedPlatform } from './iap-shim';
import { openStoreListing } from './storeLinks';

/**
 * Fire-and-forget review prompt — three different mechanisms depending on
 * platform, not one uniform behavior:
 *
 * - iOS: SKStoreReviewController via expo-store-review. In-app, no
 *   navigation away from BC.
 * - Android (Google Play): Play's In-App Review API, same expo-store-review
 *   call, same in-app behavior.
 * - Amazon Fire OS: no in-app review API exists, so instead of calling
 *   expo-store-review (which would silently no-op there —
 *   isAvailableAsync() always resolves false on Fire OS), this deep-links
 *   out to BC's Amazon Appstore listing page — the standard, expected
 *   pattern for every Fire OS app, not a BC-specific workaround.
 *
 * Never gates functionality and never awaited by callers — on iOS/Android,
 * the OS's own system-level throttling (Apple caps this at 3 prompts/365
 * days regardless of call frequency) means this is safe to call
 * opportunistically at a genuine satisfaction moment without any
 * frequency-capping logic of our own. The Amazon path has no equivalent
 * built-in throttle, so it should only be wired at deliberately infrequent,
 * high-signal moments — same as the other two.
 */
export async function maybeRequestReview(): Promise<void> {
  if (getResolvedPlatform() === 'amazon') {
    // Amazon publishes no in-app review API; its store page is the only way.
    await openStoreListing('amazon');
    return;
  }

  try {
    const isAvailable = await StoreReview.isAvailableAsync();
    if (isAvailable) {
      await StoreReview.requestReview();
    }
  } catch {
    // Never let a review-prompt failure affect the calling flow.
  }
}
