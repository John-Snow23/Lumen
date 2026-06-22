"""pgvector persistence: init schema and bulk-insert embedded chunks."""

import os
import psycopg
from pgvector.psycopg import register_vector
from dotenv import load_dotenv

from app.ingest.models import Chunk
from app.embed.embedder import embed_texts, EMBEDDING_DIM

load_dotenv()


def get_connection() -> psycopg.Connection:
    """Open a psycopg v3 connection with pgvector registered."""
    database_url = os.environ["DATABASE_URL"]
    conn = psycopg.connect(database_url)
    # Extension muss existieren, BEVOR register_vector den Typ nachschlägt.
    conn.execute("CREATE EXTENSION IF NOT EXISTS vector")
    conn.commit()
    register_vector(conn)
    return conn


def init_db() -> None:
    """Create the chunks table if it doesn't exist."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(f"""
                CREATE TABLE IF NOT EXISTS chunks (
                    id          serial PRIMARY KEY,
                    source      text    NOT NULL,
                    page        int     NOT NULL,
                    chunk_index int     NOT NULL,
                    text        text    NOT NULL,
                    embedding   vector({EMBEDDING_DIM})
                )
            """)
        conn.commit()


def store_chunks(chunks: list[Chunk]) -> int:
    """Embed chunk texts and bulk-insert into the chunks table.

    Returns the number of rows inserted.
    """
    if not chunks:
        return 0

    embeddings = embed_texts([c.text for c in chunks])

    rows = [
        (c.source, c.page, c.chunk_index, c.text, emb)
        for c, emb in zip(chunks, embeddings)
    ]

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.executemany(
                "INSERT INTO chunks (source, page, chunk_index, text, embedding) "
                "VALUES (%s, %s, %s, %s, %s)",
                rows,
            )
        conn.commit()

    return len(rows)


def delete_by_source(source: str) -> int:
    """Delete all chunks for a given source document.

    Returns the number of rows deleted.
    """
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM chunks WHERE source = %s", (source,))
            deleted = cur.rowcount
        conn.commit()
    return deleted


if __name__ == "__main__":
    import argparse
    import logging
    import os as _os

    logging.getLogger("pypdf").setLevel(logging.ERROR)

    from app.ingest.parse import parse_pdf
    from app.ingest.chunk import chunk_pages

    ap = argparse.ArgumentParser(description="Ingest a PDF into pgvector.")
    ap.add_argument("pdf", help="Path to the PDF file")
    ap.add_argument("--chunk-size", type=int, default=512)
    ap.add_argument("--overlap", type=int, default=64)
    args = ap.parse_args()

    pages = parse_pdf(args.pdf)
    source = _os.path.basename(args.pdf)
    chunks = chunk_pages(pages, source, chunk_size=args.chunk_size, overlap=args.overlap)

    init_db()
    stored = store_chunks(chunks)

    print(f"Stored {stored} chunks from '{source}' (embedding dim={EMBEDDING_DIM})")

#Eine wichtige Sache zum Mitnehmen, weil sie dir beim nächsten Lauf sonst Verwirrung stiftet: 
# Wenn du store.py nochmal mit demselben PDF laufen lässt, werden die Chunks ein zweites Mal 
# eingefügt — du hättest dann 42 Zeilen, jede doppelt. Der Code prüft nicht auf Duplikate. 
# Für jetzt kein Problem (einfach im Hinterkopf behalten), aber wenn dich beim Testen plötzlich 
# doppelte Treffer wundern, ist das der Grund.