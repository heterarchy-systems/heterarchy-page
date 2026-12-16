import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { NativeOrganizationTeam } from '../../../api/nativeOrganizationTypes';
import type { ScheduledJobItem } from '../../../api/types';
import { TW_FOCUS_RING } from '../../../styles/twTokens';
import { ArrowRightIcon, FolderOpenIcon } from '../../icons/MonolineIcons';
import type { AgentProfileView } from '../../types/uiModels';
import { TeamScheduleSummary } from '../TeamScheduleSummary';
import { isRetiredTeam, resolveProfileName } from '../organizationLedgerUi';
import type { ScheduleTeamTarget } from '../scheduledFormHelpers';
import { summarizeTeamModelMix } from './organizationModelBadges';
import type {
  TeamFolderActivityProjection,
  TeamFolderLiveStatus,
} from './organizationViewContracts';

export interface OrganizationOverviewTeamsGridProps {
  readonly organizationId: string;
  readonly teams: readonly NativeOrganizationTeam[];
  readonly profiles: readonly AgentProfileView[];
  readonly teamsById: ReadonlyMap<string, TeamFolderActivityProjection>;
  readonly readOnly: boolean;
  readonly schedules?: readonly ScheduledJobItem[] | undefined;
  readonly onScheduleTeam?: ((target: ScheduleTeamTarget) => void) | undefined;
  readonly onOpenTeamPage: (teamId: string) => void;
}

const STATUS_STYLE: Readonly<Record<TeamFolderLiveStatus, string>> = {
  working: 'bg-[var(--success-soft)] text-[var(--success)]',
  review: 'bg-[var(--warning-soft)] text-[var(--warning)]',
  completed: 'bg-[var(--link-soft)] text-[var(--link)]',
  retired: 'bg-[var(--secondary)] text-[var(--muted-foreground)]',
  idle: 'bg-[var(--secondary)] text-[var(--muted-foreground)]',
};

const STATUS_LABEL_KEY = {
  working: 'organization.folder.statusWorking',
  review: 'organization.folder.statusReview',
  completed: 'organization.folder.statusCompleted',
  retired: 'organization.team.stateRetired',
  idle: 'organization.team.stateActive',
} as const satisfies Record<TeamFolderLiveStatus, string>;

function resolveLeadershipLabel(
  t: TFunction,
  entry: NativeOrganizationTeam,
  profiles: readonly AgentProfileView[],
): string {
  const { leadership, members } = entry;
  if (leadership.state === 'LEADERLESS') return t('organization.team.leaderless');
  const leader = members.find((m) => m.participationId === leadership.leaderParticipationId);
  return t('organization.team.ledBy', {
    name: resolveProfileName(profiles, leadership.leaderProfileId, leader?.displayName ?? null),
  });
}

function resolveTilePreview(
  entry: NativeOrganizationTeam,
  activity: TeamFolderActivityProjection | undefined,
): string {
  const base = activity?.currentTask?.title ?? activity?.activeMission?.purpose ?? entry.team.purpose;
  const workingNames =
    activity?.members
      .filter((m) => m.status === 'working')
      .map((m) => m.displayName)
      .join(', ') ?? '';
  return workingNames.length > 0 ? `${workingNames} · ${base}` : base;
}

function OverviewTeamTile(props: {
  readonly organizationId: string;
  readonly entry: NativeOrganizationTeam;
  readonly profiles: readonly AgentProfileView[];
  readonly activity: TeamFolderActivityProjection | undefined;
  readonly readOnly: boolean;
  readonly hasScheduleSurface: boolean;
  readonly schedules?: readonly ScheduledJobItem[] | undefined;
  readonly onScheduleTeam?: ((target: ScheduleTeamTarget) => void) | undefined;
  readonly onOpen: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { entry, activity, profiles } = props;
  const { team, members, maxMembers } = entry;
  const retired = isRetiredTeam(entry);
  const status: TeamFolderLiveStatus = retired ? 'retired' : (activity?.status ?? 'idle');
  const modelMix = activity?.modelMix ?? summarizeTeamModelMix(members, profiles);
  const scheduleCallback = !props.readOnly && !retired ? props.onScheduleTeam : undefined;

  return (
    <article className="flex flex-col justify-between rounded-xl border border-[var(--card-border)] bg-[var(--background)]/55 hover:border-[var(--link)] transition-colors duration-150">
      <button
        type="button"
        data-testid={`org-overview-team-card-${team.teamId}`}
        onClick={props.onOpen}
        className={`group flex flex-col gap-2 p-3.5 text-left rounded-t-xl cursor-pointer ${TW_FOCUS_RING}`}
      >
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <FolderOpenIcon className="w-4 h-4 shrink-0 text-[var(--link)]" />
            <span className="text-sm font-semibold text-[var(--foreground)] truncate">{team.name}</span>
            <span className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
              {`${String(members.length)}/${String(maxMembers)}`}
            </span>
          </div>
          <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium shrink-0 ${STATUS_STYLE[status]}`}>
            {status === 'working' ? (
              <span className="relative flex w-2 h-2" aria-hidden="true">
                <span className="animate-ping absolute inset-0 rounded-full bg-[var(--success)] opacity-75" />
                <span className="relative inline-flex w-2 h-2 rounded-full bg-[var(--success)]" />
              </span>
            ) : null}
            <span>{t(STATUS_LABEL_KEY[status], { count: activity?.workingCount ?? 0 })}</span>
          </span>
        </div>

        <p className="text-xs text-[var(--muted-foreground)] line-clamp-1 leading-relaxed">
          {resolveTilePreview(entry, activity)}
        </p>

        <div className="pt-2 border-t border-[var(--card-border)] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono text-[var(--muted-foreground)] truncate">
              {modelMix.map((chip) => chip.label).join(' · ')}
            </span>
            <span data-testid={`org-team-leadership-${team.teamId}`} className="text-[var(--muted-foreground)] truncate">
              {resolveLeadershipLabel(t, entry, profiles)}
            </span>
          </div>
          <span className="inline-flex items-center gap-1 font-medium text-[var(--link)] shrink-0">
            <span>{t('organization.collab.openTeamPage')}</span>
            <ArrowRightIcon className="w-3 h-3 transition-transform duration-150 group-hover:translate-x-0.5" />
          </span>
        </div>
      </button>

      {props.hasScheduleSurface ? (
        <div className="px-3.5 py-2 border-t border-[var(--card-border)]">
          <TeamScheduleSummary
            organizationId={props.organizationId}
            teamId={team.teamId}
            schedules={props.schedules}
            onScheduleTeam={scheduleCallback}
            flat
          />
        </div>
      ) : null}
    </article>
  );
}

/** Compact overview folder tiles shown below the collaboration map on the Organization Overview page. */
export function OrganizationOverviewTeamsGrid(
  props: OrganizationOverviewTeamsGridProps,
): ReactElement {
  const { t } = useTranslation();
  const hasScheduleSurface = (props.schedules?.length ?? 0) > 0 || props.onScheduleTeam !== undefined;

  return (
    <section data-testid="org-overview-teams-grid" className="px-5 py-4 space-y-3 bg-[var(--card)]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--muted-foreground)]">
          {t('organization.collab.overviewFoldersHeading')}
        </span>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {props.teams.map((entry) => (
          <OverviewTeamTile
            key={entry.team.teamId}
            organizationId={props.organizationId}
            entry={entry}
            profiles={props.profiles}
            activity={props.teamsById.get(entry.team.teamId)}
            readOnly={props.readOnly}
            hasScheduleSurface={hasScheduleSurface}
            schedules={props.schedules}
            onScheduleTeam={props.onScheduleTeam}
            onOpen={() => props.onOpenTeamPage(entry.team.teamId)}
          />
        ))}
      </div>
    </section>
  );
}
