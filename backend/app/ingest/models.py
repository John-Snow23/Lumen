from dataclasses import dataclass


@dataclass
class Chunk:
    """A single text window extracted from a document page."""

    text: str
    source: str
    page: int
    chunk_index: int
