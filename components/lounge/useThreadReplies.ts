import { useCallback, useEffect, useRef, useState } from 'react';
import { apiGet } from '../../lib/api';

// Replies for the thread screens (Pillow Talk / Book Club threads and Iris Has
// Thoughts), a page at a time. GET /lounge/thread/replies returns 50 replies
// per page, oldest first (loungeGetThreadReplies v7), with nextKey while more
// follow; pass it back as lastKey. Earlier versions never returned nextKey,
// so busy threads stopped at their oldest 50.
//
// Pages are merged by replyId, so nothing shows twice. Every page also
// carries the thread, which refreshes its replyCount.

type Page<T, R> = { thread: T; replies: R[]; nextKey: string | null };

// "Load the rest" (before posting) stops after this many pages.
const LOAD_REST_MAX_PAGES = 40;

function pagePath(threadId: string, lastKey: string | null): string {
  return `/lounge/thread/replies?threadId=${encodeURIComponent(threadId)}` +
    (lastKey ? `&lastKey=${encodeURIComponent(lastKey)}` : '');
}

function mergeById<R extends { replyId: string }>(prev: R[], incoming: R[]): R[] {
  const seen = new Set(prev.map((r) => r.replyId));
  const added = incoming.filter((r) => !seen.has(r.replyId));
  return added.length ? [...prev, ...added] : prev;
}

export function useThreadReplies<T, R extends { replyId: string }>(
  threadId: string | null,
  normalize: (r: R) => R = (r) => r,
) {
  const [thread, setThread] = useState<T | null>(null);
  const [replies, setReplies] = useState<R[]>([]);
  const [nextKey, setNextKeyState] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);

  // Refs, so loops (loadUntil / loadRest) see the latest values.
  const nextKeyRef = useRef<string | null>(null);
  const pagesRef = useRef(0);
  const repliesRef = useRef<R[]>([]);
  repliesRef.current = replies;
  const inFlight = useRef<Promise<boolean> | null>(null);
  // Bumped by a reload or a new thread: results of older requests are dropped.
  const generation = useRef(0);
  const normalizeRef = useRef(normalize);
  normalizeRef.current = normalize;

  const setNextKey = (k: string | null) => {
    nextKeyRef.current = k;
    setNextKeyState(k);
  };

  const fetchPage = useCallback((lastKey: string | null) =>
    apiGet<Page<T, R>>(pagePath(threadId!, lastKey)).then((res) => ({
      ...res,
      replies: (res.replies ?? []).map((r) => normalizeRef.current(r)),
    })), [threadId]);

  // First page, whenever the thread changes.
  useEffect(() => {
    generation.current += 1;
    const gen = generation.current;
    inFlight.current = null;
    pagesRef.current = 0;
    setNextKey(null);
    setReplies([]);
    setThread(null);
    setError(false);
    setLoadMoreFailed(false);
    if (!threadId) { setLoading(false); return; }
    setLoading(true);
    fetchPage(null)
      .then((res) => {
        if (gen !== generation.current) return;
        pagesRef.current = 1;
        setThread(res.thread);
        setReplies(res.replies);
        setNextKey(res.nextKey ?? null);
      })
      .catch(() => { if (gen === generation.current) setError(true); })
      .finally(() => { if (gen === generation.current) setLoading(false); });
  }, [threadId, fetchPage]);

  // The next page, if there is one. Resolves true when a page was added.
  // Calls made while one is loading share it.
  const loadMore = useCallback((): Promise<boolean> => {
    if (inFlight.current) return inFlight.current;
    const key = nextKeyRef.current;
    if (!threadId || !key) return Promise.resolve(false);
    const gen = generation.current;
    setLoadingMore(true);
    setLoadMoreFailed(false);
    const p = fetchPage(key)
      .then((res) => {
        if (gen !== generation.current) return false;
        pagesRef.current += 1;
        setThread(res.thread);
        setReplies((prev) => mergeById(prev, res.replies));
        repliesRef.current = mergeById(repliesRef.current, res.replies);
        setNextKey(res.nextKey ?? null);
        return true;
      })
      .catch(() => {
        if (gen === generation.current) setLoadMoreFailed(true);
        return false;
      })
      .finally(() => {
        if (inFlight.current === p) inFlight.current = null;
        if (gen === generation.current) setLoadingMore(false);
      });
    inFlight.current = p;
    return p;
  }, [threadId, fetchPage]);

  // Loads pages until replyId is loaded, the last page is reached, or
  // maxPages more pages have been read. Resolves:
  //   'found'   — it's loaded;
  //   'missing' — every page is loaded and it isn't there (deleted);
  //   'unknown' — stopped early (page cap or a failed load).
  const loadUntil = useCallback(async (replyId: string, maxPages: number): Promise<'found' | 'missing' | 'unknown'> => {
    const has = () => repliesRef.current.some((r) => r.replyId === replyId);
    let pages = 0;
    while (!has()) {
      if (!nextKeyRef.current) return 'missing';
      if (pages >= maxPages) return 'unknown';
      const added = await loadMore();
      if (!added) return has() ? 'found' : 'unknown';
      pages += 1;
    }
    return 'found';
  }, [loadMore]);

  // Loads every remaining page (capped). Resolves the number of pages read.
  const loadRest = useCallback(async (maxPages = LOAD_REST_MAX_PAGES): Promise<number> => {
    let pages = 0;
    while (nextKeyRef.current && pages < maxPages) {
      const added = await loadMore();
      if (!added) break;
      pages += 1;
    }
    return pages;
  }, [loadMore]);

  // Reloads as many pages as were loaded, so a refresh doesn't drop the
  // pages the member had scrolled through. Replaces the list.
  const reloadLoaded = useCallback(async (): Promise<void> => {
    if (!threadId) return;
    generation.current += 1;
    const gen = generation.current;
    inFlight.current = null;
    setLoadingMore(false);
    const want = Math.max(1, pagesRef.current);
    try {
      let all: R[] = [];
      let key: string | null = null;
      let latest: Page<T, R> | null = null;
      let pages = 0;
      do {
        const res: Page<T, R> = await fetchPage(key);
        if (gen !== generation.current) return;
        latest = res;
        all = mergeById(all, res.replies);
        key = res.nextKey ?? null;
        pages += 1;
      } while (key && pages < want);
      if (!latest) return;
      pagesRef.current = pages;
      setThread(latest.thread);
      setReplies(all);
      repliesRef.current = all;
      setNextKey(key);
      setLoadMoreFailed(false);
    } catch {
      // Keep what's on screen.
    }
  }, [threadId, fetchPage]);

  return {
    thread, setThread, replies, setReplies, nextKey, loading, error,
    loadingMore, loadMoreFailed, loadMore, loadUntil, loadRest, reloadLoaded,
  };
}

// For a ScrollView's onScroll: true within about a screen of the bottom.
export function nearBottom(e: {
  nativeEvent: { layoutMeasurement: { height: number }; contentOffset: { y: number }; contentSize: { height: number } };
}): boolean {
  const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
  return contentOffset.y + layoutMeasurement.height >= contentSize.height - layoutMeasurement.height;
}
