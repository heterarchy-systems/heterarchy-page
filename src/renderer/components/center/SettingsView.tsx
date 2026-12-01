import { useEffect, useRef, useState, type ChangeEvent, type ReactElement } from 'react';
import { DEFAULT_GATEWAY_URL } from '../../../shared/ipc';
import {
  areDesktopNotificationsEnabled,
  setDesktopNotificationsEnabled,
  triggerDesktopNotification,
} from '../../api/desktopNotifications';
import type {
  BrokerClusterNodeSpec,
  BrokerMode,
  BrokerNodeStatus,
  BrokerSettingsRequest,
  BrokerSettingsResponse,
  CliSettingsResponse,
  CliToolKey,
  ConsoleRuntimeSettingsResponse,
  DaemonLogFileSnapshot,
  DaemonLogsResponse,
  DiscussionPersonaItem,
  ModeratorSystemPromptItem,
  OAuthMcpStatusResponse,
  UpdateConsoleRuntimeSettingsRequest,
  UpsertDiscussionPersonaRequest,
  UpsertModeratorSystemPromptRequest,
} from '../../api/types';
import {
  BellIcon,
  ChevronDownIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  SettingsIcon,
} from '../icons/MonolineIcons';
import { CliConnectionCard } from './CliConnectionCard';
import { DaemonStatusSummary } from './DaemonStatusSummary';
import { ModuleRestartSettings } from './ModuleRestartSettings';
import { ModeratorSystemPromptManager } from './ModeratorSystemPromptManager';
import { RuntimeEnvironmentSettingsCard } from './RuntimeEnvironmentSettingsCard';
import { EXAMPLE_PERSONA_TOML, EXAMPLE_TRIAD_PERSONA_TOML } from './personaCategoryHelpers';
import { TriadPersonaInjectionStage } from './TriadPersonaInjectionStage';
import { useNotificationCenter } from '../../stores/notificationCenterStore';
import type { CliQuotaUsage } from '../../api/useCliQuotaUsage';
import { CliUsagePanel } from '../common/CliUsagePanel';
import type { GatewayHealthTone } from '../rail/LeftIconRail';
import type { WorkspaceSkillView } from '../types/uiModels';

export type SettingsSectionId = 'connection' | 'logs' | 'cli' | 'personas';

export interface SettingsViewProps {
  readonly quotaUsage?: CliQuotaUsage | undefined;
  readonly gatewayHealth: GatewayHealthTone;
  readonly gatewayUrl?: string | undefined;
  readonly daemonLogs: DaemonLogsResponse | null;
  readonly isLoadingLogs: boolean;
  readonly logsError: string | null;
  readonly onRefreshLogs: () => void;
  readonly onRetryGateway: () => void;
  readonly broker?: BrokerSettingsResponse | null | undefined;
  readonly brokerBusy?: boolean | undefined;
  readonly brokerError?: string | null | undefined;
  readonly onProbeBroker?: (() => void | Promise<void>) | undefined;
  readonly onRecoverBrokerOwner?: (() => void | Promise<void>) | undefined;
  readonly onSaveBroker?: ((request: BrokerSettingsRequest) => void | Promise<void>) | undefined;
  readonly oauthMcpStatus?: OAuthMcpStatusResponse | null | undefined;
  readonly oauthMcpError?: string | null | undefined;
  readonly onRefreshOAuthMcpStatus?: (() => void | Promise<void>) | undefined;
  readonly runtimeSettings?: ConsoleRuntimeSettingsResponse | null | undefined;
  readonly runtimeSettingsBusy?: boolean | undefined;
  readonly runtimeSettingsError?: string | null | undefined;
  readonly onRefreshRuntimeSettings?: (() => void | Promise<void>) | undefined;
  readonly onSaveRuntimeSettings?:
    | ((request: UpdateConsoleRuntimeSettingsRequest) => void | Promise<void>)
    | undefined;
  readonly onPickDirectory?: (() => Promise<string | null>) | undefined;
  readonly cliSettings?: CliSettingsResponse | null | undefined;
  readonly cliBusy?: boolean | undefined;
  readonly cliError?: string | null | undefined;
  readonly onRefreshCli?: (() => void | Promise<void>) | undefined;
  readonly onSaveCliPath?:
    | ((tool: CliToolKey, path: string | null) => void | Promise<void>)
    | undefined;
  readonly initialSection?: SettingsSectionId | undefined;
  readonly sectionNonce?: number | undefined;
  readonly discussionPersonas?: readonly DiscussionPersonaItem[] | undefined;
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly onUpsertDiscussionPersona?:
    | ((request: UpsertDiscussionPersonaRequest) => Promise<void>)
    | undefined;
  readonly onDeleteDiscussionPersona?: ((personaId: string) => Promise<void>) | undefined;
  readonly onRefreshDiscussionPersonas?: (() => void) | undefined;
  readonly moderatorSystemPrompts?: readonly ModeratorSystemPromptItem[] | undefined;
  readonly onUpsertModeratorSystemPrompt?:
    | ((request: UpsertModeratorSystemPromptRequest) => Promise<void>)
    | undefined;
  readonly onDeleteModeratorSystemPrompt?: ((promptId: string) => Promise<void>) | undefined;
  readonly onRefreshModeratorSystemPrompts?: (() => void) | undefined;
}

const SETTINGS_SECTIONS: readonly { readonly id: SettingsSectionId; readonly label: string }[] = [
  { id: 'connection', label: 'Broker 연결' },
  { id: 'logs', label: '모듈 로그' },
  { id: 'cli', label: '설정' },
  { id: 'personas', label: '토론 페르소나 (.toml)' },
];

const BROKER_LOG_LINE_LIMIT = 40;

function collectBrokerLogLines(daemonLogs: DaemonLogsResponse | null): readonly string[] {
  if (daemonLogs === null) {
    return [];
  }
  const lines: string[] = [];
  for (const snapshot of daemonLogs.services) {
    for (const line of snapshot.lines) {
      if (line.toLowerCase().includes('broker')) {
        lines.push(`[${snapshot.service}] ${line}`);
      }
    }
  }
  return lines.slice(-BROKER_LOG_LINE_LIMIT);
}

type LogTabId = 'all' | 'gateway' | 'forge' | 'orchestration' | 'runner' | 'traces';

const LOG_TABS: readonly { readonly id: LogTabId; readonly label: string }[] = [
  { id: 'all', label: '전체 로그 (All)' },
  { id: 'gateway', label: 'Gateway (7979)' },
  { id: 'forge', label: 'Forge (8797)' },
  { id: 'orchestration', label: 'Orchestration (8798)' },
  { id: 'runner', label: 'Runner (8800)' },
  { id: 'traces', label: 'HTTP Traces' },
];

function servicePortLabel(service: string): string {
  switch (service) {
    case 'gateway':
      return '127.0.0.1:7979';
    case 'forge':
      return '127.0.0.1:8797';
    case 'orchestration':
      return '127.0.0.1:8798';
    case 'runner':
      return '127.0.0.1:8800';
    default:
      return 'loopback';
  }
}

function serviceDisplayTitle(service: string): string {
  switch (service) {
    case 'gateway':
      return 'heterarchy-gateway';
    case 'forge':
      return 'heterarchy-forge';
    case 'orchestration':
      return 'heterarchy-orchestration';
    case 'runner':
      return 'heterarchy-runner';
    default:
      return service;
  }
}

function formatByteSize(bytes: number): string {
  if (bytes < 1024) {
    return `${String(bytes)} B`;
  }
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${kb.toFixed(1)} KiB`;
  }
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MiB`;
}

function renderServiceLogCard(
  snapshot: DaemonLogFileSnapshot,
  query: string,
): ReactElement {
  const filteredLines =
    query.length === 0
      ? snapshot.lines
      : snapshot.lines.filter((line) => line.toLowerCase().includes(query));

  return (
    <div
      key={snapshot.service}
      data-testid={`daemon-log-card-${snapshot.service}`}
      className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] overflow-hidden"
    >
      <div className="px-4 py-2.5 border-b border-[var(--card-border)] bg-[var(--sidebar)] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={
              snapshot.available
                ? 'w-2 h-2 rounded-full bg-[var(--success)] shrink-0'
                : 'w-2 h-2 rounded-full bg-[var(--error)] shrink-0'
            }
            aria-hidden="true"
          />
          <span className="text-xs font-semibold text-[var(--foreground)] font-mono">
            {serviceDisplayTitle(snapshot.service)}
          </span>
          <span className="px-2 py-0.5 rounded-full bg-[var(--secondary)] text-[11px] font-mono text-[var(--muted-foreground)]">
            {servicePortLabel(snapshot.service)}
          </span>
        </div>
        <div className="flex items-center gap-2 text-[11px] font-mono text-[var(--muted-foreground)] shrink-0">
          <span>{formatByteSize(snapshot.sizeBytes)}</span>
          <span>·</span>
          <span>{filteredLines.length} lines</span>
        </div>
      </div>

      <div className="px-4 py-1.5 border-b border-[var(--card-border)] bg-[var(--background)] text-[11px] font-mono text-[var(--muted-foreground)] truncate">
        {snapshot.logPath}
      </div>

      <pre className="p-4 max-h-96 overflow-y-auto codex-scroll font-mono text-[11px] leading-relaxed text-[var(--foreground)] bg-[var(--background)] whitespace-pre-wrap break-words">
        {!snapshot.available
          ? 'Log file not available yet.'
          : filteredLines.length === 0
            ? 'No matching log lines.'
            : filteredLines.join('\n')}
      </pre>
    </div>
  );
}

// --- Heterarchy Broker connection settings ---

const SINGLE_BROKER_ADDRESS = '127.0.0.1:8811';
const SINGLE_OPERATIONS_ADDRESS = '127.0.0.1:9811';

const DEFAULT_CLUSTER_NODES: readonly BrokerClusterNodeSpec[] = [
  { nodeId: 'node-1', brokerAddress: '127.0.0.1:8811', operationsAddress: '127.0.0.1:9811' },
  { nodeId: 'node-2', brokerAddress: '127.0.0.1:8812', operationsAddress: '127.0.0.1:9812' },
  { nodeId: 'node-3', brokerAddress: '127.0.0.1:8813', operationsAddress: '127.0.0.1:9813' },
];

interface BrokerFormState {
  readonly mode: BrokerMode;
  readonly brokerAddress: string;
  readonly operationsAddress: string;
  readonly nodes: readonly BrokerClusterNodeSpec[];
  readonly tlsEnabled: boolean;
}

const MODE_OPTIONS: readonly { readonly id: BrokerMode; readonly label: string }[] = [
  { id: 'single', label: 'Single Node (127.0.0.1:8811 / 9811)' },
  { id: 'cluster', label: '3-Node Raft Cluster (8811..8813 / 9811..9813)' },
];

function presetForMode(mode: BrokerMode, previous: BrokerFormState | null): BrokerFormState {
  const tlsEnabled = previous?.tlsEnabled ?? false;
  if (mode === 'single') {
    return {
      mode,
      brokerAddress: SINGLE_BROKER_ADDRESS,
      operationsAddress: SINGLE_OPERATIONS_ADDRESS,
      nodes: DEFAULT_CLUSTER_NODES,
      tlsEnabled,
    };
  }
  const primary = DEFAULT_CLUSTER_NODES[0];
  return {
    mode,
    brokerAddress: primary?.brokerAddress ?? SINGLE_BROKER_ADDRESS,
    operationsAddress: primary?.operationsAddress ?? SINGLE_OPERATIONS_ADDRESS,
    nodes: DEFAULT_CLUSTER_NODES,
    tlsEnabled,
  };
}

function formFromBroker(broker: BrokerSettingsResponse | null | undefined): BrokerFormState {
  if (broker === null || broker === undefined) {
    return presetForMode('single', null);
  }
  const nodes: readonly BrokerClusterNodeSpec[] =
    broker.mode === 'cluster' && broker.nodes.length > 0
      ? broker.nodes.map((node) => ({
          nodeId: node.nodeId,
          brokerAddress: node.brokerAddress,
          operationsAddress: node.operationsAddress,
        }))
      : DEFAULT_CLUSTER_NODES;
  return {
    mode: broker.mode,
    brokerAddress: broker.brokerAddress,
    operationsAddress: broker.operationsAddress,
    nodes,
    tlsEnabled: broker.tlsEnabled,
  };
}

function buildBrokerRequest(
  form: BrokerFormState,
  broker: BrokerSettingsResponse | null | undefined,
): { readonly request: BrokerSettingsRequest } | { readonly error: string } {
  const brokerAddress = form.brokerAddress.trim();
  const operationsAddress = form.operationsAddress.trim();
  if (brokerAddress.length === 0 || operationsAddress.length === 0) {
    return { error: 'Broker address와 Operations address를 입력하세요.' };
  }
  const quorumSize = form.mode === 'cluster' ? 2 : 1;
  const fencingEpoch =
    broker !== null &&
    broker !== undefined &&
    Number.isSafeInteger(broker.fencingEpoch) &&
    broker.fencingEpoch >= 0
      ? broker.fencingEpoch
      : 1;
  const clusterNodes: readonly BrokerClusterNodeSpec[] =
    form.mode === 'cluster'
      ? form.nodes.map((node) => ({
          nodeId: node.nodeId,
          brokerAddress: node.brokerAddress.trim(),
          operationsAddress: node.operationsAddress.trim(),
        }))
      : [];
  if (
    clusterNodes.some(
      (node) => node.brokerAddress.length === 0 || node.operationsAddress.length === 0,
    )
  ) {
    return { error: '모든 클러스터 노드의 주소를 입력하세요.' };
  }
  return {
    request: {
      mode: form.mode,
      brokerAddress,
      operationsAddress,
      clusterNodes,
      tlsEnabled: form.tlsEnabled,
      quorumSize,
      fencingEpoch,
    },
  };
}

function formatProbeTime(probedAtMs: number): string {
  if (!Number.isFinite(probedAtMs) || probedAtMs <= 0) {
    return '아직 프로브되지 않음';
  }
  return `${new Date(probedAtMs).toISOString().replace('T', ' ').slice(0, 19)} UTC`;
}

const INPUT_CLASS =
  'w-full px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-mono text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none disabled:opacity-60';
const PRIMARY_BUTTON_CLASS =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--foreground)] text-[var(--background)] text-xs font-medium disabled:opacity-50 hover:opacity-90 transition-opacity duration-150';
const SECONDARY_BUTTON_CLASS =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] disabled:opacity-50 transition-colors duration-150';

function StatusBadge({
  ok,
  label,
  testId,
}: {
  readonly ok: boolean;
  readonly label: string;
  readonly testId?: string;
}): ReactElement {
  return (
    <span
      data-testid={testId}
      data-ok={ok ? 'true' : 'false'}
      className={
        ok
          ? 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--success)]/15 text-[var(--success)] font-mono text-[11px] font-medium'
          : 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--error)]/15 text-[var(--error)] font-mono text-[11px] font-medium'
      }
    >
      <span
        aria-hidden="true"
        className={ok ? 'w-1.5 h-1.5 rounded-full bg-[var(--success)]' : 'w-1.5 h-1.5 rounded-full bg-[var(--error)]'}
      />
      {label}
    </span>
  );
}

function FieldLabel({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactElement;
}): ReactElement {
  return (
    <label className="block space-y-1">
      <span className="text-[11px] font-medium text-[var(--muted-foreground)]">{label}</span>
      {children}
    </label>
  );
}

function BrokerNodeStatusRow({ node }: { readonly node: BrokerNodeStatus }): ReactElement {
  return (
    <div
      data-testid={`broker-node-status-${node.nodeId}`}
      className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-xs"
    >
      <div className="min-w-0">
        <div className="font-semibold text-[var(--foreground)]">{node.nodeId}</div>
        <div className="text-[11px] text-[var(--muted-foreground)] break-all">
          {node.brokerAddress} · {node.operationsAddress}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <StatusBadge
          ok={node.brokerReachable}
          label="Broker TCP"
          testId={`broker-node-${node.nodeId}-broker-tcp`}
        />
        <StatusBadge
          ok={node.operationsReachable}
          label="Operations TCP"
          testId={`broker-node-${node.nodeId}-operations-tcp`}
        />
        <StatusBadge
          ok={node.healthOk}
          label="health"
          testId={`broker-node-${node.nodeId}-health`}
        />
      </div>
    </div>
  );
}

interface BrokerSettingsCardProps {
  readonly broker: BrokerSettingsResponse | null | undefined;
  readonly busy: boolean;
  readonly error: string | null | undefined;
  readonly onProbe: (() => void | Promise<void>) | undefined;
  readonly onRecoverOwner: (() => void | Promise<void>) | undefined;
  readonly onSave: ((request: BrokerSettingsRequest) => void | Promise<void>) | undefined;
}

function BrokerSettingsCard({
  broker,
  busy,
  error,
  onProbe,
  onRecoverOwner,
  onSave,
}: BrokerSettingsCardProps): ReactElement {
  const [form, setForm] = useState<BrokerFormState>(() => formFromBroker(broker));
  const [syncedBroker, setSyncedBroker] = useState(broker);
  const [validationError, setValidationError] = useState<string | null>(null);

  if (broker !== syncedBroker) {
    setSyncedBroker(broker);
    if (broker !== null && broker !== undefined) {
      setForm(formFromBroker(broker));
      setValidationError(null);
    }
  }

  const isCluster = form.mode === 'cluster';

  const selectMode = (mode: BrokerMode): void => {
    if (mode === form.mode) {
      return;
    }
    setForm((previous) => presetForMode(mode, previous));
    setValidationError(null);
  };

  const updateNode = (
    index: number,
    patch: Partial<Pick<BrokerClusterNodeSpec, 'brokerAddress' | 'operationsAddress'>>,
  ): void => {
    setForm((previous) => ({
      ...previous,
      brokerAddress:
        index === 0 ? (patch.brokerAddress ?? previous.brokerAddress) : previous.brokerAddress,
      operationsAddress:
        index === 0
          ? (patch.operationsAddress ?? previous.operationsAddress)
          : previous.operationsAddress,
      nodes: previous.nodes.map((node, nodeIndex) =>
        nodeIndex === index ? { ...node, ...patch } : node,
      ),
    }));
  };

  const updatePrimary = (
    patch: Partial<Pick<BrokerClusterNodeSpec, 'brokerAddress' | 'operationsAddress'>>,
  ): void => {
    setForm((previous) => ({
      ...previous,
      ...patch,
      nodes:
        previous.mode === 'cluster'
          ? previous.nodes.map((node, nodeIndex) =>
              nodeIndex === 0 ? { ...node, ...patch } : node,
            )
          : previous.nodes,
    }));
  };

  const handleSave = (): void => {
    const built = buildBrokerRequest(form, broker);
    if ('error' in built) {
      setValidationError(built.error);
      return;
    }
    setValidationError(null);
    void onSave?.(built.request);
  };

  const handleProbe = (): void => {
    void onProbe?.();
  };

  return (
    <div
      data-testid="broker-settings-card"
      className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-[var(--card-border)] bg-[var(--sidebar)] flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">
          Heterarchy Broker 연결 설정 (Consensus &amp; Epoch Fencing)
        </h3>
        {broker !== null && broker !== undefined ? (
          <div className="flex flex-wrap items-center gap-2">
            <span
              data-testid="broker-consensus-pill"
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-[var(--card-border)] bg-[var(--background)] font-mono tabular-nums text-[11px] text-[var(--muted-foreground)]"
            >
              {`Quorum ${String(broker.quorumSize)}/${String(broker.mode === 'cluster' ? Math.max(broker.nodes.length, 3) : 1)} · Epoch #${String(broker.fencingEpoch)}`}
            </span>
            <StatusBadge
              ok={broker.healthy}
              label={broker.healthy ? 'healthy' : 'unhealthy'}
              testId="broker-overall-health"
            />
            <span
              data-testid="broker-probed-at"
              className="text-[11px] font-mono text-[var(--muted-foreground)]"
            >
              last probed: {formatProbeTime(broker.probedAtMs)}
            </span>
          </div>
        ) : null}
      </div>

      <div className="p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="radiogroup"
            aria-label="Broker mode"
            className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[var(--sidebar)] border border-[var(--card-border)]"
          >
            {MODE_OPTIONS.map((option) => {
              const active = form.mode === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={busy}
                  onClick={() => {
                    selectMode(option.id);
                  }}
                  className={
                    active
                      ? 'px-3 py-1 rounded-lg bg-[var(--card)] text-xs font-medium text-[var(--foreground)] shadow-xs transition-colors duration-150'
                      : 'px-3 py-1 rounded-lg text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors duration-150'
                  }
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-3 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)]">
            <span className="text-xs text-[var(--foreground)]">TLS</span>
            <button
              type="button"
              role="switch"
              aria-checked={form.tlsEnabled}
              aria-label="TLS"
              disabled={busy}
              onClick={() => {
                setForm((previous) => ({ ...previous, tlsEnabled: !previous.tlsEnabled }));
              }}
              className={
                form.tlsEnabled
                  ? 'relative w-9 h-5 rounded-full bg-[var(--success)] transition-colors duration-150 disabled:opacity-50'
                  : 'relative w-9 h-5 rounded-full bg-[var(--secondary)] border border-[var(--border)] transition-colors duration-150 disabled:opacity-50'
              }
            >
              <span
                aria-hidden="true"
                className={
                  form.tlsEnabled
                    ? 'absolute top-0.5 left-[1.125rem] w-4 h-4 rounded-full bg-[var(--background)] transition-all duration-150'
                    : 'absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-[var(--muted-foreground)] transition-all duration-150'
                }
              />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FieldLabel label={isCluster ? 'Broker address (primary, node-1)' : 'Broker address'}>
            <input
              type="text"
              value={form.brokerAddress}
              disabled={busy}
              aria-label="Broker address"
              onChange={(event) => {
                updatePrimary({ brokerAddress: event.target.value });
              }}
              className={INPUT_CLASS}
            />
          </FieldLabel>
          <FieldLabel
            label={isCluster ? 'Operations address (primary, node-1)' : 'Operations address'}
          >
            <input
              type="text"
              value={form.operationsAddress}
              disabled={busy}
              aria-label="Operations address"
              onChange={(event) => {
                updatePrimary({ operationsAddress: event.target.value });
              }}
              className={INPUT_CLASS}
            />
          </FieldLabel>
        </div>

        {isCluster ? (
          <div
            data-testid="broker-cluster-nodes"
            className="rounded-xl border border-[var(--card-border)] divide-y divide-[var(--card-border)]"
          >
            {form.nodes.map((node, index) => (
              <div
                key={node.nodeId}
                className="p-3 grid grid-cols-1 sm:grid-cols-[5rem_1fr_1fr] items-center gap-2"
              >
                <span className="text-xs font-mono font-semibold text-[var(--foreground)]">
                  {node.nodeId}
                </span>
                <input
                  type="text"
                  value={node.brokerAddress}
                  disabled={busy}
                  aria-label={`${node.nodeId} broker address`}
                  onChange={(event) => {
                    updateNode(index, { brokerAddress: event.target.value });
                  }}
                  className={INPUT_CLASS}
                />
                <input
                  type="text"
                  value={node.operationsAddress}
                  disabled={busy}
                  aria-label={`${node.nodeId} operations address`}
                  onChange={(event) => {
                    updateNode(index, { operationsAddress: event.target.value });
                  }}
                  className={INPUT_CLASS}
                />
              </div>
            ))}
          </div>
        ) : null}

        {validationError !== null ? (
          <div
            role="alert"
            className="px-4 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]"
          >
            {validationError}
          </div>
        ) : null}
        {error !== null && error !== undefined ? (
          <div
            role="alert"
            className="px-4 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]"
          >
            {error}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleProbe}
            disabled={busy || onProbe === undefined}
            className={SECONDARY_BUTTON_CLASS}
          >
            <RefreshIcon className="w-3.5 h-3.5" />
            <span>연결 테스트 (Probe)</span>
          </button>
          {onRecoverOwner !== undefined ? (
            <button
              type="button"
              data-testid="recover-broker-owner-btn"
              onClick={() => {
                void onRecoverOwner();
              }}
              disabled={busy}
              className={SECONDARY_BUTTON_CLASS}
            >
              <RefreshIcon className="w-3.5 h-3.5" />
              <span>소유권 재동기화 (Owner 복구)</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={handleSave}
            disabled={busy || onSave === undefined}
            className={PRIMARY_BUTTON_CLASS}
          >
            <span>설정 저장</span>
          </button>
          {busy ? (
            <span role="status" className="text-[11px] font-mono text-[var(--muted-foreground)]">
              Broker 요청 처리 중...
            </span>
          ) : null}
        </div>

        {broker !== null && broker !== undefined ? (
          <div
            data-testid="broker-node-statuses"
            className="rounded-xl border border-[var(--card-border)] divide-y divide-[var(--card-border)]"
          >
            {broker.nodes.length === 0 ? (
              <div className="p-4 text-xs text-center text-[var(--muted-foreground)]">
                프로브된 노드가 없습니다.
              </div>
            ) : (
              broker.nodes.map((node) => <BrokerNodeStatusRow key={node.nodeId} node={node} />)
            )}
          </div>
        ) : (
          <div className="text-[11px] text-[var(--muted-foreground)]">
            아직 Broker 설정을 불러오지 않았습니다. 연결 테스트로 노드 상태를 확인하세요.
          </div>
        )}
      </div>
    </div>
  );
}

// --- OAuth 2.0 Protected Resource & Remote MCP status ---

function UrlRow({
  label,
  value,
  testId,
}: {
  readonly label: string;
  readonly value: string;
  readonly testId: string;
}): ReactElement {
  return (
    <div className="space-y-0.5">
      <div className="text-[11px] text-[var(--muted-foreground)]">{label}</div>
      <div
        data-testid={testId}
        className="px-3 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--card-border)] text-xs font-mono text-[var(--foreground)] break-all"
      >
        {value}
      </div>
    </div>
  );
}

interface OAuthMcpCardProps {
  readonly status: OAuthMcpStatusResponse | null | undefined;
  readonly error: string | null | undefined;
  readonly onRefresh: (() => void | Promise<void>) | undefined;
}

function OAuthMcpStatusCard({ status, error, onRefresh }: OAuthMcpCardProps): ReactElement {
  return (
    <div
      data-testid="oauth-mcp-card"
      className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-[var(--card-border)] bg-[var(--sidebar)] flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">
          OAuth 2.0 Protected Resource &amp; Remote MCP 엔드포인트 상태
        </h3>
        <div className="flex items-center gap-2">
          {status !== null && status !== undefined ? (
            <StatusBadge
              ok={status.oauthEnabled}
              label={status.oauthEnabled ? 'OAuth enabled' : 'OAuth disabled'}
              testId="oauth-enabled-badge"
            />
          ) : null}
          <button
            type="button"
            onClick={() => {
              void onRefresh?.();
            }}
            disabled={onRefresh === undefined}
            className={SECONDARY_BUTTON_CLASS}
          >
            <RefreshIcon className="w-3.5 h-3.5" />
            <span>상태 새로고침</span>
          </button>
        </div>
      </div>

      <div className="p-4 space-y-4">
        {error !== null && error !== undefined ? (
          <div
            role="alert"
            className="px-4 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]"
          >
            {error}
          </div>
        ) : null}

        {status === null || status === undefined ? (
          <div
            data-testid="oauth-mcp-empty"
            className="p-6 text-xs text-center text-[var(--muted-foreground)]"
          >
            OAuth / MCP 상태를 아직 불러오지 않았습니다. 상태 새로고침을 눌러 조회하세요.
          </div>
        ) : (
          <>
            {!status.oauthEnabled ? (
              <div
                data-testid="oauth-domain-unregistered-notice"
                className="px-4 py-2.5 rounded-xl border border-[var(--warning)]/30 bg-[var(--warning)]/10 text-xs text-[var(--foreground)] leading-relaxed"
              >
                공개 HTTPS 도메인이 등록되지 않아 원격 OAuth MCP가 비활성 상태입니다. 위 도메인 설정에서 사용할 도메인을 저장하면 MCP 엔드포인트에 즉시 일괄 적용됩니다.
              </div>
            ) : null}
            <div className="space-y-2">
              <UrlRow
                label="Protected Resource Metadata (/.well-known/oauth-protected-resource/mcp)"
                value={status.protectedResourceUrl}
                testId="oauth-protected-resource-url"
              />
              <UrlRow
                label="Authorization Server Metadata (/.well-known/oauth-authorization-server)"
                value={status.authorizationServerUrl}
                testId="oauth-authorization-server-url"
              />
              <UrlRow
                label="Remote MCP Endpoint (/mcp)"
                value={status.mcpEndpointUrl}
                testId="oauth-mcp-endpoint-url"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-[var(--card-border)] bg-[var(--background)] p-3">
                <div className="text-[11px] text-[var(--muted-foreground)]">
                  Registered clients
                </div>
                <div
                  data-testid="oauth-registered-clients"
                  className="text-sm font-semibold font-mono text-[var(--foreground)]"
                >
                  {String(status.registeredClientsCount)}
                </div>
              </div>
              <div className="rounded-xl border border-[var(--card-border)] bg-[var(--background)] p-3">
                <div className="text-[11px] text-[var(--muted-foreground)]">Active tokens</div>
                <div
                  data-testid="oauth-active-tokens"
                  className="text-sm font-semibold font-mono text-[var(--foreground)]"
                >
                  {String(status.activeTokensCount)}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] text-[var(--muted-foreground)]">Supported scopes</div>
              <div data-testid="oauth-scopes" className="flex flex-wrap gap-1.5">
                {status.supportedScopes.length === 0 ? (
                  <span className="text-xs text-[var(--muted-foreground)]">없음</span>
                ) : (
                  status.supportedScopes.map((scope) => (
                    <span
                      key={scope}
                      className="px-2 py-0.5 rounded-full bg-[var(--secondary)] text-[11px] font-mono text-[var(--foreground)]"
                    >
                      {scope}
                    </span>
                  ))
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] text-[var(--muted-foreground)]">
                Registered MCP tools ({String(status.mcpTools.length)})
              </div>
              {status.mcpTools.length === 0 ? (
                <div className="text-xs text-[var(--muted-foreground)]">등록된 MCP 도구가 없습니다.</div>
              ) : (
                <ul
                  data-testid="oauth-mcp-tools"
                  className="rounded-xl border border-[var(--card-border)] divide-y divide-[var(--card-border)]"
                >
                  {status.mcpTools.map((tool) => (
                    <li key={tool} className="px-3 py-1.5 text-xs font-mono text-[var(--foreground)]">
                      {tool}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// --- Desktop notifications & .toml discussion persona management ---

const MAX_PERSONA_TOML_BYTES = 32 * 1024;

function DesktopNotificationSettingsCard(): ReactElement {
  const { redisConnected, pubsubChannel, unreadCount } = useNotificationCenter();
  const [enabled, setEnabled] = useState<boolean>(() => areDesktopNotificationsEnabled());
  const [testing, setTesting] = useState(false);
  const [testFeedback, setTestFeedback] = useState<string | null>(null);

  const handleToggle = (): void => {
    const next = !enabled;
    setDesktopNotificationsEnabled(next);
    setEnabled(next);
    setTestFeedback(null);
  };

  const handleSendTest = async (): Promise<void> => {
    setTesting(true);
    setTestFeedback(null);
    try {
      const sent = await triggerDesktopNotification(
        'Heterarchy 데스크톱 알림 테스트',
        '토론 완료 및 중단 시 Redis Pub/Sub(최대 3일 보관)과 인앱 배너·상단 [알림] 히스토리에 실시간 기록됩니다.',
        { category: 'test', tone: 'info' },
      );
      setTestFeedback(
        !enabled
          ? '알림이 꺼져 있어 전송하지 않았습니다.'
          : sent
            ? '테스트 알림을 전송했습니다. 우측 상단 인앱 배너 및 화면 상단 [알림] 버튼(Redis Pub/Sub · 최대 3일 보관)에서도 바로 확인할 수 있습니다.'
            : '우측 상단 인앱 배너 표시 및 Redis Pub/Sub · 상단 [알림] 히스토리 기록을 완료했습니다. (macOS 시스템 배너는 집중 모드 또는 시스템 알림 권한에 따라 생략될 수 있습니다.)',
      );
    } finally {
      setTesting(false);
    }
  };

  return (
    <div
      data-testid="desktop-notification-settings-card"
      className="w-full rounded-2xl border border-[var(--card-border)] bg-[var(--card)] overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-[var(--card-border)] bg-[var(--sidebar)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <BellIcon className="w-4 h-4 text-[var(--foreground)]" />
          <h3 className="text-sm font-semibold text-[var(--foreground)]">데스크톱 알림 설정</h3>
          <span
            data-testid="desktop-notification-pubsub-badge"
            title={pubsubChannel}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-medium ${
              redisConnected
                ? 'bg-[var(--success-soft)] text-[var(--success)]'
                : 'border border-[var(--card-border)] bg-[var(--card)] text-[var(--muted-foreground)]'
            }`}
          >
            <span
              aria-hidden="true"
              className={`size-1.5 shrink-0 rounded-full ${
                redisConnected ? 'bg-[var(--success)]' : 'bg-[var(--muted-foreground)]'
              }`}
            />
            <span>
              {redisConnected
                ? 'Redis Pub/Sub · 연결됨 (최대 3일 TTL)'
                : '로컬 백업 모드 (최대 3일 보관)'}
            </span>
          </span>
          {unreadCount > 0 ? (
            <span className="rounded-full bg-[var(--link-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--link)] tabular-nums">
              안 읽음 {String(unreadCount)}건
            </span>
          ) : null}
        </div>
        <button
          type="button"
          data-testid="test-desktop-notification-btn"
          disabled={testing || !enabled}
          onClick={() => {
            void handleSendTest();
          }}
          className={SECONDARY_BUTTON_CLASS}
        >
          <BellIcon className="w-3.5 h-3.5" />
          <span>{testing ? '전송 중...' : '테스트 알림 보내기'}</span>
        </button>
      </div>

      <div className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-xs font-medium text-[var(--foreground)]">
              토론 완료·중단 시 네이티브 알림 및 Redis Pub/Sub 브로드캐스트
            </div>
            <p className="text-[11px] text-[var(--muted-foreground)]">
              토론 결론 도출, 할당량 소진 중단, 계획/ADR 초안 완료를 macOS 알림과 Redis Pub/Sub(`EX 259200s`, 최대 3일 보관)으로 전송하며, 좌측 `Heterarchy` 옆 또는 상단 헤더의 `[알림]` 버튼에서 언제든 열람할 수 있습니다.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label="토론 완료·중단 시 네이티브 알림 표시"
            data-testid="desktop-notifications-toggle"
            onClick={handleToggle}
            className={
              enabled
                ? 'relative w-10 h-6 rounded-full bg-[var(--success)] transition-colors duration-150 shrink-0'
                : 'relative w-10 h-6 rounded-full bg-[var(--secondary)] border border-[var(--border)] transition-colors duration-150 shrink-0'
            }
          >
            <span
              aria-hidden="true"
              className={
                enabled
                  ? 'absolute top-1 left-1 w-4 h-4 rounded-full bg-[var(--background)] translate-x-4 transition-transform duration-150'
                  : 'absolute top-1 left-1 w-4 h-4 rounded-full bg-[var(--muted-foreground)] translate-x-0 transition-transform duration-150'
              }
            />
          </button>
        </div>

        {testFeedback !== null ? (
          <div
            aria-live="polite"
            data-testid="desktop-notification-feedback"
            className="px-3 py-2 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] text-[11px] text-[var(--foreground)]"
          >
            {testFeedback}
          </div>
        ) : null}
      </div>
    </div>
  );
}

interface DiscussionPersonaAuthoringSectionProps {
  readonly personas: readonly DiscussionPersonaItem[] | undefined;
  readonly availableSkills: readonly WorkspaceSkillView[] | undefined;
  readonly onUpsert: ((request: UpsertDiscussionPersonaRequest) => Promise<void>) | undefined;
  readonly onDelete: ((personaId: string) => Promise<void>) | undefined;
  readonly onRefresh: (() => void) | undefined;
}

function DiscussionPersonaWorkbenchSection({
  personas,
  availableSkills,
  onUpsert,
  onDelete,
  onRefresh,
}: DiscussionPersonaAuthoringSectionProps): ReactElement {
  const [editorOpen, setEditorOpen] = useState(false);
  const [fileName, setFileName] = useState('');
  const [tomlContent, setTomlContent] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0];
    if (file === undefined) {
      return;
    }
    setErrorMessage(null);
    setSuccessMessage(null);
    if (file.size > MAX_PERSONA_TOML_BYTES) {
      setErrorMessage('TOML 파일 크기는 32 KiB를 초과할 수 없습니다.');
      if (fileInputRef.current !== null) {
        fileInputRef.current.value = '';
      }
      return;
    }
    try {
      const content =
        typeof file.text === 'function' ? await file.text() : await new Response(file).text();
      setFileName(file.name);
      setTomlContent(content);
      setEditorOpen(true);
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error ? error.message : '선택한 .toml 파일을 읽지 못했습니다.',
      );
    } finally {
      if (fileInputRef.current !== null) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleFillExample = (): void => {
    setFileName('performance-profiler.toml');
    setTomlContent(EXAMPLE_PERSONA_TOML);
    setErrorMessage(null);
    setSuccessMessage(null);
    setEditorOpen(true);
  };

  const handleFillTriadExample = (): void => {
    setFileName('custom-triad-pack.toml');
    setTomlContent(EXAMPLE_TRIAD_PERSONA_TOML);
    setErrorMessage(null);
    setSuccessMessage(null);
    setEditorOpen(true);
  };

  const handleSave = async (): Promise<void> => {
    if (onUpsert === undefined) {
      return;
    }
    const trimmedToml = tomlContent.trim();
    if (trimmedToml.length === 0) {
      setErrorMessage('등록할 .toml 페르소나 내용을 입력하거나 파일을 첨부하세요.');
      return;
    }
    setBusy(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const trimmedFileName = fileName.trim();
      await onUpsert({
        fileName: trimmedFileName.length > 0 ? trimmedFileName : null,
        tomlContent: trimmedToml,
      });
      setTomlContent('');
      setFileName('');
      setEditorOpen(false);
      setSuccessMessage('토론 페르소나가 등록되었습니다.');
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error ? error.message : '페르소나 .toml 등록에 실패했습니다.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleLibraryFeedback = (kind: 'success' | 'error', message: string): void => {
    if (kind === 'success') {
      setErrorMessage(null);
      setSuccessMessage(message);
    } else {
      setSuccessMessage(null);
      setErrorMessage(message);
    }
  };

  return (
    <TriadPersonaInjectionStage
      personas={personas}
      availableSkills={availableSkills}
      onDeletePersona={onDelete}
      onRefreshPersonas={onRefresh}
      onNotifyFeedback={handleLibraryFeedback}
      bottomSlot={
        <div data-testid="discussion-persona-settings-card" className="w-full bg-[var(--sidebar)]/65">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs font-semibold text-[var(--foreground)]">
                새 페르소나 등록 (.toml)
              </h3>
              <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                schema_version = 1 · max 32 KiB
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="persona-toml-file-input"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors duration-150 hover:bg-[var(--secondary)]"
              >
                <span>.toml 파일 첨부</span>
                <input
                  ref={fileInputRef}
                  id="persona-toml-file-input"
                  data-testid="persona-toml-file-input"
                  type="file"
                  accept=".toml,text/plain"
                  disabled={busy}
                  onChange={(event) => {
                    void handleFileChange(event);
                  }}
                  className="sr-only"
                />
              </label>
              <button
                type="button"
                data-testid="fill-persona-toml-example-btn"
                disabled={busy}
                onClick={handleFillExample}
                className={SECONDARY_BUTTON_CLASS}
              >
                <span>단일 페르소나 템플릿</span>
              </button>
              <button
                type="button"
                data-testid="fill-triad-persona-toml-example-btn"
                disabled={busy}
                onClick={handleFillTriadExample}
                className={SECONDARY_BUTTON_CLASS}
              >
                <span>3인 세트(A·중재·B) 템플릿</span>
              </button>
              <button
                type="button"
                data-testid="toggle-persona-toml-editor-btn"
                aria-expanded={editorOpen}
                onClick={() => {
                  setEditorOpen((prev) => !prev);
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors duration-150 hover:bg-[var(--secondary)]"
              >
                <PlusIcon className="size-3.5 shrink-0" />
                <span>{editorOpen ? '편집창 접기' : '직접 작성'}</span>
                <ChevronDownIcon
                  className={`size-3 shrink-0 transition-transform duration-150 ${
                    editorOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
            </div>
          </div>

          {errorMessage !== null || successMessage !== null ? (
            <div className="space-y-2 border-t border-[var(--card-border)] bg-[var(--card)] px-4 py-3">
              {errorMessage !== null ? (
                <div
                  role="alert"
                  data-testid="persona-error-alert"
                  className="rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] px-4 py-2.5 text-xs text-[var(--error)]"
                >
                  {errorMessage}
                </div>
              ) : null}

              {successMessage !== null ? (
                <div
                  aria-live="polite"
                  data-testid="persona-success-banner"
                  className="rounded-xl border border-[var(--success)]/30 bg-[var(--success-soft)] px-4 py-2 text-xs text-[var(--success)]"
                >
                  {successMessage}
                </div>
              ) : null}
            </div>
          ) : null}

          {editorOpen ? (
            <div className="space-y-3 border-t border-[var(--card-border)] bg-[var(--card)] p-4">
              <FieldLabel label="파일 이름 (선택, .toml)">
                <input
                  type="text"
                  data-testid="persona-file-name-input"
                  aria-label="페르소나 파일 이름"
                  value={fileName}
                  disabled={busy}
                  placeholder="예: performance-profiler.toml"
                  onChange={(event) => {
                    setFileName(event.target.value);
                  }}
                  className={INPUT_CLASS}
                />
              </FieldLabel>

              <FieldLabel label="TOML 정의 본문">
                <textarea
                  data-testid="persona-toml-textarea"
                  aria-label="페르소나 TOML 내용"
                  rows={7}
                  value={tomlContent}
                  disabled={busy}
                  placeholder={'schema_version = 1\nid = "custom-auditor"\ndisplay_name = "맞춤 감사관"\ndescription = "역할 요약"\nrole_scope = "any"\ninstructions = "..."'}
                  onChange={(event) => {
                    setTomlContent(event.target.value);
                  }}
                  className="codex-scroll w-full rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 font-mono text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none disabled:opacity-60"
                />
              </FieldLabel>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setEditorOpen(false);
                  }}
                  className={SECONDARY_BUTTON_CLASS}
                >
                  <span>닫기</span>
                </button>
                <button
                  type="button"
                  data-testid="save-persona-toml-btn"
                  disabled={busy || tomlContent.trim().length === 0 || onUpsert === undefined}
                  onClick={() => {
                    void handleSave();
                  }}
                  className={PRIMARY_BUTTON_CLASS}
                >
                  <span>{busy ? '등록 중...' : '페르소나 등록 (.toml 저장)'}</span>
                </button>
              </div>
            </div>
          ) : null}
        </div>
      }
    />
  );
}

/** Codex-style Settings & Daemon Logs inspector for Forge, Orchestration, and Gateway. */
export function SettingsView({
  quotaUsage,
  gatewayHealth,
  gatewayUrl = DEFAULT_GATEWAY_URL,
  daemonLogs,
  isLoadingLogs,
  logsError,
  onRefreshLogs,
  onRetryGateway,
  broker,
  brokerBusy = false,
  brokerError,
  onProbeBroker,
  onRecoverBrokerOwner,
  onSaveBroker,
  oauthMcpStatus,
  oauthMcpError,
  onRefreshOAuthMcpStatus,
  runtimeSettings,
  runtimeSettingsBusy,
  runtimeSettingsError,
  onRefreshRuntimeSettings,
  onSaveRuntimeSettings,
  onPickDirectory,
  cliSettings,
  cliBusy = false,
  cliError,
  onRefreshCli,
  onSaveCliPath,
  initialSection,
  sectionNonce,
  discussionPersonas,
  availableSkills,
  onUpsertDiscussionPersona,
  onDeleteDiscussionPersona,
  onRefreshDiscussionPersonas,
  moderatorSystemPrompts,
  onUpsertModeratorSystemPrompt,
  onDeleteModeratorSystemPrompt,
  onRefreshModeratorSystemPrompts,
}: SettingsViewProps): ReactElement {
  const [section, setSection] = useState<SettingsSectionId>(initialSection ?? 'connection');
  const [syncedNav, setSyncedNav] = useState<{
    readonly initialSection: SettingsSectionId | undefined;
    readonly sectionNonce: number | undefined;
  }>({ initialSection, sectionNonce });
  const [selectedTab, setSelectedTab] = useState<LogTabId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const autoRequestedPersonasRef = useRef(false);

  if (
    initialSection !== syncedNav.initialSection ||
    sectionNonce !== syncedNav.sectionNonce
  ) {
    setSyncedNav({ initialSection, sectionNonce });
    if (initialSection !== undefined) {
      setSection(initialSection);
    }
  }

  useEffect(() => {
    if (discussionPersonas !== undefined && discussionPersonas.length > 0) {
      autoRequestedPersonasRef.current = true;
      return;
    }
    if (
      section === 'personas' &&
      gatewayHealth === 'online' &&
      !autoRequestedPersonasRef.current &&
      onRefreshDiscussionPersonas !== undefined
    ) {
      autoRequestedPersonasRef.current = true;
      onRefreshDiscussionPersonas();
    }
  }, [discussionPersonas, gatewayHealth, onRefreshDiscussionPersonas, section]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const services = daemonLogs?.services ?? [];
  const visibleServices =
    selectedTab === 'all'
      ? services
      : services.filter((s) => s.service === selectedTab);

  const recentTraces = daemonLogs?.recentTraces ?? [];
  const brokerLogLines = collectBrokerLogLines(daemonLogs);

  return (
    <section
      aria-label="Settings and daemon logs"
      className="flex-1 overflow-y-auto codex-scroll px-8 py-7"
    >
      <div className="w-full space-y-6">
        <div className="pb-4 border-b border-[var(--card-border)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[var(--secondary)] flex items-center justify-center text-[var(--foreground)]">
              <SettingsIcon className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[var(--foreground)]">
                설정 (Settings)
              </h2>
              <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
                Broker 연결 · 모듈 로그 · 설정 · 토론 페르소나(.toml)를 구분해서 관리합니다
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRetryGateway}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] transition-colors duration-150"
            >
              <RefreshIcon className="w-3.5 h-3.5" />
              <span>연결 확인</span>
            </button>
            <button
              type="button"
              onClick={onRefreshLogs}
              disabled={isLoadingLogs}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--foreground)] text-[var(--background)] text-xs font-medium disabled:opacity-50 hover:opacity-90 transition-opacity duration-150"
            >
              <RefreshIcon className="w-3.5 h-3.5" />
              <span>{isLoadingLogs ? '로그 불러오는 중...' : '로그 새로고침'}</span>
            </button>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Settings sections"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--sidebar)] border border-[var(--card-border)]"
        >
          {SETTINGS_SECTIONS.map((item) => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`settings-section-${item.id}`}
                onClick={() => {
                  setSection(item.id);
                  if (item.id === 'cli') quotaUsage?.refresh();
                  if (item.id === 'personas') onRefreshDiscussionPersonas?.();
                }}
                className={
                  active
                    ? 'px-4 py-1.5 rounded-lg bg-[var(--card)] text-xs font-semibold text-[var(--foreground)] shadow-xs transition-colors duration-150'
                    : 'px-4 py-1.5 rounded-lg text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors duration-150'
                }
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {section === 'connection' ? (
          <div className="space-y-6">
        <RuntimeEnvironmentSettingsCard
          settings={runtimeSettings}
          busy={runtimeSettingsBusy}
          error={runtimeSettingsError}
          onRefresh={onRefreshRuntimeSettings}
          onSave={onSaveRuntimeSettings}
          onPickDirectory={onPickDirectory}
        />

        <OAuthMcpStatusCard
          status={oauthMcpStatus}
          error={oauthMcpError}
          onRefresh={onRefreshOAuthMcpStatus}
        />

        <BrokerSettingsCard
          broker={broker}
          busy={brokerBusy}
          error={brokerError}
          onProbe={onProbeBroker}
          onRecoverOwner={onRecoverBrokerOwner}
          onSave={onSaveBroker}
        />
        <div
          data-testid="broker-log-card"
          className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] overflow-hidden"
        >
          <div className="px-4 py-2.5 border-b border-[var(--card-border)] bg-[var(--sidebar)] flex items-center justify-between text-xs font-mono">
            <span className="font-semibold text-[var(--foreground)]">Broker 연결 로그</span>
            <span className="text-[var(--muted-foreground)]">
              daemon 로그 중 broker 관련 {brokerLogLines.length}줄
            </span>
          </div>
          <pre className="p-4 max-h-96 overflow-y-auto codex-scroll font-mono text-[11px] leading-relaxed text-[var(--foreground)] bg-[var(--background)] whitespace-pre-wrap break-words">
            {`Probe: ${broker?.lastProbeDetail !== undefined && broker.lastProbeDetail.length > 0 ? broker.lastProbeDetail : '아직 Probe 기록이 없습니다.'}`}
            {brokerLogLines.length > 0 ? `\n\n${brokerLogLines.join('\n')}` : ''}
          </pre>
        </div>
          </div>
        ) : null}

        {section === 'logs' ? (
          <div className="space-y-6">
        <DaemonStatusSummary gatewayHealth={gatewayHealth} gatewayUrl={gatewayUrl} logDirectory={daemonLogs?.logDirectory} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Daemon log filter tabs"
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--sidebar)] border border-[var(--card-border)]"
          >
            {LOG_TABS.map((tab) => {
              const active = selectedTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setSelectedTab(tab.id);
                  }}
                  className={
                    active
                      ? 'px-3 py-1 rounded-lg bg-[var(--card)] text-xs font-medium text-[var(--foreground)] shadow-xs transition-colors duration-150'
                      : 'px-3 py-1 rounded-lg text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors duration-150'
                  }
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-64 max-w-full">
            <SearchIcon className="w-3.5 h-3.5 text-[var(--muted-foreground)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
              }}
              placeholder="로그 라인 필터링..."
              aria-label="Filter daemon logs"
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none"
            />
          </div>
        </div>

        {logsError !== null ? (
          <div
            role="alert"
            className="px-4 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]"
          >
            {logsError}
          </div>
        ) : null}

        {selectedTab === 'traces' ? (
          <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[var(--card-border)] bg-[var(--sidebar)] flex items-center justify-between text-xs font-mono">
              <span className="font-semibold text-[var(--foreground)]">
                Recent BFF Request Traces (Gateway -&gt; Forge / Orchestration / Runner)
              </span>
              <span className="text-[var(--muted-foreground)]">{recentTraces.length} traces</span>
            </div>
            {recentTraces.length === 0 ? (
              <div className="p-6 text-xs text-[var(--muted-foreground)] text-center">
                No BFF request traces recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-[var(--card-border)] max-h-96 overflow-y-auto codex-scroll">
                {recentTraces.map((trace) => (
                  <div key={trace.traceId} className="px-4 py-2.5 font-mono text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[var(--foreground)] font-medium">
                        trace {trace.traceId.slice(0, 12)} · HTTP {trace.bffHttpStatus}
                      </span>
                      <span className="text-[var(--muted-foreground)]">
                        {trace.elapsedMs.toFixed(1)} ms
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[11px] text-[var(--muted-foreground)]">
                      {trace.events.map((ev, index) => (
                        <span
                          key={`${trace.traceId}-${String(index)}`}
                          className="px-2 py-0.5 rounded-md bg-[var(--sidebar)] border border-[var(--card-border)]"
                        >
                          {ev.name} ({ev.status}
                          {ev.httpStatus !== null ? ` ${String(ev.httpStatus)}` : ''})
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : visibleServices.length === 0 ? (
          <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-8 text-center text-xs text-[var(--muted-foreground)]">
            {isLoadingLogs
              ? 'Loading daemon logs from Gateway...'
              : 'No daemon logs returned yet. Click "로그 새로고침" to fetch forge, orchestration, runner, and gateway logs.'}
          </div>
        ) : (
          <div className="space-y-4">
            {visibleServices.map((snapshot) => renderServiceLogCard(snapshot, normalizedQuery))}
          </div>
        )}
          </div>
        ) : null}

        {section === 'cli' ? (
          <div className="space-y-4">
            <RuntimeEnvironmentSettingsCard
              settings={runtimeSettings}
              busy={runtimeSettingsBusy}
              error={runtimeSettingsError}
              onRefresh={onRefreshRuntimeSettings}
              onSave={onSaveRuntimeSettings}
              onPickDirectory={onPickDirectory}
            />
            <ModuleRestartSettings />
            <DesktopNotificationSettingsCard />
            {quotaUsage === undefined ? null : (
              <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-4">
                <CliUsagePanel
                  data={quotaUsage.data}
                  busy={quotaUsage.busy}
                  error={quotaUsage.error}
                  onRefresh={() => { quotaUsage.refresh(true); }}
                  detailed
                />
              </div>
            )}
            <CliConnectionCard
              settings={cliSettings}
              busy={cliBusy}
              error={cliError}
              onRefresh={onRefreshCli}
              onSavePath={onSaveCliPath}
            />
          </div>
        ) : null}

        {section === 'personas' ? (
          <div className="space-y-6">
            <ModeratorSystemPromptManager
              prompts={moderatorSystemPrompts}
              onUpsert={onUpsertModeratorSystemPrompt}
              onDelete={onDeleteModeratorSystemPrompt}
              onRefresh={onRefreshModeratorSystemPrompts}
            />
            <DiscussionPersonaWorkbenchSection
              personas={discussionPersonas}
              availableSkills={availableSkills}
              onUpsert={onUpsertDiscussionPersona}
              onDelete={onDeleteDiscussionPersona}
              onRefresh={onRefreshDiscussionPersonas}
            />
          </div>
        ) : null}
      </div>
    </section>
  );
}
