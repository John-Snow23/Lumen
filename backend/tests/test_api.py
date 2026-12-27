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
        return SimpleNamespace(content=[SimpleNamespace(type="text", text="24 Werktage (S. 1)")])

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

    assert body["answer"] == "24 Werktage (S. 1)"
    assert body["chunks"][0]["page"] == 1
    assert claude[0]["messages"][0]["content"] == body["user_prompt"]
    assert claude[0]["system"] == body["system_prompt"]


def test_question_outside_the_documents_never_reaches_the_model(client, claude):
    upload(client)
    body = client.post("/ask", json={"query": "Was kostet ein Tesla"}).json()

    assert claude == []
    assert body["user_prompt"] is None
    assert body["sources"] == []


def test_missing_api_key_is_explained(client, monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    upload(client)
    response = client.post("/ask", json={"query": VACATION})
    assert response.status_code == 503
    assert "ANTHROPIC_API_KEY" in response.json()["detail"]
