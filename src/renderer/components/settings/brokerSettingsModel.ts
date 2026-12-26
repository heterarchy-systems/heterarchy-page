import type {
  BrokerClusterNodeSpec,
  BrokerMode,
  BrokerSettingsRequest,
  BrokerSettingsResponse,
  DaemonLogsResponse,
} from '../../api/types';

const SINGLE_BROKER_ADDRESS = '127.0.0.1:8811';
const SINGLE_OPERATIONS_ADDRESS = '127.0.0.1:9811';
const BROKER_LOG_LINE_LIMIT = 40;

const DEFAULT_CLUSTER_NODES: readonly BrokerClusterNodeSpec[] = [
  { nodeId: 'node-1', brokerAddress: '127.0.0.1:8811', operationsAddress: '127.0.0.1:9811' },
  { nodeId: 'node-2', brokerAddress: '127.0.0.1:8812', operationsAddress: '127.0.0.1:9812' },
  { nodeId: 'node-3', brokerAddress: '127.0.0.1:8813', operationsAddress: '127.0.0.1:9813' },
];

export const BROKER_MODE_OPTIONS = [
  { id: 'single', labelKey: 'admin.settings.modeSingle' },
  { id: 'cluster', labelKey: 'admin.settings.modeCluster' },
] as const satisfies readonly { readonly id: BrokerMode; readonly labelKey: string }[];

export interface BrokerFormState {
  readonly mode: BrokerMode;
  readonly brokerAddress: string;
  readonly operationsAddress: string;
  readonly nodes: readonly BrokerClusterNodeSpec[];
  readonly tlsEnabled: boolean;
}

export function presetForMode(
  mode: BrokerMode,
  previous: BrokerFormState | null,
): BrokerFormState {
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

export function formFromBroker(broker: BrokerSettingsResponse | null | undefined): BrokerFormState {
  if (broker === null || broker === undefined) return presetForMode('single', null);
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

function resolveFencingEpoch(broker: BrokerSettingsResponse | null | undefined): number {
  if (broker !== null && broker !== undefined && Number.isSafeInteger(broker.fencingEpoch)) {
    return broker.fencingEpoch >= 0 ? broker.fencingEpoch : 1;
  }
  return 1;
}

export function buildBrokerRequest(
  form: BrokerFormState,
  broker: BrokerSettingsResponse | null | undefined,
):
  | { readonly request: BrokerSettingsRequest }
  | {
      readonly error:
        | 'admin.settings.addressesRequired'
        | 'admin.settings.clusterAddressesRequired';
    } {
  const brokerAddress = form.brokerAddress.trim();
  const operationsAddress = form.operationsAddress.trim();
  if (brokerAddress.length === 0 || operationsAddress.length === 0) {
    return { error: 'admin.settings.addressesRequired' };
  }
  const clusterNodes: readonly BrokerClusterNodeSpec[] =
    form.mode === 'cluster'
      ? form.nodes.map((node) => ({
          nodeId: node.nodeId,
          brokerAddress: node.brokerAddress.trim(),
          operationsAddress: node.operationsAddress.trim(),
        }))
      : [];
  const hasEmptyClusterField = clusterNodes.some(
    (node) => node.brokerAddress.length === 0 || node.operationsAddress.length === 0,
  );
  if (hasEmptyClusterField) {
    return { error: 'admin.settings.clusterAddressesRequired' };
  }
  return {
    request: {
      mode: form.mode,
      brokerAddress,
      operationsAddress,
      clusterNodes,
      tlsEnabled: form.tlsEnabled,
      quorumSize: form.mode === 'cluster' ? 2 : 1,
      fencingEpoch: resolveFencingEpoch(broker),
    },
  };
    }

export function collectBrokerLogLines(daemonLogs: DaemonLogsResponse | null): readonly string[] {
  if (daemonLogs === null) return [];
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
