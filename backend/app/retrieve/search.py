"""Vector similarity search against the chunks table using pgvector."""

from app.embed.embedder import embed_texts
from app.embed.store import get_connection
import numpy as np

def search(query: str, top_k: int = 5) -> list[dict]:
    """Return the top-k chunks closest to query by cosine distance.

    Each result dict contains: source, page, chunk_index, text, score.
    score is the cosine distance (0 = identical, 2 = opposite); lower is better.
    """
    query_vector = np.array(embed_texts([query])[0])

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT source, page, chunk_index, text,
                       embedding <=> %s AS score
                FROM   chunks
                ORDER  BY score ASC
                LIMIT  %s
                """,
                (query_vector, top_k),
            )
            rows = cur.fetchall()

    return [
        {
            "source":      row[0],
            "page":        row[1],
            "chunk_index": row[2],
            "text":        row[3],
            "score":       float(row[4]),
        }
        for row in rows
    ]


if __name__ == "__main__":
    import argparse

    ap = argparse.ArgumentParser(description="Search the chunks table.")
    ap.add_argument("query", help="Query string")
    ap.add_argument("--top-k", type=int, default=5)
    args = ap.parse_args()

    hits = search(args.query, top_k=args.top_k)

    if not hits:
        print("No results.")
    else:
        for i, hit in enumerate(hits, start=1):
            preview = " ".join(hit["text"].split()[:30])
            print(
                f"[{i}] score={hit['score']:.4f}  {hit['source']}  p{hit['page']}\n"
                f"    {preview} …\n"
            )
