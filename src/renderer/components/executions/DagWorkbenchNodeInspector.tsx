import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_FOCUS_RING } from '../../styles/twTokens';
import { tryParseSnapshotId } from '../../api/snapshotOutputHelpers';
import type { SnapshotStreamClient } from '../../stores/streamBufferStore';
import { MarkdownContent } from '../common/MarkdownContent';
import { McpConnectionProofStrip } from '../common/McpConnectionProofStrip';
import { useSnapshotConsoleStream } from '../common/useSnapshotConsoleStream';
import { CheckIcon } from '../icons/MonolineIcons';
import { DagWorkbenchActivityTab } from './DagWorkbenchActivityTab';
import { DagWorkbenchHandoffTab } from './DagWorkbenchHandoffTab';
import { DagWorkbenchPromptTab } from './DagWorkbenchPromptTab';
import { formatDurationCompact, shortDigest } from './workbenchModel';
import type {
  WorkbenchInspectorTab,
  WorkbenchNodeModel,
  WorkbenchPromptMode,
  WorkbenchRoleBucket,
  WorkbenchVerdictBanner,
} from './workbenchTypes';

export interface DagWorkbenchNodeInspectorProps {
  readonly node: WorkbenchNodeModel;
  readonly allNodes: readonly WorkbenchNodeModel[];
  readonly streamClient?: SnapshotStreamClient | undefined;
  readonly activeTab: WorkbenchInspectorTab;
  readonly selectedEdgeSeq: number | null;
  readonly markdownRawMode: boolean;
  readonly promptMode: WorkbenchPromptMode;
  readonly onChangeTab: (tab: WorkbenchInspectorTab) => void;
  readonly onToggleMarkdownRaw: () => void;
  readonly onChangePromptMode: (mode: WorkbenchPromptMode) => void;
  readonly onSelectNode: (nodeId: string, preferredTab?: WorkbenchInspectorTab) => void;
  readonly onJumpToEdgePrompt: (targetNodeId: string, seq: number, isFeedback: boolean) => void;
  readonly onRequestEdgeReceipt?: ((eventSeq: number) => void) | undefined;
}

const ROLE_LABEL_KEYS = {
  COORDINATOR: 'dag.workbench.roleCoordinator',
  RESEARCHER: 'dag.workbench.roleResearcher',
  WORKER: 'dag.workbench.roleWorker',
  REVIEWER: 'dag.workbench.roleReviewer',
  VERIFIER: 'dag.workbench.roleVerifier',
  SYNTHESIZER: 'dag.workbench.roleSynthesizer',
} as const satisfies Readonly<Record<WorkbenchRoleBucket, string>>;

const VERDICT_LABEL_KEYS = {
  ACCEPTED: 'dag.workbench.verdictBannerAccepted',
  REJECTED: 'dag.workbench.verdictBannerRejected',
  NEEDS_CHANGES: 'dag.workbench.verdictBannerNeedsChanges',
} as const satisfies Readonly<Record<WorkbenchVerdictBanner['outcome'], string>>;

function VerdictReceiptBanner({ banner }: { readonly banner: WorkbenchVerdictBanner }): ReactElement {
  const { t } = useTranslation();
  const dotCls = banner.outcome === 'ACCEPTED' ? 'bg-[var(--success)]' : 'bg-[var(--warning)]';

  return (
    <div
      data-testid="workbench-verdict-banner"
      className="mb-3.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--card-border)] bg-[var(--secondary)] px-3.5 py-2.5 text-xs"
    >
      <div className="flex items-center gap-2">
        <span className={`size-2 rounded-full ${dotCls}`} />
        <span className="font-semibold text-[var(--foreground)]">
          {t(VERDICT_LABEL_KEYS[banner.outcome])}
        </span>
      </div>
      <span className="font-mono tabular-nums text-[var(--muted-foreground)]">
        {t('dag.workbench.verdictDiffSha', { sha: shortDigest(banner.reviewedDiffDigestHex, 16) })}
      </span>
    </div>
  );
}

function SilentTurnReceiptCard({ node }: { readonly node: WorkbenchNodeModel }): ReactElement {
  const { t, i18n } = useTranslation();
  const duration = formatDurationCompact(node.durationMs, i18n.language);
  const metaParts = [
    node.snapshotId !== null
      ? t('dag.workbench.snapshotMeta', { snapshot: shortDigest(node.snapshotId, 13) })
      : null,
    node.turnsUsed > 0 ? t('dag.workbench.turnsInline', { count: node.turnsUsed }) : null,
    duration,
  ].filter((part): part is string => part !== null);

  return (
    <div
      data-testid="workbench-silent-turn-receipt"
      className="space-y-3 rounded-xl border border-[var(--card-border)] bg-[var(--background)] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--foreground)]">
          <span className="size-2 rounded-full bg-[var(--success)]" />
          <span>{t('dag.workbench.silentReceiptTitle')}</span>
        </div>
        {metaParts.length > 0 ? (
          <span className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
            {metaParts.join(' · ')}
          </span>
        ) : null}
      </div>

      <p className="text-sm leading-relaxed text-[var(--foreground)]">
        {t('dag.workbench.silentReceiptBody')}
      </p>

      <ul className="space-y-1.5 pt-1 text-xs">
        {node.silentChecks.map((item) => (
          <li key={`${item.key}-${JSON.stringify(item.params ?? {})}`} className="flex items-start gap-2">
            <CheckIcon className="mt-0.5 size-3.5 shrink-0 text-[var(--success)]" />
            <span className="text-[var(--foreground)]">
              {item.params !== undefined ? t(item.key, { ...item.params }) : t(item.key)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DeliverableTabBody({
  node,
  markdownRawMode,
}: {
  readonly node: WorkbenchNodeModel;
  readonly markdownRawMode: boolean;
}): ReactElement {
  if (node.deliverableKind !== 'markdown') {
    return <SilentTurnReceiptCard node={node} />;
  }
  return (
    <div data-testid="workbench-deliverable-markdown">
      {node.verdictBanner !== null ? <VerdictReceiptBanner banner={node.verdictBanner} /> : null}
      {markdownRawMode ? (
        <pre
          data-testid="workbench-deliverable-raw-pre"
          className="overflow-x-auto whitespace-pre-wrap rounded-xl border border-[var(--card-border)] bg-[var(--background)] p-4 font-mono text-xs leading-relaxed text-[var(--foreground)]"
        >
          {node.deliverableMd}
        </pre>
      ) : (
        <div className="rounded-xl border border-[var(--card-border)] bg-[var(--background)] p-4 sm:p-5">
          <MarkdownContent text={node.deliverableMd} size="compact" />
        </div>
      )}
    </div>
  );
}

function collectUniqueIds(values: readonly (string | null)[]): readonly string[] {
  const result: string[] = [];
  for (const id of values) {
    if (id !== null && !result.includes(id)) result.push(id);
  }
  return result;
}

function NodeNeighborLinks({
  node,
  allNodes,
  onSelectNode,
}: {
  readonly node: WorkbenchNodeModel;
  readonly allNodes: readonly WorkbenchNodeModel[];
  readonly onSelectNode: (nodeId: string) => void;
}): ReactElement | null {
  const byId = new Map(allNodes.map((n) => [n.nodeId, n]));
  const upstreamIds = collectUniqueIds(node.receivedPrompts.map((p) => p.fromNodeId));
  const downstreamIds = collectUniqueIds(node.outgoingHandoffs.map((h) => h.toNodeId));
  if (upstreamIds.length === 0 && downstreamIds.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      {upstreamIds.map((uid) => {
        const up = byId.get(uid);
        if (up === undefined) return null;
        return (
          <button
            key={`up-${uid}`}
            type="button"
            onClick={() => { onSelectNode(uid); }}
            className={`rounded-lg border border-[var(--card-border)] bg-[var(--background)] px-2 py-1 font-mono text-xs text-[var(--foreground)] transition-colors hover:bg-[var(--secondary)] ${TW_FOCUS_RING}`}
          >
            ← {up.handle}
          </button>
        );
      })}
      {downstreamIds.map((did) => {
        const down = byId.get(did);
        if (down === undefined) return null;
        return (
          <button
            key={`down-${did}`}
            type="button"
            onClick={() => { onSelectNode(did); }}
            className={`rounded-lg border border-[var(--card-border)] bg-[var(--background)] px-2 py-1 font-mono text-xs text-[var(--foreground)] transition-colors hover:bg-[var(--secondary)] ${TW_FOCUS_RING}`}
          >
            {down.handle} →
          </button>
        );
      })}
    </div>
  );
}

function NodeSummaryBar({
  node,
  allNodes,
  onSelectNode,
}: {
  readonly node: WorkbenchNodeModel;
  readonly allNodes: readonly WorkbenchNodeModel[];
  readonly onSelectNode: (nodeId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const hasEngine = node.engine !== null && node.model !== null;
  const reasoningSuffix = node.reasoning !== null ? ` (${node.reasoning})` : '';
  const engineBadge = hasEngine ? `${node.engine} / ${node.model}${reasoningSuffix}` : node.modelLabel;
  const snapshotSuffix =
    node.snapshotId !== null
      ? ` · ${t('dag.workbench.snapshotMeta', { snapshot: shortDigest(node.snapshotId, 13) })}`
      : '';

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--card-border)] px-4 py-3 sm:px-5">
      <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
        <span className="rounded-md bg-[var(--secondary)] px-2 py-0.5 font-semibold text-[var(--foreground)]">
          {t(ROLE_LABEL_KEYS[node.roleBucket])}
        </span>
        <span className="font-mono text-sm font-semibold text-[var(--foreground)]">{node.handle}</span>
        <span className="rounded-md border border-[var(--card-border)] bg-[var(--background)] px-2 py-0.5 font-mono text-xs text-[var(--foreground)]">
          {engineBadge}
        </span>
        <span className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
          {t('dag.workbench.workspaceMeta', { mode: node.workspaceMode })}
          {snapshotSuffix}
        </span>
      </div>
      <NodeNeighborLinks node={node} allNodes={allNodes} onSelectNode={onSelectNode} />
    </div>
  );
}

function InspectorTabBar({
  node,
  activeTab,
  markdownRawMode,
  onChangeTab,
  onToggleMarkdownRaw,
}: {
  readonly node: WorkbenchNodeModel;
  readonly activeTab: WorkbenchInspectorTab;
  readonly markdownRawMode: boolean;
  readonly onChangeTab: (tab: WorkbenchInspectorTab) => void;
  readonly onToggleMarkdownRaw: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const deliverableBadge = t(
    node.deliverableKind === 'markdown' ? 'dag.workbench.badgeMarkdown' : 'dag.workbench.badgeReceipt',
  );
  const tabs: readonly { readonly id: WorkbenchInspectorTab; readonly label: string; readonly badge: string }[] = [
    { id: 'deliverable', label: t('dag.workbench.tabDeliverable'), badge: deliverableBadge },
    { id: 'activity', label: '활동/콘솔', badge: node.snapshotId !== null ? 'LIVE' : '—' },
    { id: 'prompt', label: t('dag.workbench.tabPrompt'), badge: String(node.receivedPrompts.length) },
    { id: 'handoff', label: t('dag.workbench.tabHandoff'), badge: String(node.outgoingHandoffs.length) },
  ];

  return (
    <div className="flex items-center justify-between gap-3 overflow-x-auto whitespace-nowrap border-b border-[var(--card-border)] px-4 sm:px-5">
      <div role="tablist" className="flex items-center gap-5">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            data-testid={`workbench-tab-${tab.id}`}
            aria-selected={activeTab === tab.id}
            onClick={() => { onChangeTab(tab.id); }}
            className={`flex items-center gap-1.5 border-b-2 py-2.5 text-xs font-semibold transition-colors ${TW_FOCUS_RING} ${
              activeTab === tab.id
                ? 'border-[var(--primary)] text-[var(--foreground)]'
                : 'border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            <span>{tab.label}</span>
            <span className="rounded bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-xs text-[var(--muted-foreground)]">
              {tab.badge}
            </span>
          </button>
        ))}
      </div>

      {activeTab === 'deliverable' && node.deliverableKind === 'markdown' ? (
        <button
          type="button"
          data-testid="workbench-markdown-raw-toggle"
          onClick={onToggleMarkdownRaw}
          className={`my-1.5 shrink-0 rounded-lg border border-[var(--card-border)] bg-[var(--background)] px-2.5 py-1 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--secondary)] ${TW_FOCUS_RING}`}
        >
          {t(markdownRawMode ? 'dag.workbench.viewRendered' : 'dag.workbench.viewRawMarkdown')}
        </button>
      ) : null}
    </div>
  );
}

export function DagWorkbenchNodeInspector(props: DagWorkbenchNodeInspectorProps): ReactElement {
  const { node, activeTab, selectedEdgeSeq, markdownRawMode, promptMode } = props;
  const snapshotId = tryParseSnapshotId(node.snapshotId);
  const consoleStream = useSnapshotConsoleStream({
    client: props.streamClient,
    workspaceId: node.workspaceId ?? null,
    snapshotId,
    filter: node.snapshotFilter ?? null,
    enabled: snapshotId !== null,
  });

  return (
    <section
      data-testid="dag-agent-execution-screen"
      className="flex min-w-0 flex-col bg-[var(--card)]"
    >
      <NodeSummaryBar node={node} allNodes={props.allNodes} onSelectNode={props.onSelectNode} />
      {activeTab !== 'activity' ? (
        <McpConnectionProofStrip
          streamText={consoleStream.text}
          compact
          className="border-b border-[var(--card-border)] bg-[var(--secondary)]/20 px-4 py-2 sm:px-5"
        />
      ) : null}
      <InspectorTabBar
        node={node}
        activeTab={activeTab}
        markdownRawMode={markdownRawMode}
        onChangeTab={props.onChangeTab}
        onToggleMarkdownRaw={props.onToggleMarkdownRaw}
      />
      <div className="min-w-0 p-4 sm:p-5">
        {activeTab === 'deliverable' ? (
          <DeliverableTabBody node={node} markdownRawMode={markdownRawMode} />
        ) : activeTab === 'activity' ? (
          <DagWorkbenchActivityTab
            node={node}
            streamClient={props.streamClient}
            consoleStream={consoleStream}
          />
        ) : activeTab === 'prompt' ? (
          <DagWorkbenchPromptTab
            node={node}
            selectedEdgeSeq={selectedEdgeSeq}
            mode={promptMode}
            onChangeMode={props.onChangePromptMode}
            onRequestEdgeReceipt={props.onRequestEdgeReceipt}
          />
        ) : (
          <DagWorkbenchHandoffTab
            node={node}
            onSelectNode={props.onSelectNode}
            onJumpToEdgePrompt={props.onJumpToEdgePrompt}
          />
        )}
      </div>
    </section>
  );
}
