export const EVERY_N_HOURS_OPTIONS = [2, 3, 4, 6, 8, 12] as const;
export type ScheduledEveryNHours = (typeof EVERY_N_HOURS_OPTIONS)[number];

export type ScheduledCadence =
  | 'every_30_minutes'
  | 'hourly'
  | 'every_n_hours'
  | 'daily'
  | 'weekdays'
  | 'weekly'
  | 'custom';

const CRON_FIELD_BOUNDS: readonly (readonly [number, number])[] = [
  [0, 59],
  [0, 23],
  [1, 31],
  [1, 12],
  [0, 7],
];

const DIGITS_ONLY = /^\d+$/;
const RANGE_PATTERN = /^(\d+)-(\d+)$/;

function isEveryNHoursOption(value: number): value is ScheduledEveryNHours {
  return EVERY_N_HOURS_OPTIONS.some((candidate) => candidate === value);
}

export function parseEveryNHoursOption(value: number): ScheduledEveryNHours | null {
  return isEveryNHoursOption(value) ? value : null;
}

function isValidCronAtomBase(base: string, min: number, max: number): boolean {
  if (base === '*') return true;
  if (DIGITS_ONLY.test(base)) {
    const num = Number(base);
    return Number.isSafeInteger(num) && num >= min && num <= max;
  }
  const rangeMatch = RANGE_PATTERN.exec(base);
  if (rangeMatch === null) return false;
  const start = Number(rangeMatch[1]);
  const end = Number(rangeMatch[2]);
  return start >= min && start <= end && end <= max;
}

function isValidCronSegment(segment: string, min: number, max: number): boolean {
  if (segment.length === 0) return false;
  const slashParts = segment.split('/');
  if (slashParts.length > 2) return false;
  const base = slashParts[0] ?? '';
  if (!isValidCronAtomBase(base, min, max)) return false;
  if (slashParts.length === 1) return true;
  const stepRaw = slashParts[1] ?? '';
  if (!DIGITS_ONLY.test(stepRaw)) return false;
  const step = Number(stepRaw);
  return Number.isSafeInteger(step) && step >= 1 && step <= max;
}

function isValidCronField(field: string, min: number, max: number): boolean {
  if (field.length === 0) return false;
  const segments = field.split(',');
  return segments.every((segment) => isValidCronSegment(segment, min, max));
}

export function normalizeFiveFieldCronExpression(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  const fields = trimmed.split(/\s+/);
  if (fields.length !== 5) return null;
  for (let index = 0; index < 5; index += 1) {
    const field = fields[index];
    const bounds = CRON_FIELD_BOUNDS[index];
    if (field === undefined || bounds === undefined) return null;
    if (!isValidCronField(field, bounds[0], bounds[1])) return null;
  }
  return fields.join(' ');
}

export function isValidFiveFieldCronExpression(raw: string): boolean {
  return normalizeFiveFieldCronExpression(raw) !== null;
}

export interface ParsedCronFormState {
  readonly cadence: ScheduledCadence;
  readonly cronTime: string;
  readonly weekday: number;
  readonly everyNHours: ScheduledEveryNHours;
  readonly customCron: string;
}

function formatPaddedClock(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function parseSimpleHourMinute(
  minuteField: string,
  hourField: string,
): { readonly hour: number; readonly minute: number } | null {
  if (!DIGITS_ONLY.test(minuteField) || !DIGITS_ONLY.test(hourField)) return null;
  const minute = Number(minuteField);
  const hour = Number(hourField);
  if (minute < 0 || minute > 59 || hour < 0 || hour > 23) return null;
  return { hour, minute };
}

export function parseCronExpressionToFormState(cronExpression: string): ParsedCronFormState {
  const normalized = normalizeFiveFieldCronExpression(cronExpression);
  const defaults: ParsedCronFormState = {
    cadence: 'custom',
    cronTime: '09:00',
    weekday: 1,
    everyNHours: 2,
    customCron: normalized ?? cronExpression.trim(),
  };
  if (normalized === null) return defaults;
  if (normalized === '*/30 * * * *') return { ...defaults, cadence: 'every_30_minutes' };
  if (normalized === '0 * * * *') return { ...defaults, cadence: 'hourly' };

  const everyHoursMatch = /^0 \*\/(\d+) \* \* \*$/.exec(normalized);
  if (everyHoursMatch !== null) {
    const parsedN = parseEveryNHoursOption(Number(everyHoursMatch[1]));
    if (parsedN !== null) {
      return { ...defaults, cadence: 'every_n_hours', everyNHours: parsedN };
    }
  }

  const fields = normalized.split(' ');
  const clock = parseSimpleHourMinute(fields[0] ?? '', fields[1] ?? '');
  if (clock === null || fields[2] !== '*' || fields[3] !== '*') return defaults;

  const cronTime = formatPaddedClock(clock.hour, clock.minute);
  const dow = fields[4] ?? '';
  if (dow === '*') return { ...defaults, cadence: 'daily', cronTime };
  if (dow === '1-5') return { ...defaults, cadence: 'weekdays', cronTime };
  if (DIGITS_ONLY.test(dow)) {
    const rawDow = Number(dow);
    if (rawDow >= 0 && rawDow <= 7) {
      return { ...defaults, cadence: 'weekly', cronTime, weekday: rawDow === 7 ? 0 : rawDow };
    }
  }
  return defaults;
}
