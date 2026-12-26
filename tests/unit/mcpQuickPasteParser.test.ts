import { describe, expect, it } from 'vitest';
import {
  decodeMcpCliSyncOverviewResponse,
  decodeMcpRegistryPreflightResponse,
} from '../../src/renderer/api/decoders/mcpCliSyncDecoders';
import { parseQuickMcpInput } from '../../src/renderer/components/settings/mcpQuickPasteParser';

describe('mcpQuickPasteParser', () => {
  it('parses multi-server mcpServers JSON and redacts env secret values to allowed key names only', () => {
    const raw = JSON.stringify({
      mcpServers: {
        github: {
          command: 'npx',
          args: ['-y', '@modelcontextprotocol/server-github'],
          env: {
            GITHUB_TOKEN: 'ghp_super_secret_token_value',
            LD_PRELOAD: '/evil/lib.so',
            DYLD_INSERT_LIBRARIES: '/evil/dylib',
            HETERARCHY_MCP_BRIDGE_TOKEN: 'internal-secret',
            PATH: '/usr/bin',
            HOME: '/Users/test',
            invalid_lower: 'ignored',
          },
        },
        linear: {
          url: 'https://mcp.linear.app/mcp',
        },
      },
    });

    const result = parseQuickMcpInput(raw);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.redactedEnvNotice).toBe(true);
    expect(result.drafts).toHaveLength(2);
    expect(result.drafts[0]).toEqual({
      serverId: 'github',
      displayName: 'github',
      transport: 'stdio',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-github'],
      url: null,
      envKeys: ['GITHUB_TOKEN'],
      description: '',
    });
    expect(result.drafts[1]).toEqual({
      serverId: 'linear',
      displayName: 'linear',
      transport: 'streamable_http',
      command: null,
      args: [],
      url: 'https://mcp.linear.app/mcp',
      envKeys: [],
      description: '',
    });
    expect(JSON.stringify(result)).not.toContain('ghp_super_secret_token_value');
  });

  it('parses single-keyed JSON, bare command JSON, and bare URL JSON with clean slugs', () => {
    const keyed = parseQuickMcpInput(
      JSON.stringify({ 'Sky Backcraft': { url: 'http://127.0.0.1:8787/mcp' } }),
    );
    expect(keyed.ok).toBe(true);
    if (keyed.ok) {
      expect(keyed.drafts[0]?.serverId).toBe('sky-backcraft');
      expect(keyed.drafts[0]?.transport).toBe('streamable_http');
      expect(keyed.redactedEnvNotice).toBe(false);
    }

    const bareCmd = parseQuickMcpInput(
      JSON.stringify({ command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem', '/tmp'] }),
    );
    expect(bareCmd.ok).toBe(true);
    if (bareCmd.ok) {
      expect(bareCmd.drafts[0]?.serverId).toBe('server-filesystem');
      expect(bareCmd.drafts[0]?.command).toBe('npx');
    }

    const bareUrl = parseQuickMcpInput(JSON.stringify({ url: 'https://mcp.notion.com/mcp' }));
    expect(bareUrl.ok).toBe(true);
    if (bareUrl.ok) {
      expect(bareUrl.drafts[0]?.serverId).toBe('notion');
      expect(bareUrl.drafts[0]?.url).toBe('https://mcp.notion.com/mcp');
    }
  });

  it('parses claude mcp add commands for both HTTP and stdio transports while redacting env secrets', () => {
    const httpCmd = parseQuickMcpInput(
      'claude mcp add --transport http notion https://mcp.notion.com/mcp',
    );
    expect(httpCmd.ok).toBe(true);
    if (httpCmd.ok) {
      expect(httpCmd.drafts[0]).toMatchObject({
        serverId: 'notion',
        transport: 'streamable_http',
        url: 'https://mcp.notion.com/mcp',
      });
    }

    const stdioCmd = parseQuickMcpInput(
      'claude mcp add --transport stdio -e API_KEY=top_secret -e PATH=/bad postgres -- npx -y @modelcontextprotocol/server-postgres',
    );
    expect(stdioCmd.ok).toBe(true);
    if (stdioCmd.ok) {
      expect(stdioCmd.redactedEnvNotice).toBe(true);
      expect(stdioCmd.drafts[0]).toMatchObject({
        serverId: 'postgres',
        transport: 'stdio',
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-postgres'],
        envKeys: ['API_KEY'],
      });
      expect(JSON.stringify(stdioCmd)).not.toContain('top_secret');
    }
  });

  it('parses bare URLs and single-line npx/uvx/binary commands', () => {
    const urlRes = parseQuickMcpInput('https://mcp.context7.com/mcp');
    expect(urlRes.ok).toBe(true);
    if (urlRes.ok) {
      expect(urlRes.drafts[0]?.serverId).toBe('context7');
      expect(urlRes.drafts[0]?.transport).toBe('streamable_http');
    }

    const npxRes = parseQuickMcpInput('OPENAI_API_KEY=sk-secret uvx mcp-server-fetch --ignore-robots-txt');
    expect(npxRes.ok).toBe(true);
    if (npxRes.ok) {
      expect(npxRes.redactedEnvNotice).toBe(true);
      expect(npxRes.drafts[0]).toMatchObject({
        serverId: 'mcp-server-fetch',
        transport: 'stdio',
        command: 'uvx',
        args: ['mcp-server-fetch', '--ignore-robots-txt'],
        envKeys: ['OPENAI_API_KEY'],
      });
    }

    const binRes = parseQuickMcpInput('/usr/local/bin/custom-mcp --stdio');
    expect(binRes.ok).toBe(true);
    if (binRes.ok) {
      expect(binRes.drafts[0]?.serverId).toBe('custom-mcp');
      expect(binRes.drafts[0]?.command).toBe('/usr/local/bin/custom-mcp');
    }
  });

  it('rejects malformed JSON, non-loopback HTTP URLs, empty strings, and unrecognized prose', () => {
    expect(parseQuickMcpInput('   ')).toEqual({ ok: false, errorKey: 'mcpCatalog.quickPasteErrorEmpty' });
    expect(parseQuickMcpInput('{broken json')).toEqual({
      ok: false,
      errorKey: 'mcpCatalog.quickPasteErrorInvalidJson',
    });
    expect(parseQuickMcpInput('http://insecure.example.com/mcp')).toEqual({
      ok: false,
      errorKey: 'mcpCatalog.quickPasteErrorInvalidUrl',
    });
    expect(parseQuickMcpInput('just some random prose words')).toEqual({
      ok: false,
      errorKey: 'mcpCatalog.quickPasteErrorUnsupportedFormat',
    });
    expect(parseQuickMcpInput('claude mcp add only-id')).toEqual({
      ok: false,
      errorKey: 'mcpCatalog.quickPasteErrorInvalidCommand',
    });
  });
});

describe('MCP CLI sync & preflight decoders', () => {
  it('decodes valid CLI sync status and preflight responses and rejects malformed contracts', () => {
    const cliStatus = decodeMcpCliSyncOverviewResponse({
      cliConfigPaths: {
        codex: '/Users/test/.codex/config.toml',
        claude: '/Users/test/.claude.json',
        gemini: '/Users/test/.gemini/antigravity/mcp_config.json',
      },
      servers: [{ serverId: 'alexandria', codex: true, claude: false, gemini: true }],
    });
    expect(cliStatus.servers[0]).toEqual({
      serverId: 'alexandria',
      codex: true,
      claude: false,
      gemini: true,
    });

    const preflight = decodeMcpRegistryPreflightResponse({
      runnerSyncStatus: 'applied',
      items: [
        {
          serverId: 'alexandria',
          status: 'ready',
          toolsCount: 2,
          toolNames: ['alexandria_recall', 'alexandria_read_note'],
          detail: null,
        },
        {
          serverId: 'broken-http',
          status: 'unavailable',
          toolsCount: 0,
          toolNames: [],
          detail: 'HTTP 502 Bad Gateway',
        },
      ],
    });
    expect(preflight.items[1]?.detail).toBe('HTTP 502 Bad Gateway');

    expect(() =>
      decodeMcpRegistryPreflightResponse({
        runnerSyncStatus: 'applied',
        items: [{ serverId: 'bad', status: 'bogus_status', toolsCount: 0, toolNames: [], detail: null }],
      }),
    ).toThrow();
    expect(() =>
      decodeMcpCliSyncOverviewResponse({
        cliConfigPaths: { codex: '', claude: '', gemini: '' },
        servers: [{ serverId: '', codex: true, claude: true, gemini: true }],
      }),
    ).toThrow();
  });
});
