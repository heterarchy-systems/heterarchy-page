import type { ReactElement, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { RecallReview, RecallReviewCause } from '../../../api/organizationRecallTypes';
import type { OwnerDecision } from '../../../api/organizationSuccessionTypes';
import { TW_BTN_SECONDARY, TW_CARD } from '../../../styles/twTokens';
import type { ParticipantNamer } from '../missions/missionPeople';
import { OwnerDecisionCard } from './OwnerDecisionCard';
import { signalFactLines } from './recallVoteModel';
import type { TeamGovernanceActions } from './useTeamGovernance';

const CAUSE_KEYS = {
  RETAINED_BEFORE: 'organizationGovernance.review.cause.RETAINED_BEFORE',
  TEAM_TOO_SMALL: 'organizationGovernance.review.cause.TEAM_TOO_SMALL',
} as const satisfies Record<RecallReviewCause, string>;

/** Why the owner is asked instead of the team: the earlier retention (with that vote), or a team too small. */
function ReviewCause({ review, onViewMotion }: { readonly review: RecallReview; readonly onViewMotion: (motionId: string) => void }): ReactElement {
  const { t } = useTranslation();
  const { priorMotionId } = review;
  return (
    <div className="space-y-1.5">
      <p className="text-xs text-[var(--foreground)] leading-relaxed">{t(CAUSE_KEYS[review.cause])}</p>
      {priorMotionId !== null ? (
        <button type="button" onClick={() => { onViewMotion(priorMotionId); }} className={TW_BTN_SECONDARY}>
          {t('organizationGovernance.review.viewPriorVote')}
        </button>
      ) : null}
      {priorMotionId === null && review.priorDecisionId !== null ? (
        <p className="text-[11px] text-[var(--muted-foreground)] leading-relaxed">{t('organizationGovernance.review.priorOwnerKeep')}</p>
      ) : null}
    </div>
  );
}

/**
 * The owner is asked whether to keep or replace a leader the team cannot (or will not again) vote on: the
 * question, the facts, why the owner is asked, the two answers with what each does, and what happens if
 * nothing is done. It sits at the top of the team's governance.
 */
export function RecallReviewCard(props: {
  readonly decision: OwnerDecision;
  readonly review: RecallReview;
  readonly nameOf: ParticipantNamer;
  readonly actionable: boolean;
  readonly actions: Pick<TeamGovernanceActions, 'resolveOwnerDecision'>;
  readonly onViewMotion: (motionId: string) => void;
  readonly statusNotice?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const { review } = props;
  const name = props.nameOf(review.leaderParticipationId);
  const body = (
    <div className="space-y-2">
      <div data-testid="review-facts" className="space-y-0.5">
        <p className="text-xs text-[var(--foreground)] leading-relaxed">{t('organizationGovernance.review.facts')}</p>
        {signalFactLines(t, review.signal).map((line) => <p key={line} className="text-xs text-[var(--foreground)] leading-relaxed">{line}</p>)}
      </div>
      <ReviewCause review={review} onViewMotion={props.onViewMotion} />
    </div>
  );
  const footer = <p className="text-[11px] text-[var(--muted-foreground)] leading-relaxed">{t('organizationGovernance.review.ifNothing', { name })}</p>;
  return (
    <section aria-label={t('organizationGovernance.review.sectionTitle')} className={`${TW_CARD} p-5`}>
      <OwnerDecisionCard
        decision={props.decision}
        actionable={props.actionable}
        actions={props.actions}
        heading={t('organizationGovernance.review.title', { name })}
        body={body}
        footer={footer}
        statusNotice={props.statusNotice}
      />
    </section>
  );
}
