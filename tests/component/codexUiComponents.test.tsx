import { useState, type ReactElement } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FloatingComposer } from '../../src/renderer/components/center/FloatingComposer';
import { StreamCatchupRenderer } from '../../src/renderer/components/center/StreamCatchupRenderer';
import type {
  AgentProfileView,
  ApprovalMode,
  CodeDiffFileView,
  DagStateView,
  SwarmRunView,
  WorkspaceSkillView,
} from '../../src/renderer/components/types/uiModels';
import { RightWorkspacePane } from '../../src/renderer/components/workspace/RightWorkspacePane';

const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

const SAMPLE_SKILLS: readonly WorkspaceSkillView[] = [
  {
    id: 'codebase-refactor-guardian',
    name: 'Codebase Refactor Guardian',
    description: 'Enforce repository rules and eliminate anti-patterns',
    scope: 'workspace',
    relativePath: '.agents/skills/codebase-refactor-guardian/SKILL.md',
  },
  {
    id: 'impeccable',
    name: 'Impeccable UI Craft',
    description: 'Refine typography, layout hierarchy, and contrast',
    scope: 'global',
    relativePath: 'skills/impeccable/SKILL.md',
  },
];

const SAMPLE_PROFILES: readonly AgentProfileView[] = [
  {
    profileId: 'prof-sol',
    stableName: 'sol-verifier',
    displayName: 'Sol Verifier',
    providerFamily: 'chatgpt',
    preferredModel: 'gpt-6.1-sol',
    preferredReasoning: 'xhigh',
    lifecycleState: 'active',
    baseCapabilities: ['read-only', 'contract-audit'],
    revision: 1,
  },
];

function ComposerHarness({
  onSubmitted,
}: {
  readonly onSubmitted: (text: string, skills: readonly string[]) => void;
}): ReactElement {
  const [draftText, setDraftText] = useState('');
  const [equippedSkillIds, setEquippedSkillIds] = useState<readonly string[]>([]);
  const [worktreeIsolated, setWorktreeIsolated] = useState(true);
  const [approvalMode, setApprovalMode] = useState<ApprovalMode>('approve_for_me');

  return (
    <FloatingComposer
      draftText={draftText}
      activeWorkspaceName="heterarchy-page"
      branchName="main"
      worktreeIsolated={worktreeIsolated}
      approvalMode={approvalMode}
      equippedSkillIds={equippedSkillIds}
      skills={SAMPLE_SKILLS}
      profiles={SAMPLE_PROFILES}
      selectedProfileId="prof-sol"
      isSubmitting={false}
      mutationsLocked={false}
      onChangeDraftText={setDraftText}
      onToggleWorktree={setWorktreeIsolated}
      onCycleApprovalMode={() => {
        setApprovalMode((prev) =>
          prev === 'approve_for_me' ? 'ask_for_approval' : 'approve_for_me',
        );
      }}
      onSelectProfile={() => undefined}
      onAttachSkill={(skillId) => {
        setEquippedSkillIds((prev) => (prev.includes(skillId) ? prev : [...prev, skillId]));
      }}
      onRemoveSkill={(skillId) => {
        setEquippedSkillIds((prev) => prev.filter((id) => id !== skillId));
      }}
      onRunSlashAction={() => undefined}
      onSubmitPrompt={() => {
        onSubmitted(draftText, equippedSkillIds);
        return Promise.resolve();
      }}
    />
  );
}

describe('Codex UI core component contracts', () => {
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
  });

  it('opens the unified skill and action popover for BOTH $ and / triggers', async () => {
    const user = userEvent.setup();
    const submittedSpy = vi.fn();
    render(<ComposerHarness onSubmitted={submittedSpy} />);

    const input = screen.getByLabelText('Prompt composer');

    await user.type(input, '$ref');
    const popoverAfterDollar = screen.getByTestId('unified-skill-popover');
    expect(popoverAfterDollar.textContent).toContain('$codebase-refactor-guardian');
    expect(popoverAfterDollar.textContent).toContain('trigger: $ref');

    await user.click(screen.getByText('$codebase-refactor-guardian'));
    expect(screen.queryByTestId('unified-skill-popover')).toBeNull();
    expect(screen.getByLabelText('Remove skill codebase-refactor-guardian')).not.toBeNull();

    await user.type(input, '/impec');
    const popoverAfterSlash = screen.getByTestId('unified-skill-popover');
    expect(popoverAfterSlash.textContent).toContain('$impeccable');
    expect(popoverAfterSlash.textContent).toContain('trigger: /impec');

    await user.click(screen.getByText('$impeccable'));
    expect(screen.getByLabelText('Remove skill impeccable')).not.toBeNull();
  });

  it('preserves caught-up 0..offset text when switching between COMPLETED and ACTIVE nodes without restarting from 0', async () => {
    const user = userEvent.setup();
    const completedText =
      'Node 1 completed all scalar parser consolidations and passed 18 unit tests.';
    const activeInitialText = 'Node 2 active catch-up buffer already rendered up to offset 54';

    function NodeSwitchHarness(): ReactElement {
      const [selectedNode, setSelectedNode] = useState<'N1' | 'N2'>('N2');
      const [activeText, setActiveText] = useState(activeInitialText);

      const isN1 = selectedNode === 'N1';
      return (
        <div>
          <button
            type="button"
            onClick={() => {
              setSelectedNode('N1');
            }}
          >
            Switch N1 Completed
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedNode('N2');
            }}
          >
            Switch N2 Active
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveText((prev) => `${prev} + tail chunk`);
            }}
          >
            Append Delta
          </button>
          <StreamCatchupRenderer
            streamKey={selectedNode}
            text={isN1 ? completedText : activeText}
            offset={isN1 ? completedText.length : activeText.length}
            isCompleted={isN1}
            isStreaming={!isN1}
            statusLabel={isN1 ? 'EXITED' : 'SPAWNED'}
          />
        </div>
      );
    }

    render(<NodeSwitchHarness />);

    const initialRenderer = screen.getByTestId('stream-catchup-renderer');
    expect(initialRenderer.textContent).toContain(activeInitialText);

    await user.click(screen.getByText('Switch N1 Completed'));
    expect(screen.getByTestId('stream-catchup-renderer').textContent).toContain(completedText);

    // Background delta arrives while viewing N1
    await user.click(screen.getByText('Append Delta'));

    // Switching back to N2 immediately shows the entire 0..offset buffer without restarting from 0
    await user.click(screen.getByText('Switch N2 Active'));
    const resumedRenderer = screen.getByTestId('stream-catchup-renderer');
    expect(resumedRenderer.textContent).toContain(`${activeInitialText} + tail chunk`);
  });

  it('renders honest DAG found:false, lineage banner separation, Swarm Board/Members/Graph, and 2-step Settle gate with zero emojis', async () => {
    const user = userEvent.setup();
    const convergeSpy = vi.fn(() => Promise.resolve());
    const settleSpy = vi.fn(() => Promise.resolve());

    const missingDag: DagStateView = {
      kind: 'missing',
      goalId: 'goal-1',
    };

    const foundDag: DagStateView = {
      kind: 'found',
      goalId: 'goal-1',
      dagRevision: 4,
      headRevision: 4,
      nodes: [
        {
          nodeId: 'n1',
          ordinal: 1,
          title: 'Wire Scalar Types',
          objective: 'Consolidate scalar validators',
          acceptance: ['Strict booleans'],
          lifecycle: 'completed',
          lifecycleReason: null,
          status: 'completed',
          waitingOn: [],
          revision: 2,
          evidenceCount: 1,
          snapshotId: 'snap-1',
        },
        {
          nodeId: 'n2',
          ordinal: 2,
          title: 'Wire Parsers',
          objective: 'Update orchestration parsers',
          acceptance: ['Unit tests green'],
          lifecycle: 'active',
          lifecycleReason: null,
          status: 'pending',
          waitingOn: ['n1'],
          revision: 1,
          evidenceCount: 0,
          snapshotId: 'snap-2',
        },
      ],
      edges: [{ upstream: 'n1', downstream: 'n2' }],
      lineage: [{ priorNodeId: 'n0', successorNodeId: 'n2', kind: 'split' }],
    };

    const swarm: SwarmRunView = {
      swarmRunId: 'swarm-1',
      workspaceId: 'ws-1',
      title: 'Parser Swarm',
      state: 'CANDIDATE_READY',
      requiredVerifierQuorum: 1,
      totalTurnsUsed: 3,
      maxTotalTurns: 12,
      committedSeenWatermark: 1,
      members: [
        {
          memberId: 'm-coord',
          rosterName: 'coordinator',
          roleKind: 'COORDINATOR',
          workspaceMode: 'INHERIT',
          worktreePath: null,
          memberState: 'WAITING',
          profileId: 'prof-sol',
          modelLabel: 'gpt-6.1-sol',
          committedSeenSeq: 2,
          inflightTargetSeq: 2,
          activeSnapshotId: null,
          turnsUsed: 1,
        },
        {
          memberId: 'm-author',
          rosterName: 'author-1',
          roleKind: 'WORKER',
          workspaceMode: 'SHARE',
          worktreePath: '/tmp/wt',
          memberState: 'SUSPENDED_QUOTA',
          profileId: 'prof-sol',
          modelLabel: 'gpt-6-luna',
          committedSeenSeq: 1,
          inflightTargetSeq: 2,
          activeSnapshotId: 'snap-2',
          turnsUsed: 2,
        },
      ],
      messages: [
        {
          messageId: 'msg-1',
          sequence: 1,
          authorRosterName: 'coordinator',
          recipients: ['author-1'],
          mentionsAll: false,
          body: 'Own parser refactor',
          submittedAtMs: 1700000000000,
        },
        {
          messageId: 'msg-2',
          sequence: 2,
          authorRosterName: 'author-1',
          recipients: ['coordinator'],
          mentionsAll: false,
          body: 'Candidate ready for review',
          submittedAtMs: 1700000060000,
        },
      ],
      verdicts: [
        {
          verdictId: 'v-1',
          verifierMemberId: 'm-coord',
          outcome: 'ACCEPTED',
          rationale: 'All tests pass',
          reviewedDiffDigestHex: 'a'.repeat(64),
        },
      ],
      convergedCommitOid: 'b'.repeat(40),
      convergedTreeBlake3Hex: 'c'.repeat(64),
      convergedDiffDigestHex: 'a'.repeat(64),
      settlementId: null,
      settledFileCount: null,
      outboxSequence: null,
    };

    const diffFiles: readonly CodeDiffFileView[] = [
      {
        filePath: 'parsers.py',
        changeKind: 'modified',
        addedLines: 12,
        deletedLines: 3,
        lines: [{ kind: 'added', text: '+ if type(val) is not bool:' }],
      },
    ];

    const { rerender, container } = render(
      <RightWorkspacePane
        open={true}
        activeTab="dag"
        dagState={missingDag}
        selectedNodeId={null}
        swarm={swarm}
        profiles={SAMPLE_PROFILES}
        diffFiles={diffFiles}
        selectedDiffFilePath="parsers.py"
        branchLabel="worktree/parsers"
        mutationsLocked={false}
        isConverging={false}
        isSettling={false}
        gateError={null}
        footerMeta={{
          forgeDagRevision: 4,
          governanceRevision: 3,
          sseEpoch: 2,
          sseSequence: 48,
        }}
        onClose={() => undefined}
        onSelectTab={() => undefined}
        onSelectDagNode={() => undefined}
        onSelectMemberSnapshot={() => undefined}
        onSwitchMemberModel={() => Promise.resolve()}
        onPostBoardMessage={() => Promise.resolve()}
        onSelectDiffFile={() => undefined}
        onConvergeCandidate={convergeSpy}
        onForgeSettle={settleSpy}
      />,
    );

    expect(screen.getByTestId('dag-missing-notice').textContent).toContain('found: false');

    rerender(
      <RightWorkspacePane
        open={true}
        activeTab="dag"
        dagState={foundDag}
        selectedNodeId="n2"
        swarm={swarm}
        profiles={SAMPLE_PROFILES}
        diffFiles={diffFiles}
        selectedDiffFilePath="parsers.py"
        branchLabel="worktree/parsers"
        mutationsLocked={false}
        isConverging={false}
        isSettling={false}
        gateError={null}
        footerMeta={{
          forgeDagRevision: 4,
          governanceRevision: 3,
          sseEpoch: 2,
          sseSequence: 48,
        }}
        onClose={() => undefined}
        onSelectTab={() => undefined}
        onSelectDagNode={() => undefined}
        onSelectMemberSnapshot={() => undefined}
        onSwitchMemberModel={() => Promise.resolve()}
        onPostBoardMessage={() => Promise.resolve()}
        onSelectDiffFile={() => undefined}
        onConvergeCandidate={convergeSpy}
        onForgeSettle={settleSpy}
      />,
    );

    expect(screen.getByTestId('dag-lineage-banner').textContent).toContain('split');
    expect(screen.getByText('lifecycle: active')).not.toBeNull();
    expect(screen.getByText('status: pending')).not.toBeNull();
    expect(screen.getByText('waiting_on: 1. Wire Scalar Types')).not.toBeNull();

    rerender(
      <RightWorkspacePane
        open={true}
        activeTab="changes"
        dagState={foundDag}
        selectedNodeId="n2"
        swarm={swarm}
        profiles={SAMPLE_PROFILES}
        diffFiles={diffFiles}
        selectedDiffFilePath="parsers.py"
        branchLabel="worktree/parsers"
        mutationsLocked={false}
        isConverging={false}
        isSettling={false}
        gateError={null}
        footerMeta={{
          forgeDagRevision: 4,
          governanceRevision: 3,
          sseEpoch: 2,
          sseSequence: 48,
        }}
        onClose={() => undefined}
        onSelectTab={() => undefined}
        onSelectDagNode={() => undefined}
        onSelectMemberSnapshot={() => undefined}
        onSwitchMemberModel={() => Promise.resolve()}
        onPostBoardMessage={() => Promise.resolve()}
        onSelectDiffFile={() => undefined}
        onConvergeCandidate={convergeSpy}
        onForgeSettle={settleSpy}
      />,
    );

    const settleButton = screen.getByRole('button', { name: /2\. Forge Settle/i });
    await user.click(settleButton);
    expect(settleSpy).toHaveBeenCalledTimes(1);

    expect(EMOJI_PATTERN.test(container.textContent)).toBe(false);
  });
});
