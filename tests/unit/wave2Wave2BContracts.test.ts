import { describe, expect, it, vi } from 'vitest';
import {
  decodeAutopilotPreflightCoverageResponse,
  decodeConsoleDoctorReceiptResponse,
  decodeConsoleMcpRegistryResponse,
  decodeConsoleSystemHealthResponse,
  decodeDagMemoryAdmissionReceipt,
  decodeDiscoveredMcpCandidatesResponse,
  decodePendingMemoryAdmissionsResponse,
  decodeResolveMcpRoleMountResponse,
} from '../../src/renderer/api/wave2ConsoleDecoders';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import {
  mergeBlueprintDrafts,
  selectScopedExtraBlueprintDrafts,
  upsertScopedExtraBlueprintDraft,
  type ScopedExtraBlueprintDraft,
} from '../../src/renderer/components/executions/executionsModel';
import { validateMcpFormDraft } from '../../src/renderer/components/settings/mcpCatalogValidation';
import { i18n } from '../../src/renderer/i18n';
import { WireDecodeError } from '../../src/shared/decode';
import { parseDagRunId, parseWorkspaceId } from '../../src/shared/ids';

const WORKSPACE_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const DAG_RUN_ID = parseDagRunId('22222222-2222-4222-8222-222222222222');
const SHA_256 = 'a'.repeat(64);

function wireProvenance(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    dagRunId: DAG_RUN_ID,
    workspaceId: WORKSPACE_ID,
    convergedCommitOid: 'deadbeef1234',
    eventSeqStart: 10,
    eventSeqEnd: 18,
    verificationReceiptSha256: SHA_256,
    ...extra,
  };
}

describe('Wave 2B S5/G1/G5/R2 decoder & boundary contracts', () => {
  it('decodes S5 core-vs-auxiliary health & doctor receipts and fails closed on invalid bounds', () => {
    const decoded = decodeConsoleSystemHealthResponse({
      overallStatus: 'DEGRADED',
      coreOperational: true,
      degradedAuxiliaryCount: 1,
      checkedAtMs: 5_000,
      core: [
        {
          subsystem: 'core_orchestration',
          tier: 'CORE',
          status: 'HEALTHY',
          reasonCode: 'READY',
          summary: 'Orchestration engine operational',
          impact: null,
          latencyMs: 12,
          recommendedAction: null,
        },
      ],
      auxiliary: [
        {
          subsystem: 'aux_alexandria',
          tier: 'AUXILIARY',
          status: 'DEGRADED',
          reasonCode: 'ALEXANDRIA_UNAVAILABLE',
          summary: 'Alexandria HTTP bridge unreachable',
          impact: 'Auto-promotion deferred to Decision Inbox',
          latencyMs: 40,
          recommendedAction: 'probe_alexandria_readiness',
        },
      ],
      availableDoctorActions: ['probe_alexandria_readiness', 'verify_workspace_scope'],
    });
    expect(decoded.coreOperational).toBe(true);
    expect(decoded.degradedAuxiliaryCount).toBe(1);
    expect(decoded.auxiliary[0]?.recommendedAction).toBe('probe_alexandria_readiness');

    expect(() =>
      decodeConsoleSystemHealthResponse({
        overallStatus: 'HEALTHY',
        coreOperational: true,
        degradedAuxiliaryCount: -1,
        checkedAtMs: 1_000,
        core: [],
        auxiliary: [],
        availableDoctorActions: [],
      }),
    ).toThrow(WireDecodeError);

    const receipt = decodeConsoleDoctorReceiptResponse({
      receiptId: 'doc-rcpt-1',
      action: 'probe_alexandria_readiness',
      idempotent: false,
      status: 'SUCCEEDED',
      subsystem: 'aux_alexandria',
      beforeStatus: 'DEGRADED',
      afterStatus: 'HEALTHY',
      summary: 'Alexandria readiness verified',
      executedAtMs: 6_000,
      steps: [
        {
          name: 'probe_http',
          status: 'SUCCEEDED',
          reasonCode: 'READY',
          detail: 'HTTP 200 OK',
        },
      ],
      recommendedCommands: ['heterarchy-alexandria hub status'],
    });
    expect(receipt.beforeStatus).toBe('DEGRADED');
    expect(receipt.afterStatus).toBe('HEALTHY');
  });

  it('enforces G1 preflight coverage invariants fail-closed', () => {
    expect(() =>
      decodeAutopilotPreflightCoverageResponse({
        status: 'needs_interview',
        readyToLaunch: true,
        coveredAxes: ['modification_scope'],
        missingAxes: ['preservation_invariants', 'acceptance_criteria'],
        interviewQuestions: [],
        compiledAcceptanceCriteria: [],
        taskLane: 'deep_architecture',
      }),
    ).toThrow(WireDecodeError);

    expect(() =>
      decodeAutopilotPreflightCoverageResponse({
        status: 'needs_interview',
        readyToLaunch: false,
        coveredAxes: ['modification_scope'],
        missingAxes: ['acceptance_criteria'],
        interviewQuestions: [
          {
            axis: 'acceptance_criteria',
            prompt: 'Which verification command defines done?',
            suggestedOptions: ['npm run check'],
          },
        ],
        compiledAcceptanceCriteria: [],
        taskLane: 'UNKNOWN_LANE',
      }),
    ).toThrow(WireDecodeError);

    const ok = decodeAutopilotPreflightCoverageResponse({
      status: 'needs_interview',
      readyToLaunch: false,
      coveredAxes: ['modification_scope'],
      missingAxes: ['acceptance_criteria'],
      interviewQuestions: [
        {
          axis: 'acceptance_criteria',
          prompt: 'Which verification gate defines done?',
          suggestedOptions: ['npm run check', 'pytest -q'],
        },
      ],
      compiledAcceptanceCriteria: [],
      taskLane: 'deep_architecture',
    });
    expect(ok.interviewQuestions).toHaveLength(1);
    expect(ok.taskLane).toBe('deep_architecture');
  });

  it('enforces G5 memory provenance bounds and R2 secretless envKeys', () => {
    expect(() =>
      decodePendingMemoryAdmissionsResponse({
        items: [
          {
            decisionId: 'mem-1',
            dagRunId: DAG_RUN_ID,
            workspaceId: WORKSPACE_ID,
            candidateSlug: 'adr-oauth-pkce',
            title: 'Adopt PKCE',
            targetPath: 'Contexts/Decisions/adr-oauth-pkce.md',
            tags: ['auth'],
            markdownBody: '## Decision\nUse PKCE.',
            rationale: 'Alexandria offline during settlement',
            idempotencyKey: 'idem-1',
            provenance: wireProvenance({ eventSeqStart: 25, eventSeqEnd: 20 }),
            eventSeqRange: '25..20',
            status: 'PENDING',
            createdAtMs: 1_000,
            updatedAtMs: 2_000,
          },
        ],
      }),
    ).toThrow(WireDecodeError);

    const receipt = decodeDagMemoryAdmissionReceipt({
      candidateSlug: 'adr-oauth-pkce',
      disposition: 'DEFERRED_TO_DECISION_INBOX',
      idempotencyKey: 'idem-1',
      rationale: 'Approved by owner',
      provenance: wireProvenance(),
      eventSeqRange: '10..18',
      alexandriaReceipt: {
        noteId: 'note-1',
        path: 'Contexts/Decisions/adr-oauth-pkce.md',
        contentHash: 'deadbeef',
        wikilink: '[[adr-oauth-pkce]]',
        savedAtMs: 3_000,
      },
      deferredDecisionId: 'mem-1',
      deferredStatus: 'PROMOTED',
      replayed: false,
    });
    expect(receipt.deferredStatus).toBe('PROMOTED');
    expect(receipt.alexandriaReceipt?.wikilink).toBe('[[adr-oauth-pkce]]');

    expect(() =>
      decodeConsoleMcpRegistryResponse({
        catalogProfileHash: 'hash-1',
        servers: [
          {
            serverId: 'github',
            displayName: 'GitHub',
            transport: 'stdio',
            command: 'npx',
            args: ['-y', '@modelcontextprotocol/server-github'],
            url: null,
            envKeys: ['GITHUB_TOKEN=ghp_super_secret'],
            accessClass: 'read_only',
            enabled: true,
            description: 'GitHub MCP',
            updatedAtMs: 1_000,
          },
        ],
      }),
    ).toThrow(WireDecodeError);

    const mount = decodeResolveMcpRoleMountResponse({
      role: 'RESEARCHER',
      workspaceId: WORKSPACE_ID,
      readOnlyEnforced: true,
      mountedServers: [
        {
          serverId: 'codegraph',
          displayName: 'CodeGraph',
          transport: 'streamable_http',
          command: null,
          args: [],
          url: 'http://127.0.0.1:7440/mcp',
          envKeys: ['CODEGRAPH_HOME'],
          accessClass: 'read_only',
          scope: 'workspace',
          workspaceIds: [WORKSPACE_ID],
          enabled: true,
          description: 'CodeGraph read-only MCP',
          updatedAtMs: 2_000,
        },
      ],
      outOfScopeServerIds: ['sky-backcraft'],
      excludedServerIds: ['filesystem-write'],
      mcpProfileHash: 'mount-hash-1',
    });
    expect(mount.readOnlyEnforced).toBe(true);
    expect(mount.workspaceId).toBe(WORKSPACE_ID);
    expect(mount.outOfScopeServerIds).toEqual(['sky-backcraft']);
    expect(mount.mountedServers[0]?.scope).toBe('workspace');
    expect(mount.excludedServerIds).toEqual(['filesystem-write']);

    // Backward-compatible decode defaults for legacy payloads omitting scope/workspaceIds/outOfScope/discoveredCandidates
    const legacyRegistry = decodeConsoleMcpRegistryResponse({
      catalogProfileHash: 'legacy-hash',
      servers: [
        {
          serverId: 'alexandria',
          displayName: 'Alexandria',
          transport: 'stdio',
          command: 'heterarchy-alexandria',
          args: [],
          url: null,
          envKeys: [],
          accessClass: 'read_only',
          enabled: true,
          description: 'Legacy global entry',
          updatedAtMs: 1_000,
        },
      ],
    });
    expect(legacyRegistry.servers[0]?.scope).toBe('global');
    expect(legacyRegistry.servers[0]?.workspaceIds).toEqual([]);
    expect(legacyRegistry.discoveredCandidates).toEqual([]);

    const legacyMount = decodeResolveMcpRoleMountResponse({
      role: 'VERIFIER',
      readOnlyEnforced: true,
      mountedServers: [],
      excludedServerIds: [],
      mcpProfileHash: 'legacy-mount',
    });
    expect(legacyMount.workspaceId).toBeNull();
    expect(legacyMount.outOfScopeServerIds).toEqual([]);

    expect(() =>
      decodeConsoleMcpRegistryResponse({
        catalogProfileHash: 'bad-scope',
        servers: [
          {
            serverId: 'alexandria',
            displayName: 'Alexandria',
            transport: 'stdio',
            command: 'heterarchy-alexandria',
            args: [],
            url: null,
            envKeys: [],
            accessClass: 'read_only',
            scope: 'tenant',
            enabled: true,
            description: 'Invalid scope',
            updatedAtMs: 1_000,
          },
        ],
      }),
    ).toThrow(WireDecodeError);

    const discovered = decodeDiscoveredMcpCandidatesResponse({
      candidates: [
        {
          serverId: 'sky-backcraft',
          displayName: 'sky-backcraft',
          source: 'codex_global',
          sourcePath: '~/.codex/config.toml',
          transport: 'streamable_http',
          command: null,
          args: [],
          url: 'https://skybackcraft.store/mcp',
          envKeys: ['SKY_TOKEN'],
          suggestedAccessClass: 'read_only',
          suggestedScope: 'workspace',
          suggestedWorkspaceIds: [WORKSPACE_ID],
          description: 'Sky Backcraft MCP',
          alreadyRegistered: false,
          importable: true,
          unimportableReason: null,
        },
      ],
    });
    expect(discovered.candidates[0]?.suggestedScope).toBe('workspace');
    expect(discovered.candidates[0]?.suggestedWorkspaceIds).toEqual([WORKSPACE_ID]);

    expect(() =>
      decodeDiscoveredMcpCandidatesResponse({
        candidates: [
          {
            serverId: 'leaky',
            displayName: 'Leaky',
            source: 'codex_global',
            sourcePath: '~/.codex/config.toml',
            transport: 'stdio',
            command: 'npx',
            args: [],
            url: null,
            envKeys: ['API_KEY=secret'],
            suggestedAccessClass: 'read_only',
            suggestedScope: 'global',
            suggestedWorkspaceIds: [],
            description: '',
            alreadyRegistered: false,
            importable: true,
            unimportableReason: null,
          },
        ],
      }),
    ).toThrow(WireDecodeError);
  });

  it('rejects forbidden env keys, inline secrets, invalid scope/workspace UUIDs, and insecure HTTP URLs in R2 form validation', () => {
    const t = i18n.getFixedT('en');
    const baseStdio = {
      serverId: 'codegraph',
      displayName: 'CodeGraph',
      transport: 'stdio' as const,
      command: 'npx',
      argsText: '-y, @org/mcp',
      url: '',
      envKeysText: 'ALEXANDRIA_HOME',
      accessClass: 'read_only' as const,
      scope: 'global' as const,
      workspaceIds: [] as readonly string[],
      enabled: true,
      description: 'Read-only graph',
    };

    expect(validateMcpFormDraft(baseStdio, t).ok).toBe(true);
    expect(validateMcpFormDraft({ ...baseStdio, serverId: 'Invalid Id!' }, t).ok).toBe(false);
    expect(validateMcpFormDraft({ ...baseStdio, envKeysText: 'LD_PRELOAD' }, t).ok).toBe(false);
    expect(validateMcpFormDraft({ ...baseStdio, envKeysText: 'DYLD_INSERT_LIBRARIES' }, t).ok).toBe(
      false,
    );
    expect(validateMcpFormDraft({ ...baseStdio, envKeysText: 'HOME' }, t).ok).toBe(false);
    expect(
      validateMcpFormDraft({ ...baseStdio, envKeysText: 'HETERARCHY_MCP_BRIDGE_TOKEN' }, t).ok,
    ).toBe(false);
    expect(validateMcpFormDraft({ ...baseStdio, envKeysText: 'TOKEN=secret123' }, t).ok).toBe(false);
    expect(validateMcpFormDraft({ ...baseStdio, envKeysText: 'lowercase_key' }, t).ok).toBe(false);

    // Workspace scope requires 1..=32 non-nil canonical UUIDs; global scope clears workspaceIds
    expect(
      validateMcpFormDraft({ ...baseStdio, scope: 'workspace', workspaceIds: [] }, t).ok,
    ).toBe(false);
    expect(
      validateMcpFormDraft(
        { ...baseStdio, scope: 'workspace', workspaceIds: ['not-a-uuid'] },
        t,
      ).ok,
    ).toBe(false);
    expect(
      validateMcpFormDraft(
        {
          ...baseStdio,
          scope: 'workspace',
          workspaceIds: ['00000000-0000-0000-0000-000000000000'],
        },
        t,
      ).ok,
    ).toBe(false);
    const thirtyThreeUuids = Array.from(
      { length: 33 },
      (_, idx) => `11111111-1111-4111-8111-${String(idx + 1).padStart(12, '0')}`,
    );
    expect(
      validateMcpFormDraft(
        { ...baseStdio, scope: 'workspace', workspaceIds: thirtyThreeUuids },
        t,
      ).ok,
    ).toBe(false);
    const validWs = validateMcpFormDraft(
      {
        ...baseStdio,
        scope: 'workspace',
        workspaceIds: [WORKSPACE_ID.toUpperCase(), WORKSPACE_ID],
      },
      t,
    );
    expect(validWs.ok).toBe(true);
    if (validWs.ok) {
      expect(validWs.request.scope).toBe('workspace');
      expect(validWs.request.workspaceIds).toEqual([WORKSPACE_ID]);
    }
    const clearedGlobal = validateMcpFormDraft(
      { ...baseStdio, scope: 'global', workspaceIds: [WORKSPACE_ID] },
      t,
    );
    expect(clearedGlobal.ok).toBe(true);
    if (clearedGlobal.ok) {
      expect(clearedGlobal.request.scope).toBe('global');
      expect(clearedGlobal.request.workspaceIds).toEqual([]);
    }

    expect(
      validateMcpFormDraft(
        {
          ...baseStdio,
          transport: 'streamable_http',
          url: 'http://remote.example.com/mcp',
        },
        t,
      ).ok,
    ).toBe(false);
    expect(
      validateMcpFormDraft(
        {
          ...baseStdio,
          transport: 'streamable_http',
          url: 'https://user:pass@mcp.example.com/mcp',
        },
        t,
      ).ok,
    ).toBe(false);
    expect(
      validateMcpFormDraft(
        {
          ...baseStdio,
          transport: 'streamable_http',
          url: 'http://127.0.0.1:7440/mcp',
        },
        t,
      ).ok,
    ).toBe(true);
  });

  it('sends canonical Gateway wire paths and request payloads across S5/G1/G5/R2 methods', async () => {
    const recorded: { method: string; path: string; body: unknown }[] = [];
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const rawUrl =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const url = new URL(rawUrl);
      const path = `${url.pathname}${url.search}`;
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
      recorded.push({ method, path, body });

      if (path.startsWith('/diagnostics/console/system-health')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              overallStatus: 'HEALTHY',
              coreOperational: true,
              degradedAuxiliaryCount: 0,
              checkedAtMs: 1_000,
              core: [],
              auxiliary: [],
              availableDoctorActions: ['verify_workspace_scope'],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        );
      }
      if (path === '/diagnostics/console/doctor/run') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              receiptId: 'rcpt-1',
              action: 'verify_workspace_scope',
              idempotent: true,
              status: 'SUCCEEDED',
              subsystem: 'core_forge',
              beforeStatus: 'HEALTHY',
              afterStatus: 'HEALTHY',
              summary: 'Scope healthy',
              executedAtMs: 2_000,
              steps: [],
              recommendedCommands: [],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        );
      }
      if (path === '/diagnostics/console/autopilot/preflight-coverage') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              status: 'complete',
              readyToLaunch: true,
              coveredAxes: ['modification_scope', 'preservation_invariants', 'acceptance_criteria'],
              missingAxes: [],
              interviewQuestions: [],
              compiledAcceptanceCriteria: [{ id: 'done', text: 'Run npm run check' }],
              taskLane: 'quick_fix',
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        );
      }
      if (path === '/diagnostics/console/memory-admissions/pending') {
        return Promise.resolve(
          new Response(JSON.stringify({ items: [] }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
        );
      }
      if (path === '/diagnostics/console/memory-admissions/dec-1/decide') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              candidateSlug: 'adr-1',
              disposition: 'DEFERRED_TO_DECISION_INBOX',
              idempotencyKey: 'k1',
              rationale: 'Deferred',
              provenance: wireProvenance(),
              eventSeqRange: '10..18',
              alexandriaReceipt: null,
              deferredDecisionId: 'dec-1',
              deferredStatus: 'DEFERRED_HOLD',
              replayed: false,
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        );
      }
      if (path === '/diagnostics/console/mcp-registry/resolve-role-mount') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              role: 'VERIFIER',
              readOnlyEnforced: true,
              mountedServers: [],
              excludedServerIds: ['fs-write'],
              mcpProfileHash: 'h-role',
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ servers: [], catalogProfileHash: 'h-cat' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );
    });

    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:4800',
      getAuth: () => ({ orchestrationToken: 'orch-tok' }),
      fetchImpl: fetchMock,
    });

    await client.getSystemHealth('proj-alpha');
    await client.runDoctorPlaybook({ action: 'verify_workspace_scope', projectId: 'proj-alpha' });
    await client.evaluateAutopilotPreflightCoverage({
      goalPrompt: 'Update docs',
      skipInterview: true,
    });
    await client.listPendingMemoryAdmissions();
    await client.decideMemoryAdmission('dec-1', { action: 'hold' });
    await client.upsertMcpRegistryServer({
      serverId: 'codegraph',
      transport: 'stdio',
      command: 'codegraph',
      args: ['mcp'],
      accessClass: 'read_only',
      scope: 'workspace',
      workspaceIds: [WORKSPACE_ID],
    });
    await client.listMcpRegistry();
    await client.listMcpRegistry({ workspaceId: WORKSPACE_ID });
    const legacyController = new AbortController();
    await client.listMcpRegistry(legacyController.signal);
    const discoveredRes = await client.discoverMcpCandidates(WORKSPACE_ID);
    expect(discoveredRes.candidates).toEqual([]);
    await client.resolveMcpRoleMount({ role: 'VERIFIER', workspaceId: WORKSPACE_ID });
    await client.deleteMcpRegistryServer('codegraph');

    expect(recorded.map((r) => `${r.method} ${r.path}`)).toEqual([
      'GET /diagnostics/console/system-health?projectId=proj-alpha',
      'POST /diagnostics/console/doctor/run',
      'POST /diagnostics/console/autopilot/preflight-coverage',
      'GET /diagnostics/console/memory-admissions/pending',
      'POST /diagnostics/console/memory-admissions/dec-1/decide',
      'PUT /diagnostics/console/mcp-registry/codegraph',
      'GET /diagnostics/console/mcp-registry',
      `GET /diagnostics/console/mcp-registry?workspaceId=${WORKSPACE_ID}`,
      'GET /diagnostics/console/mcp-registry',
      `GET /diagnostics/console/mcp-registry?includeDiscovered=true&workspaceId=${WORKSPACE_ID}`,
      'POST /diagnostics/console/mcp-registry/resolve-role-mount',
      'DELETE /diagnostics/console/mcp-registry/codegraph',
    ]);
    const upsertCall = recorded.find((r) => r.method === 'PUT');
    expect(upsertCall?.body).toMatchObject({
      scope: 'workspace',
      workspaceIds: [WORKSPACE_ID],
    });
    const mountCall = recorded.find(
      (r) => r.path === '/diagnostics/console/mcp-registry/resolve-role-mount',
    );
    expect(mountCall?.body).toMatchObject({
      role: 'VERIFIER',
      workspaceId: WORKSPACE_ID,
    });
  });

  it('deduplicates Blueprint Studio drafts cleanly across discussion sessions and studio picks', () => {
    const merged = mergeBlueprintDrafts(
      [
        {
          id: 's1:p1',
          sessionId: 's1',
          planId: 'p1',
          title: 'Primary',
          promptText: 'Run primary',
          blueprint: null,
          generatedAtMs: 100,
          launchedRunId: null,
        },
      ],
      [
        {
          id: 's1:p1',
          sessionId: 's1',
          planId: 'p1',
          title: 'Duplicate',
          promptText: 'Duplicate',
          blueprint: null,
          generatedAtMs: 200,
          launchedRunId: null,
        },
        {
          id: 's1:p2',
          sessionId: 's1',
          planId: 'p2',
          title: 'Opened from handoff',
          promptText: 'Run blueprint',
          blueprint: null,
          generatedAtMs: 300,
          launchedRunId: null,
        },
      ],
    );
    expect(merged.map((m) => m.id)).toEqual(['s1:p2', 's1:p1']);

    let scoped: readonly ScopedExtraBlueprintDraft[] = [];
    const firstDraft = merged[0];
    expect(firstDraft).toBeDefined();
    if (firstDraft !== undefined) {
      scoped = upsertScopedExtraBlueprintDraft(scoped, {
        workspaceId: 'ws-a',
        projectId: 'proj-a',
        draft: firstDraft,
      });
    }
    expect(selectScopedExtraBlueprintDrafts(scoped, 'ws-a', 'proj-a')).toHaveLength(1);
    expect(selectScopedExtraBlueprintDrafts(scoped, 'ws-b', 'proj-b')).toHaveLength(0);
  });
});
