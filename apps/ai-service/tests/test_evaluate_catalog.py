import json
from typing import Any

import httpx
import pytest
from pydantic import ValidationError

from calligraphy_ai.evaluate_catalog import Case, Dataset, Expected, Filters, evaluate


def uid(i: int) -> str:
    return f"10000000-1111-4111-8111-{i:012d}"


def sample(i: int) -> Expected:
    return Expected(
        id=uid(i),
        calligrapher="测试书家",
        work="测试作品",
        edition="测试版本",
        source="测试来源",
        grade="A_ORIGINAL",
        image=uid(10 + i),
    )


def glyph(i: int) -> dict[str, Any]:
    return {
        "id": uid(i),
        "calligrapher": {"id": uid(31), "name": "测试书家"},
        "work": {"id": uid(32), "title": "测试作品"},
        "edition": {"id": uid(33), "name": "测试版本"},
        "rights": {"sourceName": "测试来源", "attributionText": None, "licenseName": None},
        "image": {"id": uid(10 + i), "url": "https://example.test/private"},
        "authenticityGrade": "A_ORIGINAL",
        "scriptStyle": "REGULAR",
    }


def dataset() -> Dataset:
    return Dataset(
        version="fixture",
        reviewed=True,
        evaluation_authorized=True,
        cases=[
            Case(
                query="书",
                canonical="書",
                cohort="variant",
                filters=Filters(workId=uid(32)),
                expected=[sample(1), sample(2)],
            ),
            Case(query="发", canonical=None, cohort="empty", filters=Filters(), expected=[]),
        ],
    )


def run(
    data: Dataset, rows: list[dict[str, Any]], *, extra: bool = False, broken: bool = False
) -> dict[str, Any]:
    def handle(req: httpx.Request) -> httpx.Response:
        path = req.url.path
        if path == "/api/v1/characters/书/glyphs":
            assert req.url.params["workId"] == uid(32)
            return httpx.Response(
                200,
                json={
                    "query": "书",
                    "canonicalCharacter": "書",
                    "filters": {"workId": uid(32)},
                    "glyphs": rows,
                },
            )
        if path == "/api/v1/characters/发/glyphs":
            return httpx.Response(
                200,
                json={
                    "query": "发",
                    "canonicalCharacter": None,
                    "filters": {},
                    "glyphs": [glyph(3)] if extra else [],
                },
            )
        assert path.startswith("/api/v1/glyphs/")
        i = int(path[-1])
        assert i in (1, 2)
        if broken and i == 1:
            return httpx.Response(404)
        return httpx.Response(200, json={**glyph(i), "character": "字" if broken else "書"})

    with httpx.Client(
        base_url="https://example.test/api/v1", transport=httpx.MockTransport(handle)
    ) as client:
        return evaluate(data, client)


def test_reviewed_lookup_and_empty_control() -> None:
    data = dataset()
    result = run(data, [glyph(1), glyph(2)])
    assert result["status"] == "MATCH"
    assert result["overall"]["exact_rate"] == 1
    assert result["cohorts"]["empty"]["precision"] is None
    data.cases.pop(0)
    assert run(data, [])["status"] == "NO_POSITIVES"
    assert run(data, [], extra=True)["overall"]["false_positive_empty"] == 1


def test_order_duplicates_missing_and_redaction() -> None:
    result = run(dataset(), [glyph(2), glyph(1)])
    assert result["status"] == "MISMATCH"
    assert result["overall"]["wrong_order"] == 1
    assert result["overall"]["recall"] == 1
    result = run(dataset(), [glyph(2), glyph(2), glyph(3)])
    assert result["overall"]["precision"] == pytest.approx(1 / 3)
    assert result["overall"]["recall"] == 0.5
    assert result["overall"]["missing"] == 1
    assert result["overall"]["unexpected"] == 2
    assert result["errors"][0]["index"] == 0
    for secret in [uid(2), "书", "example.test", "测试来源"]:
        assert secret not in json.dumps(result, ensure_ascii=False)


def test_source_and_detail_mismatch_even_with_correct_ids() -> None:
    wrong = glyph(2)
    wrong["edition"]["name"] = "其他版本"
    result = run(dataset(), [glyph(1), wrong], broken=True)
    assert result["overall"]["source_errors"] == 1
    assert result["overall"]["detail_errors"] == 2
    assert result["status"] == "MISMATCH"
    data = dataset()
    data.cases[0].canonical = "字"
    assert run(data, [glyph(1), glyph(2)])["overall"]["wrong_resolution"] == 1


def test_reject_unreviewed_or_duplicate_labels_and_invalid_results() -> None:
    data = dataset().model_dump()
    for changes in [
        {"reviewed": False},
        {"evaluation_authorized": False},
        {"cases": data["cases"] * 2},
    ]:
        with pytest.raises(ValidationError):
            Dataset.model_validate({**data, **changes})
    data["cases"][0]["expected"] *= 2
    with pytest.raises(ValidationError):
        Dataset.model_validate(data)
    with pytest.raises(ValidationError):
        run(dataset(), [{**glyph(1), "authenticityGrade": "D_AI_GENERATED"}])
