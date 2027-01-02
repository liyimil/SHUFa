from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, model_validator

from calligraphy_ai.evaluate_recognition import Candidate, Record, Version
from calligraphy_ai.quality import validate_image_bytes


class RankedRecognition(Record):
    candidates: list[Candidate] = Field(min_length=1, max_length=5)
    model_version: Version
    status: Literal["AVAILABLE"] = "AVAILABLE"

    @model_validator(mode="after")
    def validate_ranking(self) -> RankedRecognition:
        if self.model_version == "degraded-v1" or len(
            {c.character for c in self.candidates}
        ) != len(self.candidates):
            raise ValueError("Invalid model or duplicate candidate")
        scores = [c.confidence for c in self.candidates]
        if scores != sorted(scores, reverse=True):
            raise ValueError("Unsorted candidates")
        return self


class RecognitionResult(BaseModel):
    candidates: list[Candidate] = Field(max_length=0)
    model_version: Literal["degraded-v1"] = "degraded-v1"
    status: Literal["DEGRADED"] = "DEGRADED"
    degraded_reason: str = "Character recognition model is not yet available."


def recognize_glyph(image_bytes: bytes) -> RecognitionResult:
    """Degraded recognition endpoint.

    Returns a structured DEGRADED response indicating that the ML model
    is not yet available. This allows the API to handle the response
    gracefully and provide feedback to the user.
    """
    validate_image_bytes(image_bytes)
    return RecognitionResult(
        candidates=[],
        degraded_reason="Character recognition model is not yet available.",
    )
