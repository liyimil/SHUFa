import hashlib
import json
import sys
from io import BytesIO
from pathlib import Path

import pytest
from PIL import Image, ImageDraw
from pydantic import ValidationError

from calligraphy_ai.evaluate_structure import Dataset, Geometry, Sample, evaluate, main

BOX = Geometry(left=128, top=128, width=256, height=256, centroid_x=255.5, centroid_y=255.5)


def sample(directory: Path, left: int | None, expected: Geometry | None) -> Sample:
    image = Image.new("L", (512, 512), 255)
    if left is not None:
        ImageDraw.Draw(image).rectangle((left, 128, 383, 383), fill=0)
    buf = BytesIO()
    image.save(buf, "PNG")
    digest = hashlib.sha256(buf.getvalue()).hexdigest()
    (directory / digest).write_bytes(buf.getvalue())
    return Sample(
        sha256=digest,
        cohort="clean" if left else "blank",
        expected=expected,
        reviewed=True,
        evaluation_authorized=True,
    )


def test_metrics_and_digest_order(tmp_path: Path) -> None:
    samples = [
        sample(tmp_path, 128, BOX),
        sample(tmp_path, 256, BOX),
        sample(tmp_path, None, BOX),
        sample(tmp_path, 64, None),
    ]
    dataset = Dataset(version="fixture", samples=samples)
    result = evaluate(dataset, tmp_path)
    assert result == evaluate(Dataset(version="fixture", samples=samples[::-1]), tmp_path)
    assert result["overall"] == {
        "total": 4,
        "eligible": 3,
        "scored": 2,
        "coverage": 2 / 3,
        "false_accepts": 1,
        "false_rejects": 1,
        "mean_bbox_iou": 0.75,
        "aspect_mae": 0.25,
        "mean_centroid_distance": pytest.approx(32 / 511, abs=0.00005),
    }
    cohorts = result["cohorts"]
    assert isinstance(cohorts, dict)
    assert cohorts["blank"]["coverage"] == 0
    assert cohorts["blank"]["mean_bbox_iou"] is None
    assert cohorts["clean"]["coverage"] == 1
    assert all(s.sha256 not in json.dumps(result) for s in samples)
    samples[0].expected = None
    assert dataset.fingerprint() != result["dataset_sha256"]


def test_reject_invalid_annotations(tmp_path: Path) -> None:
    row = sample(tmp_path, 128, BOX)
    for changes in (
        {"reviewed": False},
        {"evaluation_authorized": False},
        {"expected": {**BOX.model_dump(), "width": 512}},
        {"expected": {**BOX.model_dump(), "centroid_y": 384}},
    ):
        with pytest.raises(ValidationError):
            Sample.model_validate({**row.model_dump(), **changes})
    with pytest.raises(ValueError, match="Duplicate"):
        evaluate(Dataset(version="fixture", samples=[row, row]), tmp_path)


def test_cli_no_measurements_and_tampering(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    row = sample(tmp_path, None, None)
    manifest = tmp_path / "private.json"
    manifest.write_text(Dataset(version="fixture", samples=[row]).model_dump_json())
    monkeypatch.setattr(sys, "argv", ["evaluate_structure", str(manifest), str(tmp_path)])
    with pytest.raises(SystemExit) as stopped:
        main()
    assert stopped.value.code == 1
    report = json.loads(capsys.readouterr().out)
    assert report["status"] == "NO_MEASUREMENTS"
    assert report["overall"]["coverage"] is None
    assert report["overall"]["false_accepts"] == 0
    (tmp_path / row.sha256).write_bytes(b"changed")
    with pytest.raises(SystemExit) as invalid:
        main()
    assert invalid.value.code == 2
    error = capsys.readouterr().err
    assert row.sha256 not in error and str(tmp_path) not in error
