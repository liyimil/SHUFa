import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

export function requireLocalRecovery(
  database: URL,
  endpoint: string | undefined,
) {
  if (
    !["postgres:", "postgresql:"].includes(database.protocol) ||
    !["localhost", "127.0.0.1"].includes(database.hostname) ||
    database.port !== "15432" ||
    database.pathname !== "/calligraphy" ||
    database.search ||
    database.hash ||
    !endpoint ||
    !/^http:\/\/(localhost|127\.0\.0\.1):9000\/?$/.test(endpoint)
  )
    throw new Error(
      "Recovery requires the local Compose database and object store.",
    );
}

export async function migrationNames() {
  const dir = path.join(import.meta.dirname, "../prisma/migrations");
  const names = (await readdir(dir, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  assert.ok(names.length, "No migrations found");
  for (const name of names) {
    const sql = await readFile(path.join(dir, name, "migration.sql"), "utf8");
    assert.ok(sql.trim(), `Empty migration: ${name}`);
  }
  return names;
}

interface Facts {
  indexes: {
    name: string;
    definition: string;
    unique_index: boolean;
    usable: boolean;
  }[];
  constraints: {
    relation: string;
    name: string;
    definition: string;
    validated: boolean;
    active: boolean;
  }[];
  migrations: { migration_name: string; checksum: string }[];
  tables: string[];
}

export function verifyRecovery(
  expected: string[],
  before: Facts,
  after: Facts,
) {
  assert.deepEqual(
    before.migrations.map((row) => row.migration_name).sort(),
    expected,
  );
  assert.ok(before.tables.includes("recovery_probe"));
  for (const name of [
    "practice_attempts_artwork_id_key",
    "practice_attempts_session_id_sequence_key",
    "advice_reviews_run_id_key",
  ]) {
    assert.ok(
      before.indexes.some(
        (row) => row.name === name && row.unique_index && row.usable,
      ),
      `Missing valid unique index: ${name}`,
    );
  }
  for (const name of [
    "practice_attempts_artwork_id_fkey",
    "advice_reviews_run_id_fkey",
  ]) {
    assert.ok(
      before.constraints.some(
        (row) =>
          row.name === name &&
          row.validated &&
          row.active &&
          row.definition.startsWith("FOREIGN KEY"),
      ),
      `Missing active foreign key: ${name}`,
    );
  }
  assert.deepEqual(
    after,
    before,
    "Restored migrations, tables, indexes or constraints differ",
  );
}
