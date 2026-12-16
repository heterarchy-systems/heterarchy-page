import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_FOCUS_RING } from '../../../styles/twTokens';
import { AlertIcon, ArrowRightIcon, CheckIcon } from '../../icons/MonolineIcons';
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

function summarizeWorkLine(member: TeamMemberLiveActivity, idleText: string): string {
  const live = member.liveStreamText?.trim() ?? '';
  if (member.status === 'working' && live.length > 0) {
    return live.replace(/\s+/g, ' ').slice(0, 96);
  }
  const md = member.deliverableMarkdown?.trim() ?? '';
  if (md.length > 0) {
    const firstContent = md
      .split('\n')
      .map((line) => line.replace(/^[#>*`-\s]+/, '').trim())
      .find((line) => line.length > 0 && !line.startsWith('@'));
    if (firstContent !== undefined) return firstContent.slice(0, 96);
  }
  const prompt = member.receivedPrompts[0]?.summary.trim() ?? '';
  return prompt.length > 0 ? prompt.slice(0, 96) : idleText;
}

function WorkforceStationCard(props: {
  readonly member: TeamMemberLiveActivity;
  readonly isSelected: boolean;
  readonly onSelect: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { member, isSelected } = props;
  const latestIn = member.receivedPrompts[0] ?? null;
  const latestOut = member.outgoingExchanges[0] ?? null;
  const preview = summarizeWorkLine(member, t('organization.collab.workforceIdleHint'));
  const borderCls = isSelected
    ? 'border-[var(--link)] bg-[var(--link-soft)]/35'
    : 'border-[var(--card-border)] bg-[var(--background)]/55 hover:border-[var(--foreground)]/35';

  return (
    <button
      type="button"
      data-testid={`org-folder-member-tab-${member.participationId}`}
      aria-pressed={isSelected}
      title={member.modelBadge.compactLabel}
      onClick={props.onSelect}
      className={`flex flex-col justify-between gap-2 p-3.5 rounded-xl border text-left transition-colors duration-150 cursor-pointer ${borderCls} ${TW_FOCUS_RING}`}
    >
      <div className="space-y-1 min-w-0">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <MemberStatusGlyph status={member.status} />
            <span className="text-xs font-semibold text-[var(--foreground)] truncate">
              {member.displayName}
            </span>
          </div>
          <span className="shrink-0 font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
            {compactModelLabel(member)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
          {member.role !== null && member.role.trim().length > 0 ? (
            <span>{member.role}</span>
          ) : null}
          {member.turnsUsed > 0 ? (
            <span className="font-mono tabular-nums">
              {`· ${t('organization.folder.memberTurns', { count: member.turnsUsed })}`}
            </span>
          ) : null}
        </div>
      </div>

      <p className="text-xs text-[var(--foreground)]/85 line-clamp-2 leading-relaxed">
        {preview}
      </p>

      {latestIn !== null || latestOut !== null ? (
        <div className="pt-2 border-t border-[var(--card-border)] flex flex-wrap items-center justify-between gap-1.5 text-xs text-[var(--muted-foreground)]">
          {latestIn !== null ? (
            <span className="truncate max-w-[48%]">
              {`← ${latestIn.fromUnitLabel}`}
            </span>
          ) : <span />}
          {latestOut !== null ? (
            <span className="inline-flex items-center gap-1 text-[var(--link)] truncate max-w-[48%]">
              <ArrowRightIcon className="w-3 h-3 shrink-0" />
              <span className="truncate">{latestOut.toUnitLabel}</span>
            </span>
          ) : null}
        </div>
      ) : null}
    </button>
  );
}

/** Dedicated Team Page workforce grid showing how specialists in this folder work together + absorbed full-width detail below. */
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
        className="px-5 py-4 border-b border-[var(--card-border)] bg-[var(--card)] space-y-2.5"
      >
        <div className="text-xs font-medium text-[var(--muted-foreground)]">
          {t('organization.collab.workforceHeading', { count: activity.members.length })}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {activity.members.map((member) => (
            <WorkforceStationCard
              key={member.participationId}
              member={member}
              isSelected={memberKey(member) === selectedId}
              onSelect={() => {
                setInternalKey(memberKey(member));
                onSelectMemberProfile?.(member.profileId);
              }}
            />
          ))}
        </div>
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
