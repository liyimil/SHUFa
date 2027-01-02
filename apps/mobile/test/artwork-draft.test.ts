import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  clearArtworkDraft,
  changeDraftReference,
  type ArtworkDraftStore,
  markArtworkDraftSubmitted,
  restoreArtworkDraft,
  savePendingUpload,
  saveArtworkDraft,
  updateArtworkDraft,
  verifyDraftContent,
} from "../src/artwork-draft";
import { resumeSubmission, type UploadCheckpoint } from "../src/upload-resume";
import { baselines, compareInk } from "../src/ink";
import { practicePrompt } from "../src/liang";

class MemoryDraftStore implements ArtworkDraftStore {
  clearCount = 0;
  files = new Map<string, number>();
  metadata: string | null = null;
  readonly root = "file:///documents/calligraphy-artwork-draft-v1/";
  sourceSize = 1_024;
  storedChecksum = "a".repeat(32);
  async checksum(uri: string) {
    return this.isOwnedImage(uri) ? this.storedChecksum : "a".repeat(32);
  }

  async clear(): Promise<void> {
    this.clearCount += 1;
    this.files.clear();
    this.metadata = null;
  }

  async copyImage(
    _sourceUri: string,
    fileName: string,
  ): Promise<{ size: number; uri: string }> {
    const uri = `${this.root}${fileName}`;
    this.files.set(uri, this.sourceSize);
    return { size: this.sourceSize, uri };
  }

  async deleteImage(uri: string): Promise<void> {
    this.files.delete(uri);
  }

  async getImageSize(uri: string): Promise<number | null> {
    return this.files.get(uri) ?? null;
  }

  isOwnedImage(uri: string): boolean {
    return uri.startsWith(this.root) && !uri.endsWith("metadata.json");
  }

  async readMetadata(): Promise<string | null> {
    return this.metadata;
  }

  async writeMetadata(value: string): Promise<void> {
    this.metadata = value;
  }
}

function selectedInput(uploadRequestId = "mobile-request-1") {
  return {
    fileSize: 1_024,
    height: 1_200,
    mimeType: "image/jpeg",
    uploadRequestId,
    uri: "file:///picker/cropped.jpg",
    width: 1_200,
  };
}

describe("mobile artwork draft", () => {
  it("uses the selected master's evidence after changing and reopening the same water draft", async () => {
    const store = new MemoryDraftStore();
    const wen = { char: "水", face: 3 } as const;
    const song = { char: "水", face: 4 } as const;
    const original = await saveArtworkDraft(store, {
      ...selectedInput(),
      reference: wen,
    });
    let current = original;
    for (const expected of [song, wen]) {
      await changeDraftReference(store, current, expected);
      const reopened = await restoreArtworkDraft(store);
      assert.ok(reopened?.reference);
      assert.deepEqual(reopened, { ...original, reference: expected });
      const { face, char } = reopened.reference;
      const model = baselines[face]![char]!;
      const hint = compareInk(0.99, model);
      assert.match(
        hint,
        expected === song ? /原帖 0\.85。.*相对较宽/ : /原帖 0\.98。宽高接近/,
      );
      assert.match(
        practicePrompt(char, face)!,
        expected === song ? /回环/ : /回挑/,
      );
      current = reopened;
    }
    assert.equal(store.files.size, 1);
  });
  it("changes only the draft reference and rejects superseded or submitted images", async () => {
    const store = new MemoryDraftStore();
    const original = await saveArtworkDraft(store, selectedInput());
    const reference = { char: "水", face: 4 } as const;
    await changeDraftReference(store, original, reference);
    assert.deepEqual(await restoreArtworkDraft(store), {
      ...original,
      reference,
    });
    const other = await saveArtworkDraft(store, selectedInput("other"));
    await assert.rejects(changeDraftReference(store, original, reference));
    assert.deepEqual(await restoreArtworkDraft(store), other);
    await markArtworkDraftSubmitted(store, other);
    await assert.rejects(changeDraftReference(store, other, reference));
  });
  it("preserves the original museum glyph on restart and replacement", async () => {
    const store = new MemoryDraftStore();
    const reference = { char: "水", face: 4 } as const;
    const draft = await saveArtworkDraft(store, {
      ...selectedInput(),
      reference,
    });
    await updateArtworkDraft(store, draft);
    assert.equal(
      JSON.parse(store.metadata!).reference.sourceId,
      "cma:1961.421.2:v1:3",
    );
    assert.deepEqual((await restoreArtworkDraft(store))?.reference, reference);
    await assert.rejects(
      saveArtworkDraft(store, {
        ...selectedInput("invalid"),
        reference: { char: "山", face: 4 },
      }),
    );
    assert.deepEqual((await restoreArtworkDraft(store))?.reference, reference);
    await saveArtworkDraft(store, {
      ...selectedInput("new"),
      reference: { char: "水", face: 3 },
    });
    assert.deepEqual((await restoreArtworkDraft(store))?.reference, {
      char: "水",
      face: 3,
    });
  });
  it("keeps an unassigned photo recoverable without trusting invalid reference data", async () => {
    const store = new MemoryDraftStore();
    const draft = await saveArtworkDraft(store, selectedInput());
    assert.deepEqual(await restoreArtworkDraft(store), draft);
    store.metadata = JSON.stringify({
      ...JSON.parse(store.metadata!),
      reference: { char: "山", face: 4 },
    });
    assert.deepEqual(await restoreArtworkDraft(store), draft);
  });
  const owner = "anonymous-1";
  const baseUrl = "https://api.example.test/v1";
  it("rejects a same-size change during copy, upload, renewal and restart", async () => {
    const store = new MemoryDraftStore();
    const first = await saveArtworkDraft(store, selectedInput());
    store.storedChecksum = "b".repeat(32);
    await assert.rejects(
      saveArtworkDraft(store, selectedInput("replacement")),
      /内容已变化/,
    );
    assert.deepEqual([...store.files.keys()], [first.uri]);
    await assert.rejects(verifyDraftContent(store, first), /内容已变化/);
    await assert.rejects(updateArtworkDraft(store, first), /内容已变化/);
    await assert.rejects(restoreArtworkDraft(store), /内容已变化/);
    assert.equal(store.files.size, 0);
  });

  it("upgrades legacy drafts without changing their timestamp or retry identity", async () => {
    const store = new MemoryDraftStore();
    const draft = await saveArtworkDraft(store, selectedInput());
    const legacy = JSON.parse(store.metadata!);
    delete legacy.localChecksum;
    legacy.version = 1;
    store.metadata = JSON.stringify(legacy);
    assert.deepEqual(await restoreArtworkDraft(store), draft);
    assert.deepEqual(JSON.parse(store.metadata!), {
      ...legacy,
      version: 2,
      localChecksum: draft.localChecksum,
    });
    store.storedChecksum = "b".repeat(32);
    await assert.rejects(restoreArtworkDraft(store), /内容已变化/);
  });
  it("reopens the original repeat before completion and again before polling after restart", async () => {
    const store = new MemoryDraftStore();
    const draft = await saveArtworkDraft(store, selectedInput());
    const calls: string[] = [];
    const original = {
      id: "repeat",
      character: "永",
      master: { glyphId: "glyph" },
    };
    async function launch(
      practiceId?: string,
      returnedId = "repeat",
      glyphId = "glyph",
    ) {
      let checkpoint: UploadCheckpoint | null = null;
      await restoreArtworkDraft(store, async (p) => {
        checkpoint = p;
        return true;
      });
      return resumeSubmission({
        baseUrl,
        token: "token",
        signal: new AbortController().signal,
        requestId: draft.uploadRequestId,
        checkpoint,
        practiceId,
        expectedGlyphId: practiceId ? original.master.glyphId : undefined,
        attempts: 1,
        transfer: async () => {
          calls.push("PUT");
          return "upload";
        },
        save: async (next) => {
          assert.equal(next?.practiceId, original.id);
          assert.equal(next?.expectedGlyphId, original.master.glyphId);
          assert.ok(next);
          await savePendingUpload(store, draft, { ...next, owner, baseUrl });
        },
        restorePractice: (p) => {
          assert.deepEqual(p, original);
          calls.push("restore");
        },
        onConfirmed: async () => {},
        fetcher: async (url) => {
          const path = String(url).slice(baseUrl.length);
          calls.push(path);
          if (path === "/practices/repeat")
            return Response.json({
              ...original,
              id: returnedId,
              master: { glyphId },
            });
          if (
            calls.length === 2 ||
            (path === "/artworks/art" &&
              calls.filter((p) => p === path).length === 1)
          )
            throw new Error("offline");
          return Response.json({
            artworkId: "art",
            analysis: { status: "PASSED" },
          });
        },
      });
    }
    await assert.rejects(launch("repeat"), /offline/);
    await assert.rejects(launch("another"), /不一致/);
    await assert.rejects(launch(undefined, "another"), /核对/);
    await assert.rejects(launch(undefined, "repeat", "switched"), /核对/);
    const metadata = store.metadata!;
    const legacy = JSON.parse(metadata);
    delete legacy.pending.expectedGlyphId;
    store.metadata = JSON.stringify(legacy);
    await assert.rejects(launch(), /无法核对/);
    assert.equal(store.files.has(draft.uri), true);
    store.metadata = metadata;
    await assert.rejects(launch(), /offline/);
    assert.equal((await launch()).analysis?.status, "PASSED");
    assert.deepEqual(calls, [
      "PUT",
      "/uploads/upload/complete",
      "/practices/repeat",
      "/practices/repeat",
      "/practices/repeat",
      "restore",
      "/uploads/upload/complete",
      "/artworks/art",
      "/practices/repeat",
      "restore",
      "/artworks/art",
    ]);
  });
  it("resumes after two restarts without another PUT or duplicate confirmation after success", async () => {
    const store = new MemoryDraftStore();
    const draft = await saveArtworkDraft(store, selectedInput());
    const calls: string[] = [];
    async function launch() {
      let checkpoint: UploadCheckpoint | null = null;
      assert.deepEqual(
        await restoreArtworkDraft(store, async (p) => {
          checkpoint = p;
          return p.owner === owner && p.baseUrl === baseUrl;
        }),
        draft,
      );
      return resumeSubmission({
        baseUrl,
        token: "private-token",
        requestId: draft.uploadRequestId,
        signal: new AbortController().signal,
        checkpoint,
        attempts: 1,
        transfer: async () => {
          calls.push("PUT");
          return "upload";
        },
        save: async (next) => {
          assert.ok(next);
          await savePendingUpload(store, draft, { ...next, owner, baseUrl });
        },
        onConfirmed: async () => {
          calls.push("confirmed");
        },
        fetcher: async (_url, init) => {
          calls.push(String(init?.method));
          assert.ok(!store.metadata?.includes("private-token"));
          if (calls.length === 2 || calls.length === 5)
            throw new Error("offline");
          return Response.json({
            artworkId: "art",
            analysis: { status: "PASSED" },
          });
        },
      });
    }
    await assert.rejects(launch(), /offline/);
    assert.equal(await restoreArtworkDraft(store), null);
    assert.equal(
      await restoreArtworkDraft(store, async (p) => p.owner === "different"),
      null,
    );
    await assert.rejects(launch(), /offline/);
    assert.equal((await launch()).analysis?.status, "PASSED");
    assert.deepEqual(calls, ["PUT", "POST", "POST", "confirmed", "GET", "GET"]);
    await markArtworkDraftSubmitted(store, draft);
    assert.equal(await restoreArtworkDraft(store, async () => true), null);
  });

  it("does not reuse expired, mismatched or replaced checkpoints", async () => {
    const store = new MemoryDraftStore();
    const draft = await saveArtworkDraft(store, selectedInput());
    const p = {
      stage: "confirm" as const,
      id: "upload",
      owner,
      baseUrl,
      requestId: draft.uploadRequestId,
    };
    await assert.rejects(
      savePendingUpload(store, draft, { ...p, requestId: "other" }),
    );
    await assert.rejects(
      savePendingUpload(store, draft, {
        ...p,
        baseUrl: baseUrl + "?token=private",
      }),
    );
    await savePendingUpload(store, draft, p);
    store.metadata = JSON.stringify({
      ...JSON.parse(store.metadata!),
      savedAt: new Date(0).toISOString(),
    });
    assert.equal(await restoreArtworkDraft(store, async () => true), null);
    assert.equal(store.files.size, 0);
    await savePendingUpload(
      store,
      await saveArtworkDraft(store, selectedInput()),
      p,
    );
    const next = await saveArtworkDraft(store, selectedInput("new"));
    assert.deepEqual(await restoreArtworkDraft(store), next);
  });
  it("copies a cropped image to durable storage and restores its retry identity", async () => {
    const store = new MemoryDraftStore();
    const saved = await saveArtworkDraft(store, selectedInput());

    assert.equal(saved.fileSize, 1_024);
    assert.match(saved.uri, /calligraphy-artwork-draft-v1/);
    assert.equal(
      (await restoreArtworkDraft(store))?.uploadRequestId,
      "mobile-request-1",
    );
  });

  it("replaces the previous image only after the new draft is saved", async () => {
    const store = new MemoryDraftStore();
    const first = await saveArtworkDraft(store, selectedInput("request-one"));
    const second = await saveArtworkDraft(store, selectedInput("request-two"));

    assert.equal(store.files.has(first.uri), false);
    assert.equal(store.files.has(second.uri), true);
    assert.equal(
      (await restoreArtworkDraft(store))?.uploadRequestId,
      "request-two",
    );
  });

  it("keeps the previous draft when a replacement is short or reuses its id", async () => {
    const store = new MemoryDraftStore();
    const first = await saveArtworkDraft(store, selectedInput());
    store.sourceSize = 32;
    await assert.rejects(
      saveArtworkDraft(store, selectedInput("new")),
      /不完整/,
    );
    await assert.rejects(saveArtworkDraft(store, selectedInput()), /编号重复/);
    assert.deepEqual([...store.files], [[first.uri, first.fileSize]]);
    assert.deepEqual(await restoreArtworkDraft(store), first);
  });

  it("does not renew or restore truncated or enlarged local drafts", async () => {
    for (const size of [1, 2048]) {
      const store = new MemoryDraftStore();
      const first = await saveArtworkDraft(store, selectedInput());
      store.files.set(first.uri, size);
      await assert.rejects(
        updateArtworkDraft(store, { ...first, uploadRequestId: "retry" }),
        /大小已变化/,
      );
      assert.equal(await restoreArtworkDraft(store), null);
      assert.equal(store.files.size, 0);
    }
  });

  it("persists a renewed request id after a cancelled upload", async () => {
    const store = new MemoryDraftStore();
    const saved = await saveArtworkDraft(store, selectedInput());
    await updateArtworkDraft(store, {
      ...saved,
      uploadRequestId: "mobile-retry-2",
    });

    assert.equal(
      (await restoreArtworkDraft(store))?.uploadRequestId,
      "mobile-retry-2",
    );
  });

  it("clears corrupt, missing, and already submitted drafts instead of restoring them", async () => {
    const corruptStore = new MemoryDraftStore();
    corruptStore.metadata = '{"version":1,"uri":"file:///outside.jpg"}';
    assert.equal(await restoreArtworkDraft(corruptStore), null);
    assert.equal(corruptStore.clearCount, 1);

    const missingStore = new MemoryDraftStore();
    const missing = await saveArtworkDraft(missingStore, selectedInput());
    missingStore.files.delete(missing.uri);
    assert.equal(await restoreArtworkDraft(missingStore), null);
    assert.equal(missingStore.clearCount, 1);

    const submittedStore = new MemoryDraftStore();
    const submitted = await saveArtworkDraft(submittedStore, selectedInput());
    await markArtworkDraftSubmitted(submittedStore, submitted);
    assert.equal(await restoreArtworkDraft(submittedStore), null);
    assert.equal(submittedStore.clearCount, 1);
  });

  it("supports an explicit local discard", async () => {
    const store = new MemoryDraftStore();
    await saveArtworkDraft(store, selectedInput());
    await clearArtworkDraft(store);

    assert.equal(await restoreArtworkDraft(store), null);
    assert.equal(store.files.size, 0);
  });
});
