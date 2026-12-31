import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex } from "@noble/hashes/utils";
import type { PublicFetch } from "./public-catalog";

// Entries come from the reviewed build manifest only, never search responses.
export type Scan = {
  accession: string;
  bytes: number;
  sha256: string;
  license: "CC0";
  review: "approved" | "pending" | "withdrawn";
};
export type ScanFiles = {
  list: () => { name: string; size: number }[];
  read: (name: string) => Promise<Uint8Array>;
  publish: (name: string, data: Uint8Array) => void;
  remove: (name: string) => void;
};
const owned = /^cma-[a-f0-9]{64}\.jpg$/;
const filename = (scan: Scan) => "cma-" + scan.sha256 + ".jpg";
function allowed(scan: Scan) {
  return (
    scan.review === "approved" &&
    scan.license === "CC0" &&
    /^\d{4}\.\d+(?:\.\d+)?$/.test(scan.accession) &&
    Number.isSafeInteger(scan.bytes) &&
    scan.bytes > 0 &&
    scan.bytes <= 8000000 &&
    owned.test(filename(scan))
  );
}
function valid(scan: Scan, data: Uint8Array) {
  return (
    data.length === scan.bytes &&
    data[0] === 255 &&
    data[1] === 216 &&
    bytesToHex(sha256(data)) === scan.sha256
  );
}
export class ScanCache {
  private generation = 0;
  private scans = new Map<string, Scan>();
  constructor(
    private files: ScanFiles,
    manifest: readonly Scan[],
  ) {
    for (const scan of manifest) {
      if (this.scans.has(scan.accession)) throw Error("Ambiguous scan");
      this.scans.set(scan.accession, { ...scan });
    }
  }
  usage() {
    return this.files
      .list()
      .filter((f) => owned.test(f.name))
      .reduce((sum, f) => sum + f.size, 0);
  }
  clean(all = false) {
    this.generation++;
    const keep = new Set(
      [...this.scans.values()].filter(allowed).map(filename),
    );
    for (const f of this.files.list())
      if (owned.test(f.name) && (all || !keep.has(f.name)))
        this.files.remove(f.name);
  }
  async load(id: string, signal: AbortSignal, send?: PublicFetch) {
    const scan = this.scans.get(id);
    if (!scan || !allowed(scan)) throw Error("Unavailable scan");
    const name = filename(scan),
      version = this.generation;
    const check = () => {
      if (signal.aborted || version !== this.generation)
        throw Error("Cancelled scan");
    };
    check();
    const file = this.files.list().find((f) => f.name === name);
    if (file) {
      const data =
        file.size === scan.bytes ? await this.files.read(name) : null;
      check();
      if (data && valid(scan, data)) return name;
      this.files.remove(name);
    }
    if (!send) return null;
    const url =
      "https://openaccess-cdn.clevelandart.org/" + id + "/" + id + "_print.jpg";
    const res = await send(url, {
      method: "GET",
      credentials: "omit",
      redirect: "error",
      signal,
      headers: { Accept: "image/jpeg" },
    });
    check();
    if (
      res.status !== 200 ||
      res.redirected ||
      res.url !== url ||
      res.headers.get("content-type") !== "image/jpeg" ||
      res.headers.get("content-length") !== String(scan.bytes) ||
      /private|no-store/i.test(res.headers.get("cache-control") ?? "") ||
      !res.body
    )
      throw Error("Unexpected scan response");
    const reader = res.body.getReader();
    const bytes = new Uint8Array(scan.bytes);
    let offset = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        check();
        if (done) break;
        if (value.length > bytes.length - offset) throw Error("Oversized scan");
        bytes.set(value, offset);
        offset += value.length;
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    check();
    if (offset !== scan.bytes || !valid(scan, bytes))
      throw Error("Corrupt scan");
    this.files.publish(name, bytes);
    return name;
  }
}
