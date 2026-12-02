import {
  BENCHMARK_MODELS,
  DEFAULT_BENCHMARK_MODEL,
  canonicalizeBenchmarkModelId,
  clampBenchmarkModelEffect,
  isExcludedBenchmarkModelId,
  migrateRetiredBenchmarkModelId,
  type BenchmarkModelSpec,
} from './modelCatalog';

export interface ActiveModelPolicySummary {
  readonly coordinatorModelId: string;
  readonly coordinatorEffect?: string | undefined;
  readonly workerModelId?: string | undefined;
  readonly verifierModelId?: string | undefined;
}

interface PrescriptionPattern {
  readonly family: 'gpt' | 'gemini' | 'claude';
  readonly role: 'coordinator' | 'worker' | 'verifier';
  readonly regex: RegExp;
}

const KNOWN_PRESCRIPTION_PATTERNS: readonly PrescriptionPattern[] = [
  {
    family: 'gpt',
    role: 'coordinator',
    regex: /\b(?:Main\s*\(\s*)?gpt-6(?:\.[0-9]+)?-astra(?:\/[a-z]+)?\s*\)?/gi,
  },
  {
    family: 'gpt',
    role: 'verifier',
    regex: /\b(?:Sol\s*\(\s*)?gpt-6(?:\.[0-9]+)?-sol(?:\/[a-z]+)?\s*\)?/gi,
  },
  {
    family: 'gpt',
    role: 'worker',
    regex: /\b(?:Luna\s*\(\s*)?gpt-6(?:\.[0-9]+)?-luna(?:\/[a-z]+)?\s*\)?/gi,
  },
  {
    family: 'gpt',
    role: 'worker',
    regex: /\bgpt-5(?:\.[0-9]+)?(?:-[a-z0-9]+)?(?:\/[a-z]+)?\b/gi,
  },
  {
    family: 'gpt',
    role: 'coordinator',
    regex: /\bAstra\/(?:low|medium|high|xhigh|ultra|max)\b/g,
  },
  {
    family: 'gpt',
    role: 'verifier',
    regex: /\bSol\/(?:low|medium|high|xhigh|ultra|max)\b/g,
  },
  {
    family: 'gpt',
    role: 'worker',
    regex: /\bLuna\/(?:low|medium|high|xhigh|ultra|max)\b/g,
  },
  {
    family: 'gemini',
    role: 'coordinator',
    regex: /\bgemini-4-(?:argon|hydrogen|carbon|neon)(?:-[a-z]+)?(?:\/[a-z]+)?\b/gi,
  },
  {
    family: 'gemini',
    role: 'worker',
    regex: /\bgemini-3[.-]8-flash(?:-[a-z]+)?(?:\/[a-z]+)?\b/gi,
  },
  {
    family: 'claude',
    role: 'coordinator',
    regex: /\b(?:agy\/)?claude-(?:fable-5-2|opus-5-5)(?:-[a-z]+)?(?:\/[a-z]+)?\b/gi,
  },
  {
    family: 'claude',
    role: 'worker',
    regex: /\b(?:agy\/)?claude-(?:sonnet|haiku)-5-5(?:-[a-z]+)?(?:\/[a-z]+)?\b/gi,
  },
];

const MODEL_OVERRIDE_MARKER = '[MODEL POLICY OVERRIDE]';

function isFamilyExcluded(
  family: 'gpt' | 'gemini' | 'claude',
  excludedModelIds: readonly string[],
): boolean {
  const probes: Readonly<Record<'gpt' | 'gemini' | 'claude', readonly string[]>> = {
    gpt: ['gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6-luna'],
    gemini: ['gemini-4-argon', 'gemini-4-hydrogen', 'gemini-4-carbon', 'gemini-4-neon'],
    claude: [
      'claude-fable-5-2',
      'claude-opus-5-5',
      'claude-sonnet-5-5',
      'claude-haiku-5-5',
      'agy/claude-opus-5-5',
      'agy/claude-sonnet-5-5',
    ],
  };
  return probes[family].every((probe) => isExcludedBenchmarkModelId(probe, excludedModelIds));
}

function pickBestRoleModel(
  role: 'COORDINATOR' | 'WORKER' | 'VERIFIER',
  excludedModelIds: readonly string[] | undefined,
): BenchmarkModelSpec {
  const allowed = BENCHMARK_MODELS.filter(
    (model) => !isExcludedBenchmarkModelId(model.id, excludedModelIds),
  );
  const pool = allowed.length > 0 ? allowed : [DEFAULT_BENCHMARK_MODEL];
  const ranked = [...pool].sort((a, b) => {
    const diff = b.roleAffinity[role] - a.roleAffinity[role];
    return diff !== 0 ? diff : a.id.localeCompare(b.id);
  });
  return ranked[0] ?? DEFAULT_BENCHMARK_MODEL;
}

/**
 * Resolves the Coordinator model/effect when switching execution model modes or exclusions:
 * keeps the user's current model if allowed, otherwise promotes the highest Coordinator-affinity
 * allowed model (e.g. `claude-opus-5-5 · high` for `Claude 전용`).
 */
export function resolveCoordinatorSelectionForExclusions(
  preferredModelId: string,
  preferredEffect: string | undefined,
  excludedModelIds: readonly string[] | undefined,
): { readonly model: BenchmarkModelSpec; readonly effect: string } {
  const canonical = migrateRetiredBenchmarkModelId(preferredModelId);
  const exact = BENCHMARK_MODELS.find((m) => m.id === canonical);
  if (exact !== undefined && !isExcludedBenchmarkModelId(exact.id, excludedModelIds)) {
    return {
      model: exact,
      effect: clampBenchmarkModelEffect(exact, preferredEffect ?? ''),
    };
  }
  const recommended = pickBestRoleModel('COORDINATOR', excludedModelIds);
  const recEffect = recommended.recommendedEffects.COORDINATOR ?? recommended.defaultEffect;
  return {
    model: recommended,
    effect: clampBenchmarkModelEffect(recommended, recEffect),
  };
}

function buildRoleLabels(
  excludedModelIds: readonly string[],
  policy: ActiveModelPolicySummary | undefined,
): { readonly coordinator: string; readonly worker: string; readonly verifier: string } {
  const fallbackCoord = pickBestRoleModel('COORDINATOR', excludedModelIds);
  const fallbackWorker = pickBestRoleModel('WORKER', excludedModelIds);
  const fallbackVerifier = pickBestRoleModel('VERIFIER', excludedModelIds);
  const coordId =
    policy !== undefined && !isExcludedBenchmarkModelId(policy.coordinatorModelId, excludedModelIds)
      ? canonicalizeBenchmarkModelId(policy.coordinatorModelId)
      : fallbackCoord.id;
  const workerId =
    policy?.workerModelId !== undefined &&
    !isExcludedBenchmarkModelId(policy.workerModelId, excludedModelIds)
      ? canonicalizeBenchmarkModelId(policy.workerModelId)
      : fallbackWorker.id;
  const verifierId =
    policy?.verifierModelId !== undefined &&
    !isExcludedBenchmarkModelId(policy.verifierModelId, excludedModelIds)
      ? canonicalizeBenchmarkModelId(policy.verifierModelId)
      : fallbackVerifier.id;
  const coordEffect = policy?.coordinatorEffect?.trim();
  return {
    coordinator: coordEffect !== undefined && coordEffect.length > 0 ? `${coordId}/${coordEffect}` : coordId,
    worker: workerId,
    verifier: verifierId,
  };
}

function replaceExcludedPrescriptionsInSegment(
  segment: string,
  excludedModelIds: readonly string[],
  labels: { readonly coordinator: string; readonly worker: string; readonly verifier: string },
): { readonly text: string; readonly replacedCount: number } {
  let text = segment;
  let replacedCount = 0;

  for (const rule of KNOWN_PRESCRIPTION_PATTERNS) {
    if (!isFamilyExcluded(rule.family, excludedModelIds)) {
      continue;
    }
    const replacement = labels[rule.role];
    const next = text.replace(rule.regex, () => {
      replacedCount += 1;
      return replacement;
    });
    text = next;
  }

  for (const model of BENCHMARK_MODELS) {
    if (!isExcludedBenchmarkModelId(model.id, excludedModelIds)) {
      continue;
    }
    const escaped = model.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const exactRe = new RegExp(`\\b${escaped}(?:\\/[a-z]+)?\\b`, 'gi');
    const replacement =
      model.roleAffinity.VERIFIER >= model.roleAffinity.WORKER ? labels.verifier : labels.worker;
    text = text.replace(exactRe, () => {
      replacedCount += 1;
      return replacement;
    });
  }

  return { text, replacedCount };
}

/**
 * Strips or overrides stale excluded-model prescriptions (e.g. `Main(gpt-6-astra/high)`,
 * `gpt-6.1-sol`, `gpt-6-luna/max`) outside fenced code blocks when `excludedModelIds` is active,
 * and prepends a clear `[MODEL POLICY OVERRIDE]` header so autonomous agents honor active mode.
 */
export function sanitizePromptModelPrescriptions(
  prompt: string,
  excludedModelIds: readonly string[] | undefined,
  policy?: ActiveModelPolicySummary,
): string {
  if (excludedModelIds === undefined || excludedModelIds.length === 0 || prompt.trim().length === 0) {
    return prompt;
  }
  const labels = buildRoleLabels(excludedModelIds, policy);
  const parts = prompt.split(/(```[\s\S]*?```)/g);
  let totalReplaced = 0;
  const rewritten = parts
    .map((part, idx) => {
      if (idx % 2 === 1) {
        return part;
      }
      const res = replaceExcludedPrescriptionsInSegment(part, excludedModelIds, labels);
      totalReplaced += res.replacedCount;
      return res.text;
    })
    .join('');

  if (totalReplaced === 0 || rewritten.includes(MODEL_OVERRIDE_MARKER)) {
    return rewritten;
  }
  const header = `${MODEL_OVERRIDE_MARKER} Excluded models MUST NOT be requested or spawned. Active allowed roles -> Coordinator: ${labels.coordinator}, Worker: ${labels.worker}, Verifier: ${labels.verifier}.`;
  return `${header}\n\n${rewritten}`;
}
