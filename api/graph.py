import re
from typing import Any

from neo4j import GraphDatabase

from config import (
    ENABLE_GRAPH_RETRIEVAL,
    NEO4J_DATABASE,
    NEO4J_PASSWORD,
    NEO4J_URI,
    NEO4J_USERNAME,
)

_QUERY_STOP_WORDS = {
    "about",
    "after",
    "again",
    "all",
    "also",
    "and",
    "any",
    "are",
    "because",
    "before",
    "between",
    "can",
    "could",
    "did",
    "does",
    "for",
    "from",
    "give",
    "has",
    "have",
    "how",
    "into",
    "its",
    "make",
    "me",
    "more",
    "most",
    "please",
    "related",
    "show",
    "some",
    "that",
    "the",
    "their",
    "them",
    "then",
    "there",
    "these",
    "they",
    "this",
    "those",
    "through",
    "under",
    "using",
    "was",
    "what",
    "when",
    "where",
    "which",
    "while",
    "who",
    "why",
    "with",
    "would",
    "you",
    "your",
}


def _json_value(value: Any) -> Any:
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    if isinstance(value, (list, tuple)):
        return [_json_value(item) for item in value]
    if isinstance(value, dict):
        return {str(key): _json_value(item) for key, item in value.items()}
    return str(value)


def _node_response(
    node_id: str, labels: list[str], properties: dict[str, Any]
) -> dict[str, Any]:
    return {
        "node_id": node_id,
        "label": labels[0] if labels else "Node",
        "properties": _json_value(properties),
    }


def _get_driver():
    if not ENABLE_GRAPH_RETRIEVAL:
        raise RuntimeError("Graph retrieval is disabled.")
    if not NEO4J_PASSWORD:
        raise RuntimeError("Neo4j credentials are not configured.")
    return GraphDatabase.driver(
        NEO4J_URI,
        auth=(NEO4J_USERNAME, NEO4J_PASSWORD),
    )


def _query_terms(query: str) -> list[str]:
    terms = re.findall(r"[a-z0-9]+", query.lower())
    return list(
        dict.fromkeys(
            term
            for term in terms
            if (
                len(term) > 2
                or (term.isdigit() and len(term) > 1)
            )
            and term not in _QUERY_STOP_WORDS
        )
    )[:12]


def get_related_graph(
    query: str,
    limit: int,
    edge_limit: int,
) -> dict[str, list[dict[str, Any]]]:
    terms = _query_terms(query)
    if not terms:
        return {"nodes": [], "edges": []}

    driver = _get_driver()
    try:
        with driver.session(database=NEO4J_DATABASE) as session:
            seed_records = list(
                session.run(
                    """MATCH (n)
                    WITH n,
                         [term IN $terms
                          WHERE toLower(coalesce(n.name, "")) CONTAINS term
                             OR toLower(coalesce(n.description, "")) CONTAINS term]
                         AS matched_terms
                    WHERE size(matched_terms) > 0
                    RETURN elementId(n) AS node_id, labels(n) AS labels,
                           properties(n) AS properties, size(matched_terms) AS score
                    ORDER BY score DESC, toLower(coalesce(n.name, "")) ASC
                    LIMIT $seed_limit""",
                    terms=terms,
                    seed_limit=min(limit, 8),
                )
            )
            nodes_by_id = {
                record["node_id"]: _node_response(
                    record["node_id"], record["labels"], record["properties"]
                )
                for record in seed_records
            }
            node_ids = list(nodes_by_id)
            edges = []
            if node_ids and edge_limit:
                edge_records = session.run(
                    """MATCH (source)-[r]->(target)
                    WHERE elementId(source) IN $seed_ids
                       OR elementId(target) IN $seed_ids
                    RETURN elementId(r) AS edge_id, type(r) AS label,
                           properties(r) AS properties,
                           elementId(source) AS source_id,
                           labels(source) AS source_labels,
                           properties(source) AS source_properties,
                           elementId(target) AS target_id,
                           labels(target) AS target_labels,
                           properties(target) AS target_properties
                    ORDER BY label, edge_id
                    LIMIT $edge_limit""",
                    seed_ids=node_ids,
                    edge_limit=edge_limit,
                )
                for record in edge_records:
                    source_id = record["source_id"]
                    target_id = record["target_id"]
                    for node_id, labels_key, properties_key in (
                        (source_id, "source_labels", "source_properties"),
                        (target_id, "target_labels", "target_properties"),
                    ):
                        if node_id not in nodes_by_id and len(nodes_by_id) < limit:
                            nodes_by_id[node_id] = _node_response(
                                node_id,
                                record[labels_key],
                                record[properties_key],
                            )

                    if source_id in nodes_by_id and target_id in nodes_by_id:
                        edges.append(
                            {
                                "edge_id": record["edge_id"],
                                "source": source_id,
                                "target": target_id,
                                "label": record["label"],
                                "properties": _json_value(record["properties"]),
                            }
                        )

            return {"nodes": list(nodes_by_id.values()), "edges": edges}
    finally:
        driver.close()


def get_node_details(node_id: str) -> dict[str, Any] | None:
    driver = _get_driver()
    try:
        with driver.session(database=NEO4J_DATABASE) as session:
            node_record = session.run(
                """MATCH (n)
                WHERE elementId(n) = $node_id
                RETURN elementId(n) AS node_id, labels(n) AS labels,
                       properties(n) AS properties""",
                node_id=node_id,
            ).single()
            if node_record is None:
                return None

            node = _node_response(
                node_record["node_id"],
                node_record["labels"],
                node_record["properties"],
            )
            connections = []
            for record in session.run(
                """MATCH (n)-[r]-(neighbor)
                WHERE elementId(n) = $node_id
                RETURN elementId(r) AS edge_id, type(r) AS label,
                       properties(r) AS properties,
                       elementId(startNode(r)) AS start_id,
                       elementId(neighbor) AS neighbor_id,
                       labels(neighbor) AS neighbor_labels,
                       properties(neighbor) AS neighbor_properties
                LIMIT 100""",
                node_id=node_id,
            ):
                outgoing = record["start_id"] == node_id
                connections.append(
                    {
                        "edge_id": record["edge_id"],
                        "direction": "outgoing" if outgoing else "incoming",
                        "label": record["label"],
                        "properties": _json_value(record["properties"]),
                        "node": _node_response(
                            record["neighbor_id"],
                            record["neighbor_labels"],
                            record["neighbor_properties"],
                        ),
                    }
                )

            return {"node": node, "connections": connections}
    finally:
        driver.close()
