"""Explicit opt-in for a reviewed corpus, local BGE encoder and remote reader."""

import hashlib
import json
import os
from pathlib import Path

from .xiaoxu_retrieval import Encoder, HybridIndex, _snapshot


def load_bge_encoder(directory: str | Path) -> Encoder:
    """Load an existing, trusted BGE directory on CPU without fetching model files."""
    path = Path(directory).absolute()
    if not directory or not path.is_dir():
        raise ValueError("A local BGE model directory is required")
    try:
        import torch
        from transformers import AutoModel, AutoTokenizer
    except ImportError as exc:
        raise RuntimeError("The optional local encoder requires torch and transformers") from exc

    offline = {"local_files_only": True, "trust_remote_code": False}
    tokenizer = AutoTokenizer.from_pretrained(path, use_fast=True, **offline)
    if not tokenizer.is_fast:
        raise ValueError("The local encoder requires a fast tokenizer")
    model = AutoModel.from_pretrained(path, use_safetensors=True, **offline).cpu().eval()
    capacity = min(512, model.config.max_position_embeddings, tokenizer.model_max_length)
    batch_size = 16

    def encode(texts):
        if not texts:
            raise ValueError("Empty encoder batch")
        vectors = []
        with torch.inference_mode():
            for start in range(0, len(texts), batch_size):
                batch = texts[start:start + batch_size]
                tokens = tokenizer(batch, padding=True, truncation=True, max_length=capacity,
                                   return_tensors="pt", return_overflowing_tokens=True)
                owners = tokens.pop("overflow_to_sample_mapping")
                # Bound CPU inference even when one semantic unit spans many windows.
                chunks = []
                for offset in range(0, len(owners), batch_size):
                    inputs = {k: v[offset:offset + batch_size] for k, v in tokens.items()}
                    cls = model(**inputs).last_hidden_state[:, 0].float()
                    chunks.append(torch.nn.functional.normalize(cls, dim=1))
                windows = torch.cat(chunks)
                pooled = windows.new_zeros((len(batch), windows.size(1)))
                pooled.index_add_(0, owners, windows)
                # Normalizing the sum yields the direction of the mean CLS vector.
                vectors.append(torch.nn.functional.normalize(pooled, dim=1))
        return torch.cat(vectors).numpy()

    return encode


def _unique_fields(pairs):
    fields = dict(pairs)
    if len(fields) != len(pairs):
        raise ValueError("Duplicate corpus field")
    return fields


def _read_corpus(path):
    if not path.is_file():
        raise ValueError("A reviewed corpus file is required")
    raw = path.read_bytes()
    digest = hashlib.sha256(raw).digest()
    data = json.loads(raw, object_pairs_hook=_unique_fields)
    if (not isinstance(data, dict) or data.keys() != {"version", "allow_remote", "entries"}
            or type(data["version"]) is not int or data["version"] != 1
            or data["allow_remote"] is not True
            or not isinstance(data["entries"], list) or not data["entries"]):
        raise ValueError("Expected an explicitly approved version 1 corpus")
    groups = _snapshot(data["entries"])
    approved = groups["body"] | groups["locate"]

    def verify(rows: list[dict]) -> bool:
        if not isinstance(rows, list) or any(
            not isinstance(row, dict) or not isinstance(row.get("key"), str)
            or approved.get(row["key"]) != row for row in rows
        ):
            return False
        try:
            with path.open("rb") as source:
                return hashlib.file_digest(source, "sha256").digest() == digest
        except OSError:
            return False

    return data["entries"], verify


def from_environment():
    """Return None by default. An incomplete explicit configuration fails closed."""
    source = os.getenv("SHIXU_XIAOXU_CORPUS")
    if not source:
        return None
    entries, verify = _read_corpus(Path(source).absolute())
    directory = os.getenv("SHIXU_XIAOXU_ENCODER", "").strip()
    key = os.getenv("DEEPSEEK_API_KEY", "").strip()
    if not directory or not key:
        raise ValueError("Configure SHIXU_XIAOXU_ENCODER and DEEPSEEK_API_KEY")
    from .xiaoxu_cloud import CloudReader, _cards
    from .xiaoxu_flash import DeepSeekFlash

    # Fail during configuration, before loading a model or exposing a partial index.
    for number, item in enumerate(entries, 1):
        try:
            _cards([item])
        except ValueError:
            raise ValueError(f"Invalid source metadata or content at entry {number}") from None
    index = HybridIndex(entries, load_bge_encoder(directory))
    if not verify(entries):
        raise ValueError("Corpus changed during indexing")

    return CloudReader(index, verify, DeepSeekFlash(key))
