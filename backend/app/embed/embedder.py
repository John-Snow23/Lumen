"""Switchable embedding backend — OpenAI or local BGE-M3."""

import os
from dotenv import load_dotenv

load_dotenv()

EMBEDDING_BACKEND = os.getenv("EMBEDDING_BACKEND") or "local"

if EMBEDDING_BACKEND == "openai":
    import openai as _openai

    _client = _openai.OpenAI()
    EMBEDDING_DIM = 1536

    def embed_texts(texts: list[str]) -> list[list[float]]:
        """Embed texts via OpenAI text-embedding-3-small in a single batched call."""
        response = _client.embeddings.create(
            model="text-embedding-3-small",
            input=texts,
        )
        return [item.embedding for item in response.data]

elif EMBEDDING_BACKEND == "local":
    from sentence_transformers import SentenceTransformer as _ST

    EMBEDDING_DIM = 1024
    _model: _ST | None = None

    def embed_texts(texts: list[str]) -> list[list[float]]:
        """Embed texts with BAAI/bge-m3 (lazy-loaded on first call)."""
        global _model
        if _model is None:
            _model = _ST("BAAI/bge-m3")
        return _model.encode(texts, convert_to_numpy=True).tolist()

else:
    raise ValueError(f"Unknown EMBEDDING_BACKEND: {EMBEDDING_BACKEND!r}. Use 'openai' or 'local'.")
