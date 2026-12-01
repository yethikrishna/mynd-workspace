import "server-only";

import {
  APICallError,
  Output,
  experimental_evaluate as evaluate,
  generateText,
  jsonSchema,
  type JSONSchema7,
} from "ai";
import {
  COMPOSE_SYSTEM_PROMPT,
  composeResponseSchema,
  composeUserPrompt,
  normalizeComposeResponse,
  type ComposePromptContext,
  type ComposeSuggestion,
} from "./compose";
import {
  createFocusQuestions,
  normalizeFocusAnswers,
  type FocusAnswer,
  type FocusClassification,
  type FocusPromptThread,
} from "./focus";

export const FOCUS_EVALUATION_MODEL = "typesafe-ai/jev";
export const SMART_COMPOSE_MODEL = "google/gemini-2.5-flash-lite";

export class AiProviderError extends Error {
  constructor(
    message: string,
    readonly kind: "configuration" | "rate_limit" | "unavailable" | "invalid_response",
  ) {
    super(message);
    this.name = "AiProviderError";
  }
}

function boundedSignal(signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(45_000);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

function gatewayOptions(userId: string, feature: "focus" | "composer", phase?: string) {
  return {
    gateway: {
      user: userId,
      tags: [`feature:${feature}`, ...(phase ? [`phase:${phase}`] : [])],
    },
  };
}

function providerError(error: unknown, feature: "Focus" | "Smart Compose") {
  const statusCode =
    APICallError.isInstance(error) ||
    (typeof error === "object" &&
      error !== null &&
      "statusCode" in error &&
      typeof error.statusCode === "number")
      ? error.statusCode
      : undefined;
  if (statusCode !== undefined) {
    if (statusCode === 401 || statusCode === 403) {
      return new AiProviderError(
        `${feature} is not configured correctly. Try again later.`,
        "configuration",
      );
    }
    if (statusCode === 402) {
      return new AiProviderError(
        `${feature} has reached its processing budget. Try again later.`,
        "rate_limit",
      );
    }
    if (statusCode === 429) {
      return new AiProviderError(
        `${feature} is processing too many requests. Try again in a moment.`,
        "rate_limit",
      );
    }
    return new AiProviderError(
      `${feature} could not reach the AI service. Try again in a moment.`,
      "unavailable",
    );
  }
  return new AiProviderError(
    `${feature} received an invalid AI result. Try again.`,
    "invalid_response",
  );
}

export async function classifyFocusThreads({
  userId,
  mailbox,
  threads,
  phase,
  signal,
}: {
  userId: string;
  mailbox: string;
  threads: FocusPromptThread[];
  phase: "summary" | "detail";
  signal?: AbortSignal;
}): Promise<FocusClassification[]> {
  const questions = createFocusQuestions(threads);
  try {
    const result = await evaluate({
      model: FOCUS_EVALUATION_MODEL,
      state: {
        mailboxOwner: mailbox,
        currentTime: new Date().toISOString(),
        conversations: threads,
      },
      questions,
      abortSignal: boundedSignal(signal),
      providerOptions: gatewayOptions(userId, "focus", phase),
    });
    return normalizeFocusAnswers(
      result.answers as Record<string, FocusAnswer>,
      threads.map((thread) => thread.threadId),
    );
  } catch (error) {
    throw providerError(error, "Focus");
  }
}

export async function generateComposeText({
  userId,
  context,
  signal,
}: {
  userId: string;
  context: ComposePromptContext;
  signal?: AbortSignal;
}) {
  try {
    const result = await generateText({
      model: SMART_COMPOSE_MODEL,
      instructions: COMPOSE_SYSTEM_PROMPT,
      prompt: composeUserPrompt(context),
      output: Output.object<ComposeSuggestion>({
        schema: jsonSchema<ComposeSuggestion>(
          composeResponseSchema as unknown as JSONSchema7,
        ),
        name: "compose_suggestion",
      }),
      maxOutputTokens:
        context.action === "complete"
          ? 256
          : context.action === "expand"
            ? 2_000
            : 1_200,
      abortSignal: boundedSignal(signal),
      providerOptions: gatewayOptions(userId, "composer", context.action),
    });
    return normalizeComposeResponse(
      JSON.stringify(result.output),
      context.action,
      context.draft,
    );
  } catch (error) {
    throw providerError(error, "Smart Compose");
  }
}
