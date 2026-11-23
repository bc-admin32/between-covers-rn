const { withAndroidManifest } = require('expo/config-plugins');

/**
 * Declares hardware features Google Play would otherwise treat as REQUIRED as
 * required="false", so devices without them aren't filtered out.
 *
 * Play infers ("implied features") required hardware from the manifest:
 *   android.hardware.screen.portrait — from android:screenOrientation="portrait"
 *     on MainActivity (app.json "orientation": "portrait"). The app stays
 *     portrait-locked: required="false" only tells Play a device doesn't need
 *     a portrait screen to install it.
 *   android.hardware.wifi — from the ACCESS_WIFI_STATE permission (it came
 *     from @react-native-community/netinfo, since removed). Declared optional
 *     in case another library adds the permission again.
 *
 * Applies to the Google Play and Amazon builds alike. Idempotent: a feature
 * already declared is set to required="false" instead of being duplicated.
 */
const OPTIONAL_FEATURES = [
  'android.hardware.screen.portrait',
  'android.hardware.wifi',
];

module.exports = function withOptionalHardwareFeatures(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    const features = Array.isArray(manifest['uses-feature']) ? manifest['uses-feature'] : [];

    for (const name of OPTIONAL_FEATURES) {
      const existing = features.find((f) => f.$ && f.$['android:name'] === name);
      if (existing) {
        existing.$['android:required'] = 'false';
      } else {
        features.push({ $: { 'android:name': name, 'android:required': 'false' } });
      }
    }

    manifest['uses-feature'] = features;
    return cfg;
  });
};
