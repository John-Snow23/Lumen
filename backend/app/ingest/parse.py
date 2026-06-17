import re
from pypdf import PdfReader

def clean_text(text: str) -> str:
    """Bereinigt rohen PDF-Text von zwei häufigen Artefakten:

    1. Worttrennung am Zeilenende ("Schadens-\\nersatz" -> "Schadensersatz")
    2. Überflüssige Whitespaces (Umbrüche, Tabs, Mehrfach-Leerzeichen) -> ein Leerzeichen
    """
    # 1. Getrennte Wörter wieder zusammenfügen — ABER nur, wenn nach dem
    #    Bindestrich ein Kleinbuchstabe folgt. Das ist das typische Muster
    #    deutscher Silbentrennung (Schadens-\nersatz). Echte Komposita-
    #    Bindestriche stehen meist vor Großbuchstaben (Change-\nManagement)
    #    und sollen erhalten bleiben.
    text = re.sub(r"(\w)-\s*\n\s*([a-zäöüß])", r"\1\2", text)

    # 2. Jede Folge von Whitespace zu einem einzigen Leerzeichen kollabieren.
    text = re.sub(r"\s+", " ", text)

    return text.strip()


def parse_pdf(path: str) -> list[tuple[int, str]]:
    reader = PdfReader(path)
    pages = []
    for i, page in enumerate(reader.pages, start=1):
        raw = page.extract_text() or ""
        cleaned = clean_text(raw)
        if not cleaned.strip():              
            continue
        pages.append((i, cleaned))            
    return pages
