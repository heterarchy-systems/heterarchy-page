import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { NativeOrganizationLedger, NativeOrganizationTeam } from '../../../api/nativeOrganizationTypes';
import { TW_FOCUS_RING } from '../../../styles/twTokens';
import {
  ChevronRightIcon,
  FolderClosedIcon,
  FolderOpenIcon,
  OrganizationHierarchyIcon,
  PlusIcon,
  TrashIcon,
} from '../../icons/MonolineIcons';
import type { AgentProfileView } from '../../types/uiModels';
import { isRetiredTeam, resolveMemberName, resolveProfileName } from '../organizationLedgerUi';
import { resolveMemberModelBadge, resolveProfileModelBadge } from './organizationModelBadges';
import { TreeStopTeamButton } from './OrganizationStopControls';
import { hasOpenTeamRun, hasOwnedOpenTeamRun } from './useOrganizationStopActions';
import type {
  ResolvedAgentModelBadge,
  TeamFolderActivityProjection,
  TeamFolderLiveStatus,
  TeamMemberLiveActivityStatus,
} from './organizationViewContracts';

export interface OrganizationDirectoryTreeProps {
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
  readonly teamsById: ReadonlyMap<string, TeamFolderActivityProjection>;
  readonly selectedTeamId: string | null;
  readonly selectedMemberByTeam: Readonly<Record<string, string | null>>;
  readonly expandedStates: readonly boolean[];
  readonly allExpanded: boolean;
  readonly allCollapsed: boolean;
  readonly readOnly: boolean;
  readonly blocked: boolean;
  readonly blockText: string | null;
  readonly onOpenBuilder: () => void;
  readonly onExpandAll: () => void;
  readonly onCollapseAll: () => void;
  readonly onFocusOrchestrator: () => void;
  readonly onToggleTeamExpand: (teamId: string) => void;
  readonly onSelectTeam: (teamId: string) => void;
  readonly onSelectMember: (teamId: string, profileId: string | null) => void;
  readonly onRequestDeleteTeam?: ((entry: NativeOrganizationTeam) => void) | undefined;
  readonly stoppingTeamId?: string | null | undefined;
  readonly onStopTeam?: ((teamId: string) => void) | undefined;
}

interface TreeMemberRow {
  readonly participationId: string;
  readonly profileId: string | null;
  readonly displayName: string;
  readonly status: TeamMemberLiveActivityStatus;
  readonly modelBadge: ResolvedAgentModelBadge;
}

const TEAM_DOT_CLASS: Readonly<Record<TeamFolderLiveStatus, string>> = {
  working: 'bg-[var(--success)]',
  completed: 'bg-[var(--success)]',
  review: 'bg-[var(--warning)]',
  idle: 'bg-[var(--muted-foreground)]/40',
  retired: 'bg-[var(--border)]',
};

const MEMBER_DOT_CLASS: Readonly<Record<TeamMemberLiveActivityStatus, string>> = {
  working: 'bg-[var(--success)]',
  completed: 'bg-[var(--success)]',
  queued: 'bg-[var(--warning)]',
  failed: 'bg-[var(--error)]',
  idle: 'bg-[var(--muted-foreground)]/40',
};

function StatusDot({
  toneClass,
  pulsing,
}: {
  readonly toneClass: string;
  readonly pulsing: boolean;
}): ReactElement {
  if (!pulsing) {
    return <span aria-hidden="true" className={`w-1.5 h-1.5 shrink-0 rounded-full ${toneClass}`} />;
  }
  return (
    <span aria-hidden="true" className="relative flex w-2 h-2 shrink-0">
      <span className={`animate-ping absolute inset-0 rounded-full opacity-70 ${toneClass}`} />
      <span className={`relative inline-flex w-2 h-2 rounded-full ${toneClass}`} />
    </span>
  );
}

function resolveTreeMembers(
  entry: NativeOrganizationTeam,
  activity: TeamFolderActivityProjection | undefined,
  profiles: readonly AgentProfileView[],
): readonly TreeMemberRow[] {
  if (activity !== undefined) {
    return activity.members.map((member) => ({
      participationId: member.participationId,
      profileId: member.profileId,
      displayName: member.displayName,
      status: member.status,
      modelBadge: member.modelBadge,
    }));
  }
  return entry.members.map((member) => ({
    participationId: member.participationId,
    profileId: member.profileId,
    displayName: resolveMemberName(profiles, member),
    status: 'idle',
    modelBadge: resolveMemberModelBadge(member, profiles),
  }));
}

function resolveCompactModelText(badge: ResolvedAgentModelBadge): string {
  if (badge.modelId === null) return badge.engineLabel;
  return badge.shortDisplayLabel ?? badge.shortModelLabel;
}

function TreeToolbar(props: {
  readonly orgName: string;
  readonly allExpanded: boolean;
  readonly allCollapsed: boolean;
  readonly readOnly: boolean;
  readonly blocked: boolean;
  readonly blockText: string | null;
  readonly onExpandAll: () => void;
  readonly onCollapseAll: () => void;
  readonly onOpenBuilder: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="flex items-center justify-between gap-2 px-2.5 pt-2 pb-1">
      <span className="text-xs font-semibold text-[var(--foreground)] truncate">
        {props.orgName}
      </span>
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          data-testid="org-folders-expand-all"
          disabled={props.allExpanded}
          aria-label={t('organization.folder.expandAll')}
          title={t('organization.folder.expandAll')}
          onClick={props.onExpandAll}
          className={`p-1 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-35 transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
        >
          <FolderOpenIcon className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          data-testid="org-folders-collapse-all"
          disabled={props.allCollapsed}
          aria-label={t('organization.folder.collapseAll')}
          title={t('organization.folder.collapseAll')}
          onClick={props.onCollapseAll}
          className={`p-1 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-35 transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
        >
          <FolderClosedIcon className="w-3.5 h-3.5" />
        </button>
        {props.readOnly ? null : (
          <button
            type="button"
            data-testid="org-form-team"
            disabled={props.blocked}
            title={props.blockText ?? t('organization.teams.newTeam')}
            onClick={props.onOpenBuilder}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--foreground)] text-[var(--background)] text-[11px] font-medium hover:opacity-90 disabled:opacity-40 transition-opacity duration-150 cursor-pointer ${TW_FOCUS_RING}`}
          >
            <PlusIcon className="w-3 h-3" />
            <span>{t('organization.teams.newTeam')}</span>
          </button>
        )}
      </div>
    </div>
  );
}

function TreeTeamBranch(props: {
  readonly entry: NativeOrganizationTeam;
  readonly activity: TeamFolderActivityProjection | undefined;
  readonly profiles: readonly AgentProfileView[];
  readonly isExpanded: boolean;
  readonly isSelectedTeam: boolean;
  readonly selectedMemberProfileId: string | null;
  readonly onToggleExpand: () => void;
  readonly onSelectTeam: () => void;
  readonly onSelectMember: (profileId: string | null) => void;
  readonly onRequestDelete?: (() => void) | undefined;
  readonly stopping?: boolean | undefined;
  readonly onStop?: (() => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const { entry, activity, isExpanded, isSelectedTeam, selectedMemberProfileId } = props;
  const { team, members, maxMembers } = entry;
  const status: TeamFolderLiveStatus = isRetiredTeam(entry) ? 'retired' : (activity?.status ?? 'idle');
  const rows = resolveTreeMembers(entry, activity, props.profiles);
  const rowBg = isSelectedTeam
    ? 'bg-[var(--link-soft)] text-[var(--foreground)]'
    : 'hover:bg-[var(--secondary)]/75 text-[var(--foreground)]';

  return (
    <li data-testid={`org-tree-team-${team.teamId}`}>
      <div className={`flex items-center gap-1 px-1.5 py-1.5 rounded-lg transition-colors duration-150 ${rowBg}`}>
        <button
          type="button"
          data-testid={`org-team-folder-toggle-${team.teamId}`}
          aria-expanded={isExpanded}
          aria-label={t('organization.folder.openFolderAria', { name: team.name })}
          onClick={props.onToggleExpand}
          className={`p-0.5 shrink-0 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] cursor-pointer ${TW_FOCUS_RING}`}
        >
          <ChevronRightIcon
            className={`w-3.5 h-3.5 transition-transform duration-150 ${isExpanded ? 'rotate-90' : ''}`}
          />
        </button>
        <button
          type="button"
          aria-current={isSelectedTeam ? 'true' : undefined}
          onClick={props.onSelectTeam}
          className={`flex flex-1 items-center gap-1.5 min-w-0 text-left rounded-lg cursor-pointer ${TW_FOCUS_RING}`}
        >
          {isExpanded ? (
            <FolderOpenIcon
              className={`w-3.5 h-3.5 shrink-0 ${isSelectedTeam ? 'text-[var(--link)]' : 'text-[var(--muted-foreground)]'}`}
            />
          ) : (
            <FolderClosedIcon className="w-3.5 h-3.5 shrink-0 text-[var(--muted-foreground)]" />
          )}
          <span className="flex-1 text-xs font-semibold truncate">{team.name}</span>
          <StatusDot toneClass={TEAM_DOT_CLASS[status]} pulsing={status === 'working'} />
          <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
            {`${String(members.length)}/${String(maxMembers)}`}
          </span>
        </button>
        {props.onStop !== undefined && !isRetiredTeam(entry) && hasOpenTeamRun(activity) ? (
          <TreeStopTeamButton
            teamId={team.teamId}
            teamName={team.name}
            busy={props.stopping}
            onStop={props.onStop}
          />
        ) : null}
        {props.onRequestDelete !== undefined ? (
          <button
            type="button"
            data-testid={`org-tree-delete-team-${team.teamId}`}
            aria-label={t('organization.team.deleteAria', { name: team.name })}
            title={t('organization.team.deleteAria', { name: team.name })}
            onClick={props.onRequestDelete}
            className={`p-1 shrink-0 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--error)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
          >
            <TrashIcon className="w-3.5 h-3.5" />
          </button>
        ) : null}
      </div>

      {isExpanded && rows.length > 0 ? (
        <div className="ml-4 pl-2 mt-0.5 mb-1">
          <ul className="min-w-0 space-y-0.5">
            {rows.map((member) => {
              const memberSelected =
                isSelectedTeam &&
                selectedMemberProfileId !== null &&
                (member.profileId === selectedMemberProfileId ||
                  member.participationId === selectedMemberProfileId);
              const leafCls = memberSelected
                ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                : 'text-[var(--muted-foreground)] hover:bg-[var(--secondary)]/60 hover:text-[var(--foreground)]';
              return (
                <li key={member.participationId}>
                  <button
                    type="button"
                    data-testid={`org-tree-member-${member.participationId}`}
                    aria-pressed={memberSelected}
                    title={member.modelBadge.compactLabel}
                    onClick={() => props.onSelectMember(member.profileId)}
                    className={`flex items-center gap-1.5 w-full px-2 py-1 rounded-lg text-left transition-colors duration-150 cursor-pointer ${leafCls} ${TW_FOCUS_RING}`}
                  >
                    <StatusDot
                      toneClass={MEMBER_DOT_CLASS[member.status]}
                      pulsing={member.status === 'working'}
                    />
                    <span className="flex-1 text-xs truncate">{member.displayName}</span>
                    <span className="shrink-0 font-mono text-[11px] text-[var(--muted-foreground)] whitespace-nowrap">
                      {resolveCompactModelText(member.modelBadge)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </li>
  );
}

/** VS Code / Linear style left directory explorer for the organization orchestrator, teams, and agents. */
export function OrganizationDirectoryTree(props: OrganizationDirectoryTreeProps): ReactElement {
  const { ledger, profiles, teamsById, selectedTeamId, selectedMemberByTeam, expandedStates } = props;
  const orch = ledger.organization.orchestrator;
  const orchProfile = profiles.find((profile) => profile.profileId === orch.profileId);
  const orchName = resolveProfileName(profiles, orch.profileId, orch.displayName);
  const orchBadge = resolveProfileModelBadge(orchProfile);

  return (
    <aside
      aria-label={ledger.organization.displayName}
      className="flex flex-col min-w-0 rounded-2xl bg-[var(--secondary)]/30 p-1.5"
    >
      <TreeToolbar
        orgName={ledger.organization.displayName}
        allExpanded={props.allExpanded}
        allCollapsed={props.allCollapsed}
        readOnly={props.readOnly}
        blocked={props.blocked}
        blockText={props.blockText}
        onExpandAll={props.onExpandAll}
        onCollapseAll={props.onCollapseAll}
        onOpenBuilder={props.onOpenBuilder}
      />

      {!props.readOnly && props.blockText !== null ? (
        <p
          data-testid="org-team-create-block"
          title={props.blockText}
          className="px-2.5 py-1 text-xs text-[var(--muted-foreground)] truncate"
        >
          {props.blockText}
        </p>
      ) : null}

      <nav className="flex-1 overflow-y-auto codex-scroll p-1.5 space-y-1.5">
        <button
          type="button"
          data-testid="org-tree-orchestrator"
          aria-current={selectedTeamId === null ? 'page' : undefined}
          title={orchBadge.compactLabel}
          onClick={props.onFocusOrchestrator}
          className={`flex items-center gap-2 w-full px-2 py-1.5 rounded-xl text-left transition-colors duration-150 cursor-pointer ${selectedTeamId === null ? 'bg-[var(--link-soft)] text-[var(--foreground)]' : 'hover:bg-[var(--secondary)]/80 text-[var(--foreground)]'} ${TW_FOCUS_RING}`}
        >
          <OrganizationHierarchyIcon className="w-3.5 h-3.5 shrink-0 text-[var(--foreground)]" />
          <span className="flex-1 text-xs font-semibold text-[var(--foreground)] truncate">
            {orchName}
          </span>
          <span className="shrink-0 font-mono text-xs text-[var(--muted-foreground)] whitespace-nowrap">
            {resolveCompactModelText(orchBadge)}
          </span>
        </button>

        <ul className="space-y-0.5">
          {ledger.teams.map((entry, index) => {
            const teamId = entry.team.teamId;
            const activity = teamsById.get(teamId);
            return (
              <TreeTeamBranch
                key={teamId}
                entry={entry}
                activity={activity}
                profiles={profiles}
                isExpanded={expandedStates[index] ?? false}
                isSelectedTeam={selectedTeamId === teamId}
                selectedMemberProfileId={selectedMemberByTeam[teamId] ?? null}
                onToggleExpand={() => props.onToggleTeamExpand(teamId)}
                onSelectTeam={() => props.onSelectTeam(teamId)}
                onSelectMember={(profileId) => props.onSelectMember(teamId, profileId)}
                onRequestDelete={
                  props.onRequestDeleteTeam !== undefined
                    ? () => props.onRequestDeleteTeam?.(entry)
                    : undefined
                }
                stopping={props.stoppingTeamId === teamId}
                onStop={
                  !props.readOnly &&
                  props.onStopTeam !== undefined &&
                  hasOwnedOpenTeamRun(activity, teamId)
                    ? () => props.onStopTeam?.(teamId)
                    : undefined
                }
              />
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}
