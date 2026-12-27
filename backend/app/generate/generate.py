"""Context assembly and LLM generation for the RAG pipeline."""

import os
import anthropic
from dotenv import load_dotenv

from app.retrieve.search import search

load_dotenv()

_GENERATION_MODEL = os.getenv("GENERATION_MODEL") or "claude-sonnet-4-6"

_SYSTEM_PROMPT = """\
Du bist ein präziser Dokumenten-Assistent. Beantworte Fragen ausschließlich auf Basis \
des bereitgestellten Kontexts. Zitiere relevante Seiten als (S. X). Wenn der Kontext \
die Frage nicht abdeckt, sage das klar — erfinde keine Informationen aus deinem \
Allgemeinwissen. Antworte in der Sprache der Frage.\
"""


class MissingAPIKeyError(RuntimeError):
    """Raised when an answer is requested but no Anthropic key is configured."""


def _get_client() -> anthropic.Anthropic:
    """Create the client on use, so upload and search also work without a key."""
    if not os.getenv("ANTHROPIC_API_KEY"):
        raise MissingAPIKeyError(
            "ANTHROPIC_API_KEY fehlt. Trage den Schlüssel in .env ein und starte Lumen neu."
        )
    return anthropic.Anthropic()


def build_prompt(query: str, chunks: list[dict]) -> str:
    """Assemble retrieved chunks into a context block and return the user message."""
    context_parts = []
    for chunk in chunks:
        header = f"[Quelle: S. {chunk['page']}]"
        context_parts.append(f"{header}\n{chunk['text']}")

    context_block = "\n\n".join(context_parts)
    return (
        f"Kontext:\n{context_block}\n\n"
        f"Frage: {query}"
    )


def generate_answer(
    query: str,
    top_k: int = 5,
    threshold: float = 0.5,
) -> dict:
    """Run the full RAG pipeline: retrieve, filter, generate.

    Returns a dict with keys:
        answer        – generated text or fallback message
        sources       – sorted list of page numbers used
        chunks        – the retrieved chunks (always present)
        system_prompt – system prompt sent to Claude, or None when no LLM call was made
        user_prompt   – assembled context + question sent to Claude, or None when no LLM call was made
    """
    chunks = search(query, top_k=top_k)

    if not chunks or chunks[0]["score"] > threshold:
        return {
            "answer": "Dazu finde ich nichts in den Dokumenten.",
            "sources": [],
            "chunks": chunks,
            "system_prompt": None,
            "user_prompt": None,
        }

    user_prompt = build_prompt(query, chunks)
    response = _get_client().messages.create(
        model=_GENERATION_MODEL,
        max_tokens=1024,
        system=_SYSTEM_PROMPT,
        messages=[{"role": "user", "content": user_prompt}],
    )

    answer = next(
        (block.text for block in response.content if block.type == "text"),
        "",
    )
    sources = sorted({chunk["page"] for chunk in chunks})

    return {
        "answer": answer,
        "sources": sources,
        "chunks": chunks,
        "system_prompt": _SYSTEM_PROMPT,
        "user_prompt": user_prompt,
    }


if __name__ == "__main__":
    import argparse

    ap = argparse.ArgumentParser(description="Run the RAG pipeline on a query.")
    ap.add_argument("query", help="Question to answer")
    ap.add_argument("--top-k", type=int, default=5)
    ap.add_argument("--threshold", type=float, default=0.5)
    args = ap.parse_args()

    result = generate_answer(args.query, top_k=args.top_k, threshold=args.threshold)

    print(f"\nAntwort:\n{result['answer']}\n")
    if result["sources"]:
        print(f"Quellen: {', '.join(f'S. {p}' for p in result['sources'])}\n")
    else:
        print("Quellen: –\n")

    print(f"{'─' * 60}")
    print(f"Abgerufene Chunks ({len(result['chunks'])}):")
    for hit in result["chunks"]:
        preview = " ".join(hit["text"].split()[:20])
        print(
            f"  score={hit['score']:.4f}  {hit['source']}  p{hit['page']}\n"
            f"    {preview} …"
        )
