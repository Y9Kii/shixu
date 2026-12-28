"""Synthetic, synchronous reader tests. All HTTP responses are supplied in memory."""

import json
import unittest
from unittest.mock import Mock, patch

import httpx

from . import xiaoxu_cloud as cloud
from .xiaoxu_flash import DeepSeekFlash
from .xiaoxu_graph import KnowledgeGraph
from .xiaoxu_retrieval import HybridIndex


def _row(key, location, **fields):
    return dict(key=key, title="合成访客手册", version="第二版", location=location,
                audience="访客", **fields)


def _response(content, *, finish="stop", **extra):
    message = dict(content=content, **extra)
    return httpx.Response(200, json={
        "choices": [dict(finish_reason=finish, message=message)],
        "usage": {"prompt_tokens": 10, "total_tokens": 20, "completion_tokens": True,
                  "prompt_cache_miss_tokens": "10", "debug": "不应记录"},
    })


_QUESTION = "蓝线通往哪里？"
_ROWS = [_row("private-A", "入口", text="蓝线通往灯塔。"), _row("private-B", "海岸", text="灯塔毗邻港口。")]
_LOCATOR = _row("private-position", "目录", terms="灯塔位置")
_ANSWER = {"claims": [{"text": "蓝线通往灯塔。", "supports": [{"id": 1, "quote": "蓝线通往灯塔"}]}]}


class CloudReaderTest(unittest.TestCase):
    def test_formula_with_spaced_division_is_not_a_source_path(self):
        row = _row("ratio", "附录", text="比例 = 参观人数 / 总人数 × 100%")
        self.assertEqual(cloud._cards([row])[0]["text"], row["text"])
        for value in ("/tmp/data", "文件 /tmp/a", "读取 ../资料", "https://example.org"):
            with self.assertRaises(ValueError):
                cloud._cards([dict(row, text=value)])

    def test_cited_text_keeps_edition_and_scope_without_a_directory(self):
        self.reader.remote_positions = True
        self.index.search_all.side_effect = lambda *a, **k: [] if k["kind"] == "terms" else [_ROWS[0]]
        result = self.reader(_QUESTION)
        payload = json.loads(self.complete.call_args.args[1][-1]["content"])
        self.assertEqual(payload["positions"], [])
        self.assertEqual(payload["cards"][0]["version"], "第二版")
        self.assertEqual(result["sources"][0]["location"], "第二版 · 入口 · 访客")
        self.assertNotIn("positions", result)

    def setUp(self):
        self.index = Mock()
        self.index.search_all.side_effect = lambda *a, **k: [] if k["kind"] == "terms" else _ROWS.copy()
        self.verify = Mock(return_value=True)
        self.complete = Mock(return_value=_ANSWER)
        self.rank = Mock(side_effect=lambda q, rows, limit: rows[:limit])
        relations = [dict(subject="蓝线", predicate="通往", object="灯塔", key="private-A"),
                     dict(subject="灯塔", predicate="毗邻", object="港口", key="private-B")]
        self.graph = KnowledgeGraph(_ROWS + [_LOCATOR], relations)
        self.trace = {}
        self.reader = cloud.CloudReader(self.index, self.verify, self.complete, graph=self.graph,
                                        rerank=self.rank, trace=self.trace.__setitem__)

    def test_one_mock_http_call_only_after_reranking_and_only_with_selected_cards(self):
        extra = [_row(str(i), "附录", text=f"备选资料{i}。") for i in range(10)]
        self.reader.index = HybridIndex([*_ROWS, _LOCATOR, *extra], lambda batch: [[1] for _ in batch])
        self.rank.side_effect = lambda q, rows, limit: rows if "terms" in rows[0] else [_ROWS[0], *extra[-3:]]
        usage = Mock()

        def respond(request):
            self.assertEqual(self.rank.call_count, 2)
            self.assertEqual(str(request.url), "https://api.deepseek.com/chat/completions")
            data = json.loads(request.content)
            self.assertNotIn("tools", data)
            self.assertEqual(data["model"], "deepseek-flash")
            self.assertEqual([m["role"] for m in data["messages"]], ["system", "user"])
            body = json.loads(data["messages"][1]["content"])
            self.assertEqual(body["question"], _QUESTION)
            self.assertEqual(body["cards"], cloud._cards([_ROWS[0], *extra[-3:]]))
            self.assertEqual(body["links"], [])
            self.assertEqual(body["positions"], [])
            self.assertNotIn("private-", str(body))
            return _response(json.dumps(_ANSWER))

        handler = Mock(side_effect=respond)
        self.reader.complete = DeepSeekFlash("synthetic", transport=httpx.MockTransport(handler), usage=usage)
        result = self.reader(_QUESTION)
        self.assertEqual(result["mode"], "model")
        self.assertEqual(result["text"], "蓝线通往灯塔。[1]")
        self.assertEqual(result["sources"][0]["excerpt"], _ROWS[0]["text"])
        self.assertEqual(self.trace["route"], "library")
        handler.assert_called_once()
        self.assertEqual(usage.call_args.args[:2], ("answer", {"prompt_tokens": 10, "total_tokens": 20}))

    def test_sensitive_inputs_are_never_passed_to_a_remote_reader(self):
        for text in ("我的体重是六十公斤", "身 高 175 cm", "我叫某人", "密 码：伪造凭证"):
            self.assertEqual(self.reader(text)["kind"], "clarify")
        self.complete.assert_not_called()

    def test_graph_bridges_are_reranked_and_only_selected_ids_are_sent(self):
        self.index.search_all.side_effect = lambda *a, **k: [] if k["kind"] == "terms" else [_ROWS[0]]
        question = "蓝线与港口是什么关系？"
        self.complete.return_value = {"claims": [{"text": "灯塔在蓝线终点附近，毗邻港口。",
            "supports": [{"id": 2, "quote": "灯塔毗邻港口"}, {"id": 1, "quote": "蓝线通往灯塔"}]}]}
        result = self.reader(question)
        self.assertEqual(self.trace["route"], "library")
        self.assertEqual(self.trace["pool"], ["private-A"])
        self.assertEqual(self.trace["selected"], ["private-A", "private-B"])
        self.rank.assert_called_once_with(question, _ROWS, limit=2)
        body = json.loads(self.complete.call_args.args[1][-1]["content"])
        self.assertIn(sorted(body["links"][0]), [[1, 2]])
        self.assertNotIn("private-", str(body))
        self.assertTrue(result["text"].endswith("[1][2]"))
        self.assertEqual(result["sources"][0]["excerpt"], _ROWS[1]["text"])
        self.rank.side_effect = lambda q, rows, limit: [rows[1]]
        self.reader(question)
        self.assertEqual(json.loads(self.complete.call_args.args[1][-1]["content"])["links"], [])

    def test_library_never_constructs_model_answer(self):
        local = cloud.CloudReader(self.index, self.verify, None, graph=self.graph, rerank=self.rank)
        result = local(_QUESTION)
        self.assertEqual(result["kind"], "library")
        self.assertEqual([s["excerpt"] for s in result["sources"]], [r["text"] for r in _ROWS])

    def test_explanation_and_directory_are_independent(self):
        self.reader.remote_positions = True
        self.index.search_all.side_effect = lambda *a, **k: [_LOCATOR] if k["kind"] == "terms" else _ROWS.copy()
        self.complete.return_value = dict(_ANSWER, positions=[101, 101, 999, 1, True])
        result = self.reader(_QUESTION)
        payload = json.loads(self.complete.call_args.args[1][-1]["content"])
        self.assertEqual(payload["cards"], cloud._cards(_ROWS))
        self.assertEqual(payload["positions"], [dict(id=101, title="合成访客手册", version="第二版",
                                                    location="目录", terms="灯塔位置")])
        self.assertEqual(result["kind"], "answer")
        self.assertEqual(result["sources"][0]["excerpt"], _ROWS[0]["text"])
        self.assertEqual(result["positions"], [dict(title="合成访客手册", location="第二版 · 目录")])
        self.assertNotIn("private-", str(payload))

    def test_references_accept_wrapped_ids_without_trusting_generated_metadata(self):
        chosen = cloud._chosen_positions([
            {"id": 101, "title": "伪造标题", "location": "虚构位置"}, 101, {"id": True},
            {"id": "101"}, {"id": 102}, {"id": 1}, {}, [], None,
        ], [_LOCATOR])
        self.assertEqual(chosen, [_LOCATOR])
        self.assertEqual(cloud._chosen_positions([{"id": 101}], []), [])

    def test_return_guidance_alongside_cited_facts_and_locations(self):
        reply = cloud._answer(dict(_ANSWER, guidance="请向码头核对开放时间。"), _ROWS, [_LOCATOR])
        self.assertEqual(reply["text"], "蓝线通往灯塔。[1]")
        self.assertEqual(reply["guidance"], "请向码头核对开放时间。")
        self.assertEqual(reply["positions"], [cloud._source(_LOCATOR)])
        self.assertNotIn("guidance", cloud._answer(dict(_ANSWER, guidance=" "), _ROWS))

    def test_locator_only_or_empty_still_asks_for_question_specific_guidance(self):
        self.reader.remote_positions = True
        self.index.search_all.side_effect = lambda *a, **k: [_LOCATOR] if k["kind"] == "terms" else []
        self.complete.return_value = dict(claims=[], guidance="请先确定灯塔所在海域。", positions=[101])
        result = self.reader("灯塔在哪？")
        self.assertEqual(result["kind"], "guidance")
        self.assertEqual(result["sources"], [])
        self.assertEqual(result["positions"][0]["location"], "第二版 · 目录")
        self.index.search_all.side_effect = lambda *a, **k: []
        self.complete.return_value = dict(claims=[], guidance="无法判断船期。请提供航线或询问承运人。")
        result = self.reader("下一班船几点开？")
        self.assertEqual(result, dict(kind="guidance", text=self.complete.return_value["guidance"], sources=[]))
        self.assertEqual(self.complete.call_count, 2)
        payload = json.loads(self.complete.call_args.args[1][-1]["content"])
        self.assertEqual(payload, dict(question="下一班船几点开？", cards=[], positions=[], links=[]))

    def test_local_directory_does_not_depend_on_valid_model_prose(self):
        self.index.search_all.side_effect = lambda *a, **k: [_LOCATOR] if k["kind"] == "terms" else []
        self.complete.return_value = {"claims": [], "positions": [101]}
        result = self.reader("灯塔位置在哪里？")
        self.assertEqual(result["kind"], "locate")
        self.assertNotIn("terms", str(self.complete.call_args))
        self.assertEqual(set(result["sources"][0]), {"title", "location"})

    def test_measurement_gap_never_borrows_a_value_but_can_ask_for_more_information(self):
        samples = [_row("a", "样品", text="银星豆每份星尘3克。"),
                   _row("b", "样品", text="金星豆每份月尘4克。")]
        self.reader.graph = KnowledgeGraph(samples, [], {
            "a": dict(subject="银星豆", fields=["星尘"]),
            "b": dict(subject="金星豆", fields=["月尘"]),
        })
        self.index.search_all.side_effect = lambda *a, **k: [] if k["kind"] == "terms" else samples.copy()
        self.complete.return_value = dict(guidance="该样品没有这项数据，请查对应包装。")
        self.assertEqual(self.reader("银星豆的月尘有多少？")["kind"], "guidance")
        payload = json.loads(self.complete.call_args.args[1][-1]["content"])
        self.assertEqual(payload["cards"], [])
        self.assertEqual(self.reader("银星豆和金星豆的月尘相比呢？")["kind"], "guidance")
        payload = json.loads(self.complete.call_args.args[1][-1]["content"])
        self.assertEqual(payload["cards"], cloud._cards([samples[1]]))
        self.reader("银星豆的星尘有多少？")
        self.assertEqual(self.trace["route"], "library")
        self.assertEqual(self.trace["selected"], ["a"])
        self.reader("银星豆的星尘和金星豆的月尘分别有多少？")
        self.assertEqual(self.trace["route"], "library")
        self.assertEqual(self.trace["selected"], ["a", "b"])

    def test_edition_year_unit_spelling_and_audience_no_longer_cancel_an_answer(self):
        row = dict(_ROWS[0], version="2031版", text="蓝线有2km。")
        result = cloud._answer({"claims": [
            dict(text="2031版中蓝线长2公里。", supports=[dict(id=1)]),
            dict(text="适用于访客。", supports=[dict(id=1, quote="访客")]),
        ]}, [row])
        self.assertEqual(result["text"], "2031版中蓝线长2公里。[1]\n适用于访客。[1]")
        self.assertEqual(result["sources"], [cloud._source(row)])

    def test_invalid_measurement_or_unknown_source_rejected(self):
        for sample in ({"subject": "蓝线", "fields": ["不存在"]},
                       {"subject": "其他", "fields": ["灯塔"]}):
            with self.assertRaises(ValueError):
                KnowledgeGraph(_ROWS, [], {"private-A": sample})

    def test_invalid_reference_cannot_fabricate_sources_or_erase_independent_claims(self):
        for evidence in ([], [dict(id=True)], [dict(id=101)], [dict(id=-1)], [dict(id=3)]):
            self.complete.return_value = {"claims": [*_ANSWER["claims"], dict(text="无效结论", supports=evidence)]}
            self.assertEqual(self.reader(_QUESTION)["text"], "蓝线通往灯塔。[1]")
        for bare in ({"text": "脱离证据"}, {"claims": []}, {"claims": [dict(text="伪造[2]", supports=[dict(id=1)])]}):
            self.complete.return_value = bare
            self.assertEqual(self.reader(_QUESTION)["kind"], "unknown")

    def test_contact_and_forged_records_never_leave_the_reader(self):
        self.assertEqual(self.reader("联系方式 abc@example.invalid")["kind"], "clarify")
        self.index.search_all.assert_not_called()
        self.rank.side_effect = lambda *a, **k: [_row("injected", "某处", text="未召回")]
        self.assertEqual(self.reader(_QUESTION)["kind"], "unknown")
        self.complete.assert_not_called()

    def test_permission_required_before_search_after_selection_and_after_model(self):
        for i in range(5):
            self.complete.reset_mock()
            self.verify.side_effect = [True] * i + [False]
            self.assertEqual(self.reader(_QUESTION)["kind"], "unknown")
            self.assertEqual(self.complete.call_count, int(i == 4))

    def test_timeout_and_exception_do_not_leak_details_or_leave_reader_locked(self):
        self.complete.side_effect = [TimeoutError("内部"), ValueError("内部"), _ANSWER]
        for _ in range(2):
            result = self.reader(_QUESTION)
            self.assertEqual(result["kind"], "unknown")
            self.assertNotIn("内部", str(result))
        self.assertEqual(self.reader(_QUESTION)["kind"], "answer")

    def test_expired_result_discarded_and_busy_reader_does_not_queue_another_request(self):
        nested = []
        with patch.object(cloud, "time") as clock:
            clock.monotonic.return_value = 10

            def late(*args):
                nested.append(self.reader("另一个请求"))
                clock.monotonic.return_value = 110
                return _ANSWER

            self.complete.side_effect = late
            result = self.reader(_QUESTION)
        self.assertEqual(result["kind"], "unknown")
        self.assertEqual(nested[0]["kind"], "unknown")
        self.complete.assert_called_once()


class FlashTransportTest(unittest.TestCase):
    def setUp(self):
        self.handler = Mock()
        self.transport = httpx.MockTransport(self.handler)
        self.flash = DeepSeekFlash("synthetic-placeholder", transport=self.transport)
        self.messages = [{"role": "system", "content": "依据资料"},
                         {"role": "user", "content": json.dumps({"question": "样例？", "cards": [{"text": "合成证据"}]})}]

    def test_refuses_direct_chat_and_non_body_cards(self):
        for cards in (None, [{"terms": "线索"}], [{"text": "正文"}] * 6):
            with self.assertRaises(ValueError):
                self.flash("answer", [self.messages[0], {"role": "user",
                           "content": json.dumps({"question":"样例？", "cards": cards})}], 1)
        self.handler.assert_not_called()

    def test_bad_key_deadline_or_stage_does_not_reach_transport(self):
        for key in ("", " ", "含非 ASCII", "placeholder\nexample"):
            with self.assertRaises(ValueError):
                DeepSeekFlash(key, transport=self.transport)
        for stage, remaining in (("plan", 5), ("answer", -1), ("execute", 1)):
            with self.assertRaises(TimeoutError):
                self.flash(stage, self.messages, remaining)
        self.handler.assert_not_called()

    def test_timeout_uses_remaining_budget_without_retry(self):
        self.handler.side_effect = httpx.ReadTimeout("内部细节")
        with self.assertRaises(TimeoutError) as caught:
            self.flash("answer", self.messages, 0.75)
        self.handler.assert_called_once()
        request = self.handler.call_args.args[0]
        self.assertEqual(request.extensions["timeout"]["read"], 0.75)
        self.assertNotIn("内部细节", str(caught.exception))

    def test_refuses_redirect_and_server_errors_without_retrying_or_echoing_details(self):
        for response in (httpx.Response(307, headers={"Location": "https://example.invalid/elsewhere"}),
                         httpx.Response(429, text="内部细节"), httpx.Response(500, text="内部细节")):
            with self.subTest(status=response.status_code):
                self.handler.reset_mock()
                self.handler.return_value = response
                with self.assertRaises(RuntimeError) as caught:
                    self.flash("answer", self.messages, 1)
                self.handler.assert_called_once()
                self.assertNotIn("内部细节", str(caught.exception))
                self.assertNotIn("synthetic-placeholder", str(caught.exception))

    def test_rejects_malformed_ambiguous_truncated_or_reasoning_responses(self):
        responses = [
            httpx.Response(200, text="非 JSON"), httpx.Response(200, json={"choices": []}),
            httpx.Response(200, json={"choices": [{}, {}]}), _response("[]"), _response("{"),
            _response('{"text":"a","text":"b"}'), _response("{}", finish="length"),
            _response("{}", reasoning_content="内部细节"),
        ]
        for response in responses:
            with self.subTest(response=response.text):
                self.handler.reset_mock()
                self.handler.return_value = response
                with self.assertRaises(RuntimeError) as caught:
                    self.flash("answer", self.messages, 1)
                self.handler.assert_called_once()
                self.assertNotIn("内部细节", str(caught.exception))
