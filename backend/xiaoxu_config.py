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


def _read_corpus(path, *, include_catalog=False):
    if not path.is_file():
        raise ValueError("A reviewed corpus file is required")
    raw = path.read_bytes()
    digest = hashlib.sha256(raw).digest()
    data = json.loads(raw, object_pairs_hook=_unique_fields)
    if (not isinstance(data, dict) or type(data.get('version')) is not int
            or data["version"] != 2 or data.keys() - {"measurements", "allow_remote_positions", "search"} != {"version", "allow_remote", "entries", "relations"}
            or type(data.get("allow_remote_positions", False)) is not bool
            or (data.get("allow_remote_positions") and not data.get("allow_remote"))
            or not isinstance(data.get("measurements", {}), dict)
            or type(data["allow_remote"]) is not bool or not isinstance(data["relations"], list)
            or not isinstance(data["entries"], list) or not data["entries"]):
        raise ValueError("Expected a version 2 corpus with explicit permissions")
    from .xiaoxu_cloud import _HELP

    entries = [*data["entries"], *_HELP]
    approved = _snapshot(entries)
    if len(approved) != len(entries):
        raise ValueError("Duplicate or reserved key")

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

    result = (entries, verify, data["allow_remote"], data["relations"], data.get("measurements", {}),
              data.get("allow_remote_positions", False))
    if include_catalog or "search" in data:
        from .xiaoxu_catalog import Catalog
        catalog = Catalog(entries, result[4], data.get("search", {}))
        if include_catalog:
            return (*result, catalog)
        catalog.close()
    return result


def from_environment():
    """Return None by default. An incomplete explicit configuration fails closed."""
    source = os.getenv("SHIXU_XIAOXU_CORPUS")
    if not source:
        return None
    entries, verify, remote, relations, measurements, remote_positions, catalog = _read_corpus(
        Path(source).absolute(), include_catalog=True)
    strategy = os.getenv("SHIXU_XIAOXU_PLANNING", "").strip()
    if strategy not in ("", "hybrid", "cross"):
        raise ValueError("Invalid retrieval strategy")
    directory = os.getenv("SHIXU_XIAOXU_ENCODER", "").strip()
    weights = os.getenv("SHIXU_XIAOXU_RERANKER", "").strip()
    key = os.getenv("DEEPSEEK_API_KEY", "").strip() if remote else None
    if not directory or (not weights and strategy != "hybrid") or (remote and not key):
        raise ValueError("Configure local encoder, reranker and a server key for remote use")
    from .xiaoxu_cloud import CloudReader, _cards
    from .xiaoxu_flash import DeepSeekFlash
    from .xiaoxu_graph import KnowledgeGraph
    from .xiaoxu_rerank import load_reranker

    # Fail during configuration, before loading a model or exposing a partial index.
    for number, item in enumerate(entries, 1):
        try:
            _cards([item])
        except ValueError:
            raise ValueError(f"Invalid source metadata or content at entry {number}") from None
    graph = KnowledgeGraph(entries, relations, measurements)
    index = HybridIndex(entries, load_bge_encoder(directory), hints=catalog.hints)
    if strategy == "hybrid":
        def rerank(question, rows, limit=5):
            return rows[:limit]
    else:
        rerank = load_reranker(weights, projection=index.ranking_text)
    if not verify(entries):
        raise ValueError("Corpus changed during indexing")

    if strategy and remote:
        from .xiaoxu_plan import PlannedReader
        return PlannedReader(index, verify, DeepSeekFlash(key, planned=True), graph=graph,
                             rerank=rerank, remote_positions=remote_positions,
                             catalog=catalog, use_cross=strategy == "cross")
    catalog.close()
    return CloudReader(index, verify, DeepSeekFlash(key) if remote else None,
                       graph=graph, rerank=rerank, remote_positions=remote_positions)
