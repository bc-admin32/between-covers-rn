const { withDangerousMod } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

// Lands ADM's api_key.txt in the app's assets at prebuild so the Amazon Device
// Messaging SDK can authenticate on Fire OS.
//
// Amazon build only: app.config.js includes this plugin only when
// BC_ANDROID_STORE=amazon, so ONLY the Amazon APK includes the file. The
// Google Play AAB and the FCM/expo-notifications path are untouched.
//
// Written to src/main/assets: since the expo-iap migration :app has no product
// flavors, so the old src/amazon/assets (the :app amazon flavor that
// react-native-iap's config plugin created) is no longer part of any build.
//
// Tolerant by design: if ./adm/api_key.txt is absent (e.g. this prep wiring is
// committed before the real key is dropped in), it warns and skips rather than
// failing prebuild/EAS. Drop the real key at ./adm/api_key.txt and it activates
// automatically on the next Amazon build.
module.exports = function withAdmApiKey(config) {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const src = path.join(cfg.modRequest.projectRoot, 'adm', 'api_key.txt');
      if (!fs.existsSync(src)) {
        console.warn(
          '[withAdmApiKey] ./adm/api_key.txt not found — skipping ADM key bundling. ' +
          'Fire OS push will not authenticate until the key is added.'
        );
        return cfg;
      }
      const destDir = path.join(
        cfg.modRequest.platformProjectRoot, // android/
        'app', 'src', 'main', 'assets'
      );
      fs.mkdirSync(destDir, { recursive: true });
      fs.copyFileSync(src, path.join(destDir, 'api_key.txt'));
      return cfg;
    },
  ]);
};
