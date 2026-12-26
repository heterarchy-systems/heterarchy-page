import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CliUsagePanel } from '../../src/renderer/components/common/CliUsagePanel';
import { LOCAL_MODULE_IDS, type LocalModuleRestartResult } from '../../src/shared/localModules';
import type {
  BrokerSettingsRequest,
  BrokerSettingsResponse,
  CliQuotasResponse,
  CliSettingsResponse,
  CliToolKey,
  DaemonLogsResponse,
  OAuthMcpStatusResponse,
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

const OAUTH_STATUS: OAuthMcpStatusResponse = {
  protectedResourceUrl: 'https://gw.example/.well-known/oauth-protected-resource/mcp',
  authorizationServerUrl: 'https://gw.example/.well-known/oauth-authorization-server',
  mcpEndpointUrl: 'https://gw.example/mcp',
  oauthEnabled: true,
  registeredClientsCount: 4,
  activeTokensCount: 9,
  supportedScopes: ['mcp:read', 'mcp:write'],
  mcpTools: ['heterarchy_list_goals', 'heterarchy_submit_goal'],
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

function isOk(testId: string): string | null {
  return screen.getByTestId(testId).getAttribute('data-ok');
}

afterEach(() => {
  cleanup();
});

describe('SettingsView broker settings', () => {
  it('renders the section title without manual Quorum Size or Fencing Epoch inputs', () => {
    renderSettings({});
    expect(
      screen.getByText('Heterarchy Broker 연결 설정 (Consensus & Epoch Fencing)'),
    ).toBeTruthy();
    expect(inputValue('Broker 주소')).toBe('127.0.0.1:8811');
    expect(screen.queryByLabelText('Quorum Size')).toBeNull();
    expect(screen.queryByLabelText('Fencing Epoch')).toBeNull();
    expect(screen.queryByTestId('broker-consensus-pill')).toBeNull();
  });

  it('pre-fills addresses when toggling between single and cluster modes', async () => {
    const user = userEvent.setup();
    renderSettings({});

    await user.click(screen.getByRole('radio', { name: /3노드 Raft 클러스터/ }));
    expect(inputValue('Broker 주소')).toBe('127.0.0.1:8811');
    expect(inputValue('Operations 주소')).toBe('127.0.0.1:9811');
    expect(inputValue('node-1 Broker 주소')).toBe('127.0.0.1:8811');
    expect(inputValue('node-2 Broker 주소')).toBe('127.0.0.1:8812');
    expect(inputValue('node-3 Broker 주소')).toBe('127.0.0.1:8813');
    expect(inputValue('node-1 Operations 주소')).toBe('127.0.0.1:9811');
    expect(inputValue('node-2 Operations 주소')).toBe('127.0.0.1:9812');
    expect(inputValue('node-3 Operations 주소')).toBe('127.0.0.1:9813');

    await user.click(screen.getByRole('radio', { name: /단일 노드/ }));
    expect(inputValue('Broker 주소')).toBe('127.0.0.1:8811');
    expect(inputValue('Operations 주소')).toBe('127.0.0.1:9811');
    expect(screen.queryByLabelText('node-2 Broker 주소')).toBeNull();
  });

  it('invokes onProbeBroker from the probe button', async () => {
    const user = userEvent.setup();
    const onProbeBroker = vi.fn();
    renderSettings({ onProbeBroker });
    await user.click(screen.getByRole('button', { name: /연결 테스트 \(Probe\)/ }));
    expect(onProbeBroker).toHaveBeenCalledTimes(1);
  });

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

  it('initializes the form from the broker prop, renders the read-only consensus pill, and shows node badges', () => {
    renderSettings({ broker: CLUSTER_BROKER });
    expect(screen.getByRole('radio', { name: /3노드 Raft 클러스터/ }).getAttribute('aria-checked')).toBe(
      'true',
    );
    expect(screen.getByTestId('broker-consensus-pill').textContent).toBe('Quorum 2/3 · Epoch #7');
    expect(inputValue('node-3 Operations 주소')).toBe('127.0.0.1:9813');

    expect(isOk('broker-overall-health')).toBe('false');
    expect(screen.getByTestId('broker-probed-at').textContent).toContain('2026-11-18 12:30:45 UTC');

    expect(isOk('broker-node-node-1-broker-tcp')).toBe('true');
    expect(isOk('broker-node-node-1-operations-tcp')).toBe('true');
    expect(isOk('broker-node-node-1-health')).toBe('true');
    expect(isOk('broker-node-node-2-broker-tcp')).toBe('true');
    expect(isOk('broker-node-node-2-operations-tcp')).toBe('false');
    expect(isOk('broker-node-node-2-health')).toBe('false');
    expect(isOk('broker-node-node-3-broker-tcp')).toBe('false');
    const row = screen.getByTestId('broker-node-status-node-3');
    expect(within(row).getByText('Operations TCP')).toBeTruthy();
  });

  it('re-initializes the form when a new broker response arrives', () => {
    const { rerender } = render(<SettingsView {...BASE_PROPS} initialSection="connection" />);
    expect(screen.queryByTestId('broker-consensus-pill')).toBeNull();
    rerender(
      <SettingsView
        {...BASE_PROPS}
        initialSection="connection"
        broker={{ ...CLUSTER_BROKER, healthy: true, tlsEnabled: true }}
      />,
    );
    expect(screen.getByTestId('broker-consensus-pill').textContent).toBe('Quorum 2/3 · Epoch #7');
    expect(screen.getByRole('switch', { name: 'TLS' }).getAttribute('aria-checked')).toBe('true');
    expect(isOk('broker-overall-health')).toBe('true');
  });

  it('disables actions and shows status while busy, and renders broker errors', () => {
    renderSettings({
      brokerBusy: true,
      brokerError: 'broker unreachable',
      onProbeBroker: () => undefined,
      onSaveBroker: () => undefined,
    });
    const probe = screen.getByRole('button', { name: /연결 테스트 \(Probe\)/ });
    const save = screen.getByRole('button', { name: '설정 저장' });
    expect(probe instanceof HTMLButtonElement && probe.disabled).toBe(true);
    expect(save instanceof HTMLButtonElement && save.disabled).toBe(true);
    expect(screen.getByRole('status').textContent).toContain('Broker 요청 처리 중');
    expect(screen.getByText('broker unreachable')).toBeTruthy();
  });
});

describe('SettingsView OAuth / MCP status card', () => {
  const CARD_TITLE = 'OAuth 2.0 Protected Resource & Remote MCP 엔드포인트 상태';

  it('shows an empty state when status is null', () => {
    renderSettings({ initialSection: 'runtime', oauthMcpStatus: null });
    expect(screen.getByText(CARD_TITLE)).toBeTruthy();
    expect(screen.getByTestId('oauth-mcp-empty')).toBeTruthy();
    expect(screen.queryByTestId('oauth-enabled-badge')).toBeNull();
  });

  it('renders live status contents', () => {
    renderSettings({ initialSection: 'runtime', oauthMcpStatus: OAUTH_STATUS });
    expect(screen.getByTestId('oauth-protected-resource-url').textContent).toBe(
      OAUTH_STATUS.protectedResourceUrl,
    );
    expect(screen.getByTestId('oauth-authorization-server-url').textContent).toBe(
      OAUTH_STATUS.authorizationServerUrl,
    );
    expect(screen.getByTestId('oauth-mcp-endpoint-url').textContent).toBe(OAUTH_STATUS.mcpEndpointUrl);
    expect(isOk('oauth-enabled-badge')).toBe('true');
    expect(screen.getByTestId('oauth-registered-clients').textContent).toBe('4');
    expect(screen.getByTestId('oauth-active-tokens').textContent).toBe('9');
    const scopes = screen.getByTestId('oauth-scopes');
    expect(within(scopes).getByText('mcp:read')).toBeTruthy();
    expect(within(scopes).getByText('mcp:write')).toBeTruthy();
    const tools = screen.getByTestId('oauth-mcp-tools');
    expect(within(tools).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'heterarchy_list_goals',
      'heterarchy_submit_goal',
    ]);
  });

  it('shows a disabled badge and error, and refreshes on click', async () => {
    const user = userEvent.setup();
    const onRefreshOAuthMcpStatus = vi.fn();
    renderSettings({
      initialSection: 'runtime',
      oauthMcpStatus: { ...OAUTH_STATUS, oauthEnabled: false },
      oauthMcpError: 'status fetch failed',
      onRefreshOAuthMcpStatus,
    });
    expect(isOk('oauth-enabled-badge')).toBe('false');
    expect(screen.getByText('status fetch failed')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /상태 새로고침/ }));
    expect(onRefreshOAuthMcpStatus).toHaveBeenCalledTimes(1);
  });
});

const CLI_SETTINGS: CliSettingsResponse = {
  detectedAtMs: 1,
  tools: [
    {
      tool: 'codex',
      displayName: 'Codex CLI',
      enabled: true,
      configuredPath: null,
      effectivePath: '/opt/homebrew/bin/codex',
      source: 'login_shell',
      detectedCandidates: ['/opt/homebrew/bin/codex'],
      executableValid: true,
      version: 'codex-cli 0.166.0',
      loginState: 'logged_in',
      loginDetail: 'Logged in using ChatGPT',
      jsonStreamMode: 'codex exec --json (JSONL)',
      notes: [],
    },
    {
      tool: 'agy',
      displayName: 'Antigravity CLI (agy)',
      enabled: true,
      configuredPath: null,
      effectivePath: null,
      source: 'not_found',
      detectedCandidates: [],
      executableValid: false,
      version: null,
      loginState: 'unknown',
      loginDetail: '경로가 없어 확인하지 못했습니다.',
      jsonStreamMode: 'agy --print --output-format stream-json',
      notes: [],
    },
  ],
};

const DAEMON_LOGS: DaemonLogsResponse = {
  logDirectory: '/tmp/logs',
  recentTraces: [],
  services: [
    {
      service: 'orchestration',
      logPath: '/tmp/logs/orchestration.log',
      available: true,
      sizeBytes: 10,
      lines: ['boot ok', 'broker config synced', 'dag-run idle'],
    },
    {
      service: 'runner',
      logPath: '/tmp/logs/runner.log',
      available: true,
      sizeBytes: 42,
      lines: ['heterarchy-runner listening bind=127.0.0.1:8800', 'completed CLI stream run'],
    },
  ],
};

describe('SettingsView feature-separated sections', () => {
  it('defaults to appearance and cleanly separates appearance, connection, logs, and cli sections', async () => {
    const user = userEvent.setup();
    render(
      <SettingsView
        {...BASE_PROPS}
        broker={CLUSTER_BROKER}
        daemonLogs={DAEMON_LOGS}
        cliSettings={CLI_SETTINGS}
      />,
    );

    expect(screen.getByTestId('language-settings-card')).toBeTruthy();
    expect(screen.getByTestId('font-scale-settings-card')).toBeTruthy();
    expect(screen.queryByTestId('broker-settings-card')).toBeNull();
    expect(screen.queryByTestId('cli-connection-card')).toBeNull();

    await user.click(screen.getByTestId('settings-section-connection'));
    expect(screen.getByTestId('broker-settings-card')).toBeTruthy();
    expect(screen.getByTestId('broker-log-card').textContent).toContain('readback=drift');
    expect(screen.getByTestId('broker-log-card').textContent).toContain('broker config synced');
    expect(screen.queryByTestId('daemon-log-card-orchestration')).toBeNull();
    expect(screen.queryByTestId('cli-connection-card')).toBeNull();
    expect(screen.queryByTestId('oauth-mcp-card')).toBeNull();

    await user.click(screen.getByTestId('settings-section-logs'));
    expect(screen.getByTestId('daemon-log-card-orchestration')).toBeTruthy();
    expect(screen.getByTestId('daemon-log-card-runner')).toBeTruthy();
    await user.click(screen.getByRole('tab', { name: 'Runner (8800)' }));
    expect(screen.getByTestId('daemon-log-card-runner').textContent).toContain(
      'heterarchy-runner listening bind=127.0.0.1:8800',
    );
    expect(screen.queryByTestId('daemon-log-card-orchestration')).toBeNull();
    expect(screen.queryByTestId('broker-settings-card')).toBeNull();

    await user.click(screen.getByTestId('settings-section-cli'));
    expect(screen.getByTestId('cli-connection-card')).toBeTruthy();
    expect(screen.queryByTestId('language-settings-card')).toBeNull();
    expect(screen.queryByTestId('daemon-log-card-orchestration')).toBeNull();
  });

  it('shows CLI detection results and registers or clears a path', async () => {
    const user = userEvent.setup();
    const onSaveCliPath = vi.fn<(tool: CliToolKey, path: string | null) => void>();
    const onRefreshCli = vi.fn();
    renderSettings({ cliSettings: CLI_SETTINGS, onSaveCliPath, onRefreshCli });
    await user.click(screen.getByTestId('settings-section-cli'));

    expect(screen.getByTestId('cli-source-codex').textContent).toContain('로그인 셸');
    expect(screen.getByTestId('cli-login-codex').textContent).toContain('로그인됨');
    expect(screen.getByTestId('cli-source-agy').textContent).toContain('찾지 못함');
    expect(screen.getByTestId('cli-save-agy').hasAttribute('disabled')).toBe(true);

    await user.type(screen.getByTestId('cli-path-input-agy'), '/Users/me/bin/agy');
    await user.click(screen.getByTestId('cli-save-agy'));
    expect(onSaveCliPath).toHaveBeenCalledWith('agy', '/Users/me/bin/agy');

    await user.click(screen.getByTestId('cli-candidate-codex-0'));
    const codexInput = screen.getByTestId('cli-path-input-codex');
    expect(codexInput instanceof HTMLInputElement && codexInput.value).toBe(
      '/opt/homebrew/bin/codex',
    );

    await user.click(screen.getByTestId('cli-refresh'));
    expect(onRefreshCli).toHaveBeenCalledTimes(1);
  });

  it('triggers Broker owner authority recovery from the Broker settings card', async () => {
    const user = userEvent.setup();
    const onRecoverBrokerOwner = vi.fn();
    render(
      <SettingsView
        {...BASE_PROPS}
        initialSection="connection"
        broker={CLUSTER_BROKER}
        onProbeBroker={vi.fn()}
        onRecoverBrokerOwner={onRecoverBrokerOwner}
        onSaveBroker={vi.fn()}
      />,
    );

    await user.click(screen.getByTestId('recover-broker-owner-btn'));
    expect(onRecoverBrokerOwner).toHaveBeenCalledTimes(1);
  });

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

  it('keeps CliUsagePanel observation times explicit and isolates provider-local errors', () => {
    const data: CliQuotasResponse = {
      codexState: 'unavailable',
      primary: null,
      secondary: null,
      codexObservedAtMs: null,
      codexRateLimit: null,
      codexErrorCode: null,
      codexIssue: 'invalid',
      antigravity: null,
      claude: {
        state: 'available',
        windows: [{ bucket: 'all_models', durationMinutes: 10_080, usedPercent: 62, resetsAtSec: null }],
        observedAtMs: 1_796_155_740_000,
        issue: null,
      },
      observedAtMs: 1_796_155_740_000,
    };
    render(<CliUsagePanel data={data} busy={false} error={null} onRefresh={() => undefined} />);
    expect(screen.getByText('잘못된 제공자 응답')).toBeTruthy();
    expect(screen.getAllByRole('progressbar').map((bar) => bar.getAttribute('aria-valuenow'))).toEqual(['38', '38']);
  });
});
