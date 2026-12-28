"""Server-only, stateless Flash calls. No browser key, tools, redirect or retry."""
import json
import time

import httpx


MODEL = "deepseek-flash"
_ENDPOINT = "https://api.deepseek.com/chat/completions"


def _unique(items):
    result = {}
    for key, value in items:
        if key in result:
            raise ValueError("Repeated field")
        result[key] = value
    return result


class DeepSeekFlash:
    def __init__(self, key, *, usage=None, transport=None, planned=False):
        self._planned = planned
        if not key or not key.strip() or not key.isascii() or not key.isprintable():
            raise ValueError("需要已配置的服务端密钥")
        self._key = key.strip()
        self._usage = usage
        self._transport = transport

    def __call__(self, stage, messages, remaining):
        stages = ("plan", "compose", "review") if self._planned else ("answer",)
        if stage not in stages or remaining <= 0:
            raise TimeoutError
        # Only the trusted reader can supply messages. Never include a search plugin.
        if [m["role"] for m in messages] != ["system", "user"]:
            raise ValueError("Invalid retrieval request")
        payload = json.loads(messages[1]["content"], object_pairs_hook=_unique)
        if stage == "plan" and set(payload) != {"question"}:
            raise ValueError("Planning only consumes a question")
        cards = [] if stage == "plan" else payload.get("cards")
        positions = payload.get("positions", [])
        if (not isinstance(cards, list) or len(cards) > (12 if self._planned else 5)
                or not isinstance(positions, list) or len(positions) > 12
                or any(not isinstance(p, dict) or set(p) != {"id", "title", "location", "terms", "version"}
                       for p in positions)
                or not isinstance(payload.get("question"), str) or not payload["question"].strip()
                or any(not isinstance(c, dict) or not isinstance(c.get("text"), str)
                       or not c["text"].strip() or "terms" in c for c in cards)):
            raise ValueError("Invalid retrieval request")
        data = dict(model=MODEL, messages=messages, temperature=0, thinking={"type": "disabled"},
                    max_tokens=1024, stream=False, response_format={"type": "json_object"})
        start = time.monotonic()
        try:
            # At most one request per stage. A response timeout is not grounds to submit twice.
            with httpx.Client(transport=self._transport, trust_env=False, follow_redirects=False,
                              timeout=remaining) as client:
                response = client.post(_ENDPOINT, headers={"Authorization": "Bearer " + self._key}, json=data)
            response.raise_for_status()
            payload = response.json()
            choice, = payload["choices"]
            if self._usage:
                usage = payload.get("usage") or {}
                self._usage(stage, {name: usage[name] for name in (
                    "prompt_tokens", "completion_tokens", "prompt_cache_hit_tokens",
                    "prompt_cache_miss_tokens", "total_tokens") if type(usage.get(name)) is int},
                    round(time.monotonic() - start, 4))
            if choice["finish_reason"] != "stop" or choice["message"].get("reasoning_content"):
                raise ValueError
            result = json.loads(choice["message"]["content"], object_pairs_hook=_unique)
            if not isinstance(result, dict):
                raise ValueError
            return result
        except httpx.TimeoutException:
            raise TimeoutError from None
        except (ValueError, KeyError, TypeError, RecursionError, httpx.HTTPError):
            raise RuntimeError("小序模型服务暂不可用") from None
