import { describe, expect, it } from 'vitest';
import { WireDecodeError } from '../../src/shared/decode';
import { parseDagRunId, parseWorkspaceId } from '../../src/shared/ids';
import { decodeDagRunUsage } from '../../src/renderer/api/dagRunUsage';

const workspaceId = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const dagRunId = parseDagRunId('22222222-2222-4222-8222-222222222222');
const receipt = {
  snapshotId: '33333333-3333-4333-8333-333333333333',
  observedResultCaptured: true,
  usageReceiptCaptured: true,
  inputTokens: 10,
  cachedInputTokens: 4,
  outputTokens: 3,
};

function usagePayload(): Record<string, unknown> {
  return {
    workspaceId,
    dagRunId,
    snapshotCount: 2,
    scannedSnapshotCount: 1,
    unavailableSnapshotCount: 0,
    usageReceiptCount: 1,
    receipts: [receipt],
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
  };
}

describe('DAG-run usage decoder', () => {
  it('preserves actual subtotals and incomplete snapshot coverage', () => {
    const usage = decodeDagRunUsage(usagePayload(), { workspaceId, dagRunId });
    expect(usage.snapshotCount).toBe(2);
    expect(usage.scannedSnapshotCount).toBe(1);
    expect(usage.totals.inputTokens.total).toBe(10);
    expect(usage.totals.cachedInputTokens.total).toBe(4);
    expect(usage.currentContextUsage?.lastTotalTokens).toBe(40);
  });

  it('rejects cross-run responses, duplicate receipts, and unsafe token counts', () => {
    const wrongScope = { ...usagePayload(), dagRunId: '44444444-4444-4444-8444-444444444444' };
    expect(() => decodeDagRunUsage(wrongScope, { workspaceId, dagRunId })).toThrow(WireDecodeError);

    const duplicate = {
      ...usagePayload(),
      snapshotCount: 2,
      scannedSnapshotCount: 2,
      unavailableSnapshotCount: 0,
      usageReceiptCount: 2,
      receipts: [receipt, receipt],
    };
    expect(() => decodeDagRunUsage(duplicate, { workspaceId, dagRunId })).toThrow(WireDecodeError);

    const unsafe = {
      ...usagePayload(),
      totals: {
        inputTokens: { total: Number.MAX_SAFE_INTEGER + 1, receiptCount: 1 },
        cachedInputTokens: { total: 4, receiptCount: 1 },
        outputTokens: { total: 3, receiptCount: 1 },
      },
    };
    expect(() => decodeDagRunUsage(unsafe, { workspaceId, dagRunId })).toThrow(WireDecodeError);
  });
});
