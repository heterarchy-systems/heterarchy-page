import type { TFunction } from 'i18next';
import type { OrchestratorElector, OrchestratorMotion } from '../../../api/orchestratorGovernanceTypes';
import type { ParticipantNamer } from '../missions/missionPeople';
import { orchestratorSignalFacts } from './orchestratorText';
import { actVote, givenOpinion, proceedingsTimeline } from './recallVoteModel';
import type { ElectorMark, ElectorOpinion, ElectorVote, VoteElector, VoteGrounds, VoteOutcome, VoteRecordProps } from './voteRecordModel';

/**
 * How a vote on the Orchestrator reads in the shared vote record. The electorate (the team leaders, frozen
 * when the vote opened) is the list; each row says the team the elector led, what it said and how it voted.
 * An elector that no longer leads that team stays listed and marked.
 */

function voteGrounds(t: TFunction, motion: OrchestratorMotion, nameOf: ParticipantNamer): VoteGrounds {
  const { proceedings } = motion;
  if (proceedings.origin === 'SIGNAL') {
    const { signal } = proceedings;
    const summary =
      signal.kind === 'POOR_DIRECT_RESULT'
        ? t('orchestratorGovernance.vote.grounds.POOR_DIRECT_RESULT')
        : t('orchestratorGovernance.vote.grounds.VERIFIER_STANDING_LOST');
    return { summary, facts: orchestratorSignalFacts(t, signal, nameOf) };
  }
  return { summary: t('orchestratorGovernance.vote.grounds.owner'), facts: [proceedings.ownerGrounds ?? t('orchestratorGovernance.vote.grounds.ownerNone')] };
}

function voteOutcome(t: TFunction, motion: OrchestratorMotion, name: string): VoteOutcome {
  switch (motion.outcome) {
    case null:
      return { kind: 'OPEN' };
    case 'REPLACE':
      return { kind: 'REPLACED', detail: t('orchestratorGovernance.vote.result.REPLACE', { name }) };
    case 'RETAINED':
      return { kind: 'KEPT', detail: t('orchestratorGovernance.vote.result.RETAINED', { name }) };
    case 'VOIDED': {
      if (motion.voidReason === 'ORGANIZATION_ARCHIVED') return { kind: 'VOID', detail: t('orchestratorGovernance.vote.result.archived') };
      // NOT_RUN: the system asks again on a ground; an owner's request is asked again by the owner.
      const key = motion.proceedings.origin === 'SIGNAL' ? 'orchestratorGovernance.vote.result.notRunSignal' : 'orchestratorGovernance.vote.result.notRunOwner';
      return { kind: 'VOID', detail: t(key) };
    }
  }
}

function electorMarks(item: OrchestratorElector): readonly ElectorMark[] {
  const marks: ElectorMark[] = [];
  if (item.standing === 'UNRESPONSIVE') marks.push('UNRESPONSIVE');
  if (!item.stillLeader) marks.push('NO_LONGER_LEADER');
  return marks;
}

/** Every elector is asked for one opinion; an unresponsive one still may give it. */
function electorOpinion(motion: OrchestratorMotion, id: string): ElectorOpinion {
  const given = givenOpinion(motion.opinions, id);
  if (given !== null) return given;
  return { kind: motion.state === 'OPEN' && motion.proceedings.phase === 'OPINIONS' ? 'WAITING' : 'NONE' };
}

/** Only counted electors vote; one whose turn never ran before the close is "not started". */
function electorVote(motion: OrchestratorMotion, item: OrchestratorElector): ElectorVote {
  const act = motion.ballotActs.find((entry) => entry.voter.participationId === item.elector.participationId);
  if (act !== undefined) return actVote(act);
  if (item.standing === 'UNRESPONSIVE') return { kind: 'NOT_VOTING' };
  return { kind: motion.state === 'OPEN' ? 'WAITING' : 'NOT_STARTED' };
}

export function orchestratorElectors(t: TFunction, motion: OrchestratorMotion, nameOf: ParticipantNamer): readonly VoteElector[] {
  const rows = motion.electorate.map((item): VoteElector => {
    const { elector } = item;
    return {
      id: elector.participationId,
      name: elector.displayName ?? nameOf(elector.participationId, elector.profileId),
      affiliation:
        item.teamName === null ? t('orchestratorGovernance.vote.affiliationUnnamed') : t('orchestratorGovernance.vote.affiliation', { team: item.teamName }),
      marks: electorMarks(item),
      opinion: electorOpinion(motion, elector.participationId),
      vote: electorVote(motion, item),
    };
  });
  // Counted electors first, the excluded after them; otherwise in the order the server froze.
  return [...rows].sort((left, right) => Number(left.vote.kind === 'NOT_VOTING') - Number(right.vote.kind === 'NOT_VOTING'));
}

/** Everything of the vote record an Orchestrator vote supplies, except what followed it and the clock. */
export function orchestratorVoteModel(t: TFunction, motion: OrchestratorMotion, nameOf: ParticipantNamer): Omit<VoteRecordProps, 'followUps' | 'nowMs'> {
  const name = motion.subject.displayName ?? nameOf(motion.subject.participationId, motion.subject.profileId);
  return {
    title: t('orchestratorGovernance.vote.title', { name }),
    grounds: voteGrounds(t, motion, nameOf),
    timeline: proceedingsTimeline(motion.proceedings, motion),
    thresholds: { electorate: motion.electorateCount, quorum: motion.requiredQuorum, minYes: motion.minimumYes },
    outcome: voteOutcome(t, motion, name),
    electors: orchestratorElectors(t, motion, nameOf),
  };
}
