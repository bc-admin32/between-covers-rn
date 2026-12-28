import { useEffect, useState } from 'react';
import { View, Text, ActivityIndicator, StyleSheet, TouchableOpacity } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import * as SecureStore from 'expo-secure-store';
import * as LocalAuthentication from 'expo-local-authentication';
import { signOut } from '../../lib/signout';
import { track, setPendingSignup, sendQueuedAsGuest, markSignedIn } from '../../lib/analytics';
import { normalizeRoute } from '../../lib/routes';
import { getAttribution, clearAttribution } from '../../lib/attribution';
import { landAfterAuth } from '../../lib/guest';
import { saveRefreshToken } from '../../lib/auth';
import { setSessionKnown } from '../../lib/useGuest';
import { carryGuestPreferencesToAccount } from '../../lib/guestPreferences';
import { claimLinkRetry, isLinkRetryError, parseAuthState } from '../../lib/authLinkRetry';

const COGNITO_DOMAIN = 'https://auth.betweencovers.app';
const CLIENT_ID = '4q0pjkqv3btdopk9n6q9ch776i';
const REDIRECT_URI = 'com.betweencovers.app://redirect';
const API_BASE = 'https://api.betweencovers.app';

const JWT_RE = /^[A-Za-z0-9\-_=]+\.[A-Za-z0-9\-_=]+\.[A-Za-z0-9\-_=]+$/;

// FIX A: a single-use OAuth `code` reaches this screen from TWO independent
// paths — login.tsx's WebBrowser.openAuthSessionAsync success handler AND
// _layout.tsx's Linking 'url' deep-link listener (the custom-scheme redirect is
// delivered to both, especially on Android). Each path router.push-es a fresh
// redirect screen, so a per-instance useRef latch can't dedupe them. This
// module-level set survives across instances/remounts and guarantees the code
// is exchanged at most once. A second exchange reuses the spent code, Cognito
// returns invalid_grant, and the handler below flashes
// REDIRECT_TOKEN_EXCHANGE_FAILED even though the first exchange already logged
// the user in.
const exchangedCodes = new Set<string>();

// Nav latch (same single-threaded check-then-set reasoning as exchangedCodes):
// both the winning instance's success router.replace AND the losing instance's
// resolveFromSession router.replace target the resolved in-app route, so without
// a guard the home screen mounts twice. Set synchronously immediately before
// each in-app navigation so only the first instance enters; the other bails.
// Does NOT cover the error-screen "Try Again" or index.tsx fail-closed login
// routes — those are separate flows and stay free.
let navigatedIntoApp = false;

export default function RedirectScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const [errorCode, setErrorCode] = useState<string | null>(null);
  // Sign-in steps go to the console only, never on screen.
  const setStatus = (step: string) => console.log('[redirect]', step);

  // The error code is for debugging: console only, never on screen.
  useEffect(() => {
    if (errorCode) console.warn('[redirect] error', errorCode);
  }, [errorCode]);

  useEffect(() => {
    let resolveUnavailable = false;

    // FIX B: a sibling redirect instance may have already completed the
    // exchange and stored a valid session. Before showing any auth-failure
    // screen, look for stored tokens and, if a valid session exists, resolve
    // the account and route the user in — treat it as success. The winning
    // exchange can still be in flight, so poll briefly for its tokens.
    const resolveFromSession = async (): Promise<boolean> => {
      for (let attempt = 0; attempt < 8; attempt++) {
        const idToken = (await SecureStore.getItemAsync('bc_id_token'))?.trim();
        if (idToken && JWT_RE.test(idToken)) {
          try {
            const res = await fetch(`${API_BASE}/auth/resolve`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${idToken}` },
            });
            if (!res.ok && res.status >= 500) resolveUnavailable = true;
            if (res.ok) {
              const result = await res.json();
              if (result?.nextRoute?.startsWith('/')) {
                try {
                  await carryGuestPreferencesToAccount(idToken);
                } catch (error) {
                  console.warn('[guest-preferences] account transfer failed', error);
                }
                // Nav latch: enter the app at most once across instances.
                if (!navigatedIntoApp) {
                  navigatedIntoApp = true;
                  setSessionKnown(true);
                  await landAfterAuth(router, result.nextRoute);
                }
                return true;
              }
            }
          } catch {
            resolveUnavailable = true;
          }
        }
        await new Promise((r) => setTimeout(r, 250));
      }
      return false;
    };

    const run = async () => {
      try {
        const code = params.code as string;

        if (!code) {
          // Account linking (lib/authLinkRetry): the sign-in that linked this
          // identity fails with "Already found an entry for username"; on this
          // deep-link path, hand the retry to the login screen. A failed retry
          // shows the login screen's message; a second delivery of an error
          // the other path is already retrying goes back to login quietly.
          if (isLinkRetryError(params)) {
            const { method, isRetry } = parseAuthState(params.state);
            if (isRetry) {
              router.replace('/(auth)/login?linkRetryFailed=1' as any);
            } else if (method && claimLinkRetry()) {
              router.replace(`/(auth)/login?linkRetry=${encodeURIComponent(method)}` as any);
            } else if (router.canGoBack()) {
              router.back();
            } else {
              router.replace('/(auth)/login' as any);
            }
            return;
          }
          setErrorCode('REDIRECT_NO_CODE');
          return;
        }

        // FIX A: exchange each single-use code at most once across all redirect
        // instances. If another instance already claimed this code, don't
        // re-spend it (Cognito would reject the reuse with invalid_grant) — wait
        // for that exchange's session and route in instead.
        if (exchangedCodes.has(code)) {
          if (await resolveFromSession()) return;
          if (resolveUnavailable) {
            setErrorCode('AUTH_RESOLVE_UNAVAILABLE');
            return;
          }
          setErrorCode('REDIRECT_TOKEN_EXCHANGE_FAILED');
          return;
        }
        exchangedCodes.add(code);
        // A new code is a new sign-in (e.g. after signing out in the same app
        // session), so it may enter the app again.
        navigatedIntoApp = false;

        setStatus('Exchanging token…');

        const tokenRes = await fetch(`${COGNITO_DOMAIN}/oauth2/token`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            grant_type: 'authorization_code',
            client_id: CLIENT_ID,
            redirect_uri: REDIRECT_URI,
            code,
          }).toString(),
        });

        if (!tokenRes.ok) {
          // FIX B: never show the error if a valid session already exists
          // (e.g. a sibling instance won the exchange race) — route in instead.
          if (await resolveFromSession()) return;
          if (resolveUnavailable) {
            setErrorCode('AUTH_RESOLVE_UNAVAILABLE');
            return;
          }
          setErrorCode('REDIRECT_TOKEN_EXCHANGE_FAILED');
          return;
        }

        const tokenData = await tokenRes.json();
        const { id_token: idToken, access_token: accessToken, refresh_token: refreshToken } = tokenData;

        if (!idToken || !accessToken) {
          setErrorCode('REDIRECT_MISSING_TOKENS');
          return;
        }

        setStatus('Saving credentials…');

        // Send queued events while there's still no token, so pre-sign-in
        // events stay under the guest (best-effort, short timeout).
        await sendQueuedAsGuest();
        await SecureStore.setItemAsync('bc_id_token', idToken);
        await SecureStore.setItemAsync('bc_access_token', accessToken);
        // Lets lib/auth refresh the 1-day id/access tokens (180-day refresh).
        await saveRefreshToken(refreshToken);
        await markSignedIn();
        setSessionKnown(true);

        try {
          const profileRes = await fetch(`${API_BASE}/profile`, {
            headers: { Authorization: `Bearer ${idToken}` },
          });
          const profile = await profileRes.json();

          const compatible = await LocalAuthentication.hasHardwareAsync();
          const enrolled = await LocalAuthentication.isEnrolledAsync();
          const deviceSupportsBiometric = compatible && enrolled;

          if (profile.biometricPreferred === true && deviceSupportsBiometric) {
            await SecureStore.setItemAsync('bc_biometric_enabled', 'true');
          } else if (!profile.biometricPreferred && deviceSupportsBiometric) {
            const dismissed = await SecureStore.getItemAsync('bc_biometric_prompt_dismissed');
            const existing = await SecureStore.getItemAsync('bc_biometric_enabled');
            if (!existing && !dismissed) {
              await SecureStore.setItemAsync('bc_biometric_prompt_pending', 'true');
            }
          }
        } catch {}

        setStatus('Resolving account…');

        const resolveRes = await fetch(`${API_BASE}/auth/resolve`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${idToken}` },
        });

        if (!resolveRes.ok) {
          if (resolveRes.status >= 500) {
            setErrorCode('AUTH_RESOLVE_UNAVAILABLE');
            return;
          }
          // Tokens were stored above — clear them now so index.tsx doesn't
          // enter a loop (find token → resolve fails → forceLogin → login →
          // user logs in → tokens stored → repeat). Force-hard wipe overrides
          // the biometric-aware soft path because the tokens are invalid.
          await signOut({ force: true });
          const body = await resolveRes.json().catch(() => null);
          const isGone = resolveRes.status === 404 || resolveRes.status === 403;
          const msg = (body?.message ?? '') as string;
          const isDeactivated = isGone && (
            msg.toLowerCase().includes('deactivat') ||
            msg.toLowerCase().includes('suspend') ||
            msg.toLowerCase().includes('not found') ||
            resolveRes.status === 404
          );
          setErrorCode(isDeactivated ? 'ACCOUNT_DEACTIVATED' : 'REDIRECT_AUTH_RESOLVE_FAILED');
          return;
        }

        const result = await resolveRes.json();

        setStatus(`Routing to ${result?.nextRoute}…`);

        if (result?.nextRoute?.startsWith('/')) {
          try {
            await carryGuestPreferencesToAccount(idToken);
          } catch (error) {
            console.warn('[guest-preferences] account transfer failed', error);
          }
          // signup_completed fires exactly once per sign-in:
          //   existing account → here, now (accountType 'existing').
          //   new account (routed into onboarding) → held, and fired by
          //     (onboarding)/name.tsx once the final L3Nam step completes
          //     (accountType 'new').
          // The backend sends bare routes ("/onboarding/name"), so compare the
          // normalized route; the old includes('(onboarding)') never matched.
          // Provider rides on OAuth `state`, which round-trips on the redirect
          // URL regardless of whether WebBrowser or Linking delivered it, so
          // method is deterministic on both paths. params.method kept as a
          // legacy fallback.
          // ":retry" (account-link retry) is stripped, so method stays
          // google / apple / amazon.
          const method =
            parseAuthState(params.state).method ??
            (params.method as string | undefined) ??
            'unknown';
          const attr = await getAttribution();
          const payload = {
            method,
            ...(attr ? { acquisitionType: attr.type, ...(attr.campaign ? { acquisitionCampaign: attr.campaign } : {}) } : {})
          };
          if (normalizeRoute(result.nextRoute).startsWith('/(onboarding)')) {
            await setPendingSignup(payload);
          } else {
            track('signup_completed', { ...payload, accountType: 'existing' });
          }
          if (attr) await clearAttribution();
          // Nav latch: enter the app at most once across instances.
          if (!navigatedIntoApp) {
            navigatedIntoApp = true;
            await landAfterAuth(router, result.nextRoute);
          }
        } else {
          setErrorCode('REDIRECT_INVALID_NEXT_ROUTE');
        }
      } catch (err: any) {
        // FIX B: a transient error (e.g. the second, racing exchange throwing)
        // shouldn't surface if the user already has a valid session.
        if (await resolveFromSession()) return;
        if (resolveUnavailable) {
          setErrorCode('AUTH_RESOLVE_UNAVAILABLE');
          return;
        }
        setErrorCode(`REDIRECT_UNEXPECTED_ERROR: ${err?.message}`);
      }
    };

    run();
  }, [params.code]);

  if (errorCode) {
    const isDeactivated = errorCode === 'ACCOUNT_DEACTIVATED';
    const isResolveUnavailable = errorCode === 'AUTH_RESOLVE_UNAVAILABLE';
    return (
      <View style={styles.errorContainer}>
        <Text style={styles.errorTitle}>
          {isDeactivated
            ? 'Account unavailable'
            : isResolveUnavailable
              ? 'We can’t reach the service right now.'
              : 'Hmm… something didn\'t go as expected.'}
        </Text>
        <Text style={styles.errorSubtitle}>
          {isDeactivated
            ? 'This account has been deactivated. Please contact support at support@betweencovers.app.'
            : isResolveUnavailable
              ? 'Your sign-in is saved. Check your connection and retry; you won’t need to sign in again.'
            : 'Please try signing in again.'}
        </Text>
        <TouchableOpacity
          style={styles.retryButton}
          onPress={() => router.replace(isResolveUnavailable
            ? '/(auth)/login?resolveUnavailable=1'
            : '/(auth)/login')}
        >
          <Text style={styles.retryButtonText}>
            {isDeactivated ? 'Back to Sign In' : isResolveUnavailable ? 'Retry Connection' : 'Try Again'}
          </Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Same look as the launch screen (app/index.tsx), plus a small spinner. */}
      <Image source={require('../../assets/splash.png')} style={styles.logo} contentFit="contain" />
      <ActivityIndicator size="small" color={SPINNER_COLOR} style={styles.spinner} />
    </View>
  );
}

// Dark navy: stands out clearly on the launch pink.
const SPINNER_COLOR = '#0F2A48';

const styles = StyleSheet.create({
  // Matches the launch screen (app/index.tsx).
  container: {
    flex: 1,
    backgroundColor: '#E7AEB7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logo: {
    width: '80%',
    height: '80%',
  },
  spinner: {
    marginTop: -24,
  },
  errorContainer: {
    flex: 1,
    backgroundColor: '#000',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 12,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#fff',
    textAlign: 'center',
  },
  errorSubtitle: {
    fontSize: 14,
    color: '#d1d5db',
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 24,
    paddingHorizontal: 28,
    paddingVertical: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#6b7280',
  },
  retryButtonText: {
    fontSize: 14,
    color: '#d1d5db',
    fontWeight: '600',
  },
});