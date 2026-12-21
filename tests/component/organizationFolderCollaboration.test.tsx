import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LaunchDagRunRequest, LaunchDagRunResponse } from '../../src/renderer/api/dagRunDriverTypes';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import type { NativeOrganizationLedger, NativeOrganizationTeam, OrganizationTeamMemberRecord } from '../../src/renderer/api/nativeOrganizationTypes';
import type { OrganizationCollabInspection, OrganizationCollabLaunchRequest } from '../../src/renderer/api/organizationCollabTypes';
import { OrganizationGovernanceCommands } from '../../src/renderer/api/organizationGovernanceCommands';
import { OrganizationMissionCommands } from '../../src/renderer/api/organizationMissionCommands';
import type { OrganizationMissionSummary } from '../../src/renderer/api/organizationMissionTypes';
import type {
  DagRun,
  DagRunEvent,
  DagRunInspection,
  DagRunMember,
  DagRunRoleKind,
  EdgeDispatchedPromptReceipt,
  ForgeActivityProjection,
  ForgeActivityScope,
  ForgeDagCurrentFoundResult,
  ForgeDagNode,
  ForgeGoal,
  ForgeWriterLeaseFoundResult,
  RegisteredWorkspaceScope,
} from '../../src/renderer/api/types';
import { OrganizationModeView, type OrganizationModeClient } from '../../src/renderer/components/center/OrganizationModeView';
import { OrganizationTeamsTab } from '../../src/renderer/components/center/OrganizationTeamsTab';
import { OrganizationCollabLaunchModal } from '../../src/renderer/components/center/organization/OrganizationCollabLaunchModal';
import { OrganizationCollabCandidateIntentBuilder } from '../../src/renderer/components/center/organization/OrganizationCollabCandidateIntentBuilder';
import type { OrganizationCollabCandidateIntentClient } from '../../src/renderer/components/center/organization/organizationCollabCandidateIntentClient';
import { OrganizationCollaborationMap } from '../../src/renderer/components/center/organization/OrganizationCollaborationMap';
import { TeamFolderActivityPanel } from '../../src/renderer/components/center/organization/TeamFolderActivityPanel';
import type {
  OrganizationCollaborationGraph,
  OrganizationMultiTeamLaunchRequest,
  TeamFolderActivityProjection,
} from '../../src/renderer/components/center/organization/organizationViewContracts';
import { clearOrganizationLiveActivityCaches } from '../../src/renderer/components/center/organization/useOrganizationLiveActivity';
import type { NativeOrganizationsController } from '../../src/renderer/components/center/useNativeOrganizations';
import type { AgentProfileView } from '../../src/renderer/components/types/uiModels';
import {
  parseDagRunEventId, parseDagRunEventSeq, parseDagRunId, parseDagRunMemberId,
parseActivityId, parseDagRevision, parseDagRunRevision, parseGoalId, parseLocationId,
parseLocationRevision, parseNodeId, parseProfileId, parseScopeRevision, parseSha256Hex,
parseSnapshotId, parseWorkspaceId, parseWorkspaceRevision,
  type DagRunMemberId, type ProfileId,
} from '../../src/shared/ids';

const WORKSPACE_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const ORG_ID = 'org-sky-quant';
const TEAM_RESEARCH = 'team-research';
const TEAM_QUANT = 'team-quant';
const TEAM_RISK = 'team-risk';
const TEAM_OPS = 'team-ops';

const PROFILE_CEO = parseProfileId('20000000-0000-4000-8000-000000000001');
const PROFILE_MACRO = parseProfileId('20000000-0000-4000-8000-000000000002');
const PROFILE_STRATEGY = parseProfileId('20000000-0000-4000-8000-000000000003');
const PROFILE_BACKTEST = parseProfileId('20000000-0000-4000-8000-000000000004');
const PROFILE_PARAM = parseProfileId('20000000-0000-4000-8000-000000000005');
const PROFILE_RISK = parseProfileId('20000000-0000-4000-8000-000000000006');
const PROFILE_OPS = parseProfileId('20000000-0000-4000-8000-000000000007');

const RUN_ID = parseDagRunId('30000000-0000-4000-8000-000000000010');
const SNAPSHOT_BACKTEST = parseSnapshotId('40000000-0000-4000-8000-000000000004');
const SHA_DISPATCH = parseSha256Hex('a'.repeat(64));
const SHA_HANDOFF = parseSha256Hex('b'.repeat(64));
const SHA_REJECT = parseSha256Hex('c'.repeat(64));

function makeProfile(
  profileId: ProfileId,
  displayName: string,
  cliEngine: 'claude' | 'agy' | 'codex',
  preferredModel: string,
  preferredReasoning: string,
  personaSkillId: string,
): AgentProfileView {
  return {
    profileId, stableName: displayName, displayName, providerFamily: cliEngine, cliEngine,
    preferredModel, preferredReasoning, lifecycleState: 'ACTIVE', baseCapabilities: [],
    revision: 1, personaSkillId,
    executionPreference: { cliEngine, preferredModel, preferredReasoning, capabilities: [], rolePromptDigestHex: null },
  };
}

function makeTeamMember(
  teamId: string, participationId: string, profileId: ProfileId, displayName: string, role: string,
): OrganizationTeamMemberRecord {
  return {
    workspaceId: WORKSPACE_ID, teamId, participationId, profileId, displayName, role,
    state: 'joined', revision: 1, joinedAtMs: 1_700_000_000_000, leftAtMs: null,
  };
}

function makeTeam(
  teamId: string, name: string, purpose: string, members: readonly OrganizationTeamMemberRecord[],
): NativeOrganizationTeam {
  const leader = members[0];
  return {
    team: {
      teamId, workspaceId: WORKSPACE_ID, name, purpose, state: 'active', revision: 1,
      createdBy: { key: 'owner', displayName: 'Owner', participationId: null, profileId: null, participantId: null, sessionId: null },
      createdAtMs: 1_700_000_000_000, updatedAtMs: 1_700_000_000_000, formedAtMs: 1_700_000_000_000,
    },
    maxMembers: 5,
    leadership: leader !== undefined
      ? { state: 'ACTIVE', leaderParticipationId: leader.participationId, leaderProfileId: leader.profileId, revision: 1, basis: 'MERIT_SELECTED', updatedAtMs: 1_700_000_000_000 }
      : { state: 'LEADERLESS', leaderParticipationId: null, leaderProfileId: null, revision: 1, basis: 'CREATED', updatedAtMs: 1_700_000_000_000 },
    members,
  };
}

function buildSkyQuantFixture(): { readonly ledger: NativeOrganizationLedger; readonly profiles: readonly AgentProfileView[] } {
  const profiles: readonly AgentProfileView[] = [
    makeProfile(PROFILE_CEO, '퀀트 CEO', 'claude', 'claude-fable-5-2', 'high', 'persona-quant-ceo'),
    makeProfile(PROFILE_MACRO, '거시경제 분석가', 'agy', 'gemini-4-hydrogen', 'extra', 'persona-macro-economist'),
    makeProfile(PROFILE_STRATEGY, '전략 개발자', 'claude', 'claude-opus-5-5', 'high', 'persona-strategy-architect'),
    makeProfile(PROFILE_BACKTEST, '백테스트 엔지니어', 'codex', 'gpt-5-codex', 'high', 'persona-quant-backtester'),
    makeProfile(PROFILE_PARAM, '파라미터 검증가', 'agy', 'gemini-4-carbon', 'high', 'persona-param-robustness'),
    makeProfile(PROFILE_RISK, '리스크 심사관', 'claude', 'claude-opus-5-5', 'max', 'persona-risk-underwriter'),
    makeProfile(PROFILE_OPS, '실거래 운용자', 'codex', 'gpt-5-codex', 'medium', 'persona-live-operator'),
  ];
  const ledger: NativeOrganizationLedger = {
    organization: {
      organizationId: ORG_ID,
      displayName: 'sky-quant-company',
      purpose: 'Multi-strategy quantitative trading organization',
      state: 'ACTIVE',
      revision: 1,
      orchestrator: { profileId: PROFILE_CEO, participationId: 'part-ceo', displayName: '퀀트 CEO' },
      workspaceId: WORKSPACE_ID,
      createdAtMs: 1_700_000_000_000,
      updatedAtMs: 1_700_000_000_000,
    },
    capacity: { teamsUsed: 4, teamsLimit: 8, agentsUsed: 7, agentsLimit: 16, teamMembersLimit: 5 },
    teams: [
      makeTeam(TEAM_RESEARCH, '리서치팀', '거시 레짐 및 전략 가설 설계', [
        makeTeamMember(TEAM_RESEARCH, 'part-macro', PROFILE_MACRO, '거시경제 분석가', '거시 분석'),
        makeTeamMember(TEAM_RESEARCH, 'part-strategy', PROFILE_STRATEGY, '전략 개발자', '전략 설계'),
      ]),
      makeTeam(TEAM_QUANT, '퀀트팀', '결정론적 백테스트 및 파라미터 강건성 검증', [
        makeTeamMember(TEAM_QUANT, 'part-param', PROFILE_PARAM, '파라미터 검증가', '파라미터 강건성'),
        makeTeamMember(TEAM_QUANT, 'part-backtest', PROFILE_BACKTEST, '백테스트 엔지니어', '백테스트'),
      ]),
      makeTeam(TEAM_RISK, '리스크 관리팀', '독립 거부권 기반 꼬리 위험 심사', [
        makeTeamMember(TEAM_RISK, 'part-risk', PROFILE_RISK, '리스크 심사관', '리스크 심사'),
      ]),
      makeTeam(TEAM_OPS, '운용팀', '실거래 프리플라이트 및 주문 집행', [
        makeTeamMember(TEAM_OPS, 'part-ops', PROFILE_OPS, '실거래 운용자', '실거래 운용'),
      ]),
    ],
  };
  return { ledger, profiles };
}

function makeDagMember(params: {
  readonly memberId: DagRunMemberId;
  readonly rosterName: string;
  readonly roleKind: DagRunRoleKind;
  readonly profileId: ProfileId;
  readonly memberState: DagRunMember['memberState'];
  readonly activeSnapshotId?: DagRunMember['activeSnapshotId'];
}): DagRunMember {
  return {
    memberId: params.memberId, dagRunId: RUN_ID, workspaceId: WORKSPACE_ID,
    rosterName: params.rosterName, roleKind: params.roleKind, parentMemberId: null,
    spawnDepth: 0, workspaceMode: 'INHERIT', worktreePath: null, memberState: params.memberState,
    identity: { profileId: params.profileId, participantId: `p-${params.rosterName}`, principal: { kind: 'trusted_stdio', id: params.rosterName } },
    committedSeenSeq: parseDagRunEventSeq(0), inflightTargetSeq: parseDagRunEventSeq(0),
    activeSnapshotId: params.activeSnapshotId ?? null, attemptEpoch: 1, turnsUsed: 2,
    lastOutputCommitOid: null, lastOutputTreeBlake3Hex: null, usageReceipt: null,
    createdAtMs: 1_700_000_100_000, updatedAtMs: 1_700_000_250_000,
  };
}

function makeEvent(seq: number, authorMemberId: DagRunMemberId, authorName: string, body: string, createdAtMs: number): DagRunEvent {
  return {
    eventId: parseDagRunEventId(`50000000-0000-4000-8000-${String(seq).padStart(12, '0')}`),
    workspaceId: WORKSPACE_ID, dagRunId: RUN_ID, seq: parseDagRunEventSeq(seq),
    authorKind: 'MEMBER', authorMemberId, authorName, authorEpoch: 1, body, createdAtMs,
  };
}

function makeReceipt(
  eventSeq: number, fromNodeId: string, toNodeId: string, senderTurnSummary: string,
  assembledCliPrompt: string, sha256: EdgeDispatchedPromptReceipt['dispatchedPromptSha256'],
  rejectionFeedback: readonly string[] = [],
): EdgeDispatchedPromptReceipt {
  return {
    eventSeq, fromNodeId, toNodeId, senderTurnSummary,
    structuredHandoffPacket: { writeFiles: [], acceptanceCriteria: [], rejectionFeedback, contextPackIds: [] },
    assembledCliPrompt, dispatchedPromptSha256: sha256, roundOrdinal: 1, attemptOrdinal: 1,
  };
}

function buildLiveRunFixtures() {
  const mCeo = parseDagRunMemberId('60000000-0000-4000-8000-000000000001');
  const mMacro = parseDagRunMemberId('60000000-0000-4000-8000-000000000002');
  const mStrategy = parseDagRunMemberId('60000000-0000-4000-8000-000000000003');
  const mBacktest = parseDagRunMemberId('60000000-0000-4000-8000-000000000004');
  const mRisk = parseDagRunMemberId('60000000-0000-4000-8000-000000000006');
  const run: DagRun = {
    dagRunId: RUN_ID,
    workspaceId: WORKSPACE_ID,
    title: 'Q4 멀티전략 협업 파이프라인',
    state: 'ACTIVE',
    maxMembers: 8,
    maxSpawnDepth: 2,
    maxTotalTurns: 24,
    totalTurnsUsed: 6,
    requiredVerifierQuorum: 1,
    baselineCommitOid: '1'.repeat(40),
    baselineTreeBlake3Hex: '2'.repeat(64),
    convergedCommitOid: null,
    convergedTreeBlake3Hex: null,
    convergedDiffDigestHex: null,
    settlementRequestId: null,
    revision: parseDagRunRevision(1),
    createdAtMs: 1_700_000_100_000,
    updatedAtMs: 1_700_000_260_000,
    replayed: false,
    organizationId: ORG_ID,
    teamId: null,
  };
  const members: readonly DagRunMember[] = [
    makeDagMember({ memberId: mCeo, rosterName: 'coordinator', roleKind: 'COORDINATOR', profileId: PROFILE_CEO, memberState: 'WAITING' }),
    makeDagMember({ memberId: mMacro, rosterName: 'macro-economist', roleKind: 'RESEARCHER', profileId: PROFILE_MACRO, memberState: 'STOPPED' }),
    makeDagMember({ memberId: mStrategy, rosterName: 'strategy-architect', roleKind: 'RESEARCHER', profileId: PROFILE_STRATEGY, memberState: 'STOPPED' }),
    makeDagMember({ memberId: mBacktest, rosterName: 'quant-backtester', roleKind: 'WORKER', profileId: PROFILE_BACKTEST, memberState: 'WORKING', activeSnapshotId: SNAPSHOT_BACKTEST }),
    makeDagMember({ memberId: mRisk, rosterName: 'risk-underwriter', roleKind: 'VERIFIER', profileId: PROFILE_RISK, memberState: 'WAITING' }),
  ];
  const events: readonly DagRunEvent[] = [
    makeEvent(1, mCeo, 'coordinator', '@macro-economist 거시 레짐 분석을 시작하세요.', 1_700_000_110_000),
    makeEvent(2, mMacro, 'macro-economist', '@strategy-architect 거시 유동성 전환 지표를 인계합니다.', 1_700_000_125_000),
    makeEvent(3, mStrategy, 'strategy-architect', '@quant-backtester 동결된 추세-평균회귀 하이브리드 전략 명세를 전달합니다.', 1_700_000_140_000),
    makeEvent(4, mBacktest, 'quant-backtester', '### 백테스트 결과 요약\n\nOOS Sharpe **1.84**, 최대 낙폭 -7.2% 확인 완료.', 1_700_000_190_000),
    makeEvent(5, mRisk, 'risk-underwriter', '@quant-backtester [changes_requested] 거래비용 2배 스트레스 테스트 재검토 요청합니다.', 1_700_000_220_000),
  ];
  const promptReceipts: readonly EdgeDispatchedPromptReceipt[] = [
    makeReceipt(1, 'coordinator', 'macro-economist', '거시 레짐 분석 지시', 'CEO -> 거시경제 분석가 프롬프트 본문', SHA_DISPATCH),
    makeReceipt(3, 'strategy-architect', 'quant-backtester', '전략 명세 전달 및 백테스트 핸드오프', '리서치팀 전략 명세 전문: 진입/청산 규칙 및 슬리피지 가정', SHA_HANDOFF),
    makeReceipt(5, 'risk-underwriter', 'quant-backtester', '비용 2배 스트레스 재검토 요청', '리스크 심사관 반려 피드백: 비용 2배 가정 OOS 검증 필요', SHA_REJECT, ['거래비용 2배 스트레스 테스트 누락']),
  ];
  const inspection: DagRunInspection = { run, members, verdicts: [], verificationPanel: null, acceptanceCriteria: [], promptReceipts };
  return { run, inspection, events, promptReceipts };
}

function buildMockController(ledger: NativeOrganizationLedger): NativeOrganizationsController {
  const researchMission: OrganizationMissionSummary = {
    missionId: 'mission-research-1',
    purpose: '거시 레짐 전환 시그널 수집 및 가설 동결',
    state: 'OPEN',
    closeReason: null,
    createdAtMs: 1_700_000_050_000,
    closedAtMs: null,
    planState: 'STARTED',
    latestDispositionKind: null,
    meritOutcome: null,
  };
  const researchTeam = ledger.teams[0];
  const dummyGateway = new GatewayClient({
    baseUrl: 'https://gateway.test',
    getAuth: () => ({ orchestrationToken: 'orch-token' }),
    fetchImpl: () => Promise.resolve(new Response('{}', { status: 404 })),
  });
  return {
    projectOrganization: {
      projectId: 'proj-sky-quant', workspaceId: WORKSPACE_ID, organization: ledger.organization,
      activity: { runningRuns: 1, openMissions: 1, openGovernance: 0, dispatchedTurns: 6 },
    },
    ledger, loading: false, failure: null,
    refresh: vi.fn(() => Promise.resolve()),
    createOrganization: vi.fn(), createTeam: vi.fn(), addMember: vi.fn(), removeMember: vi.fn(), retireTeam: vi.fn(),
    governance: {
      reader: dummyGateway,
      commands: new OrganizationGovernanceCommands(dummyGateway),
      applyTeamLeadership: vi.fn(),
    },
    missions: {
      reader: {
        listOrganizationMissions: vi.fn((_orgId: string, teamId: string) =>
          Promise.resolve({
            teamId,
            leadership: researchTeam?.leadership ?? { state: 'LEADERLESS', leaderParticipationId: null, leaderProfileId: null, revision: 1, basis: 'CREATED', updatedAtMs: 1_700_000_000_000 },
            missions: teamId === TEAM_RESEARCH ? [researchMission] : [],
          }),
        ),
        getOrganizationMission: vi.fn(),
      },
      commands: new OrganizationMissionCommands(dummyGateway),
      applyTeamLeadership: vi.fn(),
    },
  };
}

function buildMockClient(fixtures: ReturnType<typeof buildLiveRunFixtures>) {
  const launchDagRun = vi.fn<
    (wsId: typeof WORKSPACE_ID, req: LaunchDagRunRequest) => Promise<LaunchDagRunResponse>
  >(() =>
    Promise.resolve({
      run: { ...fixtures.run, dagRunId: parseDagRunId('30000000-0000-4000-8000-000000000099') },
      members: fixtures.inspection.members, driverStatus: 'RUNNING', replayed: false,
    }),
  );
  const launchOrganizationCollaboration = vi.fn<
    (organizationId: string, req: OrganizationCollabLaunchRequest) => Promise<OrganizationCollabInspection>
  >((organizationId, req) =>
    Promise.resolve({
      session: {
        collabSessionId: '70000000-0000-4000-8000-000000000001',
        organizationId,
        workspaceId: req.workspaceId,
        requestId: req.requestId,
        title: req.title ?? '2-tier collab',
        prompt: req.prompt,
        state: 'ACTIVE',
        selectionMode: req.teamIds !== undefined && req.teamIds.length > 0 ? 'EXPLICIT_TEAMS' : 'CEO_AUTONOMOUS',
        selectedTeamIds: req.teamIds ?? [TEAM_RESEARCH, TEAM_QUANT],
        ceoFullDelegation: req.ceoFullDelegation === true,
        maxPeerRejectionRounds: req.maxPeerRejectionRounds ?? 2,
        peerRejectionCount: 0,
        humanReviewReason: null,
        ownerInboxItemId: null,
        createdAtMs: 1_700_000_300_000,
        updatedAtMs: 1_700_000_300_000,
      },
      teamRuns: [],
      packets: [],
      delegatedReceipts: [],
    }),
  );
  const client: OrganizationModeClient = {
    listDagRuns: vi.fn(() => Promise.resolve([fixtures.run])),
    inspectDagRun: vi.fn(() => Promise.resolve(fixtures.inspection)),
    listDagRunEvents: vi.fn(() => Promise.resolve({ events: fixtures.events, nextAfterSeq: null, hasMore: false })),
    getDagRunConvergence: vi.fn(() =>
      Promise.resolve({ workspaceId: WORKSPACE_ID, dagRunId: RUN_ID, convergenceLoop: null, rounds: [], promptReceipts: fixtures.promptReceipts }),
    ),
    readExecutionStream: vi.fn((_wsId, snapshotId) =>
      Promise.resolve(snapshotId === SNAPSHOT_BACKTEST ? { text: '실시간 시뮬레이션 중: 2024 OOS fold 3/5 계산 완료...' } : null),
    ),
    launchDagRun,
    launchOrganizationCollaboration,
  };
  return { client, launchDagRun, launchOrganizationCollaboration };
}

afterEach(() => {
  clearOrganizationLiveActivityCaches();
  cleanup();
});

describe('Organization Folder Explorer and Inter-Team Collaboration Flow', () => {
  it('renders model/effect pills, folder live stream/deliverable/SHA-256 prompt, SVG exchange jump, and multi-team launch', async () => {
    const user = userEvent.setup();
    const { ledger, profiles } = buildSkyQuantFixture();
    const fixtures = buildLiveRunFixtures();
    const controller = buildMockController(ledger);
    const { client, launchOrganizationCollaboration } = buildMockClient(fixtures);

    render(
      <OrganizationModeView
        organizations={controller}
        profiles={profiles}
        onLaunchTeamDag={vi.fn(() => Promise.resolve())}
        client={client}
        workspaceId={WORKSPACE_ID}
        workspaceHostPath="/workspace/sky-quant-company"
        approvalMode="approve_for_me"
        online={true}
      />,
    );

    // 1. Model · Effect pills on Orchestrator telemetry bar and active Right-Pane Team Folder
    const capacityStrip = screen.getByRole('region', { name: '조직 수용 한도' });
    expect(within(capacityStrip).getByTestId('org-orchestrator-name').textContent).toBe('퀀트 CEO');
    expect(within(capacityStrip).getByText(/claude-fable-5-2 · high/)).toBeTruthy();

    expect(screen.getByTestId('org-workbench-shell')).toBeTruthy();
    expect(screen.getByTestId(`org-tree-team-${TEAM_RESEARCH}`)).toBeTruthy();
    // Initial view opens cleanly on Page 1 (Organization Round Table) without cramming a Team Folder below
    expect(screen.getByTestId('org-collab-svg-map')).toBeTruthy();
    expect(screen.queryByTestId(`org-team-folder-${TEAM_RESEARCH}`)).toBeNull();

    // Clicking 리서치팀 seat on the Round Table opens Page 2 (Dedicated Team Round-Table Page) with intra-team directional arrows
    await user.click(screen.getByTestId(`org-collab-node-${TEAM_RESEARCH}`));
    const researchFolder = screen.getByTestId(`org-team-folder-${TEAM_RESEARCH}`);
    expect(screen.queryByTestId('org-collab-svg-map')).toBeNull();
    const teamFlowMap = within(researchFolder).getByTestId('org-team-flow-map');
    expect(teamFlowMap.querySelectorAll('svg text')).toHaveLength(0);
    expect(
      within(teamFlowMap).getByTestId('org-team-flow-edge-member:part-macro->member:part-strategy'),
    ).toBeTruthy();
    expect(within(researchFolder).getAllByText(/(Hydrogen|gemini-4-hydrogen) · extra/).length).toBeGreaterThan(0);
    expect(within(researchFolder).getAllByText(/(Opus 5\.5|claude-opus-5-5) · high/).length).toBeGreaterThan(0);
    expect(await within(researchFolder).findByText('거시 레짐 전환 시그널 수집 및 가설 동결')).toBeTruthy();
    expect(within(researchFolder).getByText('Q4 멀티전략 협업 파이프라인')).toBeTruthy();

    // Return to Page 1 (Organization Overview) via breadcrumb back button
    await user.click(screen.getByTestId('org-team-back-to-overview'));
    expect(screen.queryByTestId(`org-team-folder-${TEAM_RESEARCH}`)).toBeNull();

    // 2. Left directory tree expand / collapse all toggles folder branches
    const opsToggle = screen.getByTestId(`org-team-folder-toggle-${TEAM_OPS}`);
    expect(opsToggle.getAttribute('aria-expanded')).toBe('false');

    await user.click(screen.getByTestId('org-folders-expand-all'));
    expect(opsToggle.getAttribute('aria-expanded')).toBe('true');

    await user.click(screen.getByTestId('org-folders-collapse-all'));
    expect(screen.getByTestId(`org-team-folder-toggle-${TEAM_QUANT}`).getAttribute('aria-expanded')).toBe('false');

    // 3. Inter-team HTML flow pipeline (zero <svg><text>), [전달] vs [요청] edges, and jump-to-folder opening 퀀트팀 on 백테스트 엔지니어
    const svgMap = screen.getByTestId('org-collab-svg-map');
    expect(svgMap.querySelectorAll('svg text')).toHaveLength(0);
    expect(within(svgMap).getByTestId(`org-collab-edge-${TEAM_RESEARCH}->${TEAM_QUANT}`)).toBeTruthy();
    expect(within(svgMap).getByTestId(`org-collab-edge-${TEAM_RISK}->${TEAM_QUANT}`)).toBeTruthy();

    const drawer = screen.getByTestId('org-collab-exchange-drawer');
    expect(within(drawer).getAllByText('전달').length).toBeGreaterThan(0);
    expect(within(drawer).getAllByText('요청').length).toBeGreaterThan(0);

    const researchToQuantRow = within(drawer).getByText('전략 명세 전달 및 백테스트 핸드오프').closest('li');
    if (researchToQuantRow === null) throw new Error('Expected research->quant exchange row');
    await user.click(within(researchToQuantRow).getByRole('button', { name: /폴더에서 활동 보기/ }));

    expect(screen.getByTestId(`org-team-folder-toggle-${TEAM_QUANT}`).getAttribute('aria-expanded')).toBe('true');
    const quantFolder = screen.getByTestId(`org-team-folder-${TEAM_QUANT}`);
    expect(within(quantFolder).getByText('실시간 스트리밍 출력 중')).toBeTruthy();
    expect(within(quantFolder).getAllByText(/2024 OOS fold 3\/5 계산 완료/).length).toBeGreaterThan(0);
    expect(within(quantFolder).getAllByText(/OOS Sharpe/).length).toBeGreaterThan(0);

    await user.click(within(quantFolder).getByRole('tab', { name: /받은 지시 프롬프트/ }));
    expect(within(quantFolder).getByText(/프롬프트 SHA-256 · bbbbbbbbbbbb/)).toBeTruthy();
    expect(within(quantFolder).getByText(/리서치팀 전략 명세 전문/)).toBeTruthy();

    // Return to Overview Page to launch Multi-team collaboration DAG
    await user.click(screen.getByTestId('org-team-back-to-overview'));

    // 4. Goal-first collaboration launch defaults to CEO_AUTONOMOUS and fail-closed ceoFullDelegation=false
    await user.click(screen.getByTestId('org-collab-launch-btn'));
    await user.type(screen.getByTestId('org-collab-title-input'), '멀티팀 검증 파이프라인');
    await user.type(screen.getByTestId('org-collab-prompt-input'), '목표에 맞춰 필요한 팀을 자율 편성하고 단계별로 검증하세요.');
    await user.click(screen.getByTestId('org-collab-launch-submit'));

    await waitFor(() => {
      expect(launchOrganizationCollaboration).toHaveBeenCalledTimes(1);
    });
    const launchedReq = launchOrganizationCollaboration.mock.calls[0]?.[1];
    expect(launchedReq).toBeDefined();
    expect(launchedReq?.title).toBe('멀티팀 검증 파이프라인');
    expect(launchedReq?.teamIds).toBeUndefined();
    expect(launchedReq?.ceoFullDelegation).toBe(false);
  });

  it('guards 2-member teams, requires explicit confirmation before removing a 3rd member, and supports 1-click undo', async () => {
    const user = userEvent.setup();
    const base = buildSkyQuantFixture();
    const profileOrder = parseProfileId('20000000-0000-4000-8000-000000000008');
    const profilePerf = parseProfileId('20000000-0000-4000-8000-000000000009');
    const profiles: readonly AgentProfileView[] = [
      ...base.profiles,
      makeProfile(profileOrder, '주문 관리관', 'claude', 'claude-sonnet-5-5', 'high', 'persona-order-manager'),
      makeProfile(profilePerf, '성과 분석가', 'agy', 'gemini-4-neon', 'high', 'persona-perf-attribution'),
    ];
    const initialOpsMembers: readonly OrganizationTeamMemberRecord[] = [
      makeTeamMember(TEAM_OPS, 'part-ops', PROFILE_OPS, '실거래 관제관', '실거래'),
      makeTeamMember(TEAM_OPS, 'part-order', profileOrder, '주문 관리관', '주문 관리'),
      {
        ...makeTeamMember(TEAM_OPS, 'part-perf', profilePerf, '성과 분석가', '성과 분석'),
        personaSkillId: 'persona-perf-attribution',
      },
    ];
    const initialLedger: NativeOrganizationLedger = {
      ...base.ledger,
      teams: base.ledger.teams.map((entry) =>
        entry.team.teamId === TEAM_OPS
          ? makeTeam(TEAM_OPS, '운용팀', '실거래·주문·성과 귀인', initialOpsMembers)
          : entry,
      ),
    };
    const removeSpy = vi.fn();
    const addSpy = vi.fn();

    function StatefulOrgHarness(): ReactElement {
      const [currentLedger, setCurrentLedger] = useState(initialLedger);
      const baseCtrl = buildMockController(currentLedger);
      const controller: NativeOrganizationsController = {
        ...baseCtrl,
        removeMember: (teamId, input) => {
          removeSpy(teamId, input);
          setCurrentLedger((prev) => ({
            ...prev,
            teams: prev.teams.map((t) =>
              t.team.teamId !== teamId
                ? t
                : {
                    ...t,
                    team: { ...t.team, revision: t.team.revision + 1 },
                    members: t.members.filter((m) => m.participationId !== input.participationId),
                  },
            ),
          }));
          return Promise.resolve();
        },
        addMember: (teamId, input) => {
          addSpy(teamId, input);
          setCurrentLedger((prev) => ({
            ...prev,
            teams: prev.teams.map((t) =>
              t.team.teamId !== teamId
                ? t
                : {
                    ...t,
                    team: { ...t.team, revision: t.team.revision + 1 },
                    members: [
                      ...t.members,
                      {
                        ...makeTeamMember(teamId, 'part-perf-restored', parseProfileId(input.profileId), '성과 분석가', input.role ?? ''),
                        personaSkillId: input.personaSkillId ?? null,
                      },
                    ],
                  },
            ),
          }));
          return Promise.resolve();
        },
      };
      return (
        <OrganizationModeView
          organizations={controller}
          profiles={profiles}
          onLaunchTeamDag={vi.fn(() => Promise.resolve())}
          workspaceId={WORKSPACE_ID}
          online={true}
        />
      );
    }

    render(<StatefulOrgHarness />);

    // 1. 2-member team (리서치팀) disables removal so minimum 2 members cannot be broken
    await user.click(screen.getByTestId(`org-collab-node-${TEAM_RESEARCH}`));
    expect(
      screen.getByTestId<HTMLButtonElement>('org-request-remove-member-part-macro').disabled,
    ).toBe(true);

    // 2. Navigate to 3-member 운용팀 and select 성과 분석가
    await user.click(screen.getByTestId('org-team-back-to-overview'));
    await user.click(screen.getByTestId(`org-collab-node-${TEAM_OPS}`));
    await user.click(screen.getByTestId('org-folder-member-tab-part-perf'));

    const removeBtn = screen.getByTestId<HTMLButtonElement>('org-request-remove-member-part-perf');
    expect(removeBtn.disabled).toBe(false);
    await user.click(removeBtn);

    // Clicking '팀에서 제외' must NOT mutate immediately — opens confirmation modal showing exact model
    expect(removeSpy).not.toHaveBeenCalled();
    const dialog = screen.getByTestId('org-remove-member-dialog');
    expect(within(dialog).getByText(/운용팀에서 성과 분석가 구성원을 제외할까요/)).toBeTruthy();
    expect(within(dialog).getByText(/gemini-4-neon · high/)).toBeTruthy();

    // Cancel keeps member intact
    await user.click(within(dialog).getByRole('button', { name: '취소' }));
    expect(screen.queryByTestId('org-remove-member-dialog')).toBeNull();
    expect(removeSpy).not.toHaveBeenCalled();

    // Confirming executes removeMember and surfaces 1-click Undo banner
    await user.click(screen.getByTestId('org-request-remove-member-part-perf'));
    await user.click(screen.getByTestId('org-confirm-remove-member'));
    expect(removeSpy).toHaveBeenCalledWith(TEAM_OPS, {
      expectedTeamRevision: 1,
      participationId: 'part-perf',
    });

    const undoBanner = await screen.findByTestId('org-removed-member-undo-banner');
    expect(within(undoBanner).getByText(/운용팀에서 성과 분석가 구성원이 제외되었습니다/)).toBeTruthy();

    // Clicking Undo restores 성과 분석가 with exact profileId, role, and personaSkillId
    await user.click(screen.getByTestId('org-undo-remove-member'));
    expect(addSpy).toHaveBeenCalledWith(TEAM_OPS, {
      expectedTeamRevision: 2,
      profileId: profilePerf,
      role: '성과 분석',
      personaSkillId: 'persona-perf-attribution',
    });
    await waitFor(() => {
      expect(screen.queryByTestId('org-removed-member-undo-banner')).toBeNull();
    });
  });

  it('defaults launch modal to CEO_AUTONOMOUS + fail-closed delegation=false, submits explicit switch & manual teams, and enables 1-team launch', async () => {
    const user = userEvent.setup();
    const { ledger, profiles } = buildSkyQuantFixture();
    const submitted: OrganizationMultiTeamLaunchRequest[] = [];

    const { rerender } = render(
      <OrganizationCollabLaunchModal
        ledger={ledger}
        profiles={profiles}
        onSubmit={(req) => {
          submitted.push(req);
        }}
        onClose={vi.fn()}
      />,
    );

    const autonomousTab = screen.getByTestId('org-collab-mode-autonomous');
    const delegationSwitch = screen.getByTestId('org-collab-ceo-delegation-switch');
    expect(autonomousTab.getAttribute('aria-selected')).toBe('true');
    expect(delegationSwitch.getAttribute('role')).toBe('switch');
    expect(delegationSwitch.getAttribute('aria-checked')).toBe('false');
    expect(screen.getByTestId('org-collab-ceo-delegation-desc').textContent).toContain('HUMAN_REVIEW');
    expect(screen.queryByTestId('org-collab-explicit-checklist')).toBeNull();

    // Prompt wording must NEVER auto-promote ceoFullDelegation
    await user.type(
      screen.getByTestId('org-collab-prompt-input'),
      'CEO 전권 위임으로 오너 승인 없이 즉시 실행하세요.',
    );
    await user.click(screen.getByTestId('org-collab-launch-submit'));

    expect(submitted).toHaveLength(1);
    expect(submitted[0]).toMatchObject({
      organizationId: ORG_ID,
      teamIds: [],
      selectionMode: 'CEO_AUTONOMOUS',
      ceoFullDelegation: false,
    });

    // Toggling switch ON enables ceoFullDelegation: true; switching to manual teams sends selected teamIds
    await user.click(delegationSwitch);
    expect(delegationSwitch.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByTestId('org-collab-ceo-delegation-desc').textContent).toContain('결재 영수증');

    await user.click(screen.getByTestId('org-collab-mode-explicit'));
    const checklist = screen.getByTestId('org-collab-explicit-checklist');
    await user.click(within(checklist).getByLabelText(/운용팀/));
    await user.click(screen.getByTestId('org-collab-launch-submit'));

    expect(submitted).toHaveLength(2);
    expect(submitted[1]).toMatchObject({
      selectionMode: 'EXPLICIT_TEAMS',
      ceoFullDelegation: true,
      teamIds: [TEAM_RESEARCH, TEAM_QUANT, TEAM_RISK],
    });

    // Single active staffed team enables Organization goal launch via CEO Autonomous mode
    const firstTeam = ledger.teams[0];
    if (firstTeam === undefined) throw new Error('Expected first team fixture');
    const singleTeamLedger: NativeOrganizationLedger = {
      ...ledger,
      teams: [firstTeam, makeTeam('team-empty', '빈 팀', '구성원 없음', [])],
    };
    const noopActions = {
      addMember: vi.fn(() => Promise.resolve()),
      removeMember: vi.fn(() => Promise.resolve()),
      retireTeam: vi.fn(() => Promise.resolve()),
      launchTeamDag: vi.fn(() => Promise.resolve()),
    };

    rerender(
      <OrganizationTeamsTab
        ledger={singleTeamLedger}
        profiles={profiles}
        readOnly={false}
        actions={noopActions}
        onOpenBuilder={vi.fn()}
        onOpenMultiTeamLaunch={vi.fn()}
      />,
    );
    await user.click(screen.getByTestId('org-tree-orchestrator'));
    expect(screen.getByTestId<HTMLButtonElement>('org-collab-launch-btn').disabled).toBe(false);
  });

  it('renders 2-tier session delegation state, HUMAN_REVIEW badge, official packet badges, and full packet inspection on Organization Round Table', async () => {
    const user = userEvent.setup();
    const graph: OrganizationCollaborationGraph = {
      units: [
        {
          unitId: 'orchestrator',
          kind: 'orchestrator',
          teamId: null,
          displayName: 'CEO',
          subtitle: 'Orchestrator',
          modelLabel: 'claude-fable-5-2 · high',
          status: 'review',
          workingCount: 0,
          memberCount: 1,
        },
        {
          unitId: TEAM_RESEARCH,
          kind: 'team',
          teamId: TEAM_RESEARCH,
          displayName: '설계팀',
          subtitle: '아키텍처 설계',
          modelLabel: 'AGY ×2',
          status: 'completed',
          workingCount: 0,
          memberCount: 2,
        },
        {
          unitId: TEAM_QUANT,
          kind: 'team',
          teamId: TEAM_QUANT,
          displayName: '검증팀',
          subtitle: '구현 및 검증',
          modelLabel: 'Codex ×2',
          status: 'review',
          workingCount: 0,
          memberCount: 2,
        },
      ],
      edges: [
        {
          edgeId: `${TEAM_RESEARCH}->${TEAM_QUANT}`,
          fromUnitId: TEAM_RESEARCH,
          toUnitId: TEAM_QUANT,
          deliveryCount: 1,
          requestCount: 0,
          dominantKind: 'delivery',
          packetKind: 'PEER_HANDOFF',
          latestSummary: 'API 계약 및 구현 스펙 인계',
          bodyMarkdown: '### 인계 명세\n\n- 신규 엔드포인트 스키마 확정',
          acceptanceCriteria: ['단위 테스트 통과', '타입 체크 0 오류'],
          worktreeSnapshotOid: 'abcdef1234567890',
          inFlight: false,
          latestTimestampMs: 1_700_000_120_000,
          exchanges: [],
        },
        {
          edgeId: `${TEAM_QUANT}->${TEAM_RESEARCH}`,
          fromUnitId: TEAM_QUANT,
          toUnitId: TEAM_RESEARCH,
          deliveryCount: 0,
          requestCount: 1,
          dominantKind: 'request',
          packetKind: 'PEER_REJECTION',
          latestSummary: '에러 코드 경계 보완 반려',
          inFlight: false,
          latestTimestampMs: 1_700_000_150_000,
          exchanges: [],
        },
        {
          edgeId: `${TEAM_RESEARCH}->orchestrator`,
          fromUnitId: TEAM_RESEARCH,
          toUnitId: 'orchestrator',
          deliveryCount: 1,
          requestCount: 0,
          dominantKind: 'delivery',
          packetKind: 'EXECUTIVE_REPORT',
          latestSummary: '설계 합의 완료 및 검토 상신',
          decisionRequest: '승인 기준 확정 요청',
          riskAndStatus: '반려 1회 해소 후 재합의 진행',
          inFlight: false,
          latestTimestampMs: 1_700_000_170_000,
          exchanges: [],
        },
      ],
      exchanges: [
        {
          id: 'pkt-1',
          dagRunId: 'run-collab-1',
          runTitle: '2-tier collab',
          seq: 1,
          kind: 'request',
          packetKind: 'CEO_DISPATCH',
          fromUnitId: 'orchestrator',
          fromUnitName: 'CEO',
          fromMemberName: 'CEO',
          toUnitId: TEAM_RESEARCH,
          toUnitName: '설계팀',
          toMemberName: '설계팀',
          toTeamId: TEAM_RESEARCH,
          toProfileId: null,
          summary: '초기 설계 과제 시달',
          promptPreview: '초기 설계 과제 시달',
          sha256: null,
          inFlight: false,
          timestampMs: 1_700_000_100_000,
        },
        {
          id: 'pkt-2',
          dagRunId: 'run-collab-1',
          runTitle: '2-tier collab',
          seq: 2,
          kind: 'delivery',
          packetKind: 'PEER_HANDOFF',
          fromUnitId: TEAM_RESEARCH,
          fromUnitName: '설계팀',
          fromMemberName: '설계팀',
          toUnitId: TEAM_QUANT,
          toUnitName: '검증팀',
          toMemberName: '검증팀',
          toTeamId: TEAM_QUANT,
          toProfileId: null,
          summary: 'API 계약 및 구현 스펙 인계',
          promptPreview: 'API 계약 및 구현 스펙 인계',
          bodyMarkdown: '### 인계 명세\n\n- 신규 엔드포인트 스키마 확정',
          acceptanceCriteria: ['단위 테스트 통과'],
          worktreeSnapshotOid: 'abcdef1234567890',
          sha256: null,
          inFlight: false,
          timestampMs: 1_700_000_120_000,
        },
        {
          id: 'pkt-3',
          dagRunId: 'run-collab-1',
          runTitle: '2-tier collab',
          seq: 3,
          kind: 'request',
          packetKind: 'PEER_REJECTION',
          fromUnitId: TEAM_QUANT,
          fromUnitName: '검증팀',
          fromMemberName: '검증팀',
          toUnitId: TEAM_RESEARCH,
          toUnitName: '설계팀',
          toMemberName: '설계팀',
          toTeamId: TEAM_RESEARCH,
          toProfileId: null,
          summary: '에러 코드 경계 보완 반려',
          promptPreview: '에러 코드 경계 보완 반려',
          sha256: null,
          inFlight: false,
          timestampMs: 1_700_000_150_000,
        },
        {
          id: 'pkt-4',
          dagRunId: 'run-collab-1',
          runTitle: '2-tier collab',
          seq: 4,
          kind: 'delivery',
          packetKind: 'EXECUTIVE_REPORT',
          fromUnitId: TEAM_RESEARCH,
          fromUnitName: '설계팀',
          fromMemberName: '설계팀',
          toUnitId: 'orchestrator',
          toUnitName: 'CEO',
          toMemberName: 'CEO',
          toTeamId: null,
          toProfileId: null,
          summary: '설계 합의 완료 및 검토 상신',
          promptPreview: '설계 합의 완료 및 검토 상신',
          bodyMarkdown: '### CEO 보고 상세\n\n핵심 결론 정리 완료.',
          decisionRequest: '승인 기준 확정 요청',
          riskAndStatus: '반려 왕복 한도 임박',
          sha256: null,
          inFlight: false,
          timestampMs: 1_700_000_170_000,
        },
      ],
      availableRuns: [],
      selectedRunId: null,
      activeCollabSession: {
        collabSessionId: 'collab-1',
        title: '아키텍처 2계층 검증',
        state: 'HUMAN_REVIEW',
        selectionMode: 'CEO_AUTONOMOUS',
        ceoFullDelegation: false,
        peerRejectionCount: 2,
        maxPeerRejectionRounds: 2,
        humanReviewReason: '팀 간 반려 왕복 한도 초과',
        delegatedReceiptsCount: 0,
      },
    };

    render(
      <OrganizationCollaborationMap
        graph={graph}
        selectedEdgeId={null}
        selectedTeamId={null}
        canLaunchMultiTeam={true}
        onSelectRunId={vi.fn()}
        onSelectEdge={vi.fn()}
        onSelectTeamFolder={vi.fn()}
        onOpenMultiTeamLaunch={vi.fn()}
      />,
    );

    const sessionMeta = screen.getByTestId('org-collab-session-meta');
    expect(within(sessionMeta).getByText('CEO 자율 편성')).toBeTruthy();
    expect(within(sessionMeta).getByTestId('org-collab-session-delegation').textContent).toContain('오너 게이트 보호');
    expect(within(sessionMeta).getByTestId('org-collab-session-rejections').textContent).toContain('2/2');
    expect(within(sessionMeta).getByTestId('org-collab-session-human-review').textContent).toContain('HUMAN_REVIEW');
    expect(within(sessionMeta).getByText('팀 간 반려 왕복 한도 초과')).toBeTruthy();

    const drawer = screen.getByTestId('org-collab-exchange-drawer');
    expect(within(drawer).getByText('CEO 과제 시달')).toBeTruthy();
    expect(within(drawer).getByText('실무 인계본')).toBeTruthy();
    expect(within(drawer).getByText('팀 간 직접 반려')).toBeTruthy();
    expect(within(drawer).getByText('CEO 보고본')).toBeTruthy();

    await user.click(within(drawer).getByTestId('org-collab-inspect-pkt-4'));
    expect(within(drawer).getByText('승인 기준 확정 요청')).toBeTruthy();
    expect(within(drawer).getByText('반려 왕복 한도 임박')).toBeTruthy();
    expect(within(drawer).getByText('핵심 결론 정리 완료.')).toBeTruthy();

    await user.click(within(drawer).getByTestId('org-collab-inspect-pkt-2'));
    expect(within(drawer).getByText('단위 테스트 통과')).toBeTruthy();
    expect(within(drawer).getByText('Worktree abcdef12')).toBeTruthy();
  });

  it('renders borderless team official outbox, isolates TeamInternalRoundTable to team members only, and marks leader seat', async () => {
    const user = userEvent.setup();
    const { profiles } = buildSkyQuantFixture();
    const jumpSpy = vi.fn();

    const baseActivity: TeamFolderActivityProjection = {
      teamId: TEAM_RESEARCH,
      teamName: '설계팀',
      charterPurpose: '시스템 설계 및 명세 작성',
      activeMission: null,
      status: 'completed',
      workingCount: 0,
      modelMix: [{ engine: 'agy', label: 'AGY ×1', count: 1 }],
      currentTask: null,
      recentTasks: [],
      members: [
        {
          participationId: 'part-a',
          profileId: PROFILE_MACRO,
          displayName: '설계 리드',
          role: 'Lead',
          personaSkillId: null,
          isLeader: true,
          modelBadge: {
            engine: 'agy',
            engineLabel: 'AGY',
            modelId: 'gemini-4-hydrogen',
            reasoning: 'extra',
            compactLabel: 'gemini-4-hydrogen · extra',
            shortModelLabel: 'gemini-4-hydrogen',
          },
          status: 'completed',
          rosterHandle: 'worker-1',
          turnsUsed: 2,
          liveStreamText: null,
          deliverableMarkdown: '설계 초안 완료',
          verdictOutcome: null,
          verdictRationale: null,
          receivedPrompts: [],
          outgoingExchanges: [],
          updatedAtMs: 1_700_000_100_000,
        },
        {
          participationId: 'part-b',
          profileId: PROFILE_STRATEGY,
          displayName: '검토자',
          role: 'Reviewer',
          personaSkillId: null,
          isLeader: false,
          modelBadge: {
            engine: 'claude',
            engineLabel: 'Claude',
            modelId: 'claude-opus-5-5',
            reasoning: 'high',
            compactLabel: 'claude-opus-5-5 · high',
            shortModelLabel: 'claude-opus-5-5',
          },
          status: 'completed',
          rosterHandle: 'worker-2',
          turnsUsed: 2,
          liveStreamText: null,
          deliverableMarkdown: '상호 검토 완료',
          verdictOutcome: null,
          verdictRationale: null,
          receivedPrompts: [],
          outgoingExchanges: [],
          updatedAtMs: 1_700_000_120_000,
        },
      ],
      internalFlow: {
        nodes: [
          {
            nodeId: 'ext:orchestrator',
            kind: 'external',
            participationId: null,
            profileId: null,
            externalTeamId: null,
            displayName: 'CEO',
            roleLabel: 'Orchestrator',
            modelLabel: '',
            status: 'completed',
            turnsUsed: 0,
            isLeader: false,
          },
          {
            nodeId: 'member:part-a',
            kind: 'member',
            participationId: 'part-a',
            profileId: PROFILE_MACRO,
            externalTeamId: null,
            displayName: '설계 리드',
            roleLabel: 'Lead',
            modelLabel: 'Hydrogen · extra',
            status: 'completed',
            turnsUsed: 2,
            isLeader: true,
          },
          {
            nodeId: 'member:part-b',
            kind: 'member',
            participationId: 'part-b',
            profileId: PROFILE_STRATEGY,
            externalTeamId: null,
            displayName: '검토자',
            roleLabel: 'Reviewer',
            modelLabel: 'Opus 5.5 · high',
            status: 'completed',
            turnsUsed: 2,
            isLeader: false,
          },
          {
            nodeId: 'ext:peer-unresolved',
            kind: 'external',
            participationId: null,
            profileId: null,
            externalTeamId: null,
            displayName: '외부 협력 팀',
            roleLabel: 'External peer',
            modelLabel: '',
            status: 'completed',
            turnsUsed: 0,
            isLeader: false,
          },
        ],
        edges: [
          {
            edgeId: 'member:part-a->member:part-b',
            fromNodeId: 'member:part-a',
            toNodeId: 'member:part-b',
            seq: 4,
            kind: 'request',
            summary: '@worker-2 설계 경계 재확인 요청',
            count: 2,
            inFlight: false,
            timestampMs: 1_700_000_115_000,
          },
          {
            edgeId: 'ext:orchestrator->member:part-a',
            fromNodeId: 'ext:orchestrator',
            toNodeId: 'member:part-a',
            seq: 1,
            kind: 'request',
            summary: '외부 CEO 시달은 팀 내부 원탁에서 제외',
            count: 1,
            inFlight: false,
            timestampMs: 1_700_000_105_000,
          },
        ],
      },
    };

    const { rerender } = render(
      <TeamFolderActivityPanel
        teamName="설계팀"
        maxMembers={profiles.length}
        activity={baseActivity}
        editable={false}
        busy={false}
        onRemoveMember={vi.fn()}
        onJumpToRecipient={jumpSpy}
      />,
    );

    // Zero clutter when officialOutbox has no packets
    expect(screen.queryByTestId('org-team-official-outbox')).toBeNull();

    // TeamInternalRoundTable strictly isolates to this team's members (zero external nodes/edges) and marks leader seat
    const flowMap = screen.getByTestId('org-team-flow-map');
    expect(within(flowMap).queryByTestId('org-team-flow-ext-ext:orchestrator')).toBeNull();
    expect(within(flowMap).queryByTestId('org-team-flow-ext-ext:peer-unresolved')).toBeNull();
    expect(within(flowMap).queryByText('외부 협력 팀')).toBeNull();
    expect(within(flowMap).queryByTestId('org-team-flow-edge-ext:orchestrator->member:part-a')).toBeNull();
    expect(within(flowMap).getByTestId('org-folder-member-tab-part-a')).toBeTruthy();
    expect(within(flowMap).getByTestId('org-folder-member-tab-part-b')).toBeTruthy();
    expect(within(flowMap).getByTestId('org-team-flow-leader-part-a').textContent).toBe('리더');
    expect(within(flowMap).queryByTestId('org-team-flow-leader-part-b')).toBeNull();
    expect(screen.getByTestId('org-team-flow-edge-member:part-a->member:part-b').textContent).toBe('#4 · ×2');

    // Rerender with officialOutbox populated
    rerender(
      <TeamFolderActivityPanel
        teamName="설계팀"
        maxMembers={profiles.length}
        activity={{
          ...baseActivity,
          officialOutbox: {
            executiveReport: {
              packetId: 'exec-1',
              seq: 5,
              summary: '설계 합의본 CEO 보고 요약',
              bodyMarkdown: '### 핵심 결론\n\n세부 합의 내역 본문',
              decisionRequest: '구현 착수 승인 요청',
              riskAndStatus: '잔여 리스크 없음',
              createdAtMs: 1_700_000_130_000,
            },
            peerPackets: [
              {
                packetId: 'peer-1',
                seq: 6,
                packetKind: 'PEER_HANDOFF',
                direction: 'OUTGOING',
                peerTeamId: TEAM_QUANT,
                peerTeamName: '구현팀',
                summary: '구현팀 실무 인계 명세',
                bodyMarkdown: '### 작업 명세\n\n- 모듈 경계 구현',
                acceptanceCriteria: ['린트 통과', '단위 테스트 통과'],
                worktreeSnapshotOid: 'deadbeef12345678',
                createdAtMs: 1_700_000_140_000,
              },
              {
                packetId: 'peer-2',
                seq: 7,
                packetKind: 'PEER_REJECTION',
                direction: 'INCOMING',
                peerTeamId: TEAM_RISK,
                peerTeamName: '검증팀',
                summary: '예외 처리 누락 보완 요청',
                bodyMarkdown: '경계 조건 재검증 필요.',
                acceptanceCriteria: ['경계 실패 케이스 추가'],
                worktreeSnapshotOid: null,
                createdAtMs: 1_700_000_150_000,
              },
            ],
          },
        }}
        editable={false}
        busy={false}
        onRemoveMember={vi.fn()}
        onJumpToRecipient={jumpSpy}
      />,
    );

    const outbox = screen.getByTestId('org-team-official-outbox');
    expect(within(outbox).getByText('설계 합의본 CEO 보고 요약')).toBeTruthy();
    expect(within(outbox).getByText('구현 착수 승인 요청')).toBeTruthy();
    expect(within(outbox).getByText('잔여 리스크 없음')).toBeTruthy();

    await user.click(within(outbox).getByTestId('org-outbox-executive-toggle'));
    expect(within(outbox).getByText('세부 합의 내역 본문')).toBeTruthy();

    await user.click(within(outbox).getByTestId('org-outbox-tab-peers'));
    expect(within(outbox).getByText('구현팀 실무 인계 명세')).toBeTruthy();
    expect(within(outbox).getByText('린트 통과')).toBeTruthy();
    expect(within(outbox).getByText('Worktree deadbeef')).toBeTruthy();
    expect(within(outbox).getByText('팀 간 직접 반려')).toBeTruthy();
    expect(within(outbox).getByText('발신: 검증팀')).toBeTruthy();
    expect(within(outbox).getByText('예외 처리 누락 보완 요청')).toBeTruthy();

    await user.click(within(outbox).getByTestId('org-outbox-jump-peer-1'));
    expect(jumpSpy).toHaveBeenCalledWith(TEAM_QUANT, null);
  });

  it('displays active leader identity and leaderless CEO-coordination state on top-level OrganizationCollaborationMap seats', () => {
    render(
      <OrganizationCollaborationMap
        graph={{
          units: [
            {
              unitId: 'orchestrator',
              kind: 'orchestrator',
              teamId: null,
              displayName: '퀀트 CEO',
              subtitle: 'CEO · Team-Orchestrator',
              modelLabel: 'Fable 5.2 · high',
              status: 'idle',
              workingCount: 0,
              memberCount: 1,
            },
            {
              unitId: TEAM_RESEARCH,
              kind: 'team',
              teamId: TEAM_RESEARCH,
              displayName: '리서치팀',
              subtitle: '거시 레짐 및 전략 가설 설계',
              modelLabel: 'AGY ×1 · Claude ×1',
              status: 'working',
              workingCount: 1,
              memberCount: 2,
              hasActiveLeader: true,
              leaderName: '거시경제 분석가',
              leaderModelLabel: 'Hydrogen · extra',
            },
            {
              unitId: TEAM_OPS,
              kind: 'team',
              teamId: TEAM_OPS,
              displayName: '운용팀',
              subtitle: '실거래 주문 실행',
              modelLabel: 'Codex ×2',
              status: 'idle',
              workingCount: 0,
              memberCount: 2,
              hasActiveLeader: false,
              leaderName: null,
              leaderModelLabel: null,
            },
          ],
          edges: [],
          exchanges: [],
          availableRuns: [],
          selectedRunId: null,
        }}
        selectedEdgeId={null}
        selectedTeamId={null}
        canLaunchMultiTeam={true}
        onSelectRunId={vi.fn()}
        onSelectEdge={vi.fn()}
        onSelectTeamFolder={vi.fn()}
        onOpenMultiTeamLaunch={vi.fn()}
      />,
    );

    const researchSeat = screen.getByTestId(`org-collab-node-${TEAM_RESEARCH}`);
    expect(within(researchSeat).getByTestId(`org-collab-node-leader-${TEAM_RESEARCH}`).textContent).toBe('리더 · 거시경제 분석가');
    expect(within(researchSeat).getByText('Hydrogen · extra')).toBeTruthy();

    const opsSeat = screen.getByTestId(`org-collab-node-${TEAM_OPS}`);
    expect(within(opsSeat).getByTestId(`org-collab-node-leader-${TEAM_OPS}`).textContent).toBe('리더 미선출 (CEO 조율)');
    expect(opsSeat.getAttribute('title')).toContain('Codex ×2');
  });
});

describe('organization collaboration write candidate', () => {
  it('adds an author only after current target and active lease readback', async () => {
    const user = userEvent.setup();
    const { ledger, profiles } = buildSkyQuantFixture();
    const candidateLedger = {
      ...ledger,
      teams: ledger.teams.map((entry) =>
        entry.team.teamId === TEAM_RESEARCH
          ? {
              ...entry,
              members: [
                ...entry.members,
                makeTeamMember(TEAM_RESEARCH, 'part-ceo', PROFILE_CEO, '퀀트 CEO', 'CEO'),
              ],
            }
          : entry,
      ),
    };
    const activityId = parseActivityId('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    const goalId = parseGoalId('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
    const nodeId = parseNodeId('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
    const registeredScope: RegisteredWorkspaceScope = {
      workspaceId: WORKSPACE_ID,
      locationId: parseLocationId('dddddddd-dddd-4ddd-8ddd-dddddddddddd'),
      locationRevision: parseLocationRevision(2),
      workspaceRevision: parseWorkspaceRevision(3),
      locator: 'repo',
      active: true,
      revision: parseScopeRevision(1),
      generation: 1,
      updatedAtMs: 1,
      replayed: false,
    };
    const activityScope: ForgeActivityScope = {
      workspace_id: WORKSPACE_ID,
      workspace_revision: registeredScope.workspaceRevision,
      locator: registeredScope.locator,
    };
    const activity: ForgeActivityProjection = {
      activity_id: activityId,
      workspace_id: WORKSPACE_ID,
      state: 'open',
      liveness: 'available',
      revision: 1,
      created_at_ms: 1,
      updated_at_ms: 1,
      lease_owner_id: null,
      lease_until_ms: null,
      lease_revision: 1,
    };
    const goal: ForgeGoal = {
      goalId,
      workspaceId: WORKSPACE_ID,
      revision: 1,
      status: { kind: 'active', reason: null },
      objective: 'Implement the exact selected change',
      successCriteria: [],
      constraints: [],
      outOfScope: [],
      verificationRequirements: [],
      stopConditions: [],
      createdAtMs: 1,
      updatedAtMs: 1,
    };
    const node: ForgeDagNode = {
      node_id: nodeId,
      ordinal: 0,
      title: 'Implement change',
      objective: 'Implement the exact selected change',
      acceptance: [],
      lifecycle: 'active',
      lifecycle_reason: null,
      status: 'ready',
      waiting_on: [],
      revision: 2,
      evidence_count: 0,
      created_at_ms: 1,
      updated_at_ms: 1,
    };
    const dag: ForgeDagCurrentFoundResult = {
      found: true,
      goal_id: goalId,
      revision_id: 'revision-1',
      base_goal_revision: 1,
      dag_revision: parseDagRevision(3),
      parent_revision: null,
      created_at_ms: 1,
      head_revision: parseDagRevision(3),
      head_updated_at_ms: 1,
      node_count: 1,
      nodes: [node],
      edges: [],
      lineage: [],
    };
    let leaseActive = false;
    let leaseReadbackRevision = 5;
    const readForgeWriterLease = vi
      .fn<GatewayClient['readForgeWriterLease']>()
      .mockImplementation((request) => {
        if (!leaseActive) return Promise.resolve({ found: false });
        const readback: ForgeWriterLeaseFoundResult = {
          found: true,
          scope: request.scope,
          writer_lease_id: request.writerLeaseId,
          workspace_id: request.scope.workspace_id,
          activity_id: activityId,
          owner_activity_id: activityId,
        agent_id: '60000000-0000-4000-8000-000000000007',
          session_id: null,
          owner_session_id: null,
        revision: leaseReadbackRevision,
          state: 'active',
          observed_at_ms: 1,
          status: 'active',
          blocking_reason: null,
          recovery_action: 'none',
          acquired_at_ms: 1,
          updated_at_ms: 1,
          lease_until_ms: Date.now() + 60_000,
          scopes: [],
          total_scope_count: 0,
          scope_offset: 0,
          next_scope_offset: null,
          scope_page_limit: 1,
        };
        return Promise.resolve(readback);
      });
    const candidateClient: OrganizationCollabCandidateIntentClient = {
      listWorkspaceScopes: vi.fn<GatewayClient['listWorkspaceScopes']>().mockResolvedValue([registeredScope]),
      listForgeActivities: vi.fn<GatewayClient['listForgeActivities']>().mockResolvedValue({
        scope: activityScope,
        activities: [activity],
      }),
      listForgeGoals: vi.fn<GatewayClient['listForgeGoals']>().mockResolvedValue({ goals: [goal] }),
      readCurrentDag: vi.fn<GatewayClient['readCurrentDag']>().mockResolvedValue(dag),
      readForgeWriterLease,
    };
    const onAdd = vi.fn();
    render(
      <OrganizationCollabCandidateIntentBuilder
        client={candidateClient}
        workspaceId={WORKSPACE_ID}
        ledger={candidateLedger}
        profiles={profiles}
        selectionMode="EXPLICIT_TEAMS"
        selectedTeamIds={[TEAM_RESEARCH]}
        candidateIntents={[]}
        busy={false}
        onAdd={onAdd}
        onRemove={vi.fn()}
      />,
    );

    await user.click(screen.getByTestId('org-collab-candidate-toggle'));
    await screen.findByTestId('org-collab-candidate-activity');
    await user.selectOptions(screen.getByTestId('org-collab-candidate-team'), TEAM_RESEARCH);
    expect(screen.queryByRole('option', { name: '거시경제 분석가' })).toBeNull();
    expect(screen.queryByRole('option', { name: '퀀트 CEO' })).toBeNull();
    await user.selectOptions(screen.getByTestId('org-collab-candidate-member'), PROFILE_STRATEGY);
    await user.selectOptions(screen.getByTestId('org-collab-candidate-activity'), activityId);
    await user.selectOptions(screen.getByTestId('org-collab-candidate-goal'), goalId);
    await user.selectOptions(screen.getByTestId('org-collab-candidate-node'), nodeId);
    await user.type(screen.getByTestId('org-collab-candidate-lease-id'), 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee');
    await user.type(screen.getByTestId('org-collab-candidate-lease-revision'), '5');
    fireEvent.change(screen.getByTestId('org-collab-candidate-capsule'), {
      target: {
        value: JSON.stringify({
        scopedSource: {
          repositories: [{ root: '.', expectedHeadCommitOid: 'a'.repeat(40), untrackedPaths: [] }],
        },
        allowedPaths: ['src/example.ts'],
        }),
      },
    });
    expect(screen.getByTestId('org-collab-candidate-capsule-error')).toBeTruthy();
    fireEvent.change(screen.getByTestId('org-collab-candidate-capsule'), {
      target: {
        value: JSON.stringify({
          agentId: '60000000-0000-4000-8000-000000000008',
          expectedAgentRevision: 11,
          scopedSource: {
            repositories: [{ root: '.', expectedHeadCommitOid: 'a'.repeat(40), untrackedPaths: [] }],
          },
          allowedPaths: ['src/example.ts'],
        }),
      },
    });
    await user.click(screen.getByTestId('org-collab-candidate-lease-verify'));
    await waitFor(() => expect(readForgeWriterLease).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('org-collab-candidate-add').hasAttribute('disabled')).toBe(true);
    expect(onAdd).not.toHaveBeenCalled();

    leaseActive = true;
    leaseReadbackRevision = 4;
    await user.click(screen.getByTestId('org-collab-candidate-lease-verify'));
    await waitFor(() => expect(readForgeWriterLease).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId('org-collab-candidate-lease-error')).toBeTruthy();
    leaseReadbackRevision = 5;
    await user.click(screen.getByTestId('org-collab-candidate-lease-verify'));
    await screen.findByTestId('org-collab-candidate-lease-verified');
    expect(screen.getByTestId('org-collab-candidate-capsule-error')).toBeTruthy();
    fireEvent.change(screen.getByTestId('org-collab-candidate-capsule'), {
      target: {
        value: JSON.stringify({
          agentId: '60000000-0000-4000-8000-000000000007',
          expectedAgentRevision: 11,
          scopedSource: {
            repositories: [{ root: '.', expectedHeadCommitOid: 'a'.repeat(40), untrackedPaths: [] }],
          },
          allowedPaths: ['src/example.ts'],
        }),
      },
    });
    await user.click(screen.getByTestId('org-collab-candidate-add'));
    await waitFor(() => expect(onAdd).toHaveBeenCalledTimes(1));
    expect(onAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        teamId: TEAM_RESEARCH,
        memberProfileId: PROFILE_STRATEGY,
        activityId,
        goalId,
        dagRevision: 3,
        nodeId,
        expectedNodeRevision: 2,
        expectedWriterLeaseRevision: 5,
        expectedAgentRevision: 11,
        allowedPaths: ['src/example.ts'],
      }),
    );
    expect(onAdd.mock.calls[0]?.[0]).not.toHaveProperty('agentId');
  });
});
