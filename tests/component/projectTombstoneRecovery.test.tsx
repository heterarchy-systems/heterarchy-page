import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/App';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { RealtimeSyncStore } from '../../src/renderer/stores/realtimeSyncStore';
import { StreamBufferStore } from '../../src/renderer/stores/streamBufferStore';

afterEach(() => {
  cleanup();
});

describe('Console project visibility across tombstoned Forge scope adoption', () => {
  it('keeps all 3 registered projects visible on bootstrap and after re-adding a project that adopts a previously tombstoned Forge workspaceId', async () => {
    const user = userEvent.setup();
    const project1Id = 'fa4d3418-6e8c-4ffe-8a6a-b645a7c20a34';
    const project2Id = '055af4d9-f79e-45a4-99aa-51ef10d91ad2';
    const project3ConsoleId = '365a0baf-af8a-41cb-b6db-b47e84bb1129';
    const project3AdoptedForgeId = '2d89ddca-c911-4263-bd0a-b3322ee6d9ef';
    const loc1Id = '18ecbdd8-0bd8-572b-92ff-fbdf19e809c2';
    const loc2Id = '84817f93-3f4c-5e75-89e4-de2c81d6e724';

    const tombstonedIds = new Set<string>([project3AdoptedForgeId]);
    const consoleProjects = [
      {
        project_id: project3ConsoleId,
        workspace_id: project3ConsoleId,
        display_name: 'sky-backcraft',
        host_path: '/workspace/sky-financial-system/sky-backcraft',
        created_at_ms: 1_796_533_701_091,
        updated_at_ms: 1_796_533_701_091,
      },
      {
        project_id: project2Id,
        workspace_id: project2Id,
        display_name: 'sky-apk-lib-system',
        host_path: '/workspace/sky-financial-system/sky-apk-lib-system',
        created_at_ms: 1_796_482_263_112,
        updated_at_ms: 1_796_482_263_112,
      },
      {
        project_id: project1Id,
        workspace_id: project1Id,
        display_name: 'herterarchy',
        host_path: '/workspace/herterarchy',
        created_at_ms: 1_795_265_532_332,
        updated_at_ms: 1_795_265_532_332,
      },
    ];

    const serverScopes = [
      {
        workspaceId: project2Id,
        locationId: loc2Id,
        locationRevision: 1,
        workspaceRevision: 1,
        locator: `hf1:${loc2Id}:1:c2t5LWFway1saWItc3lzdGVt`,
        active: true,
        revision: 1,
        generation: 1,
        updatedAtMs: 1_796_482_263_349,
        replayed: false,
      },
      {
        workspaceId: project3AdoptedForgeId,
        locationId: loc2Id,
        locationRevision: 1,
        workspaceRevision: 1,
        locator: `hf1:${loc2Id}:1:c2t5LWJhY2tjcmFmdA`,
        active: true,
        revision: 1,
        generation: 1,
        updatedAtMs: 1_796_204_442_695,
        replayed: false,
      },
      {
        workspaceId: project1Id,
        locationId: loc1Id,
        locationRevision: 1,
        workspaceRevision: 1,
        locator: `hf1:${loc1Id}:1:aGVydGVyYXJjaHk`,
        active: true,
        revision: 1,
        generation: 1,
        updatedAtMs: 1_795_432_487_518,
        replayed: false,
      },
    ];

    const gatewayFetch: typeof fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? 'GET';
      if (url.endsWith('/healthz')) {
        return Promise.resolve(
          new Response(JSON.stringify({ status: 'alive', request_id: 'req-h' }), { status: 200 }),
        );
      }
      if (url.endsWith('/diagnostics/console/projects') && method === 'GET') {
        return Promise.resolve(
          new Response(JSON.stringify({ projects: consoleProjects }), { status: 200 }),
        );
      }
      if (url.endsWith('/diagnostics/console/projects') && method === 'POST') {
        const body: unknown = JSON.parse(typeof init?.body === 'string' ? init.body : '{}');
        if (
          typeof body === 'object' &&
          body !== null &&
          'display_name' in body &&
          'host_path' in body &&
          typeof body.display_name === 'string' &&
          typeof body.host_path === 'string'
        ) {
          const newId =
            'project_id' in body && typeof body.project_id === 'string'
              ? body.project_id
              : '77777777-7777-4777-8777-777777777777';
          consoleProjects.unshift({
            project_id: newId,
            workspace_id: newId,
            display_name: body.display_name,
            host_path: body.host_path,
            created_at_ms: 1_796_561_597_950,
            updated_at_ms: 1_796_561_597_950,
          });
        }
        return Promise.resolve(
          new Response(JSON.stringify({ projects: consoleProjects }), { status: 200 }),
        );
      }
      if (url.includes('/diagnostics/console/projects/') && url.endsWith('/ensure-scope')) {
        tombstonedIds.delete(project3AdoptedForgeId);
        return Promise.resolve(
          new Response(
            JSON.stringify({
              project_id: project3ConsoleId,
              workspace_id: project3AdoptedForgeId,
              display_name: 'sky-backcraft',
              host_path: '/workspace/sky-financial-system/sky-backcraft',
              location_id: loc2Id,
              location_revision: 1,
              workspace_revision: 1,
              locator: `hf1:${loc2Id}:1:c2t5LWJhY2tjcmFmdA`,
              active: true,
              scope_revision: 1,
              generation: 1,
            }),
            { status: 200 },
          ),
        );
      }
      if (url.endsWith('/diagnostics/console/projects/batch-delete') && method === 'POST') {
        tombstonedIds.add(project3AdoptedForgeId);
        tombstonedIds.add(project3ConsoleId);
        const idx = consoleProjects.findIndex((p) => p.display_name === 'sky-backcraft');
        if (idx !== -1) {
          consoleProjects.splice(idx, 1);
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              projects: consoleProjects,
              hidden_workspace_ids: Array.from(tombstonedIds),
            }),
            { status: 200 },
          ),
        );
      }
      if (url.endsWith('/orchestrations/workspaces/scopes') && method === 'GET') {
        return Promise.resolve(new Response(JSON.stringify(serverScopes), { status: 200 }));
      }
      if (url.endsWith('/diagnostics/console/item-metadata') && method === 'GET') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              items: Array.from(tombstonedIds).map((id) => ({
                item_kind: 'workspace',
                item_id: id,
                workspace_id: id,
                custom_title: null,
                is_favorite: false,
                is_deleted: true,
                updated_at_ms: 1_795_330_779_833,
              })),
            }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    });

    const client = new GatewayClient({
      baseUrl: 'https://gateway.example.com',
      fetchImpl: gatewayFetch,
    });

    render(
      <App
        client={client}
        streamStore={new StreamBufferStore()}
        realtimeStore={new RealtimeSyncStore()}
      />,
    );

    const gate = await screen.findByTestId('project-gate');
    await waitFor(() => { expect(within(gate).getAllByTestId(/^open-workspace-/)).toHaveLength(3); });
    await user.click(within(gate).getByTestId(`open-workspace-${project3ConsoleId}`));
    const sidebar = await screen.findByLabelText('프로젝트와 최근 스레드');
    await user.click(within(sidebar).getByTestId('toggle-project-select-mode'));
    await user.click(within(sidebar).getByRole('checkbox', { name: /sky-backcraft/ }));
    await user.click(within(sidebar).getByTestId('bulk-delete-projects-btn'));

    await user.click(await screen.findByRole('button', { name: '계속' }));
    await user.type(screen.getByLabelText('워크스페이스 이름'), 'sky-backcraft');
    await user.click(screen.getByRole('button', { name: '워크스페이스 삭제' }));
    const afterDelete = await screen.findByTestId('project-gate');
    expect(within(afterDelete).queryByText('sky-backcraft')).toBeNull();
    await user.click(within(afterDelete).getByRole('button', { name: '워크스페이스 등록' }));
    const modal = await screen.findByRole('dialog');
    await user.type(
      within(modal).getByLabelText('로컬 폴더 경로'),
      '/workspace/sky-financial-system/sky-backcraft',
    );
    await user.click(within(modal).getByRole('button', { name: '프로젝트 만들기' }));

    await waitFor(() => {
      const restored = screen.getByLabelText('프로젝트와 최근 스레드');
      expect(within(restored).getByRole('button', { name: 'sky-backcraft' })).toBeInTheDocument();
      const listed = (): readonly (string | null)[] =>
        within(within(restored).getByTestId('project-switcher')).getAllByRole('option').map((option) => option.textContent);
      expect([...listed()].sort()).toEqual(['herterarchy', 'sky-apk-lib-system', 'sky-backcraft']);
    });
  });
});
