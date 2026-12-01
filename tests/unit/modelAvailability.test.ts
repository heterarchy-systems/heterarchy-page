import { describe, expect, it } from 'vitest';
import type { CliQuotasResponse, CliSettingsResponse } from '../../src/renderer/api/types';
import {
  buildModelAvailabilityMap,
  buildQuotaGroupSummaries,
  pickReplacementUsableModel,
} from '../../src/renderer/config/modelAvailability';
import {
  BENCHMARK_MODELS,
  canonicalizeBenchmarkModelId,
  findBenchmarkModelByIdOrName,
  isRetiredBenchmarkModelId,
  migrateRetiredBenchmarkModelId,
  parseModelCatalogYaml,
  resolveMigratedBenchmarkModel,
} from '../../src/renderer/config/modelCatalog';
import { resolveAllowedBenchmarkModel } from '../../src/renderer/components/center/orchestrationPromptBuilders';
import { sessionToRequest } from '../../src/renderer/components/center/runDiscussion';

describe('modelAvailability', () => {
  it('classifies Codex low quota, Gemini available quota, and Claude exhausted quota from live Gateway telemetry', () => {
    const quotas: CliQuotasResponse = {
      codexState: 'available',
      primary: { usedPercent: 89, durationMinutes: 10_080, resetsAtSec: 1_795_668_966 },
      secondary: null,
      antigravity: {
        state: 'available',
        windows: [
          { group: 'gemini', durationMinutes: 300, remainingFraction: 0.85, resetsAtSec: 1_795_275_085 },
          { group: 'gemini', durationMinutes: 10_080, remainingFraction: 0.95, resetsAtSec: 1_795_861_885 },
          { group: 'claude_gpt_oss', durationMinutes: 300, remainingFraction: null, resetsAtSec: null },
          { group: 'claude_gpt_oss', durationMinutes: 10_080, remainingFraction: 0, resetsAtSec: 1_795_595_809 },
        ],
      },
      observedAtMs: 1_795_265_448_653,
    };

    const map = buildModelAvailabilityMap(BENCHMARK_MODELS, quotas, null);
    const codex = map.get('gpt-6.2-sol');
    const gemini = map.get('gemini-4-hydrogen');
    const claude = map.get('claude-opus-5-5');
    const sonnet = map.get('claude-sonnet-5-5');
    const argon = map.get('gemini-4-argon');

    expect(codex?.status).toBe('low');
    expect(codex?.usable).toBe(true);
    expect(codex?.badgeLabel).toBe('잔여 11%');

    expect(gemini?.status).toBe('available');
    expect(gemini?.usable).toBe(true);
    expect(gemini?.badgeLabel).toBe('잔여 85%');

    expect(claude?.status).toBe('exhausted');
    expect(claude?.usable).toBe(false);
    expect(claude?.badgeLabel).toBe('한도 소진');
    expect(claude?.resetLabel).not.toBeNull();
    expect(sonnet?.status).toBe('exhausted');
    expect(sonnet?.group).toBe('claude');
    expect(argon?.status).toBe('available');
    expect(argon?.group).toBe('gemini');

    const summaries = buildQuotaGroupSummaries(quotas, null);
    expect(summaries.map((item) => [item.group, item.usable, item.badgeLabel])).toEqual([
      ['codex', true, '잔여 11%'],
      ['gemini', true, '잔여 85%'],
      ['claude', false, '한도 소진'],
    ]);

    const replacement = pickReplacementUsableModel(BENCHMARK_MODELS, map, new Set(['gpt-6.2-sol']));
    expect(replacement?.id.startsWith('gemini-')).toBe(true);
  });

  it('marks models unavailable when the underlying CLI executable is invalid or logged out', () => {
    const cliSettings: CliSettingsResponse = {
      detectedAtMs: 1_795_265_448_653,
      tools: [
        {
          tool: 'codex',
          displayName: 'Codex CLI',
          configuredPath: null,
          effectivePath: '/usr/local/bin/codex',
          source: 'path',
          detectedCandidates: [],
          executableValid: true,
          version: '0.169.1',
          loginState: 'logged_out',
          loginDetail: 'Not logged in',
          jsonStreamMode: 'codex exec --json',
          notes: [],
        },
        {
          tool: 'agy',
          displayName: 'Antigravity CLI (agy)',
          configuredPath: null,
          effectivePath: null,
          source: 'not_found',
          detectedCandidates: [],
          executableValid: false,
          version: null,
          loginState: 'unknown',
          loginDetail: 'Missing',
          jsonStreamMode: 'agy --output-format stream-json',
          notes: [],
        },
      ],
    };

    const map = buildModelAvailabilityMap(BENCHMARK_MODELS, null, cliSettings);
    expect(map.get('gpt-6.2-astra')?.usable).toBe(false);
    expect(map.get('gpt-6.2-astra')?.badgeLabel).toBe('로그인 필요');
    expect(map.get('gemini-4-neon')?.usable).toBe(false);
    expect(map.get('gemini-4-neon')?.badgeLabel).toBe('CLI 미연결');
    expect(pickReplacementUsableModel(BENCHMARK_MODELS, map, new Set())).toBeNull();
  });

  it('canonicalizes legacy AGY model IDs and enforces no baked effort suffix on multi-effect AGY catalog entries', () => {
    expect(canonicalizeBenchmarkModelId('claude-opus-5-5-low')).toBe('claude-opus-5-5');
    expect(canonicalizeBenchmarkModelId('claude-opus-5-5-medium')).toBe('claude-opus-5-5');
    expect(canonicalizeBenchmarkModelId('claude-opus-5-5-high')).toBe('claude-opus-5-5');
    expect(canonicalizeBenchmarkModelId('claude-sonnet-5-5-low')).toBe('claude-sonnet-5-5');
    expect(canonicalizeBenchmarkModelId('claude-sonnet-5-5-medium')).toBe('claude-sonnet-5-5');
    expect(canonicalizeBenchmarkModelId('claude-sonnet-5-5-high')).toBe('claude-sonnet-5-5');
    expect(canonicalizeBenchmarkModelId('gpt-6.2-astra')).toBe('gpt-6.2-astra');

    // Active 12-model catalog (6 Codex + 6 AGY) excludes retired models while keeping 6.1/6.2 Sol
    expect(BENCHMARK_MODELS).toHaveLength(12);
    const codexIds = BENCHMARK_MODELS.filter((m) => m.provider === 'codex').map((m) => m.id);
    const agyIds = BENCHMARK_MODELS.filter((m) => m.provider === 'agy').map((m) => m.id);
    expect(codexIds).toEqual([
      'gpt-6.2-sol',
      'gpt-6.2-astra',
      'gpt-6.1-terra',
      'gpt-6.1-sol',
      'gpt-6-astra',
      'gpt-6-luna',
    ]);
    expect(agyIds).toEqual([
      'claude-opus-5-5',
      'claude-sonnet-5-5',
      'gemini-4-hydrogen',
      'gemini-4-neon',
      'gemini-4-carbon',
      'gemini-4-argon',
    ]);
    for (const model of BENCHMARK_MODELS.filter((m) => m.provider === 'agy')) {
      expect(model.id).not.toMatch(/-(?:low|medium|high|xhigh|max|extra)$/i);
    }

    const badYaml = [
      'defaultModelId: claude-opus-5-5-high',
      'models:',
      '  - id: claude-opus-5-5-high',
      '    provider: agy',
      '    displayName: Claude Opus 5.5',
      '    effects:',
      '      - low',
      '      - medium',
      '      - high',
      '    defaultEffect: high',
    ].join('\n');
    expect(() => parseModelCatalogYaml(badYaml)).toThrow(/must not bake an effort suffix/i);

    const retiredYaml = [
      'defaultModelId: gpt-6-sol',
      'models:',
      '  - id: gpt-6-sol',
      '    provider: codex',
      '    displayName: GPT-6 Sol',
      '    effects: [high]',
      '    defaultEffect: high',
    ].join('\n');
    expect(() => parseModelCatalogYaml(retiredYaml)).toThrow(/Retired model id/i);
  });

  it('retires gpt-5.6*, gpt-6-sol, and gemini-3.8-flash* without affecting gpt-6.1-sol/6.2-sol and migrates persisted UI seats', () => {
    for (const retired of [
      'gpt-5.6-sol',
      'gpt-5.6-terra',
      'gpt-5.4',
      'gpt-6-sol',
      'gpt-6-sol-high',
      'GPT-6 Sol',
      'gemini-3.8-flash',
      'gemini-3-8-flash',
      'gemini-3-8-flash-high',
      'Gemini 3.8 Flash',
    ]) {
      expect(isRetiredBenchmarkModelId(retired)).toBe(true);
      expect(findBenchmarkModelByIdOrName(retired)).toBeUndefined();
    }

    for (const active of [
      'gpt-6.1-sol',
      'gpt-6.2-sol',
      'gpt-6.1-terra',
      'gpt-6-astra',
      'gpt-6-luna',
      'gemini-4-argon',
    ]) {
      expect(isRetiredBenchmarkModelId(active)).toBe(false);
      expect(findBenchmarkModelByIdOrName(active)?.id).toBe(active);
    }

    expect(migrateRetiredBenchmarkModelId('gpt-5.6-sol')).toBe('gpt-6.1-sol');
    expect(migrateRetiredBenchmarkModelId('gpt-6-sol')).toBe('gpt-6.1-sol');
    expect(migrateRetiredBenchmarkModelId('gpt-6-sol-xhigh')).toBe('gpt-6.1-sol');
    expect(migrateRetiredBenchmarkModelId('GPT-6 Sol')).toBe('gpt-6.1-sol');
    expect(migrateRetiredBenchmarkModelId('gpt-5.6-terra')).toBe('gpt-6.1-terra');
    expect(migrateRetiredBenchmarkModelId('gemini-3.8-flash')).toBe('gemini-4-argon');
    expect(migrateRetiredBenchmarkModelId('gemini-3-8-flash-high')).toBe('gemini-4-argon');
    expect(resolveMigratedBenchmarkModel('gpt-6-sol')?.id).toBe('gpt-6.1-sol');
    expect(resolveMigratedBenchmarkModel('gemini-3-8-flash')?.id).toBe('gemini-4-argon');

    expect(resolveAllowedBenchmarkModel('gpt-6-sol').id).toBe('gpt-6.1-sol');
    expect(resolveAllowedBenchmarkModel('gpt-5.6-terra').id).toBe('gpt-6.1-terra');
    expect(resolveAllowedBenchmarkModel('gemini-3.8-flash').id).toBe('gemini-4-argon');
    expect(resolveAllowedBenchmarkModel('gpt-6-sol', ['gpt']).provider).toBe('agy');

    const hydrated = sessionToRequest({
      sessionId: 'disc-legacy-retired',
      requestId: 'req-legacy',
      title: 'Legacy retired seat test',
      goal: 'Migrate retired seats gracefully',
      presetId: 'standard-debate',
      harnessVersion: '2.0.0',
      status: 'completed',
      workspaceId: null,
      workspaceName: null,
      workspacePath: null,
      models: {
        a: { id: 'gpt-6-sol', label: 'GPT-6 Sol', provider: 'codex', modelId: 'gpt-6-sol', effect: 'xhigh' },
        moderator: { id: 'gpt-5.6-terra', label: 'GPT-5.6 Terra', provider: 'codex', modelId: 'gpt-5.6-terra', effect: 'medium' },
        b: { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', provider: 'agy', modelId: 'gemini-3.8-flash', effect: 'high' },
      },
      attachedSkills: [],
      enableWebSearch: true,
      roundCounter: 1,
      maxRounds: 2,
      steps: [],
      activeStep: null,
      activeSteps: [],
      turns: [],
      liveEvents: [],
      unavailableMessage: null,
      stoppedByUser: false,
      pendingInterventionsCount: 0,
      favorite: false,
      revision: 1,
      startedAtMs: 1_795_000_000_000,
      stepStartedAtMs: 1_795_000_000_000,
      createdAtMs: 1_795_000_000_000,
      updatedAtMs: 1_795_000_000_000,
    });
    expect(hydrated.models.a.id).toBe('gpt-6.1-sol');
    expect(hydrated.models.moderator.id).toBe('gpt-6.1-terra');
    expect(hydrated.models.b.id).toBe('gemini-4-argon');
  });
});
