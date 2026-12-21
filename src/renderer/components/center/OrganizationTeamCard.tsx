import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  NativeOrganizationLedger,
  NativeOrganizationTeam,
} from '../../api/nativeOrganizationTypes';
import type { ScheduledJobItem } from '../../api/types';
import {
  TW_BTN_CANCEL_PILL,
  TW_BTN_DANGER_CONFIRM_PILL,
  TW_BTN_PRIMARY,
  TW_BTN_SECONDARY,
  TW_CARD,
  TW_MODAL_BACKDROP,
  TW_MODAL_SURFACE,
} from '../../styles/twTokens';
import type { TFunction } from 'i18next';
import { AlertIcon, GitBranchIcon, PlusIcon } from '../icons/MonolineIcons';
import type { AgentProfileView, WorkspaceSkillView } from '../types/uiModels';
import {
  countedAgentProfileIds,
  describeOrganizationError,
  eligibleMemberProfiles,
  isRetiredTeam,
  remainingAgentSlots,
  resolveProfileName,
} from './organizationLedgerUi';
import { OrganizationTeamMemberList } from './OrganizationTeamMemberList';
import { RemoveTeamMemberDialog } from './organization/RemoveTeamMemberDialog';
import {
  buildRemoveTargetFromTeamEntry,
  type RemoveTeamMemberTarget,
} from './organization/removeTeamMemberTarget';
import type { TeamLaunchDagRequest } from './organizationTeamExecution';
import type { ScheduleTeamTarget } from './scheduledFormHelpers';
import { TeamDagLaunchForm } from './TeamDagLaunchForm';
import { TeamMemberAddForm } from './TeamMemberAddForm';
import { TeamScheduleSummary } from './TeamScheduleSummary';

export interface OrganizationTeamActions {
  readonly addMember: (
    teamId: string,
    input: {
      readonly expectedTeamRevision: number;
      readonly profileId: string;
      readonly role: string | null;
      readonly personaSkillId?: string | null | undefined;
    },
  ) => Promise<void>;
  readonly removeMember: (
    teamId: string,
    input: { readonly expectedTeamRevision: number; readonly participationId: string },
  ) => Promise<void>;
  readonly retireTeam: (teamId: string, expectedTeamRevision: number) => Promise<void>;
  readonly deleteTeam?: ((teamId: string, expectedTeamRevision: number) => Promise<void>) | undefined;
  readonly launchTeamDag: (request: TeamLaunchDagRequest) => Promise<void>;
}

export interface OrganizationTeamCardProps {
  readonly entry: NativeOrganizationTeam;
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly readOnly: boolean;
  readonly actions: OrganizationTeamActions;
  readonly schedules?: readonly ScheduledJobItem[] | undefined;
  readonly onScheduleTeam?: ((target: ScheduleTeamTarget) => void) | undefined;
}

type CardPanel = 'none' | 'add' | 'launch';

function RetireTeamDialog(props: {
  readonly teamName: string;
  readonly teamsLimit: number;
  readonly busy: boolean;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className={TW_MODAL_BACKDROP}>
      <div role="alertdialog" aria-modal="true" aria-label={t('organization.team.retireTitle', { name: props.teamName })} className={TW_MODAL_SURFACE}>
        <h3 className="text-sm font-semibold text-[var(--foreground)]">
          {t('organization.team.retireTitle', { name: props.teamName })}
        </h3>
        <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
          {t('organization.team.retireBody', { limit: props.teamsLimit })}
        </p>
        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={props.onCancel} className={TW_BTN_CANCEL_PILL}>
            {t('common.cancel')}
          </button>
          <button type="button" disabled={props.busy} onClick={props.onConfirm} className={TW_BTN_DANGER_CONFIRM_PILL}>
            {t('organization.team.retire')}
          </button>
        </div>
      </div>
    </div>
  );
}

function useCardAction(): {
  readonly busy: boolean;
  readonly error: string | null;
  readonly run: (action: () => Promise<void>, onDone?: () => void) => void;
} {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = (action: () => Promise<void>, onDone?: () => void): void => {
    setBusy(true);
    setError(null);
    void action()
      .then(() => {
        onDone?.();
      })
      .catch((failure: unknown) => {
        setError(describeOrganizationError(t, failure));
      })
      .finally(() => {
        setBusy(false);
      });
  };
  return { busy, error, run };
}

function addMemberCandidates(
  ledger: NativeOrganizationLedger,
  profiles: readonly AgentProfileView[],
): { readonly candidates: readonly AgentProfileView[]; readonly capBlocked: boolean } {
  const eligible = eligibleMemberProfiles(ledger, profiles);
  if (remainingAgentSlots(ledger.capacity) > 0) return { candidates: eligible, capBlocked: false };
  const counted = countedAgentProfileIds(ledger);
  const candidates = eligible.filter((profile) => counted.has(profile.profileId));
  return { candidates, capBlocked: candidates.length < eligible.length };
}

/** Why "Add member" is unavailable, or null when it is available. */
function addMemberBlockReason(
  t: TFunction,
  entry: NativeOrganizationTeam,
  ledger: NativeOrganizationLedger,
  candidates: { readonly candidates: readonly AgentProfileView[]; readonly capBlocked: boolean },
): string | null {
  if (entry.members.length >= entry.maxMembers) return t('organization.team.teamFull', { max: entry.maxMembers });
  if (candidates.candidates.length > 0) return null;
  return candidates.capBlocked
    ? t('organization.team.agentCapReached', { limit: ledger.capacity.agentsLimit })
    : t('organization.team.noEligible');
}

function leadershipLine(t: TFunction, entry: NativeOrganizationTeam, profiles: readonly AgentProfileView[]): string {
  const { leadership, members } = entry;
  if (leadership.state === 'LEADERLESS') return t('organization.team.leaderless');
  const leaderMember = members.find((m) => m.participationId === leadership.leaderParticipationId);
  return t('organization.team.ledBy', {
    name: resolveProfileName(profiles, leadership.leaderProfileId, leaderMember?.displayName ?? null),
  });
}

export function OrganizationTeamCard({
  entry,
  ledger,
  profiles,
  availableSkills,
  readOnly,
  actions,
  schedules,
  onScheduleTeam,
}: OrganizationTeamCardProps): ReactElement {
  const { t } = useTranslation();
  const [panel, setPanel] = useState<CardPanel>('none');
  const [confirmRetire, setConfirmRetire] = useState(false);
  const [pendingRemove, setPendingRemove] = useState<RemoveTeamMemberTarget | null>(null);
  const { busy, error, run } = useCardAction();
  const { team, members } = entry;
  const retired = isRetiredTeam(entry);
  const editable = !readOnly && !retired;
  const addable = addMemberCandidates(ledger, profiles);
  const addBlockReason = addMemberBlockReason(t, entry, ledger, addable);
  const leadershipText = leadershipLine(t, entry, profiles);

  return (
    <article aria-label={t('organization.team.aria', { name: team.name })} className={`${TW_CARD} p-5 space-y-4`}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-[var(--foreground)] truncate">{team.name}</h3>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--secondary)] text-[var(--muted-foreground)]">
              {t(retired ? 'organization.team.stateRetired' : 'organization.team.stateActive')}
            </span>
          </div>
          {team.purpose.length > 0 ? (
            <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{team.purpose}</p>
          ) : null}
          <p data-testid={`org-team-leadership-${team.teamId}`} className="text-xs text-[var(--foreground)]">
            {leadershipText}
          </p>
        </div>
        {editable ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid={`org-launch-team-dag-${team.teamId}`}
              disabled={members.length === 0}
              title={members.length === 0 ? t('organization.team.runNeedsMembers') : undefined}
              onClick={() => {
                setPanel(panel === 'launch' ? 'none' : 'launch');
              }}
              className={TW_BTN_PRIMARY}
            >
              <GitBranchIcon className="w-3.5 h-3.5" />
              <span>{t('organization.team.runDag')}</span>
            </button>
            <button
              type="button"
              disabled={addBlockReason !== null}
              title={addBlockReason ?? undefined}
              onClick={() => {
                setPanel(panel === 'add' ? 'none' : 'add');
              }}
              className={TW_BTN_SECONDARY}
            >
              <PlusIcon className="w-3.5 h-3.5" />
              <span>{t('organization.team.addMember')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmRetire(true);
              }}
              className={TW_BTN_SECONDARY}
            >
              <span>{t('organization.team.retire')}</span>
            </button>
          </div>
        ) : null}
      </header>

      <TeamScheduleSummary
        organizationId={ledger.organization.organizationId}
        teamId={team.teamId}
        schedules={schedules}
        onScheduleTeam={editable ? onScheduleTeam : undefined}
      />

      {error !== null ? (
        <div role="alert" className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]">
          <AlertIcon className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      ) : null}
      {editable && addBlockReason !== null ? (
        <p className="text-[11px] text-[var(--muted-foreground)]">{addBlockReason}</p>
      ) : null}

      {editable && panel === 'add' && addBlockReason === null ? (
        <TeamMemberAddForm
          teamId={team.teamId}
          candidates={addable.candidates}
          availableSkills={availableSkills}
          busy={busy}
          onCancel={() => {
            setPanel('none');
          }}
          onSubmit={(input) => {
            run(
              () => actions.addMember(team.teamId, { expectedTeamRevision: team.revision, ...input }),
              () => {
                setPanel('none');
              },
            );
          }}
        />
      ) : null}

      {editable && panel === 'launch' ? (
        <TeamDagLaunchForm
          teamId={team.teamId}
          teamName={team.name}
          defaultPrompt={team.purpose}
          busy={busy}
          onCancel={() => {
            setPanel('none');
          }}
          onSubmit={(submission) => {
            run(
              () =>
                actions.launchTeamDag({
                  organizationId: ledger.organization.organizationId,
                  teamId: team.teamId,
                  teamName: team.name,
                  memberCount: members.length,
                  ...submission,
                }),
              () => {
                setPanel('none');
              },
            );
          }}
        />
      ) : null}

      <OrganizationTeamMemberList
        entry={entry}
        profiles={profiles}
        editable={editable}
        busy={busy}
        onRemove={(participationId) => {
          setPendingRemove(buildRemoveTargetFromTeamEntry(entry, profiles, participationId));
        }}
      />

      {pendingRemove !== null ? (
        <RemoveTeamMemberDialog
          teamName={team.name}
          currentMemberCount={members.length}
          target={pendingRemove}
          busy={busy}
          onCancel={() => {
            setPendingRemove(null);
          }}
          onConfirm={() => {
            const target = pendingRemove;
            setPendingRemove(null);
            run(() =>
              actions.removeMember(team.teamId, {
                expectedTeamRevision: team.revision,
                participationId: target.participationId,
              }),
            );
          }}
        />
      ) : null}

      {confirmRetire ? (
        <RetireTeamDialog
          teamName={team.name}
          teamsLimit={ledger.capacity.teamsLimit}
          busy={busy}
          onCancel={() => {
            setConfirmRetire(false);
          }}
          onConfirm={() => {
            setConfirmRetire(false);
            run(() => actions.retireTeam(team.teamId, team.revision));
          }}
        />
      ) : null}
    </article>
  );
}
