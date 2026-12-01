import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { useRouter } from "@/components/routing/navigation";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { BorderBeam } from "border-beam";
import {
  $createLineBreakNode,
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  $setSelection,
  type LexicalNode,
  type RangeSelection,
} from "lexical";
import * as stylex from "@stylexjs/stylex";
import { Button } from "@/components/ui/button";
import { Icons } from "@/components/ui/icons";
import { Menu } from "@/components/ui/menu";
import { usePrefersReducedMotion } from "@/components/ui/use-reduced-motion";
import {
  COMPOSE_COMPLETION_MIN_CHARACTERS,
  composeRefinementIds,
  composeRefinementLabels,
  continueComposeSuggestion,
  composeToneIds,
  composeToneLabels,
  isComposeSuggestion,
  type ComposeAssistAction,
  type ComposeAssistInput,
  type ComposeRefinement,
  type ComposeSuggestion,
  type ComposeSuggestionRun,
  type ComposeTone,
} from "@redakt/core/ai/compose";
import { REDAKT_FOOTER_TEXT } from "@redakt/core/mail/composer-footer";
import { mailSettingsHref } from "@redakt/core/mail/routes";
import type { ThemePreference } from "@redakt/core/preferences";
import { colors, fonts, space } from "@/theme/tokens.stylex";

export type SmartComposeContext = {
  accountId: string;
  threadId?: string;
  subject: string;
  recipients: string;
};

const styles = stylex.create({
  suggestion: {
    position: "absolute",
    zIndex: 2,
    maxWidth: "calc(100% - 8px)",
    color: colors.textFaint,
    fontFamily: "inherit",
    fontSize: fonts.bodySize,
    lineHeight: fonts.bodyLine,
    whiteSpace: "pre-wrap",
    overflowWrap: "break-word",
    overflow: "hidden",
    pointerEvents: "none",
    userSelect: "none",
    "@media (max-width: 640px)": {
      display: "none",
    },
    "@media (prefers-reduced-motion: no-preference)": {
      transitionProperty: "opacity",
      transitionDuration: "150ms",
      transitionTimingFunction: "ease-out",
    },
  },
  triggerChevron: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    marginInlineStart: -2,
  },
  triggerBeam: {
    display: "inline-flex",
    flexShrink: 0,
  },
  status: {
    color: colors.danger,
  },
  menuDescription: {
    paddingInline: 10,
    paddingBlock: space[2],
    color: colors.textFaint,
    fontSize: fonts.captionSize,
    lineHeight: fonts.captionLine,
    textWrap: "pretty",
  },
});

export function SmartComposeBeam({
  active,
  borderRadius,
  children,
  className,
  overlay = false,
  size,
  strength = 0.35,
  style,
  theme,
}: {
  active: boolean;
  borderRadius: number;
  children: ReactNode;
  className?: string;
  overlay?: boolean;
  size: "sm" | "md" | "pulse-inner";
  strength?: number;
  style?: CSSProperties;
  theme: ThemePreference;
}) {
  const reduceMotion = usePrefersReducedMotion();

  return (
    <BorderBeam
      size={size}
      colorVariant="colorful"
      strength={strength}
      duration={5}
      active={active && !reduceMotion}
      theme={theme === "system" ? "auto" : theme}
      borderRadius={borderRadius}
      className={className}
      style={
        overlay
          ? {
              ...style,
              position: "absolute",
              inset: 0,
              pointerEvents: "none",
            }
          : style
      }
      aria-hidden={overlay || undefined}
    >
      {children}
    </BorderBeam>
  );
}

async function requestSmartCompose(
  input: ComposeAssistInput,
  signal?: AbortSignal,
) {
  let response: Response;
  try {
    response = await fetch("/api/mail/compose", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      signal,
    });
  } catch {
    throw new Error("Couldn’t connect to AI. Try again.");
  }
  const json: unknown = await response.json().catch(() => null);
  const error =
    json && typeof json === "object" && !Array.isArray(json)
      ? (json as { error?: unknown }).error
      : undefined;
  if (!response.ok || !isComposeSuggestion(json)) {
    throw new Error(
      typeof error === "string"
        ? error
        : "Unable to generate a writing suggestion. Try again.",
    );
  }
  return json;
}

function textNodes(text: string, styles: ComposeSuggestionRun["styles"]) {
  const nodes: LexicalNode[] = [];
  text.split("\n").forEach((part, index) => {
    if (index > 0) nodes.push($createLineBreakNode());
    if (!part) return;
    const node = $createTextNode(part);
    styles.forEach((style) => node.toggleFormat(style));
    nodes.push(node);
  });
  return nodes;
}

function insertSuggestion(
  suggestion: ComposeSuggestion,
  boundaryWhitespace: { leading: string; trailing: string } = {
    leading: "",
    trailing: "",
  },
) {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return;
  const nodes: LexicalNode[] = [
    ...textNodes(boundaryWhitespace.leading, []),
  ];
  suggestion.blocks.forEach((block, blockIndex) => {
    if (blockIndex > 0) nodes.push($createLineBreakNode());
    const blockNodes = block.runs.flatMap((run) => {
      return textNodes(run.text, run.styles);
    });
    nodes.push(...blockNodes);
  });
  nodes.push(...textNodes(boundaryWhitespace.trailing, []));
  selection.insertNodes(nodes);
}

function isRefinementAction(
  action: ComposeAssistAction,
): action is ComposeRefinement {
  return (composeRefinementIds as readonly string[]).includes(action);
}

function replaceComposerContent(
  suggestion: ComposeSuggestion,
  includeFooter: boolean,
) {
  const root = $getRoot();
  root.clear();
  let lastAuthoredParagraph = $createParagraphNode();
  suggestion.blocks.forEach((block) => {
    const paragraph = $createParagraphNode();
    block.runs.forEach((run) => {
      if (!run.text) return;
      const node = $createTextNode(run.text);
      run.styles.forEach((style) => node.toggleFormat(style));
      paragraph.append(node);
    });
    root.append(paragraph);
    lastAuthoredParagraph = paragraph;
  });
  if (includeFooter) {
    root.append(
      $createParagraphNode(),
      $createParagraphNode().append($createTextNode(REDAKT_FOOTER_TEXT)),
    );
  }
  lastAuthoredParagraph.selectEnd();
}

function renderSuggestionRun(run: ComposeSuggestionRun, key: number) {
  let content: ReactNode = run.text;
  if (run.styles.includes("bold")) content = <strong>{content}</strong>;
  if (run.styles.includes("italic")) content = <em>{content}</em>;
  if (run.styles.includes("underline")) content = <u>{content}</u>;
  if (run.styles.includes("strikethrough")) content = <s>{content}</s>;
  return <Fragment key={key}>{content}</Fragment>;
}

function renderSuggestion(suggestion: ComposeSuggestion) {
  return suggestion.blocks.map((block, blockIndex) => (
    <Fragment key={blockIndex}>
      {blockIndex > 0 ? <br /> : null}
      {block.runs.map(renderSuggestionRun)}
    </Fragment>
  ));
}

function cursorContext(editorRoot: HTMLElement) {
  const selection = window.getSelection();
  if (
    !selection?.isCollapsed ||
    !selection.anchorNode ||
    selection.rangeCount === 0 ||
    !editorRoot.contains(selection.anchorNode)
  ) {
    return null;
  }
  const anchorNode = selection.anchorNode;
  const anchorOffset = selection.anchorOffset;
  const pointPath: number[] = [];
  let pointNode: Node | null = anchorNode;
  while (pointNode && pointNode !== editorRoot) {
    const pointParent: ParentNode | null = pointNode.parentNode;
    if (!pointParent) return null;
    pointPath.unshift(
      Array.prototype.indexOf.call(pointParent.childNodes, pointNode),
    );
    pointNode = pointParent;
  }
  if (pointNode !== editorRoot) return null;

  let anchorElement =
    anchorNode.nodeType === Node.ELEMENT_NODE
      ? (anchorNode as HTMLElement)
      : anchorNode.parentElement;
  while (anchorElement?.parentElement !== editorRoot) {
    anchorElement = anchorElement?.parentElement ?? null;
  }
  const currentBlock = anchorElement?.parentElement === editorRoot
    ? anchorElement
    : null;

  const before = document.createRange();
  before.selectNodeContents(editorRoot);
  before.setEnd(anchorNode, anchorOffset);
  const rangeDraft = before.toString();
  const isEmptyContinuationBlock = Boolean(
    currentBlock &&
      currentBlock !== editorRoot.firstElementChild &&
      !currentBlock.textContent,
  );
  const draft =
    isEmptyContinuationBlock && !rangeDraft.endsWith("\n")
      ? `${rangeDraft}\n`
      : rangeDraft;
  if (
    draft.trim().length < COMPOSE_COMPLETION_MIN_CHARACTERS ||
    draft.trim().split(/\s+/).length < 2
  ) {
    return null;
  }

  const after = document.createRange();
  after.selectNodeContents(editorRoot);
  after.setStart(anchorNode, anchorOffset);
  const trailing = after.toString().trim();
  if (trailing && trailing !== REDAKT_FOOTER_TEXT) return null;

  const rangeCaret = selection.getRangeAt(0).getBoundingClientRect();
  const blockCaret = currentBlock?.getBoundingClientRect();
  const caret = rangeCaret.height > 0 ? rangeCaret : blockCaret;
  const wrap = editorRoot.parentElement?.getBoundingClientRect();
  if (!caret || !wrap) return null;
  const editorStyle = getComputedStyle(editorRoot);
  const lineHeight = Number.parseFloat(editorStyle.lineHeight) || 24;
  const fontSize = Number.parseFloat(editorStyle.fontSize) || lineHeight;
  const lineLeading = Math.max(0, (lineHeight - fontSize) / 2);
  const remainingWidth = wrap.right - caret.left;
  const useNextLine = remainingWidth < 120;
  return {
    draft,
    key: `${pointPath.join(".")}:${anchorOffset}`,
    position: {
      insetInlineStart: useNextLine ? 0 : Math.max(0, caret.left - wrap.left),
      insetBlockStart: Math.max(
        0,
        caret.top - wrap.top - lineLeading + (useNextLine ? lineHeight : 0),
      ),
      maxWidth: Math.max(
        0,
        useNextLine ? wrap.width - 8 : remainingWidth - 8,
      ),
    },
  };
}

type AutocompleteCursor = NonNullable<ReturnType<typeof cursorContext>>;

type CachedCompletion = {
  cursor: AutocompleteCursor;
  suggestion: ComposeSuggestion;
};

function autocompleteDelay(event?: Event) {
  if (!(event instanceof InputEvent)) return 220;
  if (
    event.inputType === "insertParagraph" ||
    event.inputType === "insertLineBreak"
  ) {
    return 100;
  }
  return event.data && /[\s,.!?;:]$/.test(event.data) ? 160 : 280;
}

export function SmartAutocompletePlugin({
  enabled,
  context,
}: {
  enabled: boolean;
  context: SmartComposeContext;
}) {
  const [editor] = useLexicalComposerContext();
  const [suggestion, setSuggestion] = useState<ComposeSuggestion | null>(null);
  const [position, setPosition] = useState<React.CSSProperties>({});
  const suggestionRef = useRef<ComposeSuggestion | null>(null);
  const timerRef = useRef<number | null>(null);
  const activeRequestRef = useRef<{
    controller: AbortController;
    cursor: AutocompleteCursor;
    key: string;
  } | null>(null);
  const queuedCursorRef = useRef<AutocompleteCursor | null>(null);
  const scheduleRef = useRef<((delay?: number) => void) | null>(null);
  const { accountId, threadId, subject, recipients } = context;

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  const clearSuggestion = useCallback(() => {
    suggestionRef.current = null;
    setSuggestion(null);
  }, []);

  const stop = useCallback(() => {
    clearTimer();
    queuedCursorRef.current = null;
    activeRequestRef.current?.controller.abort();
    activeRequestRef.current = null;
    clearSuggestion();
  }, [clearSuggestion, clearTimer]);

  useEffect(() => {
    const root = editor.getRootElement();
    if (!root) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      const value = suggestionRef.current;
      if (!value) return;
      if (event.key !== "Tab" && event.key !== "Escape") {
        if (
          ["ArrowDown", "ArrowLeft", "ArrowRight", "ArrowUp", "End", "Home"]
            .includes(event.key)
        ) {
          clearSuggestion();
        }
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();

      if (event.key === "Tab") {
        editor.update(() => insertSuggestion(value));
        clearSuggestion();
        window.setTimeout(() => {
          editor.focus();
          scheduleRef.current?.(100);
        }, 0);
      } else {
        clearSuggestion();
      }
    };
    const dismiss = () => clearSuggestion();

    root.addEventListener("keydown", handleKeyDown, { capture: true });
    root.addEventListener("pointerdown", dismiss);
    return () => {
      root.removeEventListener("keydown", handleKeyDown, { capture: true });
      root.removeEventListener("pointerdown", dismiss);
    };
  }, [clearSuggestion, editor]);

  useEffect(() => {
    if (!enabled) return;
    const root = editor.getRootElement();
    if (!root) return;

    let disposed = false;
    const cache = new Map<string, CachedCompletion>();
    const requestKey = (cursor: AutocompleteCursor) =>
      JSON.stringify({
        accountId,
        threadId,
        subject,
        recipients,
        draft: cursor.draft,
        cursor: cursor.key,
      });
    const showSuggestion = (
      cursor: AutocompleteCursor,
      nextSuggestion: ComposeSuggestion,
    ) => {
      suggestionRef.current = nextSuggestion;
      setPosition(cursor.position);
      setSuggestion(nextSuggestion);
    };
    const remember = (
      key: string,
      cursor: AutocompleteCursor,
      nextSuggestion: ComposeSuggestion,
    ) => {
      cache.delete(key);
      cache.set(key, { cursor, suggestion: nextSuggestion });
      const oldest = cache.keys().next().value;
      if (cache.size > 12 && typeof oldest === "string") {
        cache.delete(oldest);
      }
    };
    const cachedSuggestion = (cursor: AutocompleteCursor) => {
      const exact = cache.get(requestKey(cursor));
      if (exact) return exact.suggestion;
      const cached = Array.from(cache.values()).reverse();
      for (const item of cached) {
        if (
          cursor.draft.length <= item.cursor.draft.length ||
          !cursor.draft.startsWith(item.cursor.draft)
        ) {
          continue;
        }
        const continued = continueComposeSuggestion(
          item.suggestion,
          cursor.draft.slice(item.cursor.draft.length),
        );
        if (continued) return continued;
      }
      return null;
    };
    const runQueued = async () => {
      if (disposed || activeRequestRef.current) return;
      const requested = queuedCursorRef.current;
      if (!requested) return;
      queuedCursorRef.current = null;
      const key = requestKey(requested);
      const cached = cachedSuggestion(requested);
      if (cached) {
        showSuggestion(requested, cached);
        return;
      }
      const controller = new AbortController();
      activeRequestRef.current = { controller, cursor: requested, key };
      let displayed = false;
      try {
        const nextSuggestion = await requestSmartCompose(
          {
            action: "complete",
            accountId,
            threadId,
            subject,
            recipients,
            draft: requested.draft,
            tone: "balanced",
          },
          controller.signal,
        );
        if (disposed || controller.signal.aborted) return;
        remember(key, requested, nextSuggestion);
        const latest = cursorContext(root);
        if (!latest) return;
        const continued =
          requestKey(latest) === key
            ? nextSuggestion
            : latest.draft.length > requested.draft.length &&
                latest.draft.startsWith(requested.draft)
              ? continueComposeSuggestion(
                  nextSuggestion,
                  latest.draft.slice(requested.draft.length),
                )
              : null;
        if (!continued) return;
        clearTimer();
        queuedCursorRef.current = null;
        showSuggestion(latest, continued);
        displayed = true;
      } catch {
        // Inline completion is opportunistic; manual drafting surfaces errors.
      } finally {
        if (activeRequestRef.current?.controller === controller) {
          activeRequestRef.current = null;
          if (!displayed && queuedCursorRef.current) void runQueued();
        }
      }
    };
    const enqueueCurrent = () => {
      timerRef.current = null;
      const current = cursorContext(root);
      if (!current) {
        queuedCursorRef.current = null;
        return;
      }
      const cached = cachedSuggestion(current);
      if (cached) {
        queuedCursorRef.current = null;
        showSuggestion(current, cached);
        return;
      }
      const active = activeRequestRef.current;
      if (active?.key === requestKey(current)) return;
      if (active && !current.draft.startsWith(active.cursor.draft)) {
        active.controller.abort();
        activeRequestRef.current = null;
      }
      queuedCursorRef.current = current;
      void runQueued();
    };
    const schedule = (delayOrEvent?: number | Event) => {
      clearTimer();
      clearSuggestion();
      if (
        (delayOrEvent instanceof InputEvent && delayOrEvent.isComposing) ||
        window.matchMedia("(max-width: 640px)").matches
      ) {
        return;
      }
      const current = cursorContext(root);
      if (current) {
        const cached = cachedSuggestion(current);
        if (cached) {
          queuedCursorRef.current = null;
          showSuggestion(current, cached);
          return;
        }
      }
      const delay =
        typeof delayOrEvent === "number"
          ? delayOrEvent
          : autocompleteDelay(delayOrEvent);
      timerRef.current = window.setTimeout(enqueueCurrent, delay);
    };

    const dismiss = () => stop();
    const scheduleAfterKey = (event: KeyboardEvent) => {
      if (
        event.key === "Enter" ||
        ["ArrowDown", "ArrowLeft", "ArrowRight", "ArrowUp", "End", "Home"]
          .includes(event.key)
      ) {
        schedule(event.key === "Enter" ? 100 : 220);
      }
    };
    const scheduleAfterPointer = () => schedule(160);
    scheduleRef.current = (delay) => schedule(delay);
    root.addEventListener("input", schedule);
    root.addEventListener("compositionend", schedule);
    root.addEventListener("keyup", scheduleAfterKey);
    root.addEventListener("pointerup", scheduleAfterPointer);
    root.addEventListener("blur", dismiss);
    window.setTimeout(() => {
      if (document.activeElement === root) schedule(160);
    }, 0);
    return () => {
      disposed = true;
      root.removeEventListener("input", schedule);
      root.removeEventListener("compositionend", schedule);
      root.removeEventListener("keyup", scheduleAfterKey);
      root.removeEventListener("pointerup", scheduleAfterPointer);
      root.removeEventListener("blur", dismiss);
      scheduleRef.current = null;
      cache.clear();
      stop();
    };
  }, [
    accountId,
    clearSuggestion,
    clearTimer,
    editor,
    enabled,
    recipients,
    stop,
    subject,
    threadId,
  ]);

  return (
    <>
      {suggestion ? (
        <span
          aria-hidden="true"
          {...stylex.props(styles.suggestion)}
          style={{ ...stylex.props(styles.suggestion).style, ...position }}
        >
          {renderSuggestion(suggestion)}
        </span>
      ) : null}
      <span className="sr-only" role="status" aria-live="polite">
        {suggestion ? "Writing suggestion available. Press Tab to accept." : ""}
      </span>
    </>
  );
}

export function SmartComposeMenu({
  context,
  draft,
  enabled,
  onGeneratingChange,
  theme,
}: {
  context: SmartComposeContext;
  draft: string;
  enabled: boolean;
  onGeneratingChange?: (generating: boolean) => void;
  theme: ThemePreference;
}) {
  const [editor] = useLexicalComposerContext();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");
  const [errorStatus, setErrorStatus] = useState("");
  const [refinementScope, setRefinementScope] = useState<"draft" | "selection">(
    "draft",
  );
  const draftRef = useRef(draft);
  const [preparedInserted, setPreparedInserted] = useState(false);
  const preparedCheckedFor = useRef<string | null>(null);
  const refinementTargetRef = useRef<{
    leadingWhitespace: string;
    selection: RangeSelection;
    sourceText: string;
    text: string;
    trailingWhitespace: string;
  } | null>(null);
  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  // Fills an empty reply with the reply Redakt prepared in the background,
  // once per conversation. Anything the user already typed wins.
  const { accountId: preparedAccountId, threadId: preparedThreadId } = context;
  useEffect(() => {
    if (!enabled || !preparedThreadId) return;
    if (preparedCheckedFor.current === preparedThreadId) return;
    if (draftRef.current.replace(REDAKT_FOOTER_TEXT, "").trim()) return;
    let ignore = false;
    const params = new URLSearchParams({
      account: preparedAccountId,
      thread: preparedThreadId,
    });
    void fetch(`/api/mail/prepared-replies?${params}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((json: { reply?: { suggestion?: unknown } | null } | null) => {
        if (ignore) return;
        preparedCheckedFor.current = preparedThreadId;
        const suggestion = json?.reply?.suggestion;
        if (!isComposeSuggestion(suggestion)) return;
        if (draftRef.current.replace(REDAKT_FOOTER_TEXT, "").trim()) return;
        editor.update(() =>
          replaceComposerContent(
            suggestion,
            draftRef.current.includes(REDAKT_FOOTER_TEXT),
          ),
        );
        setPreparedInserted(true);
        setStatus("Prepared reply added. Review it before sending.");
        void fetch(`/api/mail/prepared-replies?${params}`, {
          method: "POST",
        }).catch(() => undefined);
      })
      .catch(() => undefined);
    return () => {
      ignore = true;
    };
  }, [editor, enabled, preparedAccountId, preparedThreadId]);

  const removePreparedReply = () => {
    editor.update(
      () =>
        replaceComposerContent(
          { blocks: [{ runs: [] }] },
          draftRef.current.includes(REDAKT_FOOTER_TEXT),
        ),
      { onUpdate: () => editor.focus() },
    );
    setPreparedInserted(false);
    setStatus("Prepared reply removed.");
    if (preparedThreadId) {
      const params = new URLSearchParams({
        account: preparedAccountId,
        thread: preparedThreadId,
      });
      void fetch(`/api/mail/prepared-replies?${params}`, {
        method: "DELETE",
      }).catch(() => undefined);
    }
  };

  const captureRefinementTarget = useCallback(() => {
    let target: {
      leadingWhitespace: string;
      selection: RangeSelection;
      sourceText: string;
      text: string;
      trailingWhitespace: string;
    } | null = null;
    editor.getEditorState().read(() => {
      const selection = $getSelection();
      if (!$isRangeSelection(selection) || selection.isCollapsed()) return;
      const sourceText = selection.getTextContent();
      const text = sourceText.trim();
      if (!text || sourceText.includes(REDAKT_FOOTER_TEXT)) return;
      const textStart = sourceText.indexOf(text);
      target = {
        leadingWhitespace: sourceText.slice(0, textStart),
        selection: selection.clone(),
        sourceText,
        text,
        trailingWhitespace: sourceText.slice(textStart + text.length),
      };
    });
    refinementTargetRef.current = target;
    setRefinementScope(target ? "selection" : "draft");
  }, [editor]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) captureRefinementTarget();
    setOpen(nextOpen);
  };

  const generate = async (action: ComposeAssistAction, tone: ComposeTone) => {
    const requestedDraft = draft;
    const refinementTarget = isRefinementAction(action)
      ? refinementTargetRef.current
      : null;
    setOpen(false);
    setPending(true);
    onGeneratingChange?.(true);
    setStatus("Writing…");
    setErrorStatus("");
    window.setTimeout(() => editor.focus(), 0);
    try {
      const suggestion = await requestSmartCompose({
        action,
        ...context,
        draft,
        selection: refinementTarget?.text,
        tone,
      });
      if (draftRef.current !== requestedDraft) {
        setStatus("Draft changed, so the suggestion wasn’t applied.");
        return;
      }
      if (refinementTarget) {
        let applied = false;
        editor.update(
          () => {
            $setSelection(refinementTarget.selection.clone());
            const selection = $getSelection();
            if (
              !$isRangeSelection(selection) ||
              selection.getTextContent() !== refinementTarget.sourceText
            ) {
              return;
            }
            insertSuggestion(suggestion, {
              leading: refinementTarget.leadingWhitespace,
              trailing: refinementTarget.trailingWhitespace,
            });
            applied = true;
          },
          { onUpdate: () => editor.focus() },
        );
        if (!applied) {
          setStatus("Selection changed, so the suggestion wasn’t applied.");
          return;
        }
        setStatus("Selection updated. Review it before sending.");
      } else {
        editor.update(
          () => {
            replaceComposerContent(
              suggestion,
              requestedDraft.includes(REDAKT_FOOTER_TEXT),
            );
          },
          { onUpdate: () => editor.focus() },
        );
        setStatus(
          action === "draft"
            ? "Reply added. Review it before sending."
            : "Draft updated. Review it before sending.",
        );
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Unable to update your draft. Try again.";
      setStatus(message);
      setErrorStatus(message);
      setOpen(true);
    } finally {
      setPending(false);
      onGeneratingChange?.(false);
    }
  };

  return (
    <>
      <Menu.Root open={open} onOpenChange={handleOpenChange}>
        <SmartComposeBeam
          active={!pending}
          size="sm"
          strength={0.4}
          theme={theme}
          borderRadius={10}
          {...stylex.props(styles.triggerBeam)}
        >
          <Menu.Trigger
            render={
              <Button
                type="button"
                variant="ghost"
                compact
                disabled={pending}
                aria-label={
                  pending ? "Smart Compose is writing" : "Open Smart Compose"
                }
              />
            }
          >
            {pending ? "Writing…" : "Smart Compose"}
            <span {...stylex.props(styles.triggerChevron)}>
              <Icons.chevronDown size={11} />
            </span>
          </Menu.Trigger>
        </SmartComposeBeam>
        <Menu.Portal>
          <Menu.Positioner sideOffset={6} align="start">
            <Menu.Popup>
              {errorStatus ? (
                <p {...stylex.props(styles.menuDescription, styles.status)}>
                  {errorStatus}
                </p>
              ) : null}
              {enabled ? (
                <>
                  <Menu.Group>
                    <Menu.GroupLabel>Choose a tone</Menu.GroupLabel>
                    {composeToneIds.map((tone) => (
                      <Menu.Item
                        key={tone}
                        onClick={() => void generate("draft", tone)}
                      >
                        <Menu.Label>{composeToneLabels[tone]}</Menu.Label>
                      </Menu.Item>
                    ))}
                  </Menu.Group>
                  {draft.replace(REDAKT_FOOTER_TEXT, "").trim() ? (
                    <>
                      <Menu.Separator />
                      <Menu.Group>
                        <Menu.GroupLabel>
                          Refine {refinementScope}
                        </Menu.GroupLabel>
                        {composeRefinementIds.map((action) => (
                          <Menu.Item
                            key={action}
                            onClick={() => void generate(action, "balanced")}
                          >
                            <Menu.Label>
                              {composeRefinementLabels[action]}
                            </Menu.Label>
                          </Menu.Item>
                        ))}
                      </Menu.Group>
                    </>
                  ) : null}
                </>
              ) : (
                <>
                  <p {...stylex.props(styles.menuDescription)}>
                    Turn on Smart Compose and agree to AI processing first.
                  </p>
                  <Menu.Item onClick={() => router.push(mailSettingsHref("ai"))}>
                    <Menu.Icon>
                      <Icons.settings size={15} />
                    </Menu.Icon>
                    <Menu.Label>Open AI settings</Menu.Label>
                  </Menu.Item>
                </>
              )}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
      {preparedInserted ? (
        <Button type="button" variant="ghost" compact onClick={removePreparedReply}>
          Remove prepared reply
        </Button>
      ) : null}
      <span className="sr-only" role="status" aria-live="polite">
        {status}
      </span>
    </>
  );
}
