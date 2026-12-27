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
    def __init__(self, key, *, usage=None, transport=None):
        if not key or not key.strip() or not key.isascii() or not key.isprintable():
            raise ValueError("需要已配置的服务端密钥")
        self._key = key.strip()
        self._usage = usage
        self._transport = transport

    def __call__(self, stage, messages, remaining):
        if stage not in ("plan", "select", "write", "review") or remaining <= 0:
            raise TimeoutError
        data = dict(model=MODEL, messages=messages, temperature=0, thinking={"type": "disabled"},
                    max_tokens=1024, stream=False, response_format={"type": "json_object"})
        start = time.monotonic()
        try:
            # One request per stage. A response timeout is not grounds to submit twice.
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
