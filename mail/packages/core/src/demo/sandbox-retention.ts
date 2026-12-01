export const MAX_DEMO_SANDBOX_USERS = 128;
export const DEMO_SANDBOX_IDLE_TTL_MS = 6 * 60 * 60 * 1_000;

export function selectSandboxUserIdsToEvict(
  sessions: ReadonlyMap<string, number>,
  incomingId: string,
  now: number,
  maximum = MAX_DEMO_SANDBOX_USERS,
  idleTtlMs = DEMO_SANDBOX_IDLE_TTL_MS,
) {
  const candidates = [...sessions.entries()]
    .filter(([id]) => id !== incomingId)
    .sort((left, right) => left[1] - right[1]);
  const evicted = candidates
    .filter(([, lastAccessedAt]) => now - lastAccessedAt >= idleTtlMs)
    .map(([id]) => id);
  const expired = new Set(evicted);
  const retainedCount = sessions.size - evicted.length;
  const projectedCount =
    retainedCount + (sessions.has(incomingId) ? 0 : 1);
  let excess = Math.max(0, projectedCount - Math.max(1, maximum));

  for (const [id] of candidates) {
    if (excess === 0) break;
    if (expired.has(id)) continue;
    evicted.push(id);
    excess -= 1;
  }

  return evicted;
}
