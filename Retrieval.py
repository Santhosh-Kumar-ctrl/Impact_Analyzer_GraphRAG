import sys

from langchain_core.messages import AIMessage, HumanMessage

from config import ENABLE_GRAPH_RETRIEVAL, check_neo4j_available
from rag_service import RAGService


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")

    service = RAGService()
    collection_count = service.collection_count()
    if collection_count == 0:
        print(
            "WARNING: No chunks are indexed in remote ChromaDB yet. "
            "Run Ingestion_pipeline.py first and make sure PDF_PATH points to valid PDFs."
        )

    if ENABLE_GRAPH_RETRIEVAL:
        if check_neo4j_available():
            print("Neo4j connected. Graph retrieval enabled.")
        else:
            print("Neo4j unavailable. Graph queries will fall back to vector retrieval.")

    print("History-aware RAG ready. Type 'exit' or 'quit' to stop.\n")
    print(f"Loaded {collection_count} stored chunk(s) from Chroma.\n")
    chat_history = []

    while True:
        query = input("You: ").strip()
        if query.lower() in {"exit", "quit"}:
            print("Goodbye.")
            break
        if not query:
            continue

        try:
            result = service.answer_query(query, chat_history)
        except Exception as exc:
            print(f"Query failed: {exc}")
            continue

        classification = result.classification
        print(
            f"[Classification: {classification.category} "
            f"(confidence: {classification.confidence:.2f})]"
        )

        if result.sources:
            print(f"Retrieved {len(result.sources)} chunk(s):")
            for index, source in enumerate(result.sources, start=1):
                preview = source.excerpt[:200].replace("\n", " ")
                print(f"  {index}. {preview}...")
                print(source.provenance)

        chat_history.append(HumanMessage(content=query))
        chat_history.append(AIMessage(content=result.answer))
        print("=" * 150)
        print(f"Assistant: {result.answer}\n")


if __name__ == "__main__":
    main()
