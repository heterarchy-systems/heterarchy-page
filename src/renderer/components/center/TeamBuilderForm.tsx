import { useMemo, useState, type ReactElement, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { CreateGovernanceTeamRequest, GovernanceMemberSpec } from '../../api/types';
import { CloseIcon, PlusIcon } from '../icons/MonolineIcons';
import type { AgentProfileView } from '../types/uiModels';

export type TeamBuilderRequest = Omit<CreateGovernanceTeamRequest, 'workspaceId'>;

export interface TeamBuilderFormProps {
  readonly profiles: readonly AgentProfileView[];
  readonly onSubmit: (request: TeamBuilderRequest) => void | Promise<void>;
  readonly onCancel?: (() => void) | undefined;
  readonly submitLabel?: string | undefined;
  readonly excludedModelIds?: readonly string[] | undefined;
}

type MemberRole = 'WORKER' | 'VERIFIER' | 'LEADER_CANDIDATE';

const MEMBER_ROLES = [
  { value: 'WORKER', labelKey: 'organization.teamBuilder.roleWorker' },
  { value: 'VERIFIER', labelKey: 'organization.teamBuilder.roleVerifier' },
  { value: 'LEADER_CANDIDATE', labelKey: 'organization.teamBuilder.roleLeaderCandidate' },
] as const satisfies readonly { readonly value: MemberRole; readonly labelKey: string }[];

interface MemberDraft {
  readonly role: MemberRole;
  readonly tenureMinutes: string;
  readonly performancePct: string;
}

const DEFAULT_MEMBER_DRAFT: MemberDraft = { role: 'WORKER', tenureMinutes: '0', performancePct: '0' };

const INPUT_CLASS =
  'w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs text-[var(--foreground)]';

function isMemberRole(value: string): value is MemberRole {
  return value === 'WORKER' || value === 'VERIFIER' || value === 'LEADER_CANDIDATE';
}

function toNonNegativeNumber(raw: string, max: number): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return 0;
  }
  return Math.min(parsed, max);
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Reusable Team Builder form producing a CreateGovernanceTeamRequest (without workspaceId). */
export function TeamBuilderForm({
  profiles,
  onSubmit,
  onCancel,
  submitLabel,
  excludedModelIds = [],
}: TeamBuilderFormProps): ReactElement {
  const { t } = useTranslation();
  const excludedSet = useMemo(() => new Set(excludedModelIds), [excludedModelIds]);
  const activeProfiles = useMemo(
    () =>
      profiles.filter((profile) => {
        if (profile.lifecycleState.toLowerCase() === 'retired') {
          return false;
        }
        if (profile.preferredModel !== null && excludedSet.has(profile.preferredModel)) {
          return false;
        }
        return true;
      }),
    [excludedSet, profiles],
  );
  const [name, setName] = useState('');
  const [mission, setMission] = useState('');
  const [thresholdN, setThresholdN] = useState('3');
  const [orchestrationProfileId, setOrchestrationProfileId] = useState('');
  const [leaderHintProfileId, setLeaderHintProfileId] = useState('');
  const [selected, setSelected] = useState<ReadonlyMap<string, MemberDraft>>(new Map());
  const [triggerLeaderElection, setTriggerLeaderElection] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const toggleMember = (profileId: string): void => {
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(profileId)) {
        next.delete(profileId);
      } else {
        next.set(profileId, DEFAULT_MEMBER_DRAFT);
      }
      return next;
    });
  };

  const patchMember = (profileId: string, patch: Partial<MemberDraft>): void => {
    setSelected((prev) => {
      const current = prev.get(profileId);
      if (current === undefined) {
        return prev;
      }
      const next = new Map(prev);
      next.set(profileId, { ...current, ...patch });
      return next;
    });
  };

  const orchestrationProfile = activeProfiles.find((p) => p.profileId === orchestrationProfileId);
  const canSubmit =
    name.trim().length > 0 && orchestrationProfile !== undefined && selected.size > 0 && !isSubmitting;

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (orchestrationProfile === undefined || name.trim().length === 0 || selected.size === 0) {
      return;
    }
    const memberSpecs: GovernanceMemberSpec[] = [];
    for (const profile of activeProfiles) {
      const draft = selected.get(profile.profileId);
      if (draft === undefined) {
        continue;
      }
      memberSpecs.push({
        agentId: profile.profileId,
        displayName: profile.displayName,
        model: profile.preferredModel ?? 'default',
        role: profile.profileId === leaderHintProfileId ? 'LEADER_CANDIDATE' : draft.role,
        tenureMinutes: toNonNegativeNumber(draft.tenureMinutes, 1_000_000),
        performancePct: toNonNegativeNumber(draft.performancePct, 100),
      });
    }
    const threshold = Math.max(1, Math.floor(toNonNegativeNumber(thresholdN, 1000)));
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await onSubmit({
        name: name.trim(),
        mission: mission.trim(),
        autoFormThresholdN: threshold,
        orchestrationAgentName: orchestrationProfile.displayName,
        memberSpecs,
        triggerLeaderElection,
      });
      setName('');
      setMission('');
      setSelected(new Map());
      setLeaderHintProfileId('');
      setTriggerLeaderElection(false);
    } catch (error: unknown) {
      setSubmitError(errorText(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectedProfiles = activeProfiles.filter((p) => selected.has(p.profileId));

  return (
    <form
      aria-label={t('organization.teamBuilder.aria')}
      onSubmit={(event) => void handleSubmit(event)}
      className="space-y-4"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
          <label htmlFor="team-builder-threshold" className="text-xs font-medium text-[var(--foreground)]">
            {t('organization.teamBuilder.threshold')}
          </label>
          <input
            id="team-builder-threshold"
            type="number"
            min={1}
            value={thresholdN}
            onChange={(event) => {
              setThresholdN(event.target.value);
            }}
            className={INPUT_CLASS}
          />
        </div>
      </div>

      <div className="space-y-1">
        <label htmlFor="team-builder-mission" className="text-xs font-medium text-[var(--foreground)]">
          {t('organization.teamBuilder.mission')}
        </label>
        <textarea
          id="team-builder-mission"
          value={mission}
          rows={2}
          onChange={(event) => {
            setMission(event.target.value);
          }}
          placeholder={t('organization.teamBuilder.missionPlaceholder')}
          className={`${INPUT_CLASS} resize-none`}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label htmlFor="team-builder-orchestrator" className="text-xs font-medium text-[var(--foreground)]">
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
          <label htmlFor="team-builder-leader-hint" className="text-xs font-medium text-[var(--foreground)]">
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
          {t('organization.teamBuilder.members', { n: selected.size })}
        </legend>
        {activeProfiles.length === 0 ? (
          <p className="text-xs text-[var(--muted-foreground)] rounded-xl border border-dashed border-[var(--border)] px-3 py-3">
            {t('organization.teamBuilder.noProfiles')}
          </p>
        ) : (
          <ul className="space-y-1.5">
            {activeProfiles.map((profile) => {
              const draft = selected.get(profile.profileId);
              const isChecked = draft !== undefined;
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
                        aria-label={t('organization.teamBuilder.selectMember', { name: profile.displayName })}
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
                    {draft !== undefined ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label={t('organization.teamBuilder.roleAria', { name: profile.displayName })}
                          value={draft.role}
                          onChange={(event) => {
                            const value = event.target.value;
                            if (isMemberRole(value)) {
                              patchMember(profile.profileId, { role: value });
                            }
                          }}
                          className="px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs"
                        >
                          {MEMBER_ROLES.map((role) => (
                            <option key={role.value} value={role.value}>
                              {t(role.labelKey)}
                            </option>
                          ))}
                        </select>
                        <label className="flex items-center gap-1 text-[11px] text-[var(--muted-foreground)]">
                          {t('organization.teamBuilder.tenure')}
                          <input
                            type="number"
                            min={0}
                            aria-label={t('organization.teamBuilder.tenureAria', { name: profile.displayName })}
                            value={draft.tenureMinutes}
                            onChange={(event) => {
                              patchMember(profile.profileId, { tenureMinutes: event.target.value });
                            }}
                            className="w-16 px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs text-[var(--foreground)]"
                          />
                        </label>
                        <label className="flex items-center gap-1 text-[11px] text-[var(--muted-foreground)]">
                          {t('organization.teamBuilder.performance')}
                          <input
                            type="number"
                            min={0}
                            max={100}
                            aria-label={t('organization.teamBuilder.performanceAria', { name: profile.displayName })}
                            value={draft.performancePct}
                            onChange={(event) => {
                              patchMember(profile.profileId, { performancePct: event.target.value });
                            }}
                            className="w-16 px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs text-[var(--foreground)]"
                          />
                        </label>
                      </div>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </fieldset>

      <label className="flex items-center gap-2 text-xs text-[var(--foreground)] cursor-pointer">
        <input
          type="checkbox"
          className="accent-[var(--foreground)]"
          checked={triggerLeaderElection}
          onChange={(event) => {
            setTriggerLeaderElection(event.target.checked);
          }}
        />
        <span>{t('organization.teamBuilder.triggerElection')}</span>
      </label>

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
        <button
          type="submit"
          disabled={!canSubmit}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--foreground)] text-[var(--background)] text-xs font-medium hover:opacity-90 disabled:opacity-45 transition-opacity duration-150"
        >
          <PlusIcon className="w-3.5 h-3.5" />
          <span>{isSubmitting ? t('organization.teamBuilder.submitting') : (submitLabel ?? t('organization.teamBuilder.submit'))}</span>
        </button>
      </div>
    </form>
  );
}
