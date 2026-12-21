import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { decodeOwnerDecisionInbox } from '../../src/renderer/api/ownerDecisionInboxDecoders';
import type {
  AutopilotPreflightCoverageRequest,
  AutopilotPreflightCoverageResponse,
  ConsoleMcpRegistryResponse,
  ConsoleProjectItem,
  ConsoleSystemHealthResponse,
  DagBlueprintDraftItem,
  DecideDeferredMemoryRequest,
  DeferredMemoryDecisionItem,
  DiscoveredMcpCandidatesResponse,
  DiscussionPlanHandoffResponse,
  ResolveMcpRoleMountRequest,
} from '../../src/renderer/api/types';
import type { ComposerSubmitMeta } from '../../src/renderer/components/center/composerDocumentAttachments';
import type { OwnerDecisionInboxController } from '../../src/renderer/app/useOwnerDecisionInbox';
import { DecisionInboxView } from '../../src/renderer/components/center/DecisionInboxView';
import {
  DiscussionHandoffPanel,
  type DiscussionHandoffDefaults,
} from '../../src/renderer/components/center/DiscussionHandoffPanel';
import {
  FloatingComposer,
  type FloatingComposerProps,
} from '../../src/renderer/components/center/FloatingComposer';
import { buildAutoAgentSlots } from '../../src/renderer/components/center/orchestrationPromptBuilders';
import { ProjectHomeDashboardHeader } from '../../src/renderer/components/center/ProjectHomeDashboardHeader';
import { ProjectSettingsView } from '../../src/renderer/components/center/ProjectSettingsView';
import { SettingsView } from '../../src/renderer/components/center/SettingsView';
import { SkillsDirectoryView } from '../../src/renderer/components/center/SkillsDirectoryView';
import { useNativeOrganizations } from '../../src/renderer/components/center/useNativeOrganizations';
import { CommandPalette } from '../../src/renderer/components/navigation/CommandPalette';
import { LeftIconRail } from '../../src/renderer/components/rail/LeftIconRail';
import { SystemHealthDoctorPanel } from '../../src/renderer/components/system-health/SystemHealthDoctorPanel';
import { i18n } from '../../src/renderer/i18n';
import { parseDagRunId, parseWorkspaceId } from '../../src/shared/ids';
import { PROJECT_ID } from '../fixtures/nativeOrganizationWire';

const WORKSPACE_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const DAG_RUN_ID = parseDagRunId('22222222-2222-4222-8222-222222222222');
const SHA_256 = 'c'.repeat(64);

const OFFLINE_STUB_CLIENT = new GatewayClient({
  baseUrl: 'https://gateway.test',
  getAuth: () => ({ orchestrationToken: 'test-token' }),
  fetchImpl: () => Promise.resolve(new Response('{}', { status: 404 })),
});

function createEmptyInboxController(): OwnerDecisionInboxController {
  const inbox = decodeOwnerDecisionInbox({
    totalCount: 0,
    byProject: [],
    decisions: [],
    dagRunEscalations: [],
    scheduleCircuits: [],
  });
  return {
    loadState: { kind: 'loaded', inbox },
    badgeState: { kind: 'loaded', totalCount: 0 },
    switcherState: { kind: 'loaded', byProject: [] },
    closingRefusals: new Map(),
    retainedDriftNotes: new Map(),
    resolvedReceipts: [],
    governanceFocus: null,
    refresh: vi.fn(async () => {}),
    notifyMutationSettled: vi.fn(),
    recordClosingRefusal: vi.fn(),
    recordResolvedReceipt: vi.fn(),
    dismissReceipt: vi.fn(),
    clearReceipts: vi.fn(),
    openGovernanceFocus: vi.fn(),
    consumeGovernanceFocus: vi.fn(),
  };
}

function DecisionInboxMemoryHarness(props: {
  readonly items: DeferredMemoryDecisionItem[];
  readonly decideMock: (decisionId: string, request: DecideDeferredMemoryRequest) => void;
}): ReactElement {
  const organizations = useNativeOrganizations(OFFLINE_STUB_CLIENT, PROJECT_ID, () => {});
  const inbox = createEmptyInboxController();
  return (
    <DecisionInboxView
      client={{
        listPendingMemoryAdmissions: () => Promise.resolve({ items: [...props.items] }),
        decideMemoryAdmission: (decisionId, request) => {
          props.decideMock(decisionId, request);
          const isHold = request.action === 'hold';
          if (!isHold) {
            props.items.splice(0, props.items.length);
          }
          return Promise.resolve({
            candidateSlug: 'adr-oauth-pkce',
            disposition: 'DEFERRED_TO_DECISION_INBOX',
            idempotencyKey: 'idem-mem-1',
            rationale: isHold ? 'Held for owner review' : 'Promoted cleanly by owner',
            provenance: {
              dagRunId: DAG_RUN_ID,
              workspaceId: WORKSPACE_ID,
              convergedCommitOid: 'abc123def456',
              eventSeqStart: 10,
              eventSeqEnd: 18,
              verificationReceiptSha256: SHA_256,
            },
            eventSeqRange: '10..18',
            alexandriaReceipt: isHold
              ? null
              : {
                  noteId: 'alex-note-1',
                  path: request.targetPath ?? 'Contexts/Decisions/adr-oauth-pkce.md',
                  contentHash: 'h-123',
                  wikilink: '[[adr-oauth-pkce]]',
                  savedAtMs: 5_000,
                },
            deferredDecisionId: decisionId,
            deferredStatus: isHold ? 'DEFERRED_HOLD' : 'PROMOTED',
            replayed: false,
          });
        },
      }}
      inbox={inbox}
      gatewayHealth="online"
      governance={organizations.governance}
      profiles={[]}
    />
  );
}

function makeComposerProps(overrides: Partial<FloatingComposerProps> = {}): FloatingComposerProps {
  return {
    draftText: 'Refactor OAuth token refresh flow cleanly',
    activeWorkspaceName: 'heterarchy-page',
    worktreeIsolated: true,
    approvalMode: 'approve_for_me',
    executionMode: 'dag',
    dagAgentCount: 3,
    equippedSkillIds: [],
    skills: [],
    profiles: [],
    selectedProfileId: null,
    isSubmitting: false,
    mutationsLocked: false,
    onChangeDraftText: () => undefined,
    onToggleWorktree: () => undefined,
    onCycleApprovalMode: () => undefined,
    onSelectProfile: () => undefined,
    onAttachSkill: () => undefined,
    onRemoveSkill: () => undefined,
    onRunSlashAction: () => undefined,
    onSubmitPrompt: vi.fn(() => Promise.resolve(undefined)),
    ...overrides,
  };
}

describe('Wave 2B Control-Plane UI behavioral contracts (S5 + G1 + G5 + R2)', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('ko');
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

  it('S5 isolates degraded auxiliary subsystems while keeping Core operational and executes 1-click Doctor playbooks', async () => {
    const user = userEvent.setup();
    let healed = false;
    const getSystemHealth = vi.fn(
      (): Promise<ConsoleSystemHealthResponse> =>
        Promise.resolve({
          overallStatus: healed ? 'HEALTHY' : 'DEGRADED',
          coreOperational: true,
          degradedAuxiliaryCount: healed ? 0 : 1,
          checkedAtMs: 1_000,
          core: [
            {
              subsystem: 'core_orchestration',
              tier: 'CORE',
              status: 'HEALTHY',
              reasonCode: 'READY',
              summary: 'Orchestration engine ready',
              impact: null,
              latencyMs: 8,
              recommendedAction: null,
            },
          ],
          auxiliary: [
            {
              subsystem: 'aux_alexandria',
              tier: 'AUXILIARY',
              status: healed ? 'HEALTHY' : 'DEGRADED',
              reasonCode: healed ? 'READY' : 'ALEXANDRIA_UNREACHABLE',
              summary: healed ? 'Alexandria MCP ready' : 'Alexandria hub down',
              impact: healed ? null : 'Auto-promotion queued to Decision Inbox',
              latencyMs: 25,
              recommendedAction: healed ? null : 'probe_alexandria_readiness',
            },
          ],
          availableDoctorActions: ['probe_alexandria_readiness', 'verify_workspace_scope'],
        }),
    );
    const runDoctorPlaybook = vi.fn(() => {
      healed = true;
      return Promise.resolve({
        receiptId: 'rcpt-alex-1',
        action: 'probe_alexandria_readiness' as const,
        idempotent: false,
        status: 'SUCCEEDED' as const,
        subsystem: 'aux_alexandria' as const,
        beforeStatus: 'DEGRADED' as const,
        afterStatus: 'HEALTHY' as const,
        summary: 'Alexandria HTTP endpoint recovered',
        executedAtMs: 2_000,
        steps: [
          {
            name: 'http_health',
            status: 'SUCCEEDED' as const,
            reasonCode: 'HTTP_200',
            detail: 'Health check ok',
          },
        ],
        recommendedCommands: [],
      });
    });

    const { unmount: unmountSettings } = render(
      <SettingsView
        gatewayHealth="online"
        initialSection="system"
        client={{ getSystemHealth, runDoctorPlaybook }}
        daemonLogs={null}
        isLoadingLogs={false}
        logsError={null}
        onRefreshLogs={() => undefined}
        onRetryGateway={() => undefined}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('system-health-core-pill')).toBeTruthy();
      expect(screen.getByTestId('system-health-degraded-aux-pill')).toBeTruthy();
    });
    expect(screen.getByText('ALEXANDRIA_UNREACHABLE')).toBeTruthy();

    await user.click(screen.getByTestId('doctor-run-probe_alexandria_readiness'));

    await waitFor(() => {
      expect(screen.getByTestId('doctor-receipt-panel')).toBeTruthy();
      expect(screen.getByTestId('system-health-healthy-aux-pill')).toBeTruthy();
    });
    expect(runDoctorPlaybook).toHaveBeenCalledWith({
      action: 'probe_alexandria_readiness',
      projectId: null,
    });
    expect(screen.getByTestId('doctor-receipt-panel').textContent).toContain('DEGRADED -> HEALTHY');
    unmountSettings();

    // Compact ProjectHome panel remains silent cleanly when gateway route returns 404
    const { container } = render(
      <SystemHealthDoctorPanel
        client={{
          getSystemHealth: () => Promise.reject(new Error('HTTP 404')),
        }}
        gatewayHealth="online"
        compact
      />,
    );
    await waitFor(() => {
      expect(container.querySelector('[data-testid="system-health-doctor-panel"]')).toBeNull();
    });

    // Cross-project switch resets Doctor receipt & fetches target project health cleanly
    const fetchByProject = vi.fn((pid?: string | null) =>
      Promise.resolve<ConsoleSystemHealthResponse>({
        overallStatus: 'HEALTHY',
        coreOperational: true,
        degradedAuxiliaryCount: 0,
        checkedAtMs: 3_000,
        core: [
          {
            subsystem: 'core_forge',
            tier: 'CORE',
            status: 'HEALTHY',
            reasonCode: pid === 'proj-b' ? 'PROJECT_B_OK' : 'PROJECT_A_OK',
            summary: `Checked ${pid ?? 'none'}`,
            impact: null,
            latencyMs: 5,
            recommendedAction: null,
          },
        ],
        auxiliary: [],
        availableDoctorActions: ['verify_workspace_scope'],
      }),
    );
    const { rerender: rerenderHealth } = render(
      <SystemHealthDoctorPanel
        projectId="proj-a"
        gatewayHealth="online"
        client={{ getSystemHealth: fetchByProject, runDoctorPlaybook }}
      />,
    );
    await waitFor(() => {
      expect(screen.getByText('PROJECT_A_OK')).toBeTruthy();
    });
    await user.click(screen.getByTestId('doctor-run-verify_workspace_scope'));
    await waitFor(() => {
      expect(screen.getByTestId('doctor-receipt-panel')).toBeTruthy();
    });
    rerenderHealth(
      <SystemHealthDoctorPanel
        projectId="proj-b"
        gatewayHealth="online"
        client={{ getSystemHealth: fetchByProject, runDoctorPlaybook }}
      />,
    );
    await waitFor(() => {
      expect(screen.getByText('PROJECT_B_OK')).toBeTruthy();
    });
    expect(screen.queryByTestId('doctor-receipt-panel')).toBeNull();
  });

  it('G1 gates ambiguous DAG submissions behind 1-2 preflight questions, supports skip & fail-open, and opens Blueprint Studio from Handoff', async () => {
    const user = userEvent.setup();
    const onSubmitPrompt = vi.fn<
      (overridePromptText?: string, meta?: ComposerSubmitMeta) => Promise<void>
    >(() => Promise.resolve(undefined));
    const evaluatePreflight = vi
      .fn<
        (req: AutopilotPreflightCoverageRequest) => Promise<AutopilotPreflightCoverageResponse>
      >()
      .mockResolvedValueOnce({
        status: 'needs_interview',
        readyToLaunch: false,
        coveredAxes: ['preservation_invariants'],
        missingAxes: ['modification_scope', 'acceptance_criteria'],
        interviewQuestions: [
          {
            axis: 'modification_scope',
            prompt: '어느 패키지만 수정하나요?',
            suggestedOptions: ['packages/auth'],
          },
          {
            axis: 'acceptance_criteria',
            prompt: '완료 판정 기준 커맨드는 무엇인가요?',
            suggestedOptions: ['npm run check'],
          },
        ],
        compiledAcceptanceCriteria: [],
        taskLane: 'deep_architecture',
      })
      .mockResolvedValueOnce({
        status: 'needs_interview',
        readyToLaunch: false,
        coveredAxes: ['modification_scope', 'preservation_invariants'],
        missingAxes: ['acceptance_criteria'],
        interviewQuestions: [
          {
            axis: 'acceptance_criteria',
            prompt: '완료 판정 기준 커맨드는 무엇인가요?',
            suggestedOptions: ['npm run check'],
          },
        ],
        compiledAcceptanceCriteria: [],
        taskLane: 'deep_architecture',
      })
      .mockResolvedValueOnce({
        status: 'complete',
        readyToLaunch: true,
        coveredAxes: ['modification_scope', 'preservation_invariants', 'acceptance_criteria'],
        missingAxes: [],
        interviewQuestions: [],
        compiledAcceptanceCriteria: [{ id: 'done-check', text: 'npm run check passes' }],
        taskLane: 'deep_architecture',
      });

    const { unmount } = render(
      <FloatingComposer
        {...makeComposerProps({
          onEvaluatePreflightCoverage: evaluatePreflight,
          onSubmitPrompt,
        })}
      />,
    );

    const submitBtn = screen.getByRole('button', { name: i18n.t('composer.send') });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByTestId('autopilot-preflight-gate-card')).toBeTruthy();
    });
    expect(onSubmitPrompt).not.toHaveBeenCalled();

    // Partial answer keeps gate open on remaining question instead of dropping or launching uncompiled
    await user.click(screen.getByTestId('autopilot-preflight-option-modification_scope-0'));
    await user.click(screen.getByTestId('autopilot-preflight-apply-btn'));
    await waitFor(() => {
      expect(evaluatePreflight).toHaveBeenCalledTimes(2);
      expect(screen.queryByTestId('autopilot-preflight-question-modification_scope')).toBeNull();
    });
    expect(screen.getByTestId('autopilot-preflight-gate-card')).toBeTruthy();
    expect(onSubmitPrompt).not.toHaveBeenCalled();

    // Answering the remaining axis submits both accumulated answers and launches with compiled criteria
    await user.click(screen.getByTestId('autopilot-preflight-option-acceptance_criteria-0'));
    await user.click(screen.getByTestId('autopilot-preflight-apply-btn'));

    await waitFor(() => {
      expect(onSubmitPrompt).toHaveBeenCalledTimes(1);
    });
    expect(evaluatePreflight.mock.calls[2]?.[0].interviewAnswers).toEqual([
      { axis: 'modification_scope', answer: 'packages/auth' },
      { axis: 'acceptance_criteria', answer: 'npm run check' },
    ]);
    const firstSubmit = onSubmitPrompt.mock.calls[0];
    expect(firstSubmit?.[0]).toBeUndefined();
    expect(firstSubmit?.[1]?.launchAcceptance?.criteria).toEqual([
      { id: 'done-check', text: 'npm run check passes' },
    ]);

    unmount();

    // Switching executionMode from dag -> chat dismisses any stale preflight gate
    const { rerender: rerenderMode, unmount: unmountModeSwitch } = render(
      <FloatingComposer
        {...makeComposerProps({
          onEvaluatePreflightCoverage: vi.fn(() =>
            Promise.resolve({
              status: 'needs_interview' as const,
              readyToLaunch: false,
              coveredAxes: [],
              missingAxes: ['acceptance_criteria'] as const,
              interviewQuestions: [
                {
                  axis: 'acceptance_criteria' as const,
                  prompt: 'What verifies done?',
                  suggestedOptions: ['vitest run'],
                },
              ],
              compiledAcceptanceCriteria: [],
              taskLane: null,
            }),
          ),
        })}
      />,
    );
    await user.click(screen.getByRole('button', { name: i18n.t('composer.send') }));
    await waitFor(() => {
      expect(screen.getByTestId('autopilot-preflight-gate-card')).toBeTruthy();
    });
    rerenderMode(<FloatingComposer {...makeComposerProps({ executionMode: 'chat' })} />);
    expect(screen.queryByTestId('autopilot-preflight-gate-card')).toBeNull();
    rerenderMode(<FloatingComposer {...makeComposerProps({ executionMode: 'dag' })} />);
    await waitFor(() => {
      expect(screen.queryByTestId('autopilot-preflight-gate-card')).toBeNull();
    });
    unmountModeSwitch();

    // Expert skip path sends skipInterview: true and launches cleanly
    const onSubmitSkip = vi.fn(() => Promise.resolve(undefined));
    const evalSkip = vi.fn(
      (req: AutopilotPreflightCoverageRequest): Promise<AutopilotPreflightCoverageResponse> =>
        Promise.resolve({
          status: req.skipInterview === true ? 'skipped_by_expert' : 'needs_interview',
          readyToLaunch: req.skipInterview === true,
          coveredAxes: [],
          missingAxes: req.skipInterview === true ? [] : ['acceptance_criteria'],
          interviewQuestions:
            req.skipInterview === true
              ? []
              : [
                  {
                    axis: 'acceptance_criteria',
                    prompt: 'What verifies done?',
                    suggestedOptions: ['vitest run'],
                  },
                ],
          compiledAcceptanceCriteria: [],
          taskLane: null,
        }),
    );

    const { unmount: unmountSkip } = render(
      <FloatingComposer
        {...makeComposerProps({
          onEvaluatePreflightCoverage: evalSkip,
          onSubmitPrompt: onSubmitSkip,
        })}
      />,
    );
    await user.click(screen.getByRole('button', { name: i18n.t('composer.send') }));
    await waitFor(() => {
      expect(screen.getByTestId('autopilot-preflight-skip-btn')).toBeTruthy();
    });
    await user.click(screen.getByTestId('autopilot-preflight-skip-btn'));
    await waitFor(() => {
      expect(onSubmitSkip).toHaveBeenCalledTimes(1);
    });
    expect(evalSkip.mock.calls.at(-1)?.[0].skipInterview).toBe(true);
    unmountSkip();

    // Fail-open when preflight diagnostics route rejects (legacy Gateway 404)
    const onSubmitLegacy = vi.fn(() => Promise.resolve(undefined));
    render(
      <FloatingComposer
        {...makeComposerProps({
          onEvaluatePreflightCoverage: vi.fn(() => Promise.reject(new Error('404 Not Found'))),
          onSubmitPrompt: onSubmitLegacy,
        })}
      />,
    );
    await user.click(screen.getByRole('button', { name: i18n.t('composer.send') }));
    await waitFor(() => {
      expect(onSubmitLegacy).toHaveBeenCalledTimes(1);
    });

    // DiscussionHandoffPanel opens Blueprint Studio with full dagBlueprint payload
    const openedBlueprints: DagBlueprintDraftItem[] = [];
    const defaults: DiscussionHandoffDefaults = {
      dagModelMode: 'mixed',
      dagAgentCount: 3,
      worktreeIsolated: true,
      dagExcludedModelIds: [],
      dagAgentSlots: buildAutoAgentSlots(3, []),
      approvalMode: 'approve_for_me',
      selectedProfileId: null,
    };
    const handoffWithBlueprint: DiscussionPlanHandoffResponse = {
      sessionId: 'disc-blueprint-1',
      planId: 'plan-bp-1',
      moderatorModel: 'gpt-6.2-astra',
      planTitle: 'Auth Overhaul Blueprint',
      planPrompt: 'Execute multi-wave auth overhaul cleanly.',
      recommendedMode: 'dag',
      citedPaths: ['src/auth.ts'],
      generatedAtMs: 1_733_000_000_000,
      dagBlueprint: {
        slices: [
          {
            sliceId: 'slice-research',
            title: 'Audit auth flow',
            waveIndex: 1,
            role: 'RESEARCHER',
            objective: 'Map existing token storage',
            writeFiles: [],
            nodeAcceptanceCriteria: [],
          },
        ],
        nodeAcceptanceCriteria: {},
        recommendedRoster: [
          {
            role: 'RESEARCHER',
            rosterName: 'researcher-1',
            provider: 'agy',
            modelId: 'gemini-4-carbon',
            effect: 'high',
            objective: 'Map tokens read-only',
            allowSubagents: false,
            writeFiles: [],
          },
        ],
        taskLane: 'security_audit',
        convergenceLoop: { maxRounds: 3, requireReviewerGate: true },
      },
    };
    render(
      <DiscussionHandoffPanel
        sessionId="disc-blueprint-1"
        planDraft={handoffWithBlueprint}
        activePlanId="plan-bp-1"
        planHistory={[]}
        stage="planning_review"
        mutationsLocked={false}
        regenerating={false}
        errorMessage={null}
        activeWorkspaceName="repo"
        attachedSkillIds={[]}
        skills={[]}
        skillPackages={[]}
        profiles={[]}
        defaults={defaults}
        persistedState={null}
        onChangeStage={() => undefined}
        onRegeneratePlan={() => Promise.resolve()}
        onLaunchPlannedExecution={() => Promise.resolve()}
        onOpenBlueprintInStudio={(draft) => {
          openedBlueprints.push(draft);
        }}
        onDismiss={() => undefined}
      />,
    );
    await user.click(screen.getByTestId('discussion-open-blueprint-studio-btn'));
    expect(openedBlueprints).toHaveLength(1);
    expect(openedBlueprints[0]?.id).toBe('disc-blueprint-1:plan-bp-1');
    expect(openedBlueprints[0]?.blueprint?.taskLane).toBe('security_audit');
  });

  it('G5 renders deferred memory candidates in Decision Inbox when governance rows are empty and promotes with provenance receipt', async () => {
    const user = userEvent.setup();
    const decideMock = vi.fn<(decisionId: string, request: DecideDeferredMemoryRequest) => void>();
    const items: DeferredMemoryDecisionItem[] = [
      {
        decisionId: 'mem-1',
        dagRunId: DAG_RUN_ID,
        workspaceId: WORKSPACE_ID,
        candidateSlug: 'adr-oauth-pkce',
        title: 'Adopt OAuth PKCE',
        targetPath: 'Contexts/Decisions/adr-oauth-pkce.md',
        tags: ['auth'],
        markdownBody: '## Decision\nEnforce S256 PKCE.',
        rationale: 'Alexandria offline during settlement',
        idempotencyKey: 'idem-mem-1',
        provenance: {
          dagRunId: DAG_RUN_ID,
          workspaceId: WORKSPACE_ID,
          convergedCommitOid: 'abc123def456',
          eventSeqStart: 10,
          eventSeqEnd: 18,
          verificationReceiptSha256: SHA_256,
        },
        eventSeqRange: '10..18',
        status: 'PENDING',
        createdAtMs: 1_000,
        updatedAtMs: 2_000,
      },
    ];

    render(<DecisionInboxMemoryHarness items={items} decideMock={decideMock} />);

    await waitFor(() => {
      expect(screen.getByTestId('memory-admission-card-mem-1')).toBeTruthy();
    });
    expect(screen.queryByTestId('inbox-status-empty')).toBeNull();
    expect(screen.getByTestId('memory-admission-card-mem-1').textContent).toContain('#10..18');

    // Holding retains active controls with an inline DEFERRED_HOLD notice
    await user.click(screen.getByTestId('memory-hold-btn-mem-1'));
    await waitFor(() => {
      expect(screen.getByTestId('memory-held-notice-mem-1')).toBeTruthy();
    });
    expect(screen.getByTestId('memory-promote-btn-mem-1')).toBeTruthy();
    expect(screen.getByTestId('memory-discard-btn-mem-1')).toBeTruthy();

    await user.click(screen.getByTestId('memory-edit-toggle-mem-1'));
    await user.clear(screen.getByTestId('memory-title-input-mem-1'));
    await user.type(screen.getByTestId('memory-title-input-mem-1'), 'Adopt OAuth PKCE v2');

    await user.click(screen.getByTestId('memory-promote-btn-mem-1'));

    await waitFor(() => {
      expect(screen.getByTestId('memory-receipt-mem-1')).toBeTruthy();
    });
    expect(decideMock).toHaveBeenCalledTimes(2);
    expect(decideMock.mock.calls[0]?.[1]?.action).toBe('hold');
    expect(decideMock.mock.calls[1]?.[0]).toBe('mem-1');
    expect(decideMock.mock.calls[1]?.[1]?.action).toBe('promote_to_alexandria');
    expect(decideMock.mock.calls[1]?.[1]?.title).toBe('Adopt OAuth PKCE v2');
    expect(screen.getByTestId('memory-receipt-mem-1').textContent).toContain('[[adr-oauth-pkce]]');
  });

  it('R2 lazily loads Unified MCP Catalog tab, blocks forbidden envKeys locally, persists clean specs, and previews read_only role mounts', async () => {
    const user = userEvent.setup();
    let registryState: ConsoleMcpRegistryResponse = {
      catalogProfileHash: 'cat-hash-001',
      runnerSyncStatus: 'not_checked',
      runnerSyncSnapshotHash: null,
      servers: [
        {
          serverId: 'fs-write',
          displayName: 'Workspace FS',
          transport: 'stdio',
          command: 'npx',
          args: ['-y', '@mcp/fs'],
          url: null,
          envKeys: ['WORKSPACE_ROOT'],
          accessClass: 'write_capable',
          scope: 'global',
          workspaceIds: [],
          enabled: true,
          pinnedTools: [],
          description: 'Writable workspace FS',
          updatedAtMs: 1_000,
        },
      ],
    };
    const listMcpRegistry = vi.fn(() => Promise.resolve(registryState));
    const upsertMcpRegistryServer = vi.fn(
      (req: Parameters<GatewayClient['upsertMcpRegistryServer']>[0]) => {
        const nextScope = req.scope ?? 'global';
        registryState = {
          catalogProfileHash: 'cat-hash-002',
          runnerSyncStatus: 'not_checked',
          runnerSyncSnapshotHash: null,
          servers: [
            ...registryState.servers,
            {
              serverId: req.serverId,
              displayName: req.displayName ?? req.serverId,
              transport: req.transport,
              command: req.command ?? null,
              args: [...(req.args ?? [])],
              url: req.url ?? null,
              envKeys: [...(req.envKeys ?? [])],
              accessClass: req.accessClass,
              scope: nextScope,
              workspaceIds: nextScope === 'workspace' ? [...(req.workspaceIds ?? [])] : [],
              enabled: req.enabled ?? true,
              pinnedTools: [...(req.pinnedTools ?? [])],
              description: req.description ?? '',
              updatedAtMs: 2_000,
            },
          ],
        };
        return Promise.resolve(registryState);
      },
    );
    const resolveMcpRoleMount = vi.fn(({ role, workspaceId }: ResolveMcpRoleMountRequest) =>
      Promise.resolve({
        role,
        workspaceId: workspaceId ?? null,
        readOnlyEnforced: true,
        mountedServers: registryState.servers.filter((s) => s.accessClass === 'read_only'),
        outOfScopeServerIds: [],
        excludedServerIds: registryState.servers
          .filter((s) => s.accessClass === 'write_capable')
          .map((s) => s.serverId),
        mcpProfileHash: 'role-hash-999',
      }),
    );

    render(
      <SettingsView
        gatewayHealth="online"
        client={{
          listMcpRegistry,
          upsertMcpRegistryServer,
          deleteMcpRegistryServer: vi.fn(() => Promise.resolve(registryState)),
          resolveMcpRoleMount,
        }}
        daemonLogs={null}
        isLoadingLogs={false}
        logsError={null}
        onRefreshLogs={() => undefined}
        onRetryGateway={() => undefined}
      />,
    );

    // Must not fetch MCP registry until the MCP Catalog tab is selected
    expect(listMcpRegistry).not.toHaveBeenCalled();

    await user.click(screen.getByTestId('settings-section-mcp'));

    await waitFor(() => {
      expect(screen.getByTestId('mcp-catalog-row-fs-write')).toBeTruthy();
    });

    // Security gate: forbid LD_PRELOAD env injection locally before calling Gateway
    await user.type(screen.getByTestId('mcp-form-server-id'), 'alexandria');
    await user.type(screen.getByTestId('mcp-form-command'), 'heterarchy-alexandria');
    await user.type(screen.getByTestId('mcp-form-env-keys'), 'LD_PRELOAD');
    await user.click(screen.getByTestId('mcp-form-submit-btn'));

    expect(screen.getByTestId('mcp-catalog-error')).toBeTruthy();
    expect(upsertMcpRegistryServer).not.toHaveBeenCalled();

    // Valid envKey succeeds
    await user.clear(screen.getByTestId('mcp-form-env-keys'));
    await user.type(screen.getByTestId('mcp-form-env-keys'), 'ALEXANDRIA_HOME');
    await user.click(screen.getByTestId('mcp-form-submit-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('mcp-catalog-row-alexandria')).toBeTruthy();
    });
    expect(upsertMcpRegistryServer).toHaveBeenCalledTimes(1);

    // Role-mount preview shows RESEARCHER enforced read-only with fs-write excluded
    await user.click(screen.getByTestId('mcp-role-preview-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('mcp-role-preview-result')).toBeTruthy();
    });
    expect(screen.getByTestId('mcp-role-preview-result').textContent).toContain('alexandria');
    expect(screen.getByTestId('mcp-role-preview-result').textContent).toContain('fs-write');
  });

  it('R2+ enforces strict separation between Global MCP, Current-Folder ProjectSettingsView MCP, and clean SkillsDirectoryView', async () => {
    const user = userEvent.setup();
    const HERTERARCHY_WS = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
    const SKY_WS = parseWorkspaceId('2d89ddca-c911-4263-bd0a-b3322ee6d9ef');
    const projects: readonly ConsoleProjectItem[] = [
      {
        projectId: HERTERARCHY_WS,
        workspaceId: HERTERARCHY_WS,
        displayName: 'herterarchy',
        hostPath: '/Users/dev/herterarchy',
        createdAtMs: 1_000,
        updatedAtMs: 1_000,
      },
      {
        projectId: SKY_WS,
        workspaceId: SKY_WS,
        displayName: 'sky-backcraft',
        hostPath: '/Users/dev/sky-backcraft',
        createdAtMs: 1_000,
        updatedAtMs: 1_000,
      },
    ];
    const skyProject = projects[1];
    if (skyProject === undefined) throw new Error('missing skyProject fixture');

    let registryState: ConsoleMcpRegistryResponse = {
      catalogProfileHash: 'cat-r2plus-001',
      runnerSyncStatus: 'not_checked',
      runnerSyncSnapshotHash: null,
      servers: [
        {
          serverId: 'shared-dual',
          displayName: 'Dual Folder Tool',
          transport: 'stdio',
          command: 'dual-mcp',
          args: [],
          url: null,
          envKeys: [],
          accessClass: 'read_only',
          scope: 'workspace',
          workspaceIds: [HERTERARCHY_WS, SKY_WS],
          enabled: true,
          pinnedTools: [],
          description: 'Bound to two folders for smart unbind test',
          updatedAtMs: 1_500,
        },
      ],
    };
    const buildCandidates = (): DiscoveredMcpCandidatesResponse => {
      const registeredIds = new Set(registryState.servers.map((s) => s.serverId));
      return {
        candidates: [
          {
            serverId: 'alexandria',
            displayName: 'Alexandria MCP',
            source: 'codex_global',
            sourcePath: '~/.codex/config.toml',
            transport: 'stdio',
            command: '/opt/homebrew/bin/heterarchy-alexandria',
            args: ['mcp'],
            url: null,
            envKeys: [],
            suggestedAccessClass: 'read_only',
            suggestedScope: 'global',
            suggestedWorkspaceIds: [],
            description: 'Alexandria memory hub',
            alreadyRegistered: registeredIds.has('alexandria'),
            importable: true,
            unimportableReason: null,
          },
          {
            serverId: 'sky-backcraft',
            displayName: 'sky-backcraft',
            source: 'codex_global',
            sourcePath: '~/.codex/config.toml',
            transport: 'streamable_http',
            command: null,
            args: [],
            url: 'https://skybackcraft.store/mcp',
            envKeys: [],
            suggestedAccessClass: 'read_only',
            suggestedScope: 'workspace',
            suggestedWorkspaceIds: [SKY_WS],
            description: 'Sky Backcraft domain MCP',
            alreadyRegistered: registeredIds.has('sky-backcraft'),
            importable: true,
            unimportableReason: null,
          },
          {
            serverId: 'broken-plugin',
            displayName: 'broken-plugin',
            source: 'antigravity_global',
            sourcePath: '~/.gemini/antigravity/mcp_config.json',
            transport: 'stdio',
            command: null,
            args: [],
            url: null,
            envKeys: [],
            suggestedAccessClass: 'read_only',
            suggestedScope: 'global',
            suggestedWorkspaceIds: [],
            description: 'Plugin without command',
            alreadyRegistered: false,
            importable: false,
            unimportableReason: 'Missing command or HTTP URL',
          },
        ],
      };
    };

    const listMcpRegistry = vi.fn(() => Promise.resolve(registryState));
    const discoverMcpCandidates = vi.fn(() => Promise.resolve(buildCandidates()));
    const upsertMcpRegistryServer = vi.fn(
      (req: Parameters<GatewayClient['upsertMcpRegistryServer']>[0]) => {
        const nextScope = req.scope ?? 'global';
        const nextWs = nextScope === 'workspace' ? [...(req.workspaceIds ?? [])] : [];
        const nextItem = {
          serverId: req.serverId,
          displayName: req.displayName ?? req.serverId,
          transport: req.transport,
          command: req.command ?? null,
          args: [...(req.args ?? [])],
          url: req.url ?? null,
          envKeys: [...(req.envKeys ?? [])],
          accessClass: req.accessClass,
          scope: nextScope,
          workspaceIds: nextWs,
          enabled: req.enabled ?? true,
      pinnedTools: [...(req.pinnedTools ?? [])],
          description: req.description ?? '',
          updatedAtMs: 2_000,
        };
        registryState = {
          catalogProfileHash: `cat-${registryState.servers.length + 1}`,
      runnerSyncStatus: 'not_checked',
      runnerSyncSnapshotHash: null,
          servers: [
            ...registryState.servers.filter((s) => s.serverId !== req.serverId),
            nextItem,
          ],
        };
        return Promise.resolve(registryState);
      },
    );
    const deleteMcpRegistryServer = vi.fn((serverId: string) => {
      registryState = {
        catalogProfileHash: `cat-del-${serverId}`,
      runnerSyncStatus: 'not_checked',
      runnerSyncSnapshotHash: null,
        servers: registryState.servers.filter((s) => s.serverId !== serverId),
      };
      return Promise.resolve(registryState);
    });
    const resolveMcpRoleMount = vi.fn(({ role, workspaceId }: ResolveMcpRoleMountRequest) => {
      const wsKey = workspaceId ?? null;
      const inScope = registryState.servers.filter(
        (s) => s.scope === 'global' || (wsKey !== null && s.workspaceIds.includes(wsKey)),
      );
      const outOfScopeServerIds = registryState.servers
        .filter((s) => !(s.scope === 'global' || (wsKey !== null && s.workspaceIds.includes(wsKey))))
        .map((s) => s.serverId);
      return Promise.resolve({
        role,
        workspaceId: wsKey,
        readOnlyEnforced: role !== 'WORKER' && role !== 'HELPER' && role !== 'chat',
        mountedServers: inScope,
        outOfScopeServerIds,
        excludedServerIds: [],
        mcpProfileHash: `mount-${wsKey ?? 'global'}`,
      });
    });

    // 1. Global Settings -> Global Shared MCP (scopeMode="global"): zero workspace controls, zero mixed rows
    const onOpenProjectSettings = vi.fn();
    const { unmount } = render(
      <SettingsView
        gatewayHealth="online"
        initialSection="mcp"
        projects={projects}
        activeWorkspaceId={SKY_WS}
        activeProjectName="sky-backcraft"
        onOpenProjectSettings={onOpenProjectSettings}
        client={{
          listMcpRegistry,
          discoverMcpCandidates,
          upsertMcpRegistryServer,
          deleteMcpRegistryServer,
          resolveMcpRoleMount,
        }}
        daemonLogs={null}
        isLoadingLogs={false}
        logsError={null}
        onRefreshLogs={() => undefined}
        onRetryGateway={() => undefined}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('mcp-discovered-row-alexandria')).toBeTruthy();
    });
    // Strict global isolation: folder-only 'shared-dual' must NOT appear in global registered list
    expect(screen.getByTestId('mcp-catalog-empty')).toBeTruthy();
    expect(screen.queryByTestId('mcp-catalog-row-shared-dual')).toBeNull();
    // Zero workspace filter/dropdown/checkbox/radio clutter
    expect(screen.queryByTestId('mcp-scope-filter-all')).toBeNull();
    expect(screen.queryByTestId('mcp-form-scope-workspace')).toBeNull();
    expect(screen.queryByTestId('mcp-import-workspace-select-sky-backcraft')).toBeNull();
    expect(screen.queryByTestId('mcp-workspace-preview-select')).toBeNull();
    // sky-backcraft shows folder recommendation warning in global mode
    expect(screen.getByTestId('mcp-discovered-folder-warning-sky-backcraft').textContent).toContain(
      'sky-backcraft',
    );
    expect(
      screen.getByTestId('mcp-discovered-unimportable-broken-plugin').textContent,
    ).toContain('Missing command or HTTP URL');

    // 1-click import alexandria globally
    await user.click(screen.getByTestId('mcp-import-global-alexandria'));
    await waitFor(() => {
      expect(screen.getByTestId('mcp-catalog-row-alexandria')).toBeTruthy();
    });
    expect(upsertMcpRegistryServer).toHaveBeenLastCalledWith(
      expect.objectContaining({
        serverId: 'alexandria',
        scope: 'global',
        workspaceIds: [],
      }),
    );

    // Global role preview always previews workspaceId: null
    await user.click(screen.getByTestId('mcp-role-preview-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('mcp-role-preview-result')).toBeTruthy();
    });
    expect(resolveMcpRoleMount).toHaveBeenLastCalledWith({
      role: 'RESEARCHER',
      workspaceId: null,
    });

    // Jump CTA to current folder settings works
    await user.click(screen.getByTestId('mcp-jump-to-project-scope-btn'));
    expect(onOpenProjectSettings).toHaveBeenCalledTimes(1);
    unmount();

    // 2. ProjectSettingsView -> Current-Folder MCP (scopeMode="project") locked to sky-backcraft
    const onOpenGlobalSettings = vi.fn();
    const onOpenSkillsDirectory = vi.fn();
    const { unmount: unmountProject } = render(
      <ProjectSettingsView
        project={skyProject}
        projects={projects}
        gatewayHealth="online"
        skills={[]}
        equippedSkillIds={[]}
        skillPackages={[]}
        onToggleEquipSkill={() => undefined}
        onApplySkillPackage={() => undefined}
        onRefreshSkills={() => undefined}
        onOpenSkillsDirectory={onOpenSkillsDirectory}
        onOpenGlobalSettings={onOpenGlobalSettings}
        client={{
          listMcpRegistry,
          discoverMcpCandidates,
          upsertMcpRegistryServer,
          deleteMcpRegistryServer,
          resolveMcpRoleMount,
          getSystemHealth: vi.fn(() =>
            Promise.resolve<ConsoleSystemHealthResponse>({
              overallStatus: 'HEALTHY',
              coreOperational: true,
              degradedAuxiliaryCount: 0,
              checkedAtMs: 1_000,
              core: [],
              auxiliary: [],
              availableDoctorActions: [],
            }),
          ),
        }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('mcp-catalog-row-shared-dual')).toBeTruthy();
    });
    // Zero global/workspace mixing controls
    expect(screen.queryByTestId('mcp-scope-filter-all')).toBeNull();
    expect(screen.queryByTestId('mcp-form-scope-global')).toBeNull();
    expect(screen.queryByTestId('mcp-workspace-preview-select')).toBeNull();
    // Global 'alexandria' appears ONLY in read-only inherited strip, NOT in folder-only list
    expect(screen.queryByTestId('mcp-catalog-row-alexandria')).toBeNull();
    expect(screen.getByTestId('mcp-inherited-global-pill-alexandria')).toBeTruthy();
    expect(screen.getByTestId('mcp-discovered-global-active-alexandria')).toBeTruthy();
    // sky-backcraft candidate is sorted FIRST with '이 폴더 추천' badge
    const discoveredRows = screen.getAllByTestId(/^mcp-discovered-row-/);
    expect(discoveredRows[0]?.getAttribute('data-testid')).toBe('mcp-discovered-row-sky-backcraft');
    expect(screen.getByTestId('mcp-discovered-recommended-sky-backcraft')).toBeTruthy();

    // 1-click import sky-backcraft strictly for SKY_WS
    await user.click(screen.getByTestId('mcp-import-project-sky-backcraft'));
    await waitFor(() => {
      expect(screen.getByTestId('mcp-catalog-row-sky-backcraft')).toBeTruthy();
    });
    expect(upsertMcpRegistryServer).toHaveBeenLastCalledWith(
      expect.objectContaining({
        serverId: 'sky-backcraft',
        scope: 'workspace',
        workspaceIds: [SKY_WS],
      }),
    );

    // Smart unbind for multi-folder server preserves sibling workspace (HERTERARCHY_WS)
    await user.click(screen.getByTestId('mcp-delete-btn-shared-dual'));
    await waitFor(() => {
      expect(screen.queryByTestId('mcp-catalog-row-shared-dual')).toBeNull();
    });
    expect(deleteMcpRegistryServer).not.toHaveBeenCalled();
    expect(upsertMcpRegistryServer).toHaveBeenLastCalledWith(
      expect.objectContaining({
        serverId: 'shared-dual',
        scope: 'workspace',
        workspaceIds: [HERTERARCHY_WS],
      }),
    );

    // Deleting single-folder server calls deleteMcpRegistryServer directly
    await user.click(screen.getByTestId('mcp-delete-btn-sky-backcraft'));
    await waitFor(() => {
      expect(deleteMcpRegistryServer).toHaveBeenCalledWith('sky-backcraft');
    });

    // Role preview in project mode is locked to SKY_WS
    await user.click(screen.getByTestId('mcp-role-preview-btn'));
    await waitFor(() => {
      expect(resolveMcpRoleMount).toHaveBeenLastCalledWith({
        role: 'RESEARCHER',
        workspaceId: SKY_WS,
      });
    });

    // Jump CTA to Global MCP passes 'mcp' section
    await user.click(screen.getByTestId('mcp-jump-to-global-scope-btn'));
    expect(onOpenGlobalSettings).toHaveBeenCalledWith('mcp');

    // Switch to Skills & Diagnostics tabs in ProjectSettingsView
    await user.click(screen.getByTestId('project-settings-section-skills'));
    expect(screen.getByTestId('project-folder-skills-panel')).toBeTruthy();
    await user.click(screen.getByTestId('project-settings-open-skills-dir-btn'));
    expect(onOpenSkillsDirectory).toHaveBeenCalledTimes(1);

    await user.click(screen.getByTestId('project-settings-section-diagnostics'));
    expect(screen.getByTestId('project-settings-folder-identity').textContent).toContain(
      '/Users/dev/sky-backcraft',
    );
    unmountProject();

    // 3. SkillsDirectoryView: legacy plugin & workspace_mcp tabs are gone; shortcuts route cleanly
    const onOpenProjectMcp = vi.fn();
    const onOpenGlobalMcp = vi.fn();
    render(
      <SkillsDirectoryView
        skills={[]}
        equippedSkillIds={[]}
        activeProjectName="sky-backcraft"
        isLoading={false}
        gatewayOnline
        errorMessage={null}
        onToggleEquipSkill={() => undefined}
        onOpenProjectMcp={onOpenProjectMcp}
        onOpenGlobalMcp={onOpenGlobalMcp}
        onRefreshSkills={() => undefined}
      />,
    );

    expect(screen.getByTestId('skills-tab-codex')).toBeTruthy();
    expect(screen.getByTestId('skills-tab-antigravity')).toBeTruthy();
    expect(screen.getByTestId('skills-tab-packages')).toBeTruthy();
    expect(screen.queryByTestId('skills-tab-plugin')).toBeNull();
    expect(screen.queryByTestId('skills-tab-workspace_mcp')).toBeNull();

    await user.click(screen.getByTestId('skills-open-project-mcp-btn'));
    expect(onOpenProjectMcp).toHaveBeenCalledTimes(1);
    await user.click(screen.getByTestId('skills-open-global-mcp-btn'));
    expect(onOpenGlobalMcp).toHaveBeenCalledTimes(1);
    cleanup();

    // 4. Navigation separation: LeftIconRail shows project_settings ONLY when a project is open,
    //    ProjectHomeDashboardHeader exposes project-home-open-settings-btn, and CommandPalette includes nav:project_settings.
    const onSelectRail = vi.fn();
    const { rerender: rerenderRail } = render(
      <LeftIconRail
        activeView="settings"
        projectName={null}
        sidebarOpen={false}
        gatewayHealth="online"
        quotaUsage={{ data: null, busy: false, error: null, refresh: vi.fn() }}
        onSelectView={onSelectRail}
        onOpenHealthPanel={vi.fn()}
      />,
    );
    expect(screen.queryByTestId('nav-rail-project-settings')).toBeNull();
    expect(screen.getByTestId('nav-rail-settings')).toBeTruthy();

    rerenderRail(
      <LeftIconRail
        activeView="home"
        projectName="sky-backcraft"
        sidebarOpen={false}
        gatewayHealth="online"
        quotaUsage={{ data: null, busy: false, error: null, refresh: vi.fn() }}
        onSelectView={onSelectRail}
        onOpenHealthPanel={vi.fn()}
      />,
    );
    await user.click(screen.getByTestId('nav-rail-project-settings'));
    expect(onSelectRail).toHaveBeenCalledWith('project_settings');
    cleanup();

    const onOpenHeaderSettings = vi.fn();
    render(
      <ProjectHomeDashboardHeader
        displayName="sky-backcraft"
        hostPath="/Users/dev/sky-backcraft"
        kpi={{ pendingDecisions: 0, activeWork: 0, scheduledJobs: 0, unreadNotifications: 0 }}
        onOpenScheduled={() => undefined}
        onOpenProjectSettings={onOpenHeaderSettings}
      />,
    );
    await user.click(screen.getByTestId('project-home-open-settings-btn'));
    expect(onOpenHeaderSettings).toHaveBeenCalledTimes(1);
    cleanup();

    const onPaletteNavigate = vi.fn();
    render(
      <CommandPalette
        open
        activeProjectName="sky-backcraft"
        projects={projects}
        threads={[]}
        runs={[]}
        schedules={[]}
        notifications={[]}
        onClose={() => undefined}
        onNavigate={onPaletteNavigate}
        onSelectProject={() => undefined}
        onSelectThread={() => undefined}
        onSelectRun={() => undefined}
        onSelectSchedule={() => undefined}
        onSelectNotification={() => undefined}
      />,
    );
    await user.click(screen.getByTestId('command-palette-item-nav:project_settings'));
    expect(onPaletteNavigate).toHaveBeenCalledWith('project_settings');
  });
});
