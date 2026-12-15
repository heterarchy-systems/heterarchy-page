import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertIcon, CheckIcon, CloseIcon } from '../../icons/MonolineIcons';
import { OrganizationModelPill } from './OrganizationModelPill';
import { TeamMemberInspectorTabs } from './TeamMemberInspectorTabs';
import type {
  TeamFolderActivityProjection,
  TeamMemberLiveActivity,
  TeamMemberLiveActivityStatus,
} from './organizationViewContracts';

export interface TeamFolderActivityPanelProps {
  readonly teamName: string;
  readonly maxMembers: number;
  readonly activity: TeamFolderActivityProjection;
  readonly selectedMemberProfileId?: string | null | undefined;
  readonly onSelectMemberProfile?: ((profileId: string | null) => void) | undefined;
  readonly editable: boolean;
  readonly busy: boolean;
  readonly onRemoveMember: (participationId: string) => void;
  readonly onOpenRunInWorkbench?: ((dagRunId: string, profileId?: string | null) => void) | undefined;
  readonly onJumpToRecipient?:
    | ((toTeamId: string | null, toProfileId: string | null) => void)
    | undefined;
}

const MEMBER_STATUS_LABEL_KEYS = {
  working: 'organization.folder.memberStatusWorking',
  queued: 'organization.folder.memberStatusQueued',
  completed: 'organization.folder.memberStatusCompleted',
  failed: 'organization.folder.memberStatusFailed',
  idle: 'organization.folder.memberStatusIdle',
} as const satisfies Record<TeamMemberLiveActivityStatus, string>;

function MemberStatusGlyph({
  status,
}: {
  readonly status: TeamMemberLiveActivityStatus;
}): ReactElement {
  if (status === 'working') {
    return (
      <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--success)] opacity-75" />
        <span className="relative inline-flex rounded-full h-2 w-2 bg-[var(--success)]" />
      </span>
    );
  }
  if (status === 'queued') {
    return <span className="w-2 h-2 rounded-full bg-[var(--warning)] shrink-0" aria-hidden="true" />;
  }
  if (status === 'completed') {
    return <CheckIcon className="w-3.5 h-3.5 text-[var(--success)] shrink-0" />;
  }
  if (status === 'failed') {
    return <AlertIcon className="w-3.5 h-3.5 text-[var(--error)] shrink-0" />;
  }
  return (
    <span className="w-2 h-2 rounded-full bg-[var(--muted-foreground)]/45 shrink-0" aria-hidden="true" />
  );
}

function memberKey(member: TeamMemberLiveActivity): string {
  return member.profileId ?? member.participationId;
}

function resolveSelectedMember(
  members: readonly TeamMemberLiveActivity[],
  selectedProfileId: string | null | undefined,
  internalKey: string | null,
): TeamMemberLiveActivity | undefined {
  if (members.length === 0) return undefined;
  if (selectedProfileId !== undefined && selectedProfileId !== null) {
    const controlled = members.find(
      (m) => m.profileId === selectedProfileId || m.participationId === selectedProfileId,
    );
    if (controlled !== undefined) return controlled;
  }
  if (internalKey !== null) {
    const picked = members.find((m) => memberKey(m) === internalKey);
    if (picked !== undefined) return picked;
  }
  return (
    members.find((m) => m.status === 'working') ??
    members.find((m) => (m.deliverableMarkdown?.trim().length ?? 0) > 0) ??
    members[0]
  );
}

function FolderAgentRow({
  member,
  teamName,
  selected,
  editable,
  busy,
  onSelect,
  onRemove,
}: {
  readonly member: TeamMemberLiveActivity;
  readonly teamName: string;
  readonly selected: boolean;
  readonly editable: boolean;
  readonly busy: boolean;
  readonly onSelect: () => void;
  readonly onRemove: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const rowSurface = selected
    ? 'border-[var(--link)]/45 bg-[var(--link-soft)]/55'
    : 'border-[var(--card-border)] bg-[var(--background)] hover:bg-[var(--sidebar)]';

  return (
    <li className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 transition-colors duration-150 ${rowSurface}`}>
      <button
        type="button"
        aria-pressed={selected}
        onClick={onSelect}
        className="flex-1 min-w-0 text-left space-y-1.5 cursor-pointer"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <MemberStatusGlyph status={member.status} />
          <span className="text-xs font-semibold text-[var(--foreground)] truncate">
            {member.displayName}
          </span>
          {member.isLeader ? (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--secondary)] text-[var(--foreground)]">
              {t('organization.team.leaderBadge')}
            </span>
          ) : null}
          {member.role !== null && member.role.trim().length > 0 ? (
            <span className="px-1.5 py-0.5 rounded-lg bg-[var(--sidebar)] border border-[var(--card-border)] text-[11px] text-[var(--muted-foreground)]">
              {member.role}
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <OrganizationModelPill badge={member.modelBadge} />
          {member.personaSkillId !== null ? (
            <span
              data-testid={`org-team-member-persona-${member.participationId}`}
              className="px-2 py-0.5 rounded-full bg-[var(--link-soft)] font-mono text-[11px] font-medium text-[var(--link)]"
            >
              {member.personaSkillId}
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--muted-foreground)]">
          <span className="font-mono tabular-nums">
            {t('organization.folder.memberTurns', { count: member.turnsUsed })}
          </span>
          <span>{t(MEMBER_STATUS_LABEL_KEYS[member.status])}</span>
        </div>
      </button>

      {editable ? (
        <button
          type="button"
          disabled={busy}
          aria-label={t('organization.team.removeAria', { member: member.displayName, team: teamName })}
          onClick={(event) => {
            event.stopPropagation();
            onRemove();
          }}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] text-[var(--muted-foreground)] hover:bg-[var(--secondary)] disabled:opacity-45 shrink-0 cursor-pointer"
        >
          <CloseIcon className="w-3 h-3" />
          <span>{t('organization.team.remove')}</span>
        </button>
      ) : null}
    </li>
  );
}

/** Two-column folder explorer: clickable team agents on the left and live output/prompt inspector on the right. */
export function TeamFolderActivityPanel({
  teamName,
  maxMembers,
  activity,
  selectedMemberProfileId,
  onSelectMemberProfile,
  editable,
  busy,
  onRemoveMember,
  onOpenRunInWorkbench,
  onJumpToRecipient,
}: TeamFolderActivityPanelProps): ReactElement {
  const { t } = useTranslation();
  const [internalKey, setInternalKey] = useState<string | null>(null);
  const selectedMember = resolveSelectedMember(
    activity.members,
    selectedMemberProfileId,
    internalKey,
  );

  if (activity.members.length === 0) {
    return (
      <p className="text-xs text-[var(--muted-foreground)]">{t('organization.team.noMembers')}</p>
    );
  }

  const selectedId = selectedMember !== undefined ? memberKey(selectedMember) : null;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(280px,0.95fr)_minmax(360px,1.45fr)] gap-3 items-start">
      <section className="space-y-2 min-w-0">
        <h4 className="text-[11px] font-medium text-[var(--muted-foreground)] tabular-nums">
          {t('organization.folder.memberRosterHeading', {
            count: activity.members.length,
            max: maxMembers,
          })}
        </h4>
        <ul className="space-y-1.5">
          {activity.members.map((member) => (
            <FolderAgentRow
              key={member.participationId}
              member={member}
              teamName={teamName}
              selected={memberKey(member) === selectedId}
              editable={editable}
              busy={busy}
              onSelect={() => {
                setInternalKey(memberKey(member));
                onSelectMemberProfile?.(member.profileId);
              }}
              onRemove={() => {
                onRemoveMember(member.participationId);
              }}
            />
          ))}
        </ul>
      </section>

      {selectedMember !== undefined ? (
        <TeamMemberInspectorTabs
          member={selectedMember}
          currentTask={activity.currentTask}
          onOpenRunInWorkbench={onOpenRunInWorkbench}
          onJumpToRecipient={onJumpToRecipient}
        />
      ) : null}
    </div>
  );
}
