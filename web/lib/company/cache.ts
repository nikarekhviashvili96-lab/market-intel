// A small in-memory cache for the company page's outside answers (SPEC-0011 REQ-1110: Yahoo cached server-side for 15
// minutes). Per server instance; a failed answer (null or a throw) is not kept, so the next visit tries again. Tested
// in web/tests/company-cache.test.ts.

type Entry<T> = { at: number; value: Promise<T> };

export const COMPANY_TTL_MS = 15 * 60 * 1000;
const MAX_ENTRIES = 200;

export function makeCache(ttlMs: number = COMPANY_TTL_MS, now: () => number = Date.now) {
  const store = new Map<string, Entry<unknown>>();
  return {
    /** The kept answer for `key` if younger than the TTL, else a fresh `load()` (kept unless it fails or is null). */
    get<T>(key: string, load: () => Promise<T>): Promise<T> {
      const hit = store.get(key) as Entry<T> | undefined;
      if (hit && now() - hit.at < ttlMs) return hit.value;
      const entry = { at: now() } as Entry<T>;
      const forget = () => {
        if (store.get(key) === entry) store.delete(key);
      };
      entry.value = load().then(
        (v) => {
          if (v === null || v === undefined) forget();
          return v;
        },
        (e) => {
          forget();
          throw e;
        },
      );
      const value = entry.value;
      store.set(key, entry as Entry<unknown>);
      // the oldest entries go first once the cache is full (a Map keeps insertion order)
      while (store.size > MAX_ENTRIES) store.delete(store.keys().next().value as string);
      return value;
    },
    clear() {
      store.clear();
    },
    size: () => store.size,
  };
}
