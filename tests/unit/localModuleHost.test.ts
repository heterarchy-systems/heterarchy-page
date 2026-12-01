// @vitest-environment node
import { homedir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { localModuleHost } from '../../src/main/localModuleHost';
import type { LocalModuleStatus } from '../../src/shared/localModules';

const mocks = vi.hoisted(() => ({
  execute: vi.fn<(program: string, args: readonly string[]) => Promise<{ stdout: string }>>(),
  spawn: vi.fn(),
}));
vi.mock('node:child_process', async () => {
  const { promisify } = await import('node:util');
  return { execFile: Object.assign(vi.fn(), { [promisify.custom]: mocks.execute }), spawn: mocks.spawn };
});
vi.mock('node:fs/promises', () => ({ access: () => Promise.resolve(), realpath: (path: string) => Promise.resolve(path) }));
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllGlobals(); mocks.execute.mockReset(); mocks.spawn.mockReset(); });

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
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('ok'))));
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
});
