from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from graph_schema import ImpactAnalysisResult

QueryCategory = Literal[
    "GENERAL_QUERY",
    "LOW_CHUNKS",
    "HIGH_CHUNKS",
    "GRAPH_RETRIEVAL",
]


class ChatHistoryMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=10_000)


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message: str = Field(min_length=1, max_length=10_000)
    history: list[ChatHistoryMessage] = Field(default_factory=list, max_length=20)


class ClassificationResponse(BaseModel):
    category: QueryCategory
    reason: str
    confidence: float = Field(ge=0.0, le=1.0)


class SourceResponse(BaseModel):
    source_file: str
    source_pages: list[int | str]
    excerpt: str


class ChatResponse(BaseModel):
    answer: str
    classification: ClassificationResponse
    sources: list[SourceResponse]
    impact: ImpactAnalysisResult | None = None


class DependencyHealth(BaseModel):
    status: Literal["healthy", "unhealthy", "disabled"]
    detail: str


class HealthResponse(BaseModel):
    status: Literal["healthy", "degraded"]
    dependencies: dict[str, DependencyHealth]
    collection_count: int | None = None
