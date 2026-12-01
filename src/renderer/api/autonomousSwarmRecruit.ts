import { isPlainRecord } from '../../shared/decode';
import type { ModelAffinityRole } from '../config/modelCatalog';
import {
  affinityRoleForMember,
  isCoordinatorModelMonoculture,
  isCoordinatorTopSpecialistForRole,
  resolveRecruitedMemberModel,
  type RecruitedMemberRole,
} from './autonomousRecruitSpecialists';
import {
  countExplicitWorkerSlicesInProse,
  enforceDisjointWorkerBriefs,
  extractDedicatedWorkerSliceFromProse,
} from './swarmWorkerBriefIsolation';
import type { CliEngine } from './types';

export type { RecruitedMemberRole };

export interface RecruitedSwarmMemberSpec {
  readonly rosterName: string;
  readonly role: RecruitedMemberRole;
  readonly provider: CliEngine;
  readonly modelId: string;
  readonly effect: string;
  readonly allowSubagents: boolean;
  readonly brief: string;
}

export interface AutonomousRecruitmentPlan {
  readonly cleanSummary: string;
  readonly members: readonly RecruitedSwarmMemberSpec[];
  readonly usedFallback: boolean;
}

export interface PlanAutonomousRecruitmentParams {
  readonly coordinatorResponse: string;
  readonly originalPrompt: string;
  readonly maxMembers: number;
  readonly excludedModelIds?: readonly string[] | undefined;
  readonly coordinatorModelId: string;
  readonly coordinatorProvider: CliEngine;
  readonly coordinatorEffect: string;
  readonly availableProviders?: ReadonlySet<CliEngine> | undefined;
  readonly existingRosterNames?: readonly string[] | undefined;
  readonly allowFallback?: boolean | undefined;
}

interface RawRecruitMember {
  readonly rosterName: string;
  readonly role: RecruitedMemberRole;
  readonly model: string;
  readonly effect: string;
  readonly allowSubagents: boolean;
  readonly brief: string;
}

const SWARM_RECRUIT_FENCE_RE = /```[ \t]*swarm-recruit[ \t]*\r?\n([\s\S]*?)```/gi;
const JSON_FENCE_RE = /```[ \t]*json[ \t]*\r?\n([\s\S]*?)```/gi;
const NO_RECRUITMENT_RE = /\bNO_RECRUITMENT_NEEDED\b/;
const VALID_ROSTER_NAME_RE = /^[a-z0-9][a-z0-9_-]{0,23}$/;
const MAX_FALLBACK_PLAN_CHARS = 24_000;

function readTrimmedString(record: Readonly<Record<string, unknown>>, key: string): string {
  const value = record[key];
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeRecruitedRole(rawRole: string): RecruitedMemberRole {
  const lower = rawRole.trim().toLowerCase();
  if (lower === 'verifier' || lower === 'reviewer') {
    return 'verifier';
  }
  if (lower === 'helper') {
    return 'helper';
  }
  return 'worker';
}

function parseRawRecruitMembersFromJson(rawJson: string): readonly RawRecruitMember[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson.trim());
  } catch {
    return null;
  }
  if (!isPlainRecord(parsed) || !Array.isArray(parsed.members)) {
    return null;
  }
  const results: RawRecruitMember[] = [];
  for (const item of parsed.members) {
    if (!isPlainRecord(item)) {
      continue;
    }
    const rawRole = readTrimmedString(item, 'role');
    const brief = readTrimmedString(item, 'brief');
    if (rawRole.length === 0 || brief.length === 0) {
      continue;
    }
    results.push({
      rosterName: readTrimmedString(item, 'rosterName'),
      role: normalizeRecruitedRole(rawRole),
      model: readTrimmedString(item, 'model'),
      effect: readTrimmedString(item, 'effect'),
      allowSubagents: item.allowSubagents === true,
      brief,
    });
  }
  return results.length > 0 ? results : null;
}

interface FenceMatch {
  readonly start: number;
  readonly end: number;
  readonly members: readonly RawRecruitMember[];
}

function findLastMatchingFence(text: string, pattern: RegExp): FenceMatch | null {
  const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
  const matcher = new RegExp(pattern.source, flags);
  let lastMatch: FenceMatch | null = null;
  let execResult: RegExpExecArray | null = matcher.exec(text);
  while (execResult !== null) {
    const inner = execResult[1] ?? '';
    const members = parseRawRecruitMembersFromJson(inner);
    if (members !== null) {
      lastMatch = {
        start: execResult.index,
        end: execResult.index + execResult[0].length,
        members,
      };
    }
    execResult = matcher.exec(text);
  }
  return lastMatch;
}

function stripRangeFromSummary(text: string, start: number, end: number): string {
  const before = text.slice(0, start).trimEnd();
  const after = text.slice(end).trimStart();
  if (before.length === 0) {
    return after;
  }
  if (after.length === 0) {
    return before;
  }
  return `${before}\n\n${after}`;
}

export function extractSwarmRecruitPayload(rawResponse: string): {
  readonly parsedMembers: readonly RawRecruitMember[] | null;
  readonly cleanSummary: string;
} {
  const trimmed = rawResponse.trim();
  if (trimmed.length === 0) {
    return { parsedMembers: null, cleanSummary: '' };
  }
  const recruitMatch =
    findLastMatchingFence(trimmed, SWARM_RECRUIT_FENCE_RE) ??
    findLastMatchingFence(trimmed, JSON_FENCE_RE);
  if (recruitMatch === null) {
    return { parsedMembers: null, cleanSummary: trimmed };
  }
  return {
    parsedMembers: recruitMatch.members,
    cleanSummary: stripRangeFromSummary(trimmed, recruitMatch.start, recruitMatch.end),
  };
}

function isForbiddenRosterName(name: string, usedNames: ReadonlySet<string>): boolean {
  return (
    name.length === 0 ||
    name === 'all' ||
    name === 'coordinator' ||
    name.startsWith('coordinator-') ||
    usedNames.has(name)
  );
}

function sanitizeRosterName(
  rawName: string,
  role: RecruitedMemberRole,
  usedNames: Set<string>,
): string {
  const cleaned = rawName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 24);
  if (VALID_ROSTER_NAME_RE.test(cleaned) && !isForbiddenRosterName(cleaned, usedNames)) {
    usedNames.add(cleaned);
    return cleaned;
  }
  const prefix = role === 'verifier' ? 'verifier' : role === 'helper' ? 'helper' : 'worker';
  let seq = 1;
  while (seq <= 99) {
    const candidate = `${prefix}-${String(seq)}`;
    if (!usedNames.has(candidate)) {
      usedNames.add(candidate);
      return candidate;
    }
    seq += 1;
  }
  const fallback = `${prefix}-${String(Date.now() % 10_000)}`;
  usedNames.add(fallback);
  return fallback;
}

export function requiredVerifierQuorumForAuthors(authorCount: number): number {
  if (authorCount <= 0) {
    return 0;
  }
  return Math.max(1, Math.ceil(authorCount / 4));
}

export function maxSettlingAuthorsForRemainingSlots(remainingSlots: number): number {
  if (remainingSlots <= 0) {
    return 0;
  }
  if (remainingSlots === 1) {
    return 1;
  }
  let best = 1;
  for (let candidate = 1; candidate <= remainingSlots; candidate += 1) {
    if (candidate + requiredVerifierQuorumForAuthors(candidate) <= remainingSlots) {
      best = candidate;
    }
  }
  return best;
}

function clampMembersToRemainingSlots(
  members: readonly RawRecruitMember[],
  remainingSlots: number,
): readonly RawRecruitMember[] {
  if (remainingSlots <= 0) {
    return [];
  }
  const verifiers = members.filter((m) => m.role === 'verifier');
  const workers = members.filter((m) => m.role !== 'verifier');
  if (remainingSlots >= 2 && workers.length > 0) {
    const maxWorkers = maxSettlingAuthorsForRemainingSlots(remainingSlots);
    const keptWorkers = workers.slice(0, maxWorkers);
    const maxVerifiers = Math.max(0, remainingSlots - keptWorkers.length);
    const keptVerifiers = verifiers.slice(0, maxVerifiers);
    return [...keptWorkers, ...keptVerifiers];
  }
  return members.slice(0, remainingSlots);
}

function ensureVerifierWhenRequired(
  members: readonly RawRecruitMember[],
  remainingSlots: number,
  planContext: string,
): readonly RawRecruitMember[] {
  const workers = members.filter((m) => m.role !== 'verifier');
  const verifiers = members.filter((m) => m.role === 'verifier');
  if (workers.length === 0 || remainingSlots < 2) {
    return members;
  }
  const maxWorkers = maxSettlingAuthorsForRemainingSlots(remainingSlots);
  const keptWorkers = workers.slice(0, maxWorkers);
  const requiredVerifiers = requiredVerifierQuorumForAuthors(keptWorkers.length);
  const maxVerifiers = Math.max(requiredVerifiers, remainingSlots - keptWorkers.length);
  const nextVerifiers: RawRecruitMember[] = [...verifiers.slice(0, maxVerifiers)];
  while (nextVerifiers.length < requiredVerifiers) {
    const verifierOrdinal = nextVerifiers.length + 1;
    nextVerifiers.push({
      rosterName: `verifier-${String(verifierOrdinal)}`,
      role: 'verifier',
      model: '',
      effect: '',
      allowSubagents: false,
      brief: buildFallbackVerifierBrief(planContext),
    });
  }
  return [...keptWorkers, ...nextVerifiers];
}

function truncatePlanContext(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length <= MAX_FALLBACK_PLAN_CHARS) {
    return trimmed;
  }
  return `${trimmed.slice(0, MAX_FALLBACK_PLAN_CHARS)}…`;
}

const SCOPED_VERIFICATION_RULE =
  'SCOPED VERIFICATION: Run targeted checks/tests ONLY for the specific crate, package, or files modified (e.g. `cargo check --locked -p <crate>`, `cargo test --locked -p <crate> --lib <filter>`, targeted `vitest`/`pytest`). NEVER run blind monorepo `make test`, `make ci`, `cargo test --workspace`, or `--all-targets` unless explicitly requested by the user.';

function buildFallbackWorkerBrief(
  workerIndex: number,
  totalWorkers: number,
  originalPrompt: string,
  coordinatorPlan: string,
): string {
  const rosterName = `worker-${String(workerIndex + 1)}`;
  const siblings = Array.from({ length: totalWorkers }, (_, idx) => `worker-${String(idx + 1)}`).filter(
    (name) => name !== rosterName,
  );
  const extractedFromCoordinator =
    totalWorkers > 1
      ? extractDedicatedWorkerSliceFromProse(coordinatorPlan, rosterName, siblings)
      : null;
  if (extractedFromCoordinator !== null) {
    return [extractedFromCoordinator, '', SCOPED_VERIFICATION_RULE].join('\n');
  }
  const extractedFromPrompt =
    totalWorkers > 1
      ? extractDedicatedWorkerSliceFromProse(originalPrompt, rosterName, siblings)
      : null;
  if (extractedFromPrompt !== null) {
    return [
      extractedFromPrompt,
      '',
      SCOPED_VERIFICATION_RULE,
      ...(coordinatorPlan.trim().length > 0
        ? ['', 'COORDINATOR NOTES:', truncatePlanContext(coordinatorPlan)]
        : []),
    ].join('\n');
  }
  const sliceLine =
    totalWorkers === 1
      ? 'Own end-to-end implementation, targeted tests, and verification for the coordinator plan below.'
      : `Own Slice ${String(workerIndex + 1)} of ${String(totalWorkers)} ONLY from the plan below. Do NOT edit files owned by ${siblings.map((n) => `@${n}`).join(', ')}.`;
  return [
    sliceLine,
    SCOPED_VERIFICATION_RULE,
    '',
    'COORDINATOR PLAN:',
    truncatePlanContext(coordinatorPlan),
    ...(originalPrompt.trim().length > 0 ? ['', 'USER GOAL:', originalPrompt.trim()] : []),
  ].join('\n');
}

function buildFallbackVerifierBrief(coordinatorPlan: string): string {
  const trimmedPlan = truncatePlanContext(coordinatorPlan);
  const lines = [
    'Independently inspect all worker changes, verify contract invariants, edge cases, and targeted test/build gates. Report concrete file:line findings and test receipts.',
    SCOPED_VERIFICATION_RULE,
  ];
  if (trimmedPlan.length > 0) {
    lines.push('', 'COORDINATOR PLAN REFERENCE:', trimmedPlan);
  }
  return lines.join('\n');
}

function synthesizeFallbackMembers(
  remainingSlots: number,
  originalPrompt: string,
  coordinatorPlan: string,
): readonly RawRecruitMember[] {
  if (remainingSlots <= 0 || (coordinatorPlan.trim().length === 0 && originalPrompt.trim().length === 0)) {
    return [];
  }
  const includeVerifier = remainingSlots >= 2;
  const maxWorkerBudget = includeVerifier
    ? maxSettlingAuthorsForRemainingSlots(remainingSlots)
    : 1;
  const explicitWorkerSlices = Math.max(
    countExplicitWorkerSlicesInProse(coordinatorPlan),
    countExplicitWorkerSlicesInProse(originalPrompt),
  );
  const workerCount =
    explicitWorkerSlices >= 1
      ? Math.min(explicitWorkerSlices, maxWorkerBudget)
      : remainingSlots === 1
        ? 1
        : Math.min(2, maxWorkerBudget);
  const synthesized: RawRecruitMember[] = [];
  for (let i = 0; i < workerCount; i += 1) {
    synthesized.push({
      rosterName: `worker-${String(i + 1)}`,
      role: 'worker',
      model: '',
      effect: '',
      allowSubagents: false,
      brief: buildFallbackWorkerBrief(i, workerCount, originalPrompt, coordinatorPlan),
    });
  }
  if (includeVerifier) {
    const verifierCount = requiredVerifierQuorumForAuthors(workerCount);
    for (let v = 0; v < verifierCount; v += 1) {
      synthesized.push({
        rosterName: `verifier-${String(v + 1)}`,
        role: 'verifier',
        model: '',
        effect: '',
        allowSubagents: false,
        brief: buildFallbackVerifierBrief(coordinatorPlan),
      });
    }
  }
  return synthesized;
}

function materializeRecruitedMembers(params: {
  readonly candidates: readonly RawRecruitMember[];
  readonly breakMonoculture: boolean;
  readonly recruitParams: PlanAutonomousRecruitmentParams;
}): readonly RecruitedSwarmMemberSpec[] {
  const { candidates, breakMonoculture, recruitParams } = params;
  const usedNames = new Set<string>([
    'coordinator',
    ...(recruitParams.existingRosterNames ?? []),
  ]);
  const roleOrdinals: Record<ModelAffinityRole, number> = {
    COORDINATOR: 0,
    LEADER_CANDIDATE: 0,
    WORKER: 0,
    VERIFIER: 0,
  };
  const usedModelsByRole: Record<ModelAffinityRole, Set<string>> = {
    COORDINATOR: new Set<string>(),
    LEADER_CANDIDATE: new Set<string>(),
    WORKER: new Set<string>(),
    VERIFIER: new Set<string>(),
  };
  const usedProvidersByRole: Record<ModelAffinityRole, Set<CliEngine>> = {
    COORDINATOR: new Set<CliEngine>([recruitParams.coordinatorProvider]),
    LEADER_CANDIDATE: new Set<CliEngine>(),
    WORKER: new Set<CliEngine>(),
    VERIFIER: new Set<CliEngine>([recruitParams.coordinatorProvider]),
  };

  return candidates.map((entry) => {
    const affinityRole = affinityRoleForMember(entry.role);
    roleOrdinals[affinityRole] += 1;
    const isTopSpecialist = isCoordinatorTopSpecialistForRole({
      coordinatorModelId: recruitParams.coordinatorModelId,
      role: entry.role,
      excludedModelIds: recruitParams.excludedModelIds,
      availableProviders: recruitParams.availableProviders,
    });
    const resolvedModel = resolveRecruitedMemberModel({
      rawModel: entry.model,
      rawEffect: entry.effect,
      role: entry.role,
      roleOrdinal: roleOrdinals[affinityRole],
      ignoreClonedCoordinatorModel: breakMonoculture && !isTopSpecialist,
      usedModelIds: usedModelsByRole[affinityRole],
      usedProviders: usedProvidersByRole[affinityRole],
      excludedModelIds: recruitParams.excludedModelIds,
      availableProviders: recruitParams.availableProviders,
      coordinatorModelId: recruitParams.coordinatorModelId,
      coordinatorProvider: recruitParams.coordinatorProvider,
      coordinatorEffect: recruitParams.coordinatorEffect,
    });
    usedModelsByRole[affinityRole].add(resolvedModel.modelId);
    usedProvidersByRole[affinityRole].add(resolvedModel.provider);
    return {
      rosterName: sanitizeRosterName(entry.rosterName, entry.role, usedNames),
      role: entry.role,
      provider: resolvedModel.provider,
      modelId: resolvedModel.modelId,
      effect: resolvedModel.effect,
      allowSubagents: entry.allowSubagents,
      brief: entry.brief,
    };
  });
}

/**
 * Parses `@coordinator`'s `swarm-recruit` fence (with resilient fallback when omitted),
 * enforces slot bounds, verifier inclusion, unique valid roster names, non-excluded canonical
 * models, and valid clamped effect tiers.
 */
export function planAutonomousRecruitment(
  params: PlanAutonomousRecruitmentParams,
): AutonomousRecruitmentPlan {
  const existingCount = Math.max(1, params.existingRosterNames?.length ?? 1);
  const remainingSlots = Math.max(0, params.maxMembers - existingCount);
  const { parsedMembers, cleanSummary } = extractSwarmRecruitPayload(params.coordinatorResponse);
  if (remainingSlots === 0) {
    return { cleanSummary, members: [], usedFallback: false };
  }

  const allowFallback = params.allowFallback !== false;
  let rawCandidates: readonly RawRecruitMember[] = [];
  let usedFallback = false;
  if (parsedMembers !== null) {
    rawCandidates = parsedMembers;
  } else if (allowFallback && cleanSummary.length > 0 && !NO_RECRUITMENT_RE.test(cleanSummary)) {
    rawCandidates = synthesizeFallbackMembers(remainingSlots, params.originalPrompt, cleanSummary);
    usedFallback = rawCandidates.length > 0;
  }

  if (rawCandidates.length === 0) {
    return { cleanSummary, members: [], usedFallback: false };
  }

  const bounded = enforceDisjointWorkerBriefs(
    clampMembersToRemainingSlots(rawCandidates, remainingSlots),
    cleanSummary,
  );
  const withVerifier = allowFallback
    ? ensureVerifierWhenRequired(bounded, remainingSlots, cleanSummary)
    : bounded;
  const breakMonoculture = isCoordinatorModelMonoculture({
    memberModels: bounded.map((m) => m.model),
    coordinatorModelId: params.coordinatorModelId,
    excludedModelIds: params.excludedModelIds,
    availableProviders: params.availableProviders,
  });

  return {
    cleanSummary,
    members: materializeRecruitedMembers({
      candidates: withVerifier,
      breakMonoculture,
      recruitParams: params,
    }),
    usedFallback,
  };
}
