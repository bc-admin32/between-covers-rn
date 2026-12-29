import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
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

// This book's discussion, or null. The Lounge usually has it in memory; opened
// from a book page, it may need fetching.
export function useCommunityRead(workId: string): CommunityRead | null {
  const [read, setRead] = useState(() => find(peekLounge<Lounge>(), workId));
  useFocusEffect(useCallback(() => {
    let left = false;
    const show = (lounge: Lounge | null) => { if (!left) setRead(find(lounge, workId)); };
    if (find(peekLounge<Lounge>(), workId)) show(peekLounge<Lounge>());
    else requestLounge<Lounge>().then(show, () => { readSavedLounge<Lounge>().then(show); });
    return () => { left = true; };
  }, [workId]));
  return read;
}
