from fastapi.testclient import TestClient

from app.auth import AuthenticatedUser, get_current_user
from app.main import app, get_db


def test_health_endpoint() -> None:
    client = TestClient(app)
    resp = client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert "supabaseConfigured" in body


def test_capsules_requires_authentication() -> None:
    app.dependency_overrides.clear()
    client = TestClient(app)
    resp = client.get("/api/capsules")
    assert resp.status_code == 401


def test_sync_rejects_empty_messages_payload() -> None:
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(
        id="user-1", email="dev@example.com", access_token="token"
    )
    app.dependency_overrides[get_db] = lambda: object()
    client = TestClient(app)
    resp = client.post(
        "/api/capsules/sync",
        json={
            "capsules": [
                {
                    "id": "cap-1",
                    "title": "Invalid Capsule",
                    "sourcePlatform": "chatgpt",
                    "originalConversationTitle": "Invalid",
                    "createdAt": "2026-12-02T00:00:00Z",
                    "updatedAt": "2026-12-02T00:00:00Z",
                    "messageCount": 0,
                    "messages": [],
                    "summary": {},
                    "continuationPrompt": "Continue",
                }
            ]
        },
    )
    app.dependency_overrides.clear()
    assert resp.status_code == 422
