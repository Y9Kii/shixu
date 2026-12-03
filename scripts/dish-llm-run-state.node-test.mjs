import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createConnection } from "node:net";

async function loadStateModule() {
  try {
    return await import("./dish-llm-run-state.mjs");
  } catch (error) {
    if (error?.code === "ERR_MODULE_NOT_FOUND") return {};
    throw error;
  }
}

function tempState(t) {
  const dir = mkdtempSync(join(tmpdir(), "food-sequence-dish-eval-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

async function stateModule() {
  const module = await loadStateModule();
  assert.equal(typeof module.openEvaluationState, "function", "evaluation state ledger is not implemented");
  return module;
}

const descriptor = (caseId, provider = "groq") => ({ caseId, provider, model: `${provider}-fixed-model` });
const failed = { status: "failed", code: "timeout", durationMs: 20_000, hardFailures: ["timeout"], candidate: null };

function waitForFile(path) {
  return new Promise((resolvePromise, reject) => {
    const deadline = Date.now() + 5_000;
    const poll = () => {
      if (existsSync(path)) return resolvePromise();
      if (Date.now() >= deadline) return reject(new Error(`timed out waiting for ${path}`));
      setTimeout(poll, 10);
    };
    poll();
  });
}

function reserveInChild(stateDir, readyPath, goPath, caseId) {
  const moduleUrl = new URL("./dish-llm-run-state.mjs", import.meta.url).href;
  const source = `
    import { existsSync, writeFileSync } from "node:fs";
    import { openEvaluationState, reserveAttempt } from ${JSON.stringify(moduleUrl)};
    const [stateDir, readyPath, goPath, caseId] = process.argv.slice(1);
    const state = await openEvaluationState(stateDir);
    writeFileSync(readyPath, "ready");
    while (!existsSync(goPath)) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
    try {
      await reserveAttempt(state, { caseId, provider: "groq", model: "groq-fixed-model" });
      process.stdout.write("reserved");
    } catch (error) {
      process.stdout.write(error?.code ?? "unknown_error");
    }
  `;
  const child = spawn(process.execPath, ["--input-type=module", "--eval", source, stateDir, readyPath, goPath, caseId], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8").on("data", (chunk) => { stdout += chunk; });
  child.stderr.setEncoding("utf8").on("data", (chunk) => { stderr += chunk; });
  const result = new Promise((resolvePromise, reject) => {
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) reject(new Error(`child exited ${code}: ${stderr}`));
      else resolvePromise(stdout);
    });
  });
  return { result };
}

function leaseInChild(stateDir, readyPath, goPath, eventsPath, id) {
  const moduleUrl = new URL("./dish-llm-run-state.mjs", import.meta.url).href;
  const source = `
    import { appendFileSync, existsSync, writeFileSync } from "node:fs";
    import { acquireEvaluationRequestLease } from ${JSON.stringify(moduleUrl)};
    const [stateDir, readyPath, goPath, eventsPath, id] = process.argv.slice(1);
    writeFileSync(readyPath, "ready");
    while (!existsSync(goPath)) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
    try {
      const release = await acquireEvaluationRequestLease(stateDir);
      appendFileSync(eventsPath, "start:" + id + "\\n");
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
      appendFileSync(eventsPath, "end:" + id + "\\n");
      await release();
      process.stdout.write("leased");
    } catch (error) {
      process.stdout.write(error?.code ?? "unknown_error");
    }
  `;
  const child = spawn(process.execPath, ["--input-type=module", "--eval", source, stateDir, readyPath, goPath, eventsPath, id], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8").on("data", (chunk) => { stdout += chunk; });
  child.stderr.setEncoding("utf8").on("data", (chunk) => { stderr += chunk; });
  return new Promise((resolvePromise, reject) => {
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) reject(new Error(`child exited ${code}: ${stderr}`));
      else resolvePromise(stdout);
    });
  });
}

test("counts started, failed and abandoned attempts toward the hard limit", async (t) => {
  const { openEvaluationState, reserveAttempt, finishAttempt } = await stateModule();
  const state = await openEvaluationState(tempState(t));
  const first = await reserveAttempt(state, descriptor("a"));
  await finishAttempt(state, first.id, failed);
  await reserveAttempt(state, descriptor("b"));
  for (let index = 2; index < 20; index++) await reserveAttempt(state, descriptor(`c${index}`));
  await assert.rejects(reserveAttempt(state, descriptor("overflow")), (error) => error.code === "request_budget_exhausted");
  assert.equal(JSON.parse(readFileSync(join(state.dir, "state.json"), "utf8")).attempts.length, 20);
});

test("serializes cross-process reservations at the final budget slot", async (t) => {
  const { openEvaluationState, reserveAttempt } = await stateModule();
  const dir = tempState(t);
  const state = await openEvaluationState(dir);
  for (let index = 0; index < 19; index++) await reserveAttempt(state, descriptor(`existing-${index}`));

  const goPath = join(dir, "go");
  const readyA = join(dir, "ready-a");
  const readyB = join(dir, "ready-b");
  const childA = reserveInChild(dir, readyA, goPath, "concurrent-a");
  const childB = reserveInChild(dir, readyB, goPath, "concurrent-b");
  await Promise.all([waitForFile(readyA), waitForFile(readyB)]);
  writeFileSync(goPath, "go");

  const outcomes = (await Promise.all([childA.result, childB.result])).sort();
  assert.deepEqual(outcomes, ["request_budget_exhausted", "reserved"]);
  assert.equal(JSON.parse(readFileSync(join(dir, "state.json"), "utf8")).attempts.length, 20);
});

test("rejects a duplicate case and provider without spending another slot", async (t) => {
  const { openEvaluationState, reserveAttempt } = await stateModule();
  const state = await openEvaluationState(tempState(t));
  await reserveAttempt(state, descriptor("same-case", "groq"));
  await assert.rejects(reserveAttempt(state, descriptor("same-case", "groq")), (error) => error.code === "duplicate_attempt");
  assert.equal(state.data.attempts.length, 1);
  await reserveAttempt(state, descriptor("same-case", "bigmodel"));
  assert.equal(state.data.attempts.length, 2);
});

test("validates the latest ledger inside the reservation lock", async (t) => {
  const { openEvaluationState, reserveAttempt } = await stateModule();
  const dir = tempState(t);
  const firstProcessState = await openEvaluationState(dir);
  const staleSecondProcessState = await openEvaluationState(dir);
  await reserveAttempt(firstProcessState, descriptor("follow-a", "modelscope"));

  await assert.rejects(reserveAttempt(staleSecondProcessState, descriptor("follow-b", "bigmodel"), {
    validateAttempts: (attempts) => {
      if (attempts.some((attempt) => attempt.provider === "modelscope" && attempt.caseId.startsWith("follow-"))) {
        const error = new Error("winner already locked");
        error.code = "winner_locked";
        throw error;
      }
    },
  }), (error) => error.code === "winner_locked");
  assert.equal(JSON.parse(readFileSync(join(dir, "state.json"), "utf8")).attempts.length, 1);
});

test("ignores a legacy state lock file even when its PID is active", async (t) => {
  const { openEvaluationState } = await stateModule();
  const dir = tempState(t);
  await openEvaluationState(dir);
  const lockPath = join(dir, "state.lock");
  writeFileSync(lockPath, `${JSON.stringify({ pid: process.pid })}\n`);

  assert.equal((await openEvaluationState(dir)).data.attempts.length, 0);
});

test("serializes many contenders after an abandoned request lease", async (t) => {
  const dir = tempState(t);
  const lockPath = join(dir, "request.lock");
  writeFileSync(lockPath, `${JSON.stringify({ token: "abandoned", expiresAt: Date.now() - 1 })}\n`);
  const goPath = join(dir, "lease-go");
  const eventsPath = join(dir, "lease-events");
  const readyPaths = Array.from({ length: 16 }, (_, index) => join(dir, `lease-ready-${index}`));
  const children = readyPaths.map((readyPath, index) => leaseInChild(dir, readyPath, goPath, eventsPath, String(index)));
  await Promise.all(readyPaths.map(waitForFile));
  writeFileSync(goPath, "go");
  const outcomes = await Promise.all(children);

  assert.deepEqual(new Set(outcomes), new Set(["leased"]));
  let active = 0;
  let maximumActive = 0;
  for (const event of readFileSync(eventsPath, "utf8").trim().split("\n")) {
    active += event.startsWith("start:") ? 1 : -1;
    maximumActive = Math.max(maximumActive, active);
  }
  assert.equal(active, 0);
  assert.equal(maximumActive, 1);
});

test("request and state mutexes cannot self-collide for one ledger", async (t) => {
  const { acquireEvaluationRequestLease, openEvaluationState } = await stateModule();
  const root = tempState(t);
  let collisionDir = null;
  for (let index = 0; index < 100_000; index++) {
    const candidate = join(root, `collision-${index}`);
    const portFor = (key) => 30_000 + createHash("sha256").update(key).digest().readUInt16BE(0) % 10_000;
    if (portFor(`request:${candidate}`) === portFor(`state:${candidate}`)) {
      collisionDir = candidate;
      break;
    }
  }
  assert.notEqual(collisionDir, null, "failed to construct a legacy port-hash collision");

  const release = await acquireEvaluationRequestLease(collisionDir);
  try {
    assert.equal((await openEvaluationState(collisionDir)).data.attempts.length, 0);
  } finally {
    await release();
  }
});

test("a local probe cannot delay request mutex release", async (t) => {
  const { acquireEvaluationRequestLease } = await stateModule();
  const dir = tempState(t);
  const hash = createHash("sha256").update(`request:${dir}`).digest("hex");
  const endpoint = process.platform === "win32" ? `\\\\.\\pipe\\food-sequence-dish-eval-${hash}` :
    process.platform === "linux" ? `\0food-sequence-dish-eval-${hash}` :
      join(tmpdir(), `food-sequence-dish-eval-${hash.slice(0, 40)}.sock`);
  const release = await acquireEvaluationRequestLease(dir);
  const socket = createConnection(endpoint);
  try {
    await once(socket, "connect");
    await Promise.race([
      release(),
      new Promise((_, reject) => setTimeout(() => reject(new Error("mutex release waited for probe")), 500)),
    ]);
  } finally {
    socket.destroy();
  }
});

test("finishes one started attempt once and appends only sanitized evidence", async (t) => {
  const { openEvaluationState, reserveAttempt, finishAttempt } = await stateModule();
  const state = await openEvaluationState(tempState(t));
  const attempt = await reserveAttempt(state, descriptor("tomato-eggs"));
  const candidate = {
    version: 1, dishName: "番茄炒鸡蛋", summary: "候选待核对",
    ingredients: [{ name: "番茄", amount: null, unit: "g", preparation: "生原料", quantityBasis: "unknown", reason: "数量未提供" }],
    questions: [],
  };
  await finishAttempt(state, attempt.id, { status: "passed", code: null, durationMs: 125, hardFailures: [], candidate });
  await assert.rejects(finishAttempt(state, attempt.id, failed), (error) => error.code === "attempt_already_finished");
  const stored = JSON.parse(readFileSync(join(state.dir, "state.json"), "utf8")).attempts[0];
  assert.equal(stored.status, "passed");
  assert.deepEqual(stored.candidate, candidate);
  const line = JSON.parse(readFileSync(join(state.dir, "results.ndjson"), "utf8").trim());
  assert.equal(line.caseId, "tomato-eggs");
  assert.equal(line.status, "passed");
  assert.equal(existsSync(join(state.dir, "state.json.tmp")), false);
});

test("rejects unexpected secret-bearing result fields before persistence", async (t) => {
  const { openEvaluationState, reserveAttempt, finishAttempt } = await stateModule();
  const state = await openEvaluationState(tempState(t));
  const attempt = await reserveAttempt(state, descriptor("secret-case"));
  await assert.rejects(finishAttempt(state, attempt.id, { ...failed, authorization: "synthetic-secret-marker" }),
    (error) => error.code === "invalid_result");
  const serialized = readFileSync(join(state.dir, "state.json"), "utf8");
  assert.equal(serialized.includes("synthetic-secret-marker"), false);
  assert.equal(state.data.attempts[0].status, "started");
});

test("rejects incompatible state versions instead of resetting the budget", async (t) => {
  const { openEvaluationState } = await stateModule();
  const dir = tempState(t);
  writeFileSync(join(dir, "state.json"), JSON.stringify({ version: 2, maxRequests: 20, attempts: [] }));
  await assert.rejects(openEvaluationState(dir), (error) => error.code === "invalid_state");
});

test("rejects a completed state row without completion evidence", async (t) => {
  const { openEvaluationState } = await stateModule();
  const dir = tempState(t);
  writeFileSync(join(dir, "state.json"), JSON.stringify({
    version: 1,
    maxRequests: 20,
    attempts: [{
      id: "attempt-01", caseId: "a", provider: "groq", model: "fixed", status: "passed",
      startedAt: "2026-11-24T00:00:00.000Z", finishedAt: null, code: null, durationMs: null,
      hardFailures: [], candidate: null,
    }],
  }));
  await assert.rejects(openEvaluationState(dir), (error) => error.code === "invalid_state");
});
