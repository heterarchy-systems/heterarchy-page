import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_CARD } from '../../../styles/twTokens';
import { formatDateTime } from '../organizationLedgerUi';
import { MissionActionFeedback } from '../missions/MissionActionFeedback';
import { useMissionAction } from '../missions/useMissionAction';
import { describeGovernanceError } from './governanceErrors';
import { closeAvailability, formatCountdown } from './governanceRules';
import { motionOutcomeSentence, motionSubjectName } from './governanceText';
import type { MotionView } from './governanceView';
import { MotionRoster } from './MotionRoster';

/** Close from the deadline; before it the button stays disabled with the time left. */
function CloseControl({ view }: { readonly view: MotionView }): ReactElement | null {
  const { t } = useTranslation();
  const action = useMissionAction(describeGovernanceError);
  const availability = closeAvailability(view.motion, view.nowMs);
  if (availability.kind === 'closed' || !view.closable) return null;
  const waiting = availability.kind === 'waiting';
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[var(--muted-foreground)]">
          {waiting
            ? t('organizationGovernance.motion.closeWaiting', { remaining: formatCountdown(availability.remainingMs) })
            : t('organizationGovernance.motion.deadlinePassed')}
        </p>
        <button
          type="button"
          disabled={waiting || action.busy}
          onClick={() => {
            action.run(() => view.actions.closeMotion(view.leadership.revision));
          }}
          className={TW_BTN_PRIMARY}
        >
          {t('organizationGovernance.motion.close')}
        </button>
      </div>
      <MissionActionFeedback state={action} />
    </div>
  );
}

function MotionResult({ view }: { readonly view: MotionView }): ReactElement | null {
  const { t } = useTranslation();
  const { motion } = view;
  const sentence = motionOutcomeSentence(t, motion, view.nameOf);
  if (sentence === null) return null;
  const { tally } = motion;
  return (
    <div data-testid="motion-result" className="space-y-1 px-3.5 py-3 rounded-xl bg-[var(--secondary)]">
      <div className="text-xs font-semibold text-[var(--foreground)]">{sentence}</div>
      {tally !== null ? (
        <div className="text-xs font-mono tabular-nums text-[var(--foreground)]">
          {t('organizationGovernance.result.tally', { yes: tally.yesCount, no: tally.noCount, abstain: tally.abstainCount, absent: tally.absentCount })}
        </div>
      ) : null}
      {motion.lockoutUntilMs !== null ? (
        <div className="text-[11px] text-[var(--muted-foreground)]">{t('organizationGovernance.result.lockout', { time: formatDateTime(motion.lockoutUntilMs) })}</div>
      ) : null}
      <div className="text-[11px] text-[var(--muted-foreground)]">
        {motion.leadershipRevisionAfter !== null
          ? t('organizationGovernance.result.leadershipChanged', { change: motion.leadershipRevisionAfter })
          : t('organizationGovernance.result.leadershipUnchanged')}
      </div>
    </div>
  );
}

function MotionTiming({ view }: { readonly view: MotionView }): ReactElement {
  const { t } = useTranslation();
  const { motion, nowMs } = view;
  const parts = [t('organizationGovernance.motion.openedAt', { time: formatDateTime(motion.openedAtMs) })];
  if (motion.closedAtMs !== null) {
    parts.push(t('organizationGovernance.result.closedAt', { time: formatDateTime(motion.closedAtMs) }));
  } else {
    parts.push(t('organizationGovernance.motion.deadline', { time: formatDateTime(motion.deadlineAtMs) }));
    if (nowMs < motion.deadlineAtMs) {
      parts.push(t('organizationGovernance.motion.remaining', { remaining: formatCountdown(motion.deadlineAtMs - nowMs) }));
    }
  }
  return <p className="text-[11px] font-mono tabular-nums text-[var(--muted-foreground)]">{parts.join(' · ')}</p>;
}

/** One motion: who it is about, its timing and thresholds, then the result or the close control. */
export function MotionDetail({ view, onBack }: { readonly view: MotionView; readonly onBack: (() => void) | null }): ReactElement {
  const { t } = useTranslation();
  const { motion } = view;
  const name = motionSubjectName(motion, view.nameOf);
  const recall = motion.kind === 'RECALL';
  return (
    <div className="space-y-4">
      <section aria-label={t(recall ? 'organizationGovernance.motion.recallTitle' : 'organizationGovernance.motion.electionTitle', { name })} className={`${TW_CARD} p-5 space-y-3`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold text-[var(--foreground)]">
              {t(recall ? 'organizationGovernance.motion.recallTitle' : 'organizationGovernance.motion.electionTitle', { name })}
            </h3>
            <MotionTiming view={view} />
          </div>
          <span className="px-2 py-0.5 rounded-lg bg-[var(--secondary)] text-[11px] text-[var(--muted-foreground)]">
            {t(motion.state === 'OPEN' ? 'organizationGovernance.motion.stateOpen' : 'organizationGovernance.motion.stateClosed')}
          </span>
        </div>
        {recall ? null : <p className="text-[11px] text-[var(--muted-foreground)]">{t('organizationGovernance.start.provisional')}</p>}
        <p className="text-xs text-[var(--foreground)]">
          {t('organizationGovernance.motion.thresholds', { electorate: motion.electorateCount, quorum: motion.requiredQuorum, minYes: motion.minimumYesVotes })}
        </p>
        {motion.incumbentIncluded ? <p className="text-[11px] text-[var(--muted-foreground)]">{t('organizationGovernance.motion.incumbentIncluded')}</p> : null}
        <MotionResult view={view} />
        <CloseControl view={view} />
      </section>
      <MotionRoster view={view} />
      {onBack !== null ? (
        <button type="button" onClick={onBack} className={TW_BTN_SECONDARY}>{t('organizationGovernance.view.back')}</button>
      ) : null}
    </div>
  );
}
