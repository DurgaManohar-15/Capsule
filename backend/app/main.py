from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from supabase import Client

from .auth import AuthenticatedUser, create_user_supabase_client, get_current_user
from .config import Settings, get_settings
from .models import (
    ActivityCreate,
    ContextCapsulePayload,
    SyncRequest,
    SyncResponse,
)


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
        resp = (
            db.table("capsules")
            .select("*, conversation_messages(*)")
            .eq("user_id", user.id)
            .order("updated_at", desc=True)
            .execute()
        )
        rows = getattr(resp, "data", []) or []
        return [_row_to_capsule(row) for row in rows]

    @app.post("/api/capsules/sync", response_model=SyncResponse)
    def sync_capsules(
        payload: SyncRequest,
        user: AuthenticatedUser = Depends(get_current_user),
        db: Client = Depends(get_db),
    ) -> SyncResponse:
        synced_count = 0
        for capsule in payload.capsules:
            _upsert_capsule_record(db, user.id, capsule)
            synced_count += 1

        resp = (
            db.table("capsules")
            .select("*, conversation_messages(*)")
            .eq("user_id", user.id)
            .order("updated_at", desc=True)
            .execute()
        )
        rows = getattr(resp, "data", []) or []
        return SyncResponse(
            syncedCount=synced_count,
            capsules=[_row_to_capsule(row) for row in rows],
        )

    @app.delete("/api/capsules/{capsule_id}", status_code=status.HTTP_204_NO_CONTENT)
    def delete_capsule(
        capsule_id: str,
        user: AuthenticatedUser = Depends(get_current_user),
        db: Client = Depends(get_db),
    ) -> None:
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


def _upsert_capsule_record(
    db: Client, user_id: str, capsule: ContextCapsulePayload
) -> None:
    db.table("capsules").upsert(
        {
            "id": capsule.id,
            "user_id": user_id,
            "title": capsule.title,
            "source_platform": capsule.sourcePlatform,
            "original_conversation_title": capsule.originalConversationTitle,
            "summary": capsule.summary.model_dump(),
            "continuation_prompt": capsule.continuationPrompt,
            "message_count": len(capsule.messages),
            "created_at": capsule.createdAt,
            "updated_at": capsule.updatedAt,
            "is_favorite": capsule.isFavorite,
        }
    ).execute()

    db.table("conversation_messages").delete().eq("capsule_id", capsule.id).execute()
    message_rows = [
        {
            "id": msg.id,
            "capsule_id": capsule.id,
            "role": msg.role,
            "content": msg.content,
            "sequence_number": msg.sequenceNumber,
        }
        for msg in capsule.messages
    ]
    if message_rows:
        db.table("conversation_messages").insert(message_rows).execute()


def _row_to_capsule(row: dict) -> ContextCapsulePayload:
    raw_messages = sorted(
        row.get("conversation_messages") or [],
        key=lambda m: m.get("sequence_number", 0),
    )
    messages = [
        {
            "id": str(m["id"]),
            "role": m["role"],
            "content": m["content"],
            "sequenceNumber": m["sequence_number"],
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
        status="active",
        messageCount=row.get("message_count", len(messages)),
        messages=messages,
        summary=row.get("summary") or {},
        continuationPrompt=row.get("continuation_prompt", ""),
    )


app = create_app()
