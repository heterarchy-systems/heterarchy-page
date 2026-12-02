import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { ScheduledCadence } from '../../api/scheduledActionBuilder';

const CADENCES = [
  { value: 'every_30_minutes', labelKey: 'admin.scheduledTrigger.cadence.every30' },
  { value: 'hourly', labelKey: 'admin.scheduledTrigger.cadence.hourly' },
  { value: 'daily', labelKey: 'admin.scheduledTrigger.cadence.daily' },
  { value: 'weekly', labelKey: 'admin.scheduledTrigger.cadence.weekly' },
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
}

function parseTriggerKind(value: string): 'once' | 'cron' {
  return value === 'once' ? 'once' : 'cron';
}

function parseCadence(value: string): ScheduledCadence {
  const item = CADENCES.find((candidate) => candidate.value === value);
  return item?.value ?? 'daily';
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
          {props.cadence === 'daily' || props.cadence === 'weekly' ? (
            <>
              {props.cadence === 'weekly' ? (
                <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
                  {t('admin.scheduledTrigger.weekday')}
                  <select
                    value={props.weekday}
                    onChange={(event) => props.onWeekdayChange(Number(event.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-normal"
                  >
                    {WEEKDAY_KEYS.map((key, index) => <option key={key} value={index}>{t(key)}</option>)}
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
          ) : null}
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
