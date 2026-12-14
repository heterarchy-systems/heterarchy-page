import { useCallback, useMemo, useState } from 'react';
import type { ConsoleProjectItem } from '../api/types';
import type { NotificationMasterListProps } from '../components/notifications/NotificationMasterList';
import {
  defaultNotificationCenterStore,
  useNotificationCenter,
  type AppNotificationItem,
  type NotificationCenterStore,
} from '../stores/notificationCenterStore';
import {
  filterNotificationsForTriage,
  type NotificationTriageTab,
} from '../stores/notificationTriageModel';

export type NotificationsSidebarPanelProps = NotificationMasterListProps & {
  readonly redisConnected: boolean;
  readonly onSearchQueryChange: (query: string) => void;
};

export interface NotificationsTriageState {
  readonly items: readonly AppNotificationItem[];
  readonly filteredItems: readonly AppNotificationItem[];
  readonly selectedItem: AppNotificationItem | null;
  readonly unreadCount: number;
  readonly readActiveCount: number;
  readonly archivedCount: number;
  readonly redisConnected: boolean;
  readonly pubsubChannel: string;
  readonly activeTab: NotificationTriageTab;
  readonly showArchived: boolean;
  readonly workspaceOnly: boolean;
  readonly workspaceNameById: ReadonlyMap<string, string>;
  readonly panelProps: NotificationsSidebarPanelProps;
  readonly setActiveTab: (tab: NotificationTriageTab) => void;
  readonly setSearchQuery: (query: string) => void;
  readonly setWorkspaceOnly: (next: boolean) => void;
  readonly toggleShowArchived: () => void;
  readonly selectItem: (item: AppNotificationItem) => void;
  readonly markAllRead: () => void;
  readonly archiveRead: () => void;
  readonly toggleRead: (id: string) => void;
  readonly archiveItem: (id: string) => void;
  readonly unarchiveItem: (id: string) => void;
  readonly deleteItem: (id: string) => void;
}

export function useNotificationsTriageState(params: {
  readonly projects: readonly ConsoleProjectItem[];
  readonly activeWorkspaceId: string | null;
  readonly activeProjectId: string | null;
  readonly activeWorkspaceName?: string | null | undefined;
  readonly store?: NotificationCenterStore | undefined;
}): NotificationsTriageState {
  const store = params.store ?? defaultNotificationCenterStore;
  const snapshot = useNotificationCenter(store);
  const [activeTab, setActiveTab] = useState<NotificationTriageTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [workspaceOnly, setWorkspaceOnly] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const workspaceNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const project of params.projects) {
      map.set(project.projectId, project.displayName);
      map.set(project.workspaceId, project.displayName);
    }
    return map;
  }, [params.projects]);

  const filteredItems = useMemo(
    () =>
      filterNotificationsForTriage(snapshot.items, {
        tab: activeTab,
        query: searchQuery,
        showArchived,
        workspaceOnly,
        activeWorkspaceId: params.activeWorkspaceId,
        activeProjectId: params.activeProjectId,
      }),
    [
      activeTab,
      params.activeProjectId,
      params.activeWorkspaceId,
      searchQuery,
      showArchived,
      snapshot.items,
      workspaceOnly,
    ],
  );

  const selectedItem = useMemo(
    () => filteredItems.find((item) => item.id === selectedId) ?? filteredItems[0] ?? null,
    [filteredItems, selectedId],
  );

  const readActiveCount = useMemo(
    () => snapshot.items.filter((item) => item.read && item.archived !== true).length,
    [snapshot.items],
  );
  const archivedCount = useMemo(
    () => snapshot.items.filter((item) => item.archived === true).length,
    [snapshot.items],
  );

  const selectItem = useCallback(
    (item: AppNotificationItem): void => {
      setSelectedId(item.id);
      if (!item.read) {
        void store.markRead(item.id);
      }
    },
    [store],
  );

  const toggleShowArchived = useCallback((): void => {
    setShowArchived((prev) => !prev);
  }, []);

  const markAllRead = useCallback((): void => {
    store.markAllRead();
  }, [store]);

  const archiveRead = useCallback((): void => {
    store.archiveRead();
  }, [store]);

  const toggleRead = useCallback(
    (id: string): void => {
      store.toggleRead(id);
    },
    [store],
  );

  const archiveItem = useCallback(
    (id: string): void => {
      store.archiveItem(id);
    },
    [store],
  );

  const unarchiveItem = useCallback(
    (id: string): void => {
      store.unarchiveItem(id);
    },
    [store],
  );

  const deleteItem = useCallback(
    (id: string): void => {
      void store.removeItem(id);
    },
    [store],
  );

  const panelProps: NotificationsSidebarPanelProps = {
    items: filteredItems,
    selectedId: selectedItem?.id ?? null,
    activeTab,
    unreadCount: snapshot.unreadCount,
    readActiveCount,
    archivedCount,
    showArchived,
    workspaceOnly,
    activeWorkspaceName: params.activeWorkspaceName ?? null,
    workspaceNameById,
    redisConnected: snapshot.redisConnected,
    onSearchQueryChange: setSearchQuery,
    onChangeTab: setActiveTab,
    onToggleWorkspaceOnly: setWorkspaceOnly,
    onToggleShowArchived: toggleShowArchived,
    onMarkAllRead: markAllRead,
    onArchiveRead: archiveRead,
    onSelectItem: selectItem,
    onArchiveItem: archiveItem,
  };

  return {
    items: snapshot.items,
    filteredItems,
    selectedItem,
    unreadCount: snapshot.unreadCount,
    readActiveCount,
    archivedCount,
    redisConnected: snapshot.redisConnected,
    pubsubChannel: snapshot.pubsubChannel,
    activeTab,
    showArchived,
    workspaceOnly,
    workspaceNameById,
    panelProps,
    setActiveTab,
    setSearchQuery,
    setWorkspaceOnly,
    toggleShowArchived,
    selectItem,
    markAllRead,
    archiveRead,
    toggleRead,
    archiveItem,
    unarchiveItem,
    deleteItem,
  };
}
