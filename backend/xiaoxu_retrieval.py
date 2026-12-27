"""In-memory candidate retrieval for a trusted host and its local encoder.

The host supplies approved, complete semantic units and checks permissions again
before use. Location records contain only metadata and independently written
search terms. Never supply restricted text, even to construct the index.
"""

import math
import re
import unicodedata
from collections import Counter, defaultdict
from collections.abc import Callable, Iterable


Encoder = Callable[[list[str]], Iterable[Iterable[float]]]
_FIELDS = {"key", "title", "version", "location", "audience"}
_WORDS = re.compile(r"([\u3400-\u9fff]+)|[a-z]+|\d+")


def _tokens(text):
    # 保留单字查询和相邻双字，不跨标点或字段拼接。
    for match in _WORDS.finditer(unicodedata.normalize("NFKC", text).casefold()):
        if chars := match[1]:
            yield from chars
            yield from (chars[i:i + 2] for i in range(len(chars) - 1))
        else:
            yield match[0]


def _snapshot(entries):
    groups = {"body": {}, "locate": {}}
    seen = {}
    for item in entries:
        if not isinstance(item, dict):
            raise ValueError("Invalid retrieval record")
        route, field = ("body", "text") if "text" in item else ("locate", "terms")
        if item.keys() != _FIELDS | {field} or any(
            not isinstance(value, str) or (name != "audience" and not value.strip())
            for name, value in item.items()
        ):
            raise ValueError("Invalid retrieval fields")
        key = item["key"]
        if key in seen and seen[key] != item:
            raise ValueError("Conflicting retrieval key")
        seen[key] = groups[route][key] = item.copy()
    return groups


def _vectors(encode, texts, dimension=None):
    # Accept a two-dimensional array without requiring NumPy in the base app.
    rows = []
    for row in encode(texts):
        values = tuple(map(float, row))
        if dimension is None:
            dimension = len(values)
        length = math.hypot(*values)
        if len(values) != dimension or not math.isfinite(length) or not length:
            raise ValueError("Invalid retrieval vector")
        rows.append(tuple(value / length for value in values))
    if len(rows) != len(texts):
        raise ValueError("Unexpected retrieval vector count")
    return rows


def _postings(texts):
    """Precompute each token's BM25 contribution, k1=1.2 and b=0.75."""
    counts = [Counter(_tokens(text)) for text in texts]
    average = sum(count.total() for count in counts) / len(counts) or 1
    df = Counter(term for count in counts for term in count)
    idf = {term: math.log1p((len(counts) - n + 0.5) / (n + 0.5)) for term, n in df.items()}
    postings = defaultdict(list)
    for i, count in enumerate(counts):
        k = 1.2 * (0.25 + 0.75 * count.total() / average)
        for token, freq in count.items():
            postings[token].append((i, idf[token] * freq * 2.2 / (freq + k)))
    return dict(postings)


def _rrf(votes, scores, depth):
    # Keep ties across the cutoff so the other channel can still disambiguate.
    previous = None
    for pos, index in enumerate(sorted(scores, key=scores.get, reverse=True), 1):
        if scores[index] <= 0:
            break
        if scores[index] != previous:
            if pos > depth:
                break
            previous, rank = scores[index], pos
        votes[index] += 1 / (60 + rank)


class _Partition:
    def __init__(self, records, fields, encode):
        self.records = [records[key] for key in sorted(records)]
        # Context enriches only the search representation, never the quotation.
        texts = ["\n".join(record[name] for name in fields) for record in self.records]
        self.postings = _postings(texts)
        self.vectors = _vectors(encode, texts)

    def rank(self, query, vector, depth):
        sparse = Counter()
        for token in dict.fromkeys(_tokens(query)):
            for i, score in self.postings.get(token, ()):
                sparse[i] += score
        dense = {i: math.sumprod(doc, vector) for i, doc in enumerate(self.vectors)}
        votes = Counter()
        _rrf(votes, sparse, depth)
        _rrf(votes, dense, depth)
        return votes


class HybridIndex:
    """Build once, then search within one permission class per request."""

    def __init__(self, entries: list[dict], encode: Encoder):
        groups = _snapshot(entries)  # Validate the entire input before any encoding.
        self._encode = encode
        self._partitions = {}
        for route, fields in (
            ("body", ("title", "version", "location", "audience", "text")),
            ("locate", ("title", "version", "terms")),
        ):
            if groups[route]:
                self._partitions[route] = _Partition(groups[route], fields, encode)

    def search(self, route: str, queries: list[str], limit: int = 20) -> list[dict]:
        """Return unchanged candidate copies. The first query is the original."""
        if route not in ("body", "locate"):
            raise ValueError("Invalid retrieval route")
        index = self._partitions.get(route)
        if not index or limit <= 0 or not queries or not queries[0].strip():
            return []
        unique = list(dict.fromkeys(q.strip() for q in queries if q.strip()))
        vectors = _vectors(self._encode, unique, len(index.vectors[0]))
        original, *rewrites = [
            index.rank(query, vector, max(20, limit)) for query, vector in zip(unique, vectors)
        ]
        # 改写组与原问各一票。截取前为原问排名靠前的结果留出四分之一名额。
        merged = original.copy()
        for rewrite in rewrites:
            for i, score in rewrite.items():
                merged[i] += score / len(rewrites)
        protected = set(sorted(original, key=lambda i: (-original[i], i))[:max(1, limit // 4)])
        ranked = sorted(merged, key=lambda i: (-merged[i], -original[i], i))
        remaining = [i for i in ranked if i not in protected][:limit - len(protected)]
        selected = protected.union(remaining)
        return [index.records[i].copy() for i in ranked if i in selected]
