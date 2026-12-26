"use client";

import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  ArrowRight,
  Cake,
  CalendarCheck,
  Clock,
  Cookie,
  CupSoda,
  Loader2,
  Search,
  Store,
  Tag,
  TrendingUp,
  UtensilsCrossed,
  X,
} from "lucide-react";
import {
  clearRecentSearches,
  readRecentSearches,
  removeRecentSearch,
  saveRecentSearch,
} from "@/lib/search-history";
import { trackSearchEvent } from "@/lib/search-analytics";
import type {
  PopularSearchTerm,
  SearchCategorySuggestion,
  SearchProductSuggestion,
  SearchSuggestionsPayload,
  SearchVendorSuggestion,
} from "@/lib/search-types";

const DEBOUNCE_MS = 280;
const MIN_QUERY_LENGTH = 2;
const MAX_QUERY_LENGTH = 120;
const CACHE_TTL_MS = 60_000;
const CACHE_MAX_ENTRIES = 30;
const PRODUCT_PLACEHOLDER = "/product-placeholder.svg";

type CacheEntry = { payload: SearchSuggestionsPayload; expiresAt: number };
const suggestionCache = new Map<string, CacheEntry>();

function readCache(key: string): SearchSuggestionsPayload | null {
  const entry = suggestionCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    suggestionCache.delete(key);
    return null;
  }
  return entry.payload;
}

function writeCache(key: string, payload: SearchSuggestionsPayload): void {
  if (suggestionCache.size >= CACHE_MAX_ENTRIES) {
    const oldest = suggestionCache.keys().next().value;
    if (oldest !== undefined) suggestionCache.delete(oldest);
  }
  suggestionCache.set(key, { payload, expiresAt: Date.now() + CACHE_TTL_MS });
}

function emptyPayload(): SearchSuggestionsPayload {
  return { products: [], vendors: [], categories: [], popular: [] };
}

function categoryIcon(slug: string) {
  const key = slug.toLowerCase();
  if (key.includes("cake") || key.includes("bak")) return Cake;
  if (key.includes("snack") || key.includes("chop") || key.includes("pastr")) return Cookie;
  if (key.includes("drink") || key.includes("juice") || key.includes("smooth")) return CupSoda;
  if (key.includes("cater") || key.includes("event")) return CalendarCheck;
  if (key.includes("food") || key.includes("meal") || key.includes("rice") || key.includes("soup")) {
    return UtensilsCrossed;
  }
  return Tag;
}

/** Safe React highlight (no dangerouslySetInnerHTML). */
function renderHighlight(text: string, query: string): ReactNode {
  const trimmed = query.trim();
  if (trimmed.length < MIN_QUERY_LENGTH) return text;
  const idx = text.toLowerCase().indexOf(trimmed.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="hdr-suggest-mark">{text.slice(idx, idx + trimmed.length)}</mark>
      {text.slice(idx + trimmed.length)}
    </>
  );
}

type FlatOption =
  | { id: string; kind: "recent"; term: string }
  | { id: string; kind: "popular"; item: PopularSearchTerm }
  | { id: string; kind: "category"; item: SearchCategorySuggestion }
  | { id: string; kind: "product"; item: SearchProductSuggestion }
  | { id: string; kind: "vendor"; item: SearchVendorSuggestion }
  | { id: string; kind: "all"; term: string };

async function fetchSuggestEndpoint(
  params: { q?: string; city?: string; limit?: number },
  signal: AbortSignal,
): Promise<SearchSuggestionsPayload> {
  const url = new URL("/api/search/suggest", window.location.origin);
  if (params.q) url.searchParams.set("q", params.q.slice(0, MAX_QUERY_LENGTH));
  if (params.city) url.searchParams.set("city", params.city.slice(0, MAX_QUERY_LENGTH));
  if (params.limit) url.searchParams.set("limit", String(params.limit));

  const res = await fetch(url.toString(), {
    signal,
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`Search suggestions failed (${res.status})`);
  }
  const envelope = (await res.json()) as {
    success?: boolean;
    data?: Partial<SearchSuggestionsPayload>;
  };
  if (envelope.success === false) {
    throw new Error("Search suggestions unavailable");
  }
  return {
    products: Array.isArray(envelope.data?.products) ? envelope.data.products : [],
    vendors: Array.isArray(envelope.data?.vendors) ? envelope.data.vendors : [],
    categories: Array.isArray(envelope.data?.categories) ? envelope.data.categories : [],
    popular: Array.isArray(envelope.data?.popular) ? envelope.data.popular : [],
  };
}

function SuggestionThumb({
  src,
  alt,
  variant,
}: {
  src: string | null | undefined;
  alt: string;
  variant: "product" | "vendor";
}) {
  const [failed, setFailed] = useState(false);
  if (!src?.trim() || failed) {
    if (variant === "vendor") {
      return (
        <span className="hdr-suggest-thumb hdr-suggest-thumb-vendor" aria-hidden="true">
          <Store size={18} />
        </span>
      );
    }
    return (
      <img
        className="hdr-suggest-thumb"
        src={PRODUCT_PLACEHOLDER}
        alt=""
        width={44}
        height={44}
        loading="lazy"
      />
    );
  }
  return (
    <img
      className={`hdr-suggest-thumb${variant === "vendor" ? " is-round" : ""}`}
      src={src}
      alt={alt}
      width={44}
      height={44}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}

export type HeaderSearchProps = {
  variant?: "header" | "hero";
  placeholder?: string;
  city?: string;
  initialQuery?: string;
  ariaLabel?: string;
};

export default function HeaderSearch({
  variant = "header",
  placeholder,
  city,
  initialQuery = "",
  ariaLabel = "Search Savora Food",
}: HeaderSearchProps) {
  const router = useRouter();
  const baseId = useId();
  const listboxId = `${baseId}-listbox`;
  const statusId = `${baseId}-status`;
  const containerRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<number | null>(null);
  const requestIdRef = useRef(0);
  const popularLoadedRef = useRef(false);
  const lastNoResultQueryRef = useRef<string | null>(null);

  const [query, setQuery] = useState(initialQuery);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<SearchSuggestionsPayload>(emptyPayload);
  const [popular, setPopular] = useState<PopularSearchTerm[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);

  const trimmed = query.replace(/\s+/g, " ").trim().slice(0, MAX_QUERY_LENGTH);
  const isQueryMode = trimmed.length >= MIN_QUERY_LENGTH;

  // Close on click/touch outside or cleanup timers/requests on unmount.
  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node | null;
      if (containerRef.current && target && !containerRef.current.contains(target)) {
        setOpen(false);
        setActiveIndex(-1);
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      if (timerRef.current) window.clearTimeout(timerRef.current);
      abortRef.current?.abort();
    };
  }, []);

  const loadPopular = useCallback(async () => {
    if (popularLoadedRef.current) return;
    popularLoadedRef.current = true;
    const cacheKey = `popular:${city ?? ""}`;
    const cached = readCache(cacheKey);
    if (cached) {
      setPopular(cached.popular);
      return;
    }
    try {
      const controller = new AbortController();
      const data = await fetchSuggestEndpoint({ city }, controller.signal);
      writeCache(cacheKey, data);
      setPopular(data.popular);
    } catch {
      popularLoadedRef.current = false;
    }
  }, [city]);

  const runLookup = useCallback(
    async (term: string, force = false) => {
      const clean = term.replace(/\s+/g, " ").trim().slice(0, MAX_QUERY_LENGTH);
      if (clean.length < MIN_QUERY_LENGTH) {
        abortRef.current?.abort();
        setLoading(false);
        setError(null);
        setSuggestions(emptyPayload());
        setActiveIndex(-1);
        return;
      }

      const cacheKey = `q:${clean.toLowerCase()}|c:${city ?? ""}`;
      if (!force) {
        const cached = readCache(cacheKey);
        if (cached) {
          setLoading(false);
          setError(null);
          setSuggestions(cached);
          setActiveIndex(-1);
          return;
        }
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const reqId = ++requestIdRef.current;

      setLoading(true);
      setError(null);

      try {
        const data = await fetchSuggestEndpoint({ q: clean, city, limit: 5 }, controller.signal);
        if (reqId !== requestIdRef.current) return;
        writeCache(cacheKey, data);
        setSuggestions(data);
        setLoading(false);
        setActiveIndex(-1);

        const total = data.products.length + data.vendors.length + data.categories.length;
        if (total === 0 && lastNoResultQueryRef.current !== clean.toLowerCase()) {
          lastNoResultQueryRef.current = clean.toLowerCase();
          trackSearchEvent({
            eventType: "NO_RESULTS",
            query: clean,
            resultCount: 0,
            city,
          });
        }
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        if (reqId !== requestIdRef.current) return;
        setLoading(false);
        setError("Couldn't load suggestions. Check your connection and try again.");
      }
    },
    [city],
  );

  const scheduleLookup = useCallback(
    (rawValue: string) => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      const clean = rawValue.replace(/\s+/g, " ").trim();
      setActiveIndex(-1);
      if (clean.length < MIN_QUERY_LENGTH) {
        abortRef.current?.abort();
        requestIdRef.current += 1;
        setLoading(false);
        setError(null);
        setSuggestions(emptyPayload());
        void loadPopular();
        return;
      }
      setLoading(true);
      setError(null);
      timerRef.current = window.setTimeout(() => {
        void runLookup(clean);
      }, DEBOUNCE_MS);
    },
    [loadPopular, runLookup],
  );

  const closeDropdown = useCallback(() => {
    setOpen(false);
    setActiveIndex(-1);
  }, []);

  const navigateToSearch = useCallback(
    (term: string, source: "SUBMIT" | "SUGGESTION" = "SUBMIT") => {
      const clean = term.replace(/\s+/g, " ").trim().slice(0, MAX_QUERY_LENGTH);
      if (timerRef.current) window.clearTimeout(timerRef.current);
      abortRef.current?.abort();
      if (clean) {
        setRecent(saveRecentSearch(clean));
        trackSearchEvent({
          eventType: source === "SUGGESTION" ? "SUGGESTION_SELECT" : "SEARCH_SUBMIT",
          query: clean,
          targetType: "QUERY",
          city,
        });
      }
      setQuery(clean);
      closeDropdown();
      const params = new URLSearchParams();
      if (clean) params.set("q", clean);
      if (city) params.set("city", city);
      const qs = params.toString();
      router.push(qs ? `/search?${qs}` : "/search");
    },
    [city, closeDropdown, router],
  );

  const selectOption = useCallback(
    (option: FlatOption) => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      abortRef.current?.abort();

      switch (option.kind) {
        case "recent":
          navigateToSearch(option.term, "SUGGESTION");
          break;
        case "popular":
          navigateToSearch(option.item.query, "SUGGESTION");
          break;
        case "all":
          navigateToSearch(option.term, "SUBMIT");
          break;
        case "category": {
          setRecent(saveRecentSearch(option.item.name));
          trackSearchEvent({
            eventType: "CATEGORY_CLICK",
            query: trimmed || option.item.name,
            targetType: "CATEGORY",
            targetId: option.item.id,
            city,
          });
          closeDropdown();
          const params = new URLSearchParams({ category: option.item.slug });
          if (city) params.set("city", city);
          router.push(`/search?${params.toString()}`);
          break;
        }
        case "product": {
          setRecent(saveRecentSearch(trimmed || option.item.name));
          trackSearchEvent({
            eventType: "PRODUCT_CLICK",
            query: trimmed || option.item.name,
            targetType: "PRODUCT",
            targetId: option.item.id,
            city,
          });
          closeDropdown();
          router.push(`/product/${option.item.slug}`);
          break;
        }
        case "vendor": {
          setRecent(saveRecentSearch(trimmed || option.item.name));
          trackSearchEvent({
            eventType: "VENDOR_CLICK",
            query: trimmed || option.item.name,
            targetType: "VENDOR",
            targetId: option.item.id,
            city,
          });
          closeDropdown();
          router.push(`/vendor/${option.item.slug}`);
          break;
        }
      }
    },
    [city, closeDropdown, navigateToSearch, router, trimmed],
  );

  const flatOptions = useMemo<FlatOption[]>(() => {
    const items: FlatOption[] = [];
    if (!isQueryMode) {
      recent.forEach((term, i) => items.push({ id: `${baseId}-rec-${i}`, kind: "recent", term }));
      popular.forEach((item, i) => items.push({ id: `${baseId}-pop-${i}`, kind: "popular", item }));
      return items;
    }
    suggestions.categories.forEach((item) =>
      items.push({ id: `${baseId}-cat-${item.id}`, kind: "category", item }),
    );
    suggestions.products.forEach((item) =>
      items.push({ id: `${baseId}-prod-${item.id}`, kind: "product", item }),
    );
    suggestions.vendors.forEach((item) =>
      items.push({ id: `${baseId}-vend-${item.id}`, kind: "vendor", item }),
    );
    if (trimmed.length >= MIN_QUERY_LENGTH) {
      items.push({ id: `${baseId}-all`, kind: "all", term: trimmed });
    }
    return items;
  }, [baseId, isQueryMode, popular, recent, suggestions, trimmed]);

  const activeOptionId =
    open && activeIndex >= 0 && activeIndex < flatOptions.length
      ? flatOptions[activeIndex].id
      : undefined;

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      if (open) {
        event.preventDefault();
        closeDropdown();
      }
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        if (!isQueryMode) void loadPopular();
        return;
      }
      if (flatOptions.length === 0) return;
      setActiveIndex((prev) => (prev + 1) % flatOptions.length);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!open || flatOptions.length === 0) return;
      setActiveIndex((prev) => (prev <= 0 ? flatOptions.length - 1 : prev - 1));
      return;
    }
    if (event.key === "Enter" && open && activeIndex >= 0 && activeIndex < flatOptions.length) {
      event.preventDefault();
      selectOption(flatOptions[activeIndex]);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    navigateToSearch(query, "SUBMIT");
  }

  function handleClear() {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    abortRef.current?.abort();
    requestIdRef.current += 1;
    setQuery("");
    setError(null);
    setLoading(false);
    setSuggestions(emptyPayload());
    setActiveIndex(-1);
    setOpen(true);
    void loadPopular();
    inputRef.current?.focus();
  }

  const hasRemoteResults =
    suggestions.products.length > 0 ||
    suggestions.vendors.length > 0 ||
    suggestions.categories.length > 0;
  const hasIdleResults = recent.length > 0 || popular.length > 0;

  const indexForId = (id: string) => flatOptions.findIndex((option) => option.id === id);

  const isHero = variant === "hero";
  const resolvedPlaceholder =
    placeholder ??
    (isHero ? "Search jollof, cakes, small chops, vendors…" : "Search meals, cakes, vendors…");

  const statusText = !open
    ? ""
    : loading
      ? "Searching…"
      : error
        ? error
        : isQueryMode
          ? hasRemoteResults
            ? `${suggestions.products.length} food, ${suggestions.vendors.length} vendor, and ${suggestions.categories.length} category suggestions available.`
            : `No suggestions found for ${trimmed}.`
          : "";

  const inputElement = (
    <div className={isHero ? "hero-search-field hdr-search-wrap" : "hdr-search-wrap"}>
      <Search className={isHero ? "hero-search-icon" : "hdr-search-icon"} aria-hidden="true" />
      <input
        ref={inputRef}
        className={isHero ? "hero-search-input hdr-search-has-clear" : "hdr-search-input hdr-search-has-clear"}
        type="search"
        name="q"
        value={query}
        maxLength={MAX_QUERY_LENGTH}
        onChange={(event) => {
          const nextValue = event.target.value;
          setQuery(nextValue);
          setOpen(true);
          scheduleLookup(nextValue);
        }}
        onFocus={() => {
          setOpen(true);
          if (!isQueryMode) {
            setRecent(readRecentSearches());
            void loadPopular();
          } else if (!hasRemoteResults && !loading) {
            void runLookup(trimmed);
          }
        }}
        onKeyDown={handleKeyDown}
        placeholder={resolvedPlaceholder}
        aria-label={ariaLabel}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={activeOptionId}
        autoComplete="off"
        enterKeyHint="search"
      />
      {query ? (
        <button
          type="button"
          className="hdr-search-clear"
          onClick={handleClear}
          aria-label="Clear search"
        >
          <X size={16} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );

  const dropdown = open ? (
    <div
      id={listboxId}
      role="listbox"
      aria-label="Search suggestions"
      className={`hdr-suggest${isHero ? " hdr-suggest-hero" : ""}`}
    >
      <span id={statusId} className="sr-only" role="status" aria-live="polite">
        {statusText}
      </span>

      {!isQueryMode ? (
        <>
          {recent.length > 0 ? (
            <div className="hdr-suggest-section" role="group" aria-label="Recent searches">
              <div className="hdr-suggest-head">
                <span className="hdr-suggest-label">Recent searches</span>
                <button
                  type="button"
                  className="hdr-suggest-action"
                  onClick={() => {
                    setRecent(clearRecentSearches());
                    setActiveIndex(-1);
                  }}
                >
                  Clear all
                </button>
              </div>
              {recent.map((term, i) => {
                const optionId = `${baseId}-rec-${i}`;
                const optionIdx = indexForId(optionId);
                const selected = optionIdx === activeIndex;
                return (
                  <div
                    key={optionId}
                    className={`hdr-suggest-recent-row${selected ? " is-active" : ""}`}
                  >
                    <button
                      id={optionId}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      className="hdr-suggest-item hdr-suggest-item-grow"
                      onMouseEnter={() => setActiveIndex(optionIdx)}
                      onClick={() => selectOption({ id: optionId, kind: "recent", term })}
                    >
                      <Clock className="hdr-suggest-ico" size={16} aria-hidden="true" />
                      <span className="hdr-suggest-title">{term}</span>
                    </button>
                    <button
                      type="button"
                      className="hdr-suggest-remove"
                      aria-label={`Remove ${term} from recent searches`}
                      onClick={(event) => {
                        event.stopPropagation();
                        setRecent(removeRecentSearch(term));
                        setActiveIndex(-1);
                      }}
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : null}

          {popular.length > 0 ? (
            <div className="hdr-suggest-section" role="group" aria-label="Popular searches">
              <div className="hdr-suggest-head">
                <span className="hdr-suggest-label">Popular searches</span>
              </div>
              <div className="hdr-suggest-chips">
                {popular.map((item, i) => {
                  const optionId = `${baseId}-pop-${i}`;
                  const optionIdx = indexForId(optionId);
                  const selected = optionIdx === activeIndex;
                  return (
                    <button
                      key={optionId}
                      id={optionId}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      className={`hdr-suggest-chip${selected ? " is-active" : ""}`}
                      onMouseEnter={() => setActiveIndex(optionIdx)}
                      onClick={() => selectOption({ id: optionId, kind: "popular", item })}
                    >
                      <TrendingUp size={13} aria-hidden="true" />
                      <span>{item.query}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {!hasIdleResults ? (
            <div className="hdr-suggest-state">
              <Search size={18} aria-hidden="true" />
              <p>Start typing to search meals, drinks, snacks, cakes, and local vendors.</p>
            </div>
          ) : null}
        </>
      ) : loading ? (
        <div className="hdr-suggest-state">
          <Loader2 className="hdr-suggest-spin" size={18} aria-hidden="true" />
          <p>Searching Savora Food…</p>
        </div>
      ) : error ? (
        <div className="hdr-suggest-state hdr-suggest-error">
          <p>{error}</p>
          <button
            type="button"
            className="btn secondary btn-sm"
            onClick={() => void runLookup(trimmed, true)}
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          {suggestions.categories.length > 0 ? (
            <div className="hdr-suggest-section" role="group" aria-label="Categories">
              <div className="hdr-suggest-head">
                <span className="hdr-suggest-label">Categories</span>
              </div>
              {suggestions.categories.map((item) => {
                const optionId = `${baseId}-cat-${item.id}`;
                const optionIdx = indexForId(optionId);
                const selected = optionIdx === activeIndex;
                const Icon = categoryIcon(item.slug);
                return (
                  <button
                    key={optionId}
                    id={optionId}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={`hdr-suggest-item${selected ? " is-active" : ""}`}
                    onMouseEnter={() => setActiveIndex(optionIdx)}
                    onClick={() => selectOption({ id: optionId, kind: "category", item })}
                  >
                    <span className="hdr-suggest-cat-ico" aria-hidden="true">
                      <Icon size={16} />
                    </span>
                    <span className="hdr-suggest-copy">
                      <span className="hdr-suggest-title">{renderHighlight(item.name, trimmed)}</span>
                      <span className="hdr-suggest-meta">
                        {item.productCount} available item{item.productCount === 1 ? "" : "s"}
                      </span>
                    </span>
                    <ArrowRight className="hdr-suggest-arrow" size={14} aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          ) : null}

          {suggestions.products.length > 0 ? (
            <div className="hdr-suggest-section" role="group" aria-label="Food suggestions">
              <div className="hdr-suggest-head">
                <span className="hdr-suggest-label">Meals &amp; products</span>
              </div>
              {suggestions.products.map((item) => {
                const optionId = `${baseId}-prod-${item.id}`;
                const optionIdx = indexForId(optionId);
                const selected = optionIdx === activeIndex;
                return (
                  <button
                    key={optionId}
                    id={optionId}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={`hdr-suggest-item${selected ? " is-active" : ""}`}
                    onMouseEnter={() => setActiveIndex(optionIdx)}
                    onClick={() => selectOption({ id: optionId, kind: "product", item })}
                  >
                    <SuggestionThumb src={item.image} alt={item.name} variant="product" />
                    <span className="hdr-suggest-copy">
                      <span className="hdr-suggest-title">{renderHighlight(item.name, trimmed)}</span>
                      <span className="hdr-suggest-meta">
                        {item.vendorName}
                        {!item.vendorOpen ? (
                          <span className="hdr-suggest-pill is-closed">Kitchen closed</span>
                        ) : (
                          <span className="hdr-suggest-pill is-open">Available</span>
                        )}
                      </span>
                    </span>
                    <span className="hdr-suggest-price">₦{item.price.toLocaleString()}</span>
                  </button>
                );
              })}
            </div>
          ) : null}

          {suggestions.vendors.length > 0 ? (
            <div className="hdr-suggest-section" role="group" aria-label="Restaurants and vendors">
              <div className="hdr-suggest-head">
                <span className="hdr-suggest-label">Restaurants &amp; vendors</span>
              </div>
              {suggestions.vendors.map((item) => {
                const optionId = `${baseId}-vend-${item.id}`;
                const optionIdx = indexForId(optionId);
                const selected = optionIdx === activeIndex;
                return (
                  <button
                    key={optionId}
                    id={optionId}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={`hdr-suggest-item${selected ? " is-active" : ""}`}
                    onMouseEnter={() => setActiveIndex(optionIdx)}
                    onClick={() => selectOption({ id: optionId, kind: "vendor", item })}
                  >
                    <SuggestionThumb
                      src={item.logoUrl ?? item.bannerImageUrl}
                      alt={item.name}
                      variant="vendor"
                    />
                    <span className="hdr-suggest-copy">
                      <span className="hdr-suggest-title">{renderHighlight(item.name, trimmed)}</span>
                      <span className="hdr-suggest-meta">
                        {item.city ?? "Vendor"}
                        {item.isOpen ? (
                          <span className="hdr-suggest-pill is-open">Open</span>
                        ) : (
                          <span className="hdr-suggest-pill is-closed">Closed</span>
                        )}
                      </span>
                    </span>
                    <ArrowRight className="hdr-suggest-arrow" size={14} aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          ) : null}

          {!hasRemoteResults ? (
            <div className="hdr-suggest-state">
              <p>
                No matches for <strong>“{trimmed}”</strong>.
              </p>
              <span className="hdr-suggest-hint">Try searching a dish like rice, chicken, cake, or a vendor name.</span>
            </div>
          ) : null}

          <button
            id={`${baseId}-all`}
            type="button"
            role="option"
            aria-selected={indexForId(`${baseId}-all`) === activeIndex}
            className={`hdr-suggest-footer${indexForId(`${baseId}-all`) === activeIndex ? " is-active" : ""}`}
            onMouseEnter={() => setActiveIndex(indexForId(`${baseId}-all`))}
            onClick={() => selectOption({ id: `${baseId}-all`, kind: "all", term: trimmed })}
          >
            <Search size={15} aria-hidden="true" />
            <span>
              See all results for <strong>“{trimmed}”</strong>
            </span>
            <ArrowRight size={15} aria-hidden="true" className="hdr-suggest-arrow" />
          </button>
        </>
      )}
    </div>
  ) : null;

  if (isHero) {
    return (
      <form
        ref={containerRef}
        className="hero-search hdr-search-form"
        onSubmit={handleSubmit}
        role="search"
      >
        {inputElement}
        <button className="hero-search-btn" type="submit">
          Find Food <ArrowRight className="hero-search-btn-ico" aria-hidden="true" />
        </button>
        {dropdown}
      </form>
    );
  }

  return (
    <form
      ref={containerRef}
      className="hdr-search-form"
      onSubmit={handleSubmit}
      role="search"
    >
      {inputElement}
      {dropdown}
    </form>
  );
}
