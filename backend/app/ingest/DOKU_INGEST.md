# Ingest-Modul

Wandelt ein PDF in eine Liste durchsuchbarer Textstücke (`Chunk`s) mit Herkunftsinfo um.
Erster Schritt der RAG-Pipeline — alles danach (Embedding, Retrieval) baut auf dem auf, was hier rauskommt.

---

## Was passiert hier

```
PDF → parse_pdf()  → [(seite, text), ...]   (Text pro Seite, bereinigt)
    → chunk_pages() → [Chunk, Chunk, ...]    (überlappende Wort-Fenster + Metadaten)
```

Zwei Schritte:
1. **Parsen** — Text aus dem PDF holen und säubern (`parse.py`)
2. **Chunken** — Text in überlappende Stücke schneiden und Metadaten dranhängen (`chunk.py`)

---

## Dateien

| Datei | Inhalt |
| --- | --- |
| `models.py` | `Chunk`-Dataclass: `text`, `source`, `page`, `chunk_index` |
| `parse.py` | `parse_pdf()` + `clean_text()` |
| `chunk.py` | `chunk_pages()` + ausführbarer Inspektions-Block (`__main__`) |

---

## Die Konzepte (das eigentlich Wichtige)

### Warum überhaupt chunken?
Ein ganzes Dokument lässt sich nicht sinnvoll als *ein* Vektor embedden. Das Retrieval
braucht feine Stücke, um genau die relevante Passage zurückzugeben statt des ganzen
Skripts. Außerdem: Je mehr verschiedene Themen in einem Chunk stecken, desto mehr
verwässert das Embedding zu einem Durchschnitt — der Match-Score wird schwächer.

### Chunk-Größe ist ein Tradeoff
- **Zu klein** → präzises Matching, aber Kontext fehlt; ein Gedanke über mehrere Chunks wird zerrissen.
- **Zu groß** → mehr Kontext, aber unscharfes Embedding und viel irrelevanter Text, der Prompt-Budget frisst.
- **Startwert:** ~256–512 Tokens (hier in Wörtern gemessen, Default 512).

### Overlap (Überlappung)
Löst das Rand-Problem: Sitzt eine Definition genau auf einer Chunk-Grenze, wäre sie ohne
Overlap zerschnitten und in keinem Chunk vollständig. Durch ~10–20 % Überlappung lebt
jeder Gedanke in mindestens einem ganzen Chunk. Kostet etwas Speicher/Redundanz — fast
immer den Preis wert.

Mechanik: `step = chunk_size − overlap`. Das Fenster wandert pro Schritt um `step` Wörter
weiter, sodass sich aufeinanderfolgende Chunks um `overlap` Wörter teilen.

### Metadaten sind kein Beiwerk
Jeder Chunk trägt `source` (Dateiname) und `page` (Seitenzahl). Das ist die Grundlage für
Quellen-Zitate und den Retrieval-Inspector später ("laut Skript X, S. 12"). Ohne
Metadaten hat man Text ohne Herkunft.

---

## Design-Entscheidungen

### Seitenweises Chunking
`chunk_pages` chunkt **pro Seite**, nicht über Seitengrenzen hinweg — die innere Schleife
startet für jede Seite bei `start = 0` neu.
- **Vorteil:** Saubere Seitenzahlen pro Chunk → korrekte Zitate.
- **Preis:** Ein Gedanke, der über einen Seitenumbruch läuft, kann getrennt werden.
- **Konsequenz:** Overlap entsteht nur *innerhalb* einer Seite, die länger als die Chunk-Größe ist.

### Silbentrennungs-Heuristik in `clean_text`
PDF-Text trennt Wörter am Zeilenende (`Schadens-\nersatz`). Naiv jeden Bindestrich+Umbruch
zu entfernen, würde aber auch echte Komposita zerstören (`Change-\nManagement` →
`ChangeManagement`). PDFs verraten nicht, ob ein Bindestrich "weich" (Silbentrennung) oder
"hart" (echter Trennstrich) ist.

**Heuristik:** Nur zusammenfügen, wenn nach dem Bindestrich ein **Kleinbuchstabe** folgt —
denn Silbentrennung läuft innerhalb eines Wortes weiter (`ersatz`), echte Komposita-
Bindestriche stehen meist vor Großbuchstaben (`Management`).

```python
re.sub(r"(\w)-\s*\n\s*([a-zäöüß])", r"\1\2", text)
```

Nicht perfekt, aber deutlich besser als naiv — und genau die Art Tradeoff, die man erklären
können muss.

### Kein LangChain
Bewusst hand-rolled. Lernziel ist, die Mechanik (Chunking, Overlap, Cleaning) selbst zu
verstehen statt hinter Framework-Abstraktionen zu verstecken — und volle Kontrolle über die
Internas zu haben, die Retrieval-Inspector und Eval-Harness brauchen.

---

## Bekannte Stolpersteine (selbst erlebt)

### Off-by-one bei kurzen Seiten
Ist eine Seite kürzer als `chunk_size`, passt sie schon vollständig in den ersten Chunk.
Ohne Abbruch erzeugt die `while`-Schleife trotzdem einen zweiten Chunk, der nur eine
Teilkopie ist → Duplikate im Index. **Fix:** abbrechen, sobald das Fenster das Seitenende
erreicht:

```python
if start + chunk_size >= len(words):
    break
start += step
```

### "Overlap matcht nicht" war ein Anzeigefehler
Die letzten N Wörter von Chunk A mit den ersten N von Chunk B zu vergleichen, schlägt fehl,
weil beide an *entgegengesetzten Enden* der geteilten Region liegen. Korrekt: Chunk A **ab
Position `step`** mit dem Anfang von Chunk B vergleichen — die müssen wortgleich sein.

### Gespreizte Schrift in Überschriften
`K o t t e r` statt `Kotter` — kommt von gesperrter Schrift, die pypdf als einzelne
Leerzeichen extrahiert. Wird bewusst **nicht** behandelt (kaum zuverlässig von echten
Leerzeichen zu trennen, betrifft fast nur dekorative Überschriften).

### pypdf-Warnungen
`Ignoring wrong pointing object ...` sind harmlose Hinweise auf kaputte interne
PDF-Referenzen. Im `__main__`-Block stummgeschaltet via
`logging.getLogger("pypdf").setLevel(logging.ERROR)`.

---

## Benutzung

Immer im aktivierten `lumen`-Env und aus dem `backend/`-Ordner laufen lassen.

```bash
# Standard (Defaults: chunk_size=512, overlap=64)
python -m app.ingest.chunk "pfad/zur/datei.pdf"

# Parameter beim Aufruf steuern (ohne Code zu ändern)
python -m app.ingest.chunk "pfad/zur/datei.pdf" --chunk-size 150 --overlap 30

# Overlap sichtbar machen (kleine Fenster erzwingen mehrere Chunks pro Seite)
python -m app.ingest.chunk "pfad/zur/datei.pdf" --chunk-size 80 --overlap 20
```

Flags: `--chunk-size`, `--overlap`, `--preview` (wie viele Chunks zeigen).

**Tipp:** Pfade mit Leerzeichen immer in Anführungszeichen — oder die Datei aus dem Finder
ins Terminal ziehen (fügt den Pfad korrekt escaped ein).

### Was der Inspektions-Output zeigt
- Zusammenfassung: Seiten, Chunks, Wörter gesamt, Ø Wörter/Chunk
- Vorschau der ersten Chunks mit Seitenzahl, Index und Wortzahl
- Overlap-Check: prüft an einem Chunk-Paar derselben Seite, ob die Überlappung wortgleich stimmt (`Overlap korrekt: True`)

---

## Defaults im Code

`chunk_size=512`, `overlap=64` in der Signatur von `chunk_pages`. Die kleinen Werte (80/20)
sind nur zum Sichtbarmachen des Overlaps beim Testen — für echte, textdichte Skripte sind
512/64 sinnvoller.
