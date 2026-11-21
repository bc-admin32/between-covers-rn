// Books Iris recommends in a reply, shown as tappable cards under it (text
// chat and voice mode). The Iris Lambdas send them as `books` on
// POST /iris/chat, POST /iris/voice and the voice stream's `done` line:
//
//   books: [{ workId, title, author, coverUrl }]   at most 3, in reply order
//
// workId is the catalog work id the book page takes (/book?workId=…).
// No React Native imports, so this can be tested on its own.

export type IrisBook = {
  workId: string;
  title: string;
  author: string;
  coverUrl: string | null;
};

export const MAX_IRIS_BOOKS = 3;

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

// Whatever the backend sent → at most MAX_IRIS_BOOKS well-formed books.
// Entries without a workId or title are dropped, duplicates (same workId)
// keep the first. Anything that isn't an array → [].
export function normalizeIrisBooks(raw: unknown): IrisBook[] {
  if (!Array.isArray(raw)) return [];
  const out: IrisBook[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const b = item as Record<string, unknown>;
    const workId = str(b.workId);
    const title = str(b.title);
    if (!workId || !title || seen.has(workId)) continue;
    seen.add(workId);
    const cover = str(b.coverUrl);
    out.push({ workId, title, author: str(b.author), coverUrl: cover || null });
    if (out.length === MAX_IRIS_BOOKS) break;
  }
  return out;
}
