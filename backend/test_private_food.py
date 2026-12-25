"""Only synthetic fixtures, in fresh directories outside the build context."""
import json
from contextlib import closing
from copy import deepcopy
from pathlib import Path
import sqlite3
import tempfile
import unittest
from uuid import uuid4

from fastapi.testclient import TestClient

from . import private_food as pf
from .main import create_app
from .maintenance import control
from .test_store import meal
from .rules import rule


def synthetic(mark):
    data = dict(format="shixu-private-v1", origin="synthetic", permission="synthetic test only",
                attribution="synthetic", expires=None, foods=[])
    for i, (name, terms, basis) in enumerate([
        ("虚构星粒", ["星星粒","TESTSTAR","虚构双名"], "edible"),
        ("虚构云翼尖", ["云尖","虚构双名"], "gross"),
        ("虚构云翼", [], "gross"),
    ]):
        sample = dict(source=mark, version="test", code=str(i).zfill(4), conditions="synthetic",
                      basis="per100g", energyUnit="kJ",
                      values=dict(energy=80, protein=2, fat=0, carbs=2, fiber="trace", sodium=10))
        ref = dict(id="cn:test-r"+str(i),state="raw",skin="withSkin" if i else "notApplicable",
                   method="raw",sample=sample,notices=[])
        if i==0:
            ref["notices"].append(dict(category="蛋",status="contains",source="synthetic"))
        data["foods"].append(dict(id="cn:test-"+str(i),name=name,terms=terms,basis=basis,
                                  parent="cn:test-2" if i==1 else None,references=[] if i==2 else [ref]))
    return data


def pick(candidate, **kw):
    s = dict(ref=candidate["ref"], state=candidate["state"], skin=candidate["skin"],
             method=candidate["method"], quantity=dict(unit="g", amount=200))
    return dict(s, **kw)


def entry(draft, key):
    return dict(id=key, kind="food", attribution="food", reference=None, manual={}, history=[],
                name=draft["name"], rawText=draft["name"], label=draft["label"], quantity=draft["quantity"])


def breakfast(*items):
    m = meal()
    for f in m["nutrients"].values():
        f.update(value=None, source="unknown")
    return dict(m, items=list(items))


class TestPrivate(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.root = Path(d.name)
        self.src, self.path, self.records = [self.root / p for p in ("fixture.json","nutrition.sqlite","records.sqlite")]
        self.marker = uuid4().hex
        self.data = synthetic(self.marker)
        self.load(self.data)

    def load(self, data):
        self.src.write_text(json.dumps(data), "utf8")
        return pf.import_file(self.src, self.path, self.records, synthetic=True)

    def client(self, enabled=True, path=None):
        app = create_app(path or self.records, nutrition=self.path if enabled else None)
        c = TestClient(app, base_url="http://127.0.0.1:8787")
        self.addCleanup(c.close)
        return c

    def query(self, c, term, **kw):
        r = c.post("/api/nutrition", json=dict(term=term, **kw))
        self.assertEqual(r.status_code, 200, r.text[:100])
        self.assertEqual(r.headers["cache-control"], "no-store")
        return r.json()

    def preview(self, c, name, **kw):
        row = self.query(c, name)["candidates"][0]
        return self.query(c, name, selection=pick(row, **kw))["preview"]

    def test_import_safety(self):
        old = self.load(self.data)
        self.assertTrue(old.exists())
        with closing(pf.connect(self.path)) as db:
            self.assertEqual(db.execute("SELECT count(*) FROM food_nutrition").fetchone()[0], 2)
            self.assertEqual(db.execute("SELECT code FROM food_nutrition WHERE id='cn:test-r0'").fetchone()[0],"0000")
            with self.assertRaises(sqlite3.OperationalError):
                db.execute("DELETE FROM lookup")
        before = self.path.read_bytes()
        for change in (
            lambda f,r,s: f.update(parent="cn:absent"),
            lambda f,r,s: f.update(parent=f["id"]),
            lambda f,r,s: f.update(id="bad-id"),
            lambda f,r,s: f.update(terms=["土豆"]),
            lambda f,r,s: s.update(code=51),
            lambda f,r,s: s.update(code="0001"),
            lambda f,r,s: s.update(basis="oz"),
            lambda f,r,s: s.update(version=""),
            lambda f,r,s: s["values"].update(protein=-1),
            lambda f,r,s: s["values"].update(sodium=float("nan")),
            lambda f,r,s: r.update(method="steamed"),
            lambda f,r,s: r.update(notices=[dict(category="unsafe",source="test",status="possible")]),
        ):
            data = deepcopy(self.data)
            f = data["foods"][0]
            ref = f["references"][0]
            change(f, ref, ref["sample"])
            with self.assertRaises((ValueError, sqlite3.Error)):
                self.load(data)
            self.assertEqual(self.path.read_bytes(), before)
        for override in [dict(origin="CN-mainland"),dict(expires="2000-01-01"),dict(permission="")]:
            with self.assertRaises(ValueError):
                self.load(dict(self.data, **override))
        for bad in [pf.ROOT / ".qa" / "test.sqlite", self.records, Path("relative.sqlite")]:
            with self.assertRaises(ValueError):
                pf.external(bad, self.records)
        self.assertFalse(self.records.exists())
        self.src.write_text('{"bad":1,"bad":2}',"utf8")
        with self.assertRaises(ValueError):
            pf.import_file(self.src,self.path,self.records,synthetic=True)
        self.assertEqual(self.path.read_bytes(),before)

    def test_names_and_evidence(self):
        c = self.client()
        terms = list(dict.fromkeys(t for f in rule("nutritionVocabulary",None) for t in [f["name"],*f["terms"]]))
        terms.extend(["葫","COURGETTE","  西 葫 芦  ","绿節瓜","半只鸡翅","栉瓜"])
        for word, (_, ids) in zip(terms, rule("nutritionTerms",terms), strict=True):
            result = self.query(c,word)
            self.assertEqual(result["mode"],"synthetic")
            self.assertEqual(result["candidates"],[])
            self.assertNotIn(self.marker,json.dumps(result))
        self.assertTrue(self.query(c,"虚构双名")["ambiguous"])
        self.assertEqual(self.query(c,"teststar")["candidates"],self.query(c,"星星粒")["candidates"])
        self.assertEqual(self.query(c,"云尖")["candidates"][0]["parent"],"cn:test-2")
        self.assertEqual(self.query(c,"牛肉")["candidates"],[])
        self.assertNotIn("ref",self.query(c,"虚构云翼")["candidates"][0])
        self.assertEqual(self.preview(c,"虚构云翼尖")["status"],"pending")
        self.assertEqual(self.preview(c,"虚构云翼尖",skin="skinless",basis="edible")["status"],"pending")
        self.assertEqual(self.preview(c,"虚构云翼尖",leftovers=dict(state="cooked",bone=52,other=8))["status"],"pending")
        self.assertEqual(self.preview(c,"虚构云翼尖",basis="edible",leftovers=dict(state="raw",bone=52,other=8))
                         ["label"]["personal"]["referenceQuantity"]["amount"],200)
        row = self.preview(c,"虚构星粒")["label"]["personal"]
        self.assertEqual(row["source"],self.marker)
        self.assertEqual(row["values"]["sodium"],20)
        self.assertEqual(row["values"]["fiber"],"trace")
        self.assertAlmostEqual(row["values"]["energy"],160/4.184)
        self.assertEqual(self.preview(c,"虚构星粒",edibleGrams=100)["label"]["personal"]["notices"][0]["category"],"蛋")
        self.assertEqual(c.get("/api/nutrition").status_code,405)
        self.assertEqual(c.post("/api/nutrition",json=[{"term":"虚构星粒"}]).status_code,400)
        self.assertEqual(self.query(self.client(False),"虚构星粒")["mode"],"builtin")

    def test_empty_and_archived(self):
        from unittest.mock import patch
        from . import catalog
        from .store import init, session, insert
        with closing(catalog.connect()) as db:
            for table in ("foods", "lookup", "food_conversion", "food_nutrition"):
                self.assertEqual(db.execute(f"SELECT count(*) FROM {table}").fetchone()[0],0)
        old_file=self.root/"archive.sqlite"
        init(old_file)
        old=entry(dict(name="虚构云片",quantity=dict(unit="g",amount=100),label=None),"one")
        old["reference"]=dict(catalogId="srlegacy:"+"00000",preparationConfirmed=True,
                              portionConfirmed=True,gramsPerUnit=None)
        original=breakfast(old)
        stamp="2026-12-25T00:00:00Z"
        consumed=rule("meal",original)["consumed"]
        consumed["energy"].update(value=80,source="estimate",note="synthetic history")
        receipt=dict(id="archived",input=original,consumed=consumed,revision=1,createdAt=stamp,updatedAt=stamp)
        with session(old_file,write=True) as db:
            insert(db,"meals",receipt)
        c=self.client(False)
        archived=dict(records=[receipt],settings=dict(dailyEnergyTarget=None),appliedRequests={},version=1)
        command=dict(domain="meals",action="restore",data=archived,version=0)
        frozen=self.root/"proof.sqlite"
        control(old_file,"freeze",frozen)
        with patch.dict("os.environ",{"SHIXU_VERIFIED_HISTORY":str(frozen)}):
            bad=deepcopy(command)
            bad["data"]["records"][0]["consumed"]["energy"]["value"]=0
            self.assertEqual(c.post("/api/write",json=bad).status_code,409)
            self.assertEqual(c.get("/api/meals").json()["records"],[])
            self.assertEqual(c.post("/api/write",json=command).status_code,200)
        self.assertEqual(c.post("/api/write",json=dict(domain="meals",action="update",
            input=original,id="archived",revision=1)).status_code,409)
        self.assertEqual(c.get("/api/meals").json()["records"],[receipt])

    def test_dimensions_and_expiry(self):
        f=self.data["foods"][0]
        ref=f["references"][0]
        ref.update(state="cooked",method="steamed")
        ref["sample"]["values"]["protein"]=None
        self.load(self.data)
        c=self.client()
        cooked=self.preview(c,"虚构星粒",batch=dict(rawNet=100,cookedNet=250,waterOnly=True,
                                              source="measured",version="test"))
        p=cooked["label"]["personal"]
        self.assertEqual(p["referenceQuantity"]["amount"],200)
        self.assertIsNone(p["values"]["protein"])
        self.assertNotIn("protein",cooked["label"]["nutrients"])
        self.assertEqual(self.preview(c,"虚构星粒",quantity=dict(unit="ml",amount=200))["status"],"pending")
        for basis,unit in [("per100ml","ml"),("perServing","serving")]:
            ref["sample"]["basis"]=basis
            self.load(self.data)
            self.assertEqual(self.preview(c,"虚构星粒")["status"],"pending")
            self.assertEqual(self.preview(c,"虚构星粒",quantity=dict(unit=unit,amount=1))["status"],"ready")
        with closing(sqlite3.connect(self.path)) as db,db:
            db.execute("UPDATE metadata SET expires='2000-01-01'")
        self.assertEqual(c.post("/api/nutrition",json=dict(term="虚构星粒")).status_code,400)
        with self.assertRaises(RuntimeError):
            self.client()

    def test_switch_and_rollback(self):
        old = self.client(False)
        def save(c,token,m,status=200):
            r=c.post("/api/write",json=dict(domain="meals",action="create",requestId=token,input=m))
            self.assertEqual(r.status_code,status,r.text[:100])
            return r.json().get("result")
        def windows(c):
            v=c.get("/api/meals").json()
            return [rule("window",dict(v,end="2026-12-25",days=d)) for d in (7,30)]
        base=entry(dict(name="虚构云翼",quantity=dict(unit="g",amount=200),label=None),"old")
        original=breakfast(base)
        first=save(old,"old",original)
        before=windows(old)
        copy=self.root/"switch.sqlite"
        control(self.records,"freeze",copy)
        control(copy,"resume")
        c=self.client(True,copy)
        self.assertEqual(windows(c),before)
        self.assertEqual(save(c,"old",original),first)
        archived=deepcopy(original)
        archived["items"][0]["reference"]=dict(catalogId="srlegacy:"+"00000",
            preparationConfirmed=True,portionConfirmed=True,gramsPerUnit=None)
        save(c,"new-old",archived,409)
        save(self.client(False,copy),"old-id",archived,409)
        save(old,"frozen",archived,423)
        meat=self.preview(c,"虚构云翼尖",leftovers=dict(bone=52,other=8,state="raw"))
        rice=self.preview(c,"虚构星粒",state="cooked",method="steamed",batch=dict(
            rawNet=100,cookedNet=250,waterOnly=True,source="measured",version="test"))
        new=breakfast(entry(meat,"meat"),entry(rice,"rice"))
        self.assertEqual([x["label"]["personal"]["referenceQuantity"]["amount"] for x in new["items"]],[140,80])
        second=save(c,"new",new)
        self.assertAlmostEqual(second["consumed"]["energy"]["value"],176/4.184)
        self.assertEqual(save(c,"new",new),second)
        altered=deepcopy(new)
        altered["items"][0]["label"]["nutrients"]["energy"]["value"]=0
        save(c,"bad",altered,400)
        altered=deepcopy(new)
        altered["items"][0]["label"]["personal"]["source"]="mismatch"
        save(c,"provenance",altered,409)
        self.assertEqual(self.client(True,copy).get("/api/meals").json()["records"],[first,second])
        after=windows(c)
        latest=self.root/"rollback.sqlite"
        control(copy,"freeze",latest)
        control(latest,"resume")
        restored=self.client(False,latest)
        self.assertEqual(restored.get("/api/meals").json()["records"],[first,second])
        self.assertEqual(windows(restored),after)
        self.assertEqual(save(restored,"new",new),second)
        exported=json.loads(restored.get("/api/backup").json()["text"])
        self.assertEqual(json.loads(exported["meals"])["records"],[first,second])
        self.assertEqual(old.get("/api/meals").json()["records"],[first])
