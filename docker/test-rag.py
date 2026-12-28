"""Run via docker exec in a network-disabled RAG container. Only Flash is simulated."""
import asyncio
import json
import os
import resource
import time

import httpx
from fastapi import FastAPI

from backend.api import install_guards
from backend.xiaoxu import install_xiaoxu
from backend.xiaoxu_config import from_environment


ORIGIN = "http://127.0.0.1"
QUESTION = "每100克成熟或稍熟香蕉含多少钾？"
REWRITE = "成熟或稍熟香蕉（生）每100克的钾含量"
KEY = "test-only-not-a-real-key"


async def main():
    if not __debug__ or os.getenv("DEEPSEEK_API_KEY") != KEY:
        raise RuntimeError("Run only with assertions enabled and the CI placeholder key")
    async with httpx.AsyncClient(base_url=ORIGIN, trust_env=False) as proxy:
        caps = await proxy.get("/api/xiaoxu/capabilities")
        assert caps.raise_for_status().json() == {"cloud": True}
        assert (await proxy.get("/.env")).status_code == 404
        assert (await proxy.get("/api/xiaoxu/other")).status_code == 404

    start = time.monotonic()
    reader = from_environment()
    ready = time.monotonic()
    assert reader.use_cross and not reader.local_only
    trace, requests = {}, []
    reader._trace = trace.__setitem__

    def flash(request):
        assert request.method == "POST" and request.url == "https://api.deepseek.com/chat/completions"
        assert request.headers["Authorization"] == "Bearer " + KEY
        body = json.loads(request.content)
        assert body["model"] == "deepseek-flash" and "tools" not in body
        payload = json.loads(body["messages"][1]["content"])
        requests.append(payload)
        if len(requests) == 1:
            assert payload == {"question": QUESTION}
            result = dict(route="knowledge", mode="single", rewrite=REWRITE, domains=["食物成分"],
                          foods=["成熟或稍熟香蕉"], fields=["钾"])
        else:
            assert len(requests) == 2 and payload["question"] == QUESTION
            assert all("key" not in item and "context" not in item for item in payload["cards"])
            card = next(c for c in payload["cards"] if "FDC ID 1105314" in c["location"])
            assert "USDA" in card["title"] and "钾" in card["text"]
            result = dict(reply="模拟回复，引用所选样品。", sources=[card["id"]])
        choice = dict(finish_reason="stop", message={"content": json.dumps(result)})
        return httpx.Response(200, json={"choices": [choice]})

    reader.complete._transport = httpx.MockTransport(flash)
    app = FastAPI()
    install_guards(app, [ORIGIN])
    install_xiaoxu(app, cloud=reader)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url=ORIGIN) as client:
        response = await client.post("/api/xiaoxu", headers={"Origin": ORIGIN},
                                     json={"mode": "cloud", "question": QUESTION})
    result = response.raise_for_status().json()
    assert len(requests) == 2 and result["kind"] == "answer", trace.get("error")
    assert result["mode"] == "model" and result["text"] == "模拟回复，引用所选样品。"
    source, = result["sources"]
    card = next(c for c in requests[1]["cards"] if "FDC ID 1105314" in c["location"])
    assert source["excerpt"] == card["text"] and source["title"] == card["title"]
    assert card["location"] in source["location"]
    ranking = trace["retrieve"]
    assert ranking["target"] == REWRITE and len(ranking["cross"]) > 1
    assert set(ranking["cross"]) == set(ranking["pool"])
    assert any("FDC ID 1105314" in reader.catalog.rows[k]["location"] for k in ranking["cross"])
    print(f"RAG OK (mock Flash): index {ready-start:.1f}s, query {time.monotonic()-ready:.1f}s, "
          f"{len(ranking['cross'])} reranked, peak {resource.getrusage(resource.RUSAGE_SELF).ru_maxrss//1024} MiB")


asyncio.run(main())
