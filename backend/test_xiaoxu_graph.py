"""Synthetic records only. No model, network, credentials or external corpus."""

import unittest

from .xiaoxu_graph import KnowledgeGraph
from .xiaoxu_retrieval import HybridIndex


def _row(key, text, version="初版"):
    return dict(key=key, title="虚构星图" + key, version=version,
                location="附图", audience="访客", text=text)


def _edge(key, subject, predicate, obj, **aliases):
    return dict(key=key, subject=subject, predicate=predicate, object=obj, **aliases)


def _keys(path):
    return [step["key"] for step in path["steps"]]


class KnowledgeGraphTest(unittest.TestCase):
    def setUp(self):
        self.rows = [
            _row("A", "灰云号停靠星沙港。"),
            _row("B", "月轮线经过星沙港。"),
            _row("C", "月轮线终点是蓝松站。"),
            _row("D", "蓝松站夜间封闭。"),
        ]
        self.edges = [
            _edge("A", "灰云号", "停靠", "星沙港", subjectAliases=["SX-1"]),
            _edge("B", "月轮线", "途经", "星沙港"),
            _edge("C", "月轮线", "终点", "蓝松站", objectAliases=["蓝站"]),
        ]
        self.graph = KnowledgeGraph(self.rows, self.edges)

    def test_keep_bridge_for_two_named_entities_in_final_ranking(self):
        filler = [_row(str(i), "支线附近。") for i in range(4)]
        graph = KnowledgeGraph(self.rows + filler, self.edges)
        ranked = [self.rows[0], *filler, self.rows[1], self.rows[2]]
        result = graph.select("灰云号和蓝松站的关系", ranked)
        self.assertEqual([r["key"] for r in result], ["A", "0", "1", "B", "C"])
        self.assertEqual(graph.select("只有一个对象灰云号", ranked), ranked[:5])

    def test_route_by_structure_and_graph_distance_instead_of_length(self):
        for question in (
            "灰云号停靠星沙港吗？", "请用通俗易懂的语言简要介绍灰云号的停靠地点。",
            "2024版每100克星豆含多少星粉？", "GB 9999-2026 在哪里查？", "月轮线是什么？",
            "星豆属于哪种食材？", "星粉比例是多少？", "星粉的百分比是多少？",
        ):
            with self.subTest(question=question):
                self.assertFalse(self.graph.is_complex(question))
        for question in (
            "灰云号到蓝站", "低雾高光", "月豆和星豆哪个好？", "云谷与月豆能一起用吗？",
            "每100g和每30g", "2022、2025版", "V1 对 V2", "停哪里，几点走？",
        ):
            with self.subTest(question=question):
                self.assertTrue(self.graph.is_complex(question))

    def test_hybrid_seed_finds_bridge_then_terminal_mention(self):
        index = HybridIndex(self.rows, lambda texts: [[1.0] for _ in texts])
        seeds = index.search_all(["灰云号"], limit=1)
        self.assertEqual(seeds, self.rows[:1])
        rows, paths = self.graph.expand("灰云号的夜间目的地", seeds)
        self.assertEqual(rows, self.rows[1:])
        self.assertEqual(_keys(paths[-1]), list("ABCD"))
        # B was traversed backwards. Preserve the actual predicate and direction.
        self.assertEqual(paths[-1]["steps"][1], self.edges[1])
        self.assertEqual(paths[-1]["steps"][3], _edge("D", "虚构星图D", "提及", "蓝松站"))
        self.assertNotIn("夜间封闭", str(paths))

    def test_text_seed_can_start_a_walk_even_without_a_query_alias(self):
        rows, paths = self.graph.expand("夜间出行路线？", self.rows[-1:])
        self.assertEqual(rows, self.rows[-2::-1])
        self.assertEqual(_keys(paths[-1]), list("DCBA"))

    def test_audit_cannot_use_an_omitted_or_changed_source(self):
        a, b, c, _ = self.rows
        question = "灰云号和蓝站的关系"
        self.assertEqual(self.graph.paths(question, [a, c]), [])
        self.assertEqual(self.graph.paths(question, [a, dict(b, text="外部修改"), c]), [])
        paths = self.graph.paths(question, [a, b, c])
        self.assertIn(_keys(paths[0]), [list("ABC"), list("CBA")])
        self.assertTrue(all(set(_keys(path)) <= set("ABC") for path in paths))
        self.assertEqual(self.graph.expand(question, self.rows), ([], []))

    def test_alias_normalization_and_identifier_boundary(self):
        self.assertTrue(self.graph.is_complex("ｓＸ－１到蓝站"))
        self.assertFalse(self.graph.is_complex("SX-10到蓝站"))
        self.assertEqual(self.graph.expand("SX-10", []), ([], []))
        self.assertEqual(self.graph.expand("ｓＸ－１", [], limit=1)[0], self.rows[:1])

    def test_longer_name_wins_and_cooccurrence_creates_no_fact(self):
        rows = [*self.rows, _row("E", "星沙基地位于蓝松站附近。"),
                _row("F", "月轮线和灰云号分别绘在图的两角。")]
        graph = KnowledgeGraph(rows, [*self.edges, _edge("E", "星沙", "基地", "蓝松站")])
        self.assertFalse(graph.is_complex("星沙港在哪里？"))
        paths = graph.paths("月轮线与灰云号", [rows[0], rows[2], rows[5]])
        self.assertEqual({frozenset(_keys(p)) for p in paths},
                         {frozenset("AF"), frozenset("CF")})
        self.assertTrue(all(s["predicate"] == "提及" for p in paths
                            for s in p["steps"] if s["key"] == "F"))
        self.assertEqual(KnowledgeGraph(rows, []).expand("灰云号与月轮线", rows[:1]), ([], []))

    def test_hub_prefers_requested_version_and_attribute_over_key_order(self):
        rows, edges = [], []
        for i in range(60):
            key = f"X{i:02}"
            rows.append(_row(key, f"月轮线早班停靠星门{i}站。", "旧版"))
            edges.append(_edge(key, "月轮线", "早班停靠", f"星门{i}站"))
        target = _row("Z", "月轮线夜班停靠远湾站。", "2027版")
        rows.append(target)
        edges.append(_edge("Z", "月轮线", "夜班停靠", "远湾站"))
        for items in (edges, edges[::-1]):
            graph = KnowledgeGraph(rows, items)
            self.assertEqual(graph.expand("2027版月轮线夜班", [], 1)[0], [target])

    def test_find_the_missing_middle_edge_between_two_crowded_hubs(self):
        rows, edges = self.rows.copy(), self.edges.copy()
        for hub in ("月轮线", "星沙港"):
            for i in range(60):
                key = hub + str(i)
                node = f"东岸{key}站"
                rows.append(_row(key, f"{node}新增{hub}班次。"))
                edges.append(_edge(key, node, "新增", hub))
        graph = KnowledgeGraph(rows, edges)
        question = "灰云号如何到蓝松站？"
        seeds = [rows[0], rows[2]]
        extra, _ = graph.expand(question, seeds, 1)
        self.assertEqual(extra, [rows[1]])
        self.assertIn(_keys(graph.paths(question, seeds + extra)[0]), [list("ABC"), list("CBA")])

    def test_parallel_sources_allow_version_comparison_without_a_cycle(self):
        first = self.rows[0]
        update = _row("X", "灰云号仅周末停靠星沙港。", "修订版")
        graph = KnowledgeGraph([first, update], [self.edges[0], dict(self.edges[0], key="X")])
        question = "新旧版停靠时间有区别吗？"
        extra, paths = graph.expand(question, [first])
        self.assertEqual(extra, [update])
        self.assertEqual(_keys(paths[0]), ["A", "X"])
        self.assertEqual(len(graph.paths(question, [first, update])), 1)

    def test_limit_never_returns_orphaned_steps_and_cycles_terminate(self):
        rows = [*self.rows, _row("E", "蓝松站供灰云号返航。")]
        graph = KnowledgeGraph(rows, [*self.edges, _edge("E", "蓝松站", "返航", "灰云号")])
        self.assertEqual(graph.expand("灰云号", rows[:1], 0), ([], []))
        for limit in (1, 2, 6):
            hits, paths = graph.expand("灰云号夜间怎么回？", rows[:1], limit)
            self.assertLessEqual(len(hits), limit)
            seen = {"A"}
            self.assertEqual(len(hits), len(paths))
            for hit, path in zip(hits, paths):
                self.assertNotIn(hit["key"], seen)
                self.assertEqual(hit["key"], path["key"])
                seen.add(hit["key"])
                self.assertTrue(set(_keys(path)) <= seen)

    def test_bad_relation_metadata_unknown_keys_and_locators_are_rejected(self):
        hint = dict(self.rows[0], key="L", terms="星沙港")
        del hint["text"]
        rows = [*self.rows, hint]
        for fields in ({"key": "L"}, {"key": "unknown"}, {"predicate": " "}, {"object": 1},
                       {"text": "附加正文"}, {"subjectAliases": "船"}, {"objectAliases": [""]},
                       {"objectAliases": ["ＳＸ-１"]}):
            with self.subTest(fields=fields), self.assertRaises(ValueError):
                KnowledgeGraph(rows, [dict(self.edges[0], **fields)])
        graph = KnowledgeGraph(rows, self.edges)
        self.assertEqual(graph.expand("寄存手续", [hint]), ([], []))
        self.assertNotIn(hint, graph.expand("星沙港", self.rows[:1])[0])

    def test_outside_changes_do_not_mutate_index_or_traces(self):
        result = self.graph.expand("灰云号", [])
        self.rows[0]["text"] = "后改"
        self.edges[0]["subjectAliases"].clear()
        result[0][0]["text"] = "也后改"
        result[1][0]["steps"][0]["predicate"] = "错误关系"
        rows, paths = self.graph.expand("sx-1", [])
        self.assertEqual(rows[0]["text"], "灰云号停靠星沙港。")
        self.assertEqual(paths[0]["steps"][0]["predicate"], "停靠")
