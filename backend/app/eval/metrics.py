"""Retrieval metrics on ranked lists of page ids such as "doc.pdf#p4"."""

import math


def unique(ids: list[str]) -> list[str]:
    """Drop repeats, keep order: several chunks can come from the same page."""
    return list(dict.fromkeys(ids))


def recall_at_k(ranked: list[str], relevant: set[str], k: int) -> float:
    """Share of the relevant pages found among the first k."""
    return len(set(ranked[:k]) & relevant) / len(relevant)


def reciprocal_rank(ranked: list[str], relevant: set[str]) -> float:
    """1 / position of the first relevant page, 0 if there is none."""
    return next((1 / i for i, page in enumerate(ranked, start=1) if page in relevant), 0.0)


def ndcg(ranked: list[str], relevant: set[str]) -> float:
    """Like recall, but hits further down the list count less."""
    gain = sum(1 / math.log2(i + 1) for i, page in enumerate(ranked, start=1) if page in relevant)
    ideal = sum(1 / math.log2(i + 1) for i in range(1, min(len(relevant), len(ranked)) + 1))
    return gain / ideal if ideal else 0.0
