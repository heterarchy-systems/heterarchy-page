import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  discoverEffectiveGatewayOrigin,
  startLocalGatewayBridge,
} from '../../src/main/gatewayBridge';
import { saveDesktopRuntimeSettings } from '../../src/main/desktopRuntimeSettings';
import { DEFAULT_GATEWAY_URL } from '../../src/main/security';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';

const tempDirs: string[] = [];

function makeTempHome(): string {
  const dir = mkdtempSync(join(tmpdir(), 'heterarchy-gw-bridge-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir !== undefined) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('discoverEffectiveGatewayOrigin', () => {
  it('recovers loopback Gateway when /healthz succeeds on retry during daemon restart', async () => {
    let attempts = 0;
    const server = createServer((req, res) => {
      attempts += 1;
      if (req.url === '/healthz' && attempts >= 2) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{"status":"alive"}');
        return;
      }
      res.writeHead(503);
      res.end();
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address();
    if (addr === null || typeof addr === 'string') {
      throw new Error('expected tcp address');
    }
    const probeOrigin = `http://127.0.0.1:${String(addr.port)}`;
    const emptyHome = makeTempHome();

    try {
      const origin = await discoverEffectiveGatewayOrigin(undefined, {
        envAuthDir: join(emptyHome, 'no-auth'),
        homeDirectory: emptyHome,
        probeOrigin,
      });
      expect(origin).toBe(probeOrigin);
      expect(attempts).toBeGreaterThanOrEqual(2);
    } finally {
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    }
  });

  it('keeps loopback origin instead of falling over to remote Cloudflare 403 when local Gateway runtime is installed', async () => {
    const fakeHome = makeTempHome();
    const launchAgents = join(fakeHome, 'Library', 'LaunchAgents');
    mkdirSync(launchAgents, { recursive: true });
    writeFileSync(join(launchAgents, 'systems.heterarchy.gateway.plist'), '<plist/>', 'utf-8');

    const origin = await discoverEffectiveGatewayOrigin(undefined, {
      envAuthDir: join(fakeHome, 'no-auth'),
      homeDirectory: fakeHome,
      probeOrigin: 'http://127.0.0.1:9',
    });
    expect(origin).toBe('http://127.0.0.1:9');
  });

  it('falls back to DEFAULT_GATEWAY_URL only when neither loopback Gateway nor local runtime installation exists', async () => {
    const emptyHome = makeTempHome();
    const origin = await discoverEffectiveGatewayOrigin(undefined, {
      envAuthDir: join(emptyHome, 'no-auth'),
      homeDirectory: emptyHome,
      probeOrigin: 'http://127.0.0.1:9',
    });
    expect(origin).toBe(DEFAULT_GATEWAY_URL);
    expect(origin).toBe('http://127.0.0.1:7979');
  });

  it('uses persisted publicDomain only when local Gateway is neither reachable nor installed, while env override wins', async () => {
    const remoteOnlyHome = makeTempHome();
    saveDesktopRuntimeSettings(
      {
        publicDomain: 'gateway.example.com',
        excludedBuildRoot: '/Volumes/ExternalSSD/RustBuild',
      },
      { homeDirectory: remoteOnlyHome },
    );

    const remoteOrigin = await discoverEffectiveGatewayOrigin(undefined, {
      envAuthDir: join(remoteOnlyHome, 'no-auth'),
      homeDirectory: remoteOnlyHome,
      probeOrigin: 'http://127.0.0.1:9',
    });
    expect(remoteOrigin).toBe('https://gateway.example.com');

    const envOverrideOrigin = await discoverEffectiveGatewayOrigin(
      'https://override.example.com',
      {
        envAuthDir: join(remoteOnlyHome, 'no-auth'),
        homeDirectory: remoteOnlyHome,
        probeOrigin: 'http://127.0.0.1:9',
      },
    );
    expect(envOverrideOrigin).toBe('https://override.example.com');

    // When local Gateway runtime is installed, local Electron bridge keeps loopback transport
    const localAuthDir = join(remoteOnlyHome, 'auth');
    mkdirSync(localAuthDir, { recursive: true });
    writeFileSync(join(localAuthDir, 'operator.token'), 'local-secret', 'utf-8');
    const localPreferredOrigin = await discoverEffectiveGatewayOrigin(undefined, {
      envAuthDir: localAuthDir,
      homeDirectory: remoteOnlyHome,
      probeOrigin: 'http://127.0.0.1:9',
    });
    expect(localPreferredOrigin).toBe('http://127.0.0.1:9');
  });

  it('dynamically retargets LocalGatewayBridgeHandle via setTargetOrigin and proxies GET/PUT runtime-settings', async () => {
    const upstreamHits: string[] = [];
    const serverA = createServer((req, res) => {
      upstreamHits.push(`A:${req.method ?? 'GET'}:${req.url ?? ''}`);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          public_domain: null,
          effective_gateway_origin: 'http://127.0.0.1:7979',
          effective_mcp_origin: 'http://127.0.0.1:7979',
          mcp_domain_registered: false,
          excluded_build_root: null,
          effective_excluded_build_roots: [],
          updated_at_ms: 100,
        }),
      );
    });
    const serverB = createServer((req, res) => {
      let rawBody = '';
      req.on('data', (chunk: Buffer) => {
        rawBody += chunk.toString('utf-8');
      });
      req.on('end', () => {
        upstreamHits.push(`B:${req.method ?? 'GET'}:${req.url ?? ''}:${rawBody}`);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            public_domain: 'https://gateway.example.com',
            effective_gateway_origin: 'http://127.0.0.1:7979',
            effective_mcp_origin: 'https://gateway.example.com',
            mcp_domain_registered: true,
            excluded_build_root: '/Volumes/ExternalSSD/RustBuild',
            effective_excluded_build_roots: ['/Volumes/ExternalSSD/RustBuild'],
            updated_at_ms: 200,
          }),
        );
      });
    });

    await Promise.all([
      new Promise<void>((resolve) => serverA.listen(0, '127.0.0.1', () => resolve())),
      new Promise<void>((resolve) => serverB.listen(0, '127.0.0.1', () => resolve())),
    ]);
    const addrA = serverA.address();
    const addrB = serverB.address();
    if (addrA === null || typeof addrA === 'string' || addrB === null || typeof addrB === 'string') {
      throw new Error('expected bound tcp ports');
    }

    const bridge = await startLocalGatewayBridge(`http://127.0.0.1:${String(addrA.port)}`);
    try {
      const client = new GatewayClient({ baseUrl: bridge.proxyBaseUrl });
      const initial = await client.getRuntimeSettings();
      expect(initial.mcpDomainRegistered).toBe(false);

      bridge.setTargetOrigin(`http://127.0.0.1:${String(addrB.port)}`);
      const updated = await client.updateRuntimeSettings({
        publicDomain: 'https://gateway.example.com',
        excludedBuildRoot: '/Volumes/ExternalSSD/RustBuild',
      });
      expect(updated.publicDomain).toBe('https://gateway.example.com');
      expect(updated.mcpDomainRegistered).toBe(true);
      expect(updated.effectiveExcludedBuildRoots).toEqual(['/Volumes/ExternalSSD/RustBuild']);
      expect(upstreamHits).toEqual([
        'A:GET:/diagnostics/console/runtime-settings',
        'B:PUT:/diagnostics/console/runtime-settings:{"public_domain":"https://gateway.example.com","excluded_build_root":"/Volumes/ExternalSSD/RustBuild"}',
      ]);

      expect(() => bridge.setTargetOrigin('http://remote-insecure.example.com:7979')).toThrow(
        /Non-loopback HTTP/,
      );
    } finally {
      await bridge.close();
      await Promise.all([
        new Promise<void>((resolve) => serverA.close(() => resolve())),
        new Promise<void>((resolve) => serverB.close(() => resolve())),
      ]);
    }
  });
});
