import logging
from uuid import UUID

from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from postgrest.exceptions import APIError
from supabase import Client

from .auth import AuthenticatedUser, create_user_supabase_client, get_current_user
from .config import Settings, get_settings
from .models import (
    ActivityCreate,
    ContextCapsulePayload,
    SkippedCapsule,
    SyncRequest,
    SyncResponse,
)

logger = logging.getLogger("contextbridge")

# Supabase returns at most this many rows per request.
PAGE_SIZE = 1000


def get_db(
    user: AuthenticatedUser = Depends(get_current_user),
    cfg: Settings = Depends(get_settings),
) -> Client:
    return create_user_supabase_client(cfg, user.access_token)


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="ContextBridge API",
        version="0.1.0",
        description="Backend synchronization API for ContextBridge.",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/health")
    def health(cfg: Settings = Depends(get_settings)) -> dict[str, object]:
        return {
            "status": "ok",
            "supabaseConfigured": cfg.is_supabase_configured,
        }

    @app.get("/api/capsules", response_model=list[ContextCapsulePayload])
    def list_capsules(
        user: AuthenticatedUser = Depends(get_current_user),
        db: Client = Depends(get_db),
    ) -> list[ContextCapsulePayload]:
        return _load_capsules(db, user.id)

    @app.post("/api/capsules/sync", response_model=SyncResponse)
    def sync_capsules(
        payload: SyncRequest,
        user: AuthenticatedUser = Depends(get_current_user),
        db: Client = Depends(get_db),
    ) -> SyncResponse:
        synced_count = 0
        skipped: list[SkippedCapsule] = []
        for capsule in payload.capsules:
            reason = _save_capsule(db, capsule)
            if reason is None:
                synced_count += 1
            else:
                skipped.append(SkippedCapsule(id=capsule.id, reason=reason))

        return SyncResponse(
            syncedCount=synced_count,
            capsules=_load_capsules(db, user.id),
            skipped=skipped,
        )

    @app.delete("/api/capsules/{capsule_id}", status_code=status.HTTP_204_NO_CONTENT)
    def delete_capsule(
        capsule_id: str,
        user: AuthenticatedUser = Depends(get_current_user),
        db: Client = Depends(get_db),
    ) -> None:
        if not _is_uuid(capsule_id):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Capsule not found.",
            )
        resp = (
            db.table("capsules")
            .delete()
            .eq("id", capsule_id)
            .eq("user_id", user.id)
            .execute()
        )
        rows = getattr(resp, "data", None)
        if rows is not None and len(rows) == 0:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Capsule not found.",
            )

    @app.post("/api/activity", status_code=status.HTTP_201_CREATED)
    def log_activity(
        payload: ActivityCreate,
        _user: AuthenticatedUser = Depends(get_current_user),
        db: Client = Depends(get_db),
    ) -> dict[str, str]:
        db.table("capsule_activity").insert(
            {
                "capsule_id": payload.capsuleId,
                "action": payload.action,
                "platform": payload.platform,
            }
        ).execute()
        return {"status": "recorded"}

    return app


def _is_uuid(value: str) -> bool:
    try:
        UUID(value)
    except ValueError:
        return False
    return True


def _save_capsule(db: Client, capsule: ContextCapsulePayload) -> str | None:
    """Stores one capsule. Returns None on success, otherwise a reason for the user.

    One bad capsule must not stop the others. An older copy than the stored one is
    not an error: the client receives the newer copy in the same response.
    """
    if not _is_uuid(capsule.id):
        return "Its id is not in the format the cloud database needs."
    try:
        db.rpc("sync_capsule", {"payload": capsule.model_dump(mode="json")}).execute()
    except APIError as exc:
        # Only the code: messages can contain conversation text.
        logger.warning("sync_capsule failed with code %s", exc.code)
        if exc.code in ("PGRST202", "42883"):
            return "The database is missing migration 0002_working_sync.sql."
        if exc.code == "42501":
            return "It belongs to another account."
        return "The database rejected it."
    return None


def _load_capsules(db: Client, user_id: str) -> list[ContextCapsulePayload]:
    capsules: list[ContextCapsulePayload] = []
    for row in _fetch_all(
        lambda: db.table("capsules")
        .select("*")
        .eq("user_id", user_id)
        .order("updated_at", desc=True)
        .order("id")
    ):
        capsule_id = row["id"]
        row["conversation_messages"] = _fetch_all(
            lambda: db.table("conversation_messages")
            .select("*")
            .eq("capsule_id", capsule_id)
            .order("sequence_number")
        )
        if row["conversation_messages"]:
            capsules.append(_row_to_capsule(row))
    return capsules


def _fetch_all(build_query) -> list[dict]:
    """Reads every page, so long conversations are never returned cut off."""
    rows: list[dict] = []
    while True:
        resp = build_query().range(len(rows), len(rows) + PAGE_SIZE - 1).execute()
        page = getattr(resp, "data", None) or []
        rows.extend(page)
        if len(page) < PAGE_SIZE:
            return rows


def _row_to_capsule(row: dict) -> ContextCapsulePayload:
    raw_messages = sorted(
        row.get("conversation_messages") or [],
        key=lambda m: m.get("sequence_number", 0),
    )
    messages = [
        {
            "id": m.get("client_id") or str(m["id"]),
            "role": m["role"],
            "content": m["content"],
            "sequenceNumber": m["sequence_number"],
            "codeSnippets": m.get("code_snippets"),
            "timestamp": m.get("message_timestamp"),
        }
        for m in raw_messages
    ]
    return ContextCapsulePayload(
        id=str(row["id"]),
        title=row["title"],
        sourcePlatform=row["source_platform"],
        originalConversationTitle=row["original_conversation_title"],
        createdAt=row["created_at"],
        updatedAt=row["updated_at"],
        isFavorite=bool(row.get("is_favorite", False)),
        status=row.get("status") or "active",
        lastUsedAt=row.get("last_used_at"),
        messageCount=row.get("message_count", len(messages)),
        messages=messages,
        summary=row.get("summary") or {},
        continuationPrompt=row.get("continuation_prompt", ""),
        schemaVersion=row.get("schema_version") or 1,
        capture=row.get("capture"),
    )


app = create_app()
