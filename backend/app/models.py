from typing import Literal, Optional
from pydantic import BaseModel, Field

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


class ContextCapsulePayload(BaseModel):
    id: str
    title: str = Field(min_length=1)
    sourcePlatform: AIPlatform
    originalConversationTitle: str
    createdAt: str
    updatedAt: str
    lastUsedAt: Optional[str] = None
    isFavorite: bool = False
    status: CapsuleStatus = "active"
    messageCount: int = Field(ge=0)
    messages: list[ConversationMessagePayload] = Field(min_length=1)
    summary: ContextSummaryPayload
    continuationPrompt: str
    schemaVersion: int = 1


class SyncRequest(BaseModel):
    capsules: list[ContextCapsulePayload] = Field(default_factory=list)


class SyncResponse(BaseModel):
    syncedCount: int
    capsules: list[ContextCapsulePayload]


class ActivityCreate(BaseModel):
    capsuleId: str
    action: Literal["created", "updated", "transferred", "exported", "imported"]
    platform: AIPlatform
