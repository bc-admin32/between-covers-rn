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
//
// A page can hold fewer than 50, or none, while nextKey is still set (the
// server drops deleted posts and blocked members' posts after reading a
// page). loadMore reads on past empty pages so auto-loading doesn't stall.

type Page<T, R> = { thread: T; replies: R[]; nextKey: string | null };

// "Load the rest" (before posting) stops after this many pages.
const LOAD_REST_MAX_PAGES = 40;
// One loadMore reads on past at most this many pages that add nothing.
const EMPTY_PAGE_SKIP_MAX = 5;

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
  // Reads a page from somewhere else (confession replies); threadId is then
  // only what tells one thread from another.
  readPage?: (lastKey: string | null) => Promise<Page<T, R>>,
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
  const readPageRef = useRef(readPage);
  readPageRef.current = readPage;

  const setNextKey = (k: string | null) => {
    nextKeyRef.current = k;
    setNextKeyState(k);
  };

  const fetchPage = useCallback((lastKey: string | null) =>
    (readPageRef.current?.(lastKey) ?? apiGet<Page<T, R>>(pagePath(threadId!, lastKey))).then((res) => ({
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

  // The next page, if there is one. Resolves true when a page was read. A
  // page that adds no replies (empty, or all already shown) is followed by
  // the next one straight away, up to EMPTY_PAGE_SKIP_MAX, so the list grows
  // and the scroll-based auto-load keeps going. Calls made while one is
  // loading share it.
  const loadMore = useCallback((): Promise<boolean> => {
    if (inFlight.current) return inFlight.current;
    const key = nextKeyRef.current;
    if (!threadId || !key) return Promise.resolve(false);
    const gen = generation.current;
    setLoadingMore(true);
    setLoadMoreFailed(false);
    const run = async (): Promise<boolean> => {
      let lastKey: string | null = key;
      let read = false;
      for (let skipped = 0; lastKey; skipped += 1) {
        const res = await fetchPage(lastKey);
        if (gen !== generation.current) return read;
        read = true;
        pagesRef.current += 1;
        const merged = mergeById(repliesRef.current, res.replies);
        const added = merged !== repliesRef.current;
        setThread(res.thread);
        setReplies((prev) => mergeById(prev, res.replies));
        repliesRef.current = merged;
        lastKey = res.nextKey ?? null;
        setNextKey(lastKey);
        if (added || skipped + 1 >= EMPTY_PAGE_SKIP_MAX) break;
      }
      return read;
    };
    const p = run()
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

// ScrollView props that load the next page near the bottom. Checks on scroll
// and also when the content or the view changes size, so a short page (one
// that doesn't fill the screen, so no scroll follows) still leads to the next.
// A failed load isn't retried here until the member scrolls; the footer
// offers a retry.
export function useAutoLoad(hasMore: boolean, loadMore: () => Promise<boolean>) {
  const m = useRef({ offset: 0, viewport: 0, content: 0 });
  const latest = useRef({ hasMore, loadMore });
  latest.current = { hasMore, loadMore };

  const check = useCallback(() => {
    const { offset, viewport, content } = m.current;
    if (!latest.current.hasMore || !viewport || !content) return;
    if (offset + viewport >= content - viewport) latest.current.loadMore();
  }, []);

  return {
    onScroll: useCallback((e: {
      nativeEvent: { layoutMeasurement: { height: number }; contentOffset: { y: number }; contentSize: { height: number } };
    }) => {
      const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
      m.current = { offset: contentOffset.y, viewport: layoutMeasurement.height, content: contentSize.height };
      check();
    }, [check]),
    onContentSizeChange: useCallback((_w: number, h: number) => {
      m.current.content = h;
      check();
    }, [check]),
    onLayout: useCallback((e: { nativeEvent: { layout: { height: number } } }) => {
      m.current.viewport = e.nativeEvent.layout.height;
      check();
    }, [check]),
    scrollEventThrottle: 200,
  };
}
