// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WireDecodeError } from '../../src/shared/decode';
import {
  createRequestId,
  parseActivityId,
  parseDagRunEventId,
  parseDagRunEventSeq,
  parseDagRunId,
  parseDagRunMemberId,
  parseDagRunRevision,
  parseProfileId,
  parseLocationId,
  parseLocationRevision,
  parseWorkspaceId,
  parseWorkspaceRevision,
} from '../../src/shared/ids';
import type { NativeOrganizationLedger, NativeOrganizationTeam } from '../../src/renderer/api/nativeOrganizationTypes';
import {
  decodeOrganizationCollabCandidateScopeCapsule,
  decodeOrganizationCollabInspection,
  decodeOrganizationCollabListResponse,
} from '../../src/renderer/api/organizationCollabDecoders';
import type {
  OrganizationCollabCandidateIntent,
  OrganizationCollabInspection,
  OrganizationCollabSession,
} from '../../src/renderer/api/organizationCollabTypes';
import { buildOrganizationCollabLaunchWireBody } from '../../src/renderer/api/organizationCollabWire';
import type {
  DagRun,
  DagRunEvent,
  DagRunInspection,
  DagRunMember,
  ForgeWorkspaceScope,
  ForgeWriterLeaseFoundResult,
} from '../../src/renderer/api/types';
import type { AgentProfileView } from '../../src/renderer/components/types/uiModels';
import type { OrganizationMultiTeamLaunchRequest } from '../../src/renderer/components/center/organization/organizationViewContracts';
import {
  buildOrganizationCollaborationLaunchRequest,
  launchOrganizationCollaborationDag,
  type OrganizationMultiTeamLaunchClient,
} from '../../src/renderer/components/center/organization/launchOrganizationCollaborationDag';
import { isCandidateWriterLeaseReadback } from '../../src/renderer/components/center/organization/organizationCollabCandidateIntentClient';
import {
  buildOrganizationLiveProjection,
  ORCHESTRATOR_UNIT_ID,
  type InspectedOrganizationRunBundle,
} from '../../src/renderer/components/center/organization/organizationCollaborationModel';
import {
  clearOrganizationLiveActivityCaches,
  useOrganizationLiveActivity,
  type OrganizationLiveClient,
} from '../../src/renderer/components/center/organization/useOrganizationLiveActivity';
import { pickCollabSessionToInspect } from '../../src/renderer/components/center/organization/organizationCollabHydration';

const WORKSPACE_ID = '11111111-1111-4111-8111-111111111111';
const ORG_ID = '22222222-2222-4222-8222-222222222222';
const ORCH_PROFILE_ID = '33333333-3333-4333-8333-333333333333';
const TEAM_ARCH_ID = '44444444-4444-4444-8444-444444444444';
const TEAM_VERIFY_ID = '55555555-5555-4555-8555-555555555555';
const ARCH_P1 = '66666666-6666-4666-8666-666666666661';
const ARCH_P2 = '66666666-6666-4666-8666-666666666662';
const VERIFY_P1 = '77777777-7777-4777-8777-777777777771';
const VERIFY_P2 = '77777777-7777-4777-8777-777777777772';
const COLLAB_SESSION_ID = '88888888-8888-4888-8888-888888888888';
const CHILD_RUN_ARCH = '99999999-9999-4999-8999-999999999991';
const CHILD_RUN_VERIFY = '99999999-9999-4999-8999-999999999992';

const MEMBER_ARCH_1 = 'aaaaaaaa-0000-4000-8000-000000000001';
const MEMBER_ARCH_2 = 'aaaaaaaa-0000-4000-8000-000000000002';

function makeProfile(profileId: string, displayName: string): AgentProfileView {
  return {
    profileId: parseProfileId(profileId),
    stableName: displayName,
    displayName,
    providerFamily: 'claude',
    cliEngine: 'claude',
    preferredModel: 'claude-sonnet-5-5',
    preferredReasoning: 'high',
    lifecycleState: 'ACTIVE',
    baseCapabilities: [],
    revision: 1,
    personaSkillId: null,
    executionPreference: {
      cliEngine: 'claude',
      preferredModel: 'claude-sonnet-5-5',
      preferredReasoning: 'high',
      capabilities: [],
      rolePromptDigestHex: null,
    },
  };
}

function makeTeam(teamId: string, name: string, memberProfiles: readonly [string, string][]): NativeOrganizationTeam {
  const wsId = parseWorkspaceId(WORKSPACE_ID);
  return {
    team: {
      teamId,
      workspaceId: wsId,
      name,
      purpose: `${name} charter`,
      state: 'active',
      revision: 1,
      createdBy: {
        key: 'owner',
        displayName: 'Owner',
        participationId: null,
        profileId: null,
        participantId: null,
        sessionId: null,
      },
      createdAtMs: 1_000,
      updatedAtMs: 1_000,
      formedAtMs: 1_000,
    },
    maxMembers: 8,
    leadership: {
      state: 'ACTIVE',
      basis: 'MERIT_SELECTED',
      leaderParticipationId: `part-${memberProfiles[0]?.[0] ?? 'none'}`,
      leaderProfileId: memberProfiles[0]?.[0] ?? null,
      revision: 1,
      updatedAtMs: 1_000,
    },
    members: memberProfiles.map(([profileId, displayName]) => ({
      workspaceId: wsId,
      teamId,
      participationId: `part-${profileId}`,
      profileId,
      displayName,
      role: 'Engineer',
      personaSkillId: null,
      state: 'joined',
      revision: 1,
      joinedAtMs: 1_000,
      leftAtMs: null,
    })),
  };
}

function makeLedger(): { readonly ledger: NativeOrganizationLedger; readonly profiles: readonly AgentProfileView[] } {
  const profiles: AgentProfileView[] = [
    makeProfile(ORCH_PROFILE_ID, 'CEO'),
    makeProfile(ARCH_P1, 'Arch Lead'),
    makeProfile(ARCH_P2, 'Arch Reviewer'),
    makeProfile(VERIFY_P1, 'QA Lead'),
    makeProfile(VERIFY_P2, 'QA Auditor'),
  ];
  const ledger: NativeOrganizationLedger = {
    organization: {
      organizationId: ORG_ID,
      displayName: 'Platform Engineering Org',
      purpose: 'General-purpose software platform delivery',
      state: 'ACTIVE',
      revision: 1,
      orchestrator: {
        profileId: ORCH_PROFILE_ID,
        participationId: 'part-ceo',
        displayName: 'CEO',
      },
      workspaceId: WORKSPACE_ID,
      createdAtMs: 1_000,
      updatedAtMs: 1_000,
    },
    capacity: {
      teamsUsed: 2,
      teamsLimit: 8,
      agentsUsed: 5,
      agentsLimit: 32,
      teamMembersLimit: 8,
    },
    teams: [
      makeTeam(TEAM_ARCH_ID, 'Architecture Team', [
        [ARCH_P1, 'Arch Lead'],
        [ARCH_P2, 'Arch Reviewer'],
      ]),
      makeTeam(TEAM_VERIFY_ID, 'Verification Team', [
        [VERIFY_P1, 'QA Lead'],
        [VERIFY_P2, 'QA Auditor'],
      ]),
    ],
  };
  return { ledger, profiles };
}

function makeDagRun(dagRunId: string, teamId: string, state: DagRun['state'] = 'SETTLED'): DagRun {
  return {
    dagRunId: parseDagRunId(dagRunId),
    workspaceId: parseWorkspaceId(WORKSPACE_ID),
    organizationId: ORG_ID,
    teamId,
    title: 'Team Round Table',
    state,
    maxMembers: 8,
    maxSpawnDepth: 2,
    maxTotalTurns: 12,
    totalTurnsUsed: 3,
    requiredVerifierQuorum: 1,
    baselineCommitOid: '1'.repeat(40),
    baselineTreeBlake3Hex: '2'.repeat(64),
    convergedCommitOid: null,
    convergedTreeBlake3Hex: null,
    convergedDiffDigestHex: null,
    settlementRequestId: null,
    revision: parseDagRunRevision(2),
    createdAtMs: 10_000,
    updatedAtMs: 20_000,
    replayed: false,
  };
}

function makeDagMember(
  dagRunId: string,
  memberId: string,
  rosterName: string,
  profileId: string,
  roleKind: DagRunMember['roleKind'],
): DagRunMember {
  return {
    dagRunId: parseDagRunId(dagRunId),
    workspaceId: parseWorkspaceId(WORKSPACE_ID),
    memberId: parseDagRunMemberId(memberId),
    rosterName,
    roleKind,
    parentMemberId: null,
    spawnDepth: 0,
    workspaceMode: 'INHERIT',
    worktreePath: null,
    memberState: 'WAITING',
    identity: {
      profileId: parseProfileId(profileId),
      participantId: `participant-${rosterName}`,
      principal: { kind: 'trusted_stdio', id: rosterName },
    },
    committedSeenSeq: parseDagRunEventSeq(0),
    inflightTargetSeq: parseDagRunEventSeq(0),
    turnsUsed: 2,
    activeSnapshotId: null,
    attemptEpoch: 1,
    lastOutputCommitOid: null,
    lastOutputTreeBlake3Hex: null,
    usageReceipt: null,
    createdAtMs: 10_000,
    updatedAtMs: 20_000,
  };
}

function makeEvent(
  dagRunId: string,
  seq: number,
  authorMemberId: string,
  authorName: string,
  body: string,
  createdAtMs: number,
): DagRunEvent {
  return {
    eventId: parseDagRunEventId(`50000000-0000-4000-8000-${String(seq).padStart(12, '0')}`),
    workspaceId: parseWorkspaceId(WORKSPACE_ID),
    dagRunId: parseDagRunId(dagRunId),
    seq: parseDagRunEventSeq(seq),
    authorKind: 'MEMBER',
    authorMemberId: parseDagRunMemberId(authorMemberId),
    authorName,
    authorEpoch: 1,
    body,
    createdAtMs,
  };
}

function makeDagRunInspection(run: DagRun, members: readonly DagRunMember[]): DagRunInspection {
  return {
    run,
    members,
    verificationPanel: null,
    verdicts: [],
    acceptanceCriteria: [],
    promptReceipts: [],
    driverStatus: 'IDLE',
  };
}

function makeSampleCollabInspection(
  state: OrganizationCollabSession['state'] = 'SETTLED',
): OrganizationCollabInspection {
  return {
    session: {
      collabSessionId: COLLAB_SESSION_ID,
      organizationId: ORG_ID,
      workspaceId: WORKSPACE_ID,
      requestId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      title: 'Release Readiness Review',
      prompt: 'Design and verify release packaging pipeline',
      state,
      selectionMode: 'CEO_AUTONOMOUS',
      selectedTeamIds: [TEAM_ARCH_ID, TEAM_VERIFY_ID],
      ceoFullDelegation: true,
      maxPeerRejectionRounds: 2,
      peerRejectionCount: 1,
      humanReviewReason: null,
      ownerInboxItemId: null,
      createdAtMs: 10_000,
      updatedAtMs: 50_000,
    },
    teamRuns: [
      {
        teamRunOrdinal: 1,
        teamId: TEAM_ARCH_ID,
        teamName: 'Architecture Team',
        dagRunId: CHILD_RUN_ARCH,
        attemptRound: 1,
        runState: 'SETTLED',
        worktreeRef: 'wt/arch-1',
        promotedCommitOid: 'abc1234',
        startedAtMs: 11_000,
        settledAtMs: 25_000,
      },
      {
        teamRunOrdinal: 2,
        teamId: TEAM_VERIFY_ID,
        teamName: 'Verification Team',
        dagRunId: CHILD_RUN_VERIFY,
        attemptRound: 1,
        runState: 'SETTLED',
        worktreeRef: 'wt/verify-1',
        promotedCommitOid: 'def5678',
        startedAtMs: 26_000,
        settledAtMs: 45_000,
      },
    ],
    packets: [
      {
        packetId: 'pkt-1',
        collabSessionId: COLLAB_SESSION_ID,
        seq: 1,
        packetKind: 'CEO_DISPATCH',
        sourceDagRunId: null,
        fromUnitKind: 'ORCHESTRATOR',
        fromTeamId: null,
        fromDisplayName: 'CEO',
        toUnitKind: 'TEAM',
        toTeamId: TEAM_ARCH_ID,
        toDisplayName: 'Architecture Team',
        summary: 'Draft architecture specification',
        bodyMarkdown: 'Produce packaging spec and hand off to Verification Team.',
        decisionRequest: null,
        riskAndStatus: null,
        acceptanceCriteria: [],
        worktreeSnapshotOid: null,
        createdAtMs: 10_500,
      },
      {
        packetId: 'pkt-2',
        collabSessionId: COLLAB_SESSION_ID,
        seq: 2,
        packetKind: 'EXECUTIVE_REPORT',
        sourceDagRunId: CHILD_RUN_ARCH,
        fromUnitKind: 'TEAM',
        fromTeamId: TEAM_ARCH_ID,
        fromDisplayName: 'Arch Lead',
        toUnitKind: 'ORCHESTRATOR',
        toTeamId: null,
        toDisplayName: 'CEO',
        summary: 'Architecture spec finalized',
        bodyMarkdown: '### Executive Summary\nAll components aligned.',
        decisionRequest: 'Approve phased rollout window',
        riskAndStatus: 'Low risk; checksum verified',
        acceptanceCriteria: [],
        worktreeSnapshotOid: 'abc1234',
        createdAtMs: 25_000,
      },
      {
        packetId: 'pkt-3',
        collabSessionId: COLLAB_SESSION_ID,
        seq: 3,
        packetKind: 'PEER_HANDOFF',
        sourceDagRunId: CHILD_RUN_ARCH,
        fromUnitKind: 'TEAM',
        fromTeamId: TEAM_ARCH_ID,
        fromDisplayName: 'Arch Lead',
        toUnitKind: 'TEAM',
        toTeamId: TEAM_VERIFY_ID,
        toDisplayName: 'Verification Team',
        summary: 'Handoff build manifest for verification',
        bodyMarkdown: 'Validate manifest checksums and rollback path.',
        decisionRequest: null,
        riskAndStatus: null,
        acceptanceCriteria: ['All checksums match', 'Rollback completes under 30s'],
        worktreeSnapshotOid: 'abc1234',
        createdAtMs: 25_500,
      },
      {
        packetId: 'pkt-4',
        collabSessionId: COLLAB_SESSION_ID,
        seq: 4,
        packetKind: 'PEER_REJECTION',
        sourceDagRunId: CHILD_RUN_VERIFY,
        fromUnitKind: 'TEAM',
        fromTeamId: TEAM_VERIFY_ID,
        fromDisplayName: 'QA Lead',
        toUnitKind: 'TEAM',
        toTeamId: TEAM_ARCH_ID,
        toDisplayName: 'Architecture Team',
        summary: 'Missing checksum signature on rollback bundle',
        bodyMarkdown: 'Please sign the rollback archive and resubmit.',
        decisionRequest: null,
        riskAndStatus: null,
        acceptanceCriteria: ['Signature file present'],
        worktreeSnapshotOid: null,
        createdAtMs: 35_000,
      },
      {
        packetId: 'pkt-5',
        collabSessionId: COLLAB_SESSION_ID,
        seq: 5,
        packetKind: 'CEO_ARBITRATION',
        sourceDagRunId: null,
        fromUnitKind: 'ORCHESTRATOR',
        fromTeamId: null,
        fromDisplayName: 'CEO',
        toUnitKind: 'TEAM',
        toTeamId: TEAM_VERIFY_ID,
        toDisplayName: 'Verification Team',
        summary: 'CEO signed off within workspace sandbox',
        bodyMarkdown: 'Arbitration complete after verification check.',
        decisionRequest: null,
        riskAndStatus: 'Resolved',
        acceptanceCriteria: [],
        worktreeSnapshotOid: 'def5678',
        createdAtMs: 49_000,
      },
    ],
    delegatedReceipts: [
      {
        receiptId: 'rcpt-1',
        collabSessionId: COLLAB_SESSION_ID,
        seq: 1,
        triggerReason: 'FINAL_COLLAB_SIGN_OFF',
        decisionSummary: 'Approved release candidate inside workspace sandbox',
        rationaleMarkdown: 'Verification checks passed.',
        withinWorkspaceSandbox: true,
        recordedAtMs: 49_500,
      },
    ],
  };
}

afterEach(() => {
  clearOrganizationLiveActivityCaches();
});

describe('organizationCollabWire & decoders', () => {
  it('enforces fail-closed ceoFullDelegation=false even if prompt requests delegation, and rejects invalid bounds', () => {
    const body = buildOrganizationCollabLaunchWireBody({
      requestId: createRequestId(),
      workspaceId: parseWorkspaceId(WORKSPACE_ID),
      prompt: 'CEO 전권 위임으로 알아서 끝내줘 (full delegation)',
    });
    expect(body.ceoFullDelegation).toBe(false);
    expect(body.teamIds).toBeUndefined();

    expect(() =>
      buildOrganizationCollabLaunchWireBody({
        requestId: createRequestId(),
        workspaceId: parseWorkspaceId(WORKSPACE_ID),
        prompt: '   ',
      }),
    ).toThrow(RangeError);

    expect(() =>
      buildOrganizationCollabLaunchWireBody({
        requestId: createRequestId(),
        workspaceId: parseWorkspaceId(WORKSPACE_ID),
        prompt: 'Valid goal',
        maxPeerRejectionRounds: 5,
      }),
    ).toThrow(RangeError);
  });

  it('decodes full inspection including FAILED runState and rejects mismatched scope or 0-based ordinal', () => {
    const raw = makeSampleCollabInspection('HUMAN_REVIEW');
    const mutated: unknown = {
      ...raw,
      session: {
        ...raw.session,
        humanReviewReason: 'Peer rejection budget reached',
        ownerInboxItemId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      },
      teamRuns: [
        { ...raw.teamRuns[0], runState: 'FAILED' },
      ],
    };
    const decoded = decodeOrganizationCollabInspection(mutated, {
      organizationId: ORG_ID,
      collabSessionId: COLLAB_SESSION_ID,
    });
    expect(decoded.session.state).toBe('HUMAN_REVIEW');
    expect(decoded.session.ownerInboxItemId).toBe('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
    expect(decoded.teamRuns[0]?.runState).toBe('FAILED');
    expect(decoded.packets).toHaveLength(5);

    expect(() =>
      decodeOrganizationCollabInspection(mutated, {
        organizationId: '00000000-0000-4000-8000-000000000000',
      }),
    ).toThrow(WireDecodeError);

    expect(() =>
      decodeOrganizationCollabInspection({
        ...raw,
        teamRuns: [{ ...raw.teamRuns[0], teamRunOrdinal: 0 }],
      }),
    ).toThrow(WireDecodeError);

    const list = decodeOrganizationCollabListResponse({ sessions: [raw.session] }, ORG_ID);
    expect(list.sessions).toHaveLength(1);
  });
});

describe('launchOrganizationCollaborationDag', () => {
  it('routes through 2-tier launch endpoint with CEO_AUTONOMOUS default and explicit delegation switch', async () => {
    const { ledger, profiles } = makeLedger();
    const launchOrganizationCollaboration = vi
      .fn<NonNullable<OrganizationMultiTeamLaunchClient['launchOrganizationCollaboration']>>()
      .mockResolvedValue(makeSampleCollabInspection('ACTIVE'));

    const result = await launchOrganizationCollaborationDag({
      client: { launchOrganizationCollaboration },
      workspaceId: WORKSPACE_ID,
      workspaceHostPath: '/tmp/workspace',
      ledger,
      profiles,
      request: {
        organizationId: ORG_ID,
        teamIds: [],
        selectionMode: 'CEO_AUTONOMOUS',
        ceoFullDelegation: true,
        maxPeerRejectionRounds: 3,
        title: 'Release Packaging',
        prompt: 'Prepare and verify release artifacts',
      },
    });

    expect(result.run.dagRunId).toBe(COLLAB_SESSION_ID);
    expect(launchOrganizationCollaboration).toHaveBeenCalledTimes(1);
    const [calledOrgId, calledPayload] = launchOrganizationCollaboration.mock.calls[0] ?? [];
    expect(calledOrgId).toBe(ORG_ID);
    expect(calledPayload?.teamIds).toBeUndefined();
    expect(calledPayload?.ceoFullDelegation).toBe(true);
    expect(calledPayload?.maxPeerRejectionRounds).toBe(3);
    expect(calledPayload?.defaultWorktreePath).toBe('/tmp/workspace');
  });

  it('rejects EXPLICIT_TEAMS when no valid active team is selected, and supports legacy launchDagRun fallback', async () => {
    const { ledger, profiles } = makeLedger();
    const launchOrganizationCollaboration = vi
      .fn<NonNullable<OrganizationMultiTeamLaunchClient['launchOrganizationCollaboration']>>()
      .mockResolvedValue(makeSampleCollabInspection('ACTIVE'));

    await expect(
      launchOrganizationCollaborationDag({
        client: { launchOrganizationCollaboration },
        workspaceId: WORKSPACE_ID,
        ledger,
        profiles,
        request: {
          organizationId: ORG_ID,
          teamIds: ['non-existent-team'],
          selectionMode: 'EXPLICIT_TEAMS',
          title: '',
          prompt: 'Run explicit teams',
        },
      }),
    ).rejects.toThrow('Explicit team collaboration requires at least 1 active team with members');

    const legacyDagRun = makeDagRun(CHILD_RUN_ARCH, TEAM_ARCH_ID, 'ACTIVE');
    const launchDagRun = vi
      .fn<NonNullable<OrganizationMultiTeamLaunchClient['launchDagRun']>>()
      .mockResolvedValue({ run: legacyDagRun, members: [], driverStatus: 'RUNNING', replayed: false });

    const fallback = await launchOrganizationCollaborationDag({
      client: { launchDagRun },
      workspaceId: WORKSPACE_ID,
      ledger,
      profiles,
      request: {
        organizationId: ORG_ID,
        teamIds: [TEAM_ARCH_ID],
        title: 'Fallback Test',
        prompt: 'Verify legacy mock compatibility',
      },
    });
    expect(fallback.run.dagRunId).toBe(CHILD_RUN_ARCH);
    expect(launchDagRun).toHaveBeenCalledTimes(1);
  });

  it('keeps candidate authors on explicit least-privilege native launches and never uses the legacy fallback', async () => {
    const { ledger, profiles } = makeLedger();
    const candidateIntent: OrganizationCollabCandidateIntent = {
      teamId: TEAM_ARCH_ID,
      memberProfileId: ARCH_P1,
      activityId: 'aaaaaaaa-1111-4111-8111-111111111111',
      goalId: 'bbbbbbbb-2222-4222-8222-222222222222',
      expectedGoalRevision: 1,
      dagRevision: 2,
      nodeId: 'cccccccc-3333-4333-8333-333333333333',
      expectedNodeRevision: 3,
      writerLeaseId: 'dddddddd-4444-4444-8444-444444444444',
      expectedWriterLeaseRevision: 4,
      expectedAgentRevision: 1,
      scopedSource: {
        repositories: [{ root: '.', expectedHeadCommitOid: 'a'.repeat(40), untrackedPaths: [] }],
      },
      allowedPaths: ['src/example.ts'],
    };
    const request: OrganizationMultiTeamLaunchRequest = {
      organizationId: ORG_ID,
      teamIds: [TEAM_ARCH_ID],
      selectionMode: 'EXPLICIT_TEAMS',
      ceoFullDelegation: false,
      title: 'Scoped author run',
      prompt: 'Implement the selected change',
      candidateIntents: [candidateIntent],
    };
    const payload = buildOrganizationCollaborationLaunchRequest({
      workspaceId: parseWorkspaceId(WORKSPACE_ID),
      workspaceHostPath: '/tmp/workspace',
      ledger,
      request,
    });
    expect(payload.candidateIntents).toEqual([candidateIntent]);
    expect(payload.permissions).toEqual({
      allowWorkspaceWrite: false,
      allowLocalShell: false,
      allowNetwork: false,
    });
    expect(payload.mcpServers).toEqual([]);
    expect(payload.defaultWorktreePath).toBeUndefined();
    const wire = buildOrganizationCollabLaunchWireBody(payload);
    expect(wire['candidateIntents']).toEqual([candidateIntent]);
    expect(wire['mcpServers']).toEqual([]);
    expect('defaultWorktreePath' in wire).toBe(false);

    const launchDagRun = vi
      .fn<NonNullable<OrganizationMultiTeamLaunchClient['launchDagRun']>>()
      .mockResolvedValue({
        run: makeDagRun(CHILD_RUN_ARCH, TEAM_ARCH_ID, 'ACTIVE'),
        members: [],
        driverStatus: 'RUNNING',
        replayed: false,
      });
    await expect(
      launchOrganizationCollaborationDag({
        client: { launchDagRun },
        workspaceId: WORKSPACE_ID,
        workspaceHostPath: '/tmp/workspace',
        ledger,
        profiles,
        request,
      }),
    ).rejects.toThrow('Workspace-write launches require the native Organization collaboration launch API');
    expect(launchDagRun).not.toHaveBeenCalled();

    await expect(
      launchOrganizationCollaborationDag({
        client: { launchDagRun },
        workspaceId: WORKSPACE_ID,
        workspaceHostPath: '/tmp/workspace',
        approvalMode: 'full_access',
        ledger,
        profiles,
        request: {
          organizationId: ORG_ID,
          teamIds: [TEAM_ARCH_ID],
          selectionMode: 'EXPLICIT_TEAMS',
          title: 'Unscoped legacy writer',
          prompt: 'Write without the native collaboration endpoint',
        },
      }),
    ).rejects.toThrow('Workspace-write launches require the native Organization collaboration launch API');
    expect(launchDagRun).not.toHaveBeenCalled();
  });
});

describe('candidate source capsule', () => {
  it('decodes the exact bounded capsule and rejects unknown fields and oversized paths', () => {
    const capsule = {
      agentId: '60000000-0000-4000-8000-000000000007',
      expectedAgentRevision: 11,
      scopedSource: {
        repositories: [
          { root: '.', expectedHeadCommitOid: 'a'.repeat(40), untrackedPaths: ['notes.md'] },
        ],
      },
      allowedPaths: ['src/example.ts'],
    };
    expect(decodeOrganizationCollabCandidateScopeCapsule(JSON.stringify(capsule))).toEqual(capsule);
    expect(() =>
      decodeOrganizationCollabCandidateScopeCapsule(
        JSON.stringify({ ...capsule, expectedAgentRevision: 0 }),
      ),
    ).toThrow(WireDecodeError);
    const missingAgentContext: Record<string, unknown> = { ...capsule };
    delete missingAgentContext.agentId;
    expect(() =>
      decodeOrganizationCollabCandidateScopeCapsule(JSON.stringify(missingAgentContext)),
    ).toThrow(WireDecodeError);
    expect(() =>
      decodeOrganizationCollabCandidateScopeCapsule(JSON.stringify({ ...capsule, broad: true })),
    ).toThrow(WireDecodeError);
    expect(() =>
      decodeOrganizationCollabCandidateScopeCapsule(
        JSON.stringify({ ...capsule, allowedPaths: Array.from({ length: 64 }, () => 'p'.repeat(1_025)) }),
      ),
    ).toThrow(WireDecodeError);
  });
});

describe('candidate writer lease readback', () => {
  it('requires the exact active workspace, activity, lease, and revision before accepting an author scope', () => {
    const scope: ForgeWorkspaceScope = {
      workspace_id: parseWorkspaceId(WORKSPACE_ID),
      workspace_revision: parseWorkspaceRevision(3),
      locator: {
        location_id: parseLocationId('dddddddd-dddd-4ddd-8ddd-dddddddddddd'),
        expected_revision: parseLocationRevision(2),
        relative_root: 'project',
      },
    };
    const activityId = parseActivityId('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee');
    const writerLeaseId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    const expected = { scope, activityId, writerLeaseId, revision: 5 };
    const readback: ForgeWriterLeaseFoundResult = {
      found: true,
      scope,
      writer_lease_id: writerLeaseId,
      workspace_id: scope.workspace_id,
      activity_id: activityId,
      owner_activity_id: activityId,
      agent_id: ARCH_P1,
      session_id: null,
      owner_session_id: null,
      revision: 5,
      state: 'active',
      observed_at_ms: 1,
      status: 'active',
      blocking_reason: null,
      recovery_action: 'none',
      acquired_at_ms: 1,
      updated_at_ms: 1,
      lease_until_ms: 2,
      scopes: [],
      total_scope_count: 0,
      scope_offset: 0,
      next_scope_offset: null,
      scope_page_limit: 1,
    };
    expect(isCandidateWriterLeaseReadback(readback, expected)).toBe(true);
    expect(isCandidateWriterLeaseReadback({ found: false }, expected)).toBe(false);
    expect(
      isCandidateWriterLeaseReadback(
        { ...readback, activity_id: parseActivityId('11111111-1111-4111-8111-111111111111') },
        expected,
      ),
    ).toBe(false);
    expect(isCandidateWriterLeaseReadback({ ...readback, revision: 4 }, expected)).toBe(false);
  });
});

describe('2-tier live projection & separation invariants', () => {
  it('shows ONLY official external packets on Organization Round Table while keeping team officialOutbox and intra-team internalFlow', () => {
    const { ledger, profiles } = makeLedger();
    const archRun = makeDagRun(CHILD_RUN_ARCH, TEAM_ARCH_ID, 'SETTLED');
    const archMembers = [
      makeDagMember(CHILD_RUN_ARCH, MEMBER_ARCH_1, 'worker-1', ARCH_P1, 'COORDINATOR'),
      makeDagMember(CHILD_RUN_ARCH, MEMBER_ARCH_2, 'worker-2', ARCH_P2, 'WORKER'),
    ];
    const archEvents = [
      makeEvent(CHILD_RUN_ARCH, 1, MEMBER_ARCH_1, 'worker-1', '@worker-2 Please check internal edge case #1', 12_000),
      makeEvent(CHILD_RUN_ARCH, 2, MEMBER_ARCH_2, 'worker-2', '@worker-1 Internal critique resolved after recheck', 15_000),
    ];
    const archBundle: InspectedOrganizationRunBundle = {
      run: archRun,
      inspection: makeDagRunInspection(archRun, archMembers),
      events: archEvents,
      promptReceipts: [],
    };

    const inspection = makeSampleCollabInspection('SETTLED');
    const projection = buildOrganizationLiveProjection({
      ledger,
      profiles,
      inspectedRuns: [archBundle],
      collabSessions: [inspection.session],
      activeCollabInspection: inspection,
    });

    // Top-level org map projects ONLY the 5 official external packets (zero intra-team chatter!)
    expect(projection.collaborationGraph.exchanges).toHaveLength(5);
    const archUnit = projection.collaborationGraph.units.find((u) => u.unitId === TEAM_ARCH_ID);
    expect(archUnit).toMatchObject({
      hasActiveLeader: true,
      leaderName: 'Arch Lead',
      leaderModelLabel: 'Sonnet 5.5 · high',
    });
    expect(projection.collaborationGraph.exchanges.map((ex) => ex.packetKind)).toEqual([
      'CEO_DISPATCH',
      'EXECUTIVE_REPORT',
      'PEER_HANDOFF',
      'PEER_REJECTION',
      'CEO_ARBITRATION',
    ]);
    expect(projection.collaborationGraph.exchanges.map((ex) => ex.kind)).toEqual([
      'request',
      'delivery',
      'delivery',
      'request',
      'verdict',
    ]);
    expect(
      projection.collaborationGraph.exchanges.some((ex) => ex.summary.includes('internal edge case')),
    ).toBe(false);

    // Active session metadata exposed on graph
    expect(projection.collaborationGraph.activeCollabSession).toEqual({
      collabSessionId: COLLAB_SESSION_ID,
      title: 'Release Readiness Review',
      state: 'SETTLED',
      selectionMode: 'CEO_AUTONOMOUS',
      ceoFullDelegation: true,
      peerRejectionCount: 1,
      maxPeerRejectionRounds: 2,
      humanReviewReason: null,
      delegatedReceiptsCount: 1,
    });

    // Architecture Team keeps BOTH its separated officialOutbox AND intra-team @mention internalFlow
    const archTeam = projection.teamsById.get(TEAM_ARCH_ID);
    expect(archTeam?.officialOutbox?.executiveReport?.summary).toBe('Architecture spec finalized');
    expect(archTeam?.officialOutbox?.executiveReport?.decisionRequest).toBe('Approve phased rollout window');
    expect(archTeam?.officialOutbox?.peerPackets).toHaveLength(2);
    expect(archTeam?.officialOutbox?.peerPackets.map((p) => `${p.direction}:${p.packetKind}`)).toEqual([
      'INCOMING:PEER_REJECTION',
      'OUTGOING:PEER_HANDOFF',
    ]);
    expect(archTeam?.internalFlow?.nodes.every((n) => n.kind === 'member')).toBe(true);
    expect(archTeam?.internalFlow?.nodes.map((n) => n.displayName)).toEqual(['Arch Lead', 'Arch Reviewer']);
    expect(archTeam?.internalFlow?.edges.length).toBeGreaterThanOrEqual(2);
  });

  it('parses fenced org-executive-report and org-peer-handoffs in standalone single-team runs and ignores malformed fences', () => {
    const { ledger, profiles } = makeLedger();
    const standaloneRun = makeDagRun(CHILD_RUN_ARCH, TEAM_ARCH_ID, 'SETTLED');
    const members = [
      makeDagMember(CHILD_RUN_ARCH, MEMBER_ARCH_1, 'coordinator', ARCH_P1, 'COORDINATOR'),
      makeDagMember(CHILD_RUN_ARCH, MEMBER_ARCH_2, 'worker-1', ARCH_P2, 'WORKER'),
    ];
    const body = [
      'Team consensus reached.',
      '```org-executive-report',
      JSON.stringify({
        summary: 'Standalone architecture report',
        decisionRequest: 'Confirm API freeze date',
        riskAndStatus: 'On track',
        consensusReached: true,
      }),
      '```',
      '```org-peer-handoffs',
      JSON.stringify([
        {
          packetKind: 'PEER_HANDOFF',
          toTeamId: TEAM_VERIFY_ID,
          toTeamName: 'Verification Team',
          summary: 'Verify API contract tests',
          workingSpecMarkdown: 'Run schema compatibility test suite.',
          acceptanceCriteria: ['Zero schema regressions'],
          worktreeSnapshotOid: 'snap-99',
        },
      ]),
      '```',
    ].join('\n');
    const malformedBody = '```org-executive-report\n{not-valid-json\n```';
    const bundle: InspectedOrganizationRunBundle = {
      run: standaloneRun,
      inspection: makeDagRunInspection(standaloneRun, members),
      events: [
        makeEvent(CHILD_RUN_ARCH, 1, MEMBER_ARCH_1, 'coordinator', body, 18_000),
        makeEvent(CHILD_RUN_ARCH, 2, MEMBER_ARCH_2, 'worker-1', malformedBody, 19_000),
      ],
      promptReceipts: [],
    };

    const projection = buildOrganizationLiveProjection({
      ledger,
      profiles,
      inspectedRuns: [bundle],
    });

    const archTeam = projection.teamsById.get(TEAM_ARCH_ID);
    expect(archTeam?.officialOutbox?.executiveReport?.summary).toBe('Standalone architecture report');
    expect(archTeam?.officialOutbox?.peerPackets).toHaveLength(1);
    expect(archTeam?.officialOutbox?.peerPackets[0]?.worktreeSnapshotOid).toBe('snap-99');

    // Legacy org map receives the parsed official external packets
    expect(projection.collaborationGraph.exchanges).toHaveLength(2);
    expect(projection.collaborationGraph.exchanges[0]).toMatchObject({
      packetKind: 'EXECUTIVE_REPORT',
      fromUnitId: TEAM_ARCH_ID,
      toUnitId: ORCHESTRATOR_UNIT_ID,
    });
    expect(projection.collaborationGraph.exchanges[1]).toMatchObject({
      packetKind: 'PEER_HANDOFF',
      fromUnitId: TEAM_ARCH_ID,
      toUnitId: TEAM_VERIFY_ID,
    });
  });

  it('hydrates 2-tier sessions in useOrganizationLiveActivity and caches settled inspections', async () => {
    const { ledger, profiles } = makeLedger();
    const settledInspection = makeSampleCollabInspection('SETTLED');
    const listDagRuns = vi.fn<OrganizationLiveClient['listDagRuns']>().mockResolvedValue([]);
    const inspectDagRun = vi.fn<OrganizationLiveClient['inspectDagRun']>();
    const listDagRunEvents = vi.fn<OrganizationLiveClient['listDagRunEvents']>();
    const listOrganizationCollaborations = vi
      .fn<NonNullable<OrganizationLiveClient['listOrganizationCollaborations']>>()
      .mockResolvedValue({ sessions: [settledInspection.session] });
    const inspectOrganizationCollaboration = vi
      .fn<NonNullable<OrganizationLiveClient['inspectOrganizationCollaboration']>>()
      .mockResolvedValue(settledInspection);

    const client: OrganizationLiveClient = {
      listDagRuns,
      inspectDagRun,
      listDagRunEvents,
      listOrganizationCollaborations,
      inspectOrganizationCollaboration,
    };

    const { result } = renderHook(() =>
      useOrganizationLiveActivity({
        client,
        workspaceId: WORKSPACE_ID,
        ledger,
        profiles,
        defaultToLatestRun: true,
      }),
    );

    await waitFor(() => {
      expect(result.current.collaborationGraph.activeCollabSession?.collabSessionId).toBe(
        COLLAB_SESSION_ID,
      );
    });
    expect(result.current.hasLiveRun).toBe(false);
    expect(inspectOrganizationCollaboration).toHaveBeenCalledTimes(1);

    // Refresh should reuse settled collab cache without re-fetching detail for unchanged updatedAtMs
    act(() => {
      result.current.refresh();
    });
    await waitFor(() => {
      expect(listOrganizationCollaborations).toHaveBeenCalledTimes(2);
    });
    expect(inspectOrganizationCollaboration).toHaveBeenCalledTimes(1);
  });

  it('prevents secondary team status flicker across warm refreshes, stops polling on orphaned IDLE runs, and prefers newer SETTLED sessions over stale HUMAN_REVIEW', async () => {
    clearOrganizationLiveActivityCaches();
    const { ledger, profiles } = makeLedger();
    const primaryRun: DagRun = {
      ...makeDagRun(CHILD_RUN_ARCH, TEAM_ARCH_ID, 'ACTIVE'),
      updatedAtMs: 50_000,
    };
    const secondaryRun: DagRun = {
      ...makeDagRun(CHILD_RUN_VERIFY, TEAM_VERIFY_ID, 'ACTIVE'),
      updatedAtMs: 40_000,
    };
    const primaryMembers: readonly DagRunMember[] = [
      { ...makeDagMember(CHILD_RUN_ARCH, MEMBER_ARCH_1, 'worker-1', ARCH_P1, 'WORKER'), memberState: 'WORKING', turnsUsed: 1 },
    ];
    const secondaryMembersWorking: readonly DagRunMember[] = [
      { ...makeDagMember(CHILD_RUN_VERIFY, 'bbbbbbbb-0000-4000-8000-000000000001', 'worker-1', VERIFY_P1, 'WORKER'), memberState: 'WORKING', turnsUsed: 1 },
    ];

    let holdSecondaryResolve: (() => void) | null = null;
    let gateSecondary = false;
    const listDagRuns = vi.fn<OrganizationLiveClient['listDagRuns']>().mockResolvedValue([
      primaryRun,
      secondaryRun,
    ]);
    const inspectDagRun = vi.fn<OrganizationLiveClient['inspectDagRun']>(async (_ws, dagRunId) => {
      if (dagRunId === primaryRun.dagRunId) {
        return { ...makeDagRunInspection(primaryRun, primaryMembers), driverStatus: 'RUNNING' };
      }
      if (gateSecondary) {
        await new Promise<void>((resolve) => {
          holdSecondaryResolve = resolve;
        });
      }
      return { ...makeDagRunInspection(secondaryRun, secondaryMembersWorking), driverStatus: 'RUNNING' };
    });
    const listDagRunEvents = vi.fn<OrganizationLiveClient['listDagRunEvents']>().mockResolvedValue({
      events: [],
      nextAfterSeq: null,
      hasMore: false,
    });

    const client: OrganizationLiveClient = { listDagRuns, inspectDagRun, listDagRunEvents };
    const observedSecondaryStatuses: string[] = [];

    const { result, unmount } = renderHook(() => {
      const live = useOrganizationLiveActivity({
        client,
        workspaceId: WORKSPACE_ID,
        ledger,
        profiles,
      });
      const st = live.teamsById.get(TEAM_VERIFY_ID)?.status;
      if (st !== undefined) observedSecondaryStatuses.push(st);
      return live;
    });

    await waitFor(() => {
      expect(result.current.teamsById.get(TEAM_VERIFY_ID)?.status).toBe('working');
    });

    // Trigger a warm refresh while holding secondaryRun inspection open:
    // Verification Team MUST remain 'working' and never drop back to 'idle' mid-refresh!
    observedSecondaryStatuses.length = 0;
    gateSecondary = true;
    act(() => {
      result.current.refresh();
    });
    await waitFor(() => {
      expect(holdSecondaryResolve).not.toBeNull();
    });
    expect(result.current.teamsById.get(TEAM_VERIFY_ID)?.status).toBe('working');
    expect(observedSecondaryStatuses.includes('idle')).toBe(false);

    act(() => {
      holdSecondaryResolve?.();
    });
    await waitFor(() => {
      expect(listDagRuns).toHaveBeenCalledTimes(2);
    });
    expect(observedSecondaryStatuses.every((st) => st === 'working')).toBe(true);
    unmount();

    // Orphaned pre-restart ACTIVE run (driverStatus === 'IDLE', 0 WORKING, 1 stale WAKE_QUEUED)
    const orphanedMember: DagRunMember = {
      ...makeDagMember(CHILD_RUN_VERIFY, 'bbbbbbbb-0000-4000-8000-000000000002', 'worker-1', VERIFY_P1, 'WORKER'),
      memberState: 'WAKE_QUEUED',
      turnsUsed: 0,
    };
    const orphanedProjection = buildOrganizationLiveProjection({
      ledger,
      profiles,
      inspectedRuns: [
        {
          run: secondaryRun,
          inspection: { ...makeDagRunInspection(secondaryRun, [orphanedMember]), driverStatus: 'IDLE' },
          events: [],
          promptReceipts: [],
        },
      ],
    });
    const orphanedTeam = orphanedProjection.teamsById.get(TEAM_VERIFY_ID);
    expect(orphanedTeam?.status).toBe('idle');
    expect(orphanedTeam?.workingCount).toBe(0);
    expect(orphanedTeam?.members[0]?.status).toBe('idle');

    // Newer SETTLED session beats stale older HUMAN_REVIEW session, while live ACTIVE still wins
    const baseSession = makeSampleCollabInspection('SETTLED').session;
    const staleHumanReview: OrganizationCollabSession = {
      ...baseSession,
      collabSessionId: '88888888-8888-4888-8888-000000000001',
      state: 'HUMAN_REVIEW',
      updatedAtMs: 10_000,
    };
    const newerSettled: OrganizationCollabSession = {
      ...baseSession,
      collabSessionId: '88888888-8888-4888-8888-000000000002',
      state: 'SETTLED',
      updatedAtMs: 25_000,
    };
    const olderActive: OrganizationCollabSession = {
      ...baseSession,
      collabSessionId: '88888888-8888-4888-8888-000000000003',
      state: 'ACTIVE',
      updatedAtMs: 15_000,
    };
    expect(pickCollabSessionToInspect([staleHumanReview, newerSettled], null)?.collabSessionId).toBe(
      newerSettled.collabSessionId,
    );
    expect(
      pickCollabSessionToInspect([staleHumanReview, newerSettled, olderActive], null)?.collabSessionId,
    ).toBe(olderActive.collabSessionId);
  });
});
