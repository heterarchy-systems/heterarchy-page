import type { TFunction } from 'i18next';
import type { ReactElement, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { GatewayClient } from '../../../api/gatewayClient';
import type { OrchestratorResolution } from '../../../api/orchestratorGovernanceTypes';
import type { OrganizationGovernanceCommands } from '../../../api/organizationGovernanceCommands';
import type { OwnerResolution } from '../../../api/organizationSuccessionTypes';
import {
  inboxItemDecisionId,
  inboxItemOpenedAtMs,
  type GatewayOpenOwnerDecisionItem,
} from '../../../api/ownerDecisionInboxTypes';
import { isClosingDriftCode, type ClosingRefusalEntry, type GovernanceDeepLinkTarget, type ResolvedDecisionReceipt } from '../../../app/ownerDecisionInboxState';
import { formatRelativeAge } from '../../../config/relativeAge';
import { TW_BTN_SECONDARY, TW_CARD } from '../../../styles/twTokens';
import type { AgentProfileView } from '../../types/uiModels';
import type { ParticipantNamer } from '../missions/missionPeople';
import { formatDateTime } from '../organizationLedgerUi';
import { OrchestratorDecisionCard } from './OrchestratorDecisionCard';
import { OwnerDecisionCard } from './OwnerDecisionCard';
import { OwnerInboxEvidencePanel } from './OwnerInboxEvidence';
import { useInboxEvidenceLoader } from './useInboxEvidenceLoader';
import { RecallReviewCard } from './RecallReviewCard';
import { describeSuccessionError } from './governanceErrors';
import type { OrganizationGovernanceReader, TeamGovernanceActions } from './useTeamGovernance';

export interface OwnerInboxCardCallbacks {
  readonly reader: OrganizationGovernanceReader;
  readonly commands: OrganizationGovernanceCommands;
  readonly onResolved: (receipt: ResolvedDecisionReceipt) => void;
  readonly onClosingRefusal: (decisionId: string, message: string) => void;
  readonly onMutationSettled: () => void;
  readonly onOpenGovernance: (target: GovernanceDeepLinkTarget) => void;
}

function sameId(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}

function inboxParticipantNamer(
  item: GatewayOpenOwnerDecisionItem,
  profiles: readonly AgentProfileView[],
): ParticipantNamer {
  return (participationId, profileId) => {
    const resolvedProfileId = profileId ?? '';
    const profileMatch = resolvedProfileId.length > 0 ? profiles.find((p) => sameId(p.profileId, resolvedProfileId)) : undefined;
    if (profileMatch !== undefined) return profileMatch.displayName;
    const { orchestrator } = item.organization;
    if (sameId(orchestrator.participationId, participationId) || (resolvedProfileId.length > 0 && sameId(orchestrator.profileId, resolvedProfileId))) {
      return orchestrator.displayName ?? (resolvedProfileId.length > 0 ? resolvedProfileId : participationId).slice(0, 8);
    }
    if (
      item.leader !== null &&
      (sameId(item.leader.participationId, participationId) || (resolvedProfileId.length > 0 && sameId(item.leader.profileId, resolvedProfileId)))
    ) {
      return item.leader.displayName ?? (resolvedProfileId.length > 0 ? resolvedProfileId : participationId).slice(0, 8);
    }
    return (resolvedProfileId.length > 0 ? resolvedProfileId : participationId).slice(0, 8);
  };
}

const ORCHESTRATOR_DECISION_TITLE_KEYS = {
  ORCHESTRATOR_REVIEW: 'orchestratorGovernance.decision.title.ORCHESTRATOR_REVIEW',
  ORCHESTRATOR_APPOINTMENT: 'orchestratorGovernance.decision.title.ORCHESTRATOR_APPOINTMENT',
  ORCHESTRATOR_SELECTION_STALLED: 'orchestratorGovernance.decision.title.ORCHESTRATOR_SELECTION_STALLED',
} as const;

function inboxDecisionHeading(
  t: TFunction,
  item: GatewayOpenOwnerDecisionItem,
  nameOf: ParticipantNamer,
): string {
  if (item.teamDecision !== null) {
    if (item.teamDecision.kind === 'RECALL_REVIEW' && item.leader !== null) {
      const leaderName = item.leader.displayName ?? nameOf(item.leader.participationId, item.leader.profileId);
      return t('organizationGovernance.review.title', { name: leaderName });
    }
    return t('organizationGovernance.decision.title');
  }
  const orchName = item.organization.orchestrator.displayName ?? item.organization.displayName;
  return t(ORCHESTRATOR_DECISION_TITLE_KEYS[item.orchestratorDecision.kind], { name: orchName });
}

function ClosingStatusBanner(props: {
  readonly closingRefusal: ClosingRefusalEntry | null;
  readonly retainedDriftNote: string | null;
}): ReactElement | null {
  const { t } = useTranslation();
  if (props.closingRefusal !== null) {
    return (
      <div
        data-testid="inbox-closing-banner"
        role="status"
        className="rounded-lg border border-[var(--warning)]/30 bg-[var(--warning-soft)] px-3 py-2 text-xs text-[var(--foreground)] space-y-0.5"
      >
        <p className="font-semibold text-[var(--warning)]">{t('inbox.item.closingBadge')}</p>
        <p className="text-[11px] text-[var(--muted-foreground)]">{props.closingRefusal.message}</p>
      </div>
    );
  }
  if (props.retainedDriftNote !== null) {
    return (
      <div
        data-testid="inbox-retained-drift"
        role="status"
        className="rounded-lg border border-[var(--card-border)] bg-[var(--secondary)] px-3 py-2 text-xs text-[var(--foreground)] space-y-0.5"
      >
        <p className="font-medium">{t('inbox.item.driftStillOpen')}</p>
        <p className="text-[11px] text-[var(--muted-foreground)]">{props.retainedDriftNote}</p>
      </div>
    );
  }
  return null;
}

function InboxCardHeader(props: {
  readonly item: GatewayOpenOwnerDecisionItem;
  readonly decisionId: string;
  readonly openedAtMs: number;
  readonly nowMs: number;
  readonly onOpenGovernance: (target: GovernanceDeepLinkTarget) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { item, decisionId, openedAtMs, nowMs } = props;
  const orchName = item.organization.orchestrator.displayName ?? item.organization.displayName;
  const scopeLabel =
    item.teamName !== null
      ? t('inbox.item.teamScope', { team: item.teamName })
      : t('inbox.item.orchestratorScope', { name: orchName });
  const elapsed = formatRelativeAge(t, nowMs, openedAtMs);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--card-border)]">
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        {item.projectName !== null ? (
          <span className="text-xs font-semibold text-[var(--foreground)] truncate">{item.projectName}</span>
        ) : (
          <span
            data-testid="inbox-orphan-badge"
            className="px-2 py-0.5 rounded-md bg-[var(--secondary)] border border-[var(--card-border)] text-[11px] font-medium text-[var(--muted-foreground)]"
          >
            {t('inbox.item.noProject')}
          </span>
        )}
        <span className="text-xs text-[var(--muted-foreground)] truncate">{item.organization.displayName}</span>
        <span className="px-2 py-0.5 rounded-md bg-[var(--secondary)] text-[11px] text-[var(--muted-foreground)]">
          {scopeLabel}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span data-testid="inbox-wait-time" className="text-[11px] font-mono tabular-nums text-[var(--muted-foreground)]">
          {`${formatDateTime(openedAtMs)} · ${t('inbox.item.waiting', { elapsed })}`}
        </span>
        {item.projectId !== null ? (
          <button
            type="button"
            onClick={() => {
              if (item.projectId !== null) {
                props.onOpenGovernance({ projectId: item.projectId, teamId: item.teamId, decisionId });
              }
            }}
            className={TW_BTN_SECONDARY}
          >
            {t('inbox.item.openGovernance')}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function buildResolvedReceipt(params: {
  readonly item: GatewayOpenOwnerDecisionItem;
  readonly heading: string;
  readonly resolutionLabel: string;
  readonly closedAtMs: number | null;
}): ResolvedDecisionReceipt {
  const { item } = params;
  return {
    decisionId: inboxItemDecisionId(item),
    sortAnchorOpenedAtMs: inboxItemOpenedAtMs(item),
    projectId: item.projectId,
    projectName: item.projectName,
    organizationId: item.organization.organizationId,
    organizationName: item.organization.displayName,
    teamId: item.teamId,
    teamName: item.teamName,
    heading: params.heading,
    resolutionLabel: params.resolutionLabel,
    closedAtMs: params.closedAtMs,
  };
}

export function OwnerInboxDecisionCard(props: {
  readonly item: GatewayOpenOwnerDecisionItem;
  readonly profiles: readonly AgentProfileView[];
  readonly nowMs: number;
  readonly closingRefusal: ClosingRefusalEntry | null;
  readonly retainedDriftNote: string | null;
  readonly callbacks: OwnerInboxCardCallbacks;
  readonly bare?: boolean | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const { item, callbacks } = props;
  const decisionId = inboxItemDecisionId(item);
  const openedAtMs = inboxItemOpenedAtMs(item);
  const nameOf = inboxParticipantNamer(item, props.profiles);
  const heading = inboxDecisionHeading(t, item, nameOf);
  const evidence = useInboxEvidenceLoader(callbacks.reader);
  const actionable = props.closingRefusal === null;
  const statusNotice: ReactNode = (
    <ClosingStatusBanner closingRefusal={props.closingRefusal} retainedDriftNote={props.retainedDriftNote} />
  );

  const runResolve = async <T extends number | null>(
    send: () => Promise<T>,
    resolutionLabel: string,
  ): Promise<void> => {
    try {
      const closedAtMs = await send();
      callbacks.onResolved(buildResolvedReceipt({ item, heading, resolutionLabel, closedAtMs }));
    } catch (error: unknown) {
      if (isClosingDriftCode(error)) {
        callbacks.onClosingRefusal(decisionId, describeSuccessionError(t, error));
      }
      throw error;
    } finally {
      callbacks.onMutationSettled();
    }
  };

  const renderBody = (): ReactElement => {
    if (item.teamDecision !== null) {
      const teamDecision = item.teamDecision;
      const scope = { organizationId: item.organization.organizationId, teamId: item.teamId };
      const teamActions: TeamGovernanceActions = {
        openRecall: () => Promise.reject(new Error('unused in inbox')),
        advance: () => Promise.reject(new Error('unused in inbox')),
        resolveOwnerDecision: async (decision, resolution: OwnerResolution) => {
          await runResolve(
            async () => (await callbacks.commands.resolveOwnerDecision(scope, decision, resolution)).decision.closedAtMs,
            t(`organizationGovernance.decision.resolution.${resolution}`),
          );
        },
      };
      if (teamDecision.kind === 'RECALL_REVIEW' && item.review !== null) {
        return (
          <RecallReviewCard
            decision={teamDecision}
            review={item.review}
            nameOf={nameOf}
            actionable={actionable}
            actions={teamActions}
            statusNotice={statusNotice}
            onViewMotion={(motionId) => {
              evidence.toggle({ kind: 'motion', organizationId: scope.organizationId, teamId: scope.teamId, motionId });
            }}
          />
        );
      }
      return (
        <div className="space-y-3">
          <OwnerDecisionCard
            decision={teamDecision}
            actionable={actionable}
            actions={teamActions}
            statusNotice={statusNotice}
          />
          {teamDecision.kind === 'SUCCESSOR_SELECTION_STALLED' && teamDecision.openingSelectionId !== null ? (
            <button
              type="button"
              onClick={() => {
                if (teamDecision.openingSelectionId !== null) {
                  evidence.toggle({
                    kind: 'teamSelection',
                    organizationId: scope.organizationId,
                    teamId: scope.teamId,
                    selectionId: teamDecision.openingSelectionId,
                  });
                }
              }}
              className={TW_BTN_SECONDARY}
            >
              {t('inbox.item.viewLastSelection')}
            </button>
          ) : null}
        </div>
      );
    }

    const orchName = item.organization.orchestrator.displayName ?? item.organization.displayName;
    const orchDecision = item.orchestratorDecision;
    return (
      <OrchestratorDecisionCard
        decision={orchDecision}
        name={orchName}
        nameOf={nameOf}
        nowMs={props.nowMs}
        actionable={actionable}
        statusNotice={statusNotice}
        onAnswer={async (resolution: OrchestratorResolution, participationId) => {
          await runResolve(
            async () =>
              (
                await callbacks.commands.resolveOrchestratorDecision(
                  item.organization.organizationId,
                  orchDecision,
                  resolution,
                  participationId,
                )
              ).decision.closedAtMs,
            t(`orchestratorGovernance.decision.resolution.${resolution}`),
          );
        }}
        onViewSelection={(selectionId) => {
          evidence.toggle({
            kind: 'orchestratorSelection',
            organizationId: item.organization.organizationId,
            selectionId,
          });
        }}
      />
    );
  };

  return (
    <article data-testid={`inbox-card-${decisionId}`} className={props.bare === true ? 'space-y-3' : `${TW_CARD} p-4 space-y-3`}>
      <InboxCardHeader
        item={item}
        decisionId={decisionId}
        openedAtMs={openedAtMs}
        nowMs={props.nowMs}
        onOpenGovernance={callbacks.onOpenGovernance}
      />
      {renderBody()}
      <OwnerInboxEvidencePanel
        openRequest={evidence.openRequest}
        loading={evidence.loading}
        error={evidence.error}
        loaded={evidence.loaded}
        nameOf={nameOf}
        nowMs={props.nowMs}
        onRetry={(req) => {
          evidence.toggle(req);
        }}
        onClose={evidence.close}
      />
    </article>
  );
}

export type InboxClientSlice = Pick<GatewayClient, 'getOrganizationMotion' | 'getOrganizationSuccessorSelection' | 'getOrchestratorSelection'>;
