from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from postgrest.exceptions import APIError

from app.auth import AuthenticatedUser, get_current_user
from app.main import PAGE_SIZE, app, get_db


class FakeQuery:
    """The few PostgREST query features the API uses, including its row limit."""

    def __init__(self, rows):
        self.rows, self.window = rows, (0, PAGE_SIZE - 1)

    def select(self, *_):
        return self

    def order(self, *_, **__):
        return self

    def eq(self, column, value):
        self.rows = [r for r in self.rows if r.get(column) == value]
        return self

    def range(self, start, end):
        self.window = (start, end)
        return self

    def execute(self):
        start, end = self.window
        return SimpleNamespace(data=[dict(r) for r in self.rows[start : end + 1]])


class FakeDb:
    def __init__(self, fail=None):
        self.tables = {"capsules": [], "conversation_messages": []}
        self.fail = fail or {}

    def table(self, name):
        return FakeQuery(self.tables[name])

    def rpc(self, name, params):
        payload = params["payload"]

        def execute():
            assert name == "sync_capsule"
            if payload["id"] in self.fail:
                raise APIError({"code": self.fail[payload["id"]], "message": "secret text"})
            self.tables["capsules"].append(
                {
                    "id": payload["id"], "user_id": "user-1", "title": payload["title"],
                    "source_platform": payload["sourcePlatform"],
                    "original_conversation_title": payload["originalConversationTitle"],
                    "summary": payload["summary"], "continuation_prompt": payload["continuationPrompt"],
                    "message_count": len(payload["messages"]), "created_at": payload["createdAt"],
                    "updated_at": payload["updatedAt"], "is_favorite": payload["isFavorite"],
                    "status": payload["status"], "last_used_at": payload["lastUsedAt"],
                    "schema_version": payload["schemaVersion"], "capture": payload["capture"],
                }
            )
            for i, m in enumerate(payload["messages"]):
                self.tables["conversation_messages"].append(
                    {
                        "id": str(uuid4()), "capsule_id": payload["id"], "client_id": m["id"],
                        "role": m["role"], "content": m["content"], "sequence_number": i + 1,
                        "code_snippets": m["codeSnippets"], "message_timestamp": m["timestamp"],
                    }
                )

        return SimpleNamespace(execute=execute)


def capsule(**changes):
    return {
        "id": str(uuid4()), "title": "Shop", "sourcePlatform": "claude",
        "originalConversationTitle": "Shop", "createdAt": "2026-12-01T00:00:00Z",
        "updatedAt": "2026-12-02T00:00:00.000Z", "lastUsedAt": "2026-12-03T00:00:00Z",
        "isFavorite": True, "status": "paused", "messageCount": 2,
        "messages": [
            {"id": "cb-pos-1", "role": "user", "content": "Hi", "sequenceNumber": 1},
            {"id": "cb-pos-2", "role": "assistant", "content": "Yo", "sequenceNumber": 2,
             "codeSnippets": [{"language": "js", "code": "a()"}]},
        ],
        "summary": {"nextAction": "Go", "category": "debugging", "openQuestions": ["Why?"]},
        "continuationPrompt": "Continue",
        "capture": {"status": "complete", "totalMessages": 2, "userMessages": 1,
                    "assistantMessages": 1},
        **changes,
    }


@pytest.fixture
def sync():
    def run(capsules, db=None):
        app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(
            id="user-1", email="dev@example.com", access_token="token"
        )
        database = db or FakeDb()
        app.dependency_overrides[get_db] = lambda: database
        return TestClient(app).post("/api/capsules/sync", json={"capsules": capsules})

    yield run
    app.dependency_overrides.clear()


def test_round_trip_keeps_every_field(sync):
    body = sync([capsule()]).json()
    assert body["syncedCount"] == 1 and body["skipped"] == []
    result = body["capsules"][0]
    assert result["status"] == "paused"
    assert result["lastUsedAt"] == "2026-12-03T00:00:00Z"
    assert result["capture"]["status"] == "complete"
    assert result["summary"]["openQuestions"] == ["Why?"]
    assert [m["id"] for m in result["messages"]] == ["cb-pos-1", "cb-pos-2"]
    assert result["messages"][1]["codeSnippets"][0]["code"] == "a()"


def test_one_bad_capsule_does_not_stop_the_others(sync):
    bad, foreign, good = capsule(id="cap-123"), capsule(), capsule()
    body = sync([bad, foreign, good], FakeDb(fail={foreign["id"]: "42501"})).json()
    assert body["syncedCount"] == 1
    assert [s["id"] for s in body["skipped"]] == ["cap-123", foreign["id"]]
    assert "another account" in body["skipped"][1]["reason"]
    assert "secret text" not in str(body)


def test_missing_migration_is_explained(sync):
    item = capsule()
    body = sync([item], FakeDb(fail={item["id"]: "PGRST202"})).json()
    assert "0002_working_sync.sql" in body["skipped"][0]["reason"]


def test_conversations_longer_than_one_page_are_complete(sync):
    count = PAGE_SIZE + 250
    messages = [
        {"id": f"m{i}", "role": "user", "content": str(i), "sequenceNumber": i + 1}
        for i in range(count)
    ]
    result = sync([capsule(messages=messages, messageCount=count)]).json()["capsules"][0]
    assert len(result["messages"]) == count
    assert result["messages"][-1]["content"] == str(count - 1)


def test_rejects_invalid_dates(sync):
    assert sync([capsule(updatedAt="yesterday")]).status_code == 422
