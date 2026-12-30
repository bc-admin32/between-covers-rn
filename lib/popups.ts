import { useEffect, useId, useSyncExternalStore } from 'react';

// The pop-ups open on the main tab screens, so the update message
// (components/UpdatePrompt.tsx) waits its turn.
const open = new Set<string>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

export function usePopupOpen(visible: boolean): void {
  const id = useId();
  useEffect(() => {
    if (!visible) return;
    open.add(id);
    changed();
    return () => { open.delete(id); changed(); };
  }, [id, visible]);
}

export function useAnyPopupOpen(): boolean {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => open.size > 0);
}
