import { useMemo, useRef, useState } from "react";
import { Autocomplete } from "@base-ui/react/autocomplete";
import * as stylex from "@stylexjs/stylex";
import { Icons } from "@/components/ui/icons";
import { filterRecipientSuggestions } from "@redakt/core/mail/recipients";
import type { Address } from "@redakt/core/mail/types";
import { colors, elevation, fonts, radius, space } from "@/theme/tokens.stylex";

const styles = stylex.create({
  row: {
    display: "flex",
    alignItems: "center",
    gap: space[2],
    minHeight: 28,
  },
  rowComfortable: {
    gap: space[3],
    minHeight: 36,
  },
  label: {
    flexShrink: 0,
    minWidth: 28,
    fontSize: fonts.captionSize,
    lineHeight: fonts.captionLine,
    color: colors.textMuted,
    fontWeight: 500,
  },
  labelComfortable: {
    width: 28,
  },
  chips: {
    flex: 1,
    minWidth: 0,
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
  },
  chip: {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    maxWidth: "100%",
    height: 24,
    paddingInlineStart: space[2],
    paddingInlineEnd: 4,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceActive,
    color: colors.text,
    fontSize: fonts.captionSize,
  },
  chipText: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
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
  field: {
    flex: 1,
    minWidth: 80,
    borderWidth: 0,
    borderRadius: radius.sm,
    backgroundColor: "transparent",
    color: colors.text,
    fontFamily: "inherit",
    fontSize: fonts.uiSize,
    paddingBlock: space[1],
    outlineOffset: 2,
    "@media (max-width: 640px)": {
      fontSize: "16px",
    },
  },
  fieldComfortable: {
    paddingBlock: space[2],
  },
  placeholder: {
    "::placeholder": {
      color: colors.textFaint,
      fontWeight: 450,
    },
  },
  positioner: {
    zIndex: 60,
    maxWidth: "calc(100vw - 24px)",
  },
  popup: {
    width: "max(240px, var(--anchor-width))",
    maxWidth: "calc(100vw - 24px)",
    maxHeight: "min(320px, var(--available-height))",
    overflowY: "auto",
    overscrollBehavior: "contain",
    padding: space[2],
    borderRadius: radius.xl,
    backgroundColor: colors.surfaceGlass,
    backgroundImage: colors.raised,
    backdropFilter: "blur(16px)",
    boxShadow: elevation.overlay,
    outline: "none",
    "@media (prefers-reduced-motion: no-preference)": {
      transitionProperty: "opacity, transform",
      transitionDuration: "150ms",
      transitionTimingFunction: "ease-out",
    },
    "[data-starting-style]": {
      opacity: 0,
      transform: "translateY(8px)",
    },
    "[data-ending-style]": {
      opacity: 0,
      transform: "translateY(4px)",
    },
  },
  list: {
    display: "flex",
    flexDirection: "column",
    gap: space[1],
  },
  option: {
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    gap: 1,
    width: "100%",
    minHeight: 40,
    paddingBlock: space[1],
    paddingInline: 10,
    borderRadius: radius.lg,
    color: colors.text,
    cursor: "pointer",
    fontSize: fonts.uiSize,
    lineHeight: fonts.uiLine,
    outline: "none",
    touchAction: "manipulation",
    "[data-highlighted]": {
      backgroundColor: colors.surfaceHover,
    },
    "@media (max-width: 640px)": {
      minHeight: 44,
    },
  },
  optionName: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontWeight: 500,
  },
  optionEmail: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: colors.textMuted,
    fontSize: fonts.captionSize,
    lineHeight: fonts.captionLine,
  },
});

export function parseAddressList(value: string) {
  return value
    .split(/[,;]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function joinAddressList(items: string[]) {
  return items.join(", ");
}

function takeAddresses(raw: string) {
  const parts = raw.split(/[,;]/);
  const committed: string[] = [];
  let rest = "";
  parts.forEach((part, index) => {
    const value = part.trim();
    const isLast = index === parts.length - 1;
    if (!value) return;
    if (!isLast || raw.trimEnd().match(/[,;]$/)) {
      committed.push(value);
      return;
    }
    rest = part.startsWith(" ") ? part.trimStart() : part;
    if (part !== rest && part.endsWith(" ") && value.includes("@")) {
      committed.push(value);
      rest = "";
    }
  });
  return { committed, rest };
}

export function AddressField({
  id,
  label,
  value,
  placeholder,
  suggestions,
  density = "compact",
  extra,
  errorId,
  onChange,
  onEdit,
}: {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  suggestions: Address[];
  density?: "compact" | "comfortable";
  extra?: React.ReactNode;
  errorId?: string;
  onChange: (value: string) => void;
  onEdit?: () => void;
}) {
  const addresses = parseAddressList(value);
  const [draft, setDraft] = useState("");
  const draftRef = useRef("");
  const [highlighted, setHighlighted] = useState<Address>();
  const [wantsOpen, setWantsOpen] = useState(false);
  const options = useMemo(
    () => filterRecipientSuggestions(suggestions, draft, addresses),
    [addresses, draft, suggestions],
  );

  const updateDraft = (next: string) => {
    draftRef.current = next;
    setDraft(next);
  };

  const commit = (raw: string) => {
    const { committed, rest } = takeAddresses(raw.endsWith(",") ? raw : `${raw},`);
    const seen = new Set(addresses.map((item) => item.toLocaleLowerCase()));
    const next = [...addresses];
    for (const item of committed) {
      const key = item.toLocaleLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        next.push(item);
      }
    }
    onChange(joinAddressList(next));
    updateDraft(rest);
  };

  return (
    <div
      {...stylex.props(
        styles.row,
        density === "comfortable" && styles.rowComfortable,
      )}
    >
      <label
        htmlFor={id}
        {...stylex.props(
          styles.label,
          density === "comfortable" && styles.labelComfortable,
        )}
      >
        {label}
      </label>
      <div {...stylex.props(styles.chips)}>
        {addresses.map((address) => (
          <span key={address} {...stylex.props(styles.chip)}>
            <span {...stylex.props(styles.chipText)} title={address}>
              {address}
            </span>
            <button
              type="button"
              {...stylex.props(styles.chipRemove)}
              aria-label={`Remove ${address}`}
              onClick={() =>
                onChange(joinAddressList(addresses.filter((item) => item !== address)))
              }
            >
              <Icons.close size={10} />
            </button>
          </span>
        ))}
        <Autocomplete.Root
          items={options}
          value={draft}
          mode="none"
          open={wantsOpen && options.length > 0}
          autoHighlight
          openOnInputClick
          itemToStringValue={(suggestion) => suggestion.email}
          onOpenChange={setWantsOpen}
          onItemHighlighted={setHighlighted}
          onValueChange={(next, details) => {
            onEdit?.();
            if (details.reason === "item-press" || /[,;]/.test(next)) {
              commit(next);
              return;
            }
            updateDraft(next);
          }}
        >
          <Autocomplete.Input
            id={id}
            {...stylex.props(
              styles.field,
              density === "comfortable" && styles.fieldComfortable,
              styles.placeholder,
            )}
            name={id}
            type="email"
            inputMode="email"
            autoComplete="email"
            spellCheck={false}
            aria-invalid={errorId ? true : undefined}
            aria-describedby={errorId}
            placeholder={addresses.length === 0 ? placeholder : undefined}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                if (highlighted) return;
                if (draft.trim()) {
                  event.preventDefault();
                  commit(draft);
                }
                return;
              }
              if (event.key === "Tab" && draft.trim()) {
                commit(highlighted?.email ?? draft);
                return;
              }
              if (event.key === "Backspace" && !draft && addresses.length) {
                onChange(joinAddressList(addresses.slice(0, -1)));
              }
            }}
            onBlur={() => {
              const pending = draft.trim();
              if (!pending) return;
              window.setTimeout(() => {
                if (draftRef.current.trim() === pending) commit(pending);
              }, 0);
            }}
          />
          <Autocomplete.Status className="sr-only">
            {draft.trim() && options.length
              ? `${options.length} recipient ${options.length === 1 ? "suggestion" : "suggestions"} available.`
              : ""}
          </Autocomplete.Status>
          {options.length ? (
            <Autocomplete.Portal>
              <Autocomplete.Positioner
                side="bottom"
                align="start"
                sideOffset={4}
                {...stylex.props(styles.positioner)}
              >
                <Autocomplete.Popup {...stylex.props(styles.popup)}>
                  <Autocomplete.List {...stylex.props(styles.list)}>
                    {(suggestion: Address) => (
                      <Autocomplete.Item
                        key={suggestion.email.toLocaleLowerCase()}
                        value={suggestion}
                        {...stylex.props(styles.option)}
                      >
                        <span {...stylex.props(styles.optionName)}>
                          {suggestion.name || suggestion.email}
                        </span>
                        {suggestion.name ? (
                          <span {...stylex.props(styles.optionEmail)}>
                            {suggestion.email}
                          </span>
                        ) : null}
                      </Autocomplete.Item>
                    )}
                  </Autocomplete.List>
                </Autocomplete.Popup>
              </Autocomplete.Positioner>
            </Autocomplete.Portal>
          ) : null}
        </Autocomplete.Root>
      </div>
      {extra}
    </div>
  );
}
