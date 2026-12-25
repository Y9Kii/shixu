"""Exercise the existing application using temporary synthetic files only."""
from argparse import Namespace
from contextlib import closing
from copy import deepcopy
from ipaddress import IPv4Address
import json
from pathlib import Path
import secrets
import sqlite3
import tempfile
import unittest

from fastapi.testclient import TestClient

from . import private_food as pf
from .__main__ import protect_lan, validate_access
from .main import create_app
from .test_private_food import synthetic, pick, breakfast, entry


class PhoneAccess(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.src, self.db, self.meals = [Path(temp.name) / n for n in ("sample.json", "sample.sqlite", "meals.sqlite")]
        self.data = synthetic(secrets.token_hex(16))
        self.password = secrets.token_urlsafe(24)
        self.origin = "https://192.168.10.11:5173"
        self.data["phonePermission"] = "synthetic testing only"
        self.load(self.data)

    def load(self, data):
        self.src.write_text(json.dumps(data), "utf8")
        return pf.import_file(self.src, self.db, self.meals, synthetic=True)

    def app(self):
        app = create_app(self.meals, nutrition=self.db, phone=True, allowed=[self.origin])
        protect_lan(app, self.origin, self.password, self.db)
        return app

    def test_explicit_access(self):
        args = Namespace(web=True, cert="test", key="test", allow_phone_nutrition=False)
        host = IPv4Address("192.168.10.11")
        validate_access(args, IPv4Address("127.0.0.1"), "", self.db)
        with self.assertRaises(ValueError):
            validate_access(args, host, self.password, self.db)
        args.allow_phone_nutrition = True
        validate_access(args, host, self.password, self.db)
        for ip in ["127.0.0.1", "0.0.0.0", "169.254.1.1", "192.0.2.1", "224.0.0.1"]:
            with self.assertRaises(ValueError):
                validate_access(args, IPv4Address(ip), self.password, self.db)
        for key in ["web", "cert", "key"]:
            with self.assertRaises(ValueError):
                validate_access(Namespace(**{**vars(args), key: None}), host, self.password, self.db)
        with self.assertRaises(ValueError):
            validate_access(args, host, "short", self.db)
        with self.assertRaises(ValueError):
            validate_access(args, host, self.password, None)
        self.data.pop("phonePermission")
        self.load(self.data)
        with self.assertRaises(RuntimeError):
            self.app()
        with closing(sqlite3.connect(self.db)) as db, db:
            db.execute("ALTER TABLE metadata DROP COLUMN phone_permission")
        with self.assertRaises(RuntimeError):
            self.app()
        self.assertFalse(self.meals.exists())
        create_app(self.meals, nutrition=self.db)

    def test_authorization_and_backup(self):
        with TestClient(self.app(), base_url=self.origin) as c:
            headers = {"origin":self.origin}
            for path in ["/api/meals", "/api/backup", "/api/personal-foods", "/"]:
                self.assertEqual(c.get(path).status_code, 401)
                self.assertEqual(c.get(path, auth=("shixu","wrong")).status_code, 401)
            self.assertEqual(c.post("/api/nutrition",headers=headers,json={}).status_code,401)
            c.auth = ("shixu", self.password)
            for bad in [{"host":"localhost:5173"}, {"origin":"https://other.invalid"}, {"sec-fetch-site":"cross-site"}]:
                self.assertEqual(c.get("/api/backup",headers=bad).status_code,403)
                self.assertEqual(c.post("/api/nutrition",json={},headers={**headers,**bad}).status_code,403)
            self.assertEqual(c.post("/api/nutrition",json={}).status_code,403)
            self.assertEqual(c.get("http://192.168.10.11:5173/api/backup").status_code,403)
            self.assertEqual(c.get("/sample.sqlite").status_code,404)
            def post(**params):
                return c.post("/api/nutrition",headers=headers,json=params)
            self.assertEqual(post(term="*").json()["candidates"],[])
            result=post(term="teststar")
            self.assertEqual(result.headers["cache-control"],"no-store")
            self.assertNotIn("values",result.text)
            selection=pick(result.json()["candidates"][0])
            draft=post(term="teststar",selection=selection).json()["preview"]
            command=dict(action="create",domain="meals",requestId="synthetic",input=breakfast(entry(draft,"test")))
            self.assertEqual(c.post("/api/write",headers=headers,json=command).status_code,200)
            result=c.get("/api/backup")
            self.assertEqual(result.status_code,200)
            self.assertEqual(result.headers["cache-control"],"no-store")
            backup=result.json()["text"]
            self.assertIn("cn:test-r0",backup)
            for secret in ("cn:test-r1","cn:test-2","phonePermission","synthetic testing only","food_nutrition"):
                self.assertNotIn(secret,backup)
            with closing(sqlite3.connect(self.db)) as db, db:
                db.execute("UPDATE metadata SET expires='2000-01-01'")
            self.assertEqual(post(term="teststar").status_code,403)
            self.assertEqual(c.get("/api/backup").status_code,403)
            self.data.pop("phonePermission")
            self.load(self.data)
            self.assertEqual(post(term="teststar").status_code,403)
        with TestClient(create_app(self.meals),base_url="http://127.0.0.1:8787") as c:
            self.assertEqual(len(c.get("/api/meals").json()["records"]),1)
            self.assertEqual(c.post("/api/nutrition",json={"term":"teststar"}).json()["mode"],"builtin")

    def test_replace_is_complete(self):
        self.load(self.data)
        before=self.db.read_bytes()
        for change in ("omit", "reuse", "duplicate"):
            data=deepcopy(self.data)
            if change=="omit":
                data["foods"]=data["foods"][:1]
            elif change=="reuse":
                a,b=data["foods"][:2]
                a["references"],b["references"]=b["references"],a["references"]
            else:
                data["foods"].append(data["foods"][0])
            with self.assertRaises(ValueError):
                self.load(data)
            self.assertEqual(self.db.read_bytes(),before)
        with closing(pf.connect(self.db)) as db:
            self.assertEqual(db.execute("PRAGMA foreign_key_check").fetchall(),[])
            self.assertEqual(db.execute("SELECT COUNT(*) FROM food_nutrition").fetchone()[0],2)
