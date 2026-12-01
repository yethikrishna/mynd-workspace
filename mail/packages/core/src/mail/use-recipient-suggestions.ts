import { useEffect, useState } from "react";
import type { Address } from "./types";

const suggestionCache = new Map<string, Address[]>();
const pendingRequests = new Map<string, Promise<Address[]>>();

function loadRecipientSuggestions(accountId: string, cacheKey: string) {
  const cached = suggestionCache.get(cacheKey);
  if (cached) return Promise.resolve(cached);

  const pending = pendingRequests.get(cacheKey);
  if (pending) return pending;

  const request = fetch(
    `/api/mail/recipients?account=${encodeURIComponent(accountId)}`,
    { cache: "no-store" },
  )
    .then(async (response) => {
      if (!response.ok) throw new Error("Unable to load recipient suggestions.");
      const data = (await response.json()) as { recipients?: Address[] };
      const recipients = Array.isArray(data.recipients) ? data.recipients : [];
      suggestionCache.set(cacheKey, recipients);
      return recipients;
    })
    .finally(() => pendingRequests.delete(cacheKey));

  pendingRequests.set(cacheKey, request);
  return request;
}

export function useRecipientSuggestions(
  accountId: string,
  mailboxEmail: string,
  active = true,
) {
  const cacheKey = `${accountId}:${mailboxEmail.toLocaleLowerCase()}`;
  const [loaded, setLoaded] = useState(() => ({
    cacheKey,
    suggestions: suggestionCache.get(cacheKey) ?? [],
  }));
  const suggestions =
    loaded.cacheKey === cacheKey
      ? loaded.suggestions
      : (suggestionCache.get(cacheKey) ?? []);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    void loadRecipientSuggestions(accountId, cacheKey)
      .then((recipients) => {
        if (!cancelled) setLoaded({ cacheKey, suggestions: recipients });
      })
      .catch(() => {
        // Autocomplete is an enhancement; free-form recipient entry still works.
      });
    return () => {
      cancelled = true;
    };
  }, [accountId, active, cacheKey]);

  return suggestions;
}
