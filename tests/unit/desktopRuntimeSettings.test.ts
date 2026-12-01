import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  loadDesktopRuntimeSettings,
  normalizeExcludedBuildRoot,
  normalizePublicDomain,
  resolveDesktopRuntimeSettingsPath,
  saveDesktopRuntimeSettings,
} from '../../src/main/desktopRuntimeSettings';
import {
  buildUpdateRuntimeSettingsWireBody,
  decodeConsoleRuntimeSettingsResponse,
} from '../../src/renderer/api/runtimeSettingsHelpers';
import { WireDecodeError } from '../../src/shared/decode';
import {
  decodeDesktopRuntimeSettings,
  decodeDesktopRuntimeSettingsInput,
} from '../../src/shared/ipc';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'heterarchy-desktop-settings-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  delete process.env.HETERARCHY_DESKTOP_SETTINGS_PATH;
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir !== undefined) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('desktopRuntimeSettings validation and persistence', () => {
  it('normalizes HTTPS publicDomain and rejects loopback, non-HTTPS, credentials, query/hash, and subpaths', () => {
    expect(normalizePublicDomain(null)).toBeNull();
    expect(normalizePublicDomain('')).toBeNull();
    expect(normalizePublicDomain('   ')).toBeNull();
    expect(normalizePublicDomain('mcp.example.com')).toBe('https://mcp.example.com');
    expect(normalizePublicDomain('https://MCP.Example.com/')).toBe('https://mcp.example.com');
    expect(normalizePublicDomain('https://gateway.example.com:8443/')).toBe(
      'https://gateway.example.com:8443',
    );

    expect(() => normalizePublicDomain('http://gateway.example.com')).toThrow(/HTTPS/i);
    expect(() => normalizePublicDomain('https://127.0.0.1:7979')).toThrow(/loopback/i);
    expect(() => normalizePublicDomain('localhost')).toThrow(/loopback/i);
    expect(() => normalizePublicDomain('https://[::1]')).toThrow(/loopback/i);
    expect(() => normalizePublicDomain('https://user:secret@gateway.example.com')).toThrow(
      /credentials/i,
    );
    expect(() => normalizePublicDomain('https://gateway.example.com?token=1')).toThrow(
      /query|hash/i,
    );
    expect(() => normalizePublicDomain('https://gateway.example.com#frag')).toThrow(
      /query|hash/i,
    );
    expect(() => normalizePublicDomain('https://gateway.example.com/v1')).toThrow(/path/i);
    expect(() => normalizePublicDomain('https://gateway.example.com\0')).toThrow(/NUL/i);
  });

  it('normalizes excludedBuildRoot without trailing slash and rejects root, relative, traversal, and NUL paths', () => {
    expect(normalizeExcludedBuildRoot(null)).toBeNull();
    expect(normalizeExcludedBuildRoot('   ')).toBeNull();
    expect(normalizeExcludedBuildRoot('/Volumes/ExternalSSD/RustBuild/')).toBe(
      '/Volumes/ExternalSSD/RustBuild',
    );

    expect(() => normalizeExcludedBuildRoot('/')).toThrow(/must not be "\/"/i);
    expect(() => normalizeExcludedBuildRoot('///')).toThrow(/must not be "\/"/i);
    expect(() => normalizeExcludedBuildRoot('Volumes/ExternalSSD')).toThrow(/absolute path/i);
    expect(() => normalizeExcludedBuildRoot('/Volumes/./RustBuild')).toThrow(/segments/i);
    expect(() => normalizeExcludedBuildRoot('/Volumes/../RustBuild')).toThrow(/segments/i);
    expect(() => normalizeExcludedBuildRoot('/Volumes//RustBuild')).toThrow(/segments/i);
    expect(() => normalizeExcludedBuildRoot('/Volumes/Rust\0Build')).toThrow(/NUL/i);
  });

  it('persists desktop-settings.json via HETERARCHY_DESKTOP_SETTINGS_PATH with 0o600/0o700 permissions and recovers safely from corrupt files', () => {
    const root = makeTempDir();
    const customSettingsPath = join(root, 'runtime', 'state', 'desktop-settings.json');
    process.env.HETERARCHY_DESKTOP_SETTINGS_PATH = customSettingsPath;

    expect(resolveDesktopRuntimeSettingsPath()).toBe(customSettingsPath);
    expect(loadDesktopRuntimeSettings()).toEqual({
      publicDomain: null,
      excludedBuildRoot: null,
    });

    const saved = saveDesktopRuntimeSettings({
      publicDomain: 'gateway.example.com/',
      excludedBuildRoot: '/Volumes/ExternalSSD/RustBuild/',
    });
    expect(saved).toEqual({
      publicDomain: 'https://gateway.example.com',
      excludedBuildRoot: '/Volumes/ExternalSSD/RustBuild',
    });
    expect(loadDesktopRuntimeSettings()).toEqual(saved);

    if (process.platform !== 'win32') {
      const fileMode = statSync(customSettingsPath).mode & 0o777;
      const dirMode = statSync(dirname(customSettingsPath)).mode & 0o777;
      expect(fileMode).toBe(0o600);
      expect(dirMode).toBe(0o700);
    }

    mkdirSync(dirname(customSettingsPath), { recursive: true });
    writeFileSync(customSettingsPath, '{not-valid-json', 'utf-8');
    expect(loadDesktopRuntimeSettings()).toEqual({
      publicDomain: null,
      excludedBuildRoot: null,
    });
  });

  it('decodes IPC and Gateway snake_case runtime settings contracts strictly', () => {
    expect(
      decodeDesktopRuntimeSettingsInput({
        publicDomain: 'https://gateway.example.com',
        excludedBuildRoot: null,
      }),
    ).toEqual({
      publicDomain: 'https://gateway.example.com',
      excludedBuildRoot: null,
    });

    expect(() => decodeDesktopRuntimeSettingsInput({ publicDomain: 123 })).toThrow(
      WireDecodeError,
    );

    expect(
      decodeDesktopRuntimeSettings({
        publicDomain: null,
        excludedBuildRoot: '/Volumes/ExternalSSD/RustBuild',
        effectiveGatewayUrl: 'http://127.0.0.1:7979',
      }),
    ).toEqual({
      publicDomain: null,
      excludedBuildRoot: '/Volumes/ExternalSSD/RustBuild',
      effectiveGatewayUrl: 'http://127.0.0.1:7979',
    });

    const decodedWire = decodeConsoleRuntimeSettingsResponse({
      public_domain: 'https://gateway.example.com',
      effective_gateway_origin: 'http://127.0.0.1:7979',
      effective_mcp_origin: 'https://gateway.example.com',
      mcp_domain_registered: true,
      excluded_build_root: '/Volumes/ExternalSSD/RustBuild',
      effective_excluded_build_roots: ['/Volumes/ExternalSSD/RustBuild'],
      updated_at_ms: 1700000000000,
    });
    expect(decodedWire).toEqual({
      publicDomain: 'https://gateway.example.com',
      effectiveGatewayOrigin: 'http://127.0.0.1:7979',
      effectiveMcpOrigin: 'https://gateway.example.com',
      mcpDomainRegistered: true,
      excludedBuildRoot: '/Volumes/ExternalSSD/RustBuild',
      effectiveExcludedBuildRoots: ['/Volumes/ExternalSSD/RustBuild'],
      updatedAtMs: 1700000000000,
    });

    expect(
      buildUpdateRuntimeSettingsWireBody({
        publicDomain: '  https://gateway.example.com  ',
        excludedBuildRoot: '   ',
      }),
    ).toEqual({
      public_domain: 'https://gateway.example.com',
      excluded_build_root: null,
    });
  });
});
