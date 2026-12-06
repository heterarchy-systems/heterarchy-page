import { describe, expect, it } from 'vitest';
import {
  applyResponseCspHeader,
  buildRendererCsp,
  createMainWindowOptions,
  DEFAULT_GATEWAY_URL,
  DEFAULT_PACKAGED_RENDERER_FILE_URL,
  injectGatewayAuthHeaders,
  isAllowedRendererNavigation,
  isRendererAssetUrl,
  isTrustedIpcFrameUrl,
  isTrustedMainFrameIpcSender,
  resolveGatewayOrigin,
  resolveLoopbackDevServerOrigin,
} from '../../src/main/security';

describe('Electron security policy', () => {
  it('defaults to http://127.0.0.1:7979 and permits explicit loopback http or https overrides while rejecting non-loopback http', () => {
    expect(DEFAULT_GATEWAY_URL).toBe('http://127.0.0.1:7979');
    expect(resolveGatewayOrigin(undefined)).toBe('http://127.0.0.1:7979');
    expect(resolveGatewayOrigin('   ')).toBe('http://127.0.0.1:7979');
    expect(resolveGatewayOrigin('https://gateway.example.com/api')).toBe('https://gateway.example.com');

    // Loopback HTTP allowed only via explicit override
    expect(resolveGatewayOrigin('http://127.0.0.1:7979')).toBe('http://127.0.0.1:7979');
    expect(resolveGatewayOrigin('http://localhost:8080/api')).toBe('http://localhost:8080');
    expect(resolveGatewayOrigin('http://[::1]:7979')).toBe('http://[::1]:7979');

    // Reject non-loopback HTTP, embedded credentials, and non-HTTP(S) schemes
    expect(() => resolveGatewayOrigin('http://example.com:7979')).toThrow(/Non-loopback HTTP/);
    expect(() => resolveGatewayOrigin('http://192.168.1.50:7979')).toThrow(/Non-loopback HTTP/);
    expect(() => resolveGatewayOrigin('https://user:pass@gateway.example.com')).toThrow(
      /embedded credentials/,
    );
    expect(() => resolveGatewayOrigin('ws://gateway.example.com')).toThrow(/protocol/);
    expect(() => resolveGatewayOrigin('file:///etc/passwd')).toThrow(/protocol/);
    expect(() => resolveGatewayOrigin('not-a-url')).toThrow(/Invalid/);
  });

  it('builds strict production CSP restricted to self + configured Gateway origin', () => {
    const csp = buildRendererCsp(DEFAULT_GATEWAY_URL);
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self';");
    expect(csp).toContain("connect-src 'self' http://127.0.0.1:7979;");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");

    const remoteHttpsCsp = buildRendererCsp('https://gateway.example.com');
    expect(remoteHttpsCsp).toContain("connect-src 'self' https://gateway.example.com;");
    const packagedBridgeCsp = buildRendererCsp(
      'https://gateway.example.com',
      null,
      'http://127.0.0.1:59123',
    );
    expect(packagedBridgeCsp).toContain(
      "connect-src 'self' https://gateway.example.com http://127.0.0.1:59123;",
    );
    expect(packagedBridgeCsp).toContain("script-src 'self';");
    expect(() => buildRendererCsp('http://evil.example.com:7979')).toThrow(/Non-loopback HTTP/);
  });

  it('injects route-scoped Forge and Orchestration bearer headers without overwriting caller headers', () => {
    const mixedHeaders: Record<string, string> = {};
    injectGatewayAuthHeaders('/mixed/workspace-skills', mixedHeaders, 'Bearer f-1', 'Bearer o-1');
    expect(mixedHeaders).toEqual({
      'X-Forge-Authorization': 'Bearer f-1',
      'X-Orchestration-Authorization': 'Bearer o-1',
    });

    const consoleHeaders: Record<string, string> = {};
    injectGatewayAuthHeaders(
      '/diagnostics/console/model-catalog',
      consoleHeaders,
      'Bearer f-1',
      'Bearer o-1',
    );
    expect(consoleHeaders).toEqual({
      'X-Forge-Authorization': 'Bearer f-1',
      'X-Orchestration-Authorization': 'Bearer o-1',
    });

    const forgeHeaders: Record<string, string> = { authorization: 'Bearer custom' };
    injectGatewayAuthHeaders('/forges/locations/list', forgeHeaders, 'Bearer f-1', 'Bearer o-1');
    expect(forgeHeaders).toEqual({ authorization: 'Bearer custom' });

    const orchHeaders: Record<string, string> = {};
    injectGatewayAuthHeaders('/orchestrations/profiles', orchHeaders, 'Bearer f-1', 'Bearer o-1');
    expect(orchHeaders).toEqual({ Authorization: 'Bearer o-1' });
  });

  it('allows loopback Vite dev server origin only when explicitly provided', () => {
    expect(resolveLoopbackDevServerOrigin(undefined)).toBeNull();
    const devOrigin = resolveLoopbackDevServerOrigin('http://127.0.0.1:5173');
    expect(devOrigin).toBe('http://127.0.0.1:5173');

    const csp = buildRendererCsp(DEFAULT_GATEWAY_URL, devOrigin);
    expect(csp).toContain(
      "connect-src 'self' http://127.0.0.1:7979 http://127.0.0.1:5173 ws://127.0.0.1:5173",
    );
    expect(() => resolveLoopbackDevServerOrigin('http://evil.local:5173')).toThrow(
      /Unsafe dev renderer URL/,
    );
  });

  it('enforces sandboxed hiddenInset BrowserWindow webPreferences', () => {
    const options = createMainWindowOptions('/tmp/preload.cjs');
    expect(options.titleBarStyle).toBe('hiddenInset');
    expect(options.webPreferences?.sandbox).toBe(true);
    expect(options.webPreferences?.contextIsolation).toBe(true);
    expect(options.webPreferences?.nodeIntegration).toBe(false);
    expect(options.webPreferences?.webSecurity).toBe(true);
    expect(options.webPreferences?.allowRunningInsecureContent).toBe(false);
  });

  it('pins packaged file: navigation and IPC trust to the exact renderer bundle, enforces mainFrame, and checks exact CSP asset origin', () => {
    const pinnedIndex = 'file:///app/renderer/index.html';
    expect(isAllowedRendererNavigation(pinnedIndex, null, pinnedIndex)).toBe(true);
    expect(isAllowedRendererNavigation(`${pinnedIndex}#thread-1`, null, pinnedIndex)).toBe(true);
    expect(isAllowedRendererNavigation(DEFAULT_PACKAGED_RENDERER_FILE_URL, null)).toBe(true);
    expect(isAllowedRendererNavigation('file:///etc/passwd', null, pinnedIndex)).toBe(false);
    expect(isAllowedRendererNavigation('file:///app/renderer/other.html', null, pinnedIndex)).toBe(
      false,
    );
    expect(isAllowedRendererNavigation('https://gateway.example.com', null, pinnedIndex)).toBe(false);
    expect(isAllowedRendererNavigation('https://openai.com', null, pinnedIndex)).toBe(false);
    expect(
      isAllowedRendererNavigation('http://127.0.0.1:5173/index.html', 'http://127.0.0.1:5173'),
    ).toBe(true);
    expect(isAllowedRendererNavigation('http://127.0.0.1:9999/', 'http://127.0.0.1:5173')).toBe(
      false,
    );

    expect(isTrustedIpcFrameUrl(undefined, null, pinnedIndex)).toBe(false);
    expect(isTrustedIpcFrameUrl('https://evil.test/', null, pinnedIndex)).toBe(false);
    expect(isTrustedIpcFrameUrl('https://gateway.example.com/', null, pinnedIndex)).toBe(false);
    expect(isTrustedIpcFrameUrl('file:///etc/passwd', null, pinnedIndex)).toBe(false);
    expect(isTrustedIpcFrameUrl(pinnedIndex, null, pinnedIndex)).toBe(true);

    const mainFrame = { url: pinnedIndex };
    const subFrame = { url: pinnedIndex };
    expect(
      isTrustedMainFrameIpcSender(
        { senderFrame: mainFrame, sender: { mainFrame } },
        null,
        pinnedIndex,
      ),
    ).toBe(true);
    expect(
      isTrustedMainFrameIpcSender(
        { senderFrame: subFrame, sender: { mainFrame } },
        null,
        pinnedIndex,
      ),
    ).toBe(false);
    expect(
      isTrustedMainFrameIpcSender({ senderFrame: null, sender: { mainFrame } }, null, pinnedIndex),
    ).toBe(false);

    expect(isRendererAssetUrl('file:///app/renderer/assets/app.js', null, pinnedIndex)).toBe(true);
    expect(isRendererAssetUrl('file:///etc/passwd', null, pinnedIndex)).toBe(false);
    expect(isRendererAssetUrl('http://127.0.0.1:5173/assets/app.js', 'http://127.0.0.1:5173')).toBe(
      true,
    );
    expect(isRendererAssetUrl('http://127.0.0.1:51730/assets/app.js', 'http://127.0.0.1:5173')).toBe(
      false,
    );

    const mergedHeaders = applyResponseCspHeader(
      { 'content-security-policy': ["default-src *"], 'X-Other': ['1'] },
      "default-src 'self'",
    );
    expect(mergedHeaders['content-security-policy']).toBeUndefined();
    expect(mergedHeaders['Content-Security-Policy']).toEqual(["default-src 'self'"]);
    expect(mergedHeaders['X-Other']).toEqual(['1']);
  });
});
