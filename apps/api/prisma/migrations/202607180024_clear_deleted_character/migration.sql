BEGIN;

ALTER TABLE "user_artworks"
  ADD CONSTRAINT "deleted_artwork_has_no_character"
  CHECK ("status" NOT IN ('DELETION_PENDING', 'DELETED') OR "confirmed_character_id" IS NULL)
  NOT VALID;

UPDATE "user_artworks"
SET "confirmed_character_id" = NULL
WHERE "status" IN ('DELETION_PENDING', 'DELETED')
  AND "confirmed_character_id" IS NOT NULL;

ALTER TABLE "user_artworks" VALIDATE CONSTRAINT "deleted_artwork_has_no_character";

COMMIT;
