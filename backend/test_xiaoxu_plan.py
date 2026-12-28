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
from .xiaoxu_plan import PlannedReader, _merge, _plan
from .xiaoxu_retrieval import HybridIndex


def encode(texts):
    return [[1., float("蓝" in t)] for t in texts]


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
                        dict(reply="来自样品", sources=[1])]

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
                        dict(route="records", spec={"food": "虚构名称"}), dict(reply="没有路由")]:
            self.calls.clear()
            self.answers[0] = invalid
            self.assertEqual(self.reader("只读查询")["kind"], "unknown")
            self.assertEqual(len(self.calls), 1)

    def test_calendar_comparison_is_local_and_never_resolved_by_the_server(self):
        spec = dict(action="compare", ranges=["lastMonth", "thisMonth"], meals=[], nutrients=["fiber"])
        self.answers = [dict(route="records", spec=spec)]
        self.assertEqual(self.reader("比较两个自然月的纤维记录"), dict(kind="records", spec=spec))
        self.assertEqual([stage for stage, _ in self.calls], ["plan"])
        self.assertNotIn("retrieve", self.trace)

    def test_operation_help_and_text_do_not_open_records(self):
        question = "上周的餐次"
        self.answers = [dict(route="knowledge", domains=["应用说明"], rewrite="食序餐次设置"),
                        dict(reply="操作说明", sources=[1])]
        self.assertEqual(self.reader(question)["text"], "操作说明")
        self.assertEqual(self.trace["retrieve"]["target"], "食序餐次设置")
        self.assertTrue(self.calls[-1][1]["cards"])
        self.calls.clear()
        self.trace.clear()
        self.answers = [dict(route="direct"), dict(reply="整理结果")]
        self.assertEqual(self.reader(question)["text"], "整理结果")
        self.assertEqual(self.calls[-1][1]["cards"], [])
        self.assertNotIn("retrieve", self.trace)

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
        self.answers.append(dict(reply="先按说明测量", search=["再次搜索"]))
        self.assertEqual(self.reader("问题")["kind"], "guidance")
        self.assertEqual(len(self.calls), 3)
        self.assertEqual(self.trace["supplement"]["queries"], ["新的方向", "更多", "其他"])
        earlier = self.calls[1][1]["cards"]
        self.assertEqual(self.calls[-1][1]["cards"][:len(earlier)], earlier)
        self.assertLessEqual(len(self.calls[-1][1]["cards"]), 12)
        self.assertEqual(self.store.adjacent("2"), ["1", "3"])
        self.assertEqual(self.store.adjacent("8"), ["7"])

    def test_graph_review_and_lookup(self):
        self.answers[0].update(mode="graph", foods=["样品9", "样品10"], fields=["蓝色颗粒"], review=True)
        # Two subquery winners precede the named samples in the card list.
        self.answers[1].update(sources=[3])
        self.answers.append(self.answers[1])
        reply = self.reader("20克样品")
        self.assertEqual(self.trace["route"], "graph")
        self.assertEqual(self.trace["retrieve"]["winners"], ["13", "14"])
        self.assertEqual(self.trace["selected"][:4], ["13", "14", "9", "10"])
        self.assertEqual(self.calls[2][1]["draft"], self.answers[1])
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

    def test_no_citation_does_not_replace_an_answer_or_trigger_review(self):
        self.answers[1] = dict(reply="具体说明")
        self.assertEqual(self.reader("问题")["text"], "具体说明")
        self.assertEqual(len(self.calls), 2)

    def test_input_cardinality_and_metadata(self):
        plan = _plan(dict(domains=["不存在"], mode="??", queries=["蓝", "蓝", "", 0, "甲", "乙", "丁"]))
        self.assertEqual((plan["domains"], plan["mode"], plan["queries"]), ([], "??", ["蓝", "甲", "乙", "丁"]))
        a = self.rows[0]
        self.assertEqual(len(_merge([[a, a, dict(a, key="x", version="二版")]], 8)), 2)
        for hints in [{"unknown": {}}, {"1": {"url": "a"}}, {"1": {"domain": "??"}}]:
            with self.assertRaises(ValueError):
                Catalog(self.rows, {}, hints)

    def test_direct_answers_are_composed_separately_and_not_parsed_as_calculator_requests(self):
        text = "三组，每组十二个，就是三十六个。\n" + "[说明]" * 60
        self.answers = [dict(route="direct", intent="合计", reply="规划阶段的文字不能当作回答"), dict(reply=text)]
        self.assertEqual(self.reader("三组各有十二个")["text"], text)
        self.assertEqual(self.calls, [("plan", dict(question="三组各有十二个")),
                                      ("compose", dict(question="三组各有十二个", cards=[], links=[], positions=[]))])
        self.assertNotIn("reply", self.trace["plan"])
        self.assertNotIn("retrieve", self.trace)

    def test_same_question_follows_model_choice_including_clarification(self):
        question = "按这个份量呢"
        self.answers = [dict(route="clarify", intent="缺少份量"), dict(reply="方便说明份量吗？")]
        self.assertEqual(self.reader(question), dict(kind="clarify", text="方便说明份量吗？", sources=[]))
        self.assertEqual([x[0] for x in self.calls], ["plan", "compose"])
        self.assertNotIn("retrieve", self.trace)
        self.calls.clear()
        self.answers = [dict(route="knowledge", mode="single", rewrite="份量说明", queries=["份量"]),
                        dict(reply="来自资料", sources=[1])]
        self.assertEqual(self.reader(question)["kind"], "answer")
        self.assertEqual(self.trace["retrieve"]["target"], "份量说明")
        self.assertTrue(self.calls[1][1]["cards"])

    def test_no_fallback_to_planner_prose_when_generation_fails(self):
        self.answers = [dict(route="direct", reply="规划阶段内容"), {}]
        self.assertEqual(self.reader("问题")["kind"], "unknown")
        self.assertEqual([x[0] for x in self.calls], ["plan", "compose"])

    def test_answer_without_prose_fragments(self):
        self.answers[1] = dict(reply="完整答复", sources=[1, 2, 3, 4, 5, 6, 7])
        result = self.reader("说明")
        self.assertEqual(result["text"], "完整答复")
        self.assertEqual(len(result["sources"]), 7)
        self.assertEqual(set(self.calls[1][1]), {"question", "cards", "positions", "links"})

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
