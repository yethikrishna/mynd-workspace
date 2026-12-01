import type {
  DensityPreference,
  MessagePreviewPreference,
} from "../preferences.ts";
import type { ThreadListPage } from "./types.ts";

export const VIRTUAL_LIST_THRESHOLD = 100;
export const VIRTUAL_LIST_OVERSCAN = 8;

export type VirtualListRange = {
  start: number;
  end: number;
};

export function threadRowHeight(
  density: DensityPreference,
  messagePreview: MessagePreviewPreference,
) {
  if (messagePreview === "two") return density === "compact" ? 44 : 52;
  return density === "compact" ? 34 : 40;
}

export function virtualListRange({
  count,
  rowHeight,
  scrollOffset,
  viewportHeight,
  overscan = VIRTUAL_LIST_OVERSCAN,
}: {
  count: number;
  rowHeight: number;
  scrollOffset: number;
  viewportHeight: number;
  overscan?: number;
}): VirtualListRange {
  if (count <= 0 || rowHeight <= 0) return { start: 0, end: 0 };
  const firstVisible = Math.floor(Math.max(0, scrollOffset) / rowHeight);
  const visibleCount = Math.max(1, Math.ceil(Math.max(0, viewportHeight) / rowHeight));
  const start = Math.max(0, firstVisible - overscan);
  const end = Math.min(count, firstVisible + visibleCount + overscan);
  return { start, end: Math.max(start, end) };
}

export function mergeThreadPages<T extends { id: string }>(
  current: T[],
  incoming: readonly T[],
) {
  if (incoming.length === 0) return current;
  const seen = new Set(current.map((thread) => thread.id));
  let merged: T[] | null = null;
  for (const thread of incoming) {
    if (seen.has(thread.id)) continue;
    seen.add(thread.id);
    merged ??= [...current];
    merged.push(thread);
  }
  return merged ?? current;
}

export function restoreCachedThreadPage(
  initial: ThreadListPage,
  cached: ThreadListPage | null,
) {
  if (
    !cached ||
    cached.total !== initial.total ||
    cached.threads.length <= initial.threads.length ||
    initial.threads.some(
      (thread, index) => cached.threads[index]?.id !== thread.id,
    )
  ) {
    return initial;
  }
  return {
    ...cached,
    threads: [
      ...initial.threads,
      ...cached.threads.slice(initial.threads.length),
    ],
    total: initial.total,
    unread: initial.unread,
  };
}
