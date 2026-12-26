import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  DiscussionCompactionItem,
} from '../../src/renderer/api/types';
import { DiscussionArenaView } from '../../src/renderer/components/center/DiscussionArenaView';
import { makeStandardHarness } from '../helpers/discussionFixtures';
import { requireLoadedModelCatalog } from '../../src/renderer/config/modelCatalog';

describe('Per-role cited sources toggle & Discussion Compaction right sidebar', () => {
  beforeEach(() => {
    window.localStorage.clear();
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
    window.localStorage.clear();
  });

  it('computes compaction budget percentage from UTF-8 bytes with preset byte fallback rather than mixing promptChars with token budgetChars', async () => {
    const user = userEvent.setup();
    const catalog = requireLoadedModelCatalog();
    const modelA = catalog.modelsById.get('gemini-4-carbon') ?? catalog.defaultModel;
    const modelMod = catalog.modelsById.get('gpt-6.2-sol') ?? catalog.defaultModel;
    const modelB = catalog.modelsById.get('gpt-6-astra') ?? catalog.defaultModel;

    // promptChars (120_000) > budgetChars token cap (80_000), while promptBytes (120_000) / harness deep promptBytes (600_000) = 20%.
    const compactions: readonly DiscussionCompactionItem[] = [
      {
        compactionId: 'cmp-byte-ratio',
        roundIndex: 1,
        upToTurnSeq: 1,
        source: 'auto',
        headline: '심층 예산 바이트 비율 검증',
        summaryMarkdown: '바이트 기반 비율만 표시',
        promptChars: 120_000,
        promptBytes: 120_000,
        budgetChars: 80_000,
        budgetBytes: 0,
        anchoredTurnSeqs: [1],
        omittedTurnSeqs: [],
        createdAtMs: 1_795_000_001_000,
      },
    ];

    render(
      <DiscussionArenaView
        sessionId="disc-byte-ratio"
        goal="바이트 비율 검증"
        activeWorkspaceName="heterarchy-page"
        attachedSkillIds={[]}
        models={{ a: modelA, moderator: modelMod, b: modelB }}
        effects={{ a: 'high', moderator: 'high', b: 'high' }}
        compactions={compactions}
        contextPreset="deep"
        contextBudgets={makeStandardHarness().contextBudgets}
        externalRightTabRequest={{ tab: 'compaction', nonce: 1 }}
        running={false}
        steps={[]}
        activeStep={null}
        liveEvents={[]}
        turns={[]}
        conclusion={undefined}
        result={null}
        unavailableMessage={null}
        requestId="req-byte-ratio"
        totalElapsedLabel="00:05"
        activeStepElapsedLabel="00:00"
        queuedInterventionCount={0}
        copyMessage=""
        canRun={true}
        onBackToSetup={() => undefined}
        onStopDiscussion={() => undefined}
        onRestartDiscussion={() => undefined}
        onSubmitIntervention={() => undefined}
      />,
    );

    const liveSidebar = screen.getByTestId('discussion-live-sidebar');
    await user.click(within(liveSidebar).getByTestId('discussion-live-tab-compaction'));
    const budgetCard = within(liveSidebar).getByTestId('discussion-compaction-budget-card');
    expect(budgetCard.textContent).toContain('(20%)');
    expect(budgetCard.textContent).not.toContain('100%');
    expect(budgetCard.textContent).not.toContain('120,000 / 80,000');
  });
});
