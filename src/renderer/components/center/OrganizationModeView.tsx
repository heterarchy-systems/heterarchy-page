import { useEffect, useMemo, useState, type ReactElement, type SubmitEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import type {
  CastElectionVoteRequest,
  CastProposalVoteRequest,
  CreateGovernanceProposalRequest,
  CreateGovernanceTeamRequest,
  GovernanceElection,
  GovernanceMember,
  GovernanceMemberSpec,
  GovernanceProposal,
  GovernanceTeam,
  OrganizationGovernanceResponse,
} from '../../api/types';
import type { GatewayClient } from '../../api/gatewayClient';
import type { RealtimeSyncStore } from '../../stores/realtimeSyncStore';
import {
  AlertIcon,
  ArrowRightIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CloseIcon,
  OrganizationHierarchyIcon,
  PlayIcon,
  PlusIcon,
  RefreshIcon,
  ShieldIcon,
} from '../icons/MonolineIcons';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_CARD, TW_INPUT } from '../../styles/twTokens';
import type { AgentProfileView } from '../types/uiModels';
import {
  CeoOnboardingWizard,
  type CeoMissionExecutionMode,
  type CeoMissionLaunchPayload,
  type CeoPermissionLevel,
  type CeoWorkspaceOption,
} from './CeoOnboardingWizard';
import { CeoOperationsDashboard } from './CeoOperationsDashboard';
import { TeamBuilderForm } from './TeamBuilderForm';

type ActionResult = void | Promise<void>;

export interface OrganizationModeViewProps {
  readonly client: GatewayClient;
  readonly realtimeStore: RealtimeSyncStore;
  readonly workspaceName: string;
  readonly workspaceId: string | null;
  readonly governance: OrganizationGovernanceResponse | null;
  readonly loading: boolean;
  readonly error: string | null;
  readonly profiles: readonly AgentProfileView[];
  readonly onRefresh: () => void;
  readonly onCreateTeam: (req: Omit<CreateGovernanceTeamRequest, 'workspaceId'>) => ActionResult;
  readonly onDeleteTeam: (teamId: string) => ActionResult;
  readonly onStartElection: (teamId: string, candidateIds: readonly string[]) => ActionResult;
  readonly onCastElectionVote: (
    electionId: string,
    req: Omit<CastElectionVoteRequest, 'workspaceId'>,
  ) => ActionResult;
  readonly onAutoSimulate: (electionId: string) => ActionResult;
  readonly onCreateProposal: (req: Omit<CreateGovernanceProposalRequest, 'workspaceId'>) => ActionResult;
  readonly onCastProposalVote: (
    proposalId: string,
    req: Omit<CastProposalVoteRequest, 'workspaceId'>,
  ) => ActionResult;
  readonly workspaces?: readonly CeoWorkspaceOption[] | undefined;
  readonly excludedModelIds?: readonly string[] | undefined;
  readonly onChangeExcludedModelIds?: ((nextExcludedIds: readonly string[]) => void) | undefined;
  readonly permissionLevel?: CeoPermissionLevel | undefined;
  readonly onChangePermissionLevel?: ((nextLevel: CeoPermissionLevel) => void) | undefined;
  readonly executionMode?: CeoMissionExecutionMode | undefined;
  readonly onSelectWorkspace?: ((workspaceId: string) => void) | undefined;
  readonly onPickDirectory?: (() => Promise<string | null>) | undefined;
  readonly onCreateProject?:
    | ((input: { readonly displayName: string; readonly hostPath: string }) => Promise<void>)
    | undefined;
  readonly onLaunchMission?: ((payload: CeoMissionLaunchPayload) => Promise<void> | void) | undefined;
  readonly nativePickerAvailable?: boolean | undefined;
}

type OrganizationTab = 'teams' | 'election' | 'proposals';
type RunAction = (key: string, action: () => ActionResult) => Promise<void>;

const TABS = [
  { id: 'teams', labelKey: 'organization.view.tabTeams' },
  { id: 'election', labelKey: 'organization.view.tabElection' },
  { id: 'proposals', labelKey: 'organization.view.tabProposals' },
] as const satisfies readonly { readonly id: OrganizationTab; readonly labelKey: string }[];

const PROPOSAL_CATEGORIES = [
  { value: 'architecture', labelKey: 'organization.proposal.categoryArchitecture' },
  { value: 'policy', labelKey: 'organization.proposal.categoryPolicy' },
  { value: 'settlement', labelKey: 'organization.proposal.categorySettlement' },
] as const satisfies readonly { readonly value: string; readonly labelKey: string }[];

const CLOSED_PROPOSAL_STATES: readonly string[] = [
  'resolved',
  'passed',
  'blocked',
  'closed',
  'rejected',
  'approved',
  'warned',
];

const MAX_TEAMS_CAP = 4;
const MAX_UNIQUE_AGENTS_CAP = 12;
const MAX_TEAM_MEMBERS_CAP = 8;

const FIELD_CLASS = TW_INPUT;
const PRIMARY_BUTTON_CLASS = TW_BTN_PRIMARY;
const SECONDARY_BUTTON_CLASS = TW_BTN_SECONDARY;
const CARD_CLASS = TW_CARD;

function countUniqueLogicalAgents(teams: readonly GovernanceTeam[]): number {
  const uniqueIds = new Set<string>();
  for (const team of teams) {
    if (team.orchestrationAgentId.trim().length > 0) {
      uniqueIds.add(team.orchestrationAgentId);
    } else if (team.orchestrationAgentName.trim().length > 0) {
      uniqueIds.add(`orch:${team.orchestrationAgentName}`);
    }
    if (team.leaderAgentId !== null && team.leaderAgentId.trim().length > 0) {
      uniqueIds.add(team.leaderAgentId);
    }
    for (const member of team.members) {
      if (member.agentId.trim().length > 0) {
        uniqueIds.add(member.agentId);
      }
    }
  }
  return uniqueIds.size;
}

function resolveWorkspaceOrchestrators(teams: readonly GovernanceTeam[]): readonly string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const team of teams) {
    const trimmed = team.orchestrationAgentName.trim();
    if (trimmed.length > 0 && !seen.has(trimmed)) {
      seen.add(trimmed);
      names.push(trimmed);
    }
  }
  return names;
}

function capFillToneClass(current: number, max: number): string {
  if (current >= max) {
    return 'bg-[var(--error)]';
  }
  if (current >= max - 1) {
    return 'bg-[var(--warning)]';
  }
  return 'bg-[var(--foreground)]';
}

function computeQuorumFormula(
  scopeKind: string,
  electorateSize: number,
): {
  readonly isWorkspaceScope: boolean;
  readonly formulaLabel: string;
  readonly quorum: number;
  readonly approvalMin: number;
} {
  const isWorkspaceScope = scopeKind.toLowerCase().includes('workspace');
  if (electorateSize <= 0) {
    return {
      isWorkspaceScope,
      formulaLabel: isWorkspaceScope ? 'Workspace ⌈3E/4⌉' : 'Team ⌈2E/3⌉',
      quorum: 0,
      approvalMin: 0,
    };
  }
  const quorum = isWorkspaceScope
    ? Math.max(1, Math.ceil((3 * electorateSize) / 4))
    : Math.max(1, Math.ceil((2 * electorateSize) / 3));
  const approvalMin = Math.max(Math.floor(electorateSize / 2) + 1, 2);
  return {
    isWorkspaceScope,
    formulaLabel: isWorkspaceScope ? 'Workspace ⌈3E/4⌉' : 'Team ⌈2E/3⌉',
    quorum,
    approvalMin,
  };
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function formatClock(epochMs: number): string {
  return new Date(epochMs).toLocaleTimeString('ko-KR', { hour12: false });
}

function useNow(active: boolean): number {
  const [now, setNow] = useState<number>(() => Date.now());
  useEffect(() => {
    if (!active) {
      return undefined;
    }
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [active]);
  return now;
}

function isElectionOpen(election: GovernanceElection): boolean {
  return election.state.toLowerCase() === 'open';
}

function pickVoter(members: readonly GovernanceMember[], voterId: string): GovernanceMember | undefined {
  return members.find((member) => member.agentId === voterId) ?? members[0];
}

function uniqueEligibleVoters(teams: readonly GovernanceTeam[]): readonly GovernanceMember[] {
  const seen = new Set<string>();
  const result: GovernanceMember[] = [];
  for (const team of teams) {
    for (const member of team.members) {
      if (member.voterEligible && !seen.has(member.agentId)) {
        seen.add(member.agentId);
        result.push(member);
      }
    }
  }
  return result;
}

function Badge({
  children,
  tone = 'neutral',
}: {
  readonly children: string;
  readonly tone?: 'neutral' | 'success' | 'warning' | 'error' | 'link';
}): ReactElement {
  const toneClass = {
    neutral: 'bg-[var(--secondary)] text-[var(--muted-foreground)]',
    success: 'bg-[var(--success-soft)] text-[var(--success)]',
    warning: 'bg-[var(--warning-soft)] text-[var(--warning)]',
    error: 'bg-[var(--error-soft)] text-[var(--error)]',
    link: 'bg-[var(--link-soft)] text-[var(--link)]',
  }[tone];
  return (
    <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium shrink-0 ${toneClass}`}>{children}</span>
  );
}

function EmptyState({
  title,
  description,
}: {
  readonly title: string;
  readonly description: string;
}): ReactElement {
  return (
    <div className={`${CARD_CLASS} p-6 text-center space-y-2`}>
      <div className="w-9 h-9 mx-auto rounded-xl bg-[var(--secondary)] flex items-center justify-center text-[var(--muted-foreground)]">
        <OrganizationHierarchyIcon className="w-4 h-4" />
      </div>
      <div className="text-sm font-medium text-[var(--foreground)]">{title}</div>
      <p className="text-xs text-[var(--muted-foreground)]">{description}</p>
    </div>
  );
}

function MemberRow({ member, isLeader }: { readonly member: GovernanceMember; readonly isLeader: boolean }): ReactElement {
  const { t } = useTranslation();
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-3 py-2">
      <span className="text-xs font-semibold text-[var(--foreground)]">{member.displayName}</span>
      <span className="px-1.5 py-0.5 rounded-lg bg-[var(--sidebar)] border border-[var(--card-border)] text-[11px] text-[var(--muted-foreground)]">
        {member.role}
      </span>
      {isLeader ? <Badge tone="link">{t('organization.member.electedLeader')}</Badge> : null}
      <span className="text-[11px] text-[var(--muted-foreground)]">
        {t('organization.member.tenurePerformance', { tenure: member.tenureMinutes, performance: member.performancePct })}
      </span>
      <span className="ml-auto">
        {member.voterEligible ? (
          <Badge tone="success">{t('organization.member.canVote')}</Badge>
        ) : (
          <Badge tone="warning">{t('organization.member.cannotVote', { reason: member.eligibilityReason })}</Badge>
        )}
      </span>
    </li>
  );
}

function TreeConnector(): ReactElement {
  return <div className="mx-auto w-px h-4 bg-[var(--border)]" aria-hidden="true" />;
}

function HardCapsStatusStrip({
  teams,
  workspaceReady,
}: {
  readonly teams: readonly GovernanceTeam[];
  readonly workspaceReady: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const teamCount = teams.length;
  const uniqueAgentCount = useMemo(() => countUniqueLogicalAgents(teams), [teams]);
  const maxTeamMembers = useMemo(
    () => teams.reduce((max, item) => Math.max(max, item.members.length), 0),
    [teams],
  );
  const orchestrators = useMemo(() => resolveWorkspaceOrchestrators(teams), [teams]);
  const orchestratorLabel =
    orchestrators.length > 0
      ? orchestrators.join(', ')
      : t(workspaceReady ? 'organization.caps.awaitingAssignment' : 'organization.caps.noWorkspace');

  const teamPct = Math.min(100, Math.round((teamCount / MAX_TEAMS_CAP) * 100));
  const agentPct = Math.min(100, Math.round((uniqueAgentCount / MAX_UNIQUE_AGENTS_CAP) * 100));
  const memberPct = Math.min(100, Math.round((maxTeamMembers / MAX_TEAM_MEMBERS_CAP) * 100));

  return (
    <section
      aria-label={t('organization.caps.aria')}
      data-testid="org-hard-caps-strip"
      className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3"
    >
      <div className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3.5 py-3 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-[var(--muted-foreground)]">{t('organization.caps.orchestrator')}</span>
          <Badge tone="link">{t('organization.caps.soleCoordinator')}</Badge>
        </div>
        <div className="text-xs font-semibold text-[var(--foreground)] truncate">{orchestratorLabel}</div>
        <div className="text-[11px] text-[var(--muted-foreground)]">{t('organization.caps.orchestratorScope')}</div>
      </div>

      <div className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3.5 py-3 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-[var(--muted-foreground)]">{t('organization.caps.teamCap')}</span>
          <span className="font-mono text-xs font-semibold tabular-nums text-[var(--foreground)]">
            {`${String(teamCount)} / ${String(MAX_TEAMS_CAP)}`}
          </span>
        </div>
        <div className="text-[11px] text-[var(--foreground)]">{t('organization.caps.teamCapDetail', { n: teamCount })}</div>
        <div
          role="progressbar"
          aria-label={t('organization.caps.teamCapGauge')}
          aria-valuemin={0}
          aria-valuemax={MAX_TEAMS_CAP}
          aria-valuenow={Math.min(teamCount, MAX_TEAMS_CAP)}
          className="h-1.5 rounded-full bg-[var(--secondary)] overflow-hidden"
        >
          <div
            className={`h-full rounded-full transition-all duration-200 ${capFillToneClass(teamCount, MAX_TEAMS_CAP)}`}
            style={{ width: `${String(teamPct)}%` }}
          />
        </div>
      </div>

      <div className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3.5 py-3 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-[var(--muted-foreground)]">{t('organization.caps.agentCap')}</span>
          <span className="font-mono text-xs font-semibold tabular-nums text-[var(--foreground)]">
            {`${String(uniqueAgentCount)} / ${String(MAX_UNIQUE_AGENTS_CAP)}`}
          </span>
        </div>
        <div className="text-[11px] text-[var(--foreground)]">{t('organization.caps.agentCapDetail', { n: uniqueAgentCount })}</div>
        <div
          role="progressbar"
          aria-label={t('organization.caps.agentCapGauge')}
          aria-valuemin={0}
          aria-valuemax={MAX_UNIQUE_AGENTS_CAP}
          aria-valuenow={Math.min(uniqueAgentCount, MAX_UNIQUE_AGENTS_CAP)}
          className="h-1.5 rounded-full bg-[var(--secondary)] overflow-hidden"
        >
          <div
            className={`h-full rounded-full transition-all duration-200 ${capFillToneClass(uniqueAgentCount, MAX_UNIQUE_AGENTS_CAP)}`}
            style={{ width: `${String(agentPct)}%` }}
          />
        </div>
      </div>

      <div className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3.5 py-3 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-[var(--muted-foreground)]">{t('organization.caps.memberCap')}</span>
          <span className="text-xs font-semibold tabular-nums text-[var(--foreground)]">
            {t('organization.caps.memberCapValue', { current: maxTeamMembers, max: MAX_TEAM_MEMBERS_CAP })}
          </span>
        </div>
        <div className="text-[11px] text-[var(--foreground)]">{t('organization.caps.memberCapDetail')}</div>
        <div
          role="progressbar"
          aria-label={t('organization.caps.memberCapGauge')}
          aria-valuemin={0}
          aria-valuemax={MAX_TEAM_MEMBERS_CAP}
          aria-valuenow={Math.min(maxTeamMembers, MAX_TEAM_MEMBERS_CAP)}
          className="h-1.5 rounded-full bg-[var(--secondary)] overflow-hidden"
        >
          <div
            className={`h-full rounded-full transition-all duration-200 ${capFillToneClass(maxTeamMembers, MAX_TEAM_MEMBERS_CAP)}`}
            style={{ width: `${String(memberPct)}%` }}
          />
        </div>
      </div>
    </section>
  );
}

function Phase14GovernancePanel(): ReactElement {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(true);

  return (
    <section
      aria-label={t('organization.phase14.aria')}
      data-testid="org-phase14-governance-panel"
      className={`${CARD_CLASS} p-5 space-y-3`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldIcon className="w-4 h-4 text-[var(--foreground)]" />
          <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('organization.phase14.title')}</h3>
        </div>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls="org-phase14-panel-body"
          onClick={() => {
            setExpanded((prev) => !prev);
          }}
          className={SECONDARY_BUTTON_CLASS}
        >
          {expanded ? <ChevronDownIcon className="w-3.5 h-3.5" /> : <ChevronRightIcon className="w-3.5 h-3.5" />}
          <span>{t(expanded ? 'organization.phase14.collapse' : 'organization.phase14.expand')}</span>
        </button>
      </div>

      {expanded ? (
        <div
          id="org-phase14-panel-body"
          className="grid grid-cols-1 lg:grid-cols-3 gap-3 pt-1"
        >
          <div className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-[var(--foreground)]">{t('organization.phase14.bootstrapTitle')}</h4>
              <Badge tone="neutral">Phase 1–2</Badge>
            </div>
            <ul className="space-y-1.5 text-xs text-[var(--muted-foreground)] leading-relaxed">
              <li>{t('organization.phase14.bootstrap1')}</li>
              <li className="text-[11px] text-[var(--foreground)]">{t('organization.phase14.bootstrap2')}</li>
              <li>{t('organization.phase14.bootstrap3')}</li>
            </ul>
          </div>

          <div className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-[var(--foreground)]">{t('organization.phase14.recallTitle')}</h4>
              <Badge tone="link">Phase 3</Badge>
            </div>
            <ol className="space-y-1.5 text-xs text-[var(--muted-foreground)] leading-relaxed">
              <li>{t('organization.phase14.recall1')}</li>
              <li>{t('organization.phase14.recall2')}</li>
              <li>{t('organization.phase14.recall3')}</li>
              <li>{t('organization.phase14.recall4')}</li>
            </ol>
          </div>

          <div className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-[var(--foreground)]">{t('organization.phase14.mobilityTitle')}</h4>
              <Badge tone="success">Phase 4</Badge>
            </div>
            <ul className="space-y-1.5 text-xs text-[var(--muted-foreground)] leading-relaxed">
              <li>{t('organization.phase14.mobility1')}</li>
              <li>{t('organization.phase14.mobility2')}</li>
              <li>{t('organization.phase14.mobility3')}</li>
              <li>{t('organization.phase14.mobility4')}</li>
            </ul>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function TeamCard({
  team,
  hasOpenElection,
  busyKey,
  run,
  onStartElection,
  onDeleteTeam,
  onElectionStarted,
}: {
  readonly team: GovernanceTeam;
  readonly hasOpenElection: boolean;
  readonly busyKey: string | null;
  readonly run: RunAction;
  readonly onStartElection: OrganizationModeViewProps['onStartElection'];
  readonly onDeleteTeam: OrganizationModeViewProps['onDeleteTeam'];
  readonly onElectionStarted: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const leaderMember = team.members.find((member) => member.agentId === team.leaderAgentId);
  const workers = team.members.filter((member) => member.agentId !== team.leaderAgentId);
  const eligibleIds = team.members.filter((member) => member.voterEligible).map((member) => member.agentId);
  const startKey = `start:${team.teamId}`;
  const deleteKey = `delete:${team.teamId}`;
  const isLeaderless = team.leaderAgentId === null;

  return (
    <article aria-label={t('organization.team.aria', { name: team.name })} className={`${CARD_CLASS} p-5 space-y-4`}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-[var(--foreground)] truncate">{team.name}</h3>
            <Badge>{team.status}</Badge>
            <Badge tone={team.members.length >= MAX_TEAM_MEMBERS_CAP ? 'warning' : 'neutral'}>
              {t('organization.team.capacity', { current: team.members.length, max: MAX_TEAM_MEMBERS_CAP })}
            </Badge>
            {isLeaderless ? (
              <Badge tone="warning">{t('organization.team.leaderless')}</Badge>
            ) : (
              <Badge tone="link">{t('organization.team.hasLeader')}</Badge>
            )}
          </div>
          {team.mission.length > 0 ? (
            <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{team.mission}</p>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!hasOpenElection && (eligibleIds.length === 0 || busyKey === startKey)}
            title={!hasOpenElection && eligibleIds.length === 0 ? t('organization.team.noVoters') : undefined}
            onClick={() => {
              if (hasOpenElection) {
                onElectionStarted();
                return;
              }
              void run(startKey, async () => {
                await onStartElection(team.teamId, eligibleIds);
                onElectionStarted();
              });
            }}
            className={PRIMARY_BUTTON_CLASS}
          >
            <PlayIcon className="w-3 h-3" />
            <span>{t(hasOpenElection ? 'organization.team.viewElection' : 'organization.team.startElection')}</span>
          </button>
          <button
            type="button"
            disabled={busyKey === deleteKey}
            aria-label={t('organization.team.deleteAria', { name: team.name })}
            onClick={() => {
              void run(deleteKey, () => onDeleteTeam(team.teamId));
            }}
            className={SECONDARY_BUTTON_CLASS}
          >
            <CloseIcon className="w-3 h-3" />
            <span>{t('organization.team.delete')}</span>
          </button>
        </div>
      </header>

      <div className="rounded-xl bg-[var(--sidebar)] p-4">
        <div className="mx-auto max-w-md rounded-xl border border-[var(--foreground)] bg-[var(--card)] px-4 py-2.5 text-center">
          <div className="text-[11px] text-[var(--muted-foreground)]">{t('organization.team.orchestrationAgent')}</div>
          <div className="text-xs font-semibold text-[var(--foreground)]">{team.orchestrationAgentName}</div>
        </div>
        <TreeConnector />
        <div className="mx-auto max-w-md rounded-xl border border-[var(--link)]/40 bg-[var(--link-soft)] px-4 py-2.5 text-center">
          <div className="text-[11px] text-[var(--muted-foreground)]">{t('organization.team.electedLeader')}</div>
          <div className="text-xs font-semibold text-[var(--foreground)]">{team.leaderAgentName ?? t('organization.team.awaitingElection')}</div>
          {leaderMember !== undefined ? (
            <div className="text-[11px] text-[var(--muted-foreground)]">
              {t('organization.member.tenurePerformance', { tenure: leaderMember.tenureMinutes, performance: leaderMember.performancePct })}
            </div>
          ) : null}
        </div>
        <TreeConnector />
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-[var(--muted-foreground)]">{t('organization.team.workers', { n: workers.length })}</div>
          {workers.length === 0 ? (
            <p className="text-xs text-[var(--muted-foreground)]">{t('organization.team.noWorkers')}</p>
          ) : (
            <ul className="space-y-1.5">
              {workers.map((member) => (
                <MemberRow key={member.agentId} member={member} isLeader={false} />
              ))}
            </ul>
          )}
        </div>
      </div>
    </article>
  );
}

function TeamsTab({
  governance,
  busyKey,
  run,
  onStartElection,
  onDeleteTeam,
  onElectionStarted,
  onOpenBuilder,
}: {
  readonly governance: OrganizationGovernanceResponse;
  readonly busyKey: string | null;
  readonly run: RunAction;
  readonly onStartElection: OrganizationModeViewProps['onStartElection'];
  readonly onDeleteTeam: OrganizationModeViewProps['onDeleteTeam'];
  readonly onElectionStarted: () => void;
  readonly onOpenBuilder: () => void;
}): ReactElement {
  const { t } = useTranslation();
  if (governance.teams.length === 0) {
    return (
      <div className="space-y-3">
        <EmptyState title={t('organization.team.emptyTitle')} description={t('organization.team.emptyHint')} />
        <div className="text-center">
          <button type="button" onClick={onOpenBuilder} className={PRIMARY_BUTTON_CLASS}>
            <PlusIcon className="w-3.5 h-3.5" />
            <span>{t('organization.team.formFirst')}</span>
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      {governance.teams.map((team) => {
        const hasOpenElection = governance.elections.some(
          (election) => election.teamId === team.teamId && isElectionOpen(election),
        );
        return (
          <TeamCard
            key={team.teamId}
            team={team}
            hasOpenElection={hasOpenElection}
            busyKey={busyKey}
            run={run}
            onStartElection={onStartElection}
            onDeleteTeam={onDeleteTeam}
            onElectionStarted={onElectionStarted}
          />
        );
      })}
    </div>
  );
}

function ElectionTab({
  governance,
  busyKey,
  run,
  selectedElectionId,
  onSelectElection,
  onCastElectionVote,
  onAutoSimulate,
}: {
  readonly governance: OrganizationGovernanceResponse;
  readonly busyKey: string | null;
  readonly run: RunAction;
  readonly selectedElectionId: string | null;
  readonly onSelectElection: (electionId: string) => void;
  readonly onCastElectionVote: OrganizationModeViewProps['onCastElectionVote'];
  readonly onAutoSimulate: OrganizationModeViewProps['onAutoSimulate'];
}): ReactElement {
  const { t } = useTranslation();
  const elections = governance.elections;
  const election = useMemo((): GovernanceElection | undefined => {
    const chosen = elections.find((item) => item.electionId === selectedElectionId);
    if (chosen !== undefined) {
      return chosen;
    }
    const byRecency = [...elections].sort((a, b) => b.openedAtMs - a.openedAtMs);
    return byRecency.find(isElectionOpen) ?? byRecency[0];
  }, [elections, selectedElectionId]);
  const now = useNow(election !== undefined && isElectionOpen(election));
  const [voterId, setVoterId] = useState('');
  const [rationale, setRationale] = useState('');

  if (election === undefined) {
    return (
      <EmptyState title={t('organization.election.emptyTitle')} description={t('organization.election.emptyHint')} />
    );
  }

  const open = isElectionOpen(election);
  const remainingMs = election.deadlineMs - now;
  const expired = open && remainingMs <= 0;
  const votingOpen = open && !expired;
  const team = governance.teams.find((item) => item.teamId === election.teamId);
  const voters = (team?.members ?? []).filter((member) => member.voterEligible);
  const voter = pickVoter(voters, voterId);
  const quorumPct =
    election.quorumRequired > 0
      ? Math.min(100, Math.round((election.ballots.length / election.quorumRequired) * 100))
      : 100;
  const normalizedState = election.state.toLowerCase();
  const resolved = normalizedState === 'resolved' || normalizedState === 'elected';
  const slaLabel = t(
    votingOpen
      ? 'organization.election.slaRunning'
      : resolved && election.slaWithin5mMet === true
        ? 'organization.election.slaMet'
        : 'organization.election.slaFallback',
  );
  const slaTone = votingOpen ? 'link' : resolved && election.slaWithin5mMet === true ? 'success' : 'warning';
  const candidateNameById = new Map(election.candidates.map((c) => [c.candidateId, c.displayName]));
  const ballotsDescending = [...election.ballots].sort((a, b) => b.castAtMs - a.castAtMs);
  const quorumFormula = computeQuorumFormula(election.scopeKind, election.electorateSize);
  const quorumMissedOnExpiry = expired && election.ballots.length < election.quorumRequired;

  return (
    <div className="space-y-4">
      {elections.length > 1 ? (
        <div className="flex items-center gap-2">
          <label htmlFor="election-select" className="text-xs font-medium text-[var(--foreground)]">{t('organization.election.round')}</label>
          <select
            id="election-select"
            value={election.electionId}
            onChange={(event) => {
              onSelectElection(event.target.value);
            }}
            className="px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs"
          >
            {elections.map((item) => (
              <option key={item.electionId} value={item.electionId}>
                {`${item.teamName} · ${item.state} · ${formatClock(item.openedAtMs)}`}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      <section aria-label={t('organization.election.slaAria')} className={`${CARD_CLASS} p-5 space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-[var(--foreground)]">{election.teamName}</h3>
              <Badge tone={slaTone}>{slaLabel}</Badge>
            </div>
            <div className="text-[11px] text-[var(--muted-foreground)]">
              {t('organization.election.electorate', { digest: election.electorateDigestSha256.slice(0, 16), n: election.electorateSize })}
            </div>
          </div>
          <div className="text-right">
            <div className="text-[11px] text-[var(--muted-foreground)]">{t('organization.election.remaining')}</div>
            <div
              role="timer"
              aria-label={t('organization.election.timerAria')}
              className="font-mono text-3xl font-semibold tabular-nums text-[var(--foreground)]"
            >
              {formatCountdown(open ? remainingMs : 0)}
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-[var(--muted-foreground)]">
            <span>{t('organization.election.quorum')}</span>
            <span className="font-mono">
              {election.ballots.length} / {election.quorumRequired}
            </span>
          </div>
          <div
            role="progressbar"
            aria-label={t('organization.election.quorumAria')}
            aria-valuemin={0}
            aria-valuemax={election.quorumRequired}
            aria-valuenow={Math.min(election.ballots.length, election.quorumRequired)}
            className="h-2 rounded-full bg-[var(--secondary)] overflow-hidden"
          >
            <div
              className="h-full rounded-full bg-[var(--foreground)] transition-all duration-300"
              style={{ width: `${String(quorumPct)}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3 py-2 text-[11px] text-[var(--muted-foreground)]">
            <span>{t('organization.election.quorumFormula', { formula: quorumFormula.formulaLabel, n: quorumFormula.quorum })}</span>
            <span>{t('organization.election.approvalFloor', { n: quorumFormula.approvalMin })}</span>
            {election.electorateSize === 4 ? (
              <span className="text-[var(--link)]">{t('organization.election.incumbentException')}</span>
            ) : null}
            {quorumMissedOnExpiry ? (
              <span className="text-[var(--warning)]">{t('organization.election.quorumMissed')}</span>
            ) : null}
          </div>
        </div>

        {election.winnerAgentName !== null ? (
          <div className="flex items-center gap-2 rounded-xl bg-[var(--success-soft)] px-3.5 py-2.5 text-xs text-[var(--success)]">
            <CheckIcon className="w-3.5 h-3.5" />
            <span className="font-semibold">{t('organization.election.winner', { name: election.winnerAgentName })}</span>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!votingOpen || busyKey === `sim:${election.electionId}`}
            onClick={() => {
              void run(`sim:${election.electionId}`, () => onAutoSimulate(election.electionId));
            }}
            className={PRIMARY_BUTTON_CLASS}
          >
            <PlayIcon className="w-3 h-3" />
            <span>{t('organization.election.autoSimulate')}</span>
          </button>
          <div className="flex items-center gap-2">
            <label htmlFor="election-voter" className="text-xs font-medium text-[var(--foreground)]">{t('organization.election.voter')}</label>
            <select
              id="election-voter"
              value={voter?.agentId ?? ''}
              disabled={voters.length === 0}
              onChange={(event) => {
                setVoterId(event.target.value);
              }}
              className="px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs"
            >
              {voters.length === 0 ? <option value="">{t('organization.election.noVoters')}</option> : null}
              {voters.map((member) => (
                <option key={member.agentId} value={member.agentId}>
                  {member.displayName}
                </option>
              ))}
            </select>
          </div>
          <input
            type="text"
            aria-label={t('organization.election.rationaleAria')}
            value={rationale}
            onChange={(event) => {
              setRationale(event.target.value);
            }}
            placeholder={t('organization.election.rationalePlaceholder')}
            className={`${FIELD_CLASS} sm:max-w-xs`}
          />
        </div>
      </section>

      <section aria-label={t('organization.election.candidatesAria')} className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {election.candidates.map((candidate) => (
          <article
            key={candidate.candidateId}
            aria-label={t('organization.election.candidateAria', { name: candidate.displayName })}
            className={`${CARD_CLASS} p-4 space-y-2.5`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[var(--foreground)] truncate">
                {candidate.displayName}
              </span>
              <span className="font-mono text-[11px] text-[var(--muted-foreground)] truncate">
                {candidate.model}
              </span>
            </div>
            {candidate.manifesto.length > 0 ? (
              <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{candidate.manifesto}</p>
            ) : null}
            <div className="text-[11px] text-[var(--muted-foreground)]">
              {t('organization.election.candidateStats', { tenure: candidate.tenureMinutes, performance: candidate.performancePct, yes: candidate.yesVotes, no: candidate.noVotes, abstain: candidate.abstainVotes })}
            </div>
            <div className="flex items-center gap-1.5">
              {(['YES', 'NO', 'ABSTAIN'] as const).map((choice) => (
                <button
                  key={choice}
                  type="button"
                  aria-label={`${candidate.displayName} ${choice}`}
                  disabled={!votingOpen || voter === undefined}
                  onClick={() => {
                    if (voter === undefined) {
                      return;
                    }
                    void run(`vote:${election.electionId}:${candidate.candidateId}:${choice}`, () =>
                      onCastElectionVote(election.electionId, {
                        voterId: voter.agentId,
                        voterName: voter.displayName,
                        candidateId: candidate.candidateId,
                        choice,
                        rationale: rationale.trim(),
                      }),
                    );
                  }}
                  className={SECONDARY_BUTTON_CLASS}
                >
                  {choice}
                </button>
              ))}
            </div>
          </article>
        ))}
      </section>

      <section aria-label={t('organization.election.auditAria')} className={`${CARD_CLASS} p-4 space-y-2`}>
        <h4 className="text-xs font-semibold text-[var(--foreground)]">{t('organization.election.auditTitle')}</h4>
        {ballotsDescending.length === 0 ? (
          <p className="text-xs text-[var(--muted-foreground)]">{t('organization.election.noBallots')}</p>
        ) : (
          <ul className="space-y-1">
            {ballotsDescending.map((ballot) => (
              <li
                key={ballot.ballotId}
                className="flex flex-wrap items-center gap-x-2 text-xs text-[var(--muted-foreground)]"
              >
                <span className="font-mono text-[11px]">{formatClock(ballot.castAtMs)}</span>
                <span className="font-medium text-[var(--foreground)]">{ballot.voterName}</span>
                <ArrowRightIcon className="w-3 h-3" />
                <span>{candidateNameById.get(ballot.candidateId) ?? ballot.candidateId}</span>
                <Badge tone={ballot.choice === 'YES' ? 'success' : ballot.choice === 'NO' ? 'error' : 'neutral'}>
                  {ballot.choice}
                </Badge>
                {ballot.rationale.length > 0 ? <span>{ballot.rationale}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function ProposalCard({
  proposal,
  voters,
  busyKey,
  run,
  onCastProposalVote,
}: {
  readonly proposal: GovernanceProposal;
  readonly voters: readonly GovernanceMember[];
  readonly busyKey: string | null;
  readonly run: RunAction;
  readonly onCastProposalVote: OrganizationModeViewProps['onCastProposalVote'];
}): ReactElement {
  const { t } = useTranslation();
  const [voterId, setVoterId] = useState('');
  const [rationale, setRationale] = useState('');
  const voter = pickVoter(voters, voterId);
  const closed = CLOSED_PROPOSAL_STATES.includes(proposal.state.toLowerCase());
  const totalVotes = proposal.passCount + proposal.warnCount + proposal.blockCount;

  return (
    <article aria-label={t('organization.proposal.aria', { title: proposal.title })} className={`${CARD_CLASS} p-5 space-y-3`}>
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1 min-w-0">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">{proposal.title}</h3>
          <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{proposal.description}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <Badge>{proposal.category}</Badge>
          <Badge tone={closed ? 'success' : 'link'}>{t('organization.proposal.state', { state: proposal.state })}</Badge>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[var(--muted-foreground)]">
        <Badge tone="success">{`PASS ${String(proposal.passCount)}`}</Badge>
        <Badge tone="warning">{`WARN ${String(proposal.warnCount)}`}</Badge>
        <Badge tone="error">{`BLOCK ${String(proposal.blockCount)}`}</Badge>
        <span>{t('organization.proposal.quorum', { votes: totalVotes, required: proposal.quorumRequired })}</span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={t('organization.proposal.voterAria', { title: proposal.title })}
          value={voter?.agentId ?? ''}
          disabled={voters.length === 0}
          onChange={(event) => {
            setVoterId(event.target.value);
          }}
          className="px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs"
        >
          {voters.length === 0 ? <option value="">{t('organization.election.noVoters')}</option> : null}
          {voters.map((member) => (
            <option key={member.agentId} value={member.agentId}>
              {member.displayName}
            </option>
          ))}
        </select>
        <input
          type="text"
          aria-label={t('organization.proposal.rationaleAria', { title: proposal.title })}
          value={rationale}
          onChange={(event) => {
            setRationale(event.target.value);
          }}
          placeholder={t('organization.proposal.rationalePlaceholder')}
          className={`${FIELD_CLASS} sm:max-w-xs`}
        />
        {(['PASS', 'WARN', 'BLOCK'] as const).map((verdict) => (
          <button
            key={verdict}
            type="button"
            aria-label={`${proposal.title} ${verdict}`}
            disabled={closed || voter === undefined || busyKey === `pvote:${proposal.proposalId}:${verdict}`}
            onClick={() => {
              if (voter === undefined) {
                return;
              }
              void run(`pvote:${proposal.proposalId}:${verdict}`, async () => {
                await onCastProposalVote(proposal.proposalId, {
                  voterId: voter.agentId,
                  voterName: voter.displayName,
                  verdict,
                  rationale: rationale.trim(),
                });
                setRationale('');
              });
            }}
            className={SECONDARY_BUTTON_CLASS}
          >
            {verdict}
          </button>
        ))}
      </div>

      {proposal.votes.length > 0 ? (
        <ul className="space-y-1 border-t border-[var(--card-border)] pt-2">
          {proposal.votes.map((vote) => (
            <li key={vote.voteId} className="flex flex-wrap items-center gap-x-2 text-xs text-[var(--muted-foreground)]">
              <span className="font-mono text-[11px]">{formatClock(vote.castAtMs)}</span>
              <span className="font-medium text-[var(--foreground)]">{vote.voterName}</span>
              <Badge tone={vote.verdict === 'PASS' ? 'success' : vote.verdict === 'WARN' ? 'warning' : 'error'}>
                {vote.verdict}
              </Badge>
              {vote.rationale.length > 0 ? <span>{vote.rationale}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}

function ProposalForm({
  teams,
  busy,
  onSubmit,
  onCancel,
}: {
  readonly teams: readonly GovernanceTeam[];
  readonly busy: boolean;
  readonly onSubmit: (req: Omit<CreateGovernanceProposalRequest, 'workspaceId'>) => Promise<void>;
  readonly onCancel: () => void;
}): ReactElement {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('architecture');
  const [quorumRequired, setQuorumRequired] = useState('3');
  const [teamId, setTeamId] = useState('');
  const { t } = useTranslation();

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (title.trim().length === 0) {
      return;
    }
    const quorum = Math.max(1, Math.floor(Number(quorumRequired)) || 1);
    await onSubmit({
      teamId: teamId.length > 0 ? teamId : null,
      title: title.trim(),
      description: description.trim(),
      category,
      quorumRequired: quorum,
    });
    setTitle('');
    setDescription('');
  };

  return (
    <form
      aria-label={t('organization.proposal.submit')}
      onSubmit={(event) => void handleSubmit(event)}
      className={`${CARD_CLASS} border-[var(--border)] p-5 space-y-3`}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label htmlFor="proposal-title" className="text-xs font-medium text-[var(--foreground)]">{t('organization.proposal.titleLabel')}</label>
          <input
            id="proposal-title"
            type="text"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
            }}
            className={FIELD_CLASS}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="proposal-team" className="text-xs font-medium text-[var(--foreground)]">{t('organization.proposal.teamLabel')}</label>
          <select
            id="proposal-team"
            value={teamId}
            onChange={(event) => {
              setTeamId(event.target.value);
            }}
            className={FIELD_CLASS}
          >
            <option value="">{t('organization.proposal.wholeWorkspace')}</option>
            {teams.map((team) => (
              <option key={team.teamId} value={team.teamId}>
                {team.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="space-y-1">
        <label htmlFor="proposal-description" className="text-xs font-medium text-[var(--foreground)]">{t('organization.proposal.descriptionLabel')}</label>
        <textarea
          id="proposal-description"
          rows={2}
          value={description}
          onChange={(event) => {
            setDescription(event.target.value);
          }}
          className={`${FIELD_CLASS} resize-none`}
        />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label htmlFor="proposal-category" className="text-xs font-medium text-[var(--foreground)]">{t('organization.proposal.categoryLabel')}</label>
          <select
            id="proposal-category"
            value={category}
            onChange={(event) => {
              setCategory(event.target.value);
            }}
            className={FIELD_CLASS}
          >
            {PROPOSAL_CATEGORIES.map((item) => (
              <option key={item.value} value={item.value}>
                {t(item.labelKey)}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="proposal-quorum" className="text-xs font-medium text-[var(--foreground)]">{t('organization.proposal.quorumLabel')}</label>
          <input
            id="proposal-quorum"
            type="number"
            min={1}
            value={quorumRequired}
            onChange={(event) => {
              setQuorumRequired(event.target.value);
            }}
            className={FIELD_CLASS}
          />
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={SECONDARY_BUTTON_CLASS}>
          <span>{t('common.cancel')}</span>
        </button>
        <button type="submit" disabled={busy || title.trim().length === 0} className={PRIMARY_BUTTON_CLASS}>
          <span>{t('organization.proposal.submit')}</span>
        </button>
      </div>
    </form>
  );
}

function ProposalsTab({
  governance,
  workspaceReady,
  busyKey,
  run,
  onCreateProposal,
  onCastProposalVote,
}: {
  readonly governance: OrganizationGovernanceResponse;
  readonly workspaceReady: boolean;
  readonly busyKey: string | null;
  readonly run: RunAction;
  readonly onCreateProposal: OrganizationModeViewProps['onCreateProposal'];
  readonly onCastProposalVote: OrganizationModeViewProps['onCastProposalVote'];
}): ReactElement {
  const [formOpen, setFormOpen] = useState(false);
  const { t } = useTranslation();
  const allVoters = useMemo(() => uniqueEligibleVoters(governance.teams), [governance.teams]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
          <ShieldIcon className="w-3.5 h-3.5" />
          <span>{t('organization.proposal.intro')}</span>
        </div>
        <button
          type="button"
          disabled={!workspaceReady}
          onClick={() => {
            setFormOpen((prev) => !prev);
          }}
          className={PRIMARY_BUTTON_CLASS}
        >
          <span>{t('organization.proposal.open')}</span>
        </button>
      </div>

      {formOpen ? (
        <ProposalForm
          teams={governance.teams}
          busy={busyKey === 'proposal:create'}
          onCancel={() => {
            setFormOpen(false);
          }}
          onSubmit={(req) =>
            run('proposal:create', async () => {
              await onCreateProposal(req);
              setFormOpen(false);
            })
          }
        />
      ) : null}

      {governance.proposals.length === 0 ? (
        <EmptyState title={t('organization.proposal.emptyTitle')} description={t('organization.proposal.emptyHint')} />
      ) : (
        governance.proposals.map((proposal) => {
          const team = governance.teams.find((item) => item.teamId === proposal.teamId);
          const voters =
            team !== undefined ? team.members.filter((member) => member.voterEligible) : allVoters;
          return (
            <ProposalCard
              key={proposal.proposalId}
              proposal={proposal}
              voters={voters}
              busyKey={busyKey}
              run={run}
              onCastProposalVote={onCastProposalVote}
            />
          );
        })
      )}
    </div>
  );
}

/** Organization & Governance mode: team hierarchy, 5-minute SLA leader elections and Review Council votes. */
export function OrganizationModeView({
  client,
  realtimeStore,
  workspaceName,
  workspaceId,
  governance,
  loading,
  error,
  profiles,
  onRefresh,
  onCreateTeam,
  onDeleteTeam,
  onStartElection,
  onCastElectionVote,
  onAutoSimulate,
  onCreateProposal,
  onCastProposalVote,
  workspaces,
  excludedModelIds: controlledExcludedModelIds,
  onChangeExcludedModelIds,
  permissionLevel: controlledPermissionLevel,
  onChangePermissionLevel,
  executionMode = 'swarm',
  onSelectWorkspace,
  onPickDirectory,
  onCreateProject,
  onLaunchMission,
  nativePickerAvailable = true,
}: OrganizationModeViewProps): ReactElement {
  const { t } = useTranslation();
  const [tab, setTab] = useState<OrganizationTab>('teams');
  const [builderOpen, setBuilderOpen] = useState(false);
  const [selectedElectionId, setSelectedElectionId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [localExcludedModelIds, setLocalExcludedModelIds] = useState<readonly string[]>([]);
  const [localPermissionLevel, setLocalPermissionLevel] = useState<CeoPermissionLevel>('workspace-write');
  const [activeMissionConfig, setActiveMissionConfig] = useState<CeoMissionLaunchPayload | null>(null);
  const [wizardInitialStep, setWizardInitialStep] = useState<1 | 2 | 3 | 4>(1);
  const [wizardModeOverride, setWizardModeOverride] = useState<'wizard' | 'dashboard' | null>(null);

  const effectiveExcludedModelIds = controlledExcludedModelIds ?? localExcludedModelIds;
  const effectivePermissionLevel = controlledPermissionLevel ?? localPermissionLevel;

  const handleExcludedModelIdsChange = (nextExcludedIds: readonly string[]): void => {
    setLocalExcludedModelIds(nextExcludedIds);
    onChangeExcludedModelIds?.(nextExcludedIds);
  };

  const handlePermissionLevelChange = (nextLevel: CeoPermissionLevel): void => {
    setLocalPermissionLevel(nextLevel);
    onChangePermissionLevel?.(nextLevel);
  };

  useEffect(() => {
    if (!builderOpen) {
      return undefined;
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setBuilderOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [builderOpen]);

  const run: RunAction = async (key, action) => {
    setBusyKey(key);
    setActionError(null);
    try {
      await action();
    } catch (failure: unknown) {
      setActionError(errorText(failure));
    } finally {
      setBusyKey(null);
    }
  };

  const workspaceReady = workspaceId !== null;
  const threshold = governance?.autoFormThresholdN ?? 3;
  const teams = governance?.teams ?? [];

  const isWizardVisible =
    wizardModeOverride !== null
      ? wizardModeOverride === 'wizard'
      : !workspaceReady || (governance !== null && teams.length === 0);

  const handleCompleteOnboarding = async (payload: CeoMissionLaunchPayload): Promise<void> => {
    const memberSpecs: GovernanceMemberSpec[] = payload.agentSlots.map((slot) => ({
      agentId: `slot-${String(slot.slotIndex + 1)}-${slot.rosterName}`,
      displayName: slot.displayName,
      model: `${slot.modelId}:${slot.effect}`,
      role: slot.role,
      tenureMinutes: 60,
      performancePct: 85,
    }));

    const firstShard = memberSpecs.slice(0, MAX_TEAM_MEMBERS_CAP);
    const secondShard = memberSpecs.slice(MAX_TEAM_MEMBERS_CAP, MAX_UNIQUE_AGENTS_CAP);

    await onCreateTeam({
      name: payload.teamName,
      mission: payload.missionPrompt,
      autoFormThresholdN: threshold,
      orchestrationAgentName: payload.orchestratorName,
      memberSpecs: firstShard,
      triggerLeaderElection: payload.triggerLeaderElection,
    });

    if (secondShard.length > 0) {
      await onCreateTeam({
        name: `${payload.teamName} · Unit 2`,
        mission: payload.missionPrompt,
        autoFormThresholdN: threshold,
        orchestrationAgentName: payload.orchestratorName,
        memberSpecs: secondShard,
        triggerLeaderElection: false,
      });
    }

    if (onLaunchMission !== undefined) {
      await onLaunchMission(payload);
    }

    setActiveMissionConfig(payload);
    setWizardModeOverride('dashboard');
  };

  return (
    <section aria-label={t('organization.view.aria')} className="flex-1 overflow-y-auto codex-scroll">
      <div className="w-full px-8 py-6 space-y-5">
        <header className="space-y-3 pb-4 border-b border-[var(--card-border)]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <h2 className="text-base font-semibold text-[var(--foreground)]">{t('pages.organizationTitle')}</h2>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--secondary)] text-xs text-[var(--muted-foreground)]">
                  <span>{t('organization.view.activeWorkspace')}</span>
                  <span className="font-medium text-[var(--foreground)]">{workspaceName}</span>
                </span>
              </div>
              <p className="text-xs text-[var(--muted-foreground)]">{t('organization.view.subtitle')}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="org-toggle-onboarding-wizard"
                aria-pressed={isWizardVisible}
                onClick={() => {
                  setWizardInitialStep(1);
                  setWizardModeOverride(isWizardVisible ? 'dashboard' : 'wizard');
                }}
                className={SECONDARY_BUTTON_CLASS}
              >
                <span>{t(isWizardVisible ? 'organization.view.showDashboard' : 'organization.view.showWizard')}</span>
              </button>
              <button type="button" onClick={onRefresh} disabled={loading} className={SECONDARY_BUTTON_CLASS}>
                <RefreshIcon className="w-3.5 h-3.5" />
                <span>{t(loading ? 'common.loading' : 'common.refresh')}</span>
              </button>
              <button
                type="button"
                disabled={!workspaceReady}
                onClick={() => {
                  setBuilderOpen(true);
                }}
                className={PRIMARY_BUTTON_CLASS}
              >
                <span>{t('organization.view.newTeam')}</span>
              </button>
            </div>
          </div>

          <ul className="flex flex-wrap items-center gap-2 text-xs">
            <li className="px-3 py-1 rounded-xl bg-[var(--sidebar)] border border-[var(--card-border)] text-[var(--foreground)]">
              {t('organization.view.autoFormRule', { n: threshold })}
            </li>
            <li className="px-3 py-1 rounded-xl bg-[var(--sidebar)] border border-[var(--card-border)] text-[var(--foreground)]">
              {t('organization.view.electionSla')}
            </li>
            <li className="px-3 py-1 rounded-xl bg-[var(--sidebar)] border border-[var(--card-border)] text-[var(--foreground)]">
              {t('organization.view.voterRule')}
            </li>
          </ul>
        </header>

        <HardCapsStatusStrip teams={teams} workspaceReady={workspaceReady} />

        {/* 5-Step Progressive Onboarding Wizard <-> Step 5 CEO Operations Dashboard */}
        <AnimatePresence initial={false}>
          {isWizardVisible ? (
            <motion.div
              key="ceo-onboarding-flow"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            >
              <CeoOnboardingWizard
                key={`wizard-step-${String(wizardInitialStep)}`}
                workspaceId={workspaceId}
                workspaceName={workspaceName}
                workspaces={workspaces}
                initialStep={wizardInitialStep}
                excludedModelIds={effectiveExcludedModelIds}
                permissionLevel={effectivePermissionLevel}
                executionMode={executionMode}
                nativePickerAvailable={nativePickerAvailable}
                onChangeExcludedModelIds={handleExcludedModelIdsChange}
                onChangePermissionLevel={handlePermissionLevelChange}
                onSelectWorkspace={onSelectWorkspace}
                onPickDirectory={onPickDirectory}
                onCreateProject={onCreateProject}
                onCompleteOnboarding={handleCompleteOnboarding}
                onSkipToDashboard={
                  teams.length > 0 || activeMissionConfig !== null
                    ? () => {
                        setWizardModeOverride('dashboard');
                      }
                    : undefined
                }
              />
            </motion.div>
          ) : (
            <motion.div
              key="ceo-operations-dashboard-flow"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            >
              <CeoOperationsDashboard
                client={client}
                realtimeStore={realtimeStore}
                workspaceId={workspaceId}
                workspaceName={workspaceName}
                governance={governance}
                activeMissionConfig={activeMissionConfig}
                excludedModelIds={effectiveExcludedModelIds}
                permissionLevel={effectivePermissionLevel}
                executionMode={activeMissionConfig?.executionMode ?? executionMode}
                onChangeExcludedModelIds={handleExcludedModelIdsChange}
                onChangePermissionLevel={handlePermissionLevelChange}
                onReopenWizard={(step = 1) => {
                  setWizardInitialStep(step);
                  setWizardModeOverride('wizard');
                }}
                onOpenTeamBuilderModal={() => {
                  setBuilderOpen(true);
                }}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {error !== null ? (
          <div
            role="alert"
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]"
          >
            <AlertIcon className="w-3.5 h-3.5" />
            <span>{error}</span>
          </div>
        ) : null}
        {actionError !== null ? (
          <div
            role="alert"
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]"
          >
            <AlertIcon className="w-3.5 h-3.5" />
            <span>{actionError}</span>
          </div>
        ) : null}

        <div role="tablist" aria-label={t('organization.view.tabsAria')} className="flex flex-wrap items-center gap-1 border-b border-[var(--card-border)]">
          {TABS.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                id={`org-tab-${item.id}`}
                aria-selected={active}
                aria-controls={`org-panel-${item.id}`}
                onClick={() => {
                  setTab(item.id);
                }}
                className={
                  active
                    ? 'px-3.5 py-2 text-xs font-semibold text-[var(--foreground)] border-b-2 border-[var(--foreground)] -mb-px'
                    : 'px-3.5 py-2 text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] border-b-2 border-transparent -mb-px transition-colors duration-150'
                }
              >
                {t(item.labelKey)}
              </button>
            );
          })}
        </div>

        <div role="tabpanel" id={`org-panel-${tab}`} aria-labelledby={`org-tab-${tab}`}>
          {governance === null ? (
            <EmptyState
              title={t(loading ? 'organization.view.loadingGovernance' : 'organization.view.noGovernance')}
              description={t('organization.view.noGovernanceHint')}
            />
          ) : tab === 'teams' ? (
            <TeamsTab
              governance={governance}
              busyKey={busyKey}
              run={run}
              onStartElection={onStartElection}
              onDeleteTeam={onDeleteTeam}
              onElectionStarted={() => {
                setSelectedElectionId(null);
                setTab('election');
              }}
              onOpenBuilder={() => {
                setBuilderOpen(true);
              }}
            />
          ) : tab === 'election' ? (
            <ElectionTab
              governance={governance}
              busyKey={busyKey}
              run={run}
              selectedElectionId={selectedElectionId}
              onSelectElection={setSelectedElectionId}
              onCastElectionVote={onCastElectionVote}
              onAutoSimulate={onAutoSimulate}
            />
          ) : (
            <ProposalsTab
              governance={governance}
              workspaceReady={workspaceReady}
              busyKey={busyKey}
              run={run}
              onCreateProposal={onCreateProposal}
              onCastProposalVote={onCastProposalVote}
            />
          )}
        </div>

        <Phase14GovernancePanel />
      </div>

      {builderOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('organization.view.builderTitle')}
            className="w-full max-w-2xl max-h-[85vh] overflow-y-auto codex-scroll rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-[var(--shadow-floating)] space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('organization.view.builderTitle')}</h3>
              <button
                type="button"
                aria-label={t('organization.view.closeBuilder')}
                onClick={() => {
                  setBuilderOpen(false);
                }}
                className="p-1 rounded-lg hover:bg-[var(--secondary)] text-[var(--muted-foreground)]"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>
            <TeamBuilderForm
              profiles={profiles}
              excludedModelIds={effectiveExcludedModelIds}
              onCancel={() => {
                setBuilderOpen(false);
              }}
              onSubmit={async (req) => {
                await onCreateTeam(req);
                setBuilderOpen(false);
              }}
            />
          </div>
        </div>
      ) : null}
    </section>
  );
}
