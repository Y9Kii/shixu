"""Synthetic records and local vector doubles only."""

import unittest
from unittest.mock import Mock

from .xiaoxu_retrieval import HybridIndex


def _record(key, **overrides):
    return dict({"key": key, "title": "虚构星图", "version": "V3",
                 "location": "附图", "audience": "游客"}, **overrides)


def _constant(texts):
    return [[1, 0] for _ in texts]


class HybridIndexTest(unittest.TestCase):
    def test_spoken_digits_match_quoted_codes_without_changing_evidence(self):
        prose = _record("A", text="星图第 6 页，角度 8.6")
        symbol = _record("B", text="图例符号「６」")
        code = _record("C", text="区域代码 “38”")
        index = HybridIndex([prose, symbol, code], _constant)
        self.assertEqual(index.search_all(["六"], 1), [symbol])
        self.assertEqual(index.search_all(["三八"], 1), [code])
        self.assertEqual(index.search_all(["38"], 1), [code])
        self.assertEqual(index.search_all(["八"], 1), [code])

    def test_validate_all_records_before_encoding(self):
        body = _record("A", text="合成说明")
        for invalid in (
            _record("B", text="", terms="北斗"),
            _record("B", terms="北斗", excerpt="越界字段"),
            _record("B", terms=None),
            _record("B", text=" \n"),
            _record("B"),
            _record("A", text="同键不同内容"),
            _record("A", terms="跨权限重用键"),
        ):
            with self.subTest(invalid=invalid):
                encode = Mock(side_effect=_constant)
                with self.assertRaises(ValueError):
                    HybridIndex([body, invalid], encode)
                encode.assert_not_called()

    def test_only_approved_context_is_encoded_once_for_the_whole_index(self):
        sentence = "绕过蓝点。"
        body = _record("internal-body", text="先看图例。\n" + sentence * 120 + "仅限白天。")
        locator = _record("internal-locator", terms="自拟词 蓝点")
        encode = Mock(side_effect=_constant)
        index = HybridIndex([locator, body, body], encode)
        # The 288-character windows break at sentences and repeat the preceding sentence.
        header = "虚构星图\nV3\n附图\n游客\n"
        encode.assert_called_once_with([
            header + "先看图例。\n" + sentence * 56,
            header + sentence + "\n" + sentence * 57,
            header + sentence + "\n" + sentence * 7 + "仅限白天。",
            "虚构星图\nV3\n自拟词 蓝点",
        ])
        self.assertCountEqual(index.search_all(["蓝点"]), [body, locator])
        self.assertEqual(encode.call_count, 2)

    def test_either_kind_can_fill_the_entire_result_without_reserved_slots(self):
        prose = [_record(key, text="云层") for key in "ABC"]
        hints = [_record(key, terms="沙丘") for key in "DEF"]
        index = HybridIndex([*prose, *hints], _constant)
        self.assertEqual(index.search_all(["云层"], limit=3), prose)
        self.assertEqual(index.search_all(["沙丘"], limit=3), hints)
        self.assertEqual(index.search_all(["沙丘"], limit=4), [*hints, prose[0]])

    def test_caller_cannot_change_snapshot_or_quotation(self):
        body = _record("A", text="　如为夜间，\n蓝点无效。 ")
        expected = body.copy()
        index = HybridIndex([body], _constant)
        body["text"] = "后改"
        result = index.search_all(["夜间"])
        self.assertEqual(result, [expected])
        result[0]["text"] = "另改"
        self.assertEqual(index.search_all(["夜间"]), [expected])

    def test_location_and_audience_do_not_affect_location_ranking(self):
        first = _record("A", terms="红点")
        second = _record("B", terms="青点", audience="学员", location="梅花页", version="XY-832")
        index = HybridIndex([second, first], _constant)
        self.assertEqual(index.search_all(["学员 梅花页"]), [first, second])
        self.assertEqual(index.search_all(["ｘｙ－８３２"], 1), [second])
        self.assertEqual(index.search_all(["青点"], 1), [second])

    def test_chinese_bigrams_and_audience_disambiguate_dense_ties(self):
        other = _record("A", text="沙星")
        match = _record("B", text="星沙", audience="熟手")
        index = HybridIndex([other, match], _constant)
        for query in ("星沙", "熟手", "熟"):
            self.assertEqual(index.search_all([query], 1), [match])

    def test_cosine_can_retrieve_without_lexical_overlap(self):
        other = _record("A", text="飞船")
        match = _record("B", text="彗尾")
        encode = Mock(side_effect=[[[100, 100], [3, 0]], [[2, 0]]])
        index = HybridIndex([other, match], encode)
        self.assertEqual(index.search_all(["流光"], 1), [match])

    def test_both_ranks_contribute_to_fusion(self):
        lexical = _record("A", text="彩云彩云")
        consensus = _record("B", text="彩云")
        semantic = _record("C", terms="雾霭")
        other = _record("D", terms="细雨")
        encode = Mock(side_effect=[[[0, 1], [1, 1], [1, 0], [1, 2]], [[1, 0]]])
        index = HybridIndex([lexical, consensus, semantic, other], encode)
        self.assertEqual(index.search_all(["彩云"], 1), [consensus])

    def test_batch_unique_queries_without_reserving_a_slot_for_the_first(self):
        original = _record("A", text="气旋")
        others = [_record(key, terms="紫荆") for key in "BCD"]
        encode = Mock(side_effect=[
            [[1, 0], [1, 0.2], [1, 0.3], [1, 0.4]],
            [[1, 0], [0, 1], [0, 1]],
        ])
        index = HybridIndex([original, *others], encode)
        hits = index.search_all(["台风", "紫荆", " 紫荆 ", "", "紫荆树"], limit=2)
        encode.assert_called_with(["台风", "紫荆", "紫荆树"])
        self.assertEqual(hits, [others[-1], others[-2]])

    def test_stable_ties_and_default_limit(self):
        records = [_record(str(n), terms="满月") for n in range(24)]
        expected = sorted(records, key=lambda row: row["key"])[:20]
        for items in (records, records[::-1]):
            index = HybridIndex(items, _constant)
            self.assertEqual(index.search_all(["满月"]), expected)

    def test_equal_dense_scores_at_cutoff_do_not_hide_a_lexical_match(self):
        records = [_record(str(n), terms="满月") for n in range(24)]
        match = _record("Z", terms="新月")
        index = HybridIndex([*records, match], _constant)
        self.assertEqual(index.search_all(["新月"], 1), [match])

    def test_no_empty_inference(self):
        encode = Mock(side_effect=_constant)
        self.assertEqual(HybridIndex([], encode).search_all(["蓝点"]), [])
        encode.assert_not_called()
        index = HybridIndex([_record("A", text="蓝点")], encode)
        self.assertEqual(index.search_all([]), [])
        self.assertEqual(index.search_all([" "]), [])
        self.assertEqual(index.search_all(["蓝点"], 0), [])
        encode.assert_called_once()
        self.assertEqual(index.search_all([" ", "蓝点"]), [_record("A", text="蓝点")])

    def test_reject_inconsistent_or_invalid_query_embeddings(self):
        for invalid in ([], [[1]], [[0, 0]], [[1, float("nan")]], [[1, float("inf")]]):
            with self.subTest(invalid=invalid):
                encode = Mock(side_effect=[[[1, 0]], invalid])
                index = HybridIndex([_record("A", text="白点")], encode)
                with self.assertRaises(ValueError):
                    index.search_all(["白点"])
