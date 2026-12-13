// URL state (SPEC-0016 REQ-1621): the pure half of lib/use-url-state.ts. A control's choice lives in the address under
// one key; the default is left out, and a value the control does not know (a typo, an old link) reads as the default —
// never an error.

/** The allowed value the address asks for (letter case ignored), or the fallback. */
export function pick<T extends string>(raw: string | null | undefined, allowed: readonly T[], fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  const exact = allowed.find((a) => a === raw);
  if (exact !== undefined) return exact;
  const lower = raw.toLowerCase();
  return allowed.find((a) => a.toLowerCase() === lower) ?? fallback;
}

/** The query string ("?a=1&b=2" or "") with `key` set to `value`, or taken out when `value` is null. Other keys keep
 *  their order and values. */
export function withParam(search: string, key: string, value: string | null): string {
  const q = new URLSearchParams(search);
  if (value === null) q.delete(key);
  else q.set(key, value);
  const text = q.toString();
  return text ? `?${text}` : "";
}

/** A table sort as one address word: "ret" = by ret, largest first; "ret.asc" = smallest first. */
export type Sort<K extends string> = { key: K; desc: boolean };

export function sortWords<K extends string>(keys: readonly K[]): string[] {
  return keys.flatMap((k) => [k, `${k}.asc`]);
}

export function sortWord<K extends string>(sort: Sort<K>): string {
  const { key, desc } = sort;
  return desc ? key : `${key}.asc`;
}

export function sortOf<K extends string>(word: string, keys: readonly K[], fallback: Sort<K>): Sort<K> {
  const asc = word.endsWith(".asc");
  const key = keys.find((k) => k === (asc ? word.slice(0, -4) : word));
  return key === undefined ? fallback : { key, desc: !asc };
}
