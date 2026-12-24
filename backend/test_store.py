import copy
import json
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from . import store
from .main import create_app, execute
from .maintenance import control
from .rules import rule


def meal():
    labels = dict(energy="热量", protein="蛋白质", fat="脂肪", carbs="碳水", fiber="膳食纤维")
    facts = {k: dict(label=v, unit="kJ" if k == "energy" else "g", value=None, source="unknown",
                     note="", history=[]) for k, v in labels.items()}
    facts["energy"].update(value=123.456789012345, source="manual")
    facts["protein"].update(value=0, source="manual")
    return dict(name="合成餐", date="2026-12-24", mealType="lunch", basis={"kind": "consumed"}, nutrients=facts)


class StoreTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name) / "test.sqlite"
        self.client = TestClient(create_app(self.path), base_url="http://127.0.0.1:8787")
        self.addCleanup(self.client.close)
        self.first = dict(domain="meals", action="create", requestId="first", input=meal())

    def send(self, command, status=200):
        result = self.client.post("/api/write", json=command)
        self.assertEqual(result.status_code, status, result.text[:150])
        return result.json().get("result")

    def snapshot(self):
        response = self.client.get("/api/backup").json()
        file = json.loads(response["text"])
        return {k: json.loads(file[k]) for k in ("meals", "personalFoods")}

    def test_transactions(self):
        with ThreadPoolExecutor(2) as pool:
            a, b = list(pool.map(lambda _: execute(self.path, self.first)["result"], range(2)))
        self.assertEqual(a, b)
        self.assertIsNone(a["consumed"]["fat"]["value"])
        self.assertEqual(a["consumed"]["protein"]["value"], 0)
        self.assertEqual(self.client.get("/api/meals?day=2026-12-23").json()["records"], [])
        self.assertEqual(self.client.get("/api/meals?day=2026-12-24").json()["records"], [a])
        edited = dict(self.first["input"], name="改名")
        self.send(dict(self.first, input=edited), 409)
        update = dict(action="update", domain="meals", id=a["id"], revision=1, input=edited)
        changed = self.send(update)
        self.send(update, 409)
        self.assertEqual(changed["revision"], 2)
        self.assertEqual(self.send(self.first), changed)
        self.send(dict(action="remove", id=a["id"], revision=2, domain="meals"))
        self.send(self.first, 409)
        self.assertEqual(self.snapshot()["meals"]["records"], [])

    def test_backup_budget_is_transactional(self):
        self.assertEqual(store.LIMIT, 10 * 1024 * 1024)
        self.send(self.first)
        original = self.snapshot()
        # The request is smaller than the limit but the exported file must also
        # include the complete idempotency signature. Roll back both rows.
        large = dict(meal(), rawText="x" * (store.LIMIT // 2))
        self.send(dict(self.first, input=large, requestId="large"), 413)
        self.assertEqual(original, self.snapshot())

    def test_reopen_and_rollback(self):
        self.send(self.first)
        command = dict(domain="personalFoods", action="create", name="常吃", input=meal(), requestId="food")
        item = self.send(command)
        self.assertEqual(self.send(command), item)
        self.send(dict(action="remove", id=item["id"], domain="personalFoods", revision=2), 409)
        settings = dict(domain="meals", action="settings", mode="personal", version=0, target=None,
                        effectiveDate="2026-12-24", personal={"versions": [
                            dict(origin="manual", effectiveDate="2026-12-24", manualOverrides={"energy": 1600})]})
        self.send(settings)
        self.send(settings, 409)
        self.send(dict(settings, version=1, mode="target", personal=None, target=1750, effectiveDate="2026-12-25"))
        original = self.snapshot()
        self.assertEqual(len(original["meals"]["settings"]["personal"]["versions"]), 2)
        with patch.object(store, "export", side_effect=sqlite3.OperationalError("synthetic interrupt")):
            self.send(dict(self.first, requestId="interrupted"), 503)
        self.assertEqual(self.snapshot(), original)
        target = self.path.with_name("frozen.sqlite")
        control(self.path, "freeze", target)
        self.send(dict(self.first, requestId="blocked"), 423)
        with store.session(target) as db:
            for domain, data in original.items():
                self.assertEqual(store.snapshot(db, domain), data)
        control(self.path, "resume")
        store.init(self.path)
        self.assertEqual(original, self.snapshot())
        self.send(dict(action="remove", id=item["id"], domain="personalFoods", revision=1))
        self.assertEqual(self.snapshot()["personalFoods"]["templates"], [])

    def test_restore_and_invalid_data(self):
        self.send(self.first)
        before = self.snapshot()
        cmd = dict(domain="meals", action="restore", data=before["meals"], version=1)
        self.send(cmd)
        self.assertEqual(self.snapshot(), before)
        self.send(cmd, 409)
        bad = copy.deepcopy(before["meals"])
        bad["records"][0]["consumed"]["protein"]["value"] = None
        self.send(dict(cmd, version=2, data=bad), 400)
        bad = copy.deepcopy(before["meals"])
        bad["records"][0]["input"]["name"] = "冲突"
        self.send(dict(cmd, version=2, data=bad), 409)
        bad = copy.deepcopy(before["meals"])
        bad["appliedRequests"]["first"]["signature"] = "冲突"
        self.send(dict(cmd, version=2, data=bad), 409)
        self.send(dict(self.first, input={"name": "invalid"}), 400)
        self.assertEqual(before, self.snapshot())
        rule("meals", before["meals"])
