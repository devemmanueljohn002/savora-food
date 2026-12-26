export type SearchProductSuggestion = {
  id: string;
  name: string;
  slug: string;
  price: number;
  compareAtPrice: number | null;
  image: string | null;
  vendorId: string;
  vendorName: string;
  vendorSlug: string;
  vendorOpen: boolean;
  categoryName: string | null;
  categorySlug: string | null;
  availability: boolean;
  stockQuantity: number;
  orderCount: number;
};

export type SearchVendorSuggestion = {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  bannerImageUrl: string | null;
  city: string | null;
  state: string | null;
  isOpen: boolean;
  rating: number;
  ratingCount: number;
  categories: string[];
};

export type SearchCategorySuggestion = {
  id: string;
  name: string;
  slug: string;
  productCount: number;
};

export type PopularSearchTerm = {
  query: string;
  count: number;
  source: "searches" | "orders";
};

export type SearchSuggestionsPayload = {
  products: SearchProductSuggestion[];
  vendors: SearchVendorSuggestion[];
  categories: SearchCategorySuggestion[];
  popular: PopularSearchTerm[];
};

export type SearchEventType =
  | "SEARCH_SUBMIT"
  | "SUGGESTION_SELECT"
  | "PRODUCT_CLICK"
  | "VENDOR_CLICK"
  | "CATEGORY_CLICK"
  | "NO_RESULTS";

export type SearchEventTargetType = "PRODUCT" | "VENDOR" | "CATEGORY" | "QUERY";

export type SearchEventInput = {
  eventType: SearchEventType;
  query: string;
  resultCount?: number | null;
  targetType?: SearchEventTargetType | null;
  targetId?: string | null;
  city?: string | null;
};
