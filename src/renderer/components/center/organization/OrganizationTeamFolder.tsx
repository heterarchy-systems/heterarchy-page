import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { NativeOrganizationLedger, NativeOrganizationTeam } from '../../../api/nativeOrganizationTypes';
import type { ScheduledJobItem } from '../../../api/types';
import { TW_BTN_CANCEL_PILL, TW_BTN_DANGER_CONFIRM_PILL, TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_FOCUS_RING, TW_MODAL_BACKDROP, TW_MODAL_SURFACE } from '../../../styles/twTokens';
import { AlertIcon, ArrowLeftIcon, ExternalLinkIcon, FolderOpenIcon, GitBranchIcon, PackageBoxIcon, PlusIcon, TrashIcon } from '../../icons/MonolineIcons';
import type { AgentProfileView, WorkspaceSkillView } from '../../types/uiModels';
import type { OrganizationTeamActions } from '../organizationTeamExecution';
import { OrganizationTeamMemberList } from '../OrganizationTeamMemberList';
import { TeamDagLaunchForm } from '../TeamDagLaunchForm';
import { TeamMemberAddForm } from '../TeamMemberAddForm';
import { TeamScheduleSummary } from '../TeamScheduleSummary';
import { countedAgentProfileIds, describeOrganizationError, eligibleMemberProfiles, isRetiredTeam, remainingAgentSlots, resolveProfileName } from '../organizationLedgerUi';
import type { ScheduleTeamTarget } from '../scheduledFormHelpers';
import { EngineGlyph } from './OrganizationModelPill';
import { summarizeTeamModelMix } from './organizationModelBadges';
import type { TeamActiveTaskSummary, TeamFolderActivityProjection, TeamFolderLiveStatus, TeamModelMixChip } from './organizationViewContracts';
import {
  RemovedMemberUndoBanner,
  RemoveTeamMemberDialog,
} from './RemoveTeamMemberDialog';
import {
  buildRemoveTargetFromTeamEntry,
  type RemoveTeamMemberTarget,
} from './removeTeamMemberTarget';
import { FolderStopTeamButton } from './OrganizationStopControls';
import { hasOpenTeamRun, hasOwnedOpenTeamRun } from './useOrganizationLiveSync';
import type { SnapshotStreamClient } from '../../../stores/streamBufferStore';
import { TeamFolderActivityPanel } from './TeamFolderActivityPanel';
import type { InspectorTabId } from './TeamMemberInspectorTabs';

export interface OrganizationTeamFolderProps {
  readonly entry: NativeOrganizationTeam;
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly activity?: TeamFolderActivityProjection | undefined;
  readonly streamClient?: SnapshotStreamClient | undefined;
  readonly selectedRunId?: string | null | undefined;
  readonly selectedMemberProfileId?: string | null | undefined;
  readonly initialInspectorTab?: InspectorTabId | undefined;
  readonly focusTabNonce?: number | undefined;
  readonly onBackToOverview?: (() => void) | undefined;
  readonly onSelectRunId?: ((dagRunId: string | null) => void) | undefined;
  readonly onSelectMemberProfile?: ((profileId: string | null) => void) | undefined;
  readonly onOpenRunInWorkbench?: ((dagRunId: string, profileId?: string | null) => void) | undefined;
  readonly onJumpToRecipient?:
    | ((toTeamId: string | null, toProfileId: string | null, initialTab?: InspectorTabId) => void)
    | undefined;
  readonly readOnly: boolean;
  readonly actions: OrganizationTeamActions;
  readonly schedules?: readonly ScheduledJobItem[] | undefined;
  readonly onScheduleTeam?: ((target: ScheduleTeamTarget) => void) | undefined;
  readonly onSaveTeamAsPreset?: ((entry: NativeOrganizationTeam) => Promise<void>) | undefined;
  readonly onRequestDeleteTeam?: ((entry: NativeOrganizationTeam) => void) | undefined;
  readonly stoppingTeam?: boolean | undefined;
  readonly onStopTeam?: ((teamId: string) => void) | undefined;
  readonly liveSyncActive?: boolean | undefined;
  readonly stopAllAction?: ReactElement | null | undefined;
}

type FolderPanel = 'none' | 'add' | 'launch';

const FOLDER_STATUS_STYLE: Readonly<Record<TeamFolderLiveStatus, string>> = {
  working: 'bg-[var(--success-soft)] text-[var(--success)]',
  review: 'bg-[var(--warning-soft)] text-[var(--warning)]',
  completed: 'bg-[var(--link-soft)] text-[var(--link)]',
  retired: 'bg-[var(--secondary)] text-[var(--muted-foreground)]',
  idle: 'bg-[var(--secondary)] text-[var(--muted-foreground)]',
};

const FOLDER_STATUS_LABEL_KEY = {
  working: 'organization.folder.statusWorking',
  review: 'organization.folder.statusReview',
  completed: 'organization.folder.statusCompleted',
  retired: 'organization.team.stateRetired',
  idle: 'organization.folder.statusIdle',
} as const satisfies Record<TeamFolderLiveStatus, string>;

function useFolderAction() {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = (action: () => Promise<void>, onDone?: () => void): void => {
    setBusy(true);
    setError(null);
    void action().then(() => onDone?.()).catch((f: unknown) => setError(describeOrganizationError(t, f))).finally(() => setBusy(false));
  };
  return { busy, error, run };
}

function addMemberCandidates(ledger: NativeOrganizationLedger, profiles: readonly AgentProfileView[]) {
  const eligible = eligibleMemberProfiles(ledger, profiles);
  if (remainingAgentSlots(ledger.capacity) > 0) return { candidates: eligible, capBlocked: false };
  const counted = countedAgentProfileIds(ledger);
  const candidates = eligible.filter((p) => counted.has(p.profileId));
  return { candidates, capBlocked: candidates.length < eligible.length };
}

function addMemberBlockReason(t: TFunction, entry: NativeOrganizationTeam, ledger: NativeOrganizationLedger, candidates: { readonly candidates: readonly AgentProfileView[]; readonly capBlocked: boolean }): string | null {
  if (entry.members.length >= entry.maxMembers) return t('organization.team.teamFull', { max: entry.maxMembers });
  if (candidates.candidates.length > 0) return null;
  return candidates.capBlocked ? t('organization.team.agentCapReached', { limit: ledger.capacity.agentsLimit }) : t('organization.team.noEligible');
}

function leadershipLine(t: TFunction, entry: NativeOrganizationTeam, profiles: readonly AgentProfileView[]): string {
  const { leadership, members } = entry;
  if (leadership.state === 'LEADERLESS') return t('organization.team.leaderless');
  const leader = members.find((m) => m.participationId === leadership.leaderParticipationId);
  return t('organization.team.ledBy', { name: resolveProfileName(profiles, leadership.leaderProfileId, leader?.displayName ?? null) });
}

function RetireTeamDialog(props: { readonly teamName: string; readonly teamsLimit: number; readonly busy: boolean; readonly onCancel: () => void; readonly onConfirm: () => void }): ReactElement {
  const { t } = useTranslation();
  return (
    <div className={TW_MODAL_BACKDROP}>
      <div role="alertdialog" aria-modal="true" aria-label={t('organization.team.retireTitle', { name: props.teamName })} className={TW_MODAL_SURFACE}>
        <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('organization.team.retireTitle', { name: props.teamName })}</h3>
        <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{t('organization.team.retireBody', { limit: props.teamsLimit })}</p>
        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={props.onCancel} className={TW_BTN_CANCEL_PILL}>{t('common.cancel')}</button>
          <button type="button" disabled={props.busy} onClick={props.onConfirm} className={TW_BTN_DANGER_CONFIRM_PILL}>{t('organization.team.retire')}</button>
        </div>
      </div>
    </div>
  );
}

function FolderBreadcrumbRow(props: {
  readonly teamName: string;
  readonly onBackToOverview?: (() => void) | undefined;
  readonly stopAllAction?: ReactElement | null | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  if (props.onBackToOverview === undefined && props.stopAllAction === undefined) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
      {props.onBackToOverview !== undefined ? (
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="org-team-back-to-overview"
            onClick={props.onBackToOverview}
            className={`inline-flex items-center gap-1.5 text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--link)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
          >
            <ArrowLeftIcon className="w-3.5 h-3.5" />
            <span>{t('organization.collab.backToOverview')}</span>
          </button>
          <span className="text-[var(--muted-foreground)]/50">/</span>
          <span className="font-semibold text-[var(--foreground)]">{props.teamName}</span>
        </div>
      ) : (
        <span />
      )}
      {props.stopAllAction ?? null}
    </div>
  );
}

function FolderLiveSyncPill(props: {
  readonly teamId: string;
  readonly visible: boolean;
}): ReactElement | null {
  if (!props.visible) return null;
  return (
    <span
      data-testid={`org-team-live-sync-${props.teamId}`}
      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[var(--success-soft)] text-[11px] font-medium text-[var(--success)]"
    >
      <span className="relative flex w-1.5 h-1.5" aria-hidden="true">
        <span className="animate-ping absolute inline-flex w-full h-full rounded-full bg-[var(--success)] opacity-75" />
        <span className="relative inline-flex w-1.5 h-1.5 rounded-full bg-[var(--success)]" />
      </span>
      <span>실시간 동기화 중</span>
    </span>
  );
}

function FolderHeaderActions(props: {
  readonly teamId: string;
  readonly memberCount: number;
  readonly editable: boolean;
  readonly addBlockReason: string | null;
  readonly hasOpenRun: boolean;
  readonly canStopTeam: boolean;
  readonly stoppingTeam?: boolean | undefined;
  readonly onToggleLaunch: () => void;
  readonly onStopTeam?: (() => void) | undefined;
  readonly onToggleAdd: () => void;
  readonly onSavePreset?: (() => void) | undefined;
  readonly onRequestRetire: () => void;
  readonly onRequestDelete?: (() => void) | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!props.editable && props.onRequestDelete === undefined) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 shrink-0">
      {props.editable ? (
        <>
          <button type="button" data-testid={`org-launch-team-dag-${props.teamId}`} disabled={props.memberCount === 0} title={props.memberCount === 0 ? t('organization.team.runNeedsMembers') : undefined} onClick={props.onToggleLaunch} className={`${TW_BTN_PRIMARY} ${TW_FOCUS_RING}`}>
            <GitBranchIcon className="w-3.5 h-3.5" />
            <span>{t('organization.team.runDag')}</span>
          </button>
          {props.canStopTeam && props.onStopTeam !== undefined ? (
            <FolderStopTeamButton
              teamId={props.teamId}
              busy={props.stoppingTeam}
              onStop={props.onStopTeam}
            />
          ) : null}
          <button type="button" disabled={props.addBlockReason !== null} title={props.addBlockReason ?? undefined} onClick={props.onToggleAdd} className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING}`}>
            <PlusIcon className="w-3.5 h-3.5" />
            <span>{t('organization.team.addMember')}</span>
          </button>
          {props.onSavePreset !== undefined && props.memberCount >= 2 ? (
            <button
              type="button"
              data-testid={`org-save-team-preset-${props.teamId}`}
              onClick={props.onSavePreset}
              className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING}`}
            >
              <PackageBoxIcon className="w-3.5 h-3.5" />
              <span>{t('organization.team.savePreset')}</span>
            </button>
          ) : null}
          <button type="button" onClick={props.onRequestRetire} className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING}`}>
            <span>{t('organization.team.retire')}</span>
          </button>
        </>
      ) : null}
      {props.onRequestDelete !== undefined ? (
        <button
          type="button"
          data-testid={`org-delete-team-${props.teamId}`}
          onClick={props.onRequestDelete}
          className={`${TW_BTN_SECONDARY} text-[var(--error)] hover:border-[var(--error)]/40 ${TW_FOCUS_RING}`}
        >
          <TrashIcon className="w-3.5 h-3.5" />
          <span>{t('organization.team.delete')}</span>
        </button>
      ) : null}
    </div>
  );
}

function FolderHeaderBar(props: {
  readonly entry: NativeOrganizationTeam;
  readonly status: TeamFolderLiveStatus;
  readonly workingCount: number;
  readonly modelMix: readonly TeamModelMixChip[];
  readonly leadershipText: string;
  readonly editable: boolean;
  readonly addBlockReason: string | null;
  readonly onBackToOverview?: (() => void) | undefined;
  readonly onToggleLaunch: () => void;
  readonly onToggleAdd: () => void;
  readonly onRequestRetire: () => void;
  readonly onSavePreset?: (() => void) | undefined;
  readonly onRequestDelete?: (() => void) | undefined;
  readonly hasOpenRun: boolean;
  readonly canStopTeam: boolean;
  readonly stoppingTeam?: boolean | undefined;
  readonly onStopTeam?: (() => void) | undefined;
  readonly liveSyncActive?: boolean | undefined;
  readonly stopAllAction?: ReactElement | null | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const { team, members, maxMembers } = props.entry;
  const statusLabelKey =
    props.status === 'working' && props.workingCount === 0
      ? 'organization.folder.statusWorkingLead'
      : FOLDER_STATUS_LABEL_KEY[props.status];

  return (
    <header className="space-y-2">
      <FolderBreadcrumbRow
        teamName={team.name}
        onBackToOverview={props.onBackToOverview}
        stopAllAction={props.stopAllAction}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
          <FolderOpenIcon className="w-4 h-4 shrink-0 text-[var(--link)]" />
          <h3 className="text-base font-semibold text-[var(--foreground)] truncate">{team.name}</h3>
          <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium ${FOLDER_STATUS_STYLE[props.status]}`}>
            {props.status === 'working' ? (
              <span className="relative flex w-2 h-2" aria-hidden="true">
                <span className="animate-ping absolute inline-flex w-full h-full rounded-full bg-[var(--success)] opacity-75" />
                <span className="relative inline-flex w-2 h-2 rounded-full bg-[var(--success)]" />
              </span>
            ) : null}
            <span>{t(statusLabelKey, { count: props.workingCount })}</span>
          </span>
          <FolderLiveSyncPill
            teamId={team.teamId}
            visible={props.liveSyncActive === true && (props.status === 'working' || props.hasOpenRun)}
          />
          <span className="font-mono text-xs font-medium text-[var(--muted-foreground)] tabular-nums">({String(members.length)}/{String(maxMembers)})</span>
          {props.modelMix.map((chip) => (
            <span key={chip.engine} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--secondary)] font-mono text-xs text-[var(--muted-foreground)] tabular-nums">
              <EngineGlyph engine={chip.engine} />
              <span>{chip.label}</span>
            </span>
          ))}
          <span data-testid={`org-team-leadership-${team.teamId}`} className="text-xs text-[var(--muted-foreground)]">{props.leadershipText}</span>
        </div>
        <FolderHeaderActions
          teamId={team.teamId}
          memberCount={members.length}
          editable={props.editable}
          addBlockReason={props.addBlockReason}
          hasOpenRun={props.hasOpenRun}
          canStopTeam={props.canStopTeam}
          stoppingTeam={props.stoppingTeam}
          onToggleLaunch={props.onToggleLaunch}
          onStopTeam={props.onStopTeam}
          onToggleAdd={props.onToggleAdd}
          onSavePreset={props.onSavePreset}
          onRequestRetire={props.onRequestRetire}
          onRequestDelete={props.onRequestDelete}
        />
      </div>
    </header>
  );
}

function collectTeamTasks(activity: TeamFolderActivityProjection | undefined): readonly TeamActiveTaskSummary[] {
  if (activity === undefined) return [];
  const list: TeamActiveTaskSummary[] = [];
  const seen = new Set<string>();
  if (activity.currentTask !== null) {
    list.push(activity.currentTask);
    seen.add(activity.currentTask.dagRunId);
  }
  for (const item of activity.recentTasks) {
    if (!seen.has(item.dagRunId)) {
      list.push(item);
      seen.add(item.dagRunId);
    }
  }
  return list;
}

function formatTaskObservationTime(timeMs: number): string {
  return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(timeMs);
}

function buildTaskObservationLabels(
  task: TeamActiveTaskSummary | null,
  t: TFunction,
): readonly string[] {
  if (task === null) return [];
  const labels: string[] = [];
  if (task.latestEventAtMs !== null && task.latestEventAtMs !== undefined) {
    labels.push(t('organization.folder.latestRunEvent', {
      time: formatTaskObservationTime(task.latestEventAtMs),
    }));
  }
  if (task.latestMemberUpdateAtMs !== null && task.latestMemberUpdateAtMs !== undefined) {
    labels.push(t('organization.folder.latestMemberUpdate', {
      time: formatTaskObservationTime(task.latestMemberUpdateAtMs),
    }));
  }
  if (task.latestOutcomeAtMs !== null && task.latestOutcomeAtMs !== undefined) {
    labels.push(t('organization.folder.latestOutcome', {
      time: formatTaskObservationTime(task.latestOutcomeAtMs),
    }));
  }
  const waitingReason = task.waitingReason ?? null;
  if (waitingReason?.kind === 'human_review') {
    labels.push(waitingReason.detail === null
      ? t('organization.folder.waitingOwnerReview') + ' · ' + t('organization.folder.waitingReasonUnknown')
      : t('organization.folder.waitingOwnerReviewReason', { reason: waitingReason.detail }));
  } else if (waitingReason?.kind === 'paused') {
    labels.push(t('organization.folder.driverPaused') + ' · ' + t('organization.folder.waitingReasonUnknown'));
  }
  return labels;
}

function FolderMetadataStrip(props: {
  readonly organizationId: string;
  readonly teamId: string;
  readonly purpose: string;
  readonly activeMission: TeamFolderActivityProjection['activeMission'];
  readonly activity: TeamFolderActivityProjection | undefined;
  readonly selectedRunId?: string | null | undefined;
  readonly editable: boolean;
  readonly schedules?: readonly ScheduledJobItem[] | undefined;
  readonly onSelectRunId?: ((dagRunId: string | null) => void) | undefined;
  readonly onScheduleTeam?: ((target: ScheduleTeamTarget) => void) | undefined;
  readonly onOpenRunInWorkbench?: ((dagRunId: string, profileId?: string | null) => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const { activeMission, activity, purpose } = props;
  const missionPurpose = activeMission?.purpose ?? purpose;
  const currentTask = activity?.currentTask ?? null;
  const teamTasks = collectTeamTasks(activity);
  const observations = buildTaskObservationLabels(currentTask, t);
  const purposeKey = activeMission !== null ? 'organization.folder.activeMissionHeading' : 'organization.folder.purposeHeading';

  return (
    <div className="space-y-2 text-xs">
      {missionPurpose.length > 0 || activeMission !== null ? (
        <div className="flex flex-wrap items-center gap-2 text-[var(--muted-foreground)]">
          <span className="font-medium">{t(purposeKey)}</span>
          {activeMission !== null ? (
            <span className="px-1.5 py-0.5 rounded-lg bg-[var(--link-soft)] font-mono text-xs font-medium text-[var(--link)]">
              {activeMission.planState ?? activeMission.state}
            </span>
          ) : null}
          {missionPurpose.length > 0 ? (
            <span className="text-[var(--foreground)]">{missionPurpose}</span>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2 rounded-2xl bg-[var(--secondary)]/30">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="font-medium text-[var(--muted-foreground)]">
            {t('organization.folder.currentTaskHeading')}
          </span>
          {currentTask !== null ? (
            <>
              <span className="font-medium text-[var(--foreground)] truncate max-w-md">
                {currentTask.title}
              </span>
              <span className="font-mono text-[var(--muted-foreground)] tabular-nums">
                {t('organization.folder.taskProgress', {
                  turns: currentTask.turnsUsed,
                  maxTurns: currentTask.maxTurns,
                  completed: currentTask.completedMemberCount,
                  total: currentTask.totalParticipatingCount,
                })}
              </span>
              {props.onOpenRunInWorkbench !== undefined ? (
                <button
                  type="button"
                  onClick={() => props.onOpenRunInWorkbench?.(currentTask.dagRunId, null)}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg font-medium text-[var(--link)] hover:bg-[var(--link-soft)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
                >
                  <ExternalLinkIcon className="w-3 h-3" />
                  <span>{t('organization.folder.openInWorkbench')}</span>
                </button>
              ) : null}
            </>
          ) : (
            <span className="text-[var(--muted-foreground)]">
              {t('organization.folder.noActiveTask')}
            </span>
          )}
          {teamTasks.length > 1 && props.onSelectRunId !== undefined ? (
            <select
              aria-label={t('organization.collab.switchTaskLabel')}
              value={props.selectedRunId ?? currentTask?.dagRunId ?? ''}
              onChange={(e) => props.onSelectRunId?.(e.target.value === '' ? null : e.target.value)}
              className={`h-6 max-w-52 px-2 truncate rounded-lg bg-[var(--background)]/85 text-xs text-[var(--foreground)] cursor-pointer ${TW_FOCUS_RING}`}
            >
              {teamTasks.map((task) => (
                <option key={task.dagRunId} value={task.dagRunId}>
                  {task.title}
                </option>
              ))}
            </select>
          ) : null}
        </div>

        {observations.length === 0 ? null : (
          <p className="basis-full text-[11px] text-[var(--muted-foreground)]">
            {observations.join(' · ')}
          </p>
        )}

        <div className="shrink-0">
          <TeamScheduleSummary
            organizationId={props.organizationId}
            teamId={props.teamId}
            schedules={props.schedules}
            onScheduleTeam={props.editable ? props.onScheduleTeam : undefined}
            flat
          />
        </div>
      </div>
    </div>
  );
}

function FolderInlineFormsBand({ folderProps, editable, panel, addableCandidates, addBlockReason, busy, error, onClosePanel, run }: {
  readonly folderProps: OrganizationTeamFolderProps;
  readonly editable: boolean;
  readonly panel: FolderPanel;
  readonly addableCandidates: readonly AgentProfileView[];
  readonly addBlockReason: string | null;
  readonly busy: boolean;
  readonly error: string | null;
  readonly onClosePanel: () => void;
  readonly run: (action: () => Promise<void>, onDone?: () => void) => void;
}): ReactElement | null {
  const { entry, ledger, availableSkills, actions } = folderProps;
  const { team, members } = entry;
  const showAdd = editable && panel === 'add' && addBlockReason === null;
  const showLaunch = editable && panel === 'launch';
  if (error === null && !showAdd && !showLaunch) return null;

  return (
    <div className="p-4 rounded-2xl bg-[var(--secondary)]/30 space-y-3">
      {error !== null ? (
        <div role="alert" className="flex items-start gap-2 px-3 py-2 rounded-xl bg-[var(--error-soft)] text-xs text-[var(--error)]">
          <AlertIcon className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      ) : null}
      {showAdd ? (
        <TeamMemberAddForm teamId={team.teamId} candidates={addableCandidates} availableSkills={availableSkills} busy={busy} onCancel={onClosePanel} onSubmit={(input) => run(() => actions.addMember(team.teamId, { expectedTeamRevision: team.revision, ...input }), onClosePanel)} />
      ) : null}
      {showLaunch ? (
        <TeamDagLaunchForm teamId={team.teamId} teamName={team.name} defaultPrompt={team.purpose} busy={busy} onCancel={onClosePanel} onSubmit={(sub) => run(() => actions.launchTeamDag({ organizationId: ledger.organization.organizationId, teamId: team.teamId, teamName: team.name, memberCount: members.length, ...sub }), onClosePanel)} />
      ) : null}
    </div>
  );
}

function resolveUndoMemberTarget(
  editable: boolean,
  entry: NativeOrganizationTeam,
  lastRemoved: RemoveTeamMemberTarget | null,
): RemoveTeamMemberTarget | null {
  if (!editable || lastRemoved === null) return null;
  return entry.members.some((m) => m.profileId === lastRemoved.profileId) ? null : lastRemoved;
}

function FolderDialogsHost(props: {
  readonly entry: NativeOrganizationTeam;
  readonly teamsLimit: number;
  readonly busy: boolean;
  readonly pendingRemove: RemoveTeamMemberTarget | null;
  readonly confirmRetire: boolean;
  readonly actions: OrganizationTeamActions;
  readonly run: (action: () => Promise<void>, onDone?: () => void) => void;
  readonly onCancelRemove: () => void;
  readonly onRemovedMember: (target: RemoveTeamMemberTarget) => void;
  readonly onCloseRetire: () => void;
}): ReactElement {
  const { entry, actions, run } = props;
  return (
    <>
      {props.pendingRemove !== null ? (
        <RemoveTeamMemberDialog
          teamName={entry.team.name}
          currentMemberCount={entry.members.length}
          target={props.pendingRemove}
          busy={props.busy}
          onCancel={props.onCancelRemove}
          onConfirm={() => {
            const target = props.pendingRemove;
            if (target === null) return;
            props.onCancelRemove();
            run(
              () =>
                actions.removeMember(entry.team.teamId, {
                  expectedTeamRevision: entry.team.revision,
                  participationId: target.participationId,
                }),
              () => props.onRemovedMember(target),
            );
          }}
        />
      ) : null}
      {props.confirmRetire ? (
        <RetireTeamDialog
          teamName={entry.team.name}
          teamsLimit={props.teamsLimit}
          busy={props.busy}
          onCancel={props.onCloseRetire}
          onConfirm={() => {
            props.onCloseRetire();
            run(() => actions.retireTeam(entry.team.teamId, entry.team.revision));
          }}
        />
      ) : null}
    </>
  );
}

/** Dedicated full-panel Team Page with breadcrumb, naturally absorbed task switcher, and live workforce stations. */
export function OrganizationTeamFolder(props: OrganizationTeamFolderProps): ReactElement {
  const { entry, ledger, profiles, activity, actions } = props;
  const { t } = useTranslation();
  const [panel, setPanel] = useState<FolderPanel>('none');
  const [confirmRetire, setConfirmRetire] = useState(false);
  const [pendingRemove, setPendingRemove] = useState<RemoveTeamMemberTarget | null>(null);
  const [lastRemoved, setLastRemoved] = useState<RemoveTeamMemberTarget | null>(null);
  const { busy, error, run } = useFolderAction();

  const retired = isRetiredTeam(entry);
  const editable = !props.readOnly && !retired;
  const addable = addMemberCandidates(ledger, profiles);
  const addBlockReason = addMemberBlockReason(t, entry, ledger, addable);
  const status: TeamFolderLiveStatus = retired ? 'retired' : (activity?.status ?? 'idle');
  const modelMix = activity?.modelMix ?? summarizeTeamModelMix(entry.members, profiles);
  const undoTarget = resolveUndoMemberTarget(editable, entry, lastRemoved);
  const savePresetHandler = props.onSaveTeamAsPreset;
  const deleteHandler = props.onRequestDeleteTeam;
  const stopHandler = props.onStopTeam;
  const canStopTeam = hasOwnedOpenTeamRun(activity, entry.team.teamId);

  const requestRemoveMember = (participationId: string): void => {
    setPendingRemove(buildRemoveTargetFromTeamEntry(entry, profiles, participationId));
  };

  return (
    <article id={`org-team-folder-${entry.team.teamId}`} data-testid={`org-team-folder-${entry.team.teamId}`} aria-label={t('organization.team.aria', { name: entry.team.name })} className="flex flex-col min-w-0 space-y-4">
      <FolderHeaderBar
        entry={entry}
        status={status}
        workingCount={activity?.workingCount ?? 0}
        modelMix={modelMix}
        leadershipText={leadershipLine(t, entry, profiles)}
        editable={editable}
        addBlockReason={addBlockReason}
        onBackToOverview={props.onBackToOverview}
        onToggleLaunch={() => setPanel((prev) => (prev === 'launch' ? 'none' : 'launch'))}
        onToggleAdd={() => setPanel((prev) => (prev === 'add' ? 'none' : 'add'))}
        onRequestRetire={() => setConfirmRetire(true)}
        onSavePreset={savePresetHandler !== undefined ? () => run(() => savePresetHandler(entry)) : undefined}
        onRequestDelete={deleteHandler !== undefined ? () => deleteHandler(entry) : undefined}
        hasOpenRun={hasOpenTeamRun(activity)}
        canStopTeam={canStopTeam}
        stoppingTeam={props.stoppingTeam}
        onStopTeam={
          editable && canStopTeam && stopHandler !== undefined
            ? () => stopHandler(entry.team.teamId)
            : undefined
        }
        liveSyncActive={props.liveSyncActive}
        stopAllAction={props.stopAllAction}
      />
      {undoTarget !== null ? (
        <RemovedMemberUndoBanner
          teamName={entry.team.name}
          target={undoTarget}
          busy={busy}
          onDismiss={() => setLastRemoved(null)}
          onUndo={() => {
            if (undoTarget.profileId === null) return;
            const profileId = undoTarget.profileId;
            run(
              () =>
                actions.addMember(entry.team.teamId, {
                  expectedTeamRevision: entry.team.revision,
                  profileId,
                  role: undoTarget.role,
                  personaSkillId: undoTarget.personaSkillId,
                }),
              () => setLastRemoved(null),
            );
          }}
        />
      ) : null}
      <FolderMetadataStrip organizationId={ledger.organization.organizationId} teamId={entry.team.teamId} purpose={entry.team.purpose} activeMission={activity?.activeMission ?? null} activity={activity} selectedRunId={props.selectedRunId} editable={editable} schedules={props.schedules} onSelectRunId={props.onSelectRunId} onScheduleTeam={props.onScheduleTeam} onOpenRunInWorkbench={props.onOpenRunInWorkbench} />
      <FolderInlineFormsBand folderProps={props} editable={editable} panel={panel} addableCandidates={addable.candidates} addBlockReason={addBlockReason} busy={busy} error={error} onClosePanel={() => setPanel('none')} run={run} />
      {activity !== undefined ? (
        <TeamFolderActivityPanel
          teamName={entry.team.name}
          maxMembers={entry.maxMembers}
          activity={activity}
          streamClient={props.streamClient}
          selectedMemberProfileId={props.selectedMemberProfileId}
          initialInspectorTab={props.initialInspectorTab}
          focusTabNonce={props.focusTabNonce}
          onSelectMemberProfile={props.onSelectMemberProfile}
          editable={editable}
          busy={busy}
          onRemoveMember={requestRemoveMember}
          onOpenRunInWorkbench={props.onOpenRunInWorkbench}
          onJumpToRecipient={props.onJumpToRecipient}
        />
      ) : (
        <div className="py-2"><OrganizationTeamMemberList entry={entry} profiles={profiles} editable={editable} busy={busy} onRemove={requestRemoveMember} /></div>
      )}
      <FolderDialogsHost
        entry={entry}
        teamsLimit={ledger.capacity.teamsLimit}
        busy={busy}
        pendingRemove={pendingRemove}
        confirmRetire={confirmRetire}
        actions={actions}
        run={run}
        onCancelRemove={() => setPendingRemove(null)}
        onRemovedMember={setLastRemoved}
        onCloseRetire={() => setConfirmRetire(false)}
      />
    </article>
  );
}
