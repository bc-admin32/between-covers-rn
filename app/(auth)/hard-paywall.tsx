import { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Linking,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useLightStatusBarWhileFocused } from '../../lib/statusBarTone';
import * as Haptics from 'expo-haptics';
import { useIAP, restorePurchases as doRestorePurchases, getResolvedPlatform } from '../../lib/iap-shim';
import {
  MONTHLY_PRODUCT_ID,
  ANNUAL_PRODUCT_ID,
  ALL_PRODUCT_IDS,
  isMembershipPurchase,
  membershipPlan,
  writeSubscription,
  safeFinishTransaction,
  priceLabelFor,
  reconcileAmazonPurchases,
  resolveEntitlementRoute,
  isPaywallRoute,
} from '../../lib/subscription';
import { normalizeRoute } from '../../lib/routes';
import { track } from '../../lib/analytics';
import { getFreshIdToken } from '../../lib/auth';
import { signOut } from '../../lib/signout';
import { guestEntryRoute } from '../../lib/guest';
import { apiGet } from '../../lib/api';

const TERMS_URL   = 'https://betweencovers-legal-documents.s3.us-east-1.amazonaws.com/terms-of-use.html';
const PRIVACY_URL = 'https://betweencovers-legal-documents.s3.us-east-1.amazonaws.com/privacy-policy.html';

// The first line of the trial-ended paywall depends on why access ended:
//   trial   BC's 7-day trial (the usual case)
//   promo   promo access ended and there was never a paid subscription
//   free    /profile couldn't be loaded within PROFILE_WAIT_MS
// 'loading' keeps the line blank (its space reserved) so no wrong text flashes.
type EndedCopy = 'loading' | 'trial' | 'promo' | 'free';
const PROFILE_WAIT_MS = 3000;

const ENDED_COPY: Record<Exclude<EndedCopy, 'loading'>, string> = {
  trial: 'Your 7-day trial has ended, but we hope you’ll stay! Let’s keep the connection going.',
  promo: 'Your free access has ended. We loved having you. Choose a plan to keep reading with us.',
  free: 'Your free access has ended.',
};

// /profile carries promoEndDate (ISO or null) and hasEverPaid for this.
type PaywallProfile = {
  promoEndDate?: string | null;
  hasEverPaid?: boolean;
};

function endedCopyFor(p: PaywallProfile | null | undefined): Exclude<EndedCopy, 'loading'> {
  const promoEnd = p?.promoEndDate ? new Date(p.promoEndDate).getTime() : NaN;
  const promoEnded = Number.isFinite(promoEnd) && promoEnd <= Date.now();
  // Only an explicit false counts as never paid; a missing field doesn't.
  return promoEnded && p?.hasEverPaid === false ? 'promo' : 'trial';
}

export default function HardPaywallScreen() {
  const router = useRouter();
  // source=trial_day6: opened early from the day-6 card on Home ("Continue My
  // Membership") while the member is still on the trial. Otherwise the
  // backend sent them here because the trial (or membership) has ended.
  const { source } = useLocalSearchParams<{ source?: string }>();
  const isTrialDay6 = source === 'trial_day6';
  // Black page: light status-bar icons.
  useLightStatusBarWhileFocused();

  // Day-6 route only: leaving goes back to Home (the member is still entitled).
  const leaveToHome = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/home' as any);
  };
  const {
    connected,
    subscriptions,
    currentPurchase,
    currentPurchaseError,
    fetchProducts,
    requestPurchase,
    finishTransaction,
  } = useIAP();

  const [loading, setLoading] = useState(true);
  const [purchasing, setPurchasing] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<'annual' | 'monthly'>('annual');
  const finishingRef = useRef(false);
  // Day-6 route: the trial is still running, so its own text is fixed.
  const [endedCopy, setEndedCopy] = useState<EndedCopy>(isTrialDay6 ? 'trial' : 'loading');

  // Why access ended, from /profile. Runs alongside everything else and never
  // holds up the plans or buttons; the first answer (or the timeout) sticks.
  useEffect(() => {
    if (isTrialDay6) return;
    let settled = false;
    const settle = (copy: Exclude<EndedCopy, 'loading'>) => {
      if (settled) return;
      settled = true;
      setEndedCopy(copy);
    };
    const timer = setTimeout(() => settle('free'), PROFILE_WAIT_MS);
    apiGet<PaywallProfile>('/profile')
      .then((p) => settle(endedCopyFor(p)))
      .catch(() => settle('free'));
    return () => {
      settled = true;
      clearTimeout(timer);
    };
  }, [isTrialDay6]);

  useEffect(() => {
    track('paywall_shown', { type: 'hard', source: isTrialDay6 ? 'trial_day6' : 'trial_end' });
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setLoading(false), 8000);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!connected) return;
    fetchProducts({ skus: ALL_PRODUCT_IDS, type: 'subs' })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [connected]);

  // Amazon entitlement recovery on paywall load. First best-effort query Amazon's
  // existing purchases and write back any receipt found. Then, REGARDLESS of the
  // store query outcome, consult the backend entitlement: the subscription is
  // already persisted in DynamoDB from the original purchase, so the paywall must
  // clear from backend state even when the live store query fails (E_UNKNOWN) or
  // comes back empty. Amazon-only (helper no-ops off-Amazon); silent + best-effort.
  //
  // Gated on `connected` (the shim's init-resolved flag) so we don't query
  // Amazon before the PurchasingListener is registered — Amazon's
  // getAvailableItems throws E_UNKNOWN if invoked too early.
  useEffect(() => {
    if (!connected) return;
    if (getResolvedPlatform() !== 'amazon') return;
    let cancelled = false;
    (async () => {
      // Best-effort store reconcile — never throws (the shim logs + degrades to
      // an empty result internally, so an E_UNKNOWN here can't block the user).
      await reconcileAmazonPurchases();
      if (cancelled) return;
      // Authoritative fallback: clear the paywall from backend entitlement state.
      // Not on the day-6 route: a trial member is entitled, so this would
      // close the paywall they just chose to open.
      if (isTrialDay6) return;
      const next = await resolveEntitlementRoute();
      if (cancelled || !next || isPaywallRoute(next)) return;
      router.replace(normalizeRoute(next) as any);
    })();
    return () => {
      cancelled = true;
    };
  }, [connected]);

  useEffect(() => {
    if (!currentPurchase) return;
    if (!isMembershipPurchase(currentPurchase)) return;
    if (finishingRef.current) return;
    finishingRef.current = true;

    const confirm = async () => {
      try {
        // 1. Verify + record with the backend FIRST (awaited). On Android the
        //    backend verifies the purchaseToken against Google and acknowledges
        //    the purchase server-side.
        const written = await writeSubscription(currentPurchase);
        if (!written) {
          // Leave the purchase PENDING (do NOT finishTransaction) so the launch
          // reconcile retries it next time; surface a retry to the user.
          showError("Couldn't confirm your purchase. Please try again.");
          setPurchasing(false);
          return;
        }

        // 2. Only after a successful write, finish the transaction — tolerating
        //    "already acknowledged" (the backend acked it server-side).
        await safeFinishTransaction(finishTransaction, currentPurchase);

        track('subscription_started', {
          platform: getResolvedPlatform(),
          plan: membershipPlan(currentPurchase),
          trial: false,
        });

        // 3. Route via the backend entitlement check, as today.
        try {
          const token = await getFreshIdToken();
          if (token) {
            const resolveRes = await fetch('https://api.betweencovers.app/auth/resolve', {
              method: 'POST',
              headers: { Authorization: `Bearer ${token}` },
            });
            if (resolveRes.ok) {
              const result = await resolveRes.json();
              if (result?.nextRoute?.startsWith('/')) {
                router.replace(normalizeRoute(result.nextRoute) as any);
                return;
              }
            }
          }
        } catch (err) {
          console.warn('Post-purchase resolve failed:', err);
        }
        router.replace('/(auth)/login');
      } catch {
        showError('Purchase verification failed. Please try again.');
        setPurchasing(false);
      } finally {
        finishingRef.current = false;
      }
    };

    confirm();
  }, [currentPurchase]);

  useEffect(() => {
    if (!currentPurchaseError) return;
    setPurchasing(false);
    const code = (currentPurchaseError as any).code;
    if (code !== 'user-cancelled' && code !== 'E_USER_CANCELLED' && code !== 'user_cancelled') {
      showError('Purchase failed. Please try again.');
    }
  }, [currentPurchaseError]);

  const showError = (msg: string) => {
    setErrorMsg(msg);
    setTimeout(() => setErrorMsg(null), 3500);
  };

  const handlePurchase = async () => {
    if (purchasing || restoring || signingOut) return;
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setPurchasing(true);
    const sku = selectedPlan === 'annual' ? ANNUAL_PRODUCT_ID : MONTHLY_PRODUCT_ID;
    try {
      await requestPurchase({
        request: {
          ios: { sku },
          android: { skus: [sku] },
          amazon: { sku },
        },
        type: 'subs',
      });
    } catch (err: any) {
      showError(err?.message ?? 'Purchase failed. Please try again.');
      setPurchasing(false);
    }
  };

  const handleRestore = async () => {
    if (purchasing || restoring || signingOut) return;
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setRestoring(true);
    const isAmazon = getResolvedPlatform() === 'amazon';
    try {
      const purchases = await doRestorePurchases();
      // Amazon restores can report the parent or the term SKU.
      const active = purchases.find(isMembershipPurchase);
      if (active) {
        // Write the device-verified purchase back to the backend before
        // re-resolving, so a stale/missing record can self-heal.
        await writeSubscription(active);
        try {
          const idToken = await getFreshIdToken();
          if (idToken) {
            const resolveRes = await fetch('https://api.betweencovers.app/auth/resolve', {
              method: 'POST',
              headers: { Authorization: `Bearer ${idToken}` },
            });
            if (resolveRes.ok) {
              const result = await resolveRes.json();
              if (result?.nextRoute?.startsWith('/')) {
                router.replace(normalizeRoute(result.nextRoute) as any);
                return;
              }
            }
          }
        } catch (err) {
          console.warn('Post-restore resolve failed:', err);
        }
        router.replace('/(auth)/login');
        return;
      }

      // No live purchase from the store. On Amazon the query can come back empty
      // (or have failed with E_UNKNOWN, which the shim degrades to an empty
      // result) even though the subscription is persisted in DynamoDB from the
      // original purchase — fall back to backend entitlement before giving up.
      // Not on the day-6 route: the trial alone makes the backend say entitled.
      if (isAmazon && !isTrialDay6) {
        const next = await resolveEntitlementRoute();
        if (next && !isPaywallRoute(next)) {
          router.replace(normalizeRoute(next) as any);
          return;
        }
      }
      showError('No active subscription found.');
    } catch {
      // The store restore threw. On Amazon, fall back to backend entitlement so
      // a failed live query can't block a user whose subscription is already
      // recorded server-side. (Not on the day-6 route, as above.)
      if (isAmazon && !isTrialDay6) {
        const next = await resolveEntitlementRoute().catch(() => null);
        if (next && !isPaywallRoute(next)) {
          router.replace(normalizeRoute(next) as any);
          return;
        }
      }
      showError('Restore failed. Please try again.');
    } finally {
      setRestoring(false);
    }
  };

  // Trial-ended paywall only: the one way out for a session that can't
  // subscribe (e.g. a deleted account). Full sign-out (revokes and wipes the
  // tokens, Face ID preference and per-user data), then the age gate or
  // guest Home, the same as launch with a dead session.
  const handleSignOut = async () => {
    if (signingOut || purchasing || restoring) return;
    setSigningOut(true);
    try {
      await signOut({ force: true });
      router.replace((await guestEntryRoute()) as any);
    } catch {
      setSigningOut(false);
    }
  };

  const annualProduct  = subscriptions.find((s) => s.id === ANNUAL_PRODUCT_ID);
  const monthlyProduct = subscriptions.find((s) => s.id === MONTHLY_PRODUCT_ID);
  // Use the store price when it's a real price; fall back to the canonical
  // catalog price when the store returns none — Amazon normalizes these subs to
  // "0.0", which would otherwise render as "0.0/year".
  const annualPriceLabel  = priceLabelFor(ANNUAL_PRODUCT_ID, annualProduct?.displayPrice, '/year');
  const monthlyPriceLabel = priceLabelFor(MONTHLY_PRODUCT_ID, monthlyProduct?.displayPrice, '/month');

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.headline}>Continue your experience.</Text>

      <Text style={styles.body}>
        {isTrialDay6 ? (
          'Your 7-day trial is almost over, and we’d love for you to stay! Let’s keep the connection going.'
        ) : endedCopy === 'loading' ? (
          // Invisible placeholder: holds the line's space until /profile answers.
          <Text style={styles.bodyHidden}>{ENDED_COPY.trial}</Text>
        ) : (
          ENDED_COPY[endedCopy]
        )}
        {'\n'}
        Stay connected to the stories, the space, and everything you've found here.
      </Text>

      <View style={styles.plans}>
        <TouchableOpacity
          style={[styles.planCard, selectedPlan === 'annual' && styles.planCardSelected]}
          onPress={() => setSelectedPlan('annual')}
          activeOpacity={0.8}
        >
          <View style={styles.planCardInner}>
            <View style={styles.planCardLeft}>
              <Text style={styles.planTitle}>Annual</Text>
              {loading ? (
                <ActivityIndicator color="#FDFAF6" style={styles.planLoader} />
              ) : (
                <>
                  <Text style={styles.planPrice}>{annualPriceLabel}</Text>
                  <Text style={styles.planSub}>About $7.50/month</Text>
                </>
              )}
            </View>
            <View style={styles.bestValueBadge}>
              <Text style={styles.bestValueText}>Best Value</Text>
            </View>
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.planCard, selectedPlan === 'monthly' && styles.planCardSelected]}
          onPress={() => setSelectedPlan('monthly')}
          activeOpacity={0.8}
        >
          <View style={styles.planCardInner}>
            <View style={styles.planCardLeft}>
              <Text style={styles.planTitle}>Monthly</Text>
              {loading ? (
                <ActivityIndicator color="#FDFAF6" style={styles.planLoader} />
              ) : (
                <Text style={styles.planPrice}>{monthlyPriceLabel}</Text>
              )}
            </View>
          </View>
        </TouchableOpacity>
      </View>

      <View style={styles.cta}>
        <TouchableOpacity
          style={[styles.primaryBtn, (purchasing || loading) && styles.btnDisabled]}
          onPress={handlePurchase}
          disabled={purchasing || loading}
          activeOpacity={0.85}
        >
          {purchasing ? (
            <ActivityIndicator color="#FDFAF6" />
          ) : (
            <Text style={styles.primaryBtnText}>Continue My Membership</Text>
          )}
        </TouchableOpacity>

        <Text style={styles.microcopy}>Enjoy uninterrupted access. Cancel anytime.</Text>
        <Text style={styles.microcopy}>Renews automatically at your selected plan’s price until canceled.</Text>

        <TouchableOpacity
          onPress={handleRestore}
          disabled={restoring || purchasing}
          activeOpacity={0.7}
        >
          {restoring ? (
            <ActivityIndicator color="#C4A882" size="small" />
          ) : (
            <Text style={styles.restoreText}>Restore Purchase</Text>
          )}
        </TouchableOpacity>

        {errorMsg ? <Text style={styles.error}>{errorMsg}</Text> : null}

        <View style={styles.legalLinks}>
          <TouchableOpacity onPress={() => Linking.openURL(TERMS_URL).catch(() => {})} activeOpacity={0.7}>
            <Text style={styles.legalLinkText}>Terms of Use</Text>
          </TouchableOpacity>
          <Text style={styles.legalLinkSep}>•</Text>
          <TouchableOpacity onPress={() => Linking.openURL(PRIVACY_URL).catch(() => {})} activeOpacity={0.7}>
            <Text style={styles.legalLinkText}>Privacy Policy</Text>
          </TouchableOpacity>
        </View>

        {/* Trial-ended paywall only (the day-6 route has Maybe Later). */}
        {!isTrialDay6 && (
          <TouchableOpacity
            onPress={handleSignOut}
            disabled={signingOut || purchasing || restoring}
            activeOpacity={0.7}
            accessibilityRole="button"
          >
            {signingOut ? (
              <ActivityIndicator color="#C4A882" size="small" style={styles.signOutSpinner} />
            ) : (
              <Text style={styles.signOutText}>Sign out</Text>
            )}
          </TouchableOpacity>
        )}

        {/* Day-6 route only: the member is still on the trial, so they can
            go back to Home. */}
        {isTrialDay6 && (
          <TouchableOpacity onPress={leaveToHome} activeOpacity={0.7} accessibilityRole="button">
            <Text style={styles.maybeLaterText}>Maybe Later</Text>
          </TouchableOpacity>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: '#000000',
  },
  content: {
    paddingTop: 80,
    paddingBottom: 56,
    paddingHorizontal: 28,
    alignItems: 'center',
  },
  headline: {
    fontFamily: 'Georgia',
    fontSize: 38,
    fontWeight: '700',
    fontStyle: 'italic',
    color: '#FDFAF6',
    textAlign: 'center',
    marginBottom: 20,
  },
  bodyHidden: {
    color: 'transparent',
  },
  body: {
    fontSize: 16,
    color: '#C4A882',
    textAlign: 'center',
    lineHeight: 26,
    marginBottom: 40,
  },
  plans: {
    width: '100%',
    gap: 12,
    marginBottom: 28,
  },
  planCard: {
    width: '100%',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.18)',
    backgroundColor: 'rgba(255,255,255,0.05)',
    padding: 16,
  },
  planCardSelected: {
    borderColor: '#B83255',
    backgroundColor: 'rgba(184,50,85,0.08)',
  },
  planCardInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  planCardLeft: {
    flex: 1,
    gap: 4,
  },
  planTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FDFAF6',
  },
  planPrice: {
    fontSize: 13,
    color: '#C4A882',
  },
  planSub: {
    fontSize: 12,
    color: 'rgba(196,168,130,0.7)',
  },
  planLoader: {
    alignSelf: 'flex-start',
    marginTop: 4,
  },
  bestValueBadge: {
    backgroundColor: 'rgba(184,50,85,0.25)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginLeft: 12,
  },
  bestValueText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FDFAF6',
  },
  cta: {
    width: '100%',
    gap: 12,
    alignItems: 'center',
  },
  primaryBtn: {
    width: '100%',
    height: 56,
    backgroundColor: '#B83255',
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnDisabled: {
    opacity: 0.55,
  },
  primaryBtnText: {
    fontSize: 17,
    fontWeight: '700',
    color: '#FDFAF6',
  },
  microcopy: {
    fontSize: 12,
    color: 'rgba(196,168,130,0.7)',
    textAlign: 'center',
  },
  signOutText: {
    fontSize: 12,
    color: 'rgba(196,168,130,0.7)',
    textDecorationLine: 'underline',
    paddingVertical: 8,
    marginTop: 8,
  },
  signOutSpinner: {
    marginTop: 8,
  },
  maybeLaterText: {
    fontSize: 14,
    color: 'rgba(196,168,130,0.85)',
    textDecorationLine: 'underline',
    paddingVertical: 8,
    marginTop: 8,
  },
  restoreText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#C4A882',
    textDecorationLine: 'underline',
  },
  error: {
    fontSize: 13,
    color: '#ef4444',
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  legalLinks: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  legalLinkText: {
    fontSize: 12,
    color: '#C4A882',
    textDecorationLine: 'underline',
    fontWeight: '600',
  },
  legalLinkSep: {
    fontSize: 12,
    color: 'rgba(196,168,130,0.5)',
  },
});
