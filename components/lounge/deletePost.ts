import { Alert } from 'react-native';
import { apiPost, ApiError } from '../../lib/api';

// Member post deletion (loungeEditReply v3). Delete goes through the same
// endpoint as editing, with action: "delete". The server decides who may
// delete what (reply.canDelete: own post, within 30 minutes, in a thread that
// allows it); the app only shows Delete when canDelete is true and shows the
// server's own error text.

export const POST_DELETED_TOAST = 'Post deleted.';
export const COMMENT_DELETED_MESSAGE = 'This comment was deleted.';

// The server's error text ("message"), or the fallback.
export function apiErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    const body = (err.body ?? {}) as { message?: unknown; error?: unknown };
    if (typeof body.message === 'string' && body.message) return body.message;
    if (typeof body.error === 'string' && body.error) return body.error;
  }
  return fallback;
}

export const apiErrorStatus = (err: unknown): number | null =>
  err instanceof ApiError ? err.status : null;

export function confirmDeletePost(onConfirm: () => void) {
  Alert.alert('Delete this post?', "This can't be undone.", [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: onConfirm },
  ]);
}

export type DeleteResult =
  // Deleted now (deletedNow), or 409 "already deleted": either way it's gone,
  // so remove it. Only deletedNow lowers the reply count.
  | { removed: true; deletedNow: boolean; message: string }
  // 403s and anything else: the post stays.
  | { removed: false; message: string };

// Hide: a member hides someone else's post (anonymous ones too) from their
// own view. Same endpoint, action "hide" → 200 { result: "hidden" }. Errors
// show the server's text (400 "You can't hide your own post.").
export const POST_HIDDEN_TOAST = 'Post hidden.';

export type HideResult = { hidden: boolean; message: string };

export async function hidePost(threadId: string, replyId: string, sk: string): Promise<HideResult> {
  try {
    const res = await apiPost<{ result?: string }>(
      '/lounge/thread/edit',
      { action: 'hide', threadId, replyId, sk },
    );
    if (res?.result === 'hidden') return { hidden: true, message: POST_HIDDEN_TOAST };
    return { hidden: false, message: "Couldn't hide this post. Please try again." };
  } catch (err) {
    return { hidden: false, message: apiErrorMessage(err, "Couldn't hide this post. Please try again.") };
  }
}

export async function deletePost(threadId: string, replyId: string, sk: string): Promise<DeleteResult> {
  try {
    const res = await apiPost<{ result?: string; replyId?: string }>(
      '/lounge/thread/edit',
      { action: 'delete', threadId, replyId, sk },
    );
    if (res?.result === 'deleted') return { removed: true, deletedNow: true, message: POST_DELETED_TOAST };
    return { removed: false, message: "Couldn't delete this post. Please try again." };
  } catch (err) {
    if (apiErrorStatus(err) === 409) {
      return { removed: true, deletedNow: false, message: apiErrorMessage(err, 'This post was already deleted.') };
    }
    return { removed: false, message: apiErrorMessage(err, "Couldn't delete this post. Please try again.") };
  }
}
