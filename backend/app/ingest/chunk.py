from .models import Chunk
from app.ingest.parse import parse_pdf
import os

def chunk_pages(
    pages: list[tuple[int, str]],
    source: str,
    chunk_size: int = 512,
    overlap: int = 64,
) -> list[Chunk]:
    """Slice pages into overlapping word-count windows.

    Args:
        pages: (page_number, text) pairs from parse_pdf.
        source: originating filename, stored on every Chunk.
        chunk_size: window size in words.
        overlap: words shared between consecutive chunks.
    """
    chunks: list[Chunk] = []
    chunk_index = 0
    step = chunk_size - overlap

    for page_num, text in pages:
        words = text.split()
        if not words:
            continue

        start = 0
        while start < len(words):
            window = words[start : start + chunk_size]
            chunks.append(
                Chunk(
                    text=" ".join(window),
                    source=source,
                    page=page_num,
                    chunk_index=chunk_index,
                )
            )
            chunk_index += 1
            if start + chunk_size >= len(words):
                break          # dieses Fenster reicht bis zum Seitenende — fertig
            start += step

    return chunks


if __name__ == "__main__":
    import argparse
    import logging

    # pypdf spammt bei unsauberen PDFs harmlose Warnungen — alles unter
    # ERROR stummschalten, damit die Ausgabe lesbar bleibt.
    logging.getLogger("pypdf").setLevel(logging.ERROR)

    ap = argparse.ArgumentParser(description="Ingest-Pipeline inspizieren.")
    ap.add_argument("pdf", help="Pfad zur PDF-Datei")
    #CHUNKSIZE !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!
    ap.add_argument("--chunk-size", type=int, default=150, help="Wörter pro Chunk")
    ap.add_argument("--overlap", type=int, default=64, help="überlappende Wörter")
    ap.add_argument("--preview", type=int, default=5, help="wie viele Chunks zeigen")
    args = ap.parse_args()
    
    pages = parse_pdf(args.pdf)
    source = os.path.basename(args.pdf)
    chunks = chunk_pages(pages, source, chunk_size=args.chunk_size, overlap=args.overlap)

    # --- Zusammenfassung ---
    total_words = sum(len(c.text.split()) for c in chunks)
    covered = sorted({c.page for c in chunks})
    print("=" * 70)
    print(f"Datei:        {chunks[0].source if chunks else args.pdf}")
    print(f"Seiten: {len(pages)}  |  Chunks: {len(chunks)}  |  Wörter gesamt: {total_words}")
    if chunks:
        print(f"Ø Wörter/Chunk: {total_words / len(chunks):.0f}  |  "
              f"Seiten {covered[0]}–{covered[-1]}")
    print("=" * 70)

    # --- Chunk-Vorschau mit Wortzahl ---
    for c in chunks[:args.preview]:
        words = c.text.split()
        print(f"\n[chunk {c.chunk_index}] page={c.page}  words={len(words)}")
        print(f"  {' '.join(words[:25])} …")

    # --- Overlap-Check: erstes aufeinanderfolgendes Paar auf DERSELBEN Seite ---
    print("\n" + "-" * 70)
    print("Overlap-Check (Ende des einen vs. Anfang des nächsten Chunks):")
    step = args.chunk_size - args.overlap
    for a, b in zip(chunks, chunks[1:]):
        if a.page == b.page:
            aw, bw = a.text.split(), b.text.split()
            shared = aw[step:]                       # was A nach vorn weitergibt
            ok = bw[: len(shared)] == shared
            print(f"  Overlap korrekt: {ok}  ({len(shared)} Wörter geteilt)")
            print(f"  chunk {a.chunk_index} ab Wort {step}: {' '.join(shared[:10])} …")
            print(f"  chunk {b.chunk_index} Anfang:       {' '.join(bw[:10])} …")
            break
    else:
        print("  Keine zwei Chunks teilen sich eine Seite.")
