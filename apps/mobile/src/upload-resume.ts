import {
  ApiRequestError,
  completeArtworkUpload,
  waitForArtworkAnalysis,
} from "./api";

// Never include a signed PUT URL, token or photo in a checkpoint.
export interface UploadCheckpoint {
  requestId: string;
  stage: "confirm" | "analysis";
  id: string;
}

export async function resumeSubmission(input: {
  baseUrl: string;
  requestId: string;
  token: string;
  signal: AbortSignal;
  checkpoint: UploadCheckpoint | null;
  transfer: () => Promise<string>;
  save: (checkpoint: UploadCheckpoint | null) => void | Promise<void>;
  onConfirmed: (artworkId: string) => Promise<void>;
  fetcher?: typeof fetch;
  attempts?: number;
}) {
  let current = input.checkpoint;
  if (!current || current.requestId !== input.requestId) {
    const uploadId = await input.transfer();
    current = { requestId: input.requestId, stage: "confirm", id: uploadId };
    await input.save(current);
  }
  if (current.stage === "confirm") {
    try {
      const result = await completeArtworkUpload(
        input.baseUrl,
        input.token,
        current.id,
        input.fetcher,
        input.signal,
      );
      current = {
        requestId: input.requestId,
        stage: "analysis",
        id: result.artworkId,
      };
      await input.save(current);
      await input.onConfirmed(result.artworkId);
    } catch (error) {
      if (
        error instanceof ApiRequestError &&
        error.code === "UPLOAD_OBJECT_NOT_FOUND"
      ) {
        await input.save(null);
      }
      throw error;
    }
  }
  const result = await waitForArtworkAnalysis(
    input.baseUrl,
    input.token,
    current.id,
    {
      signal: input.signal,
      fetcher: input.fetcher,
      attempts: input.attempts ?? 30,
    },
  );
  if (result.artworkId !== current.id)
    throw new Error("作品编号不一致，请重新查询。");
  return result;
}
