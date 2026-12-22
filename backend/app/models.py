from datetime import datetime
from typing import Any, Literal, Optional
from pydantic import BaseModel, Field, field_validator

AIPlatform = Literal[
    "chatgpt",
    "gemini",
    "claude",
    "copilot",
    "perplexity",
    "deepseek",
    "grok",
    "other",
]
MessageRole = Literal["user", "assistant", "system"]
CapsuleStatus = Literal["active", "paused", "completed"]


class CodeSnippet(BaseModel):
    language: str = "text"
    code: str
    explanation: Optional[str] = None


class ConversationMessagePayload(BaseModel):
    id: str
    role: MessageRole
    content: str
    sequenceNumber: int = Field(ge=1)
    codeSnippets: Optional[list[CodeSnippet]] = None
    timestamp: Optional[str] = None


class ContextSummaryPayload(BaseModel):
    originalObjective: str = ""
    projectBackground: str = ""
    importantRequirements: list[str] = Field(default_factory=list)
    technicalStack: list[str] = Field(default_factory=list)
    completedWork: list[str] = Field(default_factory=list)
    importantDecisions: list[str] = Field(default_factory=list)
    currentProgress: str = ""
    pendingTasks: list[str] = Field(default_factory=list)
    errorsAndProblems: list[str] = Field(default_factory=list)
    importantCode: list[CodeSnippet] = Field(default_factory=list)
    userPreferences: list[str] = Field(default_factory=list)
    nextAction: str = ""
    category: Optional[str] = None
    topics: Optional[list[dict[str, Any]]] = None
    openQuestions: Optional[list[str]] = None


class CaptureReportPayload(BaseModel):
    status: Literal["complete", "incomplete", "unverified"]
    totalMessages: int = Field(ge=0)
    userMessages: int = Field(ge=0)
    assistantMessages: int = Field(ge=0)
    unsupportedContentCount: int = Field(default=0, ge=0)
    capturedAt: str = ""
    lastMessagePreview: str = ""
    warnings: list[str] = Field(default_factory=list)


class ContextCapsulePayload(BaseModel):
    id: str
    title: str = Field(min_length=1, max_length=1000)
    sourcePlatform: AIPlatform
    originalConversationTitle: str
    createdAt: str
    updatedAt: str
    lastUsedAt: Optional[str] = None
    isFavorite: bool = False
    status: CapsuleStatus = "active"
    messageCount: int = Field(ge=0)
    messages: list[ConversationMessagePayload] = Field(min_length=1, max_length=50_000)
    summary: ContextSummaryPayload
    continuationPrompt: str
    schemaVersion: int = 1
    capture: Optional[CaptureReportPayload] = None

    @field_validator("createdAt", "updatedAt", "lastUsedAt")
    @classmethod
    def must_be_timestamp(cls, value: Optional[str]) -> Optional[str]:
        if value is not None:
            datetime.fromisoformat(value.replace("Z", "+00:00"))
        return value


class SyncRequest(BaseModel):
    capsules: list[ContextCapsulePayload] = Field(default_factory=list, max_length=1000)


class SkippedCapsule(BaseModel):
    id: str
    reason: str


class SyncResponse(BaseModel):
    syncedCount: int
    capsules: list[ContextCapsulePayload]
    skipped: list[SkippedCapsule] = Field(default_factory=list)


class ActivityCreate(BaseModel):
    capsuleId: str
    action: Literal["created", "updated", "transferred", "exported", "imported"]
    platform: AIPlatform
