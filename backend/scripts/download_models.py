"""Explicit offline cache download utility for FileSaathi neural models."""
from __future__ import annotations

import os
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from sentence_transformers import CrossEncoder, SentenceTransformer  # noqa: E402
from transformers import PreTrainedModel  # noqa: E402

from app.core.config import settings  # noqa: E402


def main() -> int:
    os.environ.pop("HF_HUB_OFFLINE", None)
    print(f"Verified PreTrainedModel import: {PreTrainedModel.__name__}")
    print(f"Downloading / verifying embedding model: {settings.EMBEDDING_MODEL}")
    emb = SentenceTransformer(settings.EMBEDDING_MODEL, local_files_only=False)
    dim = int(emb.get_sentence_embedding_dimension() or 384)
    print(f"Ready: {settings.EMBEDDING_MODEL} (dim={dim})")

    if settings.RERANKER_ENABLED:
        print(f"Downloading / verifying CrossEncoder reranker: {settings.RERANKER_MODEL}")
        CrossEncoder(settings.RERANKER_MODEL, local_files_only=False)
        print(f"Ready: {settings.RERANKER_MODEL}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
