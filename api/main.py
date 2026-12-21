import logging
from collections.abc import Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage

from api.schemas import (
    ChatHistoryMessage,
    ChatRequest,
    ChatResponse,
    HealthResponse,
)
from rag_service import RAGService

logger = logging.getLogger(__name__)


def _to_langchain_history(
    history: list[ChatHistoryMessage],
) -> list[BaseMessage]:
    messages: list[BaseMessage] = []
    for item in history:
        message_type = HumanMessage if item.role == "user" else AIMessage
        messages.append(message_type(content=item.content))
    return messages


def create_app(service_factory: Callable[[], RAGService] = RAGService) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.rag_service = service_factory()
        try:
            yield
        finally:
            app.state.rag_service = None

    app = FastAPI(
        title="Impact Analyzer API",
        description="Policy document retrieval and knowledge-graph impact analysis.",
        version="1.0.0",
        lifespan=lifespan,
    )

    @app.get("/api/health", response_model=HealthResponse, tags=["health"])
    def health(request: Request) -> HealthResponse:
        try:
            return request.app.state.rag_service.health()
        except Exception as exc:
            logger.exception("Health check failed")
            raise HTTPException(
                status_code=503,
                detail="The API could not check its dependencies.",
            ) from exc

    @app.post("/api/chat", response_model=ChatResponse, tags=["chat"])
    def chat(request: ChatRequest, http_request: Request) -> ChatResponse:
        try:
            result = http_request.app.state.rag_service.answer_query(
                request.message,
                _to_langchain_history(request.history),
            )
        except Exception as exc:
            logger.exception("Chat request failed")
            raise HTTPException(
                status_code=502,
                detail="The request failed while processing an upstream model or data service.",
            ) from exc

        return ChatResponse(
            answer=result.answer,
            classification={
                "category": result.classification.category,
                "reason": result.classification.reason,
                "confidence": result.classification.confidence,
            },
            sources=[
                {
                    "source_file": source.source_file,
                    "source_pages": source.source_pages,
                    "excerpt": source.excerpt,
                }
                for source in result.sources
            ],
            impact=result.impact,
        )

    return app


app = create_app()
