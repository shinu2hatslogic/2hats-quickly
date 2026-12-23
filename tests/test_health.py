from fastapi.testclient import TestClient

from app.main import app


def test_healthcheck_is_public_and_returns_ok():
    client = TestClient(app)
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}
    assert "text/html" not in resp.headers.get("content-type", "")
