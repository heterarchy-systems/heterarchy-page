import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_MODULE_IDS, type LocalModuleRestartResult } from '../../src/shared/localModules';
import type {
  BrokerSettingsRequest,
  BrokerSettingsResponse,
} from '../../src/renderer/api/types';
import { SettingsView, type SettingsViewProps } from '../../src/renderer/components/center/SettingsView';

const BASE_PROPS: SettingsViewProps = {
  gatewayHealth: 'online',
  daemonLogs: null,
  isLoadingLogs: false,
  logsError: null,
  onRefreshLogs: () => undefined,
  onRetryGateway: () => undefined,
};

const CLUSTER_BROKER: BrokerSettingsResponse = {
  mode: 'cluster',
  brokerAddress: '127.0.0.1:8811',
  operationsAddress: '127.0.0.1:9811',
  tlsEnabled: false,
  quorumSize: 2,
  fencingEpoch: 7,
  healthy: false,
  probedAtMs: Date.UTC(2026, 10, 18, 12, 30, 45),
  nodes: [
    {
      nodeId: 'node-1',
      brokerAddress: '127.0.0.1:8811',
      operationsAddress: '127.0.0.1:9811',
      brokerReachable: true,
      operationsReachable: true,
      healthOk: true,
    },
    {
      nodeId: 'node-2',
      brokerAddress: '127.0.0.1:8812',
      operationsAddress: '127.0.0.1:9812',
      brokerReachable: true,
      operationsReachable: false,
      healthOk: false,
    },
    {
      nodeId: 'node-3',
      brokerAddress: '127.0.0.1:8813',
      operationsAddress: '127.0.0.1:9813',
      brokerReachable: false,
      operationsReachable: false,
      healthOk: false,
    },
  ],
  updatedAtMs: 1,
  lastProbeDetail: 'TCP probe: 1/3 nodes healthy; readback=drift',
};

function renderSettings(extra: Partial<SettingsViewProps>): void {
  render(<SettingsView {...BASE_PROPS} initialSection="connection" {...extra} />);
}

function inputValue(label: string): string {
  const element = screen.getByLabelText(label);
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`${label} is not an input`);
  }
  return element.value;
}

afterEach(() => {
  cleanup();
});

describe('SettingsView broker settings', () => {
  it('saves a single-node payload with auto-derived quorumSize=1 and preserved fencingEpoch', async () => {
    const user = userEvent.setup();
    const onSaveBroker = vi.fn<(request: BrokerSettingsRequest) => void>();
    renderSettings({
      broker: { ...CLUSTER_BROKER, mode: 'single', quorumSize: 1, fencingEpoch: 5, nodes: [] },
      onSaveBroker,
    });

    const tls = screen.getByRole('switch', { name: 'TLS' });
    expect(tls.getAttribute('aria-checked')).toBe('false');
    await user.click(tls);
    expect(tls.getAttribute('aria-checked')).toBe('true');

    const broker = screen.getByLabelText('Broker 주소');
    await user.clear(broker);
    await user.type(broker, '10.0.0.5:8811');

    await user.click(screen.getByRole('button', { name: '설정 저장' }));
    expect(onSaveBroker).toHaveBeenCalledTimes(1);
    expect(onSaveBroker).toHaveBeenCalledWith({
      mode: 'single',
      brokerAddress: '10.0.0.5:8811',
      operationsAddress: '127.0.0.1:9811',
      clusterNodes: [],
      tlsEnabled: true,
      quorumSize: 1,
      fencingEpoch: 5,
    });
  });

  it('saves a cluster payload with auto-derived quorumSize=2 and keeps primary in sync with node-1', async () => {
    const user = userEvent.setup();
    const onSaveBroker = vi.fn<(request: BrokerSettingsRequest) => void>();
    renderSettings({ onSaveBroker });

    await user.click(screen.getByRole('radio', { name: /3노드 Raft 클러스터/ }));
    const node1 = screen.getByLabelText('node-1 Broker 주소');
    await user.clear(node1);
    await user.type(node1, '10.0.0.1:8811');
    expect(inputValue('Broker 주소')).toBe('10.0.0.1:8811');

    await user.click(screen.getByRole('button', { name: '설정 저장' }));
    expect(onSaveBroker).toHaveBeenCalledWith({
      mode: 'cluster',
      brokerAddress: '10.0.0.1:8811',
      operationsAddress: '127.0.0.1:9811',
      clusterNodes: [
        { nodeId: 'node-1', brokerAddress: '10.0.0.1:8811', operationsAddress: '127.0.0.1:9811' },
        { nodeId: 'node-2', brokerAddress: '127.0.0.1:8812', operationsAddress: '127.0.0.1:9812' },
        { nodeId: 'node-3', brokerAddress: '127.0.0.1:8813', operationsAddress: '127.0.0.1:9813' },
      ],
      tlsEnabled: false,
      quorumSize: 2,
      fencingEpoch: 1,
    });
  });

  it('rejects an empty broker address without calling onSaveBroker', async () => {
    const user = userEvent.setup();
    const onSaveBroker = vi.fn();
    renderSettings({ onSaveBroker });
    const brokerInput = screen.getByLabelText('Broker 주소');
    await user.clear(brokerInput);
    await user.click(screen.getByRole('button', { name: '설정 저장' }));
    expect(onSaveBroker).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('Broker address');
  });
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
