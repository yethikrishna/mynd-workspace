import type {
  ComposeAssistInput,
  ComposeSuggestion,
} from "./compose";

function suggestion(text: string): ComposeSuggestion {
  return {
    blocks: text.split(/\n+/).map((line) => ({
      runs: [{ text: line, styles: [] }],
    })),
  };
}

function cleanSentence(text: string) {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return "Thanks for the update.";
  const capitalized =
    normalized[0].toLocaleUpperCase() + normalized.slice(1);
  return /[.!?]$/.test(capitalized) ? capitalized : `${capitalized}.`;
}

export function createMockComposeSuggestion(
  input: ComposeAssistInput,
): ComposeSuggestion {
  const target = input.selection || input.draft;
  switch (input.action) {
    case "complete":
      return suggestion(" — I’ll follow up with the next steps shortly.");
    case "draft":
      return suggestion(
        "Hi,\n\nThanks for the update. I’ve reviewed the details and will follow up with the next steps shortly.\n\nBest,\nAda",
      );
    case "shorten": {
      const sentence = cleanSentence(target);
      const firstSentence = sentence.match(/^.*?[.!?](?:\s|$)/)?.[0]?.trim();
      return suggestion(firstSentence || sentence.slice(0, 180));
    }
    case "expand":
      return suggestion(
        `${cleanSentence(target)} This keeps the context and next steps clear for everyone involved.`,
      );
    case "proofread":
    case "improve":
      return suggestion(cleanSentence(target));
  }
}
