import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  EVERY_N_HOURS_OPTIONS,
  isValidFiveFieldCronExpression,
  parseEveryNHoursOption,
  type ScheduledCadence,
  type ScheduledEveryNHours,
} from '../../api/scheduledActionBuilder';

const CADENCES = [
  { value: 'every_30_minutes', labelKey: 'admin.scheduledTrigger.cadence.every30' },
  { value: 'hourly', labelKey: 'admin.scheduledTrigger.cadence.hourly' },
  { value: 'every_n_hours', labelKey: 'admin.scheduledTrigger.cadence.everyNHours' },
  { value: 'daily', labelKey: 'admin.scheduledTrigger.cadence.daily' },
  { value: 'weekdays', labelKey: 'admin.scheduledTrigger.cadence.weekdays' },
  { value: 'weekly', labelKey: 'admin.scheduledTrigger.cadence.weekly' },
  { value: 'custom', labelKey: 'admin.scheduledTrigger.cadence.custom' },
] as const;

const WEEKDAY_KEYS = [
  'admin.scheduledTrigger.weekdays.sun',
  'admin.scheduledTrigger.weekdays.mon',
  'admin.scheduledTrigger.weekdays.tue',
  'admin.scheduledTrigger.weekdays.wed',
  'admin.scheduledTrigger.weekdays.thu',
  'admin.scheduledTrigger.weekdays.fri',
  'admin.scheduledTrigger.weekdays.sat',
] as const;

export interface ScheduledTriggerFieldsProps {
  readonly triggerKind: 'once' | 'cron';
  readonly onTriggerKindChange: (kind: 'once' | 'cron') => void;
  readonly cadence: ScheduledCadence;
  readonly onCadenceChange: (cadence: ScheduledCadence) => void;
  readonly localDateTime: string;
  readonly onLocalDateTimeChange: (value: string) => void;
  readonly cronTime: string;
  readonly onCronTimeChange: (value: string) => void;
  readonly weekday: number;
  readonly onWeekdayChange: (value: number) => void;
  readonly everyNHours?: ScheduledEveryNHours | undefined;
  readonly onEveryNHoursChange?: ((value: ScheduledEveryNHours) => void) | undefined;
  readonly customCron?: string | undefined;
  readonly onCustomCronChange?: ((value: string) => void) | undefined;
}

function parseTriggerKind(value: string): 'once' | 'cron' {
  return value === 'once' ? 'once' : 'cron';
}

function parseCadence(value: string): ScheduledCadence {
  const item = CADENCES.find((candidate) => candidate.value === value);
  return item?.value ?? 'daily';
}

function CronCadenceDetailFields(props: ScheduledTriggerFieldsProps): ReactElement | null {
  const { t } = useTranslation();
  const everyNHours = props.everyNHours ?? 2;
  const customCron = props.customCron ?? '';
  const customInvalid =
    props.cadence === 'custom' &&
    customCron.trim().length > 0 &&
    !isValidFiveFieldCronExpression(customCron);

  if (props.cadence === 'every_n_hours') {
    return (
      <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
        {t('admin.scheduledTrigger.everyNHoursLabel')}
        <select
          value={everyNHours}
          onChange={(event) => {
            const parsed = parseEveryNHoursOption(Number(event.target.value));
            if (parsed !== null) props.onEveryNHoursChange?.(parsed);
          }}
          className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-normal"
        >
          {EVERY_N_HOURS_OPTIONS.map((hours) => (
            <option key={hours} value={hours}>
              {t('admin.scheduledTrigger.everyNHoursOption', { n: hours })}
            </option>
          ))}
        </select>
      </label>
    );
  }

  if (props.cadence === 'custom') {
    return (
      <label className="space-y-1 text-xs font-medium text-[var(--foreground)] sm:col-span-2">
        {t('admin.scheduledTrigger.customCronLabel')}
        <input
          required
          value={customCron}
          onChange={(event) => props.onCustomCronChange?.(event.target.value)}
          placeholder={t('admin.scheduledTrigger.customCronPlaceholder')}
          aria-invalid={customInvalid}
          className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono text-xs font-normal"
        />
        <span className={`block text-[11px] font-normal ${customInvalid ? 'text-[var(--error)]' : 'text-[var(--muted-foreground)]'}`}>
          {t(customInvalid ? 'admin.scheduleErrors.invalidCron' : 'admin.scheduledTrigger.customCronHint')}
        </span>
      </label>
    );
  }

  if (props.cadence === 'daily' || props.cadence === 'weekdays' || props.cadence === 'weekly') {
    return (
      <>
        {props.cadence === 'weekly' ? (
          <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
            {t('admin.scheduledTrigger.weekday')}
            <select
              value={props.weekday}
              onChange={(event) => props.onWeekdayChange(Number(event.target.value))}
              className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-normal"
            >
              {WEEKDAY_KEYS.map((key, index) => (
                <option key={key} value={index}>{t(key)}</option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
          {t('admin.scheduledTrigger.time')}
          <input
            type="time"
            value={props.cronTime}
            onChange={(event) => props.onCronTimeChange(event.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-normal"
          />
        </label>
      </>
    );
  }

  return null;
}

export function ScheduledTriggerFields(props: ScheduledTriggerFieldsProps): ReactElement {
  const { t } = useTranslation();
  return (
    <>
      <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
        {t('admin.scheduledTrigger.when')}
        <select
          value={props.triggerKind}
          onChange={(event) => props.onTriggerKindChange(parseTriggerKind(event.target.value))}
          className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-normal"
        >
          <option value="cron">{t('admin.scheduledTrigger.repeat')}</option>
          <option value="once">{t('admin.scheduledTrigger.once')}</option>
        </select>
      </label>
      {props.triggerKind === 'cron' ? (
        <>
          <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
            {t('admin.scheduledTrigger.frequency')}
            <select
              value={props.cadence}
              onChange={(event) => props.onCadenceChange(parseCadence(event.target.value))}
              className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-normal"
            >
              {CADENCES.map((option) => (
                <option key={option.value} value={option.value}>{t(option.labelKey)}</option>
              ))}
            </select>
          </label>
          <CronCadenceDetailFields {...props} />
        </>
      ) : (
        <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
          {t('admin.scheduledTrigger.dateTime')}
          <input
            required
            type="datetime-local"
            value={props.localDateTime}
            onChange={(event) => props.onLocalDateTimeChange(event.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-normal"
          />
        </label>
      )}
    </>
  );
}
