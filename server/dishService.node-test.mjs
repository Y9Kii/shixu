import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import * as service from './v1-fixture.mjs';
import * as dishAi from './dishAi.mjs';

const valid = { version: 1, dishName: '合成测试菜', summary: '需核对', ingredients: [{ name: '合成食材', amount: null, unit: 'ml', preparation: '', quantityBasis: 'unknown', reason: '未提供数量' }], questions: ['多少毫升？'] };
const upstream = (value = valid) => Response.json({ model: 'glm-4-flash-250414', choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify(value) } }] });
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };
async function running(t, options = {}) {
  const server = service.createDishServer(options);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }));
  return `http://127.0.0.1:${server.address().port}`;
}
const post = (base, value = { text: '合成测试菜' }, init = {}) => fetch(`${base}/api/dish-suggestions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value), ...init });
const assertError = async (response, status, code) => { assert.equal(response.status, status); const value = await response.json(); assert.equal(value.error.code, code); assert.deepEqual(Object.keys(value), ['error']); return value; };

test('status reveals key presence only; missing key produces 503 without network activity', async (t) => {
  const base = await running(t, { fetchImpl: () => assert.fail('must not call upstream') });
  assert.deepEqual(await (await fetch(`${base}/api/ai-status`)).json(), { configured: false });
  await assertError(await post(base), 503, 'not_configured');
  const configured = await running(t, { apiKey: 'synthetic-secret' });
  assert.deepEqual(await (await fetch(`${configured}/api/ai-status`)).json(), { configured: true });
});

test('fixed provider receives only system instructions and current text; normal completed body does not abort it', async (t) => {
  assert.equal(typeof dishAi.DISH_SYSTEM_PROMPT, 'string', 'shared dish system prompt is not exported');
  let request; let calls = 0;
  const base = await running(t, { apiKey: 'synthetic-secret', fetchImpl: async (url, init) => {
    calls++;
    request = { url, init, body: JSON.parse(init.body) };
    await new Promise((resolve) => setTimeout(resolve, 15));
    assert.equal(init.signal.aborted, false);
    return upstream();
  } });
  const response = await post(base, { text: '合成食材0ml' });
  assert.equal(response.status, 200);
  assert.equal(request.url, 'https://open.bigmodel.cn/api/paas/v4/chat/completions');
  assert.equal(request.init.headers.Authorization, 'Bearer synthetic-secret');
  assert.equal(request.body.model, 'glm-4-flash-250414');
  assert.deepEqual(request.body.response_format, { type: 'json_object' });
  assert.equal(Object.hasOwn(request.body, 'thinking'), false);
  assert.equal(request.body.max_tokens, 1600);
  assert.equal(request.body.temperature, 0.1);
  assert.equal(request.body.stream, false);
  assert.equal(request.body.messages.length, 2);
  assert.deepEqual(request.body.messages[1], { role: 'user', content: '合成食材0ml' });
  assert.deepEqual(request.body.messages[0], { role: 'system', content: dishAi.DISH_SYSTEM_PROMPT });
  const result = await response.json();
  assert.equal(result.provider, 'bigmodel');
  assert.equal(result.model, 'glm-4-flash-250414');
  assert.deepEqual(result.suggestion.ingredients[0], { ...valid.ingredients[0], amount: 0, quantityBasis: 'provided', reason: '未提供数量；按本次原文明确的同名原料数量核对，未采用模型猜测量' });
  assert.equal(calls, 1);
});

test('rejects extra personal fields, endpoint overrides, empty, malformed and overlong request bodies before upstream', async (t) => {
  const base = await running(t, { apiKey: 'synthetic', fetchImpl: () => assert.fail('invalid request reached upstream') });
  for (const value of [{ text: '菜', profile: { weight: 80 } }, { text: '菜', url: 'https://example.invalid' }, { text: 'a'.repeat(1001) }, { text: ' ' }, null, []]) {
    await assertError(await post(base, value), 400, 'invalid_request');
  }
  await assertError(await post(base, undefined, { body: '{' }), 400, 'invalid_request');
  await assertError(await post(base, undefined, { headers: { 'Content-Type': 'text/plain' } }), 415, 'unsupported_media_type');
  await assertError(await post(base, { text: '中'.repeat(4000) }), 413, 'request_too_large');
});

test('server-selected general prompt uses the same model and facts while malformed completions still fail', async t => {
  let requests = 0;
  const base = await running(t, { apiKey: 'synthetic', promptProfile: 'general-v2', fetchImpl: async (_url, init) => {
    const body = JSON.parse(init.body);
    assert.equal(body.model, 'glm-4-flash-250414');
    assert.equal(body.temperature, 0.1);
    assert.deepEqual(body.response_format, { type: 'json_object' });
    assert.ok(body.messages.some(message => message.role === 'assistant'));
    assert.deepEqual(body.messages.at(-1), { role: 'user', content: '合成食材约120ml' });
    return ++requests === 1 ? upstream() : upstream({ ...valid, unexpected: true });
  } });
  await assertError(await post(base, { text: '合成食材约120ml', promptProfile: 'baseline' }), 400, 'invalid_request');
  const response = await post(base, { text: '合成食材约120ml' });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).suggestion.ingredients[0].amount, 120);
  await assertError(await post(base, { text: '合成食材约120ml' }), 502, 'invalid_response');
  const local = await (await post(base, { text: '豆腐脑' })).json();
  assert.equal(local.provider, 'local');
  assert.equal(requests, 2);
});

test('host/origin checks accept explicit local preview proxy and reject cross-site and rebinding hosts', async (t) => {
  const base = await running(t, { allowedOrigins: ['http://192.0.2.10:4173'] });
  assert.equal((await post(base, undefined, { headers: { 'Content-Type': 'application/json', Origin: 'http://192.0.2.10:4173' } })).status, 503);
  for (const headers of [{ Origin: 'https://evil.invalid' }, { Origin: 'null' }, { 'Sec-Fetch-Site': 'cross-site' }]) {
    const response = await post(base, undefined, { headers: { 'Content-Type': 'application/json', ...headers } });
    assert.equal(response.status, 403, JSON.stringify(headers));
    await assertError(response, 403, 'forbidden_origin');
    assert.equal(response.headers.get('access-control-allow-origin'), null);
  }
  const rebinding = await new Promise((resolve, reject) => {
    const req = http.get(`${base}/api/ai-status`, { headers: { Host: 'evil.invalid' } }, (res) => { res.resume(); resolve(res.statusCode); });
    req.on('error', reject);
  });
  assert.equal(rebinding, 403);
  assert.equal((await fetch(`${base}/api/ai-status`, { headers: { Origin: 'http://localhost:4173' } })).status, 200);
});

test('unknown routes and methods cannot turn the service into an arbitrary proxy', async (t) => {
  const base = await running(t);
  assert.equal((await fetch(`${base}/api/dish-suggestions`)).status, 405);
  assert.equal((await fetch(`${base}/api/ai-status?key=x`)).status, 404);
  assert.equal((await fetch(`${base}/https://example.invalid`)).status, 404);
});

test('rate limit and authentication failures are sanitized and never retried', async (t) => {
  for (const [status, expected, code] of [[429, 429, 'rate_limited'], [401, 401, 'authentication_failed'], [403, 401, 'authentication_failed'], [500, 502, 'provider_error']]) {
    await t.test(`upstream ${status}`, async () => {
      let calls = 0;
      const base = await running(t, { apiKey: 'synthetic-secret', fetchImpl: async () => { calls++; return new Response('synthetic-secret raw private upstream', { status }); } });
      const value = await assertError(await post(base), expected, code);
      assert.equal(JSON.stringify(value).includes('synthetic-secret'), false);
      assert.equal(JSON.stringify(value).includes('raw private'), false);
      if (code === 'authentication_failed') assert.match(value.error.message, /标准.*API Key/);
      assert.equal(calls, 1);
    });
  }
});

test('malformed JSON, truncated results, tool calls, invalid schema and oversized upstream bodies are rejected', async (t) => {
  const responses = [
    () => new Response('synthetic-secret invalid json'),
    () => Response.json({ choices: [{ finish_reason: 'length', message: { content: JSON.stringify(valid) } }] }),
    () => Response.json({ choices: [{ finish_reason: 'tool_calls', message: { tool_calls: [{ function: { name: 'run' } }] } }] }),
    () => upstream({ ...valid, ingredients: [{ ...valid.ingredients[0], reason: null }] }),
    () => new Response(' '.repeat(65537)),
    () => Response.json({ choices: [{ finish_reason: 'stop', message: { content: '{' } }] }),
  ];
  for (const response of responses) {
    const base = await running(t, { apiKey: 'synthetic-secret', fetchImpl: async () => response() });
    const value = await assertError(await post(base), 502, 'invalid_response');
    assert.equal(JSON.stringify(value).includes('synthetic-secret'), false);
  }
});

test('deadline cancels a slow provider and returns a retryable timeout without retrying', async (t) => {
  let calls = 0;
  const base = await running(t, { apiKey: 'synthetic', timeoutMs: 30, fetchImpl: (_url, { signal }) => new Promise((_resolve, reject) => {
    calls++;
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  }) });
  await assertError(await post(base), 504, 'timeout');
  assert.equal(calls, 1);
});

test('provider deadline also cancels a stalled body after successful headers', async (t) => {
  let cancelled = false;
  const base = await running(t, { apiKey: 'synthetic', timeoutMs: 30, fetchImpl: async () => new Response(new ReadableStream({ cancel() { cancelled = true; } })) });
  const response = await Promise.race([post(base), new Promise((_resolve, reject) => setTimeout(() => reject(new Error('body deadline not enforced')), 300))]);
  await assertError(response, 504, 'timeout');
  assert.equal(cancelled, true);
});

test('response disconnect after a complete request body aborts upstream and frees the concurrency slot', async (t) => {
  const started = deferred(); const aborted = deferred(); let calls = 0;
  const base = await running(t, { apiKey: 'synthetic', fetchImpl: async (_url, { signal }) => {
    if (++calls > 1) return upstream();
    started.resolve();
    return new Promise((_resolve, reject) => signal.addEventListener('abort', () => { aborted.resolve(); reject(signal.reason); }, { once: true }));
  } });
  const controller = new AbortController();
  const pending = post(base, undefined, { signal: controller.signal }).catch(() => undefined);
  await started.promise;
  await assertError(await post(base), 429, 'busy');
  controller.abort();
  await Promise.race([aborted.promise, new Promise((_resolve, reject) => setTimeout(() => reject(new Error('upstream was not cancelled')), 1000))]);
  await pending;
  assert.equal((await post(base)).status, 200);
});

test('body read deadline and chunked byte limit close abusive requests', async (t) => {
  const base = await running(t, { bodyTimeoutMs: 40, requestBytes: 128 });
  async function raw(body, end) {
    const req = http.request(`${base}/api/dish-suggestions`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' } });
    req.on('error', () => {});
    const result = once(req, 'response').then(async ([response]) => { let data = ''; for await (const chunk of response) data += chunk; return { status: response.statusCode, value: JSON.parse(data) }; });
    req.write(body);
    if (end) req.end();
    const response = await result; req.destroy(); return response;
  }
  assert.equal((await raw('{', false)).status, 408);
  assert.equal((await raw(' '.repeat(129), true)).status, 413);
});
