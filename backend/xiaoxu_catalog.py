"""Local-only search hints and structured lookup. No model-controlled SQL."""
from __future__ import annotations

import sqlite3
import weakref
from collections import defaultdict

from .xiaoxu_retrieval import _snapshot

DOMAINS = ("食物成分", "份量换算", "家庭生活", "营养运动", "标准安全", "应用说明")


class Catalog:
    def __init__(self, rows, measurements, hints):
        self.rows = _snapshot(rows)
        self.hints = {}
        self.groups = defaultdict(set)
        self.parents = defaultdict(list)
        self.sections = {}
        if not isinstance(hints, dict) or hints.keys() - self.rows.keys():
            raise ValueError("Invalid search metadata")
        self.db = sqlite3.connect(":memory:", check_same_thread=False)
        self.close = weakref.finalize(self, self.db.close)
        self.db.execute("CREATE TABLE sample (id TEXT, subject TEXT, field TEXT, PRIMARY KEY(id, field))")
        for key, row in self.rows.items():
            hint = hints.get(key, {})
            if not isinstance(hint, dict) or set(hint) - {"domain", "context", "parent"}:
                raise ValueError("Invalid search metadata")
            if not all(isinstance(s, str) and s.isprintable() and len(s) <= 240 for s in hint.values()):
                raise ValueError("Invalid search metadata")
            sample = measurements.get(key)
            domain = hint.get("domain", "食物成分" if sample else "家庭生活")
            if row["title"] == "食序使用说明":
                if hint.get("domain") == "份量换算":
                    self.groups["份量换算"].add(key)
                domain = "应用说明"
            if domain not in DOMAINS:
                raise ValueError("Unknown evidence domain")
            self.groups[domain].add(key)
            if sample:
                self.db.executemany("INSERT INTO sample VALUES (?,?,?)",
                                    [(key, sample["subject"], f) for f in set(sample["fields"])])
                if "份量参考" in sample["fields"]:
                    self.groups["份量换算"].add(key)
            if hint.get("context"):
                self.hints[key] = hint["context"]
            if hint.get("parent") and "text" in row:
                # Neighbours never cross a source, edition or intended audience.
                section = (row["title"], row["version"], row["audience"], hint["parent"])
                self.sections[key] = section
                self.parents[section].append(key)
        self.db.execute("CREATE INDEX subjects ON sample(subject)")
        self.db.commit()
        self.db.execute("PRAGMA query_only=ON")

    def lookup(self, foods, fields):
        ids = []
        for food in foods:
            rows = self.db.execute(
                "SELECT id, subject, field FROM sample WHERE subject=?", (food,)).fetchall()
            if not rows:
                rows = self.db.execute(
                    "SELECT id, subject, field FROM sample WHERE instr(subject, ?) > 0", (food,))
            by_id = defaultdict(set)
            for key, subject, column in rows:
                by_id[(subject, key)].add(column)
            ranked = sorted(by_id, key=lambda x: (-len(by_id[x].intersection(fields)), x[0] != food,
                                                   len(x[0]), x[1]))
            ids.append([k for _, k in ranked[:3]])
        return list(dict.fromkeys(lane[i] for i in range(3) for lane in ids if i < len(lane)))

    def adjacent(self, key):
        if key in self.sections:
            nodes = self.parents[self.sections[key]]
            i = nodes.index(key)
            return nodes[max(0, i - 1):i] + nodes[i + 1:i + 2]
        return []
