import { useTranslation } from 'react-i18next';
import type { ReactElement } from 'react';
import type {
  OrganizationCollabCandidateIntent,
  OrganizationCollabCandidateScopeCapsule,
} from '../../../api/organizationCollabTypes';
import type { NativeOrganizationLedger, NativeOrganizationTeam } from '../../../api/nativeOrganizationTypes';
import type {
  ForgeActivityProjection,
  ForgeDashboardScope,
  ForgeDagCurrentFoundResult,
  ForgeDagNode,
  ForgeGoal,
  ForgeWorkspaceScope,
} from '../../../api/types';
import type { AgentProfileView } from '../../types/uiModels';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_FIELD_LABEL, TW_FOCUS_RING, TW_INPUT } from '../../../styles/twTokens';

export interface ForgeCandidateContext {
  readonly forgeScope: ForgeWorkspaceScope;
  readonly dashboardScope: ForgeDashboardScope;
  readonly activities: readonly ForgeActivityProjection[];
}

export interface VerifiedWriterLease {
  readonly writerLeaseId: string;
  readonly revision: number;
  readonly agentId: string;
}

export interface CandidateMemberOption {
  readonly profile: AgentProfileView;
  readonly label: string;
}

interface CandidateIntentSummaryListProps {
  readonly candidates: readonly OrganizationCollabCandidateIntent[];
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
  readonly busy: boolean;
  readonly onRemove: (teamId: string) => void;
}

export function CandidateIntentSummaryList({
  candidates,
  ledger,
  profiles,
  busy,
  onRemove,
}: CandidateIntentSummaryListProps): ReactElement | null {
  const { t } = useTranslation();
  if (candidates.length === 0) return null;
  return (
    <ul className="space-y-2" data-testid="org-collab-candidate-list">
      {candidates.map((candidate) => {
        const entry = ledger.teams.find((team) => team.team.teamId === candidate.teamId);
        const profile = profiles.find((item) => item.profileId === candidate.memberProfileId);
        const member = entry?.members.find((item) => item.profileId === candidate.memberProfileId);
        const teamName = entry?.team.name ?? candidate.teamId;
        const memberName = member?.displayName ?? profile?.displayName ?? candidate.memberProfileId;
        return (
          <li
            key={candidate.teamId}
            data-testid={`org-collab-candidate-${candidate.teamId}`}
            className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] p-2.5"
          >
            <div className="min-w-0 space-y-1 text-xs">
              <p className="font-medium text-[var(--foreground)]">{teamName} · {memberName}</p>
              <p className="text-[var(--muted-foreground)]">
                {t('organization.collab.candidateTargetPreview', {
                  activityId: candidate.activityId,
                  goalId: candidate.goalId,
                  nodeId: candidate.nodeId,
                  dagRevision: candidate.dagRevision,
                  goalRevision: candidate.expectedGoalRevision,
                  nodeRevision: candidate.expectedNodeRevision,
                })}
              </p>
              <p className="text-[var(--muted-foreground)]">
                {t('organization.collab.candidateScopePreview', {
                  repositories: candidate.scopedSource.repositories.length,
                  paths: candidate.allowedPaths.length,
                  leaseId: candidate.writerLeaseId,
                  leaseRevision: candidate.expectedWriterLeaseRevision,
                })}
              </p>
              <details className="text-[11px] text-[var(--muted-foreground)]">
                <summary className={`${TW_FOCUS_RING} cursor-pointer text-[var(--foreground)]`}>
                  {t('organization.collab.candidateSourceDetails')}
                </summary>
                {candidate.scopedSource.repositories.map((repository) => (
                  <div key={`${repository.root}:${repository.expectedHeadCommitOid}`} className="mt-1 space-y-0.5 break-all">
                    <p>{repository.root} · {repository.expectedHeadCommitOid}</p>
                    <p>
                      {repository.untrackedPaths !== undefined && repository.untrackedPaths.length > 0
                        ? t('organization.collab.candidateUntrackedPathsPreview', {
                            paths: repository.untrackedPaths.join(', '),
                          })
                        : t('organization.collab.candidateNoUntracked')}
                    </p>
                  </div>
                ))}
                <p className="mt-1 break-words">
                  {t('organization.collab.candidateAllowedPathsPreview', {
                    paths: candidate.allowedPaths.join(', '),
                  })}
                </p>
              </details>
            </div>
            <button
              type="button"
              data-testid={`org-collab-candidate-remove-${candidate.teamId}`}
              disabled={busy}
              onClick={() => onRemove(candidate.teamId)}
              className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING}`}
            >
              {t('organization.collab.candidateRemove')}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function CandidateIntentGuidance(): ReactElement {
  const { t } = useTranslation();
  return (
    <details className="text-xs text-[var(--muted-foreground)]">
      <summary className={`${TW_FOCUS_RING} cursor-pointer text-[var(--foreground)]`}>
        {t('organization.collab.candidateGuideTitle')}
      </summary>
      <p className="mt-2 leading-relaxed">{t('organization.collab.candidateGuideBody')}</p>
      <pre className="mt-2 overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--card)] p-2 font-mono text-[11px] leading-relaxed text-[var(--foreground)]">
        {t('organization.collab.candidateGuideExample')}
      </pre>
    </details>
  );
}

interface CandidateForgeTargetFieldsProps {
  readonly teams: readonly NativeOrganizationTeam[];
  readonly memberOptions: readonly CandidateMemberOption[];
  readonly context: ForgeCandidateContext | null;
  readonly contextState: 'idle' | 'loading' | 'error';
  readonly activities: readonly ForgeActivityProjection[];
  readonly goals: readonly ForgeGoal[];
  readonly dag: ForgeDagCurrentFoundResult | null;
  readonly activeNodes: readonly ForgeDagNode[];
  readonly selectedTeamId: string;
  readonly selectedProfileId: string;
  readonly selectedActivityId: string;
  readonly selectedGoalId: string;
  readonly selectedNodeId: string;
  readonly goalsLoading: boolean;
  readonly dagLoading: boolean;
  readonly busy: boolean;
  readonly onRetry: () => void;
  readonly onTeamChange: (teamId: string) => void;
  readonly onProfileChange: (profileId: string) => void;
  readonly onActivityChange: (activityId: string) => void;
  readonly onGoalChange: (goalId: string) => void;
  readonly onNodeChange: (nodeId: string) => void;
}

function CandidateForgeTargetFields(props: CandidateForgeTargetFieldsProps): ReactElement {
  const { t } = useTranslation();
  const selectedGoal = props.goals.find((goal) => goal.goalId === props.selectedGoalId);
  const staleGoal =
    props.dag !== null &&
    selectedGoal !== undefined &&
    props.dag.base_goal_revision !== selectedGoal.revision;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="space-y-1.5">
          <span className={TW_FIELD_LABEL}>{t('organization.collab.candidateTeam')}</span>
          <select
            data-testid="org-collab-candidate-team"
            value={props.selectedTeamId}
            disabled={props.busy || props.contextState === 'loading' || props.teams.length === 0}
            onChange={(event) => props.onTeamChange(event.target.value)}
            className={`${TW_INPUT} ${TW_FOCUS_RING}`}
          >
            <option value="">{t('organization.collab.candidateSelectTeam')}</option>
            {props.teams.map((entry) => (
              <option key={entry.team.teamId} value={entry.team.teamId}>{entry.team.name}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1.5">
          <span className={TW_FIELD_LABEL}>{t('organization.collab.candidateMember')}</span>
          <select
            data-testid="org-collab-candidate-member"
            value={props.selectedProfileId}
            disabled={props.busy || props.selectedTeamId.length === 0}
            onChange={(event) => props.onProfileChange(event.target.value)}
            className={`${TW_INPUT} ${TW_FOCUS_RING}`}
          >
            <option value="">{t('organization.collab.candidateSelectMember')}</option>
            {props.memberOptions.map(({ profile, label }) => (
<option key={profile.profileId} value={profile.profileId}>{label}</option>
            ))}
          </select>
        </label>
      </div>
      {props.contextState === 'loading' ? (
        <p role="status" className="text-xs text-[var(--muted-foreground)]">
          {t('organization.collab.candidateLoadingForge')}
        </p>
      ) : null}
      {props.contextState === 'error' ? (
        <div className="flex flex-wrap items-center justify-between gap-2" role="alert">
          <p className="text-xs text-[var(--error)]">{t('organization.collab.candidateForgeUnavailable')}</p>
          <button type="button" disabled={props.busy} onClick={props.onRetry} className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING}`}>
            {t('organization.collab.candidateRetryForge')}
          </button>
        </div>
      ) : null}
      {props.context !== null ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="space-y-1.5">
            <span className={TW_FIELD_LABEL}>{t('organization.collab.candidateActivity')}</span>
            <select
              data-testid="org-collab-candidate-activity"
              value={props.selectedActivityId}
              disabled={props.busy}
              onChange={(event) => props.onActivityChange(event.target.value)}
              className={`${TW_INPUT} ${TW_FOCUS_RING}`}
            >
              <option value="">{t('organization.collab.candidateSelectActivity')}</option>
              {props.activities.map((activity) => (
                <option key={activity.activity_id} value={activity.activity_id}>
                  {activity.activity_id.slice(0, 8)} · {activity.liveness} · r{activity.revision}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1.5">
            <span className={TW_FIELD_LABEL}>{t('organization.collab.candidateGoal')}</span>
            <select
              data-testid="org-collab-candidate-goal"
              value={props.selectedGoalId}
              disabled={props.busy || props.selectedActivityId.length === 0 || props.goalsLoading}
              onChange={(event) => props.onGoalChange(event.target.value)}
              className={`${TW_INPUT} ${TW_FOCUS_RING}`}
            >
              <option value="">{t('organization.collab.candidateSelectGoal')}</option>
              {props.goals.map((goal) => (
                <option key={goal.goalId} value={goal.goalId}>{goal.objective} · r{goal.revision}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1.5">
            <span className={TW_FIELD_LABEL}>{t('organization.collab.candidateNode')}</span>
            <select
              data-testid="org-collab-candidate-node"
              value={props.selectedNodeId}
              disabled={props.busy || props.dagLoading || props.activeNodes.length === 0}
              onChange={(event) => props.onNodeChange(event.target.value)}
              className={`${TW_INPUT} ${TW_FOCUS_RING}`}
            >
              <option value="">{t('organization.collab.candidateSelectNode')}</option>
              {props.activeNodes.map((node) => (
                <option key={node.node_id} value={node.node_id}>{node.title} · r{node.revision}</option>
              ))}
            </select>
          </label>
        </div>
      ) : null}
      {props.goalsLoading || props.dagLoading ? (
        <p role="status" className="text-xs text-[var(--muted-foreground)]">
          {t('organization.collab.candidateLoadingTarget')}
        </p>
      ) : null}
      {staleGoal ? (
        <p role="alert" className="text-xs text-[var(--warning)]">
          {t('organization.collab.candidateTargetChanged')}
        </p>
      ) : null}
    </div>
  );
}

interface CandidateLeaseFieldsProps {
  readonly leaseId: string;
  readonly revision: string;
  readonly verifiedLease: VerifiedWriterLease | null;
  readonly loading: boolean;
  readonly failed: boolean;
  readonly canVerify: boolean;
  readonly busy: boolean;
  readonly onLeaseIdChange: (value: string) => void;
  readonly onRevisionChange: (value: string) => void;
  readonly onVerify: () => void;
}

function CandidateLeaseFields(props: CandidateLeaseFieldsProps): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_8rem_auto]">
        <label className="space-y-1.5">
          <span className={TW_FIELD_LABEL}>{t('organization.collab.candidateLeaseId')}</span>
          <input
            data-testid="org-collab-candidate-lease-id"
            value={props.leaseId}
            maxLength={36}
            disabled={props.busy}
            onChange={(event) => props.onLeaseIdChange(event.target.value)}
            className={`${TW_INPUT} ${TW_FOCUS_RING} font-mono`}
          />
        </label>
        <label className="space-y-1.5">
          <span className={TW_FIELD_LABEL}>{t('organization.collab.candidateLeaseRevision')}</span>
          <input
            data-testid="org-collab-candidate-lease-revision"
            inputMode="numeric"
            value={props.revision}
            maxLength={10}
            disabled={props.busy}
            onChange={(event) => props.onRevisionChange(event.target.value)}
            className={`${TW_INPUT} ${TW_FOCUS_RING} font-mono`}
          />
        </label>
        <button
          type="button"
          data-testid="org-collab-candidate-lease-verify"
          disabled={props.busy || props.loading || !props.canVerify}
          onClick={props.onVerify}
          className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} self-end`}
        >
          {props.loading
            ? t('organization.collab.candidateVerifyingLease')
            : t('organization.collab.candidateVerifyLease')}
        </button>
      </div>
      {props.verifiedLease !== null ? (
        <p role="status" data-testid="org-collab-candidate-lease-verified" className="text-xs text-[var(--success)]">
          {t('organization.collab.candidateLeaseVerified', {
            revision: props.verifiedLease.revision,
            agentId: props.verifiedLease.agentId,
          })}
        </p>
) : props.failed ? (
<p role="alert" data-testid="org-collab-candidate-lease-error" className="text-xs text-[var(--error)]">
          {t('organization.collab.candidateLeaseRejected')}
        </p>
      ) : null}
    </div>
  );
}

interface CandidateCapsuleFieldsProps {
  readonly text: string;
  readonly capsule: OrganizationCollabCandidateScopeCapsule | null;
  readonly error: boolean;
readonly missingAgentContext: boolean;
readonly leaseMismatch: boolean;
  readonly busy: boolean;
  readonly onChange: (value: string) => void;
}

function CandidateCapsuleFields(props: CandidateCapsuleFieldsProps): ReactElement {
  const { t } = useTranslation();
  return (
    <>
      <label className="block space-y-1.5">
        <span className={TW_FIELD_LABEL}>{t('organization.collab.candidateCapsule')}</span>
        <textarea
          data-testid="org-collab-candidate-capsule"
          rows={4}
          value={props.text}
          disabled={props.busy}
          onChange={(event) => props.onChange(event.target.value)}
          placeholder={t('organization.collab.candidateCapsulePlaceholder')}
          className={`${TW_INPUT} ${TW_FOCUS_RING} resize-y font-mono text-[11px]`}
        />
      </label>
{props.missingAgentContext ? (
<p role="alert" data-testid="org-collab-candidate-capsule-error" className="text-xs text-[var(--error)]">
{t('organization.collab.candidateAgentContextMissing')}
</p>
) : props.leaseMismatch ? (
<p role="alert" data-testid="org-collab-candidate-capsule-error" className="text-xs text-[var(--error)]">
{t('organization.collab.candidateLeaseAgentMismatch')}
</p>
) : props.error ? (
<p role="alert" data-testid="org-collab-candidate-capsule-error" className="text-xs text-[var(--error)]">
{t('organization.collab.candidateCapsuleInvalid')}
</p>
) : null}
      {props.capsule !== null ? (
        <div data-testid="org-collab-candidate-capsule-preview" className="space-y-1 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
          <p className="text-xs font-semibold text-[var(--foreground)]">
            {t('organization.collab.candidateCapsulePreview')}
          </p>
<p className="break-all text-[11px] text-[var(--muted-foreground)]">
{t('organization.collab.candidateAgentContextPreview', {
agentId: props.capsule.agentId,
revision: props.capsule.expectedAgentRevision,
})}
</p>
          {props.capsule.scopedSource.repositories.map((repository) => (
            <p key={`${repository.root}:${repository.expectedHeadCommitOid}`} className="break-all text-[11px] text-[var(--muted-foreground)]">
              {repository.root} · {repository.expectedHeadCommitOid} · {t('organization.collab.candidateUntrackedCount', { count: repository.untrackedPaths?.length ?? 0 })}
            </p>
          ))}
          <p className="break-words text-[11px] text-[var(--muted-foreground)]">
            {t('organization.collab.candidateAllowedPathsPreview', { paths: props.capsule.allowedPaths.join(', ') })}
          </p>
        </div>
      ) : null}
    </>
  );
}

interface CandidateIntentEditorProps {
  readonly selectedTeams: readonly NativeOrganizationTeam[];
  readonly memberOptions: readonly CandidateMemberOption[];
  readonly context: ForgeCandidateContext | null;
  readonly contextState: 'idle' | 'loading' | 'error';
  readonly activities: readonly ForgeActivityProjection[];
  readonly goals: readonly ForgeGoal[];
  readonly dag: ForgeDagCurrentFoundResult | null;
  readonly activeNodes: readonly ForgeDagNode[];
  readonly selectedTeamId: string;
  readonly selectedProfileId: string;
  readonly selectedActivityId: string;
  readonly selectedGoalId: string;
  readonly selectedNodeId: string;
  readonly goalsLoading: boolean;
  readonly dagLoading: boolean;
  readonly leaseId: string;
  readonly leaseRevision: string;
  readonly lease: VerifiedWriterLease | null;
  readonly leaseLoading: boolean;
  readonly leaseFailed: boolean;
  readonly capsuleText: string;
  readonly capsule: OrganizationCollabCandidateScopeCapsule | null;
  readonly capsuleError: boolean;
readonly capsuleMissingAgentContext: boolean;
readonly capsuleLeaseMismatch: boolean;
  readonly canVerifyLease: boolean;
  readonly canAdd: boolean;
  readonly busy: boolean;
  readonly onRetryForge: () => void;
  readonly onTeamChange: (value: string) => void;
  readonly onProfileChange: (value: string) => void;
  readonly onActivityChange: (value: string) => void;
  readonly onGoalChange: (value: string) => void;
  readonly onNodeChange: (value: string) => void;
  readonly onLeaseIdChange: (value: string) => void;
  readonly onLeaseRevisionChange: (value: string) => void;
  readonly onVerifyLease: () => void;
  readonly onCapsuleChange: (value: string) => void;
  readonly onAdd: () => void;
}

export function CandidateIntentEditor(props: CandidateIntentEditorProps): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="space-y-3 border-t border-[var(--border)] pt-3">
      <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
        {t('organization.collab.candidateIntro')}
      </p>
      <CandidateIntentGuidance />
      {props.selectedTeams.length === 0 ? (
        <p className="text-xs text-[var(--muted-foreground)]">{t('organization.collab.candidateNoTeams')}</p>
      ) : (
        <div className="space-y-3">
          <CandidateForgeTargetFields
            teams={props.selectedTeams}
            memberOptions={props.memberOptions}
            context={props.context}
            contextState={props.contextState}
            activities={props.activities}
            goals={props.goals}
            dag={props.dag}
            activeNodes={props.activeNodes}
            selectedTeamId={props.selectedTeamId}
            selectedProfileId={props.selectedProfileId}
            selectedActivityId={props.selectedActivityId}
            selectedGoalId={props.selectedGoalId}
            selectedNodeId={props.selectedNodeId}
            goalsLoading={props.goalsLoading}
            dagLoading={props.dagLoading}
            busy={props.busy}
            onRetry={props.onRetryForge}
            onTeamChange={props.onTeamChange}
            onProfileChange={props.onProfileChange}
            onActivityChange={props.onActivityChange}
            onGoalChange={props.onGoalChange}
            onNodeChange={props.onNodeChange}
          />
          <CandidateLeaseFields
            leaseId={props.leaseId}
            revision={props.leaseRevision}
            verifiedLease={props.lease}
            loading={props.leaseLoading}
            failed={props.leaseFailed}
            canVerify={props.canVerifyLease}
            busy={props.busy}
            onLeaseIdChange={props.onLeaseIdChange}
            onRevisionChange={props.onLeaseRevisionChange}
            onVerify={props.onVerifyLease}
          />
          <CandidateCapsuleFields
            text={props.capsuleText}
            capsule={props.capsule}
            error={props.capsuleError}
        missingAgentContext={props.capsuleMissingAgentContext}
        leaseMismatch={props.capsuleLeaseMismatch}
            busy={props.busy}
            onChange={props.onCapsuleChange}
          />
          <div className="flex justify-end">
            <button
              type="button"
              data-testid="org-collab-candidate-add"
              disabled={props.busy || !props.canAdd}
              onClick={props.onAdd}
              className={`${TW_BTN_PRIMARY} ${TW_FOCUS_RING}`}
            >
              {t('organization.collab.candidateAdd')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
