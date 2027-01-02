"""Worker E2E entry point only. Never packaged into the AI image."""

import hashlib
import json
import sys
from collections.abc import Iterator
from contextlib import contextmanager
from io import BytesIO
from os import environ
from pathlib import Path
from tempfile import TemporaryDirectory
from time import time
from unittest.mock import patch

from PIL import Image, ImageDraw

from calligraphy_ai.calibrate_recognition import Policy, SplitGroups, calibrate
from calligraphy_ai.evaluate_recognition import Dataset, Label
from calligraphy_ai.reference_matcher import Reference, ReferenceSet


def stroke(vertical: bool, offset: int, *, cross: bool = False) -> bytes:
    image = Image.new("L", (300, 300), 255)
    mid = 150 + offset
    points = (mid, 40, mid, 260) if vertical else (40, mid, 260, mid)
    ImageDraw.Draw(image).line(points, width=30, fill=0)
    if cross:
        # Asymmetric arms: a full vertical should not match as well as the horizontal.
        ImageDraw.Draw(image).line((mid, 80, mid, 220), width=30, fill=0)
    output = BytesIO()
    image.save(output, format="JPEG", quality=95)
    return output.getvalue()


query = stroke(False, 8)


@contextmanager
def trial_fixture() -> Iterator[None]:
    with TemporaryDirectory() as directory:
        root = Path(directory)
        images = root / "images"
        images.mkdir()
        groups: dict[str, list[str]] = {}

        def save(data: bytes, group: str) -> str:
            digest = hashlib.sha256(data).hexdigest()
            (images / digest).write_bytes(data)
            groups[digest] = [group]
            return digest

        def dataset(group: str, offset: int) -> Dataset:
            return Dataset(
                version=group,
                samples=[
                    Label(
                        sha256=save(stroke(vertical, offset), group),
                        character="丨" if vertical else "一",
                        cohort="geometry",
                        reviewed=True,
                        evaluation_authorized=True,
                    )
                    for vertical in (False, True)
                ],
            )

        rows = []
        for cross, label in [(False, "一"), (True, "十")]:
            digest = save(stroke(False, 0, cross=cross), "reference")
            rows.append(
                Reference(sha256=digest, character=label, reviewed=True, training_authorized=True)
            )
        bank = ReferenceSet(version="e2e", references=rows, minimum_similarity=0.0)
        report = calibrate(
            dataset("validation", -12),
            dataset("test", 12),
            bank,
            images,
            Policy(
                thresholds=[0.65],
                minimum_coverage=0.5,
                minimum_top5_when_shown=1,
                maximum_unknown_acceptance=0,
            ),
            SplitGroups(groups=groups),
        )
        assert report["status"] == "TEST_MET_POLICY"
        assert hashlib.sha256(query).hexdigest() not in groups
        raw = json.dumps(report).encode()
        (root / "report.json").write_bytes(raw)
        (root / "references.json").write_text(bank.model_dump_json(), encoding="utf8")
        approval = json.dumps(
            {"report_sha256": hashlib.sha256(raw).hexdigest(), "expires_at": int(time()) + 1800}
        )
        with patch.dict(environ, AI_TRIAL_DIRECTORY=directory, AI_TRIAL_APPROVAL=approval):
            yield


if __name__ == "__main__":
    if sys.argv[1:] == ["serve"]:
        import uvicorn

        with trial_fixture():
            uvicorn.run("calligraphy_ai.main:app", host="127.0.0.1", port=8000)
    else:
        sys.stdout.buffer.write(query)
