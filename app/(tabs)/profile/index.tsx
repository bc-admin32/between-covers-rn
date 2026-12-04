import { useEffect, useState } from 'react';
import {
  View, Text, TouchableOpacity, ScrollView,
  StyleSheet, ActivityIndicator, Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import * as Haptics from 'expo-haptics';
import { signOut } from '../../../lib/signout';
import { FeedbackModal } from '../../../components/FeedbackModal';
import { OptimizedImage } from '../../../components/OptimizedImage';
import type { Icon } from 'phosphor-react-native';
import { Camera, CaretRight, ChatCircleText, HeartStraight, Scales, SignOut, UserCircle } from '../../../components/icons';
import { PF } from '../../../lib/profileTheme';
import * as ImagePicker from 'expo-image-picker';
import { apiGet, apiPost, apiPatch } from '../../../lib/api';
import { readIdToken, tokenSubject } from '../../../lib/auth';
import { spacing, colors } from '../../../lib/theme';

const DEFAULT_PHOTO = 'https://cdn.betweencovers.app/default_profile_image.jpg';

const GENRE_LABELS: Record<string, string> = {
  CONTEMPORARY_ROMANCE: 'Contemporary',
  ROMANTIC_SUSPENSE: 'Romantic Suspense',
  FANTASY_ROMANCE: 'Fantasy Romance',
  PARANORMAL_ROMANCE: 'Paranormal',
  HISTORICAL_ROMANCE: 'Historical',
  DARK_ROMANCE: 'Dark Romance',
  SPICY_EROTIC_ROMANCE: 'Spicy / Erotic',
};

const SPICE_LABELS: Record<string, string> = {
  NONE: 'Clean & cozy',
  LIGHT: 'Keep it cute',
  WARM: 'A little kick',
  HOT: "We're day drinking",
  VERY_HOT: 'Absolutely unhinged',
};

const SPICE_GLYPHS: Record<string, string> = {
  NONE: '🫖',
  LIGHT: '😇',
  WARM: '🍹',
  HOT: '🥂',
  VERY_HOT: '🥵',
};

// ── Saved profile copy ──────────────────────────────────────────────────────
// Only the fields this screen shows (plus userId) are kept: small enough for
// SecureStore's 2048-byte guidance, and no email/birthdate on the phone. Also
// kept in memory, so reopening the tab in the same session is instant.
// signOut wipes bc_profile_cache (lib/signout USER_DATA_KEYS).
const PROFILE_CACHE_KEY = 'bc_profile_cache';
const PROFILE_CACHE_MAX_BYTES = 2048;

type SavedProfile = {
  userId: string;
  displayName?: string | null;
  photoUrl?: string | null;
  genres?: string[];
  spiceLevel?: string | null;
  recognition?: unknown;
};

let profileMemory: SavedProfile | null = null;

function trimProfile(p: any): SavedProfile | null {
  if (!p || typeof p.userId !== 'string' || !p.userId) return null;
  return {
    userId: p.userId,
    displayName: p.displayName ?? null,
    photoUrl: p.photoUrl ?? null,
    genres: Array.isArray(p.genres) ? p.genres : [],
    spiceLevel: p.spiceLevel ?? null,
    recognition: p.recognition ?? null,
  };
}

// UTF-8 byte length (emoji in a display name count as 4).
function utf8Bytes(s: string): number {
  return encodeURIComponent(s).replace(/%[0-9A-F]{2}/g, '_').length;
}

function rememberProfile(p: any): void {
  const trimmed = trimProfile(p);
  if (!trimmed) return;
  profileMemory = trimmed;
  const json = JSON.stringify(trimmed);
  if (utf8Bytes(json) > PROFILE_CACHE_MAX_BYTES) {
    // Too big for SecureStore: keep it in memory only, drop any older copy.
    SecureStore.deleteItemAsync(PROFILE_CACHE_KEY).catch(() => {});
    return;
  }
  SecureStore.setItemAsync(PROFILE_CACHE_KEY, json).catch(() => {});
}

// The saved copy, only if it belongs to the signed-in account; else null.
async function loadSavedProfile(): Promise<SavedProfile | null> {
  const token = await readIdToken().catch(() => null);
  const sub = token ? tokenSubject(token) : null;
  if (!sub) return null;
  if (profileMemory?.userId === sub) return profileMemory;
  try {
    const raw = await SecureStore.getItemAsync(PROFILE_CACHE_KEY);
    const saved = raw ? trimProfile(JSON.parse(raw)) : null;
    return saved?.userId === sub ? saved : null;
  } catch {
    return null;
  }
}

function MenuRow({ icon: RowIcon, label, onPress, danger }: {
  icon: Icon; label: string; onPress: () => void; danger?: boolean;
}) {
  return (
    <TouchableOpacity style={styles.menuRow} onPress={onPress}>
      <View style={styles.menuRowLeft}>
        <RowIcon size={20} weight="regular" color={danger ? PF.accent : PF.icon} />
        <Text style={[styles.menuRowLabel, danger && styles.menuRowLabelDanger]}>{label}</Text>
      </View>
      <CaretRight size={14} weight="regular" color={danger ? PF.accent : PF.icon} />
    </TouchableOpacity>
  );
}

export default function ProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  // Show the saved copy right away, then refresh from /profile. The copy is
  // only used when its userId matches the signed-in account (token sub), so a
  // sign-out + sign-in as someone else can't flash the previous user's
  // photo/name/genres (signOut also wipes bc_profile_cache).
  useEffect(() => {
    let cancelled = false;
    let gotFresh = false;
    loadSavedProfile().then((saved) => {
      if (cancelled || gotFresh || !saved) return;
      setUser(saved);
      setLoading(false);
    });
    const load = async () => {
      try {
        const result = await apiGet<any>('/profile');
        gotFresh = true;
        rememberProfile(result);
        if (!cancelled) setUser(result);
      } catch {} finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, []);

  const uploadPhoto = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      if (result.canceled) return;

      const asset = result.assets[0];
      setUploading(true);

      const contentType = asset.mimeType ?? 'image/jpeg';

      // Step 1 — request presigned upload URL (matches web: PATCH /profile)
      const { uploadUrl, fileKey } = await apiPatch<{ uploadUrl: string; fileKey: string }>(
        '/profile',
        { action: 'REQUEST_PHOTO_UPLOAD', contentType }
      );

      // Step 2 — read file as blob via XHR (reliable for local URIs on RN)
      const blob = await new Promise<Blob>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.onload = () => resolve(xhr.response);
        xhr.onerror = () => reject(new Error('Failed to read image file'));
        xhr.responseType = 'blob';
        xhr.open('GET', asset.uri, true);
        xhr.send();
      });

      // Step 3 — PUT directly to S3
      const uploadRes = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': contentType },
        body: blob,
      });

      if (!uploadRes.ok) throw new Error(`S3 upload failed: ${uploadRes.status}`);

      // Step 4 — confirm upload (matches web: PATCH /profile with fileKey)
      const confirmRes = await apiPatch<{ photoUrl: string }>(
        '/profile',
        { fileKey }
      );

      setUser((prev: any) => prev ? { ...prev, photoUrl: confirmRes.photoUrl } : prev);
      if (user) rememberProfile({ ...user, photoUrl: confirmRes.photoUrl });
    } catch {
      Alert.alert('Upload Failed', 'Could not update your photo. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  const handlePhotoUpload = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await uploadPhoto();
  };

  const handleLogout = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Alert.alert('Log Out', 'Are you sure you want to log out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log Out', style: 'destructive',
        onPress: async () => {
          // Explicit sign-out ends the session: hard wipe (tokens + biometric
          // preference + Cognito /logout). A soft sign-out kept the tokens for
          // Face ID re-entry, so the next launch silently signed back in and
          // guest mode was unreachable. Face ID launch-unlock comes back after
          // the next full sign-in (redirect.tsx restores it from the profile's
          // biometricPreferred).
          await signOut({ force: true });
          router.replace('/(auth)/login' as any);
        },
      },
    ]);
  };

  if (loading || !user) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  const photoToShow = user.photoUrl ?? DEFAULT_PHOTO;
  const isFounding = user?.recognition?.foundingMember?.isFounding === true;
  const genres: string[] = Array.isArray(user.genres) ? user.genres.filter((g: string) => GENRE_LABELS[g]) : [];
  const spiceLabel = user.spiceLevel ? SPICE_LABELS[user.spiceLevel] : null;
  const spiceGlyph = user.spiceLevel ? SPICE_GLYPHS[user.spiceLevel] : null;

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        <View style={styles.hero}>
          <View style={styles.heroContent}>
            {isFounding && <Text style={styles.foundingBadge}>✦ Founding Member</Text>}
            <TouchableOpacity
              style={styles.avatarContainer}
              onPress={handlePhotoUpload}
              accessibilityRole="button"
              accessibilityLabel="Change profile photo"
            >
              <View style={styles.avatarWrapper}>
                <OptimizedImage uri={photoToShow} style={styles.avatar} />
              </View>
              {/* Camera badge on the photo's lower-right edge, over the border. */}
              <View style={styles.cameraButton}>
                <Camera size={15} weight="regular" color={PF.text} />
              </View>
            </TouchableOpacity>
            <Text style={styles.displayName}>{user.displayName ?? ''}</Text>
            <View style={styles.nameDivider} />
          </View>
        </View>

        <View style={styles.curve} />

        <View style={styles.vibeCard}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionLine} />
            <Text style={styles.sectionLabel}>Reading Vibe</Text>
            <View style={styles.sectionLine} />
          </View>
          {genres.length > 0 ? (
            <View style={styles.genreTags}>
              {genres.map((g) => (
                <View key={g} style={styles.genreTag}>
                  <Text style={styles.genreTagText}>{GENRE_LABELS[g]}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.emptyVibe}>Add your favorite genres ✦</Text>
          )}
          {spiceLabel && <Text style={styles.spiceLabel}>{spiceGlyph} {spiceLabel}</Text>}
        </View>

        <View style={styles.divider} />

        <View style={styles.menu}>
          <MenuRow icon={UserCircle} label="Account & Settings" onPress={() => router.push('/(tabs)/profile/account' as any)} />
          <MenuRow icon={HeartStraight} label="Reading Preferences" onPress={() => router.push('/(tabs)/profile/preferences' as any)} />
          <MenuRow icon={ChatCircleText} label="Share Feedback" onPress={() => setFeedbackOpen(true)} />
          <MenuRow icon={Scales} label="Legal" onPress={() => router.push('/(tabs)/profile/legal' as any)} />
          <MenuRow icon={SignOut} label="Log Out" onPress={handleLogout} danger />
        </View>

        <View style={{ height: spacing.xl }} />
      </ScrollView>

      <FeedbackModal visible={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: PF.page },
  scrollContent: { paddingBottom: spacing.xl },
  hero: { backgroundColor: PF.header, paddingBottom: 32 },
  heroContent: { alignItems: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: 6 },
  foundingBadge: { fontSize: 10, fontWeight: '700', letterSpacing: 1.8, textTransform: 'uppercase', color: PF.accentOnHeader },
  avatarContainer: { width: 96, height: 96 },
  avatarWrapper: { width: 96, height: 96, borderRadius: 48, borderWidth: 3, borderColor: PF.card, overflow: 'hidden' },
  avatar: { width: 96, height: 96 },
  cameraButton: { position: 'absolute', right: -4, bottom: -4, width: 30, height: 30, borderRadius: 15, backgroundColor: PF.card, borderWidth: 1.5, borderColor: PF.header, alignItems: 'center', justifyContent: 'center' },
  displayName: { fontSize: 40, fontFamily: 'Cormorant_700Bold_Italic', color: PF.text, lineHeight: 46, marginTop: 4 },
  nameDivider: { width: 40, height: 1, backgroundColor: PF.accent },
  curve: { height: 20, backgroundColor: PF.page, borderTopLeftRadius: 999, borderTopRightRadius: 999, marginTop: -20 },
  vibeCard: { marginHorizontal: spacing.lg, backgroundColor: PF.card, borderRadius: 20, padding: spacing.lg, shadowColor: '#0F2A48', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.07, shadowRadius: 12, elevation: 2, borderWidth: 1, borderColor: PF.border, marginBottom: spacing.lg },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: spacing.lg },
  sectionLine: { flex: 1, height: 1, backgroundColor: PF.border },
  sectionLabel: { fontSize: 9, fontFamily: 'Lato_700Bold', letterSpacing: 1.6, textTransform: 'uppercase', color: PF.label },
  genreTags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginBottom: spacing.lg },
  genreTag: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 20, backgroundColor: PF.pill },
  genreTagText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase', color: PF.text },
  emptyVibe: { fontSize: 16, fontStyle: 'italic', color: PF.secondary, textAlign: 'center', marginBottom: spacing.lg },
  spiceLabel: { fontSize: 15, fontStyle: 'italic', fontWeight: '500', color: PF.secondary, textAlign: 'center' },
  divider: { height: 1, backgroundColor: PF.border, marginHorizontal: spacing.lg, marginBottom: spacing.lg },
  menu: { paddingHorizontal: spacing.lg },
  menuRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 18, borderBottomWidth: 1, borderBottomColor: PF.border },
  menuRowLeft: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  menuRowLabel: { fontSize: 14, color: PF.text },
  menuRowLabelDanger: { color: PF.accent },
});