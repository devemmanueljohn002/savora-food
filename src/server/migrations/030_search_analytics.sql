-- Search autocomplete, popularity ranking, and lightweight privacy-safe analytics.
-- Applied by `npm run db:migrate`.
--
-- Reuses existing pg_trgm + GIN indexes from 018_search_trgm.sql (no new extensions).
-- Does NOT store IP addresses, emails, user IDs, or other PII.

CREATE TABLE IF NOT EXISTS search_events (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type   TEXT NOT NULL CHECK (
    event_type IN (
      'SEARCH_SUBMIT',
      'SUGGESTION_SELECT',
      'PRODUCT_CLICK',
      'VENDOR_CLICK',
      'CATEGORY_CLICK',
      'NO_RESULTS'
    )
  ),
  query        TEXT NOT NULL CHECK (char_length(query) BETWEEN 1 AND 120),
  result_count INTEGER CHECK (result_count IS NULL OR result_count >= 0),
  target_type  TEXT CHECK (
    target_type IS NULL OR target_type IN ('PRODUCT', 'VENDOR', 'CATEGORY', 'QUERY')
  ),
  target_id    UUID,
  city         TEXT CHECK (city IS NULL OR char_length(city) <= 120),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_search_events_popular
  ON search_events (event_type, created_at DESC, query);

CREATE INDEX IF NOT EXISTS idx_search_events_created_at
  ON search_events (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_search_events_no_results
  ON search_events (created_at DESC, query)
  WHERE event_type = 'NO_RESULTS';

-- Speeds up real completed-order popularity joins in catalog/search ranking.
CREATE INDEX IF NOT EXISTS idx_order_items_product_id
  ON order_items (product_id)
  WHERE product_id IS NOT NULL;

-- Accelerates case-insensitive prefix matching (lower(col) LIKE lower($q) || '%').
CREATE INDEX IF NOT EXISTS idx_products_lower_name_pattern
  ON products (lower(name) text_pattern_ops);

CREATE INDEX IF NOT EXISTS idx_vendors_lower_name_pattern
  ON vendors (lower(business_name) text_pattern_ops);

CREATE INDEX IF NOT EXISTS idx_categories_lower_name_pattern
  ON categories (lower(name) text_pattern_ops);
