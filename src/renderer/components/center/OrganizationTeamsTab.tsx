import { useState, type ReactElement, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  DagRunLaunchAcceptance,
  OrganizationLedgerSnapshot,
  OrganizationTeamLedgerView,
  OrganizationTeamMemberView,
  ScheduledJobItem,
} from '../../api/types';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_CARD } from '../../styles/twTokens';
import {
  CloseIcon,
  DiscussionIcon,
  GitBranchIcon,
  OrganizationHierarchyIcon,
  PlayIcon,
  PlusIcon,
} from '../icons/MonolineIcons';
import type { AgentProfileView } from '../types/uiModels';
import {
  MAX_TEAM_MEMBERS_CAP,
  formatClock,
  leadershipStateTone,
  type BadgeTone,
} from './organizationLedgerUi';
import {
  resolveTeamExecutionRoleMapping,
  type TeamExecutionRoleMapping,
  type TeamLaunchDagRequest,
} from './organizationTeamExecution';
import { AcceptanceCriteriaEditor } from './AcceptanceCriteriaEditor';
import {
  EMPTY_ACCEPTANCE_CRITERIA_DRAFT,
  draftLaunchAcceptance,
  evaluateAcceptanceDraft,
} from './acceptanceCriteriaDraft';
import { OrganizationWorkCreditSummary } from './OrganizationWorkCreditSummary';
import { TeamSchedulesStrip } from './TeamSchedulesStrip';

type RunAction = (key: string, action: () => void | Promise<void>) => Promise<void>;

export interface OrganizationTeamsTabProps {
  readonly ledger: OrganizationLedgerSnapshot;
  readonly profiles: readonly AgentProfileView[];
  readonly workspaceScopeAvailable: boolean;
  readonly busyKey: string | null;
  readonly mutationsLocked: boolean;
  readonly run: RunAction;
  readonly onRetireTeam: (teamId: string, expectedTeamRevision: number) => void | Promise<void>;
  readonly onInspectTeamLeadership: (teamId: string) => void;
  readonly onOpenBuilder: () => void;
  readonly onLaunchTeamDag?: ((request: TeamLaunchDagRequest) => void | Promise<void>) | undefined;
  readonly onStartTeamDiscussion?: ((entry: OrganizationTeamLedgerView) => void) | undefined;
  readonly schedules?: readonly ScheduledJobItem[] | undefined;
  readonly onOpenTeamSchedule?: ((teamId: string) => void) | undefined;
}

function StatusBadge({
  children,
  tone = 'neutral',
}: {
  readonly children: string;
  readonly tone?: BadgeTone;
}): ReactElement {
  const toneClass = {
    neutral: 'bg-[var(--secondary)] text-[var(--muted-foreground)]',
    success: 'bg-[var(--success-soft)] text-[var(--success)]',
    warning: 'bg-[var(--warning-soft)] text-[var(--warning)]',
    error: 'bg-[var(--error-soft)] text-[var(--error)]',
    link: 'bg-[var(--link-soft)] text-[var(--link)]',
  }[tone];
  return (
    <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium shrink-0 ${toneClass}`}>
      {children}
    </span>
  );
}

function TreeConnector(): ReactElement {
  return <div className="mx-auto w-px h-4 bg-[var(--border)]" aria-hidden="true" />;
}

function MemberRow({
  member,
  isLeader,
}: {
  readonly member: OrganizationTeamMemberView;
  readonly isLeader: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const isActive = member.leftAtMs === null && member.state.toLowerCase() === 'active';
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-3 py-2">
      <span className="text-xs font-semibold text-[var(--foreground)]">{member.displayName}</span>
      {member.role !== null && member.role.trim().length > 0 ? (
        <span className="px-1.5 py-0.5 rounded-lg bg-[var(--sidebar)] border border-[var(--card-border)] text-[11px] text-[var(--muted-foreground)]">
          {member.role}
        </span>
      ) : null}
      {isLeader ? <StatusBadge tone="link">{t('organization.member.electedLeader')}</StatusBadge> : null}
      {member.preferredModel !== null ? (
        <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
          {member.preferredModel}
        </span>
      ) : null}
      <span className="ml-auto flex items-center gap-2 font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
        <span>{`rev ${String(member.revision)}`}</span>
        <span>{formatClock(member.joinedAtMs)}</span>
        <StatusBadge tone={isActive ? 'success' : 'neutral'}>{member.state}</StatusBadge>
      </span>
    </li>
  );
}

function TeamExecutionRoleMappingStrip({
  teamId,
  mapping,
}: {
  readonly teamId: string;
  readonly mapping: TeamExecutionRoleMapping;
}): ReactElement {
  const { t } = useTranslation();
  const coordinatorLabel =
    mapping.coordinatorSource === 'team'
      ? t('organization.team.roleCoordinatorTeamLeader', {
          name: mapping.coordinatorName ?? '',
        })
      : mapping.coordinatorSource === 'workspace'
        ? t('organization.team.roleCoordinatorWorkspaceLeader', {
            name: mapping.coordinatorName ?? '',
          })
        : t('organization.team.roleCoordinatorMissing');
  const workerNames = mapping.workers
    .slice(0, 3)
    .map((member) => member.displayName)
    .join(', ');
  const workersLabel =
    mapping.workers.length > 0
      ? t('organization.team.roleWorkersSummary', {
          count: mapping.workers.length,
          names:
            mapping.workers.length > 3
              ? `${workerNames} +${String(mapping.workers.length - 3)}`
              : workerNames,
        })
      : t('organization.team.roleWorkersEmpty');
  const verifierLabel =
    mapping.verifierName !== null
      ? t('organization.team.roleVerifierExternal', { name: mapping.verifierName })
      : t('organization.team.roleVerifierAuto');

  return (
    <div
      data-testid={`org-team-role-mapping-${teamId}`}
      className="rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-3.5 py-2.5 space-y-2"
    >
      <div className="text-[11px] font-semibold text-[var(--muted-foreground)]">
        {t('organization.team.roleMappingTitle')}
      </div>
      <dl className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
        <div className="rounded-lg bg-[var(--sidebar)] px-2.5 py-1.5 min-w-0">
          <dt className="font-mono text-[11px] text-[var(--link)] font-semibold">
            {t('organization.team.roleCoordinator')}
          </dt>
          <dd className="text-xs font-medium text-[var(--foreground)] truncate">
            {coordinatorLabel}
          </dd>
        </div>
        <div className="rounded-lg bg-[var(--sidebar)] px-2.5 py-1.5 min-w-0">
          <dt className="font-mono text-[11px] text-[var(--foreground)] font-semibold">
            {t('organization.team.roleWorkers')}
          </dt>
          <dd className="text-xs font-medium text-[var(--foreground)] truncate">
            {workersLabel}
          </dd>
        </div>
        <div className="rounded-lg bg-[var(--sidebar)] px-2.5 py-1.5 min-w-0">
          <dt className="font-mono text-[11px] text-[var(--success)] font-semibold">
            {t('organization.team.roleVerifier')}
          </dt>
          <dd className="text-xs font-medium text-[var(--foreground)] truncate">
            {verifierLabel}
          </dd>
        </div>
      </dl>
    </div>
  );
}

function TeamInlineDagPromptForm({
  teamId,
  teamName,
  defaultPrompt,
  busy,
  onSubmit,
  onCancel,
}: {
  readonly teamId: string;
  readonly teamName: string;
  readonly defaultPrompt: string;
  readonly busy: boolean;
  readonly onSubmit: (prompt: string, launchAcceptance: DagRunLaunchAcceptance | undefined) => void;
  readonly onCancel: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const [prompt, setPrompt] = useState(defaultPrompt);
  const [acceptanceDraft, setAcceptanceDraft] = useState(EMPTY_ACCEPTANCE_CRITERIA_DRAFT);
  const acceptanceResolution = evaluateAcceptanceDraft(acceptanceDraft).resolution;
  const trimmed = prompt.trim();
  const submitBlocked = busy || trimmed.length === 0 || acceptanceResolution.kind === 'invalid';

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (submitBlocked) return;
    onSubmit(trimmed, draftLaunchAcceptance(acceptanceResolution));
  };

  return (
    <form
      data-testid={`org-team-dag-launcher-${teamId}`}
      onSubmit={handleSubmit}
      className="rounded-xl border border-[var(--link)]/35 bg-[var(--sidebar)] p-3.5 space-y-2.5"
    >
      <label
        htmlFor={`org-team-dag-prompt-${teamId}`}
        className="block text-xs font-semibold text-[var(--foreground)]"
      >
        {t('organization.team.launchDagPromptLabel', { name: teamName })}
      </label>
      <textarea
        id={`org-team-dag-prompt-${teamId}`}
        data-testid={`org-team-dag-prompt-${teamId}`}
        rows={3}
        value={prompt}
        disabled={busy}
        onChange={(event) => {
          setPrompt(event.target.value);
        }}
        placeholder={t('organization.team.launchDagPromptPlaceholder')}
        className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none"
      />
      <AcceptanceCriteriaEditor
        draft={acceptanceDraft}
        onChange={setAcceptanceDraft}
        disabled={busy}
        testIdPrefix={`org-team-acceptance-${teamId}`}
      />
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className={TW_BTN_SECONDARY}
        >
          <span>{t('organization.team.launchDagCancel')}</span>
        </button>
        <button
          type="submit"
          data-testid={`org-team-dag-submit-${teamId}`}
          disabled={submitBlocked}
          className={TW_BTN_PRIMARY}
        >
          <GitBranchIcon className="w-3.5 h-3.5" />
          <span>{t('organization.team.launchDagSubmit')}</span>
        </button>
      </div>
    </form>
  );
}

type LaunchDagDisabledKey =
  | 'organization.team.launchDagNeedsScope'
  | 'organization.team.launchDagNeedsMembers'
  | 'organization.team.launchDagNeedsLeader';

function resolveLaunchDagDisabledReasonKey(params: {
  readonly workspaceScopeAvailable: boolean;
  readonly activeMemberCount: number;
  readonly hasConfirmedLeader: boolean;
}): LaunchDagDisabledKey | undefined {
  if (!params.workspaceScopeAvailable) {
    return 'organization.team.launchDagNeedsScope';
  }
  if (params.activeMemberCount === 0) {
    return 'organization.team.launchDagNeedsMembers';
  }
  if (!params.hasConfirmedLeader) {
    return 'organization.team.launchDagNeedsLeader';
  }
  return undefined;
}

function TeamCardActionButtons({
  entry,
  roleMapping,
  workspaceScopeAvailable,
  busyKey,
  mutationsLocked,
  run,
  onToggleDagPrompt,
  onStartTeamDiscussion,
  onInspectTeamLeadership,
  onRetireTeam,
  hasLaunchDagHandler,
}: {
  readonly entry: OrganizationTeamLedgerView;
  readonly roleMapping: TeamExecutionRoleMapping;
  readonly workspaceScopeAvailable: boolean;
  readonly busyKey: string | null;
  readonly mutationsLocked: boolean;
  readonly run: RunAction;
  readonly onToggleDagPrompt: () => void;
  readonly onStartTeamDiscussion: OrganizationTeamsTabProps['onStartTeamDiscussion'];
  readonly onInspectTeamLeadership: (teamId: string) => void;
  readonly onRetireTeam: (teamId: string, expectedTeamRevision: number) => void | Promise<void>;
  readonly hasLaunchDagHandler: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const { team, activeMembers } = entry;
  const isRetired = team.state.toLowerCase() === 'retired';
  const retireKey = `retire:${team.teamId}`;
  const launchDagKey = `launch-dag:${team.teamId}`;
  const retireDisabled =
    isRetired || !workspaceScopeAvailable || mutationsLocked || busyKey === retireKey;
  const launchDagReasonKey = resolveLaunchDagDisabledReasonKey({
    workspaceScopeAvailable,
    activeMemberCount: activeMembers.length,
    hasConfirmedLeader: roleMapping.hasConfirmedLeader,
  });
  const launchDagDisabled =
    isRetired ||
    mutationsLocked ||
    busyKey === launchDagKey ||
    !roleMapping.canLaunchDag ||
    !workspaceScopeAvailable ||
    !hasLaunchDagHandler;
  const startDiscussionDisabled =
    isRetired || !roleMapping.canStartDiscussion || onStartTeamDiscussion === undefined;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {!isRetired ? (
        <>
          <button
            type="button"
            data-testid={`org-launch-team-dag-${team.teamId}`}
            disabled={launchDagDisabled}
            title={launchDagReasonKey !== undefined ? t(launchDagReasonKey) : undefined}
            onClick={onToggleDagPrompt}
            className={TW_BTN_PRIMARY}
          >
            <GitBranchIcon className="w-3.5 h-3.5" />
            <span>{t('organization.team.launchDag')}</span>
          </button>
          <button
            type="button"
            data-testid={`org-start-team-discussion-${team.teamId}`}
            disabled={startDiscussionDisabled}
            title={
              activeMembers.length === 0
                ? t('organization.team.startDiscussionNeedsMembers')
                : undefined
            }
            onClick={() => {
              onStartTeamDiscussion?.(entry);
            }}
            className={TW_BTN_SECONDARY}
          >
            <DiscussionIcon className="w-3.5 h-3.5" />
            <span>{t('organization.team.startDiscussion')}</span>
          </button>
        </>
      ) : null}
      <button
        type="button"
        onClick={() => {
          onInspectTeamLeadership(team.teamId);
        }}
        className={TW_BTN_SECONDARY}
      >
        <PlayIcon className="w-3 h-3" />
        <span>{t('organization.team.inspectLeadership')}</span>
      </button>
      <button
        type="button"
        disabled={retireDisabled}
        title={!workspaceScopeAvailable ? t('organization.team.retireNeedsScope') : undefined}
        aria-label={t('organization.team.retireAria', { name: team.name })}
        onClick={() => {
          void run(retireKey, () => onRetireTeam(team.teamId, team.revision));
        }}
        className={TW_BTN_SECONDARY}
      >
        <CloseIcon className="w-3 h-3" />
        <span>{t('organization.team.retire')}</span>
      </button>
    </div>
  );
}

function TeamLedgerCard({
  entry,
  ledger,
  orchestratorLabel,
  profiles,
  workspaceScopeAvailable,
  busyKey,
  mutationsLocked,
  run,
  onRetireTeam,
  onInspectTeamLeadership,
  onLaunchTeamDag,
  onStartTeamDiscussion,
  schedules,
  onOpenTeamSchedule,
}: {
  readonly entry: OrganizationTeamLedgerView;
  readonly ledger: OrganizationLedgerSnapshot;
  readonly orchestratorLabel: string;
  readonly profiles: readonly AgentProfileView[];
  readonly workspaceScopeAvailable: boolean;
  readonly busyKey: string | null;
  readonly mutationsLocked: boolean;
  readonly run: RunAction;
  readonly onRetireTeam: (teamId: string, expectedTeamRevision: number) => void | Promise<void>;
  readonly onInspectTeamLeadership: (teamId: string) => void;
  readonly onLaunchTeamDag: OrganizationTeamsTabProps['onLaunchTeamDag'];
  readonly onStartTeamDiscussion: OrganizationTeamsTabProps['onStartTeamDiscussion'];
  readonly schedules: OrganizationTeamsTabProps['schedules'];
  readonly onOpenTeamSchedule: OrganizationTeamsTabProps['onOpenTeamSchedule'];
}): ReactElement {
  const { t } = useTranslation();
  const [dagPromptOpen, setDagPromptOpen] = useState(false);
  const { team, members, activeMembers, leadership, workCredits } = entry;
  const launchDagKey = `launch-dag:${team.teamId}`;
  const isRetired = team.state.toLowerCase() === 'retired';
  const roleMapping = resolveTeamExecutionRoleMapping({ entry, ledger, profiles });
  const leaderParticipationId = leadership?.leaderParticipationId ?? null;
  const leadershipState = leadership?.state ?? 'leaderless';

  return (
    <article
      aria-label={t('organization.team.aria', { name: team.name })}
      className={`${TW_CARD} p-5 space-y-4`}
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-[var(--foreground)] truncate">{team.name}</h3>
            <StatusBadge tone={isRetired ? 'neutral' : 'success'}>{team.state}</StatusBadge>
            <StatusBadge tone="neutral">{`rev ${String(team.revision)}`}</StatusBadge>
            <StatusBadge
              tone={activeMembers.length >= MAX_TEAM_MEMBERS_CAP ? 'warning' : 'neutral'}
            >
              {t('organization.team.capacity', {
                current: activeMembers.length,
                max: MAX_TEAM_MEMBERS_CAP,
              })}
            </StatusBadge>
            <StatusBadge tone={leadershipStateTone(leadershipState)}>{leadershipState}</StatusBadge>
          </div>
          {team.purpose.length > 0 ? (
            <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{team.purpose}</p>
          ) : null}
        </div>
        <TeamCardActionButtons
          entry={entry}
          roleMapping={roleMapping}
          workspaceScopeAvailable={workspaceScopeAvailable}
          busyKey={busyKey}
          mutationsLocked={mutationsLocked}
          run={run}
          hasLaunchDagHandler={onLaunchTeamDag !== undefined}
          onToggleDagPrompt={() => {
            setDagPromptOpen((prev) => !prev);
          }}
          onStartTeamDiscussion={onStartTeamDiscussion}
          onInspectTeamLeadership={onInspectTeamLeadership}
          onRetireTeam={onRetireTeam}
        />
      </header>

      {!isRetired && dagPromptOpen && onLaunchTeamDag !== undefined ? (
        <TeamInlineDagPromptForm
          teamId={team.teamId}
          teamName={team.name}
          defaultPrompt={team.purpose}
          busy={busyKey === launchDagKey}
          onCancel={() => {
            setDagPromptOpen(false);
          }}
          onSubmit={(prompt, launchAcceptance) => {
            void run(launchDagKey, async () => {
              await onLaunchTeamDag({
                teamId: team.teamId,
                teamName: team.name,
                prompt,
                activeMemberCount: activeMembers.length,
                ...(launchAcceptance !== undefined ? { launchAcceptance } : {}),
              });
              setDagPromptOpen(false);
            });
          }}
        />
      ) : null}

      {!isRetired ? (
        <TeamExecutionRoleMappingStrip teamId={team.teamId} mapping={roleMapping} />
      ) : null}

      <TeamSchedulesStrip
        teamId={team.teamId}
        isRetired={isRetired}
        schedules={schedules}
        onOpenTeamSchedule={onOpenTeamSchedule}
      />

      <div className="rounded-xl bg-[var(--sidebar)] p-4">
        <div className="mx-auto max-w-md rounded-xl border border-[var(--foreground)] bg-[var(--card)] px-4 py-2.5 text-center">
          <div className="text-[11px] text-[var(--muted-foreground)]">
            {t('organization.team.orchestrationAgent')}
          </div>
          <div className="text-xs font-semibold text-[var(--foreground)]">{orchestratorLabel}</div>
        </div>
        <TreeConnector />
        <div className="mx-auto max-w-md rounded-xl border border-[var(--link)]/40 bg-[var(--link-soft)] px-4 py-2.5 text-center">
          <div className="text-[11px] text-[var(--muted-foreground)]">
            {t('organization.team.electedLeader')}
          </div>
          <div className="text-xs font-semibold text-[var(--foreground)]">
            {leadership?.leaderDisplayName ?? t('organization.team.awaitingElection')}
          </div>
          {leadership !== null ? (
            <div className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
              {`${leadership.state} · rev ${String(leadership.leadershipRevision)}`}
            </div>
          ) : null}
        </div>
        <TreeConnector />
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-[var(--muted-foreground)]">
            {t('organization.team.workers', { n: activeMembers.length })}
          </div>
          {members.length === 0 ? (
            <p className="text-xs text-[var(--muted-foreground)]">{t('organization.team.noWorkers')}</p>
          ) : (
            <ul className="space-y-1.5">
              {members.map((member) => (
                <MemberRow
                  key={member.participationId}
                  member={member}
                  isLeader={
                    leaderParticipationId !== null &&
                    member.participationId === leaderParticipationId
                  }
                />
              ))}
            </ul>
          )}
        </div>
      </div>

      {workCredits !== null ? (
        <OrganizationWorkCreditSummary
          snapshot={workCredits}
          profiles={profiles}
          title={t('organization.workCredit.teamTitle', { name: team.name })}
          compact
          testId={`org-team-work-credit-${team.teamId}`}
        />
      ) : null}
    </article>
  );
}

export function OrganizationTeamsTab({
  ledger,
  profiles,
  workspaceScopeAvailable,
  busyKey,
  mutationsLocked,
  run,
  onRetireTeam,
  onInspectTeamLeadership,
  onOpenBuilder,
  onLaunchTeamDag,
  onStartTeamDiscussion,
  schedules,
  onOpenTeamSchedule,
}: OrganizationTeamsTabProps): ReactElement {
  const { t } = useTranslation();
  const orchestratorLabel =
    ledger.workspaceLeadership?.leaderDisplayName ?? t('organization.caps.awaitingAssignment');

  if (!ledger.workspaceCanonical) {
    return (
      <div className={`${TW_CARD} p-6 text-center space-y-2`}>
        <div className="w-9 h-9 mx-auto rounded-xl bg-[var(--secondary)] flex items-center justify-center text-[var(--muted-foreground)]">
          <OrganizationHierarchyIcon className="w-4 h-4" />
        </div>
        <div className="text-sm font-medium text-[var(--foreground)]">
          {t('organization.team.unregisteredTitle')}
        </div>
        <p className="text-xs text-[var(--muted-foreground)]">
          {t('organization.team.unregisteredHint')}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {ledger.workspaceWorkCredits !== null ? (
        <OrganizationWorkCreditSummary
          snapshot={ledger.workspaceWorkCredits}
          profiles={profiles}
          title={t('organization.workCredit.workspaceTitle')}
          testId="org-workspace-work-credit"
        />
      ) : null}

      {ledger.teams.length === 0 ? (
        <div className="space-y-3">
          <div className={`${TW_CARD} p-6 text-center space-y-2`}>
            <div className="w-9 h-9 mx-auto rounded-xl bg-[var(--secondary)] flex items-center justify-center text-[var(--muted-foreground)]">
              <OrganizationHierarchyIcon className="w-4 h-4" />
            </div>
            <div className="text-sm font-medium text-[var(--foreground)]">
              {t('organization.team.emptyTitle')}
            </div>
            <p className="text-xs text-[var(--muted-foreground)]">
              {t('organization.team.emptyHint')}
            </p>
          </div>
          <div className="text-center">
            <button type="button" onClick={onOpenBuilder} className={TW_BTN_PRIMARY}>
              <PlusIcon className="w-3.5 h-3.5" />
              <span>{t('organization.team.formFirst')}</span>
            </button>
          </div>
        </div>
      ) : (
        ledger.teams.map((entry) => (
          <TeamLedgerCard
            key={entry.team.teamId}
            entry={entry}
            ledger={ledger}
            orchestratorLabel={orchestratorLabel}
            profiles={profiles}
            workspaceScopeAvailable={workspaceScopeAvailable}
            busyKey={busyKey}
            mutationsLocked={mutationsLocked}
            run={run}
            onRetireTeam={onRetireTeam}
            onInspectTeamLeadership={onInspectTeamLeadership}
            onLaunchTeamDag={onLaunchTeamDag}
            onStartTeamDiscussion={onStartTeamDiscussion}
            schedules={schedules}
            onOpenTeamSchedule={onOpenTeamSchedule}
          />
        ))
      )}
    </div>
  );
}
