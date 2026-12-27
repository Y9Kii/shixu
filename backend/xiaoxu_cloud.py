"""Opt-in cloud route. Decisions are made on the model, authority stays on the host."""
import re
import time
from threading import Lock

from . import xiaoxu_decisions as decisions
from .xiaoxu import NOTES, _compact, _INSTRUCTION, _reply, _SAFETY_TEXT
from .xiaoxu_reader import Evidence, _document, _metadata, bind_citations

# Transport guard for obvious credentials/contact data, never for deciding the topic.
_PRIVATE = re.compile(r"sk-[\w-]{12,}|[\w.+-]+@[\w.-]+\.\w+|(?<!\d)\d{11,}(?!\d)", re.I)
_MISSING = "这次没有找到可核实的依据。"
_UNAVAILABLE = "问答服务暂时不可用，请稍后再试。"
_STOP_TEXT = {"unknown": _MISSING, "safety": _SAFETY_TEXT,
              "clarify": "请补充要查的对象、适用场景或版本。"}
_HELP = [dict(key=str(i), title="食序使用说明", version="本机内置", location=n.location,
              audience="食序用户", text=n.excerpt) for i, n in enumerate(NOTES)]


def _direct(kind, text):
    if not _document(text, 300) or _PRIVATE.search(text) or re.search(r"[\[\]［］]", text):
        raise ValueError
    return _reply(kind, text)


def _place(row):
    return " · ".join(filter(None, (row["version"], row["location"], row["audience"] if "text" in row else "")))


def _cards(rows):
    # Project rather than serialize host objects. Never send DB keys, links, or private metadata.
    result = []
    for i, r in enumerate(rows, 1):
        field = "text" if "text" in r else "terms"
        if (("text" in r) == ("terms" in r) or not _metadata(r["title"], 80)
                or not _metadata(_place(r), 120) or not _document(r[field])):
            raise ValueError
        item = {k: r[k] for k in ("title", "version", "location", "audience", field)}
        if any(_PRIVATE.search(s) for s in item.values()) or (
                item["audience"] and not _metadata(item["audience"], 120)):
            raise ValueError
        result.append(dict(id=i, **item))
    return result


def _locations(rows):
    if len({(r["title"], r["version"]) for r in rows}) != 1:
        return _reply("clarify", "找到不同来源或版本，请补充要查的文件名或版本。")
    seen = set()
    sources = []
    for row in rows:
        if "text" in row or not row["version"]:
            raise ValueError
        place = _place(row)
        if place not in seen:
            sources.append(dict(title=row["title"], location=place))
            seen.add(place)
    return dict(kind="locate", text="只找到了以下位置，条款内容和适用条件请查阅对应版本原文核实。",
                sources=sources)


class CloudReader:
    """Trusted index and revocable permissions are injected by the server, never the request."""

    def __init__(self, index, verify, complete, *, trace=None):
        self.index, self.verify, self.complete = index, verify, complete
        self._trace = trace
        self._lock = Lock()

    def _record(self, name, data):
        if self._trace:
            self._trace(name, data)

    def __call__(self, question):
        if _PRIVATE.search(question) or _INSTRUCTION.search(_compact(question)):
            return _reply("clarify", "请去掉身份信息或敏感内容后再问。")
        if not self._lock.acquire(blocking=False):
            return _reply("unknown", "小序正在处理另一条问题，请稍后再试。")
        context = {}
        try:
            response = self._run(question, time.monotonic() + 23, context)
        except TimeoutError:
            self._record("error", "timeout")
            response = _reply("unknown", "这次问答超时，请稍后再试。")
        except Exception as error:
            self._record("error", type(error).__name__)
            response = _reply("unknown", _UNAVAILABLE)
        finally:
            self._lock.release()
        return {**response, **context}

    def _run(self, question, deadline, context):
        rows = []
        help_only = False

        def check():
            if time.monotonic() >= deadline:
                raise TimeoutError
            if self.verify([] if help_only else rows) is not True:
                raise PermissionError

        def complete(stage, messages):
            check()
            result = self.complete(stage, messages, deadline - time.monotonic())
            check()
            return result

        plan = decisions.plan(complete, question)
        route = plan["route"]
        self._record("route", route)
        if route == "personal":
            return _reply("personal", "请在本机查阅个人记录。")
        if route in ("clarify", "safety", "chat"):
            return _direct(route, plan["clarification"])
        help_only = route == "help"
        if route == "mixed":
            context["includeLocal"] = True
            question = "；".join(plan["queries"])

        queries = [question, *plan["queries"]]
        for retry in (False, True):
            if help_only:
                rows = _HELP
            elif route == "locate":
                rows = self.index.search("locate", queries, limit=20)
            else:
                # A natural question may need a standard even when the plan expected prose.
                rows = self.index.search("body", queries, limit=14)
                rows += self.index.search("locate", queries, limit=6)
            self._record("pool", [r["key"] for r in rows])
            if not rows:
                return _reply("unknown", _MISSING)
            choice = decisions.select(complete, question, plan, _cards(rows), retry=retry or help_only)
            action = choice["action"]
            self._record("decision", action)
            if action != "retry":
                break
            queries = [question, *choice["queries"]]
        if action not in ("answer", "locate"):
            # A stop after seeing evidence cannot smuggle an uncited answer.
            return _reply(action, _STOP_TEXT[action])
        rows = [rows[i - 1] for i in choice["ids"]]
        self._record("selected", [r["key"] for r in rows])
        check()
        if action == "locate":
            return _locations(rows)
        cards = _cards(rows)
        draft = decisions.write(complete, question, plan, cards)
        if draft["action"] != "answer":
            return _reply(draft["action"], _STOP_TEXT[draft["action"]])
        if not _document(draft["text"]) or _PRIVATE.search(draft["text"]):
            raise ValueError
        reviewed = decisions.review(complete, question, plan, cards, draft["text"])
        if reviewed["action"] != "answer":
            return _reply(reviewed["action"], _STOP_TEXT[reviewed["action"]])
        docs = [Evidence(r["title"], _place(r), r["text"]) for r in rows]
        result = bind_citations(reviewed["text"], docs)
        if not result or _PRIVATE.search(result.text):
            self._record("error", "citations")
            return _reply("unknown", "未能核实这次回答的引用。")
        check()
        return dict(kind="answer", mode="synthesis", text=result.text, sources=[
            dict(title=d.title, location=d.location, excerpt=d.excerpt) for d in result.cited])
