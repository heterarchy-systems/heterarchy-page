import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  OrganizationLedgerSnapshot,
  OrganizationTeamLedgerView,
  OrganizationTeamMemberView,
} from '../../api/types';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_CARD } from '../../styles/twTokens';
import {
  CloseIcon,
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
import { OrganizationWorkCreditSummary } from './OrganizationWorkCreditSummary';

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

function TeamLedgerCard({
  entry,
  orchestratorLabel,
  profiles,
  workspaceScopeAvailable,
  busyKey,
  mutationsLocked,
  run,
  onRetireTeam,
  onInspectTeamLeadership,
}: {
  readonly entry: OrganizationTeamLedgerView;
  readonly orchestratorLabel: string;
  readonly profiles: readonly AgentProfileView[];
  readonly workspaceScopeAvailable: boolean;
  readonly busyKey: string | null;
  readonly mutationsLocked: boolean;
  readonly run: RunAction;
  readonly onRetireTeam: (teamId: string, expectedTeamRevision: number) => void | Promise<void>;
  readonly onInspectTeamLeadership: (teamId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { team, members, activeMembers, leadership, workCredits } = entry;
  const retireKey = `retire:${team.teamId}`;
  const isRetired = team.state.toLowerCase() === 'retired';
  const retireDisabled =
    isRetired || !workspaceScopeAvailable || mutationsLocked || busyKey === retireKey;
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
        <div className="flex flex-wrap items-center gap-2">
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
      </header>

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
            orchestratorLabel={orchestratorLabel}
            profiles={profiles}
            workspaceScopeAvailable={workspaceScopeAvailable}
            busyKey={busyKey}
            mutationsLocked={mutationsLocked}
            run={run}
            onRetireTeam={onRetireTeam}
            onInspectTeamLeadership={onInspectTeamLeadership}
          />
        ))
      )}
    </div>
  );
}
