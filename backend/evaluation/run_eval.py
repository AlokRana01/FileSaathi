from __future__ import annotations

import argparse
import json
import shutil
import tempfile
import time
from pathlib import Path
from typing import Any, Dict, List

from app.core.config import settings
from app.db.session import init_db
from app.services.ingestion.chunker import chunk_extracted_document
from app.services.ingestion.extractors import extract_document
from app.services.llm.citation_verifier import synthesize_extractive_answer, verify_and_bind_citations
from app.services.llm.prompts import INSUFFICIENT_EVIDENCE_MSG
from app.services.rag.bm25_store import bm25_store
from app.services.rag.embeddings import embedding_service
from app.services.rag.reranker import reranker_service
from app.services.rag.retriever import hybrid_retriever
from app.services.rag.vector_store import vector_store


def run_evaluation(force_fallback: bool = False) -> Dict[str, Any]:
    tmp = Path(tempfile.mkdtemp(prefix="filesaathi_eval_"))
    orig_data = settings.DATA_DIR
    orig_fallback = settings.EMBEDDING_FALLBACK_HASH
    orig_bm25_path = bm25_store._index_path
    orig_qdrant_client = vector_store._client

    try:
        settings.DATA_DIR = str(tmp)
        embedding_service.reset()
        reranker_service.reset()
        if force_fallback:
            settings.EMBEDDING_FALLBACK_HASH = True
            embedding_service._init_attempted = True
            embedding_service._using_fallback = True
            reranker_service._init_attempted = True
            reranker_service._using_fallback = True

        bm25_store._index_path = settings.bm25_dir / "bm25_chunks.json"
        bm25_store._records = {}
        bm25_store._tokens_by_id = {}
        bm25_store._token_sets_by_id = {}
        bm25_store._bm25_cache.clear()
        bm25_store._loaded = False
        vector_store._client = None
        init_db()

        dataset_dir = Path(__file__).resolve().parent / "dataset"
        questions = json.loads((dataset_dir / "eval_questions.json").read_text(encoding="utf-8"))

        sample_files = [
            ("eval-doc-1", dataset_dir / "novagrid_overview.md", "md"),
            ("eval-doc-2", dataset_dir / "novagrid_sales.csv", "csv"),
            ("eval-doc-3", dataset_dir / "novagrid_audit_memo.md", "md"),
        ]

        ingest_t0 = time.perf_counter()
        doc_ids: List[str] = []
        for idx_doc, (doc_id, path, ftype) in enumerate(sample_files, start=1):
            doc_ids.append(doc_id)
            extracted = extract_document(path, ftype)
            chunks = chunk_extracted_document(
                extracted, strategy="structure_aware", chunk_size=500, chunk_overlap=80
            )
            recs = [
                {
                    "id": f"00000000-0000-0000-000{idx_doc}-{ch.chunk_index:012d}",
                    "chunk_index": ch.chunk_index,
                    "text": ch.text,
                    "page_number": ch.page_number,
                    "slide_number": ch.slide_number,
                    "sheet_name": ch.sheet_name,
                    "row_range": ch.row_range,
                    "section_heading": ch.section_heading,
                    "char_start": ch.char_start,
                    "char_end": ch.char_end,
                }
                for ch in chunks
            ]
            vecs = embedding_service.embed_texts([r["text"] for r in recs])
            vector_store.upsert_chunks(doc_id, path.name, ftype, recs, vecs)
            bm25_store.upsert_document_chunks(doc_id, path.name, ftype, recs)
        ingest_ms = round((time.perf_counter() - ingest_t0) * 1000, 2)

        precision_hits: List[float] = []
        recall_hits: List[float] = []
        mrr_scores: List[float] = []
        citation_correct = 0
        citation_total = 0
        faithfulness_scores: List[float] = []
        answer_relevance_scores: List[float] = []
        unsupported_failures = 0
        unanswerable_total = 0
        latencies_ms: List[float] = []

        details = []
        for item in questions:
            t0 = time.perf_counter()
            res = hybrid_retriever.retrieve(query=item["question"], document_ids=doc_ids, top_k=4)
            raw_ans = synthesize_extractive_answer(item["question"], res.chunks)
            ver = verify_and_bind_citations(raw_ans, res.chunks)
            lat = round((time.perf_counter() - t0) * 1000, 2)
            latencies_ms.append(lat)

            if item["answerable"]:
                expected_docs = set(item.get("expected_docs") or ([item["expected_doc"]] if item.get("expected_doc") else []))
                matching_chunks = [c for c in res.chunks if c["filename"] in expected_docs]
                precision_hits.append(len(matching_chunks) / max(len(res.chunks), 1))

                rr = 0.0
                for rank, ch in enumerate(res.chunks, start=1):
                    if ch["filename"] in expected_docs:
                        rr = 1.0 / rank
                        break
                mrr_scores.append(rr)

                joined_retrieved = " ".join(c["text"] for c in res.chunks).lower()
                kw_found = [kw for kw in item["expected_keywords"] if kw.lower() in joined_retrieved]
                recall_hits.append(len(kw_found) / max(len(item["expected_keywords"]), 1))

                ans_lower = ver.cleaned_answer.lower()
                ans_kw = [kw for kw in item["expected_keywords"] if kw.lower() in ans_lower]
                answer_relevance_scores.append(len(ans_kw) / max(len(item["expected_keywords"]), 1))

                if ver.citations:
                    citation_total += len(ver.citations)
                    citation_correct += sum(1 for c in ver.citations if c.filename in expected_docs and c.verified)
                faithfulness_scores.append(float(ver.summary.get("avg_grounding_overlap", 0.0)))
            else:
                unanswerable_total += 1
                if INSUFFICIENT_EVIDENCE_MSG.lower() not in ver.cleaned_answer.lower():
                    unsupported_failures += 1

            details.append(
                {
                    "id": item["id"],
                    "category": item.get("category", "general"),
                    "answerable": item["answerable"],
                    "latency_ms": lat,
                    "citations": [c.citation_label for c in ver.citations],
                    "grounded": ver.summary.get("grounded"),
                }
            )

        return {
            "question_count": len(questions),
            "embedding_model": embedding_service.active_model_id,
            "embedding_fallback": embedding_service.is_fallback,
            "reranker_model": reranker_service.active_model_id,
            "reranker_fallback": reranker_service.is_fallback,
            "ingestion_latency_ms": ingest_ms,
            "avg_query_latency_ms": round(sum(latencies_ms) / max(len(latencies_ms), 1), 2),
            "retrieval_precision_at_k": round(sum(precision_hits) / max(len(precision_hits), 1), 3),
            "retrieval_recall": round(sum(recall_hits) / max(len(recall_hits), 1), 3),
            "mrr": round(sum(mrr_scores) / max(len(mrr_scores), 1), 3),
            "citation_correctness": round(citation_correct / max(citation_total, 1), 3),
            "answer_keyword_relevance": round(sum(answer_relevance_scores) / max(len(answer_relevance_scores), 1), 3),
            "faithfulness_overlap": round(sum(faithfulness_scores) / max(len(faithfulness_scores), 1), 3),
            "unsupported_answer_rate": round(unsupported_failures / max(unanswerable_total, 1), 3),
            "details": details,
        }
    finally:
        settings.DATA_DIR = orig_data
        settings.EMBEDDING_FALLBACK_HASH = orig_fallback
        bm25_store._index_path = orig_bm25_path
        vector_store._client = orig_qdrant_client
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--compare", action="store_true", help="Run both neural and hash-fallback evaluations.")
    args = parser.parse_args()
    if args.compare:
        print(
            json.dumps(
                {
                    "neural": run_evaluation(force_fallback=False),
                    "fallback": run_evaluation(force_fallback=True),
                },
                indent=2,
            )
        )
    else:
        print(json.dumps(run_evaluation(force_fallback=False), indent=2))
