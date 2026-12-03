import { afterEach, expect, test, vi } from 'vitest';
import * as client from './dishClient';

const suggestion = { version: 1, dishName: '合成菜', summary: '待核对', ingredients: [], questions: ['这道菜有哪些原料？'] };
afterEach(() => vi.unstubAllGlobals());

test('sends only current text to same-origin API and returns validated inert data', async () => {
  const fetchBoundary = vi.fn(async (url, options) => {
    expect(url).toBe('/api/dish-suggestions');
    expect(options.method).toBe('POST');
    expect(options.credentials).toBe('same-origin');
    expect(options.mode).toBe('same-origin');
    expect(options.redirect).toBe('error');
    expect(JSON.parse(options.body)).toEqual({ text: '合成食材0ml' });
    expect(options.signal).toBeInstanceOf(AbortSignal);
    return Response.json({ suggestion: { ...suggestion, summary: '<script>globalThis.injected=true</script>' }, provider: 'bigmodel', model: 'glm-4.7-flash' });
  });
  vi.stubGlobal('fetch', fetchBoundary);
  const result = await client.requestDishSuggestion({ text: '合成食材0ml' });
  expect(result.suggestion.summary).toBe('<script>globalThis.injected=true</script>');
  expect(Object.hasOwn(globalThis, 'injected')).toBe(false);
});

test('invalid and extra personal data is rejected before fetch', async () => {
  const fetchBoundary = vi.fn(() => { throw new Error('must not fetch'); });
  vi.stubGlobal('fetch', fetchBoundary);
  for (const request of [{ text: '' }, { text: 'a'.repeat(1001) }, { text: '合成菜', profile: { weight: 80 } }]) {
    await expect(client.requestDishSuggestion(request)).rejects.toMatchObject({ code: 'invalid_request' });
  }
  expect(fetchBoundary).not.toHaveBeenCalled();
});

test('status reports configuration only and rejects credentials or malformed status fields', async () => {
  vi.stubGlobal('fetch', async (url: string) => {
    expect(url).toBe('/api/ai-status');
    return Response.json({ configured: true });
  });
  await expect(client.getAiStatus()).resolves.toEqual({ configured: true });
  vi.stubGlobal('fetch', async () => Response.json({ configured: true, key: 'must-not-leak' }));
  await expect(client.getAiStatus()).rejects.toMatchObject({ code: 'invalid_response' });
});

test.each([[503, 'not_configured'], [401, 'authentication_failed'], [403, 'forbidden_origin'], [429, 'rate_limited'], [504, 'timeout'], [502, 'provider_error']])('HTTP %s gets a safe actionable error without exposing server/provider text or retrying', async (status, code) => {
  const fetchBoundary = vi.fn(async () => new Response('private raw upstream secret', { status: Number(status) }));
  vi.stubGlobal('fetch', fetchBoundary);
  await expect(client.requestDishSuggestion({ text: '合成菜' })).rejects.toMatchObject({ code });
  if (code === 'authentication_failed') await expect(client.requestDishSuggestion({ text: '合成菜' })).rejects.toThrow(/标准.*API Key/);
  await client.requestDishSuggestion({ text: '合成菜' }).catch((error) => expect(error.message).not.toContain('private raw'));
  expect(fetchBoundary).toHaveBeenCalledTimes(code === 'authentication_failed' ? 3 : 2);
});

test('bad JSON, wrong response schema and large bodies never become suggestions', async () => {
  for (const response of [new Response('{'), Response.json({ suggestion }), Response.json({ suggestion: { ...suggestion, questions: [] }, provider: 'x', model: 'x' }), new Response(' '.repeat(65537))]) {
    vi.stubGlobal('fetch', async () => response);
    await expect(client.requestDishSuggestion({ text: '合成菜' })).rejects.toMatchObject({ code: 'invalid_response' });
  }
});

test('caller cancellation reaches fetch; pre-aborted calls never send data', async () => {
  const controller = new AbortController();
  let upstreamSignal: AbortSignal | undefined;
  let markStarted!: () => void;
  const started = new Promise<void>((resolve) => { markStarted = resolve; });
  const fetchBoundary = vi.fn((_url, options) => new Promise((_resolve, reject) => {
    upstreamSignal = options.signal;
    markStarted();
    options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true });
  }));
  vi.stubGlobal('fetch', fetchBoundary);
  const result = client.requestDishSuggestion({ text: '合成菜' }, { signal: controller.signal });
  const assertion = expect(result).rejects.toMatchObject({ code: 'cancelled' });
  await started;
  controller.abort();
  await assertion;
  expect(upstreamSignal?.aborted).toBe(true);
  await expect(client.requestDishSuggestion({ text: '合成菜' }, { signal: controller.signal })).rejects.toMatchObject({ code: 'cancelled' });
  expect(fetchBoundary).toHaveBeenCalledTimes(1);
});

test('client deadline bounds network wait and does not retry', async () => {
  const fetchBoundary = vi.fn((_url, options) => new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true })));
  vi.stubGlobal('fetch', fetchBoundary);
  await expect(client.requestDishSuggestion({ text: '合成菜' }, { timeoutMs: 20 })).rejects.toMatchObject({ code: 'timeout' });
  expect(fetchBoundary).toHaveBeenCalledTimes(1);
});

test('deadline also bounds a response whose body stalls after headers', async () => {
  let cancelled = false;
  vi.stubGlobal('fetch', async () => new Response(new ReadableStream({ cancel() { cancelled = true; } })));
  await expect(client.requestDishSuggestion({ text: '合成菜' }, { timeoutMs: 20 })).rejects.toMatchObject({ code: 'timeout' });
  expect(cancelled).toBe(true);
});

test('network failures expose no raw transport details', async () => {
  vi.stubGlobal('fetch', async () => { throw new Error('secret credentials transport'); });
  await expect(client.getAiStatus()).rejects.toMatchObject({ code: 'network_error' });
  await client.getAiStatus().catch((error) => expect(error.message).not.toContain('secret'));
});

test('preserves a safe known server failure code so invalid model output is not presented as credential failure', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ error: { code: 'invalid_response', message: 'private upstream raw text' } }, { status: 502 }));
  await expect(client.requestDishSuggestion({ text: '辣椒炒肉' })).rejects.toMatchObject({ code: 'invalid_response' });
  await client.requestDishSuggestion({ text: '辣椒炒肉' }).catch(error => expect(error.message).not.toMatch(/密钥|private/));
});

test('reports a rejected cross-dish result without exposing or offering its incorrect ingredients', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ error: { code: 'dish_mismatch', message: 'private raw recipe' } }, { status: 502 }));
  await expect(client.requestDishSuggestion({ text: '菜名：水煮鲈鱼' })).rejects.toMatchObject({ code: 'dish_mismatch', message: expect.stringContaining('当前菜品不符') });
});

test('distinguishes local in-flight busy from provider rate limits, rejecting arbitrary server messages and incompatible codes', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ error: { code: 'busy', message: 'secret' } }, { status: 429 }));
  await expect(client.requestDishSuggestion({ text: '辣椒炒肉' })).rejects.toMatchObject({ code: 'busy' });
  vi.stubGlobal('fetch', async () => Response.json({ error: { code: 'authentication_failed', message: 'secret' } }, { status: 502 }));
  await expect(client.requestDishSuggestion({ text: '辣椒炒肉' })).rejects.toMatchObject({ code: 'provider_error' });
});
