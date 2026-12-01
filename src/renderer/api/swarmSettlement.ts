import {
  createRequestId,
  type SnapshotId,
  type SwarmMemberId,
  type WorkspaceId,
} from '../../shared/ids';
import { extractCleanResponseFromStreamText } from '../components/center/waveDagProjection';
import { classifyVerifierAssessment } from './autonomousSwarmLoop';
import type { GatewayClient } from './gatewayClient';
import { readPersistedSnapshotOutputText } from './snapshotOutputHelpers';
import type { ExecutionSnapshotFilterParams, SwarmRun } from './types';

export interface ApprovedVerifierVerdictInput {
  readonly memberId: SwarmMemberId;
  readonly rosterName: string;
  readonly rationale: string;
}

export interface SettleStandaloneSwarmParams {
  readonly client: GatewayClient;
  readonly workspaceId: WorkspaceId;
  readonly run: SwarmRun;
  readonly hasAuthors: boolean;
  readonly approvedVerifiers: readonly ApprovedVerifierVerdictInput[];
  readonly summarySeed: string;
  readonly onSettled?: ((settledRun: SwarmRun) => void) | undefined;
  readonly signal: AbortSignal;
}

export interface StagedWaveTurnOutcome {
  readonly outcome: 'DONE' | 'FAILED' | 'UNKNOWN';
  readonly snapshotId: SnapshotId | null;
  readonly filter: Omit<ExecutionSnapshotFilterParams, 'fromOffset'> | null;
}

export interface StagedWaveMemberEntry<TMember extends {
  readonly memberId: SwarmMemberId;
  readonly rosterName: string;
  readonly role: string;
}> {
  readonly member: TMember;
  readonly snapshotId: SnapshotId;
}

const MAX_VERDICT_RATIONALE_BYTES = 7_500;
const utf8Encoder = new TextEncoder();

function clampUtf8Rationale(text: string, fallbackRosterName: string): string {
  const base =
    text.trim().length > 0
      ? text.trim()
      : `Verified by @${fallbackRosterName}: implementation and checks accepted.`;
  if (utf8Encoder.encode(base).byteLength <= MAX_VERDICT_RATIONALE_BYTES) {
    return base;
  }
  let low = 0;
  let high = base.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (utf8Encoder.encode(base.slice(0, mid)).byteLength <= MAX_VERDICT_RATIONALE_BYTES) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return `${base.slice(0, low)}…`;
}

function deterministicFallbackHex64(input: string): string {
  const lanes = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const bytes = utf8Encoder.encode(input);
  for (let i = 0; i < bytes.length; i += 1) {
    const laneIdx = i % lanes.length;
    const prev = lanes[laneIdx] ?? 0x9e3779b9;
    const b = bytes[i] ?? 0;
    lanes[laneIdx] = Math.imul(prev ^ (b + 0x9e3779b9), 0x85ebca6b) >>> 0;
  }
  const hex = lanes.map((word) => (word >>> 0).toString(16).padStart(8, '0')).join('');
  return /^0+$/.test(hex) ? `${hex.slice(0, 63)}1` : hex;
}

function isAborted(signal: AbortSignal): boolean {
  return signal.aborted;
}

/**
 * Computes a non-zero 64-character lowercase SHA-256 hex digest shared between
 * `POST .../verdicts` (`reviewedDiffDigestHex`) and `POST .../converge` (`convergedDiffDigestHex`).
 */
export async function computeSettlementDiffDigestHex(seed: string): Promise<string> {
  try {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', utf8Encoder.encode(seed));
    const hex = Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
    if (hex.length === 64 && !/^0+$/.test(hex)) {
      return hex;
    }
  } catch {
    // Fall through to pure deterministic 64-char hex fallback
  }
  return deterministicFallbackHex64(seed);
}

/**
 * Transitions a completed standalone Swarm or 3-Wave Projected DAG run from `ACTIVE` to `SETTLED`:
 * - Author runs (`hasAuthors === true`): records `ACCEPTED` verdicts for each approving verifier
 *   via `POST .../verdicts` (`panelId: null`) then calls `POST .../converge` (`targetState: 'SETTLED'`).
 * - Pure read-only `NO_RECRUITMENT_NEEDED` runs (`hasAuthors === false`): settles baseline directly
 *   via `POST .../converge` (`targetState: 'SETTLED'`).
 * Fails closed when authors exist without meeting required verifier quorum.
 */
export async function settleStandaloneSwarmRun(
  params: SettleStandaloneSwarmParams,
): Promise<SwarmRun | null> {
  const { client, workspaceId, run, hasAuthors, approvedVerifiers, summarySeed, onSettled, signal } =
    params;
  if (isAborted(signal)) {
    return null;
  }
  const requiredQuorum = Math.max(1, run.requiredVerifierQuorum);
  if (hasAuthors && approvedVerifiers.length < requiredQuorum) {
    return null;
  }

  const diffDigestHex = await computeSettlementDiffDigestHex(
    `${run.swarmRunId}:${run.baselineCommitOid}:${run.baselineTreeBlake3Hex}:${summarySeed}`,
  );

  try {
    if (hasAuthors) {
      for (const verifier of approvedVerifiers) {
        if (isAborted(signal)) {
          return null;
        }
        await client.recordSwarmVerdict(
          workspaceId,
          run.swarmRunId,
          {
            requestId: createRequestId(),
            panelId: null,
            verifierMemberId: verifier.memberId,
            outcome: 'ACCEPTED',
            reviewedDiffDigestHex: diffDigestHex,
            rationale: clampUtf8Rationale(verifier.rationale, verifier.rosterName),
          },
          signal,
        );
      }
    }

    if (isAborted(signal)) {
      return null;
    }
    const converged = await client.convergeSwarmRun(
      workspaceId,
      run.swarmRunId,
      {
        requestId: createRequestId(),
        convergedCommitOid: run.baselineCommitOid,
        convergedTreeBlake3Hex: run.baselineTreeBlake3Hex,
        convergedDiffDigestHex: diffDigestHex,
        targetState: 'SETTLED',
        stageCandidateOnly: false,
      },
      signal,
    );
    if (
      converged.settled ||
      converged.run.state === 'SETTLED' ||
      converged.run.state === 'CANDIDATE_READY'
    ) {
      onSettled?.(converged.run);
      return converged.run;
    }
    return null;
  } catch {
    if (isAborted(signal) || (hasAuthors && approvedVerifiers.length === 0)) {
      return null;
    }
    try {
      const staged = await client.convergeSwarmRun(
        workspaceId,
        run.swarmRunId,
        {
          requestId: createRequestId(),
          convergedCommitOid: run.baselineCommitOid,
          convergedTreeBlake3Hex: run.baselineTreeBlake3Hex,
          convergedDiffDigestHex: diffDigestHex,
          targetState: 'CANDIDATE_READY',
          stageCandidateOnly: true,
        },
        signal,
      );
      if (staged.run.state === 'CANDIDATE_READY' || staged.run.state === 'SETTLED') {
        onSettled?.(staged.run);
        return staged.run;
      }
    } catch {
      return null;
    }
    return null;
  }
}

async function readVerifierTurnCleanText(params: {
  readonly client: GatewayClient;
  readonly workspaceId: WorkspaceId;
  readonly turn: StagedWaveTurnOutcome;
}): Promise<string> {
  if (params.turn.snapshotId === null || params.turn.filter === null) {
    return '';
  }
  try {
    const captured = await readPersistedSnapshotOutputText({
      client: params.client,
      workspaceId: params.workspaceId,
      snapshotId: params.turn.snapshotId,
      filter: params.turn.filter,
    });
    if (captured === null || captured.text.trim().length === 0) {
      return '';
    }
    return extractCleanResponseFromStreamText(captured.text);
  } catch {
    return '';
  }
}

/**
 * Executes 3-Wave Projected DAG stages (`COORDINATOR -> WORKERS -> VERIFIERS`),
 * aborts downstream waves when a wave fails completely, and settles standalone runs
 * (`ACTIVE -> SETTLED`) once all waves complete with approving verifiers.
 */
export async function runStagedDagWavesAndSettle<
  TMember extends {
    readonly memberId: SwarmMemberId;
    readonly rosterName: string;
    readonly role: string;
  },
>(params: {
  readonly client: GatewayClient;
  readonly workspaceId: WorkspaceId;
  readonly run: SwarmRun;
  readonly allMembers: readonly TMember[];
  readonly orderedWaves: readonly (readonly StagedWaveMemberEntry<TMember>[])[];
  readonly resumeWaveIndex: number;
  readonly isStandalone: boolean;
  readonly removePending: (memberId: SwarmMemberId) => void;
  readonly dispatchEntry: (entry: StagedWaveMemberEntry<TMember>) => Promise<StagedWaveTurnOutcome>;
  readonly onReusedOutcome: (member: TMember) => void;
  readonly onSkippedOutcome: (member: TMember) => void;
  readonly onSettled: (settledRun: SwarmRun) => void;
  readonly signal: AbortSignal;
}): Promise<void> {
  const {
    client,
    workspaceId,
    run,
    allMembers,
    orderedWaves,
    resumeWaveIndex,
    isStandalone,
    removePending,
    dispatchEntry,
    onReusedOutcome,
    onSkippedOutcome,
    onSettled,
    signal,
  } = params;

  const verifierTurns = new Map<SwarmMemberId, { readonly member: TMember; readonly turn: StagedWaveTurnOutcome }>();
  let aborted = false;

  for (const [waveIndex, wave] of orderedWaves.entries()) {
    if (isAborted(signal)) {
      aborted = true;
      break;
    }
    if (waveIndex < resumeWaveIndex) {
      for (const reusedEntry of wave) {
        removePending(reusedEntry.member.memberId);
        onReusedOutcome(reusedEntry.member);
      }
      continue;
    }
    const waveOutcomes = await Promise.all(
      wave.map(async (entry) => {
        const result = await dispatchEntry(entry);
        if (entry.member.role === 'verifier' && result.outcome === 'DONE') {
          verifierTurns.set(entry.member.memberId, { member: entry.member, turn: result });
        }
        return result;
      }),
    );
    if (isAborted(signal)) {
      aborted = true;
      break;
    }
    const waveFailedCompletely =
      waveOutcomes.length > 0 && waveOutcomes.every((res) => res.outcome !== 'DONE');
    if (waveFailedCompletely) {
      aborted = true;
      for (let nextIndex = waveIndex + 1; nextIndex < orderedWaves.length; nextIndex += 1) {
        const skippedWave = orderedWaves[nextIndex] ?? [];
        for (const skippedEntry of skippedWave) {
          removePending(skippedEntry.member.memberId);
          onSkippedOutcome(skippedEntry.member);
        }
      }
      await client.abortSwarmRun(workspaceId, run.swarmRunId, signal).catch(() => undefined);
      break;
    }
  }

  if (aborted || isAborted(signal) || !isStandalone) {
    return;
  }

  const workerNames = allMembers
    .filter((m) => m.role === 'worker' || m.role === 'helper')
    .map((m) => m.rosterName);
  const approvedVerifiers: ApprovedVerifierVerdictInput[] = [];
  for (const { member, turn } of verifierTurns.values()) {
    const cleanText = await readVerifierTurnCleanText({ client, workspaceId, turn });
    const assessment = classifyVerifierAssessment({
      responseText: cleanText,
      workerRosterNames: workerNames,
      verifierRosterName: member.rosterName,
    });
    if (assessment.passed) {
      approvedVerifiers.push({
        memberId: member.memberId,
        rosterName: member.rosterName,
        rationale: assessment.rationale,
      });
    }
  }

  await settleStandaloneSwarmRun({
    client,
    workspaceId,
    run,
    hasAuthors: workerNames.length > 0,
    approvedVerifiers,
    summarySeed: `dag:${allMembers.map((m) => m.rosterName).join(',')}`,
    onSettled,
    signal,
  });
}
