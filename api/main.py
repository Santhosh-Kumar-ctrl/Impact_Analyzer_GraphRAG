import asyncio
import json
import logging
from collections.abc import Callable
from contextlib import asynccontextmanager
from threading import Event

from fastapi import BackgroundTasks, FastAPI, HTTPException, Query, Request, UploadFile
from fastapi.responses import StreamingResponse
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage
from starlette.concurrency import run_in_threadpool

from api.document_service import DocumentService, MAX_UPLOAD_BYTES
from api.graph import get_node_details, get_related_graph
from api.schemas import (
    ChatHistoryMessage,
    ChatRequest,
    ChatResponse,
    DocumentJobResponse,
    DocumentListResponse,
    GraphNodeDetailsResponse,
    GraphResponse,
    HealthResponse,
)
from rag_service import QueryResult, RAGService

logger = logging.getLogger(__name__)


def _to_langchain_history(
    history: list[ChatHistoryMessage],
) -> list[BaseMessage]:
    messages: list[BaseMessage] = []
    for item in history:
        message_type = HumanMessage if item.role == "user" else AIMessage
        messages.append(message_type(content=item.content))
    return messages


def _chat_response(result: QueryResult) -> ChatResponse:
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


def create_app(
    service_factory: Callable[[], RAGService] = RAGService,
    document_service_factory: Callable[[], DocumentService] = DocumentService,
) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.rag_service = service_factory()
        app.state.document_service = document_service_factory()
        try:
            yield
        finally:
            app.state.rag_service = None
            app.state.document_service = None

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

        return _chat_response(result)

    @app.post(
        "/api/chat/stream",
        response_class=StreamingResponse,
        responses={200: {"content": {"text/event-stream": {}}}},
        tags=["chat"],
    )
    async def chat_stream(request: ChatRequest, http_request: Request):
        async def event_stream():
            loop = asyncio.get_running_loop()
            events: asyncio.Queue[tuple[str, object]] = asyncio.Queue()
            cancel_event = Event()
            service = http_request.app.state.rag_service
            history = _to_langchain_history(request.history)

            def publish(event: str, payload: object) -> None:
                if not cancel_event.is_set():
                    loop.call_soon_threadsafe(events.put_nowait, (event, payload))

            def process_query() -> None:
                try:
                    stream_query = getattr(service, "answer_query_stream", None)
                    if callable(stream_query):
                        result = stream_query(
                            request.message,
                            history,
                            lambda text: publish("delta", text),
                            cancel_event,
                        )
                    else:
                        result = service.answer_query(request.message, history)
                        for offset in range(0, len(result.answer), 64):
                            publish("delta", result.answer[offset : offset + 64])
                    publish("complete", result)
                except InterruptedError:
                    if not cancel_event.is_set():
                        logger.exception("Streaming chat request was interrupted")
                        publish("error", None)
                except Exception:
                    logger.exception("Streaming chat request failed")
                    publish("error", None)

            worker = asyncio.create_task(run_in_threadpool(process_query))
            try:
                while True:
                    if await http_request.is_disconnected():
                        cancel_event.set()
                        return
                    try:
                        event, payload = await asyncio.wait_for(events.get(), timeout=0.25)
                    except asyncio.TimeoutError:
                        continue

                    if event == "delta":
                        yield (
                            "event: delta\n"
                            f"data: {json.dumps({'text': payload})}\n\n"
                        )
                    elif event == "complete":
                        yield (
                            "event: complete\n"
                            f"data: {_chat_response(payload).model_dump_json()}\n\n"
                        )
                        return
                    else:
                        yield (
                            "event: error\n"
                            f"data: {json.dumps({'detail': 'The request failed while processing an upstream model or data service.'})}\n\n"
                        )
                        return
            finally:
                if not worker.done():
                    cancel_event.set()

        return StreamingResponse(
            event_stream(),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )

    @app.get(
        "/api/graph",
        response_model=GraphResponse,
        tags=["graph"],
    )
    def graph(
        query: str = Query(min_length=1, max_length=1000),
        limit: int = Query(default=100, ge=1, le=300),
        edge_limit: int = Query(default=250, ge=0, le=1000),
    ) -> GraphResponse:
        try:
            return get_related_graph(query, limit, edge_limit)
        except Exception as exc:
            logger.exception("Knowledge graph query failed")
            raise HTTPException(
                status_code=503,
                detail="The knowledge graph is unavailable.",
            ) from exc

    @app.get(
        "/api/graph/nodes/{node_id}",
        response_model=GraphNodeDetailsResponse,
        tags=["graph"],
    )
    def graph_node(node_id: str) -> GraphNodeDetailsResponse:
        try:
            result = get_node_details(node_id)
        except Exception as exc:
            logger.exception("Knowledge graph node query failed")
            raise HTTPException(
                status_code=503,
                detail="The knowledge graph is unavailable.",
            ) from exc
        if result is None:
            raise HTTPException(status_code=404, detail="Graph node not found.")
        return result

    @app.get(
        "/api/documents",
        response_model=DocumentListResponse,
        tags=["documents"],
    )
    def documents(http_request: Request) -> DocumentListResponse:
        try:
            return {
                "documents": http_request.app.state.document_service.list_documents()
            }
        except Exception as exc:
            logger.exception("Document listing failed")
            raise HTTPException(
                status_code=500,
                detail="The document library could not be loaded.",
            ) from exc

    @app.post(
        "/api/documents/upload",
        response_model=DocumentJobResponse,
        status_code=202,
        tags=["documents"],
    )
    async def upload_document(
        file: UploadFile,
        background_tasks: BackgroundTasks,
        http_request: Request,
    ) -> DocumentJobResponse:
        content_length = http_request.headers.get("content-length")
        if content_length and content_length.isdigit():
            if int(content_length) > MAX_UPLOAD_BYTES + 1024 * 1024:
                raise HTTPException(
                    status_code=413,
                    detail="The PDF exceeds the 25 MB upload limit.",
                )
        if file.content_type not in {"application/pdf", "application/octet-stream"}:
            raise HTTPException(
                status_code=415,
                detail="Upload a PDF document.",
            )
        content = await file.read(MAX_UPLOAD_BYTES + 1)
        if len(content) > MAX_UPLOAD_BYTES:
            raise HTTPException(
                status_code=413,
                detail="The PDF exceeds the 25 MB upload limit.",
            )
        try:
            job = http_request.app.state.document_service.save_upload(
                file.filename or "",
                content,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        background_tasks.add_task(
            http_request.app.state.document_service.ingest,
            job["job_id"],
        )
        return job

    @app.get(
        "/api/documents/jobs/{job_id}",
        response_model=DocumentJobResponse,
        tags=["documents"],
    )
    def document_job(job_id: str, http_request: Request) -> DocumentJobResponse:
        job = http_request.app.state.document_service.get_job(job_id)
        if job is None:
            raise HTTPException(status_code=404, detail="Ingestion job not found.")
        return job

    return app


app = create_app()
