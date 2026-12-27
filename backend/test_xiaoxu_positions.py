"""Synthetic navigation records only. No weights, corpus or external services."""

import unittest
from unittest.mock import Mock

from .xiaoxu_positions import find_positions, local_positions
from .xiaoxu_retrieval import HybridIndex


def _hint(key, terms, version="V2"):
    return dict(key=key, title="合成航线表", version=version, audience="旅客", location=f"页{key}",
                terms=terms)


def _body(key, text):
    return dict(key=key, title="合成航线表", version="V2", audience="", location="首页", text=text)


def _constant(texts):
    return [[1, 0] for _ in texts]


def _identity(question, rows, limit):
    return rows[:limit]


class PositionTest(unittest.TestCase):
    def test_independent_pools_share_one_encoder_and_unchanged_source_records(self):
        encode = Mock(side_effect=_constant)
        bodies = [_body(f"B{i}", "飞船星桥") for i in range(30)]
        hint = _hint("L", "彗尾")
        index = HybridIndex([*bodies, hint], encode)
        encode.assert_called_once()
        self.assertNotIn(hint, index.search_all(["飞船星桥"]))
        self.assertEqual(len(index.search_all(["彗尾"], limit=30, kind="text")), 30)
        rank = Mock(side_effect=_identity)
        found = find_positions("飞船星桥", index, rank)
        self.assertEqual(found, [hint])
        rank.assert_called_once_with("飞船星桥", [hint], limit=1)
        found[0]["location"] = "后改"
        self.assertEqual(index.search_all(["星桥"], kind="terms"), [hint])
        self.assertEqual(encode.call_count, 5)
        with self.assertRaises(ValueError):
            index.search_all(["星桥"], kind="raw")

    def test_no_location_records_or_empty_request_avoids_inference(self):
        encode = Mock(side_effect=_constant)
        rank = Mock()
        index = HybridIndex([_body("A", "灯塔")], encode)
        for q, limit in [("星桥", 0), ("   ", 1), ("灯塔", 5)]:
            self.assertEqual(find_positions(q, index, rank, limit), [])
        rank.assert_not_called()
        encode.assert_called_once()

    def test_explicit_edition_prioritized_but_alternatives_stay_available(self):
        v1 = _hint("A", "星桥", "合成航线 2031")
        v2 = _hint("B", "星桥", "合成航线 2032")
        index = HybridIndex([v1, v2], _constant)
        q = "２０３２ 年的星桥在哪？"
        found = find_positions(q, index, lambda *a, **k: [v1, v2])
        self.assertEqual(found, [v2, v1])
        self.assertEqual(local_positions(q, found), [v2])
        self.assertEqual(local_positions("星桥", found, limit=1), [])
        self.assertCountEqual(local_positions("星桥", found), [v1, v2])
        self.assertEqual(local_positions("星桥 2039", found), [])

    def test_preserve_linked_hint_even_when_pair_rank_would_drop_it(self):
        direct = _hint("A", "月港 蓝风")
        extra = _hint("Z", "蓝风 绕行")
        other = _hint("B", "雪峰")
        index = HybridIndex([direct, other, extra], _constant)
        rank = Mock(return_value=[other, extra, direct])
        result = find_positions("月港什么时候开放", index, rank, limit=2)
        self.assertEqual(result, [direct, extra])
        self.assertEqual(local_positions("月港什么时候开放", result), [direct])

    def test_no_shared_words_does_not_prevent_semantic_navigation(self):
        a, b = _hint("A", "蓝风"), _hint("B", "朝霞")
        def encode(texts):
            return [[0, 1] if "朝霞" in text or "拂晓" in text else [1, 0] for text in texts]
        result = find_positions("拂晓", HybridIndex([a, b], encode), _identity, limit=1)
        self.assertEqual(result, [b])
        self.assertEqual(local_positions("拂晓", result), [])

    def test_local_matching_handles_acronyms_and_rejects_body_or_partial_word(self):
        rows = [_hint("A", "ZUL 月港"), _hint("B", "星"), _body("C", "月港")]
        self.assertEqual(local_positions("哪个是Ｚｕｌ站", rows), rows[:1])
        self.assertEqual(local_positions("AZUL星球", rows), [])
        self.assertEqual(local_positions("星", rows), rows[1:2])
        self.assertEqual(local_positions("月港", rows, 0), [])

    def test_reject_invented_coordinates_and_mixed_records(self):
        entry = _hint("A", "风向")
        index = HybridIndex([entry], _constant)
        with self.assertRaises(ValueError):
            find_positions("风向", index, Mock(return_value=[dict(entry, location="假页")]))
        mixed = Mock()
        mixed.search_all.return_value = [entry, _body("B", "正文")]
        with self.assertRaises(ValueError):
            find_positions("风向", mixed, _identity)

    def test_bounded_pool_and_deterministic_order(self):
        hints = [_hint(str(i), "同一线索") for i in range(60)]
        rank = Mock(side_effect=_identity)
        result = find_positions("线索", HybridIndex(hints, _constant), rank)
        self.assertEqual(len(result), 12)
        self.assertEqual(len(rank.call_args.args[1]), 48)
        reversed_result = find_positions("线索", HybridIndex(hints[::-1], _constant), _identity)
        self.assertEqual(reversed_result, result)
