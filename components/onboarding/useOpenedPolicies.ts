import { useCallback, useEffect, useRef, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { readIdToken, tokenSubject } from '../../lib/auth';
import {
  OPENED_POLICIES_KEY, POLICY_DOCS, POLICY_URLS, restoreOpened,
  type OpenedPolicies, type PolicyDoc, type PolicyVersions,
} from '../../lib/policyDocs';

// The file's ETag: changes whenever new policy text is uploaded.
async function fetchVersion(doc: PolicyDoc): Promise<string | null> {
  try {
    const res = await fetch(POLICY_URLS[doc], { method: 'HEAD', cache: 'no-store' });
    return res.ok ? res.headers.get('etag') : null;
  } catch {
    return null;
  }
}

async function readOwner(): Promise<string | null> {
  const token = await readIdToken().catch(() => null);
  return token ? tokenSubject(token) : null;
}

// Which policies the member has opened on the acceptance screen, kept on the
// phone so a restart doesn't make them open all four again. Only this is
// kept, never the checkboxes.
export function useOpenedPolicies(mode: string) {
  const [opened, setOpened] = useState<ReadonlySet<PolicyDoc>>(new Set());
  const docsRef = useRef<PolicyVersions>({});
  const versionsRef = useRef<PolicyVersions>({});
  const ownerRef = useRef<string | null>(null);
  const clearedRef = useRef(false);

  const save = useCallback(async () => {
    if (clearedRef.current || !ownerRef.current || Object.keys(docsRef.current).length === 0) return;
    const value: OpenedPolicies = { owner: ownerRef.current, mode, docs: docsRef.current };
    await SecureStore.setItemAsync(OPENED_POLICIES_KEY, JSON.stringify(value)).catch(() => {});
  }, [mode]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [owner, raw] = await Promise.all([
        readOwner(),
        SecureStore.getItemAsync(OPENED_POLICIES_KEY).catch(() => null),
      ]);
      if (cancelled || !owner) return;
      ownerRef.current = owner;
      if (raw) {
        const versions: PolicyVersions = {};
        await Promise.all(POLICY_DOCS.map(async (doc) => {
          const version = await fetchVersion(doc);
          if (version) versions[doc] = version;
        }));
        if (cancelled) return;
        versionsRef.current = { ...versions, ...versionsRef.current };
        const restored = restoreOpened(raw, owner, mode, versions);
        // Anything opened while this was loading stays.
        docsRef.current = { ...restored, ...docsRef.current };
        const docs = Object.keys(restored) as PolicyDoc[];
        if (docs.length > 0) setOpened((prev) => new Set([...prev, ...docs]));
      }
      await save();
    })();
    return () => { cancelled = true; };
  }, [mode, save]);

  const markOpened = useCallback(async (doc: PolicyDoc) => {
    setOpened((prev) => new Set([...prev, doc]));
    const version = versionsRef.current[doc] ?? (await fetchVersion(doc));
    if (!version) return;
    versionsRef.current[doc] = version;
    docsRef.current = { ...docsRef.current, [doc]: version };
    await save();
  }, [save]);

  const clearOpened = useCallback(async () => {
    clearedRef.current = true;
    await SecureStore.deleteItemAsync(OPENED_POLICIES_KEY).catch(() => {});
  }, []);

  return { opened, markOpened, clearOpened };
}
