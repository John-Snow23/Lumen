import json
from pathlib import Path

import pytest

from app.eval.metrics import ndcg, recall_at_k, reciprocal_rank, unique
from app.eval.run import summarise
from app.ingest.parse import parse_pdf

ROOT = Path(__file__).parents[2]


def test_metrics_on_a_known_ranking():
    ranked = unique(["a#p1", "a#p1", "b#p2", "c#p3"])
    assert ranked == ["a#p1", "b#p2", "c#p3"]
    assert recall_at_k(ranked, {"b#p2"}, 1) == 0
    assert recall_at_k(ranked, {"b#p2", "x#p9"}, 3) == 0.5
    assert reciprocal_rank(ranked, {"b#p2"}) == 0.5
    assert reciprocal_rank(ranked, {"x#p9"}) == 0
    assert ndcg(ranked, {"a#p1"}) == 1
    assert ndcg(ranked, {"b#p2"}) == pytest.approx(0.631, abs=0.001)


def test_summary_counts_both_kinds_of_refusal():
    good = {"hit_at_1": 1, "recall": 1, "mrr": 1, "ndcg": 1, "seconds": 0.1, "relevant": ["a#p1"]}
    rows = [
        good | {"best_distance": 0.4},
        good | {"best_distance": 0.6},
        {"relevant": [], "best_distance": 0.7, "seconds": 0.1},
        {"relevant": [], "best_distance": 0.45, "seconds": 0.1},
    ]
    summary = summarise(rows, threshold=0.5)
    assert summary["wrongly_refused"] == 1
    assert summary["correctly_refused"] == 1


def test_every_relevant_page_in_the_testset_exists():
    lines = (ROOT / "eval/testset.jsonl").read_text(encoding="utf-8").splitlines()
    pages = {
        f"{pdf.name}#p{number}"
        for pdf in (ROOT / "examples").glob("*.pdf")
        for number, _ in parse_pdf(str(pdf))
    }
    for case in map(json.loads, lines):
        assert set(case["relevant_chunks"]) <= pages
        assert bool(case["relevant_chunks"]) == bool(case["gold_answer"])
