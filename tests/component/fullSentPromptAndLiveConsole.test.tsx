import { cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDagRunMemberFixture } from '../helpers/dagRunFixtures';
import { resolveOperationalCollabPermissions } from '../../src/renderer/components/center/organization/launchOrganizationCollaborationDag';
import { extractRunCommunication } from '../../src/renderer/components/center/organization/organizationExchangeExtractor';
import { buildAvailableGraphRunsWithCollab } from '../../src/renderer/components/center/organization/organizationCollabPacketProjection';
import { defaultExecutionStreamBufferStore } from '../../src/renderer/stores/streamBufferStore';
import {
  parseDagRunId,
  parseDagRunMemberId,
  parseDagRunRevision,
  parseProfileId,
  parseSha256Hex,
  parseWorkspaceId,
} from '../../src/shared/ids';
import type { DagRun, DagRunInspection } from '../../src/renderer/api/types';

const WS_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const RUN_ID_A = parseDagRunId('66666666-6666-4666-8666-666666666666');
const RUN_ID_B = parseDagRunId('77777777-7777-4777-8777-777777777777');
const SHA_256 = parseSha256Hex('a'.repeat(64));
const LONG_SENTINEL = 'END_OF_FULL_UNTRUNCATED_PROMPT_SENTINEL_998877';
const FULL_PROMPT_OVER_450 = `${'상세 지시사항 및 수용 기준 컨텍스트 블록. '.repeat(24)}${LONG_SENTINEL}`;

function makeRun(dagRunId: ReturnType<typeof parseDagRunId>, title: string): DagRun {
  return {
    dagRunId,
    workspaceId: WS_ID,
    title,
    state: 'SETTLED',
    maxMembers: 4,
    maxSpawnDepth: 2,
    maxTotalTurns: 12,
    totalTurnsUsed: 1,
    requiredVerifierQuorum: 1,
    baselineCommitOid: '0'.repeat(40),
    baselineTreeBlake3Hex: '1'.repeat(64),
    convergedCommitOid: null,
    convergedTreeBlake3Hex: null,
    convergedDiffDigestHex: null,
    settlementRequestId: null,
    revision: parseDagRunRevision(1),
    createdAtMs: 1_000,
    updatedAtMs: 2_000,
    replayed: false,
    teamId: 'team-1',
    organizationId: 'org-1',
  };
}

afterEach(() => {
  cleanup();
  defaultExecutionStreamBufferStore.abortAll();
  vi.restoreAllMocks();
});

describe('full sent prompts, [Collab] leak fix, and RC-4 permissions', () => {
  it('preserves untruncated fullPromptText (>450 chars) in the exchange extractor', () => {
    expect(FULL_PROMPT_OVER_450.length).toBeGreaterThan(450);

    const runA = makeRun(RUN_ID_A, 'Research Run');
    const coordMemberId = parseDagRunMemberId('88888888-8888-4888-8888-888888888888');
    const workerMemberId = parseDagRunMemberId('99999999-9999-4999-8999-999999999999');
    const coordProfileId = parseProfileId('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    const workerProfileId = parseProfileId('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
    const inspection: DagRunInspection = {
      run: runA,
      members: [
        createDagRunMemberFixture({
          memberId: coordMemberId,
          dagRunId: RUN_ID_A,
          workspaceId: WS_ID,
          rosterName: 'coordinator',
          roleKind: 'COORDINATOR',
          memberState: 'STOPPED',
          turnsUsed: 1,
          identity: {
            profileId: coordProfileId,
            participantId: coordMemberId,
            principal: { kind: 'trusted_stdio', id: '' },
          },
        }),
        createDagRunMemberFixture({
          memberId: workerMemberId,
          dagRunId: RUN_ID_A,
          workspaceId: WS_ID,
          rosterName: 'worker-1',
          roleKind: 'WORKER',
          parentMemberId: coordMemberId,
          spawnDepth: 1,
          memberState: 'STOPPED',
          turnsUsed: 1,
          identity: {
            profileId: workerProfileId,
            participantId: workerMemberId,
            principal: { kind: 'trusted_stdio', id: '' },
          },
        }),
      ],
      verdicts: [],
      driverStatus: 'IDLE',
      terminalDisposition: 'DELIVERED',
      terminalSummary: 'done',
      verificationPanel: null,
      acceptanceCriteria: [],
    };
    const comm = extractRunCommunication(
      {
        run: runA,
        inspection,
        events: [],
        promptReceipts: [
          {
            eventSeq: 7,
            fromNodeId: 'coordinator',
            toNodeId: 'worker-1',
            senderTurnSummary: '짧은 요약',
            structuredHandoffPacket: {
              writeFiles: ['src/app.ts'],
              acceptanceCriteria: [],
              rejectionFeedback: [],
              contextPackIds: [],
            },
            assembledCliPrompt: FULL_PROMPT_OVER_450,
            dispatchedPromptSha256: SHA_256,
            roundOrdinal: 1,
            attemptOrdinal: 1,
          },
        ],
      },
      {
        organizationId: 'org-1',
        orchestratorProfileId: coordProfileId,
        orchestratorDisplayName: 'CEO Orchestrator',
        teamById: new Map(),
        teamByProfileId: new Map(),
      },
      [],
    );
    const outgoing = comm.outgoingByMemberId.get(coordMemberId) ?? [];
    expect(outgoing).toHaveLength(1);
    expect(outgoing[0]?.fullPromptText).toBe(FULL_PROMPT_OVER_450);

  });

  it('prevents [Collab] child runs from other collab sessions from leaking into standaloneTasks and enforces RC-4 permissions + candidate MCP guard', () => {
    const leakedRun = makeRun(RUN_ID_B, '[Collab] Other Session Child Run');
    const available = buildAvailableGraphRunsWithCollab({
      collabSessions: [],
      effectiveCollab: null,
      allCollabChildRunIds: new Set([RUN_ID_B]),
      availableBundles: [{ run: leakedRun, inspection: null, events: [], promptReceipts: [] }],
      maxRuns: 10,
      buildBundleSummary: (b) => ({
        dagRunId: b.run.dagRunId,
        title: b.run.title,
        runState: b.run.state,
        isLive: false,
        turnsUsed: b.run.totalTurnsUsed,
        maxTurns: b.run.maxTotalTurns,
        completedMemberCount: 0,
        totalParticipatingCount: 0,
      }),
    });
    expect(available).toEqual([]);

    // RC-4 operational permissions: non-candidate approve_for_me/ceoFullDelegation allow operational shell/MCP
    expect(resolveOperationalCollabPermissions('approve_for_me', false)).toEqual({
      allowWorkspaceWrite: false,
      allowLocalShell: true,
      allowNetwork: false,
    });
    expect(resolveOperationalCollabPermissions('ask_for_approval', true)).toEqual({
      allowWorkspaceWrite: false,
      allowLocalShell: true,
      allowNetwork: true,
    });
    expect(resolveOperationalCollabPermissions('ask_for_approval', false)).toEqual({
      allowWorkspaceWrite: false,
      allowLocalShell: false,
      allowNetwork: false,
    });
  });
});
