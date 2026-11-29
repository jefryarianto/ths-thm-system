DELETE FROM "approval_requests"
WHERE "request_type" = 'member_update'
  AND "status" = 'pending'
  AND "id" NOT IN (
    SELECT DISTINCT ON ("item_id") "id"
    FROM "approval_requests"
    WHERE "request_type" = 'member_update' AND "status" = 'pending'
    ORDER BY "item_id", "created_at" DESC, "id" DESC
  );

ALTER TABLE "approval_requests"
  ADD COLUMN IF NOT EXISTS "payload" JSONB,
  ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE UNIQUE INDEX IF NOT EXISTS "approval_requests_member_update_pending_key"
  ON "approval_requests"("item_id")
  WHERE "request_type" = 'member_update' AND "status" = 'pending';
