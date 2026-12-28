import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_MODULE_IDS, type LocalModuleRestartResult } from '../../src/shared/localModules';
import { SettingsView, type SettingsViewProps } from '../../src/renderer/components/center/SettingsView';

const BASE_PROPS: SettingsViewProps = {
  gatewayHealth: 'online',
  daemonLogs: null,
  isLoadingLogs: false,
  logsError: null,
  onRefreshLogs: () => undefined,
  onRetryGateway: () => undefined,
};

afterEach(() => {
  cleanup();
});

describe('SettingsView feature-separated sections', () => {
  it('guards local module restarts against duplicates and explains absent desktop bridge', async () => {
    let finish: (result: LocalModuleRestartResult) => void = () => undefined;
    const restart = vi.fn(() => new Promise<LocalModuleRestartResult>((resolve) => { finish = resolve; }));
    Object.defineProperty(window, 'heterarchyDesktop', { configurable: true, value: {
      getLocalModules: () => Promise.resolve(LOCAL_MODULE_IDS.map((module) => ({ module, available: true, healthy: true, restarting: false, pid: 123, reason: '' }))),
      restartLocalModule: restart,
    } });
    try {
      render(<SettingsView {...BASE_PROPS} initialSection="system" />);
      const button = await screen.findByRole('button', { name: 'Orchestration 재기동' });
      await waitFor(() => { expect(button.hasAttribute('disabled')).toBe(false); });
      await userEvent.click(button);
      expect(restart).toHaveBeenCalledWith('orchestration');
      expect(screen.getByRole('button', { name: 'Runner 재기동' }).hasAttribute('disabled')).toBe(true);
      finish({ module: 'orchestration', outcome: 'failed', message: '정상 종료를 확인하지 못했습니다.' });
      expect((await screen.findByRole('alert')).textContent).toContain('정상 종료를 확인하지 못했습니다.');
      cleanup();
      Object.defineProperty(window, 'heterarchyDesktop', { value: undefined, configurable: true });
      render(<SettingsView {...BASE_PROPS} initialSection="system" />);
      expect((await screen.findByRole('alert')).textContent).toContain('데스크톱 앱');
    } finally {
      Object.defineProperty(window, 'heterarchyDesktop', { value: undefined, configurable: true });
    }
  });
});
