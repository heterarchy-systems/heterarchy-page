import type { TFunction } from 'i18next';
import { useId, useState, type ReactElement, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { AppointmentCandidate, OrchestratorDecision, OrchestratorResolution } from '../../../api/orchestratorGovernanceTypes';
import { TW_BTN_SECONDARY, TW_CARD, TW_SUB_CARD } from '../../../styles/twTokens';
import type { ParticipantNamer } from '../missions/missionPeople';
import { DecisionCard, type DecisionOption } from './DecisionCard';
import { orchestratorReversibilityText, orchestratorSignalFacts } from './orchestratorText';
import { orchestratorVoteModel } from './orchestratorVoteModel';
import { MeritCells } from './OrchestratorSelectionDetail';
import { StatementBody } from './SelectionStatements';
import { VoteRecord } from './VoteRecord';

const MUTED = 'text-[var(--muted-foreground)]';

interface CardProps {
  readonly decision: OrchestratorDecision;
  /** The current Orchestrator's name. */
  readonly name: string;
  readonly nameOf: ParticipantNamer;
  readonly nowMs: number;
  readonly actionable: boolean;
  readonly onAnswer: (resolution: OrchestratorResolution, participationId: string | null) => Promise<void>;
  readonly onViewSelection: (selectionId: string) => void;
  readonly statusNotice?: ReactNode;
}

/** The ground of a review (a signal's facts or the owner's request) and the earlier vote, with its discussion. */
function ReviewFacts({ decision, name, nameOf, nowMs }: CardProps): ReactElement | null {
  const { t } = useTranslation();
  const { review } = decision;
  if (review === null) return null;
  return (
    <div className="space-y-3">
      {review.signal !== null ? (
        <div data-testid="review-ground" className="space-y-0.5">
          <h5 className="text-[11px] font-semibold text-[var(--foreground)]">{t('orchestratorGovernance.decision.groundsSignal')}</h5>
          {orchestratorSignalFacts(t, review.signal, nameOf).map((line) => <p key={line} className="text-xs text-[var(--foreground)] leading-relaxed">{line}</p>)}
        </div>
      ) : (
        <div data-testid="review-ground" className="space-y-0.5">
          <h5 className="text-[11px] font-semibold text-[var(--foreground)]">{t('orchestratorGovernance.decision.groundsOwner')}</h5>
          <p className="text-xs text-[var(--foreground)] leading-relaxed whitespace-pre-wrap">{review.ownerGrounds ?? t('orchestratorGovernance.vote.grounds.ownerNone')}</p>
        </div>
      )}
      {review.priorMotion !== null ? (
        <div className="space-y-1.5">
          <h5 className="text-[11px] font-semibold text-[var(--foreground)]">{t('orchestratorGovernance.decision.priorVote')}</h5>
          <VoteRecord {...orchestratorVoteModel(t, review.priorMotion, nameOf)} followUps={[]} nowMs={nowMs} />
        </div>
      ) : null}
      {review.priorMotion === null && review.priorDecisionId !== null ? (
        <p className={`text-[11px] leading-relaxed ${MUTED}`}>{t('orchestratorGovernance.decision.priorOwner', { name })}</p>
      ) : null}
    </div>
  );
}

/** The ranked candidates with merit facts and statements; the owner picks one explicitly (nothing is preselected). */
function Candidates(props: {
  readonly candidates: readonly AppointmentCandidate[];
  readonly picked: string | null;
  readonly onPick: (participationId: string) => void;
  readonly disabled: boolean;
  readonly nameOf: ParticipantNamer;
}): ReactElement {
  const { t } = useTranslation();
  const group = useId();
  return (
    <fieldset className="space-y-2">
      <legend className="text-[11px] font-semibold text-[var(--foreground)]">{t('orchestratorGovernance.decision.candidates')}</legend>
      {props.candidates.map(({ member, statement }) => {
        const id = member.leader.participationId;
        const name = member.leader.displayName ?? props.nameOf(id, member.leader.profileId);
        return (
          <div key={id} data-testid={`candidate-${id}`} className={`${TW_SUB_CARD} p-3 space-y-2`}>
            <label className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[var(--foreground)]">
              <input
                type="radio"
                name={group}
                value={id}
                checked={props.picked === id}
                disabled={props.disabled}
                onChange={() => { props.onPick(id); }}
                aria-label={t('orchestratorGovernance.decision.choose', { name })}
              />
              <span>{name}</span>
              {member.rank !== null ? <span className={`font-normal ${MUTED}`}>{t('orchestratorGovernance.decision.rank', { rank: member.rank })}</span> : null}
            </label>
            <table className="w-full text-xs">
              <thead>
                <tr className={`text-left text-[11px] ${MUTED}`}>
                  <th scope="col" className="pb-1 pr-3 font-medium">{t('organizationGovernance.members.work')}</th>
                  <th scope="col" className="pb-1 pr-3 font-medium">{t('organizationGovernance.members.rate')}</th>
                  <th scope="col" className="pb-1 pr-3 font-medium">{t('organizationGovernance.members.density')}</th>
                </tr>
              </thead>
              <tbody>
                <tr><MeritCells member={member} /></tr>
              </tbody>
            </table>
            <StatementBody statement={statement} stage="closed" />
          </div>
        );
      })}
    </fieldset>
  );
}

/** What an answer does, as the decision's cause makes it read. */
function consequenceText(t: TFunction, resolution: OrchestratorResolution, cause: OrchestratorDecision['cause'], params: { readonly name: string; readonly candidate: string | null }): string {
  if (resolution === 'KEEP' && cause === 'TOO_FEW_LEADERS') return t('orchestratorGovernance.decision.consequence.KEEP_TOO_FEW', params);
  if (resolution === 'RETRY' && cause === 'NO_CANDIDATE') return t('orchestratorGovernance.decision.consequence.RETRY_NO_CANDIDATE');
  if (resolution === 'APPOINT' && params.candidate === null) return t('orchestratorGovernance.decision.consequence.APPOINT_NONE');
  return t(`orchestratorGovernance.decision.consequence.${resolution}`, { name: params.name, candidate: params.candidate ?? '' });
}

/** The offered answers: exactly the ones the server allows, in its order, each with what it does. */
function decisionOptions(
  t: TFunction,
  decision: OrchestratorDecision,
  name: string,
  candidate: string | null,
): readonly DecisionOption<OrchestratorResolution>[] {
  return decision.allowedResolutions.map((resolution): DecisionOption<OrchestratorResolution> => {
    const params = { name, candidate: candidate ?? '' };
    const reversibility = orchestratorReversibilityText(t, decision.kind, resolution);
    return {
      resolution,
      label: t(`orchestratorGovernance.decision.resolution.${resolution}`),
      consequence: consequenceText(t, resolution, decision.cause, { name, candidate }),
      ...(reversibility !== null ? { reversibility } : {}),
      // Replacing, appointing and ending a replacement ask once more; keeping or retrying answers at once.
      confirmTitle: resolution === 'REPLACE' || resolution === 'APPOINT' || resolution === 'KEEP_CURRENT' ? t(`orchestratorGovernance.decision.confirm.${resolution}`, params) : null,
      danger: resolution === 'REPLACE',
      disabled: resolution === 'APPOINT' && candidate === null,
    };
  });
}

/** Why the decision comes to the owner, then its facts: the ground and earlier vote, the candidates, or the last round. */
function DecisionBody(props: CardProps & { readonly picked: string | null; readonly onPick: (participationId: string) => void }): ReactElement {
  const { t } = useTranslation();
  const { decision } = props;
  const lastSelectionId = decision.stalled?.lastSelectionId ?? null;
  return (
    <div className="space-y-3">
      <p data-testid="decision-cause" className="text-xs text-[var(--foreground)] leading-relaxed">
        {t(`orchestratorGovernance.decision.cause.${decision.cause}`, { name: props.name, count: decision.stalled?.failedRounds ?? 0 })}
      </p>
      <ReviewFacts {...props} />
      {decision.appointment !== null ? (
        <Candidates candidates={decision.appointment.candidates} picked={props.picked} onPick={props.onPick} disabled={!props.actionable} nameOf={props.nameOf} />
      ) : null}
      {lastSelectionId !== null ? (
        <button type="button" onClick={() => { props.onViewSelection(lastSelectionId); }} className={TW_BTN_SECONDARY}>
          {t('orchestratorGovernance.decision.lastRound')}
        </button>
      ) : null}
    </div>
  );
}

function candidateName(decision: OrchestratorDecision, picked: string | null, nameOf: ParticipantNamer): string | null {
  const member = decision.appointment?.candidates.find((item) => item.member.leader.participationId === picked)?.member;
  return member === undefined ? null : (member.leader.displayName ?? nameOf(member.leader.participationId, member.leader.profileId));
}

/**
 * The owner's open decision about the Orchestrator, self-contained: the question, why it comes to the owner,
 * the facts (the ground and the earlier vote; the ranked candidates; what failed and how often), exactly the
 * answers the server allows, and what happens if nothing is chosen. Nothing is chosen in advance.
 */
export function OrchestratorDecisionCard(props: CardProps): ReactElement {
  const { t } = useTranslation();
  const { decision, name } = props;
  const [picked, setPicked] = useState<string | null>(null);
  const heading = t(`orchestratorGovernance.decision.title.${decision.kind}`, { name });
  const ifNothing = decision.kind === 'ORCHESTRATOR_REVIEW' ? 'orchestratorGovernance.decision.ifNothing.review' : 'orchestratorGovernance.decision.ifNothing.replacement';
  return (
    <section aria-label={t('orchestratorGovernance.decision.sectionTitle')} className={`${TW_CARD} p-5`}>
      <DecisionCard
        decisionId={decision.decisionId}
        openedAtMs={decision.openedAtMs}
        heading={heading}
        body={<DecisionBody {...props} picked={picked} onPick={setPicked} />}
        options={decisionOptions(t, decision, name, candidateName(decision, picked, props.nameOf))}
        actionable={props.actionable}
        onAnswer={async (resolution) => {
          try {
            await props.onAnswer(resolution, resolution === 'APPOINT' ? picked : null);
          } catch (error: unknown) {
            // A refused answer (for example a candidate that is no longer valid) asks for a fresh, explicit pick.
            setPicked(null);
            throw error;
          }
        }}
        footer={<p className={`text-[11px] leading-relaxed ${MUTED}`}>{t(ifNothing, { name })}</p>}
        statusNotice={props.statusNotice}
      />
    </section>
  );
}
