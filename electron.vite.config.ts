import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

const rawGatewayTarget = process.env.HETERARCHY_GATEWAY_URL?.trim();
const gatewayProxyTarget = (
  rawGatewayTarget !== undefined && rawGatewayTarget.length > 0
    ? rawGatewayTarget
    : 'http://127.0.0.1:7979'
).replace(/\/+$/, '');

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
    if (!existsSync(filePath)) {
      continue;
    }
    try {
      const raw = readFileSync(filePath, 'utf-8').trim();
      if (raw.length > 0) {
        return raw.startsWith('Bearer ') ? raw : `Bearer ${raw}`;
      }
    } catch {
      // Try next candidate directory.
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
              const reqPath = proxyReq.path;
              const forgeBearer = readLocalRuntimeBearer('forge-api.token');
              const orchBearer = readLocalRuntimeBearer('operator.token');
              if (
                reqPath.startsWith('/mixed/') ||
                reqPath.startsWith('/diagnostics/console/')
              ) {
                if (proxyReq.getHeader('x-forge-authorization') === undefined && forgeBearer !== null) {
                  proxyReq.setHeader('X-Forge-Authorization', forgeBearer);
                }
                if (
                  proxyReq.getHeader('x-orchestration-authorization') === undefined &&
                  orchBearer !== null
                ) {
                  proxyReq.setHeader('X-Orchestration-Authorization', orchBearer);
                }
              } else if (reqPath.startsWith('/forges/')) {
                if (proxyReq.getHeader('authorization') === undefined && forgeBearer !== null) {
                  proxyReq.setHeader('Authorization', forgeBearer);
                }
              } else if (reqPath.startsWith('/orchestrations/')) {
                if (proxyReq.getHeader('authorization') === undefined && orchBearer !== null) {
                  proxyReq.setHeader('Authorization', orchBearer);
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
