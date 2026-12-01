import type { ThreadDetail } from "../mail/types.ts";

const MAX_DEMO_MAILBOX_SIZE = 10_000;

export function expandedDemoMailbox(
  threads: readonly ThreadDetail[],
  configuredSize?: string,
) {
  const requested = Number(configuredSize);
  if (
    threads.length === 0 ||
    !Number.isSafeInteger(requested) ||
    requested <= threads.length
  ) {
    return threads.map((thread) => cloneThread(thread));
  }

  const size = Math.min(requested, MAX_DEMO_MAILBOX_SIZE);
  const expanded = threads.map((thread) => cloneThread(thread));
  for (let index = threads.length; index < size; index += 1) {
    const source = threads[index % threads.length]!;
    const id = `perf_${index}_${source.id}`;
    expanded.push({
      ...cloneThread(source, id),
      id,
      subject: `${source.subject} · ${index + 1}`,
      date: new Date(
        Date.parse(source.date) - index * 60_000,
      ).toISOString(),
    });
  }
  return expanded;
}

function cloneThread(thread: ThreadDetail, threadId = thread.id): ThreadDetail {
  return {
    ...thread,
    collectionIds: thread.collectionIds ? [...thread.collectionIds] : undefined,
    messages: thread.messages.map((message, index) => ({
      ...message,
      id: threadId === thread.id ? message.id : `${threadId}:${index}`,
      threadId,
      to: [...message.to],
      cc: message.cc ? [...message.cc] : undefined,
      bcc: message.bcc ? [...message.bcc] : undefined,
      attachments: message.attachments.map((attachment) => ({ ...attachment })),
    })),
  };
}
