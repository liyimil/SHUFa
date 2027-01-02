BEGIN;
-- Earlier reviews cannot be reliably attributed after a reference switch.
-- Preserve them as history without approving any current analysis.
ALTER TABLE "advice_reviews" ADD COLUMN "run_id" UUID;
CREATE UNIQUE INDEX "advice_reviews_run_id_key" ON "advice_reviews"("run_id");
CREATE INDEX "advice_reviews_attempt_id_idx" ON "advice_reviews"("attempt_id");
DROP INDEX "advice_reviews_attempt_id_key";
ALTER TABLE "advice_reviews" ADD CONSTRAINT "advice_reviews_run_id_fkey"
  FOREIGN KEY ("run_id") REFERENCES "practice_analysis_runs"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
COMMIT;
