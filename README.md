# Lumen

> A transparent, self-hosted RAG assistant for your own documents — built to *show* and *measure* what most RAG apps hide.

<!-- "Lumen" is a working title. Swap it for whichever name you pick. -->

Lumen lets you upload your own material (lecture scripts, slides, PDFs, notes) and ask questions about it in natural language. Unlike a typical RAG chatbot, Lumen is built around two ideas most clones skip: **transparency** (you can see exactly which chunks were retrieved and how they scored) and **evaluation** (you can benchmark different retrieval configurations against a test set with real metrics). It started as a study tool and doubles as a testbed for comparing RAG configurations.

## Why this isn't just another NotebookLM clone

- **Retrieval Inspector** — every answer shows the retrieved chunks, their similarity scores, and which ones actually made it into the prompt. No black box.
- **Evaluation harness** — a test set of question/gold-answer pairs scored automatically with Recall@k, MRR, and nDCG, plus answer-quality checks.
- **Configuration comparison** — chunk size, overlap, embedding model, top-k, and reranking are all parameters you can benchmark head-to-head.
- **Local vs. API embeddings** — run a self-hosted multilingual model *and* a hosted API side by side, and compare quality against cost.

## Screenshots

<!-- Add these once the UI exists. They carry a lot of weight on a portfolio repo. -->
| Chat + Inspector | Eval Dashboard |
| --- | --- |
| _coming soon_ | _coming soon_ |

## Architecture

```
Upload (PDF / slides / Markdown)
   → Parsing & cleaning
   → Chunking            (configurable: size, overlap)
   → Embedding           (API or local model, switchable)
   → pgvector store      (with metadata: source, page)
                ↓
Query → Embedding → Vector search (top-k)
   → [optional] Reranking
   → Context assembly → LLM → Answer with source citations
                ↓
   → Retrieval Inspector  (chunks + scores in the UI)
   → Eval harness         (batch run over the test set)
```

## Tech stack

| Layer | Choice | Why |
| --- | --- | --- |
| Backend | Python + FastAPI | RAG/DS ecosystem lives here; thin hand-rolled RAG layer (no heavy framework) |
| Vector store | Postgres + pgvector | One container, SQL-native, no separate vector DB |
| Embeddings | OpenAI `text-embedding-3-large` (API) + `BGE-M3` (local) | Multilingual (incl. German); enables the local-vs-API comparison |
| Generation | Claude Sonnet 4.6 (default) / Gemini Flash (cheap option) | Strong on multilingual answers; Flash for low-cost comparison runs |
| Frontend | Next.js + Tailwind | Chat UI, Retrieval Inspector, Eval dashboard |
| Infra | Docker Compose (local) | Single-command local setup |

## Getting started

### Prerequisites
- Docker & Docker Compose
- Python 3.11+
- Node.js 20+
- API keys for your chosen providers

### 1. Clone and configure
```bash
git clone https://github.com/<you>/glassbox.git
cd glassbox
cp .env.example .env   # fill in your keys
```

`.env`:
```
ANTHROPIC_API_KEY=sk-ant-...
OPENAI_API_KEY=sk-...
DATABASE_URL=postgresql://lumen:lumen@localhost:5432/lumen
EMBEDDING_BACKEND=openai        # or "local"
GENERATION_MODEL=claude-sonnet-4-6
```

### 2. Start the database
```bash
docker compose up -d db
```

### 3. Run the backend
```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload
```

### 4. Run the frontend
```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`, upload a document, and start asking.

## Project structure

```
Lumen/
├── backend/
│   ├── app/
│   │   ├── main.py            # FastAPI entrypoint
│   │   ├── ingest/            # parsing + chunking
│   │   ├── embed/             # embedding backends (api | local)
│   │   ├── retrieve/          # vector search + optional reranking
│   │   ├── generate/          # context assembly + LLM call
│   │   └── eval/              # metrics + benchmark runner
│   └── requirements.txt
├── frontend/                  # Next.js app
├── eval/
│   └── testset.jsonl          # question / gold-answer pairs
├── docker-compose.yml
└── README.md
```

## Evaluation

The point of difference. Define a test set as question/gold-answer pairs over your own documents:

```jsonl
{"question": "Worin unterscheiden sich Kaufvertrag und Werkvertrag beim Schadensersatz?", "gold_answer": "...", "relevant_chunks": ["doc1#p4", "doc1#p5"]}
```

Then run the harness:
```bash
python -m app.eval.run --config configs/baseline.yaml
python -m app.eval.run --config configs/bge-m3.yaml
python -m app.eval.run --compare baseline bge-m3
```

Reported metrics:
- **Retrieval:** Recall@k, MRR, nDCG
- **Answer quality:** faithfulness / groundedness, citation accuracy
- **Cost & latency:** per query, per backend

| Config | Recall@5 | MRR | nDCG | $/query | latency |
| --- | --- | --- | --- | --- | --- |
| _baseline (OpenAI, chunk 512)_ | – | – | – | – | – |
| _BGE-M3 local, chunk 256_ | – | – | – | – | – |

## Configuration

All retrieval parameters are swappable without code changes (via config files / env):

| Parameter | Options |
| --- | --- |
| Chunk size | 128 / 256 / 512 / 1024 tokens |
| Overlap | 0–25% |
| Embedding backend | `openai` / `local` (BGE-M3, Qwen3-Embedding) |
| Top-k | 1–20 |
| Reranking | off / cross-encoder |

## Roadmap

**Week 1 — end-to-end vertical slice**
- [ ] Repo + Docker Compose with pgvector
- [ ] PDF parsing + chunking
- [ ] Embedding pipeline (API backend) → pgvector
- [ ] Similarity search endpoint
- [ ] LLM call with context assembly + citations
- [ ] Minimal Next.js chat UI

**Week 2 — the differentiators**
- [ ] Retrieval Inspector (chunks + scores in UI)
- [ ] Configurable chunking / top-k
- [ ] Eval harness (Recall@k, MRR, nDCG)
- [ ] Local embedding backend (BGE-M3)
- [ ] Config comparison + dashboard
- [ ] Deploy + polish + screenshots

## License

MIT

## Acknowledgements

Built as a side project to explore retrieval-augmented generation and as a practical companion to research comparing RAG and fine-tuning approaches for LLMs.
