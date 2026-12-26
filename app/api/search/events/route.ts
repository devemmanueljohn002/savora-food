import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { ApiError, ok, toEnvelope } from "@/server/errors";
import { limitByIp, rateLimitedResponse } from "@/server/rate-limit";
import { recordSearchEvent } from "@/server/queries/search";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const eventSchema = z.object({
  eventType: z.enum([
    "SEARCH_SUBMIT",
    "SUGGESTION_SELECT",
    "PRODUCT_CLICK",
    "VENDOR_CLICK",
    "CATEGORY_CLICK",
    "NO_RESULTS",
  ]),
  query: z.string().trim().min(1).max(120),
  resultCount: z.number().int().min(0).max(100_000).optional().nullable(),
  targetType: z.enum(["PRODUCT", "VENDOR", "CATEGORY", "QUERY"]).optional().nullable(),
  targetId: z.string().regex(UUID_PATTERN, "Invalid target ID").optional().nullable(),
  city: z.string().trim().min(1).max(120).optional().nullable(),
});

/**
 * Privacy-safe search analytics ingestion.
 * Records only meaningful submitted searches, suggestion selections,
 * product/vendor/category clicks, and zero-result queries — never PII or keystrokes.
 */
export async function POST(request: NextRequest) {
  const limit = limitByIp(request, "search-events", 60, 60_000);
  if (!limit.ok) return rateLimitedResponse(limit.retryAfter);

  try {
    const body = await request.json().catch(() => null);
    const parsed = eventSchema.safeParse(body);
    if (!parsed.success) {
      throw ApiError.validation("Invalid search event.", parsed.error.flatten().fieldErrors);
    }

    const recorded = await recordSearchEvent(parsed.data);
    return NextResponse.json(ok({ recorded }), { status: 202 });
  } catch (error) {
    const { envelope, status } = toEnvelope(error);
    return NextResponse.json(envelope, { status });
  }
}
