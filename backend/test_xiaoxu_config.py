"""Host configuration checks with a temporary synthetic corpus and no network."""

import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import MagicMock, Mock, call, patch

from fastapi.testclient import TestClient

from . import xiaoxu_config as config
from .main import create_app


class HostConfigTest(unittest.TestCase):
    def setUp(self):
        root = Path(self.enterContext(TemporaryDirectory()))
        self.path = root / "synthetic.json"
        self.settings = {"SHIXU_XIAOXU_CORPUS": str(self.path),
                         "SHIXU_XIAOXU_ENCODER": str(root),
                         "SHIXU_XIAOXU_RERANKER": str(root),
                         "DEEPSEEK_API_KEY": "synthetic-placeholder"}
        self.getenv = self.enterContext(patch.object(config.os, "getenv", side_effect=self.settings.get))
        meta = dict(title="虚构航线", version="修订版", location="路线图", audience="学员")
        self.rows = [dict(meta, key="A", text="蓝线通往灯塔。"), dict(meta, key="B", terms="灯塔")]
        self.corpus = dict(version=2, allow_remote=True, entries=self.rows, relations=[])
        self.rerank = self.enterContext(patch("backend.xiaoxu_rerank.load_reranker",
                                             return_value=lambda question, rows, limit: rows[:limit]))
        self.path.write_text(json.dumps(self.corpus), encoding="utf-8")

    def test_default_does_not_read_other_settings_or_load_models(self):
        del self.settings["SHIXU_XIAOXU_CORPUS"]
        with patch.dict(sys.modules, {"torch": None, "transformers": None}):
            self.assertIsNone(config.from_environment())
        self.getenv.assert_called_once_with("SHIXU_XIAOXU_CORPUS")

    def test_refuse_unapproved_or_malformed_corpus_before_loading_encoder(self):
        invalid = [
            {"version": 1, "entries": self.rows},
            dict(self.corpus, version=True), dict(self.corpus, version=1),
            dict(self.corpus, allow_remote_positions=1),
            dict(self.corpus, allow_remote=False, allow_remote_positions=True),
            dict(self.corpus, allow_remote=1), dict(self.corpus, relations=[{}]),
            dict(self.corpus, relations=None), dict(self.corpus, entries=self.rows * 2),
            dict(self.corpus, unexpected="extra"), dict(self.corpus, entries=[]),
            dict(self.corpus, entries=[self.rows[0], dict(self.rows[1], text="混放")]),
            dict(self.corpus, entries=[dict(self.rows[0], title="很长" * 50)]),
        ]
        duplicate = '{"allow_remote":false,' + json.dumps(self.corpus)[1:]
        with patch.object(config, "load_bge_encoder") as load:
            for content in [*map(json.dumps, invalid), duplicate, "{"]:
                with self.subTest(content=content):
                    self.path.write_text(content, encoding="utf-8")
                    with self.assertRaises(ValueError):
                        config.from_environment()
            load.assert_not_called()

    def test_explicit_config_needs_both_local_encoder_and_dedicated_key(self):
        with patch.object(config, "load_bge_encoder") as load:
            for name in ("SHIXU_XIAOXU_ENCODER", "SHIXU_XIAOXU_RERANKER", "DEEPSEEK_API_KEY"):
                with patch.dict(self.settings, {name: " "}):
                    with self.assertRaises(ValueError):
                        config.from_environment()
            load.assert_not_called()

    def test_host_connects_unified_index_and_verifier_without_calling_remote(self):
        encode = Mock(side_effect=lambda batch: [[1.0, 0.0] for _ in batch])
        with patch.object(config, "load_bge_encoder", return_value=encode), \
                patch("backend.xiaoxu_flash.DeepSeekFlash") as flash:
            reader = config.from_environment()
        flash.assert_called_once_with("synthetic-placeholder", planned=True)
        self.addCleanup(reader.catalog.close)
        self.assertTrue(reader.use_cross)
        flash.return_value.assert_not_called()
        self.assertIs(reader.complete, flash.return_value)
        self.assertFalse(reader.remote_positions)
        rows = reader.index.search_all(["灯塔"])
        self.assertCountEqual([row for row in rows if not row["key"].startswith("APP-")], self.rows)
        self.rerank.assert_called_once()
        self.assertTrue(reader.verify([]))
        self.assertTrue(reader.verify(rows[::-1]))

    def test_verify_requires_original_bytes_and_exact_rows_including_metadata(self):
        rows, verify, _, _, _, _ = config._read_corpus(self.path)
        for change in ({"text": "后改"}, {"location": "附表"}, {"key": "other"}, {"key": []}):
            self.assertFalse(verify([dict(rows[0], **change)]))
        self.assertFalse(verify([{"key": "A"}]))
        self.assertFalse(verify(None))
        original = self.path.read_bytes()
        self.path.write_bytes(original + b"\n")
        self.assertFalse(verify([]))
        self.assertFalse(verify(rows))
        self.path.write_bytes(original)
        self.assertTrue(verify(rows))
        self.path.unlink()
        self.assertFalse(verify([]))

    def test_local_library_keeps_private_data_offline_even_if_a_key_exists(self):
        self.path.write_text(json.dumps(dict(self.corpus, allow_remote=False)), encoding="utf-8")
        with patch.object(config, "load_bge_encoder", return_value=lambda batch: [[1] for _ in batch]), \
                patch("backend.xiaoxu_flash.DeepSeekFlash") as flash:
            reader = config.from_environment()
        self.assertTrue(reader.local_only)
        self.assertIsNone(reader.complete)
        flash.assert_not_called()
        self.assertNotIn(call("DEEPSEEK_API_KEY", ""), self.getenv.call_args_list)

    def test_detect_revocation_during_startup(self):
        def encode(batch):
            self.path.write_text("{}", encoding="utf-8")
            return [[1] for _ in batch]

        with patch.object(config, "load_bge_encoder", return_value=encode):
            with self.assertRaisesRegex(ValueError, "changed"):
                config.from_environment()

    def test_model_id_cannot_trigger_remote_download(self):
        with patch.dict(sys.modules, {"torch": None, "transformers": None}):
            with self.assertRaises(ValueError):
                config.load_bge_encoder(self.path.parent / "missing-model")
            with self.assertRaisesRegex(RuntimeError, "torch"):
                config.load_bge_encoder(self.path.parent)

    def test_cpu_only_safetensors_and_overflow_window_grouping(self):
        torch, transformers = MagicMock(), MagicMock()
        tokenizer = transformers.AutoTokenizer.from_pretrained.return_value
        tokenizer.model_max_length = 1024
        owners = [0] * 16 + [1]
        tokenizer.return_value = {"overflow_to_sample_mapping": owners, "input_ids": list(range(17))}
        model = transformers.AutoModel.from_pretrained.return_value
        model.cpu.return_value = model.eval.return_value = model
        model.config.max_position_embeddings = 512
        directory = self.path.parent
        with patch.dict(sys.modules, {"torch": torch, "transformers": transformers}):
            encode = config.load_bge_encoder(directory)
            with self.assertRaises(ValueError):
                encode([])
            encode(["长单元", "短单元"])
        offline = dict(local_files_only=True, trust_remote_code=False)
        transformers.AutoTokenizer.from_pretrained.assert_called_once_with(directory, use_fast=True, **offline)
        transformers.AutoModel.from_pretrained.assert_called_once_with(directory, use_safetensors=True, **offline)
        model.cpu.assert_called_once()
        model.eval.assert_called_once()
        torch.inference_mode.assert_called_once()
        tokenizer.assert_called_once_with(["长单元", "短单元"], padding=True, truncation=True,
                                          max_length=512, return_tensors="pt", return_overflowing_tokens=True)
        self.assertEqual(model.call_args_list, [call(input_ids=list(range(16))), call(input_ids=[16])])
        windows = torch.cat.return_value
        windows.new_zeros.return_value.index_add_.assert_called_once_with(0, owners, windows)


class CloudApiTest(unittest.TestCase):
    endpoint = "/api/xiaoxu"
    question = "灯塔在哪里？"

    def client(self, **options):
        root = Path(self.enterContext(TemporaryDirectory()))
        app = create_app(root / "synthetic.sqlite", **options)
        return self.enterContext(TestClient(app, base_url="http://127.0.0.1:8787"))

    def test_desktop_requires_explicit_request_even_when_host_has_opted_in(self):
        cloud = Mock(return_value=dict(kind="clarify", text="请说明航线。", sources=[]))
        client = self.client(xiaoxu_cloud=cloud)
        capabilities = client.get(self.endpoint + "/capabilities")
        self.assertEqual(capabilities.status_code, 200)
        self.assertEqual(capabilities.headers["Cache-Control"], "no-store")
        self.assertEqual(capabilities.json(), {"cloud": True})
        local = client.post(self.endpoint, json={"question": self.question})
        self.assertEqual(local.status_code, 200)
        cloud.assert_not_called()
        with patch("backend.store.session") as records, patch("backend.private_food.query") as nutrition:
            response = client.post(self.endpoint, json={"question": f" {self.question} ", "mode": "cloud"})
            records.assert_not_called()
            nutrition.assert_not_called()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        self.assertEqual(response.json(), cloud.return_value)
        cloud.assert_called_once_with(self.question)

    def test_local_library_and_remote_mode_are_mutually_exclusive(self):
        library = Mock(local_only=True, return_value=dict(kind="unknown", text="无资料", sources=[]))
        client = self.client(xiaoxu_cloud=library)
        self.assertEqual(client.get(self.endpoint + "/capabilities").json(), {"cloud": False, "library": True})
        query = {"question": self.question, "mode": "library"}
        self.assertEqual(client.post(self.endpoint, json=query).json(), library.return_value)
        self.assertEqual(client.post(self.endpoint, json=dict(query, mode="cloud")).status_code, 503)
        library.assert_called_once_with(self.question)
        remote = Mock()
        self.assertEqual(self.client(xiaoxu_cloud=remote).post(self.endpoint, json=query).status_code, 503)
        remote.assert_not_called()

    def test_unconfigured_and_phone_clients_cannot_activate_cloud(self):
        cloud = Mock()
        for options in ({}, {"phone": True, "xiaoxu_cloud": cloud}):
            with self.subTest(phone=options.get("phone", False)):
                client = self.client(**options)
                self.assertEqual(client.get(self.endpoint + "/capabilities").json(), {"cloud": False})
                self.assertEqual(client.post(self.endpoint, json={"question": self.question}).status_code, 200)
                response = client.post(self.endpoint, json={"question": self.question, "mode": "cloud"})
                self.assertEqual(response.status_code, 503)
                self.assertEqual(response.json()["error"]["code"], "cloud_unavailable")
        cloud.assert_not_called()

    def test_request_cannot_supply_extra_context_or_override_the_host(self):
        cloud = Mock()
        client = self.client(xiaoxu_cloud=cloud)
        for extra in ({"mode": "cloud", "history": []}, {"mode": "cloud", "corpus": "other"},
                      {"mode": "unsupported"}, {"meals": []}):
            with self.subTest(extra=extra):
                response = client.post(self.endpoint, json={"question": self.question, **extra})
                self.assertEqual(response.status_code, 400)
                self.assertEqual(response.json()["error"]["code"], "invalid_question")
        cloud.assert_not_called()
