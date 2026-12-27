"""Synthetic records and model doubles. No downloads or local weights required."""

import hashlib
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import MagicMock, Mock, patch

from . import xiaoxu_rerank as rerank


def _row(key, **content):
    return dict(key=key, title="合成星图", version="修订版", location="附图", audience="学员",
                **content)


class RankingTest(unittest.TestCase):
    def test_only_approved_fields_scored_and_complete_records_returned(self):
        prose = _row("A", text="　如遇阴天，\n改看室内星图。 ")
        hint = _row("B", terms="自拟词 北极星")
        score = Mock(return_value=[-6.0, -1.0])
        rows = [prose.copy(), hint.copy()]
        ranked = rerank._ranker(score)("阴天", rows)
        score.assert_called_once_with("阴天", [
            "合成星图\n修订版\n附图\n学员\n" + prose["text"], "合成星图\n修订版\n自拟词 北极星",
        ])
        self.assertEqual(ranked, [hint, prose])
        ranked[0]["text"] = "后改"
        self.assertEqual(rows, [prose, hint])

    def test_negative_scores_ties_and_limit(self):
        rows = [_row(key, terms=key) for key in "GFEDCBA"]
        rank = rerank._ranker(lambda question, texts: [-2, -1, -2, -1, -2, -1, -3])
        self.assertEqual(rank("星空", rows), [rows[i] for i in [1, 3, 5, 0, 2]])
        self.assertEqual(rank("星空", rows, limit=1), [rows[1]])
        self.assertEqual(len(rank("星空", rows, 100)), 7)

    def test_no_inference_on_empty_input_or_bad_records(self):
        score = Mock()
        rank = rerank._ranker(score)
        prose = _row("A", text="蓝线")
        self.assertEqual(rank(" ", [prose]), [])
        self.assertEqual(rank("蓝线", []), [])
        self.assertEqual(rank("蓝线", [prose], 0), [])
        for bad in [_row("A", terms="同键"), _row("B", terms="词", text="混放"),
                    _row("B", terms="词", extra="越界")]:
            with self.assertRaises(ValueError):
                rank("蓝线", [prose, bad])
        score.assert_not_called()

    def test_wrong_score_count_and_nonfinite_values_rejected(self):
        for scores in [[], [0, 0], [float("inf")], [-float("inf")], [float("nan")]]:
            with self.subTest(scores=scores), self.assertRaises(ValueError):
                rerank._ranker(Mock(return_value=scores))("星空", [_row("A", terms="星空")])


class LocalModelTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(TemporaryDirectory()))
        self.file = self.root / "model.safetensors"
        self.file.write_bytes(b"synthetic")
        digest = hashlib.sha256(self.file.read_bytes()).hexdigest()
        self.enterContext(patch.object(rerank, "_SHA256", {self.file.name: digest}))

    def test_no_model_import_before_local_files_verified(self):
        with patch.dict(sys.modules, {"torch": None, "transformers": None}):
            with self.assertRaises(ValueError):
                rerank.load_reranker(self.root / "missing-model")
            (self.root / "README.md").write_bytes(b"")
            with self.assertRaisesRegex(RuntimeError, "torch"):
                rerank.load_reranker(self.root)
            (self.root / "adapter_config.json").write_bytes(b"{}")
            with self.assertRaisesRegex(ValueError, "extra"):
                rerank.load_reranker(self.root)
            self.file.write_bytes(b"changed")
            with self.assertRaisesRegex(ValueError, "Unexpected local"):
                rerank.load_reranker(self.root)

    def test_offline_cpu_ranker_uses_best_window_including_the_tail(self):
        torch, transformers = MagicMock(), MagicMock()
        tokenizer = transformers.AutoTokenizer.from_pretrained.return_value
        tokenizer.pad_token_id = 1
        tokenizer.num_special_tokens_to_add.return_value = 4
        tokenizer.encode.return_value = [99]
        tokenizer.return_value = {"overflow_to_sample_mapping": [0, 0, 1],
                                  "input_ids": [[9, 8, 7], [6], [5, 4]]}
        load = transformers.AutoModelForSequenceClassification.from_pretrained
        model = load.return_value.cpu.return_value.eval.return_value
        logits = model.return_value.logits
        logits.shape = (3, 1)
        values = logits.__getitem__.return_value.tolist
        values.return_value = [-5, -2, -1]
        with patch.dict(sys.modules, {"torch": torch, "transformers": transformers}):
            rank = rerank.load_reranker(self.root)
        offline = {"local_files_only": True, "trust_remote_code": False}
        transformers.AutoTokenizer.from_pretrained.assert_called_once_with(
            self.root, use_fast=True, **offline)
        load.assert_called_once_with(self.root, use_safetensors=True, **offline)
        rows = [_row("A", text="蓝星" * 800), _row("B", terms="星空")]
        self.assertEqual(rank("星空", rows, 1), [rows[0]])
        self.assertEqual(tokenizer.call_args.kwargs["truncation"], "only_second")
        self.assertTrue(tokenizer.call_args.kwargs["return_overflowing_tokens"])
        torch.tensor.assert_called_once_with([[9, 8, 7], [5, 4, 1], [6, 1, 1]])
        values.return_value = [float("nan"), -2, -1]
        with self.assertRaises(ValueError):
            rank("星空", rows)
        logits.shape = (3, 2)
        with self.assertRaises(ValueError):
            rank("星空", rows)
        tokenizer.encode.return_value = [99] * 508
        with self.assertRaisesRegex(ValueError, "capacity"):
            rank("长问", rows)
