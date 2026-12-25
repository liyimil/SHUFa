import hashlib
import json
import sys
from io import BytesIO
from pathlib import Path

import pytest
from PIL import Image, ImageDraw

from calligraphy_ai.evaluate_recognition import Dataset, Label, Run, evaluate
from calligraphy_ai.reference_matcher import Reference, ReferenceSet
from calligraphy_ai.run_recognition import main, run_local


def line(directory: Path, vertical: bool, offset: int) -> str:
    canvas = Image.new("L", (256, 256), 255)
    center = 128 + offset
    points = (center, 40, center, 216) if vertical else (40, center, 216, center)
    ImageDraw.Draw(canvas).line(points, fill=0, width=18)
    buffer = BytesIO()
    canvas.save(buffer, format="PNG")
    data = buffer.getvalue()
    digest = hashlib.sha256(data).hexdigest()
    (directory / digest).write_bytes(data)
    return digest


def reference_set(directory: Path) -> ReferenceSet:
    return ReferenceSet(
        version="fixture",
        minimum_similarity=0.0,
        references=[
            Reference(
                sha256=line(directory, vertical, offset),
                character="丨" if vertical else "一",
                reviewed=True,
                training_authorized=True,
            )
            for vertical, offset in [(True, 0), (False, 0), (False, 8)]
        ],
    )


def test_offline_shape_ranking_deduplicates_and_abstains(tmp_path: Path) -> None:
    bank = reference_set(tmp_path)
    dataset = fixture(tmp_path)
    digest = line(tmp_path, False, -12)
    dataset.samples.append(
        Label(
            sha256=digest,
            character="一",
            cohort="fixture",
            reviewed=True,
            evaluation_authorized=True,
        )
    )
    run, report = run_local(dataset, tmp_path, bank)
    assert report["score_kind"] == "cosine_similarity"
    assert "serial_call_timing" in report
    predictions = {p.sha256: p for p in run.predictions}
    assert [item.character for item in predictions[digest].candidates] == ["一", "丨"]
    assert predictions[dataset.samples[0].sha256].candidates == []
    bank.references.reverse()
    assert run_local(dataset, tmp_path, bank)[0] == run
    bank.minimum_similarity = 0.8
    filtered, _ = run_local(dataset, tmp_path, bank)
    assert filtered.model_version != run.model_version
    assert [c.character for p in filtered.predictions for c in p.candidates] == ["一"]


def test_reference_permissions_and_disjoint_inputs(tmp_path: Path) -> None:
    bank = reference_set(tmp_path)
    for key in ("training_authorized", "reviewed"):
        with pytest.raises(ValueError):
            Reference.model_validate({**bank.references[0].model_dump(), key: False})
    dataset = fixture(tmp_path)
    dataset.samples[0].sha256 = bank.references[0].sha256
    with pytest.raises(ValueError, match="overlap"):
        run_local(dataset, tmp_path, bank)


def fixture(directory: Path) -> Dataset:
    buffer = BytesIO()
    Image.new("L", (300, 300), 240).save(buffer, format="PNG")
    data = buffer.getvalue()
    digest = hashlib.sha256(data).hexdigest()
    (directory / digest).write_bytes(data)
    return Dataset(
        version="test",
        samples=[
            Label(
                sha256=digest,
                character="永",
                cohort="fixture",
                reviewed=True,
                evaluation_authorized=True,
            )
        ],
    )


def test_real_degraded_export_round_trips(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    dataset = fixture(tmp_path)
    labels = tmp_path / "labels.json"
    output = tmp_path / "predictions.json"
    labels.write_text(dataset.model_dump_json(), encoding="utf8")
    monkeypatch.setattr(sys, "argv", ["run", str(labels), str(tmp_path), str(output)])
    with pytest.raises(SystemExit) as error:
        main()
    assert error.value.code == 1
    report = json.loads(capsys.readouterr().out)
    run = Run.model_validate_json(output.read_bytes())
    assert report == evaluate(dataset, run)
    assert report["status"] == "NO_PREDICTIONS"
    assert "serial_call_timing" not in report
    assert "永" not in output.read_text(encoding="utf8")
    output.write_text("keep", encoding="utf8")
    with pytest.raises(SystemExit) as error:
        main()
    assert error.value.code == 2
    assert output.read_text(encoding="utf8") == "keep"


def test_rejects_substitution_and_duplicate_samples(tmp_path: Path) -> None:
    dataset = fixture(tmp_path)
    label = dataset.samples[0]
    (tmp_path / label.sha256).write_bytes(b"changed")
    with pytest.raises(ValueError, match="digest"):
        run_local(dataset, tmp_path)
    dataset.samples.append(label)
    with pytest.raises(ValueError, match="Duplicate"):
        run_local(dataset, tmp_path)
