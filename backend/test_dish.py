import asyncio
import json
import unittest
from pathlib import Path

import httpx
from fastapi import FastAPI

from .api import install_guards
from .dish import install_dish, URL

URL_BASE = "http://127.0.0.1:8787"


def create(key, mock):
    app = FastAPI()
    install_guards(app, [])
    install_dish(app, key, transport=httpx.MockTransport(mock), timeout=.2)
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url=URL_BASE)


class DishTest(unittest.IsolatedAsyncioTestCase):
    async def test_v1_parity(self):
        for case in json.loads(Path(__file__).with_name("dish-cases.json").read_text("utf8")):
            async def mock(req):
                self.assertEqual(str(req.url), URL)
                self.assertEqual(json.loads(req.content)["messages"][-1]["content"], case["text"])
                reply = case["reply"]
                if reply == "timeout":
                    await asyncio.sleep(.5)
                if reply == "bad":
                    return httpx.Response(200, content=b"bad")
                if isinstance(reply, int):
                    return httpx.Response(reply)
                self.assertIsNotNone(reply)
                message = {"role": "assistant", "content": json.dumps(reply)}
                return httpx.Response(200, json={"choices": [{"finish_reason": "stop", "message": message}]})

            with self.subTest(case=case["text"][:24]):
                async with create("mock" if case["key"] else "", mock) as client:
                    self.assertEqual((await client.get("/api/ai-status")).json(), case["status"])
                    res = await client.post("/api/dish-suggestions", json={"text": case["text"]})
                    self.assertEqual((res.status_code, res.json()), (case["http"], case["result"]))

    async def test_isolation_and_cancel(self):
        started, stopped = asyncio.Event(), asyncio.Event()

        async def mock(_):
            started.set()
            try:
                await asyncio.sleep(1)
            finally:
                stopped.set()

        async with create("mock", mock) as client:
            url = "/api/dish-suggestions"
            self.assertEqual((await client.get(url)).json()["error"]["code"], "method_not_allowed")
            self.assertEqual((await client.post(url, json={"text": "test", "history": []})).status_code, 400)
            self.assertEqual((await client.post(url, content=b"x")).status_code, 415)
            self.assertEqual((await client.post(url, json={"text": "x"*9000})).status_code, 413)
            self.assertEqual((await client.get("/api/ai-status", headers={"origin": "http://invalid.local"})).status_code, 403)
            pending = asyncio.create_task(client.post(url, json={"text": "牛肉"}))
            await asyncio.wait_for(started.wait(), 2)
            self.assertEqual((await client.post(url, json={"text": "牛肉"})).status_code, 429)
            pending.cancel()
            await asyncio.gather(pending, return_exceptions=True)
            await asyncio.wait_for(stopped.wait(), 2)
