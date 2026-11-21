# age-signal

Local Expo module for the 18+ gate (AB 1043): asks the store for the user's
age signal. JS entry: `lib/ageSignal.ts` → `getAgeSignal(): 'adult' | 'minor' | 'unknown'`.
Gate logic: `lib/ageCheck.ts` and `app/(auth)/age-gate.tsx`.

| Build | Implementation | Prompt |
|---|---|---|
| iOS 26+ | `ios/AgeSignalModule.swift`, Apple Declared Age Range, `requestAgeRange(ageGates: 18)` | Apple's sheet |
| iOS below 26 | not supported → `unknown` | none |
| Google Play | `android/src/googlePlay`, Play Age Signals `0.0.6`: `requestAgeSignalsAccess` then `checkAgeSignals` | Play's prompt |
| Amazon (Fire OS) | `android/src/amazon` stub, no Google library linked | none, `unknown` |
| Binary without this module (older app version) | `requireOptionalNativeModule` → `null` → `unknown` | none |

Always asks where supported (no `isEligibleForAgeFeatures` / `MANDATORY_SHARING`
check): Between Covers is 18+ everywhere. Any non-answer (declined, not shared,
unsupported region, `APP_NOT_OWNED` for a sideload, error, timeout) is
`unknown`, and the app falls back to its own 18+ question.

## Setup outside the code

- **iOS:** the `com.apple.developer.declared-age-range` entitlement is in
  `app.json`. Enable the **Declared Age Range** capability on the App ID in the
  Apple Developer portal and regenerate the App Store provisioning profile
  (`eas.json` sets `EXPO_NO_CAPABILITY_SYNC=1`, so EAS won't do it). Build with
  Xcode 26.2+ (`production-ios` pins `macos-tahoe-26.6-xcode-27.2` from SDK 58).
- **Android:** the API only answers for apps installed from Google Play. To
  test, use a Play Console license tester and install from an internal
  testing track (license testers also bypass `APP_NOT_OWNED`).

## Flavors

`android/build.gradle` declares the same `appstore` / `googlePlay` / `amazon`
flavors as `modules/adm-push`. The Google Play build (whose `:app` has no
flavors) resolves to `googlePlay` through the project-wide
`missingDimensionStrategy` in `plugins/withAdmPushFlavorFix.js`.
