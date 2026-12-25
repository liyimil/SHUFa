import json
import sys
from pathlib import Path

import pytest
from pydantic import ValidationError

from calligraphy_ai.evaluate_recognition import (
    Candidate,
    Dataset,
    Label,
    Prediction,
    Run,
    evaluate,
    main,
)


def sample(n: int) -> Label:
    return Label(
        sha256=f"{n:064x}",
        character="永",
        cohort="a" if n < 3 else "b",
        reviewed=True,
        evaluation_authorized=True,
    )


def result(n: int, chars: str) -> Prediction:
    return Prediction(
        sha256=sample(n).sha256,
        status="AVAILABLE" if chars else "DEGRADED",
        candidates=[Candidate(character=c, confidence=0.9 - i / 10) for i, c in enumerate(chars)],
    )


def test_fixed_set_scoring_and_private_errors() -> None:
    dataset = Dataset(version="fixture", samples=[sample(i) for i in range(5)])
    run = Run(
        dataset_sha256=dataset.fingerprint(),
        model_version="fixture-v1",
        predictions=[result(i, c) for i, c in enumerate(["永", "水永", "山", "山水日永", ""])],
    )
    run.predictions.reverse()
    dataset.samples.reverse()
    report = evaluate(dataset, run)
    assert report["overall"] == {
        "total": 5,
        "coverage": 0.8,
        "top_1": 0.2,
        "top_3": 0.4,
        "top_5": 0.6,
    }
    assert report["cohorts"] == {
        "a": {"total": 3, "coverage": 1, "top_1": 1 / 3, "top_3": 2 / 3, "top_5": 2 / 3},
        "b": {"total": 2, "coverage": 0.5, "top_1": 0, "top_3": 0, "top_5": 0.5},
    }
    assert sample(1).sha256 not in json.dumps(report)
    assert "永" not in json.dumps(report, ensure_ascii=False)
    dataset.samples.pop()
    with pytest.raises(ValueError, match="mismatch"):
        evaluate(dataset, run)


def test_degraded_service_is_not_a_benchmark() -> None:
    dataset = Dataset(version="fixture", samples=[sample(1)])
    run = Run(
        dataset_sha256=dataset.fingerprint(),
        model_version="degraded-v1",
        predictions=[result(1, "")],
    )
    report = evaluate(dataset, run)
    assert report["status"] == "NO_PREDICTIONS"
    assert report["overall"] == {
        "total": 1,
        "coverage": 0,
        "top_1": None,
        "top_3": None,
        "top_5": None,
    }
    run.predictions = [result(1, "永")]
    with pytest.raises(ValueError):
        evaluate(dataset, run)


@pytest.mark.parametrize("field", ["reviewed", "evaluation_authorized"])
def test_requires_review_and_authorization(field: str) -> None:
    with pytest.raises(ValidationError):
        Label.model_validate({**sample(1).model_dump(), field: False})


@pytest.mark.parametrize("chars", ["永永", "AB", "永山水日月人"])
def test_rejects_invalid_candidate_lists(chars: str) -> None:
    with pytest.raises(ValidationError):
        result(1, chars)


@pytest.mark.parametrize("ids", [[1], [1, 1], [1, 3], [1, 2, 3]])
def test_no_missing_or_extra_predictions(ids: list[int]) -> None:
    dataset = Dataset(version="fixture", samples=[sample(1), sample(2)])
    run = Run(
        dataset_sha256=dataset.fingerprint(),
        model_version="fixture-v1",
        predictions=[result(i, "永") for i in ids],
    )
    with pytest.raises(ValueError):
        evaluate(dataset, run)


def test_cli_rejects_empty_predictions_and_redacts_invalid_input(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    labels = tmp_path / "labels.json"
    predictions = tmp_path / "predictions.json"
    labels.write_text(
        Dataset(version="fixture", samples=[sample(1)]).model_dump_json(), encoding="utf8"
    )
    monkeypatch.setattr(sys, "argv", ["evaluate", str(labels)])
    main()
    fingerprint = capsys.readouterr().out.strip()
    run = Run(dataset_sha256=fingerprint, model_version="fixture-v1", predictions=[result(1, "")])
    predictions.write_text(run.model_dump_json(), encoding="utf8")
    monkeypatch.setattr(sys, "argv", ["evaluate", str(labels), str(predictions)])
    with pytest.raises(SystemExit) as error:
        main()
    assert error.value.code == 1
    assert json.loads(capsys.readouterr().out)["status"] == "NO_PREDICTIONS"
    run.predictions = [result(1, "永")]
    predictions.write_text(run.model_dump_json(), encoding="utf8")
    main()
    assert json.loads(capsys.readouterr().out)["overall"]["top_1"] == 1
    labels.write_text('{"private":"sensitive"}', encoding="utf8")
    with pytest.raises(SystemExit) as error:
        main()
    assert error.value.code == 2
    assert "sensitive" not in capsys.readouterr().err
