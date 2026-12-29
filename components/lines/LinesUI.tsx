import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo, ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable,
  ScrollView, StyleSheet, Text, TouchableOpacity, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PR } from '../../lib/playroomPage';
import { radius, spacing } from '../../lib/theme';

// Small pieces the Between the Lines screens and sheets share, in the PlayRoom
// rooms' colors. Heights are minimums, so larger text sizes grow the row.

export function LinesButton({ label, onPress, disabled = false, busy = false, tone = 'fill' }: {
  label: string; onPress: () => void; disabled?: boolean; busy?: boolean; tone?: 'fill' | 'outline';
}) {
  const off = disabled || busy;
  const outline = tone === 'outline';
  return (
    <TouchableOpacity
      style={[ui.button, outline && ui.buttonOutline, off && ui.buttonOff]}
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off, busy }}
    >
      {busy
        ? <ActivityIndicator color={outline ? PR.rose : PR.onRose} />
        : <Text style={[ui.buttonText, outline && ui.buttonTextOutline]}>{label}</Text>}
    </TouchableOpacity>
  );
}

// Loading: `title` left out. Anything else: a heading, a line and maybe a button.
export function LinesMessage({ title, body, action }: {
  title?: string; body?: string; action?: { label: string; onPress: () => void };
}) {
  if (!title) {
    return (
      <View style={ui.message} accessible accessibilityLabel="Loading">
        <ActivityIndicator color={PR.rose} />
      </View>
    );
  }
  return (
    <View style={ui.message}>
      <Text style={ui.messageTitle} accessibilityRole="header">{title}</Text>
      {!!body && <Text style={ui.messageBody}>{body}</Text>}
      {action && <LinesButton label={action.label} onPress={action.onPress} />}
    </View>
  );
}

export function LinesSuspended() {
  return (
    <LinesMessage
      title="Pause on Between the Lines for now."
      body="Your access to community spaces is paused. You still have your library, Iris and the rest of Between Covers. Questions? Email support@betweencovers.app."
    />
  );
}

export function RadioRow({ label, detail, selected, onPress, disabled = false }: {
  label: string; detail?: string; selected: boolean; onPress: () => void; disabled?: boolean;
}) {
  return (
    <TouchableOpacity
      style={[ui.radioRow, selected && ui.radioRowOn]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityLabel={detail ? `${label}. ${detail}` : label}
      accessibilityState={{ checked: selected, disabled }}
    >
      <View style={[ui.radio, selected && ui.radioOn]}>{selected && <View style={ui.radioDot} />}</View>
      <View style={ui.radioText}>
        <Text style={ui.radioLabel}>{label}</Text>
        {!!detail && <Text style={ui.radioDetail}>{detail}</Text>}
      </View>
    </TouchableOpacity>
  );
}

// An error inside a sheet, read out by screen readers when it appears.
export function InlineError({ text }: { text: string | null }) {
  useEffect(() => {
    if (text && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(text);
  }, [text]);
  if (!text) return null;
  return <Text style={ui.error} accessibilityLiveRegion="polite">{text}</Text>;
}

export function LinesSheet({ visible, title, subtitle, onClose, locked = false, children }: {
  visible: boolean; title: string; subtitle?: string; onClose: () => void;
  // While saving: tapping outside or Back doesn't close it.
  locked?: boolean;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const close = () => { if (!locked) onClose(); };
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView style={ui.sheetRoot} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <Pressable style={[StyleSheet.absoluteFill, ui.sheetOverlay]} onPress={close} accessible={false} />
        <View style={ui.sheet} accessibilityViewIsModal>
          <View style={ui.handle} />
          <View style={ui.sheetHeader}>
            <View style={ui.sheetHeading}>
              {/* It stays put while the sheet scrolls, so very large text stops growing here. */}
              <Text style={ui.sheetTitle} accessibilityRole="header" maxFontSizeMultiplier={1.4}>{title}</Text>
              {!!subtitle && <Text style={ui.sheetSubtitle}>{subtitle}</Text>}
            </View>
            <TouchableOpacity style={ui.close} onPress={close} disabled={locked} accessibilityRole="button" accessibilityLabel="Close">
              <Text style={ui.closeText}>Close</Text>
            </TouchableOpacity>
          </View>
          <ScrollView
            style={ui.sheetScroll}
            contentContainerStyle={{ paddingBottom: insets.bottom + spacing.lg, gap: spacing.sm }}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// [the toast to render last on the screen, show(message)]
export function useLinesToast(): [ReactNode, (message: string) => void] {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const show = useCallback((message: string) => {
    setText(message);
    AccessibilityInfo.announceForAccessibility(message);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setText(null), 3500);
  }, []);
  const node = text ? (
    <View style={[ui.toast, { top: insets.top + 52 }]} pointerEvents="none">
      <Text style={ui.toastText}>{text}</Text>
    </View>
  ) : null;
  return [node, show];
}

export const ui = StyleSheet.create({
  button: { minHeight: 46, borderRadius: 999, backgroundColor: PR.rose, paddingHorizontal: 22, paddingVertical: 11, alignItems: 'center', justifyContent: 'center' },
  buttonOutline: { backgroundColor: 'transparent', borderWidth: 1, borderColor: PR.rose },
  buttonOff: { opacity: 0.5 },
  buttonText: { fontSize: 14, color: PR.onRose, fontFamily: 'Nunito_700Bold', textAlign: 'center' },
  buttonTextOutline: { color: PR.rose },
  message: { alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingHorizontal: spacing.xl, paddingVertical: spacing.xxl },
  messageTitle: { fontSize: 24, color: PR.heading, fontFamily: 'Cormorant_700Bold_Italic', textAlign: 'center' },
  messageBody: { fontSize: 15, lineHeight: 22, color: PR.body, fontFamily: 'Nunito_400Regular', textAlign: 'center' },
  messageBodyLeft: { fontSize: 15, lineHeight: 22, color: PR.body, fontFamily: 'Nunito_400Regular' },
  radioRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46, paddingVertical: 10, paddingHorizontal: 12, borderRadius: radius.md, borderWidth: 1, borderColor: PR.cardBorder, backgroundColor: PR.white },
  radioRowOn: { borderColor: PR.rose, backgroundColor: 'rgba(184,50,85,0.06)' },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: PR.rose, alignItems: 'center', justifyContent: 'center' },
  radioOn: { backgroundColor: PR.rose },
  radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: PR.onRose },
  radioText: { flex: 1 },
  radioLabel: { fontSize: 15, color: PR.heading, fontFamily: 'Nunito_600SemiBold' },
  radioDetail: { fontSize: 13, lineHeight: 18, color: PR.body, fontFamily: 'Nunito_400Regular', marginTop: 2 },
  label: { fontSize: 11, letterSpacing: 1.4, textTransform: 'uppercase', color: PR.eyebrow, fontFamily: 'Nunito_700Bold', marginTop: spacing.sm },
  hint: { fontSize: 13, lineHeight: 19, color: PR.body, fontFamily: 'Nunito_400Regular' },
  input: { minHeight: 110, maxHeight: 220, borderRadius: radius.md, borderWidth: 1, borderColor: PR.cardBorder, backgroundColor: PR.white, padding: 12, fontSize: 15, lineHeight: 21, color: PR.heading, fontFamily: 'Nunito_400Regular', textAlignVertical: 'top' },
  error: { fontSize: 14, lineHeight: 20, color: '#A3123A', fontFamily: 'Nunito_600SemiBold' },
  sheetRoot: { flex: 1, justifyContent: 'flex-end' },
  sheetOverlay: { backgroundColor: PR.overlay },
  sheet: { maxHeight: '90%', backgroundColor: PR.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: spacing.lg, paddingTop: 12 },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: PR.cardBorder, alignSelf: 'center', marginBottom: 12 },
  sheetHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, marginBottom: spacing.md },
  sheetHeading: { flex: 1 },
  sheetTitle: { fontSize: 26, color: PR.heading, fontFamily: 'Cormorant_700Bold_Italic' },
  sheetSubtitle: { fontSize: 14, color: PR.body, fontFamily: 'Nunito_400Regular', marginTop: 2 },
  sheetScroll: { flexGrow: 0, flexShrink: 1 },
  close: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'flex-end' },
  closeText: { fontSize: 14, color: PR.rose, fontFamily: 'Nunito_700Bold' },
  toast: { position: 'absolute', left: 20, right: 20, zIndex: 999, elevation: 10, backgroundColor: PR.heading, borderRadius: 12, paddingHorizontal: spacing.md, paddingVertical: 12 },
  toastText: { fontSize: 14, color: '#FDFAF6', fontFamily: 'Nunito_600SemiBold', textAlign: 'center' },
});
