from types import SimpleNamespace

import pytest

from app.generate import generate
from tests.pdf import make_pdf

VACATION = "Der gesetzliche Urlaub betraegt mindestens 24 Werktage"
BREAKS = "Die Ruhepause betraegt mindestens 30 Minuten"


def upload(client, name="gesetz.pdf", pages=(VACATION, BREAKS)):
    return client.post(
        "/upload", files={"file": (name, make_pdf(list(pages)), "application/pdf")}
    )


@pytest.fixture
def claude(monkeypatch):
    """Stand-in for the Anthropic client that records what it was sent."""
    calls = []

    def create(**kwargs):
        calls.append(kwargs)
        return SimpleNamespace(
            model=kwargs["model"],
            content=[SimpleNamespace(type="text", text="24 Werktage (gesetz.pdf, S. 1)")],
            usage=SimpleNamespace(input_tokens=120, output_tokens=9),
        )

    monkeypatch.setenv("ANTHROPIC_API_KEY", "test")
    monkeypatch.setattr(
        generate, "_get_client", lambda: SimpleNamespace(messages=SimpleNamespace(create=create))
    )
    return calls


def test_documents_is_empty_on_a_fresh_database(client):
    response = client.get("/documents")
    assert (response.status_code, response.json()) == (200, [])


def test_upload_list_and_delete(client):
    assert upload(client).json()["pages"] == 2
    assert client.get("/documents").json() == [{"source": "gesetz.pdf", "chunks": 2, "pages": 2}]
    assert client.request("DELETE", "/documents", json={"source": "gesetz.pdf"}).status_code == 200
    assert client.get("/documents").json() == []


def test_uploading_the_same_file_twice_replaces_it(client):
    upload(client)
    upload(client)
    assert client.get("/documents").json()[0]["chunks"] == 2


def test_rejects_files_that_are_not_pdfs(client):
    assert client.post("/upload", files={"file": ("a.txt", b"x")}).status_code == 400


def test_answer_uses_the_best_chunk_and_reports_the_exact_prompt(client, claude):
    upload(client)
    body = client.post("/ask", json={"query": "Wie viele Werktage Urlaub mindestens"}).json()

    assert body["status"] == "answered"
    assert body["answer"] == "24 Werktage (gesetz.pdf, S. 1)"
    assert body["usage"] == {"input_tokens": 120, "output_tokens": 9}
    assert body["chunks"][0]["page"] == 1
    # What the UI shows is, character for character, what the model received.
    shown = "".join(part["text"] for part in body["prompt_parts"])
    assert claude[0]["messages"][0]["content"] == shown
    assert claude[0]["system"] == body["system_prompt"]


def test_question_outside_the_documents_never_reaches_the_model(client, claude):
    upload(client)
    body = client.post("/ask", json={"query": "Was kostet ein Tesla"}).json()

    assert claude == []
    assert body["status"] == "below_threshold"
    assert body["prompt_parts"] is None
    assert body["sources"] == []


def test_prompt_names_the_document_so_equal_page_numbers_stay_distinguishable(client, claude):
    upload(client, "a.pdf", [VACATION])
    upload(client, "b.pdf", [VACATION + " im Jahr"])
    body = client.post("/ask", json={"query": VACATION}).json()

    prompt = claude[0]["messages"][0]["content"]
    assert "[Quelle: a.pdf, S. 1]" in prompt and "[Quelle: b.pdf, S. 1]" in prompt
    assert body["sources"] == [{"source": "a.pdf", "page": 1}, {"source": "b.pdf", "page": 1}]


def test_without_api_key_the_prompt_is_still_shown(client, monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    upload(client)
    body = client.post("/ask", json={"query": VACATION}).json()

    assert body["status"] == "no_api_key"
    assert body["answer"] is None
    assert body["prompt_parts"][-1] == {"type": "question", "text": VACATION}
