import test from "node:test";
import assert from "node:assert/strict";

async function loadProviders() {
  try {
    return await import("./dish-llm-providers.mjs");
  } catch (error) {
    if (error?.code === "ERR_MODULE_NOT_FOUND") return {};
    throw error;
  }
}

const validContent = (dishName = "番茄炒鸡蛋") => JSON.stringify({
  version: 1,
  dishName,
  summary: "候选待核对",
  ingredients: [{ name: "番茄", amount: null, unit: "g", preparation: "生原料", quantityBasis: "unknown", reason: "数量未提供" }],
  questions: [],
});
const upstream = (content = validContent(), patch = {}) => Response.json({
  model: "synthetic-model",
  choices: [{ finish_reason: "stop", message: { role: "assistant", content }, ...patch }],
});

async function providerModule() {
  const module = await loadProviders();
  assert.equal(typeof module.requestEvaluationCandidate, "function", "evaluation provider adapter is not implemented");
  return module;
}

test("uses only the fixed Groq endpoint, model and strict schema", async () => {
  const { requestEvaluationCandidate } = await providerModule();
  let captured;
  const ticks = [100, 125];
  const result = await requestEvaluationCandidate("groq", "豆腐脑", {
    apiKey: "synthetic-secret-marker",
    now: () => ticks.shift(),
    endpoint: "https://example.invalid",
    model: "paid-model",
    fetchImpl: async (url, init) => {
      captured = { url, init, body: JSON.parse(init.body) };
      return upstream(validContent("豆腐脑"));
    },
  });
  assert.equal(captured.url, "https://api.groq.com/openai/v1/chat/completions");
  assert.equal(captured.body.model, "qwen/qwen3.8-27b");
  assert.equal(captured.body.response_format.type, "json_schema");
  assert.equal(captured.body.response_format.json_schema.strict, true);
  assert.equal(captured.body.response_format.json_schema.schema.additionalProperties, false);
  assert.equal(captured.body.stream, false);
  assert.equal(captured.body.max_tokens, 1600);
  assert.equal(captured.body.temperature, 0.1);
  assert.equal(captured.init.headers.Authorization, "Bearer synthetic-secret-marker");
  assert.deepEqual(captured.body.messages[1], { role: "user", content: "豆腐脑" });
  assert.equal(result.provider, "groq");
  assert.equal(result.model, "qwen/qwen3.8-27b");
  assert.equal(result.durationMs, 25);
});

test("uses the fixed ModelScope Qwen endpoint without an unverified response format", async () => {
  const { requestEvaluationCandidate } = await providerModule();
  let captured;
  const result = await requestEvaluationCandidate("modelscope", "豆腐脑", {
    apiKey: "synthetic-secret-marker",
    fetchImpl: async (url, init) => {
      captured = { url, init, body: JSON.parse(init.body) };
      return upstream(validContent("豆腐脑"));
    },
  });

  assert.equal(captured.url, "https://api-inference.modelscope.cn/v1/chat/completions");
  assert.equal(captured.body.model, "Qwen/Qwen3.8-27B");
  assert.equal(captured.body.stream, false);
  assert.equal(captured.body.max_tokens, 1600);
  assert.equal(captured.body.temperature, 0.1);
  assert.deepEqual(captured.body.chat_template_kwargs, { enable_thinking: false });
  assert.equal(Object.hasOwn(captured.body, "response_format"), false);
  assert.equal(captured.init.headers.Authorization, "Bearer synthetic-secret-marker");
  assert.equal(result.provider, "modelscope");
  assert.equal(result.model, "Qwen/Qwen3.8-27B");
});

test("keeps every provider on its approved endpoint and model", async () => {
  const { requestEvaluationCandidate } = await providerModule();
  for (const [provider, endpoint, model] of [
    ["bigmodel", "https://open.bigmodel.cn/api/paas/v4/chat/completions", "glm-4-flash-250414"],
    ["siliconflow", "https://api.siliconflow.cn/v1/chat/completions", "XingChenAGI/Xing4.0-29B"],
  ]) {
    let captured;
    const result = await requestEvaluationCandidate(provider, "番茄炒鸡蛋", {
      apiKey: "synthetic-secret-marker",
      fetchImpl: async (url, init) => { captured = { url, body: JSON.parse(init.body) }; return upstream(); },
    });
    assert.equal(captured.url, endpoint);
    assert.equal(captured.body.model, model);
    assert.deepEqual(captured.body.response_format, { type: "json_object" });
    assert.equal(result.model, model);
  }
});

test("rejects unknown providers before network access", async () => {
  const { getEvaluationProvider, requestEvaluationCandidate } = await providerModule();
  assert.throws(() => getEvaluationProvider("https://example.invalid"), /不支持的验收提供商/);
  await assert.rejects(requestEvaluationCandidate("unknown", "菜", {
    apiKey: "synthetic-secret-marker",
    fetchImpl: () => assert.fail("unknown provider reached network"),
  }), /不支持的验收提供商/);
});

test("rejects a missing key without network access", async () => {
  const { requestEvaluationCandidate } = await providerModule();
  await assert.rejects(requestEvaluationCandidate("groq", "菜", {
    apiKey: " ", fetchImpl: () => assert.fail("missing key reached network"),
  }), (error) => error.code === "not_configured" && error.status === 503);
});

test("does not retry rate limits or expose credentials and upstream bodies", async () => {
  const { requestEvaluationCandidate } = await providerModule();
  let calls = 0;
  await assert.rejects(requestEvaluationCandidate("groq", "番茄炒鸡蛋", {
    apiKey: "synthetic-secret-marker",
    fetchImpl: async () => { calls++; return new Response("secret upstream detail", { status: 429 }); },
  }), (error) => error.code === "rate_limited" && error.status === 429 &&
      !JSON.stringify(error).includes("synthetic-secret-marker") && !error.message.includes("secret upstream detail"));
  assert.equal(calls, 1);
});

test("keeps authentication and access policy failures distinct", async () => {
  const { requestEvaluationCandidate } = await providerModule();
  for (const [status, code] of [[401, "authentication_failed"], [403, "access_forbidden"]]) {
    await assert.rejects(requestEvaluationCandidate("modelscope", "菜", {
      apiKey: "synthetic-secret-marker",
      fetchImpl: async () => new Response("provider private error", { status }),
    }), (error) => error.code === code && error.status === status &&
        !JSON.stringify(error).includes("synthetic-secret-marker") &&
        !error.message.includes("provider private error"));
  }
});

test("rejects oversized and malformed provider responses", async () => {
  const { requestEvaluationCandidate } = await providerModule();
  const oversized = JSON.stringify({ choices: [{ finish_reason: "stop", message: { role: "assistant", content: "x".repeat(70_000) } }] });
  await assert.rejects(requestEvaluationCandidate("groq", "菜", {
    apiKey: "synthetic-secret-marker", fetchImpl: async () => new Response(oversized),
  }), (error) => error.code === "invalid_response");
  await assert.rejects(requestEvaluationCandidate("groq", "菜", {
    apiKey: "synthetic-secret-marker", fetchImpl: async () => Response.json({ choices: [] }),
  }), (error) => error.code === "invalid_response");
});

test("cancels an oversized response stream after rejecting it", async () => {
  const { requestEvaluationCandidate } = await providerModule();
  let cancelled = false;
  const body = new ReadableStream({
    pull(controller) { controller.enqueue(new Uint8Array(65_537)); },
    cancel() { cancelled = true; },
  });
  await assert.rejects(requestEvaluationCandidate("groq", "菜", {
    apiKey: "synthetic-secret-marker", fetchImpl: async () => new Response(body),
  }), (error) => error.code === "invalid_response");
  assert.equal(cancelled, true);
});

test("aborts a single request at the configured timeout", async () => {
  const { requestEvaluationCandidate } = await providerModule();
  let calls = 0;
  await assert.rejects(requestEvaluationCandidate("groq", "菜", {
    apiKey: "synthetic-secret-marker",
    timeoutMs: 5,
    fetchImpl: async (_url, init) => {
      calls++;
      return new Promise((_resolve, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason), { once: true }));
    },
  }), (error) => error.code === "timeout" && error.status === 504);
  assert.equal(calls, 1);
});
