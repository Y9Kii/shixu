// Fixed provider adapter; credentials never enter browser code.
import { localDishClarification, parseProviderDish } from './dishProviderResult.mjs';
import { DishIdentityError } from './dishIdentity.mjs';
import { recordingClarification } from '../shared/dishPreparation.ts';
import { reconcileDishRecordingFacts } from '../shared/dishInputFacts.ts';
import { generalDishMessages } from './dishGeneralPrompt.mjs';

export class DishServiceError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'DishServiceError';
    this.status = status;
    this.code = code;
  }
}

const MODEL = 'glm-4-flash-250414';
import { DISH_SYSTEM_PROMPT } from './prompt.mjs';
export { DISH_SYSTEM_PROMPT };
async function boundedJson(response, maxBytes, signal) {
  const declared = Number(response.headers.get('content-length'));
  if (declared > maxBytes || !response.body) {
    void response.body?.cancel().catch(() => {});
    throw new Error('invalid body');
  }
  const reader = response.body.getReader();
  const chunks = []; let bytes = 0;
  const abort = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', abort, { once: true });
  try {
    signal.throwIfAborted();
    for (;;) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) throw new Error('large body');
      chunks.push(value);
    }
  } catch (error) {
    void reader.cancel().catch(() => {});
    throw error;
  } finally { signal.removeEventListener('abort', abort); reader.releaseLock(); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function validateDishPromptProfile(profile) {
  if (profile !== 'baseline' && profile !== 'general-v2') throw new TypeError('未知的整道菜提示版本');
  return profile;
}

export async function suggestDish(text, { apiKey, fetchImpl = fetch, signal, timeoutMs = 20000, responseBytes = 65536, promptProfile = 'baseline' }) {
  validateDishPromptProfile(promptProfile);
  if (signal?.aborted) throw new DishServiceError(499, 'cancelled', '请求已取消');
  const recordingQuestion = recordingClarification(text);
  if (recordingQuestion) return { suggestion: recordingQuestion, provider: 'local', model: 'local-clarification-v1' };
  if (!apiKey?.trim()) throw new DishServiceError(503, 'not_configured', 'AI服务尚未配置');
  const clarification = localDishClarification(text);
  if (clarification) return { suggestion: clarification, provider: 'local', model: 'local-clarification-v1' };
  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(), timeoutMs);
  const combined = signal ? AbortSignal.any([signal, deadline.signal]) : deadline.signal;
  try {
    combined.throwIfAborted();
    const messages = promptProfile === 'general-v2' ? generalDishMessages(text)
      : [{ role: 'system', content: DISH_SYSTEM_PROMPT }, { role: 'user', content: text }];
    const response = await fetchImpl('https://open.bigmodel.cn/api/paas/v4/chat/completions', {
      method: 'POST', redirect: 'error', signal: combined,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey.trim()}` },
      body: JSON.stringify({ model: MODEL, stream: false, response_format: { type: 'json_object' }, max_tokens: 1600, temperature: 0.1,
        messages }),
    });
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      if (response.status === 401 || response.status === 403) throw new DishServiceError(401, 'authentication_failed', 'AI认证或权限校验失败，请检查普通标准 API Key 类型、状态与模型权限（非 Coding Plan Key）');
      if (response.status === 429) throw new DishServiceError(429, 'rate_limited', 'AI服务繁忙，请稍后手动重试');
      throw new DishServiceError(502, 'provider_error', 'AI服务调用失败，请检查本地配置或稍后重试');
    }
    let suggestion;
    try {
      const envelope = await boundedJson(response, responseBytes, combined);
      const choice = envelope?.choices?.[0];
      if (choice?.finish_reason !== 'stop' || choice.message?.role !== 'assistant' ||
          choice.message?.tool_calls?.length || typeof choice.message?.content !== 'string') throw new Error('invalid completion');
      suggestion = parseProviderDish(choice.message.content, text, reconcileDishRecordingFacts);
    } catch (error) {
      combined.throwIfAborted();
      if (error instanceof DishIdentityError) throw new DishServiceError(502, 'dish_mismatch', 'AI结果与当前菜品不符，已拦截，请保留草稿并重试');
      throw new DishServiceError(502, 'invalid_response', 'AI返回内容不完整或格式无效，请手动重试');
    }
    combined.throwIfAborted();
    return { suggestion, provider: 'bigmodel', model: MODEL };
  } catch (error) {
    if (signal?.aborted) throw new DishServiceError(499, 'cancelled', '请求已取消');
    if (deadline.signal.aborted) throw new DishServiceError(504, 'timeout', 'AI响应超时，请稍后手动重试');
    if (error instanceof DishServiceError) throw error;
    throw new DishServiceError(502, 'provider_error', 'AI服务调用失败，请检查本地配置或稍后重试');
  } finally { clearTimeout(timer); }
}
