# Amazon IAP authentication key

Drop the Amazon IAP app authentication key here as **`AppstoreAuthenticationKey.pem`**
(downloaded from the Amazon Developer Console for package `com.betweencovers.app`),
then commit it.

The expo-iap config plugin copies `AppstoreAuthenticationKey.pem` into the
Android app assets (`android/app/src/main/assets/AppstoreAuthenticationKey.pem`)
at prebuild: `app.config.js` passes it as `android.amazon.appstoreKey` on the
Amazon build only (`production-amazon`, `BC_ANDROID_STORE=amazon`). Without it,
Amazon product data fails to load and no SKUs show on Fire OS.

The repo's `.gitignore` ignores `*.pem` globally; this specific file is
force-tracked via a `!assets/amazon/AppstoreAuthenticationKey.pem` negation, so a
plain `git add` picks it up. Until the key is present the plugin warns and skips
(builds still succeed; expo-iap logs a warning).

Note: this key is a **public** app authentication key intended to be bundled inside
the shipped APK — it is not a private secret.
