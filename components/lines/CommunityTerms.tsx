import { useState } from 'react';
import { Text } from 'react-native';
import Constants from 'expo-constants';
import * as WebBrowser from 'expo-web-browser';
import { apiPost } from '../../lib/api';
import { LINES_SAMPLE_ON } from '../../lib/lines';
import { peekLounge, requestLounge, setLoungeTermsAccepted } from '../../lib/loungeCache';
import { POLICY_URLS } from '../../lib/policyDocs';
import { PR } from '../../lib/playroomPage';
import { InlineError, LinesButton, ui } from './LinesUI';

// The Lounge's community terms, asked before the first thing other readers can
// see (a note, a reaction, tapping out). One acceptance covers the Lounge and
// Between the Lines. A reader who came from a book page may never have opened
// the Lounge, so this checks for itself.

type Terms = { loungeTermsAcceptedAt?: string | null };
let sampleAccepted = false;

// Rejects when it can't be checked (no connection).
export async function hasAcceptedTerms(): Promise<boolean> {
  if (LINES_SAMPLE_ON) return sampleAccepted;
  if (peekLounge<Terms>()?.loungeTermsAcceptedAt) return true;
  return !!(await requestLounge<Terms>())?.loungeTermsAcceptedAt;
}

async function acceptTerms(): Promise<void> {
  if (LINES_SAMPLE_ON) { sampleAccepted = true; return; }
  const res = await apiPost<{ loungeTermsAcceptedAt?: string }>('/legal/accept', {
    context: 'lounge',
    appVersion: Constants.expoConfig?.version ?? 'unknown',
  });
  setLoungeTermsAccepted(res?.loungeTermsAcceptedAt ?? new Date().toISOString());
}

export const TERMS_TITLE = 'Before You Jump In ✦';

// Shown inside a sheet, in place of the form (whose text is kept).
export function TermsStep({ onAccepted }: { onAccepted: () => void }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const agree = async () => {
    setSaving(true);
    setError(null);
    try {
      await acceptTerms();
      onAccepted();
    } catch {
      setError("Couldn't save that. Please try again.");
    } finally {
      setSaving(false);
    }
  };
  return (
    <>
      <Text style={ui.messageBodyLeft}>
        Between the Lines is a space for our community to connect over the books we love. By participating you agree
        to our Community Guidelines. Keep it kind, keep it real, and keep it Between Covers.
      </Text>
      <Text
        style={{ fontSize: 15, color: PR.rose, fontFamily: 'Nunito_700Bold', textDecorationLine: 'underline', paddingVertical: 10 }}
        accessibilityRole="link"
        onPress={() => { WebBrowser.openBrowserAsync(POLICY_URLS['community-guidelines']).catch(() => {}); }}
      >
        Read the Community Guidelines
      </Text>
      <Text style={ui.hint}>We reserve the right to remove content or suspend accounts that violate these guidelines.</Text>
      <InlineError text={error} />
      <LinesButton label="I Agree" onPress={agree} busy={saving} />
    </>
  );
}
