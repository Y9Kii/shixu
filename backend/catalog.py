"""Read the replaceable, public ingredient index. Never open a personal database."""
import json
import sqlite3
from contextlib import closing
from pathlib import Path

from .rules import rule

INDEX = Path(__file__).with_name("food-index.sqlite")
DETAIL = """SELECT f.id, f.name, f.cut, f.weighing, f.category, n.catalog_id, n.original_name,
 n.reference_id, n.state, n.skin, n.preparation, n.basis, n.unit, n.nutrients,
 n.source, n.version, n.code, n.url, n.catalog_version
 FROM foods f LEFT JOIN food_nutrition n ON n.food_id=f.id"""


def connect():
    db = sqlite3.connect(INDEX.resolve().as_uri() + "?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    return db


def reference(db, catalog_id):
    row = db.execute(DETAIL + " WHERE n.catalog_id=?", (catalog_id,)).fetchone()
    return dict(row) if row else None


def lookup(text):
    query = rule("identifyFood", text)
    focus = query.get("identity")
    if focus:
        # A source alias may belong to several more specific identities.
        sql = DETAIL + """ WHERE f.id=? OR EXISTS (SELECT 1 FROM lookup l
            WHERE l.term=? AND l.food_id=f.id AND l.catalog_id=n.catalog_id)"""
        params = (focus["id"], text.strip())
    else:
        sql = DETAIL + """ JOIN lookup l ON l.food_id=f.id
              AND (l.catalog_id IS NULL OR l.catalog_id=n.catalog_id) WHERE l.term=?"""
        params = (text.strip(),)
    groups = {}
    with closing(connect()) as db:
        for record in db.execute(sql + " ORDER BY f.id,n.catalog_id", params):
            row = dict(record)
            head = {key: row.pop(key) for key in ("id", "name", "cut", "weighing", "category")}
            group = groups.setdefault(head["id"], {**head, "references": []})
            if not row["catalog_id"] or focus and any(query[key] and row[attr] != expected for key, attr, expected in (
                ("raw", "state", "raw"), ("cooked", "state", "cooked"),
                ("withSkin", "skin", "withSkin"), ("skinless", "skin", "skinless"),
            )):
                continue
            if focus and query.get("method") and row["preparation"] != query["method"]:
                continue
            row["nutrients"] = json.loads(row["nutrients"])
            row["conversions"] = [dict(c) for c in db.execute(
                "SELECT * FROM food_conversion WHERE reference_id=?", (row["reference_id"],))]
            group["references"].append(row)
    for group in groups.values():
        group["basis"] = "edible" if query["edible"] else "gross" if query["gross"] else group["weighing"]
        if not group["references"] or query["edible"] and query["gross"]:
            group["notice"] = "缺少匹配的参考或口径冲突，请确认或手填"
        elif group["basis"] != "edible":
            group["notice"] = "请确认部位、生熟、皮和可食重量"
        elif len(group["references"]) != 1:
            group["notice"] = "请确认具体样品"
    return list(groups.values())


if __name__ == "__main__":
    import sys
    for term in sys.argv[1:]:
        print(json.dumps(lookup(term), ensure_ascii=False))
