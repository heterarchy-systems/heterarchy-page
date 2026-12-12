import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { inboxItemDecisionId, inboxItemOpenedAtMs } from '../../api/ownerDecisionInboxTypes';
import type { GatewayClient } from '../../api/gatewayClient';
import type { ScheduledJobItem } from '../../api/scheduledTypes';
import type { ConsoleProjectItem } from '../../api/types';
import type { RawWorkspaceDagRunsState } from '../../app/appContracts';
import { inboxDecisionsForWorkspace, type GatewayOnlineStatus } from '../../app/ownerDecisionInboxState';
import type { OwnerDecisionInboxController } from '../../app/useOwnerDecisionInbox';
import { TW_BTN_SECONDARY, TW_CARD } from '../../styles/twTokens';
import type { AgentProfileView, DagRunView } from '../types/uiModels';
import { ResolvedReceiptCard } from './DecisionInboxView';
import { useNow } from './missions/useNow';
import { OwnerInboxDecisionCard, type OwnerInboxCardCallbacks } from './governance/OwnerInboxDecisionCard';
import { HomeOngoingSection } from './ProjectHomeSections';
import {
  HomeFolderCard,
  HomeOrganizationLine,
  HomeRecentlyFinishedSection,
  HomeScheduleSection,
} from './ProjectHomeSummarySections';
import type { NativeOrganizationsController } from './useNativeOrganizations';
import { useProjectHomeActivity, type HomeActivityClient } from './useProjectHomeActivity';

export interface ProjectHomeViewProps {
  readonly project: ConsoleProjectItem;
  readonly client: HomeActivityClient & Pick<GatewayClient, 'readProjectScopeAttempt'>;
  readonly gatewayHealth: GatewayOnlineStatus;
  readonly skipInitialFetch?: boolean | undefined;
  readonly inbox: OwnerDecisionInboxController;
  readonly organizations: NativeOrganizationsController;
  readonly profiles: readonly AgentProfileView[];
  readonly rawRuns: RawWorkspaceDagRunsState;
  readonly inspectedHistory: readonly DagRunView[];
  readonly projectSchedules: readonly ScheduledJobItem[];
  readonly schedulesStatus: 'loading' | 'loaded' | 'error';
  readonly onRefreshRuns: () => void;
  readonly onRefreshSchedules: () => void;
  readonly onOpenDagRun: (dagRunId: string) => void;
  readonly onOpenScheduled: () => void;
  readonly onOpenOrganization: () => void;
}

export function ProjectHomeView(props: ProjectHomeViewProps): ReactElement {
  const { t } = useTranslation();
  const { project, inbox, organizations, gatewayHealth } = props;
  const [expandedProjectId, setExpandedProjectId] = useState<string | null>(null);
  const historyExpanded = expandedProjectId === project.projectId;
  const nowMs = useNow();

  const activity = useProjectHomeActivity({
    client: props.client,
    selectedProjectId: project.projectId,
    gatewayHealth,
    skipInitialFetch: props.skipInitialFetch,
    organizations,
    historyExpanded,
  });

  const matchingDecisions = useMemo(() => {
    if (gatewayHealth !== 'online' || inbox.loadState.kind !== 'loaded') return [];
    const resolvedIds = new Set(inbox.resolvedReceipts.map((r) => r.decisionId));
    return inboxDecisionsForWorkspace(inbox.loadState.inbox.decisions, project.workspaceId)
      .filter((item) => !resolvedIds.has(inboxItemDecisionId(item)))
      .sort((a, b) => inboxItemOpenedAtMs(a) - inboxItemOpenedAtMs(b) || inboxItemDecisionId(a).localeCompare(inboxItemDecisionId(b)));
  }, [gatewayHealth, inbox.loadState, inbox.resolvedReceipts, project.workspaceId]);

  const workspaceKey = project.workspaceId.toLowerCase();
  const matchingReceipts = inbox.resolvedReceipts.filter((r) => r.workspaceId?.toLowerCase() === workspaceKey);
  const { clearReceipts } = inbox;
  useEffect(() => clearReceipts, [clearReceipts, project.projectId]);

  const scheduleAttentionCount = useMemo(() => {
    if (inbox.switcherState.kind !== 'loaded') return null;
    return inbox.switcherState.byProject.find((entry) => entry.projectId === project.projectId)?.scheduleAttentionCount ?? null;
  }, [inbox.switcherState, project.projectId]);

  const cardCallbacks: OwnerInboxCardCallbacks = {
    reader: organizations.governance.reader,
    commands: organizations.governance.commands,
    onResolved: inbox.recordResolvedReceipt,
    onClosingRefusal: inbox.recordClosingRefusal,
    onMutationSettled: inbox.notifyMutationSettled,
    onOpenGovernance: inbox.openGovernanceFocus,
  };

  const decisionsFailed = gatewayHealth !== 'online' || inbox.loadState.kind === 'error';
  const decisionsLoading = gatewayHealth === 'online' && inbox.loadState.kind === 'loading';

  return (
    <section aria-label={project.displayName} data-testid="project-home-view" className="flex-1 overflow-y-auto codex-scroll">
      <div className="w-full max-w-4xl mx-auto px-8 py-6 space-y-4">
        {decisionsFailed ? (
          <section aria-label={t('home.decisions.title')} data-testid="home-decisions-error" className={`${TW_CARD} p-4 flex flex-wrap items-center justify-between gap-2`}>
            <p className="text-xs text-[var(--error)]">{t('home.decisions.failed')}</p>
            <button type="button" onClick={() => { void inbox.refresh(); }} className={TW_BTN_SECONDARY}>{t('common.retry')}</button>
          </section>
        ) : decisionsLoading ? (
          <p data-testid="home-decisions-loading" className="text-xs text-[var(--muted-foreground)] px-1">{t('home.decisions.loading')}</p>
        ) : matchingDecisions.length > 0 || matchingReceipts.length > 0 ? (
          <section aria-label={t('home.decisions.title')} data-testid="home-decisions-section" className="space-y-3">
            <h2 className="text-xs font-semibold text-[var(--foreground)]">{t('home.decisions.title')}</h2>
            {matchingDecisions.map((item) => {
              const decisionId = inboxItemDecisionId(item);
              return (
                <OwnerInboxDecisionCard
                  key={decisionId}
                  item={item}
                  profiles={props.profiles}
                  nowMs={nowMs}
                  closingRefusal={inbox.closingRefusals.get(decisionId) ?? null}
                  retainedDriftNote={inbox.retainedDriftNotes.get(decisionId) ?? null}
                  callbacks={cardCallbacks}
                />
              );
            })}
            {matchingReceipts.map((receipt) => (
              <ResolvedReceiptCard
                key={receipt.decisionId}
                receipt={receipt}
                onOpenGovernance={inbox.openGovernanceFocus}
                onDismiss={inbox.dismissReceipt}
              />
            ))}
          </section>
        ) : null}

        <HomeOngoingSection
          rawRuns={props.rawRuns}
          inspectedHistory={props.inspectedHistory}
          organizations={organizations}
          activity={activity}
          onRefreshRuns={props.onRefreshRuns}
          onOpenDagRun={props.onOpenDagRun}
          onOpenOrganization={props.onOpenOrganization}
        />

        <HomeScheduleSection
          projectSchedules={props.projectSchedules}
          schedulesStatus={props.schedulesStatus}
          attentionCountFromG6={scheduleAttentionCount}
          onRefreshSchedules={props.onRefreshSchedules}
          onOpenScheduled={props.onOpenScheduled}
        />

        <HomeOrganizationLine
          organizations={organizations}
          gatewayOnline={gatewayHealth === 'online'}
          onOpenOrganization={props.onOpenOrganization}
        />

        <HomeRecentlyFinishedSection
          expanded={historyExpanded}
          onToggle={() => { setExpandedProjectId(historyExpanded ? null : project.projectId); }}
          gatewayOnline={gatewayHealth === 'online'}
          rawRuns={props.rawRuns}
          organizations={organizations}
          activity={activity}
          onRefreshRuns={props.onRefreshRuns}
          onOpenDagRun={props.onOpenDagRun}
          onOpenOrganization={props.onOpenOrganization}
        />

        <HomeFolderCard key={`${project.projectId}/${project.workspaceId}`} project={project}
          client={props.client} online={gatewayHealth === 'online' && props.skipInitialFetch !== true} />
      </div>
    </section>
  );
}
