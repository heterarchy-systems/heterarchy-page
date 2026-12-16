import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LaunchDagRunRequest, LaunchDagRunResponse } from '../../src/renderer/api/dagRunDriverTypes';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import type { NativeOrganizationLedger, NativeOrganizationTeam, OrganizationTeamMemberRecord } from '../../src/renderer/api/nativeOrganizationTypes';
import { OrganizationGovernanceCommands } from '../../src/renderer/api/organizationGovernanceCommands';
import { OrganizationMissionCommands } from '../../src/renderer/api/organizationMissionCommands';
import type { OrganizationMissionSummary } from '../../src/renderer/api/organizationMissionTypes';
import type { DagRun, DagRunEvent, DagRunInspection, DagRunMember, DagRunRoleKind, EdgeDispatchedPromptReceipt } from '../../src/renderer/api/types';
import { OrganizationModeView, type OrganizationModeClient } from '../../src/renderer/components/center/OrganizationModeView';
import { clearOrganizationLiveActivityCaches } from '../../src/renderer/components/center/organization/useOrganizationLiveActivity';
import type { NativeOrganizationsController } from '../../src/renderer/components/center/useNativeOrganizations';
import type { AgentProfileView } from '../../src/renderer/components/types/uiModels';
import {
  parseDagRunEventId, parseDagRunEventSeq, parseDagRunId, parseDagRunMemberId,
  parseDagRunRevision, parseProfileId, parseSha256Hex, parseSnapshotId, parseWorkspaceId,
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
  };
  return { client, launchDagRun };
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
    const { client, launchDagRun } = buildMockClient(fixtures);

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

    // 4. Multi-team collaboration DAG launch dispatches MANUAL_ROSTER slots without organizationId/teamId
    await user.click(screen.getByTestId('org-collab-launch-btn'));
    await user.type(screen.getByTestId('org-collab-title-input'), '멀티팀 알파 검증 파이프라인');
    await user.type(screen.getByTestId('org-collab-prompt-input'), '리서치팀 가설을 퀀트팀이 백테스트하고 리스크 관리팀이 심사하세요.');
    await user.click(screen.getByTestId('org-collab-launch-submit'));

    await waitFor(() => {
      expect(launchDagRun).toHaveBeenCalledTimes(1);
    });
    const launchedReq = launchDagRun.mock.calls[0]?.[1];
    expect(launchedReq).toBeDefined();
    expect(launchedReq?.executionStyle).toBe('MANUAL_ROSTER');
    expect(launchedReq?.staffingPolicy).toBe('MANUAL');
    expect(launchedReq?.organizationId).toBeUndefined();
    expect(launchedReq?.teamId).toBeUndefined();
    expect(launchedReq?.coordinatorModelId).toBe('claude-fable-5-2');
    expect(launchedReq?.agentSlots?.[0]).toMatchObject({
      role: 'COORDINATOR',
      provider: 'claude',
      modelId: 'claude-fable-5-2',
      effect: 'high',
      personaSkillId: 'persona-quant-ceo',
    });
    const verifierSlots = (launchedReq?.agentSlots ?? []).filter((slot) => slot.role === 'VERIFIER');
    expect(verifierSlots).toHaveLength(1);
    expect(verifierSlots[0]).toMatchObject({
      provider: 'codex',
      modelId: 'gpt-5-codex',
      effect: 'medium',
      personaSkillId: 'persona-live-operator',
    });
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
});
