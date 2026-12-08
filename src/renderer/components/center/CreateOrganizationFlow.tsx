import { useState, type ReactElement, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { CreateOrganizationInput } from '../../api/nativeOrganizationCommands';
import {
  ORGANIZATION_NAME_MAX_CHARS,
  ORGANIZATION_PURPOSE_MAX_CHARS,
  isSingleLine,
} from '../../api/nativeOrganizationWire';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_CARD, TW_FIELD_LABEL, TW_INPUT } from '../../styles/twTokens';
import type { AgentProfileView } from '../types/uiModels';
import { describeOrganizationError, isActiveProfile } from './organizationLedgerUi';

export interface CreateOrganizationFlowProps {
  readonly profiles: readonly AgentProfileView[];
  readonly onCreate: (input: CreateOrganizationInput) => Promise<void>;
  readonly onCancel?: (() => void) | undefined;
}

type NameIssueKey =
  | 'organization.create.nameRequired'
  | 'organization.create.nameSingleLine'
  | 'organization.create.tooLong';

function nameIssueKey(name: string): NameIssueKey | null {
  const trimmed = name.trim();
  if (trimmed.length === 0) return 'organization.create.nameRequired';
  if (!isSingleLine(name)) return 'organization.create.nameSingleLine';
  if (trimmed.length > ORGANIZATION_NAME_MAX_CHARS) return 'organization.create.tooLong';
  return null;
}

/** Two short steps: name the organization, then choose its Orchestrator. */
export function CreateOrganizationFlow({ profiles, onCreate, onCancel }: CreateOrganizationFlowProps): ReactElement {
  const { t } = useTranslation();
  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState('');
  const [purpose, setPurpose] = useState('');
  const [orchestratorProfileId, setOrchestratorProfileId] = useState('');
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const activeProfiles = profiles.filter(isActiveProfile);
  const nameIssue = nameIssueKey(name);
  const purposeTooLong = purpose.trim().length > ORGANIZATION_PURPOSE_MAX_CHARS;
  const orchestratorValid = activeProfiles.some((p) => p.profileId === orchestratorProfileId);

  const handleDetails = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    setTouched(true);
    if (nameIssue === null && !purposeTooLong) setStep(2);
  };

  const handleCreate = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (!orchestratorValid || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await onCreate({ displayName: name.trim(), purpose: purpose.trim(), orchestratorProfileId });
    } catch (error: unknown) {
      setSubmitError(describeOrganizationError(t, error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section aria-label={t('organization.create.aria')} className={`${TW_CARD} mx-auto w-full max-w-xl p-6 space-y-4`}>
      <div className="space-y-1">
        <div className="text-[11px] font-medium text-[var(--muted-foreground)]">
          {t('organization.create.stepOf', { step })}
        </div>
        <h3 className="text-base font-semibold text-[var(--foreground)]">
          {t(step === 1 ? 'organization.create.detailsTitle' : 'organization.create.orchestratorTitle')}
        </h3>
      </div>

      {step === 1 ? (
        <form onSubmit={handleDetails} className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="org-create-name" className={TW_FIELD_LABEL}>{t('organization.create.nameLabel')}</label>
            <input
              id="org-create-name"
              type="text"
              value={name}
              aria-invalid={touched && nameIssue !== null}
              onChange={(event) => {
                setName(event.target.value);
              }}
              placeholder={t('organization.create.namePlaceholder')}
              className={TW_INPUT}
            />
            {touched && nameIssue !== null ? (
              <p className="text-[11px] text-[var(--error)]">{t(nameIssue, { max: ORGANIZATION_NAME_MAX_CHARS })}</p>
            ) : null}
          </div>
          <div className="space-y-1">
            <label htmlFor="org-create-purpose" className={TW_FIELD_LABEL}>{t('organization.create.purposeLabel')}</label>
            <textarea
              id="org-create-purpose"
              rows={3}
              value={purpose}
              onChange={(event) => {
                setPurpose(event.target.value);
              }}
              placeholder={t('organization.create.purposePlaceholder')}
              className={`${TW_INPUT} resize-none`}
            />
            {purposeTooLong ? (
              <p className="text-[11px] text-[var(--error)]">
                {t('organization.create.tooLong', { max: ORGANIZATION_PURPOSE_MAX_CHARS })}
              </p>
            ) : null}
          </div>
          <div className="flex items-center justify-end gap-2">
            {onCancel !== undefined ? (
              <button type="button" onClick={onCancel} className={TW_BTN_SECONDARY}>
                <span>{t('common.cancel')}</span>
              </button>
            ) : null}
            <button type="submit" className={TW_BTN_PRIMARY}>
              <span>{t('organization.create.next')}</span>
            </button>
          </div>
        </form>
      ) : (
        <form onSubmit={(event) => void handleCreate(event)} className="space-y-4">
          <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
            {t('organization.create.orchestratorExplain')}
          </p>
          {activeProfiles.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--border)] px-3 py-3 text-xs text-[var(--muted-foreground)]">
              {t('organization.create.noProfiles')}
            </p>
          ) : (
            <div className="space-y-1">
              <label htmlFor="org-create-orchestrator" className={TW_FIELD_LABEL}>
                {t('organization.create.orchestratorLabel')}
              </label>
              <select
                id="org-create-orchestrator"
                value={orchestratorProfileId}
                onChange={(event) => {
                  setOrchestratorProfileId(event.target.value);
                }}
                className={TW_INPUT}
              >
                <option value="">{t('organization.create.chooseProfile')}</option>
                {activeProfiles.map((profile) => (
                  <option key={profile.profileId} value={profile.profileId}>{profile.displayName}</option>
                ))}
              </select>
            </div>
          )}
          {submitError !== null ? (
            <div role="alert" className="px-3.5 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]">
              {submitError}
            </div>
          ) : null}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                setStep(1);
              }}
              className={TW_BTN_SECONDARY}
            >
              <span>{t('organization.create.back')}</span>
            </button>
            <button type="submit" disabled={!orchestratorValid || submitting} className={TW_BTN_PRIMARY}>
              <span>{t(submitting ? 'organization.create.submitting' : 'organization.create.submit')}</span>
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
