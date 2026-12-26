"""Worker E2E entry point only. Never packaged into the AI image."""

import hashlib
import sys
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory

from fastapi import FastAPI
from PIL import Image, ImageDraw

from calligraphy_ai.main import Recognizer, app, get_recognizer
from calligraphy_ai.recognition import RankedRecognition, RecognitionResult, recognize_glyph
from calligraphy_ai.reference_matcher import Reference, ReferenceMatcher, ReferenceSet


def stroke(vertical: bool, offset: int) -> bytes:
    image = Image.new("L", (300, 300), 255)
    mid = 150 + offset
    points = (mid, 40, mid, 260) if vertical else (40, mid, 260, mid)
    ImageDraw.Draw(image).line(points, width=30, fill=0)
    output = BytesIO()
    image.save(output, format="JPEG", quality=95)
    return output.getvalue()


query = stroke(False, 8)


def build_matcher() -> ReferenceMatcher:
    with TemporaryDirectory() as directory:
        rows = []
        for vertical, label in [(False, "一"), (True, "丨")]:
            data = stroke(vertical, 0)
            digest = hashlib.sha256(data).hexdigest()
            (Path(directory) / digest).write_bytes(data)
            rows.append(
                Reference(sha256=digest, character=label, reviewed=True, training_authorized=True)
            )
        bank = ReferenceSet(version="e2e", references=rows, minimum_similarity=0.0)
        return ReferenceMatcher(bank, Path(directory), {hashlib.sha256(query).hexdigest()})


def fixture_recognizer() -> Recognizer:
    matcher = build_matcher()

    def recognize(data: bytes) -> RecognitionResult | RankedRecognition:
        if data != query:
            return recognize_glyph(data)
        return RankedRecognition(
            model_version="e2e-" + matcher.version, candidates=matcher.predict(data)
        )

    return recognize


def create_app() -> FastAPI:
    app.dependency_overrides[get_recognizer] = fixture_recognizer
    return app


if __name__ == "__main__":
    sys.stdout.buffer.write(query)
