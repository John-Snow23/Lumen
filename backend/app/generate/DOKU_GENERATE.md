# Generate-Modul

Der letzte Pipeline-Schritt: nimmt die Top-Chunks aus dem Retrieval, baut daraus einen
angereicherten Prompt ("Augment") und lässt Claude eine formulierte Antwort **mit
Quellenangabe** generieren. Hier wird aus den Einzelteilen ein RAG-System.

---

## Was passiert hier

```
Frage → search()         → Top-Chunks (aus retrieve/)
      → Schwellwert-Check → wenn bester Score zu schlecht: ehrlich abwinken
      → build_prompt()    → angereicherter Prompt (das "A" in RAG)
      → Claude (API)      → formulierte Antwort mit (S. X)
```

---

## Wo steckt das "Augmented"?

RAG = **R**etrieval-**A**ugmented **G**eneration. "Retrieval-Augmented" ist zusammen ein
Adjektiv für "Generation" → "Generierung, die durch Retrieval angereichert ist". Das
Augmenting ist **kein eigener Schritt/Ordner**, sondern genau das, was `build_prompt()`
macht: die abgerufenen Chunks in den Prompt einbauen. Ohne Augmenting wäre es nur ein
normaler LLM-Aufruf, der nichts über die Dokumente weiß.

---

## Dateien

| Datei | Inhalt |
| --- | --- |
| `generate.py` | `build_prompt()`, `generate_answer()` + CLI-Block |
| `__init__.py` | leer (vermeidet die RuntimeWarning, siehe retrieve-Doku) |

---

## Die drei Funktionen

### `build_prompt(query, chunks) -> str`  (das Augment)
Baut aus Frage + Chunks einen Text. Jeder Chunk bekommt einen Quell-Marker
(`[Quelle: {source}, S. {page}]`), damit Claude in der Antwort darauf verweisen kann. Bewusst von der
LLM-Call-Funktion getrennt, damit das Anreichern als eigener, lesbarer Schritt sichtbar ist.

### `build_prompt_parts(query, chunks) -> list[dict]`  (Grundlage des Augment-Einblicks)
Liefert dieselbe Nachricht in beschrifteten Teilen: `frame` (fester Text), `chunk`
(gefundene Stelle) und `question`. `build_prompt()` hängt nur die Teile aneinander. Die
Oberfläche zeigt die Teile an, deshalb kann die Anzeige nicht von dem abweichen, was
wirklich ans Modell geht. Ein Test prüft das Zeichen für Zeichen.

### `generate_answer(query, top_k=5, threshold=0.5) -> dict`
Der Orchestrator:
1. ruft `search(query, top_k)` auf
2. **Schwellwert-Check:** ist der beste (niedrigste) Score schlechter als `threshold`,
   gibt es sofort `"Dazu finde ich nichts in den Dokumenten."` zurück — **ohne** Claude
   aufzurufen (spart Geld und verhindert Halluzination)
3. sonst: `build_prompt()` + Claude-Aufruf (Modell aus `GENERATION_MODEL`)
4. liefert Antwort, Chunks, Prompt-Teile, Modell und Token-Zahlen, dazu `status`:
   `answered`, `below_threshold` (Modell nicht gefragt) oder `no_api_key` (Prompt gebaut,
   aber nicht gesendet)

### CLI-Block
`python -m app.generate.generate "Frage"` mit optional `--top-k` / `--threshold`.

---

## Die drei wichtigen Design-Entscheidungen

### 1. Score-Schwelle gegen Halluzination
Vor dem LLM-Aufruf wird geprüft, ob überhaupt ein relevanter Treffer da ist. Grundlage sind
die empirisch gemessenen Scores: echte Treffer ~0.30–0.45, Rauschen ab ~0.65. Die Schwelle
`0.5` sitzt dazwischen. Diese Werte stammen vom ersten Testdokument. Bei den Beispielgesetzen
überlappen die Bereiche: Fragen, deren Antwort fehlt, liegen teils schon bei 0.42 (siehe README,
"Results"). **Wirkung:** Bei themenfremden Fragen sagt das System ehrlich
"nichts gefunden", statt aus irrelevanten Chunks etwas zu erfinden. Wichtigste
Anti-Halluzinations-Maßnahme.

### 2. Strenger System-Prompt
Claude wird angewiesen: nur anhand des Kontexts antworten, nichts erfinden, Seiten als
(Dokument, S. X) zitieren, und sagen, wenn der Kontext die Frage nicht hergibt. Das ist der
Unterschied zwischen "klingt plausibel" und "ist belegbar".

### 3. Kontext mit Quell-Markern
Jeder Chunk im Prompt trägt `[Quelle: Dokument, S. X]`. Der Dokumentname ist nötig, weil
bei mehreren Dokumenten eine Seitenzahl allein nicht eindeutig ist. Erst
dadurch können in der Antwort eindeutige Zitate entstehen.

---

## Verifiziertes Verhalten (selbst getestet)

| Frage | Bester Score | Ergebnis |
| --- | --- | --- |
| "Wie führt das Unternehmen Change-Management durch?" | 0.30 | ausführliche Antwort mit Zitaten (S. 11, S. 16, …) |
| "Was kostet ein Tesla Model 3?" | 0.66 | "Dazu finde ich nichts" — **ohne** LLM-Call (0 Cent) |

Der zweite Fall ist der Beweis, dass die Schwelle greift: keine API-Latenz = Claude wurde
gar nicht erst gefragt.

---

## API & Kosten

- Braucht einen **echten `ANTHROPIC_API_KEY`** in der `.env` (von console.anthropic.com,
  Prepaid-Guthaben nötig — separat vom Claude-Abo).
- Modell: `claude-sonnet-4-6` (aus `GENERATION_MODEL`), Preis ~3 $/1M Input, 15 $/1M Output.
- Pro Frage grob: ~3.000–4.000 Input-Tokens + ~300–500 Output → **deutlich unter 1–2 Cent**.
- Der Schwellwert-Abbruch kostet **0 Cent**, weil kein API-Call passiert.

---

## Bekannte Stolpersteine

### `authentication_error`
`ANTHROPIC_API_KEY` fehlt/falsch in der `.env`.

### `credit balance is too low`
Guthaben auf der Anthropic-Console aufladen.

### `RuntimeWarning: ... found in sys.modules`
Gleiche Ursache wie bei retrieve — Import in `__init__.py`. `__init__.py` leer halten.

### `MallocStackLogging`-Meldungen
Harmlose macOS-Logmeldungen, kein Fehler, ignorieren.

---

## Benutzung

DB läuft, `lumen`-Env aktiv, aus `backend/`:

```bash
python -m app.generate.generate "Deine Frage?"
python -m app.generate.generate "Deine Frage?" --top-k 3 --threshold 0.45
```

Ausgabe: die Antwort, die genutzten Quellen, dann die abgerufenen Chunks mit Scores.

### Worauf achten
- Stehen Seitenzahlen in der Antwort? (System-Prompt greift)
- Bezieht sich die Antwort nur auf Dokumentinhalt, kein Allgemeinwissen?
- Bei themenfremder Frage: kommt der Abbruch ohne Latenz?

---

## Nächste mögliche Schritte

- **FastAPI-Route**, die `generate_answer()` als Web-Endpoint bereitstellt (Brücke zum
  Next.js-Frontend)
- **Retrieval-Inspector / Eval** — das, was Lumen vom Standard abhebt
