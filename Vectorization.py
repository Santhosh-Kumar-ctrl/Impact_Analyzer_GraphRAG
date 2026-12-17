from langchain_ollama import OllamaEmbeddings
from langchain_chroma import Chroma
from config import CHROMA_COLLECTION, CHROMA_HOST, CHROMA_PORT, OLLAMA_BASE_URL


def create_vector_store(documents):
    """Create and populate the remote ChromaDB vector store."""
    print("Creating embeddings and storing in ChromaDB...")

    embedding_model = OllamaEmbeddings(
        model="nomic-embed-text",
        base_url=OLLAMA_BASE_URL,
    )

    print("--- Creating vector store ---")
    vectorstore = Chroma(
        host=CHROMA_HOST,
        port=CHROMA_PORT,
        collection_name=CHROMA_COLLECTION,
        embedding_function=embedding_model,
        collection_metadata={"hnsw:space": "cosine"},
        create_collection_if_not_exists=True,
    )
    vectorstore.add_documents(documents)
    print("--- Finished creating vector store ---")

    print(
        f"Vector store updated at {CHROMA_HOST}:{CHROMA_PORT} "
        f"in collection '{CHROMA_COLLECTION}'"
    )
    return vectorstore
