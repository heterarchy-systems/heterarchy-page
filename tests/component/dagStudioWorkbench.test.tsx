import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  DagRunView,
} from '../../src/renderer/components/types/uiModels';
import { RightWorkspacePane } from '../../src/renderer/components/workspace/RightWorkspacePane';

const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

afterEach(() => {
  cleanup();
});

describe('DAG Studio workbench, run list, and settle gate contracts', () => {
  it('settles from step 2 of the changes tab once the candidate is ready', async () => {
    const user = userEvent.setup();
    const settleSpy = vi.fn(() => Promise.resolve());
    const dagRun: DagRunView = {
      dagRunId: 'dag-run-1',
      workspaceId: 'ws-1',
      title: 'Parser DAG Run',
      state: 'CANDIDATE_READY',
      requiredVerifierQuorum: 1,
      totalTurnsUsed: 3,
      maxTotalTurns: 12,
      committedSeenWatermark: 1,
      members: [],
      events: [],
      verdicts: [{ verifierMemberId: 'm-coord', outcome: 'ACCEPTED', rationale: 'ok', reviewedDiffDigestHex: 'a'.repeat(64) }],
      convergedCommitOid: 'b'.repeat(40),
      convergedTreeBlake3Hex: 'c'.repeat(64),
      convergedDiffDigestHex: 'a'.repeat(64),
    };
    const { container } = render(
      <RightWorkspacePane
        open
        activeTab="changes"
        dagState={{ kind: 'none' }}
        dagRun={dagRun}
        mutationsLocked={false}
        isConverging={false}
        isSettling={false}
        gateError={null}
        footerMeta={{ governanceRevision: 3, sseEpoch: 2, sseSequence: 48 }}
        onClose={() => undefined}
        onSelectTab={() => undefined}
        onConvergeCandidate={vi.fn(() => Promise.resolve())}
        onForgeSettle={settleSpy}
      />,
    );
    await user.click(screen.getByRole('button', { name: '2. 실행 정산' }));
    expect(settleSpy).toHaveBeenCalledTimes(1);
    expect(EMOJI_PATTERN.test(container.textContent)).toBe(false);
  });
});
