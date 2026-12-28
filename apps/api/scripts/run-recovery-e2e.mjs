import {
  CreateBucketCommand,
  DeleteBucketCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetBucketVersioningCommand,
  GetObjectCommand,
  ListObjectVersionsCommand,
  PutBucketVersioningCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import dotenv from "dotenv";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { deleteArtworkOriginal } from "../../worker/src/artwork-storage.ts";
import { spawn } from "node:child_process";
import path from "node:path";
import pg from "pg";
import { auditVersions } from "./glyph-version-checks.ts";
import {
  migrationNames,
  requireLocalRecovery,
  verifyRecovery,
} from "./recovery-checks.ts";

const { Client } = pg;
const root = path.resolve(import.meta.dirname, "../../..");
dotenv.config({ path: path.join(root, ".env") });

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required.");
const parsedDatabaseUrl = new URL(databaseUrl);
requireLocalRecovery(parsedDatabaseUrl, process.env.S3_ENDPOINT);
const sourceDatabase = parsedDatabaseUrl.pathname.slice(1);
const databaseUser = decodeURIComponent(parsedDatabaseUrl.username);
const suffix = randomBytes(8).toString("hex");
const temporaryDatabase = `calligraphy_recovery_${suffix}`;
const temporaryBucket = `calligraphy-recovery-${suffix}`;
const objectKey = "content/glyphs/recovery/probe.bin";
const nullEnvFile = process.platform === "win32" ? "NUL" : "/dev/null";
const pnpmExecutable = process.env.npm_execpath ? process.execPath : "pnpm";
const pnpmPrefix = process.env.npm_execpath ? [process.env.npm_execpath] : [];
const databasePrefix = "calligraphy_recovery_";
const bucketPrefix = "calligraphy-recovery-";
let databaseCreated = false;
let bucketCreated = false;

const s3 = new S3Client({
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY,
    secretAccessKey: process.env.S3_SECRET_KEY,
  },
  endpoint: process.env.S3_ENDPOINT,
  forcePathStyle: true,
  region: process.env.S3_REGION ?? "local",
});

function assertTemporaryDatabaseName(value) {
  if (
    !value.startsWith(databasePrefix) ||
    !/^calligraphy_recovery_[a-f0-9]{16}$/.test(value) ||
    value === sourceDatabase
  ) {
    throw new Error(`Refusing destructive database operation for ${value}.`);
  }
}

function assertTemporaryBucketName(value) {
  if (
    !value.startsWith(bucketPrefix) ||
    !/^calligraphy-recovery-[a-f0-9]{16}$/.test(value)
  ) {
    throw new Error(`Refusing destructive bucket operation for ${value}.`);
  }
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function temporaryDatabaseUrl() {
  const value = new URL(databaseUrl);
  value.pathname = `/${temporaryDatabase}`;
  return value.toString();
}

async function runProcess(
  command,
  args,
  { capture = false, environment = process.env, input } = {},
) {
  return new Promise((resolve, reject) => {
    const stdout = [];
    const child = spawn(command, args, {
      cwd: root,
      env: environment,
      stdio: [
        input ? "pipe" : "ignore",
        capture ? "pipe" : "inherit",
        "inherit",
      ],
      windowsHide: true,
    });
    if (capture) child.stdout.on("data", (chunk) => stdout.push(chunk));
    child.once("error", reject);
    child.once("close", (code) => {
      if (code === 0) resolve(capture ? Buffer.concat(stdout) : undefined);
      else reject(new Error(`${command} exited with code ${String(code)}.`));
    });
    if (input) {
      child.stdin.once("error", reject);
      child.stdin.end(input);
    }
  });
}

function composeEnvironment() {
  return { ...process.env, COMPOSE_DISABLE_ENV_FILE: "true" };
}

function runCompose(args, options = {}) {
  return runProcess("docker", ["compose", "--env-file", nullEnvFile, ...args], {
    ...options,
    environment: composeEnvironment(),
  });
}

async function withDatabase(connectionString, operation) {
  const client = new Client({
    connectionString,
    connectionTimeoutMillis: 5_000,
  });
  await client.connect();
  try {
    return await operation(client);
  } finally {
    await client.end();
  }
}

async function createTemporaryDatabase() {
  assertTemporaryDatabaseName(temporaryDatabase);
  await withDatabase(databaseUrl, (client) =>
    client.query(`CREATE DATABASE ${temporaryDatabase}`),
  );
  databaseCreated = true;
}

async function dropTemporaryDatabase() {
  assertTemporaryDatabaseName(temporaryDatabase);
  await withDatabase(databaseUrl, async (client) => {
    await client.query(
      "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()",
      [temporaryDatabase],
    );
    await client.query(`DROP DATABASE IF EXISTS ${temporaryDatabase}`);
  });
  databaseCreated = false;
}

async function applyMigrations() {
  await runProcess(
    pnpmExecutable,
    [
      ...pnpmPrefix,
      "--filter",
      "@calligraphy/api",
      "exec",
      "prisma",
      "migrate",
      "deploy",
      "--config",
      "prisma.config.ts",
    ],
    { environment: { ...process.env, DATABASE_URL: temporaryDatabaseUrl() } },
  );
}

async function databaseFacts(client) {
  const migrations = await client.query(
    'SELECT migration_name, checksum FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name',
  );
  const tables = await client.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name",
  );
  const indexes = await client.query(`
    SELECT i.relname AS name, pg_get_indexdef(i.oid) AS definition,
           x.indisunique AS unique_index, x.indisvalid AND x.indisready AS usable
    FROM pg_index x JOIN pg_class i ON i.oid = x.indexrelid
    WHERE i.relnamespace = 'public'::regnamespace ORDER BY i.relname
  `);
  const constraints = await client.query(`
    SELECT c.conrelid::regclass::text AS relation, c.conname AS name,
           pg_get_constraintdef(c.oid) AS definition, c.convalidated AS validated,
           CASE WHEN c.contype = 'f' THEN EXISTS (
             SELECT 1 FROM pg_trigger t WHERE t.tgconstraint = c.oid
           ) AND NOT EXISTS (
             SELECT 1 FROM pg_trigger t WHERE t.tgconstraint = c.oid
               AND t.tgenabled NOT IN ('O', 'A')
           ) ELSE true END AS active
    FROM pg_constraint c
    WHERE c.connamespace = 'public'::regnamespace AND c.conrelid <> 0
    ORDER BY relation, c.conname
  `);
  return {
    indexes: indexes.rows,
    constraints: constraints.rows,
    migrations: migrations.rows,
    tables: tables.rows.map((row) => row.table_name),
  };
}

async function exerciseDatabaseRecovery() {
  const expected = await migrationNames();
  const fixtureId = `probe-${suffix}`;
  const fixturePayload = `generated-local-recovery-fixture-${suffix}`;
  const fixtureChecksum = sha256(fixturePayload);
  await createTemporaryDatabase();
  await applyMigrations();

  const before = await withDatabase(temporaryDatabaseUrl(), async (client) => {
    await client.query(
      "CREATE TABLE recovery_probe (id text PRIMARY KEY, payload text NOT NULL, checksum_sha256 text NOT NULL)",
    );
    await client.query(
      "INSERT INTO recovery_probe (id, payload, checksum_sha256) VALUES ($1, $2, $3)",
      [fixtureId, fixturePayload, fixtureChecksum],
    );
    return databaseFacts(client);
  });

  const backupStartedAt = performance.now();
  const dump = await runCompose(
    [
      "exec",
      "-T",
      "postgres",
      "pg_dump",
      "--username",
      databaseUser,
      "--format=custom",
      "--no-owner",
      "--no-acl",
      "--dbname",
      temporaryDatabase,
    ],
    { capture: true },
  );
  const backupMs = Math.round(performance.now() - backupStartedAt);
  const backupChecksum = sha256(dump);

  const restoreStartedAt = performance.now();
  await dropTemporaryDatabase();
  await createTemporaryDatabase();
  await runCompose(
    [
      "exec",
      "-T",
      "postgres",
      "pg_restore",
      "--username",
      databaseUser,
      "--dbname",
      temporaryDatabase,
      "--no-owner",
      "--no-acl",
      "--exit-on-error",
    ],
    { input: dump },
  );

  const after = await withDatabase(temporaryDatabaseUrl(), async (client) => {
    const fixture = await client.query(
      "SELECT payload, checksum_sha256 FROM recovery_probe WHERE id = $1",
      [fixtureId],
    );
    if (
      fixture.rowCount !== 1 ||
      fixture.rows[0].payload !== fixturePayload ||
      fixture.rows[0].checksum_sha256 !== fixtureChecksum ||
      sha256(fixture.rows[0].payload) !== fixtureChecksum
    ) {
      throw new Error("Restored database fixture failed its SHA-256 check.");
    }
    return databaseFacts(client);
  });
  const restoreRtoMs = Math.round(performance.now() - restoreStartedAt);

  verifyRecovery(expected, before, after);

  return {
    backupBytes: dump.length,
    backupMs,
    backupSha256: backupChecksum,
    migrationCount: after.migrations.length,
    indexCount: after.indexes.length,
    constraintCount: after.constraints.length,
    observedRpoRows: 0,
    restoreRtoMs,
    tableCount: after.tables.length,
  };
}

async function objectBytes(command) {
  const result = await s3.send(command);
  if (!result.Body) throw new Error("Recovered object had no body.");
  return Buffer.from(await result.Body.transformToByteArray());
}

async function assertCurrentObjectMissing() {
  try {
    await s3.send(
      new GetObjectCommand({ Bucket: temporaryBucket, Key: objectKey }),
    );
  } catch (error) {
    if (error?.$metadata?.httpStatusCode === 404) return;
    throw error;
  }
  throw new Error("Delete marker did not hide the current object version.");
}

async function exerciseObjectRecovery() {
  assertTemporaryBucketName(temporaryBucket);
  await s3.send(new CreateBucketCommand({ Bucket: temporaryBucket }));
  bucketCreated = true;
  await s3.send(
    new PutBucketVersioningCommand({
      Bucket: temporaryBucket,
      VersioningConfiguration: { Status: "Enabled" },
    }),
  );
  const versioning = await s3.send(
    new GetBucketVersioningCommand({ Bucket: temporaryBucket }),
  );
  if (versioning.Status !== "Enabled") {
    throw new Error(
      `Bucket versioning status was ${String(versioning.Status)}.`,
    );
  }

  const original = Buffer.from(`generated-versioned-object-${suffix}`);
  const originalChecksum = sha256(original);
  const uploaded = await s3.send(
    new PutObjectCommand({
      Body: original,
      Bucket: temporaryBucket,
      ContentType: "application/octet-stream",
      Key: objectKey,
    }),
  );
  if (!uploaded.VersionId)
    throw new Error("Upload did not create a version ID.");

  await s3.send(
    new DeleteObjectCommand({ Bucket: temporaryBucket, Key: objectKey }),
  );
  await assertCurrentObjectMissing();
  const versions = await s3.send(
    new ListObjectVersionsCommand({
      Bucket: temporaryBucket,
      Prefix: objectKey,
    }),
  );
  if (
    !versions.Versions?.some(
      (version) =>
        version.Key === objectKey && version.VersionId === uploaded.VersionId,
    ) ||
    !versions.DeleteMarkers?.some((marker) => marker.Key === objectKey)
  ) {
    throw new Error("Object version or delete marker was not retained.");
  }

  const hidden = await auditVersions(
    s3,
    new URL(process.env.S3_ENDPOINT),
    temporaryBucket,
    fetch,
    1,
  );
  if (
    hidden.versions !== 1 ||
    hidden.noncurrent !== 1 ||
    hidden.deleteMarkers !== 1 ||
    hidden.anonymousReads ||
    hidden.unverified
  ) {
    throw new Error("Version audit failed for hidden recovery probe.");
  }
  console.log(
    "PASS: paged audit found one private version behind a delete marker",
  );
  const restoreStartedAt = performance.now();
  const recovered = await objectBytes(
    new GetObjectCommand({
      Bucket: temporaryBucket,
      Key: objectKey,
      VersionId: uploaded.VersionId,
    }),
  );
  if (sha256(recovered) !== originalChecksum) {
    throw new Error("Non-current object version failed its SHA-256 check.");
  }
  const restored = await s3.send(
    new PutObjectCommand({
      Body: recovered,
      Bucket: temporaryBucket,
      ContentType: "application/octet-stream",
      Key: objectKey,
    }),
  );
  if (!restored.VersionId)
    throw new Error("Restore did not create a new version.");
  const current = await objectBytes(
    new GetObjectCommand({ Bucket: temporaryBucket, Key: objectKey }),
  );
  if (!current.equals(original) || sha256(current) !== originalChecksum) {
    throw new Error(
      "Restored current object failed its byte or SHA-256 check.",
    );
  }

  return {
    observedRpoBytes: 0,
    originalVersionId: uploaded.VersionId,
    restoredVersionId: restored.VersionId,
    restoreRtoMs: Math.round(performance.now() - restoreStartedAt),
    sha256: originalChecksum,
    versioning: versioning.Status,
  };
}

async function cleanupBucket() {
  if (!bucketCreated) return;
  assertTemporaryBucketName(temporaryBucket);
  let keyMarker;
  let versionIdMarker;
  let hasMoreVersions = true;
  while (hasMoreVersions) {
    const page = await s3.send(
      new ListObjectVersionsCommand({
        Bucket: temporaryBucket,
        KeyMarker: keyMarker,
        VersionIdMarker: versionIdMarker,
      }),
    );
    const objects = [
      ...(page.Versions ?? []),
      ...(page.DeleteMarkers ?? []),
    ].flatMap(({ Key, VersionId }) =>
      Key && VersionId ? [{ Key, VersionId }] : [],
    );
    if (objects.length > 0) {
      const deleted = await s3.send(
        new DeleteObjectsCommand({
          Bucket: temporaryBucket,
          Delete: { Objects: objects, Quiet: true },
        }),
      );
      if (deleted.Errors?.length) {
        throw new Error(
          `Failed to clean ${deleted.Errors.length} object versions.`,
        );
      }
    }
    keyMarker = page.NextKeyMarker;
    versionIdMarker = page.NextVersionIdMarker;
    hasMoreVersions = page.IsTruncated === true;
  }
  await s3.send(new DeleteBucketCommand({ Bucket: temporaryBucket }));
  bucketCreated = false;
}

async function cleanup() {
  const failures = [];
  try {
    await cleanupBucket();
  } catch (error) {
    failures.push(error);
  }
  if (databaseCreated) {
    try {
      await dropTemporaryDatabase();
    } catch (error) {
      failures.push(error);
    }
  }
  s3.destroy();
  if (failures.length > 0)
    throw new AggregateError(failures, "Recovery cleanup failed.");
}

async function exerciseVersionedArtworkDeletion() {
  assertTemporaryBucketName(temporaryBucket);
  if (!bucketCreated) throw new Error("Missing disposable storage fixture");
  const Key = `users/${randomUUID()}/artworks/${randomUUID()}/original.jpg`;
  const sibling = Key + ".other";
  for (const target of [Key, Key, sibling]) {
    await s3.send(
      new PutObjectCommand({
        Bucket: temporaryBucket,
        Key: target,
        Body: randomBytes(24),
      }),
    );
  }
  await deleteArtworkOriginal(s3, temporaryBucket, Key, true);
  await deleteArtworkOriginal(s3, temporaryBucket, Key, true);
  const page = await s3.send(
    new ListObjectVersionsCommand({ Bucket: temporaryBucket, Prefix: Key }),
  );
  if (
    page.IsTruncated !== false ||
    page.Versions?.length !== 1 ||
    page.Versions[0].Key !== sibling ||
    page.DeleteMarkers?.length !== 1 ||
    page.DeleteMarkers[0].Key !== Key
  ) {
    throw new Error("Unexpected data after isolated artwork deletion");
  }
  console.log(
    "PASS: versioned artwork deletion removed both revisions, retained one marker and preserved the sibling",
  );
}

async function main() {
  assertTemporaryDatabaseName(temporaryDatabase);
  assertTemporaryBucketName(temporaryBucket);
  await runCompose(["up", "-d", "--wait"]);
  const startedAt = new Date();
  const database = await exerciseDatabaseRecovery();
  console.log(
    `[1/2] PASS: isolated PostgreSQL restore preserved ${database.migrationCount} migrations, ${database.tableCount} tables, and the fixture checksum`,
  );
  const objectStorage = await exerciseObjectRecovery();
  await exerciseVersionedArtworkDeletion();
  console.log(
    "[2/2] PASS: versioned MinIO delete marker was recovered to a verified current version",
  );
  console.log("=== Local isolated recovery baseline ===");
  console.log(
    JSON.stringify(
      {
        boundary:
          "generated temporary database and bucket only; no PITR, cloud backup, or production claim",
        database,
        finishedAt: new Date().toISOString(),
        objectStorage,
        startedAt: startedAt.toISOString(),
      },
      null,
      2,
    ),
  );
}

let failure;
try {
  await main();
} catch (error) {
  failure = error;
}
try {
  await cleanup();
} catch (cleanupError) {
  if (failure) console.error("Recovery cleanup also failed.", cleanupError);
  else failure = cleanupError;
}
if (failure) throw failure;
