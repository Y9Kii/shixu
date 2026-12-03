// Local HTTP service entry point.
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { parseAiDishRequest } from '../shared/aiDishContract.mjs';
import { DishServiceError, suggestDish, validateDishPromptProfile } from './dishAi.mjs';

const LOCAL_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:4173', 'http://127.0.0.1:4173'];
function origins(values) {
  return new Set([...LOCAL_ORIGINS, ...values].map((value) => {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.origin !== value) throw new Error('AI_ALLOWED_ORIGINS必须是完整Origin，以逗号分隔，不含路径或通配符');
    return url.origin;
  }));
}

function trustedRequest(req, allowedOrigins) {
  const port = req.socket.localPort;
  const allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`, ...[...allowedOrigins].map((origin) => new URL(origin).host)]);
  if (!allowedHosts.has(req.headers.host?.toLowerCase()) || req.headers['sec-fetch-site'] === 'cross-site') return false;
  return !req.headers.origin || allowedOrigins.has(req.headers.origin);
}

function send(res, status, value) {
  if (res.destroyed || res.writableEnded) return;
  const body = JSON.stringify(value);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Connection: 'close' });
  res.end(body);
}

function readRequest(req, { requestBytes, bodyTimeoutMs, signal }) {
  return new Promise((resolve, reject) => {
    const chunks = []; let bytes = 0;
    const finish = (error, value) => { cleanup(); error ? reject(error) : resolve(value); };
    const data = (chunk) => {
      bytes += chunk.length;
      if (bytes > requestBytes) { finish(new DishServiceError(413, 'request_too_large', '描述请求过大')); req.resume(); }
      else chunks.push(chunk);
    };
    const end = () => {
      try { finish(null, parseAiDishRequest(JSON.parse(Buffer.concat(chunks).toString('utf8')))); }
      catch { finish(new DishServiceError(400, 'invalid_request', '只允许提交本次描述，长度为1至1000字符')); }
    };
    const aborted = () => finish(new DishServiceError(499, 'cancelled', '请求已取消'));
    const error = () => finish(new DishServiceError(400, 'invalid_request', '请求不完整'));
    const timer = setTimeout(() => finish(new DishServiceError(408, 'request_timeout', '描述提交超时')), bodyTimeoutMs);
    function cleanup() {
      clearTimeout(timer); req.off('data', data); req.off('end', end); req.off('error', error); signal.removeEventListener('abort', aborted);
    }
    req.on('data', data); req.on('end', end); req.on('error', error); signal.addEventListener('abort', aborted, { once: true });
    if (Number(req.headers['content-length']) > requestBytes) { finish(new DishServiceError(413, 'request_too_large', '描述请求过大')); req.resume(); }
    else if (signal.aborted) aborted();
  });
}

export function createDishServer({ apiKey = '', allowedOrigins = [], fetchImpl = fetch, timeoutMs = 20000, maxConcurrent = 1, requestBytes = 8192, responseBytes = 65536, bodyTimeoutMs = 10000, promptProfile = 'baseline' } = {}) {
  validateDishPromptProfile(promptProfile);
  const allowed = origins(allowedOrigins);
  let active = 0;
  const server = http.createServer({ maxHeaderSize: 8192, requestTimeout: 15000, headersTimeout: 10000 }, async (req, res) => {
    const controller = new AbortController();
    // IncomingMessage.close also happens after a normal body. Only a premature
    // request close or an unfinished response close cancels provider work.
    req.on('close', () => { if (!req.complete) controller.abort(); });
    res.on('close', () => { if (!res.writableEnded) controller.abort(); });
    let acquired = false;
    try {
      if (!trustedRequest(req, allowed)) throw new DishServiceError(403, 'forbidden_origin', '仅允许已配置的本地应用访问');
      if (req.url !== '/api/ai-status' && req.url !== '/api/dish-suggestions') throw new DishServiceError(404, 'not_found', '接口不存在');
      if (req.url === '/api/ai-status' && req.method === 'GET') return send(res, 200, { configured: Boolean(apiKey.trim()) });
      if (req.url !== '/api/dish-suggestions' || req.method !== 'POST') throw new DishServiceError(405, 'method_not_allowed', '请求方法不支持');
      if (!/^application\/json(?:\s*;.*)?$/i.test(req.headers['content-type'] ?? '')) throw new DishServiceError(415, 'unsupported_media_type', '请使用JSON提交描述');
      if (active >= maxConcurrent) throw new DishServiceError(429, 'busy', '已有AI请求进行中，请稍后手动重试');
      active++; acquired = true;
      const { text } = await readRequest(req, { requestBytes, bodyTimeoutMs, signal: controller.signal });
      const result = await suggestDish(text, { apiKey, fetchImpl, signal: controller.signal, timeoutMs, responseBytes, promptProfile });
      send(res, 200, result);
    } catch (error) {
      const safe = error instanceof DishServiceError ? error : new DishServiceError(500, 'internal_error', '本地AI服务暂时不可用');
      send(res, safe.status, { error: { code: safe.code, message: safe.message } });
    } finally { if (acquired) active--; }
  });
  server.maxConnections = 16;
  server.maxRequestsPerSocket = 20;
  server.keepAliveTimeout = 1000;
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.AI_PORT ?? 8787);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('AI_PORT必须是有效端口');
  const server = createDishServer({ apiKey: process.env.BIGMODEL_API_KEY ?? '', allowedOrigins: (process.env.AI_ALLOWED_ORIGINS ?? '').split(',').map((v) => v.trim()).filter(Boolean), promptProfile: process.env.DISH_PROMPT_PROFILE ?? 'baseline' });
  server.on('error', () => { console.error('本地AI服务启动失败，请检查端口与配置。'); process.exitCode = 1; });
  server.listen(port, '127.0.0.1', () => console.log(`本地AI服务监听 http://127.0.0.1:${port}；状态仅表示是否配置密钥。`));
}
