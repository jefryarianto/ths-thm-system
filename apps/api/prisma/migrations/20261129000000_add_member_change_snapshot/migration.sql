DELETE FROM "approval_requests"
WHERE "requestType" = 'member_update'
  AND "status" = 'pending'
  AND "id" NOT IN (
    SELECT DISTINCT ON ("itemId") "id"
    FROM "approval_requests"
    WHERE "requestType" = 'member_update' AND "status" = 'pending'
    ORDER BY "itemId", "created_at" DESC, "id" DESC
  );

ALTER TABLE "approval_requests"
  ADD COLUMN IF NOT EXISTS "payload" JSONB,
  ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE UNIQUE INDEX IF NOT EXISTS "approval_requests_member_update_pending_key"
  ON "approval_requests"("itemId")
  WHERE "requestType" = 'member_update' AND "status" = 'pending';
