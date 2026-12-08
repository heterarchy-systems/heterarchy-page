import { useMemo, useState, type ReactElement, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { CreateTeamInput } from '../../api/nativeOrganizationCommands';
import type { NativeOrganizationLedger } from '../../api/nativeOrganizationTypes';
import {
  TEAM_NAME_MAX_CHARS,
  TEAM_PURPOSE_MAX_CHARS,
  TEAM_ROLE_LABEL_MAX_CHARS,
  TEAM_SIZE_MAX,
  TEAM_SIZE_MIN,
} from '../../api/nativeOrganizationWire';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_FIELD_LABEL, TW_INPUT } from '../../styles/twTokens';
import { PlusIcon } from '../icons/MonolineIcons';
import type { AgentProfileView } from '../types/uiModels';
import {
  countedAgentProfileIds,
  describeOrganizationError,
  eligibleMemberProfiles,
  normalizedRoleLabel,
  remainingAgentSlots,
  roleLabelValid,
} from './organizationLedgerUi';

export interface TeamBuilderFormProps {
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
  readonly onSubmit: (input: CreateTeamInput) => Promise<void>;
  readonly onCancel: () => void;
}

type PickBlock = 'sizeReached' | 'agentCapReached' | null;

/** Forms a team from existing global agent profiles; the ledger's capacity is the authority for limits. */
export function TeamBuilderForm({ ledger, profiles, onSubmit, onCancel }: TeamBuilderFormProps): ReactElement {
  const { t } = useTranslation();
  const maxSize = Math.max(TEAM_SIZE_MIN, Math.min(TEAM_SIZE_MAX, ledger.capacity.teamMembersLimit));
  const candidates = useMemo(() => eligibleMemberProfiles(ledger, profiles), [ledger, profiles]);
  const counted = useMemo(() => countedAgentProfileIds(ledger), [ledger]);
  const freeAgentSlots = remainingAgentSlots(ledger.capacity);
  const [name, setName] = useState('');
  const [purpose, setPurpose] = useState('');
  const [size, setSize] = useState(maxSize);
  const [selected, setSelected] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const newAgentsSelected = [...selected.keys()].filter((id) => !counted.has(id)).length;
  const pickBlockFor = (profileId: string): PickBlock => {
    if (selected.has(profileId)) return null;
    if (selected.size >= size) return 'sizeReached';
    if (!counted.has(profileId) && newAgentsSelected >= freeAgentSlots) return 'agentCapReached';
    return null;
  };
  const anyBlock: PickBlock =
    selected.size >= size && candidates.length > selected.size
      ? 'sizeReached'
      : candidates.some((p) => pickBlockFor(p.profileId) === 'agentCapReached')
        ? 'agentCapReached'
        : null;
  const rolesValid = [...selected.values()].every((role) => roleLabelValid(role.trim()));
  const nameValid = name.trim().length > 0 && name.trim().length <= TEAM_NAME_MAX_CHARS;
  const purposeValid = purpose.trim().length > 0 && purpose.trim().length <= TEAM_PURPOSE_MAX_CHARS;
  const countValid = selected.size >= TEAM_SIZE_MIN && selected.size <= size;
  const canSubmit = !submitting && nameValid && purposeValid && rolesValid && countValid;

  const toggle = (profileId: string): void => {
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(profileId)) next.delete(profileId);
      else if (pickBlockFor(profileId) === null) next.set(profileId, '');
      return next;
    });
  };

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await onSubmit({
        name: name.trim(),
        purpose: purpose.trim(),
        maxMembers: size,
        members: [...selected].map(([profileId, role]) => ({ profileId, role: normalizedRoleLabel(role) })),
      });
    } catch (error: unknown) {
      setSubmitError(describeOrganizationError(t, error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form aria-label={t('organization.teamBuilder.aria')} onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="space-y-1 sm:col-span-2">
          <label htmlFor="team-builder-name" className={TW_FIELD_LABEL}>{t('organization.teamBuilder.name')}</label>
          <input
            id="team-builder-name"
            type="text"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
            }}
            placeholder={t('organization.teamBuilder.namePlaceholder')}
            className={TW_INPUT}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="team-builder-size" className={TW_FIELD_LABEL}>{t('organization.teamBuilder.size')}</label>
          <select
            id="team-builder-size"
            value={size}
            onChange={(event) => {
              setSize(Number(event.target.value));
            }}
            className={TW_INPUT}
          >
            {Array.from({ length: maxSize - TEAM_SIZE_MIN + 1 }, (_, i) => i + TEAM_SIZE_MIN).map((n) => (
              <option key={n} value={n}>{String(n)}</option>
            ))}
          </select>
        </div>
      </div>
      <p className="text-[11px] text-[var(--muted-foreground)]">{t('organization.teamBuilder.sizeHint', { max: maxSize })}</p>

      <div className="space-y-1">
        <label htmlFor="team-builder-purpose" className={TW_FIELD_LABEL}>{t('organization.teamBuilder.purpose')}</label>
        <textarea
          id="team-builder-purpose"
          rows={2}
          value={purpose}
          required
          maxLength={TEAM_PURPOSE_MAX_CHARS}
          onChange={(event) => {
            setPurpose(event.target.value);
          }}
          placeholder={t('organization.teamBuilder.purposePlaceholder')}
          className={`${TW_INPUT} resize-none`}
        />
      </div>

      <fieldset className="space-y-2">
        <legend className="text-xs font-medium text-[var(--foreground)]">
          {t('organization.teamBuilder.members', { count: selected.size, max: size })}
        </legend>
        <p className="text-[11px] text-[var(--muted-foreground)]">{t('organization.teamBuilder.membersHint')}</p>
        <ul className="space-y-1.5">
          {candidates.map((profile) => {
            const role = selected.get(profile.profileId);
            return (
              <li key={profile.profileId} className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-3 py-2">
                <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                  <input
                    type="checkbox"
                    className="accent-[var(--foreground)]"
                    checked={role !== undefined}
                    disabled={pickBlockFor(profile.profileId) !== null}
                    aria-label={t('organization.teamBuilder.selectMember', { name: profile.displayName })}
                    onChange={() => {
                      toggle(profile.profileId);
                    }}
                  />
                  <span className="text-xs font-medium text-[var(--foreground)] truncate">{profile.displayName}</span>
                </label>
                {role !== undefined ? (
                  <input
                    type="text"
                    value={role}
                    aria-label={t('organization.teamBuilder.roleAria', { name: profile.displayName })}
                    aria-invalid={!roleLabelValid(role.trim())}
                    placeholder={t('organization.teamBuilder.rolePlaceholder')}
                    onChange={(event) => {
                      const value = event.target.value;
                      setSelected((prev) => new Map(prev).set(profile.profileId, value));
                    }}
                    className="w-44 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs text-[var(--foreground)]"
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      </fieldset>

      <div role="status" className="space-y-1 text-[11px] text-[var(--muted-foreground)]">
        {anyBlock === 'sizeReached' ? <p>{t('organization.teamBuilder.sizeReached', { max: size })}</p> : null}
        {anyBlock === 'agentCapReached' ? (
          <p>{t('organization.teamBuilder.agentCapReached', { limit: ledger.capacity.agentsLimit })}</p>
        ) : null}
        {!nameValid ? <p>{t('organization.teamBuilder.nameRequired', { max: TEAM_NAME_MAX_CHARS })}</p> : null}
        {!purposeValid ? <p>{t('organization.teamBuilder.purposeRequired', { max: TEAM_PURPOSE_MAX_CHARS })}</p> : null}
        {!rolesValid ? <p>{t('organization.teamBuilder.roleInvalid', { max: TEAM_ROLE_LABEL_MAX_CHARS })}</p> : null}
        {selected.size < TEAM_SIZE_MIN ? <p>{t('organization.teamBuilder.minMembers')}</p> : null}
      </div>

      {submitError !== null ? (
        <div role="alert" className="px-3.5 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]">
          {submitError}
        </div>
      ) : null}

      <div className="flex items-center justify-end gap-2">
        <button type="button" onClick={onCancel} className={TW_BTN_SECONDARY}>
          <span>{t('common.cancel')}</span>
        </button>
        <button type="submit" disabled={!canSubmit} className={TW_BTN_PRIMARY}>
          <PlusIcon className="w-3.5 h-3.5" />
          <span>{t(submitting ? 'organization.teamBuilder.submitting' : 'organization.teamBuilder.submit')}</span>
        </button>
      </div>
    </form>
  );
}
