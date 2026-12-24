import asyncio
import json
from urllib.parse import urlsplit

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from starlette.requests import ClientDisconnect
from starlette.exceptions import HTTPException


class Problem(Exception):
    def __init__(self, status, code, message):
        self.status, self.code, self.message = status, code, message


def response(error):
    return JSONResponse({"error": {"code": error.code, "message": error.message}},
                        status_code=error.status, headers={"Cache-Control": "no-store"})


def install_guards(app: FastAPI, allowed):
    origins = {f"http://{host}:{port}" for host in ("127.0.0.1", "localhost") for port in (5173, 4173, 8787)}
    for origin in allowed:
        parsed = urlsplit(origin)
        if (parsed.scheme not in ("http", "https") or not parsed.hostname or parsed.username
                or origin != f"{parsed.scheme}://{parsed.netloc}" or "*" in origin):
            raise ValueError("Invalid origin")
        origins.add(origin)
    hosts = {urlsplit(o).netloc for o in origins}

    @app.exception_handler(Problem)
    async def handle(_, error):
        return response(error)

    @app.exception_handler(HTTPException)
    async def http_error(_, error):
        if error.status_code == 405:
            return response(Problem(405, "method_not_allowed", "请求方法不支持"))
        return response(Problem(error.status_code, "not_found", "接口不存在"))

    @app.middleware("http")
    async def guard(request: Request, call_next):
        h = request.headers
        if (h.get("host") not in hosts or h.get("sec-fetch-site") == "cross-site"
                or ("origin" in h and h["origin"] not in origins)):
            return response(Problem(403, "forbidden_origin", "仅允许已配置的本地应用访问"))
        path = request.url.path
        if path in {"/api/ai-status", "/api/dish-suggestions"}:
            expected = "GET" if path == "/api/ai-status" else "POST"
            if request.method != expected:
                return response(Problem(405, "method_not_allowed", "请求方法不支持"))
        if request.method == "POST" and h.get("content-type", "").split(";")[0].strip().lower() != "application/json":
            return response(Problem(415, "unsupported_media_type", "请使用JSON提交描述"))
        result = await call_next(request)
        result.headers["Cache-Control"] = "no-store"
        result.headers["X-Content-Type-Options"] = "nosniff"
        return result


async def body(request, limit=8192):
    too_large = Problem(413, "request_too_large", "描述请求过大" if limit == 8192 else "请求超过大小限制")
    try:
        if int(request.headers.get("content-length", 0)) > limit:
            raise too_large
        data = bytearray()
        async with asyncio.timeout(10):
            async for chunk in request.stream():
                if len(data) + len(chunk) > limit:
                    raise too_large
                data.extend(chunk)
        value = json.loads(data.decode("utf8"))
        json.dumps(value, ensure_ascii=False, allow_nan=False).encode("utf8")
        return value
    except ClientDisconnect:
        raise Problem(499, "cancelled", "请求已取消") from None
    except TimeoutError:
        raise Problem(408, "request_timeout", "描述提交超时") from None
    except (ValueError, RecursionError):
        raise Problem(400, "invalid_request", "只允许提交本次描述，长度为1至1000字符" if limit == 8192 else "数据格式无效") from None
