import sqlite3
import tempfile
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

from .main import create_app
from .rules import rule
from .test_store import meal


class WindowTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name) / "range.sqlite"
        self.client = TestClient(create_app(self.path), base_url="http://127.0.0.1:8787")
        self.addCleanup(self.client.close)

    def send(self, **cmd):
        r = self.client.post("/api/write", json=dict(cmd, domain="meals"))
        self.assertEqual(r.status_code, 200, r.text[:200])
        return r.json()["result"]

    def add(self, date, value, partial=False):
        data = dict(meal(), date=date)
        data["nutrients"]["energy"].update(unit="kcal", value=value, source="estimate" if partial else "manual",
                                            coverage="partial" if partial else "complete")
        return self.send(action="create", requestId=date, input=data)

    def get(self, query=""):
        r = self.client.get("/api/meals" + query)
        self.assertEqual(r.status_code, 200)
        return r.json()

    def test_strict_dates(self):
        for query in ("start=2026-01-01", "end=2026-01-01", "day=2026-02-29", "day=20261201",
                      "start=2026-01-03&end=2026-01-02", "start=&end=", "day=",
                      "day=2026-01-01&start=2026-01-01&end=2026-01-01", "day=2026-01-01&day=2026-01-02",
                      "start=2026-01-01&end=2026-02-30", "day=2026-12-01%27%20OR%201"):
            self.assertEqual(self.client.get("/api/meals?" + query).status_code, 400, query)
        self.assertEqual(self.get("?start=2024-02-29&end=2024-02-29")["records"], [])
        db = sqlite3.connect(self.path)
        self.addCleanup(db.close)
        plan = db.execute("EXPLAIN QUERY PLAN SELECT snapshot FROM meals WHERE day>=? AND day<=? ORDER BY rowid",
                          ("2026-12-01", "2026-12-07")).fetchall()
        self.assertIn("by_day", str(plan))

    def test_rolling(self):
        end = "2027-01-02"

        def report(days):
            start = "2026-12-27" if days == 7 else "2026-12-04"
            snapshot = self.get(f"?start={start}&end={end}")
            result = rule("window", dict(snapshot, end=end, days=days))
            self.assertEqual(result["start"], start)
            for day in result["daily"]:
                records = self.get("?day=" + day["date"])["records"]
                self.assertEqual(rule("day", {"records": records, "date": day["date"]}), day["summary"])
            return result

        self.assertIsNone(report(7)["totals"]["energy"]["average"])
        self.send(action="settings", mode="personal", version=0, target=None, effectiveDate="2026-12-01",
                  personal={"versions": [dict(origin="manual", effectiveDate=d, manualOverrides={"energy": v})
                                         for d, v in [("2026-12-01", 1600), ("2027-01-01", 1800)]]})
        self.add("2026-12-03", 900)
        self.add("2026-12-04", 5, True)
        self.add("2026-12-26", 10)
        last = self.add(end, 30)
        self.assertEqual(self.add(end, 30), last)
        self.add("2026-12-27", 20)
        self.add("2027-01-03", 600)
        self.assertEqual(len(self.get()["records"]), 6)
        week = report(7)
        self.assertEqual(week["recordedDays"], 2)
        self.assertEqual(week["emptyDays"], 5)
        self.assertEqual(week["totals"]["energy"]["completeDays"], 2)
        self.assertEqual(week["totals"]["energy"]["average"], 25)
        self.assertEqual([d["targets"]["energy"]["value"] for d in week["daily"]], [1600]*5 + [1800]*2)
        month = report(30)
        energy = month["totals"]["energy"]
        self.assertEqual(energy["knownTotal"], 65)
        self.assertEqual(energy["average"], 20)
        self.assertTrue(energy["hasEstimate"])
        self.assertEqual(energy["missingMeals"], 1)
        self.assertEqual(month["totals"]["protein"]["average"], 0)
        self.assertEqual(month["totals"]["fat"]["completeDays"], 0)
        self.assertIsNone(month["totals"]["fat"]["average"])
        self.assertIsNone(month["totals"]["fiber"]["knownTotal"])
        self.assertEqual(month["totals"]["carbs"]["missingMeals"], 4)
        self.send(action="update", id=last["id"], revision=1, input=dict(last["input"], date="2026-12-26"))
        self.assertEqual(report(7)["recordedDays"], 1)
        self.assertEqual(report(30)["totals"]["energy"]["average"], 30)
        self.send(action="remove", id=last["id"], revision=2)
        self.assertEqual(report(30)["totals"]["energy"]["knownTotal"], 35)

    def test_independent_protein_average(self):
        for day, grams in enumerate((20, 30, 15), 1):
            partial = day == 3
            data = dict(meal(), date=f"2026-12-{day:02}")
            data["nutrients"]["protein"].update(
                value=grams, unit="g", coverage="partial" if partial else "complete",
                source="estimate" if partial else "manual")
            self.send(action="create", requestId="protein-" + str(day), input=data)
        snapshot = self.get()
        for days in (7, 30):
            result = rule("window", dict(snapshot, end="2026-12-03", days=days))
            row = result["totals"]["protein"]
            self.assertEqual(result["emptyDays"], days - 3)
            self.assertEqual((row["knownTotal"], row["average"], row["completeDays"]), (65, 25, 2))
            self.assertTrue(row["hasEstimate"])
            self.assertFalse(row["averageHasEstimate"])
