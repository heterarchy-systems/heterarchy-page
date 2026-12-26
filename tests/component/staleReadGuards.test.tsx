import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { useRecordFolders } from '../../src/renderer/components/sidebar/recordFolders/useRecordFolders';
import { SkipInitialFetchContext } from '../../src/renderer/config/bootstrapPolicy';
import { i18n } from '../../src/renderer/i18n';
import { useConsoleSettingsController } from '../../src/renderer/hooks/useConsoleSettingsController';
import { parseWorkspaceId } from '../../src/shared/ids';
import { scheduledJob } from '../helpers/scheduledJob';

const OLD_WORKSPACE = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const NEW_WORKSPACE = parseWorkspaceId('22222222-2222-4222-8222-222222222222');

/** Holds every request open so a test can answer them out of order. */
function heldFetch(): {
  readonly fetchImpl: () => Promise<Response>;
  readonly answer: (index: number, payload: unknown) => Promise<void>;
} {
  const pending: ((response: Response) => void)[] = [];
  return {
    fetchImpl: () => new Promise<Response>((resolve) => { pending.push(resolve); }),
    answer: (index, payload) =>
      act(async () => {
        pending[index]?.(new Response(JSON.stringify(payload), { status: 200 }));
        await new Promise((resolve) => setTimeout(resolve, 0));
      }),
  };
}

function skillsWire(workspaceId: string, name: string): unknown {
  return {
    workspaceId,
    skills: [{ name, description: '', scope: 'workspace', relativeId: name }],
    truncated: false,
  };
}

function foldersWire(folderIds: readonly string[]): unknown {
  return {
    item_kind: 'dag',
    folders: folderIds.map((id) => ({
      folder_id: id, item_kind: 'dag', workspace_id: OLD_WORKSPACE, name: id, item_count: 0, created_at_ms: 1, updated_at_ms: 1,
    })),
    assignments: [],
  };
}

function renderSettings(client: GatewayClient) {
  return renderHook(
    () =>
      useConsoleSettingsController({
        client, setClient: vi.fn(), injectedClient: client, desktopBridge: undefined, appInfo: null, setAppInfo: vi.fn(),
        quotaUsage: { data: null, busy: false, error: null, refresh: vi.fn() }, centerView: 'home', gatewayHealth: 'online',
        setGatewayHealth: vi.fn(), setGatewayOfflineMessage: vi.fn(), t: i18n.t,
      }),
    { wrapper: ({ children }) => <SkipInitialFetchContext value>{children}</SkipInitialFetchContext> },
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a slow earlier read never replaces a newer one', () => {
  it('keeps the skills of the workspace opened last', async () => {
    const held = heldFetch();
    const client = new GatewayClient({ fetchImpl: held.fetchImpl });
    const { result } = renderSettings(client);
    await act(async () => {
      void result.current.refreshSkills(OLD_WORKSPACE);
      void result.current.refreshSkills(NEW_WORKSPACE);
      await Promise.resolve();
    });
    await held.answer(1, skillsWire(NEW_WORKSPACE, 'new-skill'));
    await held.answer(0, skillsWire(OLD_WORKSPACE, 'old-skill'));
    expect(result.current.skills.map((skill) => skill.name)).toEqual(['new-skill']);
    expect(result.current.skillsLoading).toBe(false);
  });

  it('orders schedule reads by when they started and lets a mutation outrank all of them', async () => {
    const client = new GatewayClient();
    const pending: ((scheduleId: string) => void)[] = [];
    vi.spyOn(client, 'fetchSchedules').mockImplementation(
      () => new Promise((resolve) => {
        pending.push((scheduleId) => { resolve({ schedules: [scheduledJob({ scheduleId })] }); });
      }),
    );
    const { result } = renderSettings(client);
    const startReads = (count: number): Promise<void> =>
      act(async () => {
        for (let i = 0; i < count; i += 1) void result.current.refreshSchedules();
        await Promise.resolve();
      });
    const answer = (index: number, scheduleId: string): Promise<void> =>
      act(async () => {
        pending[index]?.(scheduleId);
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    const shown = (): readonly string[] => result.current.schedules.map((job) => job.scheduleId);

    await startReads(3);
    await answer(0, 'first');
    // Shown although newer reads are pending: otherwise a slow gateway would never fill the list.
    expect(shown()).toEqual(['first']);
    await answer(2, 'third');
    await answer(1, 'second');
    expect(shown()).toEqual(['third']);

    await startReads(1);
    act(() => { result.current.setSchedules([scheduledJob({ scheduleId: 'after-mutation' })]); });
    await answer(3, 'before-mutation');
    expect(shown()).toEqual(['after-mutation']);
  });

  it('keeps the folder list read after a folder change', async () => {
    const held = heldFetch();
    vi.stubGlobal('fetch', held.fetchImpl);
    const { result } = renderHook(() =>
      useRecordFolders({ kind: 'dag', workspaceId: OLD_WORKSPACE, enabled: false }),
    );
    await act(async () => {
      void result.current.refresh();
      void result.current.refresh();
      await Promise.resolve();
    });
    await held.answer(1, foldersWire(['created']));
    await held.answer(0, foldersWire([]));
    expect(result.current.snapshot.folders.map((folder) => folder.folderId)).toEqual(['created']);
  });
});
