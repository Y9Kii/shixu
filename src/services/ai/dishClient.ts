// Same-origin browser boundary for the local dish suggestion service.
import { parseAiDishRequest, parseAiDishResponse, parseAiStatus } from '../../../shared/aiDishContract.mjs';
import type { AiDishRequest, AiDishResponse, AiStatus } from '../../../shared/aiDishContract.mjs';

export type { AiDishRequest, AiDishResponse, AiDishSuggestion, AiDishIngredient, AiDishNutrition, AiStatus } from '../../../shared/aiDishContract.mjs';
export type AiDishClientErrorCode = 'invalid_request' | 'invalid_response' | 'dish_mismatch' | 'not_configured' | 'authentication_failed' | 'rate_limited' | 'busy' | 'timeout' | 'cancelled' | 'provider_error' | 'network_error' | 'forbidden_origin';
const messages: Record<AiDishClientErrorCode, string> = {
  invalid_request: '请输入本次菜名或描述（1至1000字符）',
  invalid_response: 'AI返回格式无效，请保留草稿并手动重试',
  dish_mismatch: 'AI结果与当前菜品不符，已拦截；请核对当前菜名和说明后重试',
  not_configured: '本地AI服务尚未配置密钥，请先按本地说明设置',
  authentication_failed: 'AI认证或权限校验失败，请检查普通标准 API Key 类型、状态与模型权限（非 Coding Plan Key）',
  rate_limited: 'AI服务繁忙或已达限流，请稍后手动重试',
  busy: '已有拆菜请求进行中，请等待完成或取消后再试',
  timeout: 'AI响应超时，请保留草稿并手动重试',
  cancelled: 'AI请求已取消',
  provider_error: 'AI服务暂时未能完成请求，请保留草稿并稍后重试',
  network_error: '无法连接本地AI服务，请检查服务是否已启动',
  forbidden_origin: '当前页面地址尚未加入本地AI服务允许列表',
};
export class AiDishClientError extends Error {
  readonly code: AiDishClientErrorCode;
  constructor(code: AiDishClientErrorCode) {
    super(messages[code]); this.name = 'AiDishClientError'; this.code = code;
  }
}
export type AiDishClientOptions = { signal?: AbortSignal; timeoutMs?: number };

async function readJson(response: Response, signal: AbortSignal): Promise<unknown> {
  if (Number(response.headers.get('content-length')) > 65536 || !response.body) {
    void response.body?.cancel().catch(() => {});
    throw new AiDishClientError('invalid_response');
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = []; let bytes = 0;
  const abort = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', abort, { once: true });
  try {
    signal.throwIfAborted();
    for (;;) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 65536) { void reader.cancel().catch(() => {}); throw new AiDishClientError('invalid_response'); }
      chunks.push(value);
    }
    const combined = new Uint8Array(bytes); let offset = 0;
    for (const chunk of chunks) { combined.set(chunk, offset); offset += chunk.byteLength; }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(combined));
  } finally { signal.removeEventListener('abort', abort); reader.releaseLock(); }
}

async function api<T>(path: string, init: RequestInit, parse: (value: unknown) => T, options: AiDishClientOptions, defaultTimeout: number): Promise<T> {
  const timeoutMs = options.timeoutMs ?? defaultTimeout;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > 60000) throw new AiDishClientError('invalid_request');
  const controller = new AbortController(); let timedOut = false;
  const cancel = () => controller.abort();
  options.signal?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  try {
    if (options.signal?.aborted) controller.abort();
    controller.signal.throwIfAborted();
    const response = await fetch(path, { ...init, signal: controller.signal, credentials: 'same-origin', mode: 'same-origin', redirect: 'error', headers: { Accept: 'application/json', ...init.headers } });
    if (!response.ok) {
      let code: AiDishClientErrorCode = response.status === 503 ? 'not_configured' : response.status === 401 ? 'authentication_failed' : response.status === 429 ? 'rate_limited' : response.status === 504 || response.status === 408 ? 'timeout' : response.status === 403 ? 'forbidden_origin' : response.status === 400 ? 'invalid_request' : 'provider_error';
      // Trust only a known code paired with the corresponding HTTP status, never raw messages.
      try {
        const body = await readJson(response, controller.signal) as { error?: { code?: unknown } } | null;
        if (response.status === 502 && body?.error?.code === 'invalid_response') code = 'invalid_response';
        if (response.status === 502 && body?.error?.code === 'dish_mismatch') code = 'dish_mismatch';
        if (response.status === 429 && body?.error?.code === 'busy') code = 'busy';
      } catch { controller.signal.throwIfAborted(); }
      throw new AiDishClientError(code);
    }
    try { return parse(await readJson(response, controller.signal)); }
    catch { controller.signal.throwIfAborted(); throw new AiDishClientError('invalid_response'); }
  } catch (error) {
    if (options.signal?.aborted) throw new AiDishClientError('cancelled');
    if (timedOut) throw new AiDishClientError('timeout');
    if (error instanceof AiDishClientError) throw error;
    throw new AiDishClientError('network_error');
  } finally { clearTimeout(timer); options.signal?.removeEventListener('abort', cancel); }
}

export async function requestDishSuggestion(request: AiDishRequest, options: AiDishClientOptions = {}): Promise<AiDishResponse> {
  let body;
  try { body = JSON.stringify(parseAiDishRequest(request)); }
  catch { throw new AiDishClientError('invalid_request'); }
  return api('/api/dish-suggestions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }, parseAiDishResponse, options, 25000);
}

export function getAiStatus(options: AiDishClientOptions = {}): Promise<AiStatus> {
  return api('/api/ai-status', { method: 'GET' }, parseAiStatus, options, 5000);
}
