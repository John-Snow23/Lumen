# Retrieve-Modul

Nimmt eine Frage, embedded sie mit demselben Modell wie beim Speichern und holt per
**Cosine-Distanz** die ähnlichsten Chunks aus pgvector. Das ist die eigentliche semantische
Suche — das Herz von RAG.

---

## Was passiert hier

```
Frage → embed_texts()  → Frage-Vektor
      → pgvector <=>     → nächste Chunks (nach Distanz sortiert)
      → list[dict]       → source, page, chunk_index, text, score
```

Ein Teil: `search.py` mit der Funktion `search()` und einem ausführbaren Block zum Testen.

---

## Dateien

| Datei | Inhalt |
| --- | --- |
| `search.py` | `search(query, top_k)` + CLI-Block |
| `__init__.py` | **leer** (nur Kommentar) — bewusst, siehe Stolperstein unten |

---

## Die Konzepte (das eigentlich Wichtige)

### Wie die Suche funktioniert
Die Frage wird mit **demselben** Modell embedded wie die gespeicherten Chunks (BGE-M3,
1024 Dim). Nur so liegen Frage und Chunks im selben Vektorraum und sind vergleichbar. Dann
fragt man Postgres: "Welche gespeicherten Vektoren liegen dem Frage-Vektor am nächsten?"

### Cosine-Distanz (`<=>`)
Der Operator misst den Winkel zwischen zwei Vektoren. **Kleiner = ähnlicher:**
- `0` = identische Bedeutung
- `2` = entgegengesetzt

`ORDER BY score ASC LIMIT top_k` gibt also die relevantesten Chunks zuerst.

### Score-Interpretation (empirisch ermittelt)
Auf dem Testdokument (Praxisbericht):

| Score-Bereich | Bedeutung |
| --- | --- |
| ~0.30–0.45 | echter, thematisch passender Treffer |
| ~0.45–0.65 | schwach / nur lose verwandt |
| ab ~0.65 | Rauschen — Frage passt nicht zum Dokument |

**Gegentest, der das belegt:** Eine passende Frage ("Wie führt das Unternehmen
Change-Management durch?") lieferte Top-Score 0.30 mit klarer Staffelung. Eine themenfremde
Frage ("Was kostet ein Tesla?") lieferte Top-Score 0.66, alle Treffer dicht beieinander —
das System "weiß" über die Distanz, dass nichts wirklich passt.

Diese Schwelle ist später Gold wert: Im `generate/`-Schritt kann man sagen "wenn der beste
Score schlechter als ~0.5 ist, ehrlich 'dazu finde ich nichts' antworten statt
halluzinieren". Eine der wichtigsten Anti-Halluzinations-Maßnahmen in RAG.

---

## Design-Entscheidungen

### Verbindung + Embedding wiederverwenden
`search.py` importiert `embed_texts` aus `app.embed.embedder` und `get_connection` aus
`app.embed.store`. Damit ist garantiert, dass Frage und Chunks **dasselbe Modell** und
**dieselbe DB-Logik** (inkl. `register_vector`) nutzen. Keine Duplikat-Konfiguration.

### Parametrisiertes SQL
Der Frage-Vektor wird als Parameter (`%s`) übergeben, **nie** per String-Formatierung ins
SQL geklebt. Schützt vor SQL-Injection und ist sauberer.

### Score als `float`
Die Cosine-Distanz kommt aus dem `<=>`-Operator und wird als `float` ins Ergebnis-Dict
gepackt — direkt nutzbar für Schwellen-Logik.

---

## Bekannte Stolpersteine (selbst erlebt)

### `operator does not exist: vector <=> double precision[]`
`embed_texts` gibt eine Python-Liste zurück. psycopg schickt die als `double precision[]` an
Postgres — aber `<=>` will `vector <=> vector`. **Fix:** Den Query-Vektor in ein NumPy-Array
packen; weil `get_connection` schon `register_vector` aufruft, serialisiert psycopg ein
NumPy-Array korrekt als `vector`:

```python
import numpy as np
query_vector = np.array(embed_texts([query])[0])
```

Robuster Fallback, falls nötig: im SQL `%s::vector` statt nur `%s` casten.

### `RuntimeWarning: ... found in sys.modules`
Trat auf, weil `__init__.py` ein `from .search import search` enthielt. Beim Start via
`python -m app.retrieve.search` lädt Python erst das Paket (führt `__init__.py` aus, das
`search` importiert) und dann `search` nochmal als Hauptprogramm → doppeltes Anfassen.
**Fix:** Den Import aus `__init__.py` entfernen (Datei bleibt, nur leer/Kommentar). Der
bequeme Import wurde nirgends gebraucht.

**Merke:** `__init__.py` muss **existieren** (macht den Ordner zum Paket), darf aber leer
sein. Die Datei löschen würde Importe kaputtmachen.

---

## Benutzung

DB läuft, `lumen`-Env aktiv, aus `backend/`:

```bash
python -m app.retrieve.search "Deine Frage hier?"
python -m app.retrieve.search "Deine Frage hier?" --top-k 3
```

Ausgabe: pro Treffer Rang, Score, Quelle, Seite und die ersten ~30 Wörter — nach Score
aufsteigend (bester zuerst).

### Worauf bei der Ausgabe achten
- **Score-Niveau:** liegen die Top-Treffer tief (~0.3) → gute Übereinstimmung. Alle hoch
  (~0.65+) → Frage passt nicht zum Dokument.
- **Staffelung:** klar steigende Scores = das Modell unterscheidet sauber. Alle gleichauf =
  nichts passt wirklich.
- **Inhalt:** steht oben der thematisch richtige Chunk? Das ist der eigentliche Beweis, nicht
  dass irgendetwas zurückkommt.

---

## Beobachtungen fürs Hinterkopf-Behalten

- **Inhaltsverzeichnis-Chunks** schaffen es bei textarmen Dokumenten in die Top-Treffer, weil
  dort viele Themenwörter ohne echten Inhalt stehen. Bei dichten Dokumenten verschwinden sie
  nach unten. Falls störend: Struktur-Seiten beim Ingest filtern.
- **PDF-Artefakte** (`e\ektive`, `Deﬁnition`, Ligaturen `ﬁ`/`ﬀ`) stören das Retrieval kaum,
  weil BGE-M3 robust ist. Kandidat für eine spätere Erweiterung von `clean_text`.
- **Keine Duplikat-Prüfung beim Speichern** (siehe Embed-Doku): Wurde ein PDF doppelt
  eingelesen, tauchen Treffer doppelt auf. Dann `TRUNCATE chunks RESTART IDENTITY;` und neu
  einlesen.

---

## Nächster Schritt

`generate/` — die Top-Chunks als Kontext an Claude schicken, damit eine formulierte Antwort
**mit Quellenangabe** entsteht ("laut S. 11 …"), inklusive Score-Schwelle gegen
Halluzination bei themenfremden Fragen. Ab hier kommt der `ANTHROPIC_API_KEY` ins Spiel.
