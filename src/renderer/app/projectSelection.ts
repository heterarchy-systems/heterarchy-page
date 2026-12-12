import { useCallback, useRef, useState } from 'react';
import type { WorkspaceRecord } from './appContracts';
import type { ConsoleProjectItem } from '../api/types';

/** The gateway project list: the switcher draws on it alone, never on Forge workspaces or local drafts. */
export type ProjectListState =
  | { readonly status: 'loading' }
  | { readonly status: 'failed' }
  | { readonly status: 'ready'; readonly projects: readonly ConsoleProjectItem[] };

const SELECTED_PROJECT_STORAGE_KEY = 'heterarchy:selected-project:v1';

/** The last selected project: a UI preference, checked against the gateway list on every load. */
function loadRememberedProjectId(): string | null {
  try {
    return window.localStorage.getItem(SELECTED_PROJECT_STORAGE_KEY);
  } catch {
    return null;
  }
}

function rememberProjectId(projectId: string | null): void {
  try {
    if (projectId === null) window.localStorage.removeItem(SELECTED_PROJECT_STORAGE_KEY);
    else window.localStorage.setItem(SELECTED_PROJECT_STORAGE_KEY, projectId);
  } catch {
    // Sandboxed or full storage: the selection simply is not remembered.
  }
}

/** The selection survives a load only while the gateway still lists that project; nothing is auto-selected. */
function resolveProjectSelection(
  projects: readonly ConsoleProjectItem[],
  selectedProjectId: string | null,
): { readonly project: ConsoleProjectItem | null; readonly vanished: boolean } {
  if (selectedProjectId === null) return { project: null, vanished: false };
  const project = projects.find((item) => item.projectId === selectedProjectId) ?? null;
  return { project, vanished: project === null };
}

/** Two projects may share a Forge workspace. Keep the selected gateway identity for every scope request. */
export function findProjectRecord(
  records: readonly WorkspaceRecord[],
  project: ConsoleProjectItem,
): WorkspaceRecord | null {
  const workspace = records.find((record) => record.workspaceId === project.workspaceId);
  if (workspace === undefined) return null;
  return { ...workspace, projectId: project.projectId, hostPath: project.hostPath, displayName: project.displayName };
}

export interface ProjectSelection {
  readonly projects: ProjectListState;
  /** Only a project the current gateway list contains. */
  readonly selectedProject: ConsoleProjectItem | null;
  readonly recentId: string | null;
  readonly leaveProject: () => void;
  readonly vanished: boolean;
  /** The latest re-read failed; the last list read is still shown. */
  readonly readFailed: boolean;
  /** Records a gateway list (null: the read failed) and returns the project still selected in it. */
  readonly applyProjectList: (projects: readonly ConsoleProjectItem[] | null) => ConsoleProjectItem | null;
  readonly selectProject: (projectId: string) => void;
}

/**
 * Owner of the project list and the selection; the selection is never cached apart from the list.
 * `seed` stands in for the gateway list when the app is mounted without fetching (tests).
 */
export function useProjectSelection(seed?: ConsoleProjectItem, resume = false): ProjectSelection {
  const [recentId, setRecentId] = useState(loadRememberedProjectId);
  const [projects, setProjects] = useState<ProjectListState>(
    seed === undefined ? { status: 'loading' } : { status: 'ready', projects: [seed] },
  );
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    () => seed?.projectId ?? (resume ? recentId : null),
  );
  const [vanished, setVanished] = useState(false);
  const [readFailed, setReadFailed] = useState(false);
  const selectedRef = useRef(selectedProjectId);
  const lastListRef = useRef<readonly ConsoleProjectItem[] | null>(seed === undefined ? null : [seed]);

  const select = useCallback((projectId: string | null): void => {
    selectedRef.current = projectId;
    setSelectedProjectId(projectId);
    setRecentId(projectId);
    rememberProjectId(projectId);
  }, []);

  const applyProjectList = useCallback(
    (listed: readonly ConsoleProjectItem[] | null): ConsoleProjectItem | null => {
      if (listed === null) {
        // Only a first read that fails empties the switcher; a failed re-read keeps the last list.
        if (lastListRef.current === null) {
          setProjects({ status: 'failed' });
          return null;
        }
        setReadFailed(true);
        return resolveProjectSelection(lastListRef.current, selectedRef.current).project;
      }
      lastListRef.current = listed;
      setReadFailed(false);
      setProjects({ status: 'ready', projects: listed });
      if (selectedRef.current === null && recentId !== null && !listed.some((item) => item.projectId === recentId)) {
        setRecentId(null);
        rememberProjectId(null);
      }
      const resolved = resolveProjectSelection(listed, selectedRef.current);
      if (resolved.vanished) {
        select(null);
        setVanished(true);
      }
      return resolved.project;
    },
    [select, recentId],
  );

  const leaveProject = useCallback((): void => {
    selectedRef.current = null;
    setSelectedProjectId(null);
    setVanished(false);
  }, []);

  const selectProject = useCallback(
    (projectId: string): void => {
      select(projectId);
      setVanished(false);
    },
    [select],
  );

  const selectedProject =
    projects.status === 'ready' ? (projects.projects.find((item) => item.projectId === selectedProjectId) ?? null) : null;
  return { projects, selectedProject, recentId, vanished, readFailed, applyProjectList, selectProject, leaveProject };
}
