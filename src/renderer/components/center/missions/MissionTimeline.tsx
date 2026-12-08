import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { OrganizationMission } from '../../../api/organizationMissionTypes';
import { TW_CARD } from '../../../styles/twTokens';
import { ArrowRightIcon, CheckIcon } from '../../icons/MonolineIcons';
import { formatDateTime } from '../organizationLedgerUi';
import { MISSION_STEPS, formatRemaining, nowSentence, reachedStep, type MissionPhase, type MissionStep } from './missionPhase';

const STEP_LABEL_KEYS = {
  plan: 'organizationMission.timeline.stepPlan',
  work: 'organizationMission.timeline.stepWork',
  review: 'organizationMission.timeline.stepReview',
  decision: 'organizationMission.timeline.stepDecision',
} as const satisfies Record<MissionStep, string>;

type StepStatus = 'done' | 'current' | 'upcoming';

function stepStatus(step: MissionStep, reached: MissionStep, closed: boolean): StepStatus {
  const index = MISSION_STEPS.indexOf(step);
  const reachedIndex = MISSION_STEPS.indexOf(reached);
  if (index < reachedIndex || (closed && index === reachedIndex)) return 'done';
  return index === reachedIndex ? 'current' : 'upcoming';
}

const MARKER_CLASS: Record<StepStatus, string> = {
  done: 'bg-[var(--foreground)] text-[var(--background)] border-[var(--foreground)]',
  current: 'bg-[var(--card)] text-[var(--foreground)] border-[var(--foreground)] border-2',
  upcoming: 'bg-[var(--card)] text-[var(--muted-foreground)] border-[var(--border)]',
};

function StepItem({ step, status }: { readonly step: MissionStep; readonly status: StepStatus }): ReactElement {
  const { t } = useTranslation();
  const statusText = status === 'done' ? t('organizationMission.timeline.stepDone') : t('organizationMission.timeline.stepCurrent');
  return (
    <li aria-current={status === 'current' ? 'step' : undefined} data-step-status={status} className="flex flex-col gap-2 min-w-0">
      <div className={`h-0.5 w-full rounded-full ${status === 'upcoming' ? 'bg-[var(--border)]' : 'bg-[var(--foreground)]'}`} />
      <div className="flex items-center gap-2 min-w-0">
        <span aria-hidden="true" className={`flex shrink-0 items-center justify-center w-5 h-5 rounded-full border ${MARKER_CLASS[status]}`}>
          {status === 'done' ? <CheckIcon className="w-3 h-3" /> : <span className={`w-1.5 h-1.5 rounded-full ${status === 'current' ? 'bg-[var(--foreground)]' : 'bg-[var(--border)]'}`} />}
        </span>
        <span className={`text-xs truncate ${status === 'current' ? 'font-semibold text-[var(--foreground)]' : 'text-[var(--muted-foreground)]'}`}>
          {t(STEP_LABEL_KEYS[step])}
          {status === 'upcoming' ? null : <span className="sr-only">{` (${statusText})`}</span>}
        </span>
      </div>
    </li>
  );
}

function FixedPoint(props: { readonly label: string; readonly atMs: number | null; readonly nowMs: number }): ReactElement {
  const { t } = useTranslation();
  const { atMs, nowMs } = props;
  const passed = atMs !== null && atMs <= nowMs;
  return (
    <div className="flex flex-col items-end gap-0.5 pr-1 border-r-2 border-[var(--foreground)] text-right min-w-0">
      <span className="text-[11px] font-medium text-[var(--foreground)]">{props.label}</span>
      <span className="text-[11px] font-mono tabular-nums text-[var(--muted-foreground)]">
        {atMs === null ? t('organizationMission.timeline.notSet') : formatDateTime(atMs)}
      </span>
      {atMs !== null && !passed ? (
        <span className="text-[11px] text-[var(--muted-foreground)]">{formatRemaining(t, atMs, nowMs)}</span>
      ) : null}
    </div>
  );
}

/** Plan → work → review → decision, with the submission deadline and the decision checkpoint as fixed points. */
export function MissionTimeline(props: {
  readonly mission: OrganizationMission;
  readonly phase: MissionPhase;
  readonly nowMs: number;
}): ReactElement {
  const { t } = useTranslation();
  const { mission, phase, nowMs } = props;
  const reached = reachedStep(mission, phase);
  const closed = phase === 'closed';
  const plan = mission.plan;
  return (
    <section aria-label={t('organizationMission.timeline.aria')} className={`${TW_CARD} p-5 space-y-4`}>
      <ol className="grid grid-cols-4 gap-3">
        {MISSION_STEPS.map((step) => (
          <StepItem key={step} step={step} status={stepStatus(step, reached, closed)} />
        ))}
      </ol>
      <div className="grid grid-cols-4 gap-3" data-testid="mission-fixed-points">
        <div className="col-start-2">
          <FixedPoint label={t('organizationMission.timeline.submissionDeadline')} atMs={plan?.t1SubmissionCutoffMs ?? null} nowMs={nowMs} />
        </div>
        <div className="col-start-3">
          <FixedPoint label={t('organizationMission.timeline.decisionCheckpoint')} atMs={plan?.t2CheckpointMs ?? null} nowMs={nowMs} />
        </div>
      </div>
      <p data-testid="mission-now" className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl bg-[var(--secondary)] text-xs text-[var(--foreground)] leading-relaxed">
        <ArrowRightIcon className="w-3.5 h-3.5 shrink-0 mt-0.5" />
        <span>
          <span className="font-semibold">{`${t('organizationMission.timeline.nowLabel')}: `}</span>
          {nowSentence(t, mission, nowMs)}
        </span>
      </p>
    </section>
  );
}
