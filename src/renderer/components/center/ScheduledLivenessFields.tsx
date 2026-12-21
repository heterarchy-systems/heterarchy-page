import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  DagSettlementMode,
  ScheduledExecutionKind,
  ScheduleOnParkedPolicy,
} from '../../api/types';
import { TW_FIELD_LABEL, TW_INPUT_COMPACT } from '../../styles/twTokens';

export interface ScheduledLivenessFieldsProps {
  readonly kind: ScheduledExecutionKind;
  readonly onParked: ScheduleOnParkedPolicy;
  readonly onOnParkedChange: (policy: ScheduleOnParkedPolicy) => void;
  readonly maxTickDurationSeconds: string;
  readonly onMaxTickDurationSecondsChange: (value: string) => void;
  readonly maxConsecutiveFailures: string;
  readonly onMaxConsecutiveFailuresChange: (value: string) => void;
  readonly dagSettlementMode: DagSettlementMode | '';
  readonly onDagSettlementModeChange: (mode: DagSettlementMode | '') => void;
}

function readOnParkedPolicy(raw: string): ScheduleOnParkedPolicy {
  if (raw === 'continue' || raw === 'safe_mode_tick') return raw;
  return 'skip';
}

function readDagSettlementMode(raw: string): DagSettlementMode | '' {
  if (raw === 'FORGE_WORKTREE_COMMIT' || raw === 'STRUCTURED_DECISION_RECEIPT') return raw;
  return '';
}

export function ScheduledLivenessFields(props: ScheduledLivenessFieldsProps): ReactElement {
  const { t } = useTranslation();

  return (
    <fieldset
      data-testid="scheduled-liveness-fields"
      className="space-y-3 rounded-2xl border border-[var(--card-border)] bg-[var(--sidebar)]/50 p-3.5"
    >
      <div className="space-y-0.5">
        <legend className="text-xs font-semibold text-[var(--foreground)]">
          {t('admin.scheduledForm.livenessSectionTitle')}
        </legend>
        <p className="text-[11px] text-[var(--muted-foreground)] leading-relaxed">
          {t('admin.scheduledForm.livenessHint')}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="space-y-1">
          <span className={TW_FIELD_LABEL}>{t('admin.scheduledForm.onParkedLabel')}</span>
          <select
            value={props.onParked}
            onChange={(event) => props.onOnParkedChange(readOnParkedPolicy(event.target.value))}
            className={TW_INPUT_COMPACT}
          >
            <option value="skip">{t('admin.scheduledForm.onParkedSkip')}</option>
            <option value="continue">{t('admin.scheduledForm.onParkedContinue')}</option>
            <option value="safe_mode_tick">{t('admin.scheduledForm.onParkedSafeModeTick')}</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className={TW_FIELD_LABEL}>{t('admin.scheduledForm.maxTickDurationLabel')}</span>
          <input
            type="number"
            min={0}
            step={1}
            value={props.maxTickDurationSeconds}
            onChange={(event) => props.onMaxTickDurationSecondsChange(event.target.value)}
            placeholder={t('admin.scheduledForm.maxTickDurationPlaceholder')}
            className={`${TW_INPUT_COMPACT} font-mono tabular-nums`}
          />
        </label>

        <label className="space-y-1">
          <span className={TW_FIELD_LABEL}>{t('admin.scheduledForm.maxConsecutiveFailuresLabel')}</span>
          <input
            type="number"
            min={0}
            max={100}
            step={1}
            value={props.maxConsecutiveFailures}
            onChange={(event) => props.onMaxConsecutiveFailuresChange(event.target.value)}
            className={`${TW_INPUT_COMPACT} font-mono tabular-nums`}
          />
        </label>
      </div>

      {props.kind === 'dag' ? (
        <label className="block max-w-xs space-y-1">
          <span className={TW_FIELD_LABEL}>{t('admin.scheduledForm.settlementModeLabel')}</span>
          <select
            value={props.dagSettlementMode}
            onChange={(event) => props.onDagSettlementModeChange(readDagSettlementMode(event.target.value))}
            className={TW_INPUT_COMPACT}
          >
            <option value="">{t('admin.scheduledForm.settlementModeAuto')}</option>
            <option value="STRUCTURED_DECISION_RECEIPT">
              {t('admin.scheduledForm.settlementModeReceipt')}
            </option>
            <option value="FORGE_WORKTREE_COMMIT">
              {t('admin.scheduledForm.settlementModeWorktree')}
            </option>
          </select>
        </label>
      ) : null}
    </fieldset>
  );
}
