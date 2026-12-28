import { useEffect, useRef, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, ScrollView,
  StyleSheet, ActivityIndicator, Alert, Switch, Linking, Platform,
} from 'react-native';
import FloatingBackButton, { FloatingBackSpot, useFloatingBackAnchor } from '../../../../components/FloatingBackButton';
import type { ScrollViewInstance } from 'react-native';
import * as Device from 'expo-device';
import { CaretDown } from '../../../../components/icons';
import OptionSheet from '../../../../components/profile/OptionSheet';
import { PF } from '../../../../lib/profileTheme';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { apiGet, apiPatch, apiPost, ApiError } from '../../../../lib/api';
import {
  COUNTRIES, phoneTimeZone, zoneForCountry, zoneLabel, zonesFor, type Country,
} from '../../../../lib/countryTimeZones';
import { signOut } from '../../../../lib/signout';
import { spacing, radius, colors } from '../../../../lib/theme';
import { ChurnFeedbackModal } from '../../../../components/ChurnFeedbackModal';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';

// My Escape: the Home background. "Monthly theme" (escapeMode THEME, the
// default when missing; the server shows that month's theme image) or
// "Choose my own" (escapeMode CUSTOM + one of the readingLocation keys below,
// same keys as before with new labels). Switching back to the theme keeps
// readingLocation for next time.
type EscapeMode = 'THEME' | 'CUSTOM';
const ESCAPES = [
  { value: 'SOFA', label: 'Cozy on the sofa' },
  { value: 'FIREPLACE', label: 'By the fireplace' },
  { value: 'OUTSIDE', label: 'Warm evenings outdoors' },
  { value: 'BEACH', label: 'By the ocean' },
  { value: 'NOOK', label: 'My cozy reading nook' },
  { value: 'CAFE', label: 'At a café' },
  { value: 'BED', label: 'Snuggled in bed' },
] as const;

// Saves one part of the form. A 400/422 means the server won't take the value,
// so trying again won't help; anything else might be the connection.
type SaveResult = 'saved' | 'rejected' | 'failed';
async function savePart(fields: Record<string, unknown>): Promise<SaveResult> {
  try {
    await apiPatch('/profile', fields);
    return 'saved';
  } catch (err) {
    return err instanceof ApiError && (err.status === 400 || err.status === 422) ? 'rejected' : 'failed';
  }
}

// The store this copy of the app bills through, for the Delete note.
function subscriptionStore(): { name: string; url: string } {
  if (Platform.OS === 'ios') {
    return { name: 'App Store', url: 'https://apps.apple.com/account/subscriptions' };
  }
  if (Device.manufacturer === 'Amazon') {
    return { name: 'Amazon Appstore', url: 'https://www.amazon.com/gp/mas/your-account/myapps/yoursubscriptions' };
  }
  return { name: 'Google Play', url: 'https://play.google.com/store/account/subscriptions?package=com.betweencovers.app' };
}

function SectionCard({ title, children, danger }: {
  title: string; children: React.ReactNode; danger?: boolean;
}) {
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.cardHeaderLine} />
        <Text style={[styles.cardHeaderTitle, danger && styles.cardHeaderTitleDanger]}>{title}</Text>
        <View style={styles.cardHeaderLine} />
      </View>
      <View style={styles.cardContent}>{children}</View>
    </View>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {children}
    </View>
  );
}

export default function AccountSettingsScreen() {
  const router = useRouter();
  // Back stays on screen while the page scrolls; pinned where the header's spot is.
  const backAnchor = useFloatingBackAnchor();
  const insets = useSafeAreaInsets();

  const [displayName, setDisplayName] = useState('');
  const [birthdate, setBirthdate] = useState('');
  const [email, setEmail] = useState('');
  const [timeZone, setTimeZone] = useState(() => phoneTimeZone() ?? '');
  const [timeZoneMode, setTimeZoneMode] = useState<'AUTO' | 'MANUAL'>('AUTO');
  const [country, setCountry] = useState<Country>('US');
  const [countryMenuOpen, setCountryMenuOpen] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingNotifications, setSavingNotifications] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [notifStatus, setNotifStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  // Reply pushes (lounge_reply). Independent of notificationsEnabled, which
  // the backend doesn't apply to replies. Defaults on.
  const [replyNotificationsEnabled, setReplyNotificationsEnabled] = useState(true);
  const [savingReplyNotifications, setSavingReplyNotifications] = useState(false);
  const [replyNotifStatus, setReplyNotifStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [escape, setEscape] = useState<string | null>(null);
  const [escapeMode, setEscapeMode] = useState<EscapeMode>('THEME');
  const [escapeStatus, setEscapeStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  // Home's My Escape button opens this screen with ?section=escape: scroll to the card.
  const params = useLocalSearchParams<{ section?: string }>();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const [contentY, setContentY] = useState<number | null>(null);
  const [escapeY, setEscapeY] = useState<number | null>(null);
  const [savingBiometric, setSavingBiometric] = useState(false);
  const [biometricStatus, setBiometricStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [deactivating, setDeactivating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [churnModalVisible, setChurnModalVisible] = useState(false);
  const [churnAction, setChurnAction] = useState<'deactivate' | 'delete'>('deactivate');
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [biometricLabel, setBiometricLabel] = useState('Biometric');
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricReady, setBiometricReady] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const data = await apiGet('/profile');
        setDisplayName(data.displayName ?? '');
        setEmail(data.email ?? '');
        setBirthdate(data.birthdate ?? '');
        // Nothing saved: the phone's zone.
        setTimeZone(data.timeZone || (phoneTimeZone() ?? ''));
        setTimeZoneMode(data.timeZoneMode ?? 'AUTO');
        setCountry(data.country ?? 'US');
        setNotificationsEnabled(data.notificationsEnabled ?? false);
        setReplyNotificationsEnabled(data.replyNotificationsEnabled ?? true);
        setEscape(data.readingLocation ?? null);
        setEscapeMode(data.escapeMode === 'CUSTOM' ? 'CUSTOM' : 'THEME');
      } catch {
        setLoadFailed(true);
      }
    };
    load();
  }, []);

  useEffect(() => {
    let mounted = true;
    async function loadBiometric() {
      try {
        const compatible = await LocalAuthentication.hasHardwareAsync();
        const enrolled = await LocalAuthentication.isEnrolledAsync();
        const available = compatible && enrolled;
        // "Face ID" / "Touch ID" whenever the phone has that sensor (even
        // before it's set up, so the helper names it); "Biometric" otherwise.
        let label = 'Biometric';
        if (compatible) {
          const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
          const face = types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION);
          const finger = types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT);
          // Apple's names on iOS only; Android says "Fingerprint".
          if (Platform.OS === 'ios') {
            if (face) label = 'Face ID';
            else if (finger) label = 'Touch ID';
          } else if (finger) {
            label = 'Fingerprint';
          }
        }
        const stored = await SecureStore.getItemAsync('bc_biometric_enabled');
        if (mounted) {
          setBiometricAvailable(available);
          setBiometricLabel(label);
          setBiometricEnabled(stored === 'true');
          setBiometricReady(true);
        }
      } catch {
        if (mounted) setBiometricReady(true);
      }
    }
    loadBiometric();
    return () => { mounted = false; };
  }, []);

  const handleBiometricToggle = async (v: boolean) => {
    await Haptics.selectionAsync();
    setBiometricEnabled(v); // optimistic UI update
    setSavingBiometric(true);
    setBiometricStatus('saving');

    try {
      // Persist the preference to the user record FIRST.
      await apiPatch('/profile', { biometricPreferred: v });

      await SecureStore.setItemAsync('bc_biometric_enabled', v ? 'true' : 'false');

      setBiometricStatus('saved');
      setTimeout(() => setBiometricStatus('idle'), 2000);
    } catch {
      // Rollback the toggle visually; don't wipe tokens (user is still signed in)
      setBiometricEnabled(!v);
      setBiometricStatus('error');
      setTimeout(() => setBiometricStatus('idle'), 3000);
    } finally {
      setSavingBiometric(false);
    }
  };

  const saveChanges = async () => {
    if (loadFailed) return;
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setSaving(true);
    setSaveStatus('saving');
    setSaveError(null);
    // Automatic follows the phone, wherever it is now.
    const zone = timeZoneMode === 'AUTO' ? phoneTimeZone() ?? timeZone : timeZone;
    if (zone !== timeZone) setTimeZone(zone);

    // Saved in parts, one after another, so a country or time zone the server
    // won't take can't stop the rest from saving. The form keeps every choice.
    const parts: { name: string; result: SaveResult }[] = [];
    const save = async (name: string, fields: Record<string, unknown>) => {
      parts.push({ name, result: await savePart(fields) });
    };
    await save('name and birthday', {
      displayName,
      birthdate: birthdate.length === 5 ? birthdate : undefined,
    });
    await save('country', { country });
    await save('time zone', { timeZone: zone || undefined, timeZoneMode });
    setSaving(false);

    const names = (list: typeof parts) => list.map((p) => p.name).join(' or ');
    const rejected = parts.filter((p) => p.result === 'rejected');
    const failed = parts.filter((p) => p.result === 'failed');
    if (!rejected.length && !failed.length) {
      setSaveStatus('saved');
      setTimeout(() => setSaveStatus((s) => (s === 'saved' ? 'idle' : s)), 2000);
      return;
    }
    // Stays up until the next save, so there's time to read it.
    const lines: string[] = [];
    if (rejected.length) lines.push(`We couldn't accept your ${names(rejected)}. Please choose or enter something else.`);
    if (failed.length) lines.push(`We couldn't save your ${names(failed)} just now. Please try again.`);
    if (parts.some((p) => p.result === 'saved')) lines.push('Your other changes were saved.');
    setSaveError(lines.join(' '));
    setSaveStatus('error');
  };

  // By hand, the zone goes with the country; Automatic keeps the phone's.
  const pickCountry = (next: Country) => {
    setCountry(next);
    if (timeZoneMode === 'MANUAL') setTimeZone(zoneForCountry(next, timeZone));
  };

  // The country's zones, plus the current one while it isn't among them (a
  // zone saved before this list, say), so it's never hidden or lost.
  const countryZones = zonesFor(country);
  const zoneOptions = !timeZone || countryZones.some((z) => z.value === timeZone)
    ? countryZones
    : [{ value: timeZone, label: zoneLabel(timeZone) }, ...countryZones];
  // A saved country this version doesn't list shows as its code.
  const countryLabel = COUNTRIES.find((c) => c.value === country)?.label ?? country;

  useEffect(() => {
    if (params.section !== 'escape' || contentY == null || escapeY == null) return;
    scrollRef.current?.scrollTo({ y: Math.max(0, contentY + escapeY - 12), animated: true });
  }, [params.section, contentY, escapeY]);

  // Saved right away, like Notifications; a failure puts everything back.
  const saveEscape = async (next: { escapeMode: EscapeMode; readingLocation?: string }) => {
    const before = { mode: escapeMode, location: escape };
    setEscapeMode(next.escapeMode);
    if (next.readingLocation) setEscape(next.readingLocation);
    setEscapeStatus('saving');
    try {
      await apiPatch('/profile', next);
      setEscapeStatus('saved');
      setTimeout(() => setEscapeStatus('idle'), 2000);
    } catch {
      setEscapeMode(before.mode);
      setEscape(before.location);
      setEscapeStatus('error');
      setTimeout(() => setEscapeStatus('idle'), 3000);
    }
  };
  // Back to the monthly theme; readingLocation isn't sent, so it's kept.
  const pickTheme = () => {
    if (escapeMode === 'THEME') return;
    Haptics.selectionAsync();
    saveEscape({ escapeMode: 'THEME' });
  };
  // A saved location comes back right away; otherwise just show the choices
  // (nothing is saved until one is picked).
  const pickOwn = () => {
    if (escapeMode === 'CUSTOM') return;
    Haptics.selectionAsync();
    if (escape) saveEscape({ escapeMode: 'CUSTOM', readingLocation: escape });
    else setEscapeMode('CUSTOM');
  };
  const pickLocation = (value: string) => {
    if (value === escape && escapeMode === 'CUSTOM') return;
    Haptics.selectionAsync();
    saveEscape({ escapeMode: 'CUSTOM', readingLocation: value });
  };

  const handleNotificationToggle = async (v: boolean) => {
    await Haptics.selectionAsync();
    setNotificationsEnabled(v);
    setSavingNotifications(true);
    setNotifStatus('saving');
    try {
      await apiPatch('/profile', { notificationsEnabled: v });
      setNotifStatus('saved');
      setTimeout(() => setNotifStatus('idle'), 2000);
    } catch {
      setNotificationsEnabled(!v);
      setNotifStatus('error');
      setTimeout(() => setNotifStatus('idle'), 3000);
    } finally {
      setSavingNotifications(false);
    }
  };

  const handleReplyNotificationToggle = async (v: boolean) => {
    await Haptics.selectionAsync();
    setReplyNotificationsEnabled(v);
    setSavingReplyNotifications(true);
    setReplyNotifStatus('saving');
    try {
      await apiPatch('/profile', { replyNotificationsEnabled: v });
      setReplyNotifStatus('saved');
      setTimeout(() => setReplyNotifStatus('idle'), 2000);
    } catch {
      setReplyNotificationsEnabled(!v);
      setReplyNotifStatus('error');
      setTimeout(() => setReplyNotifStatus('idle'), 3000);
    } finally {
      setSavingReplyNotifications(false);
    }
  };

  const openDeactivateChurnModal = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    setChurnAction('deactivate');
    setChurnModalVisible(true);
  };

  const confirmDeactivateAccount = () => {
    Alert.alert(
      'Deactivate Account',
      'Are you sure you want to deactivate your account? You can reactivate it later by signing back in.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Deactivate', style: 'destructive',
          onPress: async () => {
            setDeactivating(true);
            try {
              await apiPost('/account/deactivate', {});
            } catch {
              setDeactivating(false);
              Alert.alert("Couldn't deactivate your account", 'Nothing was changed. Please check your connection and try again.');
              return;
            }
            try {
              await signOut({ force: true });
              router.replace('/(auth)/login' as any);
            } finally {
              setDeactivating(false);
            }
          },
        },
      ]
    );
  };

  const openDeleteChurnModal = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    setChurnAction('delete');
    setChurnModalVisible(true);
  };

  const confirmDeleteAccount = () => {
    Alert.alert(
      'Delete Account',
      "Your account closes right away. You have 30 days to email privacy@betweencovers.app if you change your mind. After that, your information is erased. Your Lounge posts stay, shown as 'Former member'.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Permanently', style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            try {
              await apiPost('/account/delete', {});
            } catch {
              setDeleting(false);
              Alert.alert("Couldn't delete your account", 'Nothing was changed. Please check your connection and try again.');
              return;
            }
            try {
              await signOut({ force: true });
              router.replace('/(auth)/login' as any);
            } finally {
              setDeleting(false);
            }
          },
        },
      ]
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <FloatingBackButton anchor={backAnchor} fallbackHref="/(tabs)/profile" />
      <ScrollView ref={scrollRef} showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>

        {/* HEADER */}
        <View style={styles.header}>
          <View style={styles.headerRow}>
            <FloatingBackSpot anchor={backAnchor} />
            <Text
              style={styles.title}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
            >
              Account & Settings
            </Text>
          </View>
          <View style={styles.titleDivider} />
        </View>
        <View style={styles.curve} />

        <View style={styles.content} onLayout={(e) => setContentY(e.nativeEvent.layout.y)}>

          {/* ACCOUNT INFORMATION */}
          <SectionCard title="Account Information">
            <Field label="Display Name">
              <TextInput
                value={displayName}
                onChangeText={setDisplayName}
                style={styles.input}
                editable={!loadFailed}
              />
            </Field>
            <Field label="Email Address">
              <TextInput value={email} style={[styles.input, styles.inputDisabled]} editable={false} />
            </Field>
            <Field label="Birthday (MM/DD)">
              <TextInput
                value={birthdate}
                onChangeText={(v) => {
                  let val = v.replace(/[^\d]/g, '');
                  if (val.length >= 3) val = val.slice(0, 2) + '/' + val.slice(2, 4);
                  setBirthdate(val.slice(0, 5));
                }}
                placeholder="MM/DD"
                placeholderTextColor={PF.placeholder}
                maxLength={5}
                style={styles.input}
                editable={!loadFailed}
                keyboardType="numeric"
              />
            </Field>
            <Field label="Country">
              {/* One compact row; the choices open in a small menu. */}
              <TouchableOpacity
                style={[styles.select, loadFailed && styles.selectDisabled]}
                onPress={() => setCountryMenuOpen(true)}
                disabled={loadFailed}
                accessibilityRole="button"
                accessibilityLabel={`Country: ${countryLabel}. Tap to change`}
              >
                <Text style={styles.selectText}>{countryLabel}</Text>
                <CaretDown size={16} color={PF.icon} />
              </TouchableOpacity>
            </Field>
            <TouchableOpacity
              style={[styles.saveButton, (saving || loadFailed) && styles.saveButtonDisabled]}
              onPress={saveChanges}
              disabled={saving || loadFailed}
            >
              <Text style={styles.saveButtonText}>{saving ? 'Saving…' : 'Save Changes'}</Text>
            </TouchableOpacity>
            {saveStatus === 'saved' && <Text style={[styles.notifStatusText, { color: PF.success, textAlign: 'center' }]}>Saved ✓</Text>}
            {saveStatus === 'error' && saveError && <Text accessibilityRole="alert" style={[styles.saveError, { color: PF.accent }]}>{saveError}</Text>}
          </SectionCard>

          {/* MY ESCAPE */}
          <View onLayout={(e) => setEscapeY(e.nativeEvent.layout.y)}>
            <SectionCard title="My Escape">
              <Text style={styles.escapeIntro}>Set the scene for your escape. Choose the monthly theme or a favorite reading atmosphere.</Text>
              <View style={styles.segment} accessibilityRole="radiogroup">
                {([['THEME', 'Monthly theme', pickTheme], ['CUSTOM', 'Choose my own', pickOwn]] as const).map(([mode, label, onPress]) => (
                  <TouchableOpacity
                    key={mode}
                    style={[styles.segmentOption, escapeMode === mode && styles.segmentOptionActive]}
                    onPress={onPress}
                    disabled={loadFailed}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: escapeMode === mode }}
                  >
                    <Text style={[styles.segmentText, escapeMode === mode && styles.segmentTextActive]}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {escapeMode === 'CUSTOM' && (
              <View style={styles.tzOptions}>
                {ESCAPES.map((e) => {
                  const active = escape === e.value;
                  return (
                    <TouchableOpacity
                      key={e.value}
                      style={[styles.tzOption, active && styles.tzOptionSelected]}
                      onPress={() => pickLocation(e.value)}
                      disabled={loadFailed}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <Text style={[styles.tzOptionText, active && styles.tzOptionTextSelected]}>{e.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              )}
              {escapeStatus === 'saving' && <Text style={styles.notifStatusText}>Saving…</Text>}
              {escapeStatus === 'saved' && <Text style={[styles.notifStatusText, { color: PF.success }]}>Saved ✓</Text>}
              {escapeStatus === 'error' && <Text style={[styles.notifStatusText, { color: PF.accent }]}>Failed to save</Text>}
            </SectionCard>
          </View>

          {/* TIME ZONE */}
          <SectionCard title="Time Zone">
            <View style={styles.toggleRow}>
              <Text style={styles.toggleLabel}>Automatic Time Zone</Text>
              <Switch
                value={timeZoneMode === 'AUTO'}
                onValueChange={(v) => {
                  setTimeZoneMode(v ? 'AUTO' : 'MANUAL');
                  setTimeZone(v ? phoneTimeZone() ?? timeZone : zoneForCountry(country, timeZone));
                }}
                trackColor={{ false: PF.switchOff, true: PF.accent }}
                thumbColor="#fff"
              />
            </View>
            {/* Zone chips only when Automatic is off. */}
            {timeZoneMode === 'MANUAL' && (
            <Field label="Select Time Zone">
              <View style={styles.tzOptions}>
                {zoneOptions.map((tz) => (
                  <TouchableOpacity
                    key={tz.value}
                    style={[styles.tzOption, timeZone === tz.value && styles.tzOptionSelected]}
                    onPress={() => setTimeZone(tz.value)}
                  >
                    <Text style={[styles.tzOptionText, timeZone === tz.value && styles.tzOptionTextSelected]}>
                      {tz.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </Field>
            )}
          </SectionCard>

          {/* NOTIFICATIONS */}
          <SectionCard title="Notifications">
            <View style={styles.toggleRow}>
              <View>
                <Text style={styles.toggleLabel}>Receive messages from Iris</Text>
                {notifStatus === 'saving' && <Text style={styles.notifStatusText}>Saving…</Text>}
                {notifStatus === 'saved' && <Text style={[styles.notifStatusText, { color: PF.success }]}>Saved ✓</Text>}
                {notifStatus === 'error' && <Text style={[styles.notifStatusText, { color: PF.accent }]}>Failed to save</Text>}
              </View>
              <Switch
                value={notificationsEnabled}
                onValueChange={handleNotificationToggle}
                disabled={savingNotifications}
                trackColor={{ false: PF.switchOff, true: PF.accent }}
                thumbColor="#fff"
              />
            </View>
            <View style={[styles.toggleRow, styles.toggleRowSpaced]}>
              <View style={styles.biometricLabelWrap}>
                <Text style={styles.toggleLabel}>Replies to My Comments</Text>
                <Text style={styles.biometricHelper}>Get notified when someone replies directly to your comment, including Iris.</Text>
                {replyNotifStatus === 'saving' && <Text style={styles.notifStatusText}>Saving…</Text>}
                {replyNotifStatus === 'saved' && <Text style={[styles.notifStatusText, { color: PF.success }]}>Saved ✓</Text>}
                {replyNotifStatus === 'error' && <Text style={[styles.notifStatusText, { color: PF.accent }]}>Failed to save</Text>}
              </View>
              <Switch
                value={replyNotificationsEnabled}
                onValueChange={handleReplyNotificationToggle}
                disabled={savingReplyNotifications}
                trackColor={{ false: PF.switchOff, true: PF.accent }}
                thumbColor="#fff"
              />
            </View>
          </SectionCard>

          {/* SECURITY */}
          <SectionCard title="Security">
            <View style={styles.toggleRow}>
              <View style={styles.biometricLabelWrap}>
                <Text style={styles.toggleLabel}>Sign in with {biometricLabel}</Text>
                {!biometricAvailable && biometricReady && (
                  <Text style={styles.biometricHelper}>Set up {biometricLabel} in your device settings to use this feature.</Text>
                )}
                {biometricStatus === 'saving' && <Text style={styles.notifStatusText}>Saving…</Text>}
                {biometricStatus === 'saved' && <Text style={[styles.notifStatusText, { color: PF.success }]}>Saved ✓</Text>}
                {biometricStatus === 'error' && <Text style={[styles.notifStatusText, { color: PF.accent }]}>Failed to save</Text>}
              </View>
              <Switch
                value={biometricEnabled}
                onValueChange={handleBiometricToggle}
                disabled={!biometricAvailable || !biometricReady || savingBiometric}
                trackColor={{ false: PF.switchOff, true: PF.accent }}
                thumbColor="#fff"
              />
            </View>
          </SectionCard>

          {/* DANGER ZONE */}
          <SectionCard title="Danger Zone" danger>
            <TouchableOpacity
              style={styles.deactivateButton}
              onPress={openDeactivateChurnModal}
              disabled={deactivating || loadFailed}
            >
              <Text style={styles.deactivateButtonText}>
                {deactivating ? 'Deactivating…' : 'Deactivate Account'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.deleteButton}
              onPress={openDeleteChurnModal}
              disabled={deleting || loadFailed}
            >
              <Text style={styles.deleteButtonText}>
                {deleting ? 'Deleting…' : 'Permanently Delete Account'}
              </Text>
            </TouchableOpacity>
            <Text style={styles.subscriptionNote}>
              Deleting your account doesn't cancel your {subscriptionStore().name} subscription.{' '}
              <Text
                style={styles.subscriptionLink}
                onPress={() => Linking.openURL(subscriptionStore().url).catch(() => {})}
                accessibilityRole="link"
              >
                Manage subscription
              </Text>
            </Text>
          </SectionCard>

        </View>

        <View style={{ height: spacing.xl }} />
      </ScrollView>

      <OptionSheet
        visible={countryMenuOpen}
        title="Country"
        options={COUNTRIES}
        selected={country}
        onSelect={pickCountry}
        onClose={() => setCountryMenuOpen(false)}
      />

      <ChurnFeedbackModal
        visible={churnModalVisible}
        action={churnAction}
        onClose={() => setChurnModalVisible(false)}
        onContinue={() => {
          setChurnModalVisible(false);
          if (churnAction === 'deactivate') {
            confirmDeactivateAccount();
          } else {
            confirmDeleteAccount();
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: PF.page },
  scrollContent: { paddingBottom: spacing.xl },
  header: { backgroundColor: PF.header, padding: spacing.lg, paddingTop: spacing.md },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: 8 },
  backButton: { padding: 2, flexShrink: 0 },
  // flex:1 bounds the title to the remaining row width so it can shrink-to-fit
  // instead of overflowing/clipping on Android. No fixed lineHeight: it isn't
  // multiplied by the device fontScale, so a fixed value clips glyphs vertically
  // when the system font is enlarged. adjustsFontSizeToFit keeps the rendered
  // size within bounds on both axes.
  title: { flex: 1, fontSize: 34, fontFamily: 'Cormorant_700Bold_Italic', color: PF.text },
  titleDivider: { width: 40, height: 1, backgroundColor: PF.accent, marginTop: 4 },
  curve: { height: 20, backgroundColor: PF.page, borderTopLeftRadius: 999, borderTopRightRadius: 999, marginTop: -20 },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  card: { backgroundColor: PF.card, borderRadius: 20, padding: spacing.lg, marginBottom: spacing.md, shadowColor: '#0F2A48', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 12, elevation: 2, borderWidth: 1, borderColor: PF.border },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: spacing.lg },
  cardHeaderLine: { flex: 1, height: 1, backgroundColor: PF.border },
  cardHeaderTitle: { fontSize: 9, fontFamily: 'Lato_700Bold', letterSpacing: 1.6, textTransform: 'uppercase', color: PF.label },
  cardHeaderTitleDanger: { color: PF.accent },
  cardContent: { gap: spacing.md },
  field: { gap: 6 },
  fieldLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', color: PF.label },
  input: { height: 46, borderRadius: 10, borderWidth: 1, borderColor: PF.inputBorder, backgroundColor: '#FFFFFF', paddingHorizontal: 14, fontSize: 14, color: PF.text },
  inputDisabled: { backgroundColor: PF.readOnly, color: PF.label },
  select: { height: 46, borderRadius: 10, borderWidth: 1, borderColor: PF.inputBorder, backgroundColor: '#FFFFFF', paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  selectDisabled: { backgroundColor: PF.readOnly },
  selectText: { fontSize: 14, color: PF.text },
  saveButton: { height: 48, borderRadius: 12, backgroundColor: PF.text, alignItems: 'center', justifyContent: 'center' },
  saveButtonDisabled: { backgroundColor: PF.pill },
  saveButtonText: { fontSize: 13, fontWeight: '700', color: '#fff', letterSpacing: 0.8, textTransform: 'uppercase' },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  toggleRowSpaced: { marginTop: spacing.md },
  toggleLabel: { fontSize: 13, color: PF.text },
  notifStatusText: { fontSize: 11, color: PF.label, marginTop: 2 },
  saveError: { fontSize: 13, lineHeight: 18, marginTop: 2, textAlign: 'center' },
  tzOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tzOption: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: PF.inputBorder, backgroundColor: '#FFFFFF' },
  tzOptionSelected: { backgroundColor: PF.accent, borderColor: PF.accent },
  tzOptionText: { fontSize: 12, color: PF.text },
  tzOptionTextSelected: { color: '#fff', fontWeight: '600' },
  biometricLabelWrap: { flex: 1, marginRight: spacing.md },
  biometricHelper: { fontSize: 11, color: PF.secondary, marginTop: 4, lineHeight: 15 },
  deactivateButton: { height: 44, borderRadius: 10, borderWidth: 1, borderColor: PF.inputBorder, alignItems: 'center', justifyContent: 'center' },
  deactivateButtonText: { fontSize: 13, color: PF.secondary },
  deleteButton: { height: 44, borderRadius: 10, borderWidth: 1, borderColor: PF.accent, alignItems: 'center', justifyContent: 'center' },
  deleteButtonText: { fontSize: 13, fontWeight: '700', color: PF.accent },
  escapeIntro: { fontSize: 13, lineHeight: 19, color: PF.secondary },
  // "Monthly theme" | "Choose my own": the chosen side in the accent (white text 5.8:1).
  segment: { flexDirection: 'row', borderRadius: 999, borderWidth: 1, borderColor: PF.inputBorder, padding: 2, backgroundColor: '#FFFFFF' },
  segmentOption: { flex: 1, height: 36, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  segmentOptionActive: { backgroundColor: PF.accent },
  segmentText: { fontSize: 13, color: PF.text },
  segmentTextActive: { color: '#FFFFFF', fontWeight: '700' },
  subscriptionNote: { fontSize: 12, lineHeight: 17, color: PF.secondary, textAlign: 'center' },
  subscriptionLink: { color: PF.text, fontWeight: '700', textDecorationLine: 'underline' },
});
