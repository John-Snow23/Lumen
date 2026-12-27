"""Load the example PDFs into a running Lumen backend.

Goes through the public /upload endpoint, so the examples take exactly the same
path as a user's own documents. Files that are already stored are skipped.
"""

import json
import os
import sys
import time
import urllib.request
import uuid
from pathlib import Path

API = os.getenv("LUMEN_API", "http://localhost:8000")
TIMEOUT_S = 3600  # the first upload also downloads the embedding model


def stored_sources() -> set[str]:
    with urllib.request.urlopen(f"{API}/documents", timeout=30) as res:
        return {doc["source"] for doc in json.load(res)}


def upload(pdf: Path) -> dict:
    boundary = uuid.uuid4().hex
    body = (
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="file"; filename="{pdf.name}"\r\n'
        "Content-Type: application/pdf\r\n\r\n"
    ).encode() + pdf.read_bytes() + f"\r\n--{boundary}--\r\n".encode()
    request = urllib.request.Request(
        f"{API}/upload",
        data=body,
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
    )
    with urllib.request.urlopen(request, timeout=TIMEOUT_S) as res:
        return json.load(res)


def main(folder: str) -> None:
    present = stored_sources()
    if not present:
        print("First start: downloading the embedding model (~2 GB), then indexing the examples.")
    for pdf in sorted(Path(folder).glob("*.pdf")):
        if pdf.name in present:
            print(f"{pdf.name}: already loaded")
            continue
        print(f"{pdf.name}: loading ...")
        start = time.time()
        result = upload(pdf)
        print(f"{pdf.name}: {result['chunks_stored']} chunks in {time.time() - start:.0f} s")
    print("Lumen is ready: http://localhost:3000")


if __name__ == "__main__":
    try:
        main(sys.argv[1] if len(sys.argv) > 1 else "../examples")
    except Exception as exc:  # the app is still usable without the examples
        print(f"Could not load the examples: {exc}. Upload a PDF in the UI instead.")
