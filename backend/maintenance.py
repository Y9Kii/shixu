"""Offline operator controls. Freeze writers before copying, fail closed on errors."""
import argparse
import sqlite3
from contextlib import closing
from pathlib import Path


def control(path, action, destination=None):
    with closing(sqlite3.connect(Path(path).resolve().as_uri() + "?mode=rw", uri=True)) as db:
        if action == "resume":
            with db:
                db.execute("UPDATE state SET paused=0")
            return
        target = Path(destination)
        with target.open("xb"):
            pass
        with db:
            db.execute("UPDATE state SET paused=1")
        with closing(sqlite3.connect(target)) as backup:
            db.backup(backup)
            if backup.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                raise RuntimeError("快照校验未通过，请保持停写并保留原库")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("database")
    parser.add_argument("action", choices=["freeze", "resume"])
    parser.add_argument("destination", nargs="?")
    args = parser.parse_args()
    if args.action == "freeze" and not args.destination:
        parser.error("freeze requires a new snapshot path")
    control(args.database, args.action, args.destination)
