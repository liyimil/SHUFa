import { Directory, File, Paths } from "expo-file-system";
import { ScanCache, type Scan, type ScanFiles } from "./scan-cache";
import { scrolls } from "./liang";

// Build-time allowlist. Never import the unreviewed research ledger here.
type Edition = Scan & {
  title: string;
  credit: string;
  width: number;
  height: number;
};
const editions: readonly Edition[] = [];
export const downloads = editions.filter(
  (item) =>
    item.review === "approved" &&
    !Object.values(scrolls).some((axis) => axis.id === item.accession),
);
const directory = new Directory(Paths.cache, "museum-prints-v1");
const staging = new File(directory, "incoming.part");
function file(name: string) {
  if (!/^cma-[a-f0-9]{64}\.jpg$/.test(name))
    throw Error("Invalid scan filename");
  return new File(directory, name);
}
const files: ScanFiles = {
  list: () =>
    directory.exists
      ? directory
          .list()
          .flatMap((entry) =>
            entry instanceof File
              ? [{ name: entry.name, size: entry.size }]
              : [],
          )
      : [],
  read: (name) => file(name).bytes(),
  remove: (name) => file(name).delete(),
  publish(name, bytes) {
    const target = file(name);
    directory.create({ idempotent: true, intermediates: true });
    // Expo changes the URI of the moved File; use a separate temporary handle.
    const temp = new File(staging.uri);
    try {
      temp.create({ overwrite: true });
      temp.write(bytes);
      if (temp.size !== bytes.length) throw Error("Incomplete scan");
      temp.moveSync(target, { overwrite: true });
    } finally {
      if (staging.exists) staging.delete();
    }
  },
};
const cache = new ScanCache(files, downloads);
export function scanUsage(clear = false) {
  if (staging.exists) staging.delete();
  cache.clean(clear);
  return cache.usage();
}
export async function scanUri(
  id: string,
  signal: AbortSignal,
  send?: Parameters<ScanCache["load"]>[2],
) {
  const name = await cache.load(id, signal, send);
  return name ? file(name).uri : null;
}
