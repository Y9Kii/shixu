import argparse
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


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--web", action="store_true", help="Serve the bundled OCR build")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8787)
    parser.add_argument("--origin", action="append", default=[])
    parser.add_argument("--cert")
    parser.add_argument("--key")
    args = parser.parse_args()
    load_dotenv(".env")
    host = ipaddress.IPv4Address(args.host)
    lan = not host.is_loopback
    password = os.environ.get("SHIXU_PASSWORD", "")
    nutrition = os.environ.get("SHIXU_NUTRITION_DB") or None
    if lan and nutrition is not None:
        parser.error("个人营养库仅供本机回环服务使用")
    if lan and (not args.web or not args.cert or not args.key or len(password) < 16
                or not host.is_private or host.is_unspecified or host.is_link_local):
        parser.error("局域网仅允许在指定内网地址启用 HTTPS、独立口令和已构建网页")
    with socket.socket() as sock:
        sock.bind((args.host, args.port))
        port = sock.getsockname()[1]
        origin = f"{'https' if args.cert else 'http'}://{args.host}:{port}"
        allowed = [origin, *args.origin]
        if not lan:
            allowed += [s.strip() for s in os.getenv("AI_ALLOWED_ORIGINS", "").split(",") if s.strip()]
        app = create_app(os.getenv("SHIXU_DB", ".shixu/data.sqlite"), allowed=allowed, nutrition=nutrition,
                         key=os.getenv("BIGMODEL_API_KEY", ""),
                         profile=os.getenv("DISH_PROMPT_PROFILE", "baseline"))
        if args.web:
            app.mount("/", StaticFiles(directory=".qa/package-app/dist", html=True))

        if lan:
            import base64
            expected = b"Basic " + base64.b64encode(("shixu:" + password).encode())

            @app.middleware("http")
            async def authenticate(request: Request, call_next):
                if request.headers.get("host") != f"{host}:{port}" or request.headers.get("origin", origin) != origin:
                    return Response(status_code=403)
                if not secrets.compare_digest(request.headers.get("authorization", "").encode(), expected):
                    return Response(status_code=401, headers={"WWW-Authenticate": 'Basic realm="Shixu"'})
                return await call_next(request)

        config = uvicorn.Config(app, access_log=False, proxy_headers=False, server_header=False,
                                ssl_certfile=args.cert, ssl_keyfile=args.key, log_level="warning")
        sock.listen(128)
        print(origin, flush=True)
        uvicorn.Server(config).run(sockets=[sock])


if __name__ == "__main__":
    main()
