"""FastAPI owns transport, credentials, cancellation and response policy."""
import asyncio
import json

import httpx
from fastapi import Request
from pydantic import BaseModel, ConfigDict, ValidationError

from .api import Problem, body
from .rules import rule

MODEL = "glm-4-flash-250414"
URL = "https://open.bigmodel.cn/api/paas/v4/chat/completions"


class Dish(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    text: str


async def generate(text, key, profile, transport, timeout):
    payload = dict(model=MODEL, stream=False, response_format={"type": "json_object"},
                   max_tokens=1600, temperature=0.1,
                   messages=rule("messages", {"text": text, "profile": profile}))
    provider_error = Problem(502, "provider_error", "AI服务调用失败，请检查本地配置或稍后重试")
    try:
        async with asyncio.timeout(timeout), httpx.AsyncClient(
                transport=transport, follow_redirects=False, trust_env=False, timeout=timeout) as client:
            async with client.stream("POST", URL, headers={"Authorization": f"Bearer {key}"},
                                     json=payload) as res:
                if res.status_code in (401, 403):
                    raise Problem(401, "authentication_failed", "AI认证或权限校验失败，请检查普通标准 API Key 类型、状态与模型权限（非 Coding Plan Key）")
                if res.status_code == 429:
                    raise Problem(429, "rate_limited", "AI服务繁忙，请稍后手动重试")
                if not res.is_success:
                    raise provider_error
                if int(res.headers.get("content-length", 0)) > 65536:
                    raise ValueError
                data = bytearray()
                async for part in res.aiter_bytes():
                    if len(data) + len(part) > 65536:
                        raise ValueError
                    data.extend(part)
        choice = json.loads(data)["choices"][0]
        msg = choice["message"]
        if (choice["finish_reason"] != "stop" or msg["role"] != "assistant"
                or msg.get("tool_calls") or not isinstance(msg["content"], str)):
            raise ValueError
        candidate = rule("candidate", {"text": text, "content": msg["content"]})
        if candidate.get("mismatch"):
            raise Problem(502, "dish_mismatch", "AI结果与当前菜品不符，已拦截，请保留草稿并重试")
        return {"suggestion": candidate, "provider": "bigmodel", "model": MODEL}
    except (TimeoutError, httpx.TimeoutException):
        raise Problem(504, "timeout", "AI响应超时，请稍后手动重试") from None
    except httpx.HTTPError:
        raise provider_error from None
    except (ValueError, TypeError, KeyError, IndexError, AttributeError, RecursionError):
        raise Problem(502, "invalid_response", "AI返回内容不完整或格式无效，请手动重试") from None


def install_dish(app, key="", profile="baseline", transport=None, timeout=20):
    if profile not in ("baseline", "general-v2"):
        raise ValueError("未知的整道菜提示版本")
    key = key.strip()
    slot = asyncio.Lock()

    @app.get("/api/ai-status")
    async def status():
        return {"configured": bool(key)}

    @app.post("/api/dish-suggestions")
    async def suggest(request: Request):
        if slot.locked():
            raise Problem(429, "busy", "已有AI请求进行中，请稍后手动重试")
        async with slot:
            try:
                text = rule("request", Dish.model_validate(await body(request)).model_dump())
            except (ValueError, ValidationError):
                raise Problem(400, "invalid_request", "只允许提交本次描述，长度为1至1000字符") from None
            question = rule("clarify", {"text": text, "configured": bool(key)})
            if question:
                return {"suggestion": question, "provider": "local", "model": "local-clarification-v1"}
            if not key:
                raise Problem(503, "not_configured", "AI服务尚未配置")
            task = asyncio.create_task(generate(text, key, profile, transport, timeout))
            try:
                while not task.done():
                    if await request.is_disconnected():
                        raise Problem(499, "cancelled", "请求已取消")
                    await asyncio.wait([task], timeout=0.05)
                return task.result()
            finally:
                task.cancel()
                await asyncio.gather(task, return_exceptions=True)
