import Link from "next/link";
import PageShell from "@/components/PageShell";
import ProductCard from "@/components/ProductCard";
import VendorCard from "@/components/VendorCard";
import CatalogFilters from "@/components/CatalogFilters";
import SearchResultsTracker from "@/components/SearchResultsTracker";
import { EmptyState } from "@/components/ui";
import {
  listCategories,
  listProducts,
  listVendorCities,
  listVendors,
} from "@/server/queries/catalog";
import { getPopularSearches } from "@/server/queries/search";
import { firstValue, parseFilters, type RawSearchParams } from "@/lib/catalog-params";
import type { ProductSort, VendorSort } from "@/lib/catalog-types";

const SEARCH_SORTS = [
  { value: "", label: "Best match" },
  { value: "popular", label: "Most popular" },
  { value: "rating", label: "Highest rated" },
  { value: "price_asc", label: "Lowest price" },
  { value: "price_desc", label: "Highest price" },
  { value: "newest", label: "Newest" },
];

const BROWSE_CATEGORIES = [
  { label: "Food", href: "/food" },
  { label: "Cakes", href: "/cakes" },
  { label: "Snacks", href: "/snacks" },
  { label: "Drinks", href: "/drinks" },
  { label: "Vendors", href: "/vendors" },
];

function buildHref(raw: RawSearchParams, overrides: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(raw)) {
    const resolved = Array.isArray(value) ? value[0] : value;
    if (resolved) params.set(key, resolved);
  }
  for (const [key, value] of Object.entries(overrides)) {
    if (!value) params.delete(key);
    else params.set(key, value);
  }
  const query = params.toString();
  return query ? `/search?${query}` : "/search";
}

function pageHref(raw: RawSearchParams, page: number): string {
  return buildHref(raw, { page: String(page) });
}

export default async function Page({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const raw = await searchParams;
  const { q, city, sort, page, maxPrice, minRating } = parseFilters(raw);
  const category = firstValue(raw.category)?.trim().slice(0, 120) || undefined;
  const availability = firstValue(raw.availability)?.trim() === "open" ? "open" : undefined;
  const openOnly = availability === "open";
  const validProductSorts = new Set<string>(["relevance", "newest", "rating", "popular", "price_asc", "price_desc"]);
  const productSort = sort && validProductSorts.has(sort) ? (sort as ProductSort) : undefined;
  const vendorSort: VendorSort | undefined =
    sort === "rating" || sort === "popular" ? sort : undefined;

  const [productResult, vendorResult, allCategories, matchingCategories, cities, popular] =
    await Promise.all([
      listProducts({
        search: q,
        category,
        city,
        maxPrice,
        minRating,
        sort: productSort ?? (q ? "relevance" : "newest"),
        openOnly,
        page,
        limit: 12,
      }),
      q
        ? listVendors({
            search: q,
            city,
            category,
            minRating,
            sort: vendorSort,
            limit: 6,
          })
        : Promise.resolve(null),
      listCategories(),
      q ? listCategories(q) : Promise.resolve([]),
      listVendorCities(),
      getPopularSearches({ limit: 6, city }),
    ]);

  const activeCategoryName = category
    ? allCategories.find((item) => item.slug === category)?.name ?? category
    : null;

  const heading = q
    ? `Results for “${q}”`
    : activeCategoryName
      ? activeCategoryName
      : "Browse everything";

  const productIdBySlug = Object.fromEntries(productResult.items.map((item) => [item.slug, item.id]));
  const vendorIdBySlug = Object.fromEntries(
    (vendorResult?.items ?? []).map((vendor) => [vendor.slug, vendor.id]),
  );

  const hasActiveFilters = Boolean(q || city || category || availability);
  const filterKey = [q ?? "", city ?? "", category ?? "", sort ?? "", availability ?? ""].join("|");

  return (
    <PageShell>
      <section className="section container">
        <h1 style={{ margin: 0, fontSize: 40, lineHeight: 1.1 }}>{heading}</h1>
        <p className="section-sub" style={{ marginTop: 10 }}>
          {productResult.total} available product{productResult.total === 1 ? "" : "s"}
          {vendorResult ? ` · ${vendorResult.total} vendor${vendorResult.total === 1 ? "" : "s"}` : ""}
          {city ? ` in ${city}` : ""}
        </p>

        <CatalogFilters
          key={filterKey}
          basePath="/search"
          cities={cities}
          categories={allCategories.map((item) => ({ value: item.slug, label: item.name }))}
          categoryPlaceholder="All categories"
          showAvailabilityFilter
          sortOptions={SEARCH_SORTS}
          current={{ q, city, category, sort, availability }}
          searchPlaceholder="Search meals, cakes, snacks, drinks, vendors…"
        />

        {hasActiveFilters ? (
          <div className="search-active-chips" aria-label="Active filters">
            {q ? (
              <Link className="search-chip search-chip-active" href={buildHref(raw, { q: undefined, page: undefined })}>
                “{q}” ×
              </Link>
            ) : null}
            {activeCategoryName ? (
              <Link className="search-chip search-chip-active" href={buildHref(raw, { category: undefined, page: undefined })}>
                {activeCategoryName} ×
              </Link>
            ) : null}
            {city ? (
              <Link className="search-chip search-chip-active" href={buildHref(raw, { city: undefined, page: undefined })}>
                {city} ×
              </Link>
            ) : null}
            {availability === "open" ? (
              <Link className="search-chip search-chip-active" href={buildHref(raw, { availability: undefined, page: undefined })}>
                Open kitchens only ×
              </Link>
            ) : null}
            <Link className="search-chip" href="/search">
              Clear all
            </Link>
          </div>
        ) : null}

        {matchingCategories.length > 0 && !category ? (
          <div className="search-cat-row" aria-label="Matching categories">
            {matchingCategories.slice(0, 6).map((cat) => (
              <Link
                key={cat.id}
                className="search-chip"
                href={buildHref(raw, { category: cat.slug, page: undefined })}
              >
                {cat.name}
              </Link>
            ))}
          </div>
        ) : null}

        <SearchResultsTracker
          query={q}
          city={city}
          productTotal={productResult.total}
          vendorTotal={vendorResult?.total ?? 0}
          productIdBySlug={productIdBySlug}
          vendorIdBySlug={vendorIdBySlug}
        >
          <div className="search-results-section">
            {productResult.items.length === 0 ? (
              <EmptyState
                title={q ? `No dishes found for “${q}”` : "No products found"}
                description={
                  openOnly
                    ? "No open kitchens currently match your filters. Try switching to all available items."
                    : "Try a different keyword, city, or category."
                }
                action={
                  <div>
                    {popular.length > 0 ? (
                      <div className="search-empty-suggestions">
                        {popular.map((item) => (
                          <Link
                            key={item.query}
                            className="search-chip"
                            href={`/search?q=${encodeURIComponent(item.query)}${city ? `&city=${encodeURIComponent(city)}` : ""}`}
                          >
                            {item.query}
                          </Link>
                        ))}
                      </div>
                    ) : null}
                    <div className="search-empty-suggestions">
                      {BROWSE_CATEGORIES.map((item) => (
                        <Link key={item.href} className="btn secondary btn-sm" href={item.href}>
                          {item.label}
                        </Link>
                      ))}
                    </div>
                  </div>
                }
              />
            ) : (
              <div className="grid">
                {productResult.items.map((item) => (
                  <ProductCard key={item.id} item={item} />
                ))}
              </div>
            )}

            {productResult.totalPages > 1 ? (
              <nav
                aria-label="Search pages"
                style={{ marginTop: 28, display: "flex", gap: 12, justifyContent: "center", alignItems: "center", flexWrap: "wrap" }}
              >
                {productResult.page > 1 ? (
                  <Link className="btn secondary btn-sm" href={pageHref(raw, productResult.page - 1)}>
                    Previous
                  </Link>
                ) : null}
                <p className="muted" style={{ margin: 0 }}>
                  Page {productResult.page} of {productResult.totalPages}
                </p>
                {productResult.page < productResult.totalPages ? (
                  <Link className="btn secondary btn-sm" href={pageHref(raw, productResult.page + 1)}>
                    Next
                  </Link>
                ) : null}
              </nav>
            ) : null}

            {vendorResult && vendorResult.items.length > 0 ? (
              <div style={{ marginTop: 48 }}>
                <h2>Restaurants &amp; vendors matching “{q}”</h2>
                <div className="grid" style={{ marginTop: 16 }}>
                  {vendorResult.items.map((vendor) => (
                    <VendorCard key={vendor.id} vendor={vendor} />
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </SearchResultsTracker>
      </section>
    </PageShell>
  );
}