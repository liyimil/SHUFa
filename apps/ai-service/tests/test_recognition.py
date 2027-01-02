from io import BytesIO

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from worker_fixture import query, stroke, trial_fixture

from calligraphy_ai.main import app
from calligraphy_ai.quality import InvalidImageError
from calligraphy_ai.recognition import recognize_glyph


def _to_png_bytes(image: Image.Image) -> bytes:
    output = BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()


def test_recognition_returns_degraded_status() -> None:
    image = Image.new("L", (512, 512), 235)
    result = recognize_glyph(_to_png_bytes(image))

    assert result.status == "DEGRADED"
    assert result.model_version == "degraded-v1"
    assert result.candidates == []
    assert "not yet available" in result.degraded_reason


def test_recognition_handles_empty_image() -> None:
    image = Image.new("L", (256, 256), 255)
    result = recognize_glyph(_to_png_bytes(image))

    assert result.status == "DEGRADED"
    assert result.candidates == []


def test_recognition_handles_image_with_content() -> None:
    image = Image.new("L", (512, 512), 235)
    from PIL import ImageDraw

    draw = ImageDraw.Draw(image)
    draw.rectangle((200, 100, 312, 412), fill=15)

    result = recognize_glyph(_to_png_bytes(image))

    assert result.status == "DEGRADED"
    assert result.model_version == "degraded-v1"
    assert len(result.candidates) == 0


def test_recognition_rejects_invalid_image_bytes() -> None:
    with pytest.raises(InvalidImageError):
        recognize_glyph(b"not-an-image")


def test_worker_fixture_ranks_unseen_queries_and_rejects_unrelated_shapes() -> None:
    def upload(
        client: TestClient, data: bytes, route: str = "glyph-recognition"
    ) -> dict[str, object]:
        response = client.post(f"/v1/{route}", files={"file": ("fixture.jpg", data, "image/jpeg")})
        assert response.status_code == 200
        return dict(response.json())

    with trial_fixture():
        with TestClient(app) as client:
            assert upload(client, query, "image-quality")["status"] == "PASS"
            ranked = upload(client, query)
            assert ranked["status"] == "AVAILABLE"
            assert len(str(ranked["model_version"])) <= 80
            candidates = ranked["candidates"]
            assert isinstance(candidates, list)
            assert [c["character"] for c in candidates] == ["一", "十"]
            assert candidates[0]["confidence"] > candidates[1]["confidence"]
            assert upload(client, stroke(True, 8))["status"] == "DEGRADED"
            assert upload(client, stroke(False, -6))["status"] == "AVAILABLE"
    with TestClient(app) as client:
        assert upload(client, query)["status"] == "DEGRADED"
    with TestClient(app) as client:
        assert upload(client, query)["status"] == "DEGRADED"
