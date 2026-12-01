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

function safeNormalizeField(
  raw: unknown,
  normalizer: (value: string | null) => string | null,
): string | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  if (typeof raw !== 'string') {
    return null;
  }
  try {
    return normalizer(raw);
  } catch {
    return null;
  }
}

export function loadDesktopRuntimeSettings(
  options?: DesktopRuntimeSettingsStoreOptions,
): PersistedDesktopRuntimeSettings {
  const filePath = resolveDesktopRuntimeSettingsPath(options);
  if (!existsSync(filePath)) {
    return { publicDomain: null, excludedBuildRoot: null };
  }
  try {
    const rawText = readFileSync(filePath, 'utf-8');
    const parsed: unknown = JSON.parse(rawText);
    if (!isPlainRecord(parsed)) {
      return { publicDomain: null, excludedBuildRoot: null };
    }
    return {
      publicDomain: safeNormalizeField(parsed.publicDomain, normalizePublicDomain),
      excludedBuildRoot: safeNormalizeField(parsed.excludedBuildRoot, normalizeExcludedBuildRoot),
    };
  } catch {
    return { publicDomain: null, excludedBuildRoot: null };
  }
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
