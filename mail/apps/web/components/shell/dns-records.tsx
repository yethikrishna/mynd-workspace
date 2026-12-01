import { useEffect, useId, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { IconButton } from "@/components/ui/icon-button";
import { Icons } from "@/components/ui/icons";
import { Tooltip } from "@/components/ui/tooltip";
import { partitionDnsRecords, relativeDnsHost } from "@redakt/core/dns/records";
import type { RequiredDnsRecordKind } from "@redakt/core/dns/records";
import { colors, elevation, fonts, radius, space } from "@/theme/tokens.stylex";
import type { DnsCheck, DnsRecord, DomainSetup } from "@redakt/core/mail/types";

const requiredDnsLabels: Record<RequiredDnsRecordKind, string> = {
  mx: "MX",
  spf: "SPF",
  dkim: "RSA DKIM",
  dmarc: "DMARC",
};

const styles = stylex.create({
  root: {
    display: "flex",
    flexDirection: "column",
    gap: space[5],
  },
  head: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space[3],
  },
  mailbox: {
    fontSize: fonts.captionSize,
    lineHeight: fonts.captionLine,
    color: colors.textFaint,
    fontVariantNumeric: "tabular-nums",
  },
  records: {
    display: "flex",
    flexDirection: "column",
    gap: space[2],
  },
  section: {
    display: "flex",
    flexDirection: "column",
    gap: space[3],
  },
  sectionCopy: {
    display: "flex",
    flexDirection: "column",
    gap: space[1],
  },
  sectionTitle: {
    margin: 0,
    fontSize: fonts.uiSize,
    lineHeight: fonts.uiLine,
    fontWeight: 550,
    color: colors.text,
  },
  sectionLead: {
    margin: 0,
    maxWidth: "60ch",
    fontSize: fonts.captionSize,
    lineHeight: fonts.captionLine,
    color: colors.textMuted,
    textWrap: "pretty",
  },
  advanced: {
    display: "block",
  },
  advancedSummary: {
    minHeight: 64,
    paddingBlock: space[3],
    paddingInline: space[4],
    borderWidth: 0,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceActive,
    backgroundImage: elevation.recommended,
    boxShadow: elevation.lift,
    color: colors.text,
    cursor: "pointer",
    fontSize: fonts.uiSize,
    lineHeight: fonts.uiLine,
    fontWeight: 550,
    "@media (hover: hover)": {
      ":hover": { backgroundColor: "var(--color-6)" },
    },
  },
  advancedSummaryContent: {
    display: "inline-flex",
    flexDirection: "column",
    gap: space[1],
    width: "calc(100% - 20px)",
    minWidth: 0,
    verticalAlign: "top",
  },
  advancedTitleRow: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2],
  },
  advancedTitle: {
    fontSize: fonts.uiSize,
    lineHeight: fonts.uiLine,
    fontWeight: 550,
    color: colors.text,
  },
  advancedBadge: {
    paddingBlock: 2,
    paddingInline: space[2],
    borderRadius: radius.full,
    backgroundColor: colors.okSoft,
    color: colors.ok,
    fontSize: fonts.microSize,
    lineHeight: fonts.microLine,
    fontWeight: 550,
    letterSpacing: fonts.microTrack,
    textTransform: "uppercase",
    whiteSpace: "nowrap",
  },
  advancedMeta: {
    display: "block",
    maxWidth: "60ch",
    color: colors.textMuted,
    fontSize: fonts.captionSize,
    lineHeight: fonts.captionLine,
    fontWeight: 400,
    textWrap: "pretty",
  },
  advancedBody: {
    display: "flex",
    flexDirection: "column",
    gap: space[3],
    paddingBlockStart: space[3],
  },
  record: {
    display: "grid",
    gridTemplateColumns: "56px minmax(136px, 1.2fr) minmax(128px, 2fr) 48px minmax(72px, auto)",
    alignItems: "flex-start",
    columnGap: space[2],
    rowGap: space[2],
    padding: space[3],
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    backgroundImage: colors.raised,
    borderWidth: 0,
    boxShadow: elevation.control,
    "@media (max-width: 640px)": {
      gridTemplateColumns: "minmax(64px, 1fr) minmax(120px, 2fr)",
    },
  },
  cell: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
    minWidth: 0,
  },
  cellType: {
    gridColumn: 1,
    gridRow: 1,
  },
  cellHost: {
    gridColumn: 2,
    gridRow: 1,
  },
  cellValue: {
    gridColumn: 3,
    gridRow: 1,
    "@media (max-width: 640px)": {
      gridColumn: "1 / -1",
      gridRow: 2,
    },
  },
  cellPriority: {
    gridColumn: 4,
    gridRow: 1,
    "@media (max-width: 640px)": {
      gridColumn: 1,
      gridRow: 3,
    },
  },
  cellStatus: {
    gridColumn: 5,
    gridRow: 1,
    marginInlineStart: "auto",
    "@media (max-width: 640px)": {
      gridColumn: 2,
      gridRow: 3,
    },
  },
  cellStatusWithoutPriority: {
    "@media (max-width: 640px)": {
      gridColumn: "1 / -1",
    },
  },
  cellLabel: {
    fontSize: fonts.microSize,
    lineHeight: fonts.microLine,
    letterSpacing: fonts.microTrack,
    fontWeight: 550,
    textTransform: "uppercase",
    color: colors.textFaint,
  },
  cellLabelCopied: {
    color: colors.ok,
  },
  cellButton: {
    borderWidth: 0,
    backgroundColor: "transparent",
    color: colors.text,
    fontFamily: "inherit",
    fontSize: fonts.captionSize,
    lineHeight: fonts.captionLine,
    fontWeight: 500,
    textAlign: "start",
    padding: 0,
    minHeight: 24,
    cursor: "pointer",
    overflowWrap: "anywhere",
    width: "100%",
    borderRadius: radius.sm,
    "@media (prefers-reduced-motion: no-preference)": {
      transitionProperty: "background-color, color, box-shadow",
      transitionDuration: "150ms",
      transitionTimingFunction: "ease-out",
    },
    "@media (hover: hover)": {
      ":hover": { color: colors.textMuted },
    },
  },
  cellButtonCopied: {
    width: "fit-content",
    maxWidth: "100%",
    backgroundColor: colors.okFlash,
    color: colors.ok,
    "@media (hover: hover)": {
      ":hover": { color: colors.ok },
    },
  },
  status: {
    fontSize: fonts.microSize,
    letterSpacing: fonts.microTrack,
    fontWeight: 550,
    textTransform: "uppercase",
    minHeight: 24,
    display: "flex",
    alignItems: "center",
  },
  ok: {
    color: colors.ok,
  },
  wait: { color: colors.accentText },
  pending: { color: colors.textFaint },
  error: {
    fontSize: fonts.captionSize,
    color: colors.text,
  },
  hostChecks: {
    padding: space[4],
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceActive,
  },
  hostSummary: {
    color: colors.text,
    cursor: "pointer",
    fontSize: fonts.uiSize,
    lineHeight: fonts.uiLine,
    fontWeight: 550,
  },
  hostBody: {
    display: "flex",
    flexDirection: "column",
    gap: space[2],
    marginBlockStart: space[3],
    color: colors.textMuted,
    fontSize: fonts.captionSize,
    lineHeight: fonts.captionLine,
  },
  hostText: { margin: 0, overflowWrap: "anywhere", textWrap: "pretty" },
  mismatch: {
    gridColumn: "1 / -1",
    margin: 0,
    fontSize: fonts.captionSize,
    lineHeight: fonts.captionLine,
    color: colors.textMuted,
    overflowWrap: "anywhere",
    textWrap: "pretty",
  },
});

function copyWithExec(text: string) {
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.left = "-9999px";
  document.body.appendChild(field);
  field.select();
  const ok = document.execCommand("copy");
  document.body.removeChild(field);
  if (!ok) throw new Error("copy failed");
}

function CopyCell({
  label,
  value,
  copied,
  onCopy,
  grow,
}: {
  label: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
  grow?: "type" | "host" | "value" | "priority";
}) {
  return (
    <div
      {...stylex.props(
        styles.cell,
        grow === "type" && styles.cellType,
        grow === "host" && styles.cellHost,
        grow === "value" && styles.cellValue,
        grow === "priority" && styles.cellPriority,
      )}
    >
      <div {...stylex.props(styles.cellLabel, copied && styles.cellLabelCopied)}>
        {copied ? "Copied" : label}
      </div>
      <span className="sr-only" role="status" aria-live="polite">
        {copied ? `${label} copied` : ""}
      </span>
      <Tooltip label={copied ? "Copied" : "Copy"}>
        <button
          type="button"
          {...stylex.props(styles.cellButton, copied && styles.cellButtonCopied)}
          onClick={onCopy}
          aria-label={copied ? `${label} copied` : `Copy ${label}`}
        >
          {value}
        </button>
      </Tooltip>
    </div>
  );
}

type DnsRow = DnsRecord | DnsCheck;

function RecordRows({
  rows,
  group,
  domain,
  optional,
  copied,
  onCopy,
}: {
  rows: DnsRow[];
  group: "required" | "advanced";
  domain: string;
  optional?: boolean;
  copied: string | null;
  onCopy: (key: string, text: string) => void;
}) {
  return (
    <div {...stylex.props(styles.records)}>
      {rows.map((record, rowIndex) => {
        const check = "ok" in record ? record : null;
        const host = relativeDnsHost(record.host, domain);
        const status = check
          ? check.conflict
            ? "Multiple records"
            : check.ok
            ? "Live"
            : check.mismatch === "host"
              ? "Wrong host"
              : check.mismatch === "value"
                ? "Wrong value"
                : check.mismatch === "host-and-value"
                  ? "Wrong host and value"
            : optional
              ? "Not added"
              : "Missing"
          : optional
            ? "Recommended"
            : "Pending";
        const key = `${group}-${rowIndex}`;

        return (
          <div
            key={`${record.type}-${record.host}-${rowIndex}`}
            {...stylex.props(styles.record)}
          >
            <CopyCell
              label="Type"
              value={record.type}
              copied={copied === `${key}-type`}
              onCopy={() => onCopy(`${key}-type`, record.type)}
              grow="type"
            />
            <CopyCell
              label="Host / name"
              value={host}
              copied={copied === `${key}-host`}
              onCopy={() => onCopy(`${key}-host`, host)}
              grow="host"
            />
            <CopyCell
              label="Value"
              value={record.value}
              copied={copied === `${key}-value`}
              onCopy={() => onCopy(`${key}-value`, record.value)}
              grow="value"
            />
            {record.priority != null ? (
              <CopyCell
                label="Priority"
                value={String(record.priority)}
                copied={copied === `${key}-priority`}
                onCopy={() => onCopy(`${key}-priority`, String(record.priority))}
                grow="priority"
              />
            ) : null}
            <div
              {...stylex.props(
                styles.cell,
                styles.cellStatus,
                record.priority == null && styles.cellStatusWithoutPriority,
              )}
            >
              <div {...stylex.props(styles.cellLabel)}>Status</div>
              <span
                {...stylex.props(
                  styles.status,
                  check?.ok
                    ? styles.ok
                    : check && !optional
                      ? styles.wait
                      : styles.pending,
                )}
              >
                {status}
              </span>
            </div>
            {check?.conflict ? (
              <p {...stylex.props(styles.mismatch)}>
                {check.conflict === "spf"
                  ? `Multiple SPF records found at ${host}. Keep one SPF record and combine every authorized sending service in it.`
                  : `Multiple DMARC records found at ${host}. Keep one DMARC policy record.`}
              </p>
            ) : check?.mismatch ? (
              <p {...stylex.props(styles.mismatch)}>
                {check.mismatch === "host"
                  ? `Found at ${check.observedHost}. Change Host / name to ${host}.`
                  : check.mismatch === "value"
                    ? "This hostname exists, but its value does not match. Replace it with the value shown above."
                    : `Found a different record at ${check.observedHost}. Use ${host} and the value shown above.`}
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function DnsRecords({
  domain,
  busy,
  error,
  onDomain,
  onRefresh,
}: {
  domain: DomainSetup;
  busy?: boolean;
  error?: string;
  onDomain: (domain: DomainSetup) => void;
  onRefresh: () => void;
}) {
  const [copied, setCopied] = useState<string | null>(null);
  const requiredRecordsId = useId();

  useEffect(() => {
    const id = domain.id;
    const tick = () => {
      void fetch(`/api/domains/${id}/verify`, { method: "POST" })
        .then((res) => (res.ok ? res.json() : null))
        .then((json: { domain: DomainSetup } | null) => {
          if (json) onDomain(json.domain);
        });
    };
    const timer = window.setInterval(tick, 20_000);
    return () => window.clearInterval(timer);
  }, [domain.id, onDomain]);

  const copyText = async (key: string, text: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        copyWithExec(text);
      }
      setCopied(key);
      window.setTimeout(() => {
        setCopied((current) => (current === key ? null : current));
      }, 1500);
    } catch {
      try {
        copyWithExec(text);
        setCopied(key);
        window.setTimeout(() => {
          setCopied((current) => (current === key ? null : current));
        }, 1500);
      } catch {
        /* keep the value selectable */
      }
    }
  };

  const rows: DnsRow[] = domain.checks.length ? domain.checks : domain.records;
  const { required, advanced, missingRequired } = partitionDnsRecords(
    rows,
    domain.name,
  );
  const missingRequiredLabels = missingRequired
    .map((kind) => requiredDnsLabels[kind])
    .join(", ");
  const mailHost = required.find((record) => record.type === "MX")?.value;
  const checkedLabel = domain.lastCheckedAt
    ? new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(domain.lastCheckedAt))
    : "Not checked yet";

  return (
    <div {...stylex.props(styles.root)}>
      <div {...stylex.props(styles.head)}>
        {domain.mailbox ? (
          <div {...stylex.props(styles.mailbox)}>
            {domain.mailbox} · Last checked {checkedLabel}
          </div>
        ) : (
          <span />
        )}
        <Tooltip label="Refresh status">
          <IconButton aria-label="Refresh status" onClick={onRefresh} disabled={busy}>
            <Icons.refresh size={15} />
          </IconButton>
        </Tooltip>
      </div>
      <section
        aria-labelledby={requiredRecordsId}
        {...stylex.props(styles.section)}
      >
        <div {...stylex.props(styles.sectionCopy)}>
          <h2 id={requiredRecordsId} {...stylex.props(styles.sectionTitle)}>
            Required records
          </h2>
          <p {...stylex.props(styles.sectionLead)}>
            {`Use @ for the root. Copy each Host / name as shown; most DNS providers add .${domain.name} for you.`}
          </p>
        </div>
        <RecordRows
          rows={required}
          group="required"
          domain={domain.name}
          copied={copied}
          onCopy={copyText}
        />
      </section>
      {mailHost ? (
        <details {...stylex.props(styles.hostChecks)}>
          <summary {...stylex.props(styles.hostSummary)}>Mail host checks</summary>
          <div {...stylex.props(styles.hostBody)}>
            <p {...stylex.props(styles.hostText)}>
              At your server host, point the sending IP’s reverse DNS (PTR) record to {mailHost}.
            </p>
            <p {...stylex.props(styles.hostText)}>
              Configure the SMTP hostname and HELO name to match {mailHost}. Redakt can’t change these host-level settings for you.
            </p>
          </div>
        </details>
      ) : null}
      {advanced.length ? (
        <details {...stylex.props(styles.advanced)}>
          <summary {...stylex.props(styles.advancedSummary)}>
            <span {...stylex.props(styles.advancedSummaryContent)}>
              <span {...stylex.props(styles.advancedTitleRow)}>
                <span {...stylex.props(styles.advancedTitle)}>
                  Recommended settings
                </span>
                <span {...stylex.props(styles.advancedBadge)}>Better delivery</span>
              </span>
              <span {...stylex.props(styles.advancedMeta)}>
                {advanced.length} DNS {advanced.length === 1 ? "record" : "records"} to
                strengthen sender trust and reduce spam risk.
              </span>
            </span>
          </summary>
          <div {...stylex.props(styles.advancedBody)}>
            <p {...stylex.props(styles.sectionLead)}>
              Add these after the required records. They complete the recommended setup,
              but do not guarantee inbox placement.
            </p>
            <RecordRows
              rows={advanced}
              group="advanced"
              domain={domain.name}
              optional
              copied={copied}
              onCopy={copyText}
            />
          </div>
        </details>
      ) : null}
      {missingRequired.length ? (
        <div role="alert" {...stylex.props(styles.error)}>
          Required records unavailable: {missingRequiredLabels}. Refresh the list, or
          contact support if they stay missing.
        </div>
      ) : null}
      {error ? (
        <div role="alert" {...stylex.props(styles.error)}>
          {error}
        </div>
      ) : null}
    </div>
  );
}
