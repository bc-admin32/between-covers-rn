/**
 * app.config.js — store-aware Expo config.
 *
 * app.json stays the single source of static config; Expo passes it in as
 * `config` and this function layers the Android store choice on top.
 * Selected by BC_ANDROID_STORE (set per EAS build profile):
 *
 *   play (default): Google Play. Used by production-google and by the
 *     development / preview profiles (and local prebuilds).
 *   amazon:         Amazon Appstore (Fire OS). production-amazon only.
 *
 * iOS ignores the Android store; its builds get the same plugin set.
 *
 * In-app purchases: expo-iap on every store (iOS StoreKit 2, Google Play
 * Billing, Amazon Appstore). One Android APK holds ONE store's billing code,
 * picked at build time: the expo-iap plugin pins it (android.store →
 * openiapStore in gradle.properties). Amazon also gets its
 * AppstoreAuthenticationKey.pem copied into the app assets by the same plugin
 * (getProductData fails without it).
 *
 * Gradle flavors: :app has no product flavors. The local modules with
 * googlePlay/amazon flavors (adm-push, age-signal) are resolved for the whole
 * project by plugins/withAdmPushFlavorFix.js, given the same store.
 */

const ANDROID_STORE = process.env.BC_ANDROID_STORE === 'amazon' ? 'amazon' : 'play';
const IS_AMAZON = ANDROID_STORE === 'amazon';

// Plugin entries (string) that only make sense on the Amazon build.
const AMAZON_ONLY_PLUGINS = ['./plugins/withAdmApiKey'];

const isAmazonOnlyPlugin = (entry) => {
  const name = Array.isArray(entry) ? entry[0] : entry;
  return AMAZON_ONLY_PLUGINS.includes(name);
};

module.exports = ({ config }) => {
  const basePlugins = config.plugins ?? [];
  const plugins = IS_AMAZON ? [...basePlugins] : basePlugins.filter((entry) => !isAmazonOnlyPlugin(entry));

  plugins.push([
    'expo-iap',
    {
      android: {
        store: ANDROID_STORE,
        ...(IS_AMAZON ? { amazon: { appstoreKey: './assets/amazon/AppstoreAuthenticationKey.pem' } } : {}),
      },
    },
  ]);

  plugins.push(['./plugins/withAdmPushFlavorFix', { appstore: IS_AMAZON ? 'amazon' : 'googlePlay' }]);

  return {
    ...config,
    plugins,
    extra: {
      ...(config.extra ?? {}),
      analyticsPlatform: process.env.BC_ANALYTICS_PLATFORM ?? null,
    },
  };
};
