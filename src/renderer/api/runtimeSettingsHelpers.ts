import { useCallback, useEffect, useRef, useState } from 'react';
import {
  decodeArray,
  expectBoolean,
  expectNonEmptyString,
  expectNullable,
  expectNumber,
  expectRecord,
  expectString,
  requireField,
} from '../../shared/decode';
import type {
  DesktopAppInfo,
  DesktopRuntimeSettings,
  HeterarchyDesktopBridge,
} from '../../shared/ipc';
import {
  GatewayHttpError,
  isAbortError,
  resolveDesktopGatewayClientSwap,
  type GatewayClientOptions,
} from './gatewayErrors';

export interface ConsoleRuntimeSettingsResponse {
  readonly publicDomain: string | null;
  readonly effectiveGatewayOrigin: string;
  readonly effectiveMcpOrigin: string;
  readonly mcpDomainRegistered: boolean;
  readonly excludedBuildRoot: string | null;
  readonly effectiveExcludedBuildRoots: readonly string[];
  readonly updatedAtMs: number;
}

export interface UpdateConsoleRuntimeSettingsRequest {
  readonly publicDomain: string | null;
  readonly excludedBuildRoot: string | null;
}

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
    publicDomain: decodeNullableTrimmedString(
      requireField(rec, 'public_domain', path),
      `${path}.public_domain`,
    ),
    effectiveGatewayOrigin: expectNonEmptyString(
      requireField(rec, 'effective_gateway_origin', path),
      `${path}.effective_gateway_origin`,
    ),
    effectiveMcpOrigin: expectString(
      requireField(rec, 'effective_mcp_origin', path),
      `${path}.effective_mcp_origin`,
    ),
    mcpDomainRegistered: expectBoolean(
      requireField(rec, 'mcp_domain_registered', path),
      `${path}.mcp_domain_registered`,
    ),
    excludedBuildRoot: decodeNullableTrimmedString(
      requireField(rec, 'excluded_build_root', path),
      `${path}.excluded_build_root`,
    ),
    effectiveExcludedBuildRoots: decodeArray(
      requireField(rec, 'effective_excluded_build_roots', path),
      `${path}.effective_excluded_build_roots`,
      expectString,
    ),
    updatedAtMs:
      rawUpdated === null ? 0 : expectNumber(rawUpdated, `${path}.updated_at_ms`),
  };
}

export function buildUpdateRuntimeSettingsWireBody(
  request: UpdateConsoleRuntimeSettingsRequest,
): {
  readonly public_domain: string | null;
  readonly excluded_build_root: string | null;
} {
  const domain = request.publicDomain?.trim() ?? '';
  const buildRoot = request.excludedBuildRoot?.trim() ?? '';
  return {
    public_domain: domain.length > 0 ? domain : null,
    excluded_build_root: buildRoot.length > 0 ? buildRoot : null,
  };
}

function validatePublicDomainDraft(raw: string): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw.includes('\0')) {
    return { ok: false, error: '공개 도메인에 NUL 문자를 포함할 수 없습니다.' };
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: true, value: null };
  }
  if (/\s/.test(trimmed)) {
    return { ok: false, error: '공개 도메인에 공백을 포함할 수 없습니다.' };
  }
  const candidate = trimmed.includes('://') ? trimmed : `https://${trimmed}`;
  if (candidate.includes('?') || candidate.includes('#')) {
    return { ok: false, error: '공개 도메인에는 쿼리 파라미터나 해시(#)를 포함할 수 없습니다.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, error: '올바른 HTTPS 도메인 형식이 아닙니다. (예: https://mcp.example.com)' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: '공개 도메인은 https:// 프로토콜만 사용할 수 있습니다.' };
  }
  if (parsed.username.length > 0 || parsed.password.length > 0) {
    return { ok: false, error: '공개 도메인에 계정 정보(아이디/비밀번호)를 포함할 수 없습니다.' };
  }
  const lower = parsed.hostname.toLowerCase();
  if (
    lower.length === 0 ||
    REJECTED_LOOPBACK_HOSTS.has(lower) ||
    lower.endsWith('.localhost') ||
    /^127(?:\.\d{1,3}){3}$/.test(lower)
  ) {
    return { ok: false, error: '루프백 주소(localhost, 127.0.0.1, [::1])는 공개 도메인으로 등록할 수 없습니다.' };
  }
  if (parsed.pathname !== '/' && parsed.pathname !== '') {
    return { ok: false, error: '공개 도메인에는 하위 경로(path)를 제외하고 도메인 루트만 입력하세요.' };
  }
  return { ok: true, value: parsed.origin };
}

function validateExcludedBuildRootDraft(
  raw: string,
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw.includes('\0')) {
    return { ok: false, error: '제외 경로에 NUL 문자를 포함할 수 없습니다.' };
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: true, value: null };
  }
  if (!trimmed.startsWith('/')) {
    return { ok: false, error: '외장 빌드·캐시 제외 경로는 "/"로 시작하는 절대 경로여야 합니다.' };
  }
  const withoutTrailing = trimmed.replace(/\/+$/, '');
  if (withoutTrailing.length === 0) {
    return { ok: false, error: '루트 경로("/") 자체는 제외 경로로 지정할 수 없습니다.' };
  }
  const segments = withoutTrailing.slice(1).split('/');
  if (segments.some((seg) => seg.length === 0 || seg === '.' || seg === '..')) {
    return { ok: false, error: '제외 경로에 빈 세그먼트나 ".", ".." 상대 세그먼트를 포함할 수 없습니다.' };
  }
  return { ok: true, value: `/${segments.join('/')}` };
}

export function validateRuntimeSettingsDraft(draft: {
  readonly publicDomain: string;
  readonly excludedBuildRoot: string;
}):
  | { readonly ok: true; readonly value: UpdateConsoleRuntimeSettingsRequest }
  | { readonly ok: false; readonly error: string } {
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

export function desktopSettingsToConsoleRuntimeSettings(
  desktop: DesktopRuntimeSettings,
): ConsoleRuntimeSettingsResponse {
  return {
    publicDomain: desktop.publicDomain,
    effectiveGatewayOrigin: desktop.effectiveGatewayUrl,
    effectiveMcpOrigin: desktop.publicDomain ?? desktop.effectiveGatewayUrl,
    mcpDomainRegistered: desktop.publicDomain !== null,
    excludedBuildRoot: desktop.excludedBuildRoot,
    effectiveExcludedBuildRoots:
      desktop.excludedBuildRoot !== null ? [desktop.excludedBuildRoot] : [],
    updatedAtMs: 0,
  };
}

export interface RuntimeSettingsClientContract {
  readonly baseUrl: string;
  readonly displayUrl: string;
  readonly getRuntimeSettings?:
    | ((signal?: AbortSignal) => Promise<ConsoleRuntimeSettingsResponse>)
    | undefined;
  readonly updateRuntimeSettings?:
    | ((
        request: UpdateConsoleRuntimeSettingsRequest,
        signal?: AbortSignal,
      ) => Promise<ConsoleRuntimeSettingsResponse>)
    | undefined;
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
    onError(error instanceof Error ? error.message : 'Failed to load OAuth / MCP status');
  }
}

async function tryLoadDesktopFallback(
  bridge: HeterarchyDesktopBridge | undefined,
): Promise<ConsoleRuntimeSettingsResponse | null> {
  const effectiveBridge =
    bridge ?? (typeof window !== 'undefined' ? window.heterarchyDesktop : undefined);
  if (effectiveBridge?.getRuntimeSettings === undefined) {
    return null;
  }
  try {
    const local = await effectiveBridge.getRuntimeSettings();
    return desktopSettingsToConsoleRuntimeSettings(local);
  } catch {
    return null;
  }
}

export interface UseConsoleRuntimeSettingsOptions<TClient extends RuntimeSettingsClientContract> {
  readonly client: TClient;
  readonly injectedClient: TClient | undefined;
  readonly skipInitialFetch: boolean | undefined;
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
  readonly settings: ConsoleRuntimeSettingsResponse | null;
  readonly busy: boolean;
  readonly error: string | null;
  readonly refresh: (signal?: AbortSignal, overrideClient?: TClient) => Promise<void>;
  readonly save: (request: UpdateConsoleRuntimeSettingsRequest) => Promise<void>;
  readonly pickDirectory: (() => Promise<string | null>) | undefined;
} {
  const [settings, setSettings] = useState<ConsoleRuntimeSettingsResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latestOptionsRef = useRef(options);
  useEffect(() => {
    latestOptionsRef.current = options;
  });

  const refresh = useCallback(
    async (signal?: AbortSignal, overrideClient?: TClient): Promise<void> => {
      const current = latestOptionsRef.current;
      const activeClient = overrideClient ?? current.client;
      if (typeof activeClient.getRuntimeSettings !== 'function') {
        const fallback = await tryLoadDesktopFallback(current.desktopBridge);
        if (signal?.aborted !== true && fallback !== null) {
          setSettings(fallback);
        }
        return;
      }
      try {
        const loaded = await activeClient.getRuntimeSettings(signal);
        if (signal?.aborted === true) {
          return;
        }
        setSettings(loaded);
        setError(null);
      } catch (err: unknown) {
        if (isAbortError(err, signal)) {
          return;
        }
        const fallback = await tryLoadDesktopFallback(current.desktopBridge);
        if (signal?.aborted === true) {
          return;
        }
        if (fallback !== null) {
          setSettings(fallback);
          setError(null);
          return;
        }
        if (err instanceof GatewayHttpError && err.status === 404) {
          return;
        }
        setError(err instanceof Error ? err.message : '런타임 환경 설정을 불러오지 못했습니다.');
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
      if (bridge?.saveRuntimeSettings === undefined) {
        return current.client;
      }
      const savedDesktop = await bridge.saveRuntimeSettings(request);
      setSettings(desktopSettingsToConsoleRuntimeSettings(savedDesktop));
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

  const save = useCallback(
    async (request: UpdateConsoleRuntimeSettingsRequest): Promise<void> => {
      setBusy(true);
      setError(null);
      try {
        const targetClient = await applyDesktopSave(request);
        if (typeof targetClient.updateRuntimeSettings === 'function') {
          const updated = await targetClient.updateRuntimeSettings(request);
          setSettings(updated);
        }
        await latestOptionsRef.current.onAfterSave(targetClient);
      } catch (err: unknown) {
        const message =
          err instanceof Error ? err.message : '런타임 환경 설정 저장에 실패했습니다.';
        setError(message);
        throw err instanceof Error ? err : new Error(message);
      } finally {
        setBusy(false);
      }
    },
    [applyDesktopSave],
  );

  useEffect(() => {
    if (options.skipInitialFetch === true) {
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
  }, [options.client, options.skipInitialFetch, refresh]);

  return {
    settings,
    busy,
    error,
    refresh,
    save,
    pickDirectory: options.desktopBridge?.pickDirectory,
  };
}
