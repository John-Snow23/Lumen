# Embed-Modul

Wandelt Chunks in **Vektoren** um und speichert sie in pgvector (Postgres).
Zweiter Schritt der Pipeline — baut auf den Chunks aus `ingest/` auf und ist die
Grundlage für die semantische Suche in `retrieve/`.

---

## Was passiert hier

```
Chunks → embed_texts()  → Vektoren        (Bedeutung als Zahlen-Liste)
       → store_chunks()  → pgvector-Tabelle (Text + Metadaten + Vektor)
```

Zwei Teile:
1. **Embedden** — aus Text einen Vektor machen (`embedder.py`)
2. **Speichern** — Vektor + Text + Metadaten in Postgres ablegen (`store.py`)

---

## Dateien

| Datei | Inhalt |
| --- | --- |
| `embedder.py` | `embed_texts()` + umschaltbares Backend (local / openai) + `EMBEDDING_DIM` |
| `store.py` | `get_connection()`, `init_db()`, `store_chunks()` + ausführbarer Pipeline-Block |

---

## Die Konzepte (das eigentlich Wichtige)

### Was ist ein Embedding?
Ein Vektor  (eine Liste von Zahlen) der die *Bedeutung* eines Texts in einem
hochdimensionalen Raum verortet. Der Trick: Texte mit ähnlicher Bedeutung landen
geometrisch nah beieinander. "Schadensersatz bei Vertragsbruch" und "Haftung für
Pflichtverletzung" stehen dicht zusammen, obwohl kaum ein Wort übereinstimmt. Genau das
macht **semantische Suche** möglich. Man sucht nach Bedeutung, nicht nach Stichworten.

### Dimension
Jedes Modell produziert Vektoren fester Länge:
- BGE-M3 (lokal): **1024**
- OpenAI `text-embedding-3-small`: 1536

**Kritisch:** Die pgvector-Spalte muss mit *exakt* dieser Dimension angelegt werden
(`vector(1024)`), und Such-Vektoren müssen dieselbe Dimension haben. Wechselt man das
Modell, ändert sich die Dimension → die alte Tabelle passt nicht mehr. Häufigste Fehlerquelle
beim Backend-Wechsel.

### Distanzmetrik
"Nah beieinander" muss gemessen werden. pgvector kann:
- Cosine `<=>` (Standard für Text — misst den Winkel, nicht die Länge)
- L2/euklidisch `<->`
- Inner Product `<#>`

Lumen nutzt **Cosine**.

### Batching
Man embedded nicht Chunk für Chunk, sondern schickt mehrere Texte auf einmal ans Modell —
schneller, und bei APIs billiger. `embed_texts` nimmt deshalb eine Liste.

---

## Das umschaltbare Backend

`embedder.py` liest `EMBEDDING_BACKEND` aus der `.env` und wählt danach den Zweig:

| Backend | Modell | Dim | Kosten | Hinweis |
| --- | --- | --- | --- | --- |
| `local` | BGE-M3 (`BAAI/bge-m3`) | 1024 | kostenlos | ~2 GB Download einmalig, läuft offline, **multilingual** |
| `openai` | `text-embedding-3-small` | 1536 | Pay-as-you-go | braucht Key + Guthaben |

**Aktuell aktiv: `local`.** Für ein privates Projekt die bessere Wahl — kein Account, keine
Karte, kein Key, und BGE-M3 ist stark auf Deutsch *und* Englisch (über 100 Sprachen, auch
gemischt). Der einzige Preis: langsameres Embedding auf dem MacBook ohne GPU.

Wichtig: Der OpenAI-Client wird nur *innerhalb* des `if ... == "openai"`-Zweigs erstellt.
Steht `EMBEDDING_BACKEND=local`, wird OpenAI nie angefasst — kein Key nötig.

---

## Design-Entscheidungen

### `.env` statt hartcodierter Werte
Backend, DB-URL und Modell kommen alle aus der `.env` (via `python-dotenv`,
`load_dotenv()`). Nichts ist im Code festgenagelt — Backend-Wechsel = eine Zeile in der
`.env` ändern, kein Code anfassen.

### Extension-Anlegen in `get_connection`
`CREATE EXTENSION IF NOT EXISTS vector` läuft beim Verbindungsaufbau, **vor**
`register_vector`. So kennt jede Verbindung den Vektortyp, egal wer sie öffnet — und es
funktioniert reproduzierbar auch nach einem DB-Reset. (Siehe Stolperstein unten.)

### Kein LangChain
Hand-rolled, wie im Rest des Projekts. Volle Kontrolle über Embedding-Aufruf und
SQL-Insert.

---

## Bekannte Stolpersteine (selbst erlebt)

### `vector type not found in the database`
`register_vector(conn)` braucht die `vector`-Extension — die existierte beim ersten Lauf
aber noch nicht, weil sie früher in `init_db()` angelegt wurde, das selbst `get_connection`
aufruft (Henne-Ei). **Fix:** `CREATE EXTENSION` nach `get_connection` ziehen, vor
`register_vector`:

```python
conn = psycopg.connect(database_url)
conn.execute("CREATE EXTENSION IF NOT EXISTS vector")
conn.commit()
register_vector(conn)
```

### `'list' object has no attribute 'tolist'`
Im local-Zweig stand `_model.encode(texts, convert_to_numpy=False).tolist()`. Das
widerspricht sich: `False` liefert schon eine Python-Liste, und die hat kein `.tolist()`
(das ist eine NumPy-Methode). **Fix:** `convert_to_numpy=True` — dann kommt ein NumPy-Array,
und `.tolist()` macht saubere Float-Listen für pgvector.

### Fehlende `.env`
`os.getenv("EMBEDDING_BACKEND", "openai")` fiel auf den Default `openai` zurück, weil keine
`.env` existierte → OpenAI-Zweig → Crash ohne Key. **Fix:** `.env` in `backend/` anlegen mit
`EMBEDDING_BACKEND=local`.

### HF-Warnung
`Please set a HF_TOKEN ...` ist nur ein Hinweis von Hugging Face auf langsamere Rate-Limits
bei anonymen Downloads. Modell ist lokal gecacht → folgenlos, ignorieren.

### Wrong env / wrong folder
`No module named 'app'` → nicht im `backend/`-Ordner. `(base)` statt `(lumen)` → falsches
Conda-Env. Jedes neue Terminal startet in `(base)` im Wurzelverzeichnis — vor jedem
`python -m app...` immer: `conda activate lumen && cd backend`.

---

## Benutzung

DB muss laufen (`docker compose up -d db`), `lumen`-Env aktiv, aus `backend/`:

```bash
python -m app.embed.store "pfad/zur/datei.pdf"
```

Flags: `--chunk-size`, `--overlap` (wie im ingest-Modul).

Erwartete Ausgabe:
```
Stored 21 chunks from '...' (embedding dim=1024)
```
Die **1024** bestätigt, dass das lokale Backend aktiv ist (1536 = OpenAI).

### Verifizieren, dass die Vektoren in der DB sind
```bash
docker compose exec db psql -U lumen -d lumen -c \
  "SELECT id, source, page, vector_dims(embedding) FROM chunks LIMIT 5;"
```
Zeilen mit `vector_dims = 1024` = Text und Vektor sind gespeichert.

### Tabelle leeren (bei Duplikaten / Neuanfang)
```bash
docker compose exec db psql -U lumen -d lumen -c "TRUNCATE chunks RESTART IDENTITY;"
```

---

## Wichtig: keine Duplikat-Prüfung

`store_chunks` prüft **nicht**, ob ein Dokument schon drin ist. Lässt man `store.py` zweimal
mit demselben PDF laufen, stehen alle Chunks doppelt in der Tabelle → doppelte Treffer beim
Retrieval. Für jetzt bewusst simpel gehalten. Wenn beim Testen plötzlich Duplikate auftauchen:
`TRUNCATE` (siehe oben) und neu einlesen.

---

## Tabellen-Schema (`chunks`)

| Spalte | Typ | Inhalt |
| --- | --- | --- |
| `id` | serial PK | laufende ID |
| `source` | text | Dateiname |
| `page` | int | Seitenzahl |
| `chunk_index` | int | Position im Dokument |
| `text` | text | der Chunk-Text |
| `embedding` | vector(1024) | der Vektor |
