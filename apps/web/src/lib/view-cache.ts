const viewCache = new Map<string, unknown>();
const viewCacheUpdatedAt = new Map<string, number>();

const DEFAULT_VIEW_FRESHNESS_MS = 60_000;

function makeKey(resource: string, userId: string) {
  return `${resource}:${userId}`;
}

export function getCachedView<T>(resource: string, userId: string): T | undefined {
  if (typeof window === "undefined") return undefined;
  return viewCache.get(makeKey(resource, userId)) as T | undefined;
}

export function isCachedViewFresh(
  resource: string,
  userId: string,
  maxAgeMs = DEFAULT_VIEW_FRESHNESS_MS,
): boolean {
  if (typeof window === "undefined") return false;
  const key = makeKey(resource, userId);
  const updatedAt = viewCacheUpdatedAt.get(key);
  return viewCache.has(key) && updatedAt !== undefined && Date.now() - updatedAt < maxAgeMs;
}

export function setCachedView<T>(resource: string, userId: string, value: T) {
  if (typeof window === "undefined") return;
  const key = makeKey(resource, userId);
  viewCache.set(key, value);
  viewCacheUpdatedAt.set(key, Date.now());
}

export function clearCachedView(resource: string, userId?: string) {
  if (typeof window === "undefined") return;
  if (userId) {
    const key = makeKey(resource, userId);
    viewCache.delete(key);
    viewCacheUpdatedAt.delete(key);
    return;
  }
  for (const key of viewCache.keys()) {
    if (key.startsWith(`${resource}:`)) {
      viewCache.delete(key);
      viewCacheUpdatedAt.delete(key);
    }
  }
}
