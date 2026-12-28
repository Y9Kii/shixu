import argparse
import base64
from contextlib import closing
import sqlite3
import ipaddress
import os
import secrets
import socket
from pathlib import Path

import uvicorn
from dotenv import load_dotenv
from fastapi import Request
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles

from .main import create_app
from . import private_food


def validate_access(args, host, password, nutrition):
    if host.is_loopback:
        if args.allow_phone_nutrition:
            raise ValueError("手机查询开关仅用于受保护的局域网入口")
        return
    if not (args.web and args.cert and args.key and len(password.strip()) >= 16
            and any(host in ipaddress.ip_network(net) for net in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"))):
        raise ValueError("局域网仅允许在指定内网地址启用 HTTPS、独立口令和已构建网页")
    if bool(nutrition) != args.allow_phone_nutrition:
        raise ValueError("个人营养库默认仅限本机，手机访问需要对应授权及显式开关")


def protect_lan(app, origin, password, nutrition):
    expected = b"Basic " + base64.b64encode(("shixu:" + password).encode())

    @app.middleware("http")
    async def authenticate(request: Request, call_next):
        h = request.headers
        if (request.url.scheme != "https" or h.getlist("host") != [origin.removeprefix("https://")]
                or h.getlist("origin") not in ([], [origin])
                or (request.method not in ("GET", "HEAD") and "origin" not in h)
                or h.get("sec-fetch-site") not in (None, "none", "same-origin")):
            return Response(status_code=403)
        if len(h.getlist("authorization")) != 1 or not secrets.compare_digest(h.get("authorization", "").encode(), expected):
            return Response(status_code=401, headers={"WWW-Authenticate": 'Basic realm="Shixu"', "Cache-Control":"no-store"})
        if not nutrition and request.url.path == "/api/nutrition":
            return Response(status_code=403, headers={"Cache-Control":"no-store"})
        if nutrition and request.url.path.startswith("/api/"):
            try:
                # Cover backup and history as well as direct lookups after expiry or replacement.
                with closing(private_food.connect(private_food.PhoneLibrary(Path(nutrition).resolve()))):
                    pass
            except (ValueError, sqlite3.Error, OSError):
                return Response(status_code=403, headers={"Cache-Control":"no-store"})
        return await call_next(request)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--web", action="store_true", help="Serve the bundled OCR build")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8787)
    parser.add_argument("--origin", action="append", default=[])
    parser.add_argument("--cert")
    parser.add_argument("--key")
    parser.add_argument("--allow-phone-nutrition", action="store_true")
    args = parser.parse_args()
    load_dotenv(".env")
    host = ipaddress.IPv4Address(args.host)
    lan = not host.is_loopback
    password = os.environ.get("SHIXU_PASSWORD", "")
    nutrition = os.environ.get("SHIXU_NUTRITION_DB") or None
    try:
        validate_access(args, host, password, nutrition)
    except ValueError as exc:
        parser.error(str(exc))
    with socket.socket() as sock:
        sock.bind((args.host, args.port))
        port = sock.getsockname()[1]
        origin = f"{'https' if args.cert else 'http'}://{args.host}:{port}"
        allowed = [origin, *args.origin]
        if not lan:
            allowed += [s.strip() for s in os.getenv("AI_ALLOWED_ORIGINS", "").split(",") if s.strip()]
        from .xiaoxu_config import from_environment
        app = create_app(os.getenv("SHIXU_DB", ".shixu/data.sqlite"), allowed=allowed, nutrition=nutrition, phone=lan,
                         xiaoxu_cloud=None if lan else from_environment(),
                         key=os.getenv("BIGMODEL_API_KEY", ""),
                         profile=os.getenv("DISH_PROMPT_PROFILE", "baseline"))
        if args.web:
            app.mount("/", StaticFiles(directory=".qa/package-app/dist", html=True))

        if lan:
            protect_lan(app, origin, password, nutrition)

        config = uvicorn.Config(app, access_log=False, proxy_headers=False, server_header=False,
                                ssl_certfile=args.cert, ssl_keyfile=args.key, log_level="warning")
        sock.listen(128)
        print(origin, flush=True)
        uvicorn.Server(config).run(sockets=[sock])


if __name__ == "__main__":
    main()
