import "server-only";

import { eq } from "drizzle-orm";
import {
  AI_CONSENT_VERSION,
  defaultAiSettings,
  type AiSettingsInput,
  type PublicAiSettings,
} from "../ai/settings";
import { getDb } from "../db";
import { aiSettings } from "../db/schema";
import {
  deleteMailIntelligence,
  deletePreparedReplies,
} from "./mail-intelligence";
import { isDemoMode } from "../env";
import type { SessionUser } from "../session-user";

type StoredAiSettings = {
  enabled: boolean;
  composerEnabled: boolean;
  prepareReplies: boolean;
  consentVersion: number;
  consentedAt: Date | null;
  focusSetupReviewedAt: Date | null;
};

type DemoGlobals = typeof globalThis & {
  __redaktDemoAiSettings?: Map<string, StoredAiSettings>;
};

const demoGlobals = globalThis as DemoGlobals;
const demoAiSettings =
  demoGlobals.__redaktDemoAiSettings ?? new Map<string, StoredAiSettings>();
demoGlobals.__redaktDemoAiSettings = demoAiSettings;

function toPublic(settings: StoredAiSettings | null): PublicAiSettings {
  if (!settings) return defaultAiSettings;
  const consented = settings.consentVersion === AI_CONSENT_VERSION;
  return {
    enabled: settings.enabled && consented,
    composerEnabled: settings.composerEnabled && consented,
    prepareReplies:
      settings.prepareReplies &&
      settings.enabled &&
      settings.composerEnabled &&
      consented,
    consentVersion: settings.consentVersion,
    consentedAt: settings.consentedAt?.toISOString() ?? null,
    focusSetupReviewedAt:
      settings.focusSetupReviewedAt?.toISOString() ?? null,
  };
}

async function readStoredAiSettings(
  user: SessionUser,
): Promise<StoredAiSettings | null> {
  if (isDemoMode()) return demoAiSettings.get(user.id) ?? null;

  const [row] = await getDb()
    .select({
      enabled: aiSettings.enabled,
      composerEnabled: aiSettings.composerEnabled,
      prepareReplies: aiSettings.prepareRepliesEnabled,
      consentVersion: aiSettings.consentVersion,
      consentedAt: aiSettings.consentedAt,
      focusSetupReviewedAt: aiSettings.focusSetupReviewedAt,
    })
    .from(aiSettings)
    .where(eq(aiSettings.userId, user.id));
  return row ?? null;
}

export async function getAiSettings(user: SessionUser) {
  return toPublic(await readStoredAiSettings(user));
}

export async function isAiFeatureEnabled(
  user: Pick<SessionUser, "id">,
  feature: "focus" | "composer" | "prepareReplies",
) {
  const settings = toPublic(await readStoredAiSettings(user as SessionUser));
  return feature === "focus"
    ? settings.enabled
    : feature === "composer"
      ? settings.composerEnabled
      : settings.prepareReplies;
}

export async function saveAiSettings(
  user: SessionUser,
  input: AiSettingsInput,
) {
  const current = await readStoredAiSettings(user);
  const consentedAt = input.consent
    ? current?.consentVersion === AI_CONSENT_VERSION && current.consentedAt
      ? current.consentedAt
      : new Date()
    : null;
  const next: StoredAiSettings = {
    enabled: input.enabled && input.consent,
    composerEnabled: input.composerEnabled && input.consent,
    prepareReplies:
      (input.prepareReplies ?? current?.prepareReplies ?? false) &&
      input.enabled &&
      input.composerEnabled &&
      input.consent,
    consentVersion: input.consent ? AI_CONSENT_VERSION : 0,
    consentedAt,
    focusSetupReviewedAt: current?.focusSetupReviewedAt ?? new Date(),
  };

  // Turning a feature off deletes what it stored, not only future processing.
  // The setting is saved first: background writes check it under a row lock,
  // so nothing written after this point survives the deletion.
  const purge = async () => {
    if (!next.enabled) await deleteMailIntelligence(user.id);
    else if (!next.prepareReplies) await deletePreparedReplies(user.id);
  };

  if (isDemoMode()) {
    demoAiSettings.set(user.id, next);
    await purge();
    return toPublic(next);
  }

  const [saved] = await getDb()
    .insert(aiSettings)
    .values({
      userId: user.id,
      enabled: next.enabled,
      composerEnabled: next.composerEnabled,
      prepareRepliesEnabled: next.prepareReplies,
      encryptedApiKey: null,
      apiKeyHint: null,
      consentVersion: next.consentVersion,
      consentedAt: next.consentedAt,
      focusSetupReviewedAt: next.focusSetupReviewedAt,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: aiSettings.userId,
      set: {
        enabled: next.enabled,
        composerEnabled: next.composerEnabled,
        prepareRepliesEnabled: next.prepareReplies,
        encryptedApiKey: null,
        apiKeyHint: null,
        consentVersion: next.consentVersion,
        consentedAt: next.consentedAt,
        focusSetupReviewedAt: next.focusSetupReviewedAt,
        updatedAt: new Date(),
      },
    })
    .returning({
      enabled: aiSettings.enabled,
      composerEnabled: aiSettings.composerEnabled,
      prepareReplies: aiSettings.prepareRepliesEnabled,
      consentVersion: aiSettings.consentVersion,
      consentedAt: aiSettings.consentedAt,
      focusSetupReviewedAt: aiSettings.focusSetupReviewedAt,
    });

  await purge();
  return toPublic(saved);
}

export async function markAiSettingsReviewed(user: SessionUser) {
  const reviewedAt = new Date();
  if (isDemoMode()) {
    const current = demoAiSettings.get(user.id);
    if (current?.focusSetupReviewedAt) return toPublic(current);
    const next: StoredAiSettings = current
      ? { ...current, focusSetupReviewedAt: reviewedAt }
      : {
          enabled: false,
          composerEnabled: false,
          prepareReplies: false,
          consentVersion: 0,
          consentedAt: null,
          focusSetupReviewedAt: reviewedAt,
        };
    demoAiSettings.set(user.id, next);
    return toPublic(next);
  }

  await getDb()
    .insert(aiSettings)
    .values({
      userId: user.id,
      focusSetupReviewedAt: reviewedAt,
      updatedAt: reviewedAt,
    })
    .onConflictDoUpdate({
      target: aiSettings.userId,
      set: {
        focusSetupReviewedAt: reviewedAt,
        updatedAt: reviewedAt,
      },
    });
  return getAiSettings(user);
}

export async function deleteAiSettings(user: SessionUser) {
  if (isDemoMode()) {
    const current = demoAiSettings.get(user.id);
    if (current) {
      demoAiSettings.set(user.id, {
        ...current,
        enabled: false,
        composerEnabled: false,
        prepareReplies: false,
        consentVersion: 0,
        consentedAt: null,
        focusSetupReviewedAt: current.focusSetupReviewedAt ?? new Date(),
      });
    }
    await deleteMailIntelligence(user.id);
    return;
  }
  await getDb()
    .update(aiSettings)
    .set({
      enabled: false,
      composerEnabled: false,
      prepareRepliesEnabled: false,
      encryptedApiKey: null,
      apiKeyHint: null,
      consentVersion: 0,
      consentedAt: null,
      focusSetupReviewedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(aiSettings.userId, user.id));
  await deleteMailIntelligence(user.id);
}
