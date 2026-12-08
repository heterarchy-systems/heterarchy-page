import { describe, expect, it, vi } from 'vitest';
import { expectRecord } from '../../src/shared/decode';
import {
  decodeCliSettingsResponse,
  decodeDagRun,
} from '../../src/renderer/api/decoders';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { runComposerDag, type ComposerDagRunObserver } from '../../src/renderer/api/runComposerDag';
import type {
  CliQuotasResponse,
  CliSettingsResponse,
  ForgeWorkspaceScope,
  OrganizationLedgerSnapshot,
  OrganizationTeamLedgerView,
  RegisteredWorkspaceScope,
} from '../../src/renderer/api/types';
import { computeProviderExclusionBatch } from '../../src/renderer/components/center/excludedModelBatch';
import {
  resolveTeamDiscussionPreset,
  resolveTeamExecutionRoleMapping,
} from '../../src/renderer/components/center/organizationTeamExecution';
import type { AgentProfileView } from '../../src/renderer/components/types/uiModels';
import {
  buildModelAvailabilityMap,
  buildQuotaGroupSummaries,
  collectUnavailableExecutionModelModes,
  collectUnavailableModelIds,
} from '../../src/renderer/config/modelAvailability';
import { getModelCatalogSnapshot } from '../../src/renderer/config/modelCatalog';
import {
  parseLocationId,
  parseLocationRevision,
  parseScopeRevision,
  parseWorkspaceId,
  parseWorkspaceRevision,
} from '../../src/shared/ids';

const WORKSPACE_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const LOCATION_ID = parseLocationId('22222222-2222-4222-8222-222222222222');
const TEAM_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const RUN_ID = '55555555-5555-4555-8555-555555555555';

function makeWireCliTool(
  tool: 'codex' | 'agy' | 'claude',
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    tool,
    display_name: tool === 'codex' ? 'Codex CLI' : tool === 'agy' ? 'Antigravity CLI (agy)' : 'Claude Code CLI (claude)',
    configured_path: null,
    effective_path: `/opt/homebrew/bin/${tool}`,
    source: 'path',
    detected_candidates: [`/opt/homebrew/bin/${tool}`],
    executable_valid: true,
    version: '1.0.0',
    login_state: 'logged_in',
    login_detail: 'Logged in',
    json_stream_mode: 'jsonl',
    notes: [],
    ...overrides,
  };
}

function makeWireDagRun(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    dagRunId: RUN_ID,
    workspaceId: WORKSPACE_ID,
    title: 'Team run',
    state: 'SETTLED',
    maxMembers: 6,
    maxSpawnDepth: 2,
    maxTotalTurns: 24,
    totalTurnsUsed: 3,
    requiredVerifierQuorum: 1,
    baselineCommitOid: 'a'.repeat(40),
    baselineTreeBlake3Hex: 'b'.repeat(64),
    convergedCommitOid: 'c'.repeat(40),
    convergedTreeBlake3Hex: 'd'.repeat(64),
    convergedDiffDigestHex: 'e'.repeat(64),
    settlementRequestId: null,
    revision: 1,
    createdAtMs: 1_700_000_000_000,
    updatedAtMs: 1_700_000_001_000,
    replayed: false,
    ...overrides,
  };
}

describe('CLI enable/disable wire contracts and availability precedence', () => {
  it('decodes explicit enabled flags and defaults omitted enabled to true, and POSTs updateCliEnabled', async () => {
    const decoded = decodeCliSettingsResponse({
      detected_at_ms: 1_700_000_000_000,
      tools: [
        makeWireCliTool('codex', { enabled: false }),
        makeWireCliTool('agy'),
      ],
    });
    expect(decoded.tools[0]?.enabled).toBe(false);
    expect(decoded.tools[1]?.enabled).toBe(true);

    const captured: { readonly method: string; readonly path: string; readonly body: unknown }[] = [];
    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        captured.push({
          method: init?.method ?? 'GET',
          path: new URL(url).pathname,
          body: typeof init?.body === 'string' ? JSON.parse(init.body) : null,
        });
        return Promise.resolve(
          new Response(
            JSON.stringify({
              detected_at_ms: 1_700_000_000_123,
              tools: [
                makeWireCliTool('codex', { enabled: false }),
                makeWireCliTool('agy', { enabled: true }),
                makeWireCliTool('claude', { enabled: true }),
              ],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        );
      },
      getAuth: () => ({}),
    });

    const updated = await client.updateCliEnabled('codex', false);
    expect(captured).toEqual([
      {
        method: 'POST',
        path: '/diagnostics/console/cli/enabled',
        body: { tool: 'codex', enabled: false },
      },
    ]);
    expect(updated.tools.find((item) => item.tool === 'codex')?.enabled).toBe(false);
  });

  it('blocks disabled CLI models BEFORE executableValid, loginState, and quota checks', () => {
    const cliSettings: CliSettingsResponse = {
      detectedAtMs: 1_700_000_000_000,
      tools: [
        {
          tool: 'codex',
          displayName: 'Codex CLI',
          enabled: false,
          configuredPath: null,
          effectivePath: '/opt/homebrew/bin/codex',
          source: 'path',
          detectedCandidates: [],
          executableValid: true,
          version: '0.169.1',
          loginState: 'logged_in',
          loginDetail: 'Cached OAuth token',
          jsonStreamMode: 'codex exec --json',
          notes: [],
        },
        {
          tool: 'agy',
          displayName: 'Antigravity CLI (agy)',
          enabled: true,
          configuredPath: null,
          effectivePath: '/opt/homebrew/bin/agy',
          source: 'path',
          detectedCandidates: [],
          executableValid: true,
          version: '1.0.0',
          loginState: 'logged_in',
          loginDetail: 'ok',
          jsonStreamMode: 'stream-json',
          notes: [],
        },
        {
          tool: 'claude',
          displayName: 'Claude Code CLI (claude)',
          enabled: true,
          configuredPath: null,
          effectivePath: '/opt/homebrew/bin/claude',
          source: 'path',
          detectedCandidates: [],
          executableValid: true,
          version: '1.0.0',
          loginState: 'logged_in',
          loginDetail: 'ok',
          jsonStreamMode: 'stream-json',
          notes: [],
        },
      ],
    };
    const quotas: CliQuotasResponse = {
      codexState: 'available',
      primary: { usedPercent: 10, durationMinutes: 300, resetsAtSec: 1_795_668_966 },
      secondary: null,
      antigravity: {
        state: 'available',
        windows: [{ group: 'gemini', durationMinutes: 300, remainingFraction: 0.9, resetsAtSec: null }],
      },
      claude: {
        state: 'available',
        windows: [{ bucket: 'all_models', durationMinutes: 300, usedPercent: 5, resetsAtSec: null }],
      },
      observedAtMs: 1_700_000_000_000,
    };

    const models = getModelCatalogSnapshot().models;
    const mapKo = buildModelAvailabilityMap(models, quotas, cliSettings, 'ko');
    const codexModel = mapKo.get('gpt-6.2-sol');
    expect(codexModel?.status).toBe('unavailable');
    expect(codexModel?.usable).toBe(false);
    expect(codexModel?.badgeLabel).toBe('사용 안함');
    expect(codexModel?.reasonText).toContain('Codex CLI');

    const summaries = buildQuotaGroupSummaries(quotas, cliSettings, 'ko');
    expect(summaries[0]).toMatchObject({
      group: 'codex',
      status: 'unavailable',
      usable: false,
      badgeLabel: '사용 안함',
    });

    const unavailableIds = collectUnavailableModelIds(models, mapKo);
    const codexIds = models.filter((m) => m.provider === 'codex').map((m) => m.id);
    for (const id of codexIds) {
      expect(unavailableIds).toContain(id);
    }
    const unavailableModes = collectUnavailableExecutionModelModes(models, mapKo);
    expect(unavailableModes.has('gpt')).toBe(true);
    expect(unavailableModes.has('gemini')).toBe(false);
    expect(unavailableModes.has('claude')).toBe(false);
    expect(unavailableModes.has('mixed')).toBe(false);
  });

  it('atomically excludes/restores provider models and blocks leaving 0 allowed models', () => {
    const models = getModelCatalogSnapshot().models;
    const codexModels = models.filter((m) => m.provider === 'codex');
    const agyModels = models.filter((m) => m.provider === 'agy');
    const claudeModels = models.filter((m) => m.provider === 'claude');

    const excludedCodex = computeProviderExclusionBatch({
      allModels: models,
      currentManualExclusions: [],
      lockedExcludedModelIds: [],
      providerModels: codexModels,
      nextExclude: true,
    });
    expect(excludedCodex.changed).toBe(true);
    expect(excludedCodex.blockedByMinOne).toBe(false);
    expect(excludedCodex.nextManualExclusions).toHaveLength(codexModels.length);

    const lockedOthers = [...agyModels.map((m) => m.id), ...claudeModels.map((m) => m.id)];
    const guarded = computeProviderExclusionBatch({
      allModels: models,
      currentManualExclusions: [],
      lockedExcludedModelIds: lockedOthers,
      providerModels: codexModels,
      nextExclude: true,
    });
    expect(guarded.blockedByMinOne).toBe(true);
    expect(guarded.changed).toBe(false);
  });
});

describe('Organization teamId DAG launch & Team Discussion preset contracts', () => {
  it('decodes optional teamId on DagRun and forwards teamId on console DAG launch only when non-null', async () => {
    expect(decodeDagRun(makeWireDagRun({ teamId: TEAM_ID }), 'dagRun').teamId).toBe(TEAM_ID);
    expect(decodeDagRun(makeWireDagRun({ teamId: null }), 'dagRun').teamId).toBeNull();
    expect(decodeDagRun(makeWireDagRun(), 'dagRun').teamId).toBeNull();

    const launchedBodies: Record<string, unknown>[] = [];
    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const pathname = new URL(url).pathname;
        if (pathname.endsWith('/dag-runs/launch')) {
          const parsed: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
          launchedBodies.push(expectRecord(parsed, 'launch.body'));
          return Promise.resolve(
            new Response(
              JSON.stringify({
                run: makeWireDagRun({ teamId: TEAM_ID }),
                members: [],
                driverStatus: 'IDLE',
                replayed: false,
                registeredScope: {
                  workspaceId: WORKSPACE_ID,
                  locationId: LOCATION_ID,
                  locationRevision: 1,
                  workspaceRevision: 1,
                  locator: `v1:${LOCATION_ID}:1:/tmp/repo`,
                },
              }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            ),
          );
        }
        if (pathname.endsWith(`/dag-runs/${RUN_ID}`)) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                run: makeWireDagRun({ teamId: TEAM_ID }),
                members: [],
                verdicts: [],
                driverStatus: 'IDLE',
                terminalDisposition: 'DELIVERED',
                terminalSummary: 'done',
              }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            ),
          );
        }
        return Promise.resolve(
          new Response(JSON.stringify({ events: [], nextCursor: null }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
        );
      },
      getAuth: () => ({}),
    });

    const scope: ForgeWorkspaceScope = {
      workspace_id: WORKSPACE_ID,
      workspace_revision: parseWorkspaceRevision(1),
      locator: {
        location_id: LOCATION_ID,
        expected_revision: parseLocationRevision(1),
        relative_root: '/tmp/repo',
      },
    };
    const registeredScope: RegisteredWorkspaceScope = {
      workspaceId: WORKSPACE_ID,
      revision: parseScopeRevision(1),
      locationId: LOCATION_ID,
      locationRevision: parseLocationRevision(1),
      workspaceRevision: parseWorkspaceRevision(1),
      locator: `v1:${LOCATION_ID}:1:/tmp/repo`,
      generation: 1,
      active: true,
      updatedAtMs: 1_000,
      replayed: false,
    };
    const observer: ComposerDagRunObserver = {
      onCreateRequested: vi.fn(),
      onRun: vi.fn(),
      onSnapshot: vi.fn(),
      onOutcome: vi.fn(),
    };

    const controller = new AbortController();
    await runComposerDag({
      client,
      scope,
      registeredScope,
      count: 3,
      provider: 'claude',
      modelId: 'claude-sonnet-5-5',
      effect: 'high',
      prompt: 'Execute team DAG',
      teamId: TEAM_ID,
      observer,
      signal: controller.signal,
      pollIntervalMs: 5,
    });

    await runComposerDag({
      client,
      scope,
      registeredScope,
      count: 3,
      provider: 'claude',
      modelId: 'claude-sonnet-5-5',
      effect: 'high',
      prompt: 'Execute auto DAG',
      teamId: null,
      observer,
      signal: controller.signal,
      pollIntervalMs: 5,
    });

    expect(launchedBodies[0]?.teamId).toBe(TEAM_ID);
    expect(Object.hasOwn(launchedBodies[1] ?? {}, 'teamId')).toBe(false);
  });

  it('maps Organization Team roles and Discussion presets while skipping disabled CLI models', () => {
    const catalog = getModelCatalogSnapshot();
    const codexDisabledSettings: CliSettingsResponse = {
      detectedAtMs: 1_700_000_000_000,
      tools: [
        {
          tool: 'codex',
          displayName: 'Codex CLI',
          enabled: false,
          configuredPath: null,
          effectivePath: '/usr/bin/codex',
          source: 'path',
          detectedCandidates: [],
          executableValid: true,
          version: '1.0',
          loginState: 'logged_in',
          loginDetail: 'ok',
          jsonStreamMode: 'jsonl',
          notes: [],
        },
      ],
    };
    const availability = buildModelAvailabilityMap(catalog.models, null, codexDisabledSettings, 'ko');

    const profiles: readonly AgentProfileView[] = [
      {
        profileId: 'prof-leader',
        stableName: 'astra-lead',
        displayName: 'Astra Lead',
        providerFamily: 'codex',
        preferredModel: 'gpt-6.2-sol',
        preferredReasoning: 'high',
        lifecycleState: 'ACTIVE',
        baseCapabilities: [],
        revision: 1,
      },
      {
        profileId: 'prof-worker-1',
        stableName: 'luna-builder',
        displayName: 'Luna Builder',
        providerFamily: 'claude',
        preferredModel: 'claude-sonnet-5-5',
        preferredReasoning: 'high',
        lifecycleState: 'ACTIVE',
        baseCapabilities: [],
        revision: 1,
      },
      {
        profileId: 'prof-verifier',
        stableName: 'independent-reviewer',
        displayName: 'Independent Reviewer',
        providerFamily: 'agy',
        preferredModel: 'gemini-4-hydrogen',
        preferredReasoning: 'high',
        lifecycleState: 'ACTIVE',
        baseCapabilities: [],
        revision: 1,
      },
    ];
    const entry: OrganizationTeamLedgerView = {
      team: {
        teamId: TEAM_ID,
        workspaceId: WORKSPACE_ID,
        name: 'Core Platform',
        purpose: 'Ship verified storage changes',
        state: 'active',
        revision: 2,
        createdAtMs: 1_000,
        updatedAtMs: 2_000,
        formedAtMs: 1_500,
      },
      members: [
        {
          participationId: 'part-leader',
          profileId: 'prof-leader',
          role: 'leader',
          state: 'active',
          revision: 1,
          joinedAtMs: 1_000,
          leftAtMs: null,
          displayName: 'Astra Lead',
          preferredModel: 'gpt-6.2-sol',
        },
        {
          participationId: 'part-worker-1',
          profileId: 'prof-worker-1',
          role: 'worker',
          state: 'active',
          revision: 1,
          joinedAtMs: 1_100,
          leftAtMs: null,
          displayName: 'Luna Builder',
          preferredModel: 'claude-sonnet-5-5',
        },
      ],
      activeMembers: [
        {
          participationId: 'part-leader',
          profileId: 'prof-leader',
          role: 'leader',
          state: 'active',
          revision: 1,
          joinedAtMs: 1_000,
          leftAtMs: null,
          displayName: 'Astra Lead',
          preferredModel: 'gpt-6.2-sol',
        },
        {
          participationId: 'part-worker-1',
          profileId: 'prof-worker-1',
          role: 'worker',
          state: 'active',
          revision: 1,
          joinedAtMs: 1_100,
          leftAtMs: null,
          displayName: 'Luna Builder',
          preferredModel: 'claude-sonnet-5-5',
        },
      ],
      membersTruncated: false,
      leadership: {
        workspaceId: WORKSPACE_ID,
        activityId: null,
        teamId: TEAM_ID,
        state: 'active',
        leadershipRevision: 3,
        leaderParticipationId: 'part-leader',
        leaderProfileId: 'prof-leader',
        leaderParticipantId: 'part-leader',
        leaderDisplayName: 'Astra Lead',
        stabilizationUntilMs: null,
        updatedAtMs: 2_000,
        currentElection: null,
      },
      reviewHistory: { entries: [], nextCursor: null },
      workCredits: null,
    };
    const ledger: OrganizationLedgerSnapshot = {
      workspaceId: WORKSPACE_ID,
      workspaceCanonical: true,
      teams: [entry],
      teamsTruncated: false,
      workspaceLeadership: null,
      workspaceReviewHistory: { entries: [], nextCursor: null },
      workspaceWorkCredits: null,
      loadedAtMs: 2_000,
    };

    const roleMapping = resolveTeamExecutionRoleMapping({ entry, ledger, profiles });
    expect(roleMapping.coordinatorSource).toBe('team');
    expect(roleMapping.coordinatorName).toBe('Astra Lead');
    expect(roleMapping.workers.map((w) => w.displayName)).toEqual(['Luna Builder']);
    expect(roleMapping.verifierName).toBe('Independent Reviewer');
    expect(roleMapping.canLaunchDag).toBe(true);

    const preset = resolveTeamDiscussionPreset({
      entry,
      ledger,
      profiles,
      catalog,
      availabilityMap: availability,
    });
    expect(preset.teamId).toBe(TEAM_ID);
    expect(preset.models.moderator.provider).not.toBe('codex');
    expect(preset.models.a.id).toBe('claude-sonnet-5-5');
    expect(preset.models.b.provider).not.toBe('codex');
  });
});
