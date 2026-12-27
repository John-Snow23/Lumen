"""Context assembly and LLM generation for the RAG pipeline."""

import os
import anthropic
from dotenv import load_dotenv

from app.retrieve.search import search

load_dotenv()

_GENERATION_MODEL = os.getenv("GENERATION_MODEL") or "claude-sonnet-4-6"


def _get_client() -> anthropic.Anthropic:
    """Create the client on use, so upload and search also work without a key."""
    return anthropic.Anthropic()


_SYSTEM_PROMPT = """\
Du bist ein präziser Dokumenten-Assistent. Beantworte Fragen ausschließlich auf Basis \
des bereitgestellten Kontexts. Belege jede Aussage mit \
Dokument und Seite, zum Beispiel (Handbuch.pdf, S. 3). Wenn der Kontext \
die Frage nicht abdeckt, sage das klar — erfinde keine Informationen aus deinem \
Allgemeinwissen. Antworte in der Sprache der Frage.\
"""


def build_prompt_parts(query: str, chunks: list[dict]) -> list[dict]:
    """Assemble the user message as labelled parts (the "Augment" step of RAG).

    Joining the `text` of all parts gives exactly the message sent to the model.
    The UI renders the parts, so what it shows cannot drift from what is sent.

    Part types: "frame" (fixed wording), "chunk" (retrieved text, with the index
    of its chunk) and "question".
    """
    parts: list[dict] = [{"type": "frame", "text": "Kontext:\n"}]
    for i, chunk in enumerate(chunks):
        header = f"[Quelle: {chunk['source']}, S. {chunk['page']}]"
        parts.append({"type": "chunk", "chunk": i, "text": f"{header}\n{chunk['text']}\n\n"})
    parts.append({"type": "frame", "text": "Frage: "})
    parts.append({"type": "question", "text": query})
    return parts


def build_prompt(query: str, chunks: list[dict]) -> str:
    """Return the user message as one string."""
    return "".join(part["text"] for part in build_prompt_parts(query, chunks))


def generate_answer(
    query: str,
    top_k: int = 5,
    threshold: float = 0.5,
) -> dict:
    """Run the full RAG pipeline: retrieve, filter, generate.

    Returns a dict with keys:
        status        – "answered", "below_threshold" (no good match, model not
                        called) or "no_api_key" (prompt built, but not sent)
        answer        – generated text, fallback message, or None without a key
        sources       – {source, page} of every passage in the prompt
        chunks        – the retrieved chunks (always present)
        threshold     – the threshold this request was checked against
        system_prompt – system prompt, or None when the threshold stopped the request
        prompt_parts  – the user message in labelled parts, or None likewise
        model, usage  – model name and token counts, or None when it was not called
    """
    chunks = search(query, top_k=top_k)
    result = {
        "status": "below_threshold",
        "answer": "Dazu finde ich nichts in den Dokumenten.",
        "sources": [],
        "chunks": chunks,
        "threshold": threshold,
        "system_prompt": None,
        "prompt_parts": None,
        "model": None,
        "usage": None,
    }
    if not chunks or chunks[0]["score"] > threshold:
        return result

    pages = sorted({(chunk["source"], chunk["page"]) for chunk in chunks})
    result |= {
        "sources": [{"source": source, "page": page} for source, page in pages],
        "system_prompt": _SYSTEM_PROMPT,
        "prompt_parts": build_prompt_parts(query, chunks),
    }
    if not os.getenv("ANTHROPIC_API_KEY"):
        return result | {"status": "no_api_key", "answer": None}

    response = _get_client().messages.create(
        model=_GENERATION_MODEL,
        max_tokens=1024,
        system=_SYSTEM_PROMPT,
        messages=[{"role": "user", "content": build_prompt(query, chunks)}],
    )
    answer = next(
        (block.text for block in response.content if block.type == "text"),
        "",
    )
    return result | {
        "status": "answered",
        "answer": answer,
        "model": response.model,
        "usage": {
            "input_tokens": response.usage.input_tokens,
            "output_tokens": response.usage.output_tokens,
        },
    }


if __name__ == "__main__":
    import argparse

    ap = argparse.ArgumentParser(description="Run the RAG pipeline on a query.")
    ap.add_argument("query", help="Question to answer")
    ap.add_argument("--top-k", type=int, default=5)
    ap.add_argument("--threshold", type=float, default=0.5)
    args = ap.parse_args()

    result = generate_answer(args.query, top_k=args.top_k, threshold=args.threshold)

    print(f"\nAntwort:\n{result['answer'] or 'Kein ANTHROPIC_API_KEY gesetzt.'}\n")
    if result["sources"]:
        print(f"Quellen: {', '.join(f"{s['source']} S. {s['page']}" for s in result['sources'])}\n")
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
