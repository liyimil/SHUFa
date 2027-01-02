import {
  deleteArtwork,
  waitForArtworkDeletion,
  type ArtworkDeletionView,
  type PracticeView,
} from "./api";

export function withoutArtwork(record: PracticeView, id: string): PracticeView {
  const attempts = record.attempts.filter((a) => a.artworkId !== id);
  return attempts.length === record.attempts.length
    ? record
    : { ...record, attempts };
}

// The first accepted DELETE revokes access. Only DELETED proves physical cleanup.
export async function cleanArtwork(input: {
  baseUrl: string;
  token: string;
  artworkId: string;
  onRevoked: () => void;
  fetcher?: typeof fetch;
  attempts?: number;
}): Promise<ArtworkDeletionView["status"]> {
  const { baseUrl, token, artworkId, fetcher } = input;
  let deletionId: string | undefined;
  function checked(view: ArtworkDeletionView) {
    if (
      view.artworkId !== artworkId ||
      !view.deletionId ||
      (deletionId && deletionId !== view.deletionId) ||
      !["FAILED", "DELETION_PENDING", "DELETED"].includes(view.status)
    )
      throw new Error("无法核对删除任务。");
    deletionId = view.deletionId;
    return view;
  }
  let result = checked(await deleteArtwork(baseUrl, token, artworkId, fetcher));
  input.onRevoked();
  for (let retry = 0; retry <= 1; retry++) {
    if (result.status === "DELETION_PENDING") {
      result = checked(
        await waitForArtworkDeletion(baseUrl, token, result.deletionId, {
          fetcher,
          attempts: input.attempts,
        }),
      );
    }
    if (result.status !== "FAILED" || retry === 1) return result.status;
    result = checked(await deleteArtwork(baseUrl, token, artworkId, fetcher));
  }
  return result.status;
}
