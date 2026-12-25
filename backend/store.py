"""Single-owner SQLite repository. No sync, background imports, or fallback stores."""
import json
import os
import sqlite3
import uuid
from contextlib import closing, contextmanager
from datetime import datetime, timezone
from pathlib import Path

from .api import Problem
from .rules import rule

LIMIT = 10 * 1024 * 1024


def encode(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":"))


def now():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def conflict():
    raise Problem(409, "conflict", "记录或备份预览已变化，请刷新后重新核对。未覆盖已有内容。")


def init(path):
    Path(path).parent.mkdir(exist_ok=True, parents=True)
    with closing(sqlite3.connect(path)) as db:
        version = db.execute("PRAGMA user_version").fetchone()[0]
        if version not in (0, 1):
            raise RuntimeError("不支持此数据库版本，请保留原库")
        if not version:
            db.executescript("""
                BEGIN IMMEDIATE;
                CREATE TABLE state(id INTEGER PRIMARY KEY CHECK(id=1), settings TEXT NOT NULL,
                    settings_version INTEGER NOT NULL, meals INTEGER NOT NULL,
                    personalFoods INTEGER NOT NULL, paused INTEGER NOT NULL);
                INSERT INTO state VALUES(1,'{"dailyEnergyTarget":null}',0,0,0,0);
                CREATE TABLE meals(id TEXT PRIMARY KEY, day TEXT NOT NULL, revision INTEGER NOT NULL,
                    snapshot TEXT NOT NULL);
                CREATE INDEX by_day ON meals(day);
                CREATE TABLE personalFoods(id TEXT PRIMARY KEY, revision INTEGER NOT NULL,
                    snapshot TEXT NOT NULL);
                CREATE TABLE requests(id TEXT PRIMARY KEY, record_id TEXT NOT NULL, signature TEXT NOT NULL);
                CREATE TABLE template_requests(id TEXT PRIMARY KEY, record_id TEXT NOT NULL, signature TEXT NOT NULL);
                PRAGMA user_version=1;
                COMMIT;
            """)
        db.execute("SELECT settings_version FROM state WHERE id=1").fetchone()


@contextmanager
def session(path, *, write=False):
    # mode=rw prevents silent re-creation if the database disappears during a session.
    with closing(sqlite3.connect(Path(path).resolve().as_uri() + "?mode=rw", uri=True, timeout=5)) as db:
        db.row_factory = sqlite3.Row
        db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
        try:
            if write and db.execute("SELECT paused FROM state").fetchone()[0]:
                raise Problem(423, "paused", "已暂停写入以便备份，请保留输入。")
            yield db
            if write:
                # A committed database must remain exportable by the v1 client.
                export(db)
            db.commit()
        except BaseException:
            db.rollback()
            raise


def records(db, domain, day=None, *, start=None, end=None):
    if domain not in ("meals", "personalFoods"):
        raise ValueError
    if start is not None or end is not None:
        if domain != "meals" or day is not None or not start or not end or start > end:
            raise ValueError("invalid range")
        rows = db.execute("SELECT snapshot FROM meals WHERE day >= ? AND day <= ? ORDER BY rowid",
                          (start, end))
        return [json.loads(row[0]) for row in rows]
    where = " WHERE day=?" if day else ""
    rows = db.execute(f"SELECT snapshot FROM {domain}{where} ORDER BY rowid", (day,) if day else ())
    return [json.loads(row[0]) for row in rows]


def frequent(db, end, *, personal=False):
    from datetime import date, timedelta
    from . import catalog
    try:
        start = (date.fromisoformat(end) - timedelta(days=29)).isoformat()
    except (ValueError, OverflowError):
        raise Problem(400, "invalid_date", "日期超出可查询范围。") from None
    result = rule("frequent", dict(records=records(db, "meals", start=start, end=end),
                                  templates=records(db, "personalFoods"), end=end))
    if personal:
        return [r for r in result if "catalogId" not in r]
    with closing(catalog.connect()) as index:
        for item in result:
            if "catalogId" in item:
                ref = catalog.reference(index, item["catalogId"])
                if not ref:
                    raise Problem(503, "catalog", "目录与服务版本不一致，请重建规则。")
                item["reference"] = {k: ref[k] for k in ("name", "cut", "code", "source", "version", "url")}
    return result


def snapshot(db, domain):
    if domain == "personalFoods":
        return {"version": 1, "templates": records(db, domain)}
    settings = json.loads(db.execute("SELECT settings FROM state").fetchone()[0])
    requests = {r[0]: {"id": r[1], "signature": r[2]} for r in db.execute("SELECT * FROM requests")}
    return dict(version=1, records=records(db, domain), settings=settings, appliedRequests=requests)


def export(db):
    result = {"format": "shixu-backup", "version": 1, "exportedAt": now()}
    for domain in ("meals", "personalFoods"):
        result[domain] = encode(snapshot(db, domain))
    text = encode(result)
    if len(text.encode("utf8")) > LIMIT:
        raise Problem(413, "backup_limit", "写入后将超过旧版 10 MiB 备份上限，未保存。请先备份。")
    return text


def insert(db, domain, record):
    common = record["id"], record["revision"], encode(record)
    if domain == "meals":
        db.execute("INSERT INTO meals(id,revision,snapshot,day) VALUES(?,?,?,?)", (*common, record["input"]["date"]))
    else:
        db.execute("INSERT INTO personalFoods VALUES(?,?,?)", common)


def create(db, domain, cmd, nutrition=None):
    is_meal = domain == "meals"
    table = "requests" if is_meal else "template_requests"
    calculation = rule("meal", cmd.input)
    signature = calculation["signature"] if is_meal else rule("canonical", [cmd.name, cmd.input])
    previous = db.execute(f"SELECT * FROM {table} WHERE id=?", (cmd.requestId,)).fetchone()
    if previous:
        row = db.execute(f"SELECT snapshot FROM {domain} WHERE id=?", (previous["record_id"],)).fetchone()
        if previous["signature"] != signature or not row:
            conflict()
        return json.loads(row[0])
    from .private_food import check_input
    check_input(nutrition, cmd.input)
    stamp = now()
    item = dict(id=str(uuid.uuid4()), input=cmd.input, revision=1, createdAt=stamp, updatedAt=stamp)
    if is_meal:
        item["consumed"] = calculation["consumed"]
    else:
        item["name"] = cmd.name.strip()
        rule("personalFoods", {"version": 1, "templates": [item]})
    insert(db, domain, item)
    if is_meal:
        check_day(db, cmd.input["date"])
    db.execute(f"INSERT INTO {table} VALUES(?,?,?)", (cmd.requestId, item["id"], signature))
    return item


def check_day(db, day):
    rule("day", {"records": records(db, "meals", day), "date": day})


def change(db, domain, cmd, nutrition=None):
    row = db.execute(f"SELECT snapshot FROM {domain} WHERE id=? AND revision=?", (cmd.id, cmd.revision)).fetchone()
    if not row:
        conflict()
    if cmd.action == "remove":
        db.execute(f"DELETE FROM {domain} WHERE id=?", (cmd.id,))
        return None
    item = json.loads(row[0])
    from .private_food import check_input
    check_input(nutrition, cmd.input, item["input"])
    item.update(input=cmd.input, consumed=rule("meal", cmd.input)["consumed"],
                revision=cmd.revision + 1, updatedAt=now())
    day = cmd.input["date"]
    db.execute("UPDATE meals SET snapshot=?, revision=?, day=? WHERE id=?",
               (encode(item), item["revision"], day, cmd.id))
    check_day(db, day)
    return item


def verify_archived(domain, entries):
    # A missing catalog cannot validate imported totals. Compare immutable receipts instead.
    # Only the operator can select the already checked, paused SQLite copy.
    def archived(group):
        return any(row.get("reference") or (row.get("recipe") and archived(row["recipe"]))
                   for row in group.get("items", group.get("ingredients", [])))

    needed = [row for row in entries if archived(row["input"])]
    if not needed:
        return
    path = Path(os.environ.get("SHIXU_VERIFIED_HISTORY", ""))
    error = Problem(409, "archive", "请用旧版核验的停写副本校对历史参考，未导入。")
    if not path.is_absolute() or not path.is_file() or path.resolve().is_relative_to(Path(__file__).resolve().parents[1]):
        raise error
    with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        db.execute("PRAGMA trusted_schema=OFF")
        db.execute("BEGIN")
        if db.execute("SELECT paused FROM state WHERE id=1").fetchone() != (1,) or (
                db.execute("PRAGMA integrity_check").fetchall() != [("ok",)]):
            raise error
        for item in needed:
            row = db.execute(f"SELECT snapshot FROM {domain} WHERE id=?", (item["id"],)).fetchone()
            if not row or rule("canonical", json.loads(row[0])) != rule("canonical", item):
                raise error


def merge(db, cmd):
    domain = cmd.domain
    current = snapshot(db, domain)
    rule(domain, current)
    incoming = cmd.data
    rule(domain, incoming)
    key = "records" if domain == "meals" else "templates"
    existing = {item["id"]: item for item in current[key]}
    verify_archived(domain, (row for row in incoming[key] if row['id'] not in existing))
    for item in incoming[key]:
        previous = existing.get(item["id"])
        if previous is None:
            insert(db, domain, item)
        elif rule("canonical", previous) != rule("canonical", item):
            conflict()
    if domain == "meals":
        for rid, request in incoming["appliedRequests"].items():
            saved = current["appliedRequests"].get(rid)
            if saved is not None and saved != request:
                conflict()
            if saved is None:
                db.execute("INSERT INTO requests VALUES(?,?,?)", (rid, request["id"], request["signature"]))
        def empty(s):
            return s["dailyEnergyTarget"] is None and "personal" not in s
        if empty(current["settings"]) and not empty(incoming["settings"]):
            db.execute("UPDATE state SET settings=?,settings_version=settings_version+1", (encode(incoming["settings"]),))
    rule(domain, snapshot(db, domain))
