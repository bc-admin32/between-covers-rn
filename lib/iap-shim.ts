/**
 * In-app purchases for every store, backed by expo-iap (OpenIAP):
 *   iOS          StoreKit 2
 *   Google Play  Play Billing
 *   Amazon       Amazon Appstore SDK (Fire OS)
 *
 * One Android APK holds ONE store's billing code, chosen at build time (the
 * expo-iap plugin pins it from BC_ANDROID_STORE, see app.config.js), so this
 * JS is the same everywhere and a single Android OTA serves both stores.
 *
 * The exported surface is what the paywall (hard-paywall.tsx),
 * lib/subscription.ts and app/_layout.tsx already use; the store-specific
 * fields the backend needs are mapped here (see toShimPurchase):
 *
 *   field             iOS                 Google Play          Amazon
 *   productId         productId           productId            requested SKU (purchase)
 *                                                               or receipt SKU (restore)
 *   currentPlanId     —                   base plan            term SKU
 *   transactionId     String(tx.id)       orderId ?? token     receiptId
 *   purchaseToken     —  (JWS not sent)   Play purchase token  receiptId
 *   amazonUserId      —                   —                    UserData.userId
 *   transactionReceipt —                  —                    raw receipt JSON
 *   isTrial           intro free-trial    —                    —
 *
 * Field mapping checked against the OpenIAP native source at tag
 * google-4.2.1 (= expo-iap 6.5.1's openiap-versions.json) and expo-iap's types.
 */
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { requireOptionalNativeModule } from 'expo';
import { useEffect, useRef, useState } from 'react';
import { Alert, Platform } from 'react-native';
import type * as ExpoIap from 'expo-iap';
import type { Product, ProductSubscription, Purchase } from 'expo-iap';

// ── Store detection ─────────────────────────────────────────────────────────

export type ResolvedPlatform = 'ios' | 'android' | 'amazon';

let cachedPlatform: ResolvedPlatform | null = null;
// Amazon = Android device made by Amazon (Fire OS); only the Amazon build is
// distributed there.
export function getResolvedPlatform(): ResolvedPlatform {
  if (cachedPlatform) return cachedPlatform;
  if (Platform.OS === 'android') cachedPlatform = Device.manufacturer === 'Amazon' ? 'amazon' : 'android';
  else cachedPlatform = 'ios';
  return cachedPlatform;
}

// True only on Google Play (Android, not Amazon). Gate all Play-only billing
// logic on this, never on Platform.OS — Fire reports 'android' too.
export function isGooglePlay(): boolean {
  return getResolvedPlatform() === 'android';
}

// ── Public types ────────────────────────────────────────────────────────────

export type ShimSubscription = { id: string; displayPrice: string; title?: string };

export type ShimPurchase = {
  productId: string;
  // Amazon: the term SKU of the receipt (productId can be the parent SKU,
  // always on restore). Google: the base plan. Unused on iOS.
  currentPlanId?: string;
  transactionId: string;
  transactionDate?: number;
  // Google Play purchase token / Amazon receiptId. Not set on iOS (its JWS
  // isn't part of the backend payload).
  purchaseToken?: string;
  // Amazon only: with the receiptId, addresses Amazon's Receipt Verification
  // Service (userId + receiptId).
  amazonUserId?: string;
  // Amazon only: the raw receipt JSON (extra field, kept as before).
  transactionReceipt?: string;
  // iOS only: the transaction used an introductory free-trial offer. BC's
  // only trial is the app's own 7-day trial; store free trials are off, so
  // this should stay false (kept as a safety net).
  isTrial?: boolean;
  // Google Play only: already acknowledged (the backend acknowledges).
  isAcknowledgedAndroid?: boolean;
};

type FetchProductsOpts = { skus: string[]; type: string };
type RequestPurchaseOpts = {
  request: { ios: { sku: string }; android: { skus: string[] }; amazon: { sku: string } };
  type: string;
};
type FinishTransactionOpts = { purchase: ShimPurchase; isConsumable: boolean };

export type IAPHookReturn = {
  connected: boolean;
  subscriptions: ShimSubscription[];
  currentPurchase: ShimPurchase | null;
  currentPurchaseError: { code?: string } | null;
  fetchProducts: (opts: FetchProductsOpts) => Promise<ShimSubscription[]>;
  requestPurchase: (opts: RequestPurchaseOpts) => Promise<void>;
  finishTransaction: (opts: FinishTransactionOpts) => Promise<void>;
};
export type UseIAP = () => IAPHookReturn;
export type RestorePurchases = () => Promise<ShimPurchase[]>;
export type EnsureConnection = () => Promise<void>;
export type WithIAPContext = <P extends object>(
  Component: React.ComponentType<P>,
) => React.ComponentType<P>;

// ── Loading expo-iap ────────────────────────────────────────────────────────

const isExpoGo = Constants.executionEnvironment === 'storeClient';

// Only require expo-iap when its native module is in this binary, so a build
// without it (Expo Go, a broken native build) still opens without purchases
// instead of crashing at launch.
function loadExpoIap(): typeof ExpoIap | null {
  if (isExpoGo) return null;
  try {
    if (requireOptionalNativeModule('ExpoIap') == null) {
      console.warn('[iap] expo-iap native module not found; purchases unavailable');
      return null;
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-iap') as typeof ExpoIap;
  } catch (err) {
    console.warn('[iap] Failed to load expo-iap:', err);
    return null;
  }
}

const iap = loadExpoIap();

// ── Mapping ─────────────────────────────────────────────────────────────────

const USER_CANCELLED_CODES = new Set(['user-cancelled', 'E_USER_CANCELLED', 'user_cancelled']);

// The raw OpenIAP purchases, so finishTransaction can hand the native object
// back. Keyed by purchaseToken (Play/Amazon) or transaction id (iOS).
const rawPurchases = new Map<string, Purchase>();
const keyOf = (p: { purchaseToken?: string | null; transactionId?: string | null; id?: string }) =>
  p.purchaseToken || p.transactionId || p.id || '';

function toShimPurchase(p: Purchase): ShimPurchase {
  const store = getResolvedPlatform();
  // Store-specific fields live on PurchaseIOS / PurchaseAndroid.
  const fields = p as Purchase & Record<string, any>;
  const transactionId = fields.transactionId || p.id || '';
  const shim: ShimPurchase = {
    productId: p.productId,
    currentPlanId: p.currentPlanId ?? undefined,
    transactionId,
    transactionDate: typeof p.transactionDate === 'number' ? p.transactionDate : undefined,
  };
  if (store === 'ios') {
    const offer = fields.offerIOS as { type?: string; paymentMode?: string } | null | undefined;
    shim.isTrial = offer?.type === 'introductory' && offer?.paymentMode === 'free-trial';
    rawPurchases.set(transactionId, p);
  } else {
    shim.purchaseToken = p.purchaseToken ?? undefined;
    shim.isAcknowledgedAndroid = fields.isAcknowledgedAndroid ?? undefined;
    if (store === 'amazon') {
      shim.amazonUserId = fields.userIdAmazon ?? undefined;
      shim.transactionReceipt = fields.dataAndroid || undefined;
    }
    const k = keyOf(p);
    if (k) rawPurchases.set(k, p);
  }
  return shim;
}

function toShimSubscription(p: Product | ProductSubscription): ShimSubscription {
  return { id: p.id, displayPrice: String(p.displayPrice ?? ''), title: p.title ?? p.displayName ?? undefined };
}

// Google Play: the offer token to buy a SKU's base plan. Store free trials are
// off, so the product's offers are its base plan(s); take the first with a
// token. (expo-iap would also fall back to the first offer itself.)
function playOfferToken(product: (Product | ProductSubscription) | undefined): string | null {
  const offers = (product as { subscriptionOffers?: { offerTokenAndroid?: string | null }[] } | undefined)
    ?.subscriptionOffers;
  if (!Array.isArray(offers)) return null;
  const usable = offers.find((o) => typeof o?.offerTokenAndroid === 'string' && o.offerTokenAndroid.length > 0);
  return usable?.offerTokenAndroid ?? null;
}

// ── Connection ──────────────────────────────────────────────────────────────

let connecting: Promise<boolean> | null = null;
function connect(): Promise<boolean> {
  if (!iap) return Promise.resolve(false);
  if (!connecting) {
    connecting = iap.initConnection().then(
      (ok) => ok !== false,
      () => {
        connecting = null; // retry on the next call
        return false;
      },
    );
  }
  return connecting;
}

const ensureConnectionImpl: EnsureConnection = async () => {
  await connect();
};

// ── Restore ─────────────────────────────────────────────────────────────────

// The store's current purchases (iOS: current entitlements; Play: owned
// subscriptions; Amazon: getPurchaseUpdates from the start, cancelled
// receipts excluded). One retry covers a store that wasn't ready yet.
const restorePurchasesImpl: RestorePurchases = async () => {
  if (!iap) return [];
  await connect();
  try {
    return (await iap.getAvailablePurchases()).map(toShimPurchase);
  } catch {
    await new Promise((r) => setTimeout(r, 800));
    return (await iap.getAvailablePurchases()).map(toShimPurchase);
  }
};

// ── Hook ────────────────────────────────────────────────────────────────────

function useExpoIap(): IAPHookReturn {
  const [connected, setConnected] = useState(false);
  const [subscriptions, setSubscriptions] = useState<ShimSubscription[]>([]);
  const [currentPurchase, setCurrentPurchase] = useState<ShimPurchase | null>(null);
  const [currentPurchaseError, setCurrentPurchaseError] = useState<{ code?: string } | null>(null);
  const products = useRef<(Product | ProductSubscription)[]>([]);

  useEffect(() => {
    if (!iap) return;
    let alive = true;
    const purchaseSub = iap.purchaseUpdatedListener((p: Purchase) => {
      if (!alive) return;
      setCurrentPurchaseError(null);
      setCurrentPurchase(toShimPurchase(p));
    });
    const errorSub = iap.purchaseErrorListener((e) => {
      if (alive) setCurrentPurchaseError({ code: e?.code });
    });
    connect().then((ok) => { if (alive) setConnected(ok); });
    return () => {
      alive = false;
      purchaseSub.remove();
      errorSub.remove();
    };
  }, []);

  const fetchProducts = async (opts: FetchProductsOpts): Promise<ShimSubscription[]> => {
    if (!iap) return [];
    await connect();
    const result = await iap.fetchProducts({ skus: opts.skus, type: opts.type === 'subs' ? 'subs' : 'in-app' });
    products.current = (result ?? []) as (Product | ProductSubscription)[];
    const mapped = products.current.map(toShimSubscription);
    setSubscriptions(mapped);
    return mapped;
  };

  const requestPurchase = async (opts: RequestPurchaseOpts): Promise<void> => {
    if (!iap) throw new Error('Purchases are unavailable on this device.');
    const store = getResolvedPlatform();
    const isSubs = opts.type === 'subs';
    try {
      if (store === 'ios') {
        const apple = { sku: opts.request.ios.sku };
        if (isSubs) await iap.requestPurchase({ request: { apple }, type: 'subs' });
        else await iap.requestPurchase({ request: { apple }, type: 'in-app' });
      } else if (store === 'amazon') {
        // Amazon buys one SKU, no offers. The parent SKU, as before.
        const google = { skus: [opts.request.amazon.sku] };
        if (isSubs) await iap.requestPurchase({ request: { google }, type: 'subs' });
        else await iap.requestPurchase({ request: { google }, type: 'in-app' });
      } else {
        const skus = opts.request.android.skus;
        if (isSubs) {
          const subscriptionOffers = skus.map((sku) => {
            const token = playOfferToken(products.current.find((p) => p.id === sku));
            if (!token) {
              throw new Error(`Subscription offer unavailable: ${sku}. Please try again or contact support.`);
            }
            return { sku, offerToken: token };
          });
          await iap.requestPurchase({ request: { google: { skus, subscriptionOffers } }, type: 'subs' });
        } else {
          await iap.requestPurchase({ request: { google: { skus } }, type: 'in-app' });
        }
      }
    } catch (err: any) {
      // A cancel is reported through the error listener too; don't surface it
      // as a failure.
      if (USER_CANCELLED_CODES.has(String(err?.code ?? ''))) {
        setCurrentPurchaseError({ code: 'user-cancelled' });
        return;
      }
      throw err;
    }
  };

  const finishTransaction = async (opts: FinishTransactionOpts): Promise<void> => {
    if (!iap) return;
    const raw = rawPurchases.get(keyOf(opts.purchase));
    if (!raw) throw new Error('finishTransaction: purchase not found');
    // Google Play: the backend acknowledges server-side; re-acknowledging an
    // acknowledged subscription is unnecessary.
    if (!opts.isConsumable && opts.purchase.isAcknowledgedAndroid === true) return;
    await iap.finishTransaction({ purchase: raw, isConsumable: opts.isConsumable });
  };

  return { connected, subscriptions, currentPurchase, currentPurchaseError, fetchProducts, requestPurchase, finishTransaction };
}

// ── Expo Go / no native module ──────────────────────────────────────────────

function useIAPStub(): IAPHookReturn {
  const stubSubs: ShimSubscription[] = isExpoGo
    ? [
        { id: 'com.betweencovers.app.membership.monthly', displayPrice: '$9.99', title: 'Monthly (DEV STUB)' },
        { id: 'com.betweencovers.app.membership.annual', displayPrice: '$89.99', title: 'Annual (DEV STUB)' },
      ]
    : [];
  return {
    connected: isExpoGo,
    subscriptions: stubSubs,
    currentPurchase: null,
    currentPurchaseError: null,
    fetchProducts: async () => stubSubs,
    requestPurchase: async () => {
      if (isExpoGo) Alert.alert('Dev stub', 'Purchases need an EAS dev build, not Expo Go.');
    },
    finishTransaction: async () => {},
  };
}

export const useIAP: UseIAP = iap ? useExpoIap : useIAPStub;
export const restorePurchases: RestorePurchases = restorePurchasesImpl;
export const ensureConnection: EnsureConnection = ensureConnectionImpl;
// OpenIAP has no context provider; _layout.tsx keeps wrapping RootLayout.
export const withIAPContext: WithIAPContext = (Component) => Component;
