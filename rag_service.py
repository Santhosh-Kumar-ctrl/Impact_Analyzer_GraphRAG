import json
import logging
import os
import re
from dataclasses import dataclass
from threading import Event, Lock
from typing import Any, Callable

import requests
from langchain_chroma import Chroma
from langchain_core.messages import BaseMessage, HumanMessage, SystemMessage
from langchain_groq import ChatGroq
from langchain_ollama import OllamaEmbeddings

from config import (
    CHROMA_COLLECTION,
    CHROMA_HOST,
    CHROMA_PORT,
    ENABLE_GRAPH_RETRIEVAL,
    GRAPH_FALLBACK_K,
    GROQ_API_KEY,
    OLLAMA_BASE_URL,
    check_neo4j_available,
)
from graph_retrieval import perform_impact_analysis
from graph_schema import ImpactAnalysisResult, QueryClassification
from impact_analysis import generate_impact_answer
from query_classifier import classify_query
from streaming import stream_model_text

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class RetrievedSource:
    source_file: str
    source_pages: list[int | str]
    excerpt: str
    provenance: str


@dataclass(frozen=True)
class QueryResult:
    classification: QueryClassification
    answer: str
    sources: list[RetrievedSource]
    impact: ImpactAnalysisResult | None = None


class RAGService:
    def __init__(self) -> None:
        self.llm = ChatGroq(
            model=os.getenv("GROQ_MODEL", "openai/gpt-oss-20b"),
            temperature=0,
            max_tokens=2048,
            groq_api_key=GROQ_API_KEY,
        )
        self.embedding_model = OllamaEmbeddings(
            model="nomic-embed-text",
            base_url=OLLAMA_BASE_URL,
        )
        self._db: Chroma | None = None
        self._db_lock = Lock()

    @property
    def db(self) -> Chroma:
        if self._db is not None:
            return self._db

        with self._db_lock:
            db = self._db
            if db is None:
                db = Chroma(
                    host=CHROMA_HOST,
                    port=CHROMA_PORT,
                    collection_name=CHROMA_COLLECTION,
                    embedding_function=self.embedding_model,
                    collection_metadata={"hnsw:space": "cosine"},
                )
                self._db = db
            return db

    def collection_count(self) -> int:
        return self.db._collection.count()

    def health(self) -> dict[str, Any]:
        dependencies: dict[str, dict[str, str]] = {}
        collection_count = None

        try:
            collection_count = self.collection_count()
            dependencies["chromadb"] = {
                "status": "healthy",
                "detail": f"{collection_count} stored chunk(s)",
            }
        except Exception:
            logger.exception("ChromaDB health check failed")
            dependencies["chromadb"] = {
                "status": "unhealthy",
                "detail": "Unable to query the collection",
            }

        try:
            response = requests.get(
                f"{OLLAMA_BASE_URL.rstrip('/')}/api/tags", timeout=3
            )
            response.raise_for_status()
            payload = response.json()
            if not isinstance(payload, dict) or not isinstance(
                payload.get("models"), list
            ):
                raise ValueError("Invalid Ollama model-list response")
            model_names = {
                model.get("name", "").split(":")[0]
                for model in payload["models"]
                if isinstance(model, dict) and isinstance(model.get("name"), str)
            }
            model_status = (
                "healthy" if "nomic-embed-text" in model_names else "unhealthy"
            )
            dependencies["ollama"] = {
                "status": model_status,
                "detail": (
                    "Embedding model is available"
                    if model_status == "healthy"
                    else "nomic-embed-text is not installed"
                ),
            }
        except (requests.RequestException, ValueError):
            logger.exception("Ollama health check failed")
            dependencies["ollama"] = {
                "status": "unhealthy",
                "detail": "Unable to reach Ollama",
            }

        if not GROQ_API_KEY:
            dependencies["groq"] = {
                "status": "unhealthy",
                "detail": "GROQ_API_KEY is not configured",
            }
        else:
            dependencies["groq"] = {
                "status": "healthy",
                "detail": "API key is configured",
            }

        if not ENABLE_GRAPH_RETRIEVAL:
            dependencies["neo4j"] = {
                "status": "disabled",
                "detail": "Graph retrieval is disabled",
            }
        elif check_neo4j_available():
            dependencies["neo4j"] = {
                "status": "healthy",
                "detail": "Connected",
            }
        else:
            dependencies["neo4j"] = {
                "status": "unhealthy",
                "detail": "Unable to connect",
            }

        status = (
            "degraded"
            if any(
                dependency["status"] == "unhealthy"
                for dependency in dependencies.values()
            )
            else "healthy"
        )
        return {
            "status": status,
            "dependencies": dependencies,
            "collection_count": collection_count,
        }

    def answer_query(
        self,
        query: str,
        chat_history: list[BaseMessage] | None = None,
        on_token: Callable[[str], None] | None = None,
        cancel_event: Event | None = None,
    ) -> QueryResult:
        history = chat_history or []
        standalone_query = self._get_standalone_query(query, history)
        classification = classify_query(standalone_query)
        streamed = False

        def emit_token(text: str) -> None:
            nonlocal streamed
            if text and on_token is not None:
                streamed = True
                on_token(text)

        token_callback = emit_token if on_token is not None else None

        def result(
            answer: str,
            chunks: list,
            impact: ImpactAnalysisResult | None,
        ) -> QueryResult:
            if on_token is not None and not streamed:
                on_token(answer)
            return QueryResult(
                classification=classification,
                answer=answer,
                sources=[self._source_from_chunk(chunk) for chunk in chunks],
                impact=impact,
            )

        def generate_final_answer(chunks: list, search_query: str) -> str:
            if token_callback is None:
                return self._generate_final_answer(chunks, search_query, history)
            return self._generate_final_answer(
                chunks,
                search_query,
                history,
                token_callback,
                cancel_event,
            )

        if classification.category == "GENERAL_QUERY":
            if token_callback is None:
                answer = self._generate_general_answer(query, history)
            else:
                answer = self._generate_general_answer(
                    query, history, token_callback, cancel_event
                )
            return result(
                answer,
                [],
                None,
            )

        chunks = []
        impact_result = None

        if (
            classification.category == "GRAPH_RETRIEVAL"
            and ENABLE_GRAPH_RETRIEVAL
            and check_neo4j_available()
        ):
            impact_result = perform_impact_analysis(standalone_query, self.llm)
            if impact_result.entities_found:
                chunks = self._retrieve_chunks(standalone_query, k=2)
                if token_callback is None:
                    answer = generate_impact_answer(
                        impact_result,
                        chunks,
                        standalone_query,
                        self.llm,
                        history,
                    )
                else:
                    answer = generate_impact_answer(
                        impact_result,
                        chunks,
                        standalone_query,
                        self.llm,
                        history,
                        on_token=token_callback,
                        cancel_event=cancel_event,
                    )
            else:
                chunks = self._retrieve_chunks(
                    standalone_query, k=GRAPH_FALLBACK_K
                )
                answer = (
                    generate_final_answer(chunks, standalone_query)
                    if chunks
                    else "No relevant documents found."
                )
        else:
            if classification.category == "GRAPH_RETRIEVAL":
                k = GRAPH_FALLBACK_K
            elif classification.category == "HIGH_CHUNKS":
                k = 4
            else:
                k = 2
            chunks = self._retrieve_chunks(standalone_query, k=k)
            answer = (
                generate_final_answer(chunks, standalone_query)
                if chunks
                else (
                    "I couldn't retrieve any chunks because the vector store is empty. "
                    "Run the ingestion pipeline to populate it first."
                )
            )

        return result(answer, chunks, impact_result)

    def answer_query_stream(
        self,
        query: str,
        chat_history: list[BaseMessage],
        on_token: Callable[[str], None],
        cancel_event: Event,
    ) -> QueryResult:
        return self.answer_query(
            query,
            chat_history,
            on_token=on_token,
            cancel_event=cancel_event,
        )

    def _retrieve_chunks(self, query: str, k: int) -> list:
        retriever = self.db.as_retriever(search_kwargs={"k": k})
        return retriever.invoke(query)

    def _get_standalone_query(
        self, query: str, chat_history: list[BaseMessage]
    ) -> str:
        if not chat_history:
            return query

        messages = [
            SystemMessage(
                content=(
                    "Rewrite the user's latest question into a standalone search "
                    "query using the conversation history. Keep it concise and only "
                    "return the rewritten query."
                )
            ),
            *chat_history[-4:],
            HumanMessage(content=query),
        ]
        response = self.llm.invoke(messages)
        return self._extract_text_content(response.content) or query

    def _generate_general_answer(
        self,
        query: str,
        chat_history: list[BaseMessage],
        on_token: Callable[[str], None] | None = None,
        cancel_event: Event | None = None,
    ) -> str:
        messages = [
            SystemMessage(
                content=(
                    "You are a friendly conversational assistant for a policy Q&A app. "
                    "Answer general conversation directly without relying on or "
                    "inventing facts from policy documents. Use prior conversation "
                    "when relevant, and acknowledge personal details the user shares. "
                    "Keep the response concise."
                )
            ),
            *chat_history[-4:],
            HumanMessage(content=query),
        ]

        if on_token is not None:
            return stream_model_text(
                self.llm,
                messages,
                on_token,
                cancel_event or Event(),
            )
        response = self.llm.invoke(messages)
        return self._extract_text_content(response.content)

    def _generate_final_answer(
        self,
        chunks: list,
        query: str,
        chat_history: list[BaseMessage],
        on_token: Callable[[str], None] | None = None,
        cancel_event: Event | None = None,
    ) -> str:
        prompt_text = f"""Based on the following documents, answer this question: {query}

IMPORTANT OUTPUT RULES:
- Return only the final answer for the user.
- Do not show or mention your reasoning, analysis, chain of thought, or thinking process.
- Never output <think> tags or any content inside them.

CONTENT TO ANALYZE:
"""

        for i, chunk in enumerate(chunks):
            prompt_text += f"--- Document {i + 1} ---\n"
            if "original_content" in chunk.metadata:
                original_data = json.loads(chunk.metadata["original_content"])
                raw_text = original_data.get("raw_text", "")
                if raw_text:
                    prompt_text += f"TEXT:\n{raw_text[:2000]}\n\n"
                tables_html = original_data.get("tables_html", [])
                if tables_html:
                    prompt_text += "TABLES:\n"
                    for j, table in enumerate(tables_html[:2]):
                        prompt_text += f"Table {j + 1}:\n{table[:500]}\n\n"
            else:
                prompt_text += f"TEXT:\n{chunk.page_content[:2000]}\n\n"
            prompt_text += "\n"

        prompt_text += """
Provide a clear, comprehensive answer. If the documents don't contain sufficient information, say so. Cite source documents when possible. Return only the final answer, never include reasoning or <think> tags.

ANSWER:"""

        if chat_history:
            history_text = "\n".join(
                f"{message.type.capitalize()}: {message.content[:200]}"
                for message in chat_history[-4:]
            )
            prompt_text = f"Conversation history:\n{history_text}\n\n{prompt_text}"

        messages = [HumanMessage(content=prompt_text)]
        if on_token is not None:
            return stream_model_text(
                self.llm,
                messages,
                on_token,
                cancel_event or Event(),
            )
        response = self.llm.invoke(messages)
        return self._extract_text_content(response.content)

    def _source_from_chunk(self, chunk) -> RetrievedSource:
        metadata = chunk.metadata
        pages = metadata.get("source_pages", [])
        if pages is None:
            pages = []
        elif not isinstance(pages, list):
            pages = [pages]

        elements_raw = metadata.get("source_elements", "[]")
        try:
            elements = json.loads(elements_raw)
        except (TypeError, json.JSONDecodeError):
            elements = []

        provenance_lines = [
            f"    Source: {metadata.get('source_file', 'Unknown source')}",
            f"    Pages: {', '.join(str(page) for page in pages) if pages else 'Unknown'}",
        ]
        if isinstance(elements, list) and elements:
            first = elements[0]
            provenance_lines.append(
                "    First element: "
                f"{first.get('type', 'Unknown')} on page "
                f"{first.get('page_number', 'Unknown')}"
            )
            if first.get("coordinates"):
                provenance_lines.append(f"    Coordinates: {first['coordinates']}")

        return RetrievedSource(
            source_file=str(metadata.get("source_file", "Unknown source")),
            source_pages=pages,
            excerpt=chunk.page_content[:1000],
            provenance="\n".join(provenance_lines),
        )

    @classmethod
    def _extract_text_content(cls, content: Any) -> str:
        if isinstance(content, str):
            return cls._clean_model_output(content)
        if isinstance(content, list):
            parts = []
            for item in content:
                if isinstance(item, dict) and "text" in item:
                    parts.append(item["text"])
                elif isinstance(item, str):
                    parts.append(item)
            return cls._clean_model_output("".join(parts))
        return cls._clean_model_output(str(content))

    @staticmethod
    def _clean_model_output(text: str) -> str:
        text = re.sub(r"<think>.*?</think>", "", text, flags=re.IGNORECASE | re.DOTALL)
        text = re.sub(r"<think>.*$", "", text, flags=re.IGNORECASE | re.DOTALL)
        return text.strip()
