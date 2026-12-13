export type FilterAction = 'show' | 'hide';
export type ValueFilterAction = 'off' | 'hide';

export interface Decision<Reason> {
  hide: boolean;
  reasons: readonly Reason[];
  primaryReason: Reason | null;
}

// Each group contains only positive hide matches. A non-match cannot veto
// another group. Iteration order within a group breaks ties.
export function combineMatches<Reason>(
  groups: readonly (readonly Reason[])[]
): Decision<Reason> {
  const reasons = groups.flat();
  return { hide: reasons.length > 0, reasons, primaryReason: reasons[0] ?? null };
}

export function exceedsAge(publishedAtMs: number | null, maxDays: number | null, nowMs: number): boolean {
  return publishedAtMs !== null && Number.isFinite(publishedAtMs) && maxDays !== null &&
    maxDays > 0 && nowMs - publishedAtMs > maxDays * 86_400_000;
}

export function firstKeyword(text: string, keywords: readonly string[]): string | null {
  const lower = text.toLowerCase();
  return keywords.find((keyword) => lower.includes(keyword.toLowerCase())) ?? null;
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function firstNameMatch(
  names: readonly string[],
  actors: readonly string[],
  passages: readonly string[]
): string | null {
  if (!names.length) return null;
  const exact = new Set(actors.map(normalize));
  const text = passages.map((part) => ` ${normalize(part)} `);
  for (const raw of names) {
    const name = normalize(raw);
    if (name && (exact.has(name) || text.some((part) => part.includes(` ${name} `)))) return raw.trim();
  }
  return null;
}
