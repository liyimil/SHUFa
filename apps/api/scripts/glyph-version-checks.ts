import {
  ListObjectVersionsCommand,
  type ListObjectVersionsOutput,
} from "@aws-sdk/client-s3";

const prefix = "content/glyphs/";

export async function auditVersions(
  client: {
    send(command: ListObjectVersionsCommand): Promise<ListObjectVersionsOutput>;
  },
  origin: URL,
  bucket: string,
  request: typeof fetch = fetch,
  pageSize = 1000,
) {
  if (!/^[a-z0-9][a-z0-9.-]*[a-z0-9]$/.test(bucket))
    throw new Error("Invalid bucket");
  const counts = {
    versions: 0,
    noncurrent: 0,
    deleteMarkers: 0,
    anonymousReads: 0,
    unverified: 0,
  };
  const seen = new Set<string>();
  let KeyMarker: string | undefined;
  let VersionIdMarker: string | undefined;
  for (;;) {
    const page = await client.send(
      new ListObjectVersionsCommand({
        Bucket: bucket,
        Prefix: prefix,
        KeyMarker,
        VersionIdMarker,
        MaxKeys: pageSize,
      }),
    );
    counts.deleteMarkers += page.DeleteMarkers?.length ?? 0;
    for (const version of page.Versions ?? []) {
      counts.versions++;
      if (version.IsLatest === false) counts.noncurrent++;
      const key = version.Key;
      const id = version.VersionId;
      if (
        !key?.startsWith(prefix) ||
        !id ||
        typeof version.IsLatest !== "boolean" ||
        key.split("/").some((part) => !part || part === "." || part === "..")
      ) {
        counts.unverified++;
        continue;
      }
      const path = key.split("/").map(encodeURIComponent).join("/");
      const url = new URL("/" + bucket + "/" + path, origin.origin);
      url.searchParams.set("versionId", id);
      const response = await request(url, {
        headers: { Range: "bytes=0-0" },
        redirect: "manual",
        signal: AbortSignal.timeout(10000),
      });
      await response.body?.cancel();
      if (response.ok) counts.anonymousReads++;
      else if (![401, 403].includes(response.status)) counts.unverified++;
    }
    if (page.IsTruncated === false) break;
    // A page can end in the middle of a key's version history.
    const cursor = JSON.stringify([
      page.NextKeyMarker,
      page.NextVersionIdMarker,
    ]);
    if (
      !page.IsTruncated ||
      !page.NextKeyMarker?.startsWith(prefix) ||
      !page.NextVersionIdMarker ||
      seen.has(cursor)
    ) {
      throw new Error("Incomplete version listing");
    }
    seen.add(cursor);
    KeyMarker = page.NextKeyMarker;
    VersionIdMarker = page.NextVersionIdMarker;
  }
  return counts;
}
