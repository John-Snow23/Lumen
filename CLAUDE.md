# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

Lumen is a self-hosted RAG assistant focused on transparency (showing retrieved chunks + scores) and evaluation (benchmarking retrieval configurations with Recall@k, MRR, nDCG). The vertical slice (upload, chunk, embed, search, answer) works; the eval harness measures retrieval and refusals. Reranking is not implemented.

## Development commands

### Start the stack

```bash
docker compose up --build        # everything, incl. example documents, http://localhost:3000
docker compose up -d db          # Postgres + pgvector only, for local development
```

### Backend (FastAPI)

```bash
cd backend
pip install -r requirements-dev.txt
uvicorn app.main:app --reload    # http://localhost:8000
pytest                           # needs the db container, no model or API key
```

### Frontend (Next.js)

```bash
cd frontend
npm install
npm run dev                      # http://localhost:3000
npm run build && npm start       # production build check
npm run lint
```

### Eval harness

```bash
cd backend
python -m app.eval.run                       # all configs in eval/configs, writes eval/results/*.json
python -m app.eval.run baseline              # one config
python -m app.eval.run baseline --answers    # also saves Claude's answers for review (costs money)
```

## Architecture

```
Upload → Parse → Chunk → Embed → pgvector
Query  → Embed → Vector search → [Rerank] → LLM → Answer + citations
                                          ↓
                              Retrieval Inspector (chunks + scores)
                              Eval harness (batch metrics)
```

### Backend (`backend/app/`)

| Package | Responsibility |
|---|---|
| `ingest/` | PDF/Markdown parsing and chunking (configurable size + overlap) |
| `embed/` | Embedding backends: `openai` (`text-embedding-3-small`) and `local` (BGE-M3) |
| `retrieve/` | pgvector similarity search + optional cross-encoder reranking |
| `generate/` | Context assembly and LLM call (Claude Sonnet 4.6 default, Gemini Flash alt) |
| `eval/` | Benchmark runner scoring Hit@1, Recall@k, MRR, nDCG and correct refusals |

The RAG layer is hand-rolled — no LangChain or similar framework.

### Key architectural decisions

- **Single DB container**: Postgres with pgvector (no separate vector DB).
- **Dual embedding backends**: OpenAI API and local BGE-M3 run side-by-side to enable cost/quality comparison.
- **Config-driven parameters**: chunk size, overlap, embedding backend, top-k, and reranking are all swapped via YAML configs or env vars, not code changes.
- **Retrieval Inspector**: every query response must include the retrieved chunks, similarity scores, and which chunks made it into the prompt — this is a core feature, not an afterthought.

### Eval test set format (`eval/testset.jsonl`)

```jsonl
{"question": "...", "gold_answer": "...", "relevant_chunks": ["doc1.pdf#p4"]}
{"question": "not covered by the documents", "gold_answer": null, "relevant_chunks": []}
```

## Environment variables (`.env`)

```
ANTHROPIC_API_KEY=sk-ant-...
OPENAI_API_KEY=sk-...
DATABASE_URL=postgresql://lumen:lumen@localhost:5432/lumen
EMBEDDING_BACKEND=local         # or "openai"
GENERATION_MODEL=claude-sonnet-4-6
```

## Models

- Generation default: `claude-sonnet-4-6` (strong multilingual, German support needed)
- Generation alt: Gemini Flash (low-cost comparison runs)
- Embedding API: OpenAI `text-embedding-3-small`
- Embedding local: BGE-M3 or Qwen3-Embedding
