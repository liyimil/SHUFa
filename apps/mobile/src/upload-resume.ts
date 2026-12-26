import {
  ApiRequestError,
  completeArtworkUpload,
  getPractice,
  type PracticeView,
  waitForArtworkAnalysis,
} from "./api";

// Never include a signed PUT URL, token or photo in a checkpoint.
export interface UploadCheckpoint {
  requestId: string;
  stage: "confirm" | "analysis";
  id: string;
  practiceId?: string;
  expectedGlyphId?: string;
}

export async function resumeSubmission(input: {
  baseUrl: string;
  requestId: string;
  token: string;
  signal: AbortSignal;
  checkpoint: UploadCheckpoint | null;
  practiceId?: string;
  expectedGlyphId?: string;
  restorePractice?: (practice: PracticeView) => void;
  transfer: () => Promise<string>;
  save: (checkpoint: UploadCheckpoint | null) => void | Promise<void>;
  onConfirmed: (artworkId: string) => Promise<void>;
  fetcher?: typeof fetch;
  attempts?: number;
}) {
  let current = input.checkpoint;
  if (input.practiceId && !input.expectedGlyphId)
    throw new Error("无法核对复练范字，请重新打开练习。");
  if (
    current?.requestId === input.requestId &&
    current.practiceId &&
    (!current.expectedGlyphId ||
      (input.practiceId && input.expectedGlyphId !== current.expectedGlyphId))
  )
    throw new Error("复练范字已变化或无法核对，请重新打开原练习并选择作品。");
  if (
    current &&
    current.requestId === input.requestId &&
    current.practiceId !== input.practiceId
  ) {
    if (!current.practiceId || input.practiceId || !input.restorePractice)
      throw new Error("当前练习与上传记录不一致。");
    const original = await getPractice(
      input.baseUrl,
      input.token,
      current.practiceId,
      input.fetcher,
    );
    if (
      original.id !== current.practiceId ||
      !original.character ||
      !original.master?.glyphId ||
      original.master.glyphId !== current.expectedGlyphId
    )
      throw new Error("无法核对原练习记录。");
    input.restorePractice(original);
  }
  if (!current || current.requestId !== input.requestId) {
    const uploadId = await input.transfer();
    current = { requestId: input.requestId, stage: "confirm", id: uploadId };
    if (input.practiceId) {
      current.practiceId = input.practiceId;
      current.expectedGlyphId = input.expectedGlyphId;
    }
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
        ...current,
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
