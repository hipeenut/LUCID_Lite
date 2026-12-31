-- LUCID_Lite | Step 10A: repair synthetic review timestamps only.
-- Run in lucid-lite SQL Editor, as database administrator.
-- No new table/routine/index. Any failed assertion rolls back the fix.
BEGIN;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM sales.reviews r
        JOIN sales.order_items oi USING (order_item_id)
        JOIN sales.orders o USING (order_id)
        JOIN accounts.users u ON u.user_id = o.user_id
        WHERE r.created_at < o.completed_at
          AND (split_part(u.email,'@',2) IS DISTINCT FROM 'lucid.example.invalid'
               OR o.status <> 'COMPLETED')
    ) THEN
        RAISE EXCEPTION 'Non-seed or non-completed order affected; inspect manually.';
    END IF;
END $$;

-- For new reviews, use actual time rather than transaction start.
ALTER TABLE sales.reviews
    ALTER COLUMN created_at SET DEFAULT clock_timestamp();

-- No actual historical review time is known for these synthetic fixtures.
-- Use completion time as the earliest valid review time.
UPDATE sales.reviews r
SET created_at = o.completed_at
FROM sales.order_items oi
JOIN sales.orders o USING (order_id)
JOIN accounts.users u ON u.user_id = o.user_id
WHERE r.order_item_id = oi.order_item_id
  AND o.status = 'COMPLETED'
  AND o.completed_at IS NOT NULL
  AND split_part(u.email,'@',2) = 'lucid.example.invalid'
  AND r.created_at < o.completed_at;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM sales.reviews r
        JOIN sales.order_items oi USING (order_item_id)
        JOIN sales.orders o USING (order_id)
        WHERE o.status <> 'COMPLETED'
           OR o.completed_at IS NULL
           OR r.created_at < o.completed_at
    ) THEN
        RAISE EXCEPTION 'Review consistency check failed.';
    END IF;
END $$;
COMMIT;

SELECT count(*) AS invalid_reviews
FROM sales.reviews r
JOIN sales.order_items oi USING (order_item_id)
JOIN sales.orders o USING (order_id)
WHERE o.status <> 'COMPLETED' OR o.completed_at IS NULL
   OR r.created_at < o.completed_at;
-- Expected: invalid_reviews = 0.
