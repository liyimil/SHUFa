"""Explicitly approved, digest-pinned reference matcher for internal trials."""

import hashlib
import json
import logging
import os
from collections.abc import Callable
from pathlib import Path
from time import time

from calligraphy_ai.calibrate_recognition import Point, Policy
from calligraphy_ai.evaluate_recognition import Digest, Record
from calligraphy_ai.quality import validate_image_bytes
from calligraphy_ai.recognition import RankedRecognition, RecognitionResult, recognize_glyph
from calligraphy_ai.reference_matcher import ReferenceMatcher, ReferenceSet

type Recognizer = Callable[[bytes], RecognitionResult | RankedRecognition]


class Approval(Record):
    report_sha256: Digest
    expires_at: int


def load_trial(root: Path, approval: Approval) -> Recognizer:
    raw = (root / "report.json").read_bytes()
    if approval.expires_at <= time() or hashlib.sha256(raw).hexdigest() != approval.report_sha256:
        raise ValueError("Missing current approval")
    report = json.loads(raw)
    policy = Policy.model_validate(report["policy"])
    selected = Point.model_validate(report["selected"])
    measured = Point.model_validate(report["test_point"])
    test = report["test"]
    if (
        report["status"] != "TEST_MET_POLICY"
        or report["validation_sha256"] == report["test_sha256"]
        or test["dataset_sha256"] != report["test_sha256"]
        or test["status"] != "SCORED"
        or test["score_kind"] != "cosine_similarity"
        or selected.threshold != measured.threshold
        or measured.threshold not in policy.thresholds
        or measured.threshold <= 0
    ):
        raise ValueError("Inconsistent evaluation")
    for point in (selected, measured):
        if (
            not point.meets_policy
            or not point.checks_unknowns(policy)
            or not 0 < point.hits <= point.shown
            or point.coverage < policy.minimum_coverage
            or point.top5_when_shown != point.hits / point.shown
            or point.top5_when_shown < policy.minimum_top5_when_shown
        ):
            raise ValueError("Evaluation below policy")
    bank = ReferenceSet.model_validate_json((root / "references.json").read_bytes())
    bank.minimum_similarity = selected.threshold
    matcher = ReferenceMatcher(bank, root / "images", set())
    if matcher.version != test["model_version"]:
        raise ValueError("Reference version mismatch")

    def recognize(data: bytes) -> RecognitionResult | RankedRecognition:
        if time() >= approval.expires_at:
            return recognize_glyph(data)
        validate_image_bytes(data)
        candidates = matcher.infer(data)
        if not candidates:
            return RecognitionResult(candidates=[], degraded_reason="No eligible candidate.")
        return RankedRecognition(model_version=matcher.version, candidates=candidates)

    return recognize


def configured_recognizer() -> Recognizer:
    directory = os.getenv("AI_TRIAL_DIRECTORY")
    if directory:
        try:
            approval = Approval.model_validate_json(os.environ["AI_TRIAL_APPROVAL"])
            return load_trial(Path(directory), approval)
        except (KeyError, OSError, TypeError, ValueError, RuntimeError):
            logging.getLogger(__name__).warning("Recognition trial rejected; manual input only")
    return recognize_glyph
