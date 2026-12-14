import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SettingsView } from '../../src/renderer/components/center/SettingsView';
import { LOCAL_MODULE_IDS, type LocalModuleRestartResult } from '../../src/shared/localModules';

afterEach(() => { cleanup(); Object.defineProperty(window, 'heterarchyDesktop', { value: undefined, configurable: true }); });

function renderSettings(): void {
  render(<SettingsView gatewayHealth="online" daemonLogs={null} isLoadingLogs={false} logsError={null}
    onRefreshLogs={() => undefined} onRetryGateway={() => undefined} initialSection="system" />);
}

describe('Settings module restart controls', () => {
  it('starts only the selected module, disables duplicates and reports failed restarts', async () => {
    let finish: (result: LocalModuleRestartResult) => void = () => undefined;
    const request = new Promise<LocalModuleRestartResult>((resolve) => { finish = resolve; });
    const restart = vi.fn(() => request);
    Object.defineProperty(window, 'heterarchyDesktop', { configurable: true, value: {
      getLocalModules: () => Promise.resolve(LOCAL_MODULE_IDS.map((module) => ({ module,
        available: true, healthy: true, restarting: false, pid: 123, reason: '' }))),
      restartLocalModule: restart,
    } });
    renderSettings();
    const button = await screen.findByRole('button', { name: 'Orchestration 재기동' });
    await waitFor(() => { expect(button.hasAttribute('disabled')).toBe(false); });
    await userEvent.click(button);
    expect(restart).toHaveBeenCalledWith('orchestration');
    expect(screen.getByRole('button', { name: 'Runner 재기동' }).hasAttribute('disabled')).toBe(true);
    await userEvent.click(button);
    expect(restart).toHaveBeenCalledTimes(1);
    finish({ module: 'orchestration', outcome: 'failed', message: '정상 종료를 확인하지 못했습니다.' });
    expect((await screen.findByRole('alert')).textContent).toContain('정상 종료를 확인하지 못했습니다.');
    await waitFor(() => { expect(button.hasAttribute('disabled')).toBe(false); });
  });

  it('explains an older or absent desktop bridge without showing working restart buttons', async () => {
    renderSettings();
    expect((await screen.findByRole('alert')).textContent).toContain('데스크톱 앱');
    expect(screen.queryByRole('button', { name: 'Gateway 재기동' })).toBeNull();
  });
});
