export const RECENT_SEARCHES_KEY = "savora.recentSearches";
export const MAX_RECENT_SEARCHES = 8;
export const MAX_SEARCH_LENGTH = 120;

export function normalizeRecentTerm(term: string): string {
  return term.replace(/\s+/g, " ").trim().slice(0, MAX_SEARCH_LENGTH);
}

/**
 * Pure helper to parse persisted recent search JSON safely.
 * Deduplicates case-insensitively while preserving the first (most recent) casing.
 */
export function parseRecentSearches(raw: string | null | undefined, max = MAX_RECENT_SEARCHES): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const entry of parsed) {
      if (typeof entry !== "string") continue;
      const cleaned = normalizeRecentTerm(entry);
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(cleaned);
      if (result.length >= max) break;
    }
    return result;
  } catch {
    return [];
  }
}

export function insertRecentSearch(
  current: string[],
  term: string,
  max = MAX_RECENT_SEARCHES,
): string[] {
  const cleaned = normalizeRecentTerm(term);
  if (!cleaned) return current.slice(0, max);
  const key = cleaned.toLowerCase();
  return [cleaned, ...current.filter((item) => item.toLowerCase() !== key)].slice(0, max);
}

export function filterOutRecentSearch(current: string[], term: string): string[] {
  const key = normalizeRecentTerm(term).toLowerCase();
  return current.filter((item) => item.toLowerCase() !== key);
}

export function readRecentSearches(): string[] {
  try {
    if (typeof window === "undefined") return [];
    return parseRecentSearches(window.localStorage.getItem(RECENT_SEARCHES_KEY));
  } catch {
    return [];
  }
}

export function saveRecentSearch(term: string): string[] {
  const next = insertRecentSearch(readRecentSearches(), term);
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
    }
  } catch {
    // Private mode / quota exceeded — recent searches are optional UX.
  }
  return next;
}

export function removeRecentSearch(term: string): string[] {
  const next = filterOutRecentSearch(readRecentSearches(), term);
  try {
    if (typeof window !== "undefined") {
      if (next.length === 0) {
        window.localStorage.removeItem(RECENT_SEARCHES_KEY);
      } else {
        window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
      }
    }
  } catch {
    // Ignore storage errors cleanly.
  }
  return next;
}

export function clearRecentSearches(): string[] {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(RECENT_SEARCHES_KEY);
    }
  } catch {
    // Ignore storage errors cleanly.
  }
  return [];
}
