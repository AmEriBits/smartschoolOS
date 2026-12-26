const viewCache = new Map<string, unknown>();

function makeKey(resource: string, userId: string) {
  return `${resource}:${userId}`;
}

export function getCachedView<T>(resource: string, userId: string): T | undefined {
  if (typeof window === "undefined") return undefined;
  return viewCache.get(makeKey(resource, userId)) as T | undefined;
}

export function setCachedView<T>(resource: string, userId: string, value: T) {
  if (typeof window === "undefined") return;
  viewCache.set(makeKey(resource, userId), value);
}

export function clearCachedView(resource: string, userId?: string) {
  if (typeof window === "undefined") return;
  if (userId) {
    viewCache.delete(makeKey(resource, userId));
    return;
  }
  for (const key of viewCache.keys()) {
    if (key.startsWith(`${resource}:`)) viewCache.delete(key);
  }
}
