# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

Lumen is a self-hosted RAG assistant focused on transparency (showing retrieved chunks + scores) and evaluation (benchmarking retrieval configurations with Recall@k, MRR, nDCG). Not yet implemented — Week 1 vertical slice is in progress.

## Development commands

### Start the stack

```bash
docker compose up -d db          # Postgres + pgvector only
```

### Backend (FastAPI)

```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload    # http://localhost:8000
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
python -m app.eval.run --config configs/baseline.yaml
python -m app.eval.run --config configs/bge-m3.yaml
python -m app.eval.run --compare baseline bge-m3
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
| `embed/` | Embedding backends: `openai` (`text-embedding-3-large`) and `local` (BGE-M3) |
| `retrieve/` | pgvector similarity search + optional cross-encoder reranking |
| `generate/` | Context assembly and LLM call (Claude Sonnet 4.6 default, Gemini Flash alt) |
| `eval/` | Benchmark runner scoring Recall@k, MRR, nDCG, faithfulness, cost, latency |

The RAG layer is hand-rolled — no LangChain or similar framework.

### Key architectural decisions

- **Single DB container**: Postgres with pgvector (no separate vector DB).
- **Dual embedding backends**: OpenAI API and local BGE-M3 run side-by-side to enable cost/quality comparison.
- **Config-driven parameters**: chunk size, overlap, embedding backend, top-k, and reranking are all swapped via YAML configs or env vars, not code changes.
- **Retrieval Inspector**: every query response must include the retrieved chunks, similarity scores, and which chunks made it into the prompt — this is a core feature, not an afterthought.

### Eval test set format (`eval/testset.jsonl`)

```jsonl
{"question": "...", "gold_answer": "...", "relevant_chunks": ["doc1#p4", "doc1#p5"]}
```

## Environment variables (`.env`)

```
ANTHROPIC_API_KEY=sk-ant-...
OPENAI_API_KEY=sk-...
DATABASE_URL=postgresql://lumen:lumen@localhost:5432/lumen
EMBEDDING_BACKEND=openai        # or "local"
GENERATION_MODEL=claude-sonnet-4-6
```

## Models

- Generation default: `claude-sonnet-4-6` (strong multilingual, German support needed)
- Generation alt: Gemini Flash (low-cost comparison runs)
- Embedding API: OpenAI `text-embedding-3-large`
- Embedding local: BGE-M3 or Qwen3-Embedding
