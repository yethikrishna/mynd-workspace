import type { ThreadDetail } from "../mail/types";

const automatedLocalParts =
  /^(no-?reply|do-?not-?reply|notifications?|notify|alerts?|mailer-daemon|postmaster|bounces?|newsletters?|news|updates|billing|receipts?|invoices?)(\+.*)?$/i;

/** Senders nobody replies to, recognized without an AI call. */
export function isAutomatedSender(email: string) {
  const local = email.trim().toLowerCase().split("@")[0] ?? "";
  return automatedLocalParts.test(local);
}

/** Whether the mailbox owner wrote the most recent message. */
export function ownerSentLast(detail: Pick<ThreadDetail, "messages">, ownerEmail: string) {
  const last = detail.messages.at(-1);
  return (
    Boolean(last) &&
    last!.from.email.toLowerCase() === ownerEmail.trim().toLowerCase()
  );
}
