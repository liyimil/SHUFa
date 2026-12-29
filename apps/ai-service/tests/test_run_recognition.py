import hashlib
import json
import sys
from io import BytesIO
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

from calligraphy_ai.benchmark_recognition import benchmark
from calligraphy_ai.calibrate_recognition import Policy, SplitGroups, calibrate
from calligraphy_ai.evaluate_recognition import Dataset, Label, Run, evaluate
from calligraphy_ai.main import app
from calligraphy_ai.reference_matcher import Reference, ReferenceMatcher, ReferenceSet
from calligraphy_ai.run_recognition import main, run_local


def line(
    directory: Path, vertical: bool, offset: int, *, light: bool = False, width: int = 256
) -> str:
    canvas = Image.new("L", (width, 256), 0 if light else 255)
    center = 128 + offset
    points = (center, 40, center, 216) if vertical else (40, center, 216, center)
    ImageDraw.Draw(canvas).line(points, fill=255 if light else 0, width=18)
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


def test_warm_benchmark(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    bank = reference_set(tmp_path)
    dataset = fixture(tmp_path)
    with pytest.raises(ValueError, match="No predictions"):
        benchmark(dataset, tmp_path, bank, 1, None)
    dataset.samples[0].sha256 = line(tmp_path, False, -12)
    for rate in (0, -1, float("nan"), float("inf")):
        with pytest.raises(ValueError):
            benchmark(dataset, tmp_path, bank, 1, rate)
    ticks = iter([0, 1_000_000, 4_000_000, 7_000_000])
    monkeypatch.setattr("calligraphy_ai.benchmark_recognition.perf_counter_ns", ticks.__next__)
    report = benchmark(dataset, tmp_path, bank, 2, 1.8)
    assert report["calls"] == 2
    assert report["p50_ms"] == 1
    assert report["p95_ms"] == 3
    assert report["calls_per_second"] == 500
    assert report["estimated_cny_per_1000_calls"] == pytest.approx(0.001)
    peak = report["process_peak_rss_bytes"]
    assert isinstance(peak, int) and peak > 0
    assert str(tmp_path) not in json.dumps(report)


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


def test_reviewed_light_ink_matches_dark_queries_without_padding_artifacts(tmp_path: Path) -> None:
    bank = reference_set(tmp_path)
    legacy = bank.model_copy(update={"references": sorted(bank.references, key=lambda r: r.sha256)})
    old_json = legacy.model_dump_json(exclude={"references": {"__all__": {"ink"}}})
    old_version = "shape-v1-" + hashlib.sha256(old_json.encode()).hexdigest()
    assert ReferenceMatcher(bank, tmp_path, set()).version == old_version
    row = bank.references[0]
    with pytest.raises(ValueError):
        Reference.model_validate({**row.model_dump(), "ink": "auto"})
    row.sha256 = line(tmp_path, True, 0, light=True, width=240)
    with pytest.raises(ValueError, match="Invalid reference foreground"):
        ReferenceMatcher(bank, tmp_path, set())
    row.ink = "light"
    matcher = ReferenceMatcher(bank, tmp_path, set())
    query = line(tmp_path, True, -8, width=240)
    assert matcher.predict((tmp_path / query).read_bytes())[0].character == "丨"
    assert hashlib.sha256((tmp_path / row.sha256).read_bytes()).hexdigest() == row.sha256
    duplicate = line(tmp_path, True, 0, width=240)
    with pytest.raises(ValueError, match="Duplicate normalized pixels"):
        matcher.predict((tmp_path / duplicate).read_bytes())


def test_reference_permissions_and_disjoint_inputs(tmp_path: Path) -> None:
    bank = reference_set(tmp_path)
    for key in ("training_authorized", "reviewed"):
        with pytest.raises(ValueError):
            Reference.model_validate({**bank.references[0].model_dump(), key: False})
    dataset = fixture(tmp_path)
    dataset.samples[0].sha256 = bank.references[0].sha256
    with pytest.raises(ValueError, match="overlap"):
        run_local(dataset, tmp_path, bank)


@pytest.mark.parametrize("copy_reference", [True, False])
def test_rejects_lossless_reencoding_across_splits(tmp_path: Path, copy_reference: bool) -> None:
    bank = reference_set(tmp_path)
    validation = fixture(tmp_path)
    sample = validation.samples[0]
    sample.sha256 = line(tmp_path, False, -12)
    sample.character = "一"
    original = bank.references[0].sha256 if copy_reference else sample.sha256
    buffer = BytesIO()
    with Image.open(tmp_path / original) as image:
        image.save(buffer, format="PNG", compress_level=0)
    data = buffer.getvalue()
    digest = hashlib.sha256(data).hexdigest()
    assert digest != original
    (tmp_path / digest).write_bytes(data)
    test = fixture(tmp_path)
    test.samples[0].sha256 = digest
    groups = SplitGroups(
        groups={
            sample.sha256: ["validation"],
            digest: ["test"],
            **{r.sha256: ["reference"] for r in bank.references},
        }
    )
    policy = Policy(thresholds=[0.0], minimum_coverage=1, minimum_top5_when_shown=1)
    with pytest.raises(ValueError, match="Duplicate normalized pixels"):
        calibrate(validation, test, bank, tmp_path, policy, groups)


def test_trial_endpoint(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    images = tmp_path / "images"
    images.mkdir()
    bank = reference_set(images)
    validation, test = fixture(images), fixture(images)
    for sample, vertical, offset in [
        (validation.samples[0], False, -12),
        (test.samples[0], True, 12),
    ]:
        sample.sha256 = line(images, vertical, offset)
        sample.character = "丨" if vertical else "一"
    for split, offset in [(validation, -12), (test, 12)]:
        canvas = Image.new("L", (256, 256), 255)
        ImageDraw.Draw(canvas).line((40, 128 + offset, 216, 128 + offset), fill=0, width=18)
        ImageDraw.Draw(canvas).line((128, 40, 128, 216), fill=0, width=18)
        buffer = BytesIO()
        canvas.save(buffer, format="PNG")
        digest = hashlib.sha256(buffer.getvalue()).hexdigest()
        (images / digest).write_bytes(buffer.getvalue())
        split.samples.append(
            split.samples[0].model_copy(update={"sha256": digest, "character": "十"})
        )
    groups = SplitGroups(
        groups={
            **{s.sha256: ["a"] for s in validation.samples},
            **{s.sha256: ["b"] for s in test.samples},
            **{r.sha256: ["c"] for r in bank.references},
        }
    )
    policy = Policy(
        thresholds=[0.5, 0.8],
        minimum_coverage=0.5,
        minimum_top5_when_shown=0.5,
        maximum_unknown_acceptance=0,
    )
    report = calibrate(validation, test, bank, images, policy, groups)
    points = report["validation_curve"]
    assert isinstance(points, list)
    assert points[0]["top5_when_shown"] == 0.5
    assert points[0]["unknown_acceptance"] == 1
    assert not points[0]["meets_policy"]
    assert points[1]["unknown_acceptance"] == 0
    assert report["status"] == "TEST_MET_POLICY"
    test.samples.pop()
    groups.groups = {
        k: v for k, v in groups.groups.items() if v != ["b"] or k == test.samples[0].sha256
    }
    missing = calibrate(validation, test, bank, images, policy, groups)
    assert missing["selected"] == report["selected"]
    assert missing["status"] == "TEST_MISSED_POLICY"
    raw = json.dumps(report).encode()
    (tmp_path / "report.json").write_bytes(raw)
    manifest = tmp_path / "references.json"
    manifest.write_text(bank.model_dump_json(), encoding="utf8")
    monkeypatch.setenv("AI_TRIAL_DIRECTORY", str(tmp_path))
    monkeypatch.setenv(
        "AI_TRIAL_APPROVAL",
        json.dumps(
            {
                "report_sha256": hashlib.sha256(raw).hexdigest(),
                "expires_at": 200,
            }
        ),
    )
    monkeypatch.setattr("calligraphy_ai.recognition_release.time", lambda: 100)
    query = (images / line(images, False, 4)).read_bytes()
    route = "/v1/glyph-recognition"

    def post(client: TestClient, data: bytes = query) -> dict[str, object]:
        response = client.post(route, files={"file": ("input.png", data, "image/png")})
        assert response.status_code == 200
        return dict(response.json())

    with TestClient(app) as client:
        result = post(client)
        assert result["status"] == "AVAILABLE"
        assert isinstance(report["test"], dict)
        assert result["model_version"] == report["test"]["model_version"]
        assert isinstance(result["candidates"], list)
        assert [row["character"] for row in result["candidates"]] == ["一"]
        assert post(client) == result
        assert client.post(route, files={"file": ("x.png", b"bad", "image/png")}).status_code == 422
        blank = BytesIO()
        Image.new("L", (256, 256), 255).save(blank, format="PNG")
        assert post(client, blank.getvalue())["candidates"] == []
        monkeypatch.setattr("calligraphy_ai.recognition_release.time", lambda: 200)
        assert post(client)["status"] == "DEGRADED"
    monkeypatch.setattr("calligraphy_ai.recognition_release.time", lambda: 100)
    # Even a pinned report claiming a pass needs actual held-out negatives.
    assert isinstance(report["test_point"], dict)
    bypass = dict(
        report, test_point={**report["test_point"], "unknown_total": 0, "unknown_acceptance": None}
    )
    invalid = json.dumps(bypass).encode()
    (tmp_path / "report.json").write_bytes(invalid)
    with monkeypatch.context() as config:
        config.setenv(
            "AI_TRIAL_APPROVAL",
            json.dumps(
                {
                    "report_sha256": hashlib.sha256(invalid).hexdigest(),
                    "expires_at": 200,
                }
            ),
        )
        with TestClient(app) as client:
            assert post(client)["status"] == "DEGRADED"
    (tmp_path / "report.json").write_bytes(raw + b" ")
    with TestClient(app) as client:
        assert post(client)["status"] == "DEGRADED"
    (tmp_path / "report.json").write_bytes(raw)
    bank.references[0].character = "十"
    manifest.write_text(bank.model_dump_json(), encoding="utf8")
    with TestClient(app) as client:
        assert post(client)["status"] == "DEGRADED"


def test_threshold_selection_is_frozen_before_test(tmp_path: Path) -> None:
    bank = reference_set(tmp_path)
    validation = fixture(tmp_path)
    validation.samples[0].sha256 = line(tmp_path, False, -12)
    validation.samples[0].character = "一"
    test = fixture(tmp_path)
    test.samples[0].sha256 = line(tmp_path, True, 12)
    test.samples[0].character = "丨"
    policy = Policy(thresholds=[0.8, 0.0, 0.8], minimum_coverage=1, minimum_top5_when_shown=1)
    groups = SplitGroups(
        groups={
            validation.samples[0].sha256: ["writer-a", "batch-1"],
            test.samples[0].sha256: ["writer-b", "batch-2"],
            **{r.sha256: ["source-3"] for r in bank.references},
        }
    )
    report = calibrate(validation, test, bank, tmp_path, policy, groups)
    assert report["status"] == "TEST_MET_POLICY"
    assert isinstance(report["selected"], dict)
    assert report["selected"]["threshold"] == 0.8
    assert report["selected"]["unknown_acceptance"] is None
    strict = policy.model_copy(update={"maximum_unknown_acceptance": 0.1})
    assert (
        calibrate(validation, test, bank, tmp_path, strict, groups)["status"]
        == "NO_ELIGIBLE_THRESHOLD"
    )
    assert bank.minimum_similarity == 0
    test.samples[0].character = "一"
    missed = calibrate(validation, test, bank, tmp_path, policy, groups)
    assert missed["selected"] == report["selected"]
    assert missed["status"] == "TEST_MISSED_POLICY"
    assert missed["test_sha256"] != report["test_sha256"]
    assert "一" not in json.dumps(missed, ensure_ascii=False)
    groups.groups[test.samples[0].sha256].append("batch-1")
    with pytest.raises(ValueError, match="overlapping"):
        calibrate(validation, test, bank, tmp_path, policy, groups)
    groups.groups[test.samples[0].sha256].pop()
    test.samples[0].sha256 = bank.references[0].sha256
    with pytest.raises(ValueError, match="overlapping"):
        calibrate(validation, test, bank, tmp_path, policy, groups)
    with pytest.raises(ValueError, match="overlapping"):
        calibrate(validation, validation, bank, tmp_path, policy, groups)


def test_no_threshold_does_not_read_test_images(tmp_path: Path) -> None:
    validation = fixture(tmp_path)
    test = fixture(tmp_path)
    test.samples[0].sha256 = "a" * 64
    policy = Policy(thresholds=[0.0, 1.0], minimum_coverage=0.5, minimum_top5_when_shown=0.9)
    bank = reference_set(tmp_path)
    groups = SplitGroups(
        groups={
            validation.samples[0].sha256: ["fixture-validation"],
            test.samples[0].sha256: ["fixture-test"],
            **{r.sha256: ["fixture-bank"] for r in bank.references},
        }
    )
    report = calibrate(validation, test, bank, tmp_path, policy, groups)
    assert report["status"] == "NO_ELIGIBLE_THRESHOLD"
    assert "test" not in report and "selected" not in report
    assert isinstance(report["validation_curve"], list)
    assert all(p["top5_when_shown"] is None for p in report["validation_curve"])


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
