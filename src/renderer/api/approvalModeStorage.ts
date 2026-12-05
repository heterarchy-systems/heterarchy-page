import { createNullProtoRecord, isForbiddenPrototypeKey, isPlainRecord } from '../../shared/decode';
import type { ApprovalMode } from '../components/types/uiModels';

export const APPROVAL_MODE_STORAGE_KEY = 'heterarchy:approval-mode:v1';
export const RUN_APPROVAL_MODES_STORAGE_KEY = 'heterarchy:run-approval-modes:v1';

const MAX_STORED_RUN_APPROVAL_MODES = 120;

export function isApprovalMode(value: unknown): value is ApprovalMode {
  return value === 'approve_for_me' || value === 'ask_for_approval' || value === 'full_access';
}

/** i18n key for each approval mode label; render with `t(APPROVAL_MODE_LABEL_KEYS[mode])`. */
export const APPROVAL_MODE_LABEL_KEYS = {
  approve_for_me: 'approval.approveForMe',
  ask_for_approval: 'approval.askForApproval',
  full_access: 'approval.fullAccess',
} as const satisfies Record<ApprovalMode, string>;

export function nextCycledApprovalMode(current: ApprovalMode): ApprovalMode {
  switch (current) {
    case 'approve_for_me':
      return 'ask_for_approval';
    case 'ask_for_approval':
      return 'full_access';
    case 'full_access':
      return 'approve_for_me';
  }
}

export function loadPersistedApprovalMode(): ApprovalMode {
  try {
    if (typeof window === 'undefined') {
      return 'approve_for_me';
    }
    const raw = window.localStorage.getItem(APPROVAL_MODE_STORAGE_KEY);
    return isApprovalMode(raw) ? raw : 'approve_for_me';
  } catch {
    return 'approve_for_me';
  }
}

export function savePersistedApprovalMode(mode: ApprovalMode): void {
  try {
    if (typeof window === 'undefined') {
      return;
    }
    window.localStorage.setItem(APPROVAL_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage quota or sandboxed localStorage errors.
  }
}

function readStoredRunApprovalMap(): Record<string, ApprovalMode> {
  try {
    if (typeof window === 'undefined') {
      return {};
    }
    const raw = window.localStorage.getItem(RUN_APPROVAL_MODES_STORAGE_KEY);
    if (raw === null || raw.trim().length === 0) {
      return {};
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainRecord(parsed)) {
      return {};
    }
    const result = createNullProtoRecord<ApprovalMode>();
    for (const [key, val] of Object.entries(parsed)) {
      if (key.trim().length > 0 && !isForbiddenPrototypeKey(key) && isApprovalMode(val)) {
        result[key] = val;
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function saveRunApprovalMode(runId: string | null | undefined, mode: ApprovalMode): void {
  const normalizedId = runId?.trim() ?? '';
  if (normalizedId.length === 0) {
    return;
  }
  try {
    if (typeof window === 'undefined') {
      return;
    }
    const current = readStoredRunApprovalMap();
    const entries = Object.entries(current).filter(([key]) => key !== normalizedId);
    entries.push([normalizedId, mode]);
    const trimmed = entries.slice(-MAX_STORED_RUN_APPROVAL_MODES);
    window.localStorage.setItem(
      RUN_APPROVAL_MODES_STORAGE_KEY,
      JSON.stringify(Object.fromEntries(trimmed)),
    );
  } catch {
    // Ignore storage quota or sandboxed localStorage errors.
  }
}

export function resolveRunApprovalMode(
  runId: string | null | undefined,
  fallbackMode: ApprovalMode,
): ApprovalMode {
  const normalizedId = runId?.trim() ?? '';
  if (normalizedId.length === 0) {
    return fallbackMode;
  }
  const storedMap = readStoredRunApprovalMap();
  const stored = Object.hasOwn(storedMap, normalizedId) ? storedMap[normalizedId] : undefined;
  return stored ?? fallbackMode;
}

export function resolveEffectiveApprovalMode(
  overrideMode: ApprovalMode | undefined,
  fallbackMode: ApprovalMode,
): ApprovalMode {
  return overrideMode ?? fallbackMode;
}

export function toConsoleChatWireApprovalMode(
  overrideMode: ApprovalMode | undefined,
  fallbackMode: ApprovalMode,
): 'read-only' | 'workspace-write' | 'full-access' {
  const mode = overrideMode ?? fallbackMode;
  if (mode === 'full_access') {
    return 'full-access';
  }
  if (mode === 'ask_for_approval') {
    return 'read-only';
  }
  return 'workspace-write';
}
