import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { SnapshotStreamClient } from '../../../stores/streamBufferStore';
import { TeamInternalRoundTable } from './TeamInternalRoundTable';
import { TeamMemberInspectorTabs, type InspectorTabId } from './TeamMemberInspectorTabs';
import { TeamOfficialOutboxStrip } from './TeamOfficialOutboxStrip';
import type {
  TeamFolderActivityProjection,
  TeamMemberLiveActivity,
} from './organizationViewContracts';

export interface TeamFolderActivityPanelProps {
  readonly teamName: string;
  readonly maxMembers: number;
  readonly activity: TeamFolderActivityProjection;
  readonly streamClient?: SnapshotStreamClient | undefined;
  readonly selectedMemberProfileId?: string | null | undefined;
  readonly initialInspectorTab?: InspectorTabId | undefined;
  readonly focusTabNonce?: number | undefined;
  readonly onSelectMemberProfile?: ((profileId: string | null) => void) | undefined;
  readonly editable: boolean;
  readonly busy: boolean;
  readonly onRemoveMember: (participationId: string) => void;
  readonly onOpenRunInWorkbench?: ((dagRunId: string, profileId?: string | null) => void) | undefined;
  readonly onJumpToRecipient?:
    | ((toTeamId: string | null, toProfileId: string | null, initialTab?: InspectorTabId) => void)
    | undefined;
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

/** Borderless Team Page combining the Team Internal Round-Table arrows with naturally absorbed full-width deliverables. */
export function TeamFolderActivityPanel({
  teamName,
  activity,
  streamClient,
  selectedMemberProfileId,
  initialInspectorTab,
  focusTabNonce,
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
      <div className="flex flex-col min-w-0 space-y-5">
        <TeamOfficialOutboxStrip
          teamName={teamName}
          officialOutbox={activity.officialOutbox}
          onJumpToRecipient={onJumpToRecipient}
        />
        <p className="py-4 text-xs text-[var(--muted-foreground)]">
          {t('organization.team.noMembers')}
        </p>
      </div>
    );
  }

  const selectedId = selectedMember !== undefined ? memberKey(selectedMember) : null;

  return (
    <div className="flex flex-col min-w-0 space-y-5">
      <TeamOfficialOutboxStrip
        teamName={teamName}
        officialOutbox={activity.officialOutbox}
        onJumpToRecipient={onJumpToRecipient}
      />
      <TeamInternalRoundTable
        activity={activity}
        selectedMemberKey={selectedId}
        onSelectMember={(member) => {
          setInternalKey(memberKey(member));
          onSelectMemberProfile?.(member.profileId);
        }}
        onJumpToRecipient={onJumpToRecipient}
      />

      {selectedMember !== undefined ? (
        <TeamMemberInspectorTabs
          teamName={teamName}
          memberCount={activity.members.length}
          member={selectedMember}
          currentTask={activity.currentTask}
          streamClient={streamClient}
          initialTab={initialInspectorTab}
          focusTabNonce={focusTabNonce}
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
