import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodeDagRunUsage, type DagRunUsage } from '../../src/renderer/api/dagRunUsage';
import type { GatewayClient } from '../../src/renderer/api/gatewayClient';
import type { DagRun } from '../../src/renderer/api/types';
import { DagRunUsagePanel } from '../../src/renderer/components/executions/DagRunUsagePanel';
import {
  parseDagRunId,
  parseDagRunRevision,
  parseWorkspaceId,
} from '../../src/shared/ids';

const workspaceId = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const dagRunId = parseDagRunId('22222222-2222-4222-8222-222222222222');
const run: DagRun = {
  dagRunId,
  workspaceId,
  title: 'Usage run',
  state: 'ACTIVE',
  maxMembers: 4,
  maxSpawnDepth: 1,
  maxTotalTurns: 12,
  totalTurnsUsed: 1,
  requiredVerifierQuorum: 1,
  baselineCommitOid: '0123456789012345678901234567890123456789',
  baselineTreeBlake3Hex: '0123456789abcdef'.repeat(4),
  convergedCommitOid: null,
  convergedTreeBlake3Hex: null,
  convergedDiffDigestHex: null,
  settlementRequestId: null,
  revision: parseDagRunRevision(1),
  createdAtMs: 1,
  updatedAtMs: 2,
  replayed: false,
};

function usage(): DagRunUsage {
  return decodeDagRunUsage(
    {
      workspaceId,
      dagRunId,
      snapshotCount: 2,
      scannedSnapshotCount: 1,
      unavailableSnapshotCount: 0,
      usageReceiptCount: 1,
      receipts: [
        {
          snapshotId: '33333333-3333-4333-8333-333333333333',
          observedResultCaptured: true,
          usageReceiptCaptured: true,
          inputTokens: 10,
          cachedInputTokens: 4,
          outputTokens: 3,
        },
      ],
      totals: {
        inputTokens: { total: 10, receiptCount: 1 },
        cachedInputTokens: { total: 4, receiptCount: 1 },
        outputTokens: { total: 3, receiptCount: 1 },
      },
      currentContextUsage: {
        threadId: 'provider-thread',
        turnId: 'provider-turn',
        lastTotalTokens: 40,
        modelContextWindow: 100,
        observedAtMs: 7,
      },
    },
    { workspaceId, dagRunId },
  );
}

afterEach(() => cleanup());

describe('DagRunUsagePanel', () => {
  it('shows actual subtotals and partial coverage without polling run refreshes', async () => {
    const result = usage();
    const client = {
      getDagRunUsage: vi.fn<GatewayClient['getDagRunUsage']>().mockResolvedValue(result),
    };
    const { rerender } = render(
      <DagRunUsagePanel client={client} run={run} online={true} />,
    );

    await waitFor(() => expect(screen.getByText('10')).toBeTruthy());
    expect(screen.getByText(/사용 영수증 1건/)).toBeTruthy();
    expect(screen.getByText('4')).toBeTruthy();
    expect(screen.getByText(/마지막으로 관측한 대화 컨텍스트/)).toBeTruthy();
    expect(screen.getByText(/누락되었거나 조회하지 않은 스냅샷/)).toBeTruthy();

    rerender(
      <DagRunUsagePanel
        client={client}
        run={{ ...run, updatedAtMs: 3 }}
        online={true}
      />,
    );
    expect(client.getDagRunUsage).toHaveBeenCalledTimes(1);
  });

  it('keeps a visible foreground retry for usage read failures', async () => {
    const user = userEvent.setup();
    const result = usage();
    const getDagRunUsage = vi
      .fn<GatewayClient['getDagRunUsage']>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(result);
    render(<DagRunUsagePanel client={{ getDagRunUsage }} run={run} online={true} />);

    expect(await screen.findByRole('alert')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '다시 조회' }));
    await waitFor(() => expect(screen.getByText('10')).toBeTruthy());
    expect(getDagRunUsage).toHaveBeenCalledTimes(2);
  });
});
