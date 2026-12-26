import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { ApiError, ok, toEnvelope } from "@/server/errors";
import { checkRateLimit, clientIp, rateLimitedResponse } from "@/server/rate-limit";
import {
  getSearchSuggestions,
  MIN_SUGGEST_QUERY_LENGTH,
  normalizeSearchQuery,
} from "@/server/queries/search";

const suggestSchema = z.object({
  q: z.string().max(120).optional(),
  city: z.string().trim().min(1).max(120).optional(),
  limit: z.coerce.number().int().positive().max(10).optional(),
  popular: z.enum(["0", "1"]).optional(),
});

/**
 * Fast, lightweight autocomplete endpoint for products, approved vendors,
 * active categories, and real popular search terms.
 *
 * - Empty / <2-char query: returns real popular searches only (no hardcoded terms).
 * - >=2-char query: returns ranked suggestions from live PostgreSQL records.
 */
export async function GET(request: NextRequest) {
  const gate = checkRateLimit(`search-suggest:${clientIp(request)}`, 90, 60_000);
  if (!gate.ok) return rateLimitedResponse(gate.retryAfter);

  try {
    const parsed = suggestSchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
    if (!parsed.success) {
      throw ApiError.validation("Invalid suggestion query.", parsed.error.flatten().fieldErrors);
    }

    const q = parsed.data.q ? normalizeSearchQuery(parsed.data.q) : "";
    const city = parsed.data.city ? normalizeSearchQuery(parsed.data.city) : undefined;
    const perSection = Math.min(parsed.data.limit ?? 5, 10);
    const includePopular = parsed.data.popular !== "0";

    const result = await getSearchSuggestions({
      q: q.length >= MIN_SUGGEST_QUERY_LENGTH ? q : undefined,
      city,
      productLimit: perSection,
      vendorLimit: Math.min(perSection, 4),
      categoryLimit: Math.min(perSection, 4),
      includePopular: q.length === 0 && includePopular,
    });

    const hasResults =
      result.products.length > 0 ||
      result.vendors.length > 0 ||
      result.categories.length > 0;

    return NextResponse.json(
      ok(result, {
        q,
        minLength: MIN_SUGGEST_QUERY_LENGTH,
        hasResults,
      }),
      {
        headers: {
          "Cache-Control": "public, s-maxage=20, stale-while-revalidate=60",
        },
      },
    );
  } catch (error) {
    const { envelope, status } = toEnvelope(error);
    return NextResponse.json(envelope, { status });
  }
}
