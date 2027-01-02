"""Shape retrieval baseline shared by offline evaluation and gated inference."""

import hashlib
from pathlib import Path
from typing import Literal, Self

import cv2
import numpy as np
from pydantic import Field, model_validator

from calligraphy_ai.evaluate_recognition import Candidate, Digest, Han, Record, Version
from calligraphy_ai.structure import _foreground_mask, _measurement_quality, _normalize_grayscale

MAX_BYTES = 10 * 1024 * 1024


def read_image(directory: Path, digest: str) -> bytes:
    path = directory / digest
    if path.is_symlink() or not path.is_file():
        raise ValueError("Missing or indirect image")
    with path.open("rb") as stream:
        image = stream.read(MAX_BYTES + 1)
    if not image or len(image) > MAX_BYTES or hashlib.sha256(image).hexdigest() != digest:
        raise ValueError("Invalid image size or digest")
    return image


class Reference(Record):
    sha256: Digest
    character: Han
    reviewed: bool
    training_authorized: bool
    ink: Literal["dark", "light"] = "dark"

    @model_validator(mode="after")
    def check_rights(self) -> Self:
        if not self.reviewed or not self.training_authorized:
            raise ValueError("Missing reference authorization or review")
        return self


class ReferenceSet(Record):
    version: Version
    references: list[Reference] = Field(min_length=2)
    minimum_similarity: float = Field(ge=0, le=1)


def descriptor(
    image: bytes, pixel_sources: dict[bytes, str] | None = None, *, light_ink: bool = False
) -> np.ndarray | None:
    canvas, _ = _normalize_grayscale(image, light_ink=light_ink)
    if pixel_sources is not None:
        # Hash the actual model input, not the centered descriptor: distinct
        # strokes may legitimately have the same translation-invariant features.
        pixels = hashlib.sha256(canvas.tobytes()).digest()
        source = hashlib.sha256(image).hexdigest()
        if pixel_sources.setdefault(pixels, source) != source:
            raise ValueError("Duplicate normalized pixels under different file digests")
    mask = _foreground_mask(canvas)
    anomalies, _, _ = _measurement_quality(mask)
    if anomalies:
        return None
    # Center on the ink box, preserving aspect ratio and internal white space.
    x, y, w, h = cv2.boundingRect(mask.astype(np.uint8))
    side = max(w, h)
    square = np.zeros((side, side), dtype=np.float32)
    left, top = (side - w) // 2, (side - h) // 2
    square[top : top + h, left : left + w] = mask[y : y + h, x : x + w]
    vector = cv2.resize(square, (32, 32), interpolation=cv2.INTER_AREA).flatten()
    return np.asarray(vector / np.linalg.norm(vector), dtype=np.float32)


class ReferenceMatcher:
    def __init__(
        self,
        bank: ReferenceSet,
        directory: Path,
        held_out: set[str],
        pixel_sources: dict[bytes, str] | None = None,
    ) -> None:
        self.pixel_sources = {} if pixel_sources is None else pixel_sources
        rows = sorted(bank.references, key=lambda row: row.sha256)
        digests = {row.sha256 for row in rows}
        if len(digests) != len(rows) or digests & held_out:
            raise ValueError("Repeated reference or evaluation overlap")
        self.labels = [row.character for row in rows]
        if len(set(self.labels)) < 2:
            raise ValueError("At least two distinct labels required")
        vectors = []
        for row in rows:
            vector = descriptor(
                read_image(directory, row.sha256), self.pixel_sources, light_ink=row.ink == "light"
            )
            if vector is None:
                raise ValueError("Invalid reference foreground")
            vectors.append(vector)
        self.matrix = np.stack(vectors)
        self.minimum = bank.minimum_similarity
        # Keep existing dark-only model fingerprints stable; bind light ink to its row.
        payload = bank.model_copy(update={"references": rows}).model_dump_json(
            exclude_defaults=True
        )
        self.version = "shape-v1-" + hashlib.sha256(payload.encode()).hexdigest()

    def predict(self, image: bytes) -> list[Candidate]:
        return self._rank(descriptor(image, self.pixel_sources))

    def infer(self, image: bytes) -> list[Candidate]:
        # Live uploads must never enter the offline overlap registry.
        return self._rank(descriptor(image))

    def _rank(self, vector: np.ndarray | None) -> list[Candidate]:
        if vector is None:
            return []
        scores: dict[str, float] = {}
        for label, score in zip(self.labels, self.matrix @ vector, strict=True):
            similarity = min(1.0, max(0.0, float(score)))
            if similarity > 0 and similarity >= self.minimum:
                scores[label] = max(similarity, scores.get(label, 0.0))
        ranked = sorted(scores, key=lambda label: (-scores[label], label))
        return [Candidate(character=label, confidence=scores[label]) for label in ranked[:5]]
