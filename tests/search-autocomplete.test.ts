import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// Mock DB & availability so route and query tests run deterministically without a live Neon instance.
const mockCalls: { text: string; values: unknown[] }[] = [];
let mockHandler: (text: string, values: unknown[]) => unknown = () => [];

function createSqlTag() {
  const tag = (strings: TemplateStringsArray | string, ...values: unknown[]) => {
    if (typeof strings === "string") {
      return { __fragment: true, text: strings, values };
    }
    let text = "";
    const flatValues: unknown[] = [];
    for (let i = 0; i < strings.length; i++) {
      text += strings[i];
      if (i < values.length) {
        const val = values[i];
        if (val && typeof val === "object" && "__fragment" in val) {
          const frag = val as unknown as { text: string; values: unknown[] };
          text += frag.text;
          flatValues.push(...frag.values);
        } else {
          text += `$${flatValues.length + 1}`;
          flatValues.push(val);
        }
      }
    }
    const result = mockHandler(text, flatValues);
    const p = Promise.resolve(result) as Promise<unknown> & {
      __fragment: true;
      text: string;
      values: unknown[];
    };
    p.__fragment = true;
    p.text = text;
    p.values = flatValues;
    mockCalls.push({ text, values: flatValues });
    return p;
  };
  tag.unsafe = (raw: string) => ({ __fragment: true, text: raw, values: [] });
  return tag;
}

const fakeSql = createSqlTag();

vi.mock("@/server/db", () => ({
  db: () => fakeSql,
}));

vi.mock("@/server/availability", () => ({
  getAvailabilityMap: async (vendorIds: string[]) =>
    new Map(vendorIds.map((id) => [id, { isOpen: true, nextChange: null, reason: "default" }])),
}));

import {
  computeSearchRelevanceScore,
  escapeLikePattern,
  getPopularSearches,
  getSearchSuggestions,
  isValidSuggestionQuery,
  normalizeSearchQuery,
  recordSearchEvent,
} from "@/server/queries/search";
import { listProducts, listVendors, listCategories } from "@/server/queries/catalog";
import {
  filterOutRecentSearch,
  insertRecentSearch,
  parseRecentSearches,
} from "@/lib/search-history";
import { checkRateLimit } from "@/server/rate-limit";
import { GET as suggestGET } from "../app/api/search/suggest/route";
import { GET as searchGET } from "../app/api/search/route";
import { POST as eventsPOST } from "../app/api/search/events/route";

beforeEach(() => {
  mockCalls.length = 0;
  mockHandler = () => [];
});

describe("search normalization and LIKE escaping", () => {
  it("normalizes whitespace and clamps length to 120 chars", () => {
    expect(normalizeSearchQuery("  jollof   rice  ")).toBe("jollof rice");
    expect(normalizeSearchQuery("")).toBe("");
    expect(normalizeSearchQuery("a".repeat(200)).length).toBe(120);
  });

  it("escapes LIKE wildcards literally", () => {
    expect(escapeLikePattern("50%_off\\deal")).toBe("50\\%\\_off\\\\deal");
  });

  it("enforces minimum suggestion length of 2 characters", () => {
    expect(isValidSuggestionQuery("")).toBe(false);
    expect(isValidSuggestionQuery("r")).toBe(false);
    expect(isValidSuggestionQuery("  r  ")).toBe(false);
    expect(isValidSuggestionQuery("ri")).toBe(true);
    expect(isValidSuggestionQuery("jollof")).toBe(true);
  });
});

describe("search relevance ranking priority", () => {
  it("ranks exact product > exact vendor > prefix > partial > category > vendor partial > description", () => {
    const query = "jollof";
    const exactProduct = computeSearchRelevanceScore({ productName: "Jollof" }, query);
    const exactVendor = computeSearchRelevanceScore({ productName: "Party Tray", vendorName: "Jollof" }, query);
    const prefixProduct = computeSearchRelevanceScore({ productName: "Jollof Rice & Chicken" }, query);
    const partialProduct = computeSearchRelevanceScore({ productName: "Smoky Party Jollof" }, query);
    const categoryMatch = computeSearchRelevanceScore(
      { productName: "Combo Box", categoryName: "Jollof Specials" },
      query,
    );
    const vendorPartial = computeSearchRelevanceScore(
      { productName: "Fried Rice", vendorName: "Mama Jollof Kitchen" },
      query,
    );
    const descMatch = computeSearchRelevanceScore(
      { productName: "Sunday Feast", description: "Served with smoky jollof rice" },
      query,
    );
    const noMatch = computeSearchRelevanceScore({ productName: "Chapman" }, query);

    expect(exactProduct).toBeGreaterThan(exactVendor);
    expect(exactVendor).toBeGreaterThan(prefixProduct);
    expect(prefixProduct).toBeGreaterThan(partialProduct);
    expect(partialProduct).toBeGreaterThan(categoryMatch);
    expect(categoryMatch).toBeGreaterThan(vendorPartial);
    expect(vendorPartial).toBeGreaterThan(descMatch);
    expect(descMatch).toBeGreaterThan(noMatch);
    expect(noMatch).toBe(0);
  });
});

describe("database query safety & filtering contracts", () => {
  it("excludes inactive/unavailable/out-of-stock products and unapproved vendors in suggestions", async () => {
    mockHandler = (text) => {
      if (text.includes("FROM products p")) {
        return [
          {
            id: "11111111-1111-1111-1111-111111111111",
            name: "Jollof Rice & Chicken",
            slug: "jollof-rice-chicken",
            price: "4500",
            compare_at_price: null,
            image_url: "https://res.cloudinary.com/demo/image/upload/jollof.jpg",
            vendor_id: "22222222-2222-2222-2222-222222222222",
            vendor_name: "Mama Put",
            vendor_slug: "mama-put",
            vendor_open: true,
            category_name: "Rice Dishes",
            category_slug: "rice-dishes",
            availability: true,
            stock_quantity: 12,
            order_count: 34,
          },
        ];
      }
      return [];
    };

    const res = await getSearchSuggestions({ q: "jollof", city: "Lagos" });
    expect(res.products).toHaveLength(1);
    expect(res.products[0]).toMatchObject({
      name: "Jollof Rice & Chicken",
      price: 4500,
      vendorOpen: true,
      orderCount: 34,
    });

    const productQuery = mockCalls.find((c) => c.text.includes("FROM products p"));
    expect(productQuery?.text).toContain("p.is_active = TRUE");
    expect(productQuery?.text).toContain("v.status = 'APPROVED'");
    expect(productQuery?.text).toContain("p.availability = TRUE");
    expect(productQuery?.text).toContain("p.stock_quantity > 0");
    expect(productQuery?.text).toContain("lower(coalesce(v.city, '')) LIKE");
    // Ensure no private vendor fields are ever selected.
    expect(productQuery?.text).not.toContain("bank_account");
    expect(productQuery?.text).not.toContain("v.email");
    expect(productQuery?.text).not.toContain("v.phone");

    const vendorQuery = mockCalls.find((c) => c.text.includes("FROM vendors v"));
    expect(vendorQuery?.text).toContain("v.status = 'APPROVED'");
    expect(vendorQuery?.text).not.toContain("bank_account");
    expect(vendorQuery?.text).not.toContain("v.email");
  });

  it("parameterizes SQL injection attempts and escapes wildcards safely", async () => {
    const sqli = "' OR 1=1; DROP TABLE products; --";
    await getSearchSuggestions({ q: sqli });
    await listProducts({ search: sqli });
    await listVendors({ search: sqli });
    await listCategories(sqli);

    for (const call of mockCalls) {
      expect(call.text).not.toContain("DROP TABLE");
      expect(call.text).not.toContain("OR 1=1");
    }
    expect(mockCalls.some((c) => c.values.some((v) => typeof v === "string" && v.includes("drop table")))).toBe(true);
  });

  it("returns empty popular array when no genuine search events or delivered orders exist", async () => {
    mockHandler = () => [];
    const popular = await getPopularSearches({ limit: 6 });
    expect(popular).toEqual([]);
  });

  it("falls back to real delivered order terms if search_events table is not yet migrated (42P01)", async () => {
    mockHandler = (text) => {
      if (text.includes("FROM search_events")) {
        const err = Object.assign(new Error("relation search_events does not exist"), { code: "42P01" });
        throw err;
      }
      if (text.includes("FROM order_items oi")) {
        return [{ name: "Smoky Jollof Rice", sold: 18 }];
      }
      return [];
    };

    const popular = await getPopularSearches({ limit: 5 });
    expect(popular).toEqual([{ query: "Smoky Jollof Rice", count: 18, source: "orders" }]);
  });

  it("gracefully skips analytics writes when search_events table is missing", async () => {
    mockHandler = () => {
      throw Object.assign(new Error("missing table"), { code: "42P01" });
    };
    const ok = await recordSearchEvent({ eventType: "SEARCH_SUBMIT", query: "jollof", resultCount: 4 });
    expect(ok).toBe(false);
  });

  it("filters out unavailable products when openOnly is requested", async () => {
    mockHandler = (text) => {
      if (text.includes("FROM products p")) {
        return [
          {
            id: "p1",
            slug: "jollof",
            name: "Jollof",
            description: null,
            short_description: null,
            price: "2500",
            compare_at_price: null,
            image_url: null,
            product_type: "FOOD",
            rating_average: "4.5",
            rating_count: 10,
            is_featured: false,
            availability: true,
            stock_quantity: 5,
            vendor_id: "v1",
            vendor_name: "Kitchen A",
            vendor_slug: "kitchen-a",
            vendor_open: true,
            vendor_city: "Lagos",
            vendor_state: "Lagos",
            category_id: null,
            category_name: null,
            category_slug: null,
          },
        ];
      }
      return [];
    };
    const result = await listProducts({ search: "jollof", openOnly: true, page: 1, limit: 12 });
    expect(result.items).toHaveLength(1);
    expect(result.total).toBe(1);
  });
});

describe("API endpoints: /api/search/suggest, /api/search, /api/search/events", () => {
  it("returns popular searches on empty suggest query and empty results for 1-char query", async () => {
    mockHandler = (text) => {
      if (text.includes("FROM search_events")) {
        return [{ query: "jollof rice", total: 9 }];
      }
      return [];
    };

    const emptyReq = new NextRequest("https://www.savorafood.com.ng/api/search/suggest", {
      headers: { "x-real-ip": "10.0.0.1" },
    });
    const emptyRes = await suggestGET(emptyReq);
    expect(emptyRes.status).toBe(200);
    const emptyJson = (await emptyRes.json()) as { data: { popular: { query: string }[]; products: unknown[] } };
    expect(emptyJson.data.popular[0]?.query).toBe("jollof rice");
    expect(emptyJson.data.products).toEqual([]);

    const shortReq = new NextRequest("https://www.savorafood.com.ng/api/search/suggest?q=j", {
      headers: { "x-real-ip": "10.0.0.1" },
    });
    const shortRes = await suggestGET(shortReq);
    expect(shortRes.status).toBe(200);
    const shortJson = (await shortRes.json()) as { meta: { hasResults: boolean }; data: { products: unknown[] } };
    expect(shortJson.data.products).toEqual([]);
    expect(shortJson.meta.hasResults).toBe(false);
  });

  it("rejects malformed suggest and search requests with 400", async () => {
    const badSuggest = new NextRequest("https://www.savorafood.com.ng/api/search/suggest?limit=999", {
      headers: { "x-real-ip": "10.0.0.2" },
    });
    expect((await suggestGET(badSuggest)).status).toBe(400);

    const badSearch = new NextRequest("https://www.savorafood.com.ng/api/search?q=&sort=bogus", {
      headers: { "x-real-ip": "10.0.0.2" },
    });
    expect((await searchGET(badSearch)).status).toBe(400);
  });

  it("returns consistent envelope for valid /api/search requests", async () => {
    const req = new NextRequest(
      "https://www.savorafood.com.ng/api/search?q=rice&sort=price_asc&availability=open&page=1&limit=10",
      { headers: { "x-real-ip": "10.0.0.3" } },
    );
    const res = await searchGET(req);
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      success: boolean;
      data: { products: unknown[]; vendors: unknown[]; categories: unknown[]; catering: unknown[] };
      meta: { q: string; page: number; productTotal: number };
    };
    expect(json.success).toBe(true);
    expect(json.meta.q).toBe("rice");
    expect(json.meta.page).toBe(1);
    expect(Array.isArray(json.data.products)).toBe(true);
    expect(Array.isArray(json.data.vendors)).toBe(true);
    expect(Array.isArray(json.data.categories)).toBe(true);
  });

  it("validates and accepts privacy-safe POST /api/search/events", async () => {
    const validReq = new NextRequest("https://www.savorafood.com.ng/api/search/events", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-real-ip": "10.0.0.4" },
      body: JSON.stringify({
        eventType: "PRODUCT_CLICK",
        query: "jollof",
        targetType: "PRODUCT",
        targetId: "11111111-1111-1111-1111-111111111111",
      }),
    });
    const validRes = await eventsPOST(validReq);
    expect(validRes.status).toBe(202);

    const invalidReq = new NextRequest("https://www.savorafood.com.ng/api/search/events", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-real-ip": "10.0.0.4" },
      body: JSON.stringify({
        eventType: "UNKNOWN_EVENT",
        query: "jollof",
      }),
    });
    expect((await eventsPOST(invalidReq)).status).toBe(400);
  });

  it("rate-limits abusive bursts on /api/search/suggest with 429", async () => {
    const ip = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
    let lastStatus = 200;
    for (let i = 0; i < 95; i++) {
      const req = new NextRequest("https://www.savorafood.com.ng/api/search/suggest?q=rice", {
        headers: { "x-real-ip": ip },
      });
      const res = await suggestGET(req);
      lastStatus = res.status;
      if (lastStatus === 429) {
        expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
        break;
      }
    }
    expect(lastStatus).toBe(429);
  });

  it("handles rate-limit map pruning gracefully", () => {
    for (let i = 0; i < 2005; i++) {
      checkRateLimit(`prune-test:${i}`, 10, 1);
    }
    expect(checkRateLimit("prune-test:fresh", 10, 60_000).ok).toBe(true);
  });
});

describe("recent searches history helpers", () => {
  it("parses, deduplicates case-insensitively, limits length, and ignores malformed JSON", () => {
    expect(parseRecentSearches("{bad json")).toEqual([]);
    expect(parseRecentSearches(JSON.stringify(["Jollof", "jollof", "  Chicken  ", "", 42, "Suya"]))).toEqual([
      "Jollof",
      "Chicken",
      "Suya",
    ]);
    const inserted = insertRecentSearch(["Rice", "Chicken"], "rice", 5);
    expect(inserted).toEqual(["rice", "Chicken"]);
    expect(filterOutRecentSearch(inserted, "CHICKEN")).toEqual(["rice"]);
  });
});
