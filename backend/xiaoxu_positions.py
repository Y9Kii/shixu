"""Independent location retrieval. A search hint is not a quotable passage."""

import re
from collections import Counter

from .xiaoxu_graph import _normalize, _pattern
from .xiaoxu_retrieval import HybridIndex, _rrf


_EDITION = re.compile(r"(?<!\d)(?:19|20)\d{2}(?!\d)|(?<![a-z])v\d+(?:\.\d+)*(?!\d)")


def _headwords(row):
    return set(_normalize(row["terms"]).split())


def _matches(query, words):
    return {word for word in words if re.search(_pattern(word), query)}


def find_positions(question: str, index: HybridIndex, rerank, limit: int = 12) -> list[dict]:
    """Fuse independent hybrid and pairwise rankings, preserving explicit index terms."""
    query = _normalize(question)
    if not query or limit <= 0:
        return []
    hints = index.search_all([question], limit=4 * limit, kind="terms")
    if not hints:
        return []
    by_key = {r["key"]: r for r in hints}
    if any("terms" not in r or "text" in r for r in hints):
        raise ValueError("Expected location hints only")
    ranked = rerank(question, hints, limit=len(hints))
    if any(r != by_key.get(r["key"]) for r in ranked):
        raise ValueError("Unknown location hint")

    # A short title or a single index term can be a poor answer to a sentence
    # pair model. Keep the two retrieval signals instead of discarding either.
    votes = Counter()
    for order in (hints, ranked):
        _rrf(votes, {r["key"]: -i for i, r in enumerate(order)})
    words = {k: _headwords(r) for k, r in by_key.items()}
    direct = {k: _matches(query, ws) for k, ws in words.items()}
    # A header shared by several index entries can connect an example, a
    # definition and an exception. Only use shared terms to rank navigation.
    related = set().union(*(words[k] for k, hits in direct.items() if hits))
    _rrf(votes, {k: len(ws & related) for k, ws in words.items() if ws & related})
    editions = set(_EDITION.findall(query))

    def priority(k):
        matching_version = editions.intersection(_EDITION.findall(_normalize(by_key[k]["version"])))
        return -bool(direct[k]), -bool(matching_version), -len(direct[k]), -votes[k], k

    return [by_key[k].copy() for k in sorted(by_key, key=priority)[:limit]]


def local_positions(question: str, candidates: list[dict], limit: int = 5) -> list[dict]:
    """For offline navigation, require a literal, unambiguous index headword."""
    if limit <= 0:
        return []
    query = _normalize(question)
    editions = set(_EDITION.findall(query))
    matches = []
    for row in candidates:
        if "terms" not in row or "text" in row:
            continue
        if editions and editions.isdisjoint(_EDITION.findall(_normalize(row["version"]))):
            continue
        if any(len(w) > 1 or w == query for w in _matches(query, _headwords(row))):
            matches.append(row.copy())
    # If equally plausible versions overflow the display budget, do not
    # silently elect one version just because its candidates came first.
    if len(matches) > limit and len({r["version"] for r in matches}) > 1:
        return []
    return matches[:limit]
