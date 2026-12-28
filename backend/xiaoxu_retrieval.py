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
    seen = {}
    for item in entries:
        if not isinstance(item, dict):
            raise ValueError("Invalid retrieval record")
        field = "text" if "text" in item else "terms"
        if item.keys() != _FIELDS | {field} or any(
            not isinstance(value, str) or (name != "audience" and not value.strip())
            for name, value in item.items()
        ):
            raise ValueError("Invalid retrieval fields")
        key = item["key"]
        if key in seen and seen[key] != item:
            raise ValueError("Conflicting retrieval key")
        seen[key] = item.copy()
    return seen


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


_DIGIT_NAMES = str.maketrans("0123456789", "零一二三四五六七八九")
_QUOTED_DIGITS = re.compile(r"""[“「『‘"']\s*([0-9]+)\s*[”」』’"']""")


def _index_tokens(text):
    yield from _tokens(text)
    # A quoted digit string can name a symbol or code. Index its spoken form
    # without converting measurements, page numbers or the evidence itself.
    for digits in _QUOTED_DIGITS.findall(unicodedata.normalize("NFKC", text)):
        yield from _tokens(digits.translate(_DIGIT_NAMES))


def _postings(texts):
    """Precompute each token's BM25 contribution, k1=1.2 and b=0.75."""
    counts = [Counter(_index_tokens(text)) for text in texts]
    average = sum(count.total() for count in counts) / len(counts) or 1
    df = Counter(term for count in counts for term in count)
    idf = {term: math.log1p((len(counts) - n + 0.5) / (n + 0.5)) for term, n in df.items()}
    postings = defaultdict(list)
    for i, count in enumerate(counts):
        k = 1.2 * (0.25 + 0.75 * count.total() / average)
        for token, freq in count.items():
            postings[token].append((i, idf[token] * freq * 2.2 / (freq + k)))
    return dict(postings)


def _rrf(votes, scores):
    # Equal scores share a rank, regardless of record type or input order.
    previous = None
    for pos, index in enumerate(sorted(scores, key=scores.get, reverse=True), 1):
        if scores[index] != previous:
            previous, rank = scores[index], pos
        votes[index] += 1 / (60 + rank)


def _continuation(piece, following, lead):
    """Keep local conditions at a boundary, and column labels across long tables."""
    lines = piece.splitlines()
    if "|" in lines[-1]:
        if "|" not in following.partition("\n")[0]:
            return ""
        start = len(lines) - 1
        while start and "|" in lines[start - 1]:
            start -= 1
        if not start and "|" in lead:
            return lead
        header = lines[start]
        return header + "\n" if len(header) <= 120 else ""
    previous = re.split(r"(?<=[。！？\n])", piece[:-1])[-1] + piece[-1]
    return previous + "\n" if len(previous) <= 80 else piece[-32:] + "\n"


def passages(text: str) -> list[str]:
    """Local search windows only. The original card remains the unit of evidence."""
    target = 288
    rest, lead, out = text, "", []
    while len(rest) > target:
        # Prefer paragraph, sentence/row, then clause boundaries. Keep a minimum
        # stride so repeated short lines cannot create an index row per line.
        end = target
        for breaks in (("\n\n",), "。！？\n", "；;，, "):
            cut = max(rest.rfind(c, 0, target) + len(c) for c in breaks)
            if cut >= target // 2:
                end = cut
                break
        paragraph_end = rest[:end].endswith("\n\n")
        piece, rest = rest[:end].strip(), rest[end:]
        if piece:
            out.append(lead + piece)
        lead = "" if paragraph_end or not piece else _continuation(piece, rest.lstrip(), lead)
    if rest.strip():
        out.append(lead + rest)
    return out


def _search_text(record, hints=None, *, piece=None, number=0):
    # The local description never becomes part of a candidate record or citation.
    if "terms" in record:
        return "\n".join(record[name] for name in ("title", "version", "terms"))
    parts = [record[name] for name in ("title", "version", "location", "audience")]
    parts.append(record["text"] if piece is None else piece)
    if hints and record["key"] in hints:
        context = hints[record["key"]]
        parts.append(context if isinstance(context, str) else context[number])
    return "\n".join(parts)


class HybridIndex:
    """Share one encoding and postings index across mixed or typed searches."""

    def __init__(self, entries: list[dict], encode: Encoder, *, hints=None):
        records = _snapshot(entries)  # Validate the entire input before any encoding.
        self._records = [records[key] for key in sorted(records)]
        self._owners, self._projections = [], {}
        texts = []
        for owner, row in enumerate(self._records):
            units = passages(row["text"]) if "text" in row else [None]
            local = [_search_text(row, hints, piece=unit, number=i) for i, unit in enumerate(units)]
            self._projections[row["key"]] = (row, "\n".join(local))
            self._owners.extend([owner] * len(units))
            texts.extend(local)
        self._encode = encode
        self._postings = _postings(texts) if texts else {}
        self._vectors = _vectors(encode, texts) if texts else []

    def ranking_text(self, row):
        """Only local cross-encoders may read this projection. Never send it as evidence."""
        original, text = self._projections[row["key"]]
        if original != row:
            raise ValueError("Retrieval record changed")
        return text

    def _best(self, scores):
        # A long card gets only one vote per retrieval channel, even on repeated hits.
        best = {}
        for chunk, score in scores.items():
            owner = self._owners[chunk]
            best[owner] = max(score, best.get(owner, -math.inf))
        return best

    def _ranks(self, queries, kind):
        if kind not in (None, "text", "terms"):
            raise ValueError("Invalid retrieval kind")
        indices = [i for i, owner in enumerate(self._owners) if kind is None or kind in self._records[owner]]
        unique = list(dict.fromkeys(q.strip() for q in queries if q.strip()))
        if not indices or not unique:
            return []
        vectors = _vectors(self._encode, unique, len(self._vectors[0]))
        lanes = []
        for query, vector in zip(unique, vectors):
            sparse = Counter()
            for token in dict.fromkeys(_tokens(query)):
                for i, score in self._postings.get(token, ()):
                    if kind is None or kind in self._records[self._owners[i]]:
                        sparse[i] += score
            dense = {i: math.sumprod(self._vectors[i], vector) for i in indices}
            lanes.append((self._best(sparse), self._best(dense)))
        return lanes

    def _top(self, votes, limit):
        ids = sorted(votes, key=lambda i: (-votes[i], i))
        return [self._records[i].copy() for i in ids[:limit]]

    def search_all(self, queries: list[str], limit: int = 20, *, kind=None) -> list[dict]:
        """Limit the ranking domain before fusion, never after the top-k cut."""
        if limit <= 0:
            return []
        votes = Counter()
        for sparse, dense in self._ranks(queries, kind):
            _rrf(votes, sparse)
            _rrf(votes, dense)
        return self._top(votes, limit)

    def lanes(self, queries, scope, limit=20):
        """One encoding per unique query. Keep both unfiltered and domain-specific ranks."""
        combined = Counter()
        focused = []
        for sparse, dense in self._ranks(queries, "text"):
            channel = Counter()
            for scores in (sparse, dense):
                _rrf(combined, scores)
                if scope:
                    scores = {i: v for i, v in scores.items() if self._records[i]["key"] in scope}
                _rrf(channel, scores)
            focused.append(self._top(channel, limit))
        return self._top(combined, limit), focused
