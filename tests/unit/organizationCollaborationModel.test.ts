import type { TFunction } from 'i18next';
import {
  buildOrganizationRoundTable,
  detectEdgeTone,
  formatCompactEdgeBadge,
  formatReadableEdgePillLabel,
  isEdgeInFocus,
  type EdgeCurveGeometry,
} from '../../src/renderer/components/center/organization/organizationCollaborationGeometry';
import type {
  CollaborationDirectedEdge,
  CollaborationUnitNode,
} from '../../src/renderer/components/center/organization/organizationViewContracts';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createOrganizationLiveClientStub } from '../helpers/gatewayMock';
import type {
  NativeOrganizationLedger,
  NativeOrganizationTeam,
  OrganizationTeamMemberRecord,
} from '../../src/renderer/api/nativeOrganizationTypes';
import type { OrganizationMissionSummary } from '../../src/renderer/api/organizationMissionTypes';
import type {
  DagRun,
  DagRunEvent,
  DagRunInspection,
  DagRunMember,
  DagRunRoleKind,
  EdgeDispatchedPromptReceipt,
  OutputStreamFrame,
} from '../../src/renderer/api/types';
import { isDagRunOpenState } from '../../src/shared/executionContracts';
import {
  mapMemberLiveStatus,
} from '../../src/renderer/components/center/organization/organizationActivityHelpers';
import {
  ORCHESTRATOR_UNIT_ID,
  buildOrganizationLiveProjection,
  type InspectedOrganizationRunBundle,
} from '../../src/renderer/components/center/organization/organizationCollaborationModel';
import { resolveProfileModelBadge } from '../../src/renderer/components/center/organization/organizationModelBadges';
import {
  useOrganizationLiveActivity,
  type OrganizationLiveClient,
} from '../../src/renderer/components/center/organization/useOrganizationLiveActivity';
import type { AgentProfileView } from '../../src/renderer/components/types/uiModels';
import {
  parseDagRunEventId,
  parseDagRunEventSeq,
  parseDagRunId,
  parseDagRunMemberId,
  parseDagRunPanelId,
  parseDagRunRevision,
  parseDagRunVerdictId,
  parseProfileId,
  parseRequestId,
  parseSha256Hex,
  parseSnapshotId,
  parseWorkspaceId,
  type DagRunId,
  type DagRunMemberId,
  type ProfileId,
} from '../../src/shared/ids';

const WORKSPACE_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const ORG_ID = 'org-quant-alpha';
const OTHER_ORG_ID = 'org-other-project';

const TEAM_RESEARCH = 'team-research';
const TEAM_QUANT = 'team-quant';
const TEAM_RISK = 'team-risk';
const TEAM_OPS = 'team-ops';
const TEAM_RETIRED = 'team-retired';

const PROFILE_CEO = parseProfileId('20000000-0000-4000-8000-000000000001');
const PROFILE_MACRO = parseProfileId('20000000-0000-4000-8000-000000000002');
const PROFILE_STRATEGY = parseProfileId('20000000-0000-4000-8000-000000000003');
const PROFILE_BACKTEST = parseProfileId('20000000-0000-4000-8000-000000000004');
const PROFILE_RISK = parseProfileId('20000000-0000-4000-8000-000000000005');
const PROFILE_OPS = parseProfileId('20000000-0000-4000-8000-000000000006');
const PROFILE_RETIRED_MEMBER = parseProfileId('20000000-0000-4000-8000-000000000007');
const PROFILE_UNMAPPED = parseProfileId('20000000-0000-4000-8000-000000000099');

const RUN_LIVE_ID = parseDagRunId('30000000-0000-4000-8000-000000000001');
const RUN_SETTLED_ID = parseDagRunId('30000000-0000-4000-8000-000000000002');
const RUN_FOREIGN_ID = parseDagRunId('30000000-0000-4000-8000-000000000003');
const RUN_SINGLE_TEAM_ID = parseDagRunId('30000000-0000-4000-8000-000000000004');

const SNAPSHOT_OPS = parseSnapshotId('40000000-0000-4000-8000-000000000006');
const SHA_DISPATCH = parseSha256Hex('a'.repeat(64));
const SHA_HANDOFF = parseSha256Hex('b'.repeat(64));
const SHA_REJECT = parseSha256Hex('c'.repeat(64));

function makeProfile(
  profileId: ProfileId, displayName: string, cliEngine: 'claude' | 'agy' | 'codex',
  preferredModel: string, preferredReasoning: string, personaSkillId: string | null = null,
): AgentProfileView {
  return {
    profileId, stableName: displayName, displayName, providerFamily: cliEngine, cliEngine,
    preferredModel, preferredReasoning, lifecycleState: 'ACTIVE', baseCapabilities: [], revision: 1, personaSkillId,
    executionPreference: { cliEngine, preferredModel, preferredReasoning, capabilities: [], rolePromptDigestHex: null },
  };
}

function makeTeamMember(
  teamId: string, participationId: string, profileId: ProfileId, displayName: string, role: string, personaSkillId?: string,
): OrganizationTeamMemberRecord {
  return {
    workspaceId: WORKSPACE_ID, teamId, participationId, profileId, displayName, role, personaSkillId,
    state: 'joined', revision: 1, joinedAtMs: 1_700_000_000_000, leftAtMs: null,
  };
}

function makeTeam(
  teamId: string, name: string, purpose: string, members: readonly OrganizationTeamMemberRecord[],
  options: { readonly state?: 'active' | 'retired'; readonly leaderParticipationId?: string | null } = {},
): NativeOrganizationTeam {
  const leaderId = options.leaderParticipationId ?? members[0]?.participationId ?? null;
  const leaderMember = members.find((m) => m.participationId === leaderId);
  return {
    team: {
      teamId, workspaceId: WORKSPACE_ID, name, purpose, state: options.state ?? 'active', revision: 1,
      createdBy: { key: 'owner', displayName: 'Owner', participationId: null, profileId: null, participantId: null, sessionId: null },
      createdAtMs: 1_700_000_000_000, updatedAtMs: 1_700_000_000_000, formedAtMs: 1_700_000_000_000,
    },
    maxMembers: 5,
    leadership: leaderMember !== undefined
      ? { state: 'ACTIVE', leaderParticipationId: leaderMember.participationId, leaderProfileId: leaderMember.profileId, revision: 1, basis: 'MERIT_SELECTED', updatedAtMs: 1_700_000_000_000 }
      : { state: 'LEADERLESS', leaderParticipationId: null, leaderProfileId: null, revision: 1, basis: 'CREATED', updatedAtMs: 1_700_000_000_000 },
    members,
  };
}

function buildQuantOrgFixture(): {
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
} {
  const profiles: readonly AgentProfileView[] = [
    makeProfile(PROFILE_CEO, 'CEO', 'claude', 'claude-opus-5-5', 'high', 'persona-quant-ceo'),
    makeProfile(PROFILE_MACRO, '거시경제 분석가', 'agy', 'gemini-4-hydrogen', 'extra', 'persona-macro-economist'),
    makeProfile(PROFILE_STRATEGY, '전략 개발자', 'claude', 'claude-sonnet-5', 'medium', 'persona-strategy-architect'),
    makeProfile(PROFILE_BACKTEST, '백테스트 엔지니어', 'codex', 'gpt-5-codex', 'high', 'persona-quant-backtester'),
    makeProfile(PROFILE_RISK, '리스크 심사관', 'claude', 'claude-opus-5-5', 'max', 'persona-risk-underwriter'),
    makeProfile(PROFILE_OPS, '실거래 운용자', 'codex', 'gpt-5-codex', 'medium', 'persona-live-operator'),
    makeProfile(PROFILE_RETIRED_MEMBER, '레거시 분석가', 'agy', 'gemini-4-carbon', 'medium'),
  ];

  const ledger: NativeOrganizationLedger = {
    organization: {
      organizationId: ORG_ID,
      displayName: 'Quant Alpha Organization',
      purpose: 'Multi-strategy quantitative trading research and execution',
      state: 'ACTIVE',
      revision: 1,
      orchestrator: {
        profileId: PROFILE_CEO,
        participationId: 'part-ceo',
        displayName: 'CEO',
      },
      workspaceId: WORKSPACE_ID,
      createdAtMs: 1_700_000_000_000,
      updatedAtMs: 1_700_000_000_000,
    },
    capacity: {
      teamsUsed: 5,
      teamsLimit: 8,
      agentsUsed: 7,
      agentsLimit: 16,
      teamMembersLimit: 5,
    },
    teams: [
      makeTeam(TEAM_RESEARCH, '리서치팀', '거시 레짐 및 전략 가설 설계', [
        makeTeamMember(TEAM_RESEARCH, 'part-macro', PROFILE_MACRO, '거시경제 분석가', '거시경제 분석가'),
        makeTeamMember(TEAM_RESEARCH, 'part-strategy', PROFILE_STRATEGY, '전략 개발자', '전략 개발자'),
      ]),
      makeTeam(TEAM_QUANT, '퀀트팀', '결정론적 백테스트 및 강건성 검증', [
        makeTeamMember(TEAM_QUANT, 'part-backtest', PROFILE_BACKTEST, '백테스트 엔지니어', '백테스트 엔지니어'),
      ]),
      makeTeam(TEAM_RISK, '리스크 관리팀', '독립 거부권 기반 리스크 심사', [
        makeTeamMember(TEAM_RISK, 'part-risk', PROFILE_RISK, '리스크 심사관', '리스크 심사관'),
      ]),
      makeTeam(TEAM_OPS, '운용팀', '실거래 프리플라이트 및 주문 운용', [
        makeTeamMember(TEAM_OPS, 'part-ops', PROFILE_OPS, '실거래 운용자', '실거래 운용자'),
      ]),
      makeTeam(
        TEAM_RETIRED,
        '구 리서치 TF',
        '해체된 과거 리서치 태스크포스',
        [makeTeamMember(TEAM_RETIRED, 'part-retired', PROFILE_RETIRED_MEMBER, '레거시 분석가', '분석가')],
        { state: 'retired' },
      ),
    ],
  };

  return { ledger, profiles };
}

function makeDagRun(dagRunId: DagRunId, overrides: Partial<DagRun> = {}): DagRun {
  return {
    dagRunId, workspaceId: WORKSPACE_ID, title: 'Q4 멀티전략 협업 파이프라인', state: 'ACTIVE',
    maxMembers: 8, maxSpawnDepth: 2, maxTotalTurns: 24, totalTurnsUsed: 6, requiredVerifierQuorum: 1,
    baselineCommitOid: '1'.repeat(40), baselineTreeBlake3Hex: '2'.repeat(64),
    convergedCommitOid: null, convergedTreeBlake3Hex: null, convergedDiffDigestHex: null, settlementRequestId: null,
    revision: parseDagRunRevision(1), createdAtMs: 1_700_000_100_000, updatedAtMs: 1_700_000_200_000,
    replayed: false, organizationId: ORG_ID, teamId: null, ...overrides,
  };
}

function makeDagMember(params: {
  readonly memberId: DagRunMemberId; readonly dagRunId: DagRunId; readonly rosterName: string;
  readonly roleKind: DagRunRoleKind; readonly profileId: ProfileId;
  readonly memberState?: DagRunMember['memberState']; readonly turnsUsed?: number;
  readonly activeSnapshotId?: DagRunMember['activeSnapshotId']; readonly observedModelId?: string | null;
  readonly updatedAtMs?: number;
}): DagRunMember {
  return {
    memberId: params.memberId, dagRunId: params.dagRunId, workspaceId: WORKSPACE_ID,
    rosterName: params.rosterName, roleKind: params.roleKind, parentMemberId: null, spawnDepth: 0,
    workspaceMode: 'INHERIT', worktreePath: null, memberState: params.memberState ?? 'WAITING',
    identity: { profileId: params.profileId, participantId: `participant-${params.rosterName}`, principal: { kind: 'trusted_stdio', id: params.rosterName } },
    committedSeenSeq: parseDagRunEventSeq(0), inflightTargetSeq: parseDagRunEventSeq(0),
    activeSnapshotId: params.activeSnapshotId ?? null, attemptEpoch: 1, turnsUsed: params.turnsUsed ?? 1,
    lastOutputCommitOid: null, lastOutputTreeBlake3Hex: null,
    usageReceipt: params.observedModelId !== undefined
      ? { observedModelId: params.observedModelId, inputTokens: 1200, cachedInputTokens: 200, outputTokens: 450, reasoningTokens: 100, toolCallCount: 2, totalCostUsd: 0.04 }
      : null,
    createdAtMs: 1_700_000_100_000, updatedAtMs: params.updatedAtMs ?? 1_700_000_190_000,
  };
}

function makeEvent(
  dagRunId: DagRunId, seq: number, authorMemberId: DagRunMemberId | null, authorName: string,
  body: string, createdAtMs: number, authorKind: DagRunEvent['authorKind'] = 'MEMBER',
): DagRunEvent {
  return {
    eventId: parseDagRunEventId(`50000000-0000-4000-8000-${String(seq).padStart(12, '0')}`),
    workspaceId: WORKSPACE_ID, dagRunId, seq: parseDagRunEventSeq(seq), authorKind,
    authorMemberId, authorName, authorEpoch: authorKind === 'MEMBER' ? 1 : null, body, createdAtMs,
  };
}

function makeReceipt(params: {
  readonly eventSeq: number; readonly fromNodeId: string; readonly toNodeId: string;
  readonly senderTurnSummary: string; readonly assembledCliPrompt: string;
  readonly sha256: EdgeDispatchedPromptReceipt['dispatchedPromptSha256']; readonly rejectionFeedback?: readonly string[];
}): EdgeDispatchedPromptReceipt {
  return {
    eventSeq: params.eventSeq, fromNodeId: params.fromNodeId, toNodeId: params.toNodeId,
    senderTurnSummary: params.senderTurnSummary,
    structuredHandoffPacket: { writeFiles: [], acceptanceCriteria: [], rejectionFeedback: params.rejectionFeedback ?? [], contextPackIds: [] },
    assembledCliPrompt: params.assembledCliPrompt, dispatchedPromptSha256: params.sha256, roundOrdinal: 1, attemptOrdinal: 1,
  };
}

function makeInspection(
  run: DagRun, members: readonly DagRunMember[], overrides: Partial<DagRunInspection> = {},
): DagRunInspection {
  return { run, members, verificationPanel: null, verdicts: [], acceptanceCriteria: [], ...overrides };
}

function makeMission(
  overrides: Partial<OrganizationMissionSummary> & Pick<OrganizationMissionSummary, 'missionId' | 'purpose' | 'state'>,
): OrganizationMissionSummary {
  return {
    closeReason: null, createdAtMs: 1_700_000_300_000, closedAtMs: null,
    planState: overrides.state === 'OPEN' ? 'STARTED' : 'DECIDED',
    latestDispositionKind: null, meritOutcome: null, ...overrides,
  };
}

function buildLiveFourTeamRunBundle(): InspectedOrganizationRunBundle {
  const mCeo = parseDagRunMemberId('60000000-0000-4000-8000-000000000001');
  const mMacro = parseDagRunMemberId('60000000-0000-4000-8000-000000000002');
  const mStrategy = parseDagRunMemberId('60000000-0000-4000-8000-000000000003');
  const mBacktest = parseDagRunMemberId('60000000-0000-4000-8000-000000000004');
  const mRisk = parseDagRunMemberId('60000000-0000-4000-8000-000000000005');
  const mOps = parseDagRunMemberId('60000000-0000-4000-8000-000000000006');

  const run = makeDagRun(RUN_LIVE_ID, {
    title: '거시 레짐 기반 멀티전략 검증 파이프라인',
    state: 'ACTIVE',
    totalTurnsUsed: 6,
    updatedAtMs: 1_700_000_260_000,
  });

  const members: readonly DagRunMember[] = [
    makeDagMember({ memberId: mCeo, dagRunId: RUN_LIVE_ID, rosterName: 'coordinator', roleKind: 'COORDINATOR', profileId: PROFILE_CEO, turnsUsed: 1 }),
    makeDagMember({ memberId: mMacro, dagRunId: RUN_LIVE_ID, rosterName: 'macro-analyst', roleKind: 'RESEARCHER', profileId: PROFILE_MACRO, turnsUsed: 1 }),
    makeDagMember({ memberId: mStrategy, dagRunId: RUN_LIVE_ID, rosterName: 'strategy-architect', roleKind: 'RESEARCHER', profileId: PROFILE_STRATEGY, turnsUsed: 2 }),
    makeDagMember({ memberId: mBacktest, dagRunId: RUN_LIVE_ID, rosterName: 'quant-backtester', roleKind: 'WORKER', profileId: PROFILE_BACKTEST, turnsUsed: 2 }),
    makeDagMember({ memberId: mRisk, dagRunId: RUN_LIVE_ID, rosterName: 'risk-underwriter', roleKind: 'VERIFIER', profileId: PROFILE_RISK, turnsUsed: 2 }),
    makeDagMember({
      memberId: mOps,
      dagRunId: RUN_LIVE_ID,
      rosterName: 'live-operator',
      roleKind: 'WORKER',
      profileId: PROFILE_OPS,
      memberState: 'WORKING',
      activeSnapshotId: SNAPSHOT_OPS,
      observedModelId: 'gpt-5-codex-2026-12',
      turnsUsed: 1,
    }),
  ];

  const inspection: DagRunInspection = {
    run,
    members,
    verificationPanel: null,
    verdicts: [
      {
        verdictId: parseDagRunVerdictId('70000000-0000-4000-8000-000000000001'),
        requestId: parseRequestId('71000000-0000-4000-8000-000000000001'),
        panelId: parseDagRunPanelId('72000000-0000-4000-8000-000000000001'),
        dagRunId: RUN_LIVE_ID,
        verifierMemberId: mRisk,
        outcome: 'ACCEPTED',
        reviewedDiffDigestHex: 'f'.repeat(64),
        rationale: '비용 2배 스트레스 및 MDD 4.2% 한도 통과 확인',
        recordedAtMs: 1_700_000_255_000,
        replayed: false,
      },
    ],
    acceptanceCriteria: [],
  };

  const events: readonly DagRunEvent[] = [
    makeEvent(RUN_LIVE_ID, 1, mCeo, 'coordinator', '@all 각 팀은 Q4 거시 레짐 분석 및 전략 검증 파이프라인을 개시하세요.', 1_700_000_201_000),
    makeEvent(RUN_LIVE_ID, 2, mStrategy, 'strategy-architect', '@quant-backtester 초안 점검', 1_700_000_210_000),
    makeEvent(RUN_LIVE_ID, 3, mStrategy, 'strategy-architect', '@quant-backtester\n## 최종 전략 명세\n- 진입: 금리 피크아웃 모멘텀\n- 손절: 1.5 ATR', 1_700_000_220_000),
    makeEvent(RUN_LIVE_ID, 4, null, 'strategy-architect', 'System heartbeat', 1_700_000_225_000, 'SYSTEM'),
    makeEvent(RUN_LIVE_ID, 5, mBacktest, 'quant-backtester', '@risk-underwriter 백테스트 완료했습니다. 리스크 심사 요청합니다.', 1_700_000_230_000),
    makeEvent(RUN_LIVE_ID, 6, mRisk, 'risk-underwriter', '@quant-backtester [changes_requested] 수수료 2배 스트레스 재검증이 필요합니다.', 1_700_000_240_000),
    makeEvent(RUN_LIVE_ID, 7, mRisk, 'risk-underwriter', '@live-operator [accepted] 리스크 심사 통과 — 초기 소액 자본 배분 전달', 1_700_000_250_000),
    makeEvent(RUN_LIVE_ID, 8, mOps, 'live-operator', '@coordinator [done] 실거래 프리플라이트 점검 결과 보고', 1_700_000_260_000),
  ];

  const promptReceipts: readonly EdgeDispatchedPromptReceipt[] = [
    // Covers seq=1 -> macro-analyst (리서치팀) so @all does not duplicate 리서치팀 cross-unit dispatch
    makeReceipt({
      eventSeq: 1,
      fromNodeId: 'coordinator',
      toNodeId: 'macro-analyst',
      senderTurnSummary: 'Q4 거시 레짐 분석 지시',
      assembledCliPrompt: 'FULL CLI PROMPT: Q4 macro regime brief',
      sha256: SHA_DISPATCH,
    }),
    // Duplicates seq=3 event from strategy-architect -> quant-backtester (must dedupe!)
    makeReceipt({
      eventSeq: 3,
      fromNodeId: mStrategy,
      toNodeId: 'quant-backtester',
      senderTurnSummary: '최종 전략 명세 전달',
      assembledCliPrompt: 'FULL CLI PROMPT: Strategy spec v2',
      sha256: SHA_HANDOFF,
    }),
    // Duplicates seq=6 rejection from risk-underwriter -> quant-backtester with structured rejectionFeedback
    makeReceipt({
      eventSeq: 6,
      fromNodeId: 'risk-underwriter',
      toNodeId: mBacktest,
      senderTurnSummary: '수수료 2배 스트레스 보완 요청',
      assembledCliPrompt: 'FULL CLI PROMPT: Re-run stress test at 2x cost',
      sha256: SHA_REJECT,
      rejectionFeedback: ['수수료 2배 스트레스 누락'],
    }),
  ];

  return {
    run,
    inspection,
    events,
    promptReceipts,
    liveStreamsByMemberId: new Map([[mOps, 'Checking order book liquidity and kill-switch thresholds...']]),
  };
}

function buildSettledRetiredExchangeBundle(): InspectedOrganizationRunBundle {
  const mRetired = parseDagRunMemberId('61000000-0000-4000-8000-000000000001');
  const mMacro = parseDagRunMemberId('61000000-0000-4000-8000-000000000002');
  const run = makeDagRun(RUN_SETTLED_ID, {
    title: '과거 레거시 리서치 인계 실행',
    state: 'SETTLED',
    totalTurnsUsed: 2,
    createdAtMs: 1_700_000_010_000,
    updatedAtMs: 1_700_000_050_000,
  });
  return {
    run,
    inspection: {
      run,
      members: [
        makeDagMember({ memberId: mRetired, dagRunId: RUN_SETTLED_ID, rosterName: 'legacy-analyst', roleKind: 'RESEARCHER', profileId: PROFILE_RETIRED_MEMBER, memberState: 'STOPPED', turnsUsed: 1 }),
        makeDagMember({ memberId: mMacro, dagRunId: RUN_SETTLED_ID, rosterName: 'macro-analyst', roleKind: 'RESEARCHER', profileId: PROFILE_MACRO, memberState: 'STOPPED', turnsUsed: 1 }),
      ],
      verificationPanel: null,
      verdicts: [],
      acceptanceCriteria: [],
    },
    events: [
      makeEvent(RUN_SETTLED_ID, 1, mRetired, 'legacy-analyst', '@macro-analyst [done] 과거 매크로 데이터셋 인계 완료', 1_700_000_040_000),
    ],
    promptReceipts: [],
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('buildOrganizationLiveProjection', () => {
  it('attributes multi-team CEO + 4-team flows, classifies request vs delivery, and dedupes receipts against events', () => {
    const { ledger, profiles } = buildQuantOrgFixture();
    const liveBundle = buildLiveFourTeamRunBundle();

    const projection = buildOrganizationLiveProjection({
      ledger,
      profiles,
      inspectedRuns: [liveBundle],
    });

    const { collaborationGraph } = projection;
    // Retired team has zero exchanges in this run -> excluded from graph units
    expect(collaborationGraph.units.map((u) => u.unitId)).toEqual([
      ORCHESTRATOR_UNIT_ID,
      TEAM_RESEARCH,
      TEAM_QUANT,
      TEAM_RISK,
      TEAM_OPS,
    ]);

    const edgeById = new Map(collaborationGraph.edges.map((e) => [e.edgeId, e]));

    // CEO -> 리서치팀: seq=1 covered by receipt, @all MUST NOT double-count
    const ceoToResearch = edgeById.get(`${ORCHESTRATOR_UNIT_ID}->${TEAM_RESEARCH}`);
    expect(ceoToResearch).toMatchObject({
      requestCount: 1,
      deliveryCount: 0,
      dominantKind: 'request',
    });
    expect(ceoToResearch?.exchanges[0]?.sha256).toBe(SHA_DISPATCH);

    // CEO -> 퀀트팀 / 리스크 관리팀 / 운용팀 via @all broadcast
    expect(edgeById.get(`${ORCHESTRATOR_UNIT_ID}->${TEAM_QUANT}`)).toMatchObject({ requestCount: 1, deliveryCount: 0, dominantKind: 'request' });
    expect(edgeById.get(`${ORCHESTRATOR_UNIT_ID}->${TEAM_RISK}`)).toMatchObject({ requestCount: 1, deliveryCount: 0, dominantKind: 'request' });
    expect(edgeById.get(`${ORCHESTRATOR_UNIT_ID}->${TEAM_OPS}`)).toMatchObject({ requestCount: 1, deliveryCount: 0, inFlight: true });

    // 리서치팀 -> 퀀트팀: seq=2 (event only) + seq=3 (receipt + event deduped to 1!) = 2 deliveries
    const researchToQuant = edgeById.get(`${TEAM_RESEARCH}->${TEAM_QUANT}`);
    expect(researchToQuant).toMatchObject({
      deliveryCount: 2,
      requestCount: 0,
      dominantKind: 'delivery',
    });
    expect(researchToQuant?.exchanges.find((ex) => ex.seq === 3)?.sha256).toBe(SHA_HANDOFF);

    // 퀀트팀 -> 리스크 관리팀: explicit review/verification ask to VERIFIER -> request
    expect(edgeById.get(`${TEAM_QUANT}->${TEAM_RISK}`)).toMatchObject({
      requestCount: 1,
      deliveryCount: 0,
      dominantKind: 'request',
    });

    // 리스크 관리팀 -> 퀀트팀: verifier rejectionFeedback (deduped receipt + event) -> 1 request
    expect(edgeById.get(`${TEAM_RISK}->${TEAM_QUANT}`)).toMatchObject({
      requestCount: 1,
      deliveryCount: 0,
      dominantKind: 'request',
    });

    // 리스크 관리팀 -> 운용팀: [accepted] handoff to WORKING target -> delivery & inFlight=true
    expect(edgeById.get(`${TEAM_RISK}->${TEAM_OPS}`)).toMatchObject({
      deliveryCount: 1,
      requestCount: 0,
      dominantKind: 'delivery',
      inFlight: true,
    });

    // 운용팀 -> CEO: [done] report -> delivery
    expect(edgeById.get(`${TEAM_OPS}->${ORCHESTRATOR_UNIT_ID}`)).toMatchObject({
      deliveryCount: 1,
      requestCount: 0,
      dominantKind: 'delivery',
    });

    // Top-level round table units expose active leader name + leader model
    const researchUnit = collaborationGraph.units.find((u) => u.unitId === TEAM_RESEARCH);
    expect(researchUnit).toMatchObject({
      hasActiveLeader: true,
      leaderName: '거시경제 분석가',
      leaderModelLabel: 'Hydrogen · extra',
    });

    // Team internalFlow strictly contains ONLY that team's own members (zero ext:* bridge seats or cross-team edges)
    const researchInternal = projection.teamsById.get(TEAM_RESEARCH)?.internalFlow;
    expect(researchInternal?.nodes.map((n) => n.kind)).toEqual(['member', 'member']);
    expect(researchInternal?.nodes.every((n) => !n.nodeId.startsWith('ext:'))).toBe(true);
    expect(researchInternal?.edges).toEqual([]);

    const opsInternal = projection.teamsById.get(TEAM_OPS)?.internalFlow;
    expect(opsInternal?.nodes.map((n) => n.kind)).toEqual(['member']);
    expect(opsInternal?.edges).toEqual([]);

    // Adding an intra-team @mention inside TEAM_RESEARCH surfaces ONLY the intra-team edge while still excluding external units
    const withIntraMention: InspectedOrganizationRunBundle = {
      ...liveBundle,
      events: [
        ...liveBundle.events,
        makeEvent(
          RUN_LIVE_ID,
          9,
          parseDagRunMemberId('60000000-0000-4000-8000-000000000002'),
          'macro-analyst',
          '@strategy-architect 거시 레짐 요약 인계',
          1_700_000_265_000,
        ),
      ],
    };
    const withIntraProjection = buildOrganizationLiveProjection({
      ledger,
      profiles,
      inspectedRuns: [withIntraMention],
    });
    const researchWithIntra = withIntraProjection.teamsById.get(TEAM_RESEARCH)?.internalFlow;
    expect(researchWithIntra?.nodes.every((n) => n.kind === 'member')).toBe(true);
    expect(researchWithIntra?.edges.map((e) => e.edgeId)).toEqual(['member:part-macro->member:part-strategy']);
  });

  it('marks leaderless team units with hasActiveLeader=false and null leader metadata', () => {
    const { ledger, profiles } = buildQuantOrgFixture();
    const forcedLeaderless: NativeOrganizationLedger = {
      ...ledger,
      teams: ledger.teams.map((entry) =>
        entry.team.teamId === TEAM_OPS
          ? {
              ...entry,
              leadership: {
                state: 'LEADERLESS',
                leaderParticipationId: null,
                leaderProfileId: null,
                revision: 1,
                basis: 'CREATED',
                updatedAtMs: 1_700_000_000_000,
              },
            }
          : entry,
      ),
    };

    const projection = buildOrganizationLiveProjection({
      ledger: forcedLeaderless,
      profiles,
      inspectedRuns: [],
    });

    expect(projection.collaborationGraph.units.find((u) => u.unitId === TEAM_OPS)).toMatchObject({
      hasActiveLeader: false,
      leaderName: null,
      leaderModelLabel: null,
    });
    expect(projection.collaborationGraph.units.find((u) => u.unitId === TEAM_RESEARCH)).toMatchObject({
      hasActiveLeader: true,
      leaderName: '거시경제 분석가',
      leaderModelLabel: 'Hydrogen · extra',
    });
  });

  it('projects member deliverables, live stream text, received prompts, verdicts, missions, and runtime model badges', () => {
    const { ledger, profiles } = buildQuantOrgFixture();
    const liveBundle = buildLiveFourTeamRunBundle();
    const missionsByTeamId = new Map<string, readonly OrganizationMissionSummary[]>([[
      TEAM_RESEARCH,
      [
        makeMission({ missionId: 'mission-closed', purpose: '종료된 과거 미션', state: 'CLOSED', closeReason: 'PLAN_DECIDED', createdAtMs: 1_700_000_999_000, closedAtMs: 1_700_000_999_500, latestDispositionKind: 'DECIDED', meritOutcome: 'SELECTED' }),
        makeMission({ missionId: 'mission-open-new', purpose: 'Q4 거시 레짐 알파 가설 검증', state: 'OPEN', createdAtMs: 1_700_000_500_000 }),
      ],
    ]]);

    const { teamsById } = buildOrganizationLiveProjection({
      ledger,
      profiles,
      inspectedRuns: [liveBundle],
      missionsByTeamId,
    });

    const researchTeam = teamsById.get(TEAM_RESEARCH);
    expect(researchTeam?.activeMission).toMatchObject({
      missionId: 'mission-open-new',
      purpose: 'Q4 거시 레짐 알파 가설 검증',
      state: 'OPEN',
    });
expect(researchTeam?.currentTask?.latestEventAtMs).toBe(1_700_000_260_000);
expect(researchTeam?.currentTask?.latestOutcomeAtMs).toBe(1_700_000_255_000);
expect(researchTeam?.currentTask?.waitingReason).toBeNull();
    const strategyMember = researchTeam?.members.find((m) => m.profileId === PROFILE_STRATEGY);
    // Picks latest non-empty MEMBER event (seq=3), ignores SYSTEM seq=4, strips leading @quant-backtester
    expect(strategyMember?.deliverableMarkdown).toBe('## 최종 전략 명세\n- 진입: 금리 피크아웃 모멘텀\n- 손절: 1.5 ATR');
    expect(strategyMember?.outgoingExchanges.some((e) => e.toUnitLabel === '퀀트팀 · 백테스트 엔지니어' && e.toTeamId === TEAM_QUANT)).toBe(true);

    const quantMember = teamsById.get(TEAM_QUANT)?.members.find((m) => m.profileId === PROFILE_BACKTEST);
    const researchPrompt = quantMember?.receivedPrompts.find((p) => p.seq === 3);
    expect(researchPrompt).toMatchObject({
      fromUnitLabel: '리서치팀 · 전략 개발자',
      fromTeamId: TEAM_RESEARCH,
      kind: 'request',
      verifiedReceipt: true,
      sha256: SHA_HANDOFF,
    });
    const rejectionPrompt = quantMember?.receivedPrompts.find((p) => p.seq === 6);
    expect(rejectionPrompt).toMatchObject({
      fromUnitLabel: '리스크 관리팀 · 리스크 심사관',
      fromTeamId: TEAM_RISK,
      kind: 'feedback',
      verifiedReceipt: true,
    });

    const riskMember = teamsById.get(TEAM_RISK)?.members.find((m) => m.profileId === PROFILE_RISK);
    expect(riskMember?.verdictOutcome).toBe('ACCEPTED');
    expect(riskMember?.verdictRationale).toContain('MDD 4.2%');

    const opsTeam = teamsById.get(TEAM_OPS);
    expect(opsTeam?.status).toBe('working');
    expect(opsTeam?.workingCount).toBe(1);
    const opsMember = opsTeam?.members.find((m) => m.profileId === PROFILE_OPS);
    expect(opsMember).toMatchObject({
      status: 'working',
      liveStreamText: 'Checking order book liquidity and kill-switch thresholds...',
    });
    expect(opsMember?.modelBadge.verifiedRuntimeModel).toBe('gpt-5-codex-2026-12');
    expect(opsMember?.modelBadge.compactLabel).toBe('Codex · gpt-5-codex · medium');
  });

  it('reports owner-review waiting state without inventing a reason when Orchestration omits one', () => {
    const { ledger, profiles } = buildQuantOrgFixture();
    const bundle = buildLiveFourTeamRunBundle();
    if (bundle.inspection === null) throw new Error('Test bundle requires a run inspection');
    const reviewRun = makeDagRun(RUN_LIVE_ID, { state: 'HUMAN_REVIEW', teamId: TEAM_RESEARCH });
    const reviewBundle: InspectedOrganizationRunBundle = {
      ...bundle,
      run: reviewRun,
      inspection: {
        ...bundle.inspection,
        run: reviewRun,
        driverStatus: 'PAUSED',
        activeEscalation: null,
      },
    };
    const projection = buildOrganizationLiveProjection({
      ledger,
      profiles,
      inspectedRuns: [reviewBundle],
    });

    expect(projection.teamsById.get(TEAM_RESEARCH)?.currentTask?.waitingReason).toEqual({
      kind: 'human_review',
      detail: null,
    });
  });

  it('filters collaborationGraph by selectedRunId, excludes foreign org runs, and keeps team-leader coordinator attributed to team', () => {
    const { ledger, profiles } = buildQuantOrgFixture();
    const liveBundle = buildLiveFourTeamRunBundle();
    const settledBundle = buildSettledRetiredExchangeBundle();

    const foreignRun = makeDagRun(RUN_FOREIGN_ID, { organizationId: OTHER_ORG_ID, title: 'Foreign org run' });
    const foreignBundle: InspectedOrganizationRunBundle = {
      run: foreignRun,
      inspection: { run: foreignRun, members: [], verificationPanel: null, verdicts: [], acceptanceCriteria: [] },
      events: [],
      promptReceipts: [],
    };

    // Single-team run where team leader acts as COORDINATOR and an unmapped worker joins run.teamId
    const mTeamLeader = parseDagRunMemberId('62000000-0000-4000-8000-000000000001');
    const mUnmapped = parseDagRunMemberId('62000000-0000-4000-8000-000000000002');
    const singleTeamRun = makeDagRun(RUN_SINGLE_TEAM_ID, {
      title: '리서치팀 단독 실행',
      state: 'SETTLED',
      teamId: TEAM_RESEARCH,
      updatedAtMs: 1_700_000_020_000,
    });
    const singleTeamBundle: InspectedOrganizationRunBundle = {
      run: singleTeamRun,
      inspection: {
        run: singleTeamRun,
        members: [
          makeDagMember({ memberId: mTeamLeader, dagRunId: RUN_SINGLE_TEAM_ID, rosterName: 'macro-lead', roleKind: 'COORDINATOR', profileId: PROFILE_MACRO, memberState: 'STOPPED' }),
          makeDagMember({ memberId: mUnmapped, dagRunId: RUN_SINGLE_TEAM_ID, rosterName: 'helper-worker', roleKind: 'WORKER', profileId: PROFILE_UNMAPPED, memberState: 'STOPPED' }),
        ],
        verificationPanel: null,
        verdicts: [],
        acceptanceCriteria: [],
      },
      events: [
        makeEvent(RUN_SINGLE_TEAM_ID, 1, mTeamLeader, 'macro-lead', '@helper-worker 팀 내부 보조 조사 수행', 1_700_000_015_000),
      ],
      promptReceipts: [],
    };

    // Multi-run aggregation (selectedRunId = null)
    const multiRun = buildOrganizationLiveProjection({
      ledger,
      profiles,
      inspectedRuns: [liveBundle, settledBundle, foreignBundle, singleTeamBundle],
      selectedRunId: null,
    });
    expect(multiRun.collaborationGraph.availableRuns.map((r) => r.dagRunId)).toEqual([
      RUN_LIVE_ID,
      RUN_SETTLED_ID,
      RUN_SINGLE_TEAM_ID,
    ]);
    // Retired team is included when it has recorded cross-unit exchanges in aggregated runs
    expect(multiRun.collaborationGraph.units.some((u) => u.unitId === TEAM_RETIRED)).toBe(true);
    // Intra-team exchange between team leader COORDINATOR and unmapped worker in TEAM_RESEARCH must NOT become a cross-unit orchestrator edge
    expect(
      multiRun.collaborationGraph.exchanges.some((ex) => ex.dagRunId === RUN_SINGLE_TEAM_ID),
    ).toBe(false);

    // Filtered to RUN_SETTLED_ID: graph shows only settled run exchanges; TEAM_RESEARCH prioritizes RUN_SETTLED_ID while TEAM_OPS falls back to RUN_LIVE_ID
    const filtered = buildOrganizationLiveProjection({
      ledger,
      profiles,
      inspectedRuns: [liveBundle, settledBundle, foreignBundle],
      selectedRunId: RUN_SETTLED_ID,
    });
    expect(filtered.collaborationGraph.selectedRunId).toBe(RUN_SETTLED_ID);
    expect(filtered.collaborationGraph.exchanges).toHaveLength(1);
    expect(filtered.collaborationGraph.exchanges[0]?.fromUnitId).toBe(TEAM_RETIRED);
    expect(filtered.collaborationGraph.exchanges[0]?.toUnitId).toBe(TEAM_RESEARCH);
    expect(filtered.teamsById.get(TEAM_RESEARCH)?.currentTask?.dagRunId).toBe(RUN_SETTLED_ID);
    expect(filtered.teamsById.get(TEAM_OPS)?.currentTask?.dagRunId).toBe(RUN_LIVE_ID);
  });

  it('formats human-friendly shortDisplayLabel while keeping compactLabel and shortModelLabel intact', () => {
    const cases: readonly (readonly ['claude' | 'agy' | 'codex', string, string, string, string, string])[] = [
      ['claude', 'claude-fable-5-2', 'high', 'Fable 5.2 · high', 'Claude · claude-fable-5-2 · high', 'claude-fable-5-2 · high'],
      ['claude', 'claude-opus-5-6', 'xhigh', 'Opus 5.6 · xhigh', 'Claude · claude-opus-5-6 · xhigh', 'claude-opus-5-6 · xhigh'],
      ['claude', 'claude-opus-5-5', 'high', 'Opus 5.5 · high', 'Claude · claude-opus-5-5 · high', 'claude-opus-5-5 · high'],
      ['claude', 'claude-sonnet-5-6', 'max', 'Sonnet 5.6 · max', 'Claude · claude-sonnet-5-6 · max', 'claude-sonnet-5-6 · max'],
      ['claude', 'claude-sonnet-5-5', 'medium', 'Sonnet 5.5 · medium', 'Claude · claude-sonnet-5-5 · medium', 'claude-sonnet-5-5 · medium'],
      ['claude', 'claude-haiku-5-5', '', 'Haiku 5.5', 'Claude · claude-haiku-5-5', 'claude-haiku-5-5'],
      ['agy', 'gemini-4-neon', 'high', 'Neon · high', 'AGY · gemini-4-neon · high', 'gemini-4-neon · high'],
      ['agy', 'gemini-4-hydrogen', 'extra', 'Hydrogen · extra', 'AGY · gemini-4-hydrogen · extra', 'gemini-4-hydrogen · extra'],
      ['agy', 'gemini-4-carbon', 'high', 'Carbon · high', 'AGY · gemini-4-carbon · high', 'gemini-4-carbon · high'],
      ['agy', 'gemini-helium', 'extra', 'Helium · extra', 'AGY · gemini-helium · extra', 'gemini-helium · extra'],
      ['agy', 'gemini-4-argon', 'low', 'Argon · low', 'AGY · gemini-4-argon · low', 'gemini-4-argon · low'],
      ['agy', 'agy/gemini-2.5-pro', 'high', '2.5-pro · high', 'AGY · agy/gemini-2.5-pro · high', 'agy/gemini-2.5-pro · high'],
      ['claude', 'claude/claude-3-7-sonnet', 'medium', '3-7-sonnet · medium', 'Claude · claude/claude-3-7-sonnet · medium', 'claude/claude-3-7-sonnet · medium'],
    ];

    for (const [engine, model, reasoning, expectedShort, expectedCompact, expectedRawShort] of cases) {
      const badge = resolveProfileModelBadge(makeProfile(PROFILE_CEO, 'Test Agent', engine, model, reasoning));
      expect(badge.shortDisplayLabel).toBe(expectedShort);
      expect(badge.compactLabel).toBe(expectedCompact);
      expect(badge.shortModelLabel).toBe(expectedRawShort);
    }

    expect(resolveProfileModelBadge(makeProfile(PROFILE_CEO, 'No Model', 'claude', '', '')).shortDisplayLabel).toBe('Claude');
    expect(resolveProfileModelBadge(undefined).shortDisplayLabel).toBe('—');

    const { ledger, profiles } = buildQuantOrgFixture();
    const proj = buildOrganizationLiveProjection({ ledger, profiles, inspectedRuns: [] });
    const orchNode = proj.collaborationGraph.units.find((u) => u.unitId === ORCHESTRATOR_UNIT_ID);
    expect(orchNode?.modelLabel).toBe('Opus 5.5 · high');
  });

  it('attributes SYSTEM-relayed Coordinator dispatches, Verifier replan requests, and formal DagRunVerdicts without duplicating direct verifier reports', () => {
    const { ledger, profiles } = buildQuantOrgFixture();
    const runId = parseDagRunId('30000000-0000-4000-8000-000000000021');
    const mCeo = parseDagRunMemberId('63000000-0000-4000-8000-000000000001');
    const mWorker1 = parseDagRunMemberId('63000000-0000-4000-8000-000000000002');
    const mWorker2 = parseDagRunMemberId('63000000-0000-4000-8000-000000000003');
    const mVerifier = parseDagRunMemberId('63000000-0000-4000-8000-000000000004');

    const run = makeDagRun(runId, {
      title: 'MANUAL_ROSTER SYSTEM 중계 검증 런',
      state: 'SETTLED',
      updatedAtMs: 1_700_000_500_000,
    });
    const members: readonly DagRunMember[] = [
      makeDagMember({ memberId: mCeo, dagRunId: runId, rosterName: 'coordinator', roleKind: 'COORDINATOR', profileId: PROFILE_CEO, memberState: 'STOPPED' }),
      makeDagMember({ memberId: mWorker1, dagRunId: runId, rosterName: 'worker-1', roleKind: 'WORKER', profileId: PROFILE_MACRO, memberState: 'STOPPED' }),
      makeDagMember({ memberId: mWorker2, dagRunId: runId, rosterName: 'worker-2', roleKind: 'WORKER', profileId: PROFILE_BACKTEST, memberState: 'STOPPED' }),
      makeDagMember({ memberId: mVerifier, dagRunId: runId, rosterName: 'verifier-1', roleKind: 'VERIFIER', profileId: PROFILE_RISK, memberState: 'STOPPED' }),
    ];

    const events: readonly DagRunEvent[] = [
      makeEvent(runId, 1, null, 'System', '@coordinator\nRun initialized. Flow: @coordinator -> @worker-1 -> @worker-2 -> @verifier-1', 1_700_000_401_000, 'SYSTEM'),
      makeEvent(runId, 2, null, 'System', '@worker-1\n거시 레짐 가설을 수립하고 `@worker-2` 에 인계하세요. 흐름: @worker-1 -> @worker-2 -> @verifier-1', 1_700_000_402_000, 'SYSTEM'),
      makeEvent(runId, 3, null, 'System', '@verifier-1\n독립 리스크 심사를 준비하세요. 대상: @worker-1, @worker-2', 1_700_000_403_000, 'SYSTEM'),
      makeEvent(runId, 4, null, 'System', 'Wave 1 replan #1: @worker-1 @worker-2 비용 2배 스트레스 보완 재실행', 1_700_000_410_000, 'SYSTEM'),
      makeEvent(runId, 5, mWorker1, 'worker-1', '### 거시 레짐 진단\n- **@worker-2 인계:** 동결 파라미터 전달 완료 (contact ops@example.com)', 1_700_000_420_000, 'MEMBER'),
    ];
    const promptReceipts: readonly EdgeDispatchedPromptReceipt[] = [
      makeReceipt({
        eventSeq: 1,
        fromNodeId: 'System',
        toNodeId: 'coordinator',
        senderTurnSummary: '@coordinator\nBootstrap coordinator',
        assembledCliPrompt: '@coordinator Run initialized',
        sha256: SHA_DISPATCH,
      }),
      makeReceipt({
        eventSeq: 2,
        fromNodeId: 'System',
        toNodeId: 'worker-1',
        senderTurnSummary: '@worker-1\n거시 레짐 가설 수립 지시',
        assembledCliPrompt: 'FULL PROMPT: @worker-1 거시 레짐 가설 수립',
        sha256: SHA_HANDOFF,
      }),
      makeReceipt({
        eventSeq: 4,
        fromNodeId: 'System',
        toNodeId: 'worker-1',
        senderTurnSummary: 'Wave 1 replan #1: 비용 민감도 재검증 요청',
        assembledCliPrompt: 'Wave 1 replan #1: @worker-1 비용 2배 스트레스 보완',
        sha256: SHA_REJECT,
      }),
    ];

    const baseVerdict = {
      verdictId: parseDagRunVerdictId('70000000-0000-4000-8000-000000000021'),
      requestId: parseRequestId('71000000-0000-4000-8000-000000000021'),
      panelId: parseDagRunPanelId('72000000-0000-4000-8000-000000000021'),
      dagRunId: runId,
      verifierMemberId: mVerifier,
      outcome: 'ACCEPTED' as const,
      reviewedDiffDigestHex: 'e'.repeat(64),
      rationale: '전 팀 백테스트 및 꼬리 위험 한도 통과 확인',
      recordedAtMs: 1_700_000_490_000,
      replayed: false,
    };
    const baseInspection = makeInspection(run, members, { driverStatus: 'IDLE', verdicts: [baseVerdict] });
    const verdictBundle: InspectedOrganizationRunBundle = {
      run,
      inspection: baseInspection,
      events,
      promptReceipts,
    };

    const proj = buildOrganizationLiveProjection({ ledger, profiles, inspectedRuns: [verdictBundle] });
    const edgeById = new Map(proj.collaborationGraph.edges.map((e) => [e.edgeId, e]));

    // SYSTEM bootstrap to @worker-1 (receipt + event deduped to 1) & @verifier-1 (event-only) -> CEO [요청] Team
    // Context mentions inside SYSTEM bootstrap bodies (e.g. @worker-2 inside seq=1/2/3) must NOT spawn spurious dispatches
    expect(edgeById.get(`${ORCHESTRATOR_UNIT_ID}->${TEAM_RESEARCH}`)).toMatchObject({
      requestCount: 1,
      deliveryCount: 0,
      dominantKind: 'request',
      latestSummary: '거시 레짐 가설 수립 지시',
    });
    expect(edgeById.get(`${ORCHESTRATOR_UNIT_ID}->${TEAM_RISK}`)).toMatchObject({
      requestCount: 1,
      deliveryCount: 0,
      dominantKind: 'request',
    });
    expect(edgeById.has(`${ORCHESTRATOR_UNIT_ID}->${TEAM_QUANT}`)).toBe(false);
    // Markdown-bolded **@worker-2** in MEMBER deliverable creates 리서치팀 -> 퀀트팀 delivery
    expect(edgeById.get(`${TEAM_RESEARCH}->${TEAM_QUANT}`)).toMatchObject({
      deliveryCount: 1,
      requestCount: 0,
      dominantKind: 'delivery',
    });
    // Bootstrap to @coordinator must NOT emit self-edge
    expect(edgeById.has(`${ORCHESTRATOR_UNIT_ID}->${ORCHESTRATOR_UNIT_ID}`)).toBe(false);

    // Wave 1 replan #1 from System -> Verifier Team [요청] Worker Teams (both receipt-covered worker-1 & event-only worker-2)
    expect(edgeById.get(`${TEAM_RISK}->${TEAM_RESEARCH}`)).toMatchObject({
      requestCount: 1,
      deliveryCount: 0,
      dominantKind: 'request',
    });
    expect(edgeById.get(`${TEAM_RISK}->${TEAM_QUANT}`)).toMatchObject({
      requestCount: 1,
      deliveryCount: 0,
      dominantKind: 'request',
    });
    const worker1Prompts = proj.teamsById
      .get(TEAM_RESEARCH)
      ?.members.find((m) => m.profileId === PROFILE_MACRO)?.receivedPrompts;
    expect(worker1Prompts?.find((p) => p.seq === 2)?.fromUnitLabel).toBe('Team-Orchestrator');
    expect(worker1Prompts?.find((p) => p.seq === 4)).toMatchObject({
      fromUnitLabel: '리스크 관리팀 · 리스크 심사관',
      kind: 'feedback',
    });

    // Formal ACCEPTED DagRunVerdict without explicit @coordinator event -> Verifier Team [전달] CEO
    expect(edgeById.get(`${TEAM_RISK}->${ORCHESTRATOR_UNIT_ID}`)).toMatchObject({
      deliveryCount: 1,
      requestCount: 0,
      dominantKind: 'delivery',
      latestSummary: '전 팀 백테스트 및 꼬리 위험 한도 통과 확인',
    });

    // Formal NEEDS_CHANGES verdict maps to 'request'
    const rejectedBundle: InspectedOrganizationRunBundle = {
      ...verdictBundle,
      inspection: {
        ...baseInspection,
        verdicts: [
          {
            ...baseVerdict,
            verdictId: parseDagRunVerdictId('70000000-0000-4000-8000-000000000022'),
            outcome: 'NEEDS_CHANGES',
            rationale: '',
          },
        ],
      },
    };
    const rejectedProj = buildOrganizationLiveProjection({ ledger, profiles, inspectedRuns: [rejectedBundle] });
    expect(
      rejectedProj.collaborationGraph.edges.find((e) => e.edgeId === `${TEAM_RISK}->${ORCHESTRATOR_UNIT_ID}`),
    ).toMatchObject({
      requestCount: 1,
      deliveryCount: 0,
      dominantKind: 'request',
      latestSummary: 'NEEDS_CHANGES',
    });

    // When verifier ALREADY posted a direct @coordinator event, formal verdict must NOT duplicate the edge
    const directReportBundle: InspectedOrganizationRunBundle = {
      ...verdictBundle,
      events: [
        ...events,
        makeEvent(runId, 6, mVerifier, 'verifier-1', '@coordinator [accepted] 최종 승인 보고', 1_700_000_485_000),
      ],
    };
    const directProj = buildOrganizationLiveProjection({ ledger, profiles, inspectedRuns: [directReportBundle] });
    expect(
      directProj.collaborationGraph.edges.find((e) => e.edgeId === `${TEAM_RISK}->${ORCHESTRATOR_UNIT_ID}`),
    ).toMatchObject({
      deliveryCount: 1,
      requestCount: 0,
    });
  });

  it('prevents idle CANDIDATE_READY from overriding newer SETTLED runs, clears stale WAKE_QUEUED, and prefers substantive non-blocked deliverables', () => {
    const { ledger, profiles } = buildQuantOrgFixture();
    const staleCandidateId = parseDagRunId('30000000-0000-4000-8000-000000000031');
    const newerSettledId = parseDagRunId('30000000-0000-4000-8000-000000000032');

    expect(isDagRunOpenState('CANDIDATE_READY')).toBe(false);
    expect(isDagRunOpenState('HUMAN_REVIEW')).toBe(true);

    const staleMember = makeDagMember({
      memberId: parseDagRunMemberId('64000000-0000-4000-8000-000000000001'),
      dagRunId: staleCandidateId,
      rosterName: 'worker-1',
      roleKind: 'WORKER',
      profileId: PROFILE_MACRO,
      memberState: 'WAKE_QUEUED',
      turnsUsed: 1,
    });
    expect(mapMemberLiveStatus(staleMember, 'CANDIDATE_READY', 'IDLE')).toBe('idle');
    expect(mapMemberLiveStatus(staleMember, 'SETTLED', 'IDLE')).toBe('idle');
    expect(mapMemberLiveStatus(staleMember, 'ABORTED', 'IDLE')).toBe('idle');
    expect(mapMemberLiveStatus(staleMember, 'ACTIVE', 'RUNNING')).toBe('queued');

    const staleRun = makeDagRun(staleCandidateId, {
      title: '이전 유휴 CANDIDATE_READY 런',
      state: 'CANDIDATE_READY',
      updatedAtMs: 1_700_000_300_000,
    });
    const staleBundle: InspectedOrganizationRunBundle = {
      run: staleRun,
      inspection: makeInspection(staleRun, [staleMember], { driverStatus: 'IDLE' }),
      events: [],
      promptReceipts: [],
    };

    const mMacro = parseDagRunMemberId('64000000-0000-4000-8000-000000000002');
    const mStrategy = parseDagRunMemberId('64000000-0000-4000-8000-000000000003');
    const settledRun = makeDagRun(newerSettledId, {
      title: '최신 완료 SETTLED 런',
      state: 'SETTLED',
      updatedAtMs: 1_700_000_600_000,
    });
    const substantiveMarkdown =
      '### [리서치팀] 거시 유동성 레짐 진단\n- 실질금리 피크아웃 구간에서 비동조 모멘텀 알파 우위 확인\n- 반증 기준: 20일 변동성 레짐 2σ 초과 시 포지션 즉시 축소';
    const settledBundle: InspectedOrganizationRunBundle = {
      run: settledRun,
      inspection: makeInspection(settledRun, [
        makeDagMember({ memberId: mMacro, dagRunId: newerSettledId, rosterName: 'worker-1', roleKind: 'WORKER', profileId: PROFILE_MACRO, memberState: 'STOPPED', turnsUsed: 2 }),
        makeDagMember({ memberId: mStrategy, dagRunId: newerSettledId, rosterName: 'worker-2', roleKind: 'WORKER', profileId: PROFILE_STRATEGY, memberState: 'WAKE_QUEUED', turnsUsed: 2 }),
      ], { driverStatus: 'IDLE' }),
      events: [
        makeEvent(newerSettledId, 1, mMacro, 'worker-1', `@worker-2\n${substantiveMarkdown}`, 1_700_000_510_000),
        makeEvent(newerSettledId, 2, mMacro, 'worker-1', '### Status: BLOCKED\nRead-only permissions prevent writing files in replan round.', 1_700_000_520_000),
        makeEvent(newerSettledId, 3, mStrategy, 'worker-2', `@worker-1\n${substantiveMarkdown} (전략 보완본)`, 1_700_000_530_000),
        makeEvent(newerSettledId, 4, mStrategy, 'worker-2', "I haven't made any changes because workspace write is disabled.", 1_700_000_540_000),
      ],
      promptReceipts: [],
    };

    const proj = buildOrganizationLiveProjection({
      ledger,
      profiles,
      inspectedRuns: [staleBundle, settledBundle],
    });
    const researchTeam = proj.teamsById.get(TEAM_RESEARCH);
    // Newer SETTLED run wins over older idle CANDIDATE_READY run
    expect(researchTeam?.currentTask?.dagRunId).toBe(newerSettledId);
    expect(researchTeam?.workingCount).toBe(0);
    // Stale WAKE_QUEUED on SETTLED run maps to 'idle', never 'queued'
    expect(researchTeam?.members.find((m) => m.profileId === PROFILE_STRATEGY)?.status).toBe('idle');
    // Both blocked replan endings fall back to the latest substantive (>80 chars) Markdown deliverable
    expect(researchTeam?.members.find((m) => m.profileId === PROFILE_MACRO)?.deliverableMarkdown).toBe(substantiveMarkdown);
    expect(researchTeam?.members.find((m) => m.profileId === PROFILE_STRATEGY)?.deliverableMarkdown).toBe(
      `${substantiveMarkdown} (전략 보완본)`,
    );

    // Even when explicitly viewing the idle CANDIDATE_READY run, it is not live and WAKE_QUEUED is idle
    const staleSelected = buildOrganizationLiveProjection({
      ledger,
      profiles,
      inspectedRuns: [staleBundle, settledBundle],
      selectedRunId: staleCandidateId,
    });
    const staleTeam = staleSelected.teamsById.get(TEAM_RESEARCH);
    expect(staleTeam?.currentTask?.isLive).toBe(false);
    expect(staleTeam?.workingCount).toBe(0);
    expect(staleTeam?.members.find((m) => m.profileId === PROFILE_MACRO)?.status).toBe('idle');
  });
});

describe('useOrganizationLiveActivity', () => {
  it('gracefully no-ops with zero requests when client is omitted or offline', () => {
    const { ledger, profiles } = buildQuantOrgFixture();
    const listDagRuns = vi.fn<OrganizationLiveClient['listDagRuns']>();
    const client: OrganizationLiveClient = createOrganizationLiveClientStub({
      listDagRuns,
      inspectDagRun: vi.fn<OrganizationLiveClient['inspectDagRun']>(),
      listDagRunEvents: vi.fn<OrganizationLiveClient['listDagRunEvents']>(),
    });

    const noClient = renderHook(() =>
      useOrganizationLiveActivity({ workspaceId: WORKSPACE_ID, ledger, profiles }),
    );
    expect(noClient.result.current.loading).toBe(false);
    expect(noClient.result.current.hasLiveRun).toBe(false);
    expect(noClient.result.current.teamsById.size).toBe(5);
    expect(noClient.result.current.collaborationGraph.exchanges).toHaveLength(0);

    const offline = renderHook(() =>
      useOrganizationLiveActivity({ client, workspaceId: WORKSPACE_ID, ledger, profiles, online: false }),
    );
    expect(offline.result.current.loading).toBe(false);
    expect(listDagRuns).not.toHaveBeenCalled();
  });

  it('reads live snapshot stream for WORKING members, polls only while a live run is active, and aborts on unmount', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { ledger, profiles } = buildQuantOrgFixture();
    const liveBundle = buildLiveFourTeamRunBundle();
    const inspection = liveBundle.inspection;
    if (inspection === null) throw new Error('expected inspection fixture');

    const capturedSignals: AbortSignal[] = [];
    const listDagRuns = vi.fn<OrganizationLiveClient['listDagRuns']>((_ws, _limit, signal) => {
      if (signal !== undefined) capturedSignals.push(signal);
      return Promise.resolve([liveBundle.run]);
    });
    const inspectDagRun = vi.fn<OrganizationLiveClient['inspectDagRun']>(() => Promise.resolve(inspection));
    const listDagRunEvents = vi.fn<OrganizationLiveClient['listDagRunEvents']>(() =>
      Promise.resolve({ events: liveBundle.events, nextAfterSeq: null, hasMore: false }),
    );
    const getDagRunConvergence = vi.fn<NonNullable<OrganizationLiveClient['getDagRunConvergence']>>(() =>
      Promise.resolve({
        workspaceId: WORKSPACE_ID,
        dagRunId: RUN_LIVE_ID,
        convergenceLoop: null,
        rounds: [],
        promptReceipts: liveBundle.promptReceipts,
      }),
    );
    const streamSnapshotOutput = vi.fn<NonNullable<OrganizationLiveClient['streamSnapshotOutput']>>(
      async function* (): AsyncGenerator<OutputStreamFrame> {
        await Promise.resolve();
        yield {
          type: 'snapshot_prefix',
          payload: {
            snapshotId: SNAPSHOT_OPS,
            workspaceId: WORKSPACE_ID,
            offset: 42,
            text: 'Streaming live preflight balance check...',
            status: 'SPAWNED',
          },
        };
      },
    );

    const client: OrganizationLiveClient = createOrganizationLiveClientStub({
      listDagRuns,
      inspectDagRun,
      listDagRunEvents,
      getDagRunConvergence,
      streamSnapshotOutput,
    });

    const { result, unmount } = renderHook(() =>
      useOrganizationLiveActivity({ client, workspaceId: WORKSPACE_ID, ledger, profiles }),
    );

    await waitFor(() => {
      expect(result.current.hasLiveRun).toBe(true);
    });
    const opsMember = result.current.teamsById.get(TEAM_OPS)?.members.find((m) => m.profileId === PROFILE_OPS);
    expect(opsMember?.activeSnapshotId).toBe(SNAPSHOT_OPS);
    expect(opsMember?.latestSnapshotId).toBe(SNAPSHOT_OPS);
    expect(opsMember?.workspaceId).toBe(WORKSPACE_ID);
    expect(opsMember?.snapshotFilter).not.toBeNull();
    // Live stream consumption is owned by StreamBufferStore, never abort-polled inside useOrganizationLiveActivity.
    expect(streamSnapshotOutput).not.toHaveBeenCalled();
    expect(listDagRuns).toHaveBeenCalledTimes(1);

    // Advances 2_000ms -> triggers automatic live poll
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_050);
    });
    await waitFor(() => {
      expect(listDagRuns).toHaveBeenCalledTimes(2);
    });

    // Unmount aborts controller cleanly and stops further polling
    unmount();
    expect(capturedSignals.every((sig) => sig.aborted)).toBe(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_000);
    });
    expect(listDagRuns).toHaveBeenCalledTimes(2);
  });

  it('stays idle without polling when runs are terminal, refreshes on realtimeTick, and loads active team missions', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { ledger, profiles } = buildQuantOrgFixture();
    const settledBundle = buildSettledRetiredExchangeBundle();
    const settledInspection = settledBundle.inspection;
    if (settledInspection === null) throw new Error('expected settled inspection fixture');

    const listDagRuns = vi.fn<OrganizationLiveClient['listDagRuns']>(() => Promise.resolve([settledBundle.run]));
    const inspectDagRun = vi.fn<OrganizationLiveClient['inspectDagRun']>(() => Promise.resolve(settledInspection));
    const listDagRunEvents = vi.fn<OrganizationLiveClient['listDagRunEvents']>(() =>
      Promise.resolve({ events: settledBundle.events, nextAfterSeq: null, hasMore: false }),
    );
    const listOrganizationMissions = vi.fn((_orgId: string, teamId: string) =>
      Promise.resolve({
        teamId,
        leadership: { state: 'LEADERLESS' as const, leaderParticipationId: null, leaderProfileId: null, revision: 1, basis: 'CREATED' as const, updatedAtMs: 1_700_000_000_000 },
        missions: teamId === TEAM_RESEARCH
          ? [makeMission({ missionId: 'mission-research-live', purpose: '거시 레짐 모니터링', state: 'OPEN' })]
          : [],
      }),
    );

    const client: OrganizationLiveClient = createOrganizationLiveClientStub({
      listDagRuns,
      inspectDagRun,
      listDagRunEvents,
    });
    const missionsAccess = {
      reader: {
        listOrganizationMissions,
        getOrganizationMission: vi.fn(),
      },
    };

    const { result, rerender, unmount } = renderHook(
      ({ realtimeTick }: { readonly realtimeTick: number }) =>
        useOrganizationLiveActivity({
          client,
          workspaceId: WORKSPACE_ID,
          ledger,
          profiles,
          missionsAccess,
          realtimeTick,
        }),
      { initialProps: { realtimeTick: 0 } },
    );

    await waitFor(() => {
      expect(result.current.lastSyncedAtMs).not.toBeNull();
    });
    expect(result.current.hasLiveRun).toBe(false);
    expect(result.current.teamsById.get(TEAM_RESEARCH)?.activeMission?.missionId).toBe('mission-research-live');
    // Only the 4 active teams are queried for missions (retired team skipped)
    expect(listOrganizationMissions).toHaveBeenCalledTimes(4);
    expect(listOrganizationMissions.mock.calls.map((call) => call[1])).not.toContain(TEAM_RETIRED);

    // No automatic polling when all runs are settled
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_500);
    });
    expect(listDagRuns).toHaveBeenCalledTimes(1);

    // Bumping realtimeTick triggers an explicit re-fetch
    rerender({ realtimeTick: 1 });
    await waitFor(() => {
      expect(listDagRuns).toHaveBeenCalledTimes(2);
    });
    unmount();
  });
});

describe('organizationCollaborationGeometry (Round-Table circular seats & curved chords)', () => {
  const stubT = ((key: string, opts?: Readonly<Record<string, number>>) => {
    const count = typeof opts?.count === 'number' ? opts.count : 0;
    if (key === 'organization.collab.kindAccepted') return '승인';
    if (key === 'organization.collab.edgeSummaryDelivery') return `전달 ${String(count)}건`;
    if (key === 'organization.collab.edgeSummaryRequest') return `요청 ${String(count)}건`;
    return key;
  }) as unknown as TFunction;

  const makeUnit = (unitId: string, kind: 'orchestrator' | 'team', displayName: string): CollaborationUnitNode => ({
    unitId, kind, teamId: kind === 'team' ? unitId : null, displayName, subtitle: '',
    modelLabel: 'Claude ×1 · AGY ×2', status: 'completed', workingCount: 0, memberCount: 3,
  });

  const makeEdge = (
    fromUnitId: string, toUnitId: string, dominantKind: 'delivery' | 'request', seq: number, summary: string,
  ): CollaborationDirectedEdge => ({
    edgeId: `${fromUnitId}->${toUnitId}`, fromUnitId, toUnitId,
    deliveryCount: dominantKind === 'delivery' ? 1 : 0, requestCount: dominantKind === 'request' ? 1 : 0,
    dominantKind, latestSummary: summary, inFlight: false, latestTimestampMs: 1_700_000_000_000 + seq * 1000,
    exchanges: [{
      id: `ex-${String(seq)}`, dagRunId: 'run-1', runTitle: 'Run 1', seq, kind: dominantKind,
      fromUnitId, fromUnitName: fromUnitId, fromMemberName: fromUnitId,
      toUnitId, toUnitName: toUnitId, toMemberName: toUnitId, toTeamId: toUnitId, toProfileId: null,
      summary, promptPreview: summary, fullPromptText: summary, verifiedReceipt: false, sha256: null, inFlight: false, timestampMs: 1_700_000_000_000 + seq * 1000,
    }],
  });

  const requireGeo = (geoMap: ReadonlyMap<string, EdgeCurveGeometry>, edgeId: string): EdgeCurveGeometry => {
    const found = geoMap.get(edgeId);
    if (found === undefined) throw new Error(`Missing geometry for ${edgeId}`);
    return found;
  };

  it('places Orchestrator at 12 o’clock, keeps seats non-overlapping, separates bidirectional chords, and strips noise tags', () => {
    const units = [
      makeUnit('orch', 'orchestrator', 'Team-Orchestrator'),
      makeUnit('research', 'team', '리서치팀'),
      makeUnit('quant', 'team', '퀀트팀'),
      makeUnit('ops', 'team', '운용팀'),
      makeUnit('risk', 'team', '리스크 관리팀'),
    ];
    const edges = [
      makeEdge('orch', 'research', 'request', 1, '3개 팀 병렬 배정'),
      makeEdge('research', 'quant', 'delivery', 2, '사전 동결 가설 반증 기준 인계'),
      makeEdge('quant', 'research', 'request', 3, '슬리피지 파라미터 재확인 요청'),
      makeEdge('risk', 'orch', 'delivery', 4, '@coordinator [accepted] 최종 심사 승인'),
    ];
    const { stage, geometryByEdgeId } = buildOrganizationRoundTable(units, edges, 880);
    const orchSeat = stage.seatById.get('orch');
    expect(orchSeat?.cx).toBeCloseTo(stage.orbit.cx, 1);
    for (let i = 0; i < stage.seats.length; i += 1) {
      for (let j = i + 1; j < stage.seats.length; j += 1) {
        const a = stage.seats[i];
        const b = stage.seats[j];
        if (!a || !b) continue;
        expect(a.x < b.right && a.right > b.x && a.y < b.bottom && a.bottom > b.y).toBe(false);
      }
    }
    const fwd = requireGeo(geometryByEdgeId, 'research->quant');
    const rev = requireGeo(geometryByEdgeId, 'quant->research');
    expect(fwd.pathD).toContain(' Q ');
    expect(requireGeo(geometryByEdgeId, 'risk->orch').tone).toBe('accepted');
    expect(Math.hypot(fwd.labelX - rev.labelX, fwd.labelY - rev.labelY)).toBeGreaterThan(20);

    const accepted = makeEdge('risk', 'orch', 'delivery', 7, '@coordinator [accepted] 최종 승인');
    expect(detectEdgeTone(accepted)).toBe('accepted');
    expect(formatCompactEdgeBadge(accepted)).toBe('#7');
    expect(formatReadableEdgePillLabel(stubT, accepted)).toContain('승인');
    expect(isEdgeInFocus(accepted, 'risk', null)).toBe(true);
    expect(isEdgeInFocus(accepted, 'quant', null)).toBe(false);
    const cleaned = formatReadableEdgePillLabel(stubT, makeEdge('orch', 'research', 'request', 2, '[Team: 리서치팀 | Role: 검증] `@worker-2` Alexandria 요약'));
    expect(cleaned).not.toContain('[Team:');
    expect(cleaned).not.toContain('@worker-2');
    expect(cleaned).toContain('#2 Alexandria');
  });
});
