import { execFile, spawn } from 'node:child_process';
import { access, realpath } from 'node:fs/promises';
import { get as httpGet } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { promisify } from 'node:util';
import { expectInteger, expectRecord, isPlainRecord, parseJsonText } from '../shared/decode';
import type { LocalModuleId, LocalModuleStatus } from '../shared/localModules';
import type { LocalModuleHost } from './localModuleController';

const execute = promisify(execFile);
const PORTS: Readonly<Record<LocalModuleId, number>> = { gateway: 7979, forge: 8797, orchestration: 8798, runner: 8800 };
const LABELS = { gateway: 'systems.heterarchy.gateway', orchestration: 'systems.heterarchy.orchestration.backend' } as const;
const RESTART_TIMEOUT_MS = 30_000;

export function resolveRunnerStateDir(env: NodeJS.ProcessEnv = process.env): string {
  const explicit = env.HETERARCHY_RUNNER_STATE_DIR?.trim();
  if (explicit !== undefined && explicit.length > 0) {
    return explicit;
  }
  return join(homedir(), '.heterarchy', 'runtime', 'state', 'runner');
}

function healthPathForModule(module: LocalModuleId): string {
  if (module === 'gateway') return '/health/ready';
  if (module === 'orchestration') return '/health';
  return '/healthz';
}

async function command(program: string, args: readonly string[]): Promise<string> {
  try {
    const result = await execute(program, args, { timeout: 3_000, maxBuffer: 512 * 1024, encoding: 'utf8' });
    return result.stdout;
  } catch {
    // launchctl output may contain environment values: never relay raw stderr/stdout.
    throw new Error('로컬 서비스 상태 또는 제어 명령을 확인하지 못했습니다.');
  }
}

function target(module: 'gateway' | 'orchestration'): string {
  if (process.getuid === undefined) throw new Error('이 운영체제에서는 재기동을 지원하지 않습니다.');
  return `gui/${String(process.getuid())}/${LABELS[module]}`;
}

function runtimePath(name: string): string {
  return join(homedir(), '.heterarchy', 'runtime', 'bin', name);
}

function scriptPath(module: 'forge' | 'runner'): string {
  return runtimePath(module === 'forge' ? 'start-forge-backend.sh' : 'start-heterarchy-runner.sh');
}

async function processIdentity(pid: number): Promise<{ uid: number; executable: string } | null> {
  try {
    const result = await execute('/bin/ps', ['-p', String(pid), '-o', 'uid=', '-o', 'comm='], {
      timeout: 3_000, maxBuffer: 16 * 1024, encoding: 'utf8',
    });
    const match = /^\s*(\d+)\s+(.+?)\s*$/.exec(result.stdout);
    if (match?.[1] === undefined || match[2] === undefined) throw new Error('프로세스 식별 응답이 올바르지 않습니다.');
    return { uid: Number(match[1]), executable: match[2] };
  } catch (error: unknown) {
    if (isPlainRecord(error) && error.code === 1 && error.stdout === '') return null;
    throw new Error('프로세스 종료 여부를 확인하지 못했습니다. 자동으로 다시 시작하지 않습니다.', { cause: error });
  }
}

async function inspectStandalone(module: 'forge' | 'runner'): Promise<number | null> {
  await access(scriptPath(module));
  const expected = await realpath(runtimePath(module === 'forge' ? 'forge-backend' : 'heterarchy-runner'));
  const pid = await listenerPid(module);
  const identity = await processIdentity(pid);
  if (identity === null || identity.uid !== process.getuid?.() || identity.executable !== expected) {
    throw new Error('설치된 모듈과 다른 프로세스가 포트를 사용 중입니다.');
  }
  return pid;
}

async function listenerPid(module: LocalModuleId): Promise<number> {
  let output: string;
  try {
    output = await command('/usr/sbin/lsof', ['-nP', `-iTCP:${String(PORTS[module])}`, '-sTCP:LISTEN', '-t']);
  } catch {
    // Absence cannot be distinguished from an inspection failure; never spawn blindly.
    throw new Error('실행 중인 로컬 프로세스를 찾지 못했습니다. 설치된 실행 경로로 먼저 시작하세요.');
  }
  const pids = [...new Set(output.trim().split(/\s+/).map(Number))];
  const pid = pids[0];
  if (pids.length !== 1 || pid === undefined || !Number.isSafeInteger(pid) || pid < 1) {
    throw new Error('포트의 실행 주체를 하나로 확인할 수 없어 재기동하지 않습니다.');
  }
  return pid;
}

async function managedPid(module: 'gateway' | 'orchestration'): Promise<number | null> {
  const output = await command('/bin/launchctl', ['print', target(module)]);
  const match = /^\s*pid = (\d+)\s*$/m.exec(output);
  return match?.[1] === undefined ? null : Number(match[1]);
}

const MAX_HEALTH_BODY_BYTES = 64 * 1024;

function loopbackGet(url: string, timeoutMs: number): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = httpGet(url, { timeout: timeoutMs }, (res) => {
      const chunks: Buffer[] = [];
      let total = 0;
      res.on('data', (chunk: Buffer) => {
        total += chunk.byteLength;
        if (total > MAX_HEALTH_BODY_BYTES) {
          req.destroy(new Error('health payload exceeded limit'));
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => {
        resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') });
      });
      res.on('error', reject);
    });
    req.on('timeout', () => { req.destroy(new Error('timeout')); });
    req.on('error', reject);
  });
}

async function healthy(module: LocalModuleId): Promise<boolean> {
  try {
    const path = healthPathForModule(module);
    const response = await loopbackGet(`http://127.0.0.1:${String(PORTS[module])}${path}`, 1_000);
    return response.status >= 200 && response.status < 300;
  } catch { return false; }
}

async function inspect(module: LocalModuleId): Promise<LocalModuleStatus> {
  try {
    const pid = module === 'gateway' || module === 'orchestration'
      ? await managedPid(module) : await inspectStandalone(module);
    return { module, available: true, healthy: await healthy(module), restarting: false, pid, reason: '' };
  } catch (error: unknown) {
    return { module, available: false, healthy: false, restarting: false, pid: null,
      reason: error instanceof Error ? error.message : '모듈 상태를 확인하지 못했습니다.' };
  }
}

async function assertIdle(): Promise<void> {
  try {
    const response = await loopbackGet('http://127.0.0.1:8800/healthz', 2_000);
    if (response.status < 200 || response.status >= 300) throw new Error('unavailable');
    const raw = parseJsonText(response.body, 'runner.health');
    const record = expectRecord(raw, 'runner.health');
    const count = expectInteger(record.active_runs, 'runner.active_runs', { min: 0 });
    if (count > 0) throw new Error('실행 중인 에이전트 작업이 있습니다. 작업을 마친 뒤 재기동하세요.');
  } catch (error: unknown) {
    if (error instanceof Error && error.message.startsWith('실행 중인')) throw error;
    throw new Error('Runner 작업 상태를 확인할 수 없어 재기동하지 않았습니다.', { cause: error });
  }
}

async function restartStandalone(module: 'forge' | 'runner', previous: LocalModuleStatus): Promise<void> {
  const current = await inspectStandalone(module);
  if (current === null || current !== previous.pid) throw new Error('프로세스가 변경되었습니다. 상태를 새로고침하세요.');
  process.kill(current, 'SIGTERM');
  const deadline = Date.now() + RESTART_TIMEOUT_MS;
  while (await processIdentity(current) !== null) {
    if (Date.now() >= deadline) throw new Error('정상 종료 대기 시간이 지났습니다. 강제 종료하지 않았습니다.');
    await setTimeout(250);
  }
  // The installed script owns the module config and append-only logs; pass explicit Runner state dir.
  const childEnv: NodeJS.ProcessEnv =
    module === 'runner'
      ? { ...process.env, HETERARCHY_RUNNER_STATE_DIR: resolveRunnerStateDir(process.env) }
      : { ...process.env };
  await new Promise<void>((resolve, reject) => {
    const child = spawn('/bin/sh', [scriptPath(module)], {
      detached: true,
      stdio: 'ignore',
      env: childEnv,
    });
    child.once('error', () => reject(new Error('설치된 모듈 실행 스크립트를 시작하지 못했습니다.')));
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}

async function restart(module: LocalModuleId, previous: LocalModuleStatus): Promise<void> {
  if (module === 'forge' || module === 'runner') return restartStandalone(module, previous);
  if (await managedPid(module) !== previous.pid) throw new Error('서비스가 변경되었습니다. 상태를 새로고침하세요.');
  if (previous.pid === null) {
    await command('/bin/launchctl', ['kickstart', target(module)]);
  } else {
    // KeepAlive restarts the registered service after its graceful termination.
    await command('/bin/launchctl', ['kill', 'SIGTERM', target(module)]);
  }
}

async function ownsEndpoint(module: LocalModuleId, pid: number): Promise<boolean> {
  try {
    const listener = await listenerPid(module);
    if (listener === pid) return true;
    if (module !== 'gateway') return false;
    // Gateway's launchd job owns uv; its Python child owns the HTTP socket.
    const parent = await command('/bin/ps', ['-p', String(listener), '-o', 'ppid=']);
    return Number(parent.trim()) === pid;
  } catch { return false; }
}

async function waitForReplacement(module: LocalModuleId, previous: LocalModuleStatus): Promise<void> {
  const deadline = Date.now() + RESTART_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const current = await inspect(module);
    if (current.pid !== null && current.pid !== previous.pid && current.healthy &&
      await ownsEndpoint(module, current.pid)) return;
    await setTimeout(500);
  }
  throw new Error('재기동 후 새 프로세스의 정상 응답을 확인하지 못했습니다. 모듈 로그와 상태를 확인하세요.');
}

export const localModuleHost: LocalModuleHost = { inspect, assertIdle, restart, waitForReplacement };
