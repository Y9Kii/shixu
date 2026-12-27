"""Local, evidence-backed entity graph. Paths are retrieval traces, not new facts."""

import math
import re
import unicodedata
from collections import defaultdict
from typing import NamedTuple

from .xiaoxu_retrieval import _search_text, _snapshot, _tokens


class _Edge(NamedTuple):
    subject: str
    predicate: str
    object: str
    key: str


class _RankedPath(NamedTuple):
    cost: float
    steps: tuple[_Edge, ...]
    nodes: tuple[str, ...]


_ALIASES = {"subjectAliases", "objectAliases"}
_HOPS = 3
_BEAM = 32

# These are question forms, independent of subject matter and corpus vocabulary.
_COMPOUND = re.compile(
    r"对比|比较|相比|相较|区别|差异|异同|相同点|不同点|差多少|相差|哪[个种]更|谁更|"
    r"怎么选|如何选|换算|折合|替换|相互|关系|关联|影响|冲突|兼顾|搭配|一起|同时|"
    r"分别|各自|既.+又|又.+又|一边.+一边|.+[还又][想要需]|(?:高|低|无).{1,5}(?:高|低|无)|"
    r"(?:和|与|跟|及|、|\+).+(?:哪|更|有何|各|一样|不同|同吃|同用)|"
    r"比(?!例|值|率|重|是|为|有).+(?:高|低|多|少|好|更)|(?<![a-z])(?:vs\.?|versus|compare)(?![a-z])"
)
_QUANTITY = re.compile(r"\d+(?:\.\d+)?\s*(?:[a-zμ]+|[微毫千公]?[克升斤]|[份包袋杯枚瓶片岁天次])")
_VERSION = re.compile(r"(?<!\d)(?:19|20)\d{2}(?!\d)|v\d+(?:\.\d+)*|[新旧]版|第?[一二三四五六七八九十\d]+版")
_QUESTION = re.compile(r"怎么|如何|什么|多少|几|为啥|为何|哪里|谁|哪[些个种]|能否|是否|吗")


def _normalize(text):
    return " ".join(unicodedata.normalize("NFKC", text).casefold().split())


def _pattern(name):
    # Keep short Latin identifiers out of longer identifiers, also in mixed Chinese prose.
    left = r"(?<![a-z0-9])" if name[0].isascii() and name[0].isalnum() else ""
    right = r"(?![a-z0-9])" if name[-1].isascii() and name[-1].isalnum() else ""
    return left + re.escape(name) + right


def _trace(steps):
    return {"key": steps[-1].key, "steps": [edge._asdict() for edge in steps]}


class KnowledgeGraph:
    """Only reviewed triples connect entities. Text mentions can start or end a path."""

    def __init__(self, entries: list[dict], relations: list[dict], measurements=None):
        # _snapshot copies dictionaries, sharing immutable strings with the retrieval corpus.
        self._rows = {k: row for k, row in _snapshot(entries).items() if "text" in row}
        # Numeric table rows are direct facts. Do not turn common columns into graph hubs.
        self._samples = defaultdict(set)
        self._fields = {}
        self._subjects = {}
        for key, record in ({} if measurements is None else measurements).items():
            text = self._rows.get(key, {}).get("text", "")
            if (not isinstance(record, dict) or set(record) != {"subject", "fields"}
                    or not isinstance(record["subject"], str) or not record["subject"].strip()
                    or record["subject"] not in text or not isinstance(record["fields"], list)
                    or not record["fields"] or any(not isinstance(f, str) or not f.strip() or f not in text
                                                   for f in record["fields"])):
                raise ValueError("Invalid measurement metadata")
            self._samples[record["subject"]].add(key)
            self._subjects[key] = record["subject"]
            self._fields[key] = set(record["fields"])
        self._columns = set().union(*self._fields.values())
        self._links = defaultdict(set)
        self._mentions = defaultdict(set)
        self._starts = defaultdict(set)
        self._names = {}
        if not isinstance(relations, list):
            raise ValueError("Invalid graph relations")
        for item in relations:
            if (not isinstance(item, dict) or item.keys() - _ALIASES != set(_Edge._fields)
                    or any(not isinstance(item[f], str) or not item[f].strip() for f in _Edge._fields)
                    or item["key"] not in self._rows):
                raise ValueError("Graph relations require an approved text record")
            edge = _Edge(*(item[f] for f in _Edge._fields))
            for role in ("subject", "object"):
                node = item[role]
                aliases = item.get(role + "Aliases", [])
                if not isinstance(aliases, list):
                    raise ValueError("Invalid graph aliases")
                for alias in (node, *aliases):
                    if not isinstance(alias, str) or not alias.strip():
                        raise ValueError("Invalid graph alias")
                    if self._names.setdefault(_normalize(alias), node) != node:
                        raise ValueError("Ambiguous graph alias")
                self._links[node].add(edge)
                self._starts[edge.key].add(edge)

        # Longest match first so a compound name does not also introduce its substring.
        names = sorted(self._names, key=lambda s: (-len(s), s))
        self._matcher = re.compile("|".join(map(_pattern, names))) if names else None
        for key, row in self._rows.items():
            described = {n for edge in self._starts[key] for n in (edge.subject, edge.object)}
            for node in self._entities(row["text"]) - described:
                edge = _Edge(row["title"], "提及", node, key)
                self._mentions[node].add(edge)
                self._starts[key].add(edge)

    def _entities(self, text):
        if not self._matcher:
            return set()
        return {self._names[m[0]] for m in self._matcher.finditer(_normalize(text))}

    def is_sample(self, key):
        return key in self._fields

    def names_sample(self, question, key):
        return self._subjects[key] in question

    def measurements(self, question):
        """For an explicit named sample and column, never borrow another sample's value."""
        def mentioned(names):
            found = {name for name in names if name in question}
            return {name for name in found if not any(name != other and name in other for other in found)}

        subjects, fields = mentioned(self._samples), mentioned(self._columns)
        if not subjects or not fields:
            return {}
        # Different subjects can ask for different columns in the same question.
        return {s: {k for k in self._samples[s] if fields & self._fields[k]} for s in subjects}

    def select(self, question, ranked, limit=5):
        """Keep a whole explicit multi-entity path if reranking would cut its bridge."""
        if len(ranked) <= limit:
            return ranked
        targets = self._entities(question)
        if len(targets) < 2:
            return ranked[:limit]
        order = {row["key"]: i for i, row in enumerate(ranked)}
        options = []
        for path in self.paths(question, ranked):
            steps = path["steps"]
            if any(step["predicate"] == "提及" for step in steps):
                continue
            nodes = {s[side] for s in steps for side in ("subject", "object")}
            coverage = len(nodes & targets)
            positions = sorted({order[s["key"]] for s in steps})
            if coverage >= 2 and positions[0] < limit and len(positions) <= limit:
                options.append((-coverage, sum(positions), positions))
        if not options:
            return ranked[:limit]
        keep = set(min(options)[2])
        for i in range(limit):
            if len(keep) < limit:
                keep.add(i)
        return [ranked[i] for i in sorted(keep)]

    def is_complex(self, question: str) -> bool:
        """Choose the retrieval strategy only. A single direct fact can name both ends."""
        text = _normalize(question)
        if _COMPOUND.search(text) or any(
            len(form.findall(text)) > 1 for form in (_QUANTITY, _VERSION, _QUESTION)
        ):
            return True
        direct = self.measurements(question)
        if direct:
            return len(direct) > 1
        nodes = self._entities(text)
        if len(nodes) < 2:
            return False
        if len(nodes) > 2:
            return True
        left, right = nodes
        return self._links[left].isdisjoint(self._links[right])

    def _keys(self, rows):
        return dict.fromkeys(r["key"] for r in rows if r.get("key") in self._rows
                             and self._rows[r["key"]] == r)

    def _walk(self, question, keys, *, restrict=False):
        """Bounded beam search. Traverse both ways but preserve the sourced direction."""
        targets = self._entities(question)
        terms = {t for t in _tokens(question) if len(t) > 1 or t.isascii()}
        seed_weight = {key: 1 / (i + 1) for i, key in enumerate(keys)}
        matches = {}
        labels = {}
        adjacent = defaultdict(set)
        for node in targets:
            for edge in self._links[node]:
                if not restrict or edge.key in keys:
                    adjacent[edge.object if node == edge.subject else edge.subject].add(node)

        def priority(path):
            # Keep routes one step away from another target in a crowded beam.
            # Only completed evidence paths are ranked for output.
            covered = targets.intersection(path.nodes)
            covered.update(adjacent.get(path.nodes[-1], ()))
            return -len(covered), path

        def rank(nodes, steps):
            # Prefer bridges covering several query entities; downweight generic hubs.
            words = set()
            for edge in steps:
                if edge.key not in matches:
                    matches[edge.key] = terms.intersection(_tokens(_search_text(self._rows[edge.key])))
                if edge not in labels:
                    labels[edge] = terms.intersection(_tokens(" ".join(edge[:3])))
                words.update(matches[edge.key])
                words.update(labels[edge])
            score = 4 * len(targets.intersection(nodes)) + 2 * len(words) / max(1, len(terms))
            score += max((seed_weight.get(edge.key, 0) for edge in steps), default=0)
            score -= 0.4 * len(steps) + sum(
                min(1.5, math.log1p(len(self._links[n]) + len(self._mentions[n])) / 2)
                for n in nodes[1:-1]
            )
            return _RankedPath(-score, steps, nodes)

        frontier = [rank((node,), ()) for node in targets]
        for key in keys:
            for edge in self._starts[key]:
                a, b = edge.subject, edge.object
                if edge in self._mentions[b]:
                    frontier.append(rank((b,), (edge,)))
                else:
                    frontier.extend([rank((a, b), (edge,)), rank((b, a), (edge,))])

        for _ in range(_HOPS + 1):
            following = {}
            for _, steps, nodes in sorted(frontier, key=priority)[:_BEAM]:
                node = nodes[-1]
                if len(nodes) > 1:  # Mentions alone never establish an entity relation.
                    for edge in self._mentions[node]:
                        if (not restrict or edge.key in keys) and edge.key != steps[-1].key:
                            yield rank(nodes, steps + (edge,))
                if len(nodes) > _HOPS:
                    continue
                for edge in self._links[node]:
                    if restrict and edge.key not in keys:
                        continue
                    other = edge.object if node == edge.subject else edge.subject
                    if other in nodes:
                        # Parallel edges may represent different editions of one fact.
                        # They can close an evidence pair but cannot extend a cycle.
                        if len(nodes) == 2 and len(steps) == 1 and steps[0].key != edge.key:
                            yield rank(nodes, steps + (edge,))
                        continue
                    candidate = rank(nodes + (other,), steps + (edge,))
                    yield candidate
                    if other not in following or candidate < following[other]:
                        following[other] = candidate
            frontier = following.values()
            if not frontier:
                break

    def expand(self, question: str, seeds: list[dict], limit: int = 6):
        """Add each bridge's supporting rows before its destination, never repeat a seed."""
        if limit <= 0 or not question.strip():
            return [], []
        seen = self._keys(seeds)
        best = {}
        for candidate in self._walk(question, seen):
            # A bridge can be the middle edge between two already retrieved sources.
            key = next((e.key for e in reversed(candidate.steps) if e.key not in seen), None)
            if key is not None and (key not in best or candidate < best[key]):
                best[key] = candidate
        rows, paths = [], []
        for _, steps, _ in sorted(best.values()):
            if len({s.key for s in steps} - seen.keys()) > limit - len(rows):
                continue
            for i, step in enumerate(steps, 1):
                if step.key not in seen:
                    seen[step.key] = None
                    rows.append(self._rows[step.key].copy())
                    paths.append(_trace(steps[:i]))
            if len(rows) == limit:
                break
        return rows, paths

    def paths(self, question: str, rows: list[dict]) -> list[dict]:
        """Audit connected pairs in the final selection without outside evidence."""
        keys = self._keys(rows)
        best = {}
        for candidate in self._walk(question, keys, restrict=True):
            steps = candidate.steps
            pair = tuple(sorted((steps[0].key, steps[-1].key)))
            if pair[0] != pair[1] and (pair not in best or candidate < best[pair]):
                best[pair] = candidate
        return [_trace(p.steps) for p in sorted(best.values())]
