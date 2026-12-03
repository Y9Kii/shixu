import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseAiDishSuggestion } from "../shared/aiDishContract.mjs";

export const MAX_REAL_REQUESTS = 20;
const LOCK_WAIT_MS = 2_000;
const LOCK_POLL_MS = 10;
const REQUEST_LEASE_WAIT_MS = 25_000;

export class EvaluationStateError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "EvaluationStateError";
    this.code = code;
  }
}

function exactKeys(value, keys) {
  return value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && Object.keys(value).every((key) => keys.includes(key));
}

function validCandidate(value) {
  if (value === null) return null;
  if (!exactKeys(value, ["version", "dishName", "summary", "ingredients", "questions"]) ||
      !Array.isArray(value.ingredients) || value.ingredients.some((item) =>
        !exactKeys(item, ["name", "amount", "unit", "preparation", "quantityBasis", "reason"]))) {
    throw new EvaluationStateError("invalid_result", "验收结果包含不允许的候选字段");
  }
  try {
    return parseAiDishSuggestion(value);
  } catch {
    throw new EvaluationStateError("invalid_result", "验收候选格式无效");
  }
}

function validResult(result) {
  if (!exactKeys(result, ["status", "code", "durationMs", "hardFailures", "candidate"]) ||
      !["passed", "failed"].includes(result.status) ||
      !(result.code === null || typeof result.code === "string") ||
      !(result.durationMs === null || typeof result.durationMs === "number" && Number.isFinite(result.durationMs) && result.durationMs >= 0) ||
      !Array.isArray(result.hardFailures) || result.hardFailures.some((value) => typeof value !== "string") ||
      (result.status === "passed" && (result.code !== null || result.hardFailures.length !== 0))) {
    throw new EvaluationStateError("invalid_result", "验收结果格式无效");
  }
  return { ...result, candidate: validCandidate(result.candidate) };
}

function validAttempt(attempt) {
  const keys = ["id", "caseId", "provider", "model", "status", "startedAt", "finishedAt", "code", "durationMs", "hardFailures", "candidate"];
  if (!exactKeys(attempt, keys) ||
      ![attempt.id, attempt.caseId, attempt.provider, attempt.model, attempt.startedAt].every((value) => typeof value === "string" && value) ||
      !["started", "passed", "failed"].includes(attempt.status) ||
      !(attempt.finishedAt === null || typeof attempt.finishedAt === "string") ||
      !(attempt.code === null || typeof attempt.code === "string") ||
      !(attempt.durationMs === null || typeof attempt.durationMs === "number" && Number.isFinite(attempt.durationMs) && attempt.durationMs >= 0) ||
      !Array.isArray(attempt.hardFailures) || attempt.hardFailures.some((value) => typeof value !== "string")) {
    throw new EvaluationStateError("invalid_state", "验收账本格式无效");
  }
  if (attempt.status === "started" && (attempt.finishedAt !== null || attempt.code !== null || attempt.durationMs !== null || attempt.hardFailures.length || attempt.candidate !== null)) {
    throw new EvaluationStateError("invalid_state", "验收账本状态冲突");
  }
  if (attempt.status !== "started" && (typeof attempt.finishedAt !== "string" ||
      attempt.status === "passed" && (attempt.code !== null || attempt.hardFailures.length || attempt.candidate === null))) {
    throw new EvaluationStateError("invalid_state", "验收账本完成状态缺少证据");
  }
  if (attempt.status !== "started") validCandidate(attempt.candidate);
  return attempt;
}

function validateState(data, maxRequests) {
  if (!exactKeys(data, ["version", "maxRequests", "attempts"]) || data.version !== 1 ||
      data.maxRequests !== maxRequests || !Array.isArray(data.attempts) || data.attempts.length > maxRequests) {
    throw new EvaluationStateError("invalid_state", "验收账本版本或格式无效");
  }
  const pairs = new Set();
  for (const attempt of data.attempts) {
    validAttempt(attempt);
    const pair = `${attempt.provider}\u0000${attempt.caseId}`;
    if (pairs.has(pair)) throw new EvaluationStateError("invalid_state", "验收账本包含重复请求");
    pairs.add(pair);
  }
  return data;
}

function persist(state) {
  const target = join(state.dir, "state.json");
  const temporary = join(state.dir, "state.json.tmp");
  writeFileSync(temporary, `${JSON.stringify(state.data, null, 2)}\n`, "utf8");
  renameSync(temporary, target);
}

function loadState(dir, maxRequests) {
  const target = join(dir, "state.json");
  if (!existsSync(target)) return { version: 1, maxRequests, attempts: [] };
  try {
    return validateState(JSON.parse(readFileSync(target, "utf8")), maxRequests);
  } catch (error) {
    if (error instanceof EvaluationStateError) throw error;
    throw new EvaluationStateError("invalid_state", "验收账本无法读取");
  }
}

function mutexEndpoint(key) {
  const hash = createHash("sha256").update(key).digest("hex");
  if (process.platform === "win32") return `\\\\.\\pipe\\food-sequence-dish-eval-${hash}`;
  if (process.platform === "linux") return `\0food-sequence-dish-eval-${hash}`;
  return join(tmpdir(), `food-sequence-dish-eval-${hash.slice(0, 40)}.sock`);
}

function listenMutex(endpoint) {
  return new Promise((resolvePromise, reject) => {
    const server = createServer();
    const onError = (error) => reject(error);
    server.on("connection", (socket) => socket.destroy());
    server.once("error", onError);
    server.listen({ path: endpoint, exclusive: true }, () => {
      server.off("error", onError);
      server.unref();
      let released = false;
      resolvePromise(() => new Promise((resolveRelease) => {
        if (released) return resolveRelease();
        released = true;
        server.close(resolveRelease);
      }));
    });
  });
}

async function acquireMutex(key, { waitMs, busyCode, busyMessage }) {
  const endpoint = mutexEndpoint(key);
  const deadline = Date.now() + waitMs;
  while (true) {
    try {
      return await listenMutex(endpoint);
    } catch (error) {
      if (error?.code !== "EADDRINUSE") {
        throw new EvaluationStateError("mutex_unavailable", "无法建立本机验收互斥");
      }
      if (Date.now() >= deadline) throw new EvaluationStateError(busyCode, busyMessage);
      await new Promise((resolvePromise) => setTimeout(resolvePromise, LOCK_POLL_MS));
    }
  }
}

async function withStateLock(dir, operation) {
  const release = await acquireMutex(`state:${dir}`, {
    waitMs: LOCK_WAIT_MS,
    busyCode: "state_busy",
    busyMessage: "验收账本正在被另一个进程更新",
  });
  try {
    return await operation();
  } finally {
    await release();
  }
}

export function acquireEvaluationRequestLease(stateDir) {
  const dir = resolve(stateDir);
  mkdirSync(dir, { recursive: true });
  return acquireMutex(`request:${dir}`, {
    waitMs: REQUEST_LEASE_WAIT_MS,
    busyCode: "request_busy",
    busyMessage: "另一个验收进程正在调用模型",
  });
}

export async function openEvaluationState(stateDir, { maxRequests = MAX_REAL_REQUESTS } = {}) {
  if (![20, 26].includes(maxRequests)) throw new EvaluationStateError('invalid_state', '不支持的固定验收预算');
  const dir = resolve(stateDir);
  mkdirSync(dir, { recursive: true });
  return withStateLock(dir, () => {
    const target = join(dir, "state.json");
    const state = { dir, maxRequests, data: loadState(dir, maxRequests) };
    if (!existsSync(target)) persist(state);
    return state;
  });
}

export async function reserveAttempt(state, descriptor, { validateAttempts = () => {} } = {}) {
  if (!exactKeys(descriptor, ["caseId", "provider", "model"]) ||
      ![descriptor.caseId, descriptor.provider, descriptor.model].every((value) => typeof value === "string" && value) ||
      typeof validateAttempts !== "function") {
    throw new EvaluationStateError("invalid_attempt", "验收请求描述无效");
  }
  return withStateLock(state.dir, () => {
    state.data = loadState(state.dir, state.maxRequests ?? MAX_REAL_REQUESTS);
    validateAttempts(state.data.attempts);
    if (state.data.attempts.some((attempt) => attempt.caseId === descriptor.caseId && attempt.provider === descriptor.provider)) {
      throw new EvaluationStateError("duplicate_attempt", "同一验收样本和提供商不得重复请求");
    }
    if (state.data.attempts.length >= state.data.maxRequests) {
      throw new EvaluationStateError("request_budget_exhausted", "真实模型验收请求已达到固定上限");
    }
    const attempt = {
      id: `attempt-${String(state.data.attempts.length + 1).padStart(2, "0")}`,
      ...descriptor,
      status: "started",
      startedAt: new Date().toISOString(),
      finishedAt: null,
      code: null,
      durationMs: null,
      hardFailures: [],
      candidate: null,
    };
    state.data.attempts.push(attempt);
    persist(state);
    return attempt;
  });
}

export async function finishAttempt(state, attemptId, result) {
  const safe = validResult(result);
  return withStateLock(state.dir, () => {
    state.data = loadState(state.dir, state.maxRequests ?? MAX_REAL_REQUESTS);
    const attempt = state.data.attempts.find((value) => value.id === attemptId);
    if (!attempt) throw new EvaluationStateError("attempt_not_found", "验收请求不存在");
    if (attempt.status !== "started") throw new EvaluationStateError("attempt_already_finished", "验收请求已经结束");
    Object.assign(attempt, safe, { finishedAt: new Date().toISOString() });
    persist(state);
    appendFileSync(join(state.dir, "results.ndjson"), `${JSON.stringify(attempt)}\n`, "utf8");
    return attempt;
  });
}
