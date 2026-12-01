import Link, { useRouter } from "@/components/routing/navigation";
import { useEffect, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { useMailShell } from "@/components/shell/app-shell";
import { Button } from "@/components/ui/button";
import {
  AI_CONSENT_VERSION,
  type PublicAiSettings,
} from "@redakt/core/ai/settings";
import { mailFocusHref } from "@redakt/core/mail/routes";
import { colors, fonts, space } from "@/theme/tokens.stylex";
import {
  SettingsActions,
  SettingsCard,
  SettingsCheckbox,
  SettingsPage,
  SettingsRow,
  SettingsStatus,
  ToggleSetting,
  settingsFormClass,
} from "./settings-ui";

const styles = stylex.create({
  agreement: {
    display: "grid",
    gridTemplateColumns: "24px minmax(0, 1fr)",
    alignItems: "start",
    gap: space[3],
    width: "100%",
  },
  agreementCopy: {
    display: "flex",
    flexDirection: "column",
    gap: space[1],
  },
  agreementLabel: {
    color: colors.text,
    fontSize: fonts.uiSize,
    lineHeight: fonts.uiLine,
    fontWeight: 500,
  },
  agreementDetail: {
    margin: 0,
    color: colors.textFaint,
    fontSize: fonts.captionSize,
    lineHeight: fonts.captionLine,
    textWrap: "pretty",
  },
  noticeTitle: {
    margin: 0,
    color: colors.text,
    fontSize: fonts.uiSize,
    lineHeight: fonts.uiLine,
    fontWeight: 500,
  },
  inlineLink: {
    color: colors.accentText,
    textDecoration: "underline",
    textUnderlineOffset: 2,
  },
});

function consented(settings: PublicAiSettings) {
  return settings.consentVersion === AI_CONSENT_VERSION;
}

export function AiSettings() {
  const router = useRouter();
  const { account, aiSettings, updateAiSettings, sandboxMode } = useMailShell();
  const [enabled, setEnabled] = useState(aiSettings.enabled);
  const [composerEnabled, setComposerEnabled] = useState(
    aiSettings.composerEnabled,
  );
  const [prepareReplies, setPrepareReplies] = useState(
    aiSettings.prepareReplies,
  );
  const [consent, setConsent] = useState(consented(aiSettings));
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState({ message: "", error: false });

  useEffect(() => {
    if (aiSettings.focusSetupReviewedAt) return;
    let ignore = false;
    void fetch("/api/settings/ai", { method: "PATCH" })
      .then(async (response) => {
        const json = (await response.json().catch(() => null)) as {
          settings?: PublicAiSettings;
        } | null;
        if (!ignore && response.ok && json?.settings) {
          updateAiSettings(json.settings);
        }
      })
      .catch(() => null);
    return () => {
      ignore = true;
    };
  }, [aiSettings.focusSetupReviewedAt, updateAiSettings]);

  function sync(next: PublicAiSettings) {
    updateAiSettings(next);
    setEnabled(next.enabled);
    setComposerEnabled(next.composerEnabled);
    setPrepareReplies(next.prepareReplies);
    setConsent(consented(next));
  }

  return (
    <SettingsPage
      title="AI"
      description="Choose how Redakt can use AI to organize and write mail."
    >
      <SettingsCard title="AI features">
        <form
          className={settingsFormClass.className}
          style={settingsFormClass.style}
          onSubmit={async (event) => {
            event.preventDefault();
            if ((enabled || composerEnabled) && !consent) {
              setStatus({
                message: "Agree to AI processing before turning on AI features.",
                error: true,
              });
              return;
            }
            setSaving(true);
            setStatus({ message: "Saving…", error: false });
            const response = await fetch("/api/settings/ai", {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                enabled,
                composerEnabled,
                prepareReplies: prepareReplies && enabled && composerEnabled,
                consent,
              }),
            }).catch(() => null);
            const json = response
              ? ((await response.json().catch(() => null)) as {
                  settings?: PublicAiSettings;
                  error?: string;
                } | null)
              : null;
            setSaving(false);
            if (!response?.ok || !json?.settings) {
              setStatus({
                message:
                  json?.error ??
                  "Unable to save AI settings. Check your connection and try again.",
                error: true,
              });
              return;
            }
            sync(json.settings);
            setStatus({ message: "AI settings saved.", error: false });
          }}
        >
          {aiSettings.consentVersion > 0 &&
          aiSettings.consentVersion < AI_CONSENT_VERSION ? (
            <SettingsRow>
              <div role="note" {...stylex.props(styles.agreementCopy)}>
                <p {...stylex.props(styles.noticeTitle)}>
                  AI processing has changed
                </p>
                <p {...stylex.props(styles.agreementDetail)}>
                  Focus now sorts new mail in the background and stores its
                  results, and Redakt can draft replies before you open a
                  conversation. Your AI features are off until you turn them on,
                  agree to the updated processing below, and save.
                </p>
              </div>
            </SettingsRow>
          ) : null}
          <ToggleSetting
            id="focus-enabled"
            label="Use AI in Focus"
            description={
              sandboxMode
                ? "Show Focus in navigation and classify sample conversations with simulated results."
                : "Show Focus in navigation and keep up to 20 recent inbox conversations sorted in the background."
            }
            checked={enabled}
            disabled={saving}
            onChange={setEnabled}
          />
          <ToggleSetting
            id="composer-enabled"
            label="Use Smart Compose"
            description="Offer inline completions and draft messages in the tone you choose."
            checked={composerEnabled}
            disabled={saving}
            onChange={setComposerEnabled}
          />
          {sandboxMode ? null : (
            <ToggleSetting
              id="prepare-replies"
              label="Draft replies in advance"
              description={
                enabled && composerEnabled
                  ? "When a conversation needs your reply, Smart Compose writes one before you open it. Prepared replies stay in Redakt until you send or remove them."
                  : "Turn on Focus and Smart Compose to draft replies before you open a conversation."
              }
              checked={prepareReplies && enabled && composerEnabled}
              disabled={saving || !enabled || !composerEnabled}
              onChange={setPrepareReplies}
            />
          )}
          <SettingsRow>
            <div {...stylex.props(styles.agreement)}>
              <SettingsCheckbox
                id="ai-processing-consent"
                checked={consent}
                disabled={saving}
                aria-describedby="ai-processing-detail"
                onCheckedChange={setConsent}
              />
              <div {...stylex.props(styles.agreementCopy)}>
                <label
                  htmlFor="ai-processing-consent"
                  {...stylex.props(styles.agreementLabel)}
                >
                  {sandboxMode
                    ? "Use simulated AI results"
                    : "I agree to AI processing"}
                </label>
                <p
                  id="ai-processing-detail"
                  {...stylex.props(styles.agreementDetail)}
                >
                  {sandboxMode ? (
                    "Focus and Smart Compose use only deterministic results with the bundled sample data. Nothing is sent to an AI service."
                  ) : (
                    <>
                      Redakt sends only the email content needed for features you
                      turn on through Vercel AI Gateway. Focus classifies new inbox
                      conversations in the background, before you open them. It
                      starts with conversation previews and reads bounded message
                      content only when a classification is uncertain. With Draft
                      replies in advance, Smart Compose also writes replies for
                      conversations that need one. Smart Compose may send
                      the current draft, subject, recipients, and recent thread
                      messages. Suggestions stay under your control and are never
                      sent automatically. Redakt does not use this data to train
                      models. {" "}
                      <Link href="/privacy" {...stylex.props(styles.inlineLink)}>
                        Read the privacy policy
                      </Link>
                      .
                    </>
                  )}
                </p>
              </div>
            </div>
          </SettingsRow>
          <SettingsActions>
            <SettingsStatus message={status.message} error={status.error} />
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save AI settings"}
            </Button>
            {aiSettings.enabled ? (
              <Button
                type="button"
                variant="soft"
                disabled={saving}
                onClick={() => router.push(mailFocusHref(account.id))}
              >
                Open Focus
              </Button>
            ) : null}
          </SettingsActions>
        </form>
      </SettingsCard>
    </SettingsPage>
  );
}
