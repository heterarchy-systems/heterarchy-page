// @vitest-environment node
import { EventEmitter } from 'node:events';
import type { ClientRequest, IncomingMessage } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { localModuleHost } from '../../src/main/localModuleHost';
import type { LocalModuleStatus } from '../../src/shared/localModules';

const mocks = vi.hoisted(() => ({
  execute: vi.fn<(program: string, args: readonly string[]) => Promise<{ stdout: string }>>(),
  spawn: vi.fn(),
  httpGet: vi.fn(),
}));
vi.mock('node:child_process', async () => {
  const { promisify } = await import('node:util');
  return { execFile: Object.assign(vi.fn(), { [promisify.custom]: mocks.execute }), spawn: mocks.spawn };
});
vi.mock('node:http', () => ({ get: mocks.httpGet }));
vi.mock('node:fs/promises', () => ({ access: () => Promise.resolve(), realpath: (path: string) => Promise.resolve(path) }));
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  mocks.execute.mockReset();
  mocks.spawn.mockReset();
  mocks.httpGet.mockReset();
});

function mockHttpResponse(statusCode: number, body: string): void {
  mocks.httpGet.mockImplementation((_url: string, _opts: unknown, cb: (res: IncomingMessage) => void) => {
    const req = Object.assign(new EventEmitter(), { destroy: vi.fn() }) as unknown as ClientRequest;
    const res = Object.assign(new EventEmitter(), { statusCode }) as unknown as IncomingMessage;
    queueMicrotask(() => {
      cb(res);
      res.emit('data', Buffer.from(body, 'utf8'));
      res.emit('end');
    });
    return req;
  });
}

const previous: LocalModuleStatus = { module: 'forge', available: true, healthy: true, restarting: false, pid: 321, reason: '' };
const binary = join(homedir(), '.heterarchy/runtime/bin/forge-backend');

describe('Native local module host', () => {
  it('refuses to signal a different executable using the module port', async () => {
    const kill = vi.spyOn(process, 'kill').mockReturnValue(true);
    mocks.execute.mockImplementation((program) => Promise.resolve({
      stdout: program.endsWith('lsof') ? '321\n' : `${String(process.getuid?.())} /another/program\n`,
    }));
    await expect(localModuleHost.restart('forge', previous)).rejects.toThrow('다른 프로세스');
    expect(kill).not.toHaveBeenCalled();
    expect(mocks.spawn).not.toHaveBeenCalled();
  });

  it('does not launch a replacement when checking termination fails', async () => {
    const kill = vi.spyOn(process, 'kill').mockReturnValue(true);
    mocks.execute.mockResolvedValueOnce({ stdout: '321\n' })
      .mockResolvedValueOnce({ stdout: `${String(process.getuid?.())} ${binary}\n` })
      .mockRejectedValueOnce({ code: 'ETIMEDOUT', stdout: '' });
    await expect(localModuleHost.restart('forge', previous)).rejects.toThrow('종료 여부');
    expect(kill).toHaveBeenCalledWith(321, 'SIGTERM');
    expect(mocks.spawn).not.toHaveBeenCalled();
  });

  it('uses a fixed launchd target and graceful signal without force-kill', async () => {
    mocks.execute.mockResolvedValue({ stdout: '\tpid = 321\n' });
    await localModuleHost.restart('gateway', { ...previous, module: 'gateway' });
    expect(mocks.execute).toHaveBeenLastCalledWith('/bin/launchctl', [
      'kill', 'SIGTERM', `gui/${String(process.getuid?.())}/systems.heterarchy.gateway`,
    ], expect.objectContaining({ timeout: 3000 }));
  });

  it('requires the healthy HTTP listener to belong to the replacement service', async () => {
    vi.useFakeTimers();
    mockHttpResponse(200, 'ok');
    mocks.execute.mockImplementation((program, args) => {
      if (program.endsWith('launchctl')) return Promise.resolve({ stdout: '\tpid = 456\n' });
      if (program.endsWith('lsof')) return Promise.resolve({ stdout: '999\n' });
      if (args.includes('ppid=')) return Promise.resolve({ stdout: '321\n' });
      throw new Error('unexpected command');
    });
    const result = localModuleHost.waitForReplacement('gateway', { ...previous, module: 'gateway' });
    const rejection = expect(result).rejects.toThrow('새 프로세스');
    await vi.advanceTimersByTimeAsync(31_000);
    await rejection;
  });

  it('probes Runner healthz via raw node:http without browser Sec-Fetch headers and blocks active runs', async () => {
    mockHttpResponse(200, JSON.stringify({ status: 'alive', active_runs: 0 }));
    await expect(localModuleHost.assertIdle('runner')).resolves.toBeUndefined();
    expect(mocks.httpGet).toHaveBeenCalledWith(
      'http://127.0.0.1:8800/healthz',
      expect.objectContaining({ timeout: 2000 }),
      expect.any(Function),
    );

    mockHttpResponse(200, JSON.stringify({ status: 'alive', active_runs: 2 }));
    await expect(localModuleHost.assertIdle('runner')).rejects.toThrow('실행 중인 에이전트 작업이 있습니다.');
  });

  it('probes Gateway /health/ready on inspect and passes explicit HETERARCHY_RUNNER_STATE_DIR when restarting Runner', async () => {
    mockHttpResponse(200, JSON.stringify({ status: 'ready' }));
    mocks.execute.mockResolvedValue({ stdout: '\tpid = 321\n' });
    const status = await localModuleHost.inspect('gateway');
    expect(status.healthy).toBe(true);
    expect(mocks.httpGet).toHaveBeenCalledWith(
      'http://127.0.0.1:7979/health/ready',
      expect.objectContaining({ timeout: 1000 }),
      expect.any(Function),
    );

    const runnerBinary = join(homedir(), '.heterarchy/runtime/bin/heterarchy-runner');
    const kill = vi.spyOn(process, 'kill').mockReturnValue(true);
    mocks.execute
      .mockResolvedValueOnce({ stdout: '777\n' })
      .mockResolvedValueOnce({ stdout: `${String(process.getuid?.())} ${runnerBinary}\n` })
      .mockRejectedValueOnce({ code: 1, stdout: '' });
    mocks.spawn.mockImplementation(() => {
      const child = Object.assign(new EventEmitter(), { unref: vi.fn() });
      queueMicrotask(() => child.emit('spawn'));
      return child;
    });

    await localModuleHost.restart('runner', {
      module: 'runner',
      available: true,
      healthy: true,
      restarting: false,
      pid: 777,
      reason: '',
    });
    expect(kill).toHaveBeenCalledWith(777, 'SIGTERM');
    expect(mocks.spawn).toHaveBeenCalledTimes(1);
    const spawnCall = mocks.spawn.mock.calls[0] as
      | readonly [string, readonly string[], { readonly detached?: boolean; readonly env?: Record<string, string | undefined> }]
      | undefined;
    expect(spawnCall?.[0]).toBe('/bin/sh');
    expect(spawnCall?.[1]).toEqual([join(homedir(), '.heterarchy/runtime/bin/start-heterarchy-runner.sh')]);
    expect(spawnCall?.[2].detached).toBe(true);
    expect(spawnCall?.[2].env?.HETERARCHY_RUNNER_STATE_DIR?.length).toBeGreaterThan(0);
  });
});
