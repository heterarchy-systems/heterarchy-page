import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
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
  ConsoleProjectItem,
  ConsoleRuntimeSettingsResponse,
  DaemonLogFileSnapshot,
  DaemonLogsResponse,
  DiscussionPersonaItem,
  ModeratorSystemPromptItem,
  OAuthMcpStatusResponse,
  SkillPackageItem,
  UpdateConsoleRuntimeSettingsRequest,
  UpsertDiscussionPersonaRequest,
  UpsertModeratorSystemPromptRequest,
} from '../../api/types';
import {
  BellIcon,
  ChevronDownIcon,
  RefreshIcon,
  SearchIcon,
  SettingsIcon,
} from '../icons/MonolineIcons';
import { CliConnectionCard } from './CliConnectionCard';
import { DaemonStatusSummary } from './DaemonStatusSummary';
import { LanguageSettingsCard } from './LanguageSettingsCard';
import { FontScaleSettingsCard } from './FontScaleSettingsCard';
import { ModuleRestartSettings } from './ModuleRestartSettings';
import { ModeratorSystemPromptManager } from './ModeratorSystemPromptManager';
import { PersonaManagementWorkbench } from './PersonaManagementWorkbench';
import { RuntimeEnvironmentSettingsCard } from './RuntimeEnvironmentSettingsCard';
import { useNotificationCenter } from '../../stores/notificationCenterStore';
import type { CliQuotaUsage } from '../../api/useCliQuotaUsage';
import { CliUsagePanel } from '../common/CliUsagePanel';
import {
  McpCatalogSettingsCard,
  type McpCatalogClient,
} from '../settings/McpCatalogSettingsCard';
import {
  SystemHealthDoctorPanel,
  type SystemHealthClient,
} from '../system-health/SystemHealthDoctorPanel';
import type { GatewayHealthTone } from '../rail/LeftIconRail';
import type { AgentProfileView, WorkspaceSkillView } from '../types/uiModels';

export type SettingsSectionId = 'connection' | 'mcp' | 'logs' | 'cli' | 'personas';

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
  readonly onToggleCliEnabled?:
    | ((tool: CliToolKey, enabled: boolean) => void | Promise<void>)
    | undefined;
  readonly initialSection?: SettingsSectionId | undefined;
  readonly sectionNonce?: number | undefined;
  readonly profiles?: readonly AgentProfileView[] | undefined;
  readonly discussionPersonas?: readonly DiscussionPersonaItem[] | undefined;
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly skillPackages?: readonly SkillPackageItem[] | undefined;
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
  readonly client?: (SystemHealthClient & McpCatalogClient) | undefined;
  readonly activeProjectId?: string | null | undefined;
  readonly projects?: readonly ConsoleProjectItem[] | undefined;
  readonly activeWorkspaceId?: string | null | undefined;
  readonly activeProjectName?: string | null | undefined;
}

const SETTINGS_SECTIONS = [
  { id: 'connection', labelKey: 'settings.sectionConnection' },
  { id: 'mcp', labelKey: 'settings.sectionMcp' },
  { id: 'logs', labelKey: 'settings.sectionLogs' },
  { id: 'cli', labelKey: 'settings.sectionGeneral' },
  { id: 'personas', labelKey: 'settings.sectionPersonas' },
] as const satisfies readonly { readonly id: SettingsSectionId; readonly labelKey: string }[];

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

const LOG_TABS = [
  { id: 'all', labelKey: 'admin.settings.logTabs.all' },
  { id: 'gateway', labelKey: 'admin.settings.logTabs.gateway' },
  { id: 'forge', labelKey: 'admin.settings.logTabs.forge' },
  { id: 'orchestration', labelKey: 'admin.settings.logTabs.orchestration' },
  { id: 'runner', labelKey: 'admin.settings.logTabs.runner' },
  { id: 'traces', labelKey: 'admin.settings.logTabs.traces' },
] as const satisfies readonly { readonly id: LogTabId; readonly labelKey: string }[];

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
  t: TFunction,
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
        <div className="flex items-center gap-2 text-[11px] text-[var(--muted-foreground)] shrink-0">
          <span className="font-mono tabular-nums">{formatByteSize(snapshot.sizeBytes)}</span>
          <span>·</span>
          <span>{t('admin.settings.lineCount', { n: filteredLines.length })}</span>
        </div>
      </div>

      <div className="px-4 py-1.5 border-b border-[var(--card-border)] bg-[var(--background)] text-[11px] font-mono text-[var(--muted-foreground)] truncate">
        {snapshot.logPath}
      </div>

      <pre className="p-4 max-h-96 overflow-y-auto codex-scroll font-mono text-[11px] leading-relaxed text-[var(--foreground)] bg-[var(--background)] whitespace-pre-wrap break-words">
        {!snapshot.available
          ? t('admin.settings.logFileMissing')
          : filteredLines.length === 0
            ? t('admin.settings.noMatchingLines')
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

const MODE_OPTIONS = [
  { id: 'single', labelKey: 'admin.settings.modeSingle' },
  { id: 'cluster', labelKey: 'admin.settings.modeCluster' },
] as const satisfies readonly { readonly id: BrokerMode; readonly labelKey: string }[];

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
):
  | { readonly request: BrokerSettingsRequest }
  | { readonly error: 'admin.settings.addressesRequired' | 'admin.settings.clusterAddressesRequired' } {
  const brokerAddress = form.brokerAddress.trim();
  const operationsAddress = form.operationsAddress.trim();
  if (brokerAddress.length === 0 || operationsAddress.length === 0) {
    return { error: 'admin.settings.addressesRequired' };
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
    return { error: 'admin.settings.clusterAddressesRequired' };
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

type NotifyFeedbackKey =
  | 'admin.settings.notifyOff'
  | 'admin.settings.notifySent'
  | 'admin.settings.notifyRecorded';

/** Probe timestamp in mono; the "not probed" sentence stays in the sans UI font. */
function ProbeTime({ probedAtMs }: { readonly probedAtMs: number }): ReactElement {
  const { t } = useTranslation();
  if (!Number.isFinite(probedAtMs) || probedAtMs <= 0) {
    return <span>{t('admin.settings.notProbed')}</span>;
  }
  return (
    <span className="font-mono tabular-nums">
      {`${new Date(probedAtMs).toISOString().replace('T', ' ').slice(0, 19)} UTC`}
    </span>
  );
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
  const { t } = useTranslation();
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
      setValidationError(t(built.error));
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
        <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('admin.settings.brokerTitle')}</h3>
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
              label={broker.healthy ? t('admin.settings.healthy') : t('admin.settings.unhealthy')}
              testId="broker-overall-health"
            />
            <span
              data-testid="broker-probed-at"
              className="text-[11px] text-[var(--muted-foreground)]"
            >
              {t('admin.settings.lastProbed')} <ProbeTime probedAtMs={broker.probedAtMs} />
            </span>
          </div>
        ) : null}
      </div>

      <div className="p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="radiogroup"
            aria-label={t('admin.settings.brokerMode')}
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
                  {t(option.labelKey)}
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
          <FieldLabel label={isCluster ? t('admin.settings.brokerAddressPrimary') : t('admin.settings.brokerAddress')}>
            <input
              type="text"
              value={form.brokerAddress}
              disabled={busy}
              aria-label={t('admin.settings.brokerAddress')}
              onChange={(event) => {
                updatePrimary({ brokerAddress: event.target.value });
              }}
              className={INPUT_CLASS}
            />
          </FieldLabel>
          <FieldLabel label={isCluster ? t('admin.settings.operationsAddressPrimary') : t('admin.settings.operationsAddress')}>
            <input
              type="text"
              value={form.operationsAddress}
              disabled={busy}
              aria-label={t('admin.settings.operationsAddress')}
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
                  aria-label={t('admin.settings.nodeBrokerAddress', { node: node.nodeId })}
                  onChange={(event) => {
                    updateNode(index, { brokerAddress: event.target.value });
                  }}
                  className={INPUT_CLASS}
                />
                <input
                  type="text"
                  value={node.operationsAddress}
                  disabled={busy}
                  aria-label={t('admin.settings.nodeOperationsAddress', { node: node.nodeId })}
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
            <span>{t('admin.settings.probe')}</span>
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
              <span>{t('admin.settings.recoverOwner')}</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={handleSave}
            disabled={busy || onSave === undefined}
            className={PRIMARY_BUTTON_CLASS}
          >
            <span>{t('admin.settings.save')}</span>
          </button>
          {busy ? (
            <span role="status" className="text-[11px] text-[var(--muted-foreground)]">{t('admin.settings.brokerBusy')}</span>
          ) : null}
        </div>

        {broker !== null && broker !== undefined ? (
          <div
            data-testid="broker-node-statuses"
            className="rounded-xl border border-[var(--card-border)] divide-y divide-[var(--card-border)]"
          >
            {broker.nodes.length === 0 ? (
              <div className="p-4 text-xs text-center text-[var(--muted-foreground)]">{t('admin.settings.noProbedNodes')}</div>
            ) : (
              broker.nodes.map((node) => <BrokerNodeStatusRow key={node.nodeId} node={node} />)
            )}
          </div>
        ) : (
          <div className="text-[11px] text-[var(--muted-foreground)]">{t('admin.settings.brokerNotLoaded')}</div>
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
  const { t } = useTranslation();
  return (
    <div
      data-testid="oauth-mcp-card"
      className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-[var(--card-border)] bg-[var(--sidebar)] flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('admin.settings.oauthTitle')}</h3>
        <div className="flex items-center gap-2">
          {status !== null && status !== undefined ? (
            <StatusBadge
              ok={status.oauthEnabled}
              label={status.oauthEnabled ? t('admin.settings.oauthEnabled') : t('admin.settings.oauthDisabled')}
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
            <span>{t('admin.settings.refreshStatus')}</span>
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
            {t('admin.settings.oauthNotLoaded')}
          </div>
        ) : (
          <>
            {!status.oauthEnabled ? (
              <div
                data-testid="oauth-domain-unregistered-notice"
                className="px-4 py-2.5 rounded-xl border border-[var(--warning)]/30 bg-[var(--warning)]/10 text-xs text-[var(--foreground)] leading-relaxed"
              >
                {t('admin.settings.oauthDomainMissing')}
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

            <dl className="flex flex-wrap items-baseline gap-x-6 gap-y-1 text-xs">
              <div className="flex items-baseline gap-2">
                <dt className="text-[var(--muted-foreground)]">{t('admin.settings.registeredClients')}</dt>
                <dd data-testid="oauth-registered-clients" className="font-semibold text-[var(--foreground)] tabular-nums">{String(status.registeredClientsCount)}</dd>
              </div>
              <div className="flex items-baseline gap-2">
                <dt className="text-[var(--muted-foreground)]">{t('admin.settings.activeTokens')}</dt>
                <dd data-testid="oauth-active-tokens" className="font-semibold text-[var(--foreground)] tabular-nums">{String(status.activeTokensCount)}</dd>
              </div>
            </dl>

            <div className="space-y-1.5">
              <div className="text-[11px] text-[var(--muted-foreground)]">{t('admin.settings.supportedScopes')}</div>
              <div data-testid="oauth-scopes" className="flex flex-wrap gap-1.5">
                {status.supportedScopes.length === 0 ? (
                  <span className="text-xs text-[var(--muted-foreground)]">{t('admin.settings.none')}</span>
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
                {t('admin.settings.registeredTools', { n: status.mcpTools.length })}
              </div>
              {status.mcpTools.length === 0 ? (
                <div className="text-xs text-[var(--muted-foreground)]">{t('admin.settings.noTools')}</div>
              ) : (
                <ul data-testid="oauth-mcp-tools" className="flex flex-wrap gap-1.5">
                  {status.mcpTools.map((tool) => (
                    <li key={tool} className="rounded-lg border border-[var(--card-border)] px-2 py-1 text-[11px] font-mono text-[var(--foreground)]">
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

// --- Desktop notifications ---

function DesktopNotificationSettingsCard(): ReactElement {
  const { t } = useTranslation();
  const { redisConnected, pubsubChannel, unreadCount } = useNotificationCenter();
  const [enabled, setEnabled] = useState<boolean>(() => areDesktopNotificationsEnabled());
  const [testing, setTesting] = useState(false);
  // Keep the key, not the translated text, so the message follows a later locale switch.
  const [testFeedback, setTestFeedback] = useState<NotifyFeedbackKey | null>(null);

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
        t('admin.settings.testNotifyTitle'),
        t('admin.settings.testNotifyBody'),
        { category: 'test', tone: 'info' },
      );
      setTestFeedback(
        !enabled ? 'admin.settings.notifyOff' : sent ? 'admin.settings.notifySent' : 'admin.settings.notifyRecorded',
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
          <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('admin.settings.notifyTitle')}</h3>
          <span
            data-testid="desktop-notification-pubsub-badge"
            title={pubsubChannel}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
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
              {redisConnected ? t('admin.settings.redisConnected') : t('admin.settings.localBackup')}
            </span>
          </span>
          {unreadCount > 0 ? (
            <span className="rounded-full bg-[var(--link-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--link)] tabular-nums">
              {t('admin.settings.unread', { n: unreadCount })}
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
          <span>{testing ? t('admin.settings.sending') : t('admin.settings.sendTest')}</span>
        </button>
      </div>

      <div className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-xs font-medium text-[var(--foreground)]">{t('admin.settings.notifyToggleTitle')}</div>
            <p className="text-[11px] text-[var(--muted-foreground)]">{t('admin.settings.notifyToggleHint')}</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label={t('admin.settings.notifyToggleAria')}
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
            {t(testFeedback)}
          </div>
        ) : null}
      </div>
    </div>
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
  onToggleCliEnabled,
  initialSection,
  sectionNonce,
  profiles = [],
  discussionPersonas,
  availableSkills,
  skillPackages,
  onUpsertDiscussionPersona,
  onDeleteDiscussionPersona,
  onRefreshDiscussionPersonas,
  moderatorSystemPrompts,
  onUpsertModeratorSystemPrompt,
  onDeleteModeratorSystemPrompt,
  onRefreshModeratorSystemPrompts,
  client,
  activeProjectId,
  projects,
  activeWorkspaceId,
  activeProjectName,
}: SettingsViewProps): ReactElement {
  const { t } = useTranslation();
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
      aria-label={t('settings.aria')}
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
                {t('settings.title')}
              </h2>
              <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
                {t('launcher.shared')}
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
              <span>{t('settings.checkConnection')}</span>
            </button>
            <button
              type="button"
              onClick={onRefreshLogs}
              disabled={isLoadingLogs}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--foreground)] text-[var(--background)] text-xs font-medium disabled:opacity-50 hover:opacity-90 transition-opacity duration-150"
            >
              <RefreshIcon className="w-3.5 h-3.5" />
              <span>{isLoadingLogs ? t('settings.loadingLogs') : t('settings.refreshLogs')}</span>
            </button>
          </div>
        </div>

        <div
          role="tablist"
          aria-label={t('settings.sectionsAria')}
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
                {t(item.labelKey)}
              </button>
            );
          })}
        </div>

        <McpCatalogSettingsCard
          active={section === 'mcp'}
          client={client}
          gatewayHealth={gatewayHealth}
          projects={projects}
          activeWorkspaceId={activeWorkspaceId}
          activeProjectName={activeProjectName}
        />

        {section === 'connection' ? (
          <div className="space-y-6">
        <SystemHealthDoctorPanel
          client={client}
          gatewayHealth={gatewayHealth}
          projectId={activeProjectId}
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
          <div className="px-4 py-2.5 border-b border-[var(--card-border)] bg-[var(--sidebar)] flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--foreground)]">{t('admin.settings.brokerLogTitle')}</span>
            <span className="text-[var(--muted-foreground)]">{t('admin.settings.brokerLogCount', { n: brokerLogLines.length })}</span>
          </div>
          <pre className="p-4 max-h-96 overflow-y-auto codex-scroll font-mono text-[11px] leading-relaxed text-[var(--foreground)] bg-[var(--background)] whitespace-pre-wrap break-words">
            {`Probe: ${broker?.lastProbeDetail !== undefined && broker.lastProbeDetail.length > 0 ? broker.lastProbeDetail : t('admin.settings.noProbeRecord')}`}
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
            aria-label={t('admin.settings.logFilterTabs')}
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
                  {t(tab.labelKey)}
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
              placeholder={t('admin.settings.logFilterPlaceholder')}
              aria-label={t('admin.settings.logFilterAria')}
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
            <div className="px-4 py-2.5 border-b border-[var(--card-border)] bg-[var(--sidebar)] flex items-center justify-between text-xs">
              <span className="font-semibold text-[var(--foreground)]">{t('admin.settings.tracesTitle')}</span>
              <span className="text-[var(--muted-foreground)]">{t('admin.settings.traceCount', { n: recentTraces.length })}</span>
            </div>
            {recentTraces.length === 0 ? (
              <div className="p-6 text-xs text-[var(--muted-foreground)] text-center">{t('admin.settings.noTraces')}</div>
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
              ? t('admin.settings.loadingLogs')
              : t('admin.settings.noLogs', { action: t('settings.refreshLogs') })}
          </div>
        ) : (
          <div className="space-y-4">
            {visibleServices.map((snapshot) => renderServiceLogCard(snapshot, normalizedQuery, t))}
          </div>
        )}
          </div>
        ) : null}

        {section === 'cli' ? (
          <div className="space-y-4">
            <LanguageSettingsCard />
            <FontScaleSettingsCard />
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
              onToggleEnabled={onToggleCliEnabled}
            />
          </div>
        ) : null}

        {section === 'personas' ? (
          <div className="space-y-6">
            <PersonaManagementWorkbench
              personas={discussionPersonas}
              profiles={profiles}
              availableSkills={availableSkills}
              skillPackages={skillPackages}
              moderatorPrompts={moderatorSystemPrompts}
              onUpsert={onUpsertDiscussionPersona}
              onDelete={onDeleteDiscussionPersona}
              onRefresh={onRefreshDiscussionPersonas}
            />
            <details
              data-testid="advanced-moderator-prompts-disclosure"
              className="group rounded-2xl border border-[var(--card-border)] bg-[var(--card)] overflow-hidden"
            >
              <summary
                data-testid="advanced-moderator-prompts-summary"
                className="flex cursor-pointer list-none items-center justify-between gap-2 bg-[var(--sidebar)]/65 px-5 py-3 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:text-[var(--foreground)] [&::-webkit-details-marker]:hidden"
              >
                <span>{t('admin.settings.advancedModerator')}</span>
                <ChevronDownIcon className="size-3.5 shrink-0 transition-transform duration-150 group-open:rotate-180" />
              </summary>
              <div className="border-t border-[var(--card-border)] p-4">
                <ModeratorSystemPromptManager
                  prompts={moderatorSystemPrompts}
                  onUpsert={onUpsertModeratorSystemPrompt}
                  onDelete={onDeleteModeratorSystemPrompt}
                  onRefresh={onRefreshModeratorSystemPrompts}
                />
              </div>
            </details>
          </div>
        ) : null}
      </div>
    </section>
  );
}
