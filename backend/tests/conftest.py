"""Shared fixtures. The embedding model is replaced by a deterministic word-hash
embedder, so the tests need neither the 2 GB model download nor an API key."""

import os
import re
import zlib

import psycopg
import pytest

os.environ["EMBEDDING_BACKEND"] = "local"
os.environ["DATABASE_URL"] = os.getenv(
    "TEST_DATABASE_URL", "postgresql://lumen:lumen@localhost:5432/lumen_test"
)

DIM = 1024


def fake_embed(texts: list[str]) -> list[list[float]]:
    """Bag-of-words hashing: texts that share words get a small cosine distance."""
    vectors = []
    for text in texts:
        vec = [0.0] * DIM
        for word in re.findall(r"\w+", text.lower()):
            vec[zlib.crc32(word.encode()) % DIM] += 1.0
        vectors.append(vec if any(vec) else [1.0] + [0.0] * (DIM - 1))
    return vectors


@pytest.fixture(autouse=True)
def fake_embedder(monkeypatch):
    monkeypatch.setattr("app.embed.store.embed_texts", fake_embed)
    monkeypatch.setattr("app.retrieve.search.embed_texts", fake_embed)


@pytest.fixture
def client():
    """API client on an empty, separate test database (never the real one)."""
    url = os.environ["DATABASE_URL"]
    base, name = url.rsplit("/", 1)
    try:
        with psycopg.connect(f"{base}/postgres", autocommit=True, connect_timeout=3) as conn:
            if not conn.execute(
                "SELECT 1 FROM pg_database WHERE datname = %s", (name,)
            ).fetchone():
                conn.execute(f'CREATE DATABASE "{name}"')
    except psycopg.OperationalError:
        pytest.skip("Postgres is not running (docker compose up -d db)")
    with psycopg.connect(url) as conn:
        conn.execute("DROP TABLE IF EXISTS chunks")

    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app) as test_client:
        yield test_client
