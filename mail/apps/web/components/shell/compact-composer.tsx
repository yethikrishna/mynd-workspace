import { useEffect, useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Icons } from "@/components/ui/icons";
import {
  RichTextComposer,
  RichTextEditor,
  RichTextToolbar,
} from "@/components/mail/rich-text-editor";
import { AddressField } from "@/components/mail/address-field";
import {
  SmartComposeBeam,
  SmartComposeMenu,
  type SmartComposeContext,
} from "@/components/mail/smart-compose";
import {
  addRedaktFooter,
} from "@redakt/core/mail/composer-footer";
import { useRecipientSuggestions } from "@redakt/core/mail/use-recipient-suggestions";
import type { ThemePreference } from "@redakt/core/preferences";
import { colors, elevation, fonts, radius, space } from "@/theme/tokens.stylex";
import type { ComposeInput, Message } from "@redakt/core/mail/types";

const styles = stylex.create({
  card: {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    gap: space[2],
    width: "100%",
    padding: space[3],
    borderRadius: radius["2xl"],
    borderWidth: 0,
    boxShadow: elevation.control,
    backgroundColor: colors.surface,
    "@media (prefers-reduced-motion: no-preference)": {
      transitionProperty: "opacity, transform",
      transitionDuration: "150ms",
      transitionTimingFunction: "ease-out",
    },
  },
  cardEnter: {
    opacity: 0,
    transform: "translateY(8px)",
  },
  cardIn: {
    opacity: 1,
    transform: "translateY(0)",
  },
  heading: {
    paddingInline: space[1],
    fontSize: fonts.captionSize,
    lineHeight: fonts.captionLine,
    fontWeight: 500,
    color: colors.textMuted,
  },
  chipRemove: {
    position: "relative",
    width: 16,
    height: 16,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 0,
    borderRadius: radius.full,
    backgroundColor: "transparent",
    color: colors.textFaint,
    cursor: "pointer",
    padding: 0,
    flexShrink: 0,
    "::before": {
      content: "",
      position: "absolute",
      insetBlock: -4,
      insetInline: -4,
    },
    "@media (hover: hover)": {
      ":hover": { color: colors.text, backgroundColor: colors.surfaceHover },
    },
  },
  chevron: {
    width: 16,
    height: 16,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    lineHeight: 0,
    flexShrink: 0,
    "@media (prefers-reduced-motion: no-preference)": {
      transitionProperty: "transform",
      transitionDuration: "150ms",
    },
  },
  chevronOpen: {
    transform: "rotate(180deg)",
  },
  message: {
    width: "100%",
    minHeight: 72,
    resize: "none",
    borderWidth: 0,
    backgroundColor: "transparent",
    color: colors.text,
    fontFamily: "inherit",
    fontSize: fonts.bodySize,
    lineHeight: fonts.bodyLine,
    outline: "none",
    "@media (max-width: 640px)": {
      fontSize: "16px",
    },
  },
  placeholder: {
    "::placeholder": {
      color: colors.textFaint,
      fontWeight: 450,
    },
  },
  attachments: {
    display: "flex",
    flexWrap: "wrap",
    gap: space[2],
  },
  file: {
    display: "inline-flex",
    alignItems: "center",
    gap: space[2],
    height: 32,
    maxWidth: "100%",
    paddingInlineStart: 4,
    paddingInlineEnd: space[2],
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceActive,
  },
  badge: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    minWidth: 36,
    height: 24,
    paddingInline: 6,
    borderRadius: 6,
    color: "oklch(0.99 0 0)",
    fontSize: fonts.microSize,
    fontWeight: 650,
    letterSpacing: fonts.microTrack,
    textTransform: "uppercase",
  },
  fileMeta: {
    display: "flex",
    alignItems: "baseline",
    gap: space[2],
    minWidth: 0,
  },
  fileName: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: fonts.captionSize,
    color: colors.text,
  },
  fileSize: {
    flexShrink: 0,
    fontSize: fonts.microSize,
    color: colors.textFaint,
    fontVariantNumeric: "tabular-nums",
  },
  foot: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space[3],
    paddingBlockStart: space[1],
    flexWrap: "wrap",
  },
  tools: {
    display: "flex",
    alignItems: "center",
    gap: space[2],
  },
  actions: {
    display: "flex",
    alignItems: "center",
    gap: space[2],
  },
  error: {
    fontSize: fonts.captionSize,
    lineHeight: fonts.captionLine,
    color: colors.text,
    textWrap: "pretty",
    paddingBlockStart: space[2],
  },
});

function joinList(items: string[]) {
  return items.join(", ");
}

function formatSize(value: number) {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function badgeColor(name: string) {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "png" || ext === "jpg" || ext === "jpeg" || ext === "webp") {
    return "oklch(0.72 0.14 75)";
  }
  if (ext === "gif") return "oklch(0.62 0.18 300)";
  if (ext === "pdf") return "oklch(0.62 0.18 25)";
  return "var(--color-5)";
}

function fileExt(name: string) {
  return (name.split(".").pop() ?? "file").slice(0, 4).toUpperCase();
}

function uniqueEmails(emails: string[]) {
  const seen = new Set<string>();
  const next: string[] = [];
  for (const email of emails) {
    const key = email.toLowerCase();
    if (!email || seen.has(key)) continue;
    seen.add(key);
    next.push(email);
  }
  return next;
}

export function draftFromMessage(
  mode: "reply" | "replyAll" | "forward",
  message: Message,
  userEmail: string,
  includeRedaktFooter = true,
): ComposeInput {
  const subject = message.subject;
  const self = userEmail.toLowerCase();
  if (mode === "forward") {
    const from = message.from.name
      ? `${message.from.name} <${message.from.email}>`
      : message.from.email;
    const footer = addRedaktFooter("", includeRedaktFooter);
    const forwarded = `---------- Forwarded message ----------\nFrom: ${from}\nDate: ${message.date}\nSubject: ${subject}\n\n${message.text ?? ""}`;
    return {
      to: "",
      cc: "",
      bcc: "",
      subject: subject.startsWith("Fwd:") ? subject : `Fwd: ${subject}`,
      text: `${footer}\n\n${forwarded}`,
      inReplyTo: message.id,
      threadId: message.threadId,
    };
  }
  const to =
    mode === "replyAll"
      ? uniqueEmails([
          message.from.email,
          ...message.to.map((address) => address.email),
          ...(message.cc ?? []).map((address) => address.email),
        ]).filter((email) => email.toLowerCase() !== self)
      : [message.from.email];
  return {
    to: joinList(to),
    cc: "",
    bcc: "",
    subject: subject.startsWith("Re:") ? subject : `Re: ${subject}`,
    text: addRedaktFooter("", includeRedaktFooter),
    inReplyTo: message.id,
    threadId: message.threadId,
  };
}

export function CompactComposer({
  accountId,
  mailboxEmail,
  mode,
  heading,
  initial,
  sending,
  animateEntrance = true,
  smartComposeEnabled,
  theme,
  onSend,
  onClose,
}: {
  accountId: string;
  mailboxEmail: string;
  mode: "reply" | "replyAll" | "forward";
  heading: string;
  initial: ComposeInput;
  sending: boolean;
  /** Animate only when the composer is entering from its hidden state. */
  animateEntrance?: boolean;
  smartComposeEnabled: boolean;
  theme: ThemePreference;
  onSend: (input: ComposeInput, files?: File[]) => Promise<string | null>;
  onClose: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [showCc, setShowCc] = useState(false);
  const [draft, setDraft] = useState<ComposeInput>(initial);
  const [files, setFiles] = useState<File[]>([]);
  const [entered, setEntered] = useState(!animateEntrance);
  const [sendError, setSendError] = useState("");
  const [smartComposeGenerating, setSmartComposeGenerating] = useState(false);
  const recipientSuggestions = useRecipientSuggestions(accountId, mailboxEmail);

  const editDraft = (patch: Partial<ComposeInput>) => {
    setSendError("");
    setDraft((current) => ({ ...current, ...patch }));
  };

  const editFiles = (next: (current: File[]) => File[]) => {
    setSendError("");
    setFiles(next);
  };

  useEffect(() => {
    if (!animateEntrance) return;
    const frame = requestAnimationFrame(() => {
      requestAnimationFrame(() => setEntered(true));
    });
    return () => cancelAnimationFrame(frame);
  }, [animateEntrance]);

  const dirty = Boolean(
    draft.to !== initial.to ||
      draft.cc !== initial.cc ||
      draft.bcc !== initial.bcc ||
      draft.text !== initial.text ||
      draft.html !== initial.html ||
      files.length,
  );

  const discard = () => {
    if (dirty && !window.confirm("Discard this draft?")) return;
    onClose();
  };

  const submit = async () => {
    const pending = (
      document.getElementById("reply-to") as HTMLInputElement | null
    )?.value.trim();
    const to = pending ? [draft.to, pending].filter(Boolean).join(", ") : draft.to;
    const error = await onSend({ ...draft, to }, files);
    if (error) {
      setSendError(error);
      const field = document.getElementById("reply-to");
      if (field) field.focus();
      return;
    }
    onClose();
  };
  const smartComposeContext: SmartComposeContext = {
    accountId,
    threadId: draft.threadId,
    subject: draft.subject,
    recipients: draft.to,
  };

  return (
    <div {...stylex.props(styles.card, entered ? styles.cardIn : styles.cardEnter)}>
      <SmartComposeBeam
        active={smartComposeGenerating}
        size="md"
        theme={theme}
        borderRadius={20}
        overlay
      >
        <span />
      </SmartComposeBeam>
      <div {...stylex.props(styles.heading)}>{heading}</div>
      <AddressField
        id="reply-to"
        label="To"
        value={draft.to}
        placeholder="recipient@example.com"
        suggestions={recipientSuggestions}
        errorId={sendError ? "reply-send-error" : undefined}
        onChange={(to) => editDraft({ to })}
        onEdit={() => setSendError("")}
        extra={
          <IconButton
            type="button"
            aria-label={showCc ? "Hide Cc and Bcc" : "Show Cc and Bcc"}
            aria-expanded={showCc}
            onClick={() => setShowCc((value) => !value)}
          >
            <span {...stylex.props(styles.chevron, showCc && styles.chevronOpen)}>
              <Icons.chevronDown size={13} />
            </span>
          </IconButton>
        }
      />
      {showCc ? (
        <>
          <AddressField
            id="reply-cc"
            label="Cc"
            value={draft.cc ?? ""}
            placeholder="cc@example.com"
            suggestions={recipientSuggestions}
            onChange={(cc) => editDraft({ cc })}
          />
          <AddressField
            id="reply-bcc"
            label="Bcc"
            value={draft.bcc ?? ""}
            placeholder="bcc@example.com"
            suggestions={recipientSuggestions}
            onChange={(bcc) => editDraft({ bcc })}
          />
        </>
      ) : null}
      <RichTextComposer
        initialText={draft.text}
        initialHtml={draft.html}
        onChange={(value) => editDraft(value)}
      >
        <RichTextEditor
          placeholder={mode === "forward" ? "Add a message…" : "Write a reply…"}
          autoFocus
          autoFocusSelection="rootStart"
          onEscape={discard}
          onSubmit={() => void submit()}
          smartCompose={{
            enabled: smartComposeEnabled,
            context: smartComposeContext,
          }}
        />
        {files.length ? (
          <div {...stylex.props(styles.attachments)}>
            {files.map((file, index) => (
              <div key={`${file.name}-${index}`} {...stylex.props(styles.file)}>
                <span
                  {...stylex.props(styles.badge)}
                  style={{ backgroundColor: badgeColor(file.name) }}
                >
                  {fileExt(file.name)}
                </span>
                <span {...stylex.props(styles.fileMeta)}>
                  <span {...stylex.props(styles.fileName)} title={file.name}>
                    {file.name}
                  </span>
                  <span {...stylex.props(styles.fileSize)}>{formatSize(file.size)}</span>
                </span>
                <button
                  type="button"
                  {...stylex.props(styles.chipRemove)}
                  aria-label={`Remove ${file.name}`}
                  onClick={() =>
                    editFiles((current) => current.filter((_, i) => i !== index))
                  }
                >
                  <Icons.close size={10} />
                </button>
              </div>
            ))}
          </div>
        ) : null}
        {sendError ? (
          <div id="reply-send-error" role="alert" {...stylex.props(styles.error)}>
            {sendError}
          </div>
        ) : null}
        <div {...stylex.props(styles.foot)}>
          <div {...stylex.props(styles.tools)}>
            <input
              ref={fileRef}
              type="file"
              multiple
              hidden
              onChange={(event) => {
                const next = Array.from(event.target.files ?? []);
                if (next.length) editFiles((current) => [...current, ...next]);
                event.target.value = "";
              }}
            />
            <RichTextToolbar>
              <IconButton
                type="button"
                aria-label="Attach files"
                onClick={() => fileRef.current?.click()}
              >
                <Icons.paperclip size={16} />
              </IconButton>
            </RichTextToolbar>
            <SmartComposeMenu
              context={smartComposeContext}
              draft={draft.text}
              enabled={smartComposeEnabled}
              theme={theme}
              onGeneratingChange={setSmartComposeGenerating}
            />
          </div>
          <div {...stylex.props(styles.actions)}>
            <Button type="button" variant="ghost" onClick={discard}>
              Discard
            </Button>
            <Button
              type="button"
              variant="soft"
              disabled={sending}
              onClick={() => void submit()}
            >
              {sending ? "Sending" : "Send"}
            </Button>
          </div>
        </div>
      </RichTextComposer>
    </div>
  );
}
