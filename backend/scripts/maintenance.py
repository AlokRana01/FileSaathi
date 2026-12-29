"""FileSaathi backup, restore, index rebuild, and job recovery CLI."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.db.session import SessionLocal, init_db  # noqa: E402
from app.services.ingestion.pipeline import recover_stuck_jobs  # noqa: E402
from app.services.maintenance.backup_restore import (  # noqa: E402
    create_backup,
    rebuild_indexes,
    restore_backup,
    verify_backup,
)


def main() -> int:
    parser = argparse.ArgumentParser(description="FileSaathi Operations & Recovery CLI")
    sub = parser.add_subparsers(dest="cmd", required=True)

    bk = sub.add_parser("backup", help="Create checksum-verified workspace backup")
    bk.add_argument("--label", default="manual")

    vf = sub.add_parser("verify", help="Verify backup ZIP and SHA-256 checksums")
    vf.add_argument("path")

    rs = sub.add_parser("restore", help="Verify and restore a workspace backup")
    rs.add_argument("path")

    sub.add_parser("rebuild-indexes", help="Rebuild Qdrant & BM25 indexes from DB chunks")

    rj = sub.add_parser("recover-jobs", help="Recover stuck pending/processing jobs")
    rj.add_argument("--max-age", type=int, default=0)
    rj.add_argument("--run", action="store_true")

    args = parser.parse_args()
    init_db()

    if args.cmd == "backup":
        print(json.dumps(create_backup(label=args.label), indent=2))
    elif args.cmd == "verify":
        print(json.dumps(verify_backup(Path(args.path)), indent=2))
    elif args.cmd == "restore":
        print(json.dumps(restore_backup(Path(args.path)), indent=2))
    elif args.cmd == "rebuild-indexes":
        with SessionLocal() as db:
            print(json.dumps(rebuild_indexes(db), indent=2))
    elif args.cmd == "recover-jobs":
        print(json.dumps(recover_stuck_jobs(max_age_seconds=args.max_age, re_run_sync=args.run), indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
