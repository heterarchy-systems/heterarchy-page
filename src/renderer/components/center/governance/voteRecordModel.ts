/**
 * Plain props of the shared vote record (a team-leader recall now, an Orchestrator replacement later). Nothing
 * here reads a wire type: each kind of vote maps its own read onto these shapes.
 */

export type VoteChoice = 'YES' | 'NO' | 'ABSTAIN';
/** Why a ballot is invalid: the reply was malformed, no reply came, or the agent could not be run. */
export type VoteInvalidCode = 'MALFORMED_REPLY' | 'NO_REPLY' | 'ACTOR_SKIPPED';

export type ElectorOpinion =
  | { readonly kind: 'GIVEN'; readonly text: string; readonly atMs: number }
  /** The opinion phase is still running and this elector has not answered yet. */
  | { readonly kind: 'WAITING' }
  /** Asked, but gave none. */
  | { readonly kind: 'NONE' }
  /** Never asked: the vote had no opinion phase, or this person was not invited to give one. */
  | { readonly kind: 'NOT_ASKED' };

export type ElectorVote =
  | { readonly kind: 'CAST'; readonly choice: VoteChoice; readonly reason: string | null; readonly atMs: number }
  | { readonly kind: 'INVALID'; readonly code: VoteInvalidCode; readonly reason: string | null; readonly atMs: number }
  /** The vote is still running and this elector has not voted yet. */
  | { readonly kind: 'WAITING' }
  /** The vote closed and this elector's turn never ran: no ballot, not counted. */
  | { readonly kind: 'NOT_STARTED' }
  /** A legacy vote closed without this elector's ballot. */
  | { readonly kind: 'ABSENT' }
  /** Listed but not an elector (see the marks). */
  | { readonly kind: 'NOT_VOTING' };

/**
 * Why a listed person reads differently: the one the vote is about, excluded as unresponsive, ineligible, gone
 * from the team, or no longer leading the team it led when the vote opened.
 */
export type ElectorMark = 'SUBJECT' | 'UNRESPONSIVE' | 'INELIGIBLE' | 'LEFT' | 'NO_LONGER_LEADER';

export interface VoteElector {
  readonly id: string;
  readonly name: string;
  /** For example the team a leader leads; null when it says nothing here. */
  readonly affiliation: string | null;
  readonly marks: readonly ElectorMark[];
  readonly opinion: ElectorOpinion;
  readonly vote: ElectorVote;
}

export type VoteStage = 'OPINIONS' | 'BALLOTS' | 'DECIDED';

export interface VoteTimeline {
  /** When the grounds arose (a signal's detection); null when the vote opened on a request. */
  readonly groundsAtMs: number | null;
  readonly openedAtMs: number;
  /** Null when the vote had no opinion phase (a legacy vote). */
  readonly opinionsDeadlineMs: number | null;
  readonly ballotsStartedAtMs: number | null;
  readonly ballotsDeadlineMs: number;
  readonly closedAtMs: number | null;
  readonly stage: VoteStage;
}

export interface VoteThresholds {
  readonly electorate: number;
  /** Ballots (invalid ones included) needed for the result to count. */
  readonly quorum: number;
  readonly minYes: number;
}

export type VoteOutcome =
  | { readonly kind: 'OPEN' }
  | { readonly kind: 'KEPT'; readonly detail: string }
  | { readonly kind: 'REPLACED'; readonly detail: string }
  | { readonly kind: 'VOID'; readonly detail: string };

export interface VoteGrounds {
  /** One sentence: what opened the vote. */
  readonly summary: string;
  /** The facts in words, or the owner's grounds. */
  readonly facts: readonly string[];
}

export interface VoteFollowUp {
  readonly key: string;
  readonly label: string;
  readonly onOpen: () => void;
}

export interface VoteRecordProps {
  /** Who and what the vote is about. */
  readonly title: string;
  readonly grounds: VoteGrounds;
  readonly timeline: VoteTimeline;
  readonly thresholds: VoteThresholds;
  readonly outcome: VoteOutcome;
  /** Everyone on one list: electors, and those listed but not voting. */
  readonly electors: readonly VoteElector[];
  /** What followed the vote: a successor selection, an owner decision. */
  readonly followUps: readonly VoteFollowUp[];
  readonly nowMs: number;
}

export interface VoteCounts {
  readonly yes: number;
  readonly no: number;
  readonly abstain: number;
  readonly invalid: number;
  /** yes + no + abstain + invalid: what is held against the quorum. */
  readonly participation: number;
}

export function voteCounts(electors: readonly VoteElector[]): VoteCounts {
  const count = (match: (vote: ElectorVote) => boolean): number => electors.filter((elector) => match(elector.vote)).length;
  const yes = count((vote) => vote.kind === 'CAST' && vote.choice === 'YES');
  const no = count((vote) => vote.kind === 'CAST' && vote.choice === 'NO');
  const abstain = count((vote) => vote.kind === 'CAST' && vote.choice === 'ABSTAIN');
  const invalid = count((vote) => vote.kind === 'INVALID');
  return { yes, no, abstain, invalid, participation: yes + no + abstain + invalid };
}

export type PhaseKey = 'GROUNDS' | 'OPINIONS' | 'BALLOTS' | 'RESULT';
export type PhaseState = 'done' | 'current' | 'upcoming' | 'skipped';

export interface PhaseStep {
  readonly key: PhaseKey;
  readonly state: PhaseState;
  /** When the step happened or began; null when it has not. */
  readonly atMs: number | null;
  /** The deadline of a running step. */
  readonly deadlineMs: number | null;
}

function opinionsStep(timeline: VoteTimeline): PhaseStep {
  if (timeline.opinionsDeadlineMs === null) return { key: 'OPINIONS', state: 'skipped', atMs: null, deadlineMs: null };
  const current = timeline.stage === 'OPINIONS';
  return { key: 'OPINIONS', state: current ? 'current' : 'done', atMs: timeline.openedAtMs, deadlineMs: current ? timeline.opinionsDeadlineMs : null };
}

/** A legacy vote balloted from its opening; a vote that closed during its opinions never balloted. */
function ballotsStep(timeline: VoteTimeline): PhaseStep {
  const startedAtMs = timeline.opinionsDeadlineMs === null ? timeline.openedAtMs : timeline.ballotsStartedAtMs;
  const base = { key: 'BALLOTS', atMs: startedAtMs } as const;
  if (timeline.stage === 'OPINIONS') return { ...base, state: 'upcoming', deadlineMs: null };
  if (timeline.stage === 'BALLOTS') return { ...base, state: 'current', deadlineMs: timeline.ballotsDeadlineMs };
  return { ...base, state: startedAtMs === null ? 'skipped' : 'done', deadlineMs: null };
}

/** The four steps of the strip: grounds, opinions, ballots, result. */
export function phaseSteps(timeline: VoteTimeline): readonly PhaseStep[] {
  const decided = timeline.stage === 'DECIDED';
  return [
    { key: 'GROUNDS', state: 'done', atMs: timeline.groundsAtMs ?? timeline.openedAtMs, deadlineMs: null },
    opinionsStep(timeline),
    ballotsStep(timeline),
    { key: 'RESULT', state: decided ? 'done' : 'upcoming', atMs: timeline.closedAtMs, deadlineMs: null },
  ];
}
