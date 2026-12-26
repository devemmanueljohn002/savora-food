import { db } from "../db";
import { getAvailabilityMap } from "../availability";
import type {
  PopularSearchTerm,
  SearchCategorySuggestion,
  SearchEventInput,
  SearchProductSuggestion,
  SearchSuggestionsPayload,
  SearchVendorSuggestion,
} from "@/lib/search-types";

export const MAX_SEARCH_QUERY_LENGTH = 120;
export const MIN_SUGGEST_QUERY_LENGTH = 2;

/** Normalize user search input: collapse whitespace, trim, and clamp length. */
export function normalizeSearchQuery(raw: string, max = MAX_SEARCH_QUERY_LENGTH): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, max);
}

/** Escape LIKE/ILIKE wildcard characters so user input matches literally. */
export function escapeLikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, "\\$&");
}

export function isValidSuggestionQuery(raw: string): boolean {
  const normalized = normalizeSearchQuery(raw);
  return normalized.length >= MIN_SUGGEST_QUERY_LENGTH && normalized.length <= MAX_SEARCH_QUERY_LENGTH;
}

/**
 * Pure relevance scorer mirroring the SQL ranking order used in search and
 * catalog queries (used for consistent sorting tests and verification):
 *   1. Exact product-name match (100)
 *   2. Exact vendor-name match (90)
 *   3. Product name starts with query (80)
 *   4. Partial product name match (65)
 *   5. Category match (50)
 *   6. Vendor name partial match (40)
 *   7. Description / short description match (25)
 */
export function computeSearchRelevanceScore(
  item: {
    productName: string;
    vendorName?: string | null;
    categoryName?: string | null;
    categorySlug?: string | null;
    shortDescription?: string | null;
    description?: string | null;
  },
  rawQuery: string,
): number {
  const q = normalizeSearchQuery(rawQuery).toLowerCase();
  if (!q) return 0;

  const pName = item.productName.toLowerCase();
  const vName = (item.vendorName ?? "").toLowerCase();
  const cName = (item.categoryName ?? "").toLowerCase();
  const cSlug = (item.categorySlug ?? "").toLowerCase();
  const sDesc = (item.shortDescription ?? "").toLowerCase();
  const desc = (item.description ?? "").toLowerCase();

  if (pName === q) return 100;
  if (vName && vName === q) return 90;
  if (pName.startsWith(q)) return 80;
  if (pName.includes(q)) return 65;
  if ((cName && cName.includes(q)) || (cSlug && cSlug.includes(q))) return 50;
  if (vName && vName.includes(q)) return 40;
  if ((sDesc && sDesc.includes(q)) || (desc && desc.includes(q))) return 25;
  return 0;
}

function toNumber(value: string | number | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toNumberOrNull(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string");
  return [];
}

function isUndefinedTableError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "42P01"
  );
}

let missingSearchTableWarned = false;

type ProductSuggestionRow = {
  id: string;
  name: string;
  slug: string;
  price: string | number;
  compare_at_price: string | number | null;
  image_url: string | null;
  vendor_id: string;
  vendor_name: string;
  vendor_slug: string;
  vendor_open: boolean | null;
  category_name: string | null;
  category_slug: string | null;
  availability: boolean;
  stock_quantity: string | number;
  order_count: string | number;
};

type VendorSuggestionRow = {
  id: string;
  business_name: string;
  slug: string;
  logo_url: string | null;
  banner_image_url: string | null;
  city: string | null;
  state: string | null;
  is_open: boolean | null;
  rating_average: string | number;
  rating_count: string | number;
  categories: unknown;
};

type CategorySuggestionRow = {
  id: string;
  name: string;
  slug: string;
  product_count: string | number;
};

async function fetchProductSuggestions(params: {
  q: string;
  city?: string;
  limit: number;
}): Promise<SearchProductSuggestion[]> {
  const sql = db();
  const qLower = params.q.toLowerCase();
  const escaped = escapeLikePattern(qLower);
  const likeTerm = `%${escaped}%`;
  const prefixTerm = `${escaped}%`;
  const cityLike = params.city ? `%${escapeLikePattern(params.city.toLowerCase())}%` : null;

  const rows = await sql<ProductSuggestionRow[]>`
    SELECT
      p.id,
      p.name,
      p.slug,
      p.price,
      p.compare_at_price,
      p.image_url,
      v.id AS vendor_id,
      v.business_name AS vendor_name,
      v.slug AS vendor_slug,
      v.is_open AS vendor_open,
      c.name AS category_name,
      c.slug AS category_slug,
      p.availability,
      p.stock_quantity,
      COALESCE(os.sold_qty, 0) AS order_count
    FROM products p
    JOIN vendors v ON v.id = p.vendor_id
    LEFT JOIN categories c ON c.id = p.category_id
    LEFT JOIN (
      SELECT oi.product_id, SUM(oi.quantity)::integer AS sold_qty
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      WHERE o.status = 'DELIVERED' AND oi.product_id IS NOT NULL
      GROUP BY oi.product_id
    ) os ON os.product_id = p.id
    WHERE p.is_active = TRUE
      AND v.status = 'APPROVED'
      AND p.availability = TRUE
      AND p.stock_quantity > 0
      ${cityLike ? sql`AND lower(coalesce(v.city, '')) LIKE ${cityLike} ESCAPE '\\'` : sql``}
      AND (
        lower(p.name) LIKE ${likeTerm} ESCAPE '\\'
        OR lower(coalesce(p.short_description, '')) LIKE ${likeTerm} ESCAPE '\\'
        OR lower(coalesce(p.description, '')) LIKE ${likeTerm} ESCAPE '\\'
        OR lower(v.business_name) LIKE ${likeTerm} ESCAPE '\\'
        OR lower(coalesce(c.name, '')) LIKE ${likeTerm} ESCAPE '\\'
        OR lower(coalesce(c.slug, '')) LIKE ${likeTerm} ESCAPE '\\'
        OR to_tsvector('english', coalesce(p.name, '') || ' ' || coalesce(p.short_description, '') || ' ' || coalesce(p.description, ''))
           @@ plainto_tsquery('english', ${params.q})
      )
    ORDER BY
      CASE
        WHEN lower(p.name) = ${qLower} THEN 100
        WHEN lower(v.business_name) = ${qLower} THEN 90
        WHEN lower(p.name) LIKE ${prefixTerm} ESCAPE '\\' THEN 80
        WHEN lower(p.name) LIKE ${likeTerm} ESCAPE '\\' THEN 65
        WHEN lower(coalesce(c.name, '')) LIKE ${likeTerm} ESCAPE '\\'
          OR lower(coalesce(c.slug, '')) LIKE ${likeTerm} ESCAPE '\\' THEN 50
        WHEN lower(v.business_name) LIKE ${likeTerm} ESCAPE '\\' THEN 40
        ELSE 25
      END DESC,
      COALESCE(os.sold_qty, 0) DESC,
      p.is_featured DESC,
      p.rating_average DESC,
      p.rating_count DESC,
      p.created_at DESC
    LIMIT ${params.limit}
  `;

  if (rows.length === 0) return [];
  const availabilityMap = await getAvailabilityMap([...new Set(rows.map((row) => row.vendor_id))]).catch(() => null);

  return rows.map((row) => {
    const computed = availabilityMap?.get(row.vendor_id);
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      price: toNumber(row.price),
      compareAtPrice: toNumberOrNull(row.compare_at_price),
      image: row.image_url,
      vendorId: row.vendor_id,
      vendorName: row.vendor_name,
      vendorSlug: row.vendor_slug,
      vendorOpen: computed ? computed.isOpen : (row.vendor_open ?? true),
      categoryName: row.category_name,
      categorySlug: row.category_slug,
      availability: row.availability,
      stockQuantity: toNumber(row.stock_quantity),
      orderCount: toNumber(row.order_count),
    };
  });
}

async function fetchVendorSuggestions(params: {
  q: string;
  city?: string;
  limit: number;
}): Promise<SearchVendorSuggestion[]> {
  const sql = db();
  const qLower = params.q.toLowerCase();
  const escaped = escapeLikePattern(qLower);
  const likeTerm = `%${escaped}%`;
  const prefixTerm = `${escaped}%`;
  const cityLike = params.city ? `%${escapeLikePattern(params.city.toLowerCase())}%` : null;

  const rows = await sql<VendorSuggestionRow[]>`
    SELECT
      v.id,
      v.business_name,
      v.slug,
      v.logo_url,
      v.banner_image_url,
      v.city,
      v.state,
      v.is_open,
      COALESCE((
        SELECT ROUND(AVG(r.vendor_rating)::numeric, 2) FROM order_reviews r
        WHERE r.vendor_id = v.id AND r.is_hidden = FALSE
      ), 0) AS rating_average,
      (
        SELECT COUNT(*) FROM order_reviews r
        WHERE r.vendor_id = v.id AND r.is_hidden = FALSE
      ) AS rating_count,
      COALESCE(array_agg(DISTINCT c.name) FILTER (WHERE c.name IS NOT NULL), '{}') AS categories
    FROM vendors v
    LEFT JOIN vendor_categories vc ON vc.vendor_id = v.id
    LEFT JOIN categories c ON c.id = vc.category_id AND c.is_active = TRUE
    WHERE v.status = 'APPROVED'
      ${cityLike ? sql`AND lower(coalesce(v.city, '')) LIKE ${cityLike} ESCAPE '\\'` : sql``}
      AND (
        lower(v.business_name) LIKE ${likeTerm} ESCAPE '\\'
        OR lower(coalesce(v.description, '')) LIKE ${likeTerm} ESCAPE '\\'
        OR EXISTS (
          SELECT 1
          FROM vendor_categories vc2
          JOIN categories c2 ON c2.id = vc2.category_id
          WHERE vc2.vendor_id = v.id
            AND c2.is_active = TRUE
            AND (
              lower(c2.name) LIKE ${likeTerm} ESCAPE '\\'
              OR lower(c2.slug) LIKE ${likeTerm} ESCAPE '\\'
            )
        )
      )
    GROUP BY v.id
    ORDER BY
      CASE
        WHEN lower(v.business_name) = ${qLower} THEN 100
        WHEN lower(v.business_name) LIKE ${prefixTerm} ESCAPE '\\' THEN 85
        WHEN lower(v.business_name) LIKE ${likeTerm} ESCAPE '\\' THEN 70
        ELSE 40
      END DESC,
      v.is_featured DESC,
      rating_count DESC,
      rating_average DESC,
      v.business_name ASC
    LIMIT ${params.limit}
  `;

  if (rows.length === 0) return [];
  const availabilityMap = await getAvailabilityMap([...new Set(rows.map((row) => row.id))]).catch(() => null);

  return rows.map((row) => {
    const computed = availabilityMap?.get(row.id);
    return {
      id: row.id,
      name: row.business_name,
      slug: row.slug,
      logoUrl: row.logo_url,
      bannerImageUrl: row.banner_image_url,
      city: row.city,
      state: row.state,
      isOpen: computed ? computed.isOpen : (row.is_open ?? true),
      rating: toNumber(row.rating_average),
      ratingCount: toNumber(row.rating_count),
      categories: toStringArray(row.categories),
    };
  });
}

async function fetchCategorySuggestions(params: {
  q: string;
  city?: string;
  limit: number;
}): Promise<SearchCategorySuggestion[]> {
  const sql = db();
  const qLower = params.q.toLowerCase();
  const escaped = escapeLikePattern(qLower);
  const likeTerm = `%${escaped}%`;
  const prefixTerm = `${escaped}%`;
  const cityLike = params.city ? `%${escapeLikePattern(params.city.toLowerCase())}%` : null;

  const rows = await sql<CategorySuggestionRow[]>`
    SELECT
      c.id,
      c.name,
      c.slug,
      COUNT(p.id)::integer AS product_count
    FROM categories c
    JOIN products p ON p.category_id = c.id
      AND p.is_active = TRUE
      AND p.availability = TRUE
      AND p.stock_quantity > 0
    JOIN vendors v ON v.id = p.vendor_id
      AND v.status = 'APPROVED'
      ${cityLike ? sql`AND lower(coalesce(v.city, '')) LIKE ${cityLike} ESCAPE '\\'` : sql``}
    WHERE c.is_active = TRUE
      AND (
        lower(c.name) LIKE ${likeTerm} ESCAPE '\\'
        OR lower(c.slug) LIKE ${likeTerm} ESCAPE '\\'
      )
    GROUP BY c.id
    HAVING COUNT(p.id) > 0
    ORDER BY
      CASE
        WHEN lower(c.name) = ${qLower} OR lower(c.slug) = ${qLower} THEN 100
        WHEN lower(c.name) LIKE ${prefixTerm} ESCAPE '\\' OR lower(c.slug) LIKE ${prefixTerm} ESCAPE '\\' THEN 80
        ELSE 50
      END DESC,
      COUNT(p.id) DESC,
      c.sort_order ASC,
      c.name ASC
    LIMIT ${params.limit}
  `;

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    productCount: toNumber(row.product_count),
  }));
}

/**
 * Real popular searches derived strictly from genuine marketplace activity:
 *   1. Submitted/selected terms in `search_events` over the last N days
 *      (excluding terms with zero matching results).
 *   2. If insufficient search history exists, fills from genuinely ordered
 *      available products in `DELIVERED` orders.
 * Never returns hardcoded or fabricated terms.
 */
export async function getPopularSearches(input: {
  limit?: number;
  city?: string;
  days?: number;
} = {}): Promise<PopularSearchTerm[]> {
  const sql = db();
  const limit = Math.min(Math.max(input.limit ?? 6, 1), 12);
  const days = Math.min(Math.max(input.days ?? 30, 1), 365);
  const city = input.city ? normalizeSearchQuery(input.city) : null;
  const cityLike = city ? `%${escapeLikePattern(city.toLowerCase())}%` : null;

  const terms: PopularSearchTerm[] = [];
  const seen = new Set<string>();

  try {
    const rows = await sql<{ query: string; total: string | number }[]>`
      SELECT query, COUNT(*)::integer AS total
      FROM search_events
      WHERE event_type IN ('SEARCH_SUBMIT', 'SUGGESTION_SELECT')
        AND char_length(query) >= 2
        AND created_at >= NOW() - (${days} * INTERVAL '1 day')
        AND (result_count IS NULL OR result_count > 0)
        ${city ? sql`AND lower(coalesce(city, '')) = ${city.toLowerCase()}` : sql``}
      GROUP BY query
      ORDER BY COUNT(*) DESC, MAX(created_at) DESC
      LIMIT ${limit}
    `;
    for (const row of rows) {
      const normalized = normalizeSearchQuery(row.query);
      const key = normalized.toLowerCase();
      if (!normalized || seen.has(key)) continue;
      seen.add(key);
      terms.push({ query: normalized, count: toNumber(row.total), source: "searches" });
    }
  } catch (error) {
    if (isUndefinedTableError(error)) {
      if (!missingSearchTableWarned) {
        missingSearchTableWarned = true;
        console.warn("[search] search_events table not migrated yet; falling back to delivered order terms.");
      }
    } else {
      console.error("[search] failed to read popular search events:", error);
    }
  }

  if (terms.length < limit) {
    const remaining = limit - terms.length;
    try {
      const orderRows = await sql<{ name: string; sold: string | number }[]>`
        SELECT p.name, SUM(oi.quantity)::integer AS sold
        FROM order_items oi
        JOIN orders o ON o.id = oi.order_id AND o.status = 'DELIVERED'
        JOIN products p ON p.id = oi.product_id
          AND p.is_active = TRUE
          AND p.availability = TRUE
          AND p.stock_quantity > 0
        JOIN vendors v ON v.id = p.vendor_id AND v.status = 'APPROVED'
          ${cityLike ? sql`AND lower(coalesce(v.city, '')) LIKE ${cityLike} ESCAPE '\\'` : sql``}
        GROUP BY p.id, p.name
        ORDER BY SUM(oi.quantity) DESC, p.rating_average DESC
        LIMIT ${remaining * 2}
      `;
      for (const row of orderRows) {
        const normalized = normalizeSearchQuery(row.name);
        const key = normalized.toLowerCase();
        if (!normalized || seen.has(key)) continue;
        seen.add(key);
        terms.push({ query: normalized, count: toNumber(row.sold), source: "orders" });
        if (terms.length >= limit) break;
      }
    } catch (error) {
      console.error("[search] failed to read delivered order popularity terms:", error);
    }
  }

  return terms.slice(0, limit);
}

/**
 * Lightweight, autocomplete-focused suggestion query across available
 * products, approved vendors, and active categories with available items.
 */
export async function getSearchSuggestions(input: {
  q?: string;
  city?: string;
  productLimit?: number;
  vendorLimit?: number;
  categoryLimit?: number;
  includePopular?: boolean;
}): Promise<SearchSuggestionsPayload> {
  const normalizedQ = input.q ? normalizeSearchQuery(input.q) : "";
  const city = input.city ? normalizeSearchQuery(input.city) : undefined;
  const productLimit = Math.min(Math.max(input.productLimit ?? 5, 1), 10);
  const vendorLimit = Math.min(Math.max(input.vendorLimit ?? 4, 1), 10);
  const categoryLimit = Math.min(Math.max(input.categoryLimit ?? 4, 1), 10);

  if (normalizedQ.length < MIN_SUGGEST_QUERY_LENGTH) {
    const popular =
      input.includePopular !== false ? await getPopularSearches({ limit: 6, city }) : [];
    return { products: [], vendors: [], categories: [], popular };
  }

  const [products, vendors, categories] = await Promise.all([
    fetchProductSuggestions({ q: normalizedQ, city, limit: productLimit }),
    fetchVendorSuggestions({ q: normalizedQ, city, limit: vendorLimit }),
    fetchCategorySuggestions({ q: normalizedQ, city, limit: categoryLimit }),
  ]);

  return { products, vendors, categories, popular: [] };
}

/** Record a privacy-safe search analytics event (no IP, email, or user ID). */
export async function recordSearchEvent(input: SearchEventInput): Promise<boolean> {
  const query = normalizeSearchQuery(input.query).toLowerCase();
  if (!query) return false;
  const city = input.city ? normalizeSearchQuery(input.city) : null;
  const resultCount =
    typeof input.resultCount === "number" && Number.isFinite(input.resultCount)
      ? Math.max(0, Math.floor(input.resultCount))
      : null;

  try {
    const sql = db();
    await sql`
      INSERT INTO search_events (event_type, query, result_count, target_type, target_id, city)
      VALUES (
        ${input.eventType},
        ${query},
        ${resultCount},
        ${input.targetType ?? null},
        ${input.targetId ?? null},
        ${city}
      )
    `;
    return true;
  } catch (error) {
    if (isUndefinedTableError(error)) {
      if (!missingSearchTableWarned) {
        missingSearchTableWarned = true;
        console.warn("[search] search_events table not migrated yet; skipping analytics insert.");
      }
      return false;
    }
    throw error;
  }
}
