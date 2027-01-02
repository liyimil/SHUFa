import assert from "node:assert/strict";
import { it } from "node:test";
import {
  migrationNames,
  requireLocalRecovery,
  verifyRecovery,
} from "../scripts/recovery-checks.js";

it("limits recovery to local endpoints and rejects driver connection overrides", () => {
  const db = "postgresql://localhost:15432/calligraphy";
  const endpoint = "http://127.0.0.1:9000";
  requireLocalRecovery(new URL(db), endpoint);
  for (const value of [
    db + "?host=other",
    db.replace("localhost", "other"),
    db + "2",
  ]) {
    assert.throws(() => requireLocalRecovery(new URL(value), endpoint));
  }
  for (const value of [undefined, "http://other:9000", endpoint + "/bucket"]) {
    assert.throws(() => requireLocalRecovery(new URL(db), value));
  }
});

it("detects equal-count migration substitutions, checksum changes and table swaps", async () => {
  const expected = await migrationNames();
  assert.ok(expected.includes("202607180025_review_analysis_run"));
  const migrations = expected.map((migration_name) => ({
    migration_name,
    checksum: "fixture",
  }));
  const before = {
    indexes: [
      "practice_attempts_artwork_id_key",
      "practice_attempts_session_id_sequence_key",
      "advice_reviews_run_id_key",
    ].map((name) => ({
      name,
      definition: "fixture",
      unique_index: true,
      usable: true,
    })),
    constraints: [
      "practice_attempts_artwork_id_fkey",
      "advice_reviews_run_id_fkey",
    ].map((name) => ({
      name,
      relation: "fixture",
      definition: "FOREIGN KEY (fixture)",
      validated: true,
      active: true,
    })),
    migrations,
    tables: ["recovery_probe", "practice_attempts"],
  };
  verifyRecovery(expected, before, structuredClone(before));
  const disabled = structuredClone(before);
  disabled.constraints[1]!.active = false;
  assert.throws(
    () => verifyRecovery(expected, disabled, disabled),
    /active foreign key/,
  );
  const invalid = structuredClone(before);
  invalid.indexes[0]!.unique_index = false;
  assert.throws(
    () => verifyRecovery(expected, invalid, invalid),
    /unique index/,
  );
  const drift = structuredClone(before);
  drift.constraints[0]!.definition += " ON DELETE CASCADE";
  assert.throws(
    () => verifyRecovery(expected, before, drift),
    /constraints differ/,
  );
  const replaced = structuredClone(before);
  replaced.migrations[0]!.migration_name = "other";
  assert.throws(() => verifyRecovery(expected, replaced, replaced));
  const altered = structuredClone(before);
  altered.migrations[0]!.checksum = "other";
  assert.throws(() => verifyRecovery(expected, before, altered));
  assert.throws(() =>
    verifyRecovery(expected, before, {
      ...before,
      tables: ["recovery_probe", "unrelated"],
    }),
  );
});
