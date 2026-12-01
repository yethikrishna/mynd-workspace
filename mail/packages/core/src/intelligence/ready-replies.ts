import "server-only";

import type { FocusResult } from "../ai/focus";
import { isAiFeatureEnabled } from "../data/ai-settings";
import { isOfferable, listPreparedReplyStates } from "../data/prepared-replies";
import type { SessionUser } from "../session-user";
import { threadFingerprint } from "./fingerprint";

/**
 * Flags Focus items that have a prepared reply for the conversation as it is
 * now. A reply drafted before a newer message is not offered.
 */
export async function withReadyReplies(
  user: Pick<SessionUser, "id">,
  accountId: string,
  result: FocusResult,
): Promise<FocusResult> {
  if (!(await isAiFeatureEnabled(user, "prepareReplies"))) return result;
  const replies = await listPreparedReplyStates(user.id, accountId);
  return {
    ...result,
    items: result.items.map((item) => {
      const reply = replies.get(item.thread.id);
      return reply &&
        isOfferable(reply.status) &&
        reply.fingerprint === threadFingerprint(item.thread)
        ? { ...item, replyReady: true }
        : item;
    }),
  };
}
