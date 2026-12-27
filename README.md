# Lumen

Lumen answers questions about your own PDFs and shows how each answer came about: which passages it found, how similar they are, and the exact prompt sent to the model.
When no passage is close enough to the question, it says so instead of calling the model.

[![Watch the demo video](docs/demo-poster.jpg)](https://john-snow23.github.io/Lumen/)
**[▶ Watch the demo](https://john-snow23.github.io/Lumen/)** *(97 seconds, with sound). The interface is in German, the narration is a synthetic English voice. Claude's answer to the first question is replayed from an earlier run; everything else on screen is recorded live.*

Most RAG demos show a question and an answer. When the answer is wrong, you can't tell whether the search failed, the prompt was bad or the model made something up. Lumen makes these steps visible and measures the search.

![A question about working hours, answered with document and page, with the search steps below](docs/answer.png)
*The interface is in German. The answer cites document and page, and the steps below it show how it came about.*

![The four steps from search to answer, followed by the exact prompt with the passages found](docs/augment-view.png)
*The augment view shows the exact prompt. Taken without an API key: search and prompt still work, only the written answer is missing.*

## Start in five minutes

You need Docker with Compose, about 8 GB of free disk space and, for written answers, an [Anthropic API key](https://platform.claude.com/).

```bash
git clone https://github.com/John-Snow23/Lumen.git
cd Lumen
cp .env.example .env       # add your ANTHROPIC_API_KEY
docker compose up --build
```

Open <http://localhost:3000> once the log says `Lumen is ready`. The five minutes are your part; the first start then runs on its own while it downloads the embedding model (about 2 GB) and indexes three German labour-law acts as [example documents](examples/README.md). Later starts skip both.

Try these:

| Question | What it shows |
| --- | --- |
| *Wie viele Stunden darf ich pro Tag höchstens arbeiten?* | A clear hit in the Working Hours Act |
| *Can I be fired for refusing to switch from full-time to part-time?* | An English question finds the German passage |
| *Was kostet ein Tesla Model 3?* | Nothing fits, so the model is never called |
| *Wie hoch ist der gesetzliche Mindestlohn?* | The hard case: on topic, but not in the documents ([see results](#results)) |

## How it works

```mermaid
flowchart TB
    PDF --> Parse[Parse, clean and cut into chunks per page] --> E1[BGE-M3 embedding] --> DB[(Postgres + pgvector)]
    Q[Question] --> E2[BGE-M3 embedding] --> S[Search top k]
    DB --> S
    S --> T{Best distance<br/>within threshold?}
    T -- no --> R[Refuse, no model call]
    T -- yes --> P[Build prompt with sources] --> C[Claude] --> A[Answer]
    S & T & P & C -.-> UI[Augment view shows every step]
```

**Stack:** FastAPI, Postgres 16 with pgvector, Next.js with Tailwind, BGE-M3 running locally, Claude for the answers. No LangChain or similar framework.

## Key decisions

| Decision | Why | Price |
| --- | --- | --- |
| RAG steps written by hand | Every step can be inspected and explained | No ready-made connectors |
| Postgres with pgvector instead of a vector database | One database for text, metadata and vectors, plain SQL | No vector index yet, every search scans all chunks |
| Embeddings run locally with BGE-M3 | No embedding costs, handles German and English | 2 GB download, slower without a GPU |
| Chunks never cross a page break | Every passage has one correct page number to cite | A sentence across two pages is cut |
| Distance threshold before the model call | Off-topic questions cost nothing and can't be hallucinated | Can't detect a missing answer on a related topic |
| Prompt built from labelled parts | The interface renders the same parts that are sent, so it can't show something else. A test compares both. | |

The German `DOKU_*.md` files next to the code explain each module in more detail.

## Results

Measured on 30 everyday-language questions about the three example acts, two of them in English. 22 have a known answer page, 8 can't be answered from the documents. Settings: BGE-M3, top 5 chunks, threshold 0.5.

| Chunk size | Right page ranked first | Right page in the top 5 chunks | Wrongly refused | Correctly refused |
| --- | --- | --- | --- | --- |
| **512 words (default)** | 18 of 22 | 19 of 22 | 0 of 22 | 4 of 8 |
| 200 words | 16 of 22 | 21 of 22 | 0 of 22 | 4 of 8 |
| 100 words | 15 of 22 | 20 of 22 | 0 of 22 | 5 of 8 |

- **The threshold recognises foreign topics, not missing answers.** It stopped all three off-topic questions, but only one of five labour-law questions that these acts don't cover, such as the minimum wage. Vector distance measures whether a passage is about the same subject, not whether it contains the answer. Beyond that, only the instruction in the system prompt guards against made-up answers.
- **A stricter threshold is a trade.** At 0.45 it stops 6 of 8, but also refuses one question it could have answered.
- **Smaller chunks find more but rank worse.** This is where a reranker would help.

With 22 questions, a difference of one or two is not proof. The default settings were not tuned on this test set. Whether Claude itself refuses the questions that slip through has not been measured yet.

Test set, settings and raw results are in [`eval/`](eval/). To repeat the measurement in a running stack:

```bash
docker compose exec backend python -m app.eval.run
```

## Known limits

- Only PDFs with a text layer, no scans. Tables and columns can come out jumbled.
- Each question stands alone, there is no conversation history.
- No login. All ports are bound to your own machine, so don't expose it as it is.
- Repeated page headers stay in the text and in the chunks.
- The threshold was set by hand and depends on the documents and the embedding model.
- Switching between local and OpenAI embeddings requires an empty database, because the vectors differ in length. The OpenAI option was not part of the measurements.

## Development

Needs Python 3.12 or newer and Node.js 22.

```bash
docker compose up -d db
cp .env.example .env

cd backend && pip install -r requirements-dev.txt
uvicorn app.main:app --reload      # http://localhost:8000
python -m app.seed ../examples     # optional: load the example documents
pytest                             # separate database, no model or key needed

cd frontend && npm ci && npm run dev    # http://localhost:3000
```

Built with the help of Claude Code.
