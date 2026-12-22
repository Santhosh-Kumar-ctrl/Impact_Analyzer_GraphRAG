from api.graph import _query_terms, get_related_graph


def test_query_terms_remove_stop_words_and_duplicates():
    assert _query_terms("What about attendance and attendance rules?") == [
        "attendance",
        "rules",
    ]


def test_related_graph_contains_query_matches_and_their_neighbors(monkeypatch):
    seed = {
        "node_id": "policy-1",
        "labels": ["Policy"],
        "properties": {"name": "Attendance Policy"},
        "score": 1,
    }
    edge = {
        "edge_id": "edge-1",
        "label": "DEFINES",
        "properties": {},
        "source_id": "policy-1",
        "source_labels": ["Policy"],
        "source_properties": {"name": "Attendance Policy"},
        "target_id": "requirement-1",
        "target_labels": ["Requirement"],
        "target_properties": {"name": "Minimum Attendance"},
    }

    class FakeSession:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return None

        def run(self, query, **parameters):
            if "matched_terms" in query:
                assert parameters["terms"] == [
                    "attendance",
                    "requirements",
                    "changed",
                    "70",
                    "80",
                ]
                return [seed]
            assert parameters["seed_ids"] == ["policy-1"]
            return [edge]

    class FakeDriver:
        def session(self, database):
            assert database
            return FakeSession()

        def close(self):
            pass

    monkeypatch.setattr("api.graph._get_driver", FakeDriver)

    result = get_related_graph(
        "What attendance requirements changed from 70% to 80%?",
        limit=10,
        edge_limit=20,
    )

    assert [node["node_id"] for node in result["nodes"]] == [
        "policy-1",
        "requirement-1",
    ]
    assert result["edges"][0]["source"] == "policy-1"
    assert result["edges"][0]["target"] == "requirement-1"


def test_related_graph_returns_empty_for_chat_without_search_terms(monkeypatch):
    monkeypatch.setattr(
        "api.graph._get_driver",
        lambda: (_ for _ in ()).throw(AssertionError("Neo4j should not be queried")),
    )

    assert get_related_graph("What is it?", limit=10, edge_limit=20) == {
        "nodes": [],
        "edges": [],
    }
