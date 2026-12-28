"""Synthetic, synchronous reader tests. All HTTP responses are supplied in memory."""

import json
import unittest
from unittest.mock import Mock, patch

import httpx

from . import xiaoxu_cloud as cloud
from .xiaoxu_flash import DeepSeekFlash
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


_QUESTION = "背包要寄存吗，在哪里办理？"
_PLAN = dict(queries=["访客寄存"])
_ANSWER = dict(text="背包须寄存[1]。", ids=[1])


class CloudReaderTest(unittest.TestCase):
    def setUp(self):
        self.bag = _row("private-a", "须知", text="背包须寄存。")
        self.where = _row("private-b", "附图", terms="自拟索引 寄存地点")
        self.index = Mock(spec=["search_all"])
        self.index.search_all.return_value = [self.bag, self.where]
        self.verify = Mock(return_value=True)
        self.complete = Mock()
        self.trace = Mock()
        self.reader = cloud.CloudReader(self.index, self.verify, self.complete, trace=self.trace)

    def stages(self):
        return [call.args[0] for call in self.complete.call_args_list]

    def answer_input(self):
        self.assertEqual(self.stages(), ["plan", "answer"])
        messages = self.complete.call_args.args[1]
        return json.loads(messages[-1]["content"])

    def test_from_hybrid_index_through_two_mock_http_calls_to_original_sources(self):
        index = HybridIndex([self.bag, self.where], lambda texts: [[1.0] for _ in texts])
        requests = []
        usage = Mock()

        def respond(request):
            requests.append(request)
            if len(requests) == 1:
                return _response(json.dumps(_PLAN, ensure_ascii=False))
            messages = json.loads(request.content)["messages"]
            cards = json.loads(messages[-1]["content"])["cards"]
            ids = {card["location"]: card["id"] for card in cards}
            reply = dict(text=f"背包须寄存[{ids['须知']}]，地点请查附图[{ids['附图']}]。",
                         ids=[ids["须知"], ids["附图"]])
            return _response(json.dumps(reply, ensure_ascii=False))

        flash = DeepSeekFlash("synthetic-placeholder", transport=httpx.MockTransport(respond), usage=usage)
        result = cloud.CloudReader(index, self.verify, flash)(_QUESTION)
        self.assertEqual(result["kind"], "answer")
        self.assertEqual(result["mode"], "model")
        self.assertIn("背包须寄存", result["text"])
        self.assertIn("地点请查附图", result["text"])
        self.assertEqual(len(result["sources"]), 2)
        for source in result["sources"]:
            self.assertEqual(source["title"], self.bag["title"])
            self.assertIn("第二版", source["location"])
            if "附图" in source["location"]:
                self.assertNotIn("excerpt", source)
            else:
                self.assertEqual(source["excerpt"], self.bag["text"])
        self.assertNotIn(self.where["terms"], str(result))
        self.assertNotIn("private-", str(result))
        self.assertEqual([c.args[0] for c in usage.call_args_list], ["plan", "answer"])
        for call in usage.call_args_list:
            self.assertEqual(call.args[1], {"prompt_tokens": 10, "total_tokens": 20})
        self.assertEqual(len(requests), 2)
        for request in requests:
            self.assertEqual(request.method, "POST")
            self.assertEqual(str(request.url), "https://api.deepseek.com/chat/completions")
            self.assertEqual(request.headers["Authorization"], "Bearer synthetic-placeholder")
            self.assertNotIn(b"synthetic-placeholder", request.content)
            self.assertNotIn(b"private-", request.content)
            body = json.loads(request.content)
            self.assertEqual(body["model"], "deepseek-flash")
            self.assertEqual(body["thinking"], {"type": "disabled"})
            self.assertEqual(body["response_format"], {"type": "json_object"})
            self.assertFalse(body["stream"])
            self.assertNotIn("tools", body)

    def test_direct_text_and_local_only_requests_do_not_trigger_search(self):
        self.complete.side_effect = [dict(_PLAN, text="先核对手册版本。"), dict(personal=True)]
        result = self.reader(_QUESTION)
        self.assertEqual(result, dict(kind="answer", mode="model", text="先核对手册版本。", sources=[]))
        local = self.reader("我的记录呢？")
        self.assertEqual(local["kind"], "personal")
        self.assertEqual(local["sources"], [])
        self.index.search_all.assert_not_called()
        self.assertEqual(self.stages(), ["plan", "plan"])

    def test_personal_with_queries_reuses_only_public_rewrite_after_planning(self):
        self.complete.side_effect = [dict(_PLAN, personal=True), _ANSWER]
        result = self.reader("个人合成标识，背包要寄存吗？")
        self.assertTrue(result["includeLocal"])
        self.assertIn("访客寄存", self.answer_input()["question"])
        self.assertIn("访客寄存", self.index.search_all.call_args.args[0])
        self.assertNotIn("个人合成标识", str(self.complete.call_args_list[1:]))
        self.assertNotIn("个人合成标识", str(self.index.search_all.call_args_list) + str(result))

    def test_help_adds_local_instructions_without_hiding_index_results(self):
        note = _row("private-help", "食序内置帮助", text="合成操作说明。")
        self.complete.side_effect = [dict(_PLAN, help=True), dict(text="已提供内置帮助。")]
        with patch.object(cloud, "_HELP", [note]):
            self.reader(_QUESTION)
        locations = {c["location"] for c in self.answer_input()["cards"]}
        self.assertEqual(locations, {"须知", "附图", "食序内置帮助"})
        self.assertTrue(self.verify.called)
        self.assertNotIn(note, self.verify.call_args.args[0])

    def test_missing_rewrites_search_the_original_and_empty_results_still_allow_answer(self):
        self.index.search_all.return_value = []
        self.complete.side_effect = [{}, dict(text="需要确认场馆名称。", ids=[])]
        result = self.reader(_QUESTION)
        self.assertIn(_QUESTION, self.index.search_all.call_args.args[0])
        payload = self.answer_input()
        self.assertEqual(payload["question"], _QUESTION)
        self.assertEqual(payload["cards"], [])
        self.assertEqual(result, dict(kind="answer", mode="model", text="需要确认场馆名称。", sources=[]))

    def test_cards_preserve_type_and_allow_different_documents_and_editions_together(self):
        extra = dict(self.where, key="private-c", title="另一手册", version="第三版", location="附表")
        self.index.search_all.return_value = [self.bag, self.where, extra]
        self.complete.side_effect = [_PLAN, dict(text="请对照不同版本的资料。", ids=[3, 1, 2])]
        result = self.reader(_QUESTION)
        cards = self.answer_input()["cards"]
        self.assertEqual(cards, [
            dict(id=i, **{k: v for k, v in row.items() if k != "key"})
            for i, row in enumerate([self.bag, self.where, extra], 1)
        ])
        self.assertEqual(result["text"], "请对照不同版本的资料。")
        sources = result["sources"]
        self.assertEqual(len(sources), 3)
        self.assertEqual([s["excerpt"] for s in sources if "excerpt" in s], [self.bag["text"]])
        self.assertTrue(any(s["title"] == "另一手册" and "第三版" in s["location"] for s in sources))
        self.assertNotIn(self.where["terms"], str(sources))
        self.assertTrue(all("terms" not in s for s in sources))

    def test_inline_reference_alone_can_bind_a_source(self):
        self.complete.side_effect = [_PLAN, dict(text="背包须寄存[1]。")]
        result = self.reader(_QUESTION)
        self.assertEqual(result["sources"][0]["excerpt"], self.bag["text"])
        self.assertEqual(len(result["sources"]), 1)

    def test_multi_digit_inline_references_and_ids_share_one_source_list(self):
        rows = [_row(f"private-{i}", f"附图{i}", terms=f"仅索引{i}") for i in range(1, 11)]
        self.index.search_all.return_value = rows
        self.complete.side_effect = [_PLAN, dict(
            text="先查末图[10]，再对照首图[1][10]。", ids=[10, 2, 3, 4, 5, 6, 2],
            sources=[{"title": "模型自行提供的来源"}],
        )]
        result = self.reader(_QUESTION)
        self.assertEqual(result["text"], "先查末图[1]，再对照首图[2][1]。")
        self.assertEqual([s["location"] for s in result["sources"]],
                         [f"第二版 · 附图{i}" for i in (10, 1, 2, 3, 4, 5, 6)])
        self.assertNotIn("模型自行提供的来源", str(result))
        self.assertNotIn("仅索引", str(result))

    def test_invalid_ids_or_missing_citations_never_erase_answer_text(self):
        for answer, count in ((dict(text="说明保留。"), 0), (dict(text="说明保留。", ids=[]), 0),
                              (dict(text="说明保留[0][3]。", ids=[True, "1", 1.0, -1, 0, 3, None]), 0),
                              (dict(text="说明保留[98]。", ids=[98]), 0),
                              (dict(text="说明保留[98]。", ids=[1, 98]), 1)):
            with self.subTest(answer=answer):
                self.complete.side_effect = [_PLAN, answer]
                result = self.reader(_QUESTION)
                self.assertEqual(result["kind"], "answer")
                self.assertEqual(result["text"], "说明保留。")
                self.assertEqual(len(result["sources"]), count)
                if count:
                    self.assertEqual(result["sources"][0]["excerpt"], self.bag["text"])

    def test_contact_information_does_not_leave_the_reader(self):
        private = "synthetic@example.invalid"
        self.assertEqual(self.reader(private)["kind"], "clarify")
        self.complete.assert_not_called()
        self.complete.side_effect = [_PLAN, dict(text=private)]
        result = self.reader(_QUESTION)
        self.assertEqual(result["kind"], "unknown")
        self.assertNotIn(private, str(result) + str(self.trace.call_args_list))

    def test_permission_required_before_the_first_call_and_before_sending_results(self):
        self.verify.return_value = False
        self.assertEqual(self.reader(_QUESTION)["kind"], "unknown")
        self.complete.assert_not_called()
        self.verify.side_effect = lambda rows: not rows
        self.complete.return_value = _PLAN
        self.assertEqual(self.reader(_QUESTION)["kind"], "unknown")
        self.assertEqual(self.stages(), ["plan"])
        self.assertEqual(self.verify.call_args.args[0], [self.bag, self.where])

    def test_revocation_during_either_model_call_discards_response(self):
        outputs = dict(plan=_PLAN, answer=_ANSWER)
        for i, stop in enumerate(outputs, 1):
            def revoke(stage, messages, remaining):
                if stage == stop:
                    self.verify.return_value = False
                return outputs[stage]

            with self.subTest(revoked_during=stop):
                self.verify.return_value = True
                self.complete.reset_mock()
                self.complete.side_effect = revoke
                result = self.reader(_QUESTION)
                self.assertEqual(result["kind"], "unknown")
                self.assertEqual(result["sources"], [])
                self.assertEqual(self.stages(), list(outputs)[:i])

    def test_timeout_and_exception_do_not_leak_details_or_leave_reader_locked(self):
        self.complete.side_effect = [TimeoutError("内部细节"), ValueError("内部细节"), dict(personal=True)]
        for _ in range(2):
            result = self.reader(_QUESTION)
            self.assertEqual(result["kind"], "unknown")
            self.assertNotIn("内部细节", str(result) + str(self.trace.call_args_list))
        self.assertEqual(self.reader(_QUESTION)["kind"], "personal")

    def test_expired_result_discarded_and_busy_reader_does_not_queue_another_request(self):
        nested = []
        with patch.object(cloud, "time") as clock:
            clock.monotonic.return_value = 10

            def late_plan(stage, messages, remaining):
                if self.complete.call_count == 1:
                    nested.append(self.reader("另一个请求"))
                clock.monotonic.return_value = 110
                return _PLAN

            self.complete.side_effect = late_plan
            result = self.reader(_QUESTION)
        self.assertEqual(result["kind"], "unknown")
        self.assertEqual(nested[0]["kind"], "unknown")
        self.assertEqual(self.stages(), ["plan"])
        self.index.search_all.assert_not_called()


class FlashTransportTest(unittest.TestCase):
    def setUp(self):
        self.handler = Mock()
        self.transport = httpx.MockTransport(self.handler)
        self.flash = DeepSeekFlash("synthetic-placeholder", transport=self.transport)
        self.messages = [{"role": "user", "content": "合成提问"}]

    def test_bad_key_deadline_or_stage_does_not_reach_transport(self):
        for key in ("", " ", "含非 ASCII", "placeholder\nexample"):
            with self.assertRaises(ValueError):
                DeepSeekFlash(key, transport=self.transport)
        for stage, remaining in (("plan", 0), ("answer", -1), ("execute", 1)):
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
                    self.flash("plan", self.messages, 1)
                self.handler.assert_called_once()
                self.assertNotIn("内部细节", str(caught.exception))
