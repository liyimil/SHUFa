import assert from "node:assert/strict";
import { it } from "node:test";
import {
  DeleteObjectCommand,
  GetBucketVersioningCommand,
  ListObjectVersionsCommand,
  type S3Client,
} from "@aws-sdk/client-s3";
import {
  deleteArtworkOriginal,
  inspectDeletedOriginal,
} from "@calligraphy/artwork-storage";

const id = "a5a04cf0-1234-4321-abcd-123456789abc";
const Key = "users/" + id + "/artworks/" + id + "/original.jpg";
function fixture(Status: string | undefined) {
  const writes: string[] = [];
  const data = new Set(Status ? ["a", "b"] : ["null"]);
  let visible = true;
  const client = {
    async send(command: unknown) {
      if (command instanceof GetBucketVersioningCommand) return { Status };
      if (command instanceof ListObjectVersionsCommand) {
        assert.equal(command.input.Prefix, Key);
        const first = !command.input.KeyMarker;
        return {
          IsTruncated: first,
          NextKeyMarker: Key,
          NextVersionIdMarker: "a",
          Versions: [
            { Key: Key + ".other", VersionId: "sibling", IsLatest: true },
            ...[...data]
              .filter((v) => (v === "a") === first)
              .map((v) => ({
                Key,
                VersionId: v,
                IsLatest: visible && v !== "a",
              })),
          ],
        };
      }
      assert.ok(command instanceof DeleteObjectCommand);
      assert.equal(command.input.Key, Key);
      const version = command.input.VersionId;
      writes.push(version ?? "hide");
      if (!version) {
        visible = false;
        if (Status !== "Enabled") data.delete("null");
        return { DeleteMarker: !!Status };
      }
      assert.equal(visible, false);
      if (version !== "locked") data.delete(version);
      return {};
    },
  } as unknown as S3Client;
  return { client, writes, data };
}

it("audits exact deleted keys without reading bytes or mutating storage", async () => {
  const { client, writes } = fixture("Enabled");
  await assert.rejects(
    inspectDeletedOriginal(client, "private", Key, "other"),
    /owner/,
  );
  assert.deepEqual(await inspectDeletedOriginal(client, "private", Key, id), {
    dataVersions: 2,
    live: true,
  });
  assert.deepEqual(writes, []);
});

it("requires approval and restricts version purge to the exact user original", async () => {
  const { client, writes } = fixture("Enabled");
  await assert.rejects(
    deleteArtworkOriginal(client, "private", Key),
    /approval/,
  );
  for (const key of [
    Key + ".other",
    "content/glyphs/x/glyph.webp",
    Key + "/../original.png",
  ]) {
    await assert.rejects(
      deleteArtworkOriginal(client, "private", key, true),
      /Unexpected/,
    );
  }
  assert.deepEqual(writes, []);
  await deleteArtworkOriginal(client, "private", Key, true);
  await deleteArtworkOriginal(client, "private", Key, true);
  assert.deepEqual(writes, ["hide", "a", "b"]);
});

it("does not report success if a protected version remains", async () => {
  const { client, data } = fixture("Enabled");
  data.add("locked");
  await assert.rejects(
    deleteArtworkOriginal(client, "private", Key, true),
    /remain/,
  );
});

it("preserves the null tombstone on suspended buckets and checks unversioned deletes", async () => {
  const suspended = fixture("Suspended");
  suspended.data.add("null");
  await deleteArtworkOriginal(suspended.client, "private", Key, true);
  assert.deepEqual(suspended.writes, ["hide", "a", "b"]);
  const plain = fixture(undefined);
  await deleteArtworkOriginal(plain.client, "private", Key);
  assert.deepEqual(plain.writes, ["hide"]);
});
