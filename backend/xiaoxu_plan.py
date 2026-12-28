"""Bounded local retrieval planning for an explicitly enabled, read-only cloud reader."""
import json
import time
from collections import Counter
from datetime import datetime, timedelta, timezone

from .xiaoxu import _reply
from .xiaoxu_catalog import DOMAINS
from .xiaoxu_cloud import (CloudReader, _answer, _cards, _chosen_positions, _directory,
                           _PRIVATE, _SYSTEM, _text)
from .xiaoxu_positions import find_positions, local_positions

_PLAN = """你是食序只读助手小序。理解用户实际诉求，自主选择 route。不能联网、写入或导出，不能索取隐私。
返回 JSON {"route":"direct","reply":"给用户的完整回答"}。按所选操作补充字段。
direct 可用原问信息直接作答，包括自己计算和解释。clarify 在 reply 中提出必要的追问。
knowledge 从本地库获取需要的事实或使用说明。给出 intent、完整改写 rewrite、检索子问数组 queries，
可选 domains（食物成分、份量换算、家庭生活、营养运动、标准安全、应用说明）、foods 和 fields 数组。
mode 选择 direct 单路、multi 多路或 graph 关系检索。涉及当前状态可写 freshness 为 current，需复核可写 review 为 true。
records 可以只读查询已保存餐食，返回 spec，浏览器执行，模型看不到记录和结果。
spec 包含 action、ranges、meals、nutrients。action 可选 list、total、average、count、compare、latest。
ranges 数组可用 today/yesterday/dayBeforeYesterday/selected/last7/last30/thisWeek/lastWeek/thisMonth 或 YYYY-MM-DD。
meals 数组选 breakfast/lunch/dinner/snack。nutrients 数组选 energy/protein/carbs/fat/fiber。不限用空数组。
latest 另填原问食物名 food 且三数组为空。比较指定一个指标与两个时段或餐次。"""

_ANSWER = _SYSTEM + """
需要补充资料可在 JSON 中附上 search 数组写出新的本地检索问题，需要复核可加 check 为 true。"""

_REVIEW = _SYSTEM + """
请结合全部材料核对草稿，给出最终回答。草稿不作为证据。"""

_CURRENT = "北京时间日期为{date}。"


def _strings(items):
    return list(dict.fromkeys(x.strip() for x in items if _text(x))) if isinstance(items, list) else []


def _plan(value):
    def text(key):
        return value[key] if _text(value.get(key)) else ""

    return dict(intent=text("intent"), domains=[d for d in _strings(value.get("domains")) if d in DOMAINS],
                queries=_strings(value.get("queries")), route=text("route"), rewrite=text("rewrite"),
                reply=text("reply"), foods=_strings(value.get("foods")), fields=_strings(value.get("fields")),
                mode=text("mode") or "direct", freshness=text("freshness") or "stable",
                review=value.get("review") is True)


def _merge(lanes, limit, exclude=()):
    """Keep first occurrence and stable citation order, including across a second search."""
    def identity(row):
        return tuple(row[k] for k in ("title", "version", "location", "audience", "text"))

    seen = {identity(row) for row in exclude}
    out = []
    for lane in lanes:
        for row in lane:
            if len(out) >= limit:
                return out
            key = identity(row)
            if key not in seen:
                seen.add(key)
                out.append(row)
    return out


def _fuse(lanes):
    """Sum reciprocal ranks, never raw model scores. The first ranking resolves ties."""
    rows, votes = {}, Counter()
    for lane in lanes:
        for rank, row in enumerate(lane, 1):
            rows.setdefault(row["key"], row)
            votes[row["key"]] += 1 / rank
    return [rows[k] for k in sorted(rows, key=votes.get, reverse=True)]


def _ids(rows):
    return [r["key"] for r in rows]


def _messages(system, obj):
    return [dict(role="system", content=system),
            dict(role="user", content=json.dumps(obj, ensure_ascii=False))]


class PlannedReader(CloudReader):
    def __init__(self, *args, catalog, use_cross=False, **kwargs):
        super().__init__(*args, **kwargs)
        self.catalog = catalog
        self.use_cross = use_cross

    def _checked(self, rows, deadline):
        if self.verify(rows) is not True:
            raise PermissionError
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise TimeoutError
        return remaining

    def _select(self, question, plan, supplements=(), *, exclude=()):
        store = self.catalog
        scope = set().union(*(store.groups[d] for d in plan["domains"]))
        target = "；".join(supplements) or plan.get("rewrite") or question.strip()
        queries = list(dict.fromkeys(supplements or [question.strip(), *plan["queries"], target]))
        global_hits, focused = self.index.lanes(queries, scope)
        samples = [] if supplements else [
            [store.rows[k] for k in store.lookup([food], plan["fields"])] for food in plan["foods"]]
        graph = plan["mode"] == "graph"
        extra = self.graph.expand(question, global_hits)[0] if graph else []
        seeds = global_hits[:2] if supplements else []
        siblings = [store.rows[k] for r in seeds for k in store.adjacent(r["key"])]
        prior = _fuse([global_hits, *focused, *samples, extra, siblings])
        pool = _merge([prior], 32, exclude)
        ranked = pool.copy()
        cross = []

        def rank(query, rows):
            if not self.use_cross or not rows:
                return rows
            ordered = self.rerank(query, rows, limit=len(rows))
            if any(row not in rows for row in ordered):
                raise ValueError("Unrecognised candidate")
            cross.extend(ordered)
            # Compare only rows scored against the same query. Keep their slots
            # in the joint ranking so a runner-up can still supply context.
            fused = _fuse([ordered, rows])
            slots = (i for i, row in enumerate(pool) if row in rows)
            for i, row in zip(slots, fused, strict=True):
                ranked[i] = row
            return fused

        # Disjoint shortlists give each distinct need its own winner. The CPU
        # scores at most one pair per record, including the full-question pass.
        needs = supplements or (plan["queries"] if plan["mode"] != "direct" else [])
        groups = [(q, lane, []) for q, lane in zip(queries, focused) if q in needs and q != target]
        # Leave the strongest joint hit in the full-question pass.
        available = set(_ids(pool[1:]))
        for _ in range(3):
            for _, lane, group in groups:
                row = next((r for r in lane if r["key"] in available), None)
                if row:
                    available.remove(row["key"])
                    group.append(row)
        winners = [rank(q, group)[0] for q, _, group in groups if group]
        rank(target, pool[:1] + [r for r in pool if r["key"] in available])
        heads = [lane[0] for food, lane in zip(plan["foods"], samples)
                 if lane and lane[0] in pool and self.graph.names_sample(food, lane[0]["key"])]
        size = min(12 - len(exclude), 10, (4 if plan["mode"] == "direct" else 6)
                   + len(queries) + int(plan["review"]))
        ranked = _merge([winners, heads, ranked], len(pool))
        ranked = self.graph.select(question, ranked, size) if graph else ranked[:size]
        prefix = "supplement" if supplements else "retrieve"
        self._record(prefix, dict(queries=queries, pool=_ids(pool), global_hits=_ids(global_hits),
                                  lanes=[_ids(lane) for lane in focused], samples=_ids(_fuse(samples)),
                                  winners=_ids(winners), target=target,
                                  cross=_ids(cross), ranked=_ids(ranked)))
        return ranked

    def _run(self, question, deadline):
        if self.local_only:
            return super()._run(question, deadline)
        original = dict(question=question)
        value = self.complete("plan", _messages(_PLAN, original), self._checked([], deadline))
        self._checked([], deadline)
        plan = _plan(value)
        self._record("plan", plan)
        route = plan["route"]
        if route == "records":
            self._record("route", route)
            spec = value.get("spec")
            # An opaque read specification only. The client validates and executes it;
            # neither the saved records nor the result can enter a model request.
            if not isinstance(spec, dict) or set(spec) - {"action", "ranges", "meals", "nutrients", "food"}:
                raise ValueError("Invalid read request")
            if "food" in spec and (not isinstance(spec["food"], str) or spec["food"] not in question):
                raise ValueError("Unsourced food")
            return dict(kind="records", spec=spec)
        if route in ("direct", "clarify"):
            self._record("route", route)
            if not plan["reply"]:
                raise ValueError("Missing reply")
            return _reply("guidance" if route == "direct" else route, plan["reply"])
        if route != "knowledge":
            raise ValueError("Invalid plan")

        current = plan["freshness"] == "current"
        self._record("route", "ordinary" if plan["mode"] == "direct" else plan["mode"])
        texts = self._select(question, plan)
        self._record("pool", _ids(texts))
        directory = find_positions(question, self.index, self.rerank, limit=12)
        self._record("directory", _ids(directory))
        positions = [] if self.remote_positions else local_positions(question, directory)
        context = ""
        if current:
            today = datetime.now(timezone(timedelta(hours=8))).date()
            context = "\n" + _CURRENT.format(date=today)

        def ask(stage, draft=None):
            self._record("selected", _ids(texts))
            ids = {k: i for i, k in enumerate(_ids(texts), 1)}
            paths = self.graph.paths(question, texts) if plan["mode"] == "graph" else []
            self._record("paths", paths)
            payload = dict(question=question, cards=_cards(texts),
                           links=[list(dict.fromkeys(ids[s["key"]] for s in p["steps"])) for p in paths],
                           positions=_directory(directory) if self.remote_positions else [])
            if draft is not None:
                payload["draft"] = draft
            messages = _messages((_REVIEW if draft is not None else _ANSWER) + context, payload)
            result = self.complete(stage, messages, self._checked(texts + directory, deadline))
            self._checked(texts + directory, deadline)
            return result

        result = ask("compose")
        seen = {question, plan["rewrite"], *plan["queries"]}
        more = [q for q in _strings(result.get("search")) if q not in seen]
        if more:
            additional = self._select(question, plan, more, exclude=texts)
            texts = _merge([texts + additional], 12)
        if more or plan["review"] or result.get("check") is True:
            draft = {k: result[k] for k in ("reply", "sources") if k in result}
            if _PRIVATE.search(json.dumps(draft, ensure_ascii=False)):
                draft = {}
            result = ask("review", draft)
        if self.remote_positions:
            positions = _chosen_positions(result.get("positions"), directory)
        self._record("positions", _ids(positions))
        return _answer(result, texts, positions)
