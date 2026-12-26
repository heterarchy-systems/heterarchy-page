/**
 * Persistent Electron desktop runtime settings (`publicDomain` & `excludedBuildRoot`).
 *
 * Stored on local disk at `~/.heterarchy/runtime/state/desktop-settings.json`
 * (mode `0o600`, parent directory `0o700`), overridable via
 * `HETERARCHY_DESKTOP_SETTINGS_PATH` for isolated tests.
 */

import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { isPlainRecord } from '../shared/decode';
import type { DesktopRuntimeSettingsInput } from '../shared/ipc';

const REJECTED_LOOPBACK_HOSTS = new Set([
  '127.0.0.1',
  'localhost',
  '[::1]',
  '::1',
  '0.0.0.0',
]);

export interface PersistedDesktopRuntimeSettings {
  readonly publicDomain: string | null;
  readonly excludedBuildRoot: string | null;
}

export interface DesktopRuntimeSettingsStoreOptions {
  readonly settingsPath?: string | undefined;
  readonly envSettingsPath?: string | undefined;
  readonly homeDirectory?: string | undefined;
}

export function resolveDesktopRuntimeSettingsPath(
  options?: DesktopRuntimeSettingsStoreOptions,
): string {
  const explicit = options?.settingsPath?.trim();
  if (explicit !== undefined && explicit.length > 0) {
    return explicit;
  }
  const fromEnv = (options?.envSettingsPath ?? process.env.HETERARCHY_DESKTOP_SETTINGS_PATH)?.trim();
  if (fromEnv !== undefined && fromEnv.length > 0) {
    return fromEnv;
  }
  const baseHome = options?.homeDirectory ?? homedir();
  return join(baseHome, '.heterarchy', 'runtime', 'state', 'desktop-settings.json');
}

function isRejectedLoopbackHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower.length === 0 ||
    REJECTED_LOOPBACK_HOSTS.has(lower) ||
    lower.endsWith('.localhost') ||
    /^127(?:\.\d{1,3}){3}$/.test(lower)
  );
}

export function normalizePublicDomain(raw: string | null): string | null {
  if (raw === null) {
    return null;
  }
  if (raw.includes('\0')) {
    throw new Error('Public domain must not contain NUL bytes');
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (/\s/.test(trimmed)) {
    throw new Error('Public domain must not contain whitespace');
  }
  const candidate = trimmed.includes('://') ? trimmed : `https://${trimmed}`;
  if (candidate.includes('?') || candidate.includes('#')) {
    throw new Error('Public domain must not include query parameters or hash fragments');
  }
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('Invalid public domain: expected a valid HTTPS domain or origin');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Public domain must use HTTPS');
  }
  if (parsed.username.length > 0 || parsed.password.length > 0) {
    throw new Error('Public domain must not contain embedded credentials');
  }
  if (isRejectedLoopbackHostname(parsed.hostname)) {
    throw new Error(`Public domain host "${parsed.hostname}" cannot be a loopback address`);
  }
  if (parsed.pathname !== '/' && parsed.pathname !== '') {
    throw new Error('Public domain must not include a URL path');
  }
  return parsed.origin;
}

export function normalizeExcludedBuildRoot(raw: string | null): string | null {
  if (raw === null) {
    return null;
  }
  if (raw.includes('\0')) {
    throw new Error('Excluded build root must not contain NUL bytes');
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (!trimmed.startsWith('/')) {
    throw new Error('Excluded build root must be an absolute path starting with "/"');
  }
  const withoutTrailing = trimmed.replace(/\/+$/, '');
  if (withoutTrailing.length === 0) {
    throw new Error('Excluded build root must not be "/"');
  }
  const segments = withoutTrailing.slice(1).split('/');
  if (segments.some((seg) => seg.length === 0 || seg === '.' || seg === '..')) {
    throw new Error('Excluded build root must not contain empty, "." or ".." segments');
  }
  return `/${segments.join('/')}`;
}

export type DesktopRuntimeSettingsLoadResult =
  | { readonly kind: 'loaded'; readonly settings: PersistedDesktopRuntimeSettings }
  | { readonly kind: 'missing'; readonly settings: PersistedDesktopRuntimeSettings }
  | {
      readonly kind: 'corrupt';
      readonly reason: string;
      readonly fallbackSettings: PersistedDesktopRuntimeSettings;
    };

const EMPTY_DESKTOP_SETTINGS: PersistedDesktopRuntimeSettings = {
  publicDomain: null,
  excludedBuildRoot: null,
};

function normalizeFieldChecked(
  raw: unknown,
  fieldName: string,
  normalizer: (value: string | null) => string | null,
): { readonly ok: true; readonly value: string | null } | { readonly ok: false; readonly reason: string } {
  if (raw === null || raw === undefined) {
    return { ok: true, value: null };
  }
  if (typeof raw !== 'string') {
    return { ok: false, reason: `${fieldName} must be a string or null` };
  }
  try {
    return { ok: true, value: normalizer(raw) };
  } catch (error: unknown) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : `${fieldName} is invalid`,
    };
  }
}

export function loadDesktopRuntimeSettingsDetailed(
  options?: DesktopRuntimeSettingsStoreOptions,
): DesktopRuntimeSettingsLoadResult {
  const filePath = resolveDesktopRuntimeSettingsPath(options);
  if (!existsSync(filePath)) {
    return { kind: 'missing', settings: EMPTY_DESKTOP_SETTINGS };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(filePath, 'utf-8'));
  } catch (error: unknown) {
    return {
      kind: 'corrupt',
      reason: error instanceof Error ? error.message : 'Failed to read desktop runtime settings',
      fallbackSettings: EMPTY_DESKTOP_SETTINGS,
    };
  }
  if (!isPlainRecord(parsed)) {
    return {
      kind: 'corrupt',
      reason: 'Desktop runtime settings root must be a JSON object',
      fallbackSettings: EMPTY_DESKTOP_SETTINGS,
    };
  }
  const domain = normalizeFieldChecked(parsed.publicDomain, 'publicDomain', normalizePublicDomain);
  const root = normalizeFieldChecked(
    parsed.excludedBuildRoot,
    'excludedBuildRoot',
    normalizeExcludedBuildRoot,
  );
  if (!domain.ok || !root.ok) {
    const reasons = [!domain.ok ? domain.reason : null, !root.ok ? root.reason : null].filter(
      (item): item is string => item !== null,
    );
    return {
      kind: 'corrupt',
      reason: reasons.join('; '),
      fallbackSettings: {
        publicDomain: domain.ok ? domain.value : null,
        excludedBuildRoot: root.ok ? root.value : null,
      },
    };
  }
  return {
    kind: 'loaded',
    settings: { publicDomain: domain.value, excludedBuildRoot: root.value },
  };
}

export function loadDesktopRuntimeSettings(
  options?: DesktopRuntimeSettingsStoreOptions,
): PersistedDesktopRuntimeSettings {
  const result = loadDesktopRuntimeSettingsDetailed(options);
  if (result.kind === 'corrupt') {
    console.warn(`[heterarchy-settings] Corrupt desktop runtime settings: ${result.reason}`);
    return result.fallbackSettings;
  }
  return result.settings;
}

export function saveDesktopRuntimeSettings(
  input: DesktopRuntimeSettingsInput,
  options?: DesktopRuntimeSettingsStoreOptions,
): PersistedDesktopRuntimeSettings {
  const normalized: PersistedDesktopRuntimeSettings = {
    publicDomain: normalizePublicDomain(input.publicDomain),
    excludedBuildRoot: normalizeExcludedBuildRoot(input.excludedBuildRoot),
  };
  const filePath = resolveDesktopRuntimeSettingsPath(options);
  const stateDir = dirname(filePath);
  mkdirSync(stateDir, { recursive: true, mode: 0o700 });
  chmodSync(stateDir, 0o700);

  const tempPath = `${filePath}.${String(process.pid)}.tmp`;
  writeFileSync(tempPath, `${JSON.stringify(normalized, null, 2)}\n`, {
    encoding: 'utf-8',
    mode: 0o600,
  });
  chmodSync(tempPath, 0o600);
  renameSync(tempPath, filePath);
  chmodSync(filePath, 0o600);
  return normalized;
}
