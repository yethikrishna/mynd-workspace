// Raise when AI processing changes in a way users must agree to again. Stored
// consent from an older version turns every AI feature off until renewed.
// 4: Focus runs in the background, results are stored, replies can be drafted
// in advance.
export const AI_CONSENT_VERSION = 4;

export type PublicAiSettings = {
  enabled: boolean;
  composerEnabled: boolean;
  /** Draft replies in the background. Needs Focus and Smart Compose. */
  prepareReplies: boolean;
  consentVersion: number;
  consentedAt: string | null;
  focusSetupReviewedAt: string | null;
};

export type AiSettingsInput = {
  enabled: boolean;
  composerEnabled: boolean;
  /** Omitted keeps the current value. */
  prepareReplies?: boolean;
  consent: boolean;
};

export const defaultAiSettings: PublicAiSettings = {
  enabled: false,
  composerEnabled: false,
  prepareReplies: false,
  consentVersion: 0,
  consentedAt: null,
  focusSetupReviewedAt: null,
};

export function isFocusNavigationVisible(
  settings: Pick<PublicAiSettings, "enabled" | "focusSetupReviewedAt">,
) {
  return settings.enabled || settings.focusSetupReviewedAt === null;
}

export function parseAiSettingsInput(value: unknown): AiSettingsInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Enter valid AI settings.");
  }

  const input = value as Record<string, unknown>;
  const allowed = new Set([
    "enabled",
    "composerEnabled",
    "prepareReplies",
    "consent",
  ]);
  if (Object.keys(input).some((key) => !allowed.has(key))) {
    throw new Error("Enter valid AI settings.");
  }
  if (typeof input.enabled !== "boolean") {
    throw new Error("Choose whether to use AI in Focus.");
  }
  if (typeof input.composerEnabled !== "boolean") {
    throw new Error("Choose whether to use AI when writing.");
  }
  if (
    input.prepareReplies !== undefined &&
    typeof input.prepareReplies !== "boolean"
  ) {
    throw new Error("Choose whether to draft replies in advance.");
  }
  if (typeof input.consent !== "boolean") {
    throw new Error("Choose whether you agree to AI processing.");
  }
  if ((input.enabled || input.composerEnabled) && !input.consent) {
    throw new Error("Agree to AI processing before turning on AI features.");
  }

  return {
    enabled: input.enabled,
    composerEnabled: input.composerEnabled,
    ...(input.prepareReplies === undefined
      ? {}
      : { prepareReplies: input.prepareReplies }),
    consent: input.consent,
  };
}
