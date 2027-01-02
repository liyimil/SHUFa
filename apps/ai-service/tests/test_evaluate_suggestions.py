import hashlib
import json
import sys
from io import BytesIO
from pathlib import Path

import pytest
from PIL import Image, ImageDraw
from pydantic import ValidationError

from calligraphy_ai.benchmark_structure import benchmark
from calligraphy_ai.benchmark_structure import main as benchmark_main
from calligraphy_ai.evaluate_suggestions import (
    Action,
    Dataset,
    Pair,
    Review,
    decode,
    evaluate,
    main,
    score,
    summary,
)
from calligraphy_ai.structure import compare_structure


def image(directory: Path, box: tuple[int, int, int, int] | None) -> str:
    canvas = Image.new("L", (512, 512), 255)
    if box:
        ImageDraw.Draw(canvas).rectangle(box, fill=0)
    buffer = BytesIO()
    canvas.save(buffer, "PNG")
    digest = hashlib.sha256(buffer.getvalue()).hexdigest()
    (directory / digest).write_bytes(buffer.getvalue())
    return digest


def pair(
    directory: Path, box: tuple[int, int, int, int] | None, actions: list[Action] | None
) -> Pair:
    return Pair(
        sha256=image(directory, box),
        master_sha256=image(directory, (192, 192, 319, 319)),
        master_evaluation_authorized=True,
        evaluation_authorized=True,
        reviewed=True,
        cohort="clean" if box else "blank",
        character="永",
        reviews=[Review(reviewer=name, actions=actions) for name in ("teacher2", "teacher1")],
    )


def test_structure_benchmark(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    blank = pair(tmp_path, None, None)
    with pytest.raises(ValueError, match="No comparable"):
        benchmark(Dataset(version="test", samples=[blank]), tmp_path, 1, None)
    samples = [
        blank,
        pair(tmp_path, (208, 256, 399, 383), ["LEFT", "UP", "NARROW"]),
        pair(tmp_path, (193, 193, 320, 320), []),
    ]
    dataset = Dataset(version="test", samples=samples)
    ticks = iter([0, 999_000_000] * 3 + [0, 1_000_000] * 6)
    monkeypatch.setattr("calligraphy_ai.benchmark_structure.perf_counter_ns", ticks.__next__)
    report = benchmark(dataset, tmp_path, 2, None)
    assert report["p95_ms"] == 1
    assert report["calls"] == 6
    assert report["comparable_samples"] == 2
    assert report["samples_with_advice"] == 1
    assert report["estimated_cny_per_1000_calls"] is None
    assert report["dataset_sha256"] == dataset.fingerprint()
    for sensitive in (blank.sha256, blank.master_sha256, "teacher1", str(tmp_path)):
        assert sensitive not in json.dumps(report)


@pytest.mark.parametrize("tampered", [True, False])
def test_structure_benchmark_invalid_input(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    tampered: bool,
) -> None:
    row = pair(tmp_path, (193, 193, 320, 320), [])
    dataset = Dataset(version="test", samples=[row])
    if tampered:
        (tmp_path / row.master_sha256).write_bytes(b"changed")
    else:
        row.master_evaluation_authorized = False
    manifest = tmp_path / "dataset.json"
    manifest.write_text(dataset.model_dump_json(), encoding="utf8")
    monkeypatch.setattr(sys, "argv", ["benchmark", str(manifest), str(tmp_path)])
    with pytest.raises(SystemExit) as exc:
        benchmark_main()
    assert exc.value.code == 2
    assert not capsys.readouterr().out


def test_compare_with_teacher_rankings(tmp_path: Path) -> None:
    samples = [
        pair(tmp_path, (208, 256, 399, 383), ["LEFT", "UP", "NARROW"]),
        pair(tmp_path, (160, 128, 223, 255), ["RIGHT", "DOWN", "WIDEN"]),
        pair(tmp_path, (193, 193, 320, 320), []),
        pair(tmp_path, None, None),
    ]
    report = evaluate(Dataset(version="test", samples=samples), tmp_path)
    assert report == evaluate(Dataset(version="test", samples=samples[::-1]), tmp_path)
    assert report["differences"] == []
    overall = report["overall"]
    assert isinstance(overall, dict)
    assert overall["ordered_exact_match"] == overall["first_action_match"] == 1
    assert overall["matched_actions"] == 6
    assert overall["abstained"] == overall["required_abstentions"] == 1
    assert overall["missed_abstentions"] == 0
    assert overall["action_precision"] == overall["action_recall"] == 1
    cohorts = report["cohorts"]
    assert isinstance(cohorts, dict)
    assert cohorts["blank"]["action_precision"] is None
    assert cohorts["clean"]["total"] == 3


def test_priority_direction_and_false_abstention(tmp_path: Path) -> None:
    item = pair(tmp_path, None, ["LEFT", "UP"])
    result = summary(score(item, ["UP", "LEFT"]))
    assert result["action_precision"] == 1
    assert result["first_action_match"] == result["ordered_exact_match"] == 0
    result = summary(score(item, ["RIGHT"]))
    assert result["action_precision"] == result["action_recall"] == 0
    directions = result["by_action"]
    assert isinstance(directions, dict)
    assert directions["LEFT"]["reversed"] == 1
    assert directions["UP"]["reversed"] == 0
    assert directions["RIGHT"]["given"] == 1
    assert summary(score(item, None))["false_abstentions"] == 1
    assert summary(score(pair(tmp_path, None, None), []))["missed_abstentions"] == 1


def test_disputed_cli(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    item = pair(tmp_path, None, None)
    item.reviews.append(Review(reviewer="teacher3", actions=[]))
    manifest = tmp_path / "reviews.json"
    manifest.write_text(Dataset(version="test", samples=[item]).model_dump_json(), encoding="utf8")
    monkeypatch.setattr(sys, "argv", ["evaluate_suggestions", str(manifest), str(tmp_path)])
    with pytest.raises(SystemExit) as stopped:
        main()
    assert stopped.value.code == 1
    output = capsys.readouterr().out
    assert item.sha256 not in output and "teacher3" not in output
    report = json.loads(output)
    assert report["status"] == "NO_CONSENSUS"
    assert report["overall"]["teacher_pair_agreement"] == pytest.approx(1 / 3)
    assert report["overall"]["ordered_exact_match"] is None
    assert report["differences"] == [{"index": 0, "disputed": True, "actual": None}]


def test_invalid_pairs_and_unknown_template(tmp_path: Path) -> None:
    item = pair(tmp_path, (208, 256, 399, 383), [])
    first = item.reviews[0].model_dump()
    for changes in (
        {"reviews": [first]},
        {"reviews": [first, first]},
        {"master_evaluation_authorized": False},
        {"master_sha256": item.sha256},
    ):
        with pytest.raises(ValidationError):
            Pair.model_validate({**item.model_dump(), **changes})
    with pytest.raises(ValidationError):
        Review(reviewer="teacher", actions=["LEFT", "RIGHT"])
    with pytest.raises(ValidationError):
        Dataset(version="test", samples=[item, item])
    result = compare_structure(
        (tmp_path / item.sha256).read_bytes(), (tmp_path / item.master_sha256).read_bytes()
    )
    result.suggestions[0].action = "unknown"
    with pytest.raises(ValueError, match="Unsupported"):
        decode(result)
    result.status = "LOW_CONFIDENCE"
    with pytest.raises(ValueError, match="Unsafe"):
        decode(result)
