import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { NativeOrganizationLedger, NativeOrganizationTeam } from '../../../api/nativeOrganizationTypes';
import type { ScheduledJobItem } from '../../../api/types';
import {
  TW_BTN_CANCEL_PILL,
  TW_BTN_DANGER_CONFIRM_PILL,
  TW_BTN_PRIMARY,
  TW_BTN_SECONDARY,
  TW_CARD,
  TW_MODAL_BACKDROP,
  TW_MODAL_SURFACE,
} from '../../../styles/twTokens';
import {
  AlertIcon,
  ChevronRightIcon,
  ExternalLinkIcon,
  FolderClosedIcon,
  FolderOpenIcon,
  GitBranchIcon,
  PlusIcon,
} from '../../icons/MonolineIcons';
import type { AgentProfileView, WorkspaceSkillView } from '../../types/uiModels';
import type { OrganizationTeamActions } from '../OrganizationTeamCard';
import { OrganizationTeamMemberList } from '../OrganizationTeamMemberList';
import { TeamDagLaunchForm } from '../TeamDagLaunchForm';
import { TeamMemberAddForm } from '../TeamMemberAddForm';
import { TeamScheduleSummary } from '../TeamScheduleSummary';
import {
  countedAgentProfileIds,
  describeOrganizationError,
  eligibleMemberProfiles,
  isRetiredTeam,
  remainingAgentSlots,
  resolveProfileName,
} from '../organizationLedgerUi';
import type { ScheduleTeamTarget } from '../scheduledFormHelpers';
import { EngineGlyph } from './OrganizationModelPill';
import { summarizeTeamModelMix } from './organizationModelBadges';
import type { TeamFolderActivityProjection, TeamFolderLiveStatus, TeamModelMixChip } from './organizationViewContracts';
import { TeamFolderActivityPanel } from './TeamFolderActivityPanel';

export interface OrganizationTeamFolderProps {
  readonly entry: NativeOrganizationTeam;
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly activity?: TeamFolderActivityProjection | undefined;
  readonly expanded: boolean;
  readonly selectedMemberProfileId?: string | null | undefined;
  readonly onToggleExpand: () => void;
  readonly onSelectMemberProfile?: ((profileId: string | null) => void) | undefined;
  readonly onOpenRunInWorkbench?: ((dagRunId: string, profileId?: string | null) => void) | undefined;
  readonly onJumpToRecipient?: ((toTeamId: string | null, toProfileId: string | null) => void) | undefined;
  readonly readOnly: boolean;
  readonly actions: OrganizationTeamActions;
  readonly schedules?: readonly ScheduledJobItem[] | undefined;
  readonly onScheduleTeam?: ((target: ScheduleTeamTarget) => void) | undefined;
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
  idle: 'organization.team.stateActive',
} as const satisfies Record<TeamFolderLiveStatus, string>;

function useFolderAction(): { readonly busy: boolean; readonly error: string | null; readonly run: (action: () => Promise<void>, onDone?: () => void) => void } {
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

function addMemberCandidates(ledger: NativeOrganizationLedger, profiles: readonly AgentProfileView[]): { readonly candidates: readonly AgentProfileView[]; readonly capBlocked: boolean } {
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

function FolderHeader({ entry, expanded, status, workingCount, modelMix, editable, addBlockReason, onToggleExpand, onToggleLaunch, onToggleAdd, onRequestRetire }: {
  readonly entry: NativeOrganizationTeam;
  readonly expanded: boolean;
  readonly status: TeamFolderLiveStatus;
  readonly workingCount: number;
  readonly modelMix: readonly TeamModelMixChip[];
  readonly editable: boolean;
  readonly addBlockReason: string | null;
  readonly onToggleExpand: () => void;
  readonly onToggleLaunch: () => void;
  readonly onToggleAdd: () => void;
  readonly onRequestRetire: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { team, members, maxMembers } = entry;
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
        <button type="button" data-testid={`org-team-folder-toggle-${team.teamId}`} aria-expanded={expanded} aria-label={t('organization.folder.openFolderAria', { name: team.name })} onClick={onToggleExpand} className="inline-flex items-center gap-2 min-w-0 text-left rounded-xl px-1.5 py-1 -ml-1.5 hover:bg-[var(--secondary)]/70 transition-colors duration-150 cursor-pointer">
          <ChevronRightIcon className={`w-3.5 h-3.5 text-[var(--muted-foreground)] shrink-0 transition-transform duration-150 ${expanded ? 'rotate-90' : ''}`} />
          {expanded ? <FolderOpenIcon className="w-4 h-4 text-[var(--link)] shrink-0" /> : <FolderClosedIcon className="w-4 h-4 text-[var(--muted-foreground)] shrink-0" />}
          <h3 className="text-sm font-semibold text-[var(--foreground)] truncate">{team.name}</h3>
        </button>
        <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium ${FOLDER_STATUS_STYLE[status]}`}>
          {status === 'working' ? (
            <span className="relative flex h-2 w-2" aria-hidden="true">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--success)] opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-[var(--success)]" />
            </span>
          ) : null}
          <span>{t(FOLDER_STATUS_LABEL_KEY[status], { count: workingCount })}</span>
        </span>
        <span className="font-mono text-[11px] font-medium text-[var(--muted-foreground)] tabular-nums">({String(members.length)}/{String(maxMembers)})</span>
        {modelMix.map((chip) => (
          <span key={chip.engine} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[var(--card-border)] bg-[var(--background)] font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
            <EngineGlyph engine={chip.engine} />
            <span>{chip.label}</span>
          </span>
        ))}
      </div>
      {editable ? (
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button type="button" data-testid={`org-launch-team-dag-${team.teamId}`} disabled={members.length === 0} title={members.length === 0 ? t('organization.team.runNeedsMembers') : undefined} onClick={onToggleLaunch} className={TW_BTN_PRIMARY}>
            <GitBranchIcon className="w-3.5 h-3.5" />
            <span>{t('organization.team.runDag')}</span>
          </button>
          <button type="button" disabled={addBlockReason !== null} title={addBlockReason ?? undefined} onClick={onToggleAdd} className={TW_BTN_SECONDARY}>
            <PlusIcon className="w-3.5 h-3.5" />
            <span>{t('organization.team.addMember')}</span>
          </button>
          <button type="button" onClick={onRequestRetire} className={TW_BTN_SECONDARY}>
            <span>{t('organization.team.retire')}</span>
          </button>
        </div>
      ) : null}
    </header>
  );
}

function FolderSummaryStrip({ teamId, purpose, activeMission, leadershipText, activity, onOpenRunInWorkbench }: {
  readonly teamId: string;
  readonly purpose: string;
  readonly activeMission: TeamFolderActivityProjection['activeMission'];
  readonly leadershipText: string;
  readonly activity: TeamFolderActivityProjection | undefined;
  readonly onOpenRunInWorkbench?: ((dagRunId: string, profileId?: string | null) => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const missionPurpose = activeMission?.purpose ?? purpose;
  const currentTask = activity?.currentTask ?? null;
  const purposeKey = activeMission !== null ? 'organization.folder.activeMissionHeading' : 'organization.folder.purposeHeading';
  return (
    <div className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]/60 px-3.5 py-2.5 grid grid-cols-1 lg:grid-cols-2 gap-3">
      <div className="space-y-1 min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-[var(--muted-foreground)]">{t(purposeKey)}</span>
          {activeMission !== null ? (
            <span className="px-2 py-0.5 rounded-full bg-[var(--link-soft)] font-mono text-[10px] font-medium text-[var(--link)]">{activeMission.planState ?? activeMission.state}</span>
          ) : null}
        </div>
        {missionPurpose.length > 0 ? <p className="text-xs text-[var(--foreground)] leading-relaxed">{missionPurpose}</p> : null}
        <p data-testid={`org-team-leadership-${teamId}`} className="text-[11px] text-[var(--muted-foreground)]">{leadershipText}</p>
      </div>
      <div className="space-y-1 min-w-0">
        <span className="block text-[11px] font-medium text-[var(--muted-foreground)]">{t('organization.folder.currentTaskHeading')}</span>
        {currentTask !== null ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-[var(--foreground)] truncate max-w-full">{currentTask.title}</span>
            <span className="px-2 py-0.5 rounded-full bg-[var(--card)] border border-[var(--card-border)] font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
              {t('organization.folder.taskProgress', { turns: currentTask.turnsUsed, maxTurns: currentTask.maxTurns, completed: currentTask.completedMemberCount, total: currentTask.totalParticipatingCount })}
            </span>
            {onOpenRunInWorkbench !== undefined ? (
              <button type="button" onClick={() => onOpenRunInWorkbench(currentTask.dagRunId, null)} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[11px] font-medium text-[var(--foreground)] cursor-pointer transition-colors duration-150">
                <ExternalLinkIcon className="w-3 h-3" />
                <span>{t('organization.folder.openInWorkbench')}</span>
              </button>
            ) : null}
          </div>
        ) : (
          <p className="text-xs text-[var(--muted-foreground)]">{t('organization.folder.noActiveTask')}</p>
        )}
      </div>
    </div>
  );
}

function FolderExpandedForms({ folderProps, editable, panel, addableCandidates, addBlockReason, busy, error, onClosePanel, run }: {
  readonly folderProps: OrganizationTeamFolderProps;
  readonly editable: boolean;
  readonly panel: FolderPanel;
  readonly addableCandidates: readonly AgentProfileView[];
  readonly addBlockReason: string | null;
  readonly busy: boolean;
  readonly error: string | null;
  readonly onClosePanel: () => void;
  readonly run: (action: () => Promise<void>, onDone?: () => void) => void;
}): ReactElement {
  const { entry, ledger, availableSkills, actions } = folderProps;
  const { team, members } = entry;
  return (
    <>
      {error !== null ? (
        <div role="alert" className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]">
          <AlertIcon className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      ) : null}
      {editable && addBlockReason !== null ? <p className="text-[11px] text-[var(--muted-foreground)]">{addBlockReason}</p> : null}
      {editable && panel === 'add' && addBlockReason === null ? (
        <TeamMemberAddForm teamId={team.teamId} candidates={addableCandidates} availableSkills={availableSkills} busy={busy} onCancel={onClosePanel} onSubmit={(input) => run(() => actions.addMember(team.teamId, { expectedTeamRevision: team.revision, ...input }), onClosePanel)} />
      ) : null}
      {editable && panel === 'launch' ? (
        <TeamDagLaunchForm teamId={team.teamId} teamName={team.name} defaultPrompt={team.purpose} busy={busy} onCancel={onClosePanel} onSubmit={(sub) => run(() => actions.launchTeamDag({ organizationId: ledger.organization.organizationId, teamId: team.teamId, teamName: team.name, memberCount: members.length, ...sub }), onClosePanel)} />
      ) : null}
    </>
  );
}

function FolderExpandedBody({ folderProps, editable, panel, addableCandidates, addBlockReason, busy, error, onClosePanel, run }: {
  readonly folderProps: OrganizationTeamFolderProps;
  readonly editable: boolean;
  readonly panel: FolderPanel;
  readonly addableCandidates: readonly AgentProfileView[];
  readonly addBlockReason: string | null;
  readonly busy: boolean;
  readonly error: string | null;
  readonly onClosePanel: () => void;
  readonly run: (action: () => Promise<void>, onDone?: () => void) => void;
}): ReactElement {
  const { entry, ledger, profiles, activity, actions } = folderProps;
  const { team } = entry;
  const removeMember = (participationId: string): void => {
    run(() => actions.removeMember(team.teamId, { expectedTeamRevision: team.revision, participationId }));
  };
  return (
    <div className="space-y-3.5 pt-1">
      <TeamScheduleSummary organizationId={ledger.organization.organizationId} teamId={team.teamId} schedules={folderProps.schedules} onScheduleTeam={editable ? folderProps.onScheduleTeam : undefined} />
      <FolderExpandedForms folderProps={folderProps} editable={editable} panel={panel} addableCandidates={addableCandidates} addBlockReason={addBlockReason} busy={busy} error={error} onClosePanel={onClosePanel} run={run} />
      {activity !== undefined ? (
        <TeamFolderActivityPanel teamName={team.name} maxMembers={entry.maxMembers} activity={activity} selectedMemberProfileId={folderProps.selectedMemberProfileId} onSelectMemberProfile={folderProps.onSelectMemberProfile} editable={editable} busy={busy} onRemoveMember={removeMember} onOpenRunInWorkbench={folderProps.onOpenRunInWorkbench} onJumpToRecipient={folderProps.onJumpToRecipient} />
      ) : (
        <OrganizationTeamMemberList entry={entry} profiles={profiles} editable={editable} busy={busy} onRemove={removeMember} />
      )}
    </div>
  );
}

function resolveFolderViewMeta(props: OrganizationTeamFolderProps, t: TFunction, panel: FolderPanel) {
  const { entry, ledger, profiles, activity, expanded, readOnly } = props;
  const retired = isRetiredTeam(entry);
  const editable = !readOnly && !retired;
  const addable = addMemberCandidates(ledger, profiles);
  const status: TeamFolderLiveStatus = retired ? 'retired' : (activity?.status ?? 'idle');
  return {
    editable,
    addableCandidates: addable.candidates,
    addBlockReason: addMemberBlockReason(t, entry, ledger, addable),
    status,
    workingCount: activity?.workingCount ?? 0,
    modelMix: activity?.modelMix ?? summarizeTeamModelMix(entry.members, profiles),
    showBody: expanded || (editable && panel !== 'none'),
  };
}

/** Interactive folder-style team explorer showing purpose, active task, live member activity, and forms. */
export function OrganizationTeamFolder(props: OrganizationTeamFolderProps): ReactElement {
  const { entry, ledger, profiles, activity, expanded, onToggleExpand, actions } = props;
  const { t } = useTranslation();
  const [panel, setPanel] = useState<FolderPanel>('none');
  const [confirmRetire, setConfirmRetire] = useState(false);
  const { busy, error, run } = useFolderAction();
  const meta = resolveFolderViewMeta(props, t, panel);

  const togglePanel = (next: Exclude<FolderPanel, 'none'>): void => {
    const opening = panel !== next;
    setPanel(opening ? next : 'none');
    if (opening && !expanded) onToggleExpand();
  };

  return (
    <article aria-label={t('organization.team.aria', { name: entry.team.name })} className={`${TW_CARD} p-5 space-y-3.5`}>
      <FolderHeader
        entry={entry}
        expanded={expanded}
        status={meta.status}
        workingCount={meta.workingCount}
        modelMix={meta.modelMix}
        editable={meta.editable}
        addBlockReason={meta.addBlockReason}
        onToggleExpand={onToggleExpand}
        onToggleLaunch={() => togglePanel('launch')}
        onToggleAdd={() => togglePanel('add')}
        onRequestRetire={() => setConfirmRetire(true)}
      />
      <FolderSummaryStrip teamId={entry.team.teamId} purpose={entry.team.purpose} activeMission={activity?.activeMission ?? null} leadershipText={leadershipLine(t, entry, profiles)} activity={activity} onOpenRunInWorkbench={props.onOpenRunInWorkbench} />
      {meta.showBody ? (
        <FolderExpandedBody folderProps={props} editable={meta.editable} panel={panel} addableCandidates={meta.addableCandidates} addBlockReason={meta.addBlockReason} busy={busy} error={error} onClosePanel={() => setPanel('none')} run={run} />
      ) : null}
      {confirmRetire ? (
        <RetireTeamDialog teamName={entry.team.name} teamsLimit={ledger.capacity.teamsLimit} busy={busy} onCancel={() => setConfirmRetire(false)} onConfirm={() => { setConfirmRetire(false); run(() => actions.retireTeam(entry.team.teamId, entry.team.revision)); }} />
      ) : null}
    </article>
  );
}
