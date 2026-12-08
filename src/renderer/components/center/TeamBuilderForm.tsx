import { useMemo, useState, type ReactElement, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { CloseIcon, PlusIcon, ShieldIcon } from '../icons/MonolineIcons';
import type { AgentProfileView } from '../types/uiModels';
import { isModelExcluded } from './orchestrationPromptBuilders';
import { MAX_TEAM_MEMBERS_CAP, formatErrorText } from './organizationLedgerUi';

export type TeamDraftMemberRole = 'WORKER' | 'VERIFIER' | 'LEADER_CANDIDATE';

export interface TeamDraftMemberSpec {
  readonly profileId: string;
  readonly displayName: string;
  readonly model: string;
  readonly role: TeamDraftMemberRole;
}

export interface TeamBuilderRequest {
  readonly name: string;
  readonly purpose: string;
  readonly orchestrationAgentName: string;
  readonly members: readonly TeamDraftMemberSpec[];
}

export interface TeamBuilderFormProps {
  readonly profiles: readonly AgentProfileView[];
  readonly onSubmit?: ((request: TeamBuilderRequest) => void | Promise<void>) | undefined;
  readonly onCancel?: (() => void) | undefined;
  readonly submitLabel?: string | undefined;
  readonly excludedModelIds?: readonly string[] | undefined;
}

const MEMBER_ROLES = [
  { value: 'WORKER', labelKey: 'organization.teamBuilder.roleWorker' },
  { value: 'VERIFIER', labelKey: 'organization.teamBuilder.roleVerifier' },
  { value: 'LEADER_CANDIDATE', labelKey: 'organization.teamBuilder.roleLeaderCandidate' },
] as const satisfies readonly { readonly value: TeamDraftMemberRole; readonly labelKey: string }[];

const INPUT_CLASS =
  'w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs text-[var(--foreground)]';

function isMemberRole(value: string): value is TeamDraftMemberRole {
  return value === 'WORKER' || value === 'VERIFIER' || value === 'LEADER_CANDIDATE';
}

/**
 * Roster draft & live-session guidance form for Week-1 Organization MVP.
 * Durable team formation is anchored by live Forge/Orchestration agent execution sessions;
 * manual fake tenure/performance inputs are omitted by design.
 */
export function TeamBuilderForm({
  profiles,
  onSubmit,
  onCancel,
  submitLabel,
  excludedModelIds = [],
}: TeamBuilderFormProps): ReactElement {
  const { t } = useTranslation();
  const activeProfiles = useMemo(
    () =>
      profiles.filter((profile) => {
        if (profile.lifecycleState.toLowerCase() === 'retired') {
          return false;
        }
        if (
          profile.preferredModel !== null &&
          isModelExcluded(profile.preferredModel, excludedModelIds)
        ) {
          return false;
        }
        return true;
      }),
    [excludedModelIds, profiles],
  );
  const [name, setName] = useState('');
  const [purpose, setPurpose] = useState('');
  const [orchestrationProfileId, setOrchestrationProfileId] = useState('');
  const [leaderHintProfileId, setLeaderHintProfileId] = useState('');
  const [selectedRoles, setSelectedRoles] = useState<ReadonlyMap<string, TeamDraftMemberRole>>(
    () => new Map(),
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const toggleMember = (profileId: string): void => {
    setSelectedRoles((prev) => {
      const next = new Map(prev);
      if (next.has(profileId)) {
        next.delete(profileId);
      } else if (next.size < MAX_TEAM_MEMBERS_CAP) {
        next.set(profileId, 'WORKER');
      }
      return next;
    });
  };

  const setMemberRole = (profileId: string, role: TeamDraftMemberRole): void => {
    setSelectedRoles((prev) => {
      if (!prev.has(profileId)) {
        return prev;
      }
      const next = new Map(prev);
      next.set(profileId, role);
      return next;
    });
  };

  const orchestrationProfile = activeProfiles.find((p) => p.profileId === orchestrationProfileId);
  const canSubmit =
    onSubmit !== undefined &&
    name.trim().length > 0 &&
    orchestrationProfile !== undefined &&
    selectedRoles.size > 0 &&
    !isSubmitting;

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (
      onSubmit === undefined ||
      orchestrationProfile === undefined ||
      name.trim().length === 0 ||
      selectedRoles.size === 0
    ) {
      return;
    }
    const members: TeamDraftMemberSpec[] = [];
    for (const profile of activeProfiles) {
      const role = selectedRoles.get(profile.profileId);
      if (role === undefined) {
        continue;
      }
      members.push({
        profileId: profile.profileId,
        displayName: profile.displayName,
        model: profile.preferredModel ?? 'default',
        role: profile.profileId === leaderHintProfileId ? 'LEADER_CANDIDATE' : role,
      });
    }
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await onSubmit({
        name: name.trim(),
        purpose: purpose.trim(),
        orchestrationAgentName: orchestrationProfile.displayName,
        members,
      });
      setName('');
      setPurpose('');
      setSelectedRoles(new Map());
      setLeaderHintProfileId('');
    } catch (error: unknown) {
      setSubmitError(formatErrorText(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectedProfiles = activeProfiles.filter((p) => selectedRoles.has(p.profileId));

  return (
    <form
      aria-label={t('organization.teamBuilder.aria')}
      onSubmit={(event) => void handleSubmit(event)}
      className="space-y-4"
    >
      <div
        data-testid="team-builder-session-anchor-notice"
        className="flex items-start gap-2.5 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3.5 py-3 text-xs text-[var(--muted-foreground)] leading-relaxed"
      >
        <ShieldIcon className="w-4 h-4 text-[var(--foreground)] shrink-0 mt-0.5" />
        <p>{t('organization.teamBuilder.sessionAnchorNotice', { max: MAX_TEAM_MEMBERS_CAP })}</p>
      </div>

      <div className="space-y-1">
        <label htmlFor="team-builder-name" className="text-xs font-medium text-[var(--foreground)]">
          {t('organization.teamBuilder.name')}
        </label>
        <input
          id="team-builder-name"
          type="text"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
          }}
          placeholder={t('organization.teamBuilder.namePlaceholder')}
          className={INPUT_CLASS}
        />
      </div>

      <div className="space-y-1">
        <label
          htmlFor="team-builder-mission"
          className="text-xs font-medium text-[var(--foreground)]"
        >
          {t('organization.teamBuilder.mission')}
        </label>
        <textarea
          id="team-builder-mission"
          value={purpose}
          rows={2}
          onChange={(event) => {
            setPurpose(event.target.value);
          }}
          placeholder={t('organization.teamBuilder.missionPlaceholder')}
          className={`${INPUT_CLASS} resize-none`}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label
            htmlFor="team-builder-orchestrator"
            className="text-xs font-medium text-[var(--foreground)]"
          >
            {t('organization.teamBuilder.orchestrator')}
          </label>
          <select
            id="team-builder-orchestrator"
            value={orchestrationProfileId}
            onChange={(event) => {
              setOrchestrationProfileId(event.target.value);
            }}
            className={INPUT_CLASS}
          >
            <option value="">{t('organization.teamBuilder.choose')}</option>
            {activeProfiles.map((profile) => (
              <option key={profile.profileId} value={profile.profileId}>
                {profile.displayName}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label
            htmlFor="team-builder-leader-hint"
            className="text-xs font-medium text-[var(--foreground)]"
          >
            {t('organization.teamBuilder.leaderHint')}
          </label>
          <select
            id="team-builder-leader-hint"
            value={leaderHintProfileId}
            onChange={(event) => {
              setLeaderHintProfileId(event.target.value);
            }}
            className={INPUT_CLASS}
          >
            <option value="">{t('organization.teamBuilder.noLeaderHint')}</option>
            {selectedProfiles.map((profile) => (
              <option key={profile.profileId} value={profile.profileId}>
                {profile.displayName}
              </option>
            ))}
          </select>
        </div>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-xs font-medium text-[var(--foreground)]">
          {t('organization.teamBuilder.members', {
            n: selectedRoles.size,
            max: MAX_TEAM_MEMBERS_CAP,
          })}
        </legend>
        {activeProfiles.length === 0 ? (
          <p className="text-xs text-[var(--muted-foreground)] rounded-xl border border-dashed border-[var(--border)] px-3 py-3">
            {t('organization.teamBuilder.noProfiles')}
          </p>
        ) : (
          <ul className="space-y-1.5">
            {activeProfiles.map((profile) => {
              const role = selectedRoles.get(profile.profileId);
              const isChecked = role !== undefined;
              const capReached = !isChecked && selectedRoles.size >= MAX_TEAM_MEMBERS_CAP;
              return (
                <li
                  key={profile.profileId}
                  className="rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-3 py-2"
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                      <input
                        type="checkbox"
                        className="accent-[var(--foreground)]"
                        checked={isChecked}
                        disabled={capReached}
                        aria-label={t('organization.teamBuilder.selectMember', {
                          name: profile.displayName,
                        })}
                        onChange={() => {
                          toggleMember(profile.profileId);
                        }}
                      />
                      <span className="text-xs font-medium text-[var(--foreground)] truncate">
                        {profile.displayName}
                      </span>
                      <span className="font-mono text-[11px] text-[var(--muted-foreground)] truncate">
                        {profile.preferredModel ?? t('organization.teamBuilder.defaultModel')}
                      </span>
                    </label>
                    {role !== undefined ? (
                      <select
                        aria-label={t('organization.teamBuilder.roleAria', {
                          name: profile.displayName,
                        })}
                        value={role}
                        onChange={(event) => {
                          const value = event.target.value;
                          if (isMemberRole(value)) {
                            setMemberRole(profile.profileId, value);
                          }
                        }}
                        className="px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs"
                      >
                        {MEMBER_ROLES.map((item) => (
                          <option key={item.value} value={item.value}>
                            {t(item.labelKey)}
                          </option>
                        ))}
                      </select>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </fieldset>

      {submitError !== null ? (
        <div
          role="alert"
          className="px-3.5 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]"
        >
          {submitError}
        </div>
      ) : null}

      <div className="flex items-center justify-end gap-2">
        {onCancel !== undefined ? (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)]"
          >
            <CloseIcon className="w-3.5 h-3.5" />
            <span>{t('common.cancel')}</span>
          </button>
        ) : null}
        {onSubmit !== undefined ? (
          <button
            type="submit"
            disabled={!canSubmit}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--foreground)] text-[var(--background)] text-xs font-medium hover:opacity-90 disabled:opacity-45 transition-opacity duration-150"
          >
            <PlusIcon className="w-3.5 h-3.5" />
            <span>
              {isSubmitting
                ? t('organization.teamBuilder.submitting')
                : (submitLabel ?? t('organization.teamBuilder.submit'))}
            </span>
          </button>
        ) : null}
      </div>
    </form>
  );
}
