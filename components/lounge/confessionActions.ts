import { apiPost } from '../../lib/api';
import { parseSupport, type ConfessionSupport } from '../../lib/confessions';
import { apiErrorMessage, apiErrorStatus, POST_DELETED_TOAST } from './deletePost';

// Edit / delete a member's own confession (loungeMonthlySubmit v5): POST to
// the existing submit route with action "edit" / "delete". The server decides
// who may (canEdit / canDelete: own, published, within 30 minutes) and keeps
// every confession anonymous. Errors show the server's own text.

const SUBMIT_PATH = '/lounge/monthly/submit';
const TRY_AGAIN = 'Something went wrong. Try again in a moment.';

export type ConfessionEditResult =
  | { kind: 'updated'; sk: string; content: string; editedAt: string }
  // Screening refused it (or saved it for moderation): the original stays.
  // `support`: the writer may be at risk, so the support view shows instead.
  | { kind: 'rejected'; message: string; support: ConfessionSupport | null }
  // 409: the confession was deleted meanwhile. Remove it and refresh.
  | { kind: 'gone'; message: string }
  // 403 (window, not yours, suspended), 409 "Only published…", anything else.
  | { kind: 'error'; message: string };

export async function editConfession(promptId: string, submissionSk: string, content: string): Promise<ConfessionEditResult> {
  try {
    const res = await apiPost<{
      result?: string; message?: string; support?: unknown;
      submission?: { sk: string; content: string; editedAt: string };
    }>(SUBMIT_PATH, { action: 'edit', promptId, submissionSk, content });
    if (res?.result === 'updated' && res.submission) {
      return { kind: 'updated', ...res.submission };
    }
    if (res?.result === 'rejected_minor') {
      return {
        kind: 'rejected',
        message: res.message ?? "That edit couldn't be saved. Your original confession is still up.",
        support: parseSupport(res.support),
      };
    }
    return { kind: 'error', message: TRY_AGAIN };
  } catch (err) {
    const message = apiErrorMessage(err, TRY_AGAIN);
    // "This confession was deleted." (but not "Only published confessions…").
    if (apiErrorStatus(err) === 409 && /was deleted/i.test(message)) return { kind: 'gone', message };
    return { kind: 'error', message };
  }
}

export type ConfessionDeleteResult =
  // Deleted now (deletedNow: lower the count), or 409 "already deleted"
  // (remove it and refresh).
  | { removed: true; deletedNow: boolean; message: string }
  | { removed: false; message: string };

export async function deleteConfession(promptId: string, submissionSk: string): Promise<ConfessionDeleteResult> {
  try {
    const res = await apiPost<{ result?: string }>(SUBMIT_PATH, { action: 'delete', promptId, submissionSk });
    if (res?.result === 'deleted') return { removed: true, deletedNow: true, message: POST_DELETED_TOAST };
    return { removed: false, message: TRY_AGAIN };
  } catch (err) {
    const message = apiErrorMessage(err, TRY_AGAIN);
    if (apiErrorStatus(err) === 409 && /already deleted/i.test(message)) {
      return { removed: true, deletedNow: false, message };
    }
    return { removed: false, message };
  }
}
