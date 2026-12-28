import { useCallback, useState } from 'react';
import { apiPost } from '../../lib/api';
import { normalizeRoute } from '../../lib/routes';
import { AGE_STATEMENT, recordSelfAttested } from '../../lib/ageCheck';
import { isAgeConfirmed } from '../../lib/guest';
import { signOut } from '../../lib/signout';
import { AI_COMPANION_NOTE } from '../../lib/irisAiNotice';
import type { PolicyDoc } from '../../lib/policyDocs';
import { useOpenedPolicies } from '../../components/onboarding/useOpenedPolicies';
import { Alert, BackHandler, View, Text, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { useFocusEffect, useRouter, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Constants from 'expo-constants';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { spacing, radius, colors } from '../../lib/theme';


const POLICIES: { label: string; doc: PolicyDoc; icon: string }[] = [
  { label: 'Terms of Use', doc: 'terms-of-use', icon: '📄' },
  { label: 'Privacy Policy', doc: 'privacy-policy', icon: '🔒' },
  { label: 'Community Guidelines', doc: 'community-guidelines', icon: '👥' },
  { label: 'Reporting & Enforcement', doc: 'reporting-enforcement', icon: '🛡️' },
];

function CheckRow({ label, checked, disabled = false, disabledReason, onToggle }: {
  label: string; checked: boolean; disabled?: boolean; disabledReason?: string; onToggle: () => void;
}) {
  return (
    <TouchableOpacity
      style={styles.checkboxRow}
      onPress={() => {
        Haptics.selectionAsync();
        onToggle();
      }}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      // In the label, not a hint: screen readers let people turn hints off.
      accessibilityLabel={disabled && disabledReason ? `${label}. ${disabledReason}` : label}
    >
      <View style={[styles.checkbox, checked && styles.checkboxChecked, disabled && styles.checkboxDisabled]}>
        {checked && <Text style={styles.checkmark}>✓</Text>}
      </View>
      <Text style={[styles.checkboxLabel, disabled && styles.checkboxLabelDisabled]}>{label}</Text>
    </TouchableOpacity>
  );
}

export default function AcceptanceScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ mode?: string }>();

  // mode: "onboarding" (default) | "reaccept" — set by authResolve when policy version changes
  const isReaccept = params.mode === 'reaccept';

  // Kept on the phone across restarts; the checkboxes below never are.
  const { opened: openedDocs, markOpened, clearOpened } = useOpenedPolicies(isReaccept ? 'reaccept' : 'onboarding');
  const [accepted, setAccepted] = useState(false);
  // Never pre-checked: each reader confirms their own age.
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Android Back leaves the app instead of showing what's underneath (guest
  // Home, or an earlier Welcome). Only while this page is showing, so Back
  // from a policy still returns here. iPhone: the swipe is off for this page
  // in app/_layout.tsx.
  useFocusEffect(useCallback(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      BackHandler.exitApp();
      return true;
    });
    return () => sub.remove();
  }, []));

  // The way out for someone who doesn't want to accept. Same steps as Log Out
  // in Profile; the login screen offers "Continue as guest".
  const handleSignOut = () => {
    Alert.alert('Sign out?', 'You can sign back in anytime.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out', style: 'destructive',
        onPress: async () => {
          setSigningOut(true);
          await clearOpened();
          await signOut({ force: true }).catch(() => {});
          router.replace('/(auth)/login' as any);
        },
      },
    ]);
  };

  const allDocsOpened = POLICIES.every((p) => openedDocs.has(p.doc));
  const canAccept = allDocsOpened;
  const canContinue = allDocsOpened && accepted && ageConfirmed;

  // Keep the answer on this install too, so the 18+ question isn't asked again.
  const rememberAge = async () => {
    if (!(await isAgeConfirmed())) await recordSelfAttested('adult').catch(() => {});
  };

  const handleContinue = async () => {
    if (!canContinue || submitting || signingOut) return;
    setSubmitting(true);
    setError(null);
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    try {
      if (isReaccept) {
        const res = await apiPost('/onboarding/submit', {
          step: 'L2Acc',
          mode: 'reaccept',
          appVersion: Constants.expoConfig?.version ?? 'unknown',
          ageConfirmed: true,
          ageStatement: AGE_STATEMENT,
        });
        await rememberAge();
        await clearOpened();
        if (res?.nextRoute?.startsWith('/')) {
          router.replace(normalizeRoute(res.nextRoute) as any);
        } else {
          router.replace('/home' as any);
        }
        return;
      }

      const res = await apiPost('/onboarding/submit', {
        step: 'L2Acc',
        appVersion: Constants.expoConfig?.version ?? 'unknown',
        ageConfirmed: true,
        ageStatement: AGE_STATEMENT,
      });
      // Acceptance is the second step (after Welcome). onboarding_completed
      // fires from the name + genres form, the final step.
      if (res?.nextRoute) {
        await rememberAge();
        await clearOpened();
        router.replace(normalizeRoute(res.nextRoute) as any);
        return;
      }
    } catch (err) {
      console.error('submit failed:', err);
    }
    setError("We couldn't save your answers just now. Please try again.");
    setSubmitting(false);
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>
          {isReaccept ? 'Our Policies Have Updated' : 'Before You Continue…'}
        </Text>
        <Text style={[styles.subtitle, !allDocsOpened && styles.subtitleWithMore]}>
          {isReaccept
            ? 'Please review and re-accept our updated policies to continue.'
            : 'Please review and accept our policies to proceed.'}
        </Text>
        {!allDocsOpened && (
          <Text style={styles.subtitle}>Open each one to unlock the checkbox.</Text>
        )}

        <View style={styles.card}>
          {POLICIES.map((p, i) => {
            const opened = openedDocs.has(p.doc);
            return (
              <View key={p.doc}>
                <TouchableOpacity
                  style={styles.policyRow}
                  onPress={() => {
                    markOpened(p.doc);
                    router.push(`/legal/document?doc=${p.doc}` as any);
                  }}
                >
                  <View style={styles.policyLeft}>
                    <Text style={styles.policyIcon}>{p.icon}</Text>
                    <Text style={[styles.policyLabel, opened && styles.policyLabelOpened]}>{p.label}</Text>
                  </View>
                  {opened
                    ? <Text style={styles.openedCheck}>✓</Text>
                    : <Text style={styles.chevron}>›</Text>
                  }
                </TouchableOpacity>
                {i < POLICIES.length - 1 && <View style={styles.divider} />}
              </View>
            );
          })}

          <View style={styles.divider} />

          <CheckRow
            label="I have read and accept all policies"
            checked={accepted}
            disabled={!canAccept}
            disabledReason="Not available yet. Open all four policies first."
            onToggle={() => setAccepted((v) => !v)}
          />
          <CheckRow
            label={AGE_STATEMENT}
            checked={ageConfirmed}
            onToggle={() => setAgeConfirmed((v) => !v)}
          />

          {/* Information only: not part of what the member agrees to above. */}
          <View style={[styles.divider, styles.aiNoteDivider]} />
          <Text style={styles.aiNote}>{AI_COMPANION_NOTE}</Text>
        </View>

        <TouchableOpacity
          style={[styles.continueButton, (!canContinue || submitting || signingOut) && styles.continueDisabled]}
          onPress={handleContinue}
          disabled={!canContinue || submitting || signingOut}
        >
          <Text style={styles.continueText}>
            {submitting ? 'Continuing…' : 'Continue'}
          </Text>
        </TouchableOpacity>

        {error && <Text style={styles.errorText} accessibilityRole="alert">{error}</Text>}

        <Text style={styles.policyNote}>
          By continuing, you agree to our policies. They can also be viewed anytime in your profile settings.
        </Text>

        <TouchableOpacity
          style={styles.signOut}
          onPress={handleSignOut}
          disabled={submitting || signingOut}
          accessibilityRole="button"
        >
          <Text style={styles.signOutText}>{signingOut ? 'Signing out…' : 'Sign out'}</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#A9C0D4',
  },
  scroll: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
  },
  title: {
    fontSize: 34,
    fontFamily: 'DancingScript_700Bold',
    color: '#0F2A48',
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  subtitle: {
    fontSize: 15,
    color: '#0F2A48',
    textAlign: 'center',
    marginBottom: spacing.xl,
    opacity: 0.8,
  },
  subtitleWithMore: { marginBottom: spacing.xs },
  card: {
    width: '100%',
    backgroundColor: '#fff',
    borderRadius: radius.xl,
    padding: spacing.md,
    marginBottom: spacing.xl,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  policyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
  },
  policyLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  policyIcon: { fontSize: 18 },
  policyLabel: {
    fontSize: 15,
    fontWeight: '500',
    color: '#0F2A48',
  },
  chevron: {
    fontSize: 20,
    color: '#0F2A48',
    opacity: 0.5,
  },
  divider: {
    height: 1,
    backgroundColor: '#F0E6E6',
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: spacing.md,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: '#B83255',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  checkboxChecked: {
    backgroundColor: '#B83255',
  },
  checkmark: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '700',
  },
  checkboxLabel: {
    flex: 1,
    fontSize: 14,
    color: '#0F2A48',
  },
  aiNoteDivider: { marginTop: spacing.md },
  aiNote: {
    marginTop: spacing.md,
    fontSize: 13,
    lineHeight: 19,
    color: '#0F2A48',
  },
  checkboxDisabled: {
    borderColor: '#D4C4C4',
    backgroundColor: '#F8F5F5',
  },
  checkboxLabelDisabled: {
    color: '#B8A8A8',
  },
  policyLabelOpened: {
    color: '#7A9AB0',
  },
  openedCheck: {
    fontSize: 15,
    color: '#B83255',
    fontWeight: '700',
  },
  continueButton: {
    width: '100%',
    height: 56,
    borderRadius: radius.full,
    backgroundColor: '#0F2A48',
    alignItems: 'center',
    justifyContent: 'center',
  },
  continueDisabled: {
    backgroundColor: '#D4C4C4',
  },
  continueText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  errorText: {
    marginTop: spacing.md,
    fontSize: 14,
    color: '#8A1F3D',
    fontWeight: '600',
    textAlign: 'center',
  },
  signOut: {
    marginTop: spacing.sm,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  signOutText: {
    fontSize: 14,
    color: '#0F2A48',
    textDecorationLine: 'underline',
  },
  policyNote: {
    marginTop: spacing.md,
    fontSize: 12,
    color: '#0F2A48',
    opacity: 0.7,
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: spacing.sm,
  },
});
