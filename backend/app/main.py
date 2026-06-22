from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app.generate.generate import generate_answer

app = FastAPI(title="Lumen")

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
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
