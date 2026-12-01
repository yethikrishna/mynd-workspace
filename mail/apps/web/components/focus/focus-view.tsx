import Link, { useRouter } from "@/components/routing/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { motion } from "motion/react";
import { BorderBeam } from "border-beam";
import * as stylex from "@stylexjs/stylex";
import { useMailShell } from "@/components/shell/app-shell";
import { PaneHeader } from "@/components/shell/pane-header";
import { FolderMark } from "@/components/mail/folder-mark";
import { FocusMark } from "@/components/ui/focus-mark";
import { SelectionCheckbox } from "@/components/mail/selection-checkbox";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Icons } from "@/components/ui/icons";
import { Menu } from "@/components/ui/menu";
import { usePrefersReducedMotion } from "@/components/ui/use-reduced-motion";
import {
  focusCategoryIds,
  type FocusCategory,
  type FocusItem,
  type FocusResult,
} from "@redakt/core/ai/focus";
import {
  createMockFocusCollections,
  createMockFocusResult,
} from "@redakt/core/ai/focus-mock";
import { formatShortWhen } from "@redakt/core/format";
import { followUpDays } from "@redakt/core/intelligence/follow-up";
import {
  mailFocusThreadHref,
  mailFolderHref,
  mailSettingsHref,
} from "@redakt/core/mail/routes";
import {
  persistThreadArchive,
  persistThreadCollection,
  persistThreadMove,
  persistThreadStarred,
  persistThreadUnread,
} from "@redakt/core/mail/thread-state";
import type { ThemePreference } from "@redakt/core/preferences";
import type {
  MailCapability,
  MailCollection,
  ThreadListPage,
} from "@redakt/core/mail/types";
import {
  colors,
  elevation,
  fonts,
  radius,
  space,
} from "@/theme/tokens.stylex";

const categoryDetails: Record<
  FocusCategory,
  {
    title: string;
    icon: (typeof Icons)[keyof typeof Icons];
  }
> = {
  needs_reply: {
    title: "Needs my reply",
    icon: Icons.reply,
  },
  deadline: {
    title: "Has a deadline",
    icon: Icons.clock,
  },
  waiting: {
    title: "Waiting on someone else",
    icon: Icons.forward,
  },
  informational: {
    title: "Informational",
    icon: Icons.mail,
  },
  low_priority: {
    title: "Probably low priority",
    icon: Icons.archived,
  },
};

const styles = stylex.create({
  viewport: {
    flex: 1,
    minHeight: 0,
    overflow: "auto",
    display: "flex",
    paddingBlock: space[5],
    paddingInline: space[5],
    backgroundColor: colors.canvas,
    "@media (max-width: 640px)": {
      paddingBlock: space[4],
      paddingInline: space[3],
    },
  },
  content: {
    flex: 1,
    minHeight: "100%",
    width: "100%",
    maxWidth: 920,
    marginInline: "auto",
    display: "flex",
    flexDirection: "column",
    gap: space[6],
  },
  state: {
    minHeight: 360,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    textAlign: "center",
    gap: space[3],
    padding: space[6],
    borderRadius: radius["2xl"],
    backgroundColor: colors.surface,
    boxShadow: elevation.control,
    "@media (max-width: 520px)": {
      minHeight: 300,
      padding: space[4],
    },
  },
  setupState: {
    minHeight: 520,
    flex: 1,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    textAlign: "center",
    paddingBlock: space[5],
    paddingInline: space[6],
    "@media (max-width: 520px)": {
      minHeight: 440,
      paddingBlock: space[4],
      paddingInline: 0,
    },
  },
  setupIllustrationMask: {
    position: "relative",
    width: "100%",
    maxWidth: 640,
    minWidth: 0,
    height: 360,
    flexShrink: 0,
    pointerEvents: "none",
    maskImage:
      "linear-gradient(to bottom, #000 0%, #000 24%, rgb(0 0 0 / 0.76) 42%, transparent 78%, transparent 100%)",
    "@media (max-width: 520px)": {
      height: 312,
    },
  },
  setupIllustrationFrame: {
    position: "absolute",
    insetBlockStart: space[2],
    insetInline: space[4],
    height: 326,
    "@media (max-width: 520px)": {
      insetInline: space[2],
      height: 278,
    },
  },
  setupIllustrationBeam: {
    width: "100%",
    height: "100%",
  },
  setupIllustration: {
    width: "100%",
    height: "100%",
    boxSizing: "border-box",
    overflow: "hidden",
    paddingBlockStart: space[6],
    paddingBlockEnd: space[4],
    paddingInline: space[4],
    textAlign: "start",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.line,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    boxShadow: elevation.panel,
    "@media (max-width: 520px)": {
      paddingBlockStart: space[5],
      paddingBlockEnd: space[3],
      paddingInline: space[3],
    },
  },
  previewMain: {
    position: "relative",
    height: "100%",
    width: "100%",
    maxWidth: 500,
    minWidth: 0,
    boxSizing: "border-box",
    marginInline: "auto",
    paddingInline: space[2],
  },
  previewGroups: {
    position: "relative",
    zIndex: 1,
    display: "flex",
    flexDirection: "column",
    gap: space[3],
  },
  previewSection: {
    minWidth: 0,
    display: "flex",
    flexDirection: "column",
    gap: 6,
  },
  previewSectionHeading: {
    height: 12,
    display: "flex",
    alignItems: "center",
    gap: 6,
    paddingInline: 4,
    color: colors.textFaint,
  },
  previewHeadingLine: {
    width: 72,
    height: 5,
    borderRadius: radius.full,
    backgroundColor: colors.textFaint,
    opacity: 0.48,
  },
  previewHeadingLineMedium: {
    width: 96,
  },
  previewHeadingLineLong: {
    width: 122,
  },
  previewCount: {
    width: 5,
    height: 5,
    borderRadius: radius.full,
    backgroundColor: colors.line,
  },
  previewGroup: {
    minWidth: 0,
    display: "grid",
    gridTemplateColumns: "6px minmax(0, 1fr) auto",
    alignItems: "center",
    columnGap: space[2],
    minHeight: 42,
    paddingBlock: space[2],
    paddingInline: space[3],
    borderRadius: radius.md,
    backgroundColor: colors.canvas,
    boxShadow: elevation.control,
    "@media (max-width: 520px)": {
      minHeight: 38,
      paddingBlock: 6,
      paddingInline: space[2],
    },
  },
  previewUnread: {
    width: 5,
    height: 5,
    borderRadius: radius.full,
    backgroundColor: colors.accent,
  },
  previewThread: {
    minWidth: 0,
    display: "flex",
    flexDirection: "column",
    gap: 5,
  },
  previewSubjectLine: {
    width: "64%",
    height: 6,
    borderRadius: radius.full,
    backgroundColor: colors.textMuted,
    opacity: 0.58,
  },
  previewSubjectLineShort: {
    width: "48%",
  },
  previewSubjectLineLong: {
    width: "78%",
  },
  previewReasonLine: {
    width: "42%",
    height: 4,
    borderRadius: radius.full,
    backgroundColor: colors.textFaint,
    opacity: 0.32,
  },
  previewReasonLineLong: {
    width: "58%",
  },
  previewWidget: {
    width: 46,
    height: 16,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceActive,
    "@media (max-width: 520px)": {
      width: 34,
      height: 14,
    },
  },
  setupCopy: {
    position: "relative",
    zIndex: 1,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: space[3],
    marginBlockStart: -144,
    "@media (max-width: 520px)": {
      marginBlockStart: -116,
    },
  },
  stateIcon: {
    width: 48,
    height: 48,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.xl,
    backgroundColor: colors.accentSoft,
    color: colors.accentText,
  },
  stateTitle: {
    margin: 0,
    color: colors.text,
    fontSize: fonts.displaySize,
    lineHeight: fonts.displayLine,
    letterSpacing: "-0.02em",
    fontWeight: 600,
    textWrap: "balance",
  },
  stateCopy: {
    margin: 0,
    maxWidth: "50ch",
    color: colors.textMuted,
    fontSize: fonts.bodySize,
    lineHeight: fonts.bodyLine,
    textWrap: "pretty",
  },
  stateActions: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexWrap: "wrap",
    gap: space[2],
    marginBlockStart: space[2],
  },
  primaryLink: {
    height: 32,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: space[2],
    paddingInlineStart: 10,
    paddingInlineEnd: 12,
    borderRadius: radius.lg,
    backgroundColor: colors.text,
    color: colors.surface,
    fontSize: fonts.uiSize,
    lineHeight: fonts.uiLine,
    fontWeight: 500,
    textDecoration: "none",
    ":active": { transform: "scale(0.96)" },
    "@media (prefers-reduced-motion: no-preference)": {
      transitionProperty: "transform, opacity",
      transitionDuration: "150ms",
      transitionTimingFunction: "ease-out",
    },
    "@media (hover: hover)": { ":hover": { opacity: 0.88 } },
  },
  secondaryLink: {
    height: 32,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    paddingInline: 10,
    borderRadius: radius.lg,
    color: colors.textMuted,
    fontSize: fonts.uiSize,
    lineHeight: fonts.uiLine,
    fontWeight: 500,
    textDecoration: "none",
    "@media (hover: hover)": {
      ":hover": { backgroundColor: colors.surfaceHover, color: colors.text },
    },
  },
  groups: {
    display: "flex",
    flexDirection: "column",
    gap: `calc(${space[7]} + ${space[6]})`,
    "@media (max-width: 640px)": {
      gap: `calc(${space[7]} + ${space[4]})`,
    },
  },
  groupsAfterBanner: {
    marginBlockStart: space[7],
  },
  group: {
    display: "flex",
    flexDirection: "column",
    gap: space[4],
  },
  groupHeading: {
    display: "flex",
    alignItems: "center",
    gap: space[2],
    paddingInline: space[1],
  },
  groupIcon: {
    width: 16,
    height: 16,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    color: colors.textMuted,
  },
  groupTitleRow: {
    display: "flex",
    alignItems: "baseline",
    gap: space[2],
  },
  groupTitle: {
    margin: 0,
    color: colors.text,
    fontSize: fonts.titleSize,
    lineHeight: fonts.titleLine,
    fontWeight: 600,
  },
  count: {
    color: colors.textFaint,
    fontSize: fonts.titleSize,
    lineHeight: fonts.titleLine,
    fontWeight: 600,
    fontVariantNumeric: "tabular-nums",
  },
  list: {
    display: "flex",
    flexDirection: "column",
    gap: space[2],
    margin: 0,
    padding: 0,
    listStyle: "none",
  },
  itemCard: {
    position: "relative",
    minHeight: 112,
    paddingBlock: space[3],
    paddingInline: space[3],
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    boxShadow: elevation.control,
    "@media (prefers-reduced-motion: no-preference)": {
      transitionProperty: "background-color, opacity",
      transitionDuration: "150ms",
      transitionTimingFunction: "ease-out",
    },
  },
  itemCardSelected: {
    backgroundColor: colors.surfaceActive,
  },
  itemCardBusy: {
    opacity: 0.6,
  },
  itemHeader: {
    minWidth: 0,
    display: "grid",
    gridTemplateColumns: "16px minmax(0, 1fr) auto",
    alignItems: "center",
    columnGap: space[3],
    rowGap: space[1],
    "@media (max-width: 560px)": {
      gridTemplateColumns: "16px minmax(0, 1fr)",
    },
  },
  selectionCell: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gridColumn: "1",
  },
  subjectLink: {
    minWidth: 0,
    display: "inline-flex",
    alignItems: "center",
    gap: space[2],
    color: colors.text,
    textDecoration: "none",
    borderRadius: radius.sm,
    ":focus-visible": {
      outlineWidth: 2,
      outlineStyle: "solid",
      outlineColor: colors.accent,
      outlineOffset: 2,
    },
    "@media (hover: hover)": {
      ":hover": { color: colors.accentText },
    },
  },
  subjectText: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: fonts.uiSize,
    lineHeight: fonts.uiLine,
    fontWeight: 520,
  },
  subjectUnread: {
    fontWeight: 650,
  },
  unreadDot: {
    width: 6,
    height: 6,
    flexShrink: 0,
    borderRadius: radius.full,
    backgroundColor: colors.accent,
  },
  senderDate: {
    gridColumn: "3",
    minWidth: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: space[2],
    "@media (max-width: 560px)": {
      gridColumn: "2",
      justifyContent: "flex-start",
    },
  },
  senderIdentity: {
    minWidth: 0,
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
  },
  sender: {
    maxWidth: 180,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: colors.textFaint,
    fontSize: fonts.captionSize,
    lineHeight: fonts.captionLine,
  },
  metaSeparator: {
    color: colors.line,
    fontSize: fonts.microSize,
  },
  date: {
    color: colors.textFaint,
    fontSize: fonts.captionSize,
    lineHeight: fonts.captionLine,
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
  },
  reason: {
    marginBlockStart: space[2],
    marginBlockEnd: 0,
    marginInlineStart: `calc(16px + ${space[3]})`,
    marginInlineEnd: 0,
    maxWidth: "68ch",
    color: colors.textMuted,
    fontSize: fonts.bodySize,
    lineHeight: fonts.bodyLine,
    textWrap: "pretty",
  },
  itemFooter: {
    marginBlockStart: space[3],
    marginInlineStart: `calc(16px + ${space[3]})`,
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: space[2],
    "@media (max-width: 560px)": {
      marginInlineStart: 0,
    },
  },
  intelligence: {
    minWidth: 0,
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: space[3],
  },
  metadata: {
    display: "inline-flex",
    alignItems: "center",
    gap: space[2],
    minHeight: 28,
    color: colors.textFaint,
    whiteSpace: "nowrap",
  },
  metadataText: {
    minHeight: 16,
    display: "inline-flex",
    alignItems: "center",
    fontSize: fonts.microSize,
    lineHeight: fonts.microLine,
    fontWeight: 550,
  },
  metadataIcon: {
    width: 16,
    height: 16,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  confidenceMeter: {
    display: "flex",
    alignItems: "flex-end",
    justifyContent: "center",
    gap: 2,
    height: 12,
  },
  confidenceBar: {
    width: 3,
    height: 5,
    borderRadius: radius.full,
    backgroundColor: colors.line,
  },
  confidenceBarMedium: {
    height: 8,
  },
  confidenceBarHigh: {
    height: 12,
  },
  confidenceBarActive: {
    backgroundColor: colors.accent,
  },
  replyReady: {
    color: colors.accentText,
    textDecoration: "none",
    borderRadius: radius.sm,
    ":focus-visible": {
      outlineWidth: 2,
      outlineStyle: "solid",
      outlineColor: colors.accent,
      outlineOffset: 2,
    },
    "@media (hover: hover)": {
      ":hover": { textDecoration: "underline" },
    },
  },
  itemActions: {
    display: "flex",
    alignItems: "center",
    gap: space[1],
    marginInlineStart: "auto",
    opacity: 0,
    visibility: "hidden",
    pointerEvents: "none",
    "@media (prefers-reduced-motion: no-preference)": {
      transitionProperty: "opacity",
      transitionDuration: "150ms",
      transitionTimingFunction: "ease-out",
    },
    "@media (hover: none)": {
      opacity: 1,
      visibility: "visible",
      pointerEvents: "auto",
    },
  },
  itemActionsOpen: {
    opacity: 1,
    visibility: "visible",
    pointerEvents: "auto",
  },
  actionStack: {
    width: "100%",
    display: "flex",
    flexDirection: "column",
  },
  actionMessage: {
    margin: 0,
    minHeight: 0,
    color: colors.textFaint,
    fontSize: fonts.captionSize,
    lineHeight: fonts.captionLine,
  },
  actionMessageVisible: {
    display: "flex",
    alignItems: "center",
    minHeight: 32,
  },
  actionMessageStandalone: {
    paddingBlockStart: space[2],
    paddingBlockEnd: space[2],
    paddingInline: space[3],
    borderRadius: radius.xl,
    backgroundColor: colors.shell,
    boxShadow: elevation.control,
  },
  actionError: {
    color: colors.danger,
  },
  toolbar: {
    width: "100%",
    minWidth: 0,
    display: "flex",
    alignItems: "center",
    gap: space[1],
  },
  toolbarSelection: {
    minWidth: 32,
    minHeight: 32,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.lg,
    "@media (hover: hover)": {
      ":hover": { backgroundColor: colors.surfaceHover },
    },
  },
  toolbarCount: {
    marginInline: space[1],
    color: colors.textMuted,
    fontSize: fonts.captionSize,
    lineHeight: fonts.captionLine,
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
    "@media (max-width: 520px)": {
      display: "none",
    },
  },
  toolbarSpacer: {
    flex: 1,
  },
  sampleBadge: {
    minHeight: 28,
    display: "inline-flex",
    alignItems: "center",
    gap: space[2],
    paddingInline: space[2],
    borderWidth: 0,
    borderRadius: radius.full,
    backgroundColor: colors.accentSoft,
    color: colors.accentText,
    cursor: "pointer",
    fontFamily: "inherit",
    fontSize: fonts.microSize,
    lineHeight: fonts.microLine,
    fontWeight: 600,
    whiteSpace: "nowrap",
    ":active": { transform: "scale(0.96)" },
    "@media (prefers-reduced-motion: no-preference)": {
      transitionProperty: "transform, background-color",
      transitionDuration: "150ms",
      transitionTimingFunction: "ease-out",
    },
    "@media (hover: hover)": {
      ":hover": { backgroundColor: colors.surfaceHover },
    },
  },
  sampleBadgeClose: { opacity: 0.72 },
});

const previewItems = [
  {
    id: "reply",
    icon: Icons.reply,
    heading: styles.previewHeadingLineMedium,
    subject: styles.previewSubjectLineLong,
    reason: styles.previewReasonLineLong,
  },
  {
    id: "deadline",
    icon: Icons.clock,
    heading: styles.previewHeadingLine,
    subject: styles.previewSubjectLine,
    reason: styles.previewReasonLine,
  },
  {
    id: "waiting",
    icon: Icons.forward,
    heading: styles.previewHeadingLineLong,
    subject: styles.previewSubjectLineShort,
    reason: styles.previewReasonLineLong,
  },
];

type StoredFocus = {
  snapshot: FocusResult | null;
  stale: boolean;
  /** The worker accepted a refresh; poll for the result. */
  refreshing?: boolean;
};

type LoadState =
  // idle and checking (reading the stored result) render nothing; loading
  // means a full classification is running.
  | { status: "idle" | "checking" | "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; result: FocusResult };

function FocusSetupIllustration({ theme }: { theme: ThemePreference }) {
  const reduce = usePrefersReducedMotion();

  return (
    <div aria-hidden="true" {...stylex.props(styles.setupIllustrationMask)}>
      <div {...stylex.props(styles.setupIllustrationFrame)}>
        <BorderBeam
          size="md"
          colorVariant="colorful"
          strength={0.45}
          duration={5}
          active={!reduce}
          theme={theme === "system" ? "auto" : theme}
          borderRadius={14}
          {...stylex.props(styles.setupIllustrationBeam)}
        >
          <div {...stylex.props(styles.setupIllustration)}>
            <div {...stylex.props(styles.previewMain)}>
              <div {...stylex.props(styles.previewGroups)}>
                {previewItems.map((item, index) => {
                  const PreviewIcon = item.icon;
                  return (
                    <div key={item.id} {...stylex.props(styles.previewSection)}>
                      <div {...stylex.props(styles.previewSectionHeading)}>
                        <PreviewIcon size={10} />
                        <span
                          {...stylex.props(
                            styles.previewHeadingLine,
                            item.heading,
                          )}
                        />
                        <span {...stylex.props(styles.previewCount)} />
                      </div>
                      <motion.div
                        {...stylex.props(styles.previewGroup)}
                        initial={false}
                        animate={
                          reduce
                            ? { opacity: 1, x: 0 }
                            : {
                                opacity: [0.52, 0.52, 1, 1, 0.52],
                                x: [4, 4, 0, 0, 4],
                              }
                        }
                        transition={
                          reduce
                            ? undefined
                            : {
                                duration: 6.4,
                                repeat: Infinity,
                                delay: index * 1.05,
                                ease: "easeInOut",
                                times: [0, 0.12, 0.28, 0.62, 1],
                              }
                        }
                      >
                        <span {...stylex.props(styles.previewUnread)} />
                        <span {...stylex.props(styles.previewThread)}>
                          <span
                            {...stylex.props(
                              styles.previewSubjectLine,
                              item.subject,
                            )}
                          />
                          <span
                            {...stylex.props(
                              styles.previewReasonLine,
                              item.reason,
                            )}
                          />
                        </span>
                        <span {...stylex.props(styles.previewWidget)} />
                      </motion.div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </BorderBeam>
      </div>
    </div>
  );
}

type FocusItemMutation = (item: FocusItem) => Promise<FocusItem | null>;

export function FocusView() {
  const router = useRouter();
  const {
    account,
    aiSettings,
    collections,
    demoMode,
    preferences,
    adjustArchiveCounts,
    adjustMoveCounts,
    adjustStarredCounts,
    adjustUnreadCounts,
    updateThreadViewUnread,
  } = useMailShell();
  const [state, setState] = useState<LoadState>({ status: "idle" });
  const [selectedThreadIds, setSelectedThreadIds] = useState<Set<string>>(
    new Set(),
  );
  const [busyThreadIds, setBusyThreadIds] = useState<Set<string>>(new Set());
  const [actionStatus, setActionStatus] = useState("");
  const [actionError, setActionError] = useState("");
  const [sampleDataEnabled, setSampleDataEnabled] = useState(demoMode);
  const started = useRef(false);
  const sampleMode = demoMode && sampleDataEnabled;
  const focusEnabled = demoMode ? sampleMode : aiSettings.enabled;
  const focusCollections = useMemo(
    () =>
      sampleMode
        ? createMockFocusCollections(account.connector, collections)
        : collections,
    [account.connector, collections, sampleMode],
  );
  const focusCapabilities = useMemo(
    () =>
      sampleMode
        ? ([
            ...new Set<MailCapability>([
              ...account.capabilities,
              "star",
              "spam",
              "trash",
              "collections",
            ]),
          ] satisfies MailCapability[])
        : account.capabilities,
    [account.capabilities, sampleMode],
  );

  const [refreshing, setRefreshing] = useState(false);

  const focusUrl = `/api/mail/focus?account=${encodeURIComponent(account.id)}`;

  // Runs a full classification. Slow: it waits on the AI service.
  const classify = useCallback(async (): Promise<
    { result: FocusResult } | { error: string }
  > => {
    const response = await fetch(focusUrl, { method: "POST" }).catch(() => null);
    const json = response
      ? ((await response.json().catch(() => null)) as
          | (FocusResult & { error?: string })
          | null)
      : null;
    if (!response?.ok || !json || !Array.isArray(json.items)) {
      return {
        error:
          json?.error ??
          "Focus could not finish. Check your connection and try again.",
      };
    }
    return { result: json };
  }, [focusUrl]);

  const readStored = useCallback(
    () =>
      fetch(focusUrl)
        .then((response) =>
          response.ok ? (response.json() as Promise<StoredFocus>) : null,
        )
        .catch(() => null),
    [focusUrl],
  );

  // Each load gets a token so a superseded poll stops quietly.
  const loadToken = useRef(0);

  // Waits for the worker to finish updating the stored result. Resolves
  // null if it has not within the time limit.
  const waitForWorker = useCallback(async (token: number) => {
    const deadline = Date.now() + 45_000;
    while (Date.now() < deadline) {
      await new Promise((resolve) => window.setTimeout(resolve, 2_500));
      if (loadToken.current !== token) return null;
      const stored = await readStored();
      if (stored?.snapshot && !stored.stale) return stored.snapshot;
      // The worker will not deliver: stop waiting and classify here.
      if (stored && !stored.refreshing) return null;
    }
    return null;
  }, [readStored]);

  // Reclassifies while the current result stays on screen.
  const refresh = useCallback(async () => {
    setRefreshing(true);
    setActionStatus("");
    setActionError("");
    const outcome = await classify();
    setRefreshing(false);
    if ("error" in outcome) {
      setActionStatus(`Showing earlier results. ${outcome.error}`);
      return;
    }
    const ids = new Set(outcome.result.items.map((item) => item.thread.id));
    setSelectedThreadIds(
      (current) => new Set([...current].filter((id) => ids.has(id))),
    );
    setState({ status: "ready", result: outcome.result });
  }, [classify]);

  const load = useCallback(async () => {
    setSelectedThreadIds(new Set());
    setActionStatus("");
    setActionError("");
    if (sampleMode) {
      setState({ status: "loading" });
      const response = await fetch(
        `/api/mail/threads?account=${encodeURIComponent(account.id)}&folder=inbox&limit=20`,
      ).catch(() => null);
      const page = response
        ? ((await response.json().catch(() => null)) as ThreadListPage | null)
        : null;
      if (!response?.ok || !page || !Array.isArray(page.threads)) {
        setState({
          status: "error",
          message: "Sample mail could not load. Refresh the page and try again.",
        });
        return;
      }
      setState({
        status: "ready",
        result: createMockFocusResult(page.threads, focusCollections),
      });
      return;
    }

    // The stored result comes back without waiting on AI. Show it, then
    // update it in the background if the inbox moved on since: through the
    // worker when it took the job, or by classifying here.
    const token = ++loadToken.current;
    setState({ status: "checking" });
    const stored = await readStored();
    if (stored?.snapshot && Array.isArray(stored.snapshot.items)) {
      setState({ status: "ready", result: stored.snapshot });
      if (!stored.stale) return;
      if (!stored.refreshing) {
        void refresh();
        return;
      }
      setRefreshing(true);
      const updated = await waitForWorker(token);
      if (loadToken.current !== token) return;
      setRefreshing(false);
      if (updated) setState({ status: "ready", result: updated });
      else void refresh();
      return;
    }

    setState({ status: "loading" });
    if (stored?.refreshing) {
      const updated = await waitForWorker(token);
      if (loadToken.current !== token) return;
      if (updated) {
        setState({ status: "ready", result: updated });
        return;
      }
    }
    const outcome = await classify();
    setState(
      "error" in outcome
        ? { status: "error", message: outcome.error }
        : { status: "ready", result: outcome.result },
    );
  }, [account.id, classify, focusCollections, readStored, refresh, sampleMode, waitForWorker]);

  useEffect(() => {
    if (!focusEnabled || started.current) return;
    started.current = true;
    void load();
  }, [focusEnabled, load]);

  const result = state.status === "ready" ? state.result : null;
  const focusItems = useMemo(() => result?.items ?? [], [result]);
  const selectedItems = useMemo(
    () =>
      focusItems.filter((item) => selectedThreadIds.has(item.thread.id)),
    [focusItems, selectedThreadIds],
  );

  const mutateItems = useCallback(
    async (
      targets: FocusItem[],
      mutation: FocusItemMutation,
      successMessage: (count: number) => string,
    ) => {
      const uniqueTargets = Array.from(
        new Map(targets.map((item) => [item.thread.id, item])).values(),
      );
      if (uniqueTargets.length === 0) return 0;
      const targetIds = new Set(uniqueTargets.map((item) => item.thread.id));
      setBusyThreadIds((current) => new Set([...current, ...targetIds]));
      setActionError("");
      setActionStatus("");

      const outcomes = await Promise.all(
        uniqueTargets.map(async (item) => {
          try {
            return {
              id: item.thread.id,
              ok: true as const,
              next: await mutation(item),
            };
          } catch {
            return { id: item.thread.id, ok: false as const };
          }
        }),
      );
      const successful = outcomes.filter(
        (
          outcome,
        ): outcome is {
          id: string;
          ok: true;
          next: FocusItem | null;
        } => outcome.ok,
      );
      const replacements = new Map(
        successful.map((outcome) => [outcome.id, outcome.next]),
      );
      const successfulIds = new Set(successful.map((outcome) => outcome.id));

      setState((current) => {
        if (current.status !== "ready") return current;
        const items = current.result.items.flatMap((item) => {
          if (!replacements.has(item.thread.id)) return [item];
          const next = replacements.get(item.thread.id);
          return next ? [next] : [];
        });
        return {
          status: "ready",
          result: { ...current.result, items, total: items.length },
        };
      });
      setSelectedThreadIds(
        (current) =>
          new Set([...current].filter((id) => !successfulIds.has(id))),
      );
      setBusyThreadIds(
        (current) => new Set([...current].filter((id) => !targetIds.has(id))),
      );
      if (successful.length > 0) {
        setActionStatus(successMessage(successful.length));
      }
      const failedCount = outcomes.length - successful.length;
      if (failedCount > 0) {
        setActionError(
          `${failedCount} ${failedCount === 1 ? "conversation was" : "conversations were"} not updated. Try the action again.`,
        );
      }
      return successful.length;
    },
    [],
  );

  const markItemsUnread = useCallback(
    (targets: FocusItem[], unread: boolean) =>
      mutateItems(
        targets,
        async (item) => {
          if (item.thread.unread === unread) return item;
          if (!sampleMode) {
            await persistThreadUnread(account.id, item.thread.id, unread);
            adjustUnreadCounts("inbox", unread ? 1 : -1);
            updateThreadViewUnread(item.thread.id, unread);
          }
          return { ...item, thread: { ...item.thread, unread } };
        },
        (count) =>
          `${count} ${count === 1 ? "conversation" : "conversations"} marked ${unread ? "unread" : "read"}.`,
      ),
    [
      account.id,
      adjustUnreadCounts,
      mutateItems,
      sampleMode,
      updateThreadViewUnread,
    ],
  );

  const archiveItems = useCallback(
    (targets: FocusItem[]) =>
      mutateItems(
        targets,
        async (item) => {
          const fromFolder = item.thread.folder || "inbox";
          if (!sampleMode) {
            await persistThreadArchive(account.id, item.thread.id, fromFolder);
            adjustArchiveCounts(fromFolder, item.thread.unread, 1);
          }
          return null;
        },
        (count) =>
          `${count} ${count === 1 ? "conversation" : "conversations"} archived.`,
      ),
    [account.id, adjustArchiveCounts, mutateItems, sampleMode],
  );

  const moveItems = useCallback(
    (targets: FocusItem[], destination: "spam" | "trash") =>
      mutateItems(
        targets,
        async (item) => {
          const fromFolder = item.thread.folder || "inbox";
          if (!sampleMode) {
            await persistThreadMove(
              account.id,
              item.thread.id,
              destination,
              fromFolder,
            );
            adjustMoveCounts(fromFolder, destination, item.thread.unread, 1);
          }
          return null;
        },
        (count) =>
          `${count} ${count === 1 ? "conversation" : "conversations"} moved to ${destination}.`,
      ),
    [account.id, adjustMoveCounts, mutateItems, sampleMode],
  );

  const starItems = useCallback(
    (targets: FocusItem[], starred: boolean) =>
      mutateItems(
        targets,
        async (item) => {
          if (Boolean(item.thread.favorite) === starred) return item;
          if (!sampleMode) {
            await persistThreadStarred(account.id, item.thread.id, starred);
            adjustStarredCounts(starred, 1);
          }
          return { ...item, thread: { ...item.thread, favorite: starred } };
        },
        (count) =>
          `${count} ${count === 1 ? "conversation" : "conversations"} ${starred ? "starred" : "unstarred"}.`,
      ),
    [account.id, adjustStarredCounts, mutateItems, sampleMode],
  );

  const updateCollection = useCallback(
    async (
      targets: FocusItem[],
      collection: MailCollection,
      selected: boolean,
    ) => {
      const succeeded = await mutateItems(
        targets,
        async (item) => {
          if (!sampleMode) {
            await persistThreadCollection(
              account.id,
              item.thread.id,
              collection.id,
              collection.kind === "folder" ? true : selected,
              item.thread.folder || "inbox",
            );
          }
          if (collection.kind === "folder") return null;
          const collectionIds = new Set(item.thread.collectionIds ?? []);
          if (selected) collectionIds.add(collection.id);
          else collectionIds.delete(collection.id);
          return {
            ...item,
            thread: { ...item.thread, collectionIds: [...collectionIds] },
          };
        },
        (count) =>
          `${collection.kind === "folder" ? "Moved" : selected ? "Added" : "Removed"} ${count} ${count === 1 ? "conversation" : "conversations"} ${collection.kind === "folder" ? `to ${collection.name}` : `${selected ? "to" : "from"} ${collection.name}`}.`,
      );
      if (succeeded > 0 && !sampleMode) router.refresh();
      return succeeded;
    },
    [account.id, mutateItems, router, sampleMode],
  );

  const toggleThread = useCallback((threadId: string) => {
    setSelectedThreadIds((current) => {
      const next = new Set(current);
      if (next.has(threadId)) next.delete(threadId);
      else next.add(threadId);
      return next;
    });
  }, []);

  const toggleAll = useCallback(() => {
    setSelectedThreadIds((current) => {
      const allSelected =
        focusItems.length > 0 &&
        focusItems.every((item) => current.has(item.thread.id));
      return allSelected
        ? new Set()
        : new Set(focusItems.map((item) => item.thread.id));
    });
  }, [focusItems]);

  const total = result?.total;
  const selectedCount = selectedItems.length;
  const actionMessage = actionError || actionStatus;
  return (
    <>
      <PaneHeader
        title="Focus"
        titleHidden
        meta={
          focusEnabled
            ? selectedCount > 0
              ? `${selectedCount} selected`
              : refreshing
                ? "Updating…"
                : typeof total === "number"
                ? `${total} ${total === 1 ? "conversation" : "conversations"}`
                : undefined
            : undefined
        }
        tools={
          focusEnabled ? (
            <FocusToolbar
              accountCapabilities={focusCapabilities}
              collections={focusCollections}
              items={focusItems}
              selectedItems={selectedItems}
              selectedThreadIds={selectedThreadIds}
              sampleMode={sampleMode}
              busy={busyThreadIds.size > 0}
              loading={
                state.status === "idle" ||
                state.status === "checking" ||
                state.status === "loading" ||
                refreshing
              }
              onToggleAll={toggleAll}
              onMarkUnread={markItemsUnread}
              onArchive={archiveItems}
              onCollection={updateCollection}
              onStar={starItems}
              onMove={moveItems}
              onRefresh={result && !sampleMode ? refresh : load}
              onDisableSampleData={() => setSampleDataEnabled(false)}
            />
          ) : undefined
        }
      />
      <div
        aria-busy={
          state.status === "idle" ||
          state.status === "checking" ||
          state.status === "loading" ||
          undefined
        }
        {...stylex.props(styles.viewport)}
      >
        <div {...stylex.props(styles.content)}>
          {!focusEnabled ? (
            <div {...stylex.props(styles.setupState)}>
              <FocusSetupIllustration theme={preferences.theme} />
              <div {...stylex.props(styles.setupCopy)}>
                <h2 {...stylex.props(styles.stateTitle)}>
                  Make the inbox explain itself
                </h2>
                <p {...stylex.props(styles.stateCopy)}>
                  Turn on Focus to see what needs a reply, what has a deadline,
                  and what can wait. No mail is processed until you opt in.
                </p>
                <div {...stylex.props(styles.stateActions)}>
                  <Link
                    href={mailSettingsHref("ai")}
                    {...stylex.props(styles.primaryLink)}
                  >
                    Set up Focus
                  </Link>
                  {demoMode ? (
                    <Button
                      type="button"
                      variant="ghost"
                      autoFocus
                      onClick={() => setSampleDataEnabled(true)}
                    >
                      Use sample data
                    </Button>
                  ) : (
                    <Link
                      href={mailFolderHref("inbox", undefined, account.id)}
                      {...stylex.props(styles.secondaryLink)}
                    >
                      Back to Inbox
                    </Link>
                  )}
                </div>
              </div>
            </div>
          ) : state.status === "idle" || state.status === "checking" ? null : state.status === "loading" ? (
            <div role="status" {...stylex.props(styles.setupState)}>
              <FocusSetupIllustration theme={preferences.theme} />
              <div {...stylex.props(styles.setupCopy)}>
                <h2 {...stylex.props(styles.stateTitle)}>
                  Finding what needs attention
                </h2>
                <p {...stylex.props(styles.stateCopy)}>
                  {sampleMode
                    ? "Preparing sample classifications without contacting an AI service."
                    : "Classifying recent conversations. Uncertain results get a closer look automatically."}
                </p>
              </div>
            </div>
          ) : state.status === "error" ? (
            <div role="alert" {...stylex.props(styles.state)}>
              <span aria-hidden="true" {...stylex.props(styles.stateIcon)}>
                <FocusMark size={24} />
              </span>
              <h2 {...stylex.props(styles.stateTitle)}>Focus could not finish</h2>
              <p {...stylex.props(styles.stateCopy)}>{state.message}</p>
              <div {...stylex.props(styles.stateActions)}>
                <Button type="button" onClick={() => void load()}>
                  Try again
                </Button>
                <Link
                  href={mailSettingsHref("ai")}
                  {...stylex.props(styles.secondaryLink)}
                >
                  AI settings
                </Link>
              </div>
            </div>
          ) : result?.items.length === 0 ? (
            <div {...stylex.props(styles.state)}>
              <span aria-hidden="true" {...stylex.props(styles.stateIcon)}>
                <Icons.check size={24} />
              </span>
              <h2 {...stylex.props(styles.stateTitle)}>Your inbox is clear</h2>
              <p {...stylex.props(styles.stateCopy)}>
                Focus did not find any recent inbox conversations to classify.
              </p>
              <Link
                href={mailFolderHref("inbox", undefined, account.id)}
                {...stylex.props(styles.primaryLink)}
              >
                Open Inbox
              </Link>
            </div>
          ) : result ? (
            <>
              <div {...stylex.props(styles.actionStack)}>
                <p
                  role={actionError ? "alert" : "status"}
                  aria-live={actionError ? "assertive" : "polite"}
                  aria-atomic="true"
                  {...stylex.props(
                    styles.actionMessage,
                    Boolean(actionMessage) && styles.actionMessageVisible,
                    Boolean(actionMessage) && styles.actionMessageStandalone,
                    Boolean(actionError) && styles.actionError,
                  )}
                >
                  {actionMessage}
                </p>
              </div>
              <div {...stylex.props(styles.groups)}>
                {focusCategoryIds.map((category) => {
                  const items = result.items
                    .filter((item) => item.category === category)
                    .toSorted(
                      (left, right) =>
                        new Date(right.thread.date).getTime() -
                        new Date(left.thread.date).getTime(),
                    );
                  return items.length ? (
                    <FocusGroup
                      key={category}
                      accountId={account.id}
                      accountCapabilities={focusCapabilities}
                      category={category}
                      collections={focusCollections}
                      items={items}
                      selectedThreadIds={selectedThreadIds}
                      busyThreadIds={busyThreadIds}
                      onToggle={toggleThread}
                      onMarkUnread={markItemsUnread}
                      onArchive={archiveItems}
                      onCollection={updateCollection}
                      onStar={starItems}
                      onMove={moveItems}
                    />
                  ) : null;
                })}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </>
  );
}

function FocusToolbar({
  accountCapabilities,
  collections,
  items,
  selectedItems,
  selectedThreadIds,
  sampleMode,
  busy,
  loading,
  onToggleAll,
  onMarkUnread,
  onArchive,
  onCollection,
  onStar,
  onMove,
  onRefresh,
  onDisableSampleData,
}: {
  accountCapabilities: string[];
  collections: MailCollection[];
  items: FocusItem[];
  selectedItems: FocusItem[];
  selectedThreadIds: ReadonlySet<string>;
  sampleMode: boolean;
  busy: boolean;
  loading: boolean;
  onToggleAll: () => void;
  onMarkUnread: (items: FocusItem[], unread: boolean) => Promise<number>;
  onArchive: (items: FocusItem[]) => Promise<number>;
  onCollection: (
    items: FocusItem[],
    collection: MailCollection,
    selected: boolean,
  ) => Promise<number>;
  onStar: (items: FocusItem[], starred: boolean) => Promise<number>;
  onMove: (items: FocusItem[], destination: "spam" | "trash") => Promise<number>;
  onRefresh: () => Promise<void>;
  onDisableSampleData: () => void;
}) {
  const allSelected =
    items.length > 0 && items.every((item) => selectedThreadIds.has(item.thread.id));
  const partlySelected = selectedItems.length > 0 && !allSelected;
  const anyUnread = selectedItems.some((item) => item.thread.unread);
  const allStarred =
    selectedItems.length > 0 &&
    selectedItems.every((item) => item.thread.favorite);
  const canMarkUnread = accountCapabilities.includes("markUnread");
  const canArchive = accountCapabilities.includes("archive");
  const canTrash = accountCapabilities.includes("trash");
  const canManageCollections =
    accountCapabilities.includes("collections") && collections.length > 0;

  return (
    <div {...stylex.props(styles.toolbar)}>
      {items.length > 0 ? (
        <label {...stylex.props(styles.toolbarSelection)}>
          <SelectionCheckbox
            checked={allSelected}
            indeterminate={partlySelected}
            aria-label={allSelected ? "Deselect all conversations" : "Select all conversations"}
            disabled={busy}
            onClick={onToggleAll}
          />
        </label>
      ) : null}
      {selectedItems.length > 0 ? (
        <>
          <span {...stylex.props(styles.toolbarCount)}>
            {selectedItems.length} selected
          </span>
          {canMarkUnread ? (
            <IconButton
              type="button"
              disabled={busy}
              aria-label={anyUnread ? "Mark selected as read" : "Mark selected as unread"}
              title={anyUnread ? "Mark selected as read" : "Mark selected as unread"}
              onClick={() => void onMarkUnread(selectedItems, !anyUnread)}
            >
              {anyUnread ? <Icons.check size={15} /> : <Icons.unreadMail size={15} />}
            </IconButton>
          ) : null}
          {canArchive ? (
            <IconButton
              type="button"
              disabled={busy}
              aria-label="Archive selected conversations"
              title="Archive selected"
              onClick={() => void onArchive(selectedItems)}
            >
              <Icons.archived size={15} />
            </IconButton>
          ) : null}
          {canManageCollections ? (
            <FocusCollectionMenu
              collections={collections}
              items={selectedItems}
              disabled={busy}
              align="start"
              onCollection={onCollection}
            />
          ) : null}
          {canTrash ? (
            <IconButton
              type="button"
              disabled={busy}
              aria-label="Move selected conversations to trash"
              title="Move selected to trash"
              onClick={() => void onMove(selectedItems, "trash")}
            >
              <Icons.trash size={15} />
            </IconButton>
          ) : null}
          <FocusMoreMenu
            accountCapabilities={accountCapabilities}
            items={selectedItems}
            disabled={busy}
            allStarred={allStarred}
            onStar={onStar}
            onMove={onMove}
          />
        </>
      ) : null}
      <span {...stylex.props(styles.toolbarSpacer)} />
      {sampleMode && selectedItems.length === 0 ? (
        <button
          type="button"
          aria-label="Turn off sample data"
          title="Turn off sample data and show Focus setup"
          onClick={onDisableSampleData}
          {...stylex.props(styles.sampleBadge)}
        >
          <FocusMark size={13} />
          Sample data
          <span aria-hidden="true" {...stylex.props(styles.sampleBadgeClose)}>
            <Icons.close size={11} />
          </span>
        </button>
      ) : null}
      <IconButton
        type="button"
        aria-label="Refresh Focus"
        title="Refresh Focus"
        disabled={loading || busy}
        onClick={() => void onRefresh()}
      >
        <Icons.refresh size={15} />
      </IconButton>
    </div>
  );
}

function FocusGroup({
  accountId,
  accountCapabilities,
  category,
  collections,
  items,
  selectedThreadIds,
  busyThreadIds,
  onToggle,
  onMarkUnread,
  onArchive,
  onCollection,
  onStar,
  onMove,
}: {
  accountId: string;
  accountCapabilities: string[];
  category: FocusCategory;
  collections: MailCollection[];
  items: FocusItem[];
  selectedThreadIds: ReadonlySet<string>;
  busyThreadIds: ReadonlySet<string>;
  onToggle: (threadId: string) => void;
  onMarkUnread: (items: FocusItem[], unread: boolean) => Promise<number>;
  onArchive: (items: FocusItem[]) => Promise<number>;
  onCollection: (
    items: FocusItem[],
    collection: MailCollection,
    selected: boolean,
  ) => Promise<number>;
  onStar: (items: FocusItem[], starred: boolean) => Promise<number>;
  onMove: (items: FocusItem[], destination: "spam" | "trash") => Promise<number>;
}) {
  const details = categoryDetails[category];
  const Icon = details.icon;
  const headingId = `focus-${category}`;
  return (
    <section aria-labelledby={headingId} {...stylex.props(styles.group)}>
      <header {...stylex.props(styles.groupHeading)}>
        <span aria-hidden="true" {...stylex.props(styles.groupIcon)}>
          <Icon size={16} />
        </span>
        <div {...stylex.props(styles.groupTitleRow)}>
          <h2 id={headingId} {...stylex.props(styles.groupTitle)}>
            {details.title}
          </h2>
          <span {...stylex.props(styles.count)}>{items.length}</span>
        </div>
      </header>
      <ul {...stylex.props(styles.list)}>
        {items.map((item) => (
          <FocusCard
            key={item.thread.id}
            accountId={accountId}
            accountCapabilities={accountCapabilities}
            collections={collections}
            item={item}
            selected={selectedThreadIds.has(item.thread.id)}
            busy={busyThreadIds.has(item.thread.id)}
            onToggle={onToggle}
            onMarkUnread={onMarkUnread}
            onArchive={onArchive}
            onCollection={onCollection}
            onStar={onStar}
            onMove={onMove}
          />
        ))}
      </ul>
    </section>
  );
}

function FocusCard({
  accountId,
  accountCapabilities,
  collections,
  item,
  selected,
  busy,
  onToggle,
  onMarkUnread,
  onArchive,
  onCollection,
  onStar,
  onMove,
}: {
  accountId: string;
  accountCapabilities: string[];
  collections: MailCollection[];
  item: FocusItem;
  selected: boolean;
  busy: boolean;
  onToggle: (threadId: string) => void;
  onMarkUnread: (items: FocusItem[], unread: boolean) => Promise<number>;
  onArchive: (items: FocusItem[]) => Promise<number>;
  onCollection: (
    items: FocusItem[],
    collection: MailCollection,
    selected: boolean,
  ) => Promise<number>;
  onStar: (items: FocusItem[], starred: boolean) => Promise<number>;
  onMove: (items: FocusItem[], destination: "spam" | "trash") => Promise<number>;
}) {
  const router = useRouter();
  const [hot, setHot] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const sender = item.thread.from.name || item.thread.from.email;
  const canMarkUnread = accountCapabilities.includes("markUnread");
  const canArchive = accountCapabilities.includes("archive");
  const canTrash = accountCapabilities.includes("trash");
  const canManageCollections =
    accountCapabilities.includes("collections") && collections.length > 0;
  const threadHref = mailFocusThreadHref(accountId, item.thread.id);
  const showActions = hot || menuOpen;
  const actionTab = showActions ? 0 : -1;

  return (
    <li>
      <article
        aria-busy={busy || undefined}
        onMouseEnter={() => setHot(true)}
        onMouseLeave={() => setHot(false)}
        onFocusCapture={() => setHot(true)}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node)) {
            setHot(false);
          }
        }}
        {...stylex.props(
          styles.itemCard,
          selected && styles.itemCardSelected,
          busy && styles.itemCardBusy,
        )}
      >
        <div {...stylex.props(styles.itemHeader)}>
          <label {...stylex.props(styles.selectionCell)}>
            <SelectionCheckbox
              checked={selected}
              disabled={busy}
              aria-label={`${selected ? "Deselect" : "Select"} ${item.thread.subject || "conversation"}`}
              onClick={() => onToggle(item.thread.id)}
            />
          </label>
          <Link href={threadHref} {...stylex.props(styles.subjectLink)}>
            {item.thread.unread ? (
              <>
                <span aria-hidden="true" {...stylex.props(styles.unreadDot)} />
                <span className="sr-only">Unread</span>
              </>
            ) : null}
            <span
              {...stylex.props(
                styles.subjectText,
                item.thread.unread && styles.subjectUnread,
              )}
            >
              {item.thread.subject || "No subject"}
            </span>
          </Link>
          <span {...stylex.props(styles.senderDate)}>
            <span {...stylex.props(styles.senderIdentity)}>
              <Avatar name={item.thread.from.email || sender} />
              <span title={item.thread.from.email} {...stylex.props(styles.sender)}>
                {sender}
              </span>
            </span>
            <span aria-hidden="true" {...stylex.props(styles.metaSeparator)}>·</span>
            <time dateTime={item.thread.date} {...stylex.props(styles.date)}>
              {formatShortWhen(item.thread.date)}
            </time>
          </span>
        </div>
        <p {...stylex.props(styles.reason)}>{item.reason}</p>
        <div {...stylex.props(styles.itemFooter)}>
          <div {...stylex.props(styles.intelligence)}>
            <Confidence confidence={item.confidence} />
            <FollowUp item={item} />
            {item.replyReady ? (
              <Link
                href={`${threadHref}?reply=1`}
                {...stylex.props(styles.metadata, styles.replyReady)}
              >
                <span aria-hidden="true" {...stylex.props(styles.metadataIcon)}>
                  <Icons.reply size={13} />
                </span>
                <span {...stylex.props(styles.metadataText)}>Reply ready</span>
              </Link>
            ) : null}
          </div>
          <div
            role="toolbar"
            aria-label={`Actions for ${item.thread.subject || "conversation"}`}
            {...stylex.props(
              styles.itemActions,
              showActions && styles.itemActionsOpen,
            )}
          >
            <IconButton
              type="button"
              tabIndex={actionTab}
              disabled={busy}
              aria-label={`Reply to ${item.thread.subject || "conversation"}`}
              title="Reply"
              onClick={() => router.push(`${threadHref}?reply=1`)}
            >
              <Icons.reply size={15} />
            </IconButton>
            {canMarkUnread ? (
              <IconButton
                type="button"
                tabIndex={actionTab}
                disabled={busy}
                aria-label={item.thread.unread ? "Mark as read" : "Mark as unread"}
                title={item.thread.unread ? "Mark as read" : "Mark as unread"}
                onClick={() => void onMarkUnread([item], !item.thread.unread)}
              >
                {item.thread.unread ? <Icons.check size={15} /> : <Icons.unreadMail size={15} />}
              </IconButton>
            ) : null}
            {canArchive ? (
              <IconButton
                type="button"
                tabIndex={actionTab}
                disabled={busy}
                aria-label="Archive conversation"
                title="Archive"
                onClick={() => void onArchive([item])}
              >
                <Icons.archived size={15} />
              </IconButton>
            ) : null}
            {canManageCollections ? (
              <FocusCollectionMenu
                collections={collections}
                items={[item]}
                disabled={busy}
                align="end"
                tabIndex={actionTab}
                onOpenChange={setMenuOpen}
                onCollection={onCollection}
              />
            ) : null}
            {canTrash ? (
              <IconButton
                type="button"
                tabIndex={actionTab}
                disabled={busy}
                aria-label="Move conversation to trash"
                title="Move to trash"
                onClick={() => void onMove([item], "trash")}
              >
                <Icons.trash size={15} />
              </IconButton>
            ) : null}
            <FocusMoreMenu
              accountCapabilities={accountCapabilities}
              items={[item]}
              disabled={busy}
              tabIndex={actionTab}
              allStarred={Boolean(item.thread.favorite)}
              onOpenChange={setMenuOpen}
              onStar={onStar}
              onMove={onMove}
            />
          </div>
        </div>
      </article>
    </li>
  );
}

function FollowUp({ item }: { item: FocusItem }) {
  const days = followUpDays(item);
  if (days === null) return null;
  return (
    <span {...stylex.props(styles.metadata)}>
      <span aria-hidden="true" {...stylex.props(styles.metadataIcon)}>
        <Icons.clock size={13} />
      </span>
      <span {...stylex.props(styles.metadataText)}>
        {`No reply for ${days} days`}
      </span>
    </span>
  );
}

function Confidence({ confidence }: { confidence: FocusItem["confidence"] }) {
  const percentage = Math.round(confidence * 100);
  const activeBars = confidence >= 0.8 ? 3 : confidence >= 0.6 ? 2 : 1;
  return (
    <span
      title={`${percentage}% confidence in this classification`}
      {...stylex.props(styles.metadata)}
    >
      <span aria-hidden="true" {...stylex.props(styles.metadataIcon)}>
        <span {...stylex.props(styles.confidenceMeter)}>
          {[0, 1, 2].map((index) => (
            <span
              key={index}
              {...stylex.props(
                styles.confidenceBar,
                index === 1 && styles.confidenceBarMedium,
                index === 2 && styles.confidenceBarHigh,
                index < activeBars && styles.confidenceBarActive,
              )}
            />
          ))}
        </span>
      </span>
      <span {...stylex.props(styles.metadataText)}>
        {percentage}% confidence
      </span>
    </span>
  );
}

function FocusCollectionMenu({
  collections,
  items,
  disabled,
  align,
  tabIndex,
  onOpenChange,
  onCollection,
}: {
  collections: MailCollection[];
  items: FocusItem[];
  disabled: boolean;
  align: "start" | "end";
  tabIndex?: number;
  onOpenChange?: (open: boolean) => void;
  onCollection: (
    items: FocusItem[],
    collection: MailCollection,
    selected: boolean,
  ) => Promise<number>;
}) {
  const labelsOnly = collections.every((collection) => collection.kind === "label");
  return (
    <Menu.Root onOpenChange={onOpenChange}>
      <Menu.Trigger
        render={
          <IconButton
            type="button"
            tabIndex={tabIndex}
            disabled={disabled}
            aria-label={labelsOnly ? "Manage labels" : "Move to folder or manage labels"}
            title={labelsOnly ? "Manage labels" : "Move or label"}
          />
        }
      >
        {labelsOnly ? <Icons.tag size={15} /> : <FolderMark tone="neutral" size="compact" />}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={6} align={align}>
          <Menu.Popup>
            {collections.map((collection) => {
              const selectedForAll = items.every((item) =>
                item.thread.collectionIds?.includes(collection.id),
              );
              const nextSelected = collection.kind === "folder" ? true : !selectedForAll;
              const label =
                collection.kind === "folder"
                  ? `Move to ${collection.name}`
                  : selectedForAll
                    ? `Remove ${collection.name}`
                    : `Add ${collection.name}`;
              return (
                <Menu.Item
                  key={collection.id}
                  disabled={collection.kind === "folder" && selectedForAll}
                  onClick={() => void onCollection(items, collection, nextSelected)}
                >
                  <Menu.Icon>
                    {collection.kind === "folder" ? (
                      <FolderMark
                        seed={collection.id}
                        color={collection.color}
                        icon={collection.icon}
                        size="compact"
                      />
                    ) : selectedForAll ? (
                      <Icons.tick size={15} />
                    ) : (
                      <Icons.tag size={15} />
                    )}
                  </Menu.Icon>
                  <Menu.Label>{label}</Menu.Label>
                  {selectedForAll ? (
                    <Menu.Trailing>
                      {collection.kind === "folder" ? "Current" : <Icons.check size={14} />}
                    </Menu.Trailing>
                  ) : null}
                </Menu.Item>
              );
            })}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

function FocusMoreMenu({
  accountCapabilities,
  items,
  disabled,
  tabIndex,
  allStarred,
  onOpenChange,
  onStar,
  onMove,
}: {
  accountCapabilities: string[];
  items: FocusItem[];
  disabled: boolean;
  tabIndex?: number;
  allStarred: boolean;
  onOpenChange?: (open: boolean) => void;
  onStar: (items: FocusItem[], starred: boolean) => Promise<number>;
  onMove: (items: FocusItem[], destination: "spam" | "trash") => Promise<number>;
}) {
  const canStar = accountCapabilities.includes("star");
  const canSpam = accountCapabilities.includes("spam");
  if (!canStar && !canSpam) return null;
  return (
    <Menu.Root onOpenChange={onOpenChange}>
      <Menu.Trigger
        render={
          <IconButton
            type="button"
            tabIndex={tabIndex}
            disabled={disabled}
            aria-label="More conversation actions"
            title="More actions"
          />
        }
      >
        <Icons.more size={15} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={6} align="end">
          <Menu.Popup>
            {canStar ? (
              <Menu.Item onClick={() => void onStar(items, !allStarred)}>
                <Menu.Icon><Icons.star size={15} /></Menu.Icon>
                <Menu.Label>{allStarred ? "Remove stars" : "Add stars"}</Menu.Label>
              </Menu.Item>
            ) : null}
            {canSpam ? (
              <Menu.Item onClick={() => void onMove(items, "spam")}>
                <Menu.Icon><Icons.spam size={15} /></Menu.Icon>
                <Menu.Label>Mark as spam</Menu.Label>
              </Menu.Item>
            ) : null}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
