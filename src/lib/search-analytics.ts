import type { SearchEventInput } from "./search-types";

const ENDPOINT = "/api/search/events";

/**
 * Lightweight, privacy-safe search analytics emitter.
 * Uses sendBeacon when available so tracking never delays navigation,
 * falling back to keepalive fetch. Errors are swallowed cleanly so
 * analytics failures never impact the customer experience.
 */
export function trackSearchEvent(event: SearchEventInput): void {
  if (typeof window === "undefined") return;
  const query = event.query.replace(/\s+/g, " ").trim().slice(0, 120);
  if (!query) return;

  const payload = JSON.stringify({
    eventType: event.eventType,
    query,
    ...(typeof event.resultCount === "number" && Number.isFinite(event.resultCount)
      ? { resultCount: Math.max(0, Math.floor(event.resultCount)) }
      : {}),
    ...(event.targetType ? { targetType: event.targetType } : {}),
    ...(event.targetId ? { targetId: event.targetId } : {}),
    ...(event.city?.trim() ? { city: event.city.trim().slice(0, 120) } : {}),
  });

  try {
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      const blob = new Blob([payload], { type: "application/json" });
      if (navigator.sendBeacon(ENDPOINT, blob)) return;
    }
    void fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Analytics must never interrupt search or navigation.
  }
}
