import type { Address, Attachment, Message, ThreadDetail } from "../mail/types";

export type SeedBody = { html?: string; text?: string; snippet?: string };

export type SeedReply = SeedBody & {
  from: Address;
  date: string;
  /** Recipients other than the obvious counterpart, for group threads. */
  to?: Address[];
  cc?: Address[];
  attachments?: Attachment[];
};

export type Seed = SeedBody & {
  id: string;
  folder?: ThreadDetail["folder"];
  subject: string;
  from: Address;
  to?: Address[];
  cc?: Address[];
  date: string;
  unread?: boolean;
  favorite?: boolean;
  attachments?: Attachment[];
  replies?: SeedReply[];
};

/** Real mail previews are the opening line, not a hand-written summary. */
export function preview(body: SeedBody) {
  if (body.snippet) return body.snippet;
  const source = body.text ?? body.html ?? "";
  // Designed mail carries a hidden preheader written for exactly this; use
  // it when present, and never lead with the wordmark in the header.
  const preheader = source.match(
    /<div[^>]*class="preheader"[^>]*>([\s\S]*?)<\/div>/i,
  )?.[1];
  const flat = (preheader ?? source)
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<title[\s\S]*?<\/title>/gi, " ")
    .replace(/<span[^>]*class="wordmark"[^>]*>[\s\S]*?<\/span>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&zwnj;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return flat.length > 140 ? `${flat.slice(0, 140).trimEnd()}…` : flat;
}

/**
 * Builds conversation seeds for one mailbox. The owner is whoever the
 * catalog is written to; the demo provider swaps that address for the
 * signed-in account at read time.
 */
export function createSeedBuilder(owner: Address) {
  return function thread(seed: Seed): ThreadDetail {
    const to = seed.to ?? [owner];
    const first: Message = {
      id: `msg_${seed.id}_0`,
      threadId: seed.id,
      from: seed.from,
      to,
      cc: seed.cc,
      date: seed.date,
      subject: seed.subject,
      snippet: preview(seed),
      html: seed.html,
      text: seed.text,
      attachments: seed.attachments ?? [],
    };
    const participants = [seed.from, ...to, ...(seed.cc ?? [])];
    const rest = (seed.replies ?? []).map((reply, index) => {
      const others = participants.filter(
        (address, position) =>
          address.email !== reply.from.email &&
          participants.findIndex((item) => item.email === address.email) ===
            position,
      );
      const replyTo =
        reply.to ??
        (others.length > 1
          ? others
          : reply.from.email === owner.email
            ? [seed.from]
            : [owner]);
      return {
        id: `msg_${seed.id}_${index + 1}`,
        threadId: seed.id,
        from: reply.from,
        to: replyTo,
        cc: reply.cc,
        date: reply.date,
        subject: seed.subject.startsWith("Re:")
          ? seed.subject
          : `Re: ${seed.subject}`,
        snippet: preview(reply),
        html: reply.html,
        text: reply.text,
        attachments: reply.attachments ?? ([] as Attachment[]),
      } satisfies Message;
    });
    const messages = [first, ...rest].sort((a, b) =>
      a.date.localeCompare(b.date),
    );
    const last = messages[messages.length - 1];
    return {
      id: seed.id,
      folder: seed.folder ?? "inbox",
      subject: seed.subject,
      from: last.from,
      snippet: last.snippet,
      date: last.date,
      unread: seed.unread ?? false,
      favorite: seed.favorite,
      hasAttachment: messages.some((message) =>
        message.attachments.some((file) => !file.inline),
      ),
      messageCount: messages.length,
      messages,
    };
  };
}

/** Turns plain paragraphs into the simplest possible HTML mail. */
export function paragraphs(text: string) {
  return text
    .trim()
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${paragraph.replace(/\n/g, "<br />")}</p>`)
    .join("\n");
}

/** A photo for a person in the sample mailbox, from a placeholder service. */
export function portrait(email: string) {
  return `https://i.pravatar.cc/160?u=${encodeURIComponent(email)}`;
}
