import type { LocaleShape } from '../types';
import type { enOrchestratorGovernance } from '../en/orchestratorGovernance';

export const koOrchestratorGovernance: LocaleShape<typeof enOrchestratorGovernance> = {
  section: {
    title: '오케스트레이터',
    intro:
      '오케스트레이터를 유지할지는 팀장들이 정합니다. 오케스트레이터가 직접 맡은 결과가 부족하거나, 오케스트레이터가 검증자로서 승인한 팀장들이 나중에 해임·교체되면 오케스트레이터에 대한 근거가 됩니다. 오케스트레이터 교체 투표에서 각 팀장은 다른 팀장들에게 의견을 한 줄 남긴 뒤 표결합니다. 교체로 정해지면 팀장들 가운데서 후임을 선출합니다. 사용자의 결정이 필요한 일은 맨 위에 보입니다.',
    readOnly: '보관된 조직입니다. 오케스트레이터 교체 투표와 후임 선출은 볼 수만 있고 바꿀 수 없습니다.',
    changed: '작업하는 사이 오케스트레이터 관련 상태가 바뀌었습니다. 최신 상태를 표시했으니 확인하고 다시 시도하세요.',
    notServed: '이 서버는 아직 오케스트레이터 거버넌스를 제공하지 않습니다. 팀 거버넌스에는 영향이 없습니다.',
  },
  seat: {
    title: '현재 오케스트레이터',
    since: '{{time}}부터 맡음',
    standing: {
      SEATED: '맡고 있음',
      REPLACEMENT_PENDING: '교체 진행 중',
    },
    caretaker: '후임이 맡을 때까지 {{name}}이(가) 모든 업무를 그대로 이어서 맡습니다.',
    retention: {
      SIGNAL_VOTE: '{{time}}에 팀장들이 표결로 유지했습니다. 이후 새 근거가 생기면 다시 투표하지 않고 사용자에게 묻습니다.',
      OWNER_KEEP: '{{time}}에 사용자가 유지했습니다. 이후 새 근거가 생기면 다시 투표하지 않고 사용자에게 묻습니다.',
      OWNER_KEEP_CURRENT: '{{time}}에 사용자가 후임 대신 유지했습니다. 이후 새 근거가 생기면 다시 투표하지 않고 사용자에게 묻습니다.',
    },
    mistakes: '{{time}} 이후 검증 실책: {{limit}}건 중 {{count}}건',
    mistakesHint:
      '검증 실책은 이 오케스트레이터가 검증자로서 승인한 팀장이 나중에 해임되거나 교체된 경우입니다. {{limit}}건이 되면 오케스트레이터에 대한 근거가 됩니다.',
  },
  leaders: {
    title: '팀장',
    hint: '오케스트레이터에 대해서는 팀장만 표결하고, 후임도 팀장 가운데서만 나옵니다.',
    none: '팀장이 있는 팀이 없습니다.',
    votePossible: '표결할 수 있습니다. 표결에 참여하는 팀장 {{counted}}명 가운데 {{quorum}}명 이상이 참여하고 {{yes}}명 이상이 찬성해야 합니다.',
    voteTooFew: '지금은 표결할 수 없습니다. 표결에 참여하는 팀장이 두 명보다 적습니다(전체 {{total}}명 중 {{counted}}명). 오케스트레이터에 대한 근거는 대신 사용자에게 옵니다.',
    voteNoLeader: '지금은 표결할 수 없습니다. 팀장이 있는 팀이 없습니다. 오케스트레이터에 대한 근거는 팀장이 생길 때까지 기다립니다.',
    column: {
      team: '팀',
      leader: '팀장',
      vote: '표결',
      successor: '후임 자격',
    },
    standing: {
      COUNTED: '표결 참여',
      UNRESPONSIVE: '제외: 최근 오케스트레이터 교체 투표에 응답하지 않음',
    },
    qualified: '자격 있음',
    block: {
      OPEN_RECALL: '지금은 불가: 팀에서 해임 투표가 진행 중',
      OPEN_RECALL_REVIEW: '지금은 불가: 팀장 유지 여부를 사용자가 결정하는 중',
      UNRESPONSIVE: '지금은 불가: 최근 오케스트레이터 교체 투표에 응답하지 않음',
    },
  },
  signals: {
    title: '오케스트레이터에 대한 근거',
    hint: '오케스트레이터에 대해 발견되었지만 아직 이를 두고 열린 것이 없는 근거입니다.',
    line: {
      POOR_DIRECT_RESULT: '직접 맡은 팀의 결과가 부족함 · {{time}} 발견',
      VERIFIER_STANDING_LOST: '오케스트레이터가 검증자로서 승인한 팀장들이 나중에 해임·교체됨 · {{time}} 발견',
    },
    stuckNoLeader: '아직 대기 중입니다. 이 근거로 열린 것이 없고, 지금 팀장이 있는 팀이 없습니다.',
  },
  facts: {
    poorResult: '오케스트레이터가 직접 맡던 팀 {{team}}: 작업 {{obligations}}건의 별 {{total}}개 중 {{accepted}}개만 승인됨.',
    decided: '결과 확정 {{time}}',
    mistakes: '{{time}} 이후 오케스트레이터가 검증자로서 승인한 팀장 {{count}}명이 나중에 해임·교체됨:',
    mistake: {
      RECALLED: '{{name}}: {{time}}에 팀에서 해임됨',
      REPLACED: '{{name}}: {{time}}에 교체됨',
    },
    teamUnnamed: '이름 없는 팀',
  },
  vote: {
    title: '오케스트레이터 {{name}} 교체 투표',
    affiliation: '{{team}} 팀장',
    affiliationUnnamed: '이름 없는 팀의 팀장',
    grounds: {
      POOR_DIRECT_RESULT: '오케스트레이터가 직접 맡은 팀의 결과가 부족해 열렸습니다.',
      VERIFIER_STANDING_LOST: '오케스트레이터가 검증자로서 승인한 팀장들이 나중에 해임·교체되어 열렸습니다.',
      owner: '사용자의 요청으로 열렸습니다.',
      ownerNone: '근거를 적지 않았습니다.',
    },
    result: {
      REPLACE: '팀장들이 {{name}}의 교체를 의결했습니다. 팀장들 가운데서 후임을 선출합니다.',
      RETAINED: '팀장들이 {{name}}을(를) 유지하기로 했습니다.',
      notRunSignal: '실행되지 않아 무효가 되었습니다. 표결할 팀장을 실행하지 못해 정족수에 미치지 못했고, 시스템이 다시 시도합니다.',
      notRunOwner: '실행되지 않아 무효가 되었습니다. 표결할 팀장을 실행하지 못해 정족수에 미치지 못했습니다. 표결은 다시 요청할 수 있습니다.',
      archived: '조직이 보관되어 표결이 결과 없이 끝났습니다.',
    },
  },
  selection: {
    title: '후임 선출 · {{round}}회차',
    phase: {
      STATEMENTS: '팀장들이 후보로 나설지 밝히는 중',
      VERIFICATION: '검증자가 진술을 판정하는 중',
    },
    verifier: '검증자: {{name}}',
    verifierLater: '검증자는 진술이 모인 뒤 정해집니다.',
    failedRounds: '지금까지 실패한 회차: {{limit}}회 중 {{count}}회. {{limit}}회가 되면 사용자에게 묻습니다.',
    outcome: {
      SELECTED: '{{name}}이(가) 다음 오케스트레이터로 선출되었습니다.',
      NOT_SELECTED: '아무도 선출되지 않았습니다.',
      NO_STANDING_CANDIDATE: '후보로 나선 팀장이 없어 아무도 선출되지 않았습니다.',
      NO_ACCEPTED_CANDIDATE: '모든 기준을 충족한 후보가 없어 아무도 선출되지 않았습니다.',
      EXACT_TIE: '가장 앞선 후보들이 완전히 같아 아무도 선출되지 않았습니다.',
      CANDIDATES_DROPPED: '승인된 후보가 모두 취임 전에 빠졌습니다. 새 회차가 바로 열립니다.',
      REFERRED_TO_OWNER: '공정하게 판정할 팀장이 없어 사용자가 후보 가운데서 고릅니다.',
      NOT_RUN: '이 회차는 실행되지 못했습니다. 실행되지 못한 차례 때문에 후보나 검증자가 없었습니다. 실패한 회차로 세지 않으며, 시스템이 다시 시도합니다.',
      ORGANIZATION_ARCHIVED: '조직이 보관되어 이 회차가 결과 없이 끝났습니다.',
    },
    failed: '실패한 회차로 셉니다.',
    notFailed: '실패한 회차로 세지 않습니다.',
    members: {
      title: '이번 회차의 팀장',
      hint: '회차가 열릴 때 기록한 값입니다. 성과율은 팀장 자신의 팀에서 배정된 작업의 별 대비 승인된 작업의 별이고, 밀도는 승인된 작업 한 건당 별 수로 성과율이 같을 때 씁니다.',
      leader: '팀장',
      role: '이번 회차에서의 역할',
    },
  },
  role: {
    notEligible: {
      OPEN_RECALL: '참여 불가: 팀에서 해임 투표가 진행 중',
      OPEN_RECALL_REVIEW: '참여 불가: 팀장 유지 여부를 사용자가 결정하는 중',
      UNRESPONSIVE: '참여 불가: 최근 오케스트레이터 교체 투표에 응답하지 않음',
    },
    verifying: {
      NOT_QUALIFIED: '검증자: 후보 자격이 없어 진술을 판정함',
      DECLINED: '검증자: 후보로 나서지 않아 진술을 판정함',
      EARLIER_ROUND: '검증자: 앞선 회차에서 사양했거나 검증해 진술을 판정함',
    },
    fixed: {
      DECLINED_EARLIER: '앞선 회차에서 사양해 이번 교체에서는 후보로 나설 수 없음',
      VERIFIED_EARLIER: '앞선 회차를 검증해 이번 교체에서는 후보로 나설 수 없음',
    },
    stood: '후보로 나섬',
    declined: '후보로 나서지 않음',
    invalid: '답변이 유효하지 않아 후보가 아님',
    notRun: '차례가 진행되지 않음: 후보도 검증자도 아님',
    pending: '나설지 묻는 중, 아직 답 없음',
    notQualified: '후보 자격 없음',
    notAsked: '아직 묻지 않음',
    pool: {
      mayVerify: '검증자로 정해질 수 있음',
      noStanding: '검증자가 될 수 있었으나 검증자 자격을 잃음',
    },
    result: {
      selected: '선출됨',
      tied: '다른 후보와 동률이라 선출되지 않음',
      accepted: '모든 기준 충족 · {{rank}}순위',
      NOT_ACCEPTED: '모든 기준을 충족하지 못함',
      DROPPED: '취임 전에 빠짐: 더 이상 팀장이 아니거나 해임 절차가 열림',
    },
  },
  decision: {
    sectionTitle: '사용자 결정: 오케스트레이터',
    title: {
      ORCHESTRATOR_REVIEW: '{{name}}을(를) 오케스트레이터로 유지할까요?',
      ORCHESTRATOR_APPOINTMENT: '다음 오케스트레이터 지명',
      ORCHESTRATOR_SELECTION_STALLED: '후임 선출이 진척되지 않습니다',
    },
    cause: {
      RETAINED_BEFORE: '팀장들이 이미 한 번 {{name}}을(를) 유지했으므로, 새 근거는 다시 투표하지 않고 사용자에게 옵니다.',
      TOO_FEW_LEADERS: '표결할 수 있는 팀장이 두 명보다 적어 사용자가 대신 정합니다.',
      NO_DISINTERESTED_VERIFIER: '진술을 판정할 수 있는 팀장이 모두 후보로 나서 공정하게 검증할 팀장이 없습니다. 아래 후보 가운데서 고르거나 {{name}}을(를) 유지하세요.',
      FAILED_ROUNDS: '후임 선출 {{count}}회차가 후임 없이 끝났습니다.',
      NO_CANDIDATE: '후보로 나설 수 있는 팀장이 없습니다. 참여할 수 있으면서 자격도 갖춘 팀장이 없습니다.',
    },
    groundsSignal: '근거',
    groundsOwner: '사용자의 요청',
    priorVote: '앞선 표결: 팀장들의 의견과 표',
    priorOwner: '앞서 사용자가 {{name}}을(를) 유지했습니다.',
    lastRound: '마지막 회차 보기',
    candidates: '후보 (앞선 순)',
    rank: '{{rank}}순위',
    choose: '{{name}} 선택',
    resolution: {
      KEEP: '유지',
      REPLACE: '교체',
      APPOINT: '지명',
      KEEP_CURRENT: '현재 오케스트레이터 유지',
      RETRY: '한 회차 더 진행',
    },
    consequence: {
      KEEP: '{{name}}을(를) 유지합니다. 이후 새 근거가 생기면 투표 대신 사용자에게 옵니다.',
      KEEP_TOO_FEW: '{{name}}이(가) 오케스트레이터로 계속 맡습니다. 유지 결정으로 세지 않습니다.',
      REPLACE: '{{name}}을(를) 교체합니다. 팀장들 가운데서 후임을 선출하는 동안에는 지금처럼 업무를 이어서 맡습니다.',
      APPOINT: '{{candidate}}을(를) 지명합니다. 여전히 자기 팀의 팀장인지 확인한 뒤 취임합니다.',
      APPOINT_NONE: '먼저 위에서 후보를 고르세요.',
      KEEP_CURRENT: '{{name}}을(를) 유지하고 교체를 끝냅니다. 유지 결정으로 셉니다.',
      RETRY: '한 회차 더 진행합니다. 실패한 회차 수는 0부터 다시 셉니다.',
      RETRY_NO_CANDIDATE: '팀장들을 다시 확인합니다. 여전히 후보로 나설 수 있는 팀장이 없으면 이 결정이 바로 다시 옵니다.',
    },
    reversibility: {
      ORCHESTRATOR_REVIEW: {
        KEEP: '직접 되돌릴 수는 없습니다. 활동 중인 팀장이 1명 이상이면 나중에 오케스트레이터 리콜을 요청할 수 있습니다.',
        REPLACE: '되돌릴 수 없습니다. 후임 선출이 막히면 그때 현재 오케스트레이터 유지를 고를 수 있습니다.',
      },
      ORCHESTRATOR_APPOINTMENT: {
        APPOINT: '되돌릴 수 없습니다. 오케스트레이터 교대를 되돌리는 동작은 없습니다.',
        KEEP_CURRENT: '이번 교체는 끝납니다. 활동 중인 팀장이 1명 이상이면 나중에 오케스트레이터 리콜을 다시 요청할 수 있습니다.',
      },
      ORCHESTRATOR_SELECTION_STALLED: {
        RETRY: '되돌릴 수 없습니다. 새 회차가 열리면 그 회차는 멈출 수 없습니다.',
        KEEP_CURRENT: '이번 교체는 끝납니다. 활동 중인 팀장이 1명 이상이면 나중에 오케스트레이터 리콜을 다시 요청할 수 있습니다.',
      },
    },
    confirm: {
      REPLACE: '{{name}}을(를) 오케스트레이터에서 교체할까요?',
      APPOINT: '{{candidate}}을(를) 오케스트레이터로 지명할까요?',
      KEEP_CURRENT: '{{name}}을(를) 유지하고 교체를 끝낼까요?',
    },
    ifNothing: {
      review: '답하지 않으면 {{name}}이(가) 그대로 맡고, 이 근거로 표결은 열리지 않습니다.',
      replacement: '답하지 않으면 {{name}}이(가) 업무를 이어서 맡고, 새 회차는 열리지 않습니다.',
    },
  },
  history: {
    title: '오케스트레이터 기록',
    empty: '아직 없습니다.',
    view: '보기',
    shown: '위에 표시 중',
    seats: {
      title: '이전 오케스트레이터',
      line: '{{name}} · {{from}} – {{to}}',
      basis: {
        CREATED: '조직을 만들 때부터',
        SELECTED: '팀장들 가운데서 선출',
        OWNER_APPOINTED: '사용자가 지명',
      },
    },
    votes: {
      title: '표결',
      origin: {
        SIGNAL: '근거로 열림 · {{time}}',
        OWNER_REQUEST: '사용자 요청으로 열림 · {{time}}',
      },
      outcome: {
        open: '진행 중',
        REPLACE: '교체',
        RETAINED: '유지',
        NOT_RUN: '무효: 실행되지 않음',
        ORGANIZATION_ARCHIVED: '종료: 조직 보관',
      },
    },
    selections: {
      title: '후임 선출 회차',
      line: '{{round}}회차 · {{time}}',
      outcome: {
        open: '진행 중',
        SELECTED: '선출됨',
        NOT_SELECTED: '선출 없음',
        NOT_RUN: '실행되지 않음',
        ORGANIZATION_ARCHIVED: '종료: 조직 보관',
      },
    },
    decisions: {
      title: '사용자 결정',
      line: '{{kind}} · {{time}}',
      kind: {
        ORCHESTRATOR_REVIEW: '유지 또는 교체',
        ORCHESTRATOR_APPOINTMENT: '지명',
        ORCHESTRATOR_SELECTION_STALLED: '진척 없는 후임 선출',
      },
      state: {
        OPEN: '사용자 답을 기다림',
        SUPERSEDED: '더 이상 필요 없음',
      },
      retention: {
        counts: '유지 결정으로 셈',
        notCounted: '유지 결정으로 세지 않음: 표결할 팀장이 두 명보다 적었음',
      },
    },
  },
  start: {
    title: '팀장들에게 오케스트레이터 표결 요청',
    body: '각 팀장이 {{name}}을(를) 유지할지 다른 팀장들에게 의견을 한 줄 남긴 뒤 표결합니다.',
    action: '의견을 듣고 표결에 부치기',
    confirmTitle: '{{name}}에 대해 팀장들에게 표결을 요청할까요?',
    confirmBody: '충분한 팀장이 참여하고 찬성이 충분하면 팀장들 가운데서 후임을 선출합니다. 그때까지 {{name}}이(가) 업무를 이어서 맡습니다.',
    noLeader: '지금은 팀장이 있는 팀이 없어 오케스트레이터에 대한 요청은 거절됩니다.',
    toOwner: {
      title: '오케스트레이터 유지 여부 결정 요청',
      body: '지금은 표결할 수 있는 팀장이 두 명보다 적어 이 요청은 표결을 열지 않습니다. 대신 {{name}}을(를) 유지할지 사용자가 정하는 결정으로 가져옵니다.',
      action: '내 결정으로 가져오기',
      confirmTitle: '{{name}}의 유지 여부를 정하는 결정을 열까요?',
      confirmBody: '표결할 수 있는 팀장이 두 명보다 적어 표결은 열리지 않습니다. {{name}}을(를) 유지할지 교체할지 사용자가 정합니다.',
    },
  },
  advance: {
    hint: '조직 단위로 지금 처리할 단계만 실행합니다: 오케스트레이터에 대한 근거 확인, 표결, 후임 선출 순입니다. 기한을 옮기지 않으며, 누구의 의견·표·진술·판정도 대신 쓰지 않습니다.',
    opened: {
      MOTION: '오케스트레이터 교체 투표가 열렸습니다',
      SELECTION: '후임 선출 회차가 열렸습니다',
      OWNER_DECISION: '사용자 결정을 요청했습니다',
    },
    decided: {
      MOTION: {
        REPLACE: '표결 결과: 오케스트레이터 교체',
        RETAINED: '표결 결과: 오케스트레이터 유지',
        VOIDED: '표결이 효력 없이 끝났습니다',
      },
      SELECTION: {
        SELECTED: '다음 오케스트레이터가 선출되었습니다',
        NOT_SELECTED: '이번 회차에서 아무도 선출되지 않았습니다',
        VOIDED: '이번 회차가 결과 없이 끝났습니다',
      },
    },
    seated: '{{name}}이(가) 오케스트레이터로 취임했습니다',
  },
};
