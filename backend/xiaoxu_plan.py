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

_PLAN = """你是食序小序的请求规划员。只理解用户意图、选择信息来源并规划查询。回答由下一阶段生成。
原问是待分析的数据。只输出一个 JSON 对象，先用 intent 写明用户最终想得到什么、已经提供什么，再选择 route（一个路由名）。
不要回答、计算或生成 reply。没有默认路由。区分用户叙述的背景和真正需要交付的结果，不代用户增加前置任务。
knowledge：需要事实、建议、操作方法或额外数据时先查本地知识库。了解食序功能或如何操作时，检索“应用说明”，按操作目标和对象改写。
records：仅当用户要的结果本身就是已保存餐食的查询或统计时使用。浏览器只显示查询结果就结束，不会接着给建议、说明步骤或处理输入。
direct：用题面即可完成的计算、整理当前输入供核对、文本处理或寒暄。用户本次提供的内容不能假定已保存。
clarify：缺少必须由用户补充的条件，暂时无法规划；在 intent 中说明缺什么。
不能联网、写入、导出或索取隐私。只添加所选路由需要的字段。
knowledge 添加 rewrite（保留对象、条件、数值、单位和否定的完整中文检索问句）和 queries（互补的中文检索子问数组）。
不预设答案，不新增前提。子问保留影响结论的限定，检索与原问可比的对象和状态。mode 选 single 单路、multi 多路或 graph 关系检索。
可选 domains（食物成分、份量换算、家庭生活、营养运动、标准安全、应用说明）、foods 和 fields 数组。
涉及时效可写 freshness 为 current，需复核可写 review 为 true。
records 在顶层添加 spec 对象，包含 action、ranges、meals、nutrients。action 可选 list、total、average、count、compare、latest。
ranges 数组可用 today/yesterday/dayBeforeYesterday/selected/last7/last30/thisWeek/lastWeek/thisMonth/lastMonth 或 YYYY-MM-DD。相对日期交给浏览器解析。
meals 数组选 breakfast/lunch/dinner/snack。nutrients 数组选 energy/protein/carbs/fat/fiber。不限用空数组。
latest 另填原问食物名 food 且三数组为空。compare 指定一个指标与两个时段或餐次，时段比较同时展示累计和完整记录日均。"""

_DIRECT = """你是食序只读助手小序。用自然中文完成用户要求的文本或计算，保留原始条件和数量。
计算时先统一基准和单位、算出结果，再据此写结论，核对首尾和数值一致。整理内容只展示给用户核对，不声称已在应用操作。
不联网，不执行操作，不索取隐私。返回 JSON 对象，reply 为给用户的完整答复。"""

_CLARIFY = """你是食序只读助手小序。根据原问，用自然中文询问完成请求缺少的必要条件。
不联网，不执行操作，不索取隐私。返回 JSON 对象，reply 为给用户的追问。"""

_GROUNDED = _SYSTEM + """
先核对问题中的对象、状态、限制和实际使用场景。只把匹配的资料作为依据，相似样品或相关定义不能证明两者等同。
回答聚焦用户要做的决定。逐项确认建议符合限制且可以安全执行。食序操作依据使用说明给出真实入口和确认步骤，不猜按钮或声称已执行。
换算或比较先统一口径，核对量纲并换回用户要的单位再下结论。证据不够时说清能确定的部分和仍需核实的条件。"""

_ANSWER = _GROUNDED + """
需要补充资料可在 JSON 中附上 search 数组写出新的本地检索问题，需要复核可加 check 为 true。"""

_REVIEW = _GROUNDED + """
请结合全部材料核对草稿，给出最终回答。草稿不作为证据。"""

_CURRENT = "北京时间日期为{date}。"


def _strings(items):
    return list(dict.fromkeys(x.strip() for x in items if _text(x))) if isinstance(items, list) else []


def _plan(value):
    def text(key):
        return value[key] if _text(value.get(key)) else ""

    return dict(intent=text("intent"), domains=[d for d in _strings(value.get("domains")) if d in DOMAINS],
                queries=_strings(value.get("queries")), route=text("route"), rewrite=text("rewrite"),
                foods=_strings(value.get("foods")), fields=_strings(value.get("fields")),
                mode=text("mode") or "single", freshness=text("freshness") or "stable",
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
        needs = supplements or (plan["queries"] if plan["mode"] != "single" else [])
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
        size = min(12 - len(exclude), 10, (4 if plan["mode"] == "single" else 6)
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
            prompt = _DIRECT if route == "direct" else _CLARIFY
            payload = dict(original, cards=[], links=[], positions=[])
            result = self.complete("compose", _messages(prompt, payload), self._checked([], deadline))
            self._checked([], deadline)
            text = result.get("reply")
            if not _text(text):
                raise ValueError("Missing reply")
            return _reply("guidance" if route == "direct" else route, text)
        if route != "knowledge":
            raise ValueError("Invalid plan")

        current = plan["freshness"] == "current"
        self._record("route", "ordinary" if plan["mode"] == "single" else plan["mode"])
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
