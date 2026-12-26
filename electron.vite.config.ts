import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';
import { isPlainRecord } from './src/shared/decode';
import {
  injectGatewayAuthHeaders,
  isLoopbackHost,
  resolveGatewayOrigin,
} from './src/main/security';

const gatewayProxyTarget = resolveGatewayOrigin(process.env.HETERARCHY_GATEWAY_URL);
const gatewayProxyTargetUrl = new URL(gatewayProxyTarget);
const isLoopbackGatewayTarget = isLoopbackHost(gatewayProxyTargetUrl.hostname);

function isEnoentError(error: unknown): boolean {
  return isPlainRecord(error) && error.code === 'ENOENT';
}

function readLocalRuntimeBearer(fileName: string): string | null {
  const explicitDir = process.env.HETERARCHY_RUNTIME_AUTH_DIR?.trim();
  const baseHome = homedir();
  const candidateDirs =
    explicitDir !== undefined && explicitDir.length > 0
      ? [explicitDir]
      : [
          join(baseHome, '.heterarchy', 'runtime', 'state', 'gateway-auth'),
          join(baseHome, '.heterarchy', 'runtime', 'state', 'auth'),
        ];
  for (const authDir of candidateDirs) {
    const filePath = join(authDir, fileName);
    try {
      const raw = readFileSync(filePath, 'utf-8').trim();
      if (raw.length > 0) {
        return raw.startsWith('Bearer ') ? raw : `Bearer ${raw}`;
      }
    } catch (error: unknown) {
      if (isEnoentError(error)) {
        continue;
      }
      throw new Error(
        `Failed to read local runtime bearer token "${filePath}": ${
          error instanceof Error ? error.message : String(error)
        }`,
        { cause: error },
      );
    }
  }
  return null;
}

export default defineConfig({
  main: {
    build: {
      externalizeDeps: true,
      rolldownOptions: {
        input: {
          index: resolve(import.meta.dirname, 'src/main/index.ts'),
        },
      },
    },
  },
  preload: {
    build: {
      externalizeDeps: false,
      isolatedEntries: true,
      rolldownOptions: {
        input: {
          index: resolve(import.meta.dirname, 'src/preload/index.ts'),
        },
        output: {
          format: 'cjs',
          entryFileNames: '[name].cjs',
        },
      },
    },
  },
  renderer: {
    root: resolve(import.meta.dirname, 'src/renderer'),
    server: {
      proxy: {
        '/__heterarchy_gateway': {
          target: gatewayProxyTarget,
          changeOrigin: true,
          rewrite: (path: string) => path.replace(/^\/__heterarchy_gateway/, ''),
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq) => {
              // Never leak local runtime bearer tokens to remote non-loopback targets.
              if (!isLoopbackGatewayTarget) {
                return;
              }
              const forgeBearer = readLocalRuntimeBearer('forge-api.token');
              const orchBearer = readLocalRuntimeBearer('operator.token');
              const existingHeaders: Record<string, string> = {};
              for (const key of ['authorization', 'x-forge-authorization', 'x-orchestration-authorization']) {
                const value = proxyReq.getHeader(key);
                if (typeof value === 'string' && value.length > 0) {
                  existingHeaders[key] = value;
                }
              }
              injectGatewayAuthHeaders(proxyReq.path, existingHeaders, forgeBearer, orchBearer);
              for (const [headerName, headerValue] of Object.entries(existingHeaders)) {
                if (proxyReq.getHeader(headerName.toLowerCase()) === undefined) {
                  proxyReq.setHeader(headerName, headerValue);
                }
              }
            });
          },
        },
      },
    },
    build: {
      rolldownOptions: {
        input: {
          index: resolve(import.meta.dirname, 'src/renderer/index.html'),
        },
      },
    },
    plugins: [react(), tailwindcss()],
  },
});
