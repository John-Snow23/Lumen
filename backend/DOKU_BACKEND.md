# Backend-Übersicht & Parameter-Referenz

Erklärt die komplette Lumen-Pipeline auf einen Blick und listet **alle Stellschrauben**
(chunk size, Schwellwert, top-k, Modelle …) mit ihrem aktuellen Wert und dem genauen Ort
im Code. Wenn du etwas am Verhalten ändern willst, fängst du hier an.

---

## Die Pipeline end-to-end

```
PDF
 │  ingest/  ──────────────────────────────────────────────
 ├─ parse.py   parse_pdf()    PDF → Text pro Seite (+ clean_text)
 ├─ chunk.py   chunk_pages()  Text → überlappende Chunks + Metadaten
 │
 │  embed/  ───────────────────────────────────────────────
 ├─ embedder.py embed_texts() Chunk-Text → Vektor (BGE-M3 lokal)
 ├─ store.py    store_chunks() Vektor + Text + Metadaten → pgvector
 │
 │  retrieve/  ────────────────────────────────────────────
 ├─ search.py   search()      Frage → Vektor → nächste Chunks (Cosine)
 │
 │  generate/  ────────────────────────────────────────────
 ├─ generate.py build_prompt()    Chunks → angereicherter Prompt (Augment)
 └─ generate.py generate_answer() Prompt → Claude → Antwort mit (S. X)
```

Datenfluss in einem Satz: **PDF → Chunks → Vektoren (in Postgres) → semantische Suche →
Antwort mit Quellen.**

Jedes Modul hat eine eigene Detail-Doku: `DOKU_INGEST.md`, `DOKU_EMBED.md`,
`DOKU_RETRIEVE.md`, `DOKU_GENERATE.md`.

---

## Zwei Phasen, die man auseinanderhalten muss

1. **Indexieren** (einmalig pro Dokument): `ingest → embed → store`.
   Ausgelöst durch `python -m app.embed.store "datei.pdf"`.
2. **Fragen** (bei jeder Frage): `retrieve → generate`.
   Ausgelöst durch `python -m app.generate.generate "Frage"`.

Wenn du Chunk-Größe oder Embedding-Modell änderst, musst du **neu indexieren** (Tabelle
leeren + `store` neu laufen lassen). Änderst du nur Schwellwert oder top-k, reicht ein neuer
Frage-Lauf.

---

## DIE STELLSCHRAUBEN (Parameter-Referenz)

### A) Zentrale Konfiguration — `backend/.env`
Die wichtigste Datei zum Umstellen. Kein Code-Eingriff nötig.

| Variable | Aktueller Wert | Wirkung |
| --- | --- | --- |
| `EMBEDDING_BACKEND` | `local` | `local` = BGE-M3 (kostenlos, 1024 Dim) · `openai` = text-embedding-3-small (1536 Dim, kostet) |
| `GENERATION_MODEL` | `claude-sonnet-4-6` | welches Claude-Modell antwortet (z.B. `claude-haiku-4-5` = billiger) |
| `DATABASE_URL` | `postgresql://lumen:lumen@localhost:5432/lumen` | DB-Verbindung |
| `ANTHROPIC_API_KEY` | (dein Key) | für den Generate-Schritt |

> Backend-Wechsel ändert die **Dimension** → Tabelle muss neu angelegt/befüllt werden
> (TRUNCATE + neu indexieren), sonst Dimension-Mismatch.

### B) Chunking — `backend/app/ingest/chunk.py`
In der Signatur von `chunk_pages(...)`:

| Parameter | Default | Wirkung beim Ändern |
| --- | --- | --- |
| `chunk_size` | `512` | größer = mehr Kontext/Chunk, aber unschärferes Embedding · kleiner = präziser, aber zerrissener Kontext |
| `overlap` | `64` | mehr = weniger zerrissene Gedanken an Chunk-Grenzen, aber mehr Redundanz |

Auch als CLI-Flags übersteuerbar: `--chunk-size`, `--overlap`.
**Änderung erfordert Neu-Indexieren.**

### C) Embedding-Modell — `backend/app/embed/embedder.py`
| Stelle | Aktuell | Hinweis |
| --- | --- | --- |
| local-Modellname | `BAAI/bge-m3` | anderes sentence-transformers-Modell möglich |
| `EMBEDDING_DIM` (local) | `1024` | **muss** zur DB-Spalte passen |
| openai-Modellname | `text-embedding-3-small` | |
| `EMBEDDING_DIM` (openai) | `1536` | |

> Die Dimension hier muss **exakt** der `vector(...)`-Spalte in `store.py` entsprechen.

### D) Tabellen-Schema / Vektor-Dimension — `backend/app/embed/store.py`
| Stelle | Aktuell | Hinweis |
| --- | --- | --- |
| `vector(EMBEDDING_DIM)` in `init_db()` | 1024 (aus embedder) | wird aus `EMBEDDING_DIM` gesetzt — nicht manuell hartcodieren |
| Distanz beim Speichern | — | keine; Distanz wird erst beim Suchen berechnet |

### E) Retrieval — `backend/app/retrieve/search.py`
| Parameter | Default | Wirkung |
| --- | --- | --- |
| `top_k` | `5` | wie viele Chunks zurückkommen · mehr = mehr Kontext, aber mehr Rauschen + höhere Kosten im Generate |
| Distanzmetrik | Cosine `<=>` | im SQL · Alternativen: L2 `<->`, Inner Product `<#>` |

CLI: `--top-k`.

### F) Generation & Halluzinations-Schwelle — `backend/app/generate/generate.py`
| Parameter | Default | Wirkung |
| --- | --- | --- |
| `threshold` | `0.5` | bester Score schlechter als das → "nichts gefunden" (kein LLM-Call). Niedriger = strenger (würgt evtl. gute Antworten ab) · höher = mehr Rauschen kommt durch |
| `top_k` | `5` | wie viele Chunks in den Prompt |
| `max_tokens` | `1024` | maximale Antwortlänge |
| System-Prompt | (im Code) | steuert Ton, Zitierpflicht, "nur aus Kontext"-Regel |
| Modell | aus `GENERATION_MODEL` | siehe `.env` |

CLI: `--top-k`, `--threshold`.

### G) Datenbank / Infra — `docker-compose.yml` (Projektwurzel)
| Stelle | Aktuell | Hinweis |
| --- | --- | --- |
| Image | `pgvector/pgvector:pg16` | Postgres + pgvector |
| `POSTGRES_USER/PASSWORD/DB` | `lumen` / `lumen` / `lumen` | nur lokale Dummy-Credentials |
| Port | `5432:5432` | bei Konflikt linken Wert ändern, z.B. `5433:5432` |

---

## Empirisch ermittelte Richtwerte (Testdokument)

| Größe | Wert | Bedeutung |
| --- | --- | --- |
| Score echter Treffer | ~0.30–0.45 | passt thematisch |
| Score Rauschen | ab ~0.65 | Frage passt nicht zum Dokument |
| `threshold` | 0.5 | liegt dazwischen; bei den Beispielgesetzen überlappen die Bereiche, siehe README "Results" |
| Embedding-Dim (local) | 1024 | BGE-M3 |
| Kosten/Frage | < 1–2 Cent | Sonnet 4.6 |

Diese Werte sind dokumentabhängig — bei dichteren Texten neu kalibrieren.

---

## Typische Aufgaben → wo anfassen

| Ich will … | Datei / Stelle | danach neu indexieren? |
| --- | --- | --- |
| billigeres LLM | `.env` → `GENERATION_MODEL` | nein |
| strenger gegen Halluzination | `generate.py` → `threshold` (oder `--threshold`) | nein |
| mehr/weniger Kontext pro Antwort | `search.py`/`generate.py` → `top_k` | nein |
| feinere/gröbere Chunks | `chunk.py` → `chunk_size`/`overlap` | **ja** |
| Embedding lokal ↔ OpenAI | `.env` → `EMBEDDING_BACKEND` | **ja** (Dim ändert sich) |
| Antwort darf länger sein | `generate.py` → `max_tokens` | nein |
| anderer Antwort-Ton/Regeln | `generate.py` → System-Prompt | nein |

---

## Wichtige Betriebsbefehle

```bash
# DB starten
docker compose up -d db

# Dokument indexieren
python -m app.embed.store "pfad/zur/datei.pdf"

# Fragen
python -m app.generate.generate "Frage?"

# Tabelle leeren (vor Neu-Indexieren / bei Duplikaten)
docker compose exec db psql -U lumen -d lumen -c "TRUNCATE chunks RESTART IDENTITY;"

# prüfen, was in der DB liegt
docker compose exec db psql -U lumen -d lumen -c \
  "SELECT id, source, page, vector_dims(embedding) FROM chunks LIMIT 5;"
```

Immer mit aktivem `lumen`-Env und aus dem `backend/`-Ordner.

---

## Wiederkehrende Stolpersteine (modulübergreifend)

- **`No module named 'app'`** → nicht im `backend/`-Ordner.
- **`(base)` statt `(lumen)`** → falsches Conda-Env (`conda activate lumen`).
- **Dimension-Mismatch** → Embedding-Backend gewechselt ohne Neu-Indexieren.
- **Doppelte Treffer** → Dokument doppelt indexiert (keine Duplikat-Prüfung); TRUNCATE.
- **`.env` muss in `backend/` liegen** (dort lädt `load_dotenv()`), und **nie** ins Repo
  (gehört in `.gitignore`).
