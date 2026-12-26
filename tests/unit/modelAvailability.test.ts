import { describe, expect, it } from 'vitest';
import { decodeCliQuotasResponse } from '../../src/renderer/api/decoders';
import type { CliQuotasResponse, CliSettingsResponse } from '../../src/renderer/api/types';
import {
  buildModelAvailabilityMap,
  buildQuotaGroupSummaries,
  pickReplacementUsableModel,
} from '../../src/renderer/config/modelAvailability';
import {
  canonicalizeBenchmarkModelId,
  decodeModelCatalogResponse,
  findBenchmarkModelByIdOrName,
  getModelCatalogSnapshot,
  isRetiredBenchmarkModelId,
  migrateRetiredBenchmarkModelId,
} from '../../src/renderer/config/modelCatalog';
import { resolveAllowedBenchmarkModel } from '../../src/renderer/components/center/orchestrationPromptBuilders';
import { sessionToRequest } from '../../src/renderer/components/center/runDiscussion';

describe('modelAvailability', () => {
  it('classifies Codex low, Antigravity partial exhaustion, and native Claude Code Fable bucket isolation', () => {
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
      claude: {
        state: 'available',
        windows: [
          { bucket: 'all_models', durationMinutes: 300, usedPercent: 2, resetsAtSec: 1_795_275_085 },
          { bucket: 'all_models', durationMinutes: 10_080, usedPercent: 7, resetsAtSec: 1_795_861_885 },
          { bucket: 'fable', durationMinutes: 10_080, usedPercent: 100, resetsAtSec: 1_795_861_885 },
        ],
      },
      observedAtMs: 1_795_265_448_653,
    };

    const map = buildModelAvailabilityMap(getModelCatalogSnapshot().models, quotas, null, 'ko');
    const codex = map.get('gpt-6.2-sol');
    const gemini = map.get('gemini-4-hydrogen');
    const agyOpus = map.get('agy/claude-opus-5-5');
    const agySonnet = map.get('agy/claude-sonnet-5-5');
    const nativeFable = map.get('claude-fable-5-2');
    const nativeOpus56 = map.get('claude-opus-5-6');
    const nativeOpus = map.get('claude-opus-5-5');
    const nativeSonnet56 = map.get('claude-sonnet-5-6');
    const nativeSonnet = map.get('claude-sonnet-5-5');
    const helium = map.get('gemini-helium');

    expect(codex?.status).toBe('low');
    expect(codex?.usable).toBe(true);
    expect(codex?.badgeLabel).toBe('잔여 11%');

    expect(gemini?.status).toBe('available');
    expect(gemini?.usable).toBe(true);
    expect(gemini?.badgeLabel).toBe('잔여 85%');

    expect(agyOpus?.status).toBe('exhausted');
    expect(agyOpus?.usable).toBe(false);
    expect(agyOpus?.group).toBe('agy_claude');
    expect(agyOpus?.badgeLabel).toBe('한도 소진');
    expect(agyOpus?.resetLabel).not.toBeNull();
    expect(agySonnet?.status).toBe('exhausted');
    expect(agySonnet?.group).toBe('agy_claude');

    expect(nativeFable?.status).toBe('exhausted');
    expect(nativeFable?.usable).toBe(false);
    expect(nativeFable?.group).toBe('claude');
    expect(nativeOpus56?.status).toBe('available');
    expect(nativeOpus56?.group).toBe('claude');
    expect(nativeOpus?.status).toBe('available');
    expect(nativeOpus?.usable).toBe(true);
    expect(nativeOpus?.badgeLabel).toBe('잔여 93%');
    expect(nativeSonnet56?.status).toBe('available');
    expect(nativeSonnet56?.group).toBe('claude');
    expect(nativeSonnet?.status).toBe('available');
    expect(nativeSonnet?.group).toBe('claude');
    expect(helium?.status).toBe('available');
    expect(helium?.group).toBe('gemini');

    const summaries = buildQuotaGroupSummaries(quotas, null, 'ko');
    expect(summaries.map((item) => [item.group, item.label, item.usable, item.status, item.badgeLabel])).toEqual([
      ['codex', 'Codex', true, 'low', '잔여 11%'],
      ['antigravity', 'Antigravity', true, 'low', '잔여 85% (Claude 소진)'],
      ['claude', 'Claude', true, 'low', '잔여 93% (Fable 소진)'],
    ]);

    const replacement = pickReplacementUsableModel(
      getModelCatalogSnapshot().models,
      map,
      new Set(['gpt-6.2-sol']),
    );
    expect(replacement?.id).toBe('claude-opus-5-6');
  });

  it('unifies Antigravity summary, summarizes Claude Code quotas, decodes claude wire payloads, and normalizes epoch-0 reset timestamps to null', () => {
    const healthyQuotas: CliQuotasResponse = {
      codexState: 'available',
      primary: { usedPercent: 37, durationMinutes: 300, resetsAtSec: 0 },
      secondary: null,
      antigravity: {
        state: 'available',
        windows: [
          { group: 'gemini', durationMinutes: 300, remainingFraction: 0.917, resetsAtSec: 1_795_275_085 },
          { group: 'claude_gpt_oss', durationMinutes: 300, remainingFraction: 1, resetsAtSec: 0 },
        ],
      },
      claude: {
        state: 'available',
        windows: [
          { bucket: 'all_models', durationMinutes: 300, usedPercent: 2, resetsAtSec: 1_795_275_085 },
          { bucket: 'all_models', durationMinutes: 10_080, usedPercent: 7, resetsAtSec: 1_795_861_885 },
          { bucket: 'fable', durationMinutes: 10_080, usedPercent: 14, resetsAtSec: 0 },
        ],
      },
      observedAtMs: 1_795_265_448_653,
    };

    const map = buildModelAvailabilityMap(
      getModelCatalogSnapshot().models,
      healthyQuotas,
      null,
      'ko',
    );
    expect(map.get('gpt-6.2-sol')?.resetsAtSec).toBeNull();
    expect(map.get('gpt-6.2-sol')?.resetLabel).toBeNull();
    expect(map.get('agy/claude-opus-5-5')?.resetsAtSec).toBeNull();
    expect(map.get('agy/claude-opus-5-5')?.resetLabel).toBeNull();
    expect(map.get('claude-fable-5-2')?.resetsAtSec).toBeNull();
    expect(map.get('claude-fable-5-2')?.resetLabel).toBeNull();
    expect(map.get('claude-fable-5-2')?.badgeLabel).toBe('잔여 86%');

    const summaries = buildQuotaGroupSummaries(healthyQuotas, null, 'ko');
    expect(summaries.map((item) => [item.group, item.label, item.usable, item.status, item.badgeLabel])).toEqual([
      ['codex', 'Codex', true, 'available', '잔여 63%'],
      ['antigravity', 'Antigravity', true, 'available', '잔여 91.7%'],
      ['claude', 'Claude', true, 'available', '잔여 86%'],
    ]);
    expect(summaries[0]?.resetLabel).toBeNull();
    expect(summaries[2]?.resetLabel).toBeNull();

    const allExhaustedQuotas: CliQuotasResponse = {
      codexState: 'available',
      primary: { usedPercent: 20, durationMinutes: 300, resetsAtSec: 1_795_275_085 },
      secondary: null,
      antigravity: {
        state: 'available',
        windows: [
          { group: 'gemini', durationMinutes: 300, remainingFraction: 0, resetsAtSec: 0 },
          { group: 'claude_gpt_oss', durationMinutes: 10_080, remainingFraction: 0, resetsAtSec: 1_795_595_809 },
        ],
      },
      claude: {
        state: 'available',
        windows: [
          { bucket: 'all_models', durationMinutes: 300, usedPercent: 100, resetsAtSec: 1_795_595_809 },
        ],
      },
      observedAtMs: 1_795_265_448_653,
    };
    const exhaustedSummaries = buildQuotaGroupSummaries(allExhaustedQuotas, null, 'ko');
    expect(exhaustedSummaries[1]?.usable).toBe(false);
    expect(exhaustedSummaries[1]?.status).toBe('exhausted');
    expect(exhaustedSummaries[1]?.badgeLabel).toBe('한도 소진');
    expect(exhaustedSummaries[1]?.resetLabel).not.toBeNull();
    // Labels follow the explicit locale (the memo key in callers), not the ambient i18n language.
    const englishSummaries = buildQuotaGroupSummaries(allExhaustedQuotas, null, 'en');
    expect(englishSummaries[0]?.badgeLabel).toBe('80% left');
    expect(englishSummaries[1]?.resetLabel).toMatch(/^Resets /);
    expect(exhaustedSummaries[2]?.usable).toBe(false);
    expect(exhaustedSummaries[2]?.status).toBe('exhausted');
    expect(exhaustedSummaries[2]?.badgeLabel).toBe('한도 소진');

    // Decoder accepts explicit null, omitted claude (roll-forward), and strict claude windows
    const decodedNull = decodeCliQuotasResponse({
      codex_state: 'unavailable',
      primary: null,
      secondary: null,
      antigravity: null,
      claude: null,
      observed_at_ms: 1_795_265_448_653,
    });
    expect(decodedNull.claude).toBeNull();

    const decodedPresent = decodeCliQuotasResponse({
      codex_state: 'unavailable',
      primary: null,
      secondary: null,
      claude: {
        state: 'available',
        windows: [
          { bucket: 'all_models', duration_minutes: 300, used_percent: 2, resets_at_sec: 1_796_155_740 },
          { bucket: 'fable', duration_minutes: 10_080, used_percent: 14, resets_at_sec: null },
        ],
      },
      observed_at_ms: 1_795_265_448_653,
    });
    expect(decodedPresent.claude?.windows).toHaveLength(2);
    expect(decodedPresent.claude?.windows[1]?.bucket).toBe('fable');

  const codexUnreported = decodeCliQuotasResponse({
    codex_state: 'available',
    primary: null,
    secondary: null,
    codex_observed_at_ms: null,
    antigravity: {
      state: 'available',
      windows: [{
        group: 'gemini',
        duration_minutes: 10_080,
        remaining_fraction: 0.42,
        resets_at_sec: 1_796_155_740,
      }],
      observed_at_ms: null,
      rate_limit: null,
      error_code: null,
      issue: null,
    },
    claude: null,
    observed_at_ms: null,
  });
  expect(codexUnreported.codexIssue).toBe('unreported');
  expect(codexUnreported.codexObservedAtMs).toBeNull();
  expect(codexUnreported.antigravity?.windows[0]?.durationMinutes).toBe(10_080);
  expect(codexUnreported.antigravity?.windows[0]?.remainingFraction).toBe(0.42);
  expect(codexUnreported.antigravity?.observedAtMs).toBeNull();
  expect(codexUnreported.observedAtMs).toBeNull();

  const codexWindowTimes = decodeCliQuotasResponse({
    codex_state: 'available',
    primary: { used_percent: 25, duration_minutes: 10_080, resets_at_sec: null },
    secondary: null,
    codex_observed_at_ms: 111_000,
    codex_account_observed_at_ms: 222_000,
    antigravity: null,
    claude: null,
    observed_at_ms: null,
  });
  expect(codexWindowTimes.codexObservedAtMs).toBe(111_000);
  expect(codexWindowTimes.codexAccountObservedAtMs).toBe(222_000);

  const invalidCodex = decodeCliQuotasResponse({
    codex_state: 'available',
    primary: { used_percent: 101, duration_minutes: 300, resets_at_sec: null },
    secondary: null,
    antigravity: null,
    claude: {
      state: 'available',
      windows: [{ bucket: 'all_models', duration_minutes: 10_080, used_percent: 12, resets_at_sec: null }],
      observed_at_ms: 1_796_155_740_000,
    },
    observed_at_ms: 1_796_155_740_000,
  });
  expect(invalidCodex.codexIssue).toBe('invalid');
  expect(invalidCodex.primary).toBeNull();
  expect(invalidCodex.claude?.windows[0]?.usedPercent).toBe(12);
  });

  it('marks models unavailable when the underlying CLI executable is invalid or logged out', () => {
    const cliSettings: CliSettingsResponse = {
      detectedAtMs: 1_795_265_448_653,
      tools: [
        {
          tool: 'codex',
          displayName: 'Codex CLI',
          enabled: true,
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
          enabled: true,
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
        {
          tool: 'claude',
          displayName: 'Claude Code CLI (claude)',
          enabled: true,
          configuredPath: null,
          effectivePath: null,
          source: 'not_found',
          detectedCandidates: [],
          executableValid: false,
          version: null,
          loginState: 'unknown',
          loginDetail: 'Missing',
          jsonStreamMode: 'claude -p --output-format stream-json --verbose',
          notes: [],
        },
      ],
    };

    const models = getModelCatalogSnapshot().models;
    const map = buildModelAvailabilityMap(models, null, cliSettings, 'ko');
    expect(map.get('gpt-6.2-astra')?.usable).toBe(false);
    expect(map.get('gpt-6.2-astra')?.badgeLabel).toBe('로그인 필요');
    expect(map.get('gemini-4-neon')?.usable).toBe(false);
    expect(map.get('gemini-4-neon')?.badgeLabel).toBe('CLI 미연결');
    expect(map.get('claude-fable-5-2')?.usable).toBe(false);
    expect(map.get('claude-fable-5-2')?.badgeLabel).toBe('CLI 미연결');
    expect(pickReplacementUsableModel(models, map, new Set())).toBeNull();
  });

  it('canonicalizes legacy AGY & Claude Code model IDs and enforces no baked effort suffix on multi-effect entries', () => {
    expect(canonicalizeBenchmarkModelId('claude-opus-5-5-low')).toBe('claude-opus-5-5');
    expect(canonicalizeBenchmarkModelId('claude-opus-5-5-medium')).toBe('claude-opus-5-5');
    expect(canonicalizeBenchmarkModelId('claude-opus-5-5-high')).toBe('claude-opus-5-5');
    expect(canonicalizeBenchmarkModelId('claude-opus-5-5', 'agy')).toBe('agy/claude-opus-5-5');
    expect(canonicalizeBenchmarkModelId('claude-opus-5-5-high', 'agy')).toBe('agy/claude-opus-5-5');
    expect(canonicalizeBenchmarkModelId('claude/claude-fable-5-2')).toBe('claude-fable-5-2');
    expect(canonicalizeBenchmarkModelId('claude-sonnet-5-5-low')).toBe('claude-sonnet-5-5');
    expect(canonicalizeBenchmarkModelId('claude-sonnet-5-5-medium')).toBe('claude-sonnet-5-5');
    expect(canonicalizeBenchmarkModelId('claude-sonnet-5-5-high')).toBe('claude-sonnet-5-5');
    expect(canonicalizeBenchmarkModelId('gpt-6.2-astra')).toBe('gpt-6.2-astra');
    expect(findBenchmarkModelByIdOrName('claude-opus-5-5', 'agy')?.id).toBe('agy/claude-opus-5-5');
    expect(findBenchmarkModelByIdOrName('claude-opus-5-5')?.provider).toBe('claude');

    const catalog = getModelCatalogSnapshot();
    expect(catalog.models).toHaveLength(19);
    const codexIds = catalog.models.filter((m) => m.provider === 'codex').map((m) => m.id);
    const agyIds = catalog.models.filter((m) => m.provider === 'agy').map((m) => m.id);
    const claudeIds = catalog.models.filter((m) => m.provider === 'claude').map((m) => m.id);
    expect(codexIds).toEqual([
      'gpt-6.2-sol',
      'gpt-6.2-astra',
      'gpt-6.3-astra',
      'gpt-6.1-terra',
      'gpt-6.1-sol',
      'gpt-6-astra',
      'gpt-6-luna',
    ]);
    expect(agyIds).toEqual([
      'agy/claude-opus-5-5',
      'agy/claude-sonnet-5-5',
      'gemini-4-hydrogen',
      'gemini-4-neon',
      'gemini-4-carbon',
      'gemini-helium',
    ]);
    expect(claudeIds).toEqual([
      'claude-fable-5-2',
      'claude-opus-5-6',
      'claude-opus-5-5',
      'claude-sonnet-5-6',
      'claude-sonnet-5-5',
      'claude-haiku-5-5',
    ]);
    expect(catalog.discussionAssistantModels.map((m) => m.id)).toEqual([
      'gpt-6.1-terra',
      'gpt-6-luna',
      'gemini-4-hydrogen',
      'gemini-4-neon',
      'gemini-helium',
      'claude-sonnet-5-6',
      'claude-sonnet-5-5',
      'claude-haiku-5-5',
    ]);
    for (const model of catalog.models.filter((m) => m.provider === 'agy' || m.provider === 'claude')) {
      expect(model.id).not.toMatch(/-(?:low|medium|high|xhigh|max|extra)$/i);
    }

    const baseRoleAffinity = { COORDINATOR: 80, LEADER_CANDIDATE: 80, WORKER: 80, VERIFIER: 80 };
    const badBakedSuffixPayload = {
      schemaVersion: 1,
      catalogVersion: 'test-1',
      defaultModelId: 'claude-opus-5-5-high',
      defaultDiscussionAssistantModelId: 'claude-opus-5-5-high',
      discussionAssistantModelIds: ['claude-opus-5-5-high'],
      discussionSeatDefaults: {
        a: 'claude-opus-5-5-high',
        moderator: 'claude-opus-5-5-high',
        b: 'claude-opus-5-5-high',
      },
      effectTitles: { low: 'Low', medium: 'Medium', high: 'High' },
      effectRunnerEfforts: { low: 'low', medium: 'medium', high: 'high' },
      models: [
        {
          id: 'claude-opus-5-5-high',
          provider: 'agy',
          displayName: 'Claude Opus 5.5',
          supportsFastMode: false,
          strengthLabel: 'Design',
          effects: ['low', 'medium', 'high'],
          defaultEffect: 'high',
          roleAffinity: baseRoleAffinity,
          recommendedEffects: {
            COORDINATOR: 'high',
            LEADER_CANDIDATE: 'high',
            WORKER: 'high',
            VERIFIER: 'high',
          },
        },
      ],
    };
    expect(() => decodeModelCatalogResponse(badBakedSuffixPayload)).toThrow(
      /must not bake an effort suffix/i,
    );

    const retiredPayload = {
      schemaVersion: 1,
      catalogVersion: 'test-2',
      defaultModelId: 'gpt-6-sol',
      defaultDiscussionAssistantModelId: 'gpt-6-sol',
      discussionAssistantModelIds: ['gpt-6-sol'],
      discussionSeatDefaults: { a: 'gpt-6-sol', moderator: 'gpt-6-sol', b: 'gpt-6-sol' },
      effectTitles: { high: 'High' },
      effectRunnerEfforts: { high: 'high' },
      models: [
        {
          id: 'gpt-6-sol',
          provider: 'codex',
          displayName: 'GPT-6 Sol',
          supportsFastMode: true,
          strengthLabel: 'Review',
          effects: ['high'],
          defaultEffect: 'high',
          roleAffinity: baseRoleAffinity,
          recommendedEffects: {
            COORDINATOR: 'high',
            LEADER_CANDIDATE: 'high',
            WORKER: 'high',
            VERIFIER: 'high',
          },
        },
      ],
    };
    expect(() => decodeModelCatalogResponse(retiredPayload)).toThrow(/Retired model id/i);
  });

  it('retires gpt-5.6*, gpt-6-sol, gemini-3.8-flash*, and gemini-4-argon* without affecting active models and migrates persisted UI seats', () => {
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
      'gemini-4-argon',
      'gemini-4-argon-high',
      'Gemini 4 Argon',
      'agy/gemini-4-argon',
      'agy/gemini-4-argon:high',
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
      'gemini-helium',
      'claude-opus-5-6',
      'claude-sonnet-5-6',
    ]) {
      expect(isRetiredBenchmarkModelId(active)).toBe(false);
      expect(findBenchmarkModelByIdOrName(active)?.id).toBe(active);
    }

    expect(migrateRetiredBenchmarkModelId('gpt-5.6-sol')).toBe('gpt-6.1-sol');
    expect(migrateRetiredBenchmarkModelId('gpt-6-sol')).toBe('gpt-6.1-sol');
    expect(migrateRetiredBenchmarkModelId('gpt-6-sol-xhigh')).toBe('gpt-6.1-sol');
    expect(migrateRetiredBenchmarkModelId('GPT-6 Sol')).toBe('gpt-6.1-sol');
    expect(migrateRetiredBenchmarkModelId('gpt-5.6-terra')).toBe('gpt-6.1-terra');
    expect(migrateRetiredBenchmarkModelId('gemini-3.8-flash')).toBe('gemini-helium');
    expect(migrateRetiredBenchmarkModelId('gemini-3-8-flash-high')).toBe('gemini-helium');
    expect(migrateRetiredBenchmarkModelId('agy/gemini-3.8-flash')).toBe('gemini-helium');
    expect(migrateRetiredBenchmarkModelId('gemini-4-argon')).toBe('gemini-helium');
    expect(migrateRetiredBenchmarkModelId('gemini-4-argon-high')).toBe('gemini-helium');
    expect(migrateRetiredBenchmarkModelId('agy/gemini-4-argon')).toBe('gemini-helium');

    expect(resolveAllowedBenchmarkModel('gpt-6-sol').id).toBe('gpt-6.1-sol');
    expect(resolveAllowedBenchmarkModel('gpt-5.6-terra').id).toBe('gpt-6.1-terra');
    expect(resolveAllowedBenchmarkModel('gemini-3.8-flash').id).toBe('gemini-helium');
    expect(resolveAllowedBenchmarkModel('gemini-4-argon').id).toBe('gemini-helium');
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
    expect(hydrated.models.b.id).toBe('gemini-helium');
  });
});
