/** `orchestratorGovernance.*` UI strings (the team leaders' vote on the Orchestrator, its successor, the owner's decisions). ko/orchestratorGovernance.ts mirrors these keys. */
export const enOrchestratorGovernance = {
  section: {
    title: 'Orchestrator',
    intro:
      'The team leaders decide whether the Orchestrator stays. When its own results fall short, or leaders it approved as verifier are later removed, that is a ground against it. In a vote each leader says one line to the others, then votes. If they vote to replace it, the next Orchestrator is chosen among them. A decision that needs you is shown first.',
    readOnly: 'This organization is archived. Its Orchestrator votes and selections can be viewed but not changed.',
    changed: 'Something about the Orchestrator changed while you were working. The latest state is shown; review it and try again.',
    notServed: 'This server does not provide Orchestrator governance yet. Team governance is not affected.',
  },
  seat: {
    title: 'Current Orchestrator',
    since: 'In office since {{time}}',
    standing: {
      SEATED: 'In office',
      REPLACEMENT_PENDING: 'Replacement under way',
    },
    caretaker: '{{name}} keeps every duty as caretaker until the next Orchestrator takes office.',
    retention: {
      SIGNAL_VOTE: 'The leaders voted to keep it on {{time}}. A new ground against it now comes to you, not to another vote.',
      OWNER_KEEP: 'You kept it on {{time}}. A new ground against it now comes to you, not to another vote.',
      OWNER_KEEP_CURRENT: 'You kept it on {{time}} instead of a successor. A new ground against it now comes to you, not to another vote.',
    },
    mistakes: 'Verification mistakes since {{time}}: {{count}} of {{limit}}',
    mistakesHint:
      'A verification mistake is a team leader this Orchestrator approved as verifier who was later recalled or replaced. At {{limit}}, they become a ground against the Orchestrator.',
  },
  leaders: {
    title: 'Team leaders',
    hint: 'Only team leaders vote on the Orchestrator, and only they can become the next one.',
    none: 'No team has a leader.',
    votePossible: 'A vote is possible: {{counted}} leaders count. It needs {{quorum}} of them taking part and {{yes}} voting yes.',
    voteTooFew: 'No vote is possible now: fewer than two leaders count ({{counted}} of {{total}}). Grounds against the Orchestrator come to you instead.',
    voteNoLeader: 'No vote is possible now: no team has a leader. Grounds against the Orchestrator wait until a team has one.',
    column: {
      team: 'Team',
      leader: 'Leader',
      vote: 'Vote',
      successor: 'Next Orchestrator',
    },
    standing: {
      COUNTED: 'Votes',
      UNRESPONSIVE: 'Left out: did not answer recent votes on the Orchestrator',
    },
    qualified: 'Qualifies',
    block: {
      OPEN_RECALL: 'Not now: faces an open recall vote in its team',
      OPEN_RECALL_REVIEW: 'Not now: you are deciding whether it keeps leading its team',
      UNRESPONSIVE: 'Not now: did not answer recent votes on the Orchestrator',
    },
  },
  signals: {
    title: 'Grounds against the Orchestrator',
    hint: 'Grounds found against the Orchestrator that nothing has been opened on yet.',
    line: {
      POOR_DIRECT_RESULT: 'A team it led directly fell short · found {{time}}',
      VERIFIER_STANDING_LOST: 'Leaders it approved as verifier were later removed · found {{time}}',
    },
    stuckNoLeader: 'Still waiting with nothing open on it, and no team has a leader now.',
  },
  facts: {
    poorResult: 'Team {{team}}, which the Orchestrator was leading directly: {{accepted}} of {{total}} stars of work accepted across {{obligations}} tasks.',
    decided: 'Result decided {{time}}',
    mistakes: '{{count}} leader(s) it approved as verifier since {{time}} were later removed:',
    mistake: {
      RECALLED: '{{name}}: recalled by its team on {{time}}',
      REPLACED: '{{name}}: replaced on {{time}}',
    },
    teamUnnamed: 'an unnamed team',
  },
  vote: {
    title: 'Vote on replacing the Orchestrator {{name}}',
    affiliation: 'Leads {{team}}',
    affiliationUnnamed: 'Leads an unnamed team',
    grounds: {
      POOR_DIRECT_RESULT: 'Opened because a team the Orchestrator led directly fell short.',
      VERIFIER_STANDING_LOST: 'Opened because leaders it approved as verifier were later removed.',
      owner: 'Opened at your request.',
      ownerNone: 'You gave no grounds.',
    },
    result: {
      REPLACE: 'The leaders voted to replace {{name}}. The next Orchestrator is chosen among them.',
      RETAINED: 'The leaders voted to keep {{name}}.',
      notRunSignal: 'Void because it could not run: too few leaders could be run to reach the quorum. The system tries again.',
      notRunOwner: 'Void because it could not run: too few leaders could be run to reach the quorum. You can ask for the vote again.',
    },
  },
  selection: {
    title: 'Choosing the next Orchestrator · round {{round}}',
    phase: {
      STATEMENTS: 'Leaders say whether they stand',
      VERIFICATION: 'The verifier judges the statements',
    },
    verifier: 'Verifier: {{name}}',
    verifierLater: 'The verifier is chosen once the statements are in.',
    failedRounds: 'Failed rounds so far: {{count}} of {{limit}}. At {{limit}} you are asked.',
    outcome: {
      SELECTED: '{{name}} was selected as the next Orchestrator.',
      NOT_SELECTED: 'Nobody was selected.',
      NO_STANDING_CANDIDATE: 'No leader stood, so nobody was selected.',
      NO_ACCEPTED_CANDIDATE: 'No candidate met every criterion, so nobody was selected.',
      EXACT_TIE: 'The best candidates were exactly tied, so nobody was selected.',
      CANDIDATES_DROPPED: 'Every accepted candidate dropped out before taking office. A new round opens at once.',
      REFERRED_TO_OWNER: 'No leader could judge the statements impartially, so you choose among the candidates.',
      NOT_RUN: 'This round could not be run: turns that never ran left it without a candidate or without a verifier. It is not a failed round; the system tries again.',
    },
    failed: 'Counts as a failed round.',
    notFailed: 'Does not count as a failed round.',
    members: {
      title: 'Leaders in this round',
      hint: 'Recorded when the round opened. Rate is the stars of accepted work over the stars of assigned work in the leader’s own team; density is stars per accepted task, used when rates are equal.',
      leader: 'Leader',
      role: 'Role in this round',
    },
  },
  role: {
    notEligible: {
      OPEN_RECALL: 'Cannot take part: faces an open recall vote in its team',
      OPEN_RECALL_REVIEW: 'Cannot take part: you are deciding whether it keeps leading its team',
      UNRESPONSIVE: 'Cannot take part: did not answer recent votes on the Orchestrator',
    },
    verifying: {
      NOT_QUALIFIED: 'Verifier: judges the statements, because it does not qualify to stand',
      DECLINED: 'Verifier: judges the statements, because it declined to stand',
      EARLIER_ROUND: 'Verifier: judges the statements, because it declined or verified in an earlier round',
    },
    fixed: {
      DECLINED_EARLIER: 'Declined in an earlier round, so it cannot stand in this replacement',
      VERIFIED_EARLIER: 'Verified an earlier round, so it cannot stand in this replacement',
    },
    stood: 'Stands as a candidate',
    declined: 'Declined to stand',
    invalid: 'Its answer was not valid, so it does not stand',
    notRun: 'Its turn did not run: neither candidate nor verifier',
    pending: 'Asked to stand or decline; no answer yet',
    notQualified: 'Does not qualify to stand',
    notAsked: 'Not asked yet',
    pool: {
      mayVerify: 'Can be chosen as verifier',
      noStanding: 'Could verify, but has lost verifier standing',
    },
    result: {
      selected: 'Selected',
      tied: 'Tied with another candidate; not chosen',
      accepted: 'Met every criterion · rank {{rank}}',
      NOT_ACCEPTED: 'Did not meet every criterion',
      DROPPED: 'Dropped before taking office: it no longer led its team or faced a recall',
    },
  },
  decision: {
    sectionTitle: 'Your decision: the Orchestrator',
    title: {
      ORCHESTRATOR_REVIEW: 'Keep {{name}} as Orchestrator?',
      ORCHESTRATOR_APPOINTMENT: 'Appoint the next Orchestrator',
      ORCHESTRATOR_SELECTION_STALLED: 'The search for the next Orchestrator has stalled',
    },
    cause: {
      RETAINED_BEFORE: 'The leaders already kept {{name}} once, so a new ground comes to you instead of another vote.',
      TOO_FEW_LEADERS: 'Fewer than two team leaders can vote, so you decide instead.',
      NO_DISINTERESTED_VERIFIER: 'Every leader who could judge the statements is standing, so nobody can verify impartially. Choose among the candidates below, or keep {{name}}.',
      FAILED_ROUNDS: '{{count}} selection rounds ended without a successor.',
      NO_CANDIDATE: 'No leader can stand: none is both able to take part and qualified.',
    },
    groundsSignal: 'The ground',
    groundsOwner: 'Your request',
    priorVote: 'The earlier vote, as the leaders said and voted',
    priorOwner: 'You kept {{name}} earlier.',
    lastRound: 'View the last round',
    candidates: 'Candidates, best first',
    rank: 'Rank {{rank}}',
    choose: 'Choose {{name}}',
    resolution: {
      KEEP: 'Keep',
      REPLACE: 'Replace',
      APPOINT: 'Appoint',
      KEEP_CURRENT: 'Keep the current Orchestrator',
      RETRY: 'Run another round',
    },
    consequence: {
      KEEP: 'Keep {{name}}. A new ground against it then comes to you, not to a vote.',
      KEEP_TOO_FEW: '{{name}} stays as Orchestrator. This does not count as a keep decision.',
      REPLACE: 'Replace {{name}}. It keeps working as caretaker while the next Orchestrator is chosen among the team leaders.',
      APPOINT: 'Appoint {{candidate}}. It takes office once the system confirms it still leads its team.',
      APPOINT_NONE: 'Choose a candidate above first.',
      KEEP_CURRENT: 'Keep {{name}} and end the replacement. This counts as a keep decision.',
      RETRY: 'Run another round. The count of failed rounds starts again from zero.',
      RETRY_NO_CANDIDATE: 'Check the leaders again. If still no leader can stand, this decision comes back at once.',
    },
    reversibility: {
      ORCHESTRATOR_REVIEW: {
        KEEP: 'Cannot be undone directly. You can request an Orchestrator recall later while at least 1 team leader is active.',
        REPLACE: 'Cannot be undone. If selection stalls later, you can choose to keep the current Orchestrator then.',
      },
      ORCHESTRATOR_APPOINTMENT: {
        APPOINT: 'Cannot be undone. There is no action to undo seating the new Orchestrator.',
        KEEP_CURRENT: 'Ends this replacement. You can request an Orchestrator recall again later while at least 1 team leader is active.',
      },
      ORCHESTRATOR_SELECTION_STALLED: {
        RETRY: 'Cannot be undone. Once a new round opens, it cannot be stopped.',
        KEEP_CURRENT: 'Ends this replacement. You can request an Orchestrator recall again later while at least 1 team leader is active.',
      },
    },
    confirm: {
      REPLACE: 'Replace {{name}} as Orchestrator?',
      APPOINT: 'Appoint {{candidate}} as Orchestrator?',
      KEEP_CURRENT: 'Keep {{name}} and end the replacement?',
    },
    ifNothing: {
      review: 'If you do not answer, {{name}} stays and no vote opens on this ground.',
      replacement: 'If you do not answer, {{name}} keeps working as caretaker and no new round opens.',
    },
  },
  history: {
    title: 'Orchestrator history',
    empty: 'Nothing yet.',
    view: 'View',
    shown: 'Shown above',
    seats: {
      title: 'Earlier Orchestrators',
      line: '{{name}} · {{from}} – {{to}}',
      basis: {
        CREATED: 'From the organization’s start',
        SELECTED: 'Chosen among the leaders',
        OWNER_APPOINTED: 'Appointed by you',
      },
    },
    votes: {
      title: 'Votes',
      origin: {
        SIGNAL: 'Opened on a ground · {{time}}',
        OWNER_REQUEST: 'Opened at your request · {{time}}',
      },
      outcome: {
        open: 'In progress',
        REPLACE: 'Replace',
        RETAINED: 'Kept',
        NOT_RUN: 'Void: could not run',
      },
    },
    selections: {
      title: 'Selection rounds',
      line: 'Round {{round}} · {{time}}',
      outcome: {
        open: 'In progress',
        SELECTED: 'Selected',
        NOT_SELECTED: 'Nobody selected',
        NOT_RUN: 'Could not run',
      },
    },
    decisions: {
      title: 'Your decisions',
      line: '{{kind}} · {{time}}',
      kind: {
        ORCHESTRATOR_REVIEW: 'Keep or replace',
        ORCHESTRATOR_APPOINTMENT: 'Appointment',
        ORCHESTRATOR_SELECTION_STALLED: 'Stalled selection',
      },
      state: {
        OPEN: 'Waiting for you',
        SUPERSEDED: 'No longer needed',
      },
      retention: {
        counts: 'Counts as a keep decision',
        notCounted: 'Does not count as a keep decision: fewer than two leaders could vote',
      },
    },
  },
  start: {
    title: 'Ask the team leaders to vote on the Orchestrator',
    body: 'Each team leader says one line to the others about whether {{name}} should stay, then votes.',
    action: 'Hear opinions and put it to a vote',
    confirmTitle: 'Ask the leaders to vote on {{name}}?',
    confirmBody: 'If enough leaders take part and enough vote yes, the next Orchestrator is chosen among them; {{name}} keeps working until then.',
    noLeader: 'No team has a leader now, so a request about the Orchestrator would be refused.',
    toOwner: {
      title: 'Ask for a decision on the Orchestrator',
      body: 'Fewer than two team leaders can vote now, so this request does not start a vote: it brings the question of whether {{name}} stays to you as a decision.',
      action: 'Bring it to me as a decision',
      confirmTitle: 'Open a decision on whether {{name}} stays?',
      confirmBody: 'No vote opens, because fewer than two leaders can vote. You decide whether to keep or replace {{name}}.',
    },
  },
  advance: {
    hint: 'Runs only the organization’s steps that are due: checking grounds against the Orchestrator, the vote, then the selection of the next one. It never moves a deadline and never writes anyone’s opinion, vote, statement or judgment.',
    opened: {
      MOTION: 'Vote on the Orchestrator opened',
      SELECTION: 'Selection round opened',
      OWNER_DECISION: 'Your decision was requested',
    },
    decided: {
      MOTION: {
        REPLACE: 'Vote result: replace the Orchestrator',
        RETAINED: 'Vote result: keep the Orchestrator',
        VOIDED: 'The vote did not count',
      },
      SELECTION: {
        SELECTED: 'The next Orchestrator was chosen',
        NOT_SELECTED: 'The round chose nobody',
        VOIDED: 'The round ended without a result',
      },
    },
    seated: '{{name}} took office as Orchestrator',
  },
};
