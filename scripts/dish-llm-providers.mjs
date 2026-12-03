import { DISH_SYSTEM_PROMPT } from "../server/dishAi.mjs";
import { generalPromptMessages } from './bigmodel-general-prompt.mjs';

export class EvaluationProviderError extends Error {
  constructor(provider, status, code, message) {
    super(message);
    this.name = "EvaluationProviderError";
    this.provider = provider;
    this.status = status;
    this.code = code;
  }
}

export const DISH_RESPONSE_JSON_SCHEMA = Object.freeze({
  type: "object",
  additionalProperties: false,
  required: ["version", "dishName", "summary", "ingredients", "questions"],
  properties: {
    version: { type: "integer", enum: [1] },
    dishName: { type: "string", minLength: 1, maxLength: 100 },
    summary: { type: "string", minLength: 1, maxLength: 30 },
    ingredients: {
      type: "array",
      maxItems: 8,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "amount", "unit", "preparation", "quantityBasis", "reason"],
        properties: {
          name: { type: "string", minLength: 1, maxLength: 100 },
          amount: { anyOf: [{ type: "number", minimum: 0, maximum: 100000 }, { type: "null" }] },
          unit: { type: "string", enum: ["g", "ml", "piece"] },
          preparation: { type: "string", maxLength: 25 },
          quantityBasis: { type: "string", enum: ["provided", "estimated", "unknown"] },
          reason: { type: "string", minLength: 1, maxLength: 25 },
        },
      },
    },
    questions: { type: "array", maxItems: 2, items: { type: "string", minLength: 1, maxLength: 300 } },
  },
});

export const EVALUATION_PROVIDERS = Object.freeze({
  bigmodel: Object.freeze({
    id: "bigmodel",
    endpoint: "https://open.bigmodel.cn/api/paas/v4/chat/completions",
    model: "glm-4-flash-250414",
    keyEnv: "BIGMODEL_API_KEY",
    mode: "json_object",
    pricingUrl: "https://docs.bigmodel.cn/cn/guide/start/pricing",
  }),
  groq: Object.freeze({
    id: "groq",
    endpoint: "https://api.groq.com/openai/v1/chat/completions",
    model: "qwen/qwen3.8-27b",
    keyEnv: "GROQ_API_KEY",
    mode: "json_schema",
    pricingUrl: "https://console.groq.com/docs/billing-faqs",
  }),
  modelscope: Object.freeze({
    id: "modelscope",
    endpoint: "https://api-inference.modelscope.cn/v1/chat/completions",
    model: "Qwen/Qwen3.8-27B",
    keyEnv: "MODELSCOPE_TOKEN",
    mode: "prompt_json",
    pricingUrl: "https://modelscope.cn/posts/1409",
  }),
  siliconflow: Object.freeze({
    id: "siliconflow",
    endpoint: "https://api.siliconflow.cn/v1/chat/completions",
    model: "XingChenAGI/Xing4.0-29B",
    keyEnv: "SILICONFLOW_API_KEY",
    mode: "json_object",
    pricingUrl: "https://cloud.siliconflow.cn/open/models?types=chat",
  }),
});

export function getEvaluationProvider(id) {
  const provider = EVALUATION_PROVIDERS[id];
  if (!provider) throw new TypeError("不支持的验收提供商");
  return provider;
}

async function boundedJson(response, maxBytes, signal) {
  const declared = Number(response.headers.get("content-length"));
  if (declared > maxBytes || !response.body) {
    void response.body?.cancel().catch(() => {});
    throw new Error("invalid body");
  }
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  const abort = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", abort, { once: true });
  try {
    signal.throwIfAborted();
    for (;;) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) throw new Error("large body");
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    signal.removeEventListener("abort", abort);
    reader.releaseLock();
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function providerError(provider, response) {
  void response.body?.cancel().catch(() => {});
  if (response.status === 401) {
    return new EvaluationProviderError(provider.id, 401, "authentication_failed", "验收提供商认证失败");
  }
  if (response.status === 403) {
    return new EvaluationProviderError(provider.id, 403, "access_forbidden", "验收提供商拒绝当前访问");
  }
  if (response.status === 429) {
    return new EvaluationProviderError(provider.id, 429, "rate_limited", "验收提供商已限流，批次停止");
  }
  return new EvaluationProviderError(provider.id, 502, "provider_error", "验收提供商调用失败");
}

export async function requestEvaluationCandidate(providerId, input, {
  ...options
} = {}) {
  return requestCandidate(providerId, input, options, false);
}

export async function requestGeneralPromptCandidate(input, options = {}) {
  return requestCandidate('bigmodel', input, options, true);
}

async function requestCandidate(providerId, input, {
  apiKey,
  fetchImpl = fetch,
  timeoutMs = 20000,
  now = () => performance.now(),
} = {}, generalPrompt = false) {
  const provider = getEvaluationProvider(providerId);
  if (!apiKey?.trim()) throw new EvaluationProviderError(provider.id, 503, "not_configured", "验收提供商尚未配置");
  if (typeof input !== "string" || !input.trim() || input.length > 1000) {
    throw new EvaluationProviderError(provider.id, 400, "invalid_request", "验收菜名无效");
  }
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > 60000) {
    throw new EvaluationProviderError(provider.id, 400, "invalid_request", "验收超时时限无效");
  }

  const body = {
    model: provider.model,
    stream: false,
    max_tokens: 1600,
    temperature: 0.1,
    messages: [{ role: "system", content: DISH_SYSTEM_PROMPT }, { role: "user", content: input }],
  };
  if (generalPrompt) {
    body.messages = generalPromptMessages(input);
    body.do_sample = false;
    delete body.temperature;
  }
  if (provider.mode === "json_schema") {
    body.response_format = {
      type: "json_schema",
      json_schema: { name: "dish_suggestion", strict: true, schema: DISH_RESPONSE_JSON_SCHEMA },
    };
  } else if (provider.mode === "json_object") {
    body.response_format = { type: "json_object" };
  } else if (provider.mode === "prompt_json") {
    body.chat_template_kwargs = { enable_thinking: false };
  } else {
    throw new EvaluationProviderError(provider.id, 500, "invalid_provider_config", "验收提供商配置无效");
  }

  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(), timeoutMs);
  const started = now();
  try {
    const response = await fetchImpl(provider.endpoint, {
      method: "POST",
      redirect: "error",
      signal: deadline.signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey.trim()}` },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw providerError(provider, response);

    let envelope;
    try {
      envelope = await boundedJson(response, 65536, deadline.signal);
    } catch {
      deadline.signal.throwIfAborted();
      throw new EvaluationProviderError(provider.id, 502, "invalid_response", "验收提供商响应格式无效");
    }
    const choice = envelope?.choices?.[0];
    if (envelope?.choices?.length !== 1 || choice?.finish_reason !== "stop" ||
        choice.message?.role !== "assistant" || choice.message?.tool_calls?.length ||
        typeof choice.message?.content !== "string") {
      throw new EvaluationProviderError(provider.id, 502, "invalid_response", "验收提供商响应格式无效");
    }
    return {
      provider: provider.id,
      model: provider.model,
      content: choice.message.content,
      durationMs: Math.max(0, now() - started),
    };
  } catch (error) {
    if (deadline.signal.aborted) {
      throw new EvaluationProviderError(provider.id, 504, "timeout", "验收提供商响应超时");
    }
    if (error instanceof EvaluationProviderError) throw error;
    throw new EvaluationProviderError(provider.id, 502, "provider_error", "验收提供商调用失败");
  } finally {
    clearTimeout(timer);
  }
}
