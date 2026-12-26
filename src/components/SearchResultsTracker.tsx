"use client";

import { useEffect, useRef, type MouseEvent, type ReactNode } from "react";
import { trackSearchEvent } from "@/lib/search-analytics";
import { saveRecentSearch } from "@/lib/search-history";

type Props = {
  query?: string;
  city?: string;
  productTotal: number;
  vendorTotal: number;
  productIdBySlug?: Record<string, string>;
  vendorIdBySlug?: Record<string, string>;
  children: ReactNode;
};

/**
 * Lightweight analytics wrapper for the SSR search results page.
 * Emits one SEARCH_SUBMIT or NO_RESULTS event per settled query URL,
 * records the query in recent searches, and tracks clicks on product/vendor cards.
 */
export default function SearchResultsTracker({
  query,
  city,
  productTotal,
  vendorTotal,
  productIdBySlug = {},
  vendorIdBySlug = {},
  children,
}: Props) {
  const lastTrackedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const clean = query?.replace(/\s+/g, " ").trim();
    if (!clean) return;
    const total = productTotal + vendorTotal;
    const key = `${clean.toLowerCase()}|${city ?? ""}|${total}`;
    if (lastTrackedKeyRef.current === key) return;
    lastTrackedKeyRef.current = key;

    saveRecentSearch(clean);
    trackSearchEvent({
      eventType: total === 0 ? "NO_RESULTS" : "SEARCH_SUBMIT",
      query: clean,
      resultCount: total,
      targetType: "QUERY",
      city,
    });
  }, [query, city, productTotal, vendorTotal]);

  function handleClick(event: MouseEvent<HTMLDivElement>) {
    const clean = query?.replace(/\s+/g, " ").trim();
    if (!clean) return;
    const anchor = (event.target as HTMLElement | null)?.closest("a[href]");
    if (!anchor) return;
    const href = anchor.getAttribute("href") ?? "";

    if (href.startsWith("/product/")) {
      const slug = href.slice("/product/".length).split(/[?#]/)[0];
      trackSearchEvent({
        eventType: "PRODUCT_CLICK",
        query: clean,
        targetType: "PRODUCT",
        targetId: productIdBySlug[slug] ?? null,
        city,
      });
    } else if (href.startsWith("/vendor/")) {
      const slug = href.slice("/vendor/".length).split(/[?#]/)[0];
      trackSearchEvent({
        eventType: "VENDOR_CLICK",
        query: clean,
        targetType: "VENDOR",
        targetId: vendorIdBySlug[slug] ?? null,
        city,
      });
    }
  }

  return <div onClick={handleClick}>{children}</div>;
}
