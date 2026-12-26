import {
  expectBoolean,
  expectInteger,
  expectNullable,
  expectRecord,
  expectString,
  field,
  listOf,
  nullableField,
  requireField,
  WireDecodeError,
} from '../../shared/decode';
import {
parseDagRunId,
parseSnapshotId,
parseWorkspaceId,
type DagRunId,
type SnapshotId,
type WorkspaceId,
} from '../../shared/ids';

export interface DagRunUsageTokenTotal {
  readonly total: number | null;
  readonly receiptCount: number;
}

export interface DagRunUsageContext {
  readonly threadId: string;
  readonly turnId: string;
  readonly lastTotalTokens: number;
  readonly modelContextWindow: number;
  readonly observedAtMs: number;
}

export interface DagRunUsageReceipt {
  readonly snapshotId: SnapshotId;
  readonly observedResultCaptured: boolean;
  readonly usageReceiptCaptured: boolean;
  readonly inputTokens: number | null;
  readonly cachedInputTokens: number | null;
  readonly outputTokens: number | null;
}

export interface DagRunUsage {
  readonly workspaceId: WorkspaceId;
  readonly dagRunId: DagRunId;
  readonly snapshotCount: number;
  readonly scannedSnapshotCount: number;
  readonly unavailableSnapshotCount: number;
  readonly usageReceiptCount: number;
  readonly receipts: readonly DagRunUsageReceipt[];
  readonly totals: {
    readonly inputTokens: DagRunUsageTokenTotal;
    readonly cachedInputTokens: DagRunUsageTokenTotal;
    readonly outputTokens: DagRunUsageTokenTotal;
  };
  readonly currentContextUsage: DagRunUsageContext | null;
}

function count(value: unknown, path: string): number {
  const parsed = expectInteger(value, path, { min: 0 });
  if (!Number.isSafeInteger(parsed)) {
    throw new WireDecodeError(path, 'expected safe integer');
  }
  return parsed;
}

function nullableCount(value: unknown, path: string): number | null {
  return expectNullable(value, path, count);
}

function decodeTokenTotal(value: unknown, path: string): DagRunUsageTokenTotal {
  const record = expectRecord(value, path);
  const total = field(record, 'total', path, nullableCount);
  const receiptCount = field(record, 'receiptCount', path, count);
  if ((receiptCount === 0) !== (total === null)) {
    throw new WireDecodeError(path, 'total and receipt count disagree');
  }
  return { total, receiptCount };
}

function decodeUsageReceipt(value: unknown, path: string): DagRunUsageReceipt {
  const record = expectRecord(value, path);
  const inputTokens = field(record, 'inputTokens', path, nullableCount);
  const cachedInputTokens = field(record, 'cachedInputTokens', path, nullableCount);
  if (cachedInputTokens !== null && (inputTokens === null || cachedInputTokens > inputTokens)) {
    throw new WireDecodeError(`${path}.cachedInputTokens`, 'cached input exceeds reported input');
  }
  return {
    snapshotId: field(record, 'snapshotId', path, parseSnapshotId),
    observedResultCaptured: field(record, 'observedResultCaptured', path, expectBoolean),
    usageReceiptCaptured: field(record, 'usageReceiptCaptured', path, expectBoolean),
    inputTokens,
    cachedInputTokens,
    outputTokens: field(record, 'outputTokens', path, nullableCount),
  };
}

function decodeContextUsage(value: unknown, path: string): DagRunUsageContext {
  const record = expectRecord(value, path);
  const threadId = field(record, 'threadId', path, expectString);
  const turnId = field(record, 'turnId', path, expectString);
  const lastTotalTokens = field(record, 'lastTotalTokens', path, count);
  const modelContextWindow = field(record, 'modelContextWindow', path, count);
  const observedAtMs = field(record, 'observedAtMs', path, count);
  if (
    threadId.trim().length === 0 ||
    turnId.trim().length === 0 ||
    lastTotalTokens === 0 ||
    modelContextWindow === 0 ||
    lastTotalTokens > modelContextWindow ||
    observedAtMs === 0
  ) {
    throw new WireDecodeError(path, 'context observation is not trustworthy');
  }
  return { threadId, turnId, lastTotalTokens, modelContextWindow, observedAtMs };
}

function validateReceiptCoverage(
  receipts: readonly DagRunUsageReceipt[],
  counts: {
    readonly snapshot: number;
    readonly scanned: number;
    readonly unavailable: number;
    readonly usage: number;
  },
  path: string,
): void {
  const receiptIds = new Set(receipts.map((receipt) => receipt.snapshotId));
  const unavailableCount = receipts.filter((receipt) => !receipt.observedResultCaptured).length;
  const capturedUsageCount = receipts.filter((receipt) => receipt.usageReceiptCaptured).length;
  if (
    counts.scanned > counts.snapshot ||
    receipts.length !== counts.scanned ||
    counts.unavailable !== unavailableCount ||
    counts.usage !== capturedUsageCount ||
    receipts.some((receipt) => receipt.usageReceiptCaptured && !receipt.observedResultCaptured) ||
    receiptIds.size !== receipts.length
  ) {
    throw new WireDecodeError(path, 'receipt coverage is inconsistent');
  }
}

function decodeUsageTotals(
  value: unknown,
  receipts: readonly DagRunUsageReceipt[],
  path: string,
): DagRunUsage['totals'] {
  const totals = expectRecord(value, path);
  const inputTokens = field(totals, 'inputTokens', path, decodeTokenTotal);
  const cachedInputTokens = field(totals, 'cachedInputTokens', path, decodeTokenTotal);
  const outputTokens = field(totals, 'outputTokens', path, decodeTokenTotal);
  const inputCount = receipts.filter((receipt) => receipt.inputTokens !== null).length;
  const cachedInputCount = receipts.filter((receipt) => receipt.cachedInputTokens !== null).length;
  const outputCount = receipts.filter((receipt) => receipt.outputTokens !== null).length;
  const inputTotal = receipts.reduce((sum, receipt) => sum + (receipt.inputTokens ?? 0), 0);
  const cachedInputTotal = receipts.reduce(
    (sum, receipt) => sum + (receipt.cachedInputTokens ?? 0),
    0,
  );
  const outputTotal = receipts.reduce((sum, receipt) => sum + (receipt.outputTokens ?? 0), 0);
  if (
    !Number.isSafeInteger(inputTotal) ||
    !Number.isSafeInteger(cachedInputTotal) ||
    !Number.isSafeInteger(outputTotal) ||
    inputTokens.receiptCount !== inputCount ||
    cachedInputTokens.receiptCount !== cachedInputCount ||
    outputTokens.receiptCount !== outputCount ||
    inputTokens.total !== (inputCount === 0 ? null : inputTotal) ||
    cachedInputTokens.total !== (cachedInputCount === 0 ? null : cachedInputTotal) ||
    outputTokens.total !== (outputCount === 0 ? null : outputTotal)
  ) {
    throw new WireDecodeError(path, 'token totals do not match captured receipts');
  }
  return { inputTokens, cachedInputTokens, outputTokens };
}

export function decodeDagRunUsage(
  value: unknown,
  expected: { readonly workspaceId: WorkspaceId; readonly dagRunId: DagRunId },
): DagRunUsage {
  const path = 'orchestration.dagRun.usage';
  const record = expectRecord(value, path);
  const workspaceId = field(record, 'workspaceId', path, parseWorkspaceId);
  const dagRunId = field(record, 'dagRunId', path, parseDagRunId);
  if (workspaceId !== expected.workspaceId || dagRunId !== expected.dagRunId) {
    throw new WireDecodeError(path, 'response scope does not match request');
  }
  const snapshotCount = field(record, 'snapshotCount', path, count);
  const scannedSnapshotCount = field(record, 'scannedSnapshotCount', path, count);
  const unavailableSnapshotCount = field(record, 'unavailableSnapshotCount', path, count);
  const usageReceiptCount = field(record, 'usageReceiptCount', path, count);
  const receipts = field(record, 'receipts', path, listOf(decodeUsageReceipt));
  validateReceiptCoverage(
    receipts,
    {
      snapshot: snapshotCount,
      scanned: scannedSnapshotCount,
      unavailable: unavailableSnapshotCount,
      usage: usageReceiptCount,
    },
    path,
  );
  const totals = decodeUsageTotals(requireField(record, 'totals', path), receipts, `${path}.totals`);
  const currentContextUsage = nullableField(record, 'currentContextUsage', path, decodeContextUsage);
  return {
    workspaceId,
    dagRunId,
    snapshotCount,
    scannedSnapshotCount,
    unavailableSnapshotCount,
    usageReceiptCount,
    receipts,
    totals,
    currentContextUsage,
  };
}
