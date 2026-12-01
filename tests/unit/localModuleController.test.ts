// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { LocalModuleController, type LocalModuleHost } from '../../src/main/localModuleController';
import { type LocalModuleId, type LocalModuleStatus } from '../../src/shared/localModules';

function hostFixture(): LocalModuleHost {
  return {
    inspect: vi.fn((module: LocalModuleId): Promise<LocalModuleStatus> => Promise.resolve({
      module, available: true, healthy: true, restarting: false, pid: 123, reason: '',
    })),
    assertIdle: vi.fn(() => Promise.resolve()),
    restart: vi.fn(() => Promise.resolve()),
    waitForReplacement: vi.fn(() => Promise.resolve()),
  };
}

describe('Local module restart authority', () => {
  it('rejects arbitrary targets and remote control without calling the host', async () => {
    const host = hostFixture();
    const local = new LocalModuleController(host, true);
    await expect(local.restart('forge; rm -rf /', () => Promise.resolve(true))).rejects.toThrow();
    expect((await new LocalModuleController(host, false).restart('forge', () => Promise.resolve(true))).outcome).toBe('failed');
    expect(host.inspect).not.toHaveBeenCalled();
    expect(host.restart).not.toHaveBeenCalled();
  });

  it('holds the restart gate across confirmation and refuses concurrent mutations', async () => {
    const host = hostFixture();
    const controller = new LocalModuleController(host, true);
    let confirm: (answer: boolean) => void = () => undefined;
    const confirmation = new Promise<boolean>((resolve) => { confirm = resolve; });
    const first = controller.restart('gateway', () => confirmation);
    const idle = vi.fn();
    const drained = controller.whenIdle().then(idle);
    await vi.waitFor(() => { expect(host.inspect).toHaveBeenCalled(); });
    expect((await controller.statuses()).find((item) => item.module === 'gateway')?.restarting).toBe(true);
    expect((await controller.restart('runner', () => Promise.resolve(true))).outcome).toBe('failed');
    expect(idle).not.toHaveBeenCalled();
    confirm(false);
    expect((await first).outcome).toBe('cancelled');
    await drained;
    expect(idle).toHaveBeenCalledTimes(1);
    expect(host.restart).not.toHaveBeenCalled();
    expect((await controller.restart('runner', () => Promise.resolve(true))).outcome).toBe('restarted');
    expect(host.restart).toHaveBeenCalledTimes(1);
  });

  it('does not terminate a module while agents are active', async () => {
    const host = { ...hostFixture(), assertIdle: vi.fn(() => Promise.reject(new Error('active runs'))) };
    const result = await new LocalModuleController(host, true).restart('orchestration', () => Promise.resolve(true));
    expect(result).toMatchObject({ outcome: 'failed', message: 'active runs' });
    expect(host.restart).not.toHaveBeenCalled();
  });

  it('rechecks ownership after confirmation and never reports health timeout as success', async () => {
    const inspect = vi.fn<LocalModuleHost['inspect']>()
      .mockResolvedValueOnce({ module: 'forge', available: true, healthy: true, restarting: false, pid: 123, reason: '' })
      .mockResolvedValueOnce({ module: 'forge', available: false, healthy: false, restarting: false, pid: null, reason: 'owner changed' });
    const host = { ...hostFixture(), inspect };
    expect((await new LocalModuleController(host, true).restart('forge', () => Promise.resolve(true))).message).toBe('owner changed');
    expect(host.restart).not.toHaveBeenCalled();
    const timeoutHost = { ...hostFixture(), waitForReplacement: vi.fn(() => Promise.reject(new Error('replacement timeout'))) };
    const controller = new LocalModuleController(timeoutHost, true);
    expect((await controller.restart('forge', () => Promise.resolve(true))).outcome).toBe('failed');
    expect((await controller.statuses()).every((item) => !item.restarting)).toBe(true);
  });
});
