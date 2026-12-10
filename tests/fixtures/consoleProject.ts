import type { ConsoleProjectItem } from '../../src/renderer/api/types';
import { parseWorkspaceId } from '../../src/shared/ids';

/** The project an unfetched App mount (`skipInitialFetch`) opens on: chat and discussion live inside a project. */
export const TEST_PROJECT: ConsoleProjectItem = {
  projectId: parseWorkspaceId('0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f'),
  workspaceId: parseWorkspaceId('0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f'),
  displayName: 'test-project',
  hostPath: '/tmp/test-project',
  createdAtMs: 1,
  updatedAtMs: 1,
};

/** Remembers `projectId` as the last selected project, as a previous session would have. */
export function rememberSelectedProject(projectId: string): void {
  window.localStorage.setItem('heterarchy:selected-project:v1', projectId);
}
