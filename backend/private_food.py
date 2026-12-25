"""One external, operator-supplied nutrition file. Never scan for user data."""
import argparse
import hashlib
from contextlib import closing
from dataclasses import dataclass
from datetime import date
import json
import os
from pathlib import Path
import sqlite3
import tempfile
from typing import Annotated, Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from .api import Problem
from .rules import rule

ROOT = Path(__file__).resolve().parents[1]
APP_ID = 0x53584644
Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]
Id = Annotated[str, StringConstraints(pattern=r"^cn:[a-z0-9][a-z0-9_-]{0,62}$")]
Amount = Annotated[float, Field(gt=0, allow_inf_nan=False)]
Value = Annotated[float, Field(ge=0, allow_inf_nan=False)] | Literal["trace"] | None
State = Literal["raw", "cooked"]
Skin = Literal["withSkin", "skinless", "notApplicable", "unknown"]


class Record(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Values(Record):
    energy: Value
    protein: Value
    fat: Value
    carbs: Value
    fiber: Value
    sodium: Value


class Sample(Record):
    source: Text
    version: Text
    code: Text
    conditions: Text
    basis: Literal["per100g", "per100ml", "perServing"]
    energyUnit: Literal["kJ", "kcal"]
    values: Values


class WarningEvidence(Record):
    category: Text
    status: Literal["contains", "possible"]
    source: Text


class Product(Record):
    brand: Text
    title: Text
    pack: Text
    formula: Id  # same across pack sizes, new id for a reformulation
    archived: bool = False


class Reference(Record):
    id: Id
    product: Product | None = None
    state: State
    skin: Skin
    method: Text
    sample: Sample
    notices: list[WarningEvidence] = Field(default_factory=list, max_length=16)


class Food(Record):
    id: Id
    name: Text
    terms: list[Text] = Field(default_factory=list, max_length=80)
    basis: Literal["gross", "edible", "shellOn"]
    parent: Id | None = None
    references: list[Reference] = Field(max_length=32)


class Dataset(Record):
    format: Literal["shixu-private-v1"]
    origin: Literal["CN-mainland", "synthetic"]
    permission: Text
    phonePermission: Text | None = None
    attribution: Text
    expires: Text | None
    foods: list[Food] = Field(min_length=1)


def require(ok):
    if not ok:
        raise ValueError("营养库或授权范围不符合要求")


def external(path, meals):
    raw = Path(path)
    p = raw.resolve()
    require(raw.is_absolute() and not raw.is_symlink() and not p.is_relative_to(ROOT))
    require(not any((folder / ".git").exists() for folder in p.parents))
    # Refuse both the actual record path and aliases such as hard links.
    require(p != Path(meals).resolve() and not (p.exists() and Path(meals).exists() and p.samefile(meals)))
    require(not p.exists() or (p.is_file() and p.stat().st_nlink == 1))
    return p


def check_date(expires):
    if expires is not None:
        require(date.fromisoformat(expires) >= date.today())


@dataclass(frozen=True)
class PhoneLibrary:
    path: Path


def connect(path, *, allow_expired=False):
    phone = isinstance(path, PhoneLibrary)
    if phone:
        path = path.path
    db = sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)
    try:
        db.execute("PRAGMA query_only=ON")
        db.execute("PRAGMA trusted_schema=OFF")
        require(db.execute("PRAGMA application_id").fetchone()[0] == APP_ID)
        require(db.execute("PRAGMA user_version").fetchone()[0] == 1)
        if phone or not allow_expired:
            (expires,), = db.execute("SELECT expires FROM metadata").fetchall()
            check_date(expires)
        if phone:
            # Older libraries and computer-only grants cannot be promoted by a launch flag.
            (permission,), = db.execute("SELECT phone_permission FROM metadata").fetchall()
            require(isinstance(permission, str) and permission.strip())
        return db
    except Exception:
        db.close()
        raise


def unique_object(items):
    result = dict(items)
    require(len(result) == len(items))
    return result


class IncompleteUpdate(ValueError):
    """The proposed full database does not account for existing identities."""


def import_file(file, target, meals, *, synthetic=False):
    src, dest = external(file, meals), external(target, meals)
    require(src != dest and dest.suffix == ".sqlite" and src.suffix == ".json")
    data = Dataset.model_validate(json.loads(src.read_text("utf-8-sig"), object_pairs_hook=unique_object))
    require((data.origin == "synthetic") == synthetic)
    check_date(data.expires)
    expected = rule("nutritionVocabulary", None)
    fixed = {f["id"]: f for f in expected}
    by_id = {f.id: f for f in data.foods}
    require(len(by_id) == len(data.foods))
    parents = {f.parent for f in data.foods if f.parent}
    fd, temp = tempfile.mkstemp(dir=dest.parent, suffix=".sqlite")
    os.close(fd)
    previous = None
    try:
        with closing(sqlite3.connect(temp)) as db, db:
            db.executescript(f"""
                PRAGMA application_id={APP_ID};
                PRAGMA user_version=1;
                PRAGMA foreign_keys=ON;
                BEGIN;
                CREATE TABLE metadata(origin TEXT,permission TEXT,attribution TEXT,expires TEXT,phone_permission TEXT) STRICT;
                CREATE TABLE foods(id TEXT PRIMARY KEY, name TEXT UNIQUE, basis TEXT,
                    parent TEXT REFERENCES foods(id) DEFERRABLE INITIALLY DEFERRED) STRICT;
                CREATE TABLE lookup(term TEXT, food_id TEXT REFERENCES foods(id),PRIMARY KEY(term,food_id)) STRICT;
                CREATE TABLE food_nutrition(id TEXT PRIMARY KEY,food_id TEXT REFERENCES foods(id),
                    source TEXT,version TEXT,code TEXT,payload TEXT,UNIQUE(source,version,code)) STRICT;
                CREATE INDEX by_food ON food_nutrition(food_id);
            """)
            db.execute("INSERT INTO metadata VALUES(?,?,?,?,?)",
                       (data.origin, data.permission, data.attribution, data.expires, data.phonePermission))
            for f in data.foods:
                require(f.id.startswith("cn:test-") == synthetic)
                require(f.references or f.id in parents)
                seen = {f.id}
                parent = f.parent
                while parent:
                    require(parent in by_id and parent not in seen)
                    seen.add(parent)
                    parent = by_id[parent].parent
                standard = fixed.get(f.id)
                if standard:
                    require((f.name, f.basis, f.parent) == (standard["name"], standard["basis"], standard["parent"]))
                db.execute("INSERT INTO foods VALUES(?,?,?,?)", (f.id, f.name, f.basis, f.parent))
                names = [f.name, *f.terms, *(standard["terms"] if standard else [])]
                formulas = {}
                for ref in f.references:
                    require(not ref.id.startswith("cn:range-"))
                    p = ref.product
                    if not p:
                        continue
                    require(f.basis == "edible" and ref.skin == "notApplicable")
                    # A serving needs a documented conversion before import.
                    require(ref.sample.basis in ("per100g", "per100ml"))
                    if not p.archived:
                        names.extend((p.brand, p.brand + f.name, p.title))
                        signature = (p.brand, ref.state, ref.method, ref.sample.basis,
                                     ref.sample.energyUnit, ref.sample.values, ref.notices)
                        require(formulas.setdefault(p.formula, signature) == signature)
                for term, ids in rule("nutritionTerms", names):
                    require(not ids or f.id in ids)
                    db.execute("INSERT OR IGNORE INTO lookup VALUES(?,?)", (term, f.id))
                for ref in f.references:
                    require(ref.id.startswith("cn:test-") == synthetic)
                    sample = ref.sample
                    require((ref.state == "raw") == (ref.method == "raw"))
                    require(f.basis == "edible" or sample.basis == "per100g")
                    require(isinstance(sample.values.energy, float))
                    require(all(v is None or v == "trace" or v <= 100 for v in
                                (sample.values.protein, sample.values.fat, sample.values.carbs, sample.values.fiber))
                            or sample.basis != "per100g")
                    rule("nutritionCheck", ref.model_dump())
                    db.execute("INSERT INTO food_nutrition VALUES(?,?,?,?,?,?)",
                               (ref.id, f.id, sample.source, sample.version, sample.code,
                                ref.model_dump_json(exclude={"product"} if not ref.product else set())))
            require(not db.execute("PRAGMA foreign_key_check").fetchall())
            require(db.execute("PRAGMA integrity_check").fetchall() == [("ok",)])
        with closing(connect(Path(temp))) as check:
            require(check.execute("SELECT count(*) FROM foods").fetchone()[0] == len(by_id))
        if dest.exists():
            # Never replace an unrelated file. Preserve the previous version outside the repository.
            with closing(connect(dest, allow_expired=True)) as old:
                require(old.execute("SELECT origin FROM metadata").fetchone()[0] == data.origin)
                # A replacement is a complete snapshot, never a partial import.
                old_foods = dict(old.execute("SELECT id,name FROM foods"))
                old_refs = dict(old.execute("SELECT id,food_id FROM food_nutrition"))
                new_refs = {r.id: f.id for f in data.foods for r in f.references}
                if (any(k not in by_id or by_id[k].name != name for k, name in old_foods.items())
                        or any(new_refs.get(k) != owner for k, owner in old_refs.items())):
                    raise IncompleteUpdate("缺少旧条目或稳定编号冲突，请按编号合并完整输入后重试")
                previous = dest.with_name(dest.stem + "-" + uuid4().hex + ".sqlite")
                with previous.open("xb") as file_out:
                    os.chmod(previous, 0o600)
                    file_out.write(dest.read_bytes())
                with closing(connect(previous, allow_expired=True)) as backup:
                    require(backup.execute("PRAGMA integrity_check").fetchall() == [("ok",)])
        os.replace(temp, dest)
    finally:
        Path(temp).unlink(missing_ok=True)
    return previous

class Quantity(Record):
    amount: Amount
    unit: Literal["g", "ml", "serving"]


class Leftovers(Record):
    state: State
    bone: float = Field(ge=0, allow_inf_nan=False)
    other: float = Field(ge=0, allow_inf_nan=False)


class Batch(Record):
    rawNet: Amount
    cookedNet: Amount
    waterOnly: bool
    source: Text
    version: Text


class Selection(Record):
    ref: Id
    revision: Text | None = None
    quantity: Quantity
    state: State
    method: Text
    skin: Skin
    basis: Literal["gross", "edible"] | None = None
    edibleGrams: Amount | None = None
    leftovers: Leftovers | None = None
    batch: Batch | None = None


class Query(Record):
    term: Text
    selection: Selection | None = None


def product_choices(term, info, refs, generic):
    """Keep package choices under their food. Only pool independent formulas."""
    titles = [t for r in refs for t in (r["product"]["brand"],
              r["product"]["brand"] + info["name"], r["product"]["title"])]
    keys = [k for k, _ in rule("nutritionTerms", titles)]
    specific = term in keys
    choices, groups = [], {}
    for i, r in enumerate(refs):
        if specific and term not in keys[3*i:3*i+3]:
            continue
        p, unit = r["product"], r["sample"]["basis"]
        common = dict(unit=unit, state=r["state"], skin=r["skin"], method=r["method"])
        revision = hashlib.sha256(json.dumps(r, sort_keys=True).encode()).hexdigest()
        choices.append(dict(**common, ref=r["id"], revision=revision, product=p, version=r["sample"]["version"]))
        group = (r["state"], r["method"], r["skin"], unit)
        groups.setdefault(group, {}).setdefault(p["formula"], r)
    if not specific:
        for key, formulas in groups.items():
            state, method, skin, unit = key
            if len(formulas) < 2 or any((g["state"], g["method"], g["skin"], g["unit"]) == key for g in generic):
                continue
            samples = list(formulas.values())
            revision = hashlib.sha256(json.dumps(samples, sort_keys=True).encode()).hexdigest()
            choices.append(dict(ref="cn:range-"+revision[:32], revision=revision, state=state,
                                method=method, skin=skin, unit=unit, count=len(samples), samples=samples))
    return choices, specific


def query(path, data):
    if path is None:
        return {"mode": "builtin", "candidates": []}
    q = Query.model_validate(data)
    term, owners = rule("nutritionTerms", [q.term])[0]
    with closing(connect(path)) as db:
        mode, credit = db.execute("SELECT origin,attribution FROM metadata").fetchone()
        rows = db.execute("""SELECT f.id,f.name,f.basis,f.parent,n.payload FROM lookup l
            JOIN foods f ON f.id=l.food_id LEFT JOIN food_nutrition n ON n.food_id=f.id
            WHERE l.term=? ORDER BY f.id,n.id LIMIT 65""", (term,)).fetchall()
        require(len(rows) < 65)
        candidates = []
        chosen = None
        products = {}
        for food_id, name, basis, parent, payload in rows:
            ref = json.loads(payload) if payload else None
            info = dict(food=food_id, name=name, basis=basis, parent=parent)
            if ref and ref.get("product"):
                if not ref["product"]["archived"]:
                    products.setdefault(food_id, (info, []))[1].append(ref)
                continue
            if ref:
                info.update(ref=ref["id"], state=ref["state"], skin=ref["skin"], method=ref["method"],
                            conditions=ref["sample"]["conditions"], unit=ref["sample"]["basis"])
                if q.selection and ref["id"] == q.selection.ref and q.selection.revision is None:
                    chosen = (info, ref, None)
            candidates.append(info)
        for food_id, (info, refs) in products.items():
            generic = [c for c in candidates if c["food"] == food_id]
            options, specific = product_choices(term, info, refs, generic)
            if specific:
                candidates = [c for c in candidates if c["food"] != food_id]
                if chosen and chosen[0]["food"] == food_id:
                    chosen = None
            if specific or not generic:
                candidates.append(info)
            options_public = []
            for option in options:
                samples = option.pop("samples", None)
                options_public.append(option)
                if q.selection and q.selection.ref == option["ref"] and q.selection.revision == option["revision"]:
                    ref = samples[0] if samples else next(r for r in refs if r["id"] == option["ref"])
                    chosen = (info, ref, samples)
            for c in candidates:
                if c["food"] == food_id:
                    c["options"] = options_public
        response = dict(mode=mode, candidates=candidates, ambiguous=len(candidates)>1 or len(owners)>1)
        if q.selection:
            if chosen is None:
                raise Problem(409, "selection", "当前个人库没有对应样品，请重新核对。")
            info, ref, samples = chosen
            response["preview"] = rule("nutritionPreview", dict(
                mode=mode, credit=credit, info=info, ref=ref, samples=samples, request=q.model_dump(exclude_none=True)))
        return response


def check_input(path, current, previous=None):
    """Check only new selections. Old snapshots and idempotent retries need no live sample."""
    def items(group):
        for row in group.get("items", group.get("ingredients", [])):
            yield row
            if row.get("recipe"):
                yield from items(row["recipe"])
    def frozen(row):
        return {key:row.get(key) for key in ("name","quantity","reference","localFoodMatch","label")}
    existing = {row["id"]: frozen(row) for row in items(previous)} if previous else {}
    if any(entry["reference"] for entry in existing.values()):
        raise Problem(409, "archived", "保留旧餐原值，请使用再记功能。")
    for row in items(current):
        if existing.get(row["id"]) == frozen(row):
            continue
        if row.get("reference") or row.get("localFoodMatch"):
            raise Problem(409, "catalog", "旧参考仅供历史回查，请重新核对。")
        label = row.get("label") or {}
        if "personal" in label:
            snapshot = label["personal"]
            require(isinstance(snapshot, dict) and path is not None and not row.get("reference"))
            preview = query(path, snapshot["request"]).get("preview")
            if not preview or preview["status"] != "ready" or preview["label"] != label or (
                    row["name"] != preview["name"] or row["quantity"] != preview["quantity"]):
                raise Problem(409, "nutrition", "个人营养依据或份量已变化，请重新核对。")


def main():
    parser = argparse.ArgumentParser(description="仅导入本人有权离线整理的本地 JSON。")
    parser.add_argument("file")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--confirmed-personal-use", action="store_true")
    mode.add_argument("--synthetic", action="store_true")
    args = parser.parse_args()
    try:
        from dotenv import load_dotenv
        load_dotenv(".env")
        previous = import_file(args.file, os.environ["SHIXU_NUTRITION_DB"],
                               os.environ.get("SHIXU_DB", ".shixu/data.sqlite"), synthetic=args.synthetic)
    except IncompleteUpdate:
        parser.exit(1, "导入冲突，旧条目缺失或编号归属改变。请核对完整输入，原库未切换。\n")
    except (ValueError, KeyError, OSError, sqlite3.Error, RecursionError, RuntimeError, TypeError):
        parser.exit(1, "导入失败，未切换。请核对路径、许可、版本、关联和单位。\n")
    print("校验通过，已保留旧版，请重启服务。" if previous else "校验通过，请重启服务。")


if __name__ == "__main__":
    main()
