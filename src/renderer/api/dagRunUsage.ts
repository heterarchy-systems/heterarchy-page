import {
decodeArray,
expectBoolean,
expectInteger,
expectNullable,
expectRecord,
expectString,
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
  const total = nullableCount(requireField(record, 'total', path), `${path}.total`);
  const receiptCount = count(requireField(record, 'receiptCount', path), `${path}.receiptCount`);
  if ((receiptCount === 0) !== (total === null)) {
    throw new WireDecodeError(path, 'total and receipt count disagree');
  }
  return { total, receiptCount };
}

function decodeUsageReceipt(value: unknown, path: string): DagRunUsageReceipt {
  const record = expectRecord(value, path);
  const inputTokens = nullableCount(requireField(record, 'inputTokens', path), `${path}.inputTokens`);
  const cachedInputTokens = nullableCount(
    requireField(record, 'cachedInputTokens', path),
    `${path}.cachedInputTokens`,
  );
  if (cachedInputTokens !== null && (inputTokens === null || cachedInputTokens > inputTokens)) {
    throw new WireDecodeError(`${path}.cachedInputTokens`, 'cached input exceeds reported input');
  }
  return {
    snapshotId: parseSnapshotId(requireField(record, 'snapshotId', path), `${path}.snapshotId`),
    observedResultCaptured: expectBoolean(
      requireField(record, 'observedResultCaptured', path),
      `${path}.observedResultCaptured`,
    ),
    usageReceiptCaptured: expectBoolean(
      requireField(record, 'usageReceiptCaptured', path),
      `${path}.usageReceiptCaptured`,
    ),
    inputTokens,
    cachedInputTokens,
    outputTokens: nullableCount(requireField(record, 'outputTokens', path), `${path}.outputTokens`),
  };
}

function decodeContextUsage(value: unknown, path: string): DagRunUsageContext {
  const record = expectRecord(value, path);
  const threadId = expectString(requireField(record, 'threadId', path), `${path}.threadId`);
  const turnId = expectString(requireField(record, 'turnId', path), `${path}.turnId`);
  const lastTotalTokens = count(requireField(record, 'lastTotalTokens', path), `${path}.lastTotalTokens`);
  const modelContextWindow = count(
    requireField(record, 'modelContextWindow', path),
    `${path}.modelContextWindow`,
  );
  const observedAtMs = count(requireField(record, 'observedAtMs', path), `${path}.observedAtMs`);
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
  const inputTokens = decodeTokenTotal(
    requireField(totals, 'inputTokens', path),
    `${path}.inputTokens`,
  );
  const cachedInputTokens = decodeTokenTotal(
    requireField(totals, 'cachedInputTokens', path),
    `${path}.cachedInputTokens`,
  );
  const outputTokens = decodeTokenTotal(
    requireField(totals, 'outputTokens', path),
    `${path}.outputTokens`,
  );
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
  const workspaceId = parseWorkspaceId(requireField(record, 'workspaceId', path), `${path}.workspaceId`);
  const dagRunId = parseDagRunId(requireField(record, 'dagRunId', path), `${path}.dagRunId`);
  if (workspaceId !== expected.workspaceId || dagRunId !== expected.dagRunId) {
    throw new WireDecodeError(path, 'response scope does not match request');
  }
  const snapshotCount = count(requireField(record, 'snapshotCount', path), `${path}.snapshotCount`);
  const scannedSnapshotCount = count(
    requireField(record, 'scannedSnapshotCount', path),
    `${path}.scannedSnapshotCount`,
  );
  const unavailableSnapshotCount = count(
    requireField(record, 'unavailableSnapshotCount', path),
    `${path}.unavailableSnapshotCount`,
  );
  const usageReceiptCount = count(
    requireField(record, 'usageReceiptCount', path),
    `${path}.usageReceiptCount`,
  );
  const receipts = decodeArray(
    requireField(record, 'receipts', path),
    `${path}.receipts`,
    decodeUsageReceipt,
  );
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
  const currentContextUsage = expectNullable(
    requireField(record, 'currentContextUsage', path),
    `${path}.currentContextUsage`,
    decodeContextUsage,
  );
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
