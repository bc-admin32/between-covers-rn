import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getNotes, linesErrorKind, mergeNotes, type LinesErrorKind, type LinesNote, type LinesTab,
} from '../../lib/lines';

type TabState = {
  notes: LinesNote[];
  nextKey: string | null;
  loaded: boolean;
  loading: boolean;
  error: LinesErrorKind | null;
};
const START: TabState = { notes: [], nextKey: null, loaded: false, loading: false, error: null };

// A page can come back empty with more behind it (hidden or blocked notes);
// read on, but only this far, before leaving it to "Load more".
const MAX_EMPTY_PAGES = 5;

// One chapter's notes, kept per tab so switching back is instant.
export function useNotes(workId: string, chapterId: string, tab: LinesTab) {
  const [tabs, setTabs] = useState<Record<LinesTab, TabState>>({ everyone: START, mine: START, iris: START });
  // The newest request per tab; an older one's answer is dropped.
  const latest = useRef<Record<LinesTab, number>>({ everyone: 0, mine: 0, iris: 0 });
  const busy = useRef<Record<LinesTab, boolean>>({ everyone: false, mine: false, iris: false });
  // Notes deleted, hidden or blocked here: a page already on its way may still
  // include them.
  const gone = useRef<((n: LinesNote) => boolean)[]>([]);

  const patch = useCallback((t: LinesTab, change: (s: TabState) => TabState) => {
    setTabs((prev) => ({ ...prev, [t]: change(prev[t]) }));
  }, []);

  const fetchFrom = useCallback(async (t: LinesTab, key: string | null) => {
    const id = ++latest.current[t];
    busy.current[t] = true;
    patch(t, (s) => ({ ...s, loading: true, error: null }));
    try {
      let page = await getNotes(workId, chapterId, t, key);
      for (let i = 1; i < MAX_EMPTY_PAGES && page.notes.length === 0 && page.nextKey; i++) {
        page = await getNotes(workId, chapterId, t, page.nextKey);
      }
      if (id !== latest.current[t]) return;
      const notes = page.notes.filter((n) => !gone.current.some((isGone) => isGone(n)));
      patch(t, (s) => ({
        notes: key ? mergeNotes(s.notes, notes) : notes,
        nextKey: page.nextKey, loaded: true, loading: false, error: null,
      }));
    } catch (err) {
      if (id !== latest.current[t]) return;
      patch(t, (s) => ({ ...s, loading: false, error: linesErrorKind(err) }));
    } finally {
      if (id === latest.current[t]) busy.current[t] = false;
    }
  }, [workId, chapterId, patch]);

  const state = tabs[tab];
  const { loaded, nextKey } = state;

  useEffect(() => {
    if (!loaded && !busy.current[tab]) fetchFrom(tab, null);
  }, [tab, loaded, fetchFrom]);

  const reload = useCallback(() => fetchFrom(tab, null), [fetchFrom, tab]);
  const loadMore = useCallback(() => {
    if (nextKey && !busy.current[tab]) fetchFrom(tab, nextKey);
  }, [fetchFrom, nextKey, tab]);

  // Her new note, first in its tab. A tab not opened yet loads it itself.
  const add = useCallback((t: LinesTab, note: LinesNote) => {
    patch(t, (s) => (s.loaded ? { ...s, notes: [note, ...s.notes.filter((n) => n.noteId !== note.noteId)] } : s));
  }, [patch]);

  const update = useCallback((noteId: string, change: (n: LinesNote) => LinesNote) => {
    setTabs((prev) => {
      const next = { ...prev };
      (Object.keys(next) as LinesTab[]).forEach((t) => {
        next[t] = { ...next[t], notes: next[t].notes.map((n) => (n.noteId === noteId ? change(n) : n)) };
      });
      return next;
    });
  }, []);

  const remove = useCallback((isGone: (n: LinesNote) => boolean) => {
    gone.current.push(isGone);
    setTabs((prev) => {
      const next = { ...prev };
      (Object.keys(next) as LinesTab[]).forEach((t) => {
        next[t] = { ...next[t], notes: next[t].notes.filter((n) => !isGone(n)) };
      });
      return next;
    });
  }, []);

  return { ...state, reload, loadMore, add, update, remove };
}
