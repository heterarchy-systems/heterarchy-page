import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_FOCUS_RING } from '../../../styles/twTokens';
import { AlertIcon, CheckIcon } from '../../icons/MonolineIcons';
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

function MemberStatusGlyph({
  status,
}: {
  readonly status: TeamMemberLiveActivityStatus;
}): ReactElement {
  if (status === 'working') {
    return (
      <span className="relative flex w-2 h-2 shrink-0" aria-hidden="true">
        <span className="animate-ping absolute inline-flex w-full h-full rounded-full bg-[var(--success)] opacity-75" />
        <span className="relative inline-flex w-2 h-2 rounded-full bg-[var(--success)]" />
      </span>
    );
  }
  if (status === 'queued') {
    return <span className="w-2 h-2 rounded-full bg-[var(--warning)] shrink-0" aria-hidden="true" />;
  }
  if (status === 'completed') {
    return <CheckIcon className="w-3 h-3 text-[var(--success)] shrink-0" />;
  }
  if (status === 'failed') {
    return <AlertIcon className="w-3 h-3 text-[var(--error)] shrink-0" />;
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

function compactModelLabel(member: TeamMemberLiveActivity): string {
  const { modelBadge } = member;
  if (modelBadge.modelId === null) return modelBadge.engineLabel;
  return modelBadge.shortDisplayLabel ?? modelBadge.shortModelLabel;
}

/** Horizontal agent switcher strip synced with the left folder tree + flat live output inspector. */
export function TeamFolderActivityPanel({
  teamName,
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
      <p className="px-5 py-4 text-xs text-[var(--muted-foreground)]">
        {t('organization.team.noMembers')}
      </p>
    );
  }

  const selectedId = selectedMember !== undefined ? memberKey(selectedMember) : null;

  return (
    <div className="flex flex-col min-w-0">
      <div
        aria-label={t('organization.folder.memberRosterHeading', {
          count: activity.members.length,
          max: activity.members.length,
        })}
        className="flex flex-wrap items-center gap-1.5 px-5 py-2.5 border-b border-[var(--card-border)] bg-[var(--card)]"
      >
        {activity.members.map((member) => {
          const isSelected = memberKey(member) === selectedId;
          const pillCls = isSelected
            ? 'bg-[var(--foreground)] text-[var(--background)]'
            : 'bg-[var(--secondary)]/75 hover:bg-[var(--secondary)] text-[var(--foreground)]';
          return (
            <button
              key={member.participationId}
              type="button"
              data-testid={`org-folder-member-tab-${member.participationId}`}
              aria-pressed={isSelected}
              title={member.modelBadge.compactLabel}
              onClick={() => {
                setInternalKey(memberKey(member));
                onSelectMemberProfile?.(member.profileId);
              }}
              className={`inline-flex items-center gap-1.5 max-w-full px-2.5 py-1 rounded-full text-xs transition-colors duration-150 cursor-pointer ${pillCls} ${TW_FOCUS_RING}`}
            >
              <MemberStatusGlyph status={member.status} />
              <span className="font-medium truncate">{member.displayName}</span>
              <span className="font-mono text-[11px] opacity-75 truncate">
                {compactModelLabel(member)}
              </span>
              {member.turnsUsed > 0 ? (
                <span className="font-mono text-[11px] tabular-nums opacity-75">
                  {`· ${t('organization.folder.memberTurns', { count: member.turnsUsed })}`}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {selectedMember !== undefined ? (
        <TeamMemberInspectorTabs
          teamName={teamName}
          member={selectedMember}
          currentTask={activity.currentTask}
          editable={editable}
          busy={busy}
          onRemoveMember={onRemoveMember}
          onOpenRunInWorkbench={onOpenRunInWorkbench}
          onJumpToRecipient={onJumpToRecipient}
        />
      ) : null}
    </div>
  );
}
