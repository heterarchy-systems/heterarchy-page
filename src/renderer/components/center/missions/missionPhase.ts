import type { TFunction } from 'i18next';
import type { OrganizationMission } from '../../../api/organizationMissionTypes';

/**
 * Where a mission is in its fixed order: plan → work (until the submission deadline) → review (until the
 * decision checkpoint) → decision. The server decides what is allowed; the client clock only explains it.
 */
export type MissionPhase = 'plan' | 'work' | 'review' | 'decision' | 'closed';

export const MISSION_STEPS = ['plan', 'work', 'review', 'decision'] as const;
export type MissionStep = (typeof MISSION_STEPS)[number];

export function missionPhase(mission: OrganizationMission, nowMs: number): MissionPhase {
  const { plan } = mission;
  if (mission.state === 'CLOSED') return 'closed';
  if (plan === null || plan.state === 'DRAFT') return 'plan';
  if (nowMs < plan.t1SubmissionCutoffMs) return 'work';
  if (nowMs < plan.t2CheckpointMs) return 'review';
  return 'decision';
}

/** The step a closed mission reached, for the timeline: a decided or replanned plan went all the way. */
export function reachedStep(mission: OrganizationMission, phase: MissionPhase): MissionStep {
  if (phase !== 'closed') return phase;
  const state = mission.plan?.state;
  return state === 'DECIDED' || state === 'REPLANNED' ? 'decision' : 'plan';
}

const MINUTE_MS = 60_000;
const HOUR_MINUTES = 60;
const DAY_HOURS = 24;

/** "2 h 10 min" style remaining time, rounded up to the minute. */
export function formatRemaining(t: TFunction, untilMs: number, nowMs: number): string {
  const totalMinutes = Math.ceil(Math.max(0, untilMs - nowMs) / MINUTE_MS);
  if (totalMinutes < 1) return t('organizationMission.duration.underMinute');
  const minutes = totalMinutes % HOUR_MINUTES;
  const totalHours = Math.floor(totalMinutes / HOUR_MINUTES);
  if (totalHours === 0) return t('organizationMission.duration.minutes', { minutes });
  const hours = totalHours % DAY_HOURS;
  const days = Math.floor(totalHours / DAY_HOURS);
  if (days === 0) return t('organizationMission.duration.hours', { hours, minutes });
  return t('organizationMission.duration.days', { days, hours });
}

/** Plain sentence saying what can be done now. */
export function nowSentence(t: TFunction, mission: OrganizationMission, nowMs: number): string {
  const phase = missionPhase(mission, nowMs);
  const plan = mission.plan;
  if (phase === 'closed') return t('organizationMission.timeline.nowClosed');
  if (plan === null) return t('organizationMission.timeline.nowPlan');
  const toDeadline = formatRemaining(t, plan.t1SubmissionCutoffMs, nowMs);
  if (phase === 'plan') {
    if (nowMs >= plan.t1SubmissionCutoffMs) {
      return t('organizationMission.timeline.nowStartMissed', { version: plan.revision });
    }
    return t('organizationMission.timeline.nowPlanPublished', { version: plan.revision, remaining: toDeadline });
  }
  if (phase === 'work') return t('organizationMission.timeline.nowWork', { remaining: toDeadline });
  if (phase === 'review') {
    return t('organizationMission.timeline.nowReview', {
      remaining: formatRemaining(t, plan.t2CheckpointMs, nowMs),
    });
  }
  return t('organizationMission.timeline.nowDecision');
}

/** `datetime-local` value (local wall time, minute precision) for an epoch time. */
export function toLocalInputValue(epochMs: number): string {
  const date = new Date(epochMs);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Epoch milliseconds of a `datetime-local` value read as local time, or null when empty/invalid. */
export function fromLocalInputValue(value: string): number | null {
  if (value.trim().length === 0) return null;
  const epochMs = new Date(value).getTime();
  return Number.isFinite(epochMs) ? epochMs : null;
}

export function localTimeZoneName(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}
