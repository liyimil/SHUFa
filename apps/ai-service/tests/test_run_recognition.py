import hashlib
import json
import sys
from io import BytesIO
from pathlib import Path

import pytest
from PIL import Image

from calligraphy_ai.evaluate_recognition import Dataset, Label, Run, evaluate
from calligraphy_ai.run_recognition import main, run_local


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
