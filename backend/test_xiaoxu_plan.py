"""Synthetic tests for the opt-in planner. No external calls or model weights."""
import json
import unittest
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import httpx

from . import xiaoxu_config as config
from .xiaoxu_catalog import Catalog
from .xiaoxu_cloud import _cards
from .xiaoxu_flash import DeepSeekFlash
from .xiaoxu_graph import KnowledgeGraph
from .xiaoxu_math import calculate, calculate_requested
from .xiaoxu_plan import PlannedReader, _merge, _plan
from .xiaoxu_retrieval import HybridIndex


def encode(texts):
    return [[1., float("蓝" in t)] for t in texts]


def instruction(op, args, refs=None):
    return dict(op=op, args=args, refs=[0] * len(args) if refs is None else refs)


class CalculationTest(unittest.TestCase):
    def test_ops(self):
        for op, args, result in [
            ("scale", [12, 50, 100], "6"), ("share", [500, 4, 3], "375"),
            ("per100", [2, 20], "10"), ("price100", [10, 500, 50], "4"),
            ("net", [50, 12], "38"), ("average", [5, 2], "2.5"),
            ("kj_to_kcal", [4.184], "1"), ("kcal_to_kj", [2], "8.368"),
            ("percent", [1, 4], "25"), ("sum", [1, 2, 3], "6"),
            ("difference", [1, 2], "-1"), ("product", [4, 5], "20"),
            ("divide", [1, 3], "0.333333")
        ]:
            with self.subTest(op=op):
                q = "和".join(map(str, args))
                self.assertEqual(calculate([instruction(op, args)], q, [])[0]["result"], result)

    def test_no_expression_or_unsourced_operands(self):
        for item in [None, instruction("net", [2, 4]), instruction("divide", [2, 0]),
                     instruction("eval", [2]), instruction("sum", [True]),
                     instruction("sum", [2], [True]), instruction("sum", [2], [-1]),
                     instruction("sum", [2], [1]), instruction("sum", ["NaN"]),
                     instruction("sum", ["2e0"]), instruction("sum", [3]),
                     instruction("average", [4, 2.5]), instruction("price100", [4, 2, 101])]:
            self.assertEqual(calculate([item], "2 4 0 2.5 101 13", []), [])

    def test_card_ids_and_input(self):
        self.assertEqual(calculate([instruction("sum", [1000])], "1,000克", [])[0]["result"], "1000")
        self.assertFalse(calculate([instruction("sum", [1])], "1,000克", []))
        item = instruction("scale", [9, 50, 100], [1, 0, 1])
        self.assertEqual(calculate([item], "５０克", [{"text": "每100克含9克"}])[0]["result"], "4.5")
        self.assertFalse(calculate([item], "５０克", [{"text": "每100克含19克"}]))


class PlannerTest(unittest.TestCase):
    def setUp(self):
        meta = dict(title="虚构材料", version="一版", location="路线", audience="学员")
        self.rows = [dict(meta, key=str(i), text=f"样品{i}每100克含蓝色颗粒{i}克。") for i in range(1, 17)]
        self.hints = {str(i): dict(domain="家庭生活", context="本机索引", parent="目录")
                      for i in range(1, 9)}
        self.samples = {str(i): dict(subject=f"样品{i}", fields=["蓝色颗粒"]) for i in (9, 10, 11)}
        self.store = Catalog(self.rows, self.samples, self.hints)
        self.addCleanup(self.store.close)
        self.trace, self.calls = {}, []
        self.answers = [dict(route="knowledge", domains=["家庭生活"], queries=["蓝色", "样品"]),
                        dict(claims=[dict(text="来自样品", supports=[dict(id=1)])])]

        def complete(stage, messages, budget):
            self.assertGreater(budget, 0)
            self.calls.append((stage, json.loads(messages[1]["content"])))
            return self.answers[len(self.calls) - 1]

        self.reader = PlannedReader(HybridIndex(self.rows, encode, hints=self.store.hints),
                                    lambda rows: all(r in self.rows for r in rows), complete,
                                    catalog=self.store, graph=KnowledgeGraph(self.rows, [], self.samples),
                                    rerank=lambda q, rows, limit: rows[::-1][:limit],
                                    trace=self.trace.__setitem__)

    def test_record_request_ends_after_plan(self):
        spec = dict(action="list", ranges=["selected"], meals=[], nutrients=[])
        self.answers[0] = dict(route="records", spec=spec)
        self.assertEqual(self.reader("查看所选日期的饮食记录"), dict(kind="records", spec=spec))
        self.assertEqual([x[0] for x in self.calls], ["plan"])
        self.assertNotIn("retrieve", self.trace)

    def test_invalid_or_write_plan_never_falls_through_to_retrieval(self):
        for invalid in [dict(route="write"), dict(route="records", spec={"write": True}),
                        dict(route="records", spec={"food": "虚构名称"}), dict(route="direct")]:
            self.calls.clear()
            self.answers[0] = invalid
            self.assertEqual(self.reader("只读查询")["kind"], "unknown")
            self.assertEqual(len(self.calls), 1)

    def test_direct_and_scoped_fallback(self):
        reply = self.reader("材料里有什么")
        self.assertEqual(reply["kind"], "answer")
        self.assertEqual([x[0] for x in self.calls], ["plan", "compose"])
        self.assertEqual(self.calls[0][1], dict(question="材料里有什么"))
        self.assertNotIn("本机索引", str(self.calls))
        self.assertEqual(len(self.calls[1][1]["cards"]), 7)
        r = self.trace["retrieve"]
        self.assertTrue(set(r["global_hits"]) - set(r["lanes"][0]))

    def test_supplement_once_and_id_stability(self):
        self.answers[1].update(search=["新的方向", "更多", "其他"], check=True)
        self.answers.append(dict(guidance="先按说明测量", search=["再次搜索"]))
        self.assertEqual(self.reader("问题")["kind"], "guidance")
        self.assertEqual(len(self.calls), 3)
        self.assertEqual(self.trace["supplement"]["queries"], ["新的方向", "更多"])
        earlier = self.calls[1][1]["cards"]
        self.assertEqual(self.calls[-1][1]["cards"][:len(earlier)], earlier)
        self.assertLessEqual(len(self.calls[-1][1]["cards"]), 12)
        self.assertEqual(self.store.adjacent("2"), ["1", "3"])
        self.assertEqual(self.store.adjacent("8"), ["7"])

    def test_graph_review_and_lookup(self):
        self.answers[0].update(mode="graph", foods=["样品9", "样品10"], fields=["蓝色颗粒"], review=True)
        # Two subquery winners precede the named samples in the card list.
        calculation = instruction("scale", [9, 20, 100], [3, 0, 3])
        self.answers[1].update(math=[calculation], claims=[dict(text="来自样品", supports=[dict(id=3)])])
        self.answers.append(self.answers[1])
        reply = self.reader("20克样品")
        self.assertEqual(self.trace["route"], "graph")
        self.assertEqual(self.trace["retrieve"]["winners"], ["13", "14"])
        self.assertEqual(self.trace["selected"][:4], ["13", "14", "9", "10"])
        self.assertEqual(self.calls[2][1]["calculations"], [dict(calculation, result="1.8")])
        self.assertEqual(reply["sources"][0]["excerpt"], self.store.rows["9"]["text"])
        self.assertFalse(self.store.lookup(["' OR 1=1"], []))

    def test_optional_cross_never_introduces_candidates(self):
        self.reader.use_cross = True
        self.reader("单点")
        r = self.trace["retrieve"]
        self.assertEqual(r["cross"], r["pool"][::-1])
        self.assertEqual(len(set(r["ranked"])), len(r["ranked"]))

    def test_untrusted_or_changed_source(self):
        self.reader.verify = lambda rows: not rows
        self.assertEqual(self.reader("单点")["kind"], "unknown")
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(self.reader("fake@example.org")["kind"], "clarify")
        self.assertEqual(len(self.calls), 1)

    def test_missing_direct_evidence_gets_review(self):
        self.answers[1] = dict(guidance="待核实")
        self.answers.append(dict(guidance="请说明用量"))
        self.assertEqual(self.reader("问题")["text"], "请说明用量")

    def test_input_cardinality_and_metadata(self):
        plan = _plan(dict(domains=["不存在"], mode="??", queries=["蓝", "蓝", "", 0, "甲", "乙", "丁"]))
        self.assertEqual((plan["domains"], plan["mode"], plan["queries"]), ([], "direct", ["蓝", "甲", "乙"]))
        a = self.rows[0]
        self.assertEqual(len(_merge([[a, a, dict(a, key="x", version="二版")]], 8)), 2)
        for hints in [{"unknown": {}}, {"1": {"url": "a"}}, {"1": {"domain": "??"}}]:
            with self.assertRaises(ValueError):
                Catalog(self.rows, {}, hints)

    def test_short_sources_bind_once_across_plan_and_review(self):
        item = instruction("sum", [23, 12], [])
        self.answers[0].update(math=[item])
        self.answers[1].update(math=[item])
        self.answers.append(dict(guidance="先核对单位"))
        self.reader("23和12")
        for _, payload in self.calls[1:]:
            self.assertEqual(payload["calculations"], [dict(item, refs=[0, 0], result="35")])

    def test_direct_uses_question_as_sole_source(self):
        for refs in ([], [0], [0, 0]):
            with self.subTest(refs=refs):
                self.calls.clear()
                item = instruction("sum", [23, 12], refs)
                self.answers = [dict(route="direct", math=[item]), dict(guidance="合计35")]
                self.assertEqual(self.reader("23和12相加")["text"], "合计35")
                self.assertEqual(self.calls[1][1]["calculations"], [dict(item, refs=[0, 0], result="35")])
                self.assertNotIn("retrieve", self.trace)

    def test_missing_operand_never_yields_a_partial_direct_answer(self):
        valid = instruction("sum", [23, 12], [])
        for other in (instruction("sum", [23, 99], []), instruction("sum", [23, 12], [1])):
            self.calls.clear()
            self.answers = [dict(route="direct", math=[valid, other])]
            self.assertEqual(self.reader("23和12")["kind"], "unknown")
            self.assertEqual(len(self.calls), 1)

    def test_strategy_from_host(self):
        with TemporaryDirectory() as root:
            file = Path(root) / "synthetic.json"
            file.write_text(json.dumps(dict(version=2, allow_remote=True, entries=self.rows,
                                            search=self.hints, relations=[])), encoding="utf-8")
            env = dict(SHIXU_XIAOXU_CORPUS=str(file), SHIXU_XIAOXU_ENCODER=root,
                       SHIXU_XIAOXU_PLANNING="hybrid", DEEPSEEK_API_KEY="synthetic-placeholder")
            with patch.object(config.os, "getenv", side_effect=env.get), patch.object(
                    config, "load_bge_encoder", return_value=encode):
                reader = config.from_environment()
                self.assertIsInstance(reader, PlannedReader)
                reader.catalog.close()
                env["SHIXU_XIAOXU_PLANNING"] = "invalid"
                with self.assertRaises(ValueError):
                    config.from_environment()

    def test_transport_no_tools(self):
        def send(request):
            body = json.loads(request.content)
            self.assertNotIn("tools", body)
            self.assertNotIn("web_search", body)
            return httpx.Response(200, json=dict(choices=[dict(finish_reason="stop",
                                                                message=dict(content="{}"))]))

        flash = DeepSeekFlash("synthetic-placeholder", planned=True, transport=httpx.MockTransport(send))
        messages = [dict(role="system", content="JSON"), dict(role="user", content='{"question":"Q"}')]
        self.assertEqual(flash("plan", messages, 5), {})
        messages[1]["content"] = json.dumps(dict(question="Q", cards=_cards(self.rows[:13])))
        for stage in ("plan", "compose", "review"):
            with self.assertRaises(ValueError):
                flash(stage, messages, 5)


def source_sum(args, refs, op="sum"):
    return dict(op=op, args=args, refs=refs)


class SourceAdapterTest(unittest.TestCase):
    def test_explicit_question_only(self):
        for refs in ([], [0]):
            req = source_sum([1200, "20.5"], refs)
            q = "１,２００ 和 ２０.５"
            cards = [{"text": "另表也是20.5"}]
            self.assertEqual(calculate_requested([req], q, cards), [
                dict(req, refs=[0, 0], result="1220.5")
            ])
            self.assertEqual(calculate([req], q, cards), [])

    def test_one_card_can_supply_multiple_operands(self):
        q, cards = "取45克", [{"text": "每100克含8克"}]
        for refs in ([1], [1, 0], [0, 1]):
            req = source_sum([8, 45, 100], refs, "scale")
            before = deepcopy(req)
            self.assertEqual(calculate_requested([req], q, cards), [
                dict(req, refs=[1, 0, 1], result="3.6")
            ])
            self.assertEqual(req, before)
        req = source_sum([8, 100], [1], "divide")
        self.assertEqual(calculate_requested([req], q, cards), [
            dict(req, refs=[1, 1], result="0.08")
        ])

    def test_multiple_declared_cards(self):
        cards = [{"text": "40，另有5克"}, {"text": "7克"}]
        req = source_sum([40, 7, 5, 2], [2, 1])
        self.assertEqual(calculate_requested([req], "再加2", cards), [
            dict(req, refs=[1, 2, 1, 0], result="54")
        ])

    def test_positional_refs_are_binding(self):
        cards = [{"text": "7和3"}]
        q = "3和9"
        for refs in ([1, 0, 0], [1, 1, 0], [0, 1, 1], [1, 1, 1]):
            req = source_sum([7, 3, 9], refs)
            self.assertEqual(calculate_requested([req], q, cards), calculate([req], q, cards))
        self.assertEqual(calculate_requested([source_sum([7, 9], [0, 1])], q, cards), [])

    def test_ambiguity_unused_sources_and_missing_numbers(self):
        q = "12和8另有1,000"
        cards = [{"text": "7和8"}, {"text": "7和6"}, {"text": "3和5"}]
        for args, refs in [
            ([8, 12], [1]),          # question and declared card
            ([7, 6, 12], [1, 2]),   # two declared cards
            ([3, 5, 12], [1, 3]),   # unrelated card 1
            ([3, 5, 6], [0, 3]),    # missing declared source for 6
            ([3, 5, 3], [0, 3]),    # explicit 0 unused
            ([3, 5, 12], [3, 3]),   # duplicate short list
            ([3, 5], []),           # no right to scan unlisted cards
            ([12, 1], []),          # part of a grouped number
            ([12, 100], []),        # invented base
            ([12, 7], [3]),         # wrong card
            ([3, 5], [1, 2, 3]),
        ]:
            with self.subTest(args=args, refs=refs):
                self.assertEqual(calculate_requested([source_sum(args, refs)], q, cards), [])

    def test_no_default_source_or_invalid_reference(self):
        requests = [None, "bad", {"op": "sum", "args": [4, 9]}]
        for refs in (None, 0, "0", [False], [True], [-1], [1.0], ["1"], [2], [[]]):
            requests.append(source_sum([4, 9], refs))
        for req in requests:
            with self.subTest(req=req):
                self.assertEqual(calculate_requested([req], "4", [{"text": "9"}]), [])

    def test_preserve_calculator_guards(self):
        for req in [
            source_sum([4, 0], [], "divide"), source_sum([4, 9], [], "net"),
            source_sum([4, 9], [], "scale"), source_sum([4, 9], [], "eval"),
            source_sum([True], []), source_sum(["4e0"], []), source_sum(["NaN"], []),
            source_sum([4] * 9, []), source_sum([100000001], []),
        ]:
            with self.subTest(req=req):
                self.assertEqual(calculate_requested([req], "1 4 9 0 100000001", []), [])

    def test_limit_applies_before_filtering(self):
        req = source_sum([2], [])
        self.assertEqual(calculate_requested([None] * 6 + [req], "2", []), [])
        self.assertEqual(calculate_requested([None] * 5 + [req] * 2, "2", []), [
            dict(req, refs=[0], result="2")
        ])
        self.assertEqual(calculate_requested(req, "2", []), [])
