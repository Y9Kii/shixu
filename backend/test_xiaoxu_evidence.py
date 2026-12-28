"""Cross-channel evidence selection and display. No network or local weights."""
import unittest

from .xiaoxu_cloud import _answer
from .xiaoxu_graph import KnowledgeGraph
from .xiaoxu_rerank import fuse_candidates


def doc(key):
    return dict(key=key, title="合成图鉴", version="校样", location=key,
                audience="访客", text=f"{key}的长度为三厘米。")


class EvidenceTests(unittest.TestCase):
    def test_derivation_without_document_id_stays_uncited(self):
        calc = "按所给条件，十二个一组，三组一共三十六个。"
        reply = _answer(dict(reply=calc), [])
        self.assertEqual(reply, dict(kind="guidance", text=calc, sources=[]))

    def test_no_invented_citation_or_loss_of_independent_ideas(self):
        text = "请先核实数量。甲的长度为三厘米。共三十六个。"
        result = _answer(dict(reply=text, sources=[20, 1, 1]), [doc("甲")])
        self.assertEqual(result["text"], text)
        self.assertEqual(len(result["sources"]), 1)

    def test_hybrid_and_cross_encoder_both_influence_selection(self):
        docs = [doc(str(i)) for i in range(10)]
        graph = KnowledgeGraph(docs, [])
        final = fuse_candidates(docs, docs[::-1], graph, "海星")
        self.assertEqual(set(r["key"] for r in final[:2]), {"0", "9"})
        self.assertEqual(fuse_candidates(docs, docs[:2], graph, "海星"), docs[:2])

    def test_duplicate_sample_pressure_is_reduced_without_deleting_evidence(self):
        docs = [doc(k) for k in "甲乙丙丁戊"]
        graph = KnowledgeGraph(docs, [], {x:dict(subject=x, fields=["长度"]) for x in "甲乙丙丁"})
        ranked = fuse_candidates(docs, docs, graph, "测量的换算方式")
        self.assertIn(docs[-1], ranked[:3])
        self.assertCountEqual(ranked, docs)
        self.assertEqual(fuse_candidates(docs, docs, graph, "甲乙丙丁的长度"), docs)
