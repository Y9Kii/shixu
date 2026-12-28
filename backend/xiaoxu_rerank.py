"""Optional, offline Chinese/multilingual cross-encoder for approved candidates."""

import hashlib
import math
from pathlib import Path

from .xiaoxu_retrieval import _search_text, _snapshot


# https://huggingface.co/cross-encoder/mmarco-mMiniLMv2-L12-H384-v1
# Apache-2.0, revision 1427fd652930e4ba29e8149678df786c240d8825
_SHA256 = {
    "config.json": "cc2cfe51aa3fd759d21d21acf5dfd6994aa67a3c9210636d22e143699d336c77",
    "model.safetensors": "5daeca2481a76b5976a2bdc32f0a78532b6716da4f8cd3ff59460ef8d2f359b4",
    "special_tokens_map.json": "378eb3bf733eb16e65792d7e3fda5b8a4631387ca04d2015199c4d4f22ae554d",
    "tokenizer.json": "62c24cdc13d4c9952d63718d6c9fa4c287974249e16b7ade6d5a85e7bbb75626",
    "tokenizer_config.json": "e7fbfbfa6347b4e414c1cee50d142e2c2f9a895dad68b068ae83a8b564c3837e",
}
_CAPACITY = 512
_BATCH = 8


def _check_files(path):
    if not path.is_dir():
        raise ValueError("A local reranker directory is required")
    for name, digest in _SHA256.items():
        file = path / name
        if not file.is_file():
            raise ValueError("Missing local reranker file")
        with file.open("rb") as source:
            if hashlib.file_digest(source, "sha256").hexdigest() != digest:
                raise ValueError("Unexpected local reranker file")
    # Do not let a sidecar adapter or tokenizer configuration change the pinned model.
    for file in path.iterdir():
        if (file.name not in _SHA256 and file.suffix.lower() not in {".md", ".txt"}
                and file.name not in {"LICENSE", "NOTICE", ".gitattributes"}):
            raise ValueError("Unexpected extra reranker file")


def _ranker(score, projection=_search_text):
    def rerank(question: str, rows: list[dict], limit: int = 5) -> list[dict]:
        if not question.strip() or not rows or limit <= 0:
            return []
        candidates = list(_snapshot(rows).values())
        # Local context can guide ranking, but only the original records leave this function.
        scores = score(question, [projection(row) for row in candidates])
        if len(scores) != len(candidates) or not all(math.isfinite(x) for x in scores):
            raise ValueError("Invalid reranker scores")
        # Raw logits can all be negative. Break ties in the original retrieval order.
        order = sorted(range(len(scores)), key=scores.__getitem__, reverse=True)
        return [candidates[i] for i in order[:limit]]

    return rerank


def fuse_candidates(candidates, reranked, graph, question):
    """Combine hybrid and cross-encoder ranks without comparing incompatible raw scores.

    Avoid treating a long list of unrequested measurements as independent evidence.
    Only rows returned by the reranker are eligible. Explicit subjects can coexist.
    """
    prior = {row["key"]: i for i, row in enumerate(candidates, 1)}
    scores = {row["key"]: 1 / i + 1 / prior[row["key"]]
              for i, row in enumerate(reranked, 1)}
    ordered = sorted(reranked, key=lambda row: -scores[row["key"]])
    repeats = 0
    for row in ordered:
        key = row["key"]
        if graph.is_sample(key) and not graph.names_sample(question, key):
            repeats += 1
            scores[key] /= repeats
    return sorted(ordered, key=lambda row: -scores[row["key"]])


def load_reranker(path: str | Path, *, projection=_search_text):
    """Verify local mMARCO weights once and return a reusable CPU ranker."""
    directory = Path(path).absolute()
    _check_files(directory)
    try:
        import torch
        from transformers import AutoModelForSequenceClassification, AutoTokenizer
    except ImportError as exc:
        raise RuntimeError("The optional local reranker requires torch and transformers") from exc

    offline = {"local_files_only": True, "trust_remote_code": False}
    tokenizer = AutoTokenizer.from_pretrained(directory, use_fast=True, **offline)
    if not tokenizer.is_fast:
        raise ValueError("The local reranker requires a fast tokenizer")
    model = AutoModelForSequenceClassification.from_pretrained(
        directory, use_safetensors=True, **offline
    ).cpu().eval()

    def score(question, texts):
        # Keep the entire query in every window, including the tail of a long record.
        space = (_CAPACITY - tokenizer.num_special_tokens_to_add(pair=True)
                 - len(tokenizer.encode(question, add_special_tokens=False)))
        if space <= 0:
            raise ValueError("Question exceeds reranker capacity")
        encoded = tokenizer(
            [question] * len(texts), texts, max_length=_CAPACITY, truncation="only_second",
            stride=min(32, space // 4), return_overflowing_tokens=True, return_attention_mask=False,
        )
        windows = list(zip(encoded["overflow_to_sample_mapping"], encoded["input_ids"], strict=True))
        # Length grouping avoids padding every short location hint to a full page.
        windows.sort(key=lambda item: len(item[1]), reverse=True)
        maxima = [-math.inf] * len(texts)
        with torch.inference_mode():
            for offset in range(0, len(windows), _BATCH):
                batch = windows[offset:offset + _BATCH]
                width = len(batch[0][1])
                ids = torch.tensor([row + [tokenizer.pad_token_id] * (width - len(row))
                                    for _, row in batch])
                logits = model(input_ids=ids, attention_mask=ids.ne(tokenizer.pad_token_id)).logits
                if logits.shape != (len(batch), 1):
                    raise ValueError("Unexpected reranker output shape")
                for (owner, _), value in zip(batch, logits[:, 0].tolist(), strict=True):
                    if not math.isfinite(value):
                        raise ValueError("Invalid reranker logit")
                    maxima[owner] = max(maxima[owner], value)
        return maxima

    return _ranker(score, projection)
