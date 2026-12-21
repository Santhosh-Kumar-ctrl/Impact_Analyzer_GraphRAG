import json
import os

from langchain_core.messages import HumanMessage, SystemMessage
from langchain_groq import ChatGroq
from dotenv import load_dotenv
from graph_schema import QueryClassification
from config import CLASSIFICATION_CONFIDENCE_THRESHOLD

load_dotenv()

_classifier_llm = ChatGroq(
    model=os.getenv("GROQ_MODEL", "openai/gpt-oss-20b"),
    temperature=0,
    max_tokens=256,
    groq_api_key=os.getenv("GROQ_API_KEY"),
)

CLASSIFICATION_PROMPT = """Classify the query into one category:
- GENERAL_QUERY: Greetings, personal disclosures, and casual conversation answerable without information from the indexed documents.
- LOW_CHUNKS: Simple factual lookups from the indexed documents, including asking which documents are available or what they cover. Use 1-2 excerpts.
- HIGH_CHUNKS: Complex questions needing multiple sections.
- GRAPH_RETRIEVAL: What-if scenarios, impact analysis, or policy change questions.

Return only one JSON object with exactly these fields: category, reason, confidence.
The category must exactly match one of the names above. Confidence must be a number
from 0 to 1. Do not wrap the JSON in markdown fences.

Classify the following query."""


def classify_query(query: str) -> QueryClassification:
    try:
        messages = [
            SystemMessage(content=CLASSIFICATION_PROMPT),
            HumanMessage(content=query),
        ]
        response = _classifier_llm.invoke(messages)
        content = response.content
        if isinstance(content, list):
            content = "".join(
                item.get("text", "") if isinstance(item, dict) else str(item)
                for item in content
            )
        if not isinstance(content, str):
            raise ValueError("Classifier response was not text")

        try:
            data = json.loads(content)
        except json.JSONDecodeError:
            start = content.find("{")
            end = content.rfind("}")
            if start < 0 or end <= start:
                raise
            data = json.loads(content[start : end + 1])

        result = QueryClassification.model_validate(data)

        valid_categories = {
            "GENERAL_QUERY",
            "LOW_CHUNKS",
            "HIGH_CHUNKS",
            "GRAPH_RETRIEVAL",
        }
        if result.category not in valid_categories:
            result.category = "HIGH_CHUNKS"

        if result.confidence < CLASSIFICATION_CONFIDENCE_THRESHOLD:
            result.category = "HIGH_CHUNKS"

        return result
    except Exception as e:
        print(f"Classification failed: {e}. Defaulting to HIGH_CHUNKS.")
        return QueryClassification(
            category="HIGH_CHUNKS",
            reason="Classification failed, using safe default",
            confidence=0.0,
        )
