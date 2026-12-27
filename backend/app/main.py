import logging
import os
import tempfile
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app.embed.store import delete_by_source, get_connection, init_db, store_chunks
from app.generate.generate import MissingAPIKeyError, generate_answer
from app.ingest.chunk import chunk_pages
from app.ingest.parse import parse_pdf

logging.getLogger("pypdf").setLevel(logging.ERROR)


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Create the table on startup, so /documents works before the first upload."""
    init_db()
    yield


app = FastAPI(title="Lumen", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class AskRequest(BaseModel):
    """Request body for the /ask endpoint."""

    query: str
    top_k: int = 5
    threshold: float = 0.5


class DeleteDocumentRequest(BaseModel):
    """Request body for DELETE /documents."""

    source: str


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.post("/ask")
def ask(request: AskRequest) -> dict:
    """Run the RAG pipeline and return the answer with retrieved chunks."""
    try:
        return generate_answer(
            request.query,
            top_k=request.top_k,
            threshold=request.threshold,
        )
    except MissingAPIKeyError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/upload")
def upload(file: UploadFile) -> dict:
    """Ingest a PDF: parse → chunk → embed → store.

    Re-uploading the same filename replaces existing chunks.
    Returns filename, chunks_stored, and page count.

    A plain `def` on purpose: embedding is CPU-bound, and FastAPI runs sync
    endpoints in a worker thread, so other requests are not blocked meanwhile.
    """
    filename = file.filename or ""
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are accepted.")

    tmp_path: str | None = None
    try:
        suffix = os.path.splitext(filename)[1]
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
            tmp_path = tmp.name
            tmp.write(file.file.read())

        pages = parse_pdf(tmp_path)
        chunks = chunk_pages(pages, source=filename)

        delete_by_source(filename)
        stored = store_chunks(chunks)

        return {
            "filename": filename,
            "chunks_stored": stored,
            "pages": len(pages),
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    finally:
        if tmp_path and os.path.exists(tmp_path):
            os.remove(tmp_path)


@app.get("/documents")
def list_documents() -> list[dict]:
    """Return all distinct documents currently stored in the chunks table.

    Each entry contains the source filename, total chunk count, and the
    number of distinct pages referenced by those chunks.
    """
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT source, COUNT(*), COUNT(DISTINCT page) "
                "FROM chunks GROUP BY source ORDER BY source"
            )
            rows = cur.fetchall()
    return [{"source": row[0], "chunks": row[1], "pages": row[2]} for row in rows]


@app.delete("/documents")
def delete_document(request: DeleteDocumentRequest) -> dict:
    """Delete all chunks for the given source document.

    Returns the source name and the number of rows deleted.
    Raises HTTP 404 if no chunks exist for that source.
    """
    deleted = delete_by_source(request.source)
    if deleted == 0:
        raise HTTPException(
            status_code=404,
            detail=f"Source '{request.source}' not found.",
        )
    return {"source": request.source, "deleted": deleted}
