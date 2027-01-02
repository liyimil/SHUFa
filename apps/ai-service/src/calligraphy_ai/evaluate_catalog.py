"""Check public same-character retrieval against an independently reviewed manifest."""

import argparse
import hashlib
import json
import sys
from collections import Counter
from pathlib import Path
from typing import Annotated, Literal, Self

import httpx
from pydantic import BaseModel, ConfigDict, Field, model_validator

from calligraphy_ai.evaluate_recognition import Han, Record, Version

Id = Annotated[
    str, Field(pattern=r"^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$")
]
Text = Annotated[str, Field(pattern=r"\S")]
Grade = Literal["A_ORIGINAL", "B_RUBBING_OR_AUTHORIZED_EDITION", "C_MODERN_COPY"]


class Filters(Record):
    calligrapherId: Id | None = None
    workId: Id | None = None
    scriptStyle: Literal["REGULAR"] | None = None


class Expected(Record):
    id: Id
    calligrapher: Text
    work: Text
    edition: Text
    source: Text
    grade: Grade
    image: Id | None


class Case(Record):
    query: Han
    canonical: Han | None
    cohort: Version
    filters: Filters
    expected: list[Expected]


class Dataset(Record):
    version: Version
    reviewed: bool
    evaluation_authorized: bool
    cases: list[Case] = Field(min_length=1)

    @model_validator(mode="after")
    def check_cases(self) -> Self:
        if not self.reviewed or not self.evaluation_authorized:
            raise ValueError("Review required")
        keys = set()
        for case in self.cases:
            key = (case.query, case.filters.model_dump_json())
            if key in keys or (case.expected and not case.canonical):
                raise ValueError("Invalid query")
            keys.add(key)
            if len({g.id for g in case.expected}) != len(case.expected):
                raise ValueError("Duplicate result")
        return self


class Response(BaseModel):
    model_config = ConfigDict(strict=True)


class Named(Response):
    id: Id
    name: Text


class Work(Response):
    id: Id
    title: Text


class Rights(Response):
    sourceName: Text
    attributionText: str | None
    licenseName: str | None


class Image(Response):
    id: Id
    url: Text


class Glyph(Response):
    id: Id
    calligrapher: Named
    work: Work
    edition: Named
    rights: Rights
    authenticityGrade: Grade
    image: Image | None
    scriptStyle: Literal["REGULAR"]

    def matches(self, ref: Expected, filters: Filters) -> bool:
        return (
            self.calligrapher.name == ref.calligrapher
            and self.work.title == ref.work
            and self.edition.name == ref.edition
            and self.rights.sourceName == ref.source
            and self.authenticityGrade == ref.grade
            and (self.image.id if self.image else None) == ref.image
            and filters.calligrapherId in (None, self.calligrapher.id)
            and filters.workId in (None, self.work.id)
            and (
                ref.grade != "C_MODERN_COPY"
                or (
                    bool((self.rights.licenseName or "").strip())
                    and (self.rights.attributionText or "").startswith("临摹者：")
                    and bool((self.rights.attributionText or "")[4:].strip())
                )
            )
        )


class Detail(Glyph):
    character: Han


class Result(Response):
    query: Han
    canonicalCharacter: Han | None
    filters: Filters
    glyphs: list[Glyph]


def check(case: Case, client: httpx.Client) -> Counter[str]:
    response = client.get(
        f"characters/{case.query}/glyphs", params=case.filters.model_dump(exclude_none=True)
    )
    result = Result.model_validate_json(response.raise_for_status().content)
    expected = {row.id: row for row in case.expected}
    ids = [g.id for g in result.glyphs]
    common = set(ids).intersection(expected)
    counts = Counter(
        queries=1,
        returned=len(ids),
        expected=len(expected),
        hits=len(common),
        missing=len(expected) - len(common),
        unexpected=len(ids) - len(common),
        wrong_resolution=int(
            (result.query, result.canonicalCharacter, result.filters)
            != (case.query, case.canonical, case.filters)
        ),
        wrong_order=int(
            list(expected) != ids and set(ids) == expected.keys() and len(ids) == len(expected)
        ),
        false_positive_empty=int(not expected and bool(ids)),
        source_errors=0,
        detail_errors=0,
    )
    for glyph in result.glyphs:
        if glyph.id not in expected:
            continue
        if not glyph.matches(expected[glyph.id], case.filters):
            counts["source_errors"] += 1
        detail = client.get(f"glyphs/{glyph.id}")
        if detail.status_code == 404:
            counts["detail_errors"] += 1
            continue
        record = Detail.model_validate_json(detail.raise_for_status().content)
        if (
            record.character != case.canonical
            or record.model_dump(exclude={"character"}) != glyph.model_dump()
        ):
            counts["detail_errors"] += 1
    counts["exact"] = int(
        list(expected) == ids
        and not any(counts[k] for k in ("wrong_resolution", "source_errors", "detail_errors"))
    )
    return counts


def summarize(c: Counter[str]) -> dict[str, int | float | None]:
    return {
        **c,
        "exact_rate": c["exact"] / c["queries"],
        "precision": c["hits"] / c["returned"] if c["returned"] else None,
        "recall": c["hits"] / c["expected"] if c["expected"] else None,
    }


def evaluate(dataset: Dataset, client: httpx.Client) -> dict[str, object]:
    total: Counter[str] = Counter()
    groups: dict[str, Counter[str]] = {}
    errors = []
    for index, case in enumerate(dataset.cases):
        counts = check(case, client)
        total.update(counts)
        groups.setdefault(case.cohort, Counter()).update(counts)
        if not counts["exact"]:
            errors.append({"index": index, "counts": dict(counts)})
    return {
        "dataset_sha256": hashlib.sha256(dataset.model_dump_json().encode()).hexdigest(),
        "status": "MISMATCH" if errors else "MATCH" if total["expected"] else "NO_POSITIVES",
        "overall": summarize(total),
        "cohorts": {key: summarize(value) for key, value in groups.items()},
        "errors": errors,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("api_base")
    args = parser.parse_args()
    try:
        raw = sys.stdin.buffer.read() if str(args.manifest) == "-" else args.manifest.read_bytes()
        dataset = Dataset.model_validate_json(raw)
        base = httpx.URL(args.api_base)
        if (
            not base.host
            or base.userinfo
            or base.query
            or base.fragment
            or base.path.rstrip("/") != "/api/v1"
            or (
                base.scheme != "https"
                and not (base.scheme == "http" and base.host in {"127.0.0.1", "localhost", "::1"})
            )
        ):
            raise ValueError("Invalid origin")
        with httpx.Client(
            base_url=base, trust_env=False, follow_redirects=False, timeout=10
        ) as client:
            report = evaluate(dataset, client)
    except (OSError, ValueError, httpx.HTTPError, httpx.InvalidURL):
        parser.error("Check reviewed inputs, API base, response contract and service availability")
    print(json.dumps(report, sort_keys=True, indent=2))
    if report["status"] != "MATCH":
        raise SystemExit(1)


if __name__ == "__main__":
    main()
