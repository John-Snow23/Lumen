from app.ingest.chunk import chunk_pages
from app.ingest.parse import clean_text


def test_joins_hyphenated_line_breaks_but_keeps_compounds():
    assert clean_text("Schadens-\nersatz") == "Schadensersatz"
    assert clean_text("Change-\nManagement") == "Change- Management"


def test_chunks_overlap_and_keep_their_page():
    pages = [(1, " ".join(f"w{i}" for i in range(25))), (2, "kurz")]
    chunks = chunk_pages(pages, "a.pdf", chunk_size=10, overlap=4)

    first, second = chunks[0].text.split(), chunks[1].text.split()
    assert first[-4:] == second[:4]
    assert [c.page for c in chunks][-1] == 2
    assert [c.chunk_index for c in chunks] == list(range(len(chunks)))


def test_page_shorter_than_chunk_size_gives_exactly_one_chunk():
    assert len(chunk_pages([(1, "eins zwei drei")], "a.pdf")) == 1
