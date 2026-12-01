import type { Address } from "./types";

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+$/;

export function collectRecipientSuggestions(
  addresses: Address[],
  selfEmail: string,
  limit = 50,
) {
  const self = selfEmail.trim().toLocaleLowerCase();
  const byEmail = new Map<string, Address>();

  for (const address of addresses) {
    const email = address.email.trim();
    const key = email.toLocaleLowerCase();
    if (!EMAIL_SHAPE.test(email) || key === self) continue;

    const current = byEmail.get(key);
    if (!current) {
      byEmail.set(key, { name: address.name.trim(), email });
    } else if (!current.name && address.name.trim()) {
      byEmail.set(key, { name: address.name.trim(), email: current.email });
    }
    if (byEmail.size >= limit) break;
  }

  return [...byEmail.values()];
}

export function filterRecipientSuggestions(
  suggestions: Address[],
  query: string,
  selected: string[],
  limit = 8,
) {
  const needle = query.trim().toLocaleLowerCase();
  const selectedEmails = new Set(
    selected.map((email) => email.trim().toLocaleLowerCase()),
  );

  return suggestions
    .filter((suggestion) => {
      const email = suggestion.email.toLocaleLowerCase();
      const name = suggestion.name.toLocaleLowerCase();
      return (
        !selectedEmails.has(email) &&
        (!needle || email.includes(needle) || name.includes(needle))
      );
    })
    .map((suggestion, index) => {
      const email = suggestion.email.toLocaleLowerCase();
      const name = suggestion.name.toLocaleLowerCase();
      const rank = !needle
        ? 0
        : email.startsWith(needle)
          ? 0
          : name.startsWith(needle)
            ? 1
            : email.includes(needle)
              ? 2
              : 3;
      return { suggestion, rank, index };
    })
    .sort((left, right) => left.rank - right.rank || left.index - right.index)
    .slice(0, limit)
    .map(({ suggestion }) => suggestion);
}
