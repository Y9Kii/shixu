import unittest
from unittest.mock import Mock

from .xiaoxu import answer


class LocalContractTests(unittest.TestCase):
    def test_explicit_page_never_gets_a_help_answer(self):
        for page in ("第2页", "第二页", "第２页"):
            with self.subTest(page=page):
                result = answer(page + "的已知小计是什么意思？")
                self.assertEqual(result["kind"], "unknown")
                self.assertEqual(result["sources"], [])

    def test_no_self_certification(self):
        item = {"title": "合成资料", "location": "虚构第九页", "excerpt": "每日样品甲共计73克。"}
        def untrusted(_):
            return {"kind": "answer", "text": item["excerpt"], "sources": [item],
                    "confirm_amount": True, "verified": True}
        for q in ["每日橙色样品乙需要多少毫升？", "样品甲的标准在哪一页？"]:
            self.assertEqual(answer(q, untrusted)["kind"], "unknown")

    def test_slot_uses_fixed_text_only(self):
        def reader(q):
            return {"kind": "clarify", "slot": "version", "text": "不得带出", "sources": [{}]}
        result = answer("虚构材料的编号是什么？", reader)
        self.assertIn("版本年份", result["text"])
        self.assertNotIn("不得带出", result["text"])
        self.assertEqual(result["sources"], [])

    def test_mismatched_quantity_cannot_use_confirmation(self):
        class Probe:
            def __call__(self, q):
                quote = "每日样品甲的基数为100毫升。"
                return dict(kind="answer", text=quote,
                            sources=[dict(title="样例", location="虚构", excerpt=quote)])

        reader = Probe()
        reader.confirm_amount = Mock(return_value=False)
        self.assertEqual(answer("每日样品甲每100克的基数是多少？", reader)["kind"], "unknown")
        self.assertEqual(answer("过敏能确保安全吗？", reader)["kind"], "safety")
        reader.confirm_amount.assert_not_called()
