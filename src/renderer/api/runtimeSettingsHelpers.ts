import { useCallback, useEffect, useRef, useState } from 'react';
import { useSkipInitialFetch } from '../config/bootstrapPolicy';
import {
  decodeStringList,
  expectBoolean,
  expectNonEmptyString,
  expectNullable,
  expectNumber,
  expectRecord,
  expectString,
  field,
  requireField,
} from '../../shared/decode';
import type {
  DesktopAppInfo,
  DesktopRuntimeSettings,
  HeterarchyDesktopBridge,
} from '../../shared/ipc';
import { i18n } from '../i18n';
import {
  isAbortError,
  resolveDesktopGatewayClientSwap,
  type GatewayClientOptions,
  describeError,
} from './gatewayErrors';

export interface ConsoleRuntimeSettingsResponse {
  readonly publicDomain: string | null;
  readonly effectiveGatewayOrigin: string;
  readonly effectiveMcpOrigin: string;
  readonly mcpDomainRegistered: boolean;
  readonly excludedBuildRoot: string | null;
  readonly effectiveExcludedBuildRoots: readonly string[];
  readonly updatedAtMs: number | null;
}

export interface RuntimeSettingsView extends ConsoleRuntimeSettingsResponse {
  /** `desktop` is the desktop app's own copy, shown when the Gateway could not be read. It may be stale. */
  readonly source: 'gateway' | 'desktop';
}

export interface UpdateConsoleRuntimeSettingsRequest {
  readonly publicDomain: string | null;
  readonly excludedBuildRoot: string | null;
}

type RuntimeDraftErrorKey = `admin.runtimeErrors.${
  | 'domainNul' | 'domainWhitespace' | 'domainQuery' | 'domainInvalid' | 'domainHttpsOnly' | 'domainCredentials'
  | 'domainLoopback' | 'domainPath' | 'rootNul' | 'rootAbsolute' | 'rootSlash' | 'rootSegments'}`;
type DraftResult = { ok: true; value: string | null } | { ok: false; error: RuntimeDraftErrorKey };

const REJECTED_LOOPBACK_HOSTS = new Set([
  '127.0.0.1',
  'localhost',
  '[::1]',
  '::1',
  '0.0.0.0',
]);

function decodeNullableTrimmedString(value: unknown, path: string): string | null {
  const raw = expectNullable(value, path, expectString);
  if (raw === null) {
    return null;
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function decodeConsoleRuntimeSettingsResponse(
  value: unknown,
): ConsoleRuntimeSettingsResponse {
  const path = 'diagnostics.runtimeSettings';
  const rec = expectRecord(value, path);
  const rawUpdated = requireField(rec, 'updated_at_ms', path);
  return {
    publicDomain: field(rec, 'public_domain', path, decodeNullableTrimmedString),
    effectiveGatewayOrigin: field(rec, 'effective_gateway_origin', path, expectNonEmptyString),
    effectiveMcpOrigin: field(rec, 'effective_mcp_origin', path, expectString),
    mcpDomainRegistered: field(rec, 'mcp_domain_registered', path, expectBoolean),
    excludedBuildRoot: field(rec, 'excluded_build_root', path, decodeNullableTrimmedString),
    effectiveExcludedBuildRoots: field(rec, 'effective_excluded_build_roots', path, decodeStringList),
    updatedAtMs: expectNullable(rawUpdated, `${path}.updated_at_ms`, expectNumber),
  };
}

export function buildUpdateRuntimeSettingsWireBody(
  request: UpdateConsoleRuntimeSettingsRequest,
): {
  readonly public_domain: string | null;
  readonly excluded_build_root: string | null;
} {
  return {
    public_domain: request.publicDomain,
    excluded_build_root: request.excludedBuildRoot,
  };
}

function validatePublicDomainDraft(raw: string): DraftResult {
  if (raw.includes('\0')) {
    return { ok: false, error: 'admin.runtimeErrors.domainNul' };
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: true, value: null };
  }
  if (/\s/.test(trimmed)) {
    return { ok: false, error: 'admin.runtimeErrors.domainWhitespace' };
  }
  const candidate = trimmed.includes('://') ? trimmed : `https://${trimmed}`;
  if (candidate.includes('?') || candidate.includes('#')) {
    return { ok: false, error: 'admin.runtimeErrors.domainQuery' };
  }
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, error: 'admin.runtimeErrors.domainInvalid' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'admin.runtimeErrors.domainHttpsOnly' };
  }
  if (parsed.username.length > 0 || parsed.password.length > 0) {
    return { ok: false, error: 'admin.runtimeErrors.domainCredentials' };
  }
  const lower = parsed.hostname.toLowerCase();
  if (
    lower.length === 0 ||
    REJECTED_LOOPBACK_HOSTS.has(lower) ||
    lower.endsWith('.localhost') ||
    /^127(?:\.\d{1,3}){3}$/.test(lower)
  ) {
    return { ok: false, error: 'admin.runtimeErrors.domainLoopback' };
  }
  if (parsed.pathname !== '/' && parsed.pathname !== '') {
    return { ok: false, error: 'admin.runtimeErrors.domainPath' };
  }
  return { ok: true, value: parsed.origin };
}

function validateExcludedBuildRootDraft(raw: string): DraftResult {
  if (raw.includes('\0')) {
    return { ok: false, error: 'admin.runtimeErrors.rootNul' };
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: true, value: null };
  }
  if (!trimmed.startsWith('/')) {
    return { ok: false, error: 'admin.runtimeErrors.rootAbsolute' };
  }
  const withoutTrailing = trimmed.replace(/\/+$/, '');
  if (withoutTrailing.length === 0) {
    return { ok: false, error: 'admin.runtimeErrors.rootSlash' };
  }
  const segments = withoutTrailing.slice(1).split('/');
  if (segments.some((seg) => seg.length === 0 || seg === '.' || seg === '..')) {
    return { ok: false, error: 'admin.runtimeErrors.rootSegments' };
  }
  return { ok: true, value: `/${segments.join('/')}` };
}

export function validateRuntimeSettingsDraft(draft: {
  readonly publicDomain: string;
  readonly excludedBuildRoot: string;
}):
  | { readonly ok: true; readonly value: UpdateConsoleRuntimeSettingsRequest }
  | { readonly ok: false; readonly error: RuntimeDraftErrorKey } {
  const domainRes = validatePublicDomainDraft(draft.publicDomain);
  if (!domainRes.ok) {
    return domainRes;
  }
  const rootRes = validateExcludedBuildRootDraft(draft.excludedBuildRoot);
  if (!rootRes.ok) {
    return rootRes;
  }
  return {
    ok: true,
    value: {
      publicDomain: domainRes.value,
      excludedBuildRoot: rootRes.value,
    },
  };
}

function desktopSettingsToView(desktop: DesktopRuntimeSettings): RuntimeSettingsView {
  return {
    publicDomain: desktop.publicDomain,
    effectiveGatewayOrigin: desktop.effectiveGatewayUrl,
    effectiveMcpOrigin: desktop.publicDomain ?? desktop.effectiveGatewayUrl,
    mcpDomainRegistered: desktop.publicDomain !== null,
    excludedBuildRoot: desktop.excludedBuildRoot,
    effectiveExcludedBuildRoots:
      desktop.excludedBuildRoot !== null ? [desktop.excludedBuildRoot] : [],
    updatedAtMs: null,
    source: 'desktop',
  };
}

export interface RuntimeSettingsClientContract {
  readonly baseUrl: string;
  readonly displayUrl: string;
  readonly getRuntimeSettings: (signal?: AbortSignal) => Promise<ConsoleRuntimeSettingsResponse>;
  readonly updateRuntimeSettings: (
    request: UpdateConsoleRuntimeSettingsRequest,
    signal?: AbortSignal,
  ) => Promise<ConsoleRuntimeSettingsResponse>;
}

export async function refreshOAuthMcpStatusSafely<TStatus>(
  fetchStatus: (signal?: AbortSignal) => Promise<TStatus>,
  onSuccess: (status: TStatus) => void,
  onError: (message: string | null) => void,
  signal?: AbortSignal,
): Promise<void> {
  try {
    const status = await fetchStatus(signal);
    if (signal?.aborted === true) {
      return;
    }
    onSuccess(status);
    onError(null);
  } catch (error: unknown) {
    if (isAbortError(error, signal)) {
      return;
    }
    onError(describeError(error, i18n.t('admin.runtimeErrors.oauthLoadFailed')));
  }
}

async function tryLoadDesktopFallback(
  bridge: HeterarchyDesktopBridge | undefined,
): Promise<RuntimeSettingsView | null> {
  const effectiveBridge =
    bridge ?? (typeof window !== 'undefined' ? window.heterarchyDesktop : undefined);
  if (effectiveBridge === undefined) {
    return null;
  }
  try {
    const local = await effectiveBridge.getRuntimeSettings();
    return desktopSettingsToView(local);
  } catch {
    return null;
  }
}

function isMissingElectronIpcHandlerError(err: unknown): boolean {
  return err instanceof Error && /No handler registered for/i.test(err.message);
}

async function invokeDesktopSaveWithGatewayFallback(
  saveRuntimeSettings: HeterarchyDesktopBridge['saveRuntimeSettings'],
  request: UpdateConsoleRuntimeSettingsRequest,
): Promise<DesktopRuntimeSettings | null> {
  try {
    return await saveRuntimeSettings(request);
  } catch (err: unknown) {
    if (isMissingElectronIpcHandlerError(err)) {
      return null;
    }
    throw err;
  }
}

export interface UseConsoleRuntimeSettingsOptions<TClient extends RuntimeSettingsClientContract> {
  readonly client: TClient;
  readonly injectedClient: TClient | undefined;
  readonly desktopBridge: HeterarchyDesktopBridge | undefined;
  readonly appInfo: DesktopAppInfo | null;
  readonly setAppInfo: (updater: (prev: DesktopAppInfo | null) => DesktopAppInfo | null) => void;
  readonly createGatewayClient: (options: GatewayClientOptions) => TClient;
  readonly setClient: (next: TClient) => void;
  readonly onAfterSave: (activeClient: TClient) => Promise<void>;
}

export function useConsoleRuntimeSettings<TClient extends RuntimeSettingsClientContract>(
  options: UseConsoleRuntimeSettingsOptions<TClient>,
): {
  readonly settings: RuntimeSettingsView | null;
  readonly busy: boolean;
  readonly error: string | null;
  readonly refresh: (signal?: AbortSignal, overrideClient?: TClient) => Promise<void>;
  readonly save: (request: UpdateConsoleRuntimeSettingsRequest) => Promise<void>;
  readonly pickDirectory: (() => Promise<string | null>) | undefined;
} {
  const [settings, setSettings] = useState<RuntimeSettingsView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const savesRef = useRef({ started: 0, finished: 0 });
  const latestOptionsRef = useRef(options);
  useEffect(() => {
    latestOptionsRef.current = options;
  });

  const refresh = useCallback(
    async (signal?: AbortSignal, overrideClient?: TClient): Promise<void> => {
      const current = latestOptionsRef.current;
      const activeClient = overrideClient ?? current.client;
      // A save decides what the card shows: a load counts only if every save started so far had
      // already finished when the load began.
      // shortcut: after a different Gateway rejects a save, the next save sends it the first Gateway's excluded path, upgrade when two separate Gateways are in use
      const finishedBefore = savesRef.current.finished;
      const isStale = (): boolean =>
        signal?.aborted === true || savesRef.current.started !== finishedBefore;
      try {
        const loaded = await activeClient.getRuntimeSettings(signal);
        if (isStale()) {
          return;
        }
        setSettings({ ...loaded, source: 'gateway' });
        setError(null);
      } catch (err: unknown) {
        if (isAbortError(err, signal)) {
          return;
        }
        const gatewayMessage =
          describeError(err, i18n.t('admin.runtimeErrors.loadFailed'));
        const fallback = await tryLoadDesktopFallback(current.desktopBridge);
        if (isStale()) {
          return;
        }
        // First load only: replacing settings already shown would also drop what the user typed.
        setSettings((prev) => prev ?? fallback);
        setError(gatewayMessage);
      }
    },
    [],
  );

  const applyDesktopSave = useCallback(
    async (request: UpdateConsoleRuntimeSettingsRequest): Promise<TClient> => {
      const current = latestOptionsRef.current;
      const bridge =
        current.desktopBridge ??
        (typeof window !== 'undefined' ? window.heterarchyDesktop : undefined);
      if (bridge === undefined) {
        return current.client;
      }
      const savedDesktop = await invokeDesktopSaveWithGatewayFallback(
        bridge.saveRuntimeSettings,
        request,
      );
      if (savedDesktop === null) {
        return current.client;
      }
      current.setAppInfo((prev) =>
        prev !== null ? { ...prev, gatewayUrl: savedDesktop.effectiveGatewayUrl } : prev,
      );
      const nextInfo = {
        gatewayUrl: savedDesktop.effectiveGatewayUrl,
        ...(current.appInfo?.gatewayProxyUrl !== undefined
          ? { gatewayProxyUrl: current.appInfo.gatewayProxyUrl }
          : {}),
      };
      const swapped = resolveDesktopGatewayClientSwap(
        current.injectedClient !== undefined,
        nextInfo,
        current.client,
      );
      if (swapped === null) {
        return current.client;
      }
      const nextClient = current.createGatewayClient(swapped);
      current.setClient(nextClient);
      return nextClient;
    },
    [],
  );

  const showsDesktopCopy = settings?.source === 'desktop';
  const save = useCallback(
    async (request: UpdateConsoleRuntimeSettingsRequest): Promise<void> => {
      savesRef.current.started += 1;
      setBusy(true);
      setError(null);
      try {
        const targetClient = await applyDesktopSave(request);
        const updated = await targetClient.updateRuntimeSettings(
          showsDesktopCopy
            ? {
                ...request,
                excludedBuildRoot: (await targetClient.getRuntimeSettings()).excludedBuildRoot,
              }
            : request,
        );
        setSettings({ ...updated, source: 'gateway' });
        await latestOptionsRef.current.onAfterSave(targetClient);
      } catch (err: unknown) {
        const message =
          describeError(err, i18n.t('admin.runtimeErrors.saveFailed'));
        setError(message);
        throw err instanceof Error ? err : new Error(message);
      } finally {
        savesRef.current.finished += 1;
        setBusy(false);
      }
    },
    [applyDesktopSave, showsDesktopCopy],
  );

  const skipInitialFetch = useSkipInitialFetch();

  useEffect(() => {
    if (skipInitialFetch) {
      return undefined;
    }
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) {
        void refresh(controller.signal, options.client);
      }
    });
    return () => {
      controller.abort();
    };
  }, [options.client, skipInitialFetch, refresh]);

  return {
    settings,
    busy,
    error,
    refresh,
    save,
    pickDirectory: options.desktopBridge?.pickDirectory,
  };
}
