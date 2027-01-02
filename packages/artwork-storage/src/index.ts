import {
  DeleteObjectCommand,
  GetBucketVersioningCommand,
  ListObjectVersionsCommand,
  type S3Client,
} from "@aws-sdk/client-s3";

const uuid = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const original = new RegExp(
  "^users/" + uuid + "/artworks/" + uuid + "/original\\.(jpg|png|webp)$",
);

async function versions(client: S3Client, Bucket: string, Key: string) {
  const ids = new Set<string>();
  const cursors = new Set<string>();
  let live = false;
  let KeyMarker: string | undefined;
  let VersionIdMarker: string | undefined;
  for (;;) {
    const page = await client.send(
      new ListObjectVersionsCommand({
        Bucket,
        Prefix: Key,
        KeyMarker,
        VersionIdMarker,
      }),
    );
    for (const row of page.Versions ?? []) {
      if (!row.Key || !row.Key.startsWith(Key))
        throw new Error("Unexpected version listing");
      if (row.Key !== Key) continue;
      if (!row.VersionId || typeof row.IsLatest !== "boolean")
        throw new Error("Incomplete artwork version");
      ids.add(row.VersionId);
      live ||= row.IsLatest;
    }
    if (page.IsTruncated === false) return { ids, live };
    const cursor = JSON.stringify([
      page.NextKeyMarker,
      page.NextVersionIdMarker,
    ]);
    if (
      !page.IsTruncated ||
      !page.NextKeyMarker?.startsWith(Key) ||
      !page.NextVersionIdMarker ||
      cursors.has(cursor)
    ) {
      throw new Error("Incomplete artwork version listing");
    }
    cursors.add(cursor);
    KeyMarker = page.NextKeyMarker;
    VersionIdMarker = page.NextVersionIdMarker;
  }
}

/** Read-only inspection, including versions hidden behind a deletion marker. */
export async function inspectDeletedOriginal(
  client: S3Client,
  Bucket: string,
  Key: string,
  userId: string,
) {
  if (!original.test(Key) || Key.split("/")[1] !== userId)
    throw new Error("Unexpected artwork owner or key");
  const { ids, live } = await versions(client, Bucket, Key);
  return { dataVersions: ids.size, live };
}

/** For claimed upload cancellations and scheduled deletions. Keep tombstones. */
export async function deleteArtworkOriginal(
  client: S3Client,
  Bucket: string,
  Key: string,
  allowVersionPurge = false,
) {
  if (!original.test(Key)) throw new Error("Unexpected artwork object key");
  const { Status } = await client.send(
    new GetBucketVersioningCommand({ Bucket }),
  );
  if (Status === undefined) {
    await client.send(new DeleteObjectCommand({ Bucket, Key }));
  } else {
    if (Status !== "Enabled" && Status !== "Suspended")
      throw new Error("Unknown bucket versioning state");
    const before = await versions(client, Bucket, Key);
    if (!before.ids.size) return;
    if (!allowVersionPurge)
      throw new Error("Artwork version purge requires explicit approval");
    // Hide the current version first so deleting it cannot expose older bytes.
    if (before.live) {
      const hidden = await client.send(
        new DeleteObjectCommand({ Bucket, Key }),
      );
      if (!hidden.DeleteMarker)
        throw new Error("Artwork delete marker not confirmed");
    }
    const hiddenVersions = before.live
      ? await versions(client, Bucket, Key)
      : before;
    if (hiddenVersions.live)
      throw new Error("Artwork still visible after deletion");
    for (const VersionId of hiddenVersions.ids) {
      if (!before.ids.has(VersionId))
        throw new Error("Artwork versions changed during deletion");
      await client.send(new DeleteObjectCommand({ Bucket, Key, VersionId }));
    }
  }
  if ((await versions(client, Bucket, Key)).ids.size)
    throw new Error("Artwork data versions remain");
}
