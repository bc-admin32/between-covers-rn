import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { apiGet } from './api';
import { useBookOfMonthKey } from './cozyLayout';
import { peekLounge, readSavedLounge, requestLounge } from './loungeCache';

// The month's Community Read discussion, as /lounge/resolve sends it.
export type CommunityRead = {
  type: 'BOOK_CLUB';
  threadId: string;
  month: string;
  book: { workId: string; title: string; author: string; coverUrl: string | null };
  body: string | null;
  authorName: string | null;
  replyCount: number;
  isOpen: boolean;
};

// What the discussion screen reads from its route.
export function communityReadQuery({ threadId, book }: Pick<CommunityRead, 'threadId' | 'book'>): string {
  return `id=${encodeURIComponent(threadId)}&kind=book_club` +
    `&bookWorkId=${encodeURIComponent(book.workId)}` +
    `&bookTitle=${encodeURIComponent(book.title)}` +
    `&bookAuthor=${encodeURIComponent(book.author)}` +
    `&bookCover=${encodeURIComponent(book.coverUrl ?? '')}`;
}

type Lounge = { active?: { sections?: { type: string }[] } | null };

function find(lounge: Lounge | null, workId: string): CommunityRead | null {
  const read = lounge?.active?.sections?.find((s) => s.type === 'BOOK_CLUB') as CommunityRead | undefined;
  return read?.threadId && read.book?.workId === workId ? read : null;
}

// A past month's discussion, as /lounge/archive sends it. One per month. The
// response may carry it at the top level and/or on weeks; both are read and
// de-duplicated by threadId.
export type ArchiveBookClub = {
  type: 'BOOK_CLUB';
  threadId: string;
  month: string; // YYYY-MM
  book: { workId: string; title: string; author: string; coverUrl: string | null };
  body: string | null;
  replyCount: number;
  closed: boolean;
};

type Archive = { weeks?: { bookClub?: ArchiveBookClub | null }[]; bookClub?: ArchiveBookClub | null };

export function collectBookClubs(res: Archive): ArchiveBookClub[] {
  const seen = new Set<string>();
  const out: ArchiveBookClub[] = [];
  for (const club of [res.bookClub, ...(res.weeks ?? []).map((w) => w.bookClub)]) {
    if (!club?.threadId || !club.book || seen.has(club.threadId)) continue;
    seen.add(club.threadId);
    out.push(club);
  }
  return out;
}

// Matched by book, never by month: the archive and /cozy/home change months
// hours apart.
async function findArchived(workId: string): Promise<CommunityRead | null> {
  const club = collectBookClubs((await apiGet<Archive | undefined>('/lounge/archive')) ?? {}).find((c) => c.book.workId === workId);
  return club ? { ...club, authorName: null, isOpen: club.closed === false } : null;
}

async function load(workId: string, isLastMonth: boolean): Promise<CommunityRead | null> {
  if (!isLastMonth) {
    const live = find(peekLounge<Lounge>(), workId)
      ?? find(await requestLounge<Lounge>().catch(() => readSavedLounge<Lounge>()), workId);
    if (live) return live;
  }
  return findArchived(workId);
}

// This book's own discussion, or null. This month's is usually in memory from
// the Lounge; last month's, closed, comes from the archive.
export function useCommunityRead(workId: string): CommunityRead | null {
  const isLastMonth = useBookOfMonthKey(workId) === 'previous';
  const [read, setRead] = useState(() => (isLastMonth ? null : find(peekLounge<Lounge>(), workId)));
  useFocusEffect(useCallback(() => {
    let left = false;
    // Can't be read (no connection): keep what's showing.
    load(workId, isLastMonth).then((found) => { if (!left) setRead(found); }, () => {});
    return () => { left = true; };
  }, [workId, isLastMonth]));
  return read?.book.workId === workId ? read : null;
}
