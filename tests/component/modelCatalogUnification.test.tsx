import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { parse as parseToml } from 'smol-toml';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WireDecodeError } from '../../src/shared/decode';
import App from '../../src/renderer/App';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { syncModelCatalogSafely } from '../../src/renderer/api/modelCatalogBootstrap';
import {
  buildScheduledAction,
  getScheduleDiscussionModelIds,
} from '../../src/renderer/api/scheduledActionBuilder';
import { DiscussionHandoffPanel } from '../../src/renderer/components/center/DiscussionHandoffPanel';
import { DiscussionRoom } from '../../src/renderer/components/center/DiscussionRoom';
import { DiscussionSeatAssistantControl } from '../../src/renderer/components/center/DiscussionSeatAssistantControl';
import { FloatingComposer } from '../../src/renderer/components/center/FloatingComposer';
import { validatePersonaTomlDraft } from '../../src/renderer/components/center/personaTomlValidator';
import {
  canonicalizeBenchmarkModelId,
  decodeModelCatalogResponse,
  formatNativeEffectTitle,
  getModelCatalogSnapshot,
  hydrateModelCatalog,
  resetModelCatalog,
  subscribeModelCatalog,
  type BenchmarkModelSpec,
  type ModelCatalogConfig,
} from '../../src/renderer/config/modelCatalog';
import { enDiscussionSetup } from '../../src/renderer/i18n/resources/en/discussionSetup';
import { koDiscussionSetup } from '../../src/renderer/i18n/resources/ko/discussionSetup';
import {
  getCanonicalModelCatalogConfig,
  loadCanonicalModelCatalogWirePayload,
  mapModelsTomlToWirePayload,
  resolveModelCatalogTomlPath,
} from '../setup/modelCatalog';
import { TEST_PROJECT, rememberSelectedProject } from '../fixtures/consoleProject';

function cloneCatalogAsWire(overrides: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
  const canonical: ModelCatalogConfig = getCanonicalModelCatalogConfig();
  return {
    schemaVersion: canonical.schemaVersion,
    catalogVersion: canonical.catalogVersion,
    defaultModelId: canonical.defaultModelId,
    defaultDiscussionAssistantModelId: canonical.defaultDiscussionAssistantModelId,
    discussionAssistantModelIds: [...canonical.discussionAssistantModelIds],
    discussionSeatDefaults: { ...canonical.discussionSeatDefaults },
    effectTitles: { ...canonical.effectTitles },
    effectRunnerEfforts: { ...canonical.effectRunnerEfforts },
    models: canonical.models.map((m) => ({
      ...m,
      effects: [...m.effects],
      roleAffinity: { ...m.roleAffinity },
      recommendedEffects: { ...m.recommendedEffects },
    })),
    ...overrides,
  };
}

function buildMinimalModel(overrides: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    id: 'gpt-6.2-astra',
    provider: 'codex',
    displayName: 'GPT-6.2 Astra',
    supportsFastMode: true,
    strengthLabel: 'Coordinator',
    effects: ['low', 'high'],
    defaultEffect: 'high',
    roleAffinity: {
      COORDINATOR: 100,
      LEADER_CANDIDATE: 95,
      WORKER: 84,
      VERIFIER: 84,
    },
    recommendedEffects: {
      COORDINATOR: 'high',
      LEADER_CANDIDATE: 'high',
      WORKER: 'high',
      VERIFIER: 'high',
    },
    ...overrides,
  };
}

describe('Model catalog unification & reactive hydration contracts', () => {
  beforeEach(() => {
    if (typeof globalThis.ResizeObserver === 'undefined') {
      class StubResizeObserver {
        public observe(): void {}
        public unobserve(): void {}
        public disconnect(): void {}
      }
      Object.defineProperty(globalThis, 'ResizeObserver', {
        value: StubResizeObserver,
        configurable: true,
        writable: true,
      });
    }
    if (typeof Element.prototype.scrollIntoView !== 'function') {
      Object.defineProperty(Element.prototype, 'scrollIntoView', {
        value: () => undefined,
        configurable: true,
        writable: true,
      });
    }
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('keeps FloatingComposer submit disabled while unloaded and reactively renders every catalog model once App bootstrap hydrates GET /diagnostics/console/model-catalog', async () => {
    const user = userEvent.setup();
    resetModelCatalog();

    const unloaded = getModelCatalogSnapshot();
    expect(unloaded.loaded).toBe(false);
    expect(unloaded.models).toEqual([]);

    const catalogDeferred: { resolve: ((response: Response) => void) | null } = { resolve: null };
    let catalogRequestCount = 0;

    const fetchImpl: typeof fetch = (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/healthz')) {
        return Promise.resolve(
          new Response(JSON.stringify({ status: 'alive', request_id: 'req-health-1' }), {
            status: 200,
          }),
        );
      }
      if (url.endsWith('/diagnostics/console/model-catalog')) {
        catalogRequestCount += 1;
        return new Promise<Response>((resolve) => {
          catalogDeferred.resolve = resolve;
        });
      }
      if (url.endsWith('/diagnostics/console/projects')) {
        const project = {
          project_id: TEST_PROJECT.projectId,
          workspace_id: TEST_PROJECT.workspaceId,
          display_name: TEST_PROJECT.displayName,
          host_path: TEST_PROJECT.hostPath,
          created_at_ms: 1,
          updated_at_ms: 1,
        };
        return Promise.resolve(new Response(JSON.stringify({ projects: [project] }), { status: 200 }));
      }
      return Promise.resolve(new Response(JSON.stringify({ detail: 'not mocked' }), { status: 404 }));
    };

    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl,
    });

    rememberSelectedProject(TEST_PROJECT.projectId);
    render(<App client={client} initialCenterView="empty" />);

    await waitFor(() => {
      expect(catalogRequestCount).toBe(1);
      expect(catalogDeferred.resolve).not.toBeNull();
    });

    const textarea = screen.getByRole('textbox');
    await user.type(textarea, 'Verify reactive catalog hydration');

    const submitButton = screen.getByRole('button', { name: '보내기' });
    expect(submitButton).toBeDisabled();
    expect(screen.getByTestId('model-effect-trigger')).toBeDisabled();
    expect(screen.queryByTestId('model-catalog-banner')).toBeNull();
    expect(getModelCatalogSnapshot().loaded).toBe(false);

    const resolveNow = catalogDeferred.resolve;
    if (resolveNow === null) {
      throw new Error('Expected catalog fetch resolver to be captured');
    }
    resolveNow(
      new Response(JSON.stringify(loadCanonicalModelCatalogWirePayload()), {
        status: 200,
      }),
    );

    await waitFor(() => {
      expect(getModelCatalogSnapshot().loaded).toBe(true);
      expect(getModelCatalogSnapshot().models).toHaveLength(getCanonicalModelCatalogConfig().models.length);
      expect(submitButton).toBeEnabled();
    });

    expect(textarea).toHaveValue('Verify reactive catalog hydration');

    await user.click(screen.getByTestId('model-effect-trigger'));
    await user.click(screen.getByTestId('open-model-picker-list'));
    const listView = screen.getByTestId('model-picker-list-view');

    const canonical = getCanonicalModelCatalogConfig();
    const byProvider: Readonly<Record<'codex' | 'agy' | 'claude', readonly BenchmarkModelSpec[]>> = {
      codex: canonical.models.filter((m) => m.provider === 'codex'),
      agy: canonical.models.filter((m) => m.provider === 'agy'),
      claude: canonical.models.filter((m) => m.provider === 'claude'),
    };
    const tabLabels: readonly { readonly provider: 'codex' | 'agy' | 'claude'; readonly label: string }[] = [
      { provider: 'codex', label: 'Codex' },
      { provider: 'agy', label: 'AGY' },
      { provider: 'claude', label: 'Claude' },
    ];
    let verifiedCount = 0;
    for (const tab of tabLabels) {
      await user.click(screen.getByRole('button', { name: tab.label }));
      for (const spec of byProvider[tab.provider]) {
        expect(within(listView).getByRole('button', { name: new RegExp(spec.displayName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) })).not.toBeNull();
        verifiedCount += 1;
      }
    }
    expect(verifiedCount).toBe(canonical.models.length);
  });

  it('keeps hydrateModelCatalog idempotent, preserves last-known-good on transient fetch failure, and respects AbortSignal', async () => {
    const before = getModelCatalogSnapshot();
    expect(before.loaded).toBe(true);

    const listener = vi.fn();
    const unsubscribe = subscribeModelCatalog(listener);
    try {
      const clonedConfig = decodeModelCatalogResponse(cloneCatalogAsWire());
      const afterSame = hydrateModelCatalog(clonedConfig);
      expect(afterSame).toBe(before);
      expect(listener).toHaveBeenCalledTimes(0);

      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const failingResult = await syncModelCatalogSafely({
        getModelCatalog: () => Promise.reject(new Error('HTTP 503 Service Unavailable')),
      });
      expect(failingResult).toBeNull();
      expect(getModelCatalogSnapshot()).toBe(before);
      expect(getModelCatalogSnapshot().loaded).toBe(true);
      expect(getModelCatalogSnapshot().models).toHaveLength(getCanonicalModelCatalogConfig().models.length);
      expect(listener).toHaveBeenCalledTimes(0);
      expect(warnSpy).toHaveBeenCalledTimes(1);

      resetModelCatalog();
      expect(getModelCatalogSnapshot().loaded).toBe(false);
      expect(listener).toHaveBeenCalledTimes(1);

      const controller = new AbortController();
      const abortedResult = await syncModelCatalogSafely(
        {
          getModelCatalog: () => {
            controller.abort();
            return Promise.resolve(clonedConfig);
          },
        },
        controller.signal,
      );
      expect(abortedResult).toBeNull();
      expect(getModelCatalogSnapshot().loaded).toBe(false);
      expect(listener).toHaveBeenCalledTimes(1);
    } finally {
      unsubscribe();
    }
  });

  it('fails closed on invalid wire payloads in decodeModelCatalogResponse', () => {
    expect(() => decodeModelCatalogResponse(cloneCatalogAsWire({ schemaVersion: 2 }))).toThrow(
      WireDecodeError,
    );

    expect(() => decodeModelCatalogResponse(cloneCatalogAsWire({ models: [] }))).toThrow(
      WireDecodeError,
    );

    expect(() =>
      decodeModelCatalogResponse(
        cloneCatalogAsWire({
          defaultModelId: 'gpt-6-sol',
          defaultDiscussionAssistantModelId: 'gpt-6-sol',
          discussionAssistantModelIds: ['gpt-6-sol'],
          discussionSeatDefaults: { a: 'gpt-6-sol', moderator: 'gpt-6-sol', b: 'gpt-6-sol' },
          models: [buildMinimalModel({ id: 'gpt-6-sol' })],
        }),
      ),
    ).toThrow(/Retired model id/i);

    expect(() =>
      decodeModelCatalogResponse(
        cloneCatalogAsWire({
          defaultModelId: 'claude-opus-5-5-high',
          defaultDiscussionAssistantModelId: 'claude-opus-5-5-high',
          discussionAssistantModelIds: ['claude-opus-5-5-high'],
          discussionSeatDefaults: {
            a: 'claude-opus-5-5-high',
            moderator: 'claude-opus-5-5-high',
            b: 'claude-opus-5-5-high',
          },
          models: [
            buildMinimalModel({
              id: 'claude-opus-5-5-high',
              provider: 'claude',
              effects: ['low', 'high'],
            }),
          ],
        }),
      ),
    ).toThrow(/must not bake an effort suffix/i);

    const canonical = getCanonicalModelCatalogConfig();
    const firstModel = canonical.models[0];
    if (firstModel === undefined) {
      throw new Error('expected at least one canonical model');
    }
    expect(() =>
      decodeModelCatalogResponse(
        cloneCatalogAsWire({
          models: [...canonical.models, firstModel],
        }),
      ),
    ).toThrow(/duplicate model id/i);

    const partialEffectTitles = { ...canonical.effectTitles };
    delete partialEffectTitles['ultra'];
    expect(() =>
      decodeModelCatalogResponse(cloneCatalogAsWire({ effectTitles: partialEffectTitles })),
    ).toThrow(/missing from effectTitles/i);

    const missingRunnerEffortsPayload = cloneCatalogAsWire();
    delete missingRunnerEffortsPayload['effectRunnerEfforts'];
    expect(() => decodeModelCatalogResponse(missingRunnerEffortsPayload)).toThrow(WireDecodeError);

    const partialRunnerEfforts = { ...canonical.effectRunnerEfforts };
    delete partialRunnerEfforts['ultra'];
    expect(() =>
      decodeModelCatalogResponse(
        cloneCatalogAsWire({ effectRunnerEfforts: partialRunnerEfforts }),
      ),
    ).toThrow(/missing from effectRunnerEfforts/i);

    expect(() =>
      decodeModelCatalogResponse(
        cloneCatalogAsWire({
          effectRunnerEfforts: { ...canonical.effectRunnerEfforts, phantom: 'high' },
        }),
      ),
    ).toThrow(/missing from effectTitles/i);

    expect(() =>
      decodeModelCatalogResponse(
        cloneCatalogAsWire({
          effectRunnerEfforts: { ...canonical.effectRunnerEfforts, high: 'deep' },
        }),
      ),
    ).toThrow(WireDecodeError);

    expect(() =>
      decodeModelCatalogResponse(
        cloneCatalogAsWire({
          discussionSeatDefaults: {
            a: 'gpt-6.2-sol',
            moderator: 'missing-model-id',
            b: 'gpt-6.1-terra',
          },
        }),
      ),
    ).toThrow(/unknown model id/i);

    expect(() =>
      decodeModelCatalogResponse(
        cloneCatalogAsWire({
          defaultDiscussionAssistantModelId: 'gpt-6.2-astra',
        }),
      ),
    ).toThrow(/must be in discussionAssistantModelIds/i);

    expect(() =>
      decodeModelCatalogResponse(
        cloneCatalogAsWire({
          defaultModelId: 'gpt-6.2-astra',
          defaultDiscussionAssistantModelId: 'gpt-6.2-astra',
          discussionAssistantModelIds: ['gpt-6.2-astra'],
          discussionSeatDefaults: {
            a: 'gpt-6.2-astra',
            moderator: 'gpt-6.2-astra',
            b: 'gpt-6.2-astra',
          },
          models: [
            buildMinimalModel({
              roleAffinity: {
                COORDINATOR: 101,
                LEADER_CANDIDATE: 90,
                WORKER: 80,
                VERIFIER: 80,
              },
            }),
          ],
        }),
      ),
    ).toThrow(WireDecodeError);
  });

  it('resolves scheduled discussion seats from catalog discussionSeatDefaults and fails closed when unloaded', () => {
    expect(getScheduleDiscussionModelIds()).toEqual([
      'gpt-6.2-sol',
      'gpt-6.2-astra',
      'gpt-6.1-terra',
    ]);
    const action = buildScheduledAction({
      kind: 'discussion',
      prompt: 'Weekly review',
      workspaceId: null,
      workspaceName: 'Personal',
      workspacePath: null,
      workspaceScope: null,
      modelId: 'gpt-6.2-astra',
      provider: 'codex',
      effect: 'high',
      fastMode: false,
      chatApprovalMode: 'workspace-write',
      dagApprovalMode: 'approve_for_me',
      dagCount: 3,
      dagSlots: [],
      excludedModelIds: [],
    });
    expect(action.kind).toBe('discussion');
    if (action.kind === 'discussion') {
      expect(action.request.models.a.modelId).toBe('gpt-6.2-sol');
      expect(action.request.models.moderator.modelId).toBe('gpt-6.2-astra');
      expect(action.request.models.b.modelId).toBe('gpt-6.1-terra');
    }

    resetModelCatalog();
    expect(() =>
      buildScheduledAction({
        kind: 'discussion',
        prompt: 'Weekly review',
        workspaceId: null,
        workspaceName: 'Personal',
        workspacePath: null,
        workspaceScope: null,
        modelId: 'gpt-6.2-astra',
        provider: 'codex',
        effect: 'high',
        fastMode: false,
        chatApprovalMode: 'workspace-write',
        dagApprovalMode: 'approve_for_me',
        dagCount: 3,
        dagSlots: [],
        excludedModelIds: [],
      }),
    ).toThrow();
  });

  it('automatically retries after an initial 503 when Gateway is online, surfaces the retry banner, and clears it once hydrated', async () => {
    resetModelCatalog();
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    let catalogAttempts = 0;
    const fetchImpl: typeof fetch = (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/healthz')) {
        return Promise.resolve(
          new Response(JSON.stringify({ status: 'alive', request_id: 'req-h-503' }), {
            status: 200,
          }),
        );
      }
      if (url.endsWith('/diagnostics/console/model-catalog')) {
        catalogAttempts += 1;
        if (catalogAttempts === 1) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                error: {
                  code: 'ORCHESTRATION_UNAVAILABLE',
                  message: 'Orchestration is still booting',
                },
              }),
              { status: 503 },
            ),
          );
        }
        return Promise.resolve(
          new Response(JSON.stringify(loadCanonicalModelCatalogWirePayload()), { status: 200 }),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({ detail: 'not mocked' }), { status: 404 }));
    };

    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl,
    });

    render(<App client={client} initialCenterView="empty" />);

    await waitFor(() => {
      expect(catalogAttempts).toBeGreaterThanOrEqual(1);
      expect(screen.getByTestId('model-catalog-banner')).toHaveAttribute('role', 'alert');
      expect(screen.getByTestId('model-catalog-retry-button')).toBeEnabled();
    });

    await waitFor(
      () => {
        expect(catalogAttempts).toBe(2);
        expect(getModelCatalogSnapshot().loaded).toBe(true);
        expect(getModelCatalogSnapshot().models).toHaveLength(getCanonicalModelCatalogConfig().models.length);
        expect(screen.queryByTestId('model-catalog-banner')).toBeNull();
      },
      { timeout: 3000 },
    );

    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it('recovers immediately when the user clicks the manual catalog retry button after a 503', async () => {
    const user = userEvent.setup();
    resetModelCatalog();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    let catalogAttempts = 0;
    const fetchImpl: typeof fetch = (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/healthz')) {
        return Promise.resolve(
          new Response(JSON.stringify({ status: 'alive', request_id: 'req-h-manual' }), {
            status: 200,
          }),
        );
      }
      if (url.endsWith('/diagnostics/console/model-catalog')) {
        catalogAttempts += 1;
        if (catalogAttempts === 1) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                error: {
                  code: 'ORCHESTRATION_UNAVAILABLE',
                  message: 'Orchestration temporarily unavailable',
                },
              }),
              { status: 503 },
            ),
          );
        }
        return Promise.resolve(
          new Response(JSON.stringify(loadCanonicalModelCatalogWirePayload()), { status: 200 }),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({ detail: 'not mocked' }), { status: 404 }));
    };

    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl,
    });

    render(<App client={client} initialCenterView="empty" />);

    const retryButton = await screen.findByTestId('model-catalog-retry-button');
    await waitFor(() => {
      expect(screen.getByTestId('model-catalog-banner')).toHaveAttribute('role', 'alert');
      expect(retryButton).toBeEnabled();
    });

    await user.click(retryButton);

    await waitFor(() => {
      expect(catalogAttempts).toBe(2);
      expect(getModelCatalogSnapshot().loaded).toBe(true);
      expect(screen.queryByTestId('model-catalog-banner')).toBeNull();
    });
  });

  it('renders loading placeholders in DiscussionRoom and DiscussionHandoffPanel while unloaded and preserves user drafts across subsequent catalog refreshes', async () => {
    const user = userEvent.setup();
    resetModelCatalog();

    const { unmount, rerender } = render(<DiscussionRoom active={false} />);
    expect(screen.queryByTestId('discussion-room-catalog-loading')).toBeNull();
    rerender(<DiscussionRoom active />);
    expect(screen.getByTestId('discussion-room-catalog-loading')).not.toBeNull();
    expect(document.getElementById('discussion-goal')).toBeNull();

    act(() => {
      hydrateModelCatalog(getCanonicalModelCatalogConfig());
    });

    const goalTextarea = await waitFor(() => {
      expect(screen.queryByTestId('discussion-room-catalog-loading')).toBeNull();
      const el = document.getElementById('discussion-goal');
      if (el === null) {
        throw new Error('Expected discussion-goal textarea after hydration');
      }
      return el;
    });

    await user.type(goalTextarea, 'Keep this draft across catalog refresh');
    expect(goalTextarea).toHaveValue('Keep this draft across catalog refresh');

    act(() => {
      hydrateModelCatalog(
        decodeModelCatalogResponse(cloneCatalogAsWire({ catalogVersion: '2026.12.2' })),
      );
    });
    expect(goalTextarea).toHaveValue('Keep this draft across catalog refresh');
    unmount();

    resetModelCatalog();
    render(
      <DiscussionHandoffPanel
        sessionId="disc-unification-1"
        planDraft={{
          sessionId: 'disc-unification-1',
          planId: 'plan-1',
          moderatorModel: 'gpt-6.2-astra',
          planTitle: 'Catalog Handoff Plan',
          planPrompt: 'Initial plan prompt',
          recommendedMode: 'dag',
          citedPaths: [],
          generatedAtMs: 1_795_000_000_000,
        }}
        stage="execution_setup"
        regenerating={false}
        errorMessage={null}
        activeWorkspaceName="heterarchy-page"
        attachedSkillIds={[]}
        skills={[]}
        skillPackages={[]}
        profiles={[]}
        defaults={{
          dagModelMode: 'mixed',
          dagAgentCount: 3,
          worktreeIsolated: true,
          dagExcludedModelIds: [],
          dagAgentSlots: [],
          approvalMode: 'approve_for_me',
          selectedProfileId: null,
        }}
        onChangeStage={vi.fn()}
        onRegeneratePlan={vi.fn(() => Promise.resolve())}
        onLaunchPlannedExecution={vi.fn(() => Promise.resolve())}
        onDismiss={vi.fn()}
      />,
    );

    expect(screen.getByTestId('discussion-handoff-catalog-loading')).not.toBeNull();
    expect(screen.queryByTestId('discussion-handoff-panel')).toBeNull();

    act(() => {
      hydrateModelCatalog(getCanonicalModelCatalogConfig());
    });

    await waitFor(() => {
      expect(screen.queryByTestId('discussion-handoff-catalog-loading')).toBeNull();
      expect(screen.getByTestId('discussion-handoff-panel')).not.toBeNull();
    });

    await user.click(screen.getByTestId('discussion-handoff-exec-mode-edit'));
    const execTextarea = screen.getByTestId('discussion-handoff-exec-textarea');
    await user.type(execTextarea, ' + user edit');
    expect(execTextarea).toHaveValue('Initial plan prompt + user edit');

    act(() => {
      hydrateModelCatalog(
        decodeModelCatalogResponse(cloneCatalogAsWire({ catalogVersion: '2026.12.3' })),
      );
    });
    expect(execTextarea).toHaveValue('Initial plan prompt + user edit');
  });

  it('renders an additional model, assistant, and custom effect from models.toml in UI and persona validator with zero TS edits', async () => {
    const user = userEvent.setup();
    const baseToml = readFileSync(resolveModelCatalogTomlPath(), 'utf8');
    const extendedToml = `${baseToml.replace(
      '"claude-haiku-5-5",\n]',
      '"claude-haiku-5-5",\n  "gemini-5-xenon",\n]',
    )}

[effects.deep]
title = "Deep"
runner_effort = "xhigh"

[[models]]
id = "gemini-5-xenon"
provider = "agy"
display_name = "Gemini 5 Xenon"
supports_fast_mode = false
strength_label = "차세대 초심층 추론"
effects = ["low", "high", "deep"]
default_effect = "deep"

[models.role_affinity]
coordinator = 95
leader_candidate = 97
worker = 91
verifier = 99

[models.recommended_effects]
coordinator = "deep"
leader_candidate = "deep"
worker = "high"
verifier = "deep"
`;

    const wirePayload = mapModelsTomlToWirePayload(parseToml(extendedToml), 'fixture/models.toml');
    const decoded = decodeModelCatalogResponse(wirePayload, 'fixture/models.toml');
    const snapshot = hydrateModelCatalog(decoded);

    expect(snapshot.models).toHaveLength(getCanonicalModelCatalogConfig().models.length + 1);
    expect(snapshot.discussionAssistantModels).toHaveLength(getCanonicalModelCatalogConfig().discussionAssistantModelIds.length + 1);
    expect(snapshot.effectTitles['deep']).toBe('Deep');
    expect(snapshot.effectRunnerEfforts['deep']).toBe('xhigh');

    const xenonModel = snapshot.modelsById.get('gemini-5-xenon');
    if (xenonModel === undefined) {
      throw new Error('Expected gemini-5-xenon in hydrated catalog');
    }

    const { unmount } = render(
      <FloatingComposer
        draftText=""
        activeWorkspaceName="heterarchy-page"
        worktreeIsolated
        approvalMode="approve_for_me"
        equippedSkillIds={[]}
        skills={[]}
        profiles={[]}
        selectedProfileId={null}
        isSubmitting={false}
        mutationsLocked={false}
        onChangeDraftText={() => undefined}
        onToggleWorktree={() => undefined}
        onCycleApprovalMode={() => undefined}
        onSelectProfile={() => undefined}
        onAttachSkill={() => undefined}
        onRemoveSkill={() => undefined}
        onRunSlashAction={() => undefined}
        onSubmitPrompt={() => Promise.resolve()}
      />,
    );

    await user.click(screen.getByTestId('model-effect-trigger'));
    await user.click(screen.getByTestId('open-model-picker-list'));
    await user.click(screen.getByRole('button', { name: 'AGY' }));

    const listView = screen.getByTestId('model-picker-list-view');
    const xenonButton = within(listView).getByRole('button', { name: /Gemini 5 Xenon/ });
    await user.click(xenonButton);
    expect(screen.getByTestId('model-effect-trigger').textContent).toContain('Gemini 5 Xenon');
    expect(screen.getByRole('button', { name: /Deep/ })).toBeEnabled();
    unmount();

    render(
      <DiscussionSeatAssistantControl
        role="a"
        seatLabel="참가자 A"
        assistants={{
          a: { count: 1, model: xenonModel, effect: 'deep' },
          b: { count: 0, model: xenonModel, effect: 'deep' },
        }}
        running={false}
        concluded={false}
      />,
    );

    const assistantList = screen.getByTestId('discussion-seat-assistant-model-list-a');
    expect(within(assistantList).getAllByRole('button')).toHaveLength(snapshot.discussionAssistantModels.length);
    const xenonAssistantBtn = screen.getByTestId('discussion-seat-assistant-model-a-gemini-5-xenon');
    expect(xenonAssistantBtn.textContent).toContain('Gemini 5 Xenon');
    expect(screen.getByTestId('discussion-seat-assistant-effect-a').textContent).toContain('Deep');

    const validSingle = validatePersonaTomlDraft(
      [
        'schema_version = 1',
        'id = "xenon-auditor"',
        'display_name = "Xenon Auditor"',
        'description = "Custom TOML model and effect binding"',
        'role_scope = "debater"',
        'default_provider = "agy"',
        'default_model = "gemini-5-xenon"',
        'default_effect = "deep"',
        'instructions = """',
        'Verify with deep reasoning.',
        '"""',
      ].join('\n'),
      [],
    );
    expect(validSingle.ok).toBe(true);
    if (validSingle.ok) {
      expect(validSingle.preview.bindingSummary).toEqual({
        key: 'discussionSetup.toml.bindingModelWithEffect',
        params: { model: 'Gemini 5 Xenon', effect: 'Deep' },
      });
    }

    const validPack = validatePersonaTomlDraft(
      [
        'schema_version = 1',
        'id = "xenon-pack"',
        'display_name = "Xenon Pack"',
        'description = "Pack with custom effect"',
        'role_scope = "pack"',
        '',
        '[seats]',
        'a = "p-a"',
        'moderator = "p-mod"',
        'b = "p-b"',
        '',
        '[[seat_configs]]',
        'seat = "a"',
        'provider = "agy"',
        'model_id = "gemini-5-xenon"',
        'effect = "deep"',
        'assistant_provider = "agy"',
        'assistant_model_id = "gemini-5-xenon"',
        'assistant_effect = "deep"',
      ].join('\n'),
      [],
    );
    expect(validPack.ok).toBe(true);

    const unsupportedPerModelEffect = validatePersonaTomlDraft(
      [
        'schema_version = 1',
        'id = "astra-bad-deep"',
        'display_name = "Astra Deep Mismatch"',
        'description = "Astra does not declare deep"',
        'role_scope = "debater"',
        'default_provider = "codex"',
        'default_model = "gpt-6.2-astra"',
        'default_effect = "deep"',
        'instructions = """',
        'Invalid per-model effect.',
        '"""',
      ].join('\n'),
      [],
    );
    expect(unsupportedPerModelEffect.ok).toBe(false);
    if (!unsupportedPerModelEffect.ok) {
      expect(unsupportedPerModelEffect.error.key).toBe('discussionSetup.toml.bindingInvalidEffect');
    }

    const invalidSeatAssistantEffect = validatePersonaTomlDraft(
      [
        'schema_version = 1',
        'id = "pack-bad-assistant-effect"',
        'display_name = "Pack Bad Assistant Effect"',
        'description = "Terra does not declare deep"',
        'role_scope = "pack"',
        '',
        '[seats]',
        'a = "p-a"',
        'moderator = "p-mod"',
        'b = "p-b"',
        '',
        '[[seat_configs]]',
        'seat = "a"',
        'assistant_provider = "codex"',
        'assistant_model_id = "gpt-6.1-terra"',
        'assistant_effect = "deep"',
      ].join('\n'),
      [],
    );
    expect(invalidSeatAssistantEffect.ok).toBe(false);
    if (!invalidSeatAssistantEffect.ok) {
      expect(invalidSeatAssistantEffect.error.key).toBe('discussionSetup.toml.bindingInvalidEffect');
    }

    const listener = vi.fn();
    const unsubscribe = subscribeModelCatalog(listener);
    try {
      const updatedEffortConfig = decodeModelCatalogResponse({
        ...wirePayload,
        effectRunnerEfforts: { ...decoded.effectRunnerEfforts, deep: 'high' },
      });
      const updatedSnapshot = hydrateModelCatalog(updatedEffortConfig);
      expect(updatedSnapshot).not.toBe(snapshot);
      expect(updatedSnapshot.effectRunnerEfforts['deep']).toBe('high');
      expect(listener).toHaveBeenCalledTimes(1);
    } finally {
      unsubscribe();
    }
  });

  it('fails closed with bindingCatalogUnavailable in personaTomlValidator when catalog is unloaded', () => {
    resetModelCatalog();
    expect(getModelCatalogSnapshot().loaded).toBe(false);
    expect(getModelCatalogSnapshot().effectRunnerEfforts).toEqual({});
    expect(enDiscussionSetup.toml.bindingCatalogUnavailable.length).toBeGreaterThan(0);
    expect(koDiscussionSetup.toml.bindingCatalogUnavailable.length).toBeGreaterThan(0);

    const unloadedSingle = validatePersonaTomlDraft(
      [
        'schema_version = 1',
        'id = "unloaded-single"',
        'display_name = "Unloaded Single"',
        'description = "Validates fail-closed when catalog unloaded"',
        'role_scope = "debater"',
        'default_provider = "codex"',
        'default_model = "gpt-6.2-astra"',
        'default_effect = "high"',
        'instructions = """',
        'Wait for catalog.',
        '"""',
      ].join('\n'),
      [],
    );
    expect(unloadedSingle.ok).toBe(false);
    if (!unloadedSingle.ok) {
      expect(unloadedSingle.error.key).toBe('discussionSetup.toml.bindingCatalogUnavailable');
    }

    const unloadedPack = validatePersonaTomlDraft(
      [
        'schema_version = 1',
        'id = "unloaded-pack"',
        'display_name = "Unloaded Pack"',
        'description = "Pack seat effect while unloaded"',
        'role_scope = "pack"',
        '',
        '[seats]',
        'a = "p-a"',
        'moderator = "p-mod"',
        'b = "p-b"',
        '',
        '[[seat_configs]]',
        'seat = "a"',
        'model_id = "gpt-6.2-astra"',
        'effect = "high"',
      ].join('\n'),
      [],
    );
    expect(unloadedPack.ok).toBe(false);
    if (!unloadedPack.ok) {
      expect(unloadedPack.error.key).toBe('discussionSetup.toml.bindingCatalogUnavailable');
    }
  });

  it('rejects forbidden prototype keys in effectTitles/effectRunnerEfforts and guards prototype lookups', () => {
    const wirePayload = loadCanonicalModelCatalogWirePayload();
    const decoded = decodeModelCatalogResponse(wirePayload);
    const withProtoTitle = JSON.parse(
      JSON.stringify(wirePayload).replace(
        '"effectTitles":{',
        '"effectTitles":{"__proto__":"polluted",',
      ),
    ) as unknown;
    expect(() => decodeModelCatalogResponse(withProtoTitle)).toThrow(WireDecodeError);

    const withConstructorEffort = {
      ...wirePayload,
      effectRunnerEfforts: {
        ...decoded.effectRunnerEfforts,
        constructor: 'high',
      },
    };
    expect(() => decodeModelCatalogResponse(withConstructorEffort)).toThrow(WireDecodeError);

    expect(Object.getPrototypeOf(decoded.effectTitles)).toBeNull();
    expect(Object.getPrototypeOf(decoded.effectRunnerEfforts)).toBeNull();

    const snap = hydrateModelCatalog(decoded);
    expect(formatNativeEffectTitle('toString', snap)).toBe('toString');
    expect(canonicalizeBenchmarkModelId('constructor', 'agy', snap)).toBe('constructor');
  });
});
