import type { ReactElement } from 'react';
import type { ScheduledCadence } from '../../api/scheduledActionBuilder';

const CADENCES = [
  { value: 'every_30_minutes', label: '매 30분마다' },
  { value: 'hourly', label: '매시간 정각' },
  { value: 'daily', label: '매일 지정 시각' },
  { value: 'weekly', label: '매주 지정 요일과 시각' },
] as const;
const WEEKDAYS = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];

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
  return (
    <>
      <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
        실행 시점
        <select
          value={props.triggerKind}
          onChange={(event) => props.onTriggerKindChange(parseTriggerKind(event.target.value))}
          className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-normal"
        >
          <option value="cron">반복 실행</option>
          <option value="once">한 번 실행</option>
        </select>
      </label>
      {props.triggerKind === 'cron' ? (
        <>
          <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
            반복 주기
            <select
              value={props.cadence}
              onChange={(event) => props.onCadenceChange(parseCadence(event.target.value))}
              className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-normal"
            >
              {CADENCES.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
          {props.cadence === 'daily' || props.cadence === 'weekly' ? (
            <>
              {props.cadence === 'weekly' ? (
                <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
                  요일
                  <select
                    value={props.weekday}
                    onChange={(event) => props.onWeekdayChange(Number(event.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-normal"
                  >
                    {WEEKDAYS.map((label, index) => <option key={label} value={index}>{label}</option>)}
                  </select>
                </label>
              ) : null}
              <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
                실행 시각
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
          실행 날짜와 시각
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
