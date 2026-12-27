"""Benchmark retrieval settings against eval/testset.jsonl.

    python -m app.eval.run                          # every config in eval/configs
    python -m app.eval.run baseline small-chunks    # only these
    python -m app.eval.run baseline --answers       # also ask Claude (needs a key, costs money)

Every config is indexed from scratch into a separate database, through the same
parse, chunk, embed and search code the app uses. Your own documents stay untouched.
"""

import argparse
import json
import os
import time
from pathlib import Path
from statistics import mean

import psycopg
import yaml
from dotenv import load_dotenv

from app.eval.metrics import ndcg, recall_at_k, reciprocal_rank, unique

EVAL_DB = "lumen_eval"


def use_eval_database() -> None:
    """Point the app code at an empty database of its own."""
    load_dotenv()
    base = os.environ["DATABASE_URL"].rsplit("/", 1)[0]
    with psycopg.connect(f"{base}/postgres", autocommit=True) as conn:
        conn.execute(f"DROP DATABASE IF EXISTS {EVAL_DB}")
        conn.execute(f"CREATE DATABASE {EVAL_DB}")
    os.environ["DATABASE_URL"] = f"{base}/{EVAL_DB}"


def index_documents(folder: Path, chunk_size: int, overlap: int) -> int:
    from app.embed.store import init_db, store_chunks
    from app.ingest.chunk import chunk_pages
    from app.ingest.parse import parse_pdf

    init_db()
    return sum(
        store_chunks(chunk_pages(parse_pdf(str(pdf)), pdf.name, chunk_size, overlap))
        for pdf in sorted(folder.glob("*.pdf"))
    )


def run_question(case: dict, top_k: int) -> dict:
    from app.retrieve.search import search

    start = time.perf_counter()
    hits = search(case["question"], top_k=top_k)
    seconds = time.perf_counter() - start
    ranked = unique([f"{hit['source']}#p{hit['page']}" for hit in hits])
    row = {
        "question": case["question"],
        "relevant": case["relevant_chunks"],
        "retrieved": ranked,
        "best_distance": round(hits[0]["score"], 4),
        "seconds": round(seconds, 3),
    }
    if relevant := set(case["relevant_chunks"]):
        row |= {
            "hit_at_1": recall_at_k(ranked, relevant, 1),
            "recall": recall_at_k(ranked, relevant, top_k),
            "mrr": reciprocal_rank(ranked, relevant),
            "ndcg": ndcg(ranked, relevant),
        }
    return row


def summarise(rows: list[dict], threshold: float) -> dict:
    """Average the metrics; "refused" means the threshold stopped the question."""
    answerable = [r for r in rows if r["relevant"]]
    unanswerable = [r for r in rows if not r["relevant"]]
    return {
        **{m: round(mean(r[m] for r in answerable), 3) for m in ("hit_at_1", "recall", "mrr", "ndcg")},
        "wrongly_refused": sum(r["best_distance"] > threshold for r in answerable),
        "answerable": len(answerable),
        "correctly_refused": sum(r["best_distance"] > threshold for r in unanswerable),
        "unanswerable": len(unanswerable),
        "seconds_per_search": round(mean(r["seconds"] for r in rows), 2),
    }


def threshold_sweep(rows: list[dict]) -> list[dict]:
    """How both kinds of refusal change with the threshold."""
    sweep = []
    for step in range(30, 75, 5):
        summary = summarise(rows, step / 100)
        sweep.append(
            {"threshold": step / 100}
            | {k: summary[k] for k in ("wrongly_refused", "correctly_refused")}
        )
    return sweep


def write_answers(cases: list[dict], config: dict, path: Path) -> None:
    """Save Claude's answers next to the gold answers, to be judged by a person."""
    from app.generate.generate import generate_answer

    lines = ["| # | Question | Expected | Lumen |", "| --- | --- | --- | --- |"]
    tokens = [0, 0]
    for i, case in enumerate(cases, start=1):
        result = generate_answer(case["question"], config["top_k"], config["threshold"])
        if result["status"] == "no_api_key":
            raise SystemExit("--answers needs ANTHROPIC_API_KEY in .env")
        if result["usage"]:
            tokens[0] += result["usage"]["input_tokens"]
            tokens[1] += result["usage"]["output_tokens"]
        cells = (case["question"], case["gold_answer"] or "(refuse)", result["answer"])
        lines.append(f"| {i} | " + " | ".join(" ".join(c.split()).replace("|", "\\|") for c in cells) + " |")
    lines.append(f"\nTokens: {tokens[0]} in, {tokens[1]} out")
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Answers written to {path}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    ap.add_argument("configs", nargs="*", help="names from eval/configs (default: all)")
    ap.add_argument("--eval-dir", type=Path, default=Path("../eval"))
    ap.add_argument("--documents", type=Path, default=Path("../examples"))
    ap.add_argument("--answers", action="store_true", help="also save Claude's answers")
    args = ap.parse_args()

    lines = (args.eval_dir / "testset.jsonl").read_text(encoding="utf-8").splitlines()
    cases = [json.loads(line) for line in lines if line.strip()]
    names = args.configs or sorted(p.stem for p in (args.eval_dir / "configs").glob("*.yaml"))
    results_dir = args.eval_dir / "results"
    results_dir.mkdir(exist_ok=True)

    print("| Config | Chunks | Hit@1 | Recall@k | MRR | nDCG | Wrongly refused | Correctly refused |")
    print("| --- | --- | --- | --- | --- | --- | --- | --- |")
    for name in names:
        config = yaml.safe_load((args.eval_dir / "configs" / f"{name}.yaml").read_text())
        use_eval_database()
        chunks = index_documents(args.documents, config["chunk_size"], config["overlap"])
        rows = [run_question(case, config["top_k"]) for case in cases]
        s = summarise(rows, config["threshold"])
        print(
            f"| {name} | {chunks} | {s['hit_at_1']:.2f} | {s['recall']:.2f} | {s['mrr']:.2f} "
            f"| {s['ndcg']:.2f} | {s['wrongly_refused']} of {s['answerable']} "
            f"| {s['correctly_refused']} of {s['unanswerable']} |",
            flush=True,
        )
        report = {"config": config, "chunks": chunks, "summary": s,
                  "threshold_sweep": threshold_sweep(rows), "questions": rows}
        (results_dir / f"{name}.json").write_text(
            json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        if args.answers:
            write_answers(cases, config, results_dir / f"{name}-answers.md")


if __name__ == "__main__":
    main()
