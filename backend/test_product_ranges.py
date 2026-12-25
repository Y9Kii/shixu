"""Fabricated labels only, exercising the same import and receipt verification as the app."""
from copy import deepcopy
import tempfile
import unittest
from pathlib import Path
import json

from . import private_food as pf
from .api import Problem
from .test_private_food import synthetic, pick, entry, breakfast


class ProductTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        self.src, self.db, self.meals = [root / n for n in ("data.json", "refs.sqlite", "meals.sqlite")]
        self.data = synthetic("fiction")
        self.food = self.data["foods"][0]
        self.refs = self.food["references"]
        self.original = self.refs.pop()
        for i, energy in enumerate([200, 280, 320]):
            r = deepcopy(self.original)
            r.update(id=f"cn:test-p{i}", product=dict(brand="测试牌", title=f"虚构型号{i}",
                     formula=f"cn:test-f{i}", pack="小包装"))
            r["sample"].update(basis="per100ml", code=f"fake-{i}")
            r["sample"]["values"].update(energy=energy, protein=6-i, fat=i, carbs=2+i,
                                         fiber=["trace", 1, None][i], sodium=[0, None, "trace"][i])
            self.refs.append(r)

    def load(self):
        self.src.write_text(json.dumps(self.data), "utf8")
        pf.import_file(self.src, self.db, self.meals, synthetic=True)
        return self.lookup()

    def lookup(self, term="虚构星粒"):
        c, = pf.query(self.db, dict(term=term))["candidates"]
        return c

    def preview(self, option, unit="ml"):
        s = pick(option, revision=option["revision"], quantity=dict(unit=unit, amount=10))
        return pf.query(self.db, dict(term="虚构星粒", selection=s))["preview"]

    def test_receipt_replacement_and_stale(self):
        options = self.load()["options"]
        self.assertEqual(len(options), 4)
        self.assertEqual(len(self.lookup("测试牌")["options"]), 3)
        self.assertEqual(len(self.lookup("虚构型号1")["options"]), 1)
        estimate = self.preview(options[-1])
        snapshot = estimate["label"]["personal"]
        self.assertEqual(snapshot["notices"], [])
        choice = snapshot["productChoice"]
        self.assertEqual(choice["kind"], "estimate")
        self.assertEqual(choice["used"], "cn:test-p2")
        self.assertEqual(choice["ranges"]["fiber"], dict(count=1))
        self.assertEqual(choice["ranges"]["sodium"], dict(count=1))
        energy = choice["ranges"]["energy"]
        self.assertEqual(energy["count"], 3)
        self.assertAlmostEqual(energy["min"] * 4.184, 20)
        self.assertAlmostEqual(energy["max"] * 4.184, 32)
        self.assertAlmostEqual(snapshot["values"]["energy"] * 4.184, 32)
        self.assertAlmostEqual(snapshot["values"]["protein"], .4)
        self.assertAlmostEqual(snapshot["values"]["fat"], .2)
        self.assertAlmostEqual(snapshot["values"]["carbs"], .4)
        self.assertIsNone(snapshot["values"]["fiber"])
        self.assertEqual(snapshot["values"]["sodium"], "trace")
        actual = self.preview(options[1])
        self.assertEqual(self.preview(options[1]), actual)
        s = actual["label"]["personal"]
        self.assertEqual(s["productChoice"]["kind"], "confirmed")
        self.assertEqual(s["notices"][0]["category"], "蛋")
        self.assertAlmostEqual(s["values"]["energy"] * 4.184, 28)
        self.assertEqual(s["referenceQuantity"], snapshot["referenceQuantity"])
        for o in [options[-1], options[0]]:
            self.assertEqual(self.preview(o, "g")["status"], "pending")
        old = breakfast(entry(estimate, "item"))
        pf.check_input(self.db, old)
        tampered = deepcopy(old)
        tampered["items"][0]["label"]["personal"]["productChoice"]["ranges"]["energy"]["min"] = 0
        with self.assertRaises((ValueError, Problem)):
            pf.check_input(self.db, tampered)
        self.refs[0]["sample"]["version"] = "new"
        self.load()
        with self.assertRaises(Problem):
            pf.check_input(self.db, old)
        pf.check_input(self.db, old, old)
        pf.check_input(self.db, breakfast(entry(actual, "item")), old)

    def test_switch_to_raw_product_keeps_measured_cooked_portion(self):
        for ref in self.refs:
            ref["sample"]["basis"] = "per100g"
        batch = dict(rawNet=100, cookedNet=250, waterOnly=True, source="measured", version="1")

        def preview(selection):
            return pf.query(self.db, dict(term=self.food["name"], selection=selection))["preview"]

        group = next(o for o in self.load()["options"] if o.get("count"))
        measured = pick(group, revision=group["revision"], state="cooked", method="boiledSteamed", batch=batch)
        self.assertEqual(preview(measured)["status"], "pending")

        self.refs.append(self.original)
        generic = self.load()
        selection = pick(generic, state="cooked", method="boiledSteamed", batch=batch)
        old = breakfast(entry(preview(selection), "item"))
        option = next(o for o in generic["options"] if o["ref"] == self.refs[0]["id"])
        switched = dict(selection, ref=option["ref"], revision=option["revision"])
        for invalid in (dict(batch=dict(batch, waterOnly=False)), dict(quantity=dict(unit="g", amount=251)),
                        dict(quantity=dict(unit="ml", amount=200)), dict(basis="gross"), dict(method="fried"),
                        dict(skin="withSkin"), dict(batch=None), dict(state="raw", method="raw")):
            self.assertEqual(preview(dict(switched, **invalid))["status"], "pending")

        result = preview(switched)
        self.assertEqual(result["status"], "ready")
        self.assertEqual(result["quantity"], dict(unit="g", amount=200))
        receipt = result["label"]["personal"]
        self.assertEqual(receipt["request"]["selection"], switched)
        self.assertEqual(receipt["referenceQuantity"], dict(unit="g", amount=80))
        self.assertAlmostEqual(receipt["values"]["energy"] * 4.184, 160)
        current = breakfast(entry(result, "item"))
        pf.check_input(self.db, current, old)
        receipt["request"]["selection"]["batch"]["rawNet"] = 120
        with self.assertRaises(Problem):
            pf.check_input(self.db, current, old)

    def test_one_product_and_mixed_energy_units(self):
        first, second, _ = self.refs
        self.refs[:] = [first]
        options = self.load()["options"]
        self.assertEqual(len(options), 1)
        self.assertEqual(self.preview(options[0])["status"], "ready")
        second["sample"].update(energyUnit="kcal")
        second["sample"]["values"]["energy"] = 60
        self.refs.append(second)
        options = self.load()["options"]
        snapshot = self.preview(options[-1])["label"]["personal"]
        self.assertAlmostEqual(snapshot["values"]["energy"], 6)
        self.assertAlmostEqual(snapshot["productChoice"]["ranges"]["energy"]["min"] * 4.184, 20)
        self.assertEqual(snapshot["productChoice"]["used"], second["id"])

    def test_duplicate_pack_archived_unit_generic_and_tie(self):
        twin = deepcopy(self.refs[0])
        twin["id"] = "cn:test-twin"
        twin["product"]["pack"] = "大包装"
        twin["sample"]["code"] = "fake-pack"
        self.refs.append(twin)
        self.refs[1]["product"]["archived"] = True
        self.refs[2]["sample"]["basis"] = "per100g"
        self.assertFalse(any(o.get("count") for o in self.load()["options"]))
        self.refs[2]["sample"]["basis"] = "per100ml"
        self.refs[2]["sample"]["values"]["energy"] = 200
        self.refs.reverse()
        opt = self.load()["options"][-1]
        self.assertEqual(opt["count"], 2)
        self.assertEqual(self.preview(opt)["label"]["personal"]["productChoice"]["used"], "cn:test-p0")
        self.original["sample"]["basis"] = "per100ml"
        self.refs.append(self.original)
        c = self.load()
        self.assertEqual(c["ref"], self.original["id"])
        self.assertFalse(any(o.get("count") for o in c["options"]))
        twin["sample"]["values"]["energy"] = 500
        with self.assertRaises(ValueError):
            self.load()
